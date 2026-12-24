// 构建后执行：node tools/uitest/design-audit.cjs。默认使用模拟桥，不操作 Illustrator。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(path.join(process.env.APPDATA, "npm/node_modules/playwright"));
const root = path.resolve(__dirname, "../../dist/payload/assets/web");
const shots = path.join(__dirname, "shots");
const mock = fs.readFileSync(path.join(__dirname, "ui-preview.js"), "utf8");
const sizes = [[272,400],[348,648],[360,560],[460,640],[500,700],[640,400],[640,520],[1280,800]];
const surfaces = ["home","marks","export","export-layers","impose","impose-object","split","batchmask","batchmask-artboard","batchmask-object","spotselect","pdf","barcode","barcode-style","barcode-extra","barcode-export","restore","overlay","merge"];
const mime = { ".html":"text/html", ".css":"text/css", ".js":"text/javascript", ".png":"image/png", ".wasm":"application/wasm" };
async function measure(page) {
  return page.evaluate(() => {
    const main = [...document.querySelectorAll("main")].find(e => !e.hidden);
    const footer = main.querySelector(".page-foot");
    const fields = [...main.querySelectorAll("input:not([type=checkbox]),select")].filter(e => e.getClientRects().length);
    const markPanes = [...document.querySelectorAll(".mark-pane")].map(e => e.getBoundingClientRect());
    const boardWorkspace = [document.getElementById("ex-board-params"), document.getElementById("ex-boards-section")].filter(Boolean).map(e => e.getBoundingClientRect());
    const layerWorkspace = [document.getElementById("ex-layer-params"), document.getElementById("ex-layers-section")].filter(Boolean).map(e => e.getBoundingClientRect());
    const boardsVisible = main.id === "view-export" && !document.getElementById("ex-panel-boards").hidden;
    const layersVisible = main.id === "view-export" && !document.getElementById("ex-panel-layers").hidden;
    const boardPpi = document.getElementById("ex-board-ppi").getBoundingClientRect();
    const layerLabels = [...document.querySelectorAll("#ex-layer-params .param-label")].map(e => e.getBoundingClientRect());
    const [format, layerPpi, scope] = ["ex-layer-format", "ex-layer-ppi", "ex-layer-scope"].map(id => document.getElementById(id).getBoundingClientRect());
    const numericWidths = [...main.querySelectorAll("input[inputmode]")].filter(e => e.getClientRects().length).map(e => e.getBoundingClientRect().width);
    const region = main.id === "view-home" ? main.querySelector("#home-groups") : main.id === "view-fonts" ? main.querySelector(".modes") : main.querySelector(".sheet");
    const regionRect = region.getBoundingClientRect();
    const headerRect = document.querySelector(".app-brand").getBoundingClientRect();
    const actions = footer && footer.querySelector(".page-actions,.font-actions:not([hidden])");
    const actionRect = actions && actions.getBoundingClientRect();
    const bodyStyles = [...main.querySelectorAll(".field,.check,.scope")].filter(e => e.getClientRects().length).map(e => getComputedStyle(e));
    const headingStyles = [...main.querySelectorAll("h2,.toolbar b")].filter(e => e.getClientRects().length).map(e => getComputedStyle(e));
    return {
      width: Math.round(main.getBoundingClientRect().width),
      viewport: innerWidth,
      homeItems: document.querySelectorAll("#home-groups .tool-entry").length,
      expectedItems: YunLiNavData.groups.reduce((sum,group) => sum + group.items.filter(item => !item.disabled).length,0),
      heading: main.querySelector(".page-heading h1")?.firstChild.textContent,
      active: document.querySelector("#home-groups [aria-current]")?.getAttribute("data-feature"),
      overflow: [main,...main.querySelectorAll(".page-scroll,.zone,.modes,.board-list,.layer-list")].filter(e => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1).map(e => e.id || e.className),
      badFields: fields.filter(e => { const r = e.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth + 1 || r.height < 23; }).map(e => e.id),
      footerVisible: !footer || footer.getBoundingClientRect().bottom <= innerHeight + 1,
      primaryActions: [...main.querySelectorAll(".page-foot .primary")].filter(e => e.getClientRects().length).map(e => e.getBoundingClientRect().height),
      markSideBySide: main.id !== "view-marks" || (Math.abs(markPanes[0].top - markPanes[1].top) < 1 && markPanes[1].left >= markPanes[0].right),
      exportLayout: main.id !== "view-export" || !boardsVisible || (innerWidth < 600 ? boardWorkspace[1].top >= boardWorkspace[0].bottom : Math.abs(boardWorkspace[0].top - boardWorkspace[1].top) < 1 && boardWorkspace[1].left >= boardWorkspace[0].right),
      exportLayersLayout: main.id !== "view-export" || !layersVisible || (innerWidth < 600 ? layerWorkspace[1].top >= layerWorkspace[0].bottom : Math.abs(layerWorkspace[0].top - layerWorkspace[1].top) < 1 && layerWorkspace[1].left >= layerWorkspace[0].right),
      boardParamsCompact: !boardsVisible || (boardWorkspace[0].height <= 46 && boardPpi.width === 60),
      layerParamsAligned: !layersVisible || (layerLabels.length === 3 &&
        layerLabels.every(label => Math.abs(label.left - layerLabels[0].left) <= 1) &&
        [layerPpi, scope].every(control => Math.abs(control.right - format.right) <= 1) &&
        Math.abs(format.width - scope.width) <= 1 && layerPpi.width === 60),
      formatHeight: layersVisible ? format.height : null,
      modesHeights: [...main.querySelectorAll(".modes")].filter(e => e.getClientRects().length).map(e => Math.round(e.getBoundingClientRect().height)),
      numericWidths,
      markPositionWidth: main.id === "view-marks" ? document.getElementById("mk-side").getBoundingClientRect().width : null,
      repeatedUnits: main.id === "view-marks" && [...main.querySelectorAll(".input-unit > span")].some(e => e.textContent === "mm"),
      toolHeights: main.classList.contains("tool-page") ? fields.map(e => Math.round(e.getBoundingClientRect().height)) : [],
      balanced: Math.abs(regionRect.left - (innerWidth - regionRect.right)) < 1 && Math.abs(headerRect.left - (innerWidth - headerRect.right)) < 1,
      alignedActions: !actionRect || Math.abs(actionRect.left - regionRect.left) < 1 && Math.abs(actionRect.right - regionRect.right) < 1,
      bodyTypography: bodyStyles.every(s => s.fontSize === "12px" && s.lineHeight === "18px"),
      headingTypography: headingStyles.every(s => s.fontSize === "13px" && s.lineHeight === "20px" && s.fontWeight === "600")
    };
  });
}
async function routeAssets(page) {
  await page.route("http://local.test/**",route => {
    const file = path.resolve(root,"." + new URL(route.request().url()).pathname);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fulfill({status:404,body:"Not found"});
    return route.fulfill({status:200,body:fs.readFileSync(file),contentType:mime[path.extname(file)] || "application/octet-stream"});
  });
}
(async () => {
  assert.ok(fs.existsSync(path.join(root,"font/index.html")), "请先运行 build.ps1");
  fs.mkdirSync(shots,{recursive:true});
  const browser = await chromium.launch();
  let count = 0;
  try {
    for (const [width,height] of sizes) for (const theme of ["light","dark"]) for (const surface of surfaces) {
      const page = await browser.newPage({viewport:{width,height}});
      const errors = [];
      page.on("pageerror",e => errors.push(e.message));
      await routeAssets(page);
      await page.addInitScript(mock);
      await page.addInitScript(value => localStorage.setItem("yunli-theme",value),theme);
      const font = ["restore","overlay","merge"].includes(surface);
      const maskMode = surface.startsWith("batchmask-") ? surface.slice("batchmask-".length) : null;
      const bcTab = surface === "barcode" ? "data" : surface.startsWith("barcode-") ? surface.slice("barcode-".length) : null;
      const route = font ? "fonts" : maskMode ? "batchmask" : bcTab ? "barcode" : surface === "export-layers" ? "export" : surface === "impose-object" ? "impose" : surface;
      await page.goto("http://local.test/index.html#" + route);
      if (font) {
        await page.locator("#restore-capture").waitFor({state:"visible"});
        await page.waitForFunction(() => !document.getElementById("restore-capture").disabled);
        await page.locator("#tab-" + surface).click();
        if (surface === "restore") {
          await page.locator("#restore-capture").click();
          await page.locator("#restore-lines .row").first().waitFor();
          await page.waitForFunction(() => !document.getElementById("restore-matchFonts").disabled);
        }
      } else if (surface === "export-layers") {
        await page.waitForFunction(() => !document.getElementById("export-run").disabled);
        await page.locator("#ex-tab-layers").click();
        await page.locator("#ex-panel-layers").waitFor({state:"visible"});
      } else if (surface === "pdf") {
        await page.locator("#pdf-run").waitFor({state:"visible"});
      } else if (route === "impose") {
        await page.waitForFunction(() => !document.getElementById("im-run").disabled);
        if (surface === "impose-object") {
          await page.locator("#im-tab-object").click();
          await page.getByRole("button", {name:"识别刀线"}).click();
          await page.locator('#im-die-count').filter({hasText:"20格"}).waitFor();
          await page.evaluate(() => {
            document.documentElement.setAttribute("data-ui-impose-selection", "9");
            window.__yunliDeliver(btoa(JSON.stringify({eventType:"selectionChanged"})));
          });
          await page.waitForFunction(() => !document.getElementById("im-run").disabled);
        }
      } else if (surface === "split") {
        await page.waitForFunction(() => !document.getElementById("split-run").disabled);
      } else if (route === "batchmask") {
        if (maskMode) {
          await page.locator("#bm-tab-" + maskMode).click();
          await page.locator("#bm-panel-" + maskMode).waitFor({state:"visible"});
        }
        await page.waitForFunction(() => !document.getElementById("bm-run").disabled);
      } else if (surface === "spotselect") {
        await page.waitForFunction(() => !document.getElementById("ss-run").disabled);
      } else if (route === "barcode") {
        await page.waitForFunction(() => {
          const s = document.getElementById("bc-ruler");
          return s && s._ylWrap && document.getElementById("bc-status").textContent.length > 0;
        });
        if (bcTab && bcTab !== "data") {
          await page.locator("#bc-tab-" + bcTab).click();
          await page.locator("#bc-panel-" + bcTab).waitFor({state:"visible"});
        }
      } else await page.waitForFunction(() => !document.getElementById("marks-run").disabled);
      const result = await measure(page);
      const label = surface + " " + width + "x" + height + " " + theme;
      assert.equal(result.width,result.viewport,label + " 主区域宽度");
      assert.equal(result.homeItems,result.expectedItems,label + " 首页入口完整性");
      assert.equal(result.active,surface === "home" ? undefined : route,label + " 当前导航");
      assert.equal(result.heading,font ? "字体与文字" : {home:"工作台",marks:"印刷标记",export:"文件导出","export-layers":"文件导出",split:"图片分切",batchmask:"批量蒙版",impose:"自动拼版",spotselect:"专色选择",pdf:"PDF 转曲",barcode:"条码生成"}[route],label + " 页面标题");
      assert.deepEqual(result.overflow,[],label + " 横向溢出");
      assert.deepEqual(result.badFields,[],label + " 控件裁剪或高度异常");
      assert.ok(result.footerVisible,label + " 操作栏可见");
      assert.ok(result.primaryActions.every(height => height <= 32),label + " 页脚按钮文字应保持单行");
      assert.ok(result.markSideBySide,label + " 标记必须保留左右分区");
      assert.ok(result.exportLayout,label + " 导出窄窗上下、宽窗左右");
      assert.ok(result.exportLayersLayout,label + " 按图层导出窄窗上下、宽窗左右");
      assert.ok(result.boardParamsCompact,label + " 画板参数应为单行，PPI 宽 60px");
      assert.ok(result.layerParamsAligned,label + " 图层标签左对齐、控件右对齐，格式和范围同宽");
      assert.ok(result.modesHeights.every(h => h === 28),label + " 模式分段页签高度应为 28px");
      if (surface === "export-layers") assert.equal(result.formatHeight,24,label + " 格式分段控件高度应为 24px");
      if (route === "impose") {
        const panel = page.locator("#view-impose");
        assert.deepEqual(result.modesHeights,[28],label + " 拼版页签尺寸");
        assert.deepEqual(await panel.locator(".segmented").evaluate(el => [el.offsetWidth, el.offsetHeight]),[136,24],label + " 排布方式控件尺寸");
        const selects = panel.locator("select:visible");
        assert.equal(await selects.count(),surface === "impose-object" ? 5 : 7,label + " 可见选择器数量");
        assert.ok(await selects.evaluateAll(els => els.every(el => el.offsetWidth === 136 && el.offsetHeight === 24)),label + " 拼版选择器尺寸");
        if (surface === "impose-object") {
          assert.ok(await panel.locator(".impose-pick-btn").evaluateAll(els => els.length === 2 && els.every(el =>
            el.offsetWidth === 136 && el.offsetHeight === 24 && el.scrollWidth <= el.clientWidth)),label + " 识别按钮尺寸");
          assert.ok(await panel.locator('#im-panel-object .export-param-row').evaluateAll(rows => rows.every(row => {
            const [text, button] = row.children;
            return text.getBoundingClientRect().right < button.getBoundingClientRect().left;
          })), label + " 数量与按钮不能重叠");
        }
      }
      if (maskMode) {
        const panel = page.locator("#bm-panel-" + maskMode);
        assert.deepEqual(await panel.locator(".segmented").evaluate(el => [el.offsetWidth, el.offsetHeight]),[136,24],label + " 形状分段控件尺寸");
        assert.ok(await panel.locator("select").evaluateAll(els => els.every(el => el.offsetWidth === 136)),label + " 选择器宽度");
      }
      if (font) {
        const visibleFootModes = await page.locator(".font-foot .font-actions").evaluateAll(els => els.filter(e => !e.hidden).map(e => e.getAttribute("data-mode")));
        assert.deepEqual(visibleFootModes,[surface],label + " 字体页底部操作栏随页签切换");
      }
      assert.ok(result.numericWidths.every(w => w >= 47 && w <= 53),label + " 数值框宽度应固定在 48–52px");
      if (surface === "marks") assert.ok(Math.abs(result.markPositionWidth - result.numericWidths[0]) < 1,label + " 位置选择器与数值框等宽");
      assert.equal(result.repeatedUnits,false,label + " 不重复标注 mm");
      assert.ok(result.toolHeights.every(h => h === 24),label + " 表单控件高度应统一为 24px");
      assert.ok(result.balanced,label + " 左右留白应对称");
      assert.ok(result.alignedActions,label + " 内容与操作栏边线应对齐");
      assert.ok(result.bodyTypography && result.headingTypography,label + " 同级文字应共用字号、行高和字重");
      assert.deepEqual(errors,[],label + " JS 错误");
      await page.screenshot({path:path.join(shots,"redesign-" + surface + "-" + width + "-" + theme + ".png")});
      console.log("pass",label);
      count++;
      await page.close();
    }
    // 调整窗口时只重排同一份控件，不应重建表单或丢失值。
    const state = await browser.newPage({viewport:{width:272,height:400}});
    await routeAssets(state);
    await state.addInitScript(mock);
    await state.goto("http://local.test/index.html#marks");
    await state.locator("#mk-size").fill("8");
    await state.locator("#mk-bisect").check();
    await state.locator("#mk-comment").fill("窗口切换测试");
    await state.setViewportSize({width:348,height:648});
    await state.locator("#mk-basic").waitFor({state:"visible"});
    await state.locator("#mk-additional").waitFor({state:"visible"});
    assert.equal(await state.locator("#mk-size").inputValue(),"8");
    assert.ok(await state.locator("#mk-bisect").isChecked());
    assert.equal(await state.locator("#mk-comment").inputValue(),"窗口切换测试");
    const markStatus = state.locator("#marks-status");
    const markRun = state.locator("#marks-run");
    const markRefresh = state.getByRole("button", {name:"刷新文档状态"});
    const goldSpot = state.locator('#mk-spots input[data-name="烫金"]');
    const setMarkState = (value, notify = true) => state.evaluate(({ value, notify }) => {
      document.documentElement.setAttribute("data-ui-marks-state", value);
      if (notify) window.__yunliDeliver(btoa(JSON.stringify({eventType:"selectionChanged"})));
    }, { value, notify });

    await goldSpot.check();
    assert.ok(await state.locator("#mk-adapt").isChecked(), "无选区时默认勾选自适应画板");
    await setMarkState("selected");
    await markStatus.filter({hasText:"已选中对象，按选区生成。"}).waitFor();
    assert.ok(await state.locator("#mk-hot").isDisabled());
    assert.ok(await state.locator("#mk-adapt").isDisabled());
    assert.ok(!(await state.locator("#mk-adapt").isChecked()), "选中对象时应取消自适应画板");
    assert.equal(await state.locator('#mk-spots input[data-name="局部UV"]').count(), 1);
    assert.ok(await goldSpot.isChecked(), "同一文档更新专色列表时应保留勾选");
    assert.equal(await state.locator("#mk-size").inputValue(), "8");
    assert.equal(await state.locator("#mk-comment").inputValue(), "窗口切换测试");

    await setMarkState("");
    await markStatus.filter({hasText:"按画板生成。"}).waitFor();
    assert.ok(await state.locator("#mk-hot").isEnabled());
    assert.ok(await state.locator("#mk-adapt").isEnabled());
    assert.ok(await state.locator("#mk-adapt").isChecked(), "取消选区后应恢复自适应画板勾选");

    // 内侧会临时锁定自适应画板与印刷角线，回到外侧后恢复原勾选。
    const markSide = state.locator("#mk-side");
    assert.ok(await state.locator("#mk-corner").isChecked());
    await markSide.selectOption("in");
    assert.ok(await state.locator("#mk-adapt").isDisabled());
    assert.ok(await state.locator("#mk-corner").isDisabled());
    assert.ok(!(await state.locator("#mk-adapt").isChecked()));
    assert.ok(!(await state.locator("#mk-corner").isChecked()));
    await markSide.selectOption("out");
    assert.ok(await state.locator("#mk-adapt").isEnabled());
    assert.ok(await state.locator("#mk-corner").isEnabled());
    assert.ok(await state.locator("#mk-adapt").isChecked(), "回到外侧后应恢复自适应画板");
    assert.ok(await state.locator("#mk-corner").isChecked(), "回到外侧后应恢复印刷角线");

    // 冷烫标记与其白墨图层成组记忆，解除选区锁定后一起恢复。
    await state.locator("#mk-hot").check();
    assert.ok(await state.locator("#mk-white").isEnabled());
    await state.locator("#mk-white").check();
    await setMarkState("selected");
    await markStatus.filter({hasText:"已选中对象，按选区生成。"}).waitFor();
    assert.ok(!(await state.locator("#mk-hot").isChecked()));
    assert.ok(!(await state.locator("#mk-white").isChecked()));
    await setMarkState("");
    await markStatus.filter({hasText:"按画板生成。"}).waitFor();
    assert.ok(await state.locator("#mk-hot").isChecked(), "取消选区后应恢复冷烫标记");
    assert.ok(await state.locator("#mk-white").isChecked(), "取消选区后应恢复白墨图层");
    await state.locator("#mk-hot").uncheck();
    assert.ok(await state.locator("#mk-white").isDisabled());
    await state.locator("#mk-hot").check();
    assert.ok(!(await state.locator("#mk-white").isChecked()), "重新勾选冷烫时不自动启用白墨");

    // 用户手动关闭自适应画板后，选区状态切换不应把它重新打开。
    await state.locator("#mk-adapt").uncheck();
    await setMarkState("selected");
    await markStatus.filter({hasText:"已选中对象，按选区生成。"}).waitFor();
    await setMarkState("");
    await markStatus.filter({hasText:"按画板生成。"}).waitFor();
    assert.ok(!(await state.locator("#mk-adapt").isChecked()), "不应覆盖用户手动关闭的自适应画板");
    await state.locator("#mk-adapt").check();
    await setMarkState("empty");
    await state.locator("#marks-status.err").filter({hasText:"请先打开文档。"}).waitFor();
    assert.ok(await markRun.isDisabled());
    assert.equal(await state.locator("#doc-name").textContent(), "未打开文档");
    assert.equal(await state.locator("#mk-spots input").count(), 0);

    await setMarkState("", false);
    await markRefresh.click();
    await markStatus.filter({hasText:"按画板生成。"}).waitFor();
    assert.ok(await markRun.isEnabled());
    await markRun.click();
    await markStatus.filter({hasText:"标记已生成。"}).waitFor();
    await setMarkState("selected");
    await state.waitForTimeout(350);
    assert.equal(await markStatus.textContent(), "标记已生成。");
    await markRefresh.click();
    await markStatus.filter({hasText:"已选中对象，按选区生成。"}).waitFor();
    await state.close();
    // 没有桥和画板数据时，导出卡片应按内容收缩。
    const empty = await browser.newPage({viewport:{width:348,height:648}});
    await routeAssets(empty);
    await empty.goto("http://local.test/index.html#export");
    await empty.locator("#export-status.err").waitFor({state:"visible"});
    const emptyBoards = await empty.locator("#ex-boards-section").evaluate(e => e.getBoundingClientRect().height);
    assert.ok(emptyBoards < 180,"空画板分区不应撑满窗口");
    assert.ok(await empty.locator("#export-run").isDisabled());
    await empty.locator("#ex-tab-layers").click();
    const emptyLayers = await empty.locator("#ex-layers-section").evaluate(e => e.getBoundingClientRect().height);
    assert.ok(emptyLayers < 180,"空图层分区不应撑满窗口");
    await empty.close();
    // 缩略图点击只查看图片，不改变画板勾选、色彩或导出参数。
    const picture = await browser.newPage({viewport:{width:272,height:400}});
    await routeAssets(picture);
    await picture.addInitScript(mock);
    await picture.goto("http://local.test/index.html#export");
    await picture.locator("#ex-boards .board-preview img").first().waitFor({state:"visible"});
    await picture.locator("#ex-boards .board-export-input").first().check();
    await picture.locator("#ex-board-ppi").selectOption("600");
    await picture.locator("#ex-boards .board-preview").first().click();
    await picture.locator("#preview-image").waitFor({state:"visible"});
    const fit = await picture.locator("#preview-stage").evaluate(e => e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1);
    assert.ok(fit,"小窗口中的适合窗口预览不得溢出");
    await picture.getByRole("button",{name:"原尺寸",exact:true}).click();
    assert.ok(await picture.locator("#preview-stage").evaluate(e => e.scrollHeight > e.clientHeight));
    await picture.keyboard.press("Escape");
    await picture.locator("#artboard-preview").waitFor({state:"hidden"});
    assert.ok(await picture.locator("#ex-boards .board-export-input").first().isChecked());
    assert.equal(await picture.locator("#ex-board-ppi").inputValue(),"600");
    await picture.close();
    const brokenPicture = await browser.newPage({viewport:{width:272,height:400}});
    await routeAssets(brokenPicture);
    await brokenPicture.addInitScript(mock);
    await brokenPicture.goto("http://local.test/index.html?preview-error=1#export");
    await brokenPicture.locator(".board-preview[data-preview-error]").first().waitFor({state:"visible"});
    assert.ok(await brokenPicture.locator("#export-run").isEnabled(),"取图失败不应禁用导出");
    await brokenPicture.locator("#ex-boards .board-preview").first().click();
    await brokenPicture.getByText("模拟取图失败，请刷新后重试。",{exact:true}).waitFor();
    await brokenPicture.keyboard.press("Escape");
    await brokenPicture.locator("#artboard-preview").waitFor({state:"hidden"});
    await brokenPicture.close();
    // 批量蒙版居中选项应随视口变化保持，并向桥传递 centerAlign。
    const bm = await browser.newPage({viewport:{width:272,height:400}});
    await routeAssets(bm);
    await bm.addInitScript(mock);
    await bm.goto("http://local.test/index.html#batchmask");
    await bm.waitForFunction(() => !document.getElementById("bm-run").disabled);
    assert.equal(await bm.locator("#bm-center").isChecked(), false);
    await bm.locator("#bm-center").check();
    await bm.waitForFunction(() => document.getElementById("bm-status").textContent.includes("居中对齐"));
    await bm.setViewportSize({width:348,height:648});
    assert.ok(await bm.locator("#bm-center").isChecked());
    await bm.locator("#bm-run").click();
    await bm.waitForFunction(() => document.getElementById("bm-status").textContent.includes("已居中 12 组"));
    const bmReq = JSON.parse(await bm.evaluate(() => document.documentElement.getAttribute("data-ui-batchmask")));
    assert.equal(bmReq.centerAlign, true);
    const bmRun = bm.locator("#bm-run");
    const boardTab = bm.locator("#bm-tab-artboard");
    const objectTab = bm.locator("#bm-tab-object");
    const boardScope = bm.locator("#bm-ab-scope");
    const target = bm.locator("#bm-ab-target");
    const keepLayers = bm.locator("#bm-ab-keep-layer");
    const boardMargin = bm.locator("#bm-ab-margin");
    const objectMargin = bm.locator("#bm-obj-margin");
    const boardWidth = bm.locator("#bm-ab-w");
    const boardHeight = bm.locator("#bm-ab-h");
    const boardDiameter = bm.locator("#bm-ab-d");
    const objectWidth = bm.locator("#bm-obj-w");
    const objectHeight = bm.locator("#bm-obj-h");
    const expectSize = (id, value) => bm.waitForFunction(([id, value]) =>
      document.getElementById(id).value === value, [id, value]);
    const root = bm.locator("html");
    const refresh = bm.locator("#bm-refresh");
    const setMaskState = value => root.evaluate((el, state) => el.setAttribute("data-ui-bm-auto-state", state), value);
    await bm.locator("#bm-tab-diecut").press("ArrowRight");
    assert.equal(await boardTab.getAttribute("aria-selected"), "true");
    assert.ok(await boardTab.evaluate(el => document.activeElement === el));
    const boardShape = bm.locator("#bm-ab-shape");
    assert.equal(await boardShape.getAttribute("data-value"), "rect");
    assert.equal(await boardScope.inputValue(), "all");
    assert.equal(await target.inputValue(), "all");
    assert.equal(await boardMargin.inputValue(), "0");
    assert.ok(await keepLayers.isChecked());
    await expectSize("bm-ab-w", "210");
    assert.equal(await boardHeight.inputValue(), "297");
    await boardShape.getByRole("radio", {name:"矩形"}).press("ArrowRight");
    assert.equal(await boardShape.getByRole("radio", {name:"正圆"}).getAttribute("aria-checked"), "true");
    assert.ok(await boardDiameter.isVisible());
    assert.ok(await bm.locator("#bm-ab-size-rect").isHidden());
    await expectSize("bm-ab-d", "210");
    await boardScope.selectOption("active");
    await bm.getByText(/当前画板「/).waitFor();
    await expectSize("bm-ab-d", "210");
    await boardScope.selectOption("all");
    await boardMargin.fill("3");
    await expectSize("bm-ab-d", "216");
    await target.selectOption("selected");
    assert.ok(await keepLayers.isDisabled());
    await target.selectOption("all");
    assert.ok(await keepLayers.isEnabled() && await keepLayers.isChecked());
    await bm.setViewportSize({width:272,height:400});
    assert.equal(await boardMargin.inputValue(), "3");
    await bmRun.click();
    await bm.getByText(/已完成：建立 6 个正圆剪切蒙版/).waitFor();
    assert.deepEqual(JSON.parse(await root.getAttribute("data-ui-batchmask-auto")), {
      mode:"artboard", shape:"circle", artboardScope:"all", targetScope:"all", keepLayers:true, marginMm:3
    });
    await boardShape.getByRole("radio", {name:"矩形"}).click();
    await expectSize("bm-ab-w", "216");
    await boardWidth.fill("180");
    assert.equal(await boardMargin.inputValue(), "0");
    assert.equal(await boardHeight.inputValue(), "303");
    await bmRun.click();
    await bm.getByText(/已完成：建立 6 个矩形剪切蒙版/).waitFor();
    assert.deepEqual(JSON.parse(await root.getAttribute("data-ui-batchmask-auto")), {
      mode:"artboard", shape:"rect", artboardScope:"all", targetScope:"all", keepLayers:true,
      marginMm:0, widthMm:180, heightMm:303
    });
    await boardTab.press("End");
    assert.equal(await objectTab.getAttribute("aria-selected"), "true");
    const objectShape = bm.locator("#bm-obj-shape");
    const objectGroup = bm.locator("#bm-obj-group");
    assert.equal(await objectShape.getAttribute("data-value"), "rect");
    assert.equal(await objectGroup.inputValue(), "each");
    await expectSize("bm-obj-w", "88");
    assert.equal(await objectHeight.inputValue(), "63");
    await objectShape.getByRole("radio", {name:"椭圆"}).click();
    await objectGroup.selectOption("combined");
    await expectSize("bm-obj-w", "180");
    assert.equal(await objectHeight.inputValue(), "120");
    await objectMargin.fill("-1");
    await bmRun.click();
    await bm.getByText(/已完成：建立 1 个椭圆剪切蒙版/).waitFor();
    assert.deepEqual(JSON.parse(await root.getAttribute("data-ui-batchmask-auto")), {
      mode:"object", shape:"ellipse", groupMode:"combined", marginMm:-1
    });
    await objectMargin.fill("0");
    await objectHeight.fill("100");
    await bmRun.click();
    await bm.getByText(/已完成：建立 1 个椭圆剪切蒙版/).waitFor();
    assert.deepEqual(JSON.parse(await root.getAttribute("data-ui-batchmask-auto")), {
      mode:"object", shape:"ellipse", groupMode:"combined", marginMm:0, heightMm:100
    });
    await bm.setViewportSize({width:348,height:648});
    await boardTab.click();
    assert.equal(await boardShape.getAttribute("data-value"), "rect");
    assert.equal(await boardScope.inputValue(), "all");
    assert.equal(await boardWidth.inputValue(), "180");
    assert.equal(await boardHeight.inputValue(), "303");
    await bm.setViewportSize({width:272,height:400});
    await boardTab.press("Home");
    assert.ok(await bm.locator("#bm-center").isChecked());
    await objectTab.click();
    assert.equal(await objectHeight.inputValue(), "100");
    await refresh.click();
    await expectSize("bm-obj-h", "120");
    await setMaskState("mixed");
    await objectGroup.selectOption("each");
    await bm.waitForFunction(() => document.getElementById("bm-obj-w").placeholder === "多值");
    assert.equal(await objectWidth.inputValue(), "");
    assert.equal(await objectHeight.inputValue(), "");
    assert.equal(await objectHeight.getAttribute("placeholder"), "多值");
    await objectWidth.fill("60");
    await bmRun.click();
    await bm.getByText(/已完成：建立 5 个椭圆剪切蒙版/).waitFor();
    assert.deepEqual(JSON.parse(await root.getAttribute("data-ui-batchmask-auto")), {
      mode:"object", shape:"ellipse", groupMode:"each", marginMm:0, widthMm:60
    });
    for (const invalidSize of ["0", "60000"]) {
      await objectWidth.fill(invalidSize);
      await bm.getByText("蒙版尺寸必须在 0.1 到 50000 mm 之间。", {exact:true}).waitFor();
      assert.ok(await bmRun.isDisabled());
      if (invalidSize === "0") await objectWidth.fill("60");
    }
    await setMaskState("");
    await refresh.click();
    await expectSize("bm-obj-w", "88");
    await objectMargin.fill("600");
    await bm.getByText("边距必须在 -500 到 500 mm 之间。", {exact:true}).waitFor();
    assert.ok(await bmRun.isDisabled());
    await objectMargin.fill("-120");
    await bm.getByText("没有可用的蒙版范围，请检查边距和对象尺寸。", {exact:true}).waitFor();
    assert.ok(await bmRun.isDisabled());
    await objectMargin.fill("0");
    await setMaskState("unselected");
    await refresh.click();
    await bm.getByText("请先选中要蒙版的对象。", {exact:true}).waitFor();
    assert.ok(await bmRun.isDisabled());
    await setMaskState("empty");
    await boardTab.click();
    await bm.getByText("画板范围内没有可蒙版的对象。", {exact:true}).waitFor();
    assert.ok(await bmRun.isDisabled());
    await bm.screenshot({path:path.join(shots,"redesign-batchmask-artboard-272-empty.png")});
    await setMaskState("error");
    await refresh.click();
    await bm.getByText("模拟读取蒙版范围失败，请刷新后重试。", {exact:true}).waitFor();
    assert.ok(await bmRun.isDisabled());
    await bm.screenshot({path:path.join(shots,"redesign-batchmask-artboard-272-error.png")});
    await bm.close();
    const impose = await browser.newPage({viewport:{width:272,height:400}});
    await routeAssets(impose);
    await impose.addInitScript(mock);
    await impose.goto("http://local.test/index.html#impose");
    const imRun = impose.locator("#im-run");
    const imDie = impose.locator("#im-die-layer");
    const imItem = impose.locator("#im-item-layer");
    const imRefresh = impose.getByRole("button", {name:"刷新拼版来源"});
    const imRoot = impose.locator("html");
    const imLayerTab = impose.getByRole("tab", {name:"按图层"});
    const imObjectTab = impose.getByRole("tab", {name:"按对象"});
    const imPickDie = impose.locator("#im-pick-dies");
    const imPickItem = impose.locator("#im-pick-items");
    const imClear = impose.locator("#im-clear-object");
    const imObjMeta = impose.locator("#im-obj-meta");
    const imDieCount = impose.locator("#im-die-count");
    const imItemCount = impose.locator("#im-item-count");
    const imFill = impose.locator("#im-fill");
    const imEmpty = impose.locator("#im-empty");
    const imPreview = impose.locator("#im-preview");
    const imRotate = impose.locator("#im-rotate");
    const emptyObjectStatus = "请在画布中选中刀线，再点击「识别刀线」。";
    const setImposeSelection = count => imRoot.evaluate((el, value) => {
      el.setAttribute("data-ui-impose-selection", value);
      window.__yunliDeliver(btoa(JSON.stringify({eventType:"selectionChanged"})));
    }, String(count));
    const ready = () => impose.waitForFunction(() => !document.getElementById("im-run").disabled);
    const setImposeState = state => imRoot.evaluate((el, value) => el.setAttribute("data-ui-impose-state", value), state);
    const expectImposeStatus = message => impose.getByText(message, {exact:true}).waitFor();
    const move = impose.getByRole("radio", {name:"移动"});
    const copy = impose.getByRole("radio", {name:"复制"});
    await ready();
    assert.equal(await imDie.inputValue(), "doc1:die");
    assert.equal(await imItem.inputValue(), "doc1:cards");
    assert.equal(await imDie.locator("option:checked").textContent(), "刀线（锁定）");
    assert.equal(await imItem.locator("option:checked").textContent(), "印刷（四色）");
    assert.equal(await impose.locator("#im-meta").textContent(), "刀线 20 格（约 4 行 × 5 列） · 对象 16 个");
    assert.equal(await move.getAttribute("aria-checked"), "true");
    await imRun.click();
    await impose.getByText(/已拼 20 格.*移动 16 个.*复制 4 个/).waitFor();
    assert.deepEqual(JSON.parse(await imRoot.getAttribute("data-ui-impose")), {
      dieLayerId:"doc1:die", itemLayerId:"doc1:cards", sourceMode:"layer", placement:"move", order:"h-lr-tb",
      fillMode:"cycle", emptyMode:"cycle", itemOrder:"pos_h", rotation:"0"
    });
    await setImposeState("reordered");
    await imRefresh.click();
    await ready();
    assert.equal(await imDie.locator("option").first().getAttribute("value"), "doc1:marks");
    assert.equal(await imDie.inputValue(), "doc1:die");
    assert.equal(await imItem.inputValue(), "doc1:cards");
    for (const [select, layer, status] of [
      [imItem, "doc1:die", "刀线和拼版对象请选择不同的图层。"],
      [imItem, "doc1:locked", "对象图层已锁定，请换一层或解锁该图层。"],
      [imItem, "doc1:empty", "对象图层没有可用的拼版对象。"],
      [imDie, "doc1:hidden", "刀线图层已隐藏，请换一层或显示该图层。"]
    ]) {
      await select.selectOption(layer);
      await expectImposeStatus(status);
      assert.ok(await imRun.isDisabled());
    }
    assert.match(await imDie.getAttribute("title"), /长名称隐藏工艺图层/);
    await imDie.selectOption("doc1:die");
    await imItem.selectOption("doc1:cards");
    await ready();
    await copy.click();
    assert.equal(await copy.getAttribute("aria-checked"), "true");
    await copy.press("ArrowLeft");
    assert.equal(await move.getAttribute("aria-checked"), "true");
    await move.press("ArrowRight");
    assert.equal(await copy.getAttribute("aria-checked"), "true");
    assert.equal(await copy.evaluate(el => document.activeElement === el), true);
    await impose.locator("#im-order").selectOption("v-snake-tb");
    await impose.locator("#im-fill").selectOption("cycle");
    await impose.locator("#im-item-order").selectOption("pos_v");
    await impose.locator("#im-rotate").selectOption("90");
    await impose.setViewportSize({width:640,height:400});
    await impose.setViewportSize({width:272,height:400});
    await imRun.click();
    await impose.getByText(/已拼 20 格.*复制 20 个/).waitFor();
    assert.deepEqual(JSON.parse(await impose.locator("html").getAttribute("data-ui-impose")), {
      dieLayerId:"doc1:die", itemLayerId:"doc1:cards", sourceMode:"layer", placement:"copy", order:"v-snake-tb",
      fillMode:"cycle", emptyMode:"cycle", itemOrder:"pos_v", rotation:"90"
    });
    await imLayerTab.focus();
    await imLayerTab.press("ArrowRight");
    await expectImposeStatus(emptyObjectStatus);
    await impose.waitForFunction(() => document.activeElement.id === "im-tab-object");
    assert.equal(await imObjectTab.getAttribute("aria-selected"), "true");
    assert.equal(await imPickDie.textContent(), "识别刀线");
    assert.equal(await imPickItem.textContent(), "识别对象");
    assert.equal(await impose.locator("#im-die-count").textContent(), "0格");
    assert.equal(await impose.locator("#im-item-count").textContent(), "0个");
    assert.ok(await imDie.isHidden() && await imItem.isHidden());
    assert.ok(await imRun.isDisabled() && await imClear.isHidden());
    assert.equal(await impose.locator("#im-status").getAttribute("class"), "status");
    await imPickDie.click();
    await expectImposeStatus("已识别刀线。选中图稿后将自动识别对象。");
    assert.equal(await imDieCount.textContent(), "20格");
    assert.equal(await imItemCount.textContent(), "0个");
    assert.ok(await imRun.isDisabled());
    await setImposeSelection(9);
    await ready();
    assert.equal(await imItemCount.textContent(), "9个");
    assert.equal(await imFill.inputValue(), "cycle", "手动填充规则应保留");
    assert.equal(await imRotate.inputValue(), "90", "手动旋转应保留");
    await imRun.click();
    await impose.getByText(/已拼 20 格.*复制 20 个/).waitFor();
    assert.ok(await imRun.isDisabled(), "结果选区不能再次用作自动来源");
    await setImposeSelection(3);
    await ready();
    assert.equal(await imItemCount.textContent(), "3个");
    await imPickItem.click();
    await expectImposeStatus("已固定拼版对象，可以开始拼版。");
    await setImposeSelection(18);
    await imRefresh.click();
    await ready();
    assert.ok(await imClear.isVisible());
    assert.equal(await imItemCount.textContent(), "3个");
    assert.match(await imObjMeta.textContent(), /固定对象/);
    await impose.screenshot({path:path.join(shots,"redesign-impose-272-object.png")});
    await imRun.click();
    await impose.getByText(/已拼 20 格.*复制 20 个/).waitFor();
    assert.deepEqual(JSON.parse(await imRoot.getAttribute("data-ui-impose")), {
      sourceMode:"object", placement:"copy", order:"v-snake-tb", fillMode:"cycle", emptyMode:"cycle",
      itemOrder:"pos_v", rotation:"90"
    });
    await imLayerTab.click();
    await ready();
    assert.equal(await imItem.inputValue(), "doc1:cards");
    assert.ok(await imPickItem.isHidden() && await imClear.isHidden());
    await imObjectTab.click();
    await ready();
    assert.equal(await imDieCount.textContent(), "20格");
    assert.equal(await imItemCount.textContent(), "3个");
    await setImposeState("pick-empty");
    await imPickDie.click();
    await expectImposeStatus("请先在画布中选中闭合刀线或格位对象。");
    await imPickItem.click();
    await expectImposeStatus("请先在画布中选中要拼版的可见、未锁定对象。");
    assert.equal(await imDieCount.textContent(), "20格");
    assert.equal(await imItemCount.textContent(), "3个");
    assert.ok(await imRun.isEnabled());
    await imClear.click();
    await expectImposeStatus(emptyObjectStatus);
    assert.equal(await imDieCount.textContent(), "0格");
    assert.equal(await imItemCount.textContent(), "0个");
    assert.ok(await imRun.isDisabled() && await imClear.isHidden());
    await imLayerTab.click();
    await ready();
    await setImposeState("missing");
    await imRoot.evaluate(el => el.removeAttribute("data-ui-impose"));
    await imRun.click();
    await expectImposeStatus("所选图层已变更或文档已切换，请重新核对图层后再拼版。");
    await impose.waitForFunction(() => document.getElementById("im-item-layer").value === "doc1:marks");
    assert.equal(await imRoot.getAttribute("data-ui-impose"), null);
    assert.equal(await imDie.inputValue(), "doc1:die");
    await setImposeState("error");
    await imRefresh.click();
    await expectImposeStatus("模拟读取文档图层失败，请刷新后重试。");
    assert.ok(await imRun.isDisabled());
    assert.ok(await imDie.isDisabled() && await imItem.isDisabled());
    await impose.screenshot({path:path.join(shots,"redesign-impose-272-error.png")});
    await setImposeState("single");
    await imRefresh.click();
    await expectImposeStatus("至少需要两个图层，单图层文档请切到「按对象」。");
    assert.ok(await imRun.isDisabled());
    await impose.screenshot({path:path.join(shots,"redesign-impose-272-empty.png")});
    await imObjectTab.click();
    await expectImposeStatus(emptyObjectStatus);
    await setImposeSelection(3);
    await imPickItem.click();
    await expectImposeStatus("已固定拼版对象。请选中刀线，再点击「识别刀线」。");
    await imPickDie.click();
    await expectImposeStatus("已识别刀线，可以开始拼版。");
    await imRun.click();
    await impose.getByText(/已拼 20 格.*复制 20 个/).waitFor();
    assert.equal(JSON.parse(await imRoot.getAttribute("data-ui-impose")).sourceMode, "object");
    await imPickDie.click();
    await expectImposeStatus("已识别刀线。选中图稿后将自动识别对象。");
    await impose.locator("#im-order").selectOption("h-lr-tb");
    const recommendation = impose.getByRole("button", {name:"应用推荐"});
    // 20 格 3 款: 推荐按整行均等 + 顺序循环补满, 预估摘要实时可见
    await setImposeSelection(3);
    await ready();
    await recommendation.click();
    assert.equal(await imFill.inputValue(), "band_equal");
    assert.equal(await imEmpty.inputValue(), "cycle");
    assert.equal(await imEmpty.isDisabled(), false);
    assert.match(await imPreview.textContent(), /前 3 行每款 5 格.*余位循环补满（共拼 20 格）/);
    await imEmpty.selectOption("empty");
    assert.match(await imPreview.textContent(), /余位留空（共拼 15 格）/);
    await imRun.click();
    await impose.getByText(/已拼 15 格.*留空 5 格/).waitFor();
    assert.deepEqual(JSON.parse(await imRoot.getAttribute("data-ui-impose")), {
      sourceMode:"object", placement:"copy", order:"h-lr-tb", fillMode:"band_equal", emptyMode:"empty",
      itemOrder:"pos_v", rotation:"0"
    });
    await setImposeSelection(3);
    await ready();
    await imEmpty.selectOption("full_sets");
    assert.match(await imPreview.textContent(), /余位补 1 套，留空 2 格（共拼 18 格）/);
    await imRun.click();
    await impose.getByText(/已拼 18 格.*留空 2 格/).waitFor();
    // 锁定排列方案后, 对象数超过可均分的行数应禁用并提示
    await imFill.selectOption("group");
    await imFill.selectOption("band_equal");
    await setImposeSelection(9);
    await expectImposeStatus("当前仅 4 行，对象数超过行数，请换纵向顺序或调整排列方案。");
    await impose.waitForFunction(() => document.getElementById("im-run").disabled);
    assert.ok(await imPreview.isHidden());
    await recommendation.click();
    await ready();
    assert.equal(await imFill.inputValue(), "row_repeat");
    assert.equal(await imEmpty.inputValue(), "last");
    assert.equal(await imRotate.inputValue(), "auto");
    assert.equal(await imEmpty.isDisabled(), false);
    await imEmpty.selectOption("empty");
    assert.match(await imPreview.textContent(), /每 2 行一组复排 2 组（每组 9 个）.*余位留空（共拼 18 格）/);
    await imRun.click();
    await impose.getByText(/已拼 18 格.*留空 2 格/).waitFor();
    await setImposeSelection(9);
    await ready();
    await imEmpty.selectOption("last");
    assert.match(await imPreview.textContent(), /余位补末款（共拼 20 格）/);
    await imRun.click();
    await impose.getByText(/已拼 20 格.*复制 20 个/).waitFor();
    assert.equal(JSON.parse(await imRoot.getAttribute("data-ui-impose")).fillMode, "row_repeat");
    // items=18 < 20 且仅余 2 格: 推荐按序一遍 + 补末款, 与当前值一致故推荐条自动隐藏
    await setImposeSelection(18);
    await ready();
    assert.equal(await imFill.inputValue(), "once");
    assert.equal(await imEmpty.inputValue(), "last");
    assert.equal(await imRotate.inputValue(), "0");
    assert.match(await imPreview.textContent(), /前 18 格各 1 个.*余位补末款（共拼 20 格）/);
    await imRun.click();
    await impose.getByText(/已拼 20 格.*复制 20 个/).waitFor();
    assert.equal(JSON.parse(await imRoot.getAttribute("data-ui-impose")).emptyMode, "last");
    // 20 格 4 款整除: 无余位时空位处理自动禁用
    await setImposeSelection(4);
    await ready();
    assert.equal(await imFill.inputValue(), "band_equal");
    assert.equal(await imEmpty.isDisabled(), true);
    assert.match(await imPreview.textContent(), /前 4 行每款 5 格，共 20 格整排/);
    await setImposeState("new-doc");
    await setImposeSelection(1);
    await expectImposeStatus(emptyObjectStatus);
    assert.equal(await imDieCount.textContent(), "0格");
    assert.equal(await imItemCount.textContent(), "0个");
    await impose.close();
    const split = await browser.newPage({viewport:{width:272,height:400}});
    await routeAssets(split);
    await split.addInitScript(mock);
    await split.goto("http://local.test/index.html#split");
    await split.waitForFunction(() => !document.getElementById("split-run").disabled);
    assert.match(await split.locator("#split-meta").textContent(), /目标图层：刀线/);
    const deleteSource = split.locator("#sp-delete");
    const hideSource = split.locator("#sp-hide");
    assert.ok(await deleteSource.isChecked());
    assert.equal(await hideSource.isChecked(), false);
    await hideSource.check();
    assert.equal(await deleteSource.isChecked(), false);
    await hideSource.uncheck();
    assert.equal(await deleteSource.isChecked(), false);
    await hideSource.check();
    await deleteSource.check();
    assert.equal(await hideSource.isChecked(), false);
    await split.setViewportSize({width:348,height:648});
    assert.ok(await deleteSource.isChecked());
    assert.equal(await hideSource.isChecked(), false);
    await split.locator("#split-run").click();
    await split.waitForFunction(() => document.getElementById("split-status").textContent.includes("已删原图"));
    const splitReq = JSON.parse(await split.locator("html").getAttribute("data-ui-split"));
    assert.equal(splitReq.deleteSource, true);
    assert.equal(splitReq.hideSource, false);
    assert.match(await split.locator("#split-meta").textContent(), /^图层：刀线/);
    await split.close();
    // 导出两页签隔离、行内四色/灰度一键翻转、工艺名智能默认与跨视口状态保留。
    const layers = await browser.newPage({viewport:{width:272,height:400}});
    await routeAssets(layers);
    await layers.addInitScript(mock);
    await layers.goto("http://local.test/index.html#export");
    await layers.waitForFunction(() => !document.getElementById("export-run").disabled);
    assert.equal(await layers.locator("#ex-board-aa,#ex-layer-aa").count(),0,"抗锯齿使用内置默认值");
    const firstBoardRow = layers.locator('#ex-boards .board[data-board-index="0"]');
    const firstBoardCheck = firstBoardRow.locator(".board-export-input");
    await firstBoardCheck.check();
    assert.equal(await firstBoardRow.locator(".color-toggle").getAttribute("data-color"),"cmyk","普通画板默认四色");
    const procBoardRow = layers.locator('#ex-boards .board[data-board-index="3"]');
    await procBoardRow.locator(".board-export-input").check();
    assert.equal(await procBoardRow.locator(".color-toggle").getAttribute("data-color"),"gray","含工艺词画板自动默认灰度");
    // 切换为图层页签
    await layers.locator("#ex-tab-layers").click();
    await layers.locator("#ex-panel-layers").waitFor({state:"visible"});
    assert.equal(await layers.locator("#ex-layer-list .layer-row").count(),5,"图层列表完整性");
    const formatChoices = layers.locator("#ex-layer-format");
    const tiff = formatChoices.getByRole("radio",{name:"TIFF"});
    const psd = formatChoices.getByRole("radio",{name:"PSD"});
    const jpg = formatChoices.getByRole("radio",{name:"JPG"});
    assert.equal(await tiff.getAttribute("aria-checked"),"true");
    await jpg.click();
    assert.equal(await jpg.getAttribute("aria-checked"),"true");
    assert.match(await layers.locator("#ex-foot-hint").textContent(),/JPG/);
    await jpg.press("ArrowLeft");
    assert.equal(await psd.getAttribute("aria-checked"),"true");
    assert.equal(await psd.getAttribute("tabindex"),"0");
    assert.equal(await jpg.getAttribute("tabindex"),"-1");
    assert.ok(await psd.evaluate(button => document.activeElement === button));
    await layers.keyboard.press("ArrowRight");
    assert.equal(await jpg.getAttribute("aria-checked"),"true");
    assert.equal(await jpg.getAttribute("tabindex"),"0");
    await layers.locator("#ex-layer-scope").selectOption("active");
    const goldRow = layers.locator('.layer-row[data-layer-index="2"]');
    await goldRow.locator(".layer-export-input").check();
    const goldToggle = goldRow.locator(".color-toggle");
    assert.equal(await goldToggle.getAttribute("data-color"),"gray","烫金图层自动默认灰度");
    await goldToggle.click();
    assert.equal(await goldToggle.getAttribute("data-color"),"cmyk","一键翻转回四色");
    await goldToggle.click();
    assert.equal(await goldToggle.getAttribute("data-color"),"gray","再次一键翻转为灰度");
    const markRow = layers.locator('.layer-row[data-layer-index="0"]');
    const markPin = markRow.locator(".layer-pin");
    const markCheck = markRow.locator(".layer-export-input");
    assert.equal(await markPin.getAttribute("aria-pressed"),"true","印刷标记应默认常驻");
    assert.ok(await markRow.evaluate(e => e.classList.contains("is-carry")),"常驻图层需高亮");
    assert.equal(await markCheck.isChecked(),false,"点亮常驻图钉时取消导出");
    assert.equal(await markCheck.isVisible(),false,"常驻图层隐藏复选框");
    assert.ok(await markCheck.isDisabled(),"常驻图层禁用复选框");
    assert.equal(await markRow.locator(".color-toggle").isVisible(),false,"常驻图层不显示色彩胶囊");
    await markPin.click();
    assert.equal(await markPin.getAttribute("aria-pressed"),"false");
    assert.ok(await markCheck.isVisible() && await markCheck.isEnabled(),"取消常驻后恢复复选框");
    await layers.locator("html").evaluate(el => el.setAttribute("data-ui-export-doc", "reordered"));
    await layers.locator("#ex-refresh").click();
    await layers.locator('.layer-row[data-layer-index="1"] .layer-pin[data-layer-name="印刷标记"]').waitFor();
    const movedMarkPin = layers.locator('.layer-pin[data-layer-name="印刷标记"]');
    assert.equal(await movedMarkPin.getAttribute("aria-pressed"),"false","图层重排后应保留手动取消常驻");
    const movedMarkCheck = layers.locator('.layer-row[data-layer-index="1"] .layer-export-input');
    await movedMarkCheck.check();
    await movedMarkPin.click();
    assert.equal(await movedMarkCheck.isChecked(), false);
    assert.equal(await movedMarkCheck.isVisible(), false);
    assert.equal(await movedMarkCheck.isDisabled(), true);
    assert.ok(await layers.locator("#export-run").evaluate(button => {
      const rect = button.getBoundingClientRect();
      const text = document.createRange();
      text.selectNodeContents(button);
      return rect.height <= 32 && rect.left >= 0 && rect.right <= innerWidth && text.getClientRects().length === 1;
    }),"窄窗长提示下开始导出保持单行且按钮完整可见");
    await layers.screenshot({path:path.join(shots,"redesign-export-layers-selected-272-light.png")});
    await layers.setViewportSize({width:348,height:648});
    assert.equal(await layers.locator("#ex-tab-layers").getAttribute("aria-selected"),"true");
    assert.equal(await jpg.getAttribute("aria-checked"),"true");
    assert.equal(await layers.locator("#ex-layer-scope").inputValue(),"active");
    assert.ok(await goldRow.locator(".layer-export-input").isChecked());
    assert.equal(await goldToggle.getAttribute("data-color"),"gray");
    assert.equal(await movedMarkPin.getAttribute("aria-pressed"),"true");
    assert.ok((await layers.locator("#ex-foot-hint").textContent()).includes("常驻：印刷标记"),"图层页脚应显示具体常驻图层名");
    await layers.locator("#export-run").click();
    await layers.waitForFunction(() => document.getElementById("export-status").textContent.includes("已导出"));
    const layerReq = JSON.parse(await layers.evaluate(() => document.documentElement.getAttribute("data-ui-export")));
    assert.deepEqual(layerReq.cmyk.boards,[],"图层页签导出不得带出画板四色勾选项");
    assert.deepEqual(layerReq.gray.boards,[],"图层页签导出不得带出画板灰度勾选项");
    assert.deepEqual(layerReq.carryLayers,[1],"常驻图层使用重排后的索引");
    assert.equal(layerReq.layerExport.format,"jpg");
    assert.equal(layerReq.layerExport.antialias,"优化文字");
    assert.equal(layerReq.layerExport.scope,"active");
    assert.deepEqual(layerReq.layerExport.layers,[{index:2,name:"烫金",color:"gray"}],"按图层导出参数");
    // 切回画板: 先前画板勾选与色彩状态仍在，页脚不含常驻提示，且提交时按四色/灰度分流。
    await layers.locator("#ex-tab-boards").click();
    await layers.locator("#ex-panel-boards").waitFor({state:"visible"});
    assert.ok(await firstBoardCheck.isChecked(),"切回画板应保留画板勾选");
    assert.equal((await layers.locator("#ex-foot-hint").textContent()).includes("常驻"),false,"画板页脚不应显示常驻提示");
    await layers.locator("#export-run").click();
    await layers.waitForFunction(() => document.getElementById("export-status").textContent.includes("已导出"));
    const boardReq = JSON.parse(await layers.evaluate(() => document.documentElement.getAttribute("data-ui-export")));
    assert.equal(boardReq.cmyk.boards.length,1,"普通画板应分流到 cmyk 通道");
    assert.equal(boardReq.gray.boards.length,1,"工艺画板应分流到 gray 通道");
    assert.equal(boardReq.cmyk.antialias,"优化文字");
    assert.equal(boardReq.gray.antialias,"优化文字");
    assert.deepEqual(boardReq.layerExport.layers,[],"画板页签导出不得带出图层勾选项");
    assert.deepEqual(boardReq.carryLayers,[],"画板导出不携带常驻图层");
    await layers.locator("#ex-tab-layers").click();
    await movedMarkPin.click();
    await layers.locator("html").evaluate(el => el.setAttribute("data-ui-export-doc", "new-doc"));
    await layers.locator("#ex-refresh").click();
    const nanoToggle = layers.locator('#ex-layer-list .layer-row').filter({hasText:"纳米"}).locator(".color-toggle");
    assert.equal(await nanoToggle.getAttribute("data-color"), "gray", "纳米图层应默认灰度");
    assert.equal(await movedMarkPin.getAttribute("aria-pressed"), "true", "切换到同名的另一份文档后重新预钉");
    await layers.close();
    // 条码页：自定义下拉键盘可达、切页关菜单、错误态 .err、导出联动与窄窗尺寸。
    const bc = await browser.newPage({viewport:{width:340,height:520}});
    await routeAssets(bc);
    await bc.addInitScript(mock);
    await bc.goto("http://local.test/index.html#barcode");
    await bc.waitForFunction(() => {
      const sel = document.getElementById("bc-ruler");
      return sel && sel._ylWrap && document.getElementById("bc-status").textContent.length > 0;
    });
    await bc.evaluate(() => {
      window.__rulerChanges = 0;
      document.getElementById("bc-ruler").addEventListener("change", () => { window.__rulerChanges++; });
    });
    const rsel = bc.locator("#bc-ruler");
    await rsel.focus();
    await rsel.press("ArrowDown");
    assert.equal(await bc.locator(".yl-select-menu").isVisible(), true, "方向键打开自定义下拉");
    await rsel.press("ArrowDown");
    await rsel.press("Enter");
    assert.equal(await bc.locator(".yl-select-menu").isVisible(), false, "Enter 提交并关闭下拉");
    assert.equal(await bc.evaluate(() => window.__rulerChanges), 1, "Enter 选择触发一次 change");
    await rsel.press("ArrowDown");
    assert.equal(await bc.locator(".yl-select-menu").isVisible(), true);
    await rsel.press("Escape");
    assert.equal(await bc.locator(".yl-select-menu").isVisible(), false, "Escape 关闭下拉");
    await rsel.press("ArrowDown");
    assert.equal(await bc.locator(".yl-select-menu").isVisible(), true);
    await bc.evaluate(() => { location.hash = "marks"; });
    await bc.waitForFunction(() => document.querySelector(".yl-select-menu").hidden === true);
    await bc.evaluate(() => { location.hash = "barcode"; });
    await bc.waitForFunction(() => !document.getElementById("view-barcode").hidden);
    // 错误状态使用 .err 类
    await bc.locator("#bc-content").fill("");
    assert.ok(await bc.locator("#bc-status").evaluate(el => el.classList.contains("err")), "无内容错误应使用 status err 类");
    await bc.locator("#bc-content").fill("ABC-123");
    assert.equal(await bc.locator("#bc-status").evaluate(el => el.classList.contains("err")), false, "有效内容清除 err 类");
    // 导出页：列数/间距在文件排版模式可见、模式/格式联动、窄窗尺寸
    await bc.locator("#bc-tab-export").click();
    await bc.locator("#bc-panel-export").waitFor({state:"visible"});
    await bc.locator('#bc-dest .seg-btn[data-value="file"]').click();
    assert.equal(await bc.locator("#bc-layout-grid-row").isVisible(), true, "文件排版导出应显示列数/间距");
    await bc.locator("#bc-exp-mode").selectOption("single");
    assert.equal(await bc.locator("#bc-layout-grid-row").isVisible(), false, "文件单文件模式应隐藏列数/间距");
    await bc.locator("#bc-exp-fmt").selectOption("xlsx");
    assert.equal(await bc.locator("#bc-exp-mode").inputValue(), "excel", "选择 xlsx 自动切到表格导出");
    await bc.locator("#bc-exp-mode").selectOption("layout");
    assert.equal(await bc.locator("#bc-exp-fmt").inputValue(), "pdf", "切回排版导出自动离开 xlsx");
    await bc.locator("#bc-exp-mode").selectOption("onepage");
    assert.equal(await bc.locator("#bc-exp-fmt").inputValue(), "pdf", "一页一码强制 PDF");
    await bc.locator("#bc-exp-size-mode").selectOption("custom");
    await bc.locator("#bc-exp-fit-row").waitFor({state:"visible"});
    const fitWidth = await bc.locator('.yl-select[data-for="bc-exp-fit"]').evaluate(el => el.getBoundingClientRect().width);
    assert.equal(Math.round(fitWidth),136,"340px 窄窗下填充方式选择器宽 136px");
    // 条码页签与分段键盘可达
    await bc.locator("#bc-tab-data").focus();
    await bc.locator("#bc-tab-data").press("ArrowRight");
    assert.equal(await bc.locator("#bc-tab-style").getAttribute("aria-selected"), "true", "方向键切换条码页签");
    const cmBtn = bc.locator('#bc-color-mode .seg-btn[data-value="k100"]');
    await cmBtn.focus();
    await cmBtn.press("ArrowRight");
    assert.equal(await bc.locator('#bc-color-mode .seg-btn[data-value="custom"]').getAttribute("aria-checked"), "true", "方向键切换色彩分段");
    await bc.close();
    console.log(count + "/" + sizes.length * surfaces.length * 2 + " 布局检查通过（模拟桥）");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
