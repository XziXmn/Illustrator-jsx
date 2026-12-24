// 不启动 Illustrator，验证 dispatch.jsx 的图层/活动画板检查及快速导出工艺tiff.jsx 的按图层导出、常驻图层、JPG 两步任务与异常恢复。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");

const dispatchPath = path.resolve(__dirname, "../../host/dispatch.jsx");
const exportScriptPath = path.resolve(__dirname, "../../../快速导出工艺tif/快速导出工艺tiff.jsx");
const dispatchCode = fs.readFileSync(dispatchPath, "utf8");
const exportCode = fs.readFileSync(exportScriptPath, "utf8");

function makeScriptUiStub() {
  function makeNode(type, text) {
    const node = {
      type: type || "group",
      text: text || "",
      value: false,
      selection: 0,
      items: [],
      children: [],
      preferredSize: { width: 0, height: 0 },
      margins: 0,
      spacing: 0,
      orientation: "row",
      alignChildren: ["left", "top"],
      alignment: null,
      minimumSize: null,
      add(kind, _bounds, label, props) {
        const cleanKind = String(kind || "").split(" ")[0];
        const child = makeNode(cleanKind, label || (props && props.text) || "");
        if (props && Array.isArray(props.items)) {
          child.items = props.items.map((t) => ({ text: String(t) }));
          child.selection = child.items[0] || null;
        }
        node.children.push(child);
        return child;
      },
      show() {
        return 1;
      },
      close() {}
    };
    return node;
  }
  return function Window(_type, title) {
    return makeNode("dialog", title || "");
  };
}

function createHostEnv(options) {
  const opts = options || {};
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "yunli-export-host-"));
  const outDir = path.join(tmpRoot, "out");
  fs.mkdirSync(outDir, { recursive: true });

  const layerState = [
    { name: "底图", visible: true, locked: false },
    { name: "白墨", visible: false, locked: false },
    { name: "印刷标记", visible: false, locked: true },
    { name: "烫金", visible: true, locked: false }
  ];
  const boards = [
    { name: "正面", artboardRect: [0, 300, 600, 0] },
    { name: "背面", artboardRect: [0, 600, 300, 0] }
  ];
  let activeAb = typeof opts.activeArtboard === "number" ? opts.activeArtboard : 1;
  boards.getActiveArtboardIndex = () => activeAb;
  boards.setActiveArtboardIndex = (idx) => {
    activeAb = idx;
  };

  const exportCalls = [];
  let callCounter = 0;

  function MockFile(p) {
    if (!(this instanceof MockFile)) return new MockFile(p);
    this.fsName = String(p || "");
    this.path = this.fsName;
    this.fullName = this.fsName;
    this.name = path.basename(this.fsName);
  }
  Object.defineProperty(MockFile.prototype, "exists", {
    get() { return this.fsName === exportScriptPath || fs.existsSync(this.fsName); }
  });
  MockFile.prototype.open = function () { return true; };
  MockFile.prototype.writeln = function () {};
  MockFile.prototype.close = function () {};

  function MockFolder(p) {
    if (!(this instanceof MockFolder)) return new MockFolder(p);
    this.fsName = String(p || "");
  }
  Object.defineProperty(MockFolder.prototype, "exists", {
    get() { return fs.existsSync(this.fsName); }
  });
  MockFolder.prototype.create = function () {
    fs.mkdirSync(this.fsName, { recursive: true });
    return true;
  };
  MockFolder.prototype.getFiles = function (pattern) {
    if (!fs.existsSync(this.fsName)) return [];
    const files = fs.readdirSync(this.fsName);
    return files
      .filter((f) => !pattern || (pattern === "*.tif" ? f.toLowerCase().endsWith(".tif") : true))
      .map((f) => new MockFile(path.join(this.fsName, f)));
  };
  const docsDir = path.join(tmpRoot, "docs");
  fs.mkdirSync(docsDir, { recursive: true });
  MockFolder.desktop = new MockFolder(outDir);
  MockFolder.myDocuments = new MockFolder(docsDir);
  MockFolder.temp = new MockFolder(tmpRoot);

  const doc = {
    name: "测试稿件.ai",
    artboards: boards,
    layers: layerState,
    swatches: [],
    spots: [{ name: "白墨", colorType: "SPOT" }],
    selection: [],
    exportFile(file, type, exportOptions) {
      callCounter++;
      exportCalls.push({
        callIndex: callCounter,
        file: file.fsName,
        type,
        options: { ...exportOptions },
        activeArtboard: activeAb,
        visibleLayers: layerState.map((l) => l.visible)
      });
      if (opts.failOnCall && callCounter === opts.failOnCall) {
        throw new Error("模拟 exportFile 中途异常");
      }
      // 模拟 Illustrator 在指定目录写入文件（供 jpgTempDir getFiles("*.tif") 检测）
      const dir = path.dirname(file.fsName);
      if (fs.existsSync(dir)) {
        const stem = path.basename(file.fsName, path.extname(file.fsName));
        const ext = type === "TIFF" ? ".tif" : path.extname(file.fsName);
        const ab1 = parseInt(String(exportOptions.artboardRange || "1"), 10) || 1;
        const abSuffix = boards[ab1 - 1] ? "_" + boards[ab1 - 1].name : "";
        fs.writeFileSync(path.join(dir, stem + abSuffix + ext), "MOCK");
      }
    }
  };

  const context = {
    $: {
      global: {},
      evalFile(file) {
        const target = file && file.fsName ? file.fsName : String(file);
        if (target.endsWith("/export.jsx") || target === exportScriptPath) {
          vm.runInNewContext(exportCode, context);
        }
      }
    },
    YUNLI_HOST_DIR: path.dirname(exportScriptPath),
    app: {
      documents: [doc],
      activeDocument: doc
    },
    activeDocument: doc,
    File: MockFile,
    Folder: MockFolder,
    Window: makeScriptUiStub(),
    ColorModel: { REGISTRATION: "REGISTRATION", SPOT: "SPOT" },
    ImageColorSpace: { CMYK: "CMYK", GrayScale: "GrayScale" },
    AntiAliasingMethod: { None: "None", ARTOPTIMIZED: "ARTOPTIMIZED", TYPEOPTIMIZED: "TYPEOPTIMIZED" },
    TIFFByteOrder: { IBMPC: "IBMPC" },
    ExportType: {
      TIFF: "TIFF",
      PHOTOSHOP: "PHOTOSHOP",
      JPEG: "JPEG",
      PNG24: "PNG24"
    },
    ExportOptionsTIFF: function () {},
    ExportOptionsPhotoshop: function () {},
    ExportOptionsJPEG: function () {},
    ExportOptionsPNG24: function () {},
    DocumentFill: { TRANSPARENT: "TRANSPARENT" },
    alert(msg) {
      throw new Error("unexpected alert: " + msg);
    },
    parseInt,
    isFinite,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Math,
    Error,
    encodeURIComponent,
    decodeURIComponent,
    JSON
  };
  context.$.evalFile = function (file) {
    const target = file && file.fsName ? file.fsName : String(file);
    if (target.endsWith("export.jsx") || target === exportScriptPath) {
      vm.runInNewContext(exportCode, context);
    }
  };

  return {
    tmpRoot,
    outDir,
    layerState,
    boards,
    doc,
    exportCalls,
    context,
    cleanup() {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  };
}

// 1. 验证 dispatch.jsx inspect() 返回 layers 与 activeArtboard
const plain = (v) => JSON.parse(JSON.stringify(v));
{
  const env = createHostEnv({ activeArtboard: 1 });
  try {
    vm.runInNewContext(dispatchCode, env.context);
    const info = plain(env.context.YunLiTools.inspect());
    assert.equal(info.activeArtboard, 1);
    assert.equal(info.layers.length, 4);
    assert.deepEqual(info.layers[0], { index: 0, name: "底图", visible: true, locked: false });
    assert.deepEqual(info.layers[2], { index: 2, name: "印刷标记", visible: false, locked: true });
  } finally {
    env.cleanup();
  }
}

// 2. 按图层导出 TIFF：校验可见图层隔离、常驻图层强制可见、文件名不重复拼接画板名、scope="all"
{
  const env = createHostEnv({ activeArtboard: 1 });
  try {
    env.context.$.global.YUNLI_EXPORT = {
      folder: env.outDir,
      carryLayers: [2],
      layerExport: {
        format: "tif",
        ppi: 360,
        antialias: "优化文字",
        scope: "all",
        layers: [
          { index: 0, name: "底图", color: "cmyk" },
          { index: 1, name: "白墨", color: "gray" }
        ]
      }
    };
    vm.runInNewContext(exportCode, env.context);
    assert.equal(env.exportCalls.length, 4);

    // 第1组（底图）：仅底图(0)与常驻印刷标记(2)可见
    assert.deepEqual(plain(env.exportCalls[0].visibleLayers), [true, false, true, false]);
    assert.equal(path.resolve(env.exportCalls[0].file), path.resolve(env.outDir, "测试稿件_底图.tif"));
    assert.equal(String(env.exportCalls[0].options.artboardRange), "1");
    assert.equal(env.exportCalls[0].options.imageColorSpace, "CMYK");
    assert.equal(String(env.exportCalls[1].options.artboardRange), "2");

    // 第2组（白墨）：仅白墨(1)与常驻印刷标记(2)可见
    assert.deepEqual(plain(env.exportCalls[2].visibleLayers), [false, true, true, false]);
    assert.equal(path.resolve(env.exportCalls[2].file), path.resolve(env.outDir, "测试稿件_白墨.tif"));
    assert.equal(env.exportCalls[2].options.imageColorSpace, "GrayScale");

    // 结束后完整恢复图层可见性与活动画板
    assert.deepEqual(env.layerState.map((l) => l.visible), [true, false, false, true]);
    assert.equal(env.boards.getActiveArtboardIndex(), 1);
  } finally {
    env.cleanup();
  }
}

// 3. 按图层导出 PSD：校验 ExportType.PHOTOSHOP、Boolean antiAliasing、writeLayers、scope="1"
{
  const env = createHostEnv({ activeArtboard: 0 });
  try {
    env.context.$.global.YUNLI_EXPORT = {
      folder: env.outDir,
      carryLayers: [],
      layerExport: {
        format: "psd",
        ppi: 300,
        antialias: "优化文字",
        scope: "1",
        layers: [
          { index: 1, name: "白墨", color: "gray" }
        ]
      }
    };
    vm.runInNewContext(exportCode, env.context);
    assert.equal(env.exportCalls.length, 1);
    const call = env.exportCalls[0];
    assert.equal(call.type, "PHOTOSHOP");
    assert.equal(path.resolve(call.file), path.resolve(env.outDir, "测试稿件_白墨.psd"));
    assert.equal(typeof call.options.antiAliasing, "boolean");
    assert.equal(call.options.antiAliasing, true);
    assert.equal(call.options.writeLayers, true);
    assert.equal(call.options.imageColorSpace, "GrayScale");
    assert.equal(String(call.options.artboardRange), "2");
    assert.equal(env.boards.getActiveArtboardIndex(), 0);
  } finally {
    env.cleanup();
  }
}

// 4. 按图层导出 JPG（600 PPI + jpgTempDir）+ 同时导出画板 + 常驻图层 + scope="active"
{
  const env = createHostEnv({ activeArtboard: 1 });
  const jpgTempDir = path.join(env.tmpRoot, "jpg-tmp");
  fs.mkdirSync(jpgTempDir, { recursive: true });
  try {
    env.context.$.global.YUNLI_EXPORT = {
      folder: env.outDir,
      jpgTempDir,
      carryLayers: [2],
      cmyk: {
        ppi: 360,
        antialias: "优化文字",
        lzw: true,
        boards: [{ name: "正面", process: "无" }]
      },
      layerExport: {
        format: "jpg",
        ppi: 600,
        antialias: "无",
        scope: "active",
        layers: [
          { index: 0, name: "底图", color: "cmyk" }
        ]
      }
    };
    vm.runInNewContext(exportCode, env.context);
    assert.equal(env.exportCalls.length, 2);

    // 先画板导出：常驻图层(2)强制可见
    assert.equal(env.exportCalls[0].type, "TIFF");
    assert.equal(env.exportCalls[0].visibleLayers[2], true);

    // 再按图层 JPG 导出（通过临时 TIFF，不使用 ExportOptionsJPEG）
    assert.equal(env.exportCalls[1].type, "TIFF");
    assert.equal(env.exportCalls[1].options.resolution, 600);
    assert.equal(String(env.exportCalls[1].options.artboardRange), "2"); // activeArtboard=1 => ab1=2
    assert.deepEqual(plain(env.exportCalls[1].visibleLayers), [true, false, true, false]);

    const res = env.context.$.global.YUNLI_EXPORT_RESULT;
    assert.ok(res && res.done);
    assert.equal(res.count, 2);
    assert.equal(res.jpgJobs.length, 1);
    assert.equal(res.jpgJobs[0].ppi, 600);
    assert.equal(res.jpgJobs[0].color, "cmyk");
    assert.equal(path.resolve(res.jpgJobs[0].targetJpg), path.resolve(env.outDir, "测试稿件_底图_背面.jpg"));
    assert.ok(fs.existsSync(res.jpgJobs[0].tempTif));

    assert.deepEqual(env.layerState.map((l) => l.visible), [true, false, false, true]);
    assert.equal(env.boards.getActiveArtboardIndex(), 1);
  } finally {
    env.cleanup();
  }
}

// 5. 中途抛异常时，必须完整恢复初始图层可见性与原活动画板
{
  const env = createHostEnv({ activeArtboard: 1, failOnCall: 2 });
  try {
    env.context.$.global.YUNLI_EXPORT = {
      folder: env.outDir,
      carryLayers: [2],
      layerExport: {
        format: "tif",
        ppi: 360,
        antialias: "优化文字",
        scope: "all",
        layers: [
          { index: 0, name: "底图", color: "cmyk" },
          { index: 1, name: "白墨", color: "gray" }
        ]
      }
    };
    assert.throws(() => vm.runInNewContext(exportCode, env.context), /模拟 exportFile 中途异常/);
    assert.deepEqual(env.layerState.map((l) => l.visible), [true, false, false, true], "异常后必须恢复所有图层可见性");
    assert.equal(env.boards.getActiveArtboardIndex(), 1, "异常后必须恢复原活动画板");
  } finally {
    env.cleanup();
  }
}

// 6. 同名画板双选：按 index 逐项导出，输出基名追加 _abN 防覆盖
{
  const env = createHostEnv({ activeArtboard: 0 });
  try {
    env.boards[1].name = "正面";
    env.context.$.global.YUNLI_EXPORT = {
      folder: env.outDir,
      carryLayers: [],
      cmyk: {
        ppi: 360,
        antialias: "优化文字",
        lzw: true,
        boards: [
          { index: 0, name: "正面", process: "无" },
          { index: 1, name: "正面", process: "无" }
        ]
      }
    };
    vm.runInNewContext(exportCode, env.context);
    assert.equal(env.exportCalls.length, 2, "同名画板应导出 2 次");
    assert.equal(String(env.exportCalls[0].options.artboardRange), "1");
    assert.equal(String(env.exportCalls[1].options.artboardRange), "2");
    assert.equal(path.basename(env.exportCalls[0].file), "测试稿件_ab1.tif");
    assert.equal(path.basename(env.exportCalls[1].file), "测试稿件_ab2.tif");
  } finally {
    env.cleanup();
  }
}

// 7. 按图层导出 scope 越界必须报错并恢复状态
{
  const env = createHostEnv({ activeArtboard: 1 });
  try {
    env.context.$.global.YUNLI_EXPORT = {
      folder: env.outDir,
      carryLayers: [2],
      layerExport: {
        format: "tif",
        ppi: 360,
        antialias: "优化文字",
        scope: "99",
        layers: [{ index: 1, name: "白墨", color: "gray" }]
      }
    };
    assert.throws(() => vm.runInNewContext(exportCode, env.context), /画板编号无效/);
    assert.equal(env.exportCalls.length, 0, "越界后不得调用 exportFile");
    assert.deepEqual(env.layerState.map((l) => l.visible), [true, false, false, true]);
    assert.equal(env.boards.getActiveArtboardIndex(), 1);
  } finally {
    env.cleanup();
  }
}

// 8. 大小写重名图层不覆盖、四色灰度同工艺名不覆盖、异常关闭 logFile
{
  const env = createHostEnv({ activeArtboard: 0 });
  try {
    let closedLogs = 0;
    const origOpen = env.context.File.prototype.open;
    const origClose = env.context.File.prototype.close;
    env.context.File.prototype.open = function () { return origOpen.apply(this, arguments); };
    env.context.File.prototype.close = function () { closedLogs++; return origClose.apply(this, arguments); };
    env.layerState[0].name = "Layer";
    env.layerState[1].name = "layer";
    env.context.$.global.YUNLI_EXPORT = {
      folder: env.outDir,
      log: true,
      carryLayers: [],
      cmyk: { ppi: 360, antialias: "优化文字", lzw: true, boards: [{ index: 0, name: "正面", process: "烫金" }] },
      gray: { ppi: 360, antialias: "优化文字", lzw: true, boards: [{ index: 1, name: "背面", process: "烫金" }] },
      layerExport: {
        format: "tif",
        ppi: 360,
        antialias: "优化文字",
        scope: "0",
        layers: [
          { index: 0, name: "Layer", color: "cmyk" },
          { index: 1, name: "layer", color: "gray" }
        ]
      }
    };
    vm.runInNewContext(exportCode, env.context);
    const names = env.exportCalls.map((c) => path.basename(c.file));
    const uniqueNames = new Set(names);
    assert.equal(uniqueNames.size, names.length, "输出文件名不得冲突覆盖: " + names.join(", "));
    assert.ok(names.some((n) => n.endsWith("_烫金_gray.tif")), "同工艺灰度应追加 _gray");
    assert.ok(closedLogs >= 1, "logFile 必须在 finally 中关闭");
  } finally {
    env.cleanup();
  }
}

// 9. dispatch.jsx spotSelectRun 必须遍历嵌套子图层
{
  const subPath = {
    typename: "PathItem",
    hidden: false,
    locked: false,
    guides: false,
    clipping: false,
    filled: true,
    stroked: false,
    selected: false,
    fillColor: { typename: "SpotColor", spot: { name: "白墨" }, tint: 50 }
  };
  const subLayer = { typename: "Layer", name: "子层", visible: true, locked: false, pageItems: [subPath], layers: [] };
  const topLayer = { typename: "Layer", name: "父层", visible: true, locked: false, pageItems: [], layers: [subLayer] };
  subLayer.parent = topLayer;
  subPath.layer = subLayer;
  subPath.parent = subLayer;
  const sdoc = {
    name: "子层测试.ai",
    layers: [topLayer],
    spots: [{ name: "白墨", colorType: "SPOT" }],
    selection: null
  };
  const sctx = {
    app: { documents: [sdoc], activeDocument: sdoc },
    ColorModel: { REGISTRATION: "REGISTRATION", SPOT: "SPOT" }
  };
  vm.runInNewContext(dispatchCode, sctx);
  const res = JSON.parse(sctx.YunLiTools.dispatch("spotSelectRun", encodeURIComponent(JSON.stringify({
    spot: "白墨", mode: "eq", percent: 50, matchFill: true, matchStroke: false
  }))));
  assert.equal(res.ok, true);
  assert.equal(res.data.matched, 1, "应命中嵌套子图层对象");
  assert.equal(subPath.selected, true);
}

console.log("按图层导出与常驻图层离线宿主测试通过");
