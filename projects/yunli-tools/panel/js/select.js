// 统一轻量自定义下拉组件：保留原生 <select> 作为状态源，替换为符合浅/深主题的圆角弹层。
(function () {
  "use strict";
  var activeWrap = null;
  var menuEl = null;
  var activeIdx = -1;
  var nativeValueDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");
  var nativeIndexDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "selectedIndex");

  function ensureMenu() {
    if (menuEl) return menuEl;
    menuEl = document.createElement("div");
    menuEl.className = "yl-select-menu";
    menuEl.setAttribute("role", "listbox");
    menuEl.hidden = true;
    document.body.appendChild(menuEl);
    return menuEl;
  }

  function closeMenu(restoreFocus) {
    if (!activeWrap) return;
    var prev = activeWrap;
    prev.classList.remove("is-open");
    prev._btn.setAttribute("aria-expanded", "false");
    ensureMenu().hidden = true;
    activeWrap = null;
    activeIdx = -1;
    if (restoreFocus) prev._select.focus();
  }

  function syncLabel(select) {
    var wrap = select._ylWrap;
    if (!wrap) return;
    var opt = select.options[select.selectedIndex];
    wrap._label.textContent = opt ? opt.textContent : "";
    wrap.classList.toggle("is-disabled", !!select.disabled);
    wrap._btn.setAttribute("aria-disabled", select.disabled ? "true" : "false");
    wrap.hidden = !!select.hidden;
    if ((select.disabled || select.hidden) && activeWrap === wrap) closeMenu(false);
  }

  function paintActive() {
    var menu = ensureMenu();
    var items = menu.querySelectorAll(".yl-select-opt");
    for (var i = 0; i < items.length; i++) {
      items[i].classList.toggle("is-active", i === activeIdx);
    }
    if (activeIdx >= 0 && items[activeIdx]) items[activeIdx].scrollIntoView({ block: "nearest" });
  }

  function commitOption(select, opt) {
    if (!opt || opt.disabled) return;
    var oldIdx = select.selectedIndex;
    var targetIdx = -1;
    for (var i = 0; i < select.options.length; i++) {
      if (select.options[i] === opt) { targetIdx = i; break; }
    }
    var changed = targetIdx >= 0 ? (oldIdx !== targetIdx) : (select.value !== opt.value);
    if (targetIdx >= 0) {
      if (nativeIndexDesc && nativeIndexDesc.set) nativeIndexDesc.set.call(select, targetIdx);
      else opt.selected = true;
    } else if (nativeValueDesc && nativeValueDesc.set) {
      nativeValueDesc.set.call(select, opt.value);
    } else {
      select.value = opt.value;
    }
    syncLabel(select);
    closeMenu(true);
    if (changed) select.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function appendOption(container, opt, select) {
    var item = document.createElement("button");
    item.type = "button";
    item.className = "yl-select-opt";
    item.setAttribute("role", "option");
    var selected = opt.selected;
    item.setAttribute("aria-selected", selected ? "true" : "false");
    if (opt.disabled) item.disabled = true;
    var text = document.createElement("span");
    text.className = "yl-select-opt-text";
    text.textContent = opt.textContent;
    item.appendChild(text);
    item.addEventListener("click", function (ev) {
      ev.stopPropagation();
      if (opt.disabled) return;
      commitOption(select, opt);
    });
    container.appendChild(item);
  }

  function positionMenu(wrap) {
    var menu = ensureMenu();
    var rect = wrap.getBoundingClientRect();
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var gap = 4;
    var minW = Math.max(rect.width, 96);
    menu.style.minWidth = minW + "px";
    menu.style.maxWidth = Math.max(minW, vw - 16) + "px";
    var spaceBelow = vh - rect.bottom - gap - 8;
    var spaceAbove = rect.top - gap - 8;
    var placeUp = spaceBelow < 140 && spaceAbove > spaceBelow;
    var maxH = Math.max(96, Math.min(240, placeUp ? spaceAbove : spaceBelow));
    menu.style.maxHeight = maxH + "px";
    menu.hidden = false;
    var mw = menu.offsetWidth;
    var mh = menu.offsetHeight;
    var left = Math.min(Math.max(8, rect.left), Math.max(8, vw - mw - 8));
    var top = placeUp ? Math.max(8, rect.top - mh - gap) : Math.min(vh - mh - 8, rect.bottom + gap);
    menu.style.left = left + "px";
    menu.style.top = top + "px";
  }

  function findEnabledIndex(select, from, step) {
    var opts = select.options;
    for (var i = from + step; i >= 0 && i < opts.length; i += step) {
      if (!opts[i].disabled) return i;
    }
    return -1;
  }

  function moveActive(select, step) {
    var opts = select.options;
    if (!opts.length) return;
    var cur = activeIdx;
    if (cur < 0 || cur >= opts.length) {
      cur = select.selectedIndex >= 0 ? select.selectedIndex : (step > 0 ? -1 : opts.length);
    }
    var next = findEnabledIndex(select, cur, step);
    if (next >= 0) activeIdx = next;
    else if (cur >= 0 && cur < opts.length) activeIdx = cur;
    paintActive();
  }

  function moveActiveEdge(select, toEnd) {
    var opts = select.options;
    if (!opts.length) return;
    if (toEnd) {
      for (var i = opts.length - 1; i >= 0; i--) {
        if (!opts[i].disabled) { activeIdx = i; break; }
      }
    } else {
      for (var j = 0; j < opts.length; j++) {
        if (!opts[j].disabled) { activeIdx = j; break; }
      }
    }
    paintActive();
  }

  function openMenu(wrap, preferredDir) {
    var select = wrap._select;
    if (select.disabled || select.hidden) return;
    if (activeWrap === wrap) {
      if (preferredDir) moveActive(select, preferredDir);
      else closeMenu(false);
      return;
    }
    if (activeWrap) closeMenu(false);
    var menu = ensureMenu();
    menu.textContent = "";
    var children = select.children;
    for (var i = 0; i < children.length; i++) {
      var node = children[i];
      if (node.tagName === "OPTGROUP") {
        var grp = document.createElement("div");
        grp.className = "yl-select-group";
        grp.textContent = node.label || "";
        menu.appendChild(grp);
        var opts = node.children;
        for (var j = 0; j < opts.length; j++) {
          if (opts[j].tagName === "OPTION") appendOption(menu, opts[j], select);
        }
      } else if (node.tagName === "OPTION") {
        appendOption(menu, node, select);
      }
    }
    activeWrap = wrap;
    wrap.classList.add("is-open");
    wrap._btn.setAttribute("aria-expanded", "true");
    var sel = select.selectedIndex;
    if (sel < 0) sel = 0;
    activeIdx = sel < select.options.length ? sel : -1;
    positionMenu(wrap);
    if (preferredDir) moveActive(select, preferredDir);
    else paintActive();
  }

  function enhanceSelect(select) {
    if (!select || select._ylWrap || !select.parentNode) return;
    if (select.multiple || Number(select.size) > 1) return;

    var wrap = document.createElement("span");
    wrap.className = "yl-select";
    if (select.id) wrap.setAttribute("data-for", select.id);

    var btn = document.createElement("span");
    btn.className = "yl-select-btn";
    btn.setAttribute("aria-hidden", "true");
    btn.setAttribute("aria-expanded", "false");

    var label = document.createElement("span");
    label.className = "yl-select-value";
    var arrow = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    arrow.setAttribute("class", "yl-select-arrow");
    arrow.setAttribute("viewBox", "0 0 12 12");
    arrow.innerHTML = '<path d="m3 4.5 3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>';

    btn.appendChild(label);
    btn.appendChild(arrow);

    select.parentNode.insertBefore(wrap, select);
    wrap.appendChild(select);
    wrap.appendChild(btn);

    wrap._select = select;
    wrap._btn = btn;
    wrap._label = label;
    select._ylWrap = wrap;
    select.classList.add("yl-native-select");

    // 拦截用户鼠标和触控打开原生系统菜单，改用统一弹层
    select.addEventListener("mousedown", function (ev) {
      if (ev.button !== 0 || select.disabled) return;
      ev.preventDefault();
      select.focus();
      openMenu(wrap);
    });
    select.addEventListener("pointerdown", function (ev) {
      if (ev.pointerType === "mouse" || select.disabled) return;
      ev.preventDefault();
      select.focus();
      openMenu(wrap);
    });
    select.addEventListener("keydown", function (ev) {
      if (select.disabled) return;
      if (activeWrap === wrap) {
        if (ev.key === "ArrowDown") {
          ev.preventDefault(); ev.stopPropagation(); moveActive(select, 1);
        } else if (ev.key === "ArrowUp") {
          ev.preventDefault(); ev.stopPropagation(); moveActive(select, -1);
        } else if (ev.key === "Home") {
          ev.preventDefault(); ev.stopPropagation(); moveActiveEdge(select, false);
        } else if (ev.key === "End") {
          ev.preventDefault(); ev.stopPropagation(); moveActiveEdge(select, true);
        } else if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault(); ev.stopPropagation();
          if (activeIdx >= 0 && select.options[activeIdx]) commitOption(select, select.options[activeIdx]);
        } else if (ev.key === "Escape") {
          ev.preventDefault(); ev.stopPropagation(); closeMenu(true);
        } else if (ev.key === "Tab") {
          closeMenu(false);
        }
        return;
      }
      if (ev.key === " " || ev.key === "Enter") {
        ev.preventDefault();
        openMenu(wrap);
      } else if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
        ev.preventDefault();
        openMenu(wrap, ev.key === "ArrowDown" ? 1 : -1);
      } else if (ev.key === "Escape") {
        closeMenu(false);
      }
    });
    select.addEventListener("change", function () { syncLabel(select); });

    // 监听动态填充 option、禁用/隐藏状态切换
    var selfObs = new MutationObserver(function (records) {
      syncLabel(select);
      if (activeWrap === wrap) {
        var listChanged = false;
        for (var k = 0; k < records.length; k++) {
          if (records[k].type === "childList") { listChanged = true; break; }
        }
        if (listChanged) closeMenu(false);
      }
    });
    selfObs.observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "hidden"] });
    syncLabel(select);
  }

  // 同步 JS 直接修改 select.value / selectedIndex 时的展示文本
  if (nativeValueDesc && nativeValueDesc.configurable) {
    Object.defineProperty(HTMLSelectElement.prototype, "value", {
      configurable: true,
      enumerable: nativeValueDesc.enumerable,
      get: function () { return nativeValueDesc.get.call(this); },
      set: function (v) {
        nativeValueDesc.set.call(this, v);
        if (this._ylWrap) syncLabel(this);
      }
    });
  }
  if (nativeIndexDesc && nativeIndexDesc.configurable) {
    Object.defineProperty(HTMLSelectElement.prototype, "selectedIndex", {
      configurable: true,
      enumerable: nativeIndexDesc.enumerable,
      get: function () { return nativeIndexDesc.get.call(this); },
      set: function (v) {
        nativeIndexDesc.set.call(this, v);
        if (this._ylWrap) syncLabel(this);
      }
    });
  }

  function scan(root) {
    if (!root || !root.querySelectorAll) return;
    if (root.tagName === "SELECT") enhanceSelect(root);
    var list = root.querySelectorAll("select");
    for (var i = 0; i < list.length; i++) enhanceSelect(list[i]);
  }

  document.addEventListener("mousedown", function (ev) {
    if (!activeWrap) return;
    if (activeWrap.contains(ev.target)) return;
    if (menuEl && menuEl.contains(ev.target)) return;
    closeMenu(false);
  });
  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape" && activeWrap) closeMenu(true);
  });
  window.addEventListener("resize", function () { if (activeWrap) closeMenu(false); });
  window.addEventListener("scroll", function (ev) {
    if (activeWrap && (!menuEl || !menuEl.contains(ev.target))) closeMenu(false);
  }, true);
  window.addEventListener("hashchange", function () { if (activeWrap) closeMenu(false); });
  window.addEventListener("blur", function () { if (activeWrap) closeMenu(false); });

  var domObs = new MutationObserver(function (records) {
    if (activeWrap) {
      var sel = activeWrap._select;
      if (!sel.isConnected || (sel.closest && sel.closest("[hidden]"))) closeMenu(false);
    }
    for (var i = 0; i < records.length; i++) {
      var added = records[i].addedNodes;
      for (var j = 0; j < added.length; j++) {
        if (added[j].nodeType === 1) scan(added[j]);
      }
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      scan(document.body);
      domObs.observe(document.body, { childList: true, subtree: true });
    });
  } else {
    scan(document.body);
    domObs.observe(document.body, { childList: true, subtree: true });
  }
})();
