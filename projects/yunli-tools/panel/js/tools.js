// 标记保持左右分区；文件导出「画板」「图层」共用同构双区布局与行内四色/灰度翻转胶囊。
(function () {
  "use strict";
  var PROCESS_RE = /(白墨|烫金|烫银|金|银|UV|工艺|击凸|压纹|压凹|起鼓|专色|局部|刀线|刀模|模切|激凸|磨砂|逆向|光油|哑油|纳米|烫色|冷烫|单独出黑|单黑|出黑|丝印|烫印|特白|spot|foil|varnish)/i;
  var DEFAULT_CARRY_RE = /^(标记图层|印刷标记)$/;
  var DEFAULT_ANTIALIAS = "优化文字";
  var doc = null;
  var boardSig = "";
  var spotSig = "";
  var layerSig = "";
  var layerChoices = new Map();
  var activeExportTab = "boards";
  var previewDirty = false;
  var marksBusy = false;
  var exportBusy = false;
  var inspectInFlight = false;
  var inspectQueued = false;
  var inspectReqSeq = 0;
  var selTimer = null;
  var ignoreSelUntil = 0;
  var processes = ["无", "烫金", "烫银", "UV1", "UV2", "UV3", "UV4", "UV5"];

  function $(id) { return document.getElementById(id); }
  // 选区/内侧会临时锁定这些选项；记住用户偏好，解除约束后恢复原勾选。
  var markPrefs = {
    adapt: $("mk-adapt").checked,
    corner: $("mk-corner").checked,
    hot: $("mk-hot").checked,
    white: $("mk-white").checked
  };
  function setStatus(id, text, kind) {
    var el = $(id);
    el.textContent = text;
    el.title = text;
    el.className = "status" + (kind ? " " + kind : "");
  }
  function num(id) {
    var raw = String($(id).value).replace(/^\s+|\s+$/g, "");
    if (!raw) return null;
    var value = Number(raw);
    return isFinite(value) ? value : null;
  }

  function syncMarkLocks() {
    var selection = Boolean(doc && doc.selection > 0);
    var inside = $("mk-side").value === "in";
    var hot = !selection && markPrefs.hot;
    $("mk-hot").disabled = selection;
    $("mk-hot").checked = hot;
    $("mk-white").disabled = !hot;
    $("mk-white").checked = hot && markPrefs.white;
    var adaptLocked = selection || inside;
    $("mk-adapt").disabled = adaptLocked;
    $("mk-adapt").checked = !adaptLocked && markPrefs.adapt;
    $("mk-corner").disabled = inside;
    $("mk-corner").checked = !inside && markPrefs.corner;
    var bisectOn = $("mk-bisect").checked;
    var infoOn = $("mk-info").checked;
    var sepOn = $("mk-sep").checked;
    $("mk-bisect-box").classList.toggle("is-off", !bisectOn);
    $("mk-note-box").classList.toggle("is-off", !infoOn);
    $("mk-spot-box").classList.toggle("is-off", !sepOn);
    $("mk-comment").disabled = !infoOn;
    var fields = $("mk-bisect-box").querySelectorAll("input");
    var spots = $("mk-spots").querySelectorAll("input");
    var n;
    for (n = 0; n < fields.length; n++) fields[n].disabled = !bisectOn;
    for (n = 0; n < spots.length; n++) spots[n].disabled = !sepOn;
  }

  function fillSpots(names, preserveChecked) {
    var checked = preserveChecked ? new Set(chosenSpots()) : new Set();
    var box = $("mk-spots");
    box.textContent = "";
    if (!names || !names.length) {
      var empty = document.createElement("span");
      empty.className = "hint";
      empty.textContent = "当前文档没有专色。";
      box.appendChild(empty);
      return;
    }
    var i;
    for (i = 0; i < names.length; i++) {
      var label = document.createElement("label");
      label.className = "check";
      var input = document.createElement("input");
      input.type = "checkbox";
      input.setAttribute("data-name", names[i]);
      input.checked = checked.has(names[i]);
      label.appendChild(input);
      label.appendChild(document.createTextNode(names[i]));
      box.appendChild(label);
    }
  }

  function defaultColorForName(name) {
    return PROCESS_RE.test(String(name || "")) ? "gray" : "cmyk";
  }

  function applyColorToggle(btn, color) {
    var isGray = color === "gray";
    btn.setAttribute("data-color", isGray ? "gray" : "cmyk");
    btn.setAttribute("aria-pressed", isGray ? "true" : "false");
    btn.textContent = isGray ? "灰度" : "四色";
  }

  function makeColorToggle(itemName, initialColor, onToggle) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "color-toggle";
    btn.setAttribute("aria-label", itemName + " 色彩模式（点击切换四色或灰度）");
    btn.title = "点击切换四色 / 灰度";
    applyColorToggle(btn, initialColor);
    btn.addEventListener("click", function () {
      var next = btn.getAttribute("data-color") === "gray" ? "cmyk" : "gray";
      applyColorToggle(btn, next);
      if (onToggle) onToggle();
    });
    return btn;
  }

  function fillBoards(names) {
    var box = $("ex-boards");
    box.textContent = "";
    if (!names.length) {
      var empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = "当前文档没有可导出的画板。";
      box.appendChild(empty);
      return;
    }
    names.forEach(function (boardName, i) {
      var row = document.createElement("div");
      row.className = "board";
      row.setAttribute("data-board-index", String(i));

      var body = document.createElement("div");
      body.className = "board-body";

      var label = document.createElement("label");
      label.className = "check board-check";
      var input = document.createElement("input");
      input.type = "checkbox";
      input.className = "board-export-input";
      input.setAttribute("data-name", boardName);
      label.appendChild(input);
      var name = document.createElement("span");
      name.className = "board-name";
      name.textContent = boardName;
      name.title = boardName;
      label.appendChild(name);

      var controls = document.createElement("div");
      controls.className = "board-controls";
      var colorBtn = makeColorToggle(boardName, defaultColorForName(boardName), syncExportSummary);
      var select = document.createElement("select");
      select.className = "board-process";
      select.disabled = true;
      select.setAttribute("aria-label", boardName + " 工艺");
      for (var n = 0; n < processes.length; n++) {
        var option = document.createElement("option");
        option.textContent = processes[n];
        select.appendChild(option);
      }
      controls.appendChild(colorBtn);
      controls.appendChild(select);

      input.addEventListener("change", function () {
        var on = this.checked;
        row.classList.toggle("is-checked", on);
        select.disabled = !on;
        syncExportSummary();
      });

      body.appendChild(label);
      body.appendChild(controls);
      row.appendChild(YunLiExportPreview.button(i, boardName));
      row.appendChild(body);
      box.appendChild(row);
    });
  }

  function fillLayerScope(names) {
    var sel = $("ex-layer-scope");
    var keep = sel.value;
    sel.textContent = "";
    var all = document.createElement("option");
    all.value = "all";
    all.textContent = "全部画板";
    sel.appendChild(all);
    var active = document.createElement("option");
    active.value = "active";
    active.textContent = "当前画板";
    sel.appendChild(active);
    for (var i = 0; i < (names || []).length; i++) {
      var opt = document.createElement("option");
      opt.value = String(i);
      opt.textContent = (i + 1) + ". " + names[i];
      sel.appendChild(opt);
    }
    if (keep && sel.querySelector('option[value="' + keep.replace(/"/g, '\\"') + '"]')) sel.value = keep;
    else sel.value = "all";
  }

  function fillLayers(layers) {
    var box = $("ex-layer-list");
    box.textContent = "";
    if (!layers.length) {
      var empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = "当前文档没有可导出的图层。";
      box.appendChild(empty);
      return;
    }
    var nameCounts = new Map();
    layers.forEach(function (layer) {
      nameCounts.set(layer.name, (nameCounts.get(layer.name) || 0) + 1);
    });
    layerChoices.forEach(function (_, name) {
      if (nameCounts.get(name) !== 1) layerChoices.delete(name);
    });
    layers.forEach(function (layer) {
      // 保留唯一图层名的选择，避免列表重排后沿用旧索引。
      var unique = nameCounts.get(layer.name) === 1;
      var choice = unique && layerChoices.get(layer.name);
      if (!choice) {
        choice = { carry: DEFAULT_CARRY_RE.test(layer.name), checked: false, color: defaultColorForName(layer.name) };
        if (unique) layerChoices.set(layer.name, choice);
      }
      var row = document.createElement("div");
      row.className = "layer-row";
      row.setAttribute("data-layer-index", String(layer.index));

      var exportLabel = document.createElement("label");
      exportLabel.className = "check layer-export";
      var exportInput = document.createElement("input");
      exportInput.type = "checkbox";
      exportInput.className = "layer-export-input";
      exportInput.setAttribute("data-layer-index", String(layer.index));
      exportInput.setAttribute("aria-label", "导出图层：" + layer.name);
      exportLabel.appendChild(exportInput);
      var name = document.createElement("span");
      name.className = "board-name";
      name.textContent = layer.name;
      name.title = layer.name + (layer.visible ? "" : "（当前隐藏）") + (layer.locked ? "（已锁定）" : "");
      exportLabel.appendChild(name);

      var colorBtn = makeColorToggle(layer.name, choice.color, function () {
        choice.color = colorBtn.getAttribute("data-color");
        syncExportSummary();
      });

      var pinBtn = document.createElement("button");
      pinBtn.type = "button";
      pinBtn.className = "icon-button layer-pin";
      pinBtn.setAttribute("data-layer-index", String(layer.index));
      pinBtn.setAttribute("data-layer-name", layer.name);
      pinBtn.setAttribute("aria-label", "常驻图层：" + layer.name);
      pinBtn.title = "钉住为常驻图层（按图层导出时始终显示此图层）";
      pinBtn.appendChild(YunLiUI.icon("pin"));

      function paintChoice() {
        pinBtn.setAttribute("aria-pressed", String(choice.carry));
        row.classList.toggle("is-carry", choice.carry);
        row.classList.toggle("is-export", choice.checked);
        exportInput.disabled = choice.carry;
        exportInput.checked = choice.checked;
      }
      exportInput.addEventListener("change", function () {
        choice.checked = this.checked;
        paintChoice();
        syncExportSummary();
      });
      pinBtn.addEventListener("click", function () {
        choice.carry = !choice.carry;
        if (choice.carry) choice.checked = false;
        paintChoice();
        syncExportSummary();
      });
      paintChoice();

      row.appendChild(exportLabel);
      row.appendChild(colorBtn);
      row.appendChild(pinBtn);
      box.appendChild(row);
    });
  }

  function chosenExportLayers() {
    var rows = $("ex-layer-list").querySelectorAll(".layer-row");
    var picked = [];
    for (var i = 0; i < rows.length; i++) {
      var box = rows[i].querySelector(".layer-export-input");
      if (!box || !box.checked) continue;
      var colorBtn = rows[i].querySelector(".color-toggle");
      var nameNode = rows[i].querySelector(".board-name");
      picked.push({
        index: Number(box.getAttribute("data-layer-index")),
        name: nameNode ? nameNode.textContent : "",
        color: colorBtn && colorBtn.getAttribute("data-color") === "gray" ? "gray" : "cmyk"
      });
    }
    return picked;
  }

  function chosenCarryItems() {
    var btns = $("ex-layer-list").querySelectorAll('.layer-pin[aria-pressed="true"]');
    var picked = [];
    for (var i = 0; i < btns.length; i++) {
      picked.push({
        index: Number(btns[i].getAttribute("data-layer-index")),
        name: btns[i].getAttribute("data-layer-name") || ""
      });
    }
    return picked;
  }

  function chosenCarryLayers() {
    return chosenCarryItems().map(function (item) { return item.index; });
  }

  function layerFormat() {
    var group = $("ex-layer-format");
    var selected = group.querySelector('.seg-btn[aria-checked="true"]');
    return (selected && selected.getAttribute("data-value")) || group.getAttribute("data-value") || "tif";
  }

  function setLayerFormat(value, moveFocus) {
    var group = $("ex-layer-format");
    var buttons = group.querySelectorAll(".seg-btn");
    var selected = buttons[0];
    buttons.forEach(function (button) {
      if (button.getAttribute("data-value") === value) selected = button;
    });
    buttons.forEach(function (button) {
      var active = button === selected;
      button.setAttribute("aria-checked", active ? "true" : "false");
      button.tabIndex = active ? 0 : -1;
    });
    group.setAttribute("data-value", selected.getAttribute("data-value"));
    if (moveFocus) selected.focus();
    syncExportSummary();
  }

  function syncExportSummary() {
    var boards = chosenBoards();
    var boardCount = boards.cmyk.length + boards.gray.length;
    var layerCount = chosenExportLayers().length;
    var carryItems = chosenCarryItems();
    var carryCount = carryItems.length;

    var boardsBadge = $("ex-tab-boards-count");
    if (boardsBadge) {
      boardsBadge.textContent = boardCount ? (" · " + boardCount) : "";
      boardsBadge.hidden = !boardCount;
    }
    var boardSummary = $("ex-board-summary");
    if (boardSummary) {
      var bParts = [];
      if (boards.cmyk.length) bParts.push("四色 " + boards.cmyk.length);
      if (boards.gray.length) bParts.push("灰度 " + boards.gray.length);
      boardSummary.textContent = bParts.length ? bParts.join(" · ") : "未选画板";
    }
    var layersBadge = $("ex-tab-layers-count");
    if (layersBadge) {
      var layerTotal = layerCount + carryCount;
      layersBadge.textContent = layerTotal ? (" · " + layerTotal) : "";
      layersBadge.hidden = !layerTotal;
    }
    var summary = $("ex-layer-summary");
    if (summary) {
      if (!layerCount && !carryCount) {
        summary.textContent = "未选图层";
      } else if (!layerCount && carryCount === 1) {
        summary.textContent = "常驻：" + carryItems[0].name;
      } else {
        var parts = [];
        if (layerCount) parts.push("导出 " + layerCount);
        if (carryCount) parts.push("常驻 " + carryCount);
        summary.textContent = parts.join(" · ");
      }
    }
    var footHint = $("ex-foot-hint");
    if (footHint) {
      var hintText = "";
      if (activeExportTab === "boards") {
        hintText = boardCount ? ("已选 " + boardCount + " 个画板") : "LZW 压缩 · TIFF 输出";
      } else {
        var fmtLabel = layerFormat().toUpperCase().replace("TIF", "TIFF");
        var carryTail = carryCount ? " · 常驻：" + carryItems.map(function (item) { return item.name; }).join("、") : "";
        hintText = (layerCount ? ("已选 " + layerCount + " 个图层 · " + fmtLabel) : ("图层 · " + fmtLabel + " 输出")) + carryTail;
      }
      footHint.textContent = hintText;
      footHint.title = hintText;
    }
  }

  function switchExportTab(tab) {
    activeExportTab = (tab === "layers") ? "layers" : "boards";
    var isBoards = activeExportTab === "boards";
    var tabBoards = $("ex-tab-boards");
    var tabLayers = $("ex-tab-layers");
    var panelBoards = $("ex-panel-boards");
    var panelLayers = $("ex-panel-layers");
    if (tabBoards) {
      tabBoards.setAttribute("aria-selected", isBoards ? "true" : "false");
      tabBoards.tabIndex = isBoards ? 0 : -1;
    }
    if (tabLayers) {
      tabLayers.setAttribute("aria-selected", isBoards ? "false" : "true");
      tabLayers.tabIndex = isBoards ? -1 : 0;
    }
    if (panelBoards) panelBoards.hidden = !isBoards;
    if (panelLayers) panelLayers.hidden = isBoards;
    if (!isBoards) {
      previewDirty = true;
      YunLiExportPreview.pause();
    } else if (previewDirty && doc) {
      YunLiExportPreview.refresh(doc);
      previewDirty = false;
    }
    syncExportSummary();
  }

  function chosenSpots() {
    var boxes = $("mk-spots").querySelectorAll("input");
    var names = [];
    var i;
    for (i = 0; i < boxes.length; i++) if (boxes[i].checked) names.push(boxes[i].getAttribute("data-name"));
    return names;
  }

  function chosenBoards() {
    var rows = $("ex-boards").querySelectorAll(".board");
    var cmyk = [], gray = [];
    for (var i = 0; i < rows.length; i++) {
      var box = rows[i].querySelector(".board-export-input");
      if (!box || !box.checked) continue;
      var colorBtn = rows[i].querySelector(".color-toggle");
      var sel = rows[i].querySelector(".board-process");
      var entry = { name: box.getAttribute("data-name"), process: sel ? sel.value : "无" };
      var idxAttr = rows[i].getAttribute("data-board-index");
      if (idxAttr !== null && idxAttr !== "") {
        var idxNum = Number(idxAttr);
        if (isFinite(idxNum) && idxNum >= 0) entry.index = idxNum;
      }
      if (colorBtn && colorBtn.getAttribute("data-color") === "gray") gray.push(entry);
      else cmyk.push(entry);
    }
    return { cmyk: cmyk, gray: gray };
  }

  function applyDocError(error) {
    YunLiExportPreview.pause();
    previewDirty = true;
    doc = null;
    var file = $("doc-name");
    if (file) file.textContent = "未打开文档";
    spotSig = "";
    boardSig = "";
    layerSig = "";
    layerChoices.clear();
    fillSpots([]);
    var boardList = $("ex-boards");
    if (boardList) boardList.textContent = "";
    var layerList = $("ex-layer-list");
    if (layerList) layerList.textContent = "";
    var scopeSel = $("ex-layer-scope");
    if (scopeSel) scopeSel.textContent = "";
    syncMarkLocks();
    syncExportSummary();
    $("marks-run").disabled = true;
    $("export-run").disabled = true;
    if (!marksBusy) setStatus("marks-status", error.message, "err");
    if (!exportBusy) setStatus("export-status", error.message, "err");
  }

  function loadDoc() {
    var seq = ++inspectReqSeq;
    inspectInFlight = true;
    return YunLiTool.request("inspect").then(function (data) {
      if (seq !== inspectReqSeq) return null;
      var docKey = data.documentPath || data.name;
      var sameDoc = doc && (doc.documentPath || doc.name) === docKey;
      if (!sameDoc) {
        layerChoices.clear();
        layerSig = "";
      }
      doc = data;
      var file = $("doc-name");
      if (file) file.textContent = data.name;
      if (!$("ex-folder").value && data.desktop) $("ex-folder").value = data.desktop;
      var boards = data.artboards || [];
      var layers = data.layers || [];
      var boardKey = JSON.stringify([docKey, boards]);
      var spotKey = JSON.stringify([docKey, data.spots]);
      var layerKey = JSON.stringify([docKey, layers]);
      if (spotKey !== spotSig) {
        spotSig = spotKey;
        fillSpots(data.spots || [], sameDoc);
      }
      if (boardKey !== boardSig) {
        boardSig = boardKey;
        fillBoards(boards);
        fillLayerScope(boards);
      }
      if (layerKey !== layerSig) {
        layerSig = layerKey;
        fillLayers(layers);
      }
      syncMarkLocks();
      syncExportSummary();
      if (!marksBusy) {
        var where = data.selection > 0 ? "已选中对象，按选区生成。" : "按画板生成。";
        setStatus("marks-status", data.name + " · " + where, "");
      }
      if (!exportBusy) setStatus("export-status", data.name + " · " + boards.length + " 个画板 · " + layers.length + " 个图层", "");
      $("marks-run").disabled = marksBusy;
      $("export-run").disabled = exportBusy;
      return data;
    });
  }

  function refreshDoc(routeName) {
    var request = loadDoc();
    var seq = inspectReqSeq;
    return request.then(function (data) {
      if (!data || seq !== inspectReqSeq || routeName !== "export" || YunLiUI.route() !== "export") return;
      if (activeExportTab === "boards") {
        YunLiExportPreview.refresh(data);
        previewDirty = false;
      } else {
        previewDirty = true;
      }
    }).catch(function (error) {
      if (seq === inspectReqSeq) applyDocError(error);
    }).then(function () {
      if (seq !== inspectReqSeq) return;
      inspectInFlight = false;
      if (inspectQueued) {
        inspectQueued = false;
        scheduleAutoRefresh(150);
      }
    });
  }

  function canAutoRefresh(routeName) {
    return (routeName === "marks" || routeName === "home") &&
      !marksBusy && !exportBusy && Date.now() >= ignoreSelUntil;
  }

  function scheduleAutoRefresh(delay) {
    if (!canAutoRefresh(YunLiUI.route())) return;
    clearTimeout(selTimer);
    selTimer = setTimeout(function () {
      var routeName = YunLiUI.route();
      if (!canAutoRefresh(routeName)) return;
      if (inspectInFlight) inspectQueued = true;
      else refreshDoc(routeName);
    }, delay);
  }

  window.addEventListener("yunli:selectionChanged", function () { scheduleAutoRefresh(220); });

  window.YunLiPages = {
    enter: function (name) {
      if (name !== "export") YunLiExportPreview.pause();
      if (name === "export" && exportBusy) return;
      if (name === "marks" || name === "export" || name === "home") refreshDoc(name);
    }
  };

  $("mk-refresh").appendChild(YunLiUI.icon("refresh"));
  $("mk-refresh").addEventListener("click", function () {
    if (marksBusy) return;
    ignoreSelUntil = 0;
    inspectQueued = false;
    clearTimeout(selTimer);
    setStatus("marks-status", "正在读取文档…", "");
    refreshDoc("marks");
  });
  $("ex-refresh").addEventListener("click", function () {
    if (exportBusy) return;
    window.YunLiPages.enter("export");
  });
  $("ex-tab-boards").addEventListener("click", function () { switchExportTab("boards"); });
  $("ex-tab-layers").addEventListener("click", function () { switchExportTab("layers"); });
  var formatGroup = $("ex-layer-format");
  formatGroup.addEventListener("click", function (ev) {
    var button = ev.target.closest(".seg-btn");
    if (button) setLayerFormat(button.getAttribute("data-value"), false);
  });
  formatGroup.addEventListener("keydown", function (ev) {
    var buttons = Array.from(formatGroup.querySelectorAll(".seg-btn"));
    var index = buttons.indexOf(ev.target);
    if (index < 0) return;
    switch (ev.key) {
      case "ArrowLeft":
      case "ArrowUp": index = (index + buttons.length - 1) % buttons.length; break;
      case "ArrowRight":
      case "ArrowDown": index = (index + 1) % buttons.length; break;
      case "Home": index = 0; break;
      case "End": index = buttons.length - 1; break;
      default: return;
    }
    ev.preventDefault();
    setLayerFormat(buttons[index].getAttribute("data-value"), true);
  });
  var exportTabList = document.querySelector(".export-modes");
  if (exportTabList) {
    exportTabList.addEventListener("keydown", function (ev) {
      if (ev.key === "ArrowLeft" || ev.key === "Home") {
        ev.preventDefault();
        switchExportTab("boards");
        $("ex-tab-boards").focus();
      } else if (ev.key === "ArrowRight" || ev.key === "End") {
        ev.preventDefault();
        switchExportTab("layers");
        $("ex-tab-layers").focus();
      }
    });
  }

  $("mk-hot").addEventListener("change", function () {
    markPrefs.hot = this.checked;
    if (!this.checked) markPrefs.white = false;
    syncMarkLocks();
  });
  $("mk-adapt").addEventListener("change", function () { markPrefs.adapt = this.checked; });
  $("mk-corner").addEventListener("change", function () { markPrefs.corner = this.checked; });
  $("mk-white").addEventListener("change", function () { markPrefs.white = this.checked; });
  ["mk-side", "mk-bisect", "mk-info", "mk-sep"].forEach(function (id) {
    $(id).addEventListener("change", syncMarkLocks);
  });
  $("mk-align").addEventListener("change", function () {
    // 原版行为:勾选对位线时强制线宽 0.04mm(细线才能与切割线区分)
    if (this.checked) $("mk-stroke").value = "0.04";
  });

  $("ex-browse").addEventListener("click", function () {
    YunLiTool.request("pickFolder").then(function (data) {
      if (data && data.path) $("ex-folder").value = data.path;
    }).catch(function (e) { setStatus("export-status", e.message, "err"); });
  });

  $("marks-run").addEventListener("click", function () {
    if (this.disabled) return;
    var size = num("mk-size");
    var offset = num("mk-offset");
    var stroke = num("mk-stroke");
    if (size === null || offset === null || size < 4 || size > 500 || offset < 0 || offset > 500) {
      setStatus("marks-status", "标记大小必须在 4 到 500mm 之间，偏移在 0 到 500mm 之间。", "err");
      return;
    }
    if (stroke === null || stroke <= 0 || stroke > 50) {
      setStatus("marks-status", "线宽必须是大于 0 且不超过 50mm 的数字。", "err");
      return;
    }
    var bisectEnabled = $("mk-bisect").checked;
    var hCount = num("mk-hcount");
    var vCount = num("mk-vcount");
    var hSpace = num("mk-hspace");
    var vSpace = num("mk-vspace");
    if (bisectEnabled) {
      if (hCount === null || vCount === null || hCount < 1 || hCount > 100 || vCount < 1 || vCount > 100 || hCount !== Math.floor(hCount) || vCount !== Math.floor(vCount)) {
        setStatus("marks-status", "等分线的水平数和垂直数必须是 1 到 100 之间的整数。", "err");
        return;
      }
      if (hSpace === null || vSpace === null || hSpace < 0 || hSpace > 500 || vSpace < 0 || vSpace > 500) {
        setStatus("marks-status", "等分线间距必须在 0 到 500mm 之间。", "err");
        return;
      }
    } else {
      hCount = hCount !== null && hCount >= 1 ? Math.min(100, Math.floor(hCount)) : 1;
      vCount = vCount !== null && vCount >= 1 ? Math.min(100, Math.floor(vCount)) : 1;
      hSpace = hSpace !== null && hSpace >= 0 ? Math.min(500, hSpace) : 0;
      vSpace = vSpace !== null && vSpace >= 0 ? Math.min(500, vSpace) : 0;
    }
    var button = this;
    marksBusy = true;
    button.disabled = true;
    $("mk-refresh").disabled = true;
    setStatus("marks-status", "正在生成标记…", "");
    YunLiTool.request("marks", {
      size: size,
      offset: offset,
      stroke: stroke,
      inside: $("mk-side").value === "in",
      cornerLine: $("mk-corner").checked,
      hotStamp: $("mk-hot").checked,
      cutMark: $("mk-cut").checked,
      bisector: $("mk-bisect").checked,
      grating: $("mk-align").checked,
      adaptArtboard: $("mk-adapt").checked,
      whiteInk: $("mk-white").checked,
      separation: $("mk-sep").checked,
      fileInfo: $("mk-info").checked,
      comment: $("mk-comment").value,
      hCount: hCount,
      vCount: vCount,
      hSpace: hSpace,
      vSpace: vSpace,
      spots: $("mk-sep").checked ? chosenSpots() : []
    }).then(function () {
      ignoreSelUntil = Date.now() + 1200;
      setStatus("marks-status", "标记已生成。", "ok");
    }).catch(function (e) {
      setStatus("marks-status", e.message, "err");
    }).then(function () {
      marksBusy = false;
      $("mk-refresh").disabled = false;
      button.disabled = !doc;
    });
  });

  $("export-run").addEventListener("click", function () {
    if (this.disabled) return;
    var folder = $("ex-folder").value.replace(/^\s+|\s+$/g, "");
    if (!folder) { setStatus("export-status", "请选择导出文件夹。", "err"); return; }

    var isBoards = activeExportTab === "boards";
    var pickedBoards = isBoards ? chosenBoards() : { cmyk: [], gray: [] };
    var cmyk = pickedBoards.cmyk;
    var gray = pickedBoards.gray;
    var boardPpi = $("ex-board-ppi").value;
    var pickedLayers = isBoards ? [] : chosenExportLayers();
    var layerExport = {
      format: isBoards ? "tif" : layerFormat(),
      antialias: DEFAULT_ANTIALIAS,
      ppi: $("ex-layer-ppi").value,
      scope: $("ex-layer-scope").value,
      lzw: true,
      layers: pickedLayers
    };
    var carryLayers = isBoards ? [] : chosenCarryLayers();

    if (isBoards && !cmyk.length && !gray.length) {
      setStatus("export-status", "请至少选择一个画板。", "err");
      return;
    }
    if (!isBoards && !pickedLayers.length) {
      setStatus("export-status", "请至少选择一个要导出的图层。", "err");
      return;
    }

    var button = this;
    exportBusy = true;
    button.disabled = true;
    if ($("ex-refresh")) $("ex-refresh").disabled = true;
    if ($("ex-tab-boards")) $("ex-tab-boards").disabled = true;
    if ($("ex-tab-layers")) $("ex-tab-layers").disabled = true;
    setStatus("export-status", "正在导出…", "");
    YunLiTool.request("export", {
      folder: folder,
      log: $("ex-log").checked,
      carryLayers: carryLayers,
      layerExport: layerExport,
      cmyk: { lzw: true, ppi: boardPpi, antialias: DEFAULT_ANTIALIAS, boards: cmyk },
      gray: { lzw: true, ppi: boardPpi, antialias: DEFAULT_ANTIALIAS, boards: gray }
    }).then(function (data) {
      ignoreSelUntil = Date.now() + 1200;
      var total = (data && data.count) || (cmyk.length + gray.length + pickedLayers.length);
      var carryText = carryLayers.length ? ("，常驻图层 " + carryLayers.length + " 层") : "";
      setStatus("export-status", "已导出 " + total + " 个文件" + carryText + "。", "ok");
    }).catch(function (e) {
      setStatus("export-status", e.message, "err");
    }).then(function () {
      exportBusy = false;
      if ($("ex-refresh")) $("ex-refresh").disabled = false;
      if ($("ex-tab-boards")) $("ex-tab-boards").disabled = false;
      if ($("ex-tab-layers")) $("ex-tab-layers").disabled = false;
      button.disabled = !doc;
    });
  });

  syncMarkLocks();
  syncExportSummary();
  window.YunLiPages.enter(YunLiUI.route());
})();
