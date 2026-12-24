// YunLi 条码宿主脚本。由 dispatch.jsx 通过 $.evalFile 载入，运行在 #targetengine "yunli-tools"。
//
// 入参: $.global.YUNLI_BARCODE      = 任务对象(可能只含 jobFile)
//       $.global.YUNLI_BARCODE_MODE = "runAi" | "exportAiPsd"
// 出参: $.global.YUNLI_BARCODE_RESULT = { count, layer?, files?, warnings }
//
// ExtendScript(ES3) 约束: 只用 var/function, 不用 let/const/箭头函数/forEach/Object.keys/模板字符串。

(function () {

    var PT_PER_MM = 72 / 25.4;
    // 面板 1px = 1/96 英寸, Illustrator 内部单位是 pt(1/72 英寸)。
    var PX_TO_PT = 72 / 96;

    // ---------------------------------------------------------------- 入参

    var mode = String($.global.YUNLI_BARCODE_MODE || "");
    var job = $.global.YUNLI_BARCODE || {};

    function loadJobFile() {
        var path = job && job.jobFile ? String(job.jobFile) : "";
        if (!path) return;
        var file = new File(path);
        if (!file.exists) throw new Error("条码任务文件已失效，请重试。");
        file.encoding = "UTF-8";
        if (!file.open("r")) throw new Error("无法读取条码任务文件。");
        var text;
        try { text = file.read(); }
        finally { file.close(); }
        job = JSON.parse(text);
    }

    // ---------------------------------------------------------------- 颜色

    function parseHex(hex, fallback) {
        var s = hex ? String(hex).replace(/^\s+|\s+$/g, "") : "";
        if (s.charAt(0) === "#") s = s.substring(1);
        if (s.length !== 6) return fallback;
        var r = parseInt(s.substring(0, 2), 16);
        var g = parseInt(s.substring(2, 4), 16);
        var b = parseInt(s.substring(4, 6), 16);
        if (isNaN(r) || isNaN(g) || isNaN(b)) return fallback;
        return [r, g, b];
    }

    function blackColor() {
        var c = new CMYKColor();
        c.cyan = 0;
        c.magenta = 0;
        c.yellow = 0;
        c.black = 100;
        return c;
    }

    function findSpot(doc, name) {
        if (!name) return null;
        var i;
        try {
            for (i = 0; i < doc.spots.length; i++) {
                if (String(doc.spots[i].name) === name) return doc.spots[i];
            }
        } catch (eSpots) {}
        try {
            for (i = 0; i < doc.swatches.length; i++) {
                var sw = doc.swatches[i];
                if (sw && sw.color && sw.color.typename === "SpotColor" && sw.color.spot && String(sw.color.spot.name) === name) {
                    return sw.color.spot;
                }
            }
        } catch (eSw) {}
        return null;
    }

    function makeColor(doc, style, warnings) {
        var modeName = style && style.colorMode ? String(style.colorMode) : "k100";
        if (modeName === "spot") {
            var spotName = style && style.spot ? String(style.spot) : "";
            var spot = findSpot(doc, spotName);
            if (!spot) {
                if (spotName) warnings.push("文档中找不到专色「" + spotName + "」，已改用 K100。");
                return blackColor();
            }
            var sc = new SpotColor();
            sc.spot = spot;
            sc.tint = 100;
            return sc;
        }
        if (modeName === "custom") {
            var rgb = parseHex(style ? style.fg : "", [0, 0, 0]);
            var rc = new RGBColor();
            rc.red = rgb[0];
            rc.green = rgb[1];
            rc.blue = rgb[2];
            return rc;
        }
        return blackColor();
    }

    function makeBackground(style) {
        if (!style) return null;
        var modeName = style.colorMode ? String(style.colorMode) : "k100";
        if (modeName === "custom") {
            if (style.bgTrans) return null;
            var rgb = parseHex(style.bg, [255, 255, 255]);
            var c = new RGBColor();
            c.red = rgb[0];
            c.green = rgb[1];
            c.blue = rgb[2];
            return c;
        }
        if (style.bgTrans) return null;
        var white = new CMYKColor();
        white.cyan = 0;
        white.magenta = 0;
        white.yellow = 0;
        white.black = 0;
        return white;
    }

    function copySpotToDoc(srcDoc, dstDoc, spotName) {
        if (!spotName || !srcDoc || !dstDoc) return;
        var src = findSpot(srcDoc, spotName);
        if (!src) return;
        if (findSpot(dstDoc, spotName)) return;
        var dst = null;
        try { dst = dstDoc.spots.add(); } catch (eAdd) { dst = null; }
        if (!dst) return;
        try { dst.name = String(src.name || spotName); } catch (eName) {}
        if (src.colorType !== undefined) {
            try { dst.colorType = src.colorType; } catch (eType) {}
        }
        try {
            var col = src.color;
            if (col) {
                var copied = null;
                if (col.typename === "CMYKColor") {
                    copied = new CMYKColor();
                    copied.cyan = Number(col.cyan) || 0;
                    copied.magenta = Number(col.magenta) || 0;
                    copied.yellow = Number(col.yellow) || 0;
                    copied.black = Number(col.black) || 0;
                } else if (col.typename === "RGBColor") {
                    copied = new RGBColor();
                    copied.red = Number(col.red) || 0;
                    copied.green = Number(col.green) || 0;
                    copied.blue = Number(col.blue) || 0;
                } else if (col.typename === "LabColor") {
                    copied = new LabColor();
                    copied.l = Number(col.l) || 0;
                    copied.a = Number(col.a) || 0;
                    copied.b = Number(col.b) || 0;
                } else if (col.typename === "GrayColor") {
                    copied = new GrayColor();
                    copied.gray = Number(col.gray) || 0;
                }
                if (copied) dst.color = copied;
            }
        } catch (eColor) {}
    }

    // ---------------------------------------------------------------- 字体

    var fontCache = {};

    function pushFontUnique(list, f) {
        if (!f) return;
        for (var k = 0; k < list.length; k++) if (list[k] === f) return;
        list.push(f);
    }

    function pickFontFromList(list, wantBold, wantItalic) {
        if (!list || !list.length) return null;
        var i;
        if (wantBold || wantItalic) {
            for (i = 0; i < list.length; i++) {
                var f = list[i];
                if (!f) continue;
                var st = "";
                try { st = String(f.style || "").toUpperCase(); } catch (eS) {}
                var isBold = st.indexOf("BOLD") >= 0 || st.indexOf("HEAVY") >= 0 || st.indexOf("BLACK") >= 0;
                var isItalic = st.indexOf("ITALIC") >= 0 || st.indexOf("OBLIQUE") >= 0;
                if (wantBold && !isBold) continue;
                if (wantItalic && !isItalic) continue;
                return f;
            }
        }
        for (i = 0; i < list.length; i++) {
            var g = list[i];
            if (!g) continue;
            var st2 = "";
            try { st2 = String(g.style || "").toUpperCase(); } catch (eS2) {}
            if (st2.indexOf("BOLD") === -1 && st2.indexOf("ITALIC") === -1 && st2.indexOf("OBLIQUE") === -1 && st2.indexOf("HEAVY") === -1 && st2.indexOf("BLACK") === -1) {
                return g;
            }
        }
        return list[0] || null;
    }

    function resolveFont(name, bold, italic) {
        var fonts = app.textFonts;
        if (!fonts || fonts.length === 0) return null;
        var wanted = name ? String(name) : "";
        var wantBold = !!bold;
        var wantItalic = !!italic;
        var cacheKey = wanted + "|" + (wantBold ? "b" : "") + (wantItalic ? "i" : "");
        if (fontCache[cacheKey]) return fontCache[cacheKey];
        var i, p;
        var family = [];
        if (wanted) {
            try { pushFontUnique(family, fonts.getByName(wanted)); } catch (eByName) {}
            for (i = 0; i < fonts.length; i++) {
                try {
                    var fam = String(fonts[i].family || "");
                    var nm = String(fonts[i].name || "");
                    if (fam === wanted || nm === wanted) pushFontUnique(family, fonts[i]);
                } catch (eF) {}
            }
        }
        var best = null;
        if (family.length > 0) {
            // 首选用户所选字体族: 同族内找粗/斜体，找不到也回退同族常规体。
            best = pickFontFromList(family, wantBold, wantItalic);
        } else {
            // 仅当所选字体不存在时，回退到常见字体。
            var fallback = [];
            var prefer = ["Helvetica", "Arial", "MyriadPro-Regular", "SimHei", "MicrosoftYaHei"];
            for (p = 0; p < prefer.length; p++) {
                try { pushFontUnique(fallback, fonts.getByName(prefer[p])); } catch (eP) {}
                for (i = 0; i < fonts.length; i++) {
                    try { if (String(fonts[i].family || "") === prefer[p]) pushFontUnique(fallback, fonts[i]); } catch (eP2) {}
                }
            }
            for (i = 0; i < fonts.length; i++) pushFontUnique(fallback, fonts[i]);
            best = pickFontFromList(fallback, wantBold, wantItalic);
        }
        if (best) fontCache[cacheKey] = best;
        return best;
    }

    // ---------------------------------------------------------------- 绘制

    // originX/originY 为该条码左上角在 AI 坐标系(pt, y 向上)中的位置。
    // sx/sy 同时承担 px→pt 与自定义尺寸缩放。
    function drawBarcodeInto(doc, layer, item, originX, originY, sx, sy, style, fgColor, bgColor, font) {
        if (!item) return 0;
        var i, j, k;

        var inner = layer.groupItems.add();
        inner.name = "Barcode_" + (item.key ? String(item.key) : "Item") + "_" + ((item.index || 0) + 1);

        var itemW = Number(item.width) || 0;
        var itemH = Number(item.height) || 0;

        if (bgColor) {
            var bgRect = inner.pathItems.rectangle(originY, originX, itemW * sx, itemH * sy);
            bgRect.stroked = false;
            bgRect.filled = true;
            bgRect.fillColor = bgColor;
        }

        var bars = item.bars || [];
        for (i = 0; i < bars.length; i++) {
            var r = bars[i];
            if (!r || r.length < 4) continue;
            var bw = Number(r[2]) * sx;
            var bh = Number(r[3]) * sy;
            if (bw <= 0 || bh <= 0) continue;
            // rectangle(top, left, width, height): top 为上边缘, 向下延展
            var bar = inner.pathItems.rectangle(originY - Number(r[1]) * sy, originX + Number(r[0]) * sx, bw, bh);
            bar.stroked = false;
            bar.filled = true;
            bar.fillColor = fgColor;
        }

        var shapes = item.shapes || [];
        for (i = 0; i < shapes.length; i++) {
            var subs = shapes[i];
            if (!subs || subs.length === 0) continue;
            var target = null;
            if (subs.length >= 2) {
                target = inner.compoundPathItems.add();
            }
            for (j = 0; j < subs.length; j++) {
                var pts = subs[j];
                if (!pts || pts.length < 3) continue;
                var anchorPts = [];
                for (k = 0; k < pts.length; k++) {
                    var p = pts[k];
                    if (!p || p.length < 2) continue;
                    anchorPts.push([originX + Number(p[0]) * sx, originY - Number(p[1]) * sy]);
                }
                if (anchorPts.length < 3) continue;
                var path;
                if (target) path = target.pathItems.add();
                else path = inner.pathItems.add();
                path.stroked = false;
                path.filled = true;
                path.fillColor = fgColor;
                path.setEntirePath(anchorPts);
                path.closed = true;
            }
        }

        var texts = item.texts || [];
        for (i = 0; i < texts.length; i++) {
            var t = texts[i];
            if (!t) continue;
            var content = t.text === undefined || t.text === null ? "" : String(t.text);
            if (content.length === 0) continue;
            var rot = Number(t.rotate) || 0;
            var px = originX + Number(t.x) * sx;
            var py = originY - Number(t.y) * sy;
            // 旋转时绕目标基线锚点旋转并对齐（兼容未提供 anchor 的模拟 DOM）
            var tf = inner.textFrames.pointText(rot === 0 ? [px, py] : [0, 0]);
            tf.contents = content;
            var attr = tf.textRange.characterAttributes;
            attr.size = Math.max(0.1, Number(t.size) * Math.min(sx, sy));
            attr.fillColor = fgColor;
            var textFont = font;
            if (t.bold || t.italic) {
                textFont = resolveFont(style && style.font ? String(style.font) : "", !!t.bold, !!t.italic) || font;
            }
            if (textFont) {
                try { attr.textFont = textFont; } catch (eFont) {}
            }
            var gap = Number(t.gap) || 0;
            if (gap !== 0) {
                // tracking 单位为千分之一 em，gap 与 t.size 处于同一未缩放坐标系，不乘缩放比。
                try { attr.tracking = gap * 1000 / Math.max(0.1, Number(t.size)); } catch (eTrack) {}
            }
            var just = Justification.LEFT;
            if (t.anchor === "middle") just = Justification.CENTER;
            else if (t.anchor === "end") just = Justification.RIGHT;
            try { tf.paragraphs[0].justification = just; } catch (eJust) {}

            if (rot !== 0) {
                // AI 逆时针为正, 面板数据是顺时针角度。绕文档原点旋转后再补偿平移到目标基线锚点。
                tf.rotate(-rot, true, true, true, true, Transformation.DOCUMENTORIGIN);
                if (tf.anchor && tf.anchor.length >= 2) {
                    tf.translate(px - Number(tf.anchor[0]), py - Number(tf.anchor[1]));
                } else {
                    tf.translate(px, py);
                }
            }
        }

        var outlined = 0;
        if (style && style.outlineText) {
            // createOutline 会把文字框替换为编组, 需倒序处理避免索引错位。
            for (i = inner.textFrames.length - 1; i >= 0; i--) {
                try { inner.textFrames[i].createOutline(); outlined++; } catch (eOutline) {}
            }
        }
        return outlined;
    }

    // ---------------------------------------------------------------- 公共

    function readStyle() {
        return job && job.style ? job.style : {};
    }

    function readItems() {
        return job && job.items ? job.items : [];
    }

    function unionBounds(items) {
        var left = null, top = null, right = null, bottom = null;
        var i;
        for (i = 0; i < items.length; i++) {
            var b;
            try { b = items[i].geometricBounds; } catch (eB) { continue; }
            if (!b || b.length < 4) continue;
            var l = Number(b[0]), tp = Number(b[1]), rt = Number(b[2]), bt = Number(b[3]);
            if (isNaN(l) || isNaN(tp) || isNaN(rt) || isNaN(bt)) continue;
            if (left === null || l < left) left = l;
            if (top === null || tp > top) top = tp;
            if (right === null || rt > right) right = rt;
            if (bottom === null || bt < bottom) bottom = bt;
        }
        if (left === null) return null;
        return [left, top, right, bottom];
    }

    function requireDocument() {
        if (!app.documents || app.documents.length === 0) throw new Error("请先打开或新建一个 Illustrator 文档。");
        return app.activeDocument;
    }

    function activeArea(doc, target) {
        if (target === "selection") {
            var selected = null;
            try { selected = doc.selection; } catch (eSel) { selected = null; }
            if (selected && selected.length) {
                var ub = unionBounds(selected);
                if (ub) return ub;
            }
        }
        var index = 0;
        try { index = doc.artboards.getActiveArtboardIndex(); } catch (eAb) { index = 0; }
        var rect = doc.artboards[index].artboardRect;
        return [Number(rect[0]), Number(rect[1]), Number(rect[2]), Number(rect[3])];
    }

    // ---------------------------------------------------------------- 写入当前文档

    function isLayerWritable(layer) {
        var cur = layer;
        while (cur && cur.typename !== "Document") {
            if (cur.visible === false || cur.locked === true) return false;
            try { cur = cur.parent; } catch (eP) { break; }
        }
        return true;
    }

    function runAi() {
        var doc = requireDocument();
        var layer = doc.activeLayer;
        if (!isLayerWritable(layer)) throw new Error("当前图层（或其父图层）已隐藏或锁定，请解锁并显示后重试。");

        var items = readItems();
        if (!items.length) throw new Error("没有可写入的条码数据。");

        var style = readStyle();
        var warnings = [];
        var fgColor = makeColor(doc, style, warnings);
        var bgColor = makeBackground(style);
        var font = resolveFont(style.font);

        var area = activeArea(doc, job.target ? String(job.target) : "artboard");
        var areaLeft = area[0], areaTop = area[1], areaWidth = area[2] - area[0], areaHeight = area[1] - area[3];

        var cols = Number(job.cols) || 1;
        cols = Math.max(1, Math.min(50, Math.round(cols)));
        var rows = Math.ceil(items.length / cols);
        var gapX = Math.max(0, Number(job.gapX) || 0) * PT_PER_MM;
        var gapY = Math.max(0, Number(job.gapY) || 0) * PT_PER_MM;

        var colW = 0, rowH = 0;
        var i;
        for (i = 0; i < items.length; i++) {
            var w = (Number(items[i].width) || 0) * PX_TO_PT;
            var h = (Number(items[i].height) || 0) * PX_TO_PT;
            if (w > colW) colW = w;
            if (h > rowH) rowH = h;
        }
        if (colW <= 0 || rowH <= 0) throw new Error("条码尺寸无效，请重新生成预览。");

        var totalW = cols * colW + (cols - 1) * gapX;
        var totalH = rows * rowH + (rows - 1) * gapY;
        var startX = areaLeft + (areaWidth - totalW) / 2;
        var startY = areaTop - (areaHeight - totalH) / 2;

        var createdGroups = [];
        var count = 0, outlined = 0;
        try {
            for (i = 0; i < items.length; i++) {
                var item = items[i];
                var row = Math.floor(i / cols), col = i % cols;
                var cellW = (Number(item.width) || 0) * PX_TO_PT;
                var cellLeft = startX + col * (colW + gapX) + (colW - cellW) / 2;
                var cellTop = startY - row * (rowH + gapY);
                var beforeLen = layer.groupItems.length;
                outlined += drawBarcodeInto(doc, layer, item, cellLeft, cellTop, PX_TO_PT, PX_TO_PT, style, fgColor, bgColor, font);
                if (layer.groupItems.length > beforeLen) {
                    createdGroups.push(layer.groupItems[0]);
                }
                count++;
            }
        } catch (drawErr) {
            for (var r = createdGroups.length - 1; r >= 0; r--) {
                try { createdGroups[r].remove(); } catch (eRm) {}
            }
            throw drawErr;
        }

        doc.selection = null;
        $.global.YUNLI_BARCODE_RESULT = {
            count: count,
            layer: String(layer.name),
            outlined: outlined,
            warnings: warnings
        };
    }

    // ---------------------------------------------------------------- 导出 AI / PSD

    // 与核心 BarcodeEngine.ComputeFit 保持一致。
    function computeFit(srcW, srcH, dstW, dstH, custom) {
        var out = { sx: 1, sy: 1, dx: 0, dy: 0 };
        if (!custom || !custom.enabled) return out;
        var w = Math.max(0.0001, srcW), h = Math.max(0.0001, srcH);
        var fit = custom.fit ? String(custom.fit) : "fit";
        if (fit === "stretch") {
            out.sx = dstW / w;
            out.sy = dstH / h;
            return out;
        }
        var k = fit === "crop" ? Math.max(dstW / w, dstH / h) : Math.min(dstW / w, dstH / h);
        out.sx = k;
        out.sy = k;
        out.dx = (dstW - w * k) / 2;
        out.dy = (dstH - h * k) / 2;
        return out;
    }

    function saveAsAi(doc, path) {
        var opt = new IllustratorSaveOptions();
        opt.pdfCompatible = true;
        opt.compressed = true;
        opt.embedICCProfile = false;
        doc.saveAs(new File(path), opt);
    }

    function saveAsPsd(doc, path, style) {
        var opt = new ExportOptionsPhotoshop();
        opt.resolution = 300;
        opt.writeLayers = true;
        opt.editableText = !(style && style.outlineText);
        opt.antiAliasing = true;
        opt.maximumEditability = true;
        if (typeof ImageColorSpace !== "undefined") {
            opt.imageColorSpace = (style && style.colorMode === "custom") ? ImageColorSpace.RGB : ImageColorSpace.CMYK;
        }
        doc.exportFile(new File(path), ExportType.PHOTOSHOP, opt);
    }

    function pushUniqueWarning(list, msg) {
        for (var wi = 0; wi < list.length; wi++) {
            if (list[wi] === msg) return;
        }
        list.push(msg);
    }

    function exportAiPsd() {
        var jobs = job && job.jobs ? job.jobs : [];
        if (!jobs.length) throw new Error("没有可导出的条码任务。");

        var style = readStyle();
        var format = job && job.format ? String(job.format).toLowerCase() : "ai";
        var custom = job && job.customSize ? job.customSize : null;

        var prevDoc = app.documents && app.documents.length ? app.activeDocument : null;
        var files = [];
        var warnings = [];
        var docSpace = (style && style.colorMode === "custom") ? DocumentColorSpace.RGB : DocumentColorSpace.CMYK;
        var i;

        for (i = 0; i < jobs.length; i++) {
            var j = jobs[i];
            var tmp = null;
            try {
                var pageW = Math.max(1, Number(j.width) || 1) * PX_TO_PT;
                var pageH = Math.max(1, Number(j.height) || 1) * PX_TO_PT;
                if (pageW > 16383 || pageH > 16383) {
                    throw new Error("导出画板尺寸超过 Illustrator 上限（16383 pt），请缩小自定义尺寸或每行列数。");
                }
                tmp = app.documents.add(docSpace, pageW, pageH);
                var layer = tmp.layers[0];
                try { layer.name = "条码"; } catch (eLn) {}

                if (style && style.colorMode === "spot") {
                    copySpotToDoc(prevDoc, tmp, style.spot ? String(style.spot) : "");
                }
                var jobWarnings = [];
                var fgColor = makeColor(tmp, style, jobWarnings);
                for (var jwi = 0; jwi < jobWarnings.length; jwi++) pushUniqueWarning(warnings, jobWarnings[jwi]);
                var bgColor = makeBackground(style);
                var font = resolveFont(style.font);
                var fitMode = custom && custom.enabled && custom.fit ? String(custom.fit) : "fit";
                var drawLayer = layer;
                var clipGroup = null;
                if (custom && custom.enabled && fitMode === "crop") {
                    clipGroup = layer.groupItems.add();
                    clipGroup.name = "裁剪组";
                    drawLayer = clipGroup;
                }

                var srcW = Math.max(1, Number(j.srcW) || (Number(j.width) || 1));
                var srcH = Math.max(1, Number(j.srcH) || (Number(j.height) || 1));
                var dstW = Math.max(1, Number(j.width) || 1);
                var dstH = Math.max(1, Number(j.height) || 1);
                var fit = computeFit(srcW, srcH, dstW, dstH, custom);

                var cells = j.cells || [];
                var c;
                for (c = 0; c < cells.length; c++) {
                    var cell = cells[c];
                    if (!cell || !cell.item) continue;
                    var cx = Number(cell.x) || 0;
                    var cy = Number(cell.y) || 0;
                    var originX = (fit.dx + cx * fit.sx) * PX_TO_PT;
                    var originY = (dstH - (fit.dy + cy * fit.sy)) * PX_TO_PT;
                    drawBarcodeInto(tmp, drawLayer, cell.item, originX, originY,
                        fit.sx * PX_TO_PT, fit.sy * PX_TO_PT, style, fgColor, bgColor, font);
                }
                if (clipGroup) {
                    try {
                        var clipPath = clipGroup.pathItems.rectangle(pageH, 0, pageW, pageH);
                        clipPath.stroked = false;
                        clipPath.filled = false;
                        clipPath.clipping = true;
                        try { clipGroup.clipped = true; } catch (eClipFlag2) {}
                    } catch (eClipPath) {}
                }

                if (format === "psd") saveAsPsd(tmp, String(j.path), style);
                else saveAsAi(tmp, String(j.path));
                files.push(String(j.path));
            } finally {
                if (tmp) {
                    try { tmp.close(SaveOptions.DONOTSAVECHANGES); } catch (eClose) {}
                }
                if (prevDoc) {
                    try { app.activeDocument = prevDoc; } catch (eActive) {}
                } else if (app.documents.length) {
                    try { app.activeDocument = app.documents[0]; } catch (eActive2) {}
                }
            }
        }

        $.global.YUNLI_BARCODE_RESULT = {
            count: files.length,
            files: files,
            format: format,
            warnings: warnings
        };
    }

    // ---------------------------------------------------------------- 入口

    try {
        loadJobFile();
        if (mode === "runAi") runAi();
        else if (mode === "exportAiPsd") exportAiPsd();
        else throw new Error("不支持的条码操作：" + mode);
    } catch (err) {
        $.global.YUNLI_BARCODE_RESULT = null;
        throw err;
    }

})();
