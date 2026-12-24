// 字体输入联想:按「族名 + 内部名」实时过滤。
// 使用单一共享弹层与单一全局 scroll 监听，避免重绘校对行时泄漏 DOM/监听。
(function () {
  "use strict";
  var pop = null;
  var activeInput = null;
  var current = -1;
  var hits = [];
  var blurTimer = null;

  function loadFonts() {
    var list = document.getElementById("fontList");
    if (!list) return [];
    var out = [];
    for (var i = 0; i < list.options.length; i++) {
      var o = list.options[i];
      out.push({ name: o.value, label: o.textContent || o.value });
    }
    return out;
  }

  function ensurePop() {
    if (pop) return pop;
    pop = document.createElement("div");
    pop.className = "suggest font-suggest";
    pop.style.display = "none";
    document.body.appendChild(pop);
    document.addEventListener("scroll", function (e) {
      if (pop && pop.style.display === "block" && !pop.contains(e.target)) close();
    }, true);
    return pop;
  }

  function close() {
    if (blurTimer) { clearTimeout(blurTimer); blurTimer = null; }
    if (pop) pop.style.display = "none";
    current = -1;
    activeInput = null;
  }

  function paint() {
    if (!pop) return;
    var items = pop.querySelectorAll(".suggest-item");
    for (var i = 0; i < items.length; i++) items[i].className = "suggest-item" + (i === current ? " on" : "");
    if (items[current]) items[current].scrollIntoView({ block: "nearest" });
  }

  function pick(i) {
    if (!activeInput || !hits[i]) return;
    var target = activeInput;
    target.value = hits[i].name;
    close();
    target.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function render(input) {
    var fonts = loadFonts();
    var kw = (input.value || "").replace(/^\s+|\s+$/g, "").toLowerCase();
    hits = [];
    if (kw) {
      for (var i = 0; i < fonts.length && hits.length < 20; i++) {
        var f = fonts[i];
        if ((f.name + " " + f.label).toLowerCase().indexOf(kw) >= 0) hits.push(f);
      }
    }
    if (!hits.length) { close(); return; }
    var el = ensurePop();
    activeInput = input;
    el.innerHTML = "";
    for (var j = 0; j < hits.length; j++) {
      (function (idx) {
        var item = document.createElement("div");
        item.className = "suggest-item" + (idx === current ? " on" : "");
        item.textContent = hits[idx].label;
        item.addEventListener("mousedown", function (e) {
          e.preventDefault();
          e.stopPropagation();
          pick(idx);
        });
        el.appendChild(item);
      })(j);
    }
    var r = input.getBoundingClientRect();
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var popW = Math.max(r.width, 200);
    var left = Math.min(Math.max(8, r.left), Math.max(8, vw - popW - 8));
    el.style.left = left + "px";
    el.style.top = (r.bottom + 2) + "px";
    el.style.width = popW + "px";
    el.style.display = "block";
    var popH = el.offsetHeight;
    if (vh - (r.bottom + 2) - 8 < popH && r.top - 2 - 8 > popH) {
      el.style.top = Math.max(8, r.top - 2 - popH) + "px";
    }
  }

  function attach(input) {
    if (input.getAttribute("data-suggest")) return;
    input.setAttribute("data-suggest", "1");
    input.removeAttribute("list");   // 关掉原生下拉,避免和联想层叠在一起
    input.addEventListener("input", function () { current = -1; render(input); });
    input.addEventListener("focus", function () {
      if (blurTimer) { clearTimeout(blurTimer); blurTimer = null; }
      render(input);
    });
    input.addEventListener("blur", function () {
      if (blurTimer) clearTimeout(blurTimer);
      blurTimer = setTimeout(close, 180);
    });
    // 捕获阶段拦截方向键/回车,避免面板把回车直接当「统一」提交
    input.addEventListener("keydown", function (e) {
      if (!pop || pop.style.display !== "block" || activeInput !== input) return;
      var items = pop.querySelectorAll(".suggest-item");
      if (!items.length) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopImmediatePropagation();
        current = Math.min(current + 1, items.length - 1);
        paint();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopImmediatePropagation();
        current = Math.max(current - 1, 0);
        paint();
      } else if (e.key === "Enter" && current >= 0) {
        e.preventDefault();
        e.stopImmediatePropagation();
        pick(current);
      } else if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
    }, true);
  }

  function scan() {
    var root = document.getElementById("view-fonts") || document;
    var inputs = root.querySelectorAll('input[list="fontList"]');
    for (var i = 0; i < inputs.length; i++) attach(inputs[i]);
  }
  scan();
  var observeTarget = document.getElementById("view-fonts") || document.body || document.documentElement;
  new MutationObserver(scan).observe(observeTarget, { childList: true, subtree: true });
})();
