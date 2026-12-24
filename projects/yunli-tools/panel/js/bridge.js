// YunLi工具箱：连接状态写在顶栏，不再占用主界面。
(function () {
  "use strict";
  var statusEl = document.getElementById("bridge-status");
  var versionEl = document.getElementById("version");
  var badgeEl = document.getElementById("mode-badge");

  function send(obj) {
    if (window.chrome && window.chrome.webview) {
      window.chrome.webview.postMessage(JSON.stringify(obj));
      return true;
    }
    return false;
  }

  function show(ok, text) {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.className = "conn" + (ok ? " ok" : " err");
  }

  window.yunli = window.yunli || {};
  window.yunli.send = send;

  function boot() {
    if (!send({ action: "hello" })) {
      show(false, "未连接");
    }
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }

  if (window.chrome && window.chrome.webview && window.chrome.webview.addEventListener) {
    window.chrome.webview.addEventListener("message", function (ev) {
      var data;
      try { data = JSON.parse(ev.data); } catch (e) { return; }
      if (data && data.action === "hello") {
        var ver = data.version ? ("v" + data.version) : "";
        if (versionEl && ver) versionEl.textContent = ver;
        window.YunLiVersion = data.version || "";
        var labels = document.querySelectorAll("[data-yunli-version]");
        for (var i = 0; i < labels.length; i++) if (ver) labels[i].textContent = ver;
        if (data.standalone && badgeEl) badgeEl.hidden = false;
        show(true, "已连接");
      }
    });
  }
})();
