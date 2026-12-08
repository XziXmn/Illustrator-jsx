// 条码页专项界面核对：多视口 + 浅深主题 + 真实 bwip-js 出图。
// 用法: node tools/uitest/barcode-ui-check.cjs [outDir]
"use strict";

const path = require("path");
const fs = require("fs");
const { chromium } = require(process.env.APPDATA + "/npm/node_modules/playwright");

const BASE = "http://127.0.0.1:8736/index.html#barcode";
const OUT = process.argv[2] || path.resolve(__dirname, "shots", "barcode");

const cases = [
  { name: "272x400-light", width: 272, height: 400, theme: "light" },
  { name: "348x648-light", width: 348, height: 648, theme: "light" },
  { name: "348x648-dark", width: 348, height: 648, theme: "dark" },
  { name: "640x520-light", width: 640, height: 520, theme: "light" },
  { name: "1280x800-dark", width: 1280, height: 800, theme: "dark" }
];

const TABS = ["data", "style", "extra", "export"];

let problems = 0;
function fail(msg) { problems++; console.log("  FAIL  " + msg); }
function ok(msg) { console.log("  ok    " + msg); }

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();

  for (const c of cases) {
    console.log("\n[" + c.name + "]");
    const page = await browser.newPage({ viewport: { width: c.width, height: c.height } });
    const errors = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    page.on("pageerror", (e) => errors.push("pageerror: " + e.message));

    await page.goto(BASE, { waitUntil: "load" });
    // 设置主题（nav.js 侧通常用 data-theme 或 class；两种都试）
    await page.evaluate((theme) => {
      document.documentElement.setAttribute("data-theme", theme);
      if (theme === "dark") document.documentElement.classList.add("dark");
      else document.documentElement.classList.remove("dark");
    }, c.theme);
    await page.waitForTimeout(600);

    // 无横向溢出
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth
    }));
    if (overflow.scrollWidth > overflow.clientWidth + 1) {
      fail("横向溢出 " + overflow.scrollWidth + " > " + overflow.clientWidth);
    } else ok("无横向溢出 (" + overflow.scrollWidth + "/" + overflow.clientWidth + ")");

    // 预览真实出图
    const svgInfo = await page.evaluate(() => {
      const wrap = document.getElementById("bc-svg-wrap");
      if (!wrap) return { ok: false, reason: "no wrap" };
      const svg = wrap.querySelector("svg");
      if (!svg) return { ok: false, reason: "no svg", html: wrap.innerHTML.slice(0, 200) };
      return {
        ok: true,
        rects: svg.querySelectorAll("rect").length,
        paths: svg.querySelectorAll("path").length,
        texts: svg.querySelectorAll("text").length,
        viewBox: svg.getAttribute("viewBox")
      };
    });
    if (!svgInfo.ok) fail("预览无 SVG：" + svgInfo.reason + " " + (svgInfo.html || ""));
    else if (svgInfo.rects + svgInfo.paths === 0) fail("预览 SVG 无图元");
    else ok("预览出图 rect=" + svgInfo.rects + " path=" + svgInfo.paths + " text=" + svgInfo.texts + " viewBox=" + svgInfo.viewBox);

    // 四个页签逐个切换
    for (const tab of TABS) {
      const btn = await page.$("#bc-tab-" + tab);
      if (!btn) { fail("缺少页签 #bc-tab-" + tab); continue; }
      await btn.click();
      await page.waitForTimeout(180);
      const state = await page.evaluate((t) => {
        const panel = document.getElementById("bc-panel-" + t);
        const ov = { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth };
        const main = document.getElementById("view-barcode");
        const rect = main ? main.getBoundingClientRect() : null;
        // 页签内所有可见控件是否越界
        const bad = [];
        if (panel) {
          const pr = panel.getBoundingClientRect();
          const nodes = panel.querySelectorAll("input,select,button,textarea");
          for (const n of nodes) {
            const r = n.getBoundingClientRect();
            if (r.width === 0 && r.height === 0) continue;
            if (r.right > pr.right + 1.5 || r.left < pr.left - 1.5) {
              bad.push((n.id || n.className || n.tagName) + " [" + Math.round(r.left) + "," + Math.round(r.right) + "] vs [" + Math.round(pr.left) + "," + Math.round(pr.right) + "]");
            }
          }
        }
        return { panelVisible: panel ? !panel.hidden : false, ov: ov, bad: bad, mainWidth: rect ? Math.round(rect.width) : null };
      }, tab);
      if (!state.panelVisible) fail("页签 " + tab + " 面板不可见");
      if (state.ov.sw > state.ov.cw + 1) fail("页签 " + tab + " 横向溢出 " + state.ov.sw + " > " + state.ov.cw);
      if (state.bad.length) fail("页签 " + tab + " 控件越界: " + state.bad.slice(0, 3).join(" | "));
      if (state.panelVisible && state.ov.sw <= state.ov.cw + 1 && state.bad.length === 0) {
        ok("页签 " + tab + " 布局正常");
      }
      await page.screenshot({ path: path.join(OUT, c.name + "-" + tab + ".png"), fullPage: false });
    }

    // 码制切换：数据长度不合规时会显示「填入示例」，点它取合法样例后重绘
    await page.click("#bc-tab-data");
    for (const sym of ["CODE128A", "EAN13", "ITF14"]) {
      const switched = await page.evaluate((key) => {
        const sel = document.getElementById("bc-symbology");
        if (!sel) return false;
        sel.value = key;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
        return sel.value === key;
      }, sym);
      if (!switched) { fail("无法选择码制 " + sym); continue; }
      await page.waitForTimeout(320);

      // 现有内容可能不符码制要求；此时面板会亮出「填入示例」
      const needSample = await page.evaluate(() => {
        const btn = document.getElementById("bc-fill-sample");
        return !!btn && !btn.hidden;
      });
      if (needSample) {
        await page.click("#bc-fill-sample");
        await page.waitForTimeout(360);
      }

      const res = await page.evaluate(() => {
        const wrap = document.getElementById("bc-svg-wrap");
        const svg = wrap && wrap.querySelector("svg");
        const badge = document.getElementById("bc-valid-badge");
        const status = document.getElementById("bc-status");
        return {
          rects: svg ? svg.querySelectorAll("rect").length : 0,
          paths: svg ? svg.querySelectorAll("path").length : 0,
          badge: badge ? badge.textContent : "",
          status: status ? status.textContent : "",
          usedSample: false
        };
      });
      res.usedSample = needSample;
      const shapes = res.rects + res.paths;
      if (shapes === 0) {
        fail(sym + " 切换后无图元（含示例）; 状态：" + res.status);
      } else if (sym === "ITF14" && res.paths < 1) {
        fail("ITF14 应有镂空路径，实际 path=" + res.paths);
      } else {
        ok(sym + " 切换正常 rect=" + res.rects + " path=" + res.paths +
          " badge=" + res.badge + (res.usedSample ? "（已用示例数据）" : ""));
      }
    }

    const sampleBtn = await page.$("#bc-fill-sample");
    if (sampleBtn) {
      const visible = await page.evaluate(() => !document.getElementById("bc-fill-sample").hidden);
      if (visible) {
        await sampleBtn.click();
        await page.waitForTimeout(260);
        const after = await page.evaluate(() => ({
          content: document.getElementById("bc-content").value,
          rects: (document.querySelector("#bc-svg-wrap svg") || { querySelectorAll: () => [] }).querySelectorAll("rect").length
        }));
        if (!after.content) fail("填入示例后内容为空");
        else ok("填入示例生效：" + after.content.split("\n")[0].slice(0, 24));
      } else ok("填入示例按当前码制隐藏（无需测试）");
    }

    // 输出页：先切到「导出文件」，再开自定义尺寸，检查 fit / 模板 / 变量按钮
    await page.click("#bc-tab-export");
    await page.waitForTimeout(220);
    const destOk = await page.evaluate(() => {
      const group = document.getElementById("bc-dest");
      if (!group) return { ok: false, reason: "no bc-dest" };
      const btn = group.querySelector('button[data-value="file"]');
      if (!btn) return { ok: false, reason: "no file button" };
      btn.click();
      return { ok: true };
    });
    await page.waitForTimeout(260);
    if (!destOk.ok) { fail("无法切到导出文件：" + destOk.reason); }
    const fileBoxVisible = await page.evaluate(() => {
      const box = document.getElementById("bc-dest-file");
      return !!box && !box.hidden && box.getBoundingClientRect().height > 0;
    });
    if (!fileBoxVisible) fail("导出文件面板不可见");
    else ok("已切到导出文件面板");

    const sizeModeApplied = await page.evaluate(() => {
      const sel = document.getElementById("bc-exp-size-mode");
      if (!sel) return { ok: false, reason: "no size mode" };
      sel.value = "custom";
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      const row = document.getElementById("bc-exp-fit-row");
      return { ok: true, value: sel.value, rowHidden: row ? row.hidden : null };
    });
    await page.waitForTimeout(260);
    const customState = await page.evaluate(() => {
      const panel = document.getElementById("bc-panel-export");
      const fitRow = document.getElementById("bc-exp-fit-row");
      const fitTrigger = document.querySelector('.yl-select[data-for="bc-exp-fit"]');
      const presetTrigger = document.querySelector('.yl-select[data-for="bc-exp-tpl-preset"]');
      const nameRow = document.querySelector(".bc-tpl-name-row");
      const varBtns = document.querySelectorAll(".bc-tpl-vars button");
      const bad = [];
      if (panel) {
        const pr = panel.getBoundingClientRect();
        for (const n of panel.querySelectorAll("input,select,button,.yl-select")) {
          const r = n.getBoundingClientRect();
          if (r.width === 0 && r.height === 0) continue;
          if (r.right > pr.right + 1.5 || r.left < pr.left - 1.5) {
            bad.push((n.id || n.className || n.tagName) + " [" + Math.round(r.left) + "," + Math.round(r.right) + "] vs [" + Math.round(pr.left) + "," + Math.round(pr.right) + "]");
          }
        }
      }
      return {
        fitRowHidden: fitRow ? fitRow.hidden : null,
        fitTriggerVisible: fitTrigger ? fitTrigger.getBoundingClientRect().height > 0 : false,
        presetTriggerVisible: presetTrigger ? presetTrigger.getBoundingClientRect().height > 0 : false,
        nameRowWidth: nameRow ? Math.round(nameRow.getBoundingClientRect().width) : 0,
        varCount: varBtns.length,
        bad: bad
      };
    });
    if (!sizeModeApplied.ok) fail("无法切到自定义尺寸：" + sizeModeApplied.reason);
    else if (customState.fitRowHidden !== false) fail("自定义尺寸下 #bc-exp-fit-row 仍隐藏");
    else if (!customState.fitTriggerVisible) fail("自定义尺寸下 fit 自定义下拉不可见");
    else if (!customState.presetTriggerVisible) fail("文件名模板预设下拉不可见");
    else if (customState.varCount === 0) fail("文件名模板变量按钮缺失");
    else if (customState.bad.length) fail("自定义尺寸下越界：" + customState.bad.slice(0, 3).join(" | "));
    else {
      ok("导出文件+自定义尺寸正常：模板行宽=" + customState.nameRowWidth +
        " 变量按钮=" + customState.varCount + " fit/preset 下拉均可见");
    }

    await page.screenshot({ path: path.join(OUT, c.name + "-export-custom.png") });

    // 自定义尺寸后滚到底截图
    await page.evaluate(() => {
      const main = document.querySelector("#view-barcode .page-scroll, #view-barcode");
      if (main) main.scrollTop = main.scrollHeight;
    });
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(OUT, c.name + "-export-bottom.png") });

    if (errors.length) fail("控制台错误：" + errors.slice(0, 3).join(" | "));
    else ok("无 console/pageerror");

    await page.close();
  }

  await browser.close();
  console.log("\n=== 结果 ===");
  console.log(problems === 0 ? "全部通过" : "问题数: " + problems);
  console.log("截图目录: " + OUT);
  process.exit(problems === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
