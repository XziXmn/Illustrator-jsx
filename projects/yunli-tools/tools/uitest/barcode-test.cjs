// 条码功能本地验证（分层）：
//   1. 编码层  — 用 bwip-js 实际渲染 60 种码制，验证矢量数据与 CODE128 子集强制、ITF14 镂空、MSI 校验位。
//   2. 宿主层  — 用 vm 模拟 Illustrator DOM 执行 host/barcode.jsx，验证颜色/转曲/网格/临时文档恢复。
//   3. 核心层  — 用 PowerShell 反射调用 BarcodeEngine.ExportFiles / ReadTable，校验各格式文件头与尺寸。
//
// 用法: node tools/uitest/barcode-test.cjs
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..", "..");
const VENDOR = path.join(ROOT, "panel", "js", "vendor", "bwip-js-min.js");
const HOST_JSX = path.join(ROOT, "host", "barcode.jsx");
const CORE_EXE = path.join(ROOT, "dist", "payload", "YunLiCore.exe");
const PANEL_JS = path.join(ROOT, "panel", "js", "barcode.js");

let passed = 0;
const failures = [];
function check(name, condition, detail) {
  if (condition) { passed++; return; }
  failures.push(name + (detail ? " :: " + detail : ""));
  console.log("  FAIL  " + name + (detail ? " :: " + detail : ""));
}

// ---------------------------------------------------------------- 载入 bwip-js

function loadBwip() {
  // 不能用 require：仓库根 package.json 的 type 会影响 .js 解析；
  // 也不能用 vm.runInNewContext：跨 realm 会让 bwipp 误判 options 类型。
  const code = fs.readFileSync(VENDOR, "utf8");
  const self = {};
  const factory = new Function("self", "window", "module", "exports", "define", code + "\nreturn self.bwipjs;");
  const bwip = factory(self, self, undefined, undefined, undefined);
  if (!bwip) throw new Error("无法从 bwip-js-min.js 取得 bwipjs 对象");
  return bwip;
}

// ---------------------------------------------------------------- 矢量采集器（与 panel/js/barcode.js 对齐）

function makeCollector(bwip) {
  function Collector() {
    this.bars = []; this.shapes = []; this.pending = []; this.texts = [];
    this.w = 0; this.h = 0;
  }
  Collector.prototype.scale = function () { return [1, 1]; };
  Collector.prototype.measure = function (str, font) {
    let total = 0;
    for (let i = 0; i < str.length; i++) {
      const glyph = bwip.FontLib.getglyph(str.charAt(i), font);
      if (glyph) total += glyph.width;
    }
    return total > 0 ? total : String(str).length;
  };
  Collector.prototype.init = function (w, h) { this.w = w; this.h = h; };
  Collector.prototype.line = function (x0, y0, x1, y1, lw) {
    if (Math.abs(x0 - x1) < 0.5) {
      const x = x0 - lw + ((lw / 2) | 0);
      this.bars.push([x, Math.min(y0, y1), lw, Math.abs(y1 - y0) + 1]);
    } else {
      const y = y0 - ((lw / 2) | 0);
      this.bars.push([Math.min(x0, x1), y, Math.abs(x1 - x0) + 1, lw]);
    }
  };
  Collector.prototype.polygon = function (pts) {
    const list = [];
    for (let i = 0; i < pts.length; i += 2) list.push([pts[i], pts[i + 1]]);
    this.pending.push(list);
  };
  Collector.prototype.hexagon = function (x, y, w, h) {
    this.pending.push([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
  };
  Collector.prototype.fill = function () {
    if (this.pending.length) { this.shapes.push(this.pending); this.pending = []; }
  };
  Collector.prototype.ellipse = function (x, y, rx, ry) {
    const pts = [];
    for (let i = 0; i < 24; i++) {
      const a = i * Math.PI * 2 / 24;
      pts.push([x + Math.cos(a) * rx, y + Math.sin(a) * ry]);
    }
    this.pending.push(pts);
  };
  Collector.prototype.clip = function () { this.pending = []; };
  Collector.prototype.unclip = function () { this.pending = []; };
  Collector.prototype.text = function () {};
  Collector.prototype.end = function () { return { w: this.w, h: this.h, bars: this.bars, shapes: this.shapes }; };
  return Collector;
}

function renderRaw(bwip, opts) {
  const Collector = makeCollector(bwip);
  const collector = new Collector();
  bwip.render(opts, collector);
  let barCount = 0;
  for (let i = 0; i < collector.bars.length; i++) if (collector.bars[i][3] > 0) barCount++;
  return { collector, barCount, shapeCount: collector.shapes.length };
}

// ---------------------------------------------------------------- 从 panel/js/barcode.js 抽取码制表

function readSymbologies() {
  const src = fs.readFileSync(PANEL_JS, "utf8");
  const start = src.indexOf("var SYMBOLOGIES = [");
  if (start < 0) throw new Error("找不到 SYMBOLOGIES 定义");
  const from = src.indexOf("[", start);
  let depth = 0, end = -1;
  for (let i = from; i < src.length; i++) {
    const ch = src[i];
    if (ch === "[") depth++;
    else if (ch === "]") { depth--; if (depth === 0) { end = i; break; } }
  }
  if (end < 0) throw new Error("SYMBOLOGIES 数组未闭合");
  const list = vm.runInNewContext("(" + src.slice(from, end + 1) + ")", {});
  const flat = [];
  list.forEach((group) => group.items.forEach((item) => flat.push(item)));
  return flat;
}

// 与 panel/js/barcode.js 的 code128RawText 保持同一算法。
function code128RawText(subset, text) {
  const pad3 = (v) => (v < 10 ? "00" : v < 100 ? "0" : "") + v;
  const s = String(text);
  if (s === "") throw new Error("请输入条码内容。");
  if (subset === "A") {
    let out = "^103";
    for (let i = 0; i < s.length; i++) {
      const code = s.charCodeAt(i);
      if (code > 95) throw new Error("Code128A 只支持大写字母、数字与控制符。");
      out += "^" + pad3(code >= 32 ? code - 32 : code + 64);
    }
    return out;
  }
  if (subset === "B") {
    let out = "^104";
    for (let i = 0; i < s.length; i++) {
      const code = s.charCodeAt(i);
      if (code < 32 || code > 127) throw new Error("Code128B 只支持 ASCII 32-127。");
      out += "^" + pad3(code - 32);
    }
    return out;
  }
  if (s.replace(/\D/g, "") !== s || s.length % 2 !== 0) throw new Error("Code128C 只支持偶数位数字。");
  let out = "^105";
  for (let i = 0; i < s.length; i += 2) out += "^" + pad3(parseInt(s.substr(i, 2), 10));
  return out;
}

// ---------------------------------------------------------------- 1. 编码层

function testEncoding() {
  console.log("\n[1/3] 编码层：60 种码制矢量输出");
  const bwip = loadBwip();
  check("bwipjs 已载入", !!bwip && typeof bwip.render === "function");

  const list = readSymbologies();
  check("码制清单为 60 项", list.length === 60, "实际 " + list.length);

  let rendered = 0;
  const empty = [];
  list.forEach((def) => {
    let opts;
    if (def.subset) {
      opts = { bcid: def.bcid, text: code128RawText(def.subset, def.sample), raw: true, scale: 2, height: 10 };
    } else {
      opts = { bcid: def.bcid, text: def.sample, scale: 2, height: 10 };
      if (def.opts) Object.assign(opts, def.opts);
    }
    try {
      const r = renderRaw(bwip, opts);
      if (r.barCount + r.shapeCount > 0) rendered++;
      else empty.push(def.key);
    } catch (e) {
      empty.push(def.key + "(" + e.message + ")");
    }
  });
  check("60/60 码制产出图元", rendered === 60 && empty.length === 0,
    "成功 " + rendered + (empty.length ? " 失败: " + empty.join(", ") : ""));

  // CODE128 子集强制起始码：sbs 是 bar/space 宽度序列，起始符由前 6 个宽度拼成。
  const subsetCodes = { A: "211412", B: "211214", C: "211232" };
  Object.keys(subsetCodes).forEach((subset) => {
    const def = list.filter((d) => d.subset === subset)[0];
    const raw = bwip.raw({ bcid: "code128", text: code128RawText(subset, def.sample), raw: true, scale: 2, height: 10 });
    const sbs = raw[0].sbs || [];
    const startCode = sbs.slice(0, 6).join("");
    check("CODE128" + subset + " 起始码 " + subsetCodes[subset],
      startCode === subsetCodes[subset], "实际 " + startCode + " (sbs 长度 " + sbs.length + ")");
  });

  // ITF14 双矩形镂空
  const itf = renderRaw(bwip, { bcid: "itf14", text: "09521234543213", scale: 2, height: 10 });
  const itfSubs = itf.collector.shapes.length ? itf.collector.shapes[0].length : 0;
  check("ITF14 为双子路径镂空", itfSubs === 2, "子路径 " + itfSubs);

  // MSI 四档校验位
  const msiBase = "0123456789";
  const msi = {};
  [["mod10", "MSI10"], ["mod11", "MSI11"], ["mod1010", "MSI1010"], ["mod1110", "MSI1110"]].forEach((pair) => {
    const raw = bwip.raw({ bcid: "msi", text: msiBase, includecheck: true, checktype: pair[0], scale: 2, height: 10 });
    msi[pair[1]] = (raw[0].sbs || []).length;
  });
  const baseLen = (bwip.raw({ bcid: "msi", text: msiBase, scale: 2, height: 10 })[0].sbs || []).length;
  check("MSI 无校验基线成立", baseLen > 0, "sbs " + baseLen);
  check("MSI10 增加校验位", msi.MSI10 > baseLen, baseLen + " -> " + msi.MSI10);
  check("MSI11 与 MSI10 长度一致", msi.MSI11 === msi.MSI10, msi.MSI11 + " vs " + msi.MSI10);
  check("MSI1010 长于 MSI10", msi.MSI1010 > msi.MSI10, msi.MSI1010 + " vs " + msi.MSI10);
  check("MSI1110 与 MSI1010 长度一致", msi.MSI1110 === msi.MSI1010, msi.MSI1110 + " vs " + msi.MSI1010);

  // 非法输入
  let cErr = "", aErr = "";
  try { code128RawText("C", "123"); } catch (e) { cErr = e.message; }
  try { code128RawText("A", "abc"); } catch (e) { aErr = e.message; }
  check("CODE128C 拒绝奇数位数字", /偶数位数字/.test(cErr), cErr);
  check("CODE128A 拒绝小写字母", /大写字母/.test(aErr), aErr);

  // 回归：CODE128A 拒绝 DEL(127)；CODE128B 允许 ^；CODE39EXT/CODE93EXT 展示明文无插空格
  let delErr = "";
  try { code128RawText("A", "\x7F"); } catch (e) { delErr = e.message; }
  check("CODE128A 拒绝 ASCII 127", /大写字母/.test(delErr), delErr);
  let caretOk = true;
  try { code128RawText("B", "A^B"); } catch (e) { caretOk = false; }
  check("CODE128B 允许 ^ 字符", caretOk);

  const bcSource = fs.readFileSync(PANEL_JS, "utf8");
  const extractFn = (name, nextName) => {
    const start = bcSource.indexOf("function " + name + "(");
    const end = bcSource.indexOf("function " + nextName + "(", start);
    if (start < 0 || end < 0) return null;
    return bcSource.slice(start, end).trim();
  };
  const readFnSrc = extractFn("readDisplayText", "encodeSymbol");
  const readFn = readFnSrc ? new Function("bwip", "encodeOptions", "return (" + readFnSrc + ");")(bwip, (def, t) => ({ bcid: def.bcid, text: String(t) })) : null;
  const def39ext = list.find(d => d.bcid === "code39ext");
  const def93ext = list.find(d => d.bcid === "code93ext");
  check("CODE39EXT 展示文本无插空格", !!readFn && readFn(def39ext, "Code39 Ext!") === "Code39 Ext!",
    readFn ? readFn(def39ext, "Code39 Ext!") : "missing");
  check("CODE93EXT 展示文本无插空格", !!readFn && readFn(def93ext, "Code93 Ext!") === "Code93 Ext!",
    readFn ? readFn(def93ext, "Code93 Ext!") : "missing");
  const extraFnSrc = extractFn("extraTextFor", "activeExtras");
  const extraFn = extraFnSrc ? new Function("state", "return (" + extraFnSrc + ");")({ table: null, tableStartRow: 0 }) : null;
  check("自增序号从 0 开始", !!extraFn && extraFn({ mode: "seq", start: 0, pad: 3, prefix: "#" }, 0) === "#000" && extraFn({ mode: "seq", start: 0, pad: 3, prefix: "#" }, 1) === "#001",
    extraFn ? extraFn({ mode: "seq", start: 0, pad: 3, prefix: "#" }, 0) : "missing");
  const tableFn = extraFnSrc ? new Function("state", "return (" + extraFnSrc + ");")({ table: { rows: [["r0"], ["r1"], ["r2"]] }, tableStartRow: 1 }) : null;
  check("表格列附加文字按起始行偏移", !!tableFn && tableFn({ mode: "table", col: 0 }, 0) === "r1" && tableFn({ mode: "table", col: 0 }, 1) === "r2",
    tableFn ? tableFn({ mode: "table", col: 0 }, 0) : "missing");
}

// ---------------------------------------------------------------- 2. 宿主层：模拟 Illustrator DOM

// 对 Illustrator 上不存在或只读的属性设写守卫，防止宿主脚本写出实机会报错的赋值。
function guardReadOnly(target, prop, label) {
  Object.defineProperty(target, prop, {
    configurable: true,
    get: function () { return undefined; },
    set: function () { throw new Error("非法赋值: " + label + "." + prop + " 在 Illustrator 中不可写"); }
  });
}

function makeAiMock(options) {
  const opts = options || {};
  const log = {
    closed: [], activeSet: [], created: 0,
    groups: [], rects: 0, compounds: 0, compoundSubPaths: 0, plainPaths: 0,
    frames: 0, outlines: 0, saved: [], exported: [], rotated: 0, translated: 0,
    framePositions: [], frameObjs: [], pathObjs: []
  };

  function makePath() {
    const p = { closed: false, stroked: true, filled: true, fillColor: null, points: null, setEntirePath(pts) { this.points = pts; } };
    log.pathObjs.push(p);
    return p;
  }

  function makeTextFrame(anchor) {
    log.frames++;
    let pos = anchor ? anchor.slice() : [0, 0];
    const slot = { initial: pos.slice(), sets: 0, final: null };
    log.framePositions.push(slot);
    const frame = {
      contents: "",
      paragraphs: [{ justification: null }],
      textRange: { characterAttributes: { size: 12, fillColor: null, textFont: null, tracking: 0 } },
      rotate() { log.rotated++; },
      translate() { log.translated++; },
      createOutline() { log.outlines++; return makeGroup("outline"); }
    };
    log.frameObjs.push(frame);
    Object.defineProperty(frame, "position", {
      configurable: true,
      get: function () { return pos; },
      set: function (v) { slot.sets++; pos = v; slot.final = v; }
    });
    return frame;
  }

  function makeCompound() {
    log.compounds++;
    const compound = {
      pathItems: {
        add() { log.compoundSubPaths++; return makePath(); }
      }
    };
    guardReadOnly(compound, "stroked", "CompoundPathItem");
    guardReadOnly(compound, "filled", "CompoundPathItem");
    guardReadOnly(compound, "fillColor", "CompoundPathItem");
    return compound;
  }

  function makeGroup(name) {
    const frames = {
      length: 0,
      add() { const f = makeTextFrame(); this[this.length] = f; this.length++; return f; },
      pointText(anchor) { const f = makeTextFrame(anchor); this[this.length] = f; this.length++; return f; }
    };
    const group = {
      name: name || "",
      pathItems: {
        add() { log.plainPaths++; return makePath(); },
        rectangle(top, left, width, height) {
          log.rects++;
          const p = makePath();
          p.top = top; p.left = left; p.width = width; p.height = height;
          return p;
        }
      },
      compoundPathItems: { add() { return makeCompound(); } },
      textFrames: frames,
      clipped: false,
      groupItems: { add() { return makeGroup(); } }
    };
    guardReadOnly(group, "stroked", "GroupItem");
    guardReadOnly(group, "filled", "GroupItem");
    log.groups.push(group);
    return group;
  }

  function makeLayer(name) {
    const frames = {
      length: 0,
      add() { const f = makeTextFrame(); this[this.length] = f; this.length++; return f; },
      pointText(anchor) { const f = makeTextFrame(anchor); this[this.length] = f; this.length++; return f; }
    };
    return {
      name: name || "图层 1",
      visible: opts.layerVisible !== false,
      locked: opts.layerLocked === true,
      groupItems: { add() { return makeGroup(); } },
      pathItems: {
        add() { log.plainPaths++; return makePath(); },
        rectangle(t, l, w, h) { log.rects++; const p = makePath(); p.top = t; p.left = l; p.width = w; p.height = h; return p; }
      },
      textFrames: frames
    };
  }

  function makeDoc(name, fresh) {
    const layer = makeLayer("图层 1");
    const spots = fresh ? [] : (opts.spots || []).slice();
    if (!spots.add) {
      spots.add = function () {
        const s = { name: "", colorType: "SPOT", color: null, tint: 100 };
        spots.push(s);
        return s;
      };
    }
    return {
      name: name || "未命名-1",
      layers: [layer],
      activeLayer: layer,
      spots: spots,
      swatches: [],
      selection: opts.selection || [],
      artboards: {
        length: 1,
        0: { name: "画板 1", artboardRect: opts.artboardRect || [0, 300, 400, 0] },
        getActiveArtboardIndex() { return 0; }
      },
      close() { log.closed.push(this.name); return true; },
      saveAs(file, options) { log.saved.push({ path: file.fsName, options: options }); return true; },
      exportFile(file, type, options) { log.exported.push({ path: file.fsName, type: type, options: options }); return true; }
    };
  }

  const docs = [];
  if (opts.existingDoc !== false) docs.push(makeDoc(opts.docName || "原稿.ai"));
  const app = {
    documents: {
      length: docs.length,
      get 0() { return docs[0]; },
      add(space, width, height) { log.created++; const d = makeDoc("临时-" + log.created, true); d.width = width; d.height = height; docs.push(d); return d; }
    },
    get activeDocument() { return docs[docs.length - 1]; },
    set activeDocument(v) { log.activeSet.push(v && v.name); },
    textFonts: {
      length: 5,
      0: { name: "Helvetica", family: "Helvetica", style: "Regular" },
      1: { name: "SimHei", family: "黑体", style: "Regular" },
      2: { name: "MicrosoftYaHei", family: "微软雅黑", style: "Regular" },
      3: { name: "Helvetica-Bold", family: "Helvetica", style: "Bold" },
      4: { name: "Helvetica-Italic", family: "Helvetica", style: "Italic" },
      getByName(n) {
        for (let i = 0; i < this.length; i++) if (this[i].name === n || this[i].family === n) return this[i];
        throw new Error("字体不存在: " + n);
      }
    }
  };
  return { app, log, docs };
}

function runHostJob(job, mode, mock) {
  const source = fs.readFileSync(HOST_JSX, "utf8");
  const globals = { YUNLI_BARCODE: job, YUNLI_BARCODE_MODE: mode, YUNLI_BARCODE_RESULT: null };
  function CMYKColor() { this.cyan = 0; this.magenta = 0; this.yellow = 0; this.black = 0; }
  function RGBColor() { this.red = 0; this.green = 0; this.blue = 0; }
  function SpotColor() { this.spot = null; this.tint = 100; }
  function Matrix() { this.mValueA = 1; this.mValueB = 0; this.mValueC = 0; this.mValueD = 1; this.mValueTX = 0; this.mValueTY = 0; }
  function FileStub(p) { this.fsName = String(p); this.exists = true; this.encoding = ""; this.open = function () { return true; }; this.read = function () { return "{}"; }; this.close = function () {}; }

  const sandbox = {
    $: { global: globals },
    app: mock.app,
    CMYKColor: CMYKColor,
    RGBColor: RGBColor,
    SpotColor: SpotColor,
    Matrix: Matrix,
    Justification: { LEFT: "left", CENTER: "center", RIGHT: "right" },
    DocumentColorSpace: { CMYK: "cmyk", RGB: "rgb" },
    SaveOptions: { DONOTSAVECHANGES: "donot" },
    ExportType: { PHOTOSHOP: "photoshop" },
    Transformation: { DOCUMENTORIGIN: "documentOrigin" },
    IllustratorSaveOptions: function () { this.pdfCompatible = false; this.compressed = false; },
    ExportOptionsPhotoshop: function () { this.resolution = 72; this.writeLayers = false; this.editableText = false; this.antiAliasing = false; this.maximumEditability = false; },
    File: FileStub,
    JSON: JSON, Math: Math, isNaN: isNaN, parseInt: parseInt, parseFloat: parseFloat,
    String: String, Number: Number, Error: Error
  };
  vm.createContext(sandbox);
  let error = null;
  try { new vm.Script(source, { filename: "barcode.jsx" }).runInContext(sandbox); }
  catch (e) { error = e; }
  return { result: globals.YUNLI_BARCODE_RESULT, error: error };
}

// 两个子路径的 shapes，模拟 ITF14 外框 + 镂空。
function tinyItem(index, key) {
  return {
    key: key || "EAN13", bcid: "ean13", index: index || 0,
    rawText: "952012345678", displayText: "9520123456788",
    width: 120, height: 60, widthMm: 31.75, heightMm: 15.875,
    barW: 100, barH: 40, margin: 10,
    bars: [[10, 10, 2, 40], [14, 10, 4, 40]],
    shapes: [[
      [[10, 50], [110, 50], [110, 59], [10, 59]],
      [[20, 52], [100, 52], [100, 57], [20, 57]]
    ]],
    texts: [{ text: "9520123456788", x: 60, y: 58, size: 12, anchor: "middle", bold: false, italic: false, gap: 0, role: "read" }]
  };
}

function testHost() {
  console.log("\n[2/3] 宿主层：host/barcode.jsx 在模拟 DOM 上运行");
  check("host/barcode.jsx 存在", fs.existsSync(HOST_JSX));

  // ① K100 单条：2 条形 + 1 背景 = 3 个 rectangle；1 复合路径含 2 子路径；1 文字框
  {
    const mock = makeAiMock();
    const out = runHostJob({
      items: [tinyItem(0)], target: "artboard", cols: 1, gapX: 4, gapY: 4,
      style: { colorMode: "k100", bgTrans: false, font: "Helvetica" }
    }, "runAi", mock);
    check("runAi 无异常", !out.error, out.error && out.error.message);
    check("runAi 返回 1 个条码", out.result && out.result.count === 1, JSON.stringify(out.result));
    const group = mock.log.groups[0];
    check("runAi 编组命名正确", !!group && /^Barcode_EAN13_1$/.test(group.name), group && group.name);
    check("runAi rectangle 调用 3 次（2 条形 + 1 背景）", mock.log.rects === 3, "rects " + mock.log.rects);
    check("runAi 复合路径 1 个", mock.log.compounds === 1, "compounds " + mock.log.compounds);
    check("runAi 复合子路径 2 个", mock.log.compoundSubPaths === 2, "subPaths " + mock.log.compoundSubPaths);
    check("runAi 未走单路径分支", mock.log.plainPaths === 0, "plainPaths " + mock.log.plainPaths);
    check("runAi 文字框 1 个", mock.log.frames === 1, "frames " + mock.log.frames);
    const slot = mock.log.framePositions[0];
    check("runAi 无旋转不覆写 position", slot && slot.sets === 0, slot && slot.sets);
    // artboard [0,300,400,0]: colW = 120*0.75 = 90, rowH = 60*0.75 = 45
    // startX = (400-90)/2 = 155; startY = 300 - (300-45)/2 = 172.5
    // text(60,58)px -> [155+45, 172.5-43.5] = [200, 129]
    check("runAi 无旋转基线坐标正确",
      slot && Math.abs(slot.initial[0] - 200) < 0.01 && Math.abs(slot.initial[1] - 129) < 0.01,
      slot && JSON.stringify(slot.initial));
    check("runAi 无旋转不调用 rotate/translate", mock.log.rotated === 0 && mock.log.translated === 0,
      "rotate " + mock.log.rotated + " translate " + mock.log.translated);
  }

  // ② 专色命中
  {
    const mock = makeAiMock({ spots: [{ name: "烫金" }] });
    const out = runHostJob({
      items: [tinyItem(0)], target: "artboard", cols: 1, gapX: 0, gapY: 0,
      style: { colorMode: "spot", spot: "烫金", bgTrans: true, font: "Helvetica" }
    }, "runAi", mock);
    check("runAi 专色命中无警告", !out.error && out.result && out.result.warnings.length === 0,
      out.error ? out.error.message : JSON.stringify(out.result && out.result.warnings));
    check("runAi 专色不绘背景（仅 2 条形）", mock.log.rects === 2, "rects " + mock.log.rects);
  }

  // ③ 专色缺失 -> 警告 + 回退 K100，不中断
  {
    const mock = makeAiMock();
    const out = runHostJob({
      items: [tinyItem(0)], target: "artboard", cols: 1, gapX: 0, gapY: 0,
      style: { colorMode: "spot", spot: "不存在的专色", font: "Helvetica" }
    }, "runAi", mock);
    check("runAi 专色缺失产生 1 条警告", out.result && out.result.warnings.length === 1,
      out.result ? out.result.warnings.length : "no result");
    check("runAi 专色缺失不中断", !out.error, out.error && out.error.message);
  }

  // ④ 转曲
  {
    const mock = makeAiMock();
    const out = runHostJob({
      items: [tinyItem(0)], target: "artboard", cols: 1, gapX: 0, gapY: 0,
      style: { colorMode: "k100", font: "SimHei", outlineText: true }
    }, "runAi", mock);
    check("runAi 转曲执行 1 次", mock.log.outlines === 1, "outlines " + mock.log.outlines);
    check("runAi 转曲计数返回", out.result && out.result.outlined === 1, out.result && out.result.outlined);
  }

  // ⑤ 旋转文字走 rotate + translate，且不覆写 position
  {
    const mock = makeAiMock();
    const item = tinyItem(0);
    item.texts[0].rotate = 90;
    const out = runHostJob({
      items: [item], target: "artboard", cols: 1, gapX: 0, gapY: 0,
      style: { colorMode: "k100", font: "Helvetica" }
    }, "runAi", mock);
    check("runAi 竖排文字不报错", !out.error, out.error && out.error.message);
    check("runAi 竖排调用 rotate", mock.log.rotated === 1, "rotated " + mock.log.rotated);
    check("runAi 竖排调用 translate", mock.log.translated === 1, "translated " + mock.log.translated);
    const slot = mock.log.framePositions[0];
    check("runAi 竖排起点在原点", slot && slot.initial[0] === 0 && slot.initial[1] === 0, slot && JSON.stringify(slot.initial));
    check("runAi 竖排不覆写 position", slot && slot.sets === 0, slot && slot.sets);
  }

  // ⑥ 多列网格
  {
    const mock = makeAiMock();
    const items = [];
    for (let i = 0; i < 5; i++) items.push(tinyItem(i));
    const out = runHostJob({
      items: items, target: "artboard", cols: 3, gapX: 5, gapY: 5,
      style: { colorMode: "k100", font: "Helvetica" }
    }, "runAi", mock);
    check("runAi 多列 5 条全部生成", out.result && out.result.count === 5, out.result && out.result.count);
    check("runAi 多列创建 5 个编组", mock.log.groups.length === 5, "groups " + mock.log.groups.length);
  }

  // ⑦ 锁定图层 -> 报错
  {
    const mock = makeAiMock({ layerLocked: true });
    const out = runHostJob({ items: [tinyItem(0)], target: "artboard", cols: 1, gapX: 0, gapY: 0, style: {} }, "runAi", mock);
    check("runAi 锁定图层报错", !!out.error && /解锁/.test(out.error.message), out.error && out.error.message);
    check("runAi 锁定图层不产生编组", mock.log.groups.length === 0, "groups " + mock.log.groups.length);
  }

  // ⑧ 无文档 -> 报错
  {
    const mock = makeAiMock({ existingDoc: false });
    const out = runHostJob({ items: [tinyItem(0)], target: "artboard", cols: 1, gapX: 0, gapY: 0, style: {} }, "runAi", mock);
    check("runAi 无文档报错", !!out.error && /打开/.test(out.error.message), out.error && out.error.message);
  }

  // ⑨ exportAiPsd: ai 正常路径
  {
    const mock = makeAiMock();
    const job = {
      format: "ai",
      style: { colorMode: "k100", font: "Helvetica" },
      jobs: [{
        path: "C:\\out\\barcode-1.ai", width: 300, height: 150, srcW: 120, srcH: 60,
        cells: [{ item: tinyItem(0), x: 0, y: 0 }, { item: tinyItem(1), x: 140, y: 0 }]
      }]
    };
    const out = runHostJob(job, "exportAiPsd", mock);
    check("exportAiPsd(ai) 无异常", !out.error, out.error && out.error.message);
    check("exportAiPsd(ai) 产出 1 个文件", out.result && out.result.count === 1, JSON.stringify(out.result && out.result.files));
    check("exportAiPsd(ai) 调用 saveAs", mock.log.saved.length === 1, "saved " + mock.log.saved.length);
    check("exportAiPsd(ai) 关闭临时文档", mock.log.closed.length === 1, "closed " + mock.log.closed.length);
    check("exportAiPsd(ai) 恢复原文档", mock.log.activeSet.length === 1 && mock.log.activeSet[0] === "原稿.ai",
      JSON.stringify(mock.log.activeSet));
    check("exportAiPsd(ai) 两个 cell 各建 1 组", mock.log.groups.length === 2, "groups " + mock.log.groups.length);
  }

  // ⑩ exportAiPsd: psd + 转曲
  {
    const mock = makeAiMock();
    const job = {
      format: "psd",
      style: { colorMode: "k100", font: "Helvetica", outlineText: true },
      jobs: [{ path: "C:\\out\\barcode-layout.psd", width: 400, height: 200, srcW: 120, srcH: 60, cells: [{ item: tinyItem(0), x: 10, y: 10 }] }]
    };
    const out = runHostJob(job, "exportAiPsd", mock);
    check("exportAiPsd(psd) 无异常", !out.error, out.error && out.error.message);
    check("exportAiPsd(psd) 调用 exportFile", mock.log.exported.length === 1, "exported " + mock.log.exported.length);
    const exp = mock.log.exported[0];
    check("exportAiPsd(psd) 300 DPI", exp && exp.options.resolution === 300, exp && exp.options.resolution);
    check("exportAiPsd(psd) 转曲时不可编辑文字", exp && exp.options.editableText === false, exp && exp.options.editableText);
    check("exportAiPsd(psd) 关闭临时文档", mock.log.closed.length === 1, "closed " + mock.log.closed.length);
  }

  // ⑪ exportAiPsd: 保存抛错时仍关闭临时文档并恢复
  {
    const mock = makeAiMock();
    const origAdd = mock.app.documents.add;
    mock.app.documents.add = function (space, w, h) {
      const d = origAdd.call(mock.app.documents, space, w, h);
      d.saveAs = function () { throw new Error("磁盘已满"); };
      return d;
    };
    runHostJob({
      format: "ai", style: {},
      jobs: [{ path: "C:\\out\\x.ai", width: 100, height: 50, srcW: 100, srcH: 50, cells: [{ item: tinyItem(0), x: 0, y: 0 }] }]
    }, "exportAiPsd", mock);
    check("exportAiPsd 异常仍关闭临时文档", mock.log.closed.length === 1, "closed " + mock.log.closed.length);
    check("exportAiPsd 异常仍恢复原文档", mock.log.activeSet.length === 1, "activeSet " + mock.log.activeSet.length);
  }

  // ⑫ 未知 mode
  {
    const mock = makeAiMock();
    const out = runHostJob({ items: [tinyItem(0)] }, "unknown", mock);
    check("未知 mode 报错", !!out.error && /不支持/.test(out.error.message), out.error && out.error.message);
  }

  // ⑬ K100 背景色应为 CMYK 白，不泄漏自定义背景色
  {
    const mock = makeAiMock();
    const out = runHostJob({
      items: [tinyItem(0)], target: "artboard", cols: 1, gapX: 0, gapY: 0,
      style: { colorMode: "k100", bg: "#ff0000", bgTrans: false, font: "Helvetica" }
    }, "runAi", mock);
    check("runAi k100 背景不报错", !out.error, out.error && out.error.message);
    const bgFill = mock.log.pathObjs[0] && mock.log.pathObjs[0].fillColor;
    check("runAi k100 背景为 CMYK 白",
      !!bgFill && bgFill.cyan === 0 && bgFill.magenta === 0 && bgFill.yellow === 0 && bgFill.black === 0 && bgFill.red === undefined,
      JSON.stringify(bgFill));
  }

  // ⑭ exportAiPsd 专色：复制源文档专色到临时文档
  {
    const mock = makeAiMock({
      spots: [{ name: "烫金", colorType: "SPOT", color: { typename: "CMYKColor", cyan: 0, magenta: 20, yellow: 80, black: 0 }, tint: 100 }]
    });
    const out = runHostJob({
      format: "ai",
      style: { colorMode: "spot", spot: "烫金", bgTrans: true, font: "Helvetica" },
      jobs: [{ path: "C:\\out\\spot.ai", width: 120, height: 60, srcW: 120, srcH: 60, cells: [{ item: tinyItem(0), x: 0, y: 0 }] }]
    }, "exportAiPsd", mock);
    check("exportAiPsd 专色复制无异常", !out.error, out.error && out.error.message);
    check("exportAiPsd 专色复制无警告", out.result && out.result.warnings.length === 0,
      out.result ? JSON.stringify(out.result.warnings) : "no result");
    const tmpDoc = mock.docs[1];
    const copied = tmpDoc && tmpDoc.spots ? tmpDoc.spots.filter(s => s.name === "烫金")[0] : null;
    check("exportAiPsd 专色复制到临时文档",
      !!copied && copied.colorType === "SPOT" && copied.color && copied.color.magenta === 20 && copied.color.yellow === 80,
      copied ? JSON.stringify(copied) : "missing");
    const usedSpot = mock.log.pathObjs.some(p => p.fillColor && p.fillColor.spot === copied);
    check("exportAiPsd 条码使用复制的专色", usedSpot);
  }

  // ⑮ exportAiPsd crop：建裁剪组 + clipping 路径
  {
    const mock = makeAiMock();
    const out = runHostJob({
      format: "ai",
      style: { colorMode: "k100", font: "Helvetica" },
      customSize: { enabled: true, width: 60, height: 40, unit: "mm", fit: "crop" },
      jobs: [{ path: "C:\\out\\crop.ai", width: 200, height: 120, srcW: 120, srcH: 60, cells: [{ item: tinyItem(0), x: 0, y: 0 }] }]
    }, "exportAiPsd", mock);
    check("exportAiPsd crop 无异常", !out.error, out.error && out.error.message);
    const clipGroup = mock.log.groups.filter(g => g.name === "裁剪组")[0];
    check("exportAiPsd crop 创建裁剪组并标记 clipped", !!clipGroup && clipGroup.clipped === true);
    const clipPath = mock.log.pathObjs.filter(p => p.clipping === true)[0];
    check("exportAiPsd crop 裁剪路径为无填无描矩形",
      !!clipPath && clipPath.filled === false && clipPath.stroked === false && clipPath.width > 0 && clipPath.height > 0,
      JSON.stringify(clipPath && { filled: clipPath.filled, stroked: clipPath.stroked, width: clipPath.width, height: clipPath.height }));
  }

  // ⑯ 粗体/斜体匹配与同族回退（不跨字体族）
  {
    const mock = makeAiMock();
    const item = tinyItem(0);
    item.texts[0].bold = true;
    const out = runHostJob({
      items: [item], target: "artboard", cols: 1, gapX: 0, gapY: 0,
      style: { colorMode: "k100", font: "Helvetica" }
    }, "runAi", mock);
    check("runAi 粗体文字无异常", !out.error, out.error && out.error.message);
    const tf = mock.log.frameObjs[0] && mock.log.frameObjs[0].textRange.characterAttributes.textFont;
    check("runAi 粗体匹配同族 Bold 字体", !!tf && tf.name === "Helvetica-Bold", tf && tf.name);

    const mock2 = makeAiMock();
    const item2 = tinyItem(0);
    item2.texts[0].bold = true;
    const out2 = runHostJob({
      items: [item2], target: "artboard", cols: 1, gapX: 0, gapY: 0,
      style: { colorMode: "k100", font: "SimHei" }
    }, "runAi", mock2);
    check("runAi 缺粗体文字无异常", !out2.error, out2.error && out2.error.message);
    const tf2 = mock2.log.frameObjs[0] && mock2.log.frameObjs[0].textRange.characterAttributes.textFont;
    check("runAi 缺粗体时回退同族常规字体", !!tf2 && tf2.name === "SimHei", tf2 && tf2.name);
  }
}

// ---------------------------------------------------------------- 3. 核心层：反射调用

function psQuote(s) { return "'" + String(s).replace(/'/g, "''") + "'"; }

function coreItem(index) {
  return {
    key: "EAN13", bcid: "ean13", index: index,
    rawText: "952012345678", displayText: "9520123456788",
    width: 120.0, height: 60.0, widthMm: 31.75, heightMm: 15.875,
    barW: 100.0, barH: 40.0, margin: 10.0,
    bars: [[10.0, 10.0, 2.0, 40.0], [14.0, 10.0, 4.0, 40.0]],
    shapes: [[[[10.0, 50.0], [110.0, 50.0], [110.0, 59.0], [10.0, 59.0]]]],
    texts: [{ text: "9520123456788", x: 60.0, y: 58.0, size: 12.0, anchor: "middle", bold: false, italic: false, gap: 0.0, role: "read" }]
  };
}

function corePayload(outDir, fmt, mode, custom, fit, bgTrans, font, extra) {
  const items = [coreItem(0), coreItem(1)];
  if (extra) {
    items[0].texts = items[0].texts.concat([{ text: extra, x: 60.0, y: 8.0, size: 10.0, anchor: "middle", bold: false, italic: false, gap: 0.0, role: "extra" }]);
  }
  return {
    folder: outDir, format: fmt, mode: mode, template: "{name}-{index:3}",
    columns: 2, gapX: 4.0, gapY: 4.0,
    style: { colorMode: "k100", bgTrans: bgTrans, font: font },
    customSize: { enabled: custom, width: 40.0, height: 25.0, unit: "mm", fit: fit },
    items: items
  };
}

function buildPsScript(outDir) {
  const cases = [
    { fmt: "svg", mode: "single", custom: false, fit: "fit", bgTrans: false, font: "Arial", extra: "" },
    { fmt: "png", mode: "single", custom: false, fit: "fit", bgTrans: false, font: "Arial", extra: "" },
    { fmt: "png", mode: "layout", custom: true, fit: "fit", bgTrans: true, font: "Arial", extra: "" },
    { fmt: "png", mode: "layout", custom: true, fit: "stretch", bgTrans: false, font: "Arial", extra: "" },
    { fmt: "png", mode: "layout", custom: true, fit: "crop", bgTrans: false, font: "Arial", extra: "" },
    { fmt: "jpg", mode: "single", custom: false, fit: "fit", bgTrans: false, font: "Arial", extra: "" },
    { fmt: "pdf", mode: "single", custom: false, fit: "fit", bgTrans: false, font: "Arial", extra: "" },
    { fmt: "pdf", mode: "onepage", custom: false, fit: "fit", bgTrans: false, font: "Arial", extra: "" },
    { fmt: "pdf", mode: "layout", custom: true, fit: "fit", bgTrans: false, font: "SimHei", extra: "白墨工艺" },
    { fmt: "xlsx", mode: "layout", custom: false, fit: "fit", bgTrans: false, font: "Arial", extra: "" },
    { fmt: "svg", mode: "layout", custom: true, fit: "crop", bgTrans: false, font: "SimHei", extra: "" },
    { fmt: "svg", mode: "layout", custom: true, fit: "stretch", bgTrans: false, font: "Arial", extra: "" },
    { fmt: "pdf", mode: "layout", custom: true, fit: "crop", bgTrans: false, font: "Arial", extra: "" },
    { fmt: "png", mode: "layout", custom: false, fit: "fit", bgTrans: false, font: "Arial", extra: "", gap: 2.0 },
    { fmt: "pdf", mode: "layout", custom: false, fit: "fit", bgTrans: false, font: "Arial", extra: "", gap: 2.0 }
  ];

  const L = [];
  L.push("[Console]::OutputEncoding = [Text.Encoding]::UTF8");
  L.push("$ErrorActionPreference='Stop'");
  L.push("$asm = [Reflection.Assembly]::LoadFrom(" + psQuote(CORE_EXE) + ")");
  L.push("$type = $asm.GetType('YunLi.Core.BarcodeEngine')");
  L.push("if (-not $type) { throw 'BarcodeEngine type not found' }");
  // 必须走核心真实的 Json.Object(): JavaScriptSerializer 泛型反序列化会把数组变成
  // ArrayList, 用 DeserializeObject 会错给 object[], 掩盖“导出空白”这类真 Bug。
  L.push("$jsonType = $asm.GetType('YunLi.Core.Json')");
  L.push("$jsonObject = $jsonType.GetMethod('Object')");
  L.push("function To-BcPayload([string]$json) { return [System.Collections.Generic.Dictionary[string,object]]$jsonObject.Invoke($null, @($json)) }");
  L.push("$export = $type.GetMethod('ExportFiles')");
  L.push("$readTable = $type.GetMethod('ReadTable')");
  L.push("$listFonts = $type.GetMethod('ListFonts')");
  L.push("$prep = $type.GetMethod('PrepareAiPsdJobs')");
  L.push("");

  cases.forEach((c, i) => {
    const payload = corePayload(outDir, c.fmt, c.mode, c.custom, c.fit, c.bgTrans, c.font, c.extra);
    if (c.gap) { payload.items[0].texts[0].gap = c.gap; payload.items[0].texts[0].text = "THIS IS CODE 39"; }
    const json = JSON.stringify(payload);
    L.push("$p" + i + " = To-BcPayload " + psQuote(json));
    L.push("$r" + i + " = $export.Invoke($null, @($p" + i + "))");
    L.push("Write-Output ('CASE " + i + " ' + $r" + i + "['count'] + ' ' + $r" + i + "['files'][0]['path'])");
  });

  // PrepareAiPsdJobs
  const pk = JSON.stringify(corePayload(outDir, "ai", "single", false, "fit", false, "Arial", ""));
  L.push("$pk = To-BcPayload " + psQuote(pk));
  L.push("$press = $prep.Invoke($null, @($pk))");
  L.push("Write-Output ('PREP ' + $press['count'] + ' ' + $press['jobs'][0]['srcW'] + ' ' + $press['jobs'][0]['srcH'] + ' ' + $press['jobs'][0]['width'])");
  const pk2 = JSON.stringify(corePayload(outDir, "psd", "layout", true, "crop", false, "Arial", ""));
  L.push("$pk2 = To-BcPayload " + psQuote(pk2));
  L.push("$press2 = $prep.Invoke($null, @($pk2))");
  L.push("Write-Output ('PREP2 ' + $press2['count'] + ' ' + $press2['jobs'][0]['width'] + ' ' + $press2['jobs'][0]['height'])");

  // ReadTable: xlsx
  L.push("$xlsxPath = $r9['files'][0]['path']");
  L.push("$tbl = $readTable.Invoke($null, @([string]$xlsxPath))");
  L.push("$sh = $tbl['sheets'][0]");
  L.push("Write-Output ('XLSX ' + $sh['rows'].Count + ' ' + $sh['headers'].Count)");

  // ReadTable: UTF-8 CSV（含 BOM 与引号内逗号）
  const csvPath = path.join(outDir, "test-utf8.csv");
  fs.writeFileSync(csvPath, "\uFEFF编号,名称,条码内容\n1,\"牛皮纸袋,大号\",6901234567892\n2,白卡盒,6901234567890\n", "utf8");
  L.push("$csv = $readTable.Invoke($null, @(" + psQuote(csvPath) + "))");
  L.push("$cs = $csv['sheets'][0]");
  L.push("Write-Output ('CSV ' + $cs['rows'].Count + ' ' + $cs['headers'].Count + ' ' + $cs['rows'][0][1])");

  L.push("$fonts = $listFonts.Invoke($null, @())");
  L.push("Write-Output ('FONTS ' + $fonts['fonts'].Count + ' ' + $(if ([string]::IsNullOrEmpty([string]$fonts['desktop'])) { 'NODESKTOP' } else { 'HASDESKTOP' }))");
  // PNG/JPG 抽检: 用 System.Drawing 统计非白像素, 防止空白图蒙混过关。
  // 透明像素 ARGB=(0,0,0,0), 必须先按 alpha 排除, 否则透明底会被误算成着墨。
  L.push("Add-Type -AssemblyName System.Drawing");
  L.push("function Test-Ink([string]$png) { $b = New-Object System.Drawing.Bitmap($png); $ink = 0; $stepX = [Math]::Max(1, [int]($b.Width / 200)); $stepY = [Math]::Max(1, [int]($b.Height / 200)); for ($y = 0; $y -lt $b.Height; $y += $stepY) { for ($x = 0; $x -lt $b.Width; $x += $stepX) { $c = $b.GetPixel($x, $y); if ($c.A -ge 128 -and ($c.R -lt 200 -or $c.G -lt 200 -or $c.B -lt 200)) { $ink++ } } }; $b.Dispose(); return $ink }");
  // 索引 0 是 SVG, 不是位图; 位图从 1 开始。
  [1, 2, 3, 4, 5, 13].forEach((idx) => {
    L.push("Write-Output ('INK " + idx + " ' + (Test-Ink $r" + idx + "['files'][0]['path']))");
  });
  L.push("$qpdf = " + psQuote(path.join(ROOT, "dist", "payload", "assets", "tools", "qpdf", "qpdf.exe")));
  [6, 7, 8, 12, 14].forEach((idx) => {
    L.push("if (Test-Path -LiteralPath $qpdf) { & $qpdf --check $r" + idx + "['files'][0]['path'] *> $null; Write-Output ('QPDF " + idx + " ' + $LASTEXITCODE) } else { Write-Output ('QPDF " + idx + " SKIP') }");
  });

  return L.join("\r\n");
}

function testCore() {
  console.log("\n[3/3] 核心层：BarcodeEngine 反射调用");
  if (!fs.existsSync(CORE_EXE)) { check("YunLiCore.exe 存在", false, CORE_EXE); return; }

  const outDir = path.join(os.tmpdir(), "yunli-bc-test-" + Date.now());
  fs.mkdirSync(outDir, { recursive: true });
  const scriptPath = path.join(outDir, "run.ps1");
  fs.writeFileSync(scriptPath, buildPsScript(outDir), "utf8");

  let output = "";
  try {
    output = execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", scriptPath],
      { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
  } catch (e) {
    check("PowerShell 反射调用成功", false, ((e.stdout || "") + (e.stderr || "")).slice(0, 800));
    return;
  }
  check("PowerShell 反射调用成功", true);

  const lines = output.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const cases = {};
  lines.forEach((line) => {
    const m = /^CASE (\d+) (\d+) (.+)$/.exec(line);
    if (m) cases[Number(m[1])] = { count: Number(m[2]), path: m[3].trim() };
  });

  const expected = [
    { ext: "svg", head: "<?xml", label: "svg/single" },
    { ext: "png", head: "89504e47", label: "png/single", colorType: 2 },
    { ext: "png", head: "89504e47", label: "png/layout/fit+透明", colorType: 6 },
    { ext: "png", head: "89504e47", label: "png/layout/stretch", colorType: 2 },
    { ext: "png", head: "89504e47", label: "png/layout/crop", colorType: 2 },
    { ext: "jpg", head: "ffd8ff", label: "jpg/single" },
    { ext: "pdf", head: "%PDF-1.4", label: "pdf/single" },
    { ext: "pdf", head: "%PDF-1.4", label: "pdf/onepage" },
    { ext: "pdf", head: "%PDF-1.4", label: "pdf/layout+中文" },
    { ext: "xlsx", head: "PK", label: "xlsx" },
    { ext: "svg", head: "<?xml", label: "svg/layout/crop" },
    { ext: "svg", head: "<?xml", label: "svg/layout/stretch" },
    { ext: "pdf", head: "%PDF-1.4", label: "pdf/layout/crop" },
    { ext: "png", head: "89504e47", label: "png/layout/gap", colorType: 2 },
    { ext: "pdf", head: "%PDF-1.4", label: "pdf/layout/gap" }
  ];

  expected.forEach((exp, key) => {
    const c = cases[key];
    if (!c) { check("核心 " + exp.label, false, "无 PowerShell 输出"); return; }
    if (!fs.existsSync(c.path)) { check("核心 " + exp.label, false, "文件不存在 " + c.path); return; }
    const buf = fs.readFileSync(c.path);
    let head = "";
    if (exp.ext === "svg") head = buf.slice(0, 5).toString("ascii");
    else if (exp.ext === "png") head = buf.slice(0, 4).toString("hex");
    else if (exp.ext === "jpg") head = buf.slice(0, 3).toString("hex");
    else if (exp.ext === "pdf") head = buf.slice(0, 8).toString("ascii");
    else if (exp.ext === "xlsx") head = buf.slice(0, 2).toString("ascii");
    check("核心 " + exp.label + " 文件头 " + exp.head, head === exp.head, head);

    if (exp.ext === "svg") {
      const text = buf.toString("utf8");
      const rectCount = (text.match(/<rect /g) || []).length;
      check("核心 svg 含多条条码矩形", rectCount >= 3, "rect 数 " + rectCount);
      check("核心 svg 含偶偶填充路径", /<path fill-rule="evenodd"/.test(text));
      check("核心 svg 含文字", /<text /.test(text));
    }
    if (exp.ext === "png") {
      const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
      const colorType = buf[25];
      check("核心 " + exp.label + " 色彩类型 " + exp.colorType, colorType === exp.colorType, "实际 " + colorType);
      if (key === 2 || key === 3 || key === 4) {
        // 40mm x 25mm @300dpi => 472 x 295 (±2)
        check("核心 " + exp.label + " 宽度 472px", Math.abs(w - 472) <= 2, "实际 " + w + "x" + h);
        check("核心 " + exp.label + " 高度 295px", Math.abs(h - 295) <= 2, "实际 " + w + "x" + h);
      } else {
        check("核心 " + exp.label + " 尺寸合理", w > 0 && h > 0, w + "x" + h);
      }
    }
    if (key === 6 || key === 7) {
      const text = buf.toString("latin1");
      // 背景 1 个 re f, 条码至少 2 条 re f 才算真正画出条形。
      const fills = (text.match(/re f/g) || []).length;
      check("核心 " + exp.label + " 含条码矩形填充", fills >= 3, "re f 数 " + fills);
    }
    if (key === 7) {
      const text = buf.toString("latin1");
      const pageCount = (text.match(/\/Type \/Page\b/g) || []).length;
      check("核心 pdf/onepage 含 2 页", pageCount === 2, "页面数 " + pageCount);
    }
    if (key === 8) {
      const text = buf.toString("latin1");
      check("核心 pdf/layout+中文 含曲线操作", / c\r?\n/.test(text), "未找到贝塞尔曲线");
      check("核心 pdf/layout+中文 含偶偶填充", /(^|\n)f\*\r?\n/.test(text));
      const fills = (text.match(/re f/g) || []).length;
      check("核心 pdf/layout+中文 含条码矩形填充", fills >= 4, "re f 数 " + fills);
    }
    if (exp.ext === "xlsx") {
      check("核心 xlsx 体积合理", buf.length > 1000, buf.length + " 字节");
    }
    if (key === 10) {
      const text = buf.toString("utf8");
      check("核心 svg/layout/crop 含 clipPath", /<clipPath id="bc-clip">/.test(text) && /clip-path="url\(#bc-clip\)"/.test(text));
      check("核心 svg/layout/crop 含 font-family", /font-family="SimHei"/.test(text));
    }
    if (key === 11) {
      const text = buf.toString("utf8");
      check("核心 svg/layout/stretch 几何缩放", /scale\(/.test(text));
      check("核心 svg/layout/stretch 文字不缩放", !/<text[^>]*font-size="12"/.test(text), "文字 font-size 被拉伸或未缩放");
      check("核心 svg/layout/stretch 含 font-family", /font-family="Arial"/.test(text));
    }
    if (key === 12) {
      const text = buf.toString("latin1");
      check("核心 pdf/layout/crop 含裁剪路径", /0 0 [\d.]+ [\d.]+ re W n/.test(text), "未找到 re W n");
      check("核心 pdf/layout/crop k100 白底", /0 0 0 0 k\r?\n0 0 [\d.]+ [\d.]+ re f/.test(text), "白底应为纯 CMYK");
    }
    if (key === 13) {
      const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
      check("核心 png/layout/gap 尺寸合理", w > 100 && h > 0, w + "x" + h);
    }
    if (key === 14) {
      const text = buf.toString("latin1");
      check("核心 pdf/layout/gap k100 白底", /0 0 0 0 k\r?\n0 0 [\d.]+ [\d.]+ re f/.test(text));
      check("核心 pdf/layout/gap 含文字曲线", /(^|\n)f\*\r?\n/.test(text));
    }
  });

  const prep = lines.filter((l) => l.startsWith("PREP "))[0];
  // single 模式下 2 条 → 2 个独立 job；首条 srcW/srcH = 120x60，成品宽 = 120px
  check("核心 PrepareAiPsdJobs(single) 带 srcW/srcH",
    prep && /^PREP 2 120 60 120$/.test(prep.trim()), prep || "无");
  const prep2 = lines.filter((l) => l.startsWith("PREP2 "))[0];
  check("核心 PrepareAiPsdJobs(layout) 自定义尺寸生效",
    prep2 && /^PREP2 1 151 94$/.test(prep2.trim()), prep2 || "无");

  const xlsxLine = lines.filter((l) => l.startsWith("XLSX "))[0];
  check("核心 ReadTable 回读 xlsx", xlsxLine && /^XLSX [23] 6$/.test(xlsxLine.trim()), xlsxLine || "无");
  const csvLine = lines.filter((l) => l.startsWith("CSV "))[0];
  check("核心 ReadTable 回读 UTF-8 CSV（含引号内逗号）",
    csvLine && /^CSV 2 3 牛皮纸袋,大号$/.test(csvLine.trim()), csvLine || "无");
  const fontLine = lines.filter((l) => l.startsWith("FONTS "))[0];
  check("核心 ListFonts 返回字体", fontLine && Number(fontLine.split(" ")[1]) > 0, fontLine || "无");
  check("核心 ListFonts 带默认桌面目录", fontLine && /HASDESKTOP$/.test(fontLine.trim()), fontLine || "无");

  // 抗空白回归: PNG 必须有非白像素, PDF 必须通过 qpdf 结构校验。
  const ink = {};
  lines.forEach((line) => {
    const m = /^INK (\d+) (\d+)$/.exec(line.trim());
    if (m) ink[Number(m[1])] = Number(m[2]);
  });
  [[1, "png/single"], [2, "png/layout/fit+透明"], [3, "png/layout/stretch"], [4, "png/layout/crop"], [5, "jpg/single"], [13, "png/layout/gap"]].forEach((pair) => {
    const id = pair[0];
    check("核心 " + pair[1] + " 有实际着墨像素", ink[id] !== undefined && ink[id] > 50, "ink=" + ink[id]);
  });
  const qpdf = {};
  lines.forEach((line) => {
    const m = /^QPDF (\d+) (\S+)$/.exec(line.trim());
    if (m) qpdf[Number(m[1])] = m[2];
  });
  [6, 7, 8, 12, 14].forEach((id) => {
    const code = qpdf[id];
    if (code === "SKIP") return;
    check("核心 pdf case" + id + " 通过 qpdf --check", code === "0", "exit=" + code);
  });

  // ---------------------------------------------------------------- 附加：格式化、字距空格、XLSX 富文本、PDF 结构分析
  const pdfDir = path.join(outDir, "pdf-curve");
  fs.mkdirSync(pdfDir, { recursive: true });
  const buildRawPdf = (objs) => {
    let pdf = "%PDF-1.4\n";
    const offsets = [0];
    objs.forEach((body, i) => {
      offsets.push(Buffer.byteLength(pdf, "latin1"));
      pdf += (i + 1) + " 0 obj\n" + body + "\nendobj\n";
    });
    const xref = Buffer.byteLength(pdf, "latin1");
    pdf += "xref\n0 " + (objs.length + 1) + "\n0000000000 65535 f \n";
    for (let i = 1; i <= objs.length; i++) pdf += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
    pdf += "trailer\n<< /Size " + (objs.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
    return Buffer.from(pdf, "latin1");
  };
  const streamObj = (dict, data) => "<< " + dict + " /Length " + Buffer.byteLength(data, "latin1") + " >>\nstream\n" + data + "\nendstream";
  const formTextPdf = path.join(pdfDir, "form-text.pdf");
  fs.writeFileSync(formTextPdf, buildRawPdf([
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Resources << /XObject << /Fm1 4 0 R >> >> /Contents 5 0 R >>",
    streamObj("/Type /XObject /Subtype /Form /BBox [0 0 50 50] /Resources << /Font << /F1 6 0 R >> >>", "BT /F1 12 Tf (Hi) Tj ET"),
    streamObj("", "q /Fm1 Do Q"),
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"
  ]));
  const imageOnlyPdf = path.join(pdfDir, "image-only.pdf");
  fs.writeFileSync(imageOnlyPdf, buildRawPdf([
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Resources << /XObject << /Im1 4 0 R >> >> /Contents 5 0 R >>",
    streamObj("/Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8", "\x00"),
    streamObj("", "q 10 0 0 10 0 0 cm /Im1 Do Q")
  ]));
  const makeFontsPdf = (f2Embedded) => buildRawPdf([
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R >>",
    streamObj("", "BT /F1 12 Tf (A) Tj ET"),
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /FontDescriptor 7 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Courier /FontDescriptor 8 0 R >>",
    "<< /Type /FontDescriptor /FontName /Helvetica /FontFile2 9 0 R >>",
    f2Embedded ? "<< /Type /FontDescriptor /FontName /Courier /FontFile2 9 0 R >>" : "<< /Type /FontDescriptor /FontName /Courier >>",
    streamObj("", "\x00")
  ]);
  const fontsMissingPdf = path.join(pdfDir, "fonts-missing.pdf");
  const fontsAllPdf = path.join(pdfDir, "fonts-all.pdf");
  fs.writeFileSync(fontsMissingPdf, makeFontsPdf(false));
  fs.writeFileSync(fontsAllPdf, makeFontsPdf(true));

  const extraPs = [];
  extraPs.push("[Console]::OutputEncoding = [Text.Encoding]::UTF8");
  extraPs.push("$ErrorActionPreference='Stop'");
  extraPs.push("Add-Type -AssemblyName System.Drawing");
  extraPs.push("Add-Type -AssemblyName System.IO.Compression");
  extraPs.push("Add-Type -AssemblyName System.IO.Compression.FileSystem");
  extraPs.push("$asm = [Reflection.Assembly]::LoadFrom(" + psQuote(CORE_EXE) + ")");
  extraPs.push("$type = $asm.GetType('YunLi.Core.BarcodeEngine')");
  extraPs.push("$fmt = $type.GetMethod('FormatFileName')");
  extraPs.push("$sz = New-Object System.Drawing.Size(189, 94)");
  extraPs.push("$sname = $fmt.Invoke($null, @('{data}-{size}', 'CODE128', 'ABC', 1, 1, 1, $sz, 'svg'))");
  extraPs.push("Write-Output ('SIZE ' + $sname)");
  extraPs.push("$measure = $type.GetMethod('MeasureTextLine', [Reflection.BindingFlags]'NonPublic,Static')");
  extraPs.push("$bmp = New-Object System.Drawing.Bitmap(1, 1)");
  extraPs.push("$g = [System.Drawing.Graphics]::FromImage($bmp)");
  extraPs.push("$ff = New-Object System.Drawing.FontFamily('Arial')");
  extraPs.push("$font = New-Object System.Drawing.Font($ff, [single]12, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)");
  extraPs.push("$w0 = [double]$measure.Invoke($null, @($g.PSObject.BaseObject, 'AB', $font.PSObject.BaseObject, [single]0.0))");
  extraPs.push("$w1 = [double]$measure.Invoke($null, @($g.PSObject.BaseObject, 'A B', $font.PSObject.BaseObject, [single]0.0))");
  extraPs.push("$w2 = [double]$measure.Invoke($null, @($g.PSObject.BaseObject, 'AB', $font.PSObject.BaseObject, [single]2.0))");
  extraPs.push("$w3 = [double]$measure.Invoke($null, @($g.PSObject.BaseObject, 'A B', $font.PSObject.BaseObject, [single]2.0))");
  extraPs.push("Write-Output ('MEASURE ' + $w0 + ' ' + $w1 + ' ' + $w2 + ' ' + $w3)");
  extraPs.push("$font.Dispose(); $ff.Dispose(); $g.Dispose(); $bmp.Dispose()");
  extraPs.push("$rxlsx = Join-Path " + psQuote(outDir) + " 'richtext.xlsx'");
  extraPs.push("if (Test-Path -LiteralPath $rxlsx) { Remove-Item -LiteralPath $rxlsx -Force }");
  extraPs.push("$zip = [System.IO.Compression.ZipFile]::Open($rxlsx, [System.IO.Compression.ZipArchiveMode]::Create)");
  extraPs.push("function Add-ZipText($name, $text) { $entry = $zip.CreateEntry($name); $st = $entry.Open(); $bytes = [Text.Encoding]::UTF8.GetBytes($text); $st.Write($bytes, 0, $bytes.Length); $st.Close() }");
  extraPs.push(`Add-ZipText 'xl/workbook.xml' '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>'`);
  extraPs.push(`Add-ZipText 'xl/_rels/workbook.xml.rels' '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'`);
  extraPs.push(`Add-ZipText 'xl/sharedStrings.xml' '<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"></sst>'`);
  extraPs.push(`Add-ZipText 'xl/worksheets/sheet1.xml' '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>H1</t></is></c><c r="B1" t="inlineStr"><is><t>H2</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><r><t>AB</t></r><r><t>CD</t></r></is></c><c r="B2"><v>123</v></c></row></sheetData></worksheet>'`);
  extraPs.push("$zip.Dispose()");
  extraPs.push("$readTable = $type.GetMethod('ReadTable')");
  extraPs.push("$rt = $readTable.Invoke($null, @([string]$rxlsx))");
  extraPs.push("$rtSheet = $rt['sheets'][0]");
  extraPs.push("Write-Output ('RICHTEXT ' + $rtSheet['rows'][0][0] + ' ' + $rtSheet['rows'][0][1])");
  extraPs.push("$qpdfExe = " + psQuote(path.join(ROOT, "core", "tools", "qpdf", "qpdf.exe")));
  extraPs.push("$pdfType = $asm.GetType('YunLi.Core.PdfCurve')");
  extraPs.push("$live = $pdfType.GetMethod('HasLiveText', [Reflection.BindingFlags]'NonPublic,Static')");
  extraPs.push("$emb = $pdfType.GetMethod('HasEmbeddedFont', [Reflection.BindingFlags]'NonPublic,Static')");
  extraPs.push("$uniq = $pdfType.GetMethod('UniqueOutput', [Reflection.BindingFlags]'NonPublic,Static')");
  extraPs.push("Write-Output ('PDF_LIVE_FORM ' + $live.Invoke($null, @($qpdfExe, " + psQuote(formTextPdf) + ")))");
  extraPs.push("Write-Output ('PDF_LIVE_IMAGE ' + $live.Invoke($null, @($qpdfExe, " + psQuote(imageOnlyPdf) + ")))");
  extraPs.push("Write-Output ('PDF_EMB_MISSING ' + $emb.Invoke($null, @($qpdfExe, " + psQuote(fontsMissingPdf) + ")))");
  extraPs.push("Write-Output ('PDF_EMB_ALL ' + $emb.Invoke($null, @($qpdfExe, " + psQuote(fontsAllPdf) + ")))");
  extraPs.push("$uniqFile = Join-Path " + psQuote(outDir) + " 'u-out.ai'");
  extraPs.push("[IO.File]::WriteAllText($uniqFile, 'x')");
  extraPs.push("$u2 = $uniq.Invoke($null, @([string]" + psQuote(outDir) + ", 'u-out.ai'))");
  extraPs.push("Write-Output ('UNIQUE ' + [IO.Path]::GetFileName($u2))");
  const extraPsPath = path.join(outDir, "extra.ps1");
  fs.writeFileSync(extraPsPath, "\uFEFF" + extraPs.join("\r\n"), "utf8");
  let extraOutput = "";
  try {
    extraOutput = execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", extraPsPath],
      { encoding: "utf8", maxBuffer: 4 * 1024 * 1024 });
    check("核心附加反射测试执行", true);
  } catch (e) {
    check("核心附加反射测试执行", false, ((e.stdout || "") + (e.stderr || "")).slice(0, 800));
  }
  if (extraOutput) {
    const exLines = extraOutput.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const byPrefix = (p) => { const l = exLines.find((x) => x.trim().startsWith(p + " ")); return l ? l.trim().slice(p.length + 1) : ""; };
    check("核心 FormatFileName {size} 输出毫米", byPrefix("SIZE") === "ABC-50x25mm", byPrefix("SIZE"));
    const mp = byPrefix("MEASURE").split(/\s+/).map(Number);
    check("核心 MeasureTextLine 空格与字距生效", mp.length === 4 && mp[1] > mp[0] + 0.5 && mp[2] > mp[0] + 1.5 && mp[3] > mp[1] + 3.5, mp.join(","));
    check("核心 XLSX 富文本内联串拼接", byPrefix("RICHTEXT") === "ABCD 123", byPrefix("RICHTEXT"));
    check("核心 PdfCurve Form XObject 活字检出", byPrefix("PDF_LIVE_FORM") === "True", byPrefix("PDF_LIVE_FORM"));
    check("核心 PdfCurve Image XObject 不误判活字", byPrefix("PDF_LIVE_IMAGE") === "False", byPrefix("PDF_LIVE_IMAGE"));
    check("核心 PdfCurve 任一字体未嵌入返回 False", byPrefix("PDF_EMB_MISSING") === "False", byPrefix("PDF_EMB_MISSING"));
    check("核心 PdfCurve 全部字体嵌入返回 True", byPrefix("PDF_EMB_ALL") === "True", byPrefix("PDF_EMB_ALL"));
    check("核心 PdfCurve UniqueOutput 保留 .ai 扩展名", byPrefix("UNIQUE") === "u-out-2.ai", byPrefix("UNIQUE"));
  }

  // 追加回归：自定义 px 尺寸导出 PNG 不再二次放大 3.125 倍、SVG 带 mm 单位、XML 控制符过滤、XLSX 跳过 <rPh> 与无 r 列、PdfCurve 跳过 /BT Name
  const extra2Ps = [];
  extra2Ps.push("[Console]::OutputEncoding = [Text.Encoding]::UTF8");
  extra2Ps.push("$ErrorActionPreference='Stop'");
  extra2Ps.push("Add-Type -AssemblyName System.Drawing");
  extra2Ps.push("Add-Type -AssemblyName System.IO.Compression");
  extra2Ps.push("Add-Type -AssemblyName System.IO.Compression.FileSystem");
  extra2Ps.push("$asm = [Reflection.Assembly]::LoadFrom(" + psQuote(CORE_EXE) + ")");
  extra2Ps.push("$bcType = $asm.GetType('YunLi.Core.BarcodeEngine')");
  extra2Ps.push("$escXml = $bcType.GetMethod('EscapeXml', [Reflection.BindingFlags]'NonPublic,Static')");
  extra2Ps.push("$escOut = [string]$escXml.Invoke($null, @(\"A\" + [char]0x1D + \"B'C\"))");
  extra2Ps.push("Write-Output ('ESC ' + $escOut)");
  // 构造含 <rPh> 拼音和省略 r 属性单元格的 xlsx
  extra2Ps.push("$pxlsx = Join-Path " + psQuote(outDir) + " 'rph.xlsx'");
  extra2Ps.push("if (Test-Path -LiteralPath $pxlsx) { Remove-Item -LiteralPath $pxlsx -Force }");
  extra2Ps.push("$pz = [System.IO.Compression.ZipFile]::Open($pxlsx, [System.IO.Compression.ZipArchiveMode]::Create)");
  extra2Ps.push("function Add-Z($n, $t) { $e = $pz.CreateEntry($n); $s = $e.Open(); $b = [Text.Encoding]::UTF8.GetBytes($t); $s.Write($b,0,$b.Length); $s.Close() }");
  extra2Ps.push(`Add-Z 'xl/workbook.xml' '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="S1" sheetId="1" r:id="rId1"/></sheets></workbook>'`);
  extra2Ps.push(`Add-Z 'xl/_rels/workbook.xml.rels' '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'`);
  extra2Ps.push(`Add-Z 'xl/sharedStrings.xml' '<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>OK</t><rPh sb="0" eb="1"><t>PY</t></rPh></si></sst>'`);
  extra2Ps.push(`Add-Z 'xl/worksheets/sheet1.xml' '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c t="s"><v>0</v></c><c t="inlineStr"><is><t>H2</t></is></c></row><row r="2"><c t="s"><v>0</v></c><c t="inlineStr"><is><t>V2</t></is></c></row></sheetData></worksheet>'`);
  extra2Ps.push("$pz.Dispose()");
  extra2Ps.push("$rt2 = $bcType.GetMethod('ReadTable').Invoke($null, @([string]$pxlsx))");
  extra2Ps.push("Write-Output ('RPH ' + $rt2['sheets'][0]['headers'][0] + '|' + $rt2['sheets'][0]['headers'][1] + '|' + $rt2['sheets'][0]['rows'][0][0] + '|' + $rt2['sheets'][0]['rows'][0][1])");
  // PdfCurve /BT Name 不误判活字
  const namePdf = path.join(pdfDir, "name-bt.pdf");
  fs.writeFileSync(namePdf, buildRawPdf([
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Resources << /XObject << /BT 4 0 R >> >> /Contents 5 0 R >>",
    streamObj("/Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8", "\x00"),
    streamObj("", "q /BT Do Q")
  ]));
  extra2Ps.push("$pdfType = $asm.GetType('YunLi.Core.PdfCurve')");
  extra2Ps.push("$hasLive = $pdfType.GetMethod('HasLiveText', [Reflection.BindingFlags]'NonPublic,Static')");
  extra2Ps.push("Write-Output ('PDF_NAME_BT ' + $hasLive.Invoke($null, @(" + psQuote(path.join(ROOT, "core", "tools", "qpdf", "qpdf.exe")) + ", " + psQuote(namePdf) + ")))");
  // 自定义 px 尺寸 PNG 校验（200x100px 应产出恰好 200x100）
  extra2Ps.push("$pxJson = '{\"items\":[{\"key\":\"CODE128\",\"width\":120,\"height\":60,\"bars\":[[10,10,4,40],[20,10,4,40]],\"shapes\":[],\"texts\":[]}],\"style\":{\"colorMode\":\"k100\"},\"customSize\":{\"enabled\":true,\"width\":200,\"height\":100,\"unit\":\"px\",\"fit\":\"fit\"}}'");
  extra2Ps.push("$ser = New-Object System.Web.Script.Serialization.JavaScriptSerializer");
  extra2Ps.push("$pxPayload = $ser.DeserializeObject($pxJson)");
  extra2Ps.push("$pxOutDir = Join-Path " + psQuote(outDir) + " 'pxout'");
  extra2Ps.push("[void][IO.Directory]::CreateDirectory($pxOutDir)");
  extra2Ps.push("$writeOne = $bcType.GetMethod('WriteOne', [Reflection.BindingFlags]'NonPublic,Static')");
  extra2Ps.push("$pxPng = Join-Path $pxOutDir 'exact.png'");
  extra2Ps.push("$pxSvg = Join-Path $pxOutDir 'exact.svg'");
  extra2Ps.push("$cells = [object[]]@($pxPayload['items'][0])");
  extra2Ps.push("$null = $writeOne.Invoke($null, @([string]$pxPng, 'png', $cells, $pxPayload['style'], $pxPayload['customSize'], 1, 0.0, 0.0))");
  extra2Ps.push("$pxBmp = [System.Drawing.Bitmap]::FromFile($pxPng)");
  extra2Ps.push("Write-Output ('PX_PNG ' + $pxBmp.Width + 'x' + $pxBmp.Height); $pxBmp.Dispose()");
  extra2Ps.push("$mmCustom = $ser.DeserializeObject('{\"enabled\":true,\"width\":40,\"height\":20,\"unit\":\"mm\",\"fit\":\"fit\"}')");
  extra2Ps.push("$null = $writeOne.Invoke($null, @([string]$pxSvg, 'svg', $cells, $pxPayload['style'], $mmCustom, 1, 0.0, 0.0))");
  extra2Ps.push("Write-Output ('MM_SVG ' + ([IO.File]::ReadAllText($pxSvg) -match 'width=\"40(\\.\\d+)?mm\"'))");
  const extra2Path = path.join(outDir, "extra2.ps1");
  fs.writeFileSync(extra2Path, "\uFEFF" + extra2Ps.join("\r\n"), "utf8");
  let extra2Out = "";
  try {
    extra2Out = execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", extra2Path],
      { encoding: "utf8", maxBuffer: 4 * 1024 * 1024 });
    check("核心附加回归测试 2 执行", true);
  } catch (e) {
    check("核心附加回归测试 2 执行", false, ((e.stdout || "") + (e.stderr || "")).slice(0, 800));
  }
  if (extra2Out) {
    const l2 = extra2Out.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const get2 = (p) => { const l = l2.find((x) => x.trim().startsWith(p + " ")); return l ? l.trim().slice(p.length + 1) : ""; };
    check("核心 EscapeXml 过滤 0x1D 并转义单引号", get2("ESC") === "AB&apos;C", get2("ESC"));
    check("核心 XLSX 跳过 <rPh> 拼音且支持省略 r 属性", get2("RPH") === "OK|H2|OK|V2", get2("RPH"));
    check("核心 PdfCurve /BT Name 不误判活字", get2("PDF_NAME_BT") === "False", get2("PDF_NAME_BT"));
    check("核心 px 自定义尺寸 PNG 精确 200x100", get2("PX_PNG") === "200x100", get2("PX_PNG"));
    check("核心 mm 自定义尺寸 SVG 含 mm 物理单位", get2("MM_SVG") === "True", get2("MM_SVG"));
  }

  try { fs.rmSync(outDir, { recursive: true, force: true }); } catch (e) {}
}

// ---------------------------------------------------------------- main

console.log("=== YunLi 条码功能验证 ===");
try { testEncoding(); } catch (e) { check("编码层异常中断", false, (e.stack || e.message).slice(0, 600)); }
try { testHost(); } catch (e) { check("宿主层异常中断", false, (e.stack || e.message).slice(0, 600)); }
try { testCore(); } catch (e) { check("核心层异常中断", false, (e.stack || e.message).slice(0, 600)); }

console.log("\n=== 结果 ===");
console.log("通过: " + passed);
console.log("失败: " + failures.length);
if (failures.length) {
  failures.forEach((f) => console.log("  - " + f));
  process.exit(1);
}
