// 单一功能目录：首页、搜索与导航共用。新增功能无需修改顶栏布局。
(function () {
  "use strict";
  var base = new URL("../", document.currentScript.src);
  var paths = {
    home:'<path d="m3 10 9-7 9 7v10H3Z"/><path d="M9 20v-7h6v7"/>',
    marks:'<path d="M4 8V4h4m8 0h4v4m0 8v4h-4M8 20H4v-4M12 8v8m-4-4h8"/>',
    export:'<path d="M12 3v12m-4-4 4 4 4-4M4 15v5h16v-5"/>',
    impose:'<rect x="4" y="3" width="6" height="7" rx="1"/><rect x="14" y="3" width="6" height="7" rx="1"/><rect x="4" y="14" width="6" height="7" rx="1"/><rect x="14" y="14" width="6" height="7" rx="1"/>',
    fonts:'<path d="M4 20 10 4h4l6 16M7 13h10"/>',
    pdf:'<path d="M7 3h7l5 5v13H7Z"/><path d="M14 3v5h5M9 17c1-2 5-2 6 0"/>',
    split:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18M3 12h18"/>',
    batchmask:'<rect x="3" y="3" width="11" height="11" rx="2"/><rect x="10" y="10" width="11" height="11" rx="2" stroke-dasharray="2.5 2"/>',
    spotselect:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2"/>',
    check:'<path d="M9 12l2 2 4-4M12 3 3 7v5c0 5 9 9 9 9s9-4 9-9V7Z"/>',
    barcode:'<path d="M3 5v14m4-14v14m3-14v14m4-14v14m3-14v14m4-14v14"/>',
    arrow:'<path d="m9 5 7 7-7 7"/>',
    menu:'<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>',
    close:'<path d="m6 6 12 12M6 18 18 6"/>',
    image:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1"/><path d="m3 16 5-5 4 4 4-5 5 6"/>',
    refresh:'<path d="M20 8a8 8 0 1 0 0 8M20 3v5h-5"/>',
    pin:'<g transform="rotate(38 12 12)"><path d="M12 15v6"/><path d="M8 3h8l-1.5 2v5.5L17 13v2H7v-2l2.5-2.5V5L8 3Z"/></g>',
    moon:'<path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z"/>',
    sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>'
  };
  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function icon(name) {
    var holder = el("span");
    holder.innerHTML = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (paths[name] || paths.marks) + '</svg>';
    return holder.firstChild;
  }
  var data = { groups:[
    { id:"prepress", title:"印前制作", items:[
      { id:"marks", title:"印刷标记", desc:"角线、马克点、分色与文档信息", view:"marks" },
      { id:"export", title:"文件导出", desc:"按画板或图层导出四色、工艺 TIFF、PSD、JPG，可指定常驻图层", view:"export" },
      { id:"impose", title:"自动拼版", desc:"按刀线格位顺序自动拼版，支持横向、纵向、蛇形与直接移动", view:"impose" },
      { id:"check", title:"印前检查", desc:"上机前检查稿件", disabled:true },
      { id:"pdf", title:"PDF 转曲", desc:"用预览数据去掉缺字体和缺图片", view:"pdf" }
    ] },
    { id:"design", title:"设计处理", items:[
      { id:"fonts", title:"字体与文字", desc:"转曲恢复、文字提取与合并拆分", view:"fonts" },
      { id:"split", title:"图片分切", desc:"按矩形刀线无损分割嵌入位图", view:"split" },
      { id:"batchmask", title:"批量蒙版", desc:"按刀线、画板或对象建立剪切蒙版，支持矩形、正圆、椭圆、边距与刀线居中对齐", view:"batchmask" },
      { id:"spotselect", title:"专色选择", desc:"按专色百分比选择等于、大于或小于的对象", view:"spotselect" },
      { id:"barcode", title:"条码生成", desc:"60种条形码批量生成、附加文字，支持直接落位 AI 画板与导出 PSD/AI/PDF/SVG/PNG/JPG/XLSX", view:"barcode" }
    ] }
  ] };
  var home = { id:"home", title:"工作台", desc:"浏览所有工具" };
  function allItems() {
    return data.groups.reduce(function (out, group) { return out.concat(group.items); }, [home]);
  }
  function href(item) {
    var url = new URL(item.href || ("index.html#" + (item.view || item.id)), base);
    if (url.origin === location.origin && url.pathname === location.pathname) url.search = location.search;
    return url.href;
  }
  function route() {
    var external = allItems().find(function (item) { return item.href && new URL(href(item)).pathname === location.pathname; });
    if (external) return external.id;
    var found = allItems().find(function (item) { return !item.disabled && item.view === location.hash.slice(1); });
    return found && document.getElementById("view-" + found.id) ? found.id : "home";
  }
  function toolEntry(item) {
    var entry = el(item.disabled ? "div" : "a", "tool-entry" + (item.disabled ? " unavailable" : ""));
    entry.title = item.desc;
    entry.setAttribute("data-feature", item.id);
    if (!item.disabled) entry.href = href(item);
    var symbol = el("span", "tool-icon");
    symbol.appendChild(icon(item.id));
    entry.appendChild(symbol);
    var copy = el("span", "tool-copy");
    copy.appendChild(el("strong", "", item.title));
    entry.appendChild(copy);
    if (item.disabled) entry.appendChild(el("span", "badge", "待开放"));
    else entry.appendChild(icon("arrow"));
    return entry;
  }
  function renderSelection() {
    var current = route();
    document.querySelectorAll("[data-feature]").forEach(function (node) {
      if (node.getAttribute("data-feature") === current) node.setAttribute("aria-current", "page");
      else node.removeAttribute("aria-current");
    });
    var item = allItems().find(function (entry) { return entry.id === current; });
    document.getElementById("current-feature").textContent = item.title;
  }
  function mountCatalog(host, label, directory) {
    host.replaceChildren();
    host.classList.add("catalog");
    var search = el("input", "catalog-search");
    search.type = "search";
    search.placeholder = "搜索工具…";
    search.setAttribute("aria-label", label);
    if (directory) search.autofocus = true;
    host.appendChild(search);
    var groups = el("div", "catalog-groups");
    host.appendChild(groups);
    var empty = el("p", "empty-state", "没有找到工具，请换个关键词。");
    empty.setAttribute("role", "status");
    empty.hidden = true;
    host.appendChild(empty);
    function paint() {
      var query = search.value.trim().toLocaleLowerCase();
      groups.replaceChildren();
      var count = 0;
      var source = directory ? [{ title:"", items:[home] }].concat(data.groups) : data.groups;
      source.forEach(function (group) {
        var matches = group.items.filter(function (item) {
          return (directory || !item.disabled) && (group.title + " " + item.title + " " + item.desc).toLocaleLowerCase().indexOf(query) !== -1;
        });
        if (!matches.length) return;
        count += matches.length;
        var section = el("section", "home-group");
        if (group.title) section.appendChild(el("h2", "", group.title));
        var list = el("div", "tool-list");
        matches.forEach(function (item) { list.appendChild(toolEntry(item)); });
        section.appendChild(list);
        groups.appendChild(section);
      });
      empty.hidden = count !== 0;
      renderSelection();
    }
    search.addEventListener("input", paint);
    paint();
  }
  window.YunLiNavData = data;
  window.YunLiUI = { icon:icon, href:href, route:route, mountCatalog:mountCatalog };

  var header = el("header", "app-header");
  var bar = el("div", "app-brand");
  var brand = el("a", "brand-name", "YunLi");
  brand.href = href(home);
  brand.setAttribute("aria-label", "返回工作台");
  bar.appendChild(brand);
  var current = el("span", "current-feature");
  current.id = "current-feature";
  bar.appendChild(current);
  var theme = el("button", "icon-button theme-button");
  theme.type = "button";
  function paintTheme() {
    var dark = document.documentElement.getAttribute("data-theme") === "dark";
    theme.replaceChildren(icon(dark ? "sun" : "moon"));
    theme.setAttribute("aria-label", dark ? "切换到浅色主题" : "切换到深色主题");
    theme.title = theme.getAttribute("aria-label");
  }
  theme.addEventListener("click", function () {
    var next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem("yunli-theme", next); } catch (error) { console.warn("无法保存主题偏好", error); }
    paintTheme();
  });
  paintTheme();
  bar.appendChild(theme);
  header.appendChild(bar);
  document.body.insertBefore(header, document.body.firstChild);

  window.YunLiRenderNav = renderSelection;
  window.addEventListener("hashchange", renderSelection);
  renderSelection();
})();
