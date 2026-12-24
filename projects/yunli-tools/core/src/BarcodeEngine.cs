// 条码相关的 .NET 核心能力：字体清单、表格读取、图片识码、文件名模板与多格式导出。
//
// 设计约束:
//   * 只依赖 .NET Framework 4.8 自带的 System.Drawing / System.Web.Extensions / System.IO.Compression,
//     不引入任何第三方库。
//   * 条码图元由面板端 bwip-js 编码后以矢量数据传入(矩形 + 多边形组 + 文字),
//     本文件只负责把矢量落到 SVG / PNG / JPG / PDF / XLSX, 保证与预览完全一致。
//   * C# 5 语法(csc.exe 4.x), 禁止 ?. / $"..." / nameof / 表达式体成员。
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Xml;

namespace YunLi.Core
{
    internal static class BarcodeEngine
    {
        // 1 个条码坐标单位 = 1/96 英寸, 与面板端 SVG 视口一致。
        private const double PtPerUnit = 72.0 / 96.0;
        private const double MmPerUnit = 25.4 / 96.0;
        private const double UnitPerMm = 96.0 / 25.4;

        private static readonly CultureInfo Inv = CultureInfo.InvariantCulture;

        // ---------------------------------------------------------------- 字体

        public static object ListFonts()
        {
            List<string> names = new List<string>();
            HashSet<string> seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            try
            {
                using (InstalledFontCollection fonts = new InstalledFontCollection())
                {
                    foreach (FontFamily family in fonts.Families)
                    {
                        string name = family.Name;
                        if (string.IsNullOrEmpty(name) || seen.Contains(name)) continue;
                        seen.Add(name);
                        names.Add(name);
                    }
                }
            }
            catch (Exception)
            {
                // 字体枚举失败不影响条码编码本身。
            }
            names.Sort(StringComparer.CurrentCultureIgnoreCase);
            // desktop 让未打开文档时面板也能给出默认导出目录。
            string desktop = "";
            try { desktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory); }
            catch (Exception) { }
            return new Dictionary<string, object> {
                { "fonts", names.ToArray() },
                { "desktop", desktop }
            };
        }

        // ---------------------------------------------------------------- 表格

        public static object ReadTable(string path)
        {
            if (string.IsNullOrEmpty(path) || !File.Exists(path)) throw new Exception("找不到表格文件。");
            string ext = Path.GetExtension(path).ToLowerInvariant();
            List<object> sheets = new List<object>();
            if (ext == ".csv" || ext == ".txt" || ext == ".tsv")
            {
                sheets.Add(ReadCsvSheet(path, ext == ".tsv"));
            }
            else if (ext == ".xlsx" || ext == ".xlsm")
            {
                sheets.AddRange(ReadXlsxSheets(path));
            }
            else if (ext == ".xls")
            {
                throw new Exception("不支持旧版 .xls，请在 Excel 中另存为 .xlsx 或 .csv 后重试。");
            }
            else
            {
                throw new Exception("仅支持 .xlsx 与 .csv 表格。");
            }
            return new Dictionary<string, object> { { "path", path }, { "sheets", sheets.ToArray() } };
        }

        private static Dictionary<string, object> ReadCsvSheet(string path, bool tab)
        {
            string text = DecodeText(File.ReadAllBytes(path));
            char sep = tab ? '\t' : DetectSeparator(text);
            List<string[]> rows = ParseCsv(text, sep);
            return BuildSheet(Path.GetFileNameWithoutExtension(path), rows);
        }

        private static char DetectSeparator(string text)
        {
            int nl = text.IndexOf('\n');
            string head = nl > 0 ? text.Substring(0, nl) : text;
            int comma = 0, semi = 0, tabCount = 0;
            for (int i = 0; i < head.Length; i++)
            {
                if (head[i] == ',') comma++;
                else if (head[i] == ';') semi++;
                else if (head[i] == '\t') tabCount++;
            }
            if (semi > comma && semi >= tabCount) return ';';
            if (tabCount > comma) return '\t';
            return ',';
        }

        private static List<string[]> ParseCsv(string text, char sep)
        {
            List<string[]> rows = new List<string[]>();
            List<string> cells = new List<string>();
            StringBuilder cell = new StringBuilder();
            bool quoted = false;
            int i = 0;
            while (i < text.Length)
            {
                char c = text[i];
                if (quoted)
                {
                    if (c == '"')
                    {
                        if (i + 1 < text.Length && text[i + 1] == '"') { cell.Append('"'); i += 2; continue; }
                        quoted = false; i++; continue;
                    }
                    cell.Append(c); i++; continue;
                }
                if (c == '"' && cell.Length == 0) { quoted = true; i++; continue; }
                if (c == sep)
                {
                    cells.Add(cell.ToString()); cell.Length = 0; i++; continue;
                }
                if (c == '\r' || c == '\n')
                {
                    cells.Add(cell.ToString()); cell.Length = 0;
                    rows.Add(cells.ToArray()); cells.Clear();
                    if (c == '\r' && i + 1 < text.Length && text[i + 1] == '\n') i++;
                    i++; continue;
                }
                cell.Append(c); i++;
            }
            if (cell.Length > 0 || cells.Count > 0)
            {
                cells.Add(cell.ToString());
                rows.Add(cells.ToArray());
            }
            return rows;
        }

        private static string DecodeText(byte[] bytes)
        {
            if (bytes.Length >= 3 && bytes[0] == 0xEF && bytes[1] == 0xBB && bytes[2] == 0xBF)
                return Encoding.UTF8.GetString(bytes, 3, bytes.Length - 3);
            if (bytes.Length >= 2 && bytes[0] == 0xFF && bytes[1] == 0xFE)
                return Encoding.Unicode.GetString(bytes, 2, bytes.Length - 2);
            if (bytes.Length >= 2 && bytes[0] == 0xFE && bytes[1] == 0xFF)
                return Encoding.BigEndianUnicode.GetString(bytes, 2, bytes.Length - 2);
            try
            {
                return new UTF8Encoding(false, true).GetString(bytes);
            }
            catch (Exception)
            {
                try { return Encoding.GetEncoding(936).GetString(bytes); }
                catch (Exception) { return Encoding.Default.GetString(bytes); }
            }
        }

        private static Dictionary<string, object> BuildSheet(string name, List<string[]> rows)
        {
            if (rows.Count == 0) return SheetPayload(name, new string[0], new List<object>());
            string[] headers = rows[0];
            List<object> body = new List<object>();
            for (int r = 1; r < rows.Count; r++)
            {
                string[] row = rows[r];
                if (row.Length == 0) continue;
                bool empty = true;
                for (int c = 0; c < row.Length; c++)
                {
                    if (!string.IsNullOrEmpty(row[c])) { empty = false; break; }
                }
                if (!empty) body.Add(row);
            }
            return SheetPayload(name, headers, body);
        }

        private static Dictionary<string, object> SheetPayload(string name, string[] headers, List<object> rows)
        {
            return new Dictionary<string, object> {
                { "name", name },
                { "headers", headers },
                { "rows", rows.ToArray() },
                { "rowCount", rows.Count }
            };
        }

        private static List<object> ReadXlsxSheets(string path)
        {
            List<object> sheets = new List<object>();
            using (FileStream stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
            using (ZipArchive zip = new ZipArchive(stream, ZipArchiveMode.Read))
            {
                List<string> shared = ReadSharedStrings(zip);
                XmlDocument workbook = LoadXml(zip, "xl/workbook.xml");
                Dictionary<string, string> rels = ReadWorkbookRels(zip);
                if (workbook == null) throw new Exception("无法解析 .xlsx 工作簿。");
                XmlNamespaceManager ns = new XmlNamespaceManager(workbook.NameTable);
                ns.AddNamespace("m", "http://schemas.openxmlformats.org/spreadsheetml/2006/main");
                ns.AddNamespace("r", "http://schemas.openxmlformats.org/officeDocument/2006/relationships");
                XmlNodeList sheetNodes = workbook.SelectNodes("//m:sheets/m:sheet", ns);
                int order = 0;
                if (sheetNodes != null)
                {
                    foreach (XmlNode node in sheetNodes)
                    {
                        order++;
                        string name = node.Attributes["name"] != null ? node.Attributes["name"].Value : ("Sheet" + order);
                        string rid = "";
                        XmlAttribute ridAttr = node.Attributes["id", "http://schemas.openxmlformats.org/officeDocument/2006/relationships"];
                        if (ridAttr != null) rid = ridAttr.Value;
                        string target;
                        if (string.IsNullOrEmpty(rid) || !rels.TryGetValue(rid, out target)) target = "worksheets/sheet" + order + ".xml";
                        string entry = ResolveXlsxEntry(target);
                        List<string[]> rows = ReadWorksheet(zip, entry, shared);
                        sheets.Add(BuildSheet(name, rows));
                    }
                }
                if (sheets.Count == 0) sheets.Add(BuildSheet("Sheet1", new List<string[]>()));
            }
            return sheets;
        }

        private static string ResolveXlsxEntry(string target)
        {
            string raw = Uri.UnescapeDataString((target ?? "").Replace("\\", "/"));
            Uri baseUri = new Uri("https://xlsx.local/xl/workbook.xml");
            Uri resolved = raw.StartsWith("/") ? new Uri("https://xlsx.local" + raw) : new Uri(baseUri, raw);
            return resolved.AbsolutePath.TrimStart('/');
        }

        private static XmlDocument LoadXml(ZipArchive zip, string entry)
        {
            ZipArchiveEntry item = zip.GetEntry(entry);
            if (item == null)
            {
                foreach (ZipArchiveEntry candidate in zip.Entries)
                {
                    if (string.Equals(candidate.FullName, entry, StringComparison.OrdinalIgnoreCase)) { item = candidate; break; }
                }
            }
            if (item == null) return null;
            XmlDocument doc = new XmlDocument();
            doc.XmlResolver = null;
            XmlReaderSettings settings = new XmlReaderSettings {
                DtdProcessing = DtdProcessing.Prohibit,
                XmlResolver = null
            };
            using (Stream s = item.Open())
            using (XmlReader xr = XmlReader.Create(s, settings))
            {
                doc.Load(xr);
            }
            return doc;
        }

        private static List<string> ReadSharedStrings(ZipArchive zip)
        {
            List<string> list = new List<string>();
            XmlDocument doc = LoadXml(zip, "xl/sharedStrings.xml");
            if (doc == null) return list;
            XmlNodeList items = doc.GetElementsByTagName("si");
            foreach (XmlNode si in items)
            {
                StringBuilder text = new StringBuilder();
                foreach (XmlNode child in si.ChildNodes)
                {
                    if (child.NodeType != XmlNodeType.Element) continue;
                    // 仅收集 <si> 直接子 <t> 与富文本 <r>/<t>，跳过拼音注音 <rPh>。
                    if (child.LocalName == "t")
                    {
                        text.Append(child.InnerText);
                    }
                    else if (child.LocalName == "r")
                    {
                        foreach (XmlNode rc in child.ChildNodes)
                        {
                            if (rc.NodeType == XmlNodeType.Element && rc.LocalName == "t")
                                text.Append(rc.InnerText);
                        }
                    }
                }
                list.Add(text.ToString());
            }
            return list;
        }

        private static Dictionary<string, string> ReadWorkbookRels(ZipArchive zip)
        {
            Dictionary<string, string> map = new Dictionary<string, string>(StringComparer.Ordinal);
            XmlDocument doc = LoadXml(zip, "xl/_rels/workbook.xml.rels");
            if (doc == null) return map;
            XmlNodeList items = doc.GetElementsByTagName("Relationship");
            foreach (XmlNode node in items)
            {
                if (node.Attributes == null) continue;
                string id = node.Attributes["Id"] != null ? node.Attributes["Id"].Value : null;
                string target = node.Attributes["Target"] != null ? node.Attributes["Target"].Value : null;
                if (id != null && target != null) map[id] = target;
            }
            return map;
        }

        private static List<string[]> ReadWorksheet(ZipArchive zip, string entry, List<string> shared)
        {
            List<string[]> rows = new List<string[]>();
            ZipArchiveEntry item = zip.GetEntry(entry);
            if (item == null)
            {
                foreach (ZipArchiveEntry candidate in zip.Entries)
                {
                    if (string.Equals(candidate.FullName, entry, StringComparison.OrdinalIgnoreCase)) { item = candidate; break; }
                }
            }
            if (item == null) return rows;
            XmlReaderSettings settings = new XmlReaderSettings();
            settings.DtdProcessing = DtdProcessing.Prohibit;
            settings.XmlResolver = null;
            using (Stream stream = item.Open())
            using (XmlReader reader = XmlReader.Create(stream, settings))
            {
                Dictionary<int, string> cells = new Dictionary<int, string>();
                int maxCol = -1;
                int nextCol = 0;
                while (reader.Read())
                {
                    if (reader.NodeType == XmlNodeType.Element && reader.LocalName == "row")
                    {
                        cells.Clear(); maxCol = -1; nextCol = 0;
                    }
                    else if (reader.NodeType == XmlNodeType.Element && reader.LocalName == "c")
                    {
                        string reference = reader.GetAttribute("r");
                        string type = reader.GetAttribute("t");
                        int col = string.IsNullOrEmpty(reference) ? nextCol : ColumnIndex(reference);
                        nextCol = col + 1;
                        string value = ReadCellValue(reader, type, shared);
                        if (value == null) value = "";
                        cells[col] = value;
                        if (col > maxCol) maxCol = col;
                    }
                    else if (reader.NodeType == XmlNodeType.EndElement && reader.LocalName == "row")
                    {
                        string[] row = new string[maxCol + 1];
                        for (int i = 0; i <= maxCol; i++)
                        {
                            string v;
                            row[i] = cells.TryGetValue(i, out v) ? v : "";
                        }
                        rows.Add(row);
                    }
                }
            }
            return rows;
        }

        private static string ReadCellValue(XmlReader reader, string type, List<string> shared)
        {
            if (reader.IsEmptyElement) return "";
            int depth = reader.Depth;
            string value = "";
            StringBuilder inline = null;
            bool inValue = false;
            bool inText = false;
            StringBuilder valueBuf = null;
            while (reader.Read())
            {
                if (reader.NodeType == XmlNodeType.EndElement && reader.Depth == depth && reader.LocalName == "c") break;
                if (reader.NodeType == XmlNodeType.Element)
                {
                    if (reader.LocalName == "v")
                    {
                        if (!reader.IsEmptyElement)
                        {
                            inValue = true;
                            valueBuf = new StringBuilder();
                        }
                    }
                    else if (reader.LocalName == "t")
                    {
                        if (!reader.IsEmptyElement)
                        {
                            inText = true;
                            if (inline == null) inline = new StringBuilder();
                        }
                    }
                }
                else if (reader.NodeType == XmlNodeType.Text || reader.NodeType == XmlNodeType.CDATA || reader.NodeType == XmlNodeType.SignificantWhitespace || reader.NodeType == XmlNodeType.Whitespace)
                {
                    if (inValue && valueBuf != null) valueBuf.Append(reader.Value);
                    else if (inText && inline != null) inline.Append(reader.Value);
                }
                else if (reader.NodeType == XmlNodeType.EndElement)
                {
                    if (reader.LocalName == "v")
                    {
                        inValue = false;
                        if (valueBuf != null) value = valueBuf.ToString();
                    }
                    else if (reader.LocalName == "t")
                    {
                        inText = false;
                    }
                }
            }
            if (type == "s")
            {
                int index;
                if (int.TryParse(value, NumberStyles.Integer, Inv, out index) && index >= 0 && index < shared.Count)
                    return shared[index];
                return "";
            }
            if (inline != null && inline.Length > 0) return inline.ToString();
            return value;
        }

        private static int ColumnIndex(string reference)
        {
            if (string.IsNullOrEmpty(reference)) return 0;
            int col = 0;
            for (int i = 0; i < reference.Length; i++)
            {
                char c = reference[i];
                if (c >= 'A' && c <= 'Z') col = col * 26 + (c - 'A' + 1);
                else if (c >= 'a' && c <= 'z') col = col * 26 + (c - 'a' + 1);
                else break;
            }
            return Math.Max(0, col - 1);
        }

        private static string ColumnName(int index)
        {
            StringBuilder sb = new StringBuilder();
            int n = index + 1;
            while (n > 0)
            {
                int rem = (n - 1) % 26;
                sb.Insert(0, (char)('A' + rem));
                n = (n - 1) / 26;
            }
            return sb.ToString();
        }

        // ---------------------------------------------------------------- 识码

        public static object OcrImage(string imagePath, string assetsDir)
        {
            if (string.IsNullOrEmpty(imagePath) || !File.Exists(imagePath)) throw new Exception("找不到图片文件。");
            List<string> texts = new List<string>();
            string engine = "";
            // 透明底 PNG 的透明像素 RGB 为 0, 直接送 OCR 会被当成整图黑底, 先垫白。
            string tempPath = null;
            string workPath = FlattenAlphaIfNeeded(imagePath, out tempPath);
            try
            {
                if (OcrEngine.Available(assetsDir))
                {
                    object result = OcrEngine.Recognize(workPath, assetsDir, "ch", false);
                    engine = "PP-OCRv5";
                    CollectLines(result, texts);
                }
                if (texts.Count == 0 && AiEngine.Probe())
                {
                    engine = "Qwen2.5-VL";
                    try
                    {
                        using (Bitmap bitmap = new Bitmap(workPath))
                        {
                            long elapsed;
                            string text = AiEngine.RecognizeCrop(bitmap, new Rectangle(0, 0, bitmap.Width, bitmap.Height), out elapsed);
                            CollectDigits(text, texts);
                        }
                    }
                    catch (Exception)
                    {
                        // 视觉模型失败时保留 OCR 结果(可能为空)。
                    }
                }
            }
            finally
            {
                if (tempPath != null)
                {
                    try { File.Delete(tempPath); }
                    catch (Exception) { /* 临时文件删除失败不影响识码结果 */ }
                }
            }
            return new Dictionary<string, object> {
                { "texts", texts.ToArray() },
                { "engine", engine },
                { "path", imagePath }
            };
        }

        // 带 alpha 通道(含 PNG-8 索引透明色板)的图片先合成到白底; 只解码一次图片。
        private static bool HasTransparentPalette(Image img)
        {
            if ((img.PixelFormat & PixelFormat.Indexed) == 0) return false;
            try
            {
                Color[] entries = img.Palette != null ? img.Palette.Entries : null;
                if (entries == null) return false;
                for (int i = 0; i < entries.Length; i++)
                {
                    if (entries[i].A < 255) return true;
                }
            }
            catch (Exception) { }
            return false;
        }

        private static string FlattenAlphaIfNeeded(string imagePath, out string tempPath)
        {
            tempPath = null;
            try
            {
                using (Image source = Image.FromFile(imagePath))
                {
                    bool hasAlpha = Image.IsAlphaPixelFormat(source.PixelFormat)
                        || ((source.Flags & (int)ImageFlags.HasAlpha) != 0)
                        || HasTransparentPalette(source);
                    if (!hasAlpha) return imagePath;
                    string flat = Path.Combine(Path.GetTempPath(), "yunli-ocr-flat-" + Guid.NewGuid().ToString("N") + ".png");
                    using (Bitmap canvas = new Bitmap(source.Width, source.Height, PixelFormat.Format24bppRgb))
                    {
                        using (Graphics g = Graphics.FromImage(canvas))
                        {
                            g.CompositingMode = CompositingMode.SourceOver;
                            g.Clear(Color.White);
                            g.DrawImage(source, 0, 0, source.Width, source.Height);
                        }
                        canvas.Save(flat, ImageFormat.Png);
                    }
                    tempPath = flat;
                    return flat;
                }
            }
            catch (Exception)
            {
                if (tempPath != null)
                {
                    try { File.Delete(tempPath); }
                    catch (Exception) { }
                    tempPath = null;
                }
                return imagePath;
            }
        }

        private static void CollectLines(object result, List<string> texts)
        {
            Dictionary<string, object> dict = result as Dictionary<string, object>;
            if (dict == null) return;
            object linesObj;
            if (!dict.TryGetValue("lines", out linesObj) || linesObj == null) return;
            // OcrEngine 返回 List<object>(可能不是 object[]), 两种容器都要接受。
            System.Collections.IEnumerable lines = linesObj as System.Collections.IEnumerable;
            if (lines == null) return;
            foreach (object entry in lines)
            {
                Dictionary<string, object> line = entry as Dictionary<string, object>;
                if (line == null) continue;
                object textObj;
                if (!line.TryGetValue("text", out textObj) || textObj == null) continue;
                CollectDigits(Convert.ToString(textObj, Inv), texts);
            }
        }

        private static void CollectDigits(string text, List<string> texts)
        {
            if (string.IsNullOrEmpty(text)) return;
            string[] parts = text.Replace('\uFF0C', ',').Replace('\uFF1B', ';').Split(new char[] { '\r', '\n', ',', ';', '|', '\t' }, StringSplitOptions.RemoveEmptyEntries);
            for (int i = 0; i < parts.Length; i++)
            {
                string line = parts[i].Trim();
                if (line.Length < 4) continue;
                // 含字母的条码(CODE128B / CODE39 等)必须原样保留, 只把纯数字串归一化。
                bool hasLetter = false;
                for (int j = 0; j < line.Length; j++)
                {
                    char c = line[j];
                    if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z')) { hasLetter = true; break; }
                }
                if (!hasLetter)
                {
                    StringBuilder digits = new StringBuilder();
                    for (int j = 0; j < line.Length; j++)
                    {
                        char c = line[j];
                        if (c >= '0' && c <= '9') digits.Append(c);
                    }
                    if (digits.Length >= 6) line = digits.ToString();
                }
                if (!texts.Contains(line)) texts.Add(line);
            }
        }

        // ---------------------------------------------------------------- 文件名

        public static string FormatFileName(string template, string symbolic, string data, int index, int copy, int total, Size size, string ext)
        {
            return FormatFileNameCore(template, symbolic, data, index, copy, total, size, ext, false);
        }

        private static string FormatFileNameCore(string template, string symbolic, string data, int index, int copy, int total, Size size, string ext, bool sizeInPx)
        {
            string tpl = string.IsNullOrEmpty(template) ? "{name}-{index:3}" : template;
            DateTime now = DateTime.Now;
            StringBuilder sb = new StringBuilder();
            int i = 0;
            while (i < tpl.Length)
            {
                char c = tpl[i];
                if (c != '{') { sb.Append(c); i++; continue; }
                int close = tpl.IndexOf('}', i + 1);
                if (close < 0) { sb.Append(tpl.Substring(i)); break; }
                string token = tpl.Substring(i + 1, close - i - 1);
                string name = token;
                string arg = "";
                int colon = token.IndexOf(':');
                if (colon >= 0) { name = token.Substring(0, colon); arg = token.Substring(colon + 1); }
                string value = null;
                switch (name.ToLowerInvariant())
                {
                    case "name": value = symbolic; break;
                    case "data": value = data; break;
                    case "index":
                        int pad;
                        value = int.TryParse(arg, NumberStyles.Integer, Inv, out pad) && pad > 0
                            ? index.ToString("D" + pad, Inv)
                            : index.ToString(Inv);
                        break;
                    case "copy": value = copy.ToString(Inv); break;
                    case "total": value = total.ToString(Inv); break;
                    case "date": value = now.ToString("yyyyMMdd", Inv); break;
                    case "time": value = now.ToString("HHmmss", Inv); break;
                    case "datetime": value = now.ToString("yyyyMMdd-HHmmss", Inv); break;
                    case "size":
                        value = sizeInPx
                            ? (size.Width.ToString(Inv) + "x" + size.Height.ToString(Inv) + "px")
                            : (Math.Round(size.Width * MmPerUnit).ToString(Inv) + "x" + Math.Round(size.Height * MmPerUnit).ToString(Inv) + "mm");
                        break;
                    case "ext": value = ext; break;
                    case "rand": value = new Random(Guid.NewGuid().GetHashCode()).Next(1000, 9999).ToString(Inv); break;
                    default: value = "{" + token + "}"; break;
                }
                sb.Append(value);
                i = close + 1;
            }
            string result = SanitizeFileName(sb.ToString());
            if (string.IsNullOrEmpty(result)) result = symbolic + "-" + index.ToString(Inv);
            return result;
        }

        private static string SanitizeFileName(string name)
        {
            if (string.IsNullOrEmpty(name)) return "";
            char[] invalid = Path.GetInvalidFileNameChars();
            StringBuilder sb = new StringBuilder(name.Length);
            HashSet<char> bad = new HashSet<char>(invalid);
            bad.Add(':');
            bad.Add('*');
            bad.Add('?');
            bad.Add('"');
            bad.Add('<');
            bad.Add('>');
            bad.Add('|');
            bad.Add('/');
            bad.Add('\\');
            for (int i = 0; i < name.Length; i++)
            {
                char c = name[i];
                sb.Append(bad.Contains(c) ? '_' : c);
            }
            string s = sb.ToString().Trim().TrimEnd('.');
            if (s.Length > 120) s = s.Substring(0, 120);
            if (!string.IsNullOrEmpty(s))
            {
                string upper = s.ToUpperInvariant();
                if (upper == "CON" || upper == "PRN" || upper == "AUX" || upper == "NUL"
                    || (upper.Length == 4 && (upper.StartsWith("COM") || upper.StartsWith("LPT")) && upper[3] >= '1' && upper[3] <= '9'))
                {
                    s = "_" + s;
                }
            }
            return s;
        }

        private static string UniquePath(string folder, string baseName, string ext)
        {
            string path = Path.Combine(folder, baseName + "." + ext);
            int n = 1;
            while (File.Exists(path))
            {
                path = Path.Combine(folder, baseName + "_" + n.ToString(Inv) + "." + ext);
                n++;
                if (n > 9999)
                {
                    path = Path.Combine(folder, baseName + "_" + Guid.NewGuid().ToString("N").Substring(0, 8) + "." + ext);
                    break;
                }
            }
            return path;
        }

        // ---------------------------------------------------------------- 导出

        public static object ExportFiles(Dictionary<string, object> payload)
        {
            string folder = Json.String(payload, "folder");
            string format = (Json.String(payload, "format") ?? "pdf").ToLowerInvariant();
            string mode = Json.String(payload, "mode") ?? "layout";
            string template = Json.String(payload, "template") ?? "{name}-{index:3}";
            object[] items = Json.Array(payload, "items");
            Dictionary<string, object> style = payload.ContainsKey("style") ? payload["style"] as Dictionary<string, object> : null;
            Dictionary<string, object> custom = payload.ContainsKey("customSize") ? payload["customSize"] as Dictionary<string, object> : null;
            int columns = payload.ContainsKey("columns") ? Convert.ToInt32(payload["columns"], Inv) : 1;
            double gapX = payload.ContainsKey("gapX") ? Convert.ToDouble(payload["gapX"], Inv) : 0;
            double gapY = payload.ContainsKey("gapY") ? Convert.ToDouble(payload["gapY"], Inv) : 0;
            if (string.IsNullOrEmpty(folder)) throw new Exception("请先选择导出文件夹。");
            if (items.Length == 0) throw new Exception("没有可导出的条码。");
            Directory.CreateDirectory(folder);
            List<object> files = new List<object>();

            if (format == "xlsx")
            {
                string path = UniquePath(folder, FormatFileName(template, "Barcode", "", 1, 1, items.Length, new Size(0, 0), "xlsx"), "xlsx");
                WriteXlsx(path, items, style);
                files.Add(new Dictionary<string, object> { { "path", path }, { "count", items.Length } });
                return new Dictionary<string, object> { { "count", files.Count }, { "files", files.ToArray() }, { "format", format } };
            }

            bool single = mode == "single";
            bool onepage = mode == "onepage" && format == "pdf";
            if (onepage)
            {
                Size? pageTarget = null;
                if (custom != null && Bool(custom, "enabled"))
                {
                    double cw = Num(custom, "width", 50), ch = Num(custom, "height", 30);
                    bool px = (Json.String(custom, "unit") ?? "mm") == "px";
                    pageTarget = new Size((int)Math.Round(px ? cw : cw * UnitPerMm), (int)Math.Round(px ? ch : ch * UnitPerMm));
                }
                bool sizeInPx = custom != null && Bool(custom, "enabled") && (Json.String(custom, "unit") ?? "mm") == "px";
                string path = UniquePath(folder, FormatFileNameCore(template, DefName(items[0]),
                    Json.String(items[0] as Dictionary<string, object>, "displayText") ?? "",
                    1, 1, items.Length, OutputSize(items[0] as Dictionary<string, object>, custom), "pdf", sizeInPx), "pdf");
                WritePdfMulti(path, items, style, pageTarget, custom);
                files.Add(new Dictionary<string, object> { { "path", path }, { "count", items.Length }, { "pages", items.Length } });
                return new Dictionary<string, object> { { "count", 1 }, { "files", files.ToArray() }, { "format", format }, { "mode", mode } };
            }

            if (single)
            {
                for (int i = 0; i < items.Length; i++)
                {
                    Dictionary<string, object> item = items[i] as Dictionary<string, object>;
                    string name = DefName(item);
                    Size size = OutputSize(item, custom);
                    bool sizeInPx = custom != null && Bool(custom, "enabled") && (Json.String(custom, "unit") ?? "mm") == "px";
                    string baseName = FormatFileNameCore(template, name, Json.String(item, "displayText") ?? Json.String(item, "rawText"), i + 1, i + 1, items.Length, size, format, sizeInPx);
                    string path = UniquePath(folder, baseName, format);
                    WriteOne(path, format, new object[] { item }, style, custom, 1, 0, 0);
                    files.Add(new Dictionary<string, object> { { "path", path }, { "index", i + 1 } });
                }
                return new Dictionary<string, object> { { "count", files.Count }, { "files", files.ToArray() }, { "format", format }, { "mode", mode } };
            }

            // layout: 单文件网格排版
            List<object> grid = BuildGrid(items, columns, gapX, gapY);
            Size pageSize = LayoutSize(grid, columns, custom);
            bool layoutSizeInPx = custom != null && Bool(custom, "enabled") && (Json.String(custom, "unit") ?? "mm") == "px";
            string sheetName = FormatFileNameCore(template, "Layout", "", 1, 1, items.Length, pageSize, format, layoutSizeInPx);
            string sheetPath = UniquePath(folder, sheetName, format);
            WriteOne(sheetPath, format, grid.ToArray(), style, custom, columns, gapX, gapY);
            files.Add(new Dictionary<string, object> { { "path", sheetPath }, { "count", items.Length } });
            return new Dictionary<string, object> { { "count", 1 }, { "files", files.ToArray() }, { "format", format }, { "mode", mode } };
        }

        private static string DefName(object itemObj)
        {
            Dictionary<string, object> item = itemObj as Dictionary<string, object>;
            if (item == null) return "Barcode";
            string name = Json.String(item, "key");
            return string.IsNullOrEmpty(name) ? "Barcode" : name;
        }

        // layout 把多个条码按列数与间距拼成一个整体矢量, 坐标单位仍是 1/96 英寸。
        private static List<object> BuildGrid(object[] items, int columns, double gapX, double gapY)
        {
            int cols = Math.Max(1, columns);
            double gapXpx = Math.Max(0, gapX) * UnitPerMm;
            double gapYpx = Math.Max(0, gapY) * UnitPerMm;
            double colW = 0, rowH = 0;
            int i;
            for (i = 0; i < items.Length; i++)
            {
                Dictionary<string, object> item = items[i] as Dictionary<string, object>;
                double w = Json.Number(item, "width"), h = Json.Number(item, "height");
                if (w > colW) colW = w;
                if (h > rowH) rowH = h;
            }
            List<object> grid = new List<object>();
            for (i = 0; i < items.Length; i++)
            {
                Dictionary<string, object> item = items[i] as Dictionary<string, object>;
                int row = i / cols, col = i % cols;
                double w = Json.Number(item, "width"), h = Json.Number(item, "height");
                double ox = col * (colW + gapXpx) + (colW - w) / 2.0;
                double oy = row * (rowH + gapYpx);
                grid.Add(new Dictionary<string, object> {
                    { "item", item }, { "x", ox }, { "y", oy }
                });
            }
            return grid;
        }

        private static Size LayoutSize(List<object> grid, int columns, Dictionary<string, object> custom)
        {
            double w = 0, h = 0;
            for (int i = 0; i < grid.Count; i++)
            {
                Dictionary<string, object> cell = grid[i] as Dictionary<string, object>;
                Dictionary<string, object> item = cell["item"] as Dictionary<string, object>;
                double x = Convert.ToDouble(cell["x"], Inv) + Json.Number(item, "width");
                double y = Convert.ToDouble(cell["y"], Inv) + Json.Number(item, "height");
                if (x > w) w = x;
                if (y > h) h = y;
            }
            if (custom != null && Bool(custom, "enabled"))
            {
                double cw = Num(custom, "width", 50), ch = Num(custom, "height", 30);
                bool px = (Json.String(custom, "unit") ?? "mm") == "px";
                return new Size((int)Math.Round(px ? cw : cw * UnitPerMm), (int)Math.Round(px ? ch : ch * UnitPerMm));
            }
            return new Size((int)Math.Ceiling(w), (int)Math.Ceiling(h));
        }

        private static Size OutputSize(Dictionary<string, object> item, Dictionary<string, object> custom)
        {
            if (custom != null && Bool(custom, "enabled"))
            {
                double cw = Num(custom, "width", 50), ch = Num(custom, "height", 30);
                bool px = (Json.String(custom, "unit") ?? "mm") == "px";
                return new Size((int)Math.Round(px ? cw : cw * UnitPerMm), (int)Math.Round(px ? ch : ch * UnitPerMm));
            }
            return new Size((int)Math.Ceiling(Json.Number(item, "width")), (int)Math.Ceiling(Json.Number(item, "height")));
        }

        private static void WriteOne(string path, string format, object[] cells, Dictionary<string, object> style, Dictionary<string, object> custom, int columns, double gapX, double gapY)
        {
            bool useCustom = custom != null && Bool(custom, "enabled");
            Size size;
            if (useCustom)
            {
                double cw = Num(custom, "width", 50), ch = Num(custom, "height", 30);
                bool px = (Json.String(custom, "unit") ?? "mm") == "px";
                size = new Size((int)Math.Round(px ? cw : cw * UnitPerMm), (int)Math.Round(px ? ch : ch * UnitPerMm));
            }
            else
            {
                double w = 0, h = 0;
                for (int i = 0; i < cells.Length; i++)
                {
                    Dictionary<string, object> item = CellItem(cells[i]);
                    double x = CellX(cells[i]) + Json.Number(item, "width");
                    double y = CellY(cells[i]) + Json.Number(item, "height");
                    if (x > w) w = x;
                    if (y > h) h = y;
                }
                size = new Size(Math.Max(1, (int)Math.Ceiling(w)), Math.Max(1, (int)Math.Ceiling(h)));
            }
            switch (format)
            {
                case "svg": WriteSvg(path, cells, style, useCustom ? (Size?)size : null, custom); break;
                case "png": WritePng(path, cells, style, useCustom ? (Size?)size : null, custom); break;
                case "jpg":
                case "jpeg": WriteJpg(path, cells, style, useCustom ? (Size?)size : null, custom); break;
                case "pdf": WritePdf(path, cells, style, useCustom ? (Size?)size : null, custom); break;
                default: throw new Exception("不支持的文件格式：" + format);
            }
        }

        private static Dictionary<string, object> CellItem(object cell)
        {
            Dictionary<string, object> dict = cell as Dictionary<string, object>;
            if (dict != null && dict.ContainsKey("item")) return dict["item"] as Dictionary<string, object>;
            return dict;
        }

        private static double CellX(object cell)
        {
            Dictionary<string, object> dict = cell as Dictionary<string, object>;
            if (dict != null && dict.ContainsKey("x")) return Convert.ToDouble(dict["x"], Inv);
            return 0;
        }

        private static double CellY(object cell)
        {
            Dictionary<string, object> dict = cell as Dictionary<string, object>;
            if (dict != null && dict.ContainsKey("y")) return Convert.ToDouble(dict["y"], Inv);
            return 0;
        }

        private static bool Bool(Dictionary<string, object> o, string key)
        {
            object v;
            if (o == null || !o.TryGetValue(key, out v) || v == null) return false;
            try { return Convert.ToBoolean(v, Inv); } catch (Exception) { return false; }
        }

        private static double Num(Dictionary<string, object> o, string key, double fallback)
        {
            object v;
            if (o == null || !o.TryGetValue(key, out v) || v == null) return fallback;
            try { return Convert.ToDouble(v, Inv); } catch (Exception) { return fallback; }
        }

        private static object[] ArrayOf(Dictionary<string, object> o, string key)
        {
            if (o == null) return new object[0];
            object v;
            if (!o.TryGetValue(key, out v)) return new object[0];
            return ToArray(v);
        }

        // JavaScriptSerializer 走 Json.Object(json) 时把 JSON 数组反序列化成 ArrayList,
        // 只有 DeserializeObject 才给 object[]。这里统一按 IEnumerable 解包, 两种容器都能用。
        private static object[] ToArray(object value)
        {
            if (value == null || value is string) return new object[0];
            object[] direct = value as object[];
            if (direct != null) return direct;
            System.Collections.IEnumerable seq = value as System.Collections.IEnumerable;
            if (seq == null) return new object[0];
            List<object> list = new List<object>();
            foreach (object item in seq) list.Add(item);
            return list.ToArray();
        }

        private static string StyleColor(Dictionary<string, object> style, bool background)
        {
            if (style == null) return background ? "#FFFFFF" : "#000000";
            bool trans = Bool(style, "bgTrans");
            if (background && trans) return null;
            string mode = Json.String(style, "colorMode") ?? "k100";
            if (mode == "custom")
            {
                string hex = Json.String(style, background ? "bg" : "fg");
                string fallback = background ? "#FFFFFF" : "#000000";
                if (string.IsNullOrEmpty(hex)) return fallback;
                return System.Text.RegularExpressions.Regex.IsMatch(hex, "^#[0-9A-Fa-f]{6}$") ? hex : fallback;
            }
            return background ? "#FFFFFF" : "#000000";
        }

        // 统一计算「源内容 → 目标画布」的等比/拉伸/裁剪变换(单位: 源坐标 = 1/96 英寸)。
        // 未启用自定义尺寸时返回恒等变换, 调用方按原始尺寸出图。
        private static void ComputeFit(double srcW, double srcH, double dstW, double dstH, Dictionary<string, object> custom, out double sx, out double sy, out double dx, out double dy)
        {
            sx = 1; sy = 1; dx = 0; dy = 0;
            if (custom == null || !Bool(custom, "enabled")) return;
            double w = Math.Max(1e-6, srcW), h = Math.Max(1e-6, srcH);
            string fit = Json.String(custom, "fit") ?? "fit";
            if (fit == "stretch")
            {
                sx = dstW / w;
                sy = dstH / h;
                return;
            }
            double k = fit == "crop" ? Math.Max(dstW / w, dstH / h) : Math.Min(dstW / w, dstH / h);
            sx = k; sy = k;
            dx = (dstW - w * k) / 2.0;
            dy = (dstH - h * k) / 2.0;
        }

        // ---------------------------------------------------------------- SVG

        private static void WriteSvg(string path, object[] cells, Dictionary<string, object> style, Size? target, Dictionary<string, object> custom)
        {
            double srcW = 0, srcH = 0;
            for (int i = 0; i < cells.Length; i++)
            {
                Dictionary<string, object> item = CellItem(cells[i]);
                double x = CellX(cells[i]) + Json.Number(item, "width");
                double y = CellY(cells[i]) + Json.Number(item, "height");
                if (x > srcW) srcW = x;
                if (y > srcH) srcH = y;
            }
            srcW = Math.Max(1, srcW); srcH = Math.Max(1, srcH);
            double w = target != null ? target.Value.Width : srcW;
            double h = target != null ? target.Value.Height : srcH;
            double sx, sy, dx, dy;
            ComputeFit(srcW, srcH, w, h, custom, out sx, out sy, out dx, out dy);
            string fit = custom != null && Bool(custom, "enabled") ? (Json.String(custom, "fit") ?? "fit") : "fit";
            bool stretch = fit == "stretch";
            bool crop = fit == "crop";
            string fg = StyleColor(style, false);
            string bg = StyleColor(style, true);
            string fontFamily = style != null ? Json.String(style, "font") : null;
            if (string.IsNullOrEmpty(fontFamily)) fontFamily = "Arial";
            bool customEnabled = custom != null && Bool(custom, "enabled");
            bool customPx = customEnabled && (Json.String(custom, "unit") ?? "mm") == "px";
            string widthAttr = customPx ? F(w) : (customEnabled ? (F(Num(custom, "width", 50)) + "mm") : (F(w * MmPerUnit) + "mm"));
            string heightAttr = customPx ? F(h) : (customEnabled ? (F(Num(custom, "height", 30)) + "mm") : (F(h * MmPerUnit) + "mm"));
            StringBuilder sb = new StringBuilder();
            sb.Append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
            sb.Append("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 ").Append(F(w)).Append(' ').Append(F(h)).Append("\" width=\"").Append(widthAttr).Append("\" height=\"").Append(heightAttr).Append("\">\n");
            if (crop)
            {
                sb.Append("<defs><clipPath id=\"bc-clip\"><rect x=\"0\" y=\"0\" width=\"").Append(F(w)).Append("\" height=\"").Append(F(h)).Append("\"/></clipPath></defs>\n");
            }
            if (bg != null) sb.Append("<rect width=\"").Append(F(w)).Append("\" height=\"").Append(F(h)).Append("\" fill=\"").Append(bg).Append("\"/>\n");
            if (crop) sb.Append("<g clip-path=\"url(#bc-clip)\">\n");
            if (!stretch)
            {
                sb.Append("<g fill=\"").Append(fg).Append("\" stroke=\"none\"");
                if (sx != 1 || sy != 1 || dx != 0 || dy != 0)
                    sb.Append(" transform=\"translate(").Append(F(dx)).Append(' ').Append(F(dy)).Append(") scale(").Append(F(sx)).Append(' ').Append(F(sy)).Append(")\"");
                sb.Append(">\n");
                for (int i = 0; i < cells.Length; i++)
                {
                    AppendSvgCellGeometry(sb, cells[i]);
                    AppendSvgCellText(sb, cells[i], false, 1, 1, 0, 0, fontFamily);
                }
                sb.Append("</g>\n");
            }
            else
            {
                sb.Append("<g fill=\"").Append(fg).Append("\" stroke=\"none\" transform=\"translate(").Append(F(dx)).Append(' ').Append(F(dy)).Append(") scale(").Append(F(sx)).Append(' ').Append(F(sy)).Append(")\">\n");
                for (int i = 0; i < cells.Length; i++) AppendSvgCellGeometry(sb, cells[i]);
                sb.Append("</g>\n");
                sb.Append("<g fill=\"").Append(fg).Append("\" stroke=\"none\">\n");
                for (int i = 0; i < cells.Length; i++) AppendSvgCellText(sb, cells[i], true, sx, sy, dx, dy, fontFamily);
                sb.Append("</g>\n");
            }
            if (crop) sb.Append("</g>\n");
            sb.Append("</svg>\n");
            File.WriteAllText(path, sb.ToString(), new UTF8Encoding(false));
        }

        private static void AppendSvgCellGeometry(StringBuilder sb, object cellObj)
        {
            Dictionary<string, object> item = CellItem(cellObj);
            double ox = CellX(cellObj), oy = CellY(cellObj);
            object[] bars = ArrayOf(item, "bars");
            for (int i = 0; i < bars.Length; i++)
            {
                object[] r = ToArray(bars[i]);
                if (r.Length < 4) continue;
                sb.Append("<rect x=\"").Append(F(Convert.ToDouble(r[0], Inv) + ox)).Append("\" y=\"").Append(F(Convert.ToDouble(r[1], Inv) + oy))
                  .Append("\" width=\"").Append(F(Convert.ToDouble(r[2], Inv))).Append("\" height=\"").Append(F(Convert.ToDouble(r[3], Inv))).Append("\"/>\n");
            }
            object[] shapes = ArrayOf(item, "shapes");
            for (int i = 0; i < shapes.Length; i++)
            {
                object[] subs = ToArray(shapes[i]);
                if (subs.Length == 0) continue;
                StringBuilder d = new StringBuilder();
                for (int j = 0; j < subs.Length; j++)
                {
                    object[] pts = ToArray(subs[j]);
                    if (pts.Length == 0) continue;
                    bool started = false;
                    for (int k = 0; k < pts.Length; k++)
                    {
                        object[] p = ToArray(pts[k]);
                        if (p.Length < 2) continue;
                        d.Append(started ? "L" : "M").Append(F(Convert.ToDouble(p[0], Inv) + ox)).Append(' ').Append(F(Convert.ToDouble(p[1], Inv) + oy));
                        started = true;
                    }
                    if (started) d.Append('Z');
                }
                if (d.Length > 0) sb.Append("<path fill-rule=\"evenodd\" d=\"").Append(d).Append("\"/>\n");
            }
        }

        private static void AppendSvgCellText(StringBuilder sb, object cellObj, bool textTransform, double sx, double sy, double dx, double dy, string fontFamily)
        {
            Dictionary<string, object> item = CellItem(cellObj);
            double ox = CellX(cellObj), oy = CellY(cellObj);
            double minScale = Math.Min(sx, sy);
            object[] texts = ArrayOf(item, "texts");
            for (int i = 0; i < texts.Length; i++)
            {
                Dictionary<string, object> t = texts[i] as Dictionary<string, object>;
                if (t == null) continue;
                string content = Json.String(t, "text") ?? "";
                string anchor = Json.String(t, "anchor") ?? "middle";
                double x = Num(t, "x", 0) + ox, y = Num(t, "y", 0) + oy;
                double size = Num(t, "size", 12);
                double gap = Num(t, "gap", 0);
                if (textTransform)
                {
                    x = x * sx + dx;
                    y = y * sy + dy;
                    size *= minScale;
                    gap *= minScale;
                }
                sb.Append("<text x=\"").Append(F(x)).Append("\" y=\"").Append(F(y)).Append("\" text-anchor=\"")
                  .Append(anchor == "start" ? "start" : (anchor == "end" ? "end" : "middle")).Append("\" font-family=\"").Append(EscapeXml(fontFamily)).Append("\" font-size=\"").Append(F(size)).Append('"');
                if (Bool(t, "bold")) sb.Append(" font-weight=\"bold\"");
                if (Bool(t, "italic")) sb.Append(" font-style=\"italic\"");
                if (gap != 0) sb.Append(" letter-spacing=\"").Append(F(gap)).Append('"');
                double rot = Num(t, "rotate", 0);
                if (rot != 0) sb.Append(" transform=\"rotate(").Append(F(rot)).Append(' ').Append(F(x)).Append(' ').Append(F(y)).Append(")\"");
                sb.Append('>').Append(EscapeXml(content)).Append("</text>\n");
            }
        }

        private static string F(double v)
        {
            return Math.Round(v, 3).ToString("0.###", Inv);
        }

        private static string EscapeXml(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            StringBuilder sb = new StringBuilder(s.Length);
            for (int i = 0; i < s.Length; i++)
            {
                char c = s[i];
                if (c == '&') sb.Append("&amp;");
                else if (c == '<') sb.Append("&lt;");
                else if (c == '>') sb.Append("&gt;");
                else if (c == '"') sb.Append("&quot;");
                else if (c == '\'') sb.Append("&apos;");
                else if (c == '\t' || c == '\n' || c == '\r' || (c >= 0x20 && c <= 0xD7FF) || (c >= 0xE000 && c <= 0xFFFD))
                    sb.Append(c);
                else if (char.IsHighSurrogate(c) && i + 1 < s.Length && char.IsLowSurrogate(s[i + 1]))
                {
                    sb.Append(c);
                    sb.Append(s[i + 1]);
                    i++;
                }
            }
            return sb.ToString();
        }

        // ---------------------------------------------------------------- 位图

        private static void WritePng(string path, object[] cells, Dictionary<string, object> style, Size? target, Dictionary<string, object> custom)
        {
            bool transparent = StyleColor(style, true) == null;
            using (Bitmap bmp = RenderBitmap(cells, style, target, custom, 300, transparent))
            {
                bmp.Save(path, ImageFormat.Png);
            }
        }

        private static void WriteJpg(string path, object[] cells, Dictionary<string, object> style, Size? target, Dictionary<string, object> custom)
        {
            using (Bitmap bmp = RenderBitmap(cells, style, target, custom, 300, false))
            {
                SaveJpeg(bmp, path, 300);
            }
        }

        private static Bitmap RenderBitmap(object[] cells, Dictionary<string, object> style, Size? target, Dictionary<string, object> custom, int dpi, bool transparent)
        {
            double srcW = 1, srcH = 1;
            for (int i = 0; i < cells.Length; i++)
            {
                Dictionary<string, object> item = CellItem(cells[i]);
                double x = CellX(cells[i]) + Json.Number(item, "width");
                double y = CellY(cells[i]) + Json.Number(item, "height");
                if (x > srcW) srcW = x;
                if (y > srcH) srcH = y;
            }
            srcW = Math.Max(1, srcW); srcH = Math.Max(1, srcH);
            double w = target != null ? target.Value.Width : srcW;
            double h = target != null ? target.Value.Height : srcH;
            double sx, sy, dx, dy;
            ComputeFit(srcW, srcH, w, h, custom, out sx, out sy, out dx, out dy);
            bool customPx = custom != null && Bool(custom, "enabled") && (Json.String(custom, "unit") ?? "mm") == "px";
            double k = customPx ? 1.0 : (dpi / 96.0);
            int bmpW = Math.Max(1, (int)Math.Ceiling(w * k));
            int bmpH = Math.Max(1, (int)Math.Ceiling(h * k));
            if (bmpW > 24000 || bmpH > 24000 || (long)bmpW * (long)bmpH > 120000000L)
                throw new Exception("导出位图尺寸过大（" + bmpW + "×" + bmpH + " px），请缩小画布尺寸或降低分辨率。");
            PixelFormat pf = transparent ? PixelFormat.Format32bppArgb : PixelFormat.Format24bppRgb;
            Bitmap bmp = new Bitmap(bmpW, bmpH, pf);
            bmp.SetResolution(dpi, dpi);
            using (Graphics g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.None;
                g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAlias;
                g.PixelOffsetMode = PixelOffsetMode.Half;
                g.CompositingQuality = CompositingQuality.HighSpeed;
                g.InterpolationMode = InterpolationMode.NearestNeighbor;
                if (transparent) g.Clear(Color.Transparent);
                else
                {
                    string bg = StyleColor(style, true);
                    g.Clear(bg == null ? Color.White : ParseHex(bg, Color.White));
                }
                using (Brush brush = new SolidBrush(ParseHex(StyleColor(style, false), Color.Black)))
                using (FontFamily family = ResolveFontFamily(style))
                {
                    GraphicsState geomState = g.Save();
                    g.TranslateTransform((float)(dx * k), (float)(dy * k));
                    g.ScaleTransform((float)(sx * k), (float)(sy * k));
                    for (int i = 0; i < cells.Length; i++)
                    {
                        DrawCellGeometry(g, cells[i], brush);
                    }
                    g.Restore(geomState);
                    for (int i = 0; i < cells.Length; i++)
                    {
                        DrawCellText(g, cells[i], brush, family, dx, dy, sx, sy, k);
                    }
                }
            }
            return bmp;
        }

        private static FontFamily ResolveFontFamily(Dictionary<string, object> style)
        {
            string name = style == null ? null : Json.String(style, "font");
            try
            {
                if (!string.IsNullOrEmpty(name))
                {
                    FontFamily family = new FontFamily(name);
                    return family;
                }
            }
            catch (Exception) { }
            return FontFamily.GenericSansSerif;
        }

        private static void DrawCellGeometry(Graphics g, object cellObj, Brush brush)
        {
            Dictionary<string, object> item = CellItem(cellObj);
            double ox = CellX(cellObj), oy = CellY(cellObj);
            object[] bars = ArrayOf(item, "bars");
            for (int i = 0; i < bars.Length; i++)
            {
                object[] r = ToArray(bars[i]);
                if (r.Length < 4) continue;
                g.FillRectangle(brush,
                    (float)(Convert.ToDouble(r[0], Inv) + ox), (float)(Convert.ToDouble(r[1], Inv) + oy),
                    (float)Convert.ToDouble(r[2], Inv), (float)Convert.ToDouble(r[3], Inv));
            }
            object[] shapes = ArrayOf(item, "shapes");
            for (int i = 0; i < shapes.Length; i++)
            {
                object[] subs = ToArray(shapes[i]);
                if (subs.Length == 0) continue;
                using (GraphicsPath path = new GraphicsPath(FillMode.Alternate))
                {
                    for (int j = 0; j < subs.Length; j++)
                    {
                        object[] pts = ToArray(subs[j]);
                        if (pts.Length < 3) continue;
                        PointF[] points = new PointF[pts.Length];
                        int valid = 0;
                        for (int k = 0; k < pts.Length; k++)
                        {
                            object[] p = ToArray(pts[k]);
                            if (p.Length < 2) continue;
                            points[valid++] = new PointF((float)(Convert.ToDouble(p[0], Inv) + ox), (float)(Convert.ToDouble(p[1], Inv) + oy));
                        }
                        if (valid < 3) continue;
                        if (valid != points.Length)
                        {
                            PointF[] trimmed = new PointF[valid];
                            Array.Copy(points, trimmed, valid);
                            points = trimmed;
                        }
                        path.AddPolygon(points);
                    }
                    if (path.PointCount > 0) g.FillPath(brush, path);
                }
            }
        }

        private static float MeasureTextLine(Graphics g, string content, Font font, float gap)
        {
            if (gap == 0f) return g.MeasureString(content, font, PointF.Empty, StringFormat.GenericTypographic).Width;
            float total = 0f;
            using (StringFormat sf = (StringFormat)StringFormat.GenericTypographic.Clone())
            {
                sf.FormatFlags |= StringFormatFlags.MeasureTrailingSpaces;
                for (int i = 0; i < content.Length; i++)
                {
                    total += g.MeasureString(content.Substring(i, 1), font, PointF.Empty, sf).Width;
                    if (i < content.Length - 1) total += gap;
                }
            }
            return total;
        }

        private static void DrawTextLine(Graphics g, string content, Font font, Brush brush, float x, float y, float gap)
        {
            if (gap == 0f)
            {
                g.DrawString(content, font, brush, x, y, StringFormat.GenericTypographic);
                return;
            }
            float cx = x;
            using (StringFormat sf = (StringFormat)StringFormat.GenericTypographic.Clone())
            {
                sf.FormatFlags |= StringFormatFlags.MeasureTrailingSpaces;
                for (int i = 0; i < content.Length; i++)
                {
                    string ch = content.Substring(i, 1);
                    g.DrawString(ch, font, brush, cx, y, sf);
                    cx += g.MeasureString(ch, font, PointF.Empty, sf).Width + gap;
                }
            }
        }

        private static void DrawCellText(Graphics g, object cellObj, Brush brush, FontFamily family, double dx, double dy, double sx, double sy, double dpiScale)
        {
            Dictionary<string, object> item = CellItem(cellObj);
            double ox = CellX(cellObj), oy = CellY(cellObj);
            double minScale = Math.Min(sx, sy);
            object[] texts = ArrayOf(item, "texts");
            for (int i = 0; i < texts.Length; i++)
            {
                Dictionary<string, object> t = texts[i] as Dictionary<string, object>;
                if (t == null) continue;
                string content = Json.String(t, "text") ?? "";
                if (content.Length == 0) continue;
                double size = Math.Max(4, Num(t, "size", 12)) * minScale * dpiScale;
                FontStyle fs = ResolveFontStyle(family, Bool(t, "bold"), Bool(t, "italic"));
                using (Font font = new Font(family, (float)size, fs, GraphicsUnit.Pixel))
                {
                    string anchor = Json.String(t, "anchor") ?? "middle";
                    double rot = Num(t, "rotate", 0);
                    // 锚点始终在未旋转坐标系里计算, 旋转只改变绘制方向, 不改变落点。
                    float ax = (float)(((Num(t, "x", 0) + ox) * sx + dx) * dpiScale);
                    float ay = (float)(((Num(t, "y", 0) + oy) * sy + dy) * dpiScale);
                    float gap = (float)(Num(t, "gap", 0) * minScale * dpiScale);
                    float width = MeasureTextLine(g, content, font, gap);
                    float lx = 0f;
                    if (anchor == "middle") lx = -width / 2f;
                    else if (anchor == "end") lx = -width;
                    // 文字的 y 是基线, DrawString 的原点在字形左上角, 上移一个 ascent。
                    float ascent = (float)size * family.GetCellAscent(fs) / Math.Max(1f, (float)family.GetEmHeight(fs));
                    Matrix saved = g.Transform;
                    try
                    {
                        if (rot != 0)
                        {
                            g.TranslateTransform(ax, ay);
                            g.RotateTransform((float)rot);
                            DrawTextLine(g, content, font, brush, lx, -ascent, gap);
                        }
                        else
                        {
                            DrawTextLine(g, content, font, brush, ax + lx, ay - ascent, gap);
                        }
                    }
                    finally
                    {
                        g.Transform = saved;
                        saved.Dispose();
                    }
                }
            }
        }

        // 字体不一定带粗体/斜体字形, 不可用时逐级回退, 避免 Font 构造抛异常导致文字整体丢失。
        private static FontStyle ResolveFontStyle(FontFamily family, bool bold, bool italic)
        {
            FontStyle wanted = FontStyle.Regular;
            if (bold) wanted |= FontStyle.Bold;
            if (italic) wanted |= FontStyle.Italic;
            try
            {
                if (family.IsStyleAvailable(wanted)) return wanted;
                if (bold && italic && family.IsStyleAvailable(FontStyle.Bold)) return FontStyle.Bold;
                if (bold && italic && family.IsStyleAvailable(FontStyle.Italic)) return FontStyle.Italic;
                if (bold && family.IsStyleAvailable(FontStyle.Bold)) return FontStyle.Bold;
                if (italic && family.IsStyleAvailable(FontStyle.Italic)) return FontStyle.Italic;
                if (family.IsStyleAvailable(FontStyle.Regular)) return FontStyle.Regular;
                FontStyle[] fallbacks = new FontStyle[] {
                    FontStyle.Bold, FontStyle.Italic, FontStyle.Bold | FontStyle.Italic
                };
                for (int i = 0; i < fallbacks.Length; i++)
                {
                    if (family.IsStyleAvailable(fallbacks[i])) return fallbacks[i];
                }
            }
            catch (Exception)
            {
                // 枚举失败时退回常规字重, 由 GDI+ 自行选择最接近的字形。
            }
            return FontStyle.Regular;
        }

        private static Color ParseHex(string hex, Color fallback)
        {
            if (string.IsNullOrEmpty(hex)) return fallback;
            string s = hex.TrimStart('#');
            if (s.Length != 6) return fallback;
            try
            {
                int r = int.Parse(s.Substring(0, 2), NumberStyles.HexNumber, Inv);
                int g = int.Parse(s.Substring(2, 2), NumberStyles.HexNumber, Inv);
                int b = int.Parse(s.Substring(4, 2), NumberStyles.HexNumber, Inv);
                return Color.FromArgb(r, g, b);
            }
            catch (Exception) { return fallback; }
        }

        private static void SaveJpeg(Bitmap bmp, string path, int dpi)
        {
            ImageCodecInfo encoder = null;
            foreach (ImageCodecInfo info in ImageCodecInfo.GetImageEncoders())
            {
                if (info.FormatID == ImageFormat.Jpeg.Guid) { encoder = info; break; }
            }
            using (EncoderParameters parameters = new EncoderParameters(2))
            using (EncoderParameter pQuality = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 95L))
            using (EncoderParameter pDepth = new EncoderParameter(System.Drawing.Imaging.Encoder.ColorDepth, 24L))
            {
                parameters.Param[0] = pQuality;
                parameters.Param[1] = pDepth;
                bmp.SetResolution(dpi, dpi);
                if (encoder != null) bmp.Save(path, encoder, parameters);
                else bmp.Save(path, ImageFormat.Jpeg);
            }
        }

        // ---------------------------------------------------------------- PDF

        private static void WritePdf(string path, object[] cells, Dictionary<string, object> style, Size? target, Dictionary<string, object> custom)
        {
            WritePdfInternal(path, new List<object[]> { cells }, style, target, custom);
        }

        private static void WritePdfMulti(string path, object[] items, Dictionary<string, object> style, Size? target, Dictionary<string, object> custom)
        {
            List<object[]> pages = new List<object[]>();
            for (int i = 0; i < items.Length; i++)
            {
                Dictionary<string, object> item = items[i] as Dictionary<string, object>;
                pages.Add(new object[] { new Dictionary<string, object> { { "item", item }, { "x", 0.0 }, { "y", 0.0 } } });
            }
            WritePdfInternal(path, pages, style, target, custom);
        }

        private static void WritePdfInternal(string path, List<object[]> pages, Dictionary<string, object> style, Size? target, Dictionary<string, object> custom)
        {
            List<string> contents = new List<string>();
            List<SizeF> pageSizes = new List<SizeF>();
            for (int p = 0; p < pages.Count; p++)
            {
                object[] cells = pages[p];
                double w = 1, h = 1;
                for (int i = 0; i < cells.Length; i++)
                {
                    Dictionary<string, object> item = CellItem(cells[i]);
                    double x = CellX(cells[i]) + Json.Number(item, "width");
                    double y = CellY(cells[i]) + Json.Number(item, "height");
                    if (x > w) w = x;
                    if (y > h) h = y;
                }
                double pw = (target != null ? target.Value.Width : w) * PtPerUnit;
                double ph = (target != null ? target.Value.Height : h) * PtPerUnit;
                pageSizes.Add(new SizeF((float)pw, (float)ph));
                contents.Add(BuildPdfContent(cells, style, w, h, pw, ph, custom));
            }

            using (FileStream stream = new FileStream(path, FileMode.Create, FileAccess.Write))
            {
                List<long> offsets = new List<long>();
                Action<string> write = delegate(string s)
                {
                    byte[] bytes = Encoding.UTF8.GetBytes(s);
                    stream.Write(bytes, 0, bytes.Length);
                };
                write("%PDF-1.4\n%\u00E2\u00E3\u00CF\u00D3\n");
                int objCount = 2 + pages.Count * 2;
                offsets.Add(0); // 占位: 对象号 0
                // 1: Catalog, 2: Pages
                List<string> objects = new List<string>();
                objects.Add("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
                StringBuilder kids = new StringBuilder();
                for (int i = 0; i < pages.Count; i++) kids.Append((3 + i * 2).ToString(Inv)).Append(" 0 R ");
                objects.Add("2 0 obj\n<< /Type /Pages /Count " + pages.Count.ToString(Inv) + " /Kids [" + kids.ToString().Trim() + "] >>\nendobj\n");
                for (int i = 0; i < pages.Count; i++)
                {
                    int pageObj = 3 + i * 2;
                    int contentObj = pageObj + 1;
                    SizeF ps = i < pageSizes.Count ? pageSizes[i] : new SizeF(1, 1);
                    objects.Add(pageObj.ToString(Inv) + " 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + F(ps.Width) + " " + F(ps.Height) + "] /Resources << /ProcSet [/PDF] >> /Contents " + contentObj.ToString(Inv) + " 0 R >>\nendobj\n");
                    string content = contents[i];
                    objects.Add(contentObj.ToString(Inv) + " 0 obj\n<< /Length " + Encoding.UTF8.GetByteCount(content).ToString(Inv) + " >>\nstream\n" + content + "\nendstream\nendobj\n");
                }
                for (int i = 0; i < objects.Count; i++)
                {
                    while (offsets.Count <= i + 1) offsets.Add(0);
                    offsets[i + 1] = stream.Position;
                    write(objects[i]);
                }
                long xref = stream.Position;
                StringBuilder sb = new StringBuilder();
                sb.Append("xref\n0 ").Append((objCount + 1).ToString(Inv)).Append('\n');
                sb.Append("0000000000 65535 f \n");
                for (int i = 1; i <= objCount; i++)
                {
                    long off = i < offsets.Count ? offsets[i] : 0;
                    sb.Append(off.ToString("D10", Inv)).Append(" 00000 n \n");
                }
                sb.Append("trailer\n<< /Size ").Append((objCount + 1).ToString(Inv)).Append(" /Root 1 0 R >>\nstartxref\n").Append(xref.ToString(Inv)).Append("\n%%EOF\n");
                write(sb.ToString());
            }
        }

        private static string BuildPdfContent(object[] cells, Dictionary<string, object> style, double srcW, double srcH, double pageW, double pageH, Dictionary<string, object> custom)
        {
            using (FontFamily family = ResolveFontFamily(style))
            {
                return BuildPdfContentCore(cells, style, srcW, srcH, pageW, pageH, custom, family);
            }
        }

        private static string BuildPdfContentCore(object[] cells, Dictionary<string, object> style, double srcW, double srcH, double pageW, double pageH, Dictionary<string, object> custom, FontFamily family)
        {
            StringBuilder sb = new StringBuilder();
            bool k100 = style == null || (Json.String(style, "colorMode") ?? "k100") != "custom";
            string bg = StyleColor(style, true);
            if (bg != null)
            {
                if (k100)
                {
                    sb.Append("0 0 0 0 k\n");
                    sb.Append("0 0 ").Append(F(pageW)).Append(' ').Append(F(pageH)).Append(" re f\n");
                }
                else
                {
                    Color c = ParseHex(bg, Color.White);
                    sb.Append(F(c.R / 255.0)).Append(' ').Append(F(c.G / 255.0)).Append(' ').Append(F(c.B / 255.0)).Append(" rg\n");
                    sb.Append("0 0 ").Append(F(pageW)).Append(' ').Append(F(pageH)).Append(" re f\n");
                }
            }
            if (k100) sb.Append("0 0 0 1 k\n");
            else
            {
                Color c = ParseHex(StyleColor(style, false), Color.Black);
                sb.Append(F(c.R / 255.0)).Append(' ').Append(F(c.G / 255.0)).Append(' ').Append(F(c.B / 255.0)).Append(" rg\n");
            }
            string fit = custom != null && Bool(custom, "enabled") ? (Json.String(custom, "fit") ?? "fit") : "fit";
            if (fit == "crop")
            {
                sb.Append("0 0 ").Append(F(pageW)).Append(' ').Append(F(pageH)).Append(" re W n\n");
            }

            double scaleX, scaleY, dx, dy;
            ComputeFit(srcW * PtPerUnit, srcH * PtPerUnit, pageW, pageH, custom, out scaleX, out scaleY, out dx, out dy);

            for (int i = 0; i < cells.Length; i++)
            {
                Dictionary<string, object> item = CellItem(cells[i]);
                double ox = CellX(cells[i]), oy = CellY(cells[i]);
                object[] bars = ArrayOf(item, "bars");
                for (int j = 0; j < bars.Length; j++)
                {
                    object[] r = ToArray(bars[j]);
                    if (r.Length < 4) continue;
                    double x = (Convert.ToDouble(r[0], Inv) + ox) * PtPerUnit * scaleX + dx;
                    double y = pageH - ((Convert.ToDouble(r[1], Inv) + oy) * PtPerUnit * scaleY + dy);
                    double w = Convert.ToDouble(r[2], Inv) * PtPerUnit * scaleX;
                    double h = Convert.ToDouble(r[3], Inv) * PtPerUnit * scaleY;
                    sb.Append(F(x)).Append(' ').Append(F(y - h)).Append(' ').Append(F(w)).Append(' ').Append(F(h)).Append(" re f\n");
                }
                object[] shapes = ArrayOf(item, "shapes");
                for (int j = 0; j < shapes.Length; j++)
                {
                    object[] subs = ToArray(shapes[j]);
                    if (subs.Length == 0) continue;
                    bool any = false;
                    for (int k = 0; k < subs.Length; k++)
                    {
                        object[] pts = ToArray(subs[k]);
                        if (pts.Length < 3) continue;
                        bool startedPt = false;
                        for (int m = 0; m < pts.Length; m++)
                        {
                            object[] pt = ToArray(pts[m]);
                            if (pt.Length < 2) continue;
                            double px = (Convert.ToDouble(pt[0], Inv) + ox) * PtPerUnit * scaleX + dx;
                            double py = pageH - ((Convert.ToDouble(pt[1], Inv) + oy) * PtPerUnit * scaleY + dy);
                            sb.Append(F(px)).Append(' ').Append(F(py)).Append(startedPt ? " l\n" : " m\n");
                            startedPt = true;
                        }
                        if (startedPt)
                        {
                            sb.Append("h\n");
                            any = true;
                        }
                    }
                    if (any) sb.Append("f*\n");
                }
                object[] texts = ArrayOf(item, "texts");
                for (int j = 0; j < texts.Length; j++)
                {
                    Dictionary<string, object> t = texts[j] as Dictionary<string, object>;
                    if (t == null) continue;
                    string content = Json.String(t, "text") ?? "";
                    if (content.Length == 0) continue;
                    double size = Num(t, "size", 12) * PtPerUnit * Math.Min(scaleX, scaleY);
                    double tx = (Num(t, "x", 0) + ox) * PtPerUnit * scaleX + dx;
                    double ty = pageH - ((Num(t, "y", 0) + oy) * PtPerUnit * scaleY + dy);
                    double gapPt = Num(t, "gap", 0) * PtPerUnit * Math.Min(scaleX, scaleY);
                    AppendPdfText(sb, content, tx, ty, size, Json.String(t, "anchor") ?? "middle", family,
                        Bool(t, "bold"), Bool(t, "italic"), Num(t, "rotate", 0), gapPt);
                }
            }
            return sb.ToString();
        }

        // 文字转为字形轮廓曲线, 避免 PDF 字体嵌入与中文缺字问题。
        // GDI+ 把一个闭合轮廓打平成连续点, PathTypes 低位区分 Start/Line/Bezier, 0x80 位标记子路径结束。
        private static void AppendPdfText(StringBuilder sb, string text, double x, double y, double sizePx, string anchor, FontFamily family, bool bold, bool italic, double rotate, double gapPt)
        {
            if (string.IsNullOrEmpty(text)) return;
            float unit = (float)Math.Max(0.5, sizePx);
            FontStyle fs = ResolveFontStyle(family, bold, italic);
            try
            {
                using (GraphicsPath path = new GraphicsPath())
                {
                    // 以基线为原点排版: AddString 的原点落在字形左上角, 上移一个 ascent 才能对齐基线。
                    float ascent = unit * family.GetCellAscent(fs) / Math.Max(1f, (float)family.GetEmHeight(fs));
                    if (gapPt == 0)
                    {
                        path.AddString(text, family, (int)fs, unit, new PointF(0, -ascent), StringFormat.GenericTypographic);
                    }
                    else
                    {
                        float advanceGap = (float)gapPt;
                        using (Bitmap measureBmp = new Bitmap(1, 1))
                        using (Graphics mg = Graphics.FromImage(measureBmp))
                        using (Font mf = new Font(family, unit, fs, GraphicsUnit.Pixel))
                        using (StringFormat msf = (StringFormat)StringFormat.GenericTypographic.Clone())
                        {
                            msf.FormatFlags |= StringFormatFlags.MeasureTrailingSpaces;
                            float cursor = 0f;
                            for (int ci = 0; ci < text.Length; ci++)
                            {
                                string ch = text.Substring(ci, 1);
                                float cw = mg.MeasureString(ch, mf, PointF.Empty, msf).Width;
                                if (ch != " " && ch != "\t")
                                    path.AddString(ch, family, (int)fs, unit, new PointF(cursor, -ascent), StringFormat.GenericTypographic);
                                cursor += cw + advanceGap;
                            }
                        }
                    }
                    if (path.PointCount == 0) return;
                    // 锚点修正必须在未旋转的局部坐标系里做, 否则旋转后 width 已变成字高, 会算成水平错位。
                    RectangleF bounds = path.GetBounds();
                    float offX = 0f;
                    if (anchor == "middle") offX = -(bounds.Left + bounds.Width / 2f);
                    else if (anchor == "end") offX = -bounds.Right;
                    if (offX != 0f || rotate != 0)
                    {
                        using (Matrix transform = new Matrix())
                        {
                            if (offX != 0f) transform.Translate(offX, 0f, MatrixOrder.Append);
                            // 轮廓先按屏幕坐标系(y 向下)旋转, 再输出时取反 y; 因此 Rotate 用原值即可保持与 SVG 一致。
                            if (rotate != 0) transform.Rotate((float)rotate, MatrixOrder.Append);
                            path.Transform(transform);
                        }
                    }
                    PointF[] pts = path.PathPoints;
                    byte[] types = path.PathTypes;
                    int i = 0;
                    while (i < pts.Length)
                    {
                        byte kind = (byte)(types[i] & 0x07);
                        if (kind == (byte)PathPointType.Start)
                        {
                            sb.Append(F(pts[i].X + x)).Append(' ').Append(F(-pts[i].Y + y)).Append(" m\n");
                            i++;
                        }
                        else if (kind == (byte)PathPointType.Line)
                        {
                            sb.Append(F(pts[i].X + x)).Append(' ').Append(F(-pts[i].Y + y)).Append(" l\n");
                            if ((types[i] & 0x80) != 0) sb.Append("h\n");
                            i++;
                        }
                        else if (kind == (byte)PathPointType.Bezier && i + 2 < pts.Length)
                        {
                            sb.Append(F(pts[i].X + x)).Append(' ').Append(F(-pts[i].Y + y)).Append(' ')
                              .Append(F(pts[i + 1].X + x)).Append(' ').Append(F(-pts[i + 1].Y + y)).Append(' ')
                              .Append(F(pts[i + 2].X + x)).Append(' ').Append(F(-pts[i + 2].Y + y)).Append(" c\n");
                            if ((types[i + 2] & 0x80) != 0) sb.Append("h\n");
                            i += 3;
                        }
                        else i++;
                    }
                    // 与 GDI+ GraphicsPath 的 FillMode.Alternate 一致, 用偶偶填充保留字形内洞。
                    sb.Append("f*\n");
                }
            }
            catch (Exception)
            {
                // 字体轮廓失败时至少保持其他图元正确。
            }
        }

        // ---------------------------------------------------------------- XLSX

        private static void WriteXlsx(string path, object[] items, Dictionary<string, object> style)
        {
            List<string> headers = new List<string> { "序号", "码制", "原始数据", "可读文本", "宽度(mm)", "高度(mm)" };
            List<string[]> rows = new List<string[]>();
            for (int i = 0; i < items.Length; i++)
            {
                Dictionary<string, object> item = items[i] as Dictionary<string, object>;
                if (item == null) continue;
                rows.Add(new string[] {
                    (i + 1).ToString(Inv),
                    Json.String(item, "key") ?? "",
                    Json.String(item, "rawText") ?? "",
                    Json.String(item, "displayText") ?? "",
                    F(Json.Number(item, "widthMm")),
                    F(Json.Number(item, "heightMm"))
                });
            }

            using (FileStream stream = new FileStream(path, FileMode.Create, FileAccess.Write))
            using (ZipArchive zip = new ZipArchive(stream, ZipArchiveMode.Create))
            {
                AddZipEntry(zip, "[Content_Types].xml", "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/><Override PartName=\"/xl/worksheets/sheet1.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/><Override PartName=\"/xl/sharedStrings.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml\"/><Override PartName=\"/xl/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml\"/></Types>");
                AddZipEntry(zip, "_rels/.rels", "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"xl/workbook.xml\"/></Relationships>");
                AddZipEntry(zip, "xl/_rels/workbook.xml.rels", "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet1.xml\"/><Relationship Id=\"rId2\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings\" Target=\"sharedStrings.xml\"/><Relationship Id=\"rId3\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles\" Target=\"styles.xml\"/></Relationships>");
                AddZipEntry(zip, "xl/workbook.xml", "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<workbook xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\"><sheets><sheet name=\"条码明细\" sheetId=\"1\" r:id=\"rId1\"/></sheets></workbook>");
                AddZipEntry(zip, "xl/styles.xml", "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<styleSheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><fonts count=\"1\"><font><sz val=\"11\"/><name val=\"Calibri\"/></font></fonts><fills count=\"1\"><fill><patternFill patternType=\"none\"/></fill></fills><borders count=\"1\"><border/></borders><cellStyleXfs count=\"1\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\"/></cellStyleXfs><cellXfs count=\"1\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\"/></cellXfs></styleSheet>");

                List<string> strings = new List<string>();
                Dictionary<string, int> stringIndex = new Dictionary<string, int>(StringComparer.Ordinal);
                StringBuilder sheet = new StringBuilder();
                int totalRefs = 0;
                sheet.Append("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><cols><col min=\"1\" max=\"").Append(Math.Max(1, headers.Count).ToString(Inv)).Append("\" width=\"22\" customWidth=\"1\"/></cols><sheetData>");
                sheet.Append("<row r=\"1\">");
                for (int c = 0; c < headers.Count; c++)
                {
                    int idx = Intern(strings, stringIndex, headers[c]);
                    totalRefs++;
                    sheet.Append("<c r=\"").Append(ColumnName(c)).Append("1\" t=\"s\"><v>").Append(idx.ToString(Inv)).Append("</v></c>");
                }
                sheet.Append("</row>");
                for (int r = 0; r < rows.Count; r++)
                {
                    sheet.Append("<row r=\"").Append((r + 2).ToString(Inv)).Append("\">");
                    string[] row = rows[r];
                    for (int c = 0; c < row.Length; c++)
                    {
                        int idx = Intern(strings, stringIndex, row[c]);
                        totalRefs++;
                        sheet.Append("<c r=\"").Append(ColumnName(c)).Append((r + 2).ToString(Inv)).Append("\" t=\"s\"><v>")
                             .Append(idx.ToString(Inv)).Append("</v></c>");
                    }
                    sheet.Append("</row>");
                }
                sheet.Append("</sheetData></worksheet>");
                AddZipEntry(zip, "xl/worksheets/sheet1.xml", sheet.ToString());

                StringBuilder shared = new StringBuilder();
                shared.Append("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<sst xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" count=\"")
                      .Append(totalRefs.ToString(Inv)).Append("\" uniqueCount=\"").Append(strings.Count.ToString(Inv)).Append("\">");
                for (int i = 0; i < strings.Count; i++)
                    shared.Append("<si><t xml:space=\"preserve\">").Append(EscapeXml(strings[i])).Append("</t></si>");
                shared.Append("</sst>");
                AddZipEntry(zip, "xl/sharedStrings.xml", shared.ToString());
            }
        }

        private static int Intern(List<string> list, Dictionary<string, int> index, string value)
        {
            string v = value ?? "";
            int found;
            if (index.TryGetValue(v, out found)) return found;
            int id = list.Count;
            list.Add(v);
            index[v] = id;
            return id;
        }

        private static void AddZipEntry(ZipArchive zip, string name, string content)
        {
            ZipArchiveEntry entry = zip.CreateEntry(name, CompressionLevel.Optimal);
            using (Stream stream = entry.Open())
            {
                byte[] bytes = Encoding.UTF8.GetBytes(content);
                stream.Write(bytes, 0, bytes.Length);
            }
        }

        // ---------------------------------------------------------------- AI / PSD 任务

        // 只计算文件名、尺寸与画板信息, 实际绘制由 host/barcode.jsx 在 Illustrator 内完成。
        public static object PrepareAiPsdJobs(Dictionary<string, object> payload)
        {
            string folder = Json.String(payload, "folder");
            string format = (Json.String(payload, "format") ?? "ai").ToLowerInvariant();
            string template = Json.String(payload, "template") ?? "{name}-{index:3}";
            string mode = Json.String(payload, "mode") ?? "layout";
            object[] items = Json.Array(payload, "items");
            Dictionary<string, object> custom = payload.ContainsKey("customSize") ? payload["customSize"] as Dictionary<string, object> : null;
            int columns = payload.ContainsKey("columns") ? Convert.ToInt32(payload["columns"], Inv) : 1;
            double gapX = payload.ContainsKey("gapX") ? Convert.ToDouble(payload["gapX"], Inv) : 0;
            double gapY = payload.ContainsKey("gapY") ? Convert.ToDouble(payload["gapY"], Inv) : 0;
            if (string.IsNullOrEmpty(folder)) throw new Exception("请先选择导出文件夹。");
            if (items.Length == 0) throw new Exception("没有可导出的条码。");
            Directory.CreateDirectory(folder);

            List<object> jobs = new List<object>();
            bool single = mode == "single";
            if (single)
            {
                for (int i = 0; i < items.Length; i++)
                {
                    Dictionary<string, object> item = items[i] as Dictionary<string, object>;
                    Size size = OutputSize(item, custom);
                    bool aiPx = custom != null && Bool(custom, "enabled") && (Json.String(custom, "unit") ?? "mm") == "px";
                    string baseName = FormatFileNameCore(template, DefName(item), Json.String(item, "displayText") ?? "", i + 1, i + 1, items.Length, size, format, aiPx);
                    string path = UniquePath(folder, baseName, format);
                    jobs.Add(new Dictionary<string, object> {
                        { "path", path },
                        { "width", size.Width },
                        { "height", size.Height },
                        { "srcW", Math.Max(1.0, Json.Number(item, "width")) },
                        { "srcH", Math.Max(1.0, Json.Number(item, "height")) },
                        { "cells", new object[] { new Dictionary<string, object> { { "item", item }, { "x", 0.0 }, { "y", 0.0 } } } }
                    });
                }
            }
            else
            {
                List<object> grid = BuildGrid(items, columns, gapX, gapY);
                Size pageSize = LayoutSize(grid, columns, custom);
                double srcW = 1, srcH = 1;
                for (int i = 0; i < grid.Count; i++)
                {
                    Dictionary<string, object> cell = grid[i] as Dictionary<string, object>;
                    Dictionary<string, object> item = cell["item"] as Dictionary<string, object>;
                    double x = Convert.ToDouble(cell["x"], Inv) + Json.Number(item, "width");
                    double y = Convert.ToDouble(cell["y"], Inv) + Json.Number(item, "height");
                    if (x > srcW) srcW = x;
                    if (y > srcH) srcH = y;
                }
                bool aiLayoutPx = custom != null && Bool(custom, "enabled") && (Json.String(custom, "unit") ?? "mm") == "px";
                string baseName = FormatFileNameCore(template, "Layout", "", 1, 1, items.Length, pageSize, format, aiLayoutPx);
                string path = UniquePath(folder, baseName, format);
                jobs.Add(new Dictionary<string, object> {
                    { "path", path },
                    { "width", pageSize.Width },
                    { "height", pageSize.Height },
                    { "srcW", Math.Max(1.0, srcW) },
                    { "srcH", Math.Max(1.0, srcH) },
                    { "cells", grid.ToArray() }
                });
            }
            return new Dictionary<string, object> {
                { "format", format },
                { "jobs", jobs.ToArray() },
                { "count", jobs.Count },
                { "customSize", custom }
            };
        }
    }
}
