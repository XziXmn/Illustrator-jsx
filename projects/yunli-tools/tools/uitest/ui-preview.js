// 本地 UI 回归专用模拟桥，禁止复制到 panel 或发布产物。
(function () {
  "use strict";
  var listeners = [];
  var pickedImposeDies = 0;
  var pickedImposeItems = 0;
  var manualImposeItems = false;
  var imposeLayers = [
    { id: "doc1:die", name: "刀线", visible: true, editable: false, depth: 0, dieCount: 20, rows: 4, cols: 5 },
    { id: "doc1:cards", name: "印刷（四色）", visible: true, editable: true, depth: 0, itemCount: 16 },
    { id: "doc1:marks", name: "印刷标记", visible: true, editable: true, depth: 0, itemCount: 4 },
    { id: "doc1:empty", name: "空白图层", visible: true, editable: true, depth: 0 },
    { id: "doc1:locked", name: "锁定图稿", visible: true, editable: false, depth: 0, itemCount: 8 },
    { id: "doc1:hidden", name: "长名称隐藏工艺图层-用于验证下拉省略", visible: false, editable: true, depth: 1, itemCount: 6 }
  ];
  var pixel = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";
  var fonts = [
    { name: "MicrosoftYaHei", family: "微软雅黑", style: "Regular" },
    { name: "SimHei", family: "黑体", style: "Regular" }
  ];
  function reply(message, data, error) {
    var encoded = btoa(unescape(encodeURIComponent(JSON.stringify({ id: message.id, ok: !error, data: data, error: error }))));
    window.__yunliDeliver(encoded);
  }
  function host(payload) {
    switch (payload.action) {
      case "ping": return { version: "30.0", name: "Illustrator UI 预览" };
      case "fonts": return fonts;
      case "capture": return { token: "ui-preview", bounds: [0, 200, 400, 0], count: 1, artboards: 1 };
      case "rebuild": return { count: payload.payload.lines.length, overlay: true };
      case "mergeText": return { count: 3 };
      case "splitText": return { count: 1, lines: 3 };
      default: throw Error("UI 模拟桥不支持 host 操作：" + payload.action);
    }
  }
  function handle(message) {
    if (typeof message === "string") {
      var parsed = JSON.parse(message);
      if (parsed.action === "hello") listeners.slice().forEach(function (fn) {
        fn({ data: JSON.stringify({ action: "hello", version: "0.2.0", standalone: true }) });
      });
      return;
    }
    if (message.method === "tool") {
      var action = message.payload.action;
      if (action === "inspect") {
        var marksState = document.documentElement.getAttribute("data-ui-marks-state");
        if (marksState === "empty") return reply(message, null, "请先打开文档。");
        var spots = ["烫金", "白墨", "PANTONE 1205 C"];
        if (marksState === "selected") spots.push("局部UV");
        var exportDoc = document.documentElement.getAttribute("data-ui-export-doc");
        var exportLayers = [
          { name: "印刷标记", visible: true, locked: false },
          { name: "四色图稿", visible: true, locked: false },
          { name: "烫金", visible: true, locked: false },
          { name: "局部UV", visible: false, locked: false },
          { name: "长名称工艺图层-用于验证窄窗省略与滚动表现", visible: true, locked: true }
        ];
        if (exportDoc === "reordered") exportLayers.unshift(exportLayers.splice(1, 1)[0]);
        if (exportDoc === "new-doc") exportLayers.push({ name: "纳米", visible: true, locked: false });
        return reply(message, {
          name: "包装印刷项目-多画板与专色-UI验证示例.ai",
          documentPath: exportDoc === "new-doc" ? "C:\\B\\样稿.ai" : "C:\\A\\样稿.ai",
          artboards: ["正面包装", "背面包装", "侧面包装", "长名称画板-工艺分色与白墨输出验证-04"],
          layers: exportLayers.map(function (layer, index) { return Object.assign({ index: index }, layer); }),
          activeArtboard: 0,
          spots: spots, selection: marksState === "selected" ? 2 : 0, desktop: "C:\\UI-preview"
        });
      }
      if (action === "pickFolder") return reply(message, { path: "C:\\UI-preview\\TIFF" });
      if (action === "preview") {
        if (new URLSearchParams(location.search).has("preview-error")) return reply(message, null, "模拟取图失败，请刷新后重试。");
        var index = message.payload.payload.index;
        var limit = message.payload.payload.mode === "full" ? 600 : 64;
        var canvas = document.createElement("canvas");
        canvas.width = index % 2 ? limit : Math.round(limit * 2 / 3);
        canvas.height = index % 2 ? Math.round(limit * 2 / 3) : limit;
        var drawing = canvas.getContext("2d");
        drawing.fillStyle = "#ffffff";
        drawing.fillRect(0, 0, canvas.width, canvas.height);
        drawing.fillStyle = ["#4d6bfe", "#27846e", "#b46a37", "#8c5d9a"][index % 4];
        drawing.fillRect(canvas.width * .12, canvas.height * .12, canvas.width * .76, canvas.height * .45);
        drawing.fillStyle = "#242b37";
        drawing.font = Math.max(4, Math.round(limit * .07)) + 'px "Microsoft YaHei", sans-serif';
        drawing.fillText("UI 预览示例 " + (index + 1), canvas.width * .08, canvas.height * .73);
        return reply(message, { image: canvas.toDataURL("image/png"), index: index });
      }
      if (action === "export") {
        document.documentElement.setAttribute("data-ui-export", JSON.stringify(message.payload.payload));
        var layerCount = message.payload.payload.layerExport && message.payload.payload.layerExport.layers ? message.payload.payload.layerExport.layers.length : 0;
        return reply(message, { done: true, count: 2 + layerCount });
      }
      if (action === "marks") return reply(message, { done: true });
      if (action === "splitInspect") return reply(message, {
        rasterCount: 1, rectCount: 50, placedCount: 0, overlapCount: 50,
        width: 4800, height: 3600, bitsPerPixel: 16, hasAlpha: true, dpiX: 600, dpiY: 600,
        colorSpace: "灰度(带透明)", spot: "烫金", tint: 100,
        targetLayer: "刀线", targetLayerCount: 1
      });
      if (action === "splitRun") {
        var sp = message.payload.payload || {};
        document.documentElement.setAttribute("data-ui-split", JSON.stringify(sp));
        return reply(message, {
          count: 50, skipped: 0, width: 4800, height: 3600, dpi: 600,
          applyMask: !!sp.applyMask,
          deletedSource: !!sp.deleteSource,
          hiddenSource: !sp.deleteSource && !!sp.hideSource,
          elapsedMs: 120, layer: "刀线", layerCount: 1, spot: "烫金", colorSpace: "灰度(带透明)"
        });
      }
      if (action === "batchMaskInspect") return reply(message, {
        dieCutCount: 12, contentCount: 14, matchedDieCuts: 12, sharedContents: 2, usedMode: "nofill"
      });
      if (action === "batchMaskRun") {
        var bp = message.payload.payload || {};
        document.documentElement.setAttribute("data-ui-batchmask", JSON.stringify(bp));
        return reply(message, {
          count: 12, skipped: 0, duplicated: 2, maskedItems: 16,
          aligned: bp.centerAlign ? 12 : 0, dieCutCount: 12, elapsedMs: 85, usedMode: "nofill"
        });
      }
      if (action === "batchMaskAutoInspect" || action === "batchMaskAutoRun") {
        var mask = message.payload.payload;
        var pageState = document.documentElement.getAttribute("data-ui-bm-auto-state");
        if (pageState === "error") return reply(message, null, "模拟读取蒙版范围失败，请刷新后重试。");
        var byBoard = mask.mode === "artboard";
        var allBoards = mask.artboardScope === "all";
        var sizes = [mask.widthMm, mask.heightMm];
        if (sizes.some(function (n) { return n != null && !(n >= 0.1 && n <= 50000); })) {
          return reply(message, null, "蒙版尺寸必须在 0.1 到 50000 mm 之间。");
        }
        var collapsed = sizes.every(function (n) { return n == null; }) && mask.marginMm <= -120;
        var mixed = pageState === "mixed";
        var combined = mask.groupMode === "combined";
        var selected = pageState === "unselected" ? 0 : byBoard ? 3 : 5;
        var empty = pageState === "empty" || (!selected && (!byBoard || mask.targetScope === "selected"));
        var targetBoards = collapsed ? 0 : allBoards ? 4 : 1;
        var matchedBoards = collapsed || empty ? 0 : allBoards ? 3 : 1;
        var matchedItems = !matchedBoards ? 0 : mask.targetScope === "selected" ? selected : allBoards ? 9 : 4;
        var valid = empty || collapsed ? 0 : selected;
        if (action === "batchMaskAutoInspect") {
          if (byBoard) return reply(message, {
            artboardCount: 4, activeIndex: 0, activeName: "正面包装-带工艺分色和刀线的长名称画板",
            activeWidthMm: 210, activeHeightMm: 297, selectedCount: selected,
            targetArtboards: targetBoards, matchedArtboards: matchedBoards, matchedItems: matchedItems,
            layerCount: matchedItems ? 2 : 0, invalidBounds: collapsed ? 1 : 0,
            baseCount: allBoards ? 4 : 1, widthMm: 210, heightMm: 297, diameterMm: 210,
            uniformWidth: !allBoards || !mixed, uniformHeight: !allBoards || !mixed, uniformDiameter: !allBoards || !mixed
          });
          return reply(message, {
            selectedCount: selected, validCount: valid, invalidCount: selected - valid,
            baseCount: selected && combined ? 1 : selected,
            widthMm: combined ? 180 : 88, heightMm: combined ? 120 : 63, diameterMm: combined ? 120 : 63,
            uniformWidth: combined || !mixed, uniformHeight: combined || !mixed, uniformDiameter: combined || !mixed
          });
        }
        document.documentElement.setAttribute("data-ui-batchmask-auto", JSON.stringify(mask));
        return reply(message, {
          count: byBoard ? matchedBoards * (mask.keepLayers ? 2 : 1) : mask.groupMode === "combined" ? 1 : valid,
          skipped: byBoard ? targetBoards - matchedBoards : selected - valid,
          duplicated: byBoard && matchedBoards > 1 ? 2 : 0,
          maskedItems: byBoard ? matchedItems : valid, artboardCount: byBoard ? matchedBoards : 0,
          invalidBounds: byBoard ? (collapsed ? 1 : 0) : selected - valid,
          selectedCount: selected, groupMode: mask.groupMode || "each", elapsedMs: 64, shape: mask.shape
        });
      }
      if (["imposeStatus", "imposeRun", "imposePickDies", "imposePickItems", "imposeClearObject"].indexOf(action) >= 0) {
        var im = message.payload.payload || {};
        var page = document.documentElement;
        var state = page.getAttribute("data-ui-impose-state");
        if (state === "error") return reply(message, null, "模拟读取文档图层失败，请刷新后重试。");
        var layers = imposeLayers.slice();
        if (state === "single") layers = [Object.assign({}, layers[0], { editable: true })];
        if (state === "reordered") layers.unshift(layers.splice(2, 1)[0]);
        if (state === "missing") layers.splice(1, 1);
        var running = action === "imposeRun";
        var objectMode = im.sourceMode === "object";
        var die, item, same, dieCount, itemCount, selectionIsResult;
        if (state === "new-doc") {
          pickedImposeDies = pickedImposeItems = 0;
          manualImposeItems = false;
        }
        if (objectMode) {
          var selection = page.getAttribute("data-ui-impose-selection");
          if (action === "imposePickDies") {
            if (state === "pick-empty") return reply(message, null, "请先在画布中选中闭合刀线或格位对象。");
            if (pickedImposeDies) manualImposeItems = false;
            pickedImposeDies = 20;
            page.setAttribute("data-ui-impose-selection", "0");
            selection = "0";
          }
          if (action === "imposePickItems") {
            if (state === "pick-empty") return reply(message, null, "请先在画布中选中要拼版的可见、未锁定对象。");
            pickedImposeItems = Number(selection) || 3;
            manualImposeItems = true;
          }
          if (action === "imposeClearObject") {
            pickedImposeDies = pickedImposeItems = 0;
            manualImposeItems = false;
          }
          dieCount = pickedImposeDies;
          selectionIsResult = dieCount > 0 && !manualImposeItems && selection === "result";
          itemCount = manualImposeItems ? pickedImposeItems : dieCount ? Number(selection) || 0 : 0;
        } else {
          die = layers.find(function (layer) { return layer.id === im.dieLayerId; });
          item = layers.find(function (layer) { return layer.id === im.itemLayerId; });
          if (running && (!die || !item)) {
            return reply(message, null, "所选图层已变更或文档已切换，请重新核对图层后再拼版。");
          }
          if (!die) die = layers.find(function (layer) { return layer.dieCount && layer !== item; }) || layers[0];
          if (!item) item = layers.find(function (layer) { return layer.id === "doc1:cards" && layer !== die; }) ||
            layers.find(function (layer) { return layer.editable && layer.visible && layer.itemCount && layer !== die; }) || layers[0];
          same = die === item;
          dieCount = !same && die.visible ? die.dieCount || 0 : 0;
          itemCount = !same && item.visible && item.editable ? item.itemCount || 0 : 0;
        }
        if (!running) return reply(message, {
          layers: layers, sourceMode: objectMode ? "object" : "layer",
          dieLayerId: die ? die.id : "", itemLayerId: item ? item.id : "", dieCount: dieCount, itemCount: itemCount,
          pickedDieCount: pickedImposeDies, pickedItemCount: pickedImposeItems,
          rows: dieCount ? 4 : 0, cols: dieCount ? 5 : 0,
          regularGrid: !!dieCount, selectionIsResult: !!selectionIsResult, objectSource: manualImposeItems ? "manual" : "auto",
          slotOrientation: "portrait", itemOrientation: objectMode && itemCount === 9 ? "landscape" : "portrait",
          sameLayer: !!same, dieHidden: !!die && !die.visible, itemHidden: !!item && !item.visible,
          itemLocked: !!item && !item.editable, itemTemplate: false
        });
        if (!dieCount || !itemCount) return reply(message, null, "当前模式没有可用的格位或对象。");
        page.setAttribute("data-ui-impose", JSON.stringify(im));
        if (objectMode && !manualImposeItems) {
          page.setAttribute("data-ui-impose-selection", "result");
          window.dispatchEvent(new Event("yunli:selectionChanged"));
        }
        // 模拟桥按 4 行 x 5 列规则网格, 与 native_tools.c 的 ImposeSlotSource 同算法换算。
        var order = String(im.order || "h-lr-tb");
        var vertical = order.charAt(0) === "v";
        var bandSize = vertical ? 4 : 5;
        var bands = vertical ? 5 : 4;
        var fill = im.fillMode || "once";
        var empty = im.emptyMode;
        if (!empty) {
          empty = fill === "tail" || fill === "row_repeat" ? "last" : fill === "equal_cycle" ? "cycle" : "empty";
          if (fill === "tail" || fill === "equal_cycle") fill = "band_equal";
        }
        function emptyFilled(mode, count) {
          if (count <= 0 || mode === "empty") return 0;
          if (mode === "full_sets") return Math.floor(count / itemCount) * itemCount;
          return count;
        }
        var placed = 0;
        if (itemCount >= dieCount) {
          placed = dieCount;
        } else if (fill === "band_equal") {
          var perItem = bands >= itemCount ? Math.floor(bands / itemCount) * bandSize : 0;
          var mainSlots = perItem * itemCount;
          placed = mainSlots + emptyFilled(empty, dieCount - mainSlots);
        } else if (fill === "group") {
          var groupPer = Math.floor(dieCount / itemCount) * itemCount;
          placed = groupPer + emptyFilled(empty, dieCount - groupPer);
        } else if (fill === "cycle") {
          var sets = Math.floor(dieCount / itemCount) * itemCount;
          placed = sets + emptyFilled(empty, dieCount - sets);
        } else if (fill === "row_repeat") {
          var groupBands = 1 + Math.floor((itemCount - 1) / bandSize);
          var groupSlots = groupBands * bandSize;
          var repeatCount = Math.floor(bands / groupBands);
          var mainRepeat = repeatCount * groupSlots;
          var innerEmpty = groupSlots - itemCount;
          var outerEmpty = dieCount - mainRepeat;
          placed = repeatCount * itemCount + repeatCount * emptyFilled(empty, innerEmpty) +
            emptyFilled(empty, outerEmpty);
        } else {
          placed = itemCount + emptyFilled(empty, dieCount - itemCount);
        }
        placed = Math.max(0, Math.min(placed, dieCount));
        var used = Math.min(placed, itemCount);
        var moved = im.placement === "move" ? used : 0;
        return reply(message, { placed: placed, moved: moved, copied: placed - moved,
          emptySlots: dieCount - placed, unusedItems: itemCount - used, elapsedMs: 41 });
      }
      if (action === "spotSelectInspect") return reply(message, {
        spots: ["烫金", "白墨", "PANTONE 1205 C"], selection: 1,
        sample: { spot: "烫金", percent: 50, where: "fill" }
      });
      if (action === "spotSelectRun") {
        var p = message.payload.payload || {};
        return reply(message, { matched: 12, spot: p.spot || "烫金", mode: p.mode || "eq", percent: p.percent });
      }
      // ---------------- 条码生成（本地模拟） ----------------
      if (action === "barcodeFonts") return reply(message, { fonts: [
        "MicrosoftYaHei", "SimHei", "SimSun", "Arial", "Helvetica", "TimesNewRomanPSMT", "OCR-B 10 BT"
      ] });
      if (action === "barcodePickTable") return reply(message, { path: "C:\\UI-preview\\条码数据.xlsx" });
      if (action === "barcodeReadTable") return reply(message, { path: (message.payload.payload || {}).path || "C:\\UI-preview\\条码数据.xlsx", sheets: [
        { name: "商品码", headers: ["编号", "名称", "条码内容"], rows: [
          ["1", "牛皮纸袋", "6901234567892"],
          ["2", "白卡盒", "6901234567890"],
          ["3", "瓦楞箱", "1234567890123"]
        ] },
        { name: "内部编码", headers: ["序列号", "条码内容"], rows: [
          ["A001", "YL20240001"],
          ["A002", "YL20240002"]
        ] }
      ] });
      if (action === "barcodePickImage") return reply(message, { path: "C:\\UI-preview\\条码照片.png" });
      if (action === "barcodeOcrImage") return reply(message, { texts: ["6901234567892", "6901234567890"], engine: "模拟识码" });
      if (action === "barcodeRunAi") {
        var aiPayload = message.payload.payload || {};
        var aiItems = aiPayload.items || [];
        return reply(message, { count: aiItems.length, layer: "图层 1", outlined: 0, warnings: [] });
      }
      if (action === "barcodeExportFiles") {
        var exPayload = message.payload.payload || {};
        var exItems = exPayload.items || [];
        var exFormat = String(exPayload.format || "pdf").toLowerCase();
        var exMode = String(exPayload.mode || "layout");
        var exFolder = exPayload.folder || "C:\\UI-preview";
        var fileCount = exMode === "single" && exFormat !== "xlsx" ? exItems.length : 1;
        return reply(message, { count: fileCount, format: exFormat, mode: exMode, files: [
          { path: exFolder + "\\条码导出预览." + exFormat, count: exItems.length }
        ] });
      }
      throw Error("UI 模拟桥不支持 tool 操作：" + action);
    }
    if (message.method === "host") return reply(message, host(message.payload));
    if (message.method === "cleanup") return reply(message, {});
    if (message.method === "ocr") return reply(message, {
      native: true, width: 400, height: 200,
      lines: ["云漫文字校对示例", "包装印刷与字体恢复", "长名称与多行内容布局验证"].map(function (text, index) {
        return { text: text, stable: false, confidence: .8, x: .1, y: .8 - index * .2, width: .7, height: .1, angle: 0, preview: pixel };
      })
    });
    if (message.method === "match") return reply(message, {
      rows: message.payload.lines.map(function (line, index) {
        return { index: index, original: pixel, candidates: [
          { name: "MicrosoftYaHei", similarity: .88, preview: pixel },
          { name: "SimHei", similarity: .82, preview: pixel }
        ] };
      })
    });
    throw Error("UI 模拟桥不支持方法：" + message.method);
  }
  window.chrome = window.chrome || {};
  window.chrome.webview = {
    addEventListener: function (type, fn) { if (type === "message") listeners.push(fn); },
    removeEventListener: function (type, fn) { listeners = listeners.filter(function (item) { return item !== fn; }); },
    postMessage: function (message) { setTimeout(function () { handle(message); }, 20); }
  };
  // 首帧采样仅用于本地检查，记录共享框架是否一开始就已存在及是否发生位移。
  if (new URLSearchParams(location.search).has("frame-audit")) {
    var samples = [], layoutShift = 0, startedAt = null, readyFrames = 0;
    if (typeof PerformanceObserver !== "undefined" && PerformanceObserver.supportedEntryTypes.indexOf("layout-shift") >= 0) {
      new PerformanceObserver(function (list) {
        list.getEntries().forEach(function (entry) { if (startedAt !== null && entry.startTime >= startedAt && !entry.hadRecentInput) layoutShift += entry.value; });
      }).observe({ type: "layout-shift", buffered: true });
    }
    requestAnimationFrame(function sample() {
      var main = document.querySelector(".font-page");
      if (main && !main.hidden) {
        if (startedAt === null) startedAt = performance.now();
        var header = document.querySelector(".app-header"), foot = main.querySelector(".page-foot"), scroll = main.querySelector(".page-scroll"), tabs = main.querySelector(".modes");
        samples.push({ header: !!header, foot: !!foot, scroll: !!scroll,
          footerTop: foot ? foot.getBoundingClientRect().top : null,
          tabsTop: tabs ? tabs.getBoundingClientRect().top : null });
        readyFrames = main.getAttribute("aria-busy") === "true" ? 0 : readyFrames + 1;
      }
      if (samples.length < 20 || readyFrames < 5) requestAnimationFrame(sample);
      else {
        var output = document.createElement("output");
        output.id = "font-frame-audit";
        output.hidden = true;
        output.textContent = JSON.stringify({ samples: samples, layoutShift: layoutShift });
        document.body.appendChild(output);
      }
    });
  }
})();
