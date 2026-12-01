// 构建后执行：node tools/uitest/design-audit.cjs。默认使用模拟桥，不操作 Illustrator。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(path.join(process.env.APPDATA, "npm/node_modules/playwright"));
const root = path.resolve(__dirname, "../../dist/payload/assets/web");
const shots = path.join(__dirname, "shots");
const mock = fs.readFileSync(path.join(__dirname, "ui-preview.js"), "utf8");
const sizes = [[272,400],[348,648],[360,560],[460,640],[500,700],[640,400],[640,520],[1280,800]];
const surfaces = ["home","marks","export","export-layers","split","batchmask","spotselect","pdf","restore","overlay","merge"];
const mime = { ".html":"text/html", ".css":"text/css", ".js":"text/javascript", ".png":"image/png", ".wasm":"application/wasm" };
async function measure(page) {
  return page.evaluate(() => {
    const main = [...document.querySelectorAll("main")].find(e => !e.hidden);
    const footer = main.querySelector(".page-foot");
    const fields = [...main.querySelectorAll("input:not([type=checkbox]),select")].filter(e => e.getClientRects().length);
    const markPanes = [...document.querySelectorAll(".mark-pane")].map(e => e.getBoundingClientRect());
    const boardWorkspace = [document.getElementById("ex-board-params"), document.getElementById("ex-boards-section")].filter(Boolean).map(e => e.getBoundingClientRect());
    const layerWorkspace = [document.getElementById("ex-layer-params"), document.getElementById("ex-layers-section")].filter(Boolean).map(e => e.getBoundingClientRect());
    const boardsVisible = document.getElementById("ex-panel-boards") && !document.getElementById("ex-panel-boards").hidden;
    const layersVisible = document.getElementById("ex-panel-layers") && !document.getElementById("ex-panel-layers").hidden;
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
      badFields: fields.filter(e => { const r = e.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth + 1 || r.height < 25; }).map(e => e.id),
      footerVisible: !footer || footer.getBoundingClientRect().bottom <= innerHeight + 1,
      markSideBySide: main.id !== "view-marks" || (Math.abs(markPanes[0].top - markPanes[1].top) < 1 && markPanes[1].left >= markPanes[0].right),
      exportLayout: main.id !== "view-export" || !boardsVisible || (innerWidth < 600 ? boardWorkspace[1].top >= boardWorkspace[0].bottom : Math.abs(boardWorkspace[0].top - boardWorkspace[1].top) < 1 && boardWorkspace[1].left >= boardWorkspace[0].right),
      exportLayersLayout: main.id !== "view-export" || !layersVisible || (innerWidth < 600 ? layerWorkspace[1].top >= layerWorkspace[0].bottom : Math.abs(layerWorkspace[0].top - layerWorkspace[1].top) < 1 && layerWorkspace[1].left >= layerWorkspace[0].right),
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
      await page.goto("http://local.test/index.html#" + (font ? "fonts" : (surface === "export-layers" ? "export" : surface)));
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
      } else if (surface === "split") {
        await page.waitForFunction(() => !document.getElementById("split-run").disabled);
      } else if (surface === "batchmask") {
        await page.waitForFunction(() => !document.getElementById("bm-run").disabled);
      } else if (surface === "spotselect") {
        await page.waitForFunction(() => !document.getElementById("ss-run").disabled);
      } else await page.waitForFunction(() => !document.getElementById("marks-run").disabled);
      const result = await measure(page);
      const label = surface + " " + width + "x" + height + " " + theme;
      assert.equal(result.width,result.viewport,label + " 主区域宽度");
      assert.equal(result.homeItems,result.expectedItems,label + " 首页入口完整性");
      assert.equal(result.active,surface === "home" ? undefined : (font ? "fonts" : (surface === "export-layers" ? "export" : surface)),label + " 当前导航");
      assert.equal(result.heading,font ? "字体与文字" : {home:"工作台",marks:"印刷标记",export:"文件导出","export-layers":"文件导出",split:"图片分切",batchmask:"批量蒙版",spotselect:"专色选择",pdf:"PDF 转曲"}[surface],label + " 页面标题");
      assert.deepEqual(result.overflow,[],label + " 横向溢出");
      assert.deepEqual(result.badFields,[],label + " 控件裁剪或高度异常");
      assert.ok(result.footerVisible,label + " 操作栏可见");
      assert.ok(result.markSideBySide,label + " 标记必须保留左右分区");
      assert.ok(result.exportLayout,label + " 导出窄窗上下、宽窗左右");
      assert.ok(result.exportLayersLayout,label + " 按图层导出窄窗上下、宽窗左右");
      assert.ok(result.numericWidths.every(w => w >= 47 && w <= 53),label + " 数值框宽度应固定在 48–52px");
      if (surface === "marks") assert.ok(Math.abs(result.markPositionWidth - result.numericWidths[0]) < 1,label + " 位置选择器与数值框等宽");
      assert.equal(result.repeatedUnits,false,label + " 不重复标注 mm");
      assert.ok(result.toolHeights.every(h => h === 28),label + " 表单控件高度应统一为 28px");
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
    await bm.close();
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
    await layers.locator("#ex-layer-format").selectOption("jpg");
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
    await markPin.click();
    assert.equal(await markPin.getAttribute("aria-pressed"),"true","点击图钉应点亮常驻");
    assert.ok(await markRow.evaluate(e => e.classList.contains("is-carry")),"常驻图层需高亮");
    assert.equal(await markRow.locator(".color-toggle").isVisible(),false,"常驻图层不显示色彩胶囊");
    // 导出与常驻互斥
    await markRow.locator(".layer-export-input").check();
    assert.equal(await markPin.getAttribute("aria-pressed"),"false","勾选导出时取消常驻图钉");
    await markPin.click();
    assert.equal(await markRow.locator(".layer-export-input").isChecked(),false,"点亮常驻图钉时取消导出");
    await layers.setViewportSize({width:348,height:648});
    assert.equal(await layers.locator("#ex-tab-layers").getAttribute("aria-selected"),"true");
    assert.equal(await layers.locator("#ex-layer-format").inputValue(),"jpg");
    assert.equal(await layers.locator("#ex-layer-scope").inputValue(),"active");
    assert.ok(await goldRow.locator(".layer-export-input").isChecked());
    assert.equal(await goldToggle.getAttribute("data-color"),"gray");
    assert.equal(await markPin.getAttribute("aria-pressed"),"true");
    assert.ok((await layers.locator("#ex-foot-hint").textContent()).includes("常驻：印刷标记"),"图层页脚应显示具体常驻图层名");
    await layers.locator("#export-run").click();
    await layers.waitForFunction(() => document.getElementById("export-status").textContent.includes("已导出"));
    const layerReq = JSON.parse(await layers.evaluate(() => document.documentElement.getAttribute("data-ui-export")));
    assert.deepEqual(layerReq.cmyk.boards,[],"图层页签导出不得带出画板四色勾选项");
    assert.deepEqual(layerReq.gray.boards,[],"图层页签导出不得带出画板灰度勾选项");
    assert.deepEqual(layerReq.carryLayers,[0],"常驻图层索引");
    assert.equal(layerReq.layerExport.format,"jpg");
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
    assert.deepEqual(boardReq.layerExport.layers,[],"画板页签导出不得带出图层勾选项");
    assert.deepEqual(boardReq.carryLayers,[],"画板导出不携带常驻图层");
    await layers.close();
    console.log(count + "/" + sizes.length * surfaces.length * 2 + " 布局检查通过（模拟桥）");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
