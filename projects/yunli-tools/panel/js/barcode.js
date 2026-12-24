// 条码生成：离线 bwip-js 编码、60 种码制、批量规则、附加文字与 AI / 全格式导出。
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }

  var PX_PER_MM = 96 / 25.4;
  var MM_PER_PX = 25.4 / 96;
  var bwip = (typeof window.bwipjs === "object" && window.bwipjs) ? window.bwipjs : null;

  // 码制清单：key 是界面标识，bcid 是 bwip-js 的真实编码器。
  var SYMBOLOGIES = [
    { group: "CODE128", items: [
      { key: "CODE128", label: "CODE128(auto)", bcid: "code128", sample: "ABC-12345" },
      { key: "CODE128A", label: "CODE128A", bcid: "code128", subset: "A", sample: "ABC-12345" },
      { key: "CODE128B", label: "CODE128B", bcid: "code128", subset: "B", sample: "Abc-12345" },
      { key: "CODE128C", label: "CODE128C", bcid: "code128", subset: "C", sample: "12345678" },
      { key: "GS1128", label: "GS1-128", bcid: "gs1-128", sample: "(01)09521234543213(3103)000123" },
      { key: "SSCC18", label: "SSCC-18", bcid: "sscc18", sample: "(00)095287654321012346" },
      { key: "EAN14", label: "GS1-14", bcid: "ean14", sample: "(01)09528765432108" }
    ] },
    { group: "EAN / UPC", items: [
      { key: "EAN13", label: "EAN-13", bcid: "ean13", sample: "9520123456788" },
      { key: "UPC", label: "UPC-A", bcid: "upca", sample: "012345000058" },
      { key: "UPCE", label: "UPC-E", bcid: "upce", sample: "01234558" },
      { key: "EAN8", label: "EAN-8", bcid: "ean8", sample: "95200002" },
      { key: "EAN5", label: "EAN-5", bcid: "ean5", sample: "90200" },
      { key: "EAN2", label: "EAN-2", bcid: "ean2", sample: "05" }
    ] },
    { group: "出版物", items: [
      { key: "ISBN", label: "ISBN", bcid: "isbn", sample: "978-1-56581-231-4" },
      { key: "ISSN", label: "ISSN", bcid: "issn", sample: "0311-175X" },
      { key: "ISMN", label: "ISMN", bcid: "ismn", sample: "979-0-2605-3211-3" }
    ] },
    { group: "CODE39", items: [
      { key: "CODE39", label: "CODE39", bcid: "code39", sample: "THIS IS CODE 39" },
      { key: "CODE39EXT", label: "CODE39 Extended", bcid: "code39ext", sample: "Code39 Ext!" },
      { key: "CODE32", label: "Code32(意大利药品)", bcid: "code32", sample: "01234567" },
      { key: "PZN", label: "PZN(德国药品)", bcid: "pzn", sample: "123456" }
    ] },
    { group: "CODE93", items: [
      { key: "CODE93", label: "CODE93", bcid: "code93", sample: "THIS IS CODE 93" },
      { key: "CODE93EXT", label: "CODE93 Extended", bcid: "code93ext", sample: "Code93 Ext!" }
    ] },
    { group: "2 of 5", items: [
      { key: "ITF", label: "Interleaved 2of5", bcid: "interleaved2of5", sample: "2401234567" },
      { key: "ITF14", label: "ITF14", bcid: "itf14", sample: "09521234543213" },
      { key: "INDUSTRIAL2OF5", label: "Industrial 2of5", bcid: "industrial2of5", sample: "01234567" },
      { key: "MATRIX2OF5", label: "Matrix 2of5", bcid: "matrix2of5", sample: "01234567" },
      { key: "IATA2OF5", label: "IATA 2of5", bcid: "iata2of5", sample: "01234567" },
      { key: "COOP2OF5", label: "COOP 2of5", bcid: "coop2of5", sample: "01234567" },
      { key: "DATALOGIC2OF5", label: "Datalogic 2of5", bcid: "datalogic2of5", sample: "01234567" }
    ] },
    { group: "GS1 DataBar", items: [
      { key: "DATABAR", label: "DataBar Omnidirectional", bcid: "databaromni", sample: "(01)09521234543213" },
      { key: "DATABARTRUNCATED", label: "DataBar Truncated", bcid: "databartruncated", sample: "(01)09521234543213" },
      { key: "DATABARSTACKED", label: "DataBar Stacked", bcid: "databarstacked", sample: "(01)09521234543213" },
      { key: "DATABARSTACKEDOMNI", label: "DataBar Stacked Omni", bcid: "databarstackedomni", sample: "(01)24012345678905" },
      { key: "DATABARLIMITED", label: "DataBar Limited", bcid: "databarlimited", sample: "(01)09521234543213" },
      { key: "DATABAREXPANDED", label: "DataBar Expanded", bcid: "databarexpanded", sample: "(01)09521234543213(3103)000123" },
      { key: "DATABAREXPANDEDSTACKED", label: "DataBar Expanded Stacked", bcid: "databarexpandedstacked", sample: "(01)09521234543213(3103)000123", opts: { segments: 4 } }
    ] },
    { group: "MSI", items: [
      { key: "MSI", label: "MSI", bcid: "msi", sample: "0123456789" },
      { key: "MSI10", label: "MSI10", bcid: "msi", sample: "0123456789", opts: { includecheck: true, checktype: "mod10" } },
      { key: "MSI11", label: "MSI11", bcid: "msi", sample: "0123456789", opts: { includecheck: true, checktype: "mod11" } },
      { key: "MSI1010", label: "MSI1010", bcid: "msi", sample: "0123456789", opts: { includecheck: true, checktype: "mod1010" } },
      { key: "MSI1110", label: "MSI1110", bcid: "msi", sample: "0123456789", opts: { includecheck: true, checktype: "mod1110" } }
    ] },
    { group: "邮政", items: [
      { key: "POSTNET", label: "POSTNET", bcid: "postnet", sample: "01234" },
      { key: "PLANET", label: "PLANET", bcid: "planet", sample: "01234567890" },
      { key: "ONECODE", label: "USPS Intelligent Mail", bcid: "onecode", sample: "0123456709498765432101234567891" },
      { key: "ROYALMAIL", label: "Royal Mail 4 State", bcid: "royalmail", sample: "LE28HS9Z" },
      { key: "KIX", label: "KIX(荷兰邮政)", bcid: "kix", sample: "1231FZ13XHS" },
      { key: "JAPANPOST", label: "Japan Post", bcid: "japanpost", sample: "6540123789-A-K-Z" },
      { key: "AUSPOST", label: "Australia Post", bcid: "auspost", sample: "5956439111ABA 9", opts: { custinfoenc: "character" } },
      { key: "IDENTCODE", label: "Deutsche Post Identcode", bcid: "identcode", sample: "563102430313" },
      { key: "LEITCODE", label: "Deutsche Post Leitcode", bcid: "leitcode", sample: "21348075016401" }
    ] },
    { group: "其他", items: [
      { key: "codabar", label: "Codabar", bcid: "rationalizedCodabar", sample: "A0123456789B" },
      { key: "CODE11", label: "Code 11", bcid: "code11", sample: "0123456789" },
      { key: "TELEPEN", label: "Telepen", bcid: "telepen", sample: "ABCDEF" },
      { key: "TELEPENNUMERIC", label: "Telepen Numeric", bcid: "telepennumeric", sample: "01234567" },
      { key: "PLESSEY", label: "Plessey", bcid: "plessey", sample: "01234ABCD" },
      { key: "pharmacode", label: "Pharmacode", bcid: "pharmacode", sample: "117480" },
      { key: "PHARMACODE2", label: "Pharmacode Two-Track", bcid: "pharmacode2", sample: "117480" },
      { key: "CHANNELCODE", label: "Channel Code", bcid: "channelcode", sample: "3493" },
      { key: "BC412", label: "BC412", bcid: "bc412", sample: "BC412SEMI", opts: { semi: true } },
      { key: "FLATTERMARKEN", label: "Flattermarken", bcid: "flattermarken", sample: "11099" }
    ] }
  ];

  var SYM_INDEX = {};
  SYMBOLOGIES.forEach(function (group) {
    group.items.forEach(function (item) { SYM_INDEX[item.key] = item; });
  });

  var FONT_FALLBACK = ["OCR-B", "Monospace", "Consolas", "Arial", "Helvetica", "微软雅黑", "思源黑体", "阿里巴巴普惠体", "宋体", "Times New Roman"];
  var EXTRA_POSITIONS = [["top", "顶部"], ["topleft", "左上"], ["topright", "右上"], ["bottom", "底部"], ["bottomleft", "左下"], ["bottomright", "右下"]];
  var EXTRA_MODES = [["text", "单条文本"], ["seq", "自增序号"], ["batch", "批量多行"], ["table", "表格列"]];

  var state = {
    index: 0,
    vertical: false,
    extras: [],
    nextExtraId: 1,
    templates: [],
    table: null,
    sheetData: null,
    fonts: FONT_FALLBACK.slice(0),
    lastVec: null,
    docPath: "",
    spots: [],
    selection: 0,
    tableStartRow: 0,
    tableRowMap: null,
    docReqSeq: 0,
    tableReqSeq: 0,
    ocrReqSeq: 0,
    docTimer: null,
    ignoreSelUntil: 0,
    ready: false,
    // 用户手动改过导出目录后, 不再自动覆盖。
    dirTouched: false,
    busy: false
  };

  function hasBridge() {
    return !!(window.YunLiTool && window.chrome && window.chrome.webview);
  }

  function setStatus(text, kind, reveal) {
    var el = $("bc-status");
    if (!el) return;
    el.textContent = text;
    el.className = "status" + (kind === "err" ? " err" : "");
    // 导出操作在页面底部触发, 窄窗时状态行可能滚出视口;
    // 仅显式要求时滚动, 避免每次输入重绘预览都抢走滚动位置。
    if (reveal) { try { el.scrollIntoView({ block: "nearest" }); } catch (e) {} }
  }

  // ---------- 编码 ----------

  function pad3(n) { return ("00" + n).slice(-3); }

  function code128RawText(subset, text) {
    var s = String(text == null ? "" : text);
    if (s === "") throw Error("请输入条码内容。");
    var out = subset === "A" ? "^103" : (subset === "B" ? "^104" : "^105");
    var i;
    if (subset === "C") {
      if (!/^\d+$/.test(s)) throw Error("CODE128C 仅支持纯数字。");
      if (s.length % 2 !== 0) throw Error("CODE128C 需要偶数位数字，当前 " + s.length + " 位。");
      for (i = 0; i < s.length; i += 2) out += "^" + pad3(parseInt(s.substr(i, 2), 10));
      return out;
    }
    for (i = 0; i < s.length; i++) {
      var code = s.charCodeAt(i);
      if (subset === "A") {
        if (code > 95) throw Error("CODE128A 仅支持大写字母、数字与控制字符，第 " + (i + 1) + " 位「" + s.charAt(i) + "」不合法。");
        out += "^" + pad3(code >= 32 ? code - 32 : code + 64);
      } else {
        if (code < 32 || code > 127) throw Error("CODE128B 仅支持 ASCII 可见字符，第 " + (i + 1) + " 位不在范围内。");
        out += "^" + pad3(code - 32);
      }
    }
    return out;
  }

  function encodeOptions(def, text) {
    var opts = {
      bcid: def.bcid,
      text: String(text == null ? "" : text),
      scale: 1,
      includetext: false,
      paddingleft: 0, paddingright: 0, paddingtop: 0, paddingbottom: 0
    };
    if (def.subset) {
      opts.text = code128RawText(def.subset, text);
      opts.raw = true;
    }
    if (def.opts) {
      for (var k in def.opts) { if (Object.prototype.hasOwnProperty.call(def.opts, k)) opts[k] = def.opts[k]; }
    }
    return opts;
  }

  function measureText(str, font, fwidth, fheight) {
    if (!bwip || !bwip.FontLib) return { width: String(str).length * fwidth * 0.6, ascent: fheight * 0.75, descent: fheight * 0.25 };
    try {
      var fid = bwip.FontLib.lookup(font);
      var width = 0, ascent = 0, descent = 0;
      for (var i = 0; i < str.length; i++) {
        var g = bwip.FontLib.getglyph(fid, str.charCodeAt(i), fwidth | 0, fheight | 0);
        if (!g) continue;
        ascent = Math.max(ascent, g.top);
        descent = Math.max(descent, g.height - g.top);
        width += i === str.length - 1 ? g.left + g.width : g.advance;
      }
      return { width: width, ascent: ascent, descent: descent };
    } catch (e) {
      return { width: String(str).length * fwidth * 0.6, ascent: fheight * 0.75, descent: fheight * 0.25 };
    }
  }

  // 收集 bwip 图元：竖线/横线转精确矩形，多边形按 fill() 分组成 even-odd 形状。
  function Collector() {
    this.bars = [];
    this.shapes = [];
    this.pending = null;
    this.w = 0;
    this.h = 0;
  }
  Collector.prototype = {
    setopts: function (o) { this.opts = o; },
    scale: function () { return [1, 1]; },
    measure: function (str, font, fw, fh) { return measureText(str, font, fw, fh); },
    font: function () {},
    init: function (w, h) { this.w = w; this.h = h; },
    line: function (x0, y0, x1, y1, lw) {
      lw = Math.round(lw) || 1;
      var w2 = (lw / 2) | 0;
      var x, y, w, h;
      if (x0 === x1) {
        x = x0 - lw + w2; w = lw;
        y = Math.min(y0, y1); h = Math.abs(y1 - y0) + 1;
      } else {
        y = y0 - w2; h = lw;
        x = Math.min(x0, x1); w = Math.abs(x1 - x0) + 1;
      }
      if (w > 0 && h > 0) this.bars.push([x, y, w, h]);
    },
    polygon: function (pts) {
      if (!this.pending) this.pending = [];
      var copy = [];
      for (var i = 0; i < pts.length; i++) copy.push([pts[i][0], pts[i][1]]);
      this.pending.push(copy);
    },
    hexagon: function (pts) { this.polygon(pts); },
    ellipse: function (x, y, rx, ry) {
      if (!this.pending) this.pending = [];
      var pts = [], i, a;
      for (i = 0; i < 24; i++) {
        a = (i / 24) * Math.PI * 2;
        pts.push([x + Math.cos(a) * rx, y + Math.sin(a) * ry]);
      }
      this.pending.push(pts);
    },
    fill: function () {
      if (this.pending && this.pending.length) this.shapes.push(this.pending);
      this.pending = null;
    },
    text: function () {},
    clip: function () { this.pending = null; },
    unclip: function () {},
    end: function () { return { w: this.w, h: this.h, bars: this.bars, shapes: this.shapes }; }
  };

  function readDisplayText(def, text) {
    var fallback = String(text == null ? "" : text);
    if (def && (def.bcid === "code39ext" || def.bcid === "code93ext")) return fallback;
    if (!bwip) return fallback;
    try {
      var opts = encodeOptions(def, text);
      opts.includetext = true;
      opts.includecheckintext = true;
      var raw = bwip.raw(opts);
      if (!raw || !raw.length || !raw[0].txt) return fallback;
      var parts = [];
      for (var i = 0; i < raw[0].txt.length; i++) {
        var t = raw[0].txt[i];
        if (t && t[0]) parts.push(String(t[0]));
      }
      var joined = parts.join("").replace(/\s+/g, " ").trim();
      return joined || fallback;
    } catch (e) {
      return fallback;
    }
  }

  function encodeSymbol(text, def) {
    if (!bwip) throw Error("离线条码引擎未加载，请重新打开面板。");
    if (!def) throw Error("请选择条码类型。");
    var collector = new Collector();
    var out = bwip.render(encodeOptions(def, text), collector);
    if (!out || (!out.bars.length && !out.shapes.length)) throw Error("该内容无法编码为 " + def.label + "。");
    return { w: out.w || collector.w, h: out.h || collector.h, bars: out.bars, shapes: out.shapes, displayText: readDisplayText(def, text) };
  }

  // ---------- 样式 ----------

  function clampNum(value, min, max, fallback) {
    var n = Number(value);
    if (!isFinite(n)) n = fallback;
    if (n < min) n = min;
    if (n > max) n = max;
    return n;
  }

  function pxStyle() {
    return {
      modW: clampNum($("bc-width").value, 1, 20, 2),
      barH: clampNum($("bc-height").value, 10, 300, 100),
      margin: clampNum($("bc-margin").value, 0, 60, 10),
      showText: $("bc-show-text").checked,
      font: $("bc-font").value || "Monospace",
      fontSize: clampNum($("bc-font-size").value, 6, 60, 20),
      textGap: clampNum($("bc-text-gap").value, -5, 20, 0),
      textMargin: clampNum($("bc-text-margin").value, 0, 40, 2),
      textPos: getRadio("bc-text-pos") || "bottom",
      textAlign: getRadio("bc-text-align") || "center",
      fontStyle: getRadio("bc-font-style") || "normal",
      colorMode: getRadio("bc-color-mode") || "k100",
      fg: $("bc-fg").value || "#000000",
      bg: $("bc-bg").value || "#ffffff",
      bgTrans: $("bc-bg-trans").checked,
      spot: $("bc-spot").value || ""
    };
  }

  function extraTextFor(item, idx) {
    if (item.mode === "seq") {
      var base = Number(item.start);
      var num = (isFinite(base) ? base : 1) + idx;
      var pad = Math.max(0, Math.min(12, Number(item.pad) || 0));
      var body = pad > 0 ? ("000000000000" + num).slice(-Math.max(pad, String(num).length)) : String(num);
      return String(item.prefix || "") + body;
    }
    if (item.mode === "batch") {
      var lines = String(item.text || "").split(/\r?\n/);
      var line = lines[idx % Math.max(1, lines.length)];
      return String(line == null ? "" : line).trim();
    }
    if (item.mode === "table") {
      var rows = state.table && state.table.rows ? state.table.rows : [];
      var rowIdx = (state.tableRowMap && idx < state.tableRowMap.length)
        ? state.tableRowMap[idx]
        : ((state.tableStartRow || 0) + idx);
      var row = rows[rowIdx];
      if (!row) return "";
      var col = Math.max(0, Number(item.col) || 0);
      return String(row[col] == null ? "" : row[col]).trim();
    }
    return String(item.text || "");
  }

  function activeExtras(index) {
    var list = [];
    for (var i = 0; i < state.extras.length; i++) {
      var item = state.extras[i];
      var text = extraTextFor(item, index === undefined ? state.index : index);
      if (text) list.push({ pos: item.pos, text: text, size: Math.max(6, Math.min(72, Number(item.size) || 14)) });
    }
    return list;
  }

  function alignAnchor(align, left, right) {
    if (align === "left") return { x: left, anchor: "start" };
    if (align === "right") return { x: right, anchor: "end" };
    return { x: (left + right) / 2, anchor: "middle" };
  }

  function buildVector(text, def, style, extras, index) {
    var sym = encodeSymbol(text, def);
    var sx = style.modW;
    var sy = style.barH / Math.max(1, sym.h);
    var barW = sym.w * sx;
    var margin = style.margin;

    var topExtras = [], bottomExtras = [];
    extras.forEach(function (ex) {
      if (ex.pos.indexOf("top") === 0) topExtras.push(ex); else bottomExtras.push(ex);
    });

    var lineH = function (ex) { return ex.size * 1.25; };
    var topExtraH = 0, bottomExtraH = 0;
    topExtras.forEach(function (ex) { topExtraH += lineH(ex); });
    bottomExtras.forEach(function (ex) { bottomExtraH += lineH(ex); });

    var readH = style.showText ? Math.max(style.fontSize * 1.2, style.fontSize + style.textMargin) : 0;
    var readTop = style.showText && style.textPos === "top" ? readH : 0;
    var readBottom = style.showText && style.textPos === "bottom" ? readH : 0;

    var innerX = margin;
    var innerTop = margin + topExtraH + readTop;
    var width = margin * 2 + barW;
    var height = margin * 2 + topExtraH + readTop + style.barH + readBottom + bottomExtraH;

    var bars = [], shapes = [], texts = [];
    var i, j, k;

    for (i = 0; i < sym.bars.length; i++) {
      var b = sym.bars[i];
      bars.push([innerX + b[0] * sx, innerTop + b[1] * sy, b[2] * sx, b[3] * sy]);
    }
    for (i = 0; i < sym.shapes.length; i++) {
      var shape = [];
      for (j = 0; j < sym.shapes[i].length; j++) {
        var sub = [];
        for (k = 0; k < sym.shapes[i][j].length; k++) {
          sub.push([innerX + sym.shapes[i][j][k][0] * sx, innerTop + sym.shapes[i][j][k][1] * sy]);
        }
        shape.push(sub);
      }
      shapes.push(shape);
    }

    var bold = style.fontStyle === "bold" || style.fontStyle === "bolditalic";
    var italic = style.fontStyle === "italic" || style.fontStyle === "bolditalic";
    var cursor = margin;

    topExtras.forEach(function (ex) {
      var align = ex.pos.indexOf("left") !== -1 ? "left" : (ex.pos.indexOf("right") !== -1 ? "right" : "center");
      var a = alignAnchor(align, margin, margin + barW);
      texts.push({ text: ex.text, x: a.x, y: cursor + ex.size, size: ex.size, anchor: a.anchor, bold: false, italic: false, gap: 0, role: "extra" });
      cursor += lineH(ex);
    });

    if (style.showText && style.textPos === "top") {
      var up = alignAnchor(style.textAlign, margin, margin + barW);
      texts.push({
        text: sym.displayText, x: up.x, y: innerTop - style.textMargin - style.fontSize * 0.18,
        size: style.fontSize, anchor: up.anchor, bold: bold, italic: italic, gap: style.textGap, role: "read"
      });
    }

    if (style.showText && style.textPos === "bottom") {
      var down = alignAnchor(style.textAlign, margin, margin + barW);
      texts.push({
        text: sym.displayText, x: down.x, y: innerTop + style.barH + style.textMargin + style.fontSize * 0.92,
        size: style.fontSize, anchor: down.anchor, bold: bold, italic: italic, gap: style.textGap, role: "read"
      });
    }

    cursor = innerTop + style.barH + readBottom;
    bottomExtras.forEach(function (ex) {
      var align = ex.pos.indexOf("left") !== -1 ? "left" : (ex.pos.indexOf("right") !== -1 ? "right" : "center");
      var a = alignAnchor(align, margin, margin + barW);
      texts.push({ text: ex.text, x: a.x, y: cursor + ex.size, size: ex.size, anchor: a.anchor, bold: false, italic: false, gap: 0, role: "extra" });
      cursor += lineH(ex);
    });

    var vec = {
      ok: true,
      key: def.key,
      bcid: def.bcid,
      index: index,
      rawText: String(text),
      displayText: sym.displayText,
      width: Math.round(width * 100) / 100,
      height: Math.round(height * 100) / 100,
      widthMm: Math.round(width * MM_PER_PX * 1000) / 1000,
      heightMm: Math.round(height * MM_PER_PX * 1000) / 1000,
      barW: barW,
      barH: style.barH,
      margin: margin,
      bars: bars,
      shapes: shapes,
      texts: texts
    };
    if (state.vertical) rotateVector(vec);
    return vec;
  }

  // 顺时针旋转 90°：新宽 = 旧高，新高 = 旧宽；(x,y) → (H - y, x)。
  function rotateVector(vec) {
    var H = vec.height;
    var i, j, k;
    var bars = [];
    for (i = 0; i < vec.bars.length; i++) {
      var b = vec.bars[i];
      bars.push([H - b[1] - b[3], b[0], b[3], b[2]]);
    }
    var shapes = [];
    for (i = 0; i < vec.shapes.length; i++) {
      var shape = [];
      for (j = 0; j < vec.shapes[i].length; j++) {
        var sub = [];
        for (k = 0; k < vec.shapes[i][j].length; k++) {
          sub.push([H - vec.shapes[i][j][k][1], vec.shapes[i][j][k][0]]);
        }
        shape.push(sub);
      }
      shapes.push(shape);
    }
    for (i = 0; i < vec.texts.length; i++) {
      var t = vec.texts[i];
      var nx = H - t.y;
      var ny = t.x;
      t.x = nx; t.y = ny;
      t.rotate = 90;
    }
    vec.bars = bars;
    vec.shapes = shapes;
    var oldW = vec.width;
    vec.width = vec.height;
    vec.height = oldW;
    vec.widthMm = Math.round(vec.width * MM_PER_PX * 1000) / 1000;
    vec.heightMm = Math.round(vec.height * MM_PER_PX * 1000) / 1000;
    vec.vertical = true;
    return vec;
  }

  // ---------- 渲染 ----------

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function fmt(n) {
    return (Math.round(n * 100) / 100).toString();
  }

  function buildSvg(vec, style) {
    var w = vec.width, h = vec.height;
    var fg = style.colorMode === "custom" ? style.fg : (style.colorMode === "spot" ? "#3e5bce" : "#000000");
    var bg = style.bgTrans ? "" : (style.colorMode === "custom" ? style.bg : "#ffffff");
    var out = [];
    out.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + fmt(w) + ' ' + fmt(h) + '" width="' + fmt(w) + '" height="' + fmt(h) + '" role="img" aria-label="' + esc(vec.displayText) + '">');
    if (bg) out.push('<rect width="' + fmt(w) + '" height="' + fmt(h) + '" fill="' + esc(bg) + '"/>');
    out.push('<g fill="' + esc(fg) + '" stroke="none">');
    for (var i = 0; i < vec.bars.length; i++) {
      var b = vec.bars[i];
      out.push('<rect x="' + fmt(b[0]) + '" y="' + fmt(b[1]) + '" width="' + fmt(b[2]) + '" height="' + fmt(b[3]) + '"/>');
    }
    for (var s = 0; s < vec.shapes.length; s++) {
      var shape = vec.shapes[s];
      if (!shape.length) continue;
      var d = [];
      for (var j = 0; j < shape.length; j++) {
        var sub = shape[j];
        if (!sub.length) continue;
        d.push("M" + fmt(sub[0][0]) + " " + fmt(sub[0][1]));
        for (var k = 1; k < sub.length; k++) d.push("L" + fmt(sub[k][0]) + " " + fmt(sub[k][1]));
        d.push("Z");
      }
      if (d.length) out.push('<path fill-rule="evenodd" d="' + d.join("") + '"/>');
    }
    out.push("</g>");
    for (var t = 0; t < vec.texts.length; t++) {
      var tx = vec.texts[t];
      var anchor = tx.anchor === "start" ? "start" : (tx.anchor === "end" ? "end" : "middle");
      var transform = tx.rotate ? ' transform="rotate(' + tx.rotate + " " + fmt(tx.x) + " " + fmt(tx.y) + ')"' : "";
      out.push('<text x="' + fmt(tx.x) + '" y="' + fmt(tx.y) + '" text-anchor="' + anchor + '"' +
        ' font-family="' + esc(style.font) + '" font-size="' + fmt(tx.size) + '"' +
        (tx.bold ? ' font-weight="bold"' : "") + (tx.italic ? ' font-style="italic"' : "") +
        (tx.gap ? ' letter-spacing="' + fmt(tx.gap) + '"' : "") +
        ' fill="' + esc(fg) + '"' + transform + ">" + esc(tx.text) + "</text>");
    }
    out.push("</svg>");
    return out.join("");
  }

  // ---------- 数据 ----------

  function getItems() {
    var raw = $("bc-content").value || "";
    var sepType = $("bc-sep").value;
    var parts;
    if (sepType === "space") parts = raw.split(/\s+/);
    else if (sepType === "custom") parts = raw.split($("bc-sep-custom").value || ",");
    else parts = raw.split(/\r?\n/);
    return parts.map(function (s) { return s.trim(); }).filter(Boolean);
  }

  function getRadio(id) {
    var box = $(id);
    if (!box) return "";
    var el = box.querySelector('.seg-btn[aria-checked="true"]');
    return el ? el.getAttribute("data-value") : "";
  }

  function setRadio(id, val, onChanged) {
    var box = $(id);
    if (!box) return;
    var buttons = box.querySelectorAll(".seg-btn");
    for (var i = 0; i < buttons.length; i++) {
      var on = buttons[i].getAttribute("data-value") === val;
      buttons[i].setAttribute("aria-checked", on ? "true" : "false");
      buttons[i].tabIndex = on ? 0 : -1;
    }
    if (onChanged) onChanged(val);
  }

  function wireSeg(id, onChanged) {
    var group = $(id);
    if (!group) return;
    group.addEventListener("click", function (ev) {
      var btn = ev.target.closest ? ev.target.closest(".seg-btn") : null;
      if (!btn) return;
      setRadio(id, btn.getAttribute("data-value"), onChanged);
    });
    group.addEventListener("keydown", function (ev) {
      var buttons = Array.prototype.slice.call(group.querySelectorAll(".seg-btn"));
      var index = buttons.indexOf(ev.target);
      if (index < 0 || buttons.length === 0) return;
      var next = index;
      if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") next = (index + buttons.length - 1) % buttons.length;
      else if (ev.key === "ArrowRight" || ev.key === "ArrowDown") next = (index + 1) % buttons.length;
      else if (ev.key === "Home") next = 0;
      else if (ev.key === "End") next = buttons.length - 1;
      else return;
      ev.preventDefault();
      var target = buttons[next];
      setRadio(id, target.getAttribute("data-value"), onChanged);
      target.focus();
    });
  }

  // ---------- 下拉填充 ----------

  function populateSymbologies(filter) {
    var sel = $("bc-symbology");
    var keep = sel.value || "CODE128";
    var q = String(filter || "").trim().toLowerCase();
    sel.textContent = "";
    var total = 0;
    SYMBOLOGIES.forEach(function (group) {
      var matches = group.items.filter(function (it) {
        return !q || group.group.toLowerCase().indexOf(q) !== -1 || it.key.toLowerCase().indexOf(q) !== -1 || it.label.toLowerCase().indexOf(q) !== -1;
      });
      if (!matches.length) return;
      var og = document.createElement("optgroup");
      og.label = group.group + " (" + matches.length + ")";
      matches.forEach(function (it) {
        var opt = document.createElement("option");
        opt.value = it.key;
        opt.textContent = it.label;
        og.appendChild(opt);
        total++;
      });
      sel.appendChild(og);
    });
    if (total === 0) {
      var empty = document.createElement("option");
      empty.value = "";
      empty.disabled = true;
      empty.textContent = "无匹配码制";
      sel.appendChild(empty);
      sel.value = "";
    } else if (sel.querySelector('option[value="' + keep + '"]')) {
      sel.value = keep;
    }
  }

  function populateFonts(list) {
    var sel = $("bc-font");
    var keep = sel.value || "OCR-B";
    var merged = [];
    list.forEach(function (f) { if (f && merged.indexOf(f) === -1) merged.push(f); });
    state.fonts = merged.length ? merged : FONT_FALLBACK.slice(0);
    sel.textContent = "";
    state.fonts.forEach(function (f) {
      var opt = document.createElement("option");
      opt.value = f;
      opt.textContent = f;
      sel.appendChild(opt);
    });
    sel.value = state.fonts.indexOf(keep) !== -1 ? keep : state.fonts[0];
  }

  function populateSpots(list) {
    var sel = $("bc-spot");
    var keep = sel.value;
    var names = [];
    (list || state.spots || []).forEach(function (n) { if (n && names.indexOf(n) === -1) names.push(n); });
    sel.textContent = "";
    if (!names.length) {
      var none = document.createElement("option");
      none.value = "";
      none.textContent = "无文档专色";
      sel.appendChild(none);
      sel.disabled = true;
      return;
    }
    sel.disabled = false;
    names.forEach(function (n) {
      var opt = document.createElement("option");
      opt.value = n;
      opt.textContent = n;
      sel.appendChild(opt);
    });
    sel.value = names.indexOf(keep) !== -1 ? keep : names[0];
  }

  // ---------- 样式模板 ----------

  var TEMPLATE_KEY = "yunli-barcode-templates-v1";

  function readTemplateParams() {
    return {
      modW: $("bc-width").value,
      barH: $("bc-height").value,
      margin: $("bc-margin").value,
      showText: $("bc-show-text").checked,
      font: $("bc-font").value,
      fontSize: $("bc-font-size").value,
      textGap: $("bc-text-gap").value,
      textMargin: $("bc-text-margin").value,
      textPos: getRadio("bc-text-pos"),
      textAlign: getRadio("bc-text-align"),
      fontStyle: getRadio("bc-font-style"),
      colorMode: getRadio("bc-color-mode"),
      fg: $("bc-fg").value,
      bg: $("bc-bg").value,
      bgTrans: $("bc-bg-trans").checked,
      spot: $("bc-spot").value,
      outlineText: $("bc-outline-text").checked
    };
  }

  function applyTemplateParams(p) {
    if (!p) return;
    if (p.modW !== undefined) { $("bc-width").value = p.modW; $("bc-width-range").value = p.modW; }
    if (p.barH !== undefined) { $("bc-height").value = p.barH; $("bc-height-range").value = p.barH; }
    if (p.margin !== undefined) { $("bc-margin").value = p.margin; $("bc-margin-range").value = p.margin; }
    if (p.showText !== undefined) $("bc-show-text").checked = !!p.showText;
    if (p.fontSize !== undefined) $("bc-font-size").value = p.fontSize;
    if (p.textGap !== undefined) $("bc-text-gap").value = p.textGap;
    if (p.textMargin !== undefined) $("bc-text-margin").value = p.textMargin;
    if (p.bgTrans !== undefined) $("bc-bg-trans").checked = !!p.bgTrans;
    if (p.outlineText !== undefined) $("bc-outline-text").checked = !!p.outlineText;
    if (p.font && state.fonts.indexOf(p.font) !== -1) $("bc-font").value = p.font;
    if (p.fg) $("bc-fg").value = p.fg;
    if (p.bg) $("bc-bg").value = p.bg;
    if (p.spot) {
      var spotSel = $("bc-spot");
      var foundSpot = false;
      for (var si = 0; si < spotSel.options.length; si++) {
        if (spotSel.options[si].value === p.spot) { foundSpot = true; break; }
      }
      if (foundSpot) spotSel.value = p.spot;
    }
    setRadio("bc-text-pos", p.textPos || "bottom");
    setRadio("bc-text-align", p.textAlign || "center");
    setRadio("bc-font-style", p.fontStyle || "normal");
    setRadio("bc-color-mode", p.colorMode || "k100");
    $("bc-color-custom-row").hidden = (p.colorMode || "k100") !== "custom";
    $("bc-color-spot-row").hidden = (p.colorMode || "k100") !== "spot";
    $("bc-text-zone").classList.toggle("is-off", !$("bc-show-text").checked);
  }

  function loadTemplates() {
    state.templates = [{ name: "默认印刷黑 (K100)", builtin: true, params: { modW: 2, barH: 100, margin: 10, showText: true, fontSize: 20, textGap: 0, textMargin: 2, textPos: "bottom", textAlign: "center", fontStyle: "normal", colorMode: "k100", bgTrans: false, outlineText: false } }];
    try {
      var raw = window.localStorage.getItem(TEMPLATE_KEY);
      if (raw) {
        var list = JSON.parse(raw);
        if (Array.isArray(list) && list.length) {
          list.forEach(function (t) {
            if (t && t.name && t.params) state.templates.push({ name: String(t.name), params: t.params });
          });
        }
      }
    } catch (e) { /* 忽略损坏的本地模板 */ }
  }

  function saveTemplates() {
    try {
      var list = state.templates.filter(function (t) { return !t.builtin; }).map(function (t) { return { name: t.name, params: t.params }; });
      window.localStorage.setItem(TEMPLATE_KEY, JSON.stringify(list));
    } catch (e) { setStatus("本地存储不可用，模板仅在本次会话有效。", "err"); }
  }

  function populateTemplates() {
    var sel = $("bc-tpl-list");
    var keep = Number(sel.value) || 0;
    sel.textContent = "";
    state.templates.forEach(function (t, i) {
      var opt = document.createElement("option");
      opt.value = String(i);
      opt.textContent = t.name + (t.builtin ? "" : "（自定义）");
      sel.appendChild(opt);
    });
    if (keep < state.templates.length) sel.value = String(keep);
  }

  // ---------- 附加文字 ----------

  function renderExtraList() {
    var box = $("bc-extra-list");
    box.textContent = "";
    if (!state.extras.length) {
      var p = document.createElement("p");
      p.className = "empty-state";
      p.textContent = "暂无附加文字。点击上方按钮添加文本或自增序号。";
      box.appendChild(p);
      return;
    }
    state.extras.forEach(function (item) {
      var card = document.createElement("div");
      card.className = "bc-extra-item";

      var head = document.createElement("div");
      head.className = "bc-extra-head";
      var posSel = document.createElement("select");
      posSel.setAttribute("aria-label", "附加文字位置");
      EXTRA_POSITIONS.forEach(function (pair) {
        var o = document.createElement("option");
        o.value = pair[0];
        o.textContent = pair[1];
        posSel.appendChild(o);
      });
      posSel.value = item.pos;
      posSel.addEventListener("change", function () { item.pos = this.value; renderPreview(); });

      var textInput;
      if (item.mode === "batch" || item.mode === "table") {
        textInput = document.createElement("input");
        textInput.disabled = true;
        textInput.value = item.mode === "batch" ? "多行文本见下方" : "绑定表格列";
      } else {
        textInput = document.createElement("input");
        textInput.value = item.mode === "seq" ? (item.prefix || "") : (item.text || "");
        textInput.placeholder = item.mode === "seq" ? "序号前缀" : "输入附加文字";
        textInput.addEventListener("input", function () {
          if (item.mode === "seq") item.prefix = this.value; else item.text = this.value;
          renderPreview();
        });
      }

      var delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "icon-button";
      delBtn.setAttribute("aria-label", "删除附加文字");
      delBtn.appendChild(window.YunLiUI.icon("close"));
      delBtn.addEventListener("click", function () {
        state.extras = state.extras.filter(function (x) { return x.id !== item.id; });
        renderExtraList();
        renderPreview();
      });

      head.appendChild(posSel);
      head.appendChild(textInput);
      head.appendChild(delBtn);

      var meta = document.createElement("div");
      meta.className = "bc-extra-meta";
      var modeSel = document.createElement("select");
      modeSel.setAttribute("aria-label", "附加文字来源");
      EXTRA_MODES.forEach(function (m) {
        var o = document.createElement("option");
        o.value = m[0];
        o.textContent = m[1];
        modeSel.appendChild(o);
      });
      modeSel.value = item.mode;
      modeSel.addEventListener("change", function () {
        item.mode = this.value;
        renderExtraList();
        renderPreview();
      });

      var sizeInput = document.createElement("input");
      sizeInput.value = String(item.size);
      sizeInput.inputMode = "numeric";
      sizeInput.title = "字号";
      sizeInput.setAttribute("aria-label", "附加文字字号");
      sizeInput.addEventListener("input", function () {
        var v = Number(this.value);
        if (v >= 6 && v <= 72) { item.size = v; renderPreview(); }
      });
      meta.appendChild(modeSel);
      meta.appendChild(sizeInput);
      card.appendChild(head);
      card.appendChild(meta);

      if (item.mode === "seq") {
        var seqRow = document.createElement("div");
        seqRow.className = "bc-extra-seq";
        var startInput = document.createElement("input");
        startInput.value = String(item.start);
        startInput.inputMode = "numeric";
        startInput.title = "起始序号";
        startInput.setAttribute("aria-label", "起始序号");
        startInput.addEventListener("input", function () { item.start = Math.max(0, parseInt(this.value, 10) || 0); renderPreview(); });
        var padInput = document.createElement("input");
        padInput.value = String(item.pad);
        padInput.inputMode = "numeric";
        padInput.title = "补零位数";
        padInput.setAttribute("aria-label", "补零位数");
        padInput.addEventListener("input", function () { item.pad = Math.max(0, parseInt(this.value, 10) || 0); renderPreview(); });
        seqRow.appendChild(startInput);
        seqRow.appendChild(padInput);
        card.appendChild(seqRow);
      } else if (item.mode === "batch") {
        var area = document.createElement("textarea");
        area.rows = 3;
        area.className = "bc-extra-batch";
        area.value = item.text || "";
        area.placeholder = "每行一条，按序号依次取用";
        area.setAttribute("aria-label", "批量附加文字");
        area.addEventListener("input", function () { item.text = this.value; renderPreview(); });
        card.appendChild(area);
      } else if (item.mode === "table") {
        var colSel = document.createElement("select");
        colSel.setAttribute("aria-label", "表格列");
        colSel.className = "bc-extra-col";
        var cols = state.table && state.table.headers ? state.table.headers : [];
        if (!cols.length) {
          var none = document.createElement("option");
          none.value = "0";
          none.textContent = "尚未导入表格";
          colSel.appendChild(none);
        } else {
          cols.forEach(function (name, i) {
            var o = document.createElement("option");
            o.value = String(i);
            o.textContent = String.fromCharCode(65 + (i % 26)) + " 列 · " + (name || "未命名");
            colSel.appendChild(o);
          });
          colSel.value = String(Math.min(item.col || 0, cols.length - 1));
        }
        colSel.addEventListener("change", function () { item.col = Number(this.value) || 0; renderPreview(); });
        card.appendChild(colSel);
      }

      box.appendChild(card);
    });
  }

  // ---------- 预览 ----------

  function currentDef() {
    var key = $("bc-symbology").value || "CODE128";
    return SYM_INDEX[key] || SYM_INDEX.CODE128;
  }

  function customSizeLabel() {
    var w = Math.max(1, Number($("bc-exp-w").value) || 50);
    var h = Math.max(1, Number($("bc-exp-h").value) || 30);
    var unit = $("bc-exp-unit").value || "mm";
    if (unit === "px") {
      w = w * 25.4 / 96;
      h = h * 25.4 / 96;
    }
    return Math.round(w) + "x" + Math.round(h) + "mm";
  }

  function currentSizeLabel() {
    if ($("bc-exp-size-mode").value === "custom") return customSizeLabel();
    var v = state.lastVec;
    if (v && v.widthMm > 0 && v.heightMm > 0) {
      return Math.round(v.widthMm) + "x" + Math.round(v.heightMm) + "mm";
    }
    return customSizeLabel();
  }

  function syncLayoutGridRow() {
    var row = $("bc-layout-grid-row");
    if (!row) return;
    var dest = getRadio("bc-dest");
    var expMode = $("bc-exp-mode").value;
    row.hidden = !(dest === "ai" || (dest === "file" && expMode === "layout"));
  }

  function syncExportModeForFormat() {
    var modeEl = $("bc-exp-mode");
    var fmtEl = $("bc-exp-fmt");
    if (!modeEl || !fmtEl) return;
    var fmt = fmtEl.value || "pdf";
    if (fmt === "xlsx") modeEl.value = "excel";
    else if (modeEl.value === "excel") modeEl.value = "layout";
    else if (modeEl.value === "onepage" && fmt !== "pdf") modeEl.value = "layout";
    syncLayoutGridRow();
  }

  function colLabel(i) {
    var n = i + 1, s = "";
    while (n > 0) {
      var r = (n - 1) % 26;
      s = String.fromCharCode(65 + r) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function sampleName(tpl, fmt) {
    var def = currentDef();
    var items = getItems();
    var expMode = $("bc-exp-mode") ? $("bc-exp-mode").value : "single";
    var symName = (expMode === "excel") ? "Barcode" : (expMode === "layout" ? "Layout" : def.key);
    var sampleData = (expMode === "layout" || expMode === "excel") ? "" : (items[0] || def.sample);
    var d = new Date();
    var pad2 = function (n) { return ("0" + n).slice(-2); };
    return tpl
      .replace(/\{datetime\}/g, d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + "-" + pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds()))
      .replace(/\{date\}/g, d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()))
      .replace(/\{time\}/g, pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds()))
      .replace(/\{index:(\d+)\}/g, function (m, n) { return new Array(Math.max(1, Number(n)) + 1).join("0").slice(0, Math.max(0, Number(n) - 1)) + "1"; })
      .replace(/\{index\}/g, "1")
      .replace(/\{name\}/g, symName)
      .replace(/\{data\}/g, sampleData)
      .replace(/\{copy\}/g, "1")
      .replace(/\{total\}/g, String(items.length || 1))
      .replace(/\{size\}/g, currentSizeLabel())
      .replace(/\{ext\}/g, fmt || "pdf")
      .replace(/\{rand\}/g, "0000");
  }

  function updateNamePreview() {
    var fmt = $("bc-exp-fmt").value || "pdf";
    var tpl = $("bc-exp-tpl").value || "{name}-{index:3}";
    $("bc-exp-name-preview").textContent = "预览：" + sampleName(tpl, fmt) + "." + fmt;
  }

  function renderPreview(preserveStatus) {
    var items = getItems();
    if (state.index >= items.length) state.index = items.length - 1;
    if (state.index < 0) state.index = 0;
    $("bc-index").textContent = (items.length ? state.index + 1 : 0) + " / " + items.length;
    if ($("bc-prev")) $("bc-prev").disabled = items.length <= 1 || state.index <= 0;
    if ($("bc-next")) $("bc-next").disabled = items.length <= 1 || state.index >= items.length - 1;
    var symVal = $("bc-symbology").value;
    var def = currentDef();
    $("bc-valid-badge").textContent = symVal ? def.key : "无";

    var style = pxStyle();
    var stageEl = $("bc-stage");
    if (stageEl) stageEl.classList.toggle("is-trans", !!style.bgTrans);
    var text = items.length ? items[state.index] : "";
    var vec = null;
    var error = "";
    if (!symVal) {
      error = "没有匹配的码制，请调整筛选词。";
    } else if (!text) {
      error = "请输入条码内容。";
    } else {
      try {
        vec = buildVector(text, def, style, activeExtras(), state.index);
      } catch (e) {
        error = e.message || "编码失败。";
      }
    }

    state.lastVec = vec;
    if (vec) {
      $("bc-svg-wrap").innerHTML = buildSvg(vec, style);
      $("bc-fill-sample").hidden = true;
    } else {
      $("bc-svg-wrap").innerHTML = '<p class="bc-empty">' + esc(error) + "</p>";
      $("bc-fill-sample").hidden = !symVal;
    }

    var ruler = $("bc-ruler").value;
    var dimEl = $("bc-dim-label");
    if (!vec || ruler === "none") dimEl.hidden = true;
    else {
      dimEl.hidden = false;
      var mmW = vec.widthMm, mmH = vec.heightMm;
      if (ruler === "cm") dimEl.textContent = (mmW / 10).toFixed(2) + " × " + (mmH / 10).toFixed(2) + " cm";
      else if (ruler === "pt") dimEl.textContent = (vec.width * 0.75).toFixed(0) + " × " + (vec.height * 0.75).toFixed(0) + " pt";
      else if (ruler === "px") dimEl.textContent = Math.round(vec.width) + " × " + Math.round(vec.height) + " px";
      else dimEl.textContent = mmW.toFixed(1) + " × " + mmH.toFixed(1) + " mm";
    }

    var colorName = style.colorMode === "k100" ? "单黑K100" : (style.colorMode === "spot" ? ("专色·" + (style.spot || "未选")) : style.fg);
    var dest = getRadio("bc-dest");
    var destText = dest === "ai" ? "AI 矢量" : String($("bc-exp-fmt").value).toUpperCase();
    $("bc-foot-hint").textContent = items.length + " 条 · " + (symVal ? def.key : "无") + " · " + colorName + " · " + destText + "（px / mm）";

    if (!preserveStatus) {
      if (vec) setStatus("离线矢量编码就绪：" + items.length + " 条 " + def.label + "。", "");
      else setStatus(error, "err");
    }
    $("bc-run").disabled = !items.length || !symVal || state.busy;
    updateNamePreview();
    syncLayoutGridRow();
  }

  function updateRulePreview() {
    var prefix = $("bc-rule-prefix").value || "";
    var suffix = $("bc-rule-suffix").value || "";
    var start = Math.max(1, parseInt($("bc-rule-start").value, 10) || 1);
    var end = Math.max(start, parseInt($("bc-rule-end").value, 10) || start);
    var pad = $("bc-rule-pad").checked ? Math.max(2, String(end).length) : 0;
    var fmt = function (n) { return prefix + (pad ? ("000000000000" + n).slice(-pad) : String(n)) + suffix; };
    $("bc-rule-preview").textContent = "预览：" + fmt(start) + " ~ " + fmt(end) + "（共 " + (end - start + 1) + " 条）";
  }

  function switchTab(tabName) {
    ["data", "style", "extra", "export"].forEach(function (t) {
      var on = t === tabName;
      $("bc-tab-" + t).setAttribute("aria-selected", on ? "true" : "false");
      $("bc-tab-" + t).tabIndex = on ? 0 : -1;
      $("bc-panel-" + t).hidden = !on;
    });
  }

  // ---------- 桥接 ----------

  function refreshDocument(silent) {
    if (!hasBridge()) return;
    var seq = ++state.docReqSeq;
    window.YunLiTool.request("inspect").then(function (data) {
      if (seq !== state.docReqSeq) return;
      state.docPath = data.documentPath || "";
      state.spots = data.spots || [];
      state.selection = data.selection || 0;
      state.ready = true;
      populateSpots(state.spots);
      // 未手动指定目录时, 跟随当前文档放到同级 Barcode 子目录。
      if (!state.dirTouched) {
        var dir = state.docPath ? state.docPath.replace(/[\\/][^\\/]+$/, "") : (data.desktop || "");
        if (dir) $("bc-exp-dir").value = dir + "\\Barcode";
      }
      renderPreview(!!silent);
    }).catch(function () {
      if (seq !== state.docReqSeq) return;
      state.docPath = "";
      state.spots = [];
      state.selection = 0;
      populateSpots([]);
      if (!silent) renderPreview(true);
    });
  }

  function loadFonts() {
    if (!hasBridge()) { populateFonts(FONT_FALLBACK); return; }
    window.YunLiTool.request("barcodeFonts").then(function (data) {
      var list = (data && data.fonts && data.fonts.length) ? data.fonts : [];
      populateFonts(list.concat(FONT_FALLBACK));
      // 未打开文档时也给出默认导出目录, 避免点导出才报“请先选择导出文件夹”。
      if (!state.dirTouched && !$("bc-exp-dir").value && data && data.desktop) {
        $("bc-exp-dir").value = data.desktop + "\\Barcode";
      }
      renderPreview();
    }).catch(function () { populateFonts(FONT_FALLBACK); });
  }

  function appendItems(lines, dedupe) {
    var existing = getItems();
    var allowDedupe = dedupe !== false;
    lines.forEach(function (l) {
      var v = String(l || "").trim();
      if (v && (!allowDedupe || existing.indexOf(v) === -1)) existing.push(v);
    });
    $("bc-content").value = existing.join("\n");
    $("bc-sep").value = "newline";
    $("bc-sep-custom").hidden = true;
    state.index = 0;
    renderPreview();
  }

  function readTableFile(path) {
    var seq = ++state.tableReqSeq;
    setStatus("正在读取表格…", "");
    window.YunLiTool.request("barcodeReadTable", { path: path }).then(function (data) {
      if (seq !== state.tableReqSeq) return;
      var sheets = (data && data.sheets) || [];
      state.sheetData = sheets;
      var sheetSel = $("bc-table-sheet");
      sheetSel.textContent = "";
      sheets.forEach(function (sheet, i) {
        var opt = document.createElement("option");
        opt.value = String(i);
        opt.textContent = sheet.name || ("Sheet" + (i + 1));
        sheetSel.appendChild(opt);
      });
      if (!sheets.length) {
        setStatus("表格中没有可读工作表。", "err");
        return;
      }
      applySheet(sheets[0]);
      setStatus("已读取 " + sheets.length + " 个工作表。", "");
    }).catch(function (e) {
      if (seq !== state.tableReqSeq) return;
      setStatus(e.message || "表格读取失败。", "err");
    });
  }

  function applySheet(sheet) {
    state.table = { headers: sheet.headers || [], rows: sheet.rows || [] };
    state.tableRowMap = null;
    var colSel = $("bc-table-col");
    colSel.textContent = "";
    (state.table.headers || []).forEach(function (name, i) {
      var opt = document.createElement("option");
      opt.value = String(i);
      opt.textContent = colLabel(i) + " 列 · " + (name || "未命名");
      colSel.appendChild(opt);
    });
    if (!state.table.headers.length) {
      var opt2 = document.createElement("option");
      opt2.value = "0";
      opt2.textContent = "A 列";
      colSel.appendChild(opt2);
    }
    $("bc-table-row").value = "1";
    state.tableStartRow = 0;
    renderExtraList();
    setStatus("表格已就绪：" + state.table.rows.length + " 行 × " + Math.max(1, state.table.headers.length) + " 列。", "");
  }

  function importTable() {
    if (!state.table) { setStatus("请先选择表格文件。", "err"); return; }
    var col = Math.max(0, Number($("bc-table-col").value) || 0);
    var start = Math.max(0, (parseInt($("bc-table-row").value, 10) || 1) - 1);
    var lines = [];
    var rowMap = [];
    for (var r = start; r < state.table.rows.length; r++) {
      var row = state.table.rows[r];
      var v = row ? row[col] : null;
      if (v != null && String(v).trim()) {
        lines.push(String(v).trim());
        rowMap.push(r);
      }
    }
    if (!lines.length) { setStatus("所选列没有可用数据。", "err"); return; }
    // 默认替换当前内容，并用 tableRowMap 精确记录每条条码对应的原始表格行，防止附加文字错位。
    state.tableStartRow = start;
    state.tableRowMap = rowMap;
    $("bc-content").value = lines.join("\n");
    $("bc-sep").value = "newline";
    $("bc-sep-custom").hidden = true;
    state.index = 0;
    renderPreview();
    setStatus("已导入 " + lines.length + " 条数据（已替换原列表并对齐表格行）。", "");
  }

  function runOcr() {
    if (!hasBridge()) { setStatus("识码需要从 Illustrator 面板打开。", "err"); return; }
    var seq = ++state.ocrReqSeq;
    window.YunLiTool.request("barcodePickImage").then(function (picked) {
      if (seq !== state.ocrReqSeq) return null;
      if (!picked || !picked.path) return null;
      setStatus("正在识别图片中的条码…", "");
      return window.YunLiTool.request("barcodeOcrImage", { path: picked.path });
    }).then(function (data) {
      if (seq !== state.ocrReqSeq || !data) return;
      var texts = (data && data.texts) || [];
      if (!texts.length) { setStatus("未在图片中识别到条码数据。", "err"); return; }
      state.tableRowMap = null;
      appendItems(texts);
      setStatus("识别完成：" + texts.length + " 条（" + (data.engine || "本地引擎") + "）。", "");
    }).catch(function (e) {
      if (seq !== state.ocrReqSeq) return;
      setStatus(e.message || "识码失败。", "err");
    });
  }

  function tidyContent() {
    var items = getItems();
    var cleaned = [];
    items.forEach(function (line) {
      var v = line.replace(/\s+/g, "").replace(/[，。、；：""''（）【】]/g, "");
      if (v && cleaned.indexOf(v) === -1) cleaned.push(v);
    });
    if (!cleaned.length) { setStatus("没有可整理的有效数据。", "err"); return; }
    $("bc-content").value = cleaned.join("\n");
    $("bc-sep").value = "newline";
    $("bc-sep-custom").hidden = true;
    state.index = 0;
    renderPreview();
    setStatus("已整理为 " + cleaned.length + " 条唯一编码。", "");
  }

  // ---------- 执行 ----------

  function collectVectors() {
    var items = getItems();
    var def = currentDef();
    var style = pxStyle();
    var vectors = [];
    var errors = [];
    for (var i = 0; i < items.length; i++) {
      try {
        vectors.push(buildVector(items[i], def, style, activeExtras(i), i));
      } catch (e) {
        errors.push((i + 1) + ": " + (e.message || "编码失败"));
      }
    }
    return { vectors: vectors, errors: errors };
  }

  function payloadCommon() {
    var style = pxStyle();
    return {
      symbology: currentDef().key,
      colorMode: style.colorMode,
      spot: style.spot,
      fg: style.fg,
      bg: style.bg,
      bgTrans: style.bgTrans,
      font: style.font,
      outlineText: $("bc-outline-text").checked
    };
  }

  function setBusy(busy) {
    state.busy = !!busy;
    var btn = $("bc-run");
    if (btn) btn.disabled = !!busy || !getItems().length;
  }

  function runToAi(vectors) {
    var payload = {
      items: vectors,
      target: $("bc-ai-target").value || "artboard",
      cols: Math.max(1, Math.min(50, parseInt($("bc-ai-cols").value, 10) || 1)),
      gapX: Math.max(0, Number($("bc-ai-gapx").value) || 0),
      gapY: Math.max(0, Number($("bc-ai-gapy").value) || 0),
      style: payloadCommon()
    };
    setStatus("正在写入 Illustrator 文档…", "", true);
    setBusy(true);
    return window.YunLiTool.request("barcodeRunAi", payload).then(function (data) {
      state.ignoreSelUntil = Date.now() + 1200;
      var count = data && data.count !== undefined ? data.count : vectors.length;
      var warn = data && data.warnings && data.warnings.length ? " 警告：" + data.warnings.join("；") : "";
      setStatus("已生成 " + count + " 个条码到「" + ((data && data.layer) || "当前图层") + "」，可用 Ctrl+Z 撤回。" + warn, warn ? "err" : "", true);
    }).then(function () { setBusy(false); }, function (e) { setBusy(false); throw e; });
  }

  function runToFiles(vectors) {
    var dir = ($("bc-exp-dir").value || "").trim();
    if (!dir) {
      setStatus("请先选择导出文件夹。", "err", true);
      var input = $("bc-exp-dir");
      if (input) input.focus();
      return Promise.resolve();
    }
    var unit = $("bc-exp-unit").value || "mm";
    var customEnabled = $("bc-exp-size-mode").value === "custom";
    var maxDim = unit === "px" ? 24000 : 2000;
    var minDim = unit === "px" ? 10 : 1;
    var rawW = Number($("bc-exp-w").value);
    var rawH = Number($("bc-exp-h").value);
    if (customEnabled && (!isFinite(rawW) || !isFinite(rawH) || rawW < minDim || rawW > maxDim || rawH < minDim || rawH > maxDim)) {
      setStatus("自定义尺寸须在 " + minDim + " 到 " + maxDim + " " + unit + " 之间。", "err", true);
      return Promise.resolve();
    }
    var gapX = Math.max(0, Math.min(500, Number($("bc-ai-gapx").value) || 0));
    var gapY = Math.max(0, Math.min(500, Number($("bc-ai-gapy").value) || 0));
    var payload = {
      items: vectors,
      mode: $("bc-exp-mode").value,
      format: $("bc-exp-fmt").value,
      folder: dir,
      template: $("bc-exp-tpl").value || "{name}-{index:3}",
      style: payloadCommon(),
      columns: Math.max(1, Math.min(50, parseInt($("bc-ai-cols").value, 10) || 1)),
      gapX: gapX,
      gapY: gapY,
      customSize: {
        enabled: customEnabled,
        width: customEnabled ? rawW : 50,
        height: customEnabled ? rawH : 30,
        unit: unit,
        fit: $("bc-exp-fit").value || "fit"
      }
    };
    setStatus("正在导出 " + String(payload.format).toUpperCase() + "…", "");
    setBusy(true);
    return window.YunLiTool.request("barcodeExportFiles", payload).then(function (data) {
      var count = data && data.count !== undefined ? data.count : 0;
      var warn = data && data.warnings && data.warnings.length ? " 警告：" + data.warnings.join("；") : "";
      setStatus("导出完成：" + count + " 个文件已写入 " + dir + "。" + warn, warn ? "err" : "", true);
    }).then(function () { setBusy(false); }, function (e) { setBusy(false); throw e; });
  }

  function run() {
    if (state.busy) return;
    var items = getItems();
    if (!items.length) { setStatus("请先输入条码内容。", "err", true); return; }
    if (!$("bc-symbology").value) { setStatus("请先选择有效的码制。", "err", true); return; }
    if (!hasBridge()) {
      setStatus("独立预览模式：写入文档与导出需要在 Illustrator 面板中执行。", "err", true);
      return;
    }
    var gathered = collectVectors();
    if (gathered.errors.length) {
      setStatus("有 " + gathered.errors.length + " 条无法编码，首条错误：" + gathered.errors[0], "err", true);
      return;
    }
    if (getRadio("bc-dest") === "ai") {
      runToAi(gathered.vectors).catch(function (e) { setStatus(e.message || "写入文档失败。", "err", true); });
    } else {
      runToFiles(gathered.vectors).catch(function (e) { setStatus(e.message || "导出失败。", "err", true); });
    }
  }

  // ---------- 初始化 ----------

  loadTemplates();
  populateSymbologies("");
  populateFonts(FONT_FALLBACK);
  populateSpots([]);
  populateTemplates();
  renderExtraList();

  $("bc-prev").appendChild(window.YunLiUI.icon("arrow"));
  $("bc-prev").querySelector("svg").style.transform = "rotate(180deg)";
  $("bc-next").appendChild(window.YunLiUI.icon("arrow"));

  var bcTabNames = ["data", "style", "extra", "export"];
  bcTabNames.forEach(function (t, idx) {
    var tabEl = $("bc-tab-" + t);
    tabEl.addEventListener("click", function () { switchTab(t); });
    tabEl.addEventListener("keydown", function (ev) {
      var next = idx;
      if (ev.key === "ArrowLeft") next = (idx + bcTabNames.length - 1) % bcTabNames.length;
      else if (ev.key === "ArrowRight") next = (idx + 1) % bcTabNames.length;
      else if (ev.key === "Home") next = 0;
      else if (ev.key === "End") next = bcTabNames.length - 1;
      else return;
      ev.preventDefault();
      var target = bcTabNames[next];
      switchTab(target);
      $("bc-tab-" + target).focus();
    });
  });

  $("bc-prev").addEventListener("click", function () { state.index--; renderPreview(); });
  $("bc-next").addEventListener("click", function () { state.index++; renderPreview(); });
  $("bc-orient").addEventListener("click", function () {
    state.vertical = !state.vertical;
    this.textContent = state.vertical ? "竖排" : "横排";
    renderPreview();
  });
  $("bc-ruler").addEventListener("change", renderPreview);

  $("bc-sym-search").addEventListener("input", function () {
    populateSymbologies(this.value);
    renderPreview();
  });
  $("bc-symbology").addEventListener("change", function () {
    state.index = 0;
    renderPreview();
  });
  $("bc-content").addEventListener("input", function () {
    state.tableRowMap = null;
    state.index = 0;
    renderPreview();
  });
  $("bc-sep").addEventListener("change", function () {
    $("bc-sep-custom").hidden = this.value !== "custom";
    renderPreview();
  });
  $("bc-sep-custom").addEventListener("input", renderPreview);
  $("bc-fill-sample").addEventListener("click", function () {
    var def = currentDef();
    state.tableRowMap = null;
    $("bc-content").value = def.sample;
    $("bc-sep").value = "newline";
    $("bc-sep-custom").hidden = true;
    state.index = 0;
    renderPreview();
  });

  wireSeg("bc-input-mode", function (mode) {
    ["manual", "rule", "table", "ai"].forEach(function (m) {
      $("bc-in-" + m).hidden = m !== mode;
    });
    if (mode === "table" && !state.table) setStatus("选择 .xlsx / .csv 文件后可导入条码列。", "");
  });

  ["bc-rule-prefix", "bc-rule-suffix", "bc-rule-start", "bc-rule-end", "bc-rule-pad"].forEach(function (id) {
    $(id).addEventListener("input", updateRulePreview);
    $(id).addEventListener("change", updateRulePreview);
  });
  $("bc-rule-apply").addEventListener("click", function () {
    var prefix = $("bc-rule-prefix").value || "";
    var suffix = $("bc-rule-suffix").value || "";
    var start = Math.max(1, parseInt($("bc-rule-start").value, 10) || 1);
    var end = Math.min(start + 9999, Math.max(start, parseInt($("bc-rule-end").value, 10) || start));
    var pad = $("bc-rule-pad").checked ? Math.max(2, String(end).length) : 0;
    var lines = [];
    for (var n = start; n <= end; n++) {
      lines.push(prefix + (pad ? ("000000000000" + n).slice(-pad) : String(n)) + suffix);
    }
    state.tableRowMap = null;
    $("bc-content").value = lines.join("\n");
    $("bc-sep").value = "newline";
    $("bc-sep-custom").hidden = true;
    state.index = 0;
    renderPreview();
    setStatus("已生成 " + lines.length + " 条规则数据。", "");
  });

  $("bc-table-pick").addEventListener("click", function () {
    if (!hasBridge()) { setStatus("选择表格需要在 Illustrator 面板中执行。", "err"); return; }
    window.YunLiTool.request("barcodePickTable").then(function (data) {
      if (!data || !data.path) return;
      $("bc-table-file").value = data.path;
      readTableFile(data.path);
    }).catch(function (e) { setStatus(e.message || "无法打开表格。", "err"); });
  });
  $("bc-table-sheet").addEventListener("change", function () {
    if (!state.sheetData) return;
    var i = Number(this.value) || 0;
    if (state.sheetData[i]) applySheet(state.sheetData[i]);
  });
  $("bc-table-import").addEventListener("click", importTable);

  $("bc-ai-ocr").addEventListener("click", runOcr);
  $("bc-ai-tidy").addEventListener("click", tidyContent);

  [["bc-width-range", "bc-width"], ["bc-height-range", "bc-height"], ["bc-margin-range", "bc-margin"]].forEach(function (pair) {
    $(pair[0]).addEventListener("input", function () { $(pair[1]).value = this.value; renderPreview(); });
    $(pair[1]).addEventListener("input", function () { $(pair[0]).value = this.value; renderPreview(); });
  });

  wireSeg("bc-color-mode", function (val) {
    $("bc-color-custom-row").hidden = val !== "custom";
    $("bc-color-spot-row").hidden = val !== "spot";
    renderPreview();
  });
  ["bc-fg", "bc-bg", "bc-bg-trans", "bc-spot", "bc-font", "bc-font-size", "bc-text-gap", "bc-text-margin", "bc-outline-text"].forEach(function (id) {
    $(id).addEventListener("input", renderPreview);
    $(id).addEventListener("change", renderPreview);
  });
  $("bc-show-text").addEventListener("change", function () {
    $("bc-text-zone").classList.toggle("is-off", !this.checked);
    renderPreview();
  });
  wireSeg("bc-text-pos", renderPreview);
  wireSeg("bc-text-align", renderPreview);
  wireSeg("bc-font-style", renderPreview);

  $("bc-add-text").addEventListener("click", function () {
    state.extras.push({ id: state.nextExtraId++, pos: "bottom", mode: "text", text: "产品标签", prefix: "", start: 1, pad: 0, size: 14, col: 0 });
    renderExtraList();
    renderPreview();
  });
  $("bc-add-seq").addEventListener("click", function () {
    state.extras.push({ id: state.nextExtraId++, pos: "top", mode: "seq", text: "", prefix: "#", start: 1, pad: 3, size: 14, col: 0 });
    renderExtraList();
    renderPreview();
  });

  $("bc-tpl-save").addEventListener("click", function () {
    var rawName = window.prompt("模板名称", "自定义样式 " + (state.templates.length));
    var name = rawName ? String(rawName).trim() : "";
    if (!name) return;
    state.templates.push({ name: name.slice(0, 40), params: readTemplateParams() });
    saveTemplates();
    populateTemplates();
    $("bc-tpl-list").value = String(state.templates.length - 1);
    setStatus("已保存样式模板「" + name + "」。", "");
  });
  $("bc-tpl-apply").addEventListener("click", function () {
    var i = Number($("bc-tpl-list").value) || 0;
    if (!state.templates[i]) return;
    applyTemplateParams(state.templates[i].params);
    renderPreview();
    setStatus("已套用模板「" + state.templates[i].name + "」。", "");
  });
  $("bc-tpl-del").addEventListener("click", function () {
    var i = Number($("bc-tpl-list").value) || 0;
    var t = state.templates[i];
    if (!t) return;
    if (t.builtin) { setStatus("内置模板不能删除。", "err"); return; }
    state.templates.splice(i, 1);
    saveTemplates();
    populateTemplates();
    $("bc-tpl-list").value = "0";
    renderPreview();
    setStatus("已删除模板「" + t.name + "」。", "");
  });

  wireSeg("bc-dest", function (val) {
    $("bc-dest-ai").hidden = val !== "ai";
    $("bc-dest-file").hidden = val !== "file";
    $("bc-run").textContent = val === "ai" ? "生成到 AI" : "导出文件";
    syncLayoutGridRow();
    renderPreview();
  });
  $("bc-exp-mode").addEventListener("change", function () {
    if (this.value === "onepage") $("bc-exp-fmt").value = "pdf";
    else if (this.value === "excel") $("bc-exp-fmt").value = "xlsx";
    else if ($("bc-exp-fmt").value === "xlsx") $("bc-exp-fmt").value = "pdf";
    syncLayoutGridRow();
    renderPreview();
  });
  $("bc-exp-fmt").addEventListener("change", function () {
    syncExportModeForFormat();
    renderPreview();
  });
  $("bc-exp-size-mode").addEventListener("change", function () {
    var custom = this.value === "custom";
    $("bc-exp-custom-size").hidden = !custom;
    $("bc-exp-fit-row").hidden = !custom;
    updateNamePreview();
  });
  ["bc-exp-w", "bc-exp-h", "bc-exp-unit"].forEach(function (id) {
    $(id).addEventListener("input", updateNamePreview);
    $(id).addEventListener("change", updateNamePreview);
  });
  $("bc-exp-tpl").addEventListener("input", updateNamePreview);
  $("bc-exp-tpl-preset").addEventListener("change", function () {
    $("bc-exp-tpl").value = this.value;
    updateNamePreview();
  });
  var varButtons = document.querySelectorAll(".bc-tpl-vars button");
  for (var vb = 0; vb < varButtons.length; vb++) {
    varButtons[vb].addEventListener("click", function () {
      var input = $("bc-exp-tpl");
      var token = this.getAttribute("data-token") || "";
      var start = input.selectionStart == null ? input.value.length : input.selectionStart;
      var end = input.selectionEnd == null ? input.value.length : input.selectionEnd;
      input.value = input.value.slice(0, start) + token + input.value.slice(end);
      input.focus();
      input.selectionStart = input.selectionEnd = start + token.length;
      updateNamePreview();
    });
  }
  $("bc-exp-dir").addEventListener("input", function () { state.dirTouched = true; });
  $("bc-exp-browse").addEventListener("click", function () {
    if (!hasBridge()) { setStatus("选择目录需要在 Illustrator 面板中执行。", "err"); return; }
    window.YunLiTool.request("pickFolder").then(function (data) {
      if (data && data.path) { $("bc-exp-dir").value = data.path; state.dirTouched = true; renderPreview(); }
    }).catch(function (e) { setStatus(e.message || "无法选择目录。", "err"); });
  });
  $("bc-run").addEventListener("click", run);

  window.addEventListener("yunli:selectionChanged", function () {
    var view = $("view-barcode");
    if (!view || view.hidden || state.busy || Date.now() < state.ignoreSelUntil) return;
    if (state.docTimer) clearTimeout(state.docTimer);
    state.docTimer = setTimeout(function () {
      state.docTimer = null;
      if (!view.hidden && !state.busy && Date.now() >= state.ignoreSelUntil) refreshDocument(true);
    }, 200);
  });

  // 从工作台切回条码页时刷新文档路径与专色, 避免沿用上次打开的文档。
  window.addEventListener("hashchange", function () {
    var view = $("view-barcode");
    if (view && !view.hidden && hasBridge()) refreshDocument(true);
  });

  updateRulePreview();
  setRadio("bc-text-pos", "bottom");
  setRadio("bc-text-align", "center");
  setRadio("bc-font-style", "normal");
  setRadio("bc-color-mode", "k100");
  switchTab("data");
  renderPreview();
  if (hasBridge()) {
    var viewNow = $("view-barcode");
    if (viewNow && !viewNow.hidden) refreshDocument();
    loadFonts();
  }
})();
