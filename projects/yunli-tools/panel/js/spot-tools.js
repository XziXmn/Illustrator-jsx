// 图片分切（原生像素无损裁切）与专色选择（按专色百分比选择相同/以下/以上对象）。
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }
  function setStatus(id, text, kind) {
    var el = $(id);
    if (!el) return;
    el.textContent = text;
    el.title = text;
    el.className = "status" + (kind ? " " + kind : "");
  }
  function fmtPct(v) {
    var n = Math.round(Number(v) * 10) / 10;
    return isFinite(n) ? String(n) : "100";
  }

  $("split-refresh").appendChild(YunLiUI.icon("refresh"));
  $("bm-refresh").appendChild(YunLiUI.icon("refresh"));
  $("ss-refresh").appendChild(YunLiUI.icon("refresh"));

  // ---- 1. 图片分切 ----
  function syncSplitControls() {
    $("sp-pad").disabled = !$("sp-mask").checked;
  }
  $("sp-mask").addEventListener("change", syncSplitControls);
  $("sp-delete").addEventListener("change", function () {
    if (this.checked) $("sp-hide").checked = false;
  });
  $("sp-hide").addEventListener("change", function () {
    if (this.checked) $("sp-delete").checked = false;
  });
  syncSplitControls();

  var splitReqSeq = 0;
  var spotReqSeq = 0;
  var spotLastError = "";
  var splitReady = false;
  var spotReady = false;
  var splitBusy = false;
  var batchMaskBusy = false;
  var spotSelectBusy = false;
  var selTimer = null;
  var ignoreSelUntil = 0;

  function refreshSplit() {
    if (splitBusy) return Promise.resolve();
    var seq = ++splitReqSeq;
    splitReady = false;
    setStatus("split-status", "正在读取选区…", "");
    $("split-run").disabled = true;
    return YunLiTool.request("splitInspect").then(function (data) {
      if (seq !== splitReqSeq || splitBusy) return;
      var rc = data.rasterCount || 0;
      var pc = data.rectCount || 0;
      var pl = data.placedCount || 0;
      if (rc === 1 && pc > 0) {
        var spotInfo = data.spot ? (" · 专色：" + data.spot) : "";
        var dpi = data.dpiX ? Math.round(data.dpiX) : 72;
        var targetLayer = data.targetLayer ? "目标图层：" + data.targetLayer + " · " : "";
        $("split-meta").textContent = targetLayer + data.width + "×" + data.height + " px · 约 " + dpi + " DPI · " + (data.colorSpace || "位图") + spotInfo;
        setStatus("split-status", "已识别 1 张位图与 " + pc + " 个矩形（相交 " + (data.overlapCount || 0) + " 个）。", "ok");
        splitReady = true;
        $("split-run").disabled = false;
      } else if (rc === 0 && pl > 0) {
        $("split-meta").textContent = "检测到 " + pl + " 个外部链接图，请先在「链接」面板中嵌入。";
        setStatus("split-status", "外部链接图需先嵌入后再无损分切。", "err");
      } else if (rc > 1) {
        $("split-meta").textContent = "当前选中了 " + rc + " 张位图与 " + pc + " 个矩形。";
        setStatus("split-status", "请只选中 1 张嵌入位图和对应矩形刀线框。", "err");
      } else {
        $("split-meta").textContent = "当前选区：位图 " + rc + " 张，闭合矩形 " + pc + " 个。";
        setStatus("split-status", "请同时选中 1 张嵌入位图与矩形刀线框（选中后自动识别）。", "");
      }
    }).catch(function (e) {
      if (seq !== splitReqSeq || splitBusy) return;
      splitReady = false;
      $("split-meta").textContent = "无法读取选区。";
      setStatus("split-status", e.message, "err");
    });
  }

  $("split-refresh").addEventListener("click", function () {
    if (splitBusy) return;
    refreshSplit();
  });
  $("split-run").addEventListener("click", function () {
    if (this.disabled || splitBusy) return;
    var applyMask = $("sp-mask").checked;
    var pad = 0;
    if (applyMask) {
      var padRaw = String($("sp-pad").value).replace(/^\s+|\s+$/g, "");
      pad = padRaw ? Number(padRaw) : NaN;
      if (!isFinite(pad) || pad < 0 || pad > 500 || pad !== Math.floor(pad)) {
        setStatus("split-status", "像素余量必须是 0 到 500 之间的整数。", "err");
        return;
      }
    }
    var btn = this;
    var refreshBtn = $("split-refresh");
    btn.disabled = true;
    refreshBtn.disabled = true;
    splitBusy = true;
    setStatus("split-status", "正在无损分切…", "");
    YunLiTool.request("splitRun", {
      padPx: pad,
      applyMask: applyMask,
      skipEmpty: $("sp-skip").checked,
      deleteSource: $("sp-delete").checked,
      hideSource: $("sp-hide").checked
    }).then(function (data) {
      ignoreSelUntil = Date.now() + 800;
      if (data.deletedSource && !data.partial) splitReady = false;
      var skipText = data.skipped > 0 ? ("，跳过 " + data.skipped + " 个无重叠框") : "";
      var sec = data.elapsedMs ? ("（" + (data.elapsedMs / 1000).toFixed(2) + "s）") : "";
      var sourceText = data.deletedSource ? "，已删原图" : data.hiddenSource ? "，已隐藏原图" : "";
      if (data.partial) sourceText = "，已保留原图";
      if (data.sourceActionFailed) sourceText = "，原图处理失败";
      var prefix = data.partial ? "部分完成：生成 " : "已完成：生成 ";
      setStatus("split-status", prefix + data.count + " 个" + (data.applyMask ? "独立蒙版" : "独立位图") + skipText + sourceText + sec, data.partial || data.sourceActionFailed ? "err" : "ok");
      $("split-meta").textContent = "图层：" + (data.layer || "原图层") + " · 原图 " + data.width + "×" + data.height + " px · " + (data.colorSpace || "位图");
    }).catch(function (e) {
      setStatus("split-status", e.message, "err");
    }).then(function () {
      splitBusy = false;
      refreshBtn.disabled = false;
      btn.disabled = !splitReady;
    });
  });

  // ---- 1.5 批量蒙版 ----
  var bmModes = ["diecut", "artboard", "object"];
  var bmMode = "diecut";
  var bmReqSeq = 0;
  var bmInputTimer = null;
  var bmMetaIds = { diecut: "bm-meta", artboard: "bm-ab-meta", object: "bm-obj-meta" };
  var bmRun = $("bm-run");
  var bmSize = {
    artboard: { baseKey: "", base: null, custom: {} },
    object: { baseKey: "", base: null, custom: {} }
  };
  var bmDimensions = {
    w: ["widthMm", "uniformWidth"],
    h: ["heightMm", "uniformHeight"],
    d: ["diameterMm", "uniformDiameter"]
  };

  function bmPrefix(mode) { return mode === "artboard" ? "bm-ab-" : "bm-obj-"; }

  function fmtMm(value) {
    return Number.isFinite(value) ? String(Math.round(Math.max(0, value) * 100) / 100) : "";
  }

  function syncAutoSizeControls(mode) {
    var prefix = bmPrefix(mode);
    var circle = $(prefix + "shape").dataset.value === "circle";
    $(prefix + "size-label").textContent = circle ? "蒙版直径" : "蒙版尺寸";
    $(prefix + "size-rect").hidden = circle;
    $(prefix + "d").hidden = !circle;
  }

  function applyAutoMaskSize(mode, data, resetCustom) {
    var state = bmSize[mode];
    var key = [data.baseCount, data.widthMm, data.heightMm, data.diameterMm,
      data.uniformWidth, data.uniformHeight, data.uniformDiameter].join("|");
    var changed = Boolean(state.baseKey && state.baseKey !== key);
    if (resetCustom || changed) state.custom = {};
    state.baseKey = key;
    state.base = data;
    var prefix = bmPrefix(mode);
    var margin = readBmNumber(prefix + "margin");
    if (!isFinite(margin) || margin < -500 || margin > 500) margin = 0;
    Object.keys(bmDimensions).forEach(function (axis) {
      var input = $(prefix + axis);
      var dimension = bmDimensions[axis];
      var mixed = data.baseCount > 0 && !data[dimension[1]];
      input.placeholder = mixed ? "多值" : "—";
      if (state.custom[axis] === undefined && (resetCustom || changed || document.activeElement !== input)) {
        input.value = data.baseCount > 0 && !mixed ? fmtMm(data[dimension[0]] + 2 * margin) : "";
      }
    });
    return changed;
  }

  function bindSegmented(container, onChange) {
    var buttons = Array.from(container.querySelectorAll(".seg-btn"));
    function select(button, focus) {
      if (focus) button.focus();
      if (container.dataset.value === button.dataset.value) return;
      container.dataset.value = button.dataset.value;
      buttons.forEach(function (item) {
        item.setAttribute("aria-checked", String(item === button));
        item.tabIndex = item === button ? 0 : -1;
      });
      onChange();
    }
    container.addEventListener("click", function (event) {
      var button = event.target.closest(".seg-btn");
      if (button) select(button, false);
    });
    container.addEventListener("keydown", function (event) {
      var offset = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
      var index = buttons.indexOf(event.target);
      if (!offset || index < 0) return;
      event.preventDefault();
      select(buttons[(index + offset + buttons.length) % buttons.length], true);
    });
  }

  function setBatchMaskMode(mode, focus) {
    if (focus) $("bm-tab-" + mode).focus();
    if (bmMode === mode) return;
    bmMode = mode;
    bmModes.forEach(function (name) {
      var tab = $("bm-tab-" + name);
      tab.setAttribute("aria-selected", String(name === mode));
      tab.tabIndex = name === mode ? 0 : -1;
      $("bm-panel-" + name).hidden = name !== mode;
    });
    $("bm-foot-hint").textContent = mode === "diecut"
      ? "按刀线建立剪切蒙版" : "单位：毫米，可 Ctrl+Z 撤回";
    refreshBatchMask();
  }

  function syncArtboardControls() {
    var selectedOnly = $("bm-ab-target").value === "selected";
    $("bm-ab-keep-layer").disabled = selectedOnly;
    $("bm-ab-keep-wrap").classList.toggle("is-disabled", selectedOnly);
  }

  function readBmNumber(id) {
    var raw = $(id).value.trim();
    return raw === "" || raw === "-" ? 0 : Number(raw);
  }

  function parseCustomSizeMm(raw) {
    var n = Number(raw);
    if (!isFinite(n) || n < 0.1 || n > 50000) throw Error("蒙版尺寸必须在 0.1 到 50000 mm 之间。");
    return n;
  }

  function readBatchMaskPayload(mode) {
    if (mode === "diecut") {
      var tol = readBmNumber("bm-tol");
      if (!isFinite(tol) || tol < -50 || tol > 50) throw Error("容差必须在 -50 到 50 mm 之间。");
      return { detectMode: $("bm-detect").value, toleranceMm: tol };
    }
    var board = mode === "artboard";
    var prefix = bmPrefix(mode);
    var margin = readBmNumber(prefix + "margin");
    if (!isFinite(margin) || margin < -500 || margin > 500) throw Error("边距必须在 -500 到 500 mm 之间。");
    var shape = $(prefix + "shape").dataset.value;
    var payload = { mode: mode, shape: shape, marginMm: margin };
    if (board) {
      payload.artboardScope = $("bm-ab-scope").value;
      payload.targetScope = $("bm-ab-target").value;
      payload.keepLayers = !$("bm-ab-keep-layer").disabled && $("bm-ab-keep-layer").checked;
    } else {
      payload.groupMode = $("bm-obj-group").value;
    }
    var custom = bmSize[mode].custom;
    if (shape === "circle") {
      if (custom.d !== undefined) payload.widthMm = payload.heightMm = parseCustomSizeMm(custom.d);
    } else {
      if (custom.w !== undefined) payload.widthMm = parseCustomSizeMm(custom.w);
      if (custom.h !== undefined) payload.heightMm = parseCustomSizeMm(custom.h);
    }
    return payload;
  }

  function showDiecutMaskInspect(data) {
    var dc = data.dieCutCount || 0;
    var cc = data.contentCount || 0;
    var mc = data.matchedDieCuts || 0;
    var sc = data.sharedContents || 0;
    var modeLabel = data.usedMode === "top" ? "顶层对象" : "无填充路径";
    if (dc > 0 && cc > 0) {
      var extra = sc > 0 ? (" · 跨刀线自动复制 " + sc + " 个") : "";
      $("bm-meta").textContent = "刀线 " + dc + " 条（" + modeLabel + "） · 内容 " + cc + " 个" + extra;
      if (mc > 0) {
        var actionTip = $("bm-center").checked ? "，将居中对齐下方对象并建蒙版。" : "，可直接原位建蒙版。";
        setStatus("bm-status", "已匹配 " + mc + " / " + dc + " 条刀线" + actionTip, "ok");
        bmRun.disabled = false;
      } else {
        setStatus("bm-status", "刀线与内容边界无重叠，可调整容差或检查选区。", "err");
      }
    } else if (dc === 0 && cc === 0) {
      $("bm-meta").textContent = "当前选区：刀线 0 条，内容对象 0 个。";
      setStatus("bm-status", "请同时选中刀线和要蒙版的对象（选中后自动识别）。", "");
    } else if (dc === 0) {
      $("bm-meta").textContent = "已选 " + cc + " 个对象，未识别到闭合刀线。";
      setStatus("bm-status", "未找到闭合刀线，请一并选中刀线或切换「刀线」识别方式。", "err");
    } else {
      $("bm-meta").textContent = "已选 " + dc + " 条刀线，缺少被蒙版的内容对象。";
      setStatus("bm-status", "请同时选中刀线和下方需要被蒙版的内容对象。", "err");
    }
  }

  function showAutoMaskInspect(options, data, resetSize) {
    var usingCustom = options.widthMm !== undefined || options.heightMm !== undefined;
    var changed = applyAutoMaskSize(options.mode, data, resetSize);
    if (changed && usingCustom) return refreshBatchMask(false);
    var customText = usingCustom ? " · 自定义尺寸" : "";
    var invalid;
    var status;
    if (options.mode === "artboard") {
      invalid = data.invalidBounds || 0;
      var boardName = data.activeName || ("画板 " + (data.activeIndex + 1));
      var scope = options.artboardScope === "all" ? "共 " + data.artboardCount + " 个画板"
        : "当前画板「" + boardName + "」（" + data.activeWidthMm + " × " + data.activeHeightMm + " mm）";
      $("bm-ab-meta").textContent = scope + " · 匹配 " + data.matchedArtboards + " 个画板 / " + data.matchedItems + " 次对象" +
        (options.keepLayers && data.layerCount ? " · 涉及 " + data.layerCount + " 个图层" : "") +
        (invalid ? " · " + invalid + " 个画板无有效范围" : "") +
        (options.artboardScope === "all" && data.baseCount > 1 && (!data.uniformWidth || !data.uniformHeight) ? " · 尺寸不一" : "") + customText;
      if (invalid && !data.targetArtboards) return setStatus("bm-status", usingCustom
        ? "当前尺寸或边距下没有可用的画板范围。" : "边距调整后没有可用的画板范围。", "err");
      if (options.targetScope === "selected" && !data.selectedCount) return setStatus("bm-status", "请先选中要蒙版的对象。", "");
      if (!data.matchedItems) return setStatus("bm-status", "画板范围内没有可蒙版的对象。", "");
      status = "将处理 " + data.matchedArtboards + " 个画板" + (options.keepLayers ? "，按原图层分别建组。" : "，每个画板合并建组。");
    } else {
      invalid = data.invalidCount || 0;
      var sizeText = "";
      if (data.baseCount > 0) {
        if (options.shape === "circle" && data.uniformDiameter) sizeText = " · 直径 " + fmtMm(data.diameterMm);
        else if (options.shape !== "circle" && data.uniformWidth && data.uniformHeight) {
          sizeText = " · " + fmtMm(data.widthMm) + " × " + fmtMm(data.heightMm);
        } else sizeText = " · 尺寸不一";
      }
      $("bm-obj-meta").textContent = "已选 " + data.selectedCount + " 个对象 · 可处理 " + data.validCount + " 个" +
        (invalid ? " · 跳过 " + invalid + " 个" : "") + sizeText + customText;
      if (!data.selectedCount) return setStatus("bm-status", "请先选中要蒙版的对象。", "");
      if (!data.validCount) return setStatus("bm-status", "没有可用的蒙版范围，请检查边距和对象尺寸。", "err");
      status = options.groupMode === "combined" ? "将按联合边界建立一个蒙版。" : "将为每个有效对象分别建立蒙版。";
    }
    setStatus("bm-status", status, "ok");
    bmRun.disabled = false;
  }

  function refreshBatchMask(resetSize) {
    if (batchMaskBusy) return;
    clearTimeout(bmInputTimer);
    var seq = ++bmReqSeq;
    var mode = bmMode;
    var state = bmSize[mode];
    if (resetSize && state) applyAutoMaskSize(mode, state.base || {}, true);
    var options;
    bmRun.disabled = true;
    try { options = readBatchMaskPayload(mode); } catch (error) {
      setStatus("bm-status", error.message, "err");
      return;
    }
    setStatus("bm-status", mode === "artboard" ? "正在读取画板范围…" : "正在读取选区…", "");
    return YunLiTool.request(mode === "diecut" ? "batchMaskInspect" : "batchMaskAutoInspect", options).then(function (data) {
      if (seq !== bmReqSeq || mode !== bmMode) return;
      if (mode === "diecut") showDiecutMaskInspect(data);
      else showAutoMaskInspect(options, data, resetSize);
    }).catch(function (error) {
      if (seq !== bmReqSeq || mode !== bmMode) return;
      $(bmMetaIds[mode]).textContent = mode === "artboard" ? "无法读取画板信息。" : "无法读取选区。";
      setStatus("bm-status", error.message, "err");
    });
  }

  bmModes.forEach(function (mode, index) {
    var tab = $("bm-tab-" + mode);
    tab.addEventListener("click", function () { setBatchMaskMode(mode, false); });
    tab.addEventListener("keydown", function (event) {
      var last = bmModes.length - 1;
      var next = { ArrowLeft: index === 0 ? last : index - 1,
        ArrowRight: index === last ? 0 : index + 1, Home: 0, End: last }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      setBatchMaskMode(bmModes[next], true);
    });
  });
  function scheduleBatchMaskInspect() {
    clearTimeout(bmInputTimer);
    ++bmReqSeq;
    bmRun.disabled = true;
    bmInputTimer = setTimeout(function () {
      if (YunLiUI.route() === "batchmask") refreshBatchMask(false);
    }, 260);
  }

  Object.keys(bmSize).forEach(function (mode) {
    var prefix = bmPrefix(mode);
    var state = bmSize[mode];
    syncAutoSizeControls(mode);
    bindSegmented($(prefix + "shape"), function () {
      syncAutoSizeControls(mode);
      if (state.base) applyAutoMaskSize(mode, state.base, false);
      refreshBatchMask(false);
    });
    $(prefix + "margin").addEventListener("input", function () {
      state.custom = {};
      if (state.base) applyAutoMaskSize(mode, state.base, true);
      scheduleBatchMaskInspect();
    });
    Object.keys(bmDimensions).forEach(function (axis) {
      var input = $(prefix + axis);
      input.addEventListener("input", function () {
        var raw = input.value.trim();
        if (raw && readBmNumber(prefix + "margin") !== 0) {
          if (axis !== "d") {
            var other = axis === "w" ? "h" : "w";
            var sibling = $(prefix + other).value.trim();
            if (state.custom[other] === undefined && Number(sibling) >= 0.1 && Number(sibling) <= 50000) {
              state.custom[other] = sibling;
            }
          }
          $(prefix + "margin").value = "0";
        }
        if (raw) state.custom[axis] = raw;
        else delete state.custom[axis];
        if (state.base) applyAutoMaskSize(mode, state.base, false);
        scheduleBatchMaskInspect();
      });
      input.addEventListener("blur", function () {
        if (state.custom[axis] === undefined && state.base) applyAutoMaskSize(mode, state.base, false);
      });
    });
  });
  var bmResetControls = ["bm-refresh", "bm-ab-scope", "bm-ab-target", "bm-obj-group"];
  bmResetControls.concat(["bm-detect", "bm-center", "bm-ab-keep-layer"]).forEach(function (id) {
    $(id).addEventListener(id === "bm-refresh" ? "click" : "change", function () {
      if (id === "bm-ab-target") syncArtboardControls();
      refreshBatchMask(bmResetControls.indexOf(id) !== -1);
    });
  });
  syncArtboardControls();
  $("bm-tol").addEventListener("input", scheduleBatchMaskInspect);

  bmRun.addEventListener("click", function () {
    if (bmRun.disabled || batchMaskBusy) return;
    var mode = bmMode;
    var diecut = mode === "diecut";
    var options;
    try { options = readBatchMaskPayload(mode); } catch (error) {
      setStatus("bm-status", error.message, "err");
      return;
    }
    if (diecut) {
      options.skipEmpty = $("bm-skip").checked;
      options.centerAlign = $("bm-center").checked;
    }
    clearTimeout(bmInputTimer);
    ++bmReqSeq;
    bmRun.disabled = true;
    batchMaskBusy = true;
    setStatus("bm-status", diecut ? "正在批量建立剪切蒙版…" : "正在自动生成剪切蒙版…", "");
    YunLiTool.request(diecut ? "batchMaskRun" : "batchMaskAutoRun", options).then(function (data) {
      ignoreSelUntil = Date.now() + 900;
      if (mode !== bmMode) return;
      var skippedLabel = diecut ? "条空刀线" : mode === "artboard" ? "个空画板" : "个无有效范围的对象";
      var skipText = data.skipped > 0 ? "，跳过 " + data.skipped + " " + skippedLabel : "";
      var dupText = data.duplicated > 0 ? "，跨" + (diecut ? "刀线" : "画板") + "复制 " + data.duplicated + " 个" : "";
      var alignText = data.aligned > 0 ? "，已居中 " + data.aligned + " 组" : "";
      var sec = data.elapsedMs ? "（" + (data.elapsedMs / 1000).toFixed(2) + "s）" : "";
      var shape = diecut ? "" : ({ rect: "矩形", circle: "正圆", ellipse: "椭圆" }[data.shape] || "");
      setStatus("bm-status", "已完成：建立 " + data.count + " 个" + shape + "剪切蒙版" + alignText + skipText + dupText + sec, "ok");
      var scope = diecut ? "共处理刀线 " + data.dieCutCount + " 条 · " : mode === "artboard" ? "共处理 " + data.artboardCount + " 个画板 · " : "";
      $(bmMetaIds[mode]).textContent = scope + "归入对象 " + (data.maskedItems || 0) + " 次（可 Ctrl+Z 撤回）";
    }).catch(function (error) {
      if (mode === bmMode) setStatus("bm-status", error.message, "err");
    }).finally(function () {
      batchMaskBusy = false;
      if (mode !== bmMode) refreshBatchMask();
      else bmRun.disabled = false;
    });
  });

  // ---- 2. 专色选择 ----
  var lastSpotSample = null;
  function fillSpotOptions(names, preferred) {
    var sel = $("ss-spot");
    var keep = preferred || sel.value;
    sel.textContent = "";
    if (!names || !names.length) {
      var opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "当前文档没有专色";
      sel.appendChild(opt);
      sel.disabled = true;
      $("ss-run").disabled = true;
      return;
    }
    sel.disabled = false;
    for (var i = 0; i < names.length; i++) {
      var item = document.createElement("option");
      item.value = names[i];
      item.textContent = names[i];
      sel.appendChild(item);
    }
    if (keep && names.indexOf(keep) !== -1) sel.value = keep;
    else sel.selectedIndex = 0;
    $("ss-run").disabled = false;
  }

  function applySample(sample) {
    if (!sample || !sample.spot) return false;
    var sel = $("ss-spot");
    var found = false;
    for (var i = 0; i < sel.options.length; i++) {
      if (sel.options[i].value === sample.spot) {
        sel.value = sample.spot;
        found = true;
        break;
      }
    }
    if (!found && sample.spot) {
      var opt = document.createElement("option");
      opt.value = sample.spot;
      opt.textContent = sample.spot;
      sel.appendChild(opt);
      sel.value = sample.spot;
      sel.disabled = false;
      $("ss-run").disabled = false;
    }
    var rawPct = Number(sample.percent);
    if (isFinite(rawPct)) {
      $("ss-percent").value = fmtPct(rawPct);
    }
    return true;
  }

  function refreshSpotSelect(autoPick) {
    if (spotSelectBusy) return Promise.resolve();
    var seq = ++spotReqSeq;
    spotLastError = "";
    spotReady = false;
    setStatus("ss-status", "正在读取文档专色…", "");
    return YunLiTool.request("spotSelectInspect").then(function (data) {
      if (seq !== spotReqSeq || spotSelectBusy) return;
      var spots = data.spots || [];
      lastSpotSample = data.sample || null;
      var preferred = (autoPick && lastSpotSample) ? lastSpotSample.spot : "";
      fillSpotOptions(spots, preferred);
      if (autoPick && lastSpotSample) applySample(lastSpotSample);
      spotReady = spots.length > 0;
      if (!spots.length) {
        setStatus("ss-status", "当前文档没有专色。", "");
      } else if (lastSpotSample) {
        var where = lastSpotSample.where === "stroke" ? "描边" : "填充";
        setStatus("ss-status", "已识别：" + lastSpotSample.spot + " " + fmtPct(lastSpotSample.percent) + "%（" + where + "）", "ok");
      } else {
        setStatus("ss-status", "共 " + spots.length + " 个专色（选中专色对象后自动识别）。", "");
      }
    }).catch(function (e) {
      if (seq !== spotReqSeq || spotSelectBusy) return;
      lastSpotSample = null;
      spotLastError = e.message || "无法读取文档专色。";
      spotReady = false;
      fillSpotOptions([], "");
      setStatus("ss-status", spotLastError, "err");
    });
  }

  $("ss-refresh").addEventListener("click", function () {
    if (spotSelectBusy) return;
    refreshSpotSelect(true);
  });
  $("ss-pick").addEventListener("click", function () {
    if (spotSelectBusy) return;
    refreshSpotSelect(true).then(function () {
      if (spotLastError) return;
      if (!lastSpotSample) {
        setStatus("ss-status", "当前选中对象未包含专色，请先点选一个带专色的对象。", "err");
      }
    });
  });

  $("ss-run").addEventListener("click", function () {
    if (this.disabled || spotSelectBusy) return;
    var spot = $("ss-spot").value;
    var pctRaw = String($("ss-percent").value).replace(/^\s+|\s+$/g, "");
    var pct = pctRaw ? Number(pctRaw) : NaN;
    var matchFill = $("ss-fill").checked;
    var matchStroke = $("ss-stroke").checked;
    if (!spot) { setStatus("ss-status", "请选择目标专色。", "err"); return; }
    if (!isFinite(pct) || pct < 0 || pct > 100) { setStatus("ss-status", "专色百分比必须在 0 到 100 之间。", "err"); return; }
    if (!matchFill && !matchStroke) { setStatus("ss-status", "请至少勾选「匹配填充」或「匹配描边」。", "err"); return; }

    var mode = $("ss-mode").value;
    var modeMap = { eq: "=", gt: ">", gte: "≥", lt: "<", lte: "≤" };
    var modeText = modeMap[mode] || "=";
    var btn = this;
    var refreshBtn = $("ss-refresh");
    var pickBtn = $("ss-pick");
    btn.disabled = true;
    refreshBtn.disabled = true;
    pickBtn.disabled = true;
    spotSelectBusy = true;
    setStatus("ss-status", "正在匹配对象…", "");
    YunLiTool.request("spotSelectRun", {
      spot: spot,
      mode: mode,
      percent: pct,
      tolerance: 0.5,
      matchFill: matchFill,
      matchStroke: matchStroke
    }).then(function (data) {
      ignoreSelUntil = Date.now() + 800;
      var n = data.matched || 0;
      setStatus("ss-status", n > 0
        ? ("已选中 " + n + " 个对象（" + spot + " " + modeText + " " + fmtPct(pct) + "%）。")
        : ("未找到符合条件的对象（" + spot + " " + modeText + " " + fmtPct(pct) + "%）。"), n > 0 ? "ok" : "");
    }).catch(function (e) {
      setStatus("ss-status", e.message, "err");
    }).then(function () {
      spotSelectBusy = false;
      refreshBtn.disabled = false;
      pickBtn.disabled = false;
      btn.disabled = !spotReady;
    });
  });

  var imposePlacement = $("im-placement");
  var imposeButtons = Array.from(imposePlacement.querySelectorAll(".seg-btn"));
  var imposeModes = ["layer", "object"];
  var imposeMode = "layer";
  var imposeSelected = { dieLayerId: "", itemLayerId: "" };
  var imposeState = {};
  var imposeBusy = false;
  var imposeRefreshQueued = false;
  var imposeQueuedPayload = null;
  var imposeSelTimer = null;
  var imposeRecommendation = null;
  var imposeManual = { fill: false, empty: false, rotation: false };
  var imposeFill = $("im-fill");
  var imposeEmpty = $("im-empty");
  var imposeRotate = $("im-rotate");
  $("im-refresh").appendChild(YunLiUI.icon("refresh"));

  function setImposePlacement(button, focus) {
    imposePlacement.dataset.value = button.dataset.value;
    imposeButtons.forEach(function (item) {
      var selected = item === button;
      item.setAttribute("aria-checked", String(selected));
      item.tabIndex = selected ? 0 : -1;
    });
    if (focus) button.focus();
  }
  imposePlacement.addEventListener("click", function (event) {
    var button = event.target.closest(".seg-btn");
    if (button) setImposePlacement(button, false);
  });
  imposePlacement.addEventListener("keydown", function (event) {
    var index = imposeButtons.indexOf(event.target);
    if (index < 0 || ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].indexOf(event.key) < 0) return;
    event.preventDefault();
    setImposePlacement(imposeButtons[1 - index], true);
  });

  function setImposeMode(mode, focus) {
    if (imposeBusy || mode === imposeMode) return;
    clearTimeout(imposeSelTimer);
    imposeSelTimer = null;
    imposeRefreshQueued = false;
    imposeMode = mode;
    imposeState = {};
    imposeModes.forEach(function (value) {
      var selected = value === mode;
      var tab = $("im-tab-" + value);
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      $("im-panel-" + value).hidden = !selected;
    });
    var pending = requestImpose("imposeStatus");
    if (focus) pending.then(function () {
      if (imposeMode === mode && YunLiUI.route() === "impose" &&
          document.activeElement === document.body) $("im-tab-" + mode).focus();
    });
  }

  imposeModes.forEach(function (mode, index) {
    var tab = $("im-tab-" + mode);
    tab.addEventListener("click", function () { setImposeMode(mode, false); });
    tab.addEventListener("keydown", function (event) {
      var next = { ArrowLeft: 1 - index, ArrowRight: 1 - index, Home: 0, End: 1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      setImposeMode(imposeModes[next], true);
    });
  });

  function fillImposeLayers(select, selectedId, forItems) {
    var layers = imposeState.layers || [];
    select.textContent = "";
    select.title = "";
    if (!layers.length) select.add(new Option("无可用图层", ""));
    layers.forEach(function (layer) {
      var prefix = layer.depth ? "　".repeat(layer.depth - 1) + "↳ " : "";
      var state = !layer.visible ? "（隐藏）" : forItems && layer.isTemplate ? "（模板）" :
        !layer.editable ? "（锁定）" : "";
      select.add(new Option(prefix + layer.name + state, layer.id));
      if (selectedId === layer.id) select.title = layer.name;
    });
    select.value = selectedId;
  }

  function imposeIssue() {
    var layers = imposeState.layers || [];
    if (!layers.length) return { text: "当前文档没有可用图层。", tone: "err" };
    if (imposeMode === "object") {
      var dieCount = imposeState.dieCount;
      var itemCount = imposeState.itemCount;
      if (!dieCount) return { text: itemCount ? "已固定拼版对象。请选中刀线，再点击「识别刀线」。" :
        "请在画布中选中刀线，再点击「识别刀线」。", tone: "" };
      if (imposeState.selectionIsResult && imposeState.objectSource !== "manual") {
        return { text: "请选中下一批图稿，或点击「识别对象」固定当前选区。", tone: "" };
      }
      if (!itemCount) return { text: "已识别刀线。选中图稿后将自动识别对象。", tone: "" };
      return imposeFillIssue();
    }
    var text = "";
    if (layers.length < 2) text = "至少需要两个图层，单图层文档请切到「按对象」。";
    else if (imposeState.sameLayer) text = "刀线和拼版对象请选择不同的图层。";
    else if (imposeState.dieHidden) text = "刀线图层已隐藏，请换一层或显示该图层。";
    else if (imposeState.itemHidden) text = "对象图层已隐藏，请换一层或显示该图层。";
    else if (imposeState.itemTemplate) text = "模板图层不能作为对象图层。";
    else if (imposeState.itemLocked) text = "对象图层已锁定，请换一层或解锁该图层。";
    else if (!imposeState.dieCount) text = "刀线图层没有可用格位。";
    else if (!imposeState.itemCount) text = "对象图层没有可用的拼版对象。";
    return text ? { text: text, tone: "err" } : imposeFillIssue();
  }

  function imposeFillIssue() {
    if (imposeFill.value === "row_repeat" && !imposeState.regularGrid && imposeState.itemCount < imposeState.dieCount) {
      return { text: "整行复排需要规则的矩形格位，请调整排列方案。", tone: "err" };
    }
    if (imposeFill.value === "band_equal") {
      if (!imposeState.regularGrid) {
        return { text: "按整行均等需要规则的矩形格位，请调整排列方案。", tone: "err" };
      }
      var verticalOrder = $("im-order").value.charAt(0) === "v";
      var bandCount = verticalOrder ? imposeState.cols : imposeState.rows;
      if (bandCount && imposeState.itemCount > bandCount) {
        var axis = verticalOrder ? "列" : "行";
        return { text: "当前仅 " + bandCount + " " + axis + "，对象数超过" + axis + "数，请换" +
          (verticalOrder ? "横向顺序" : "纵向顺序") + "或调整排列方案。", tone: "err" };
      }
    }
    return null;
  }

  // 与 native_tools.c 的 ImposeSlotSource 同一套算法, 保证预估与实际拼版一致。
  function imposeEmptyFilled(emptyMode, emptyCount, itemCount) {
    if (emptyCount <= 0) return 0;
    if (emptyMode === "empty") return 0;
    if (emptyMode === "full_sets") return Math.floor(emptyCount / itemCount) * itemCount;
    return emptyCount;
  }

  function computeImposePlan(fill, emptyMode) {
    var plan = { valid: false, rawEmpty: 0, placed: 0, emptySlots: 0, text: "" };
    var slots = imposeState.dieCount || 0;
    var items = imposeState.itemCount || 0;
    if (!slots || !items || imposeIssue()) return plan;
    var vertical = $("im-order").value.charAt(0) === "v";
    var bandSize = vertical ? imposeState.rows : imposeState.cols;
    var bands = vertical ? imposeState.cols : imposeState.rows;
    var axis = vertical ? "列" : "行";
    plan.valid = true;
    if (items >= slots) {
      plan.placed = slots;
      plan.text = "预计：前 " + slots + " 个对象一对一排满" +
        (items > slots ? "（余 " + (items - slots) + " 个不排）" : "");
      return plan;
    }
    var mainText = "", groups = 0;
    if (fill === "band_equal") {
      var bandsPerItem = Math.floor(bands / items);
      var bandPerItem = bandsPerItem * bandSize;
      groups = bandPerItem * items;
      plan.rawEmpty = slots - groups;
      mainText = bandsPerItem > 1
        ? "前 " + (bandsPerItem * items) + " " + axis + "每款 " + bandsPerItem + " " + axis + "（各 " + bandPerItem + " 格）"
        : "前 " + items + " " + axis + "每款 " + bandPerItem + " 格";
    } else if (fill === "group") {
      var perItem = Math.floor(slots / items);
      groups = perItem * items;
      plan.rawEmpty = slots - groups;
      mainText = "前 " + groups + " 格每款连续 " + perItem + " 格";
    } else if (fill === "cycle") {
      var sets = Math.floor(slots / items);
      groups = sets * items;
      plan.rawEmpty = slots - groups;
      mainText = "前 " + sets + " 套共 " + groups + " 格";
    } else if (fill === "row_repeat") {
      var groupBands = 1 + Math.floor((items - 1) / bandSize);
      var groupSlots = groupBands * bandSize;
      var repeatCount = Math.floor(bands / groupBands);
      var innerEmpty = groupSlots - items;
      var outerEmpty = slots - repeatCount * groupSlots;
      plan.innerEmpty = innerEmpty;
      plan.outerEmpty = outerEmpty;
      plan.repeatCount = repeatCount;
      plan.groupBands = groupBands;
      plan.rawEmpty = repeatCount * innerEmpty + outerEmpty;
      groups = repeatCount * groupSlots;
      mainText = "每 " + groupBands + " " + axis + "一组复排 " + repeatCount + " 组（每组 " + items + " 个）";
    } else {
      groups = items;
      plan.rawEmpty = slots - items;
      mainText = "前 " + items + " 格各 1 个";
    }
    var filledEmpty = fill === "row_repeat"
      ? plan.repeatCount * imposeEmptyFilled(emptyMode, plan.innerEmpty, items) +
        imposeEmptyFilled(emptyMode, plan.outerEmpty, items)
      : imposeEmptyFilled(emptyMode, plan.rawEmpty, items);
    plan.placed = (slots - plan.rawEmpty) + filledEmpty;
    plan.emptySlots = slots - plan.placed;
    if (!plan.rawEmpty) {
      plan.text = "预计：" + mainText + "，共 " + slots + " 格整排";
      return plan;
    }
    var tailText;
    if (emptyMode === "empty") tailText = "余位留空（共拼 " + plan.placed + " 格）";
    else if (emptyMode === "last") tailText = "余位补末款（共拼 " + plan.placed + " 格）";
    else if (emptyMode === "first") tailText = "余位补首款（共拼 " + plan.placed + " 格）";
    else if (emptyMode === "cycle") tailText = "余位循环补满（共拼 " + plan.placed + " 格）";
    else tailText = filledEmpty
      ? "余位补 " + Math.round(filledEmpty / items) + " 套，留空 " + plan.emptySlots + " 格（共拼 " + plan.placed + " 格）"
      : "余位不足一套，留空 " + plan.emptySlots + " 格（共拼 " + plan.placed + " 格）";
    plan.text = "预计：" + mainText + " · " + tailText;
    return plan;
  }

  function recommendImpose() {
    var slots = imposeState.dieCount;
    var items = imposeState.itemCount;
    if (!slots || !items || imposeState.selectionIsResult) return null;

    var fill = "once", empty = "empty";
    var vertical = $("im-order").value.charAt(0) === "v";
    var bandSize = vertical ? imposeState.rows : imposeState.cols;
    var bands = vertical ? imposeState.cols : imposeState.rows;
    var groupBands = bandSize > 0 ? Math.ceil(items / bandSize) : 0;
    if (items >= slots) {
      fill = "once";
      empty = "empty";
    } else if (items === 1) {
      fill = "cycle";
      empty = "cycle";
    } else if (slots - items <= 2) {
      fill = "once";
      empty = "last";
    } else if (imposeState.regularGrid && groupBands >= 2 && bands % groupBands === 0 &&
               bands / groupBands >= 2) {
      fill = "row_repeat";
      empty = "last";
    } else if (imposeState.regularGrid && bands >= items && bands % items === 0) {
      fill = "band_equal";
      empty = "empty";
    } else if (imposeState.regularGrid && bands >= items) {
      fill = "band_equal";
      empty = "cycle";
    } else if (slots % items === 0) {
      fill = "group";
      empty = "empty";
    } else {
      fill = "cycle";
      empty = "cycle";
    }
    var slotOrientation = imposeState.slotOrientation;
    var itemOrientation = imposeState.itemOrientation;
    var rotation = slotOrientation && itemOrientation && slotOrientation !== itemOrientation ? "auto" : "0";
    return { fill: fill, empty: empty, rotation: rotation };
  }

  function refreshImposeRecommendation() {
    imposeRecommendation = recommendImpose();
    if (!imposeRecommendation) return;
    if (!imposeManual.fill) imposeFill.value = imposeRecommendation.fill;
    if (!imposeManual.empty) imposeEmpty.value = imposeRecommendation.empty;
    if (!imposeManual.rotation) imposeRotate.value = imposeRecommendation.rotation;
  }

  function paintImposeRecommendation(plan) {
    if (!plan) plan = computeImposePlan(imposeFill.value, imposeEmpty.value);
    var changes = [];
    if (imposeRecommendation) {
      if (imposeRecommendation.fill !== imposeFill.value) {
        changes.push(imposeFill.querySelector('[value="' + imposeRecommendation.fill + '"]').textContent);
      }
      // 没有空位时, 补空方式无意义, 不提示。
      if (plan && plan.rawEmpty > 0 && imposeRecommendation.empty !== imposeEmpty.value) {
        changes.push(imposeEmpty.querySelector('[value="' + imposeRecommendation.empty + '"]').textContent);
      }
      if (imposeRecommendation.rotation !== imposeRotate.value) {
        changes.push(imposeRotate.querySelector('[value="' + imposeRecommendation.rotation + '"]').textContent);
      }
    }
    $("im-recommendation").hidden = !changes.length;
    $("im-recommendation-text").textContent = changes.length ? "推荐：" + changes.join(" · ") : "";
    $("im-apply-recommendation").disabled = imposeBusy;
  }

  function paintImposeState() {
    var layers = imposeState.layers || [];
    var dieCount = imposeState.dieCount || 0;
    var itemCount = imposeState.itemCount || 0;
    var grid = imposeState.rows && imposeState.cols ? "（约 " + imposeState.rows + " 行 × " + imposeState.cols + " 列）" : "";
    var summary = "刀线 " + dieCount + " 格" + grid + " · 对象 " + itemCount + " 个";
    var unavailable = imposeBusy || !layers.length;
    if (imposeMode === "layer") {
      var meta = $("im-meta");
      var hasCounts = layers.length >= 2 && !imposeState.sameLayer;
      meta.hidden = !hasCounts;
      meta.previousElementSibling.hidden = !hasCounts;
      meta.textContent = hasCounts ? summary : "";
      $("im-die-layer").disabled = unavailable;
      $("im-item-layer").disabled = unavailable;
    } else {
      var hasSources = dieCount > 0 || itemCount > 0;
      $("im-die-count").textContent = dieCount + "格";
      $("im-item-count").textContent = itemCount + "个";
      var sourceHint = imposeState.objectSource === "manual" ? "固定对象" : "跟随选区";
      $("im-obj-meta").textContent = grid ? grid.slice(1, -1) + " · " + sourceHint : sourceHint;
      $("im-obj-rule").hidden = !hasSources;
      $("im-obj-summary").hidden = !hasSources;
      $("im-clear-object").disabled = unavailable;
      $("im-pick-dies").disabled = unavailable;
      $("im-pick-items").disabled = unavailable;
    }
    imposeModes.forEach(function (mode) { $("im-tab-" + mode).disabled = imposeBusy; });
    $("im-refresh").disabled = imposeBusy;
    $("im-run").disabled = imposeBusy || Boolean(imposeIssue());
    var plan = computeImposePlan(imposeFill.value, imposeEmpty.value);
    imposeEmpty.disabled = imposeBusy || !plan.valid || plan.rawEmpty === 0;
    var previewRule = $("im-preview-rule");
    var preview = $("im-preview");
    var showPreview = plan.valid && Boolean(plan.text);
    previewRule.hidden = !showPreview;
    preview.hidden = !showPreview;
    preview.textContent = showPreview ? plan.text : "";
    paintImposeRecommendation(plan);
  }

  function applyImposeState(data) {
    var previous = imposeState;
    imposeState = data;
    if (imposeMode === "layer") {
      if (data.layers) {
        imposeSelected.dieLayerId = data.dieLayerId || "";
        imposeSelected.itemLayerId = data.itemLayerId || "";
      }
      if (previous.dieLayerId !== data.dieLayerId || previous.itemLayerId !== data.itemLayerId ||
          JSON.stringify(previous.layers) !== JSON.stringify(data.layers)) {
        fillImposeLayers($("im-die-layer"), data.dieLayerId || "", false);
        fillImposeLayers($("im-item-layer"), data.itemLayerId || "", true);
      }
    }
    refreshImposeRecommendation();
  }

  function showImposeStatus(ready) {
    var issue = imposeIssue();
    setStatus("im-status", issue ? issue.text : ready || "可以开始拼版。", issue ? issue.tone : "ok");
  }

  function requestImpose(action, payload, quiet) {
    if (imposeBusy) {
      if (action === "imposeStatus") {
        imposeRefreshQueued = true;
        if (payload) imposeQueuedPayload = Object.assign({}, imposeQueuedPayload, payload);
      }
      return;
    }
    clearTimeout(imposeSelTimer);
    imposeSelTimer = null;
    var previous = imposeState;
    var running = action === "imposeRun";
    var source = { sourceMode: imposeMode };
    if (imposeMode === "layer") Object.assign(source, imposeSelected);
    imposeBusy = true;
    paintImposeState();
    if (!quiet) setStatus("im-status", running ? "正在拼版…" : "正在读取拼版来源…", "");
    function refreshAfterRun() {
      return YunLiTool.request("imposeStatus", source).then(applyImposeState, function () {
        applyImposeState({});
      });
    }
    return YunLiTool.request(action, Object.assign({}, source, payload)).then(function (data) {
      if (running) {
        var detail = [];
        if (data.moved) detail.push("移动 " + data.moved + " 个");
        if (data.copied) detail.push("复制 " + data.copied + " 个");
        if (data.emptySlots) detail.push("留空 " + data.emptySlots + " 格");
        if (data.unusedItems) detail.push("剩余 " + data.unusedItems + " 个对象");
        var time = typeof data.elapsedMs === "number" ? "（" + (data.elapsedMs / 1000).toFixed(2) + "s）" : "";
        return refreshAfterRun().then(function () {
          setStatus("im-status", "已拼 " + data.placed + " 格 · " + detail.join("，") + time, "ok");
        });
      }
      applyImposeState(data);
      if (quiet && JSON.stringify(previous) === JSON.stringify(data)) return;
      var ready = action === "imposePickDies" ? "已识别刀线，可以开始拼版。" :
        action === "imposePickItems" ? "已固定拼版对象，可以开始拼版。" : "";
      showImposeStatus(ready);
    }).catch(function (error) {
      setStatus("im-status", error.message, "err");
      if (running) return refreshAfterRun();
      if (action === "imposeStatus") applyImposeState({});
    }).finally(function () {
      imposeBusy = false;
      if (imposeRefreshQueued) {
        var queued = imposeQueuedPayload;
        imposeRefreshQueued = false;
        imposeQueuedPayload = null;
        if (YunLiUI.route() === "impose") {
          requestImpose("imposeStatus", queued, !queued);
          return;
        }
      }
      paintImposeState();
    });
  }

  function updateSelectTitle(select) {
    var layers = imposeState.layers || [];
    for (var i = 0; i < layers.length; i++) {
      if (layers[i].id === select.value) { select.title = layers[i].name; return; }
    }
    select.title = "";
  }
  $("im-die-layer").addEventListener("change", function () {
    imposeSelected.dieLayerId = this.value;
    updateSelectTitle(this);
    requestImpose("imposeStatus", { dieLayerId: this.value });
  });
  $("im-item-layer").addEventListener("change", function () {
    imposeSelected.itemLayerId = this.value;
    updateSelectTitle(this);
    requestImpose("imposeStatus", { itemLayerId: this.value });
  });
  $("im-pick-dies").addEventListener("click", function () { requestImpose("imposePickDies"); });
  $("im-pick-items").addEventListener("click", function () { requestImpose("imposePickItems"); });
  $("im-clear-object").addEventListener("click", function () { requestImpose("imposeClearObject"); });
  $("im-refresh").addEventListener("click", function () { requestImpose("imposeStatus"); });
  imposeFill.addEventListener("change", function () {
    imposeManual.fill = true;
    paintImposeState();
    showImposeStatus();
  });
  imposeEmpty.addEventListener("change", function () {
    imposeManual.empty = true;
    paintImposeState();
    showImposeStatus();
  });
  imposeRotate.addEventListener("change", function () {
    imposeManual.rotation = true;
    paintImposeRecommendation();
  });
  $("im-order").addEventListener("change", function () {
    refreshImposeRecommendation();
    paintImposeState();
    showImposeStatus();
  });
  $("im-apply-recommendation").addEventListener("click", function () {
    imposeManual.fill = false;
    imposeManual.empty = false;
    imposeManual.rotation = false;
    refreshImposeRecommendation();
    paintImposeState();
    showImposeStatus();
  });
  $("im-run").addEventListener("click", function () {
    requestImpose("imposeRun", {
      placement: imposePlacement.dataset.value,
      order: $("im-order").value,
      fillMode: imposeFill.value,
      emptyMode: imposeEmpty.value,
      itemOrder: $("im-item-order").value,
      rotation: $("im-rotate").value
    });
  });

  // 监听 Illustrator 选区实时变化：切换选中对象时自动识别，无需手动点刷新
  window.addEventListener("yunli:selectionChanged", function () {
    var current = YunLiUI.route();
    if (current === "impose") {
      if (imposeBusy) return;
      clearTimeout(imposeSelTimer);
      imposeSelTimer = setTimeout(function () {
        imposeSelTimer = null;
        if (YunLiUI.route() === "impose" && !imposeBusy) {
          requestImpose("imposeStatus", null, true);
        }
      }, 180);
      return;
    }
    if (splitBusy || batchMaskBusy || spotSelectBusy || Date.now() < ignoreSelUntil) return;
    if (current !== "split" && current !== "batchmask" && current !== "spotselect") return;
    if (selTimer) clearTimeout(selTimer);
    selTimer = setTimeout(function () {
      selTimer = null;
      if (splitBusy || batchMaskBusy || spotSelectBusy || Date.now() < ignoreSelUntil) return;
      var now = YunLiUI.route();
      if (now === "split") refreshSplit();
      else if (now === "batchmask") refreshBatchMask();
      else if (now === "spotselect") refreshSpotSelect(true);
    }, 180);
  });

  window.YunLiSpotTools = {
    enter: function (name) {
      if (name === "split") refreshSplit();
      else if (name === "batchmask") refreshBatchMask();
      else if (name === "spotselect") refreshSpotSelect(true);
      else if (name === "impose") requestImpose("imposeStatus");
    }
  };

  window.YunLiSpotTools.enter(YunLiUI.route());
})();
