// =========================================================================
// 识别兜底档:Qwen2.5-VL-3B(llama.cpp Vulkan 子进程,OpenAI 兼容接口)。
// 只接 server 模型低置信的行;结果置信压到 0.88,强制人工校对,交给字形匹配复核。
// 目录约定:
//   llama-server.exe   %LOCALAPPDATA%\YunLi\bin\
//   模型               %LOCALAPPDATA%\YunLi\models\qwen2.5-vl-3b\
// =========================================================================
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

namespace YunLi.Core
{
	public static class AiEngine
	{
		private static int port;
		private const int GpuMinMib = 6000;   // Q4 3B + f16 mmproj 至少 6GB 显存
		private const int SlowThresholdMs = 25000;
		private static readonly object Gate = new object();
		private static Process server;
		private static IntPtr jobHandle;
		private static volatile bool shuttingDown;
		private static bool probeDone;
		private static bool probeOk;
		private static volatile bool disabledThisSession;

		[System.Runtime.InteropServices.DllImport("kernel32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)]
		private static extern IntPtr CreateJobObjectW(IntPtr lpJobAttributes, string lpName);

		[System.Runtime.InteropServices.DllImport("kernel32.dll")]
		private static extern bool SetInformationJobObject(IntPtr hJob, int infoType, IntPtr lpJobObjectInfo, uint cbJobObjectInfoLength);

		[System.Runtime.InteropServices.DllImport("kernel32.dll")]
		private static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);

		[System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
		private struct JOBOBJECT_BASIC_LIMIT_INFORMATION
		{
			public long PerProcessUserTimeLimit;
			public long PerJobUserTimeLimit;
			public uint LimitFlags;
			public UIntPtr MinimumWorkingSetSize;
			public UIntPtr MaximumWorkingSetSize;
			public uint ActiveProcessLimit;
			public UIntPtr Affinity;
			public uint PriorityClass;
			public uint SchedulingClass;
		}

		[System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
		private struct IO_COUNTERS
		{
			public ulong ReadOperationCount;
			public ulong WriteOperationCount;
			public ulong OtherOperationCount;
			public ulong ReadTransferCount;
			public ulong WriteTransferCount;
			public ulong OtherTransferCount;
		}

		[System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
		private struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
		{
			public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
			public IO_COUNTERS IoInfo;
			public UIntPtr ProcessMemoryLimit;
			public UIntPtr JobMemoryLimit;
			public UIntPtr PeakProcessMemoryUsed;
			public UIntPtr PeakJobMemoryUsed;
		}

		private static void AttachKillOnCloseJob(Process proc)
		{
			try
			{
				if (jobHandle == IntPtr.Zero)
				{
					IntPtr h = CreateJobObjectW(IntPtr.Zero, null);
					if (h != IntPtr.Zero)
					{
						JOBOBJECT_EXTENDED_LIMIT_INFORMATION info = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
						info.BasicLimitInformation.LimitFlags = 0x00002000;
						int size = System.Runtime.InteropServices.Marshal.SizeOf(info);
						IntPtr ptr = System.Runtime.InteropServices.Marshal.AllocHGlobal(size);
						try
						{
							System.Runtime.InteropServices.Marshal.StructureToPtr(info, ptr, false);
							SetInformationJobObject(h, 9, ptr, (uint)size);
						}
						finally
						{
							System.Runtime.InteropServices.Marshal.FreeHGlobal(ptr);
						}
						jobHandle = h;
					}
				}
				if (jobHandle != IntPtr.Zero) AssignProcessToJobObject(jobHandle, proc.Handle);
			}
			catch (Exception) { }
		}

		private static int PickFreePort()
		{
			System.Net.Sockets.TcpListener listener = new System.Net.Sockets.TcpListener(System.Net.IPAddress.Loopback, 0);
			listener.Start();
			try { return ((System.Net.IPEndPoint)listener.LocalEndpoint).Port; }
			finally { listener.Stop(); }
		}

		private static string BinDir
		{
			get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "YunLi", "bin"); }
		}

		private static string ModelDir
		{
			get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "YunLi", "models", "qwen2.5-vl-3b"); }
		}

		// 文件 + NVIDIA GPU(>=6GB)都在才算可用;实际速度在首次调用时再验
		public static bool Probe()
		{
			lock (Gate)
			{
				if (probeDone) return probeOk && !disabledThisSession;
				probeDone = true;
				try
				{
					string exe = Path.Combine(BinDir, "llama-server.exe");
					string model = Path.Combine(ModelDir, "Qwen2.5-VL-3B-Instruct-Q4_K_M.gguf");
					string mmproj = Path.Combine(ModelDir, "mmproj-f16.gguf");
					probeOk = File.Exists(exe) && File.Exists(model) && File.Exists(mmproj) && GpuOk();
					if (!probeOk) YunLi.Core.Program.Log("ai-probe off: exe=" + File.Exists(exe) + " model=" + File.Exists(model) + " gpu=" + GpuNameMib().Item1);
				}
				catch (Exception ex)
				{
					probeOk = false;
					YunLi.Core.Program.Log("ai-probe error " + ex.Message);
				}
				return probeOk && !disabledThisSession;
			}
		}

		private static Tuple<string, long> GpuNameMib()
		{
			try
			{
				ProcessStartInfo start = new ProcessStartInfo
				{
					FileName = "nvidia-smi",
					Arguments = "--query-gpu=name,memory.total --format=csv,noheader,nounits",
					UseShellExecute = false,
					RedirectStandardOutput = true,
					CreateNoWindow = true
				};
				using (Process p = Process.Start(start))
				{
					System.Threading.Tasks.Task<string> outTask = p.StandardOutput.ReadToEndAsync();
					if (!p.WaitForExit(4000))
					{
						try { p.Kill(); } catch (Exception) { }
						return Tuple.Create("", 0L);
					}
					string outText = outTask.Result ?? "";
					string bestName = "";
					long bestMib = 0;
					string[] lines = outText.Split(new char[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
					for (int i = 0; i < lines.Length; i++)
					{
						string[] fields = lines[i].Split(',');
						long mib;
						if (fields.Length >= 2 && long.TryParse(fields[1].Trim(), NumberStyles.Any, CultureInfo.InvariantCulture, out mib) && mib > bestMib)
						{
							bestMib = mib;
							bestName = fields[0].Trim();
						}
					}
					return Tuple.Create(bestName, bestMib);
				}
			}
			catch (Exception) { }
			return Tuple.Create("", 0L);
		}

		private static bool GpuOk()
		{
			return GpuNameMib().Item2 >= GpuMinMib;
		}

		// 确认 llama-server 在跑;没有就拉起并等 /health（轮询在锁外，防止阻塞 Shutdown）
		private static bool EnsureServer()
		{
			Process proc;
			int activePort;
			lock (Gate)
			{
				if (shuttingDown) return false;
				if (server != null && !server.HasExited && port > 0)
				{
					proc = server;
					activePort = port;
				}
				else
				{
					if (server != null)
					{
						try { server.Dispose(); } catch (Exception) { }
						server = null;
					}
					try
					{
						activePort = PickFreePort();
						ProcessStartInfo start = new ProcessStartInfo
						{
							FileName = Path.Combine(BinDir, "llama-server.exe"),
							Arguments = "-m \"" + Path.Combine(ModelDir, "Qwen2.5-VL-3B-Instruct-Q4_K_M.gguf") +
								"\" --mmproj \"" + Path.Combine(ModelDir, "mmproj-f16.gguf") +
								"\" --host 127.0.0.1 --port " + activePort.ToString(CultureInfo.InvariantCulture) +
								" -ngl 999 -c 4096 --no-webui",
							UseShellExecute = false,
							CreateNoWindow = true,
							WindowStyle = ProcessWindowStyle.Hidden
						};
						proc = Process.Start(start);
						server = proc;
						port = activePort;
						AttachKillOnCloseJob(proc);
					}
					catch (Exception ex)
					{
						YunLi.Core.Program.Log("ai-server start failed " + ex.Message);
						return false;
					}
				}
			}
			if (HealthOk(activePort)) return true;
			for (int i = 0; i < 120; i++)
			{
				if (shuttingDown) return false;
				Thread.Sleep(1000);
				if (shuttingDown) return false;
				bool exited = true;
				try { exited = proc.HasExited; } catch (Exception) { exited = true; }
				if (exited) { YunLi.Core.Program.Log("ai-server exited early"); return false; }
				if (HealthOk(activePort)) { YunLi.Core.Program.Log("ai-server ready"); return true; }
			}
			YunLi.Core.Program.Log("ai-server health timeout");
			lock (Gate)
			{
				if (server == proc)
				{
					try { if (!proc.HasExited) proc.Kill(); } catch (Exception) { }
					try { proc.Dispose(); } catch (Exception) { }
					server = null;
					port = 0;
				}
			}
			return false;
		}

		private static bool HealthOk(int targetPort)
		{
			if (targetPort <= 0) return false;
			try
			{
				HttpWebRequest req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + targetPort.ToString(CultureInfo.InvariantCulture) + "/health");
				req.Timeout = 1500;
				req.Method = "GET";
				using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
				{
					return (int)resp.StatusCode == 200;
				}
			}
			catch (WebException)
			{
				return false;
			}
			catch (Exception)
			{
				return false;
			}
		}

		public static void Shutdown()
		{
			shuttingDown = true;
			lock (Gate)
			{
				try
				{
					if (server != null)
					{
						try { if (!server.HasExited) server.Kill(); } catch (Exception) { }
						server.Dispose();
					}
				}
				catch (Exception) { }
				server = null;
				port = 0;
			}
		}

		// 行裁片 → 文字。AI 只兜底,不设置信;调用方决定怎么用。
		public static string RecognizeCrop(Bitmap bitmap, Rectangle crop, out long elapsedMs)
		{
			elapsedMs = -1;
			if (disabledThisSession || shuttingDown) return null;
			if (!EnsureServer()) return null;
			int activePort;
			lock (Gate) { activePort = port; }
			if (activePort <= 0) return null;
			Stopwatch watch = Stopwatch.StartNew();
			string text = Chat(activePort, EncodeCrop(bitmap, crop));
			watch.Stop();
			elapsedMs = watch.ElapsedMilliseconds;
			if (elapsedMs > SlowThresholdMs)
			{
				disabledThisSession = true;
				YunLi.Core.Program.Log("ai disabled this session: " + elapsedMs + "ms");
			}
			return text;
		}

		private static string EncodeCrop(Bitmap bitmap, Rectangle crop)
		{
			crop.X = Math.Max(0, crop.X - 2);
			crop.Y = Math.Max(0, crop.Y - 2);
			crop.Width = Math.Min(bitmap.Width - crop.X, crop.Width + 4);
			crop.Height = Math.Min(bitmap.Height - crop.Y, crop.Height + 4);
			if (crop.Width < 8 || crop.Height < 8) return null;
			using (Bitmap piece = bitmap.Clone(crop, PixelFormat.Format32bppArgb))
			using (MemoryStream ms = new MemoryStream())
			{
				piece.Save(ms, ImageFormat.Png);
				return "data:image/png;base64," + Convert.ToBase64String(ms.ToArray());
			}
		}

		private static string Chat(int activePort, string dataUri)
		{
			if (dataUri == null) return null;
			JavaScriptSerializer jsonSer = new JavaScriptSerializer { MaxJsonLength = 33554432 };
			StringBuilder body = new StringBuilder();
			body.Append("{\"messages\":[{\"role\":\"user\",\"content\":[");
			body.Append("{\"type\":\"image_url\",\"image_url\":{\"url\":");
			body.Append(jsonSer.Serialize(dataUri));
			body.Append("}},{\"type\":\"text\",\"text\":");
			body.Append(jsonSer.Serialize("识别这张图片里的所有文字，按原样输出文字本身，不要解释，不要漏字或改字。"));
			body.Append("}}],\"temperature\":0,\"max_tokens\":300}");
			HttpWebRequest req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + activePort.ToString(CultureInfo.InvariantCulture) + "/v1/chat/completions");
			req.Timeout = 120000;
			req.ReadWriteTimeout = 120000;
			req.Method = "POST";
			req.ContentType = "application/json";
			byte[] payload = Encoding.UTF8.GetBytes(body.ToString());
			req.ContentLength = payload.Length;
			using (Stream s = req.GetRequestStream()) s.Write(payload, 0, payload.Length);
			using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
			using (StreamReader reader = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
			{
				Dictionary<string, object> root = jsonSer.DeserializeObject(reader.ReadToEnd()) as Dictionary<string, object>;
				if (root == null) return null;
				object choicesObj;
				if (!root.TryGetValue("choices", out choicesObj)) return null;
				object[] choices = choicesObj as object[];
				if (choices == null || choices.Length == 0) return null;
				Dictionary<string, object> choice = choices[0] as Dictionary<string, object>;
				if (choice == null) return null;
				object messageObj;
				if (!choice.TryGetValue("message", out messageObj)) return null;
				Dictionary<string, object> message = messageObj as Dictionary<string, object>;
				if (message == null) return null;
				object contentObj;
				if (!message.TryGetValue("content", out contentObj)) return null;
				string content = contentObj as string;
				if (content == null)
				{
					object[] parts = contentObj as object[];
					if (parts == null) return null;
					StringBuilder joined = new StringBuilder();
					foreach (object part in parts)
					{
						Dictionary<string, object> piece = part as Dictionary<string, object>;
						if (piece == null) continue;
						object textObj;
						if (piece.TryGetValue("text", out textObj) && textObj is string) joined.Append((string)textObj);
					}
					content = joined.ToString();
				}
				return content.Trim();
			}
		}
	}
}
