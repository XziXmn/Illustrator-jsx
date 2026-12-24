/*
Code for Import https://scriptui.joonas.me 请(Triple click to select):
{"activeId":70,"items":{"item-0":{"id":0,"type":"Dialog","parentId":false,"style":{"text":"快速导出tiff","preferredSize":[0,0],"margins":10,"orientation":"column","spacing":10,"alignChildren":["left","top"],"varName":"","windowType":"Dialog","creationProps":{"su1PanelCoordinates":false,"maximizeButton":false,"minimizeButton":false,"independent":false,"closeButton":true,"borderless":false,"resizeable":false},"enabled":true}},"item-1":{"id":1,"type":"Panel","parentId":20,"style":{"text":"CMYK","preferredSize":[0,0],"margins":10,"orientation":"column","spacing":20,"alignChildren":["left","top"],"alignment":null,"varName":"cmykCustom","creationProps":{"borderStyle":"etched","su1PanelCoordinates":false},"enabled":true}},"item-20":{"id":20,"type":"Group","parentId":0,"style":{"preferredSize":[0,0],"margins":10,"orientation":"row","spacing":20,"alignChildren":["center","fill"],"alignment":null,"varName":null,"enabled":true}},"item-21":{"id":21,"type":"Panel","parentId":20,"style":{"text":"灰度","preferredSize":[0,0],"margins":10,"orientation":"column","spacing":20,"alignChildren":["left","top"],"alignment":null,"varName":"grayCustom","creationProps":{"borderStyle":"etched","su1PanelCoordinates":false},"enabled":true}},"item-22":{"id":22,"type":"StaticText","parentId":21,"style":{"text":"画板列表","justify":"left","preferredSize":[0,0],"alignment":null,"varName":"grayStaticText","helpTip":null,"softWrap":false,"creationProps":{"truncate":"none","multiline":false,"scrolling":false},"enabled":true}},"item-36":{"id":36,"type":"Group","parentId":0,"style":{"preferredSize":[0,0],"margins":0,"orientation":"row","spacing":10,"alignChildren":["left","top"],"alignment":"center","varName":null,"enabled":true}},"item-37":{"id":37,"type":"Button","parentId":36,"style":{"text":"确定","justify":"center","preferredSize":[0,0],"alignment":null,"varName":"ok","helpTip":null,"enabled":true}},"item-38":{"id":38,"type":"Button","parentId":36,"style":{"text":"取消","justify":"center","preferredSize":[0,0],"alignment":null,"varName":"cancel","helpTip":null,"enabled":true}},"item-39":{"id":39,"type":"Checkbox","parentId":20,"style":{"checked":false,"text":"生成日志","enabled":true,"varName":"logCheckbox"}},"item-40":{"id":40,"type":"Checkbox","parentId":21,"style":{"checked":false,"text":"全选","enabled":true,"varName":"graySelectAllCheck"}}}}
*/

	if (app.documents.length == 0) {
	    if ($.global.YUNLI_EXPORT) {
	        throw new Error("请先打开文档。");
	    }
	    alert("请先建立一个新文件", "错误");
	    app.documents.add();
	}

// DIALOG
// ======
var dialog = new Window("dialog");
    dialog.text = "快速导出工艺tiff";
    dialog.orientation = "column";
    dialog.alignChildren = ["left","top"];
    dialog.spacing = 10;
    dialog.margins = 10;

// GROUP1
// ======
var group1 = dialog.add("group", undefined, {name: "group1"});
    group1.orientation = "row";
    group1.alignChildren = ["left","top"];
    group1.spacing = 10;
    group1.margins = 0;
    group1.alignment = ["center","top"];

// PANEL1
// ======
var panel1 = group1.add("panel", undefined, undefined, {name: "panel1"});
    panel1.orientation = "row";
    panel1.alignChildren = ["left","center"];
    panel1.spacing = 10;
    panel1.margins = 10;

var statictext1 = panel1.add("statictext", undefined, undefined, {name: "statictext1"});
    statictext1.text = "导出路径：";

var ljInput = panel1.add('edittext {properties: {name: "ljInput"}}');
    ljInput.preferredSize.width = 150;
    ljInput.text = Folder.desktop;

var llButton = panel1.add("button", undefined, undefined, {name: "llButton"});
    llButton.text = "浏览";

var logCheckbox = panel1.add("checkbox", undefined, "生成日志");
    logCheckbox.value = false;

// GROUP3
// ======
var group3 = dialog.add("group", undefined, {name: "group3"});
    group3.orientation = "row";
    group3.alignChildren = ["center","fill"];
    group3.spacing = 20;
    group3.margins = 10;

// CMYKCUSTOM
// ==========
var cmykCustom = group3.add("panel", undefined, undefined, {name: "cmykCustom"});
    cmykCustom.text = "四色";
    cmykCustom.orientation = "column";
    cmykCustom.alignChildren = ["left","top"];
    cmykCustom.spacing = 20;
    cmykCustom.margins = 10;

// PANEL2
// ======
var panel2 = cmykCustom.add("panel", undefined, undefined, {name: "panel2"});
    panel2.text = "参数";
    panel2.orientation = "row";
    panel2.alignChildren = ["left","center"];
    panel2.spacing = 10;
    panel2.margins = 10;

var cmykCompression = panel2.add("checkbox", undefined, undefined, {name: "cmykCompression"});
    cmykCompression.text = "LZW压缩";
    cmykCompression.value = true;

var cmykAliasing = panel2.add("statictext", undefined, undefined, {name: "cmykAliasing"});
    cmykAliasing.text = "抗锯齿:";

var cmykAntiAliasing_array = ["无","-","优化图稿","-","优化文字"];
var cmykAntiAliasing = panel2.add("dropdownlist", undefined, undefined, {name: "cmykAntiAliasing", items: cmykAntiAliasing_array});
    cmykAntiAliasing.selection = 0;

var cmykPpiInput = panel2.add("statictext", undefined, undefined, {name: "cmykPpiInput"});
    cmykPpiInput.text = "PPI:";

var cmykPpi_array = ["72", "150", "300", "360", "600"];
var cmykPpi = panel2.add("dropdownlist", undefined, undefined, {name: "cmykPpi", items: cmykPpi_array});
    cmykPpi.selection = 3;
    cmykPpi.preferredSize.width = 70;

// CMYKCUSTOM
// ==========
var cmykStaticText = cmykCustom.add("statictext", undefined, undefined, {name: "cmykStaticText"});
    cmykStaticText.text = "选择画板：";

var cmykSelectGroup = cmykCustom.add("group");
    cmykSelectGroup.spacing = 5;
var cmykSelectAllCheck = cmykSelectGroup.add("checkbox", undefined, "全选");
cmykSelectAllCheck.value = false;

// GRAYCUSTOM
// ==========
var grayCustom = group3.add("panel", undefined, undefined, {name: "grayCustom"});
    grayCustom.text = "工艺";
    grayCustom.orientation = "column";
    grayCustom.alignChildren = ["left","top"];
    grayCustom.spacing = 20;
    grayCustom.margins = 10;

// PANEL3
// ======
var panel3 = grayCustom.add("panel", undefined, undefined, {name: "panel3"});
    panel3.text = "参数";
    panel3.orientation = "row";
    panel3.alignChildren = ["left","center"];
    panel3.spacing = 10;
    panel3.margins = 10;

var grayCompression = panel3.add("checkbox", undefined, undefined, {name: "grayCompression"});
    grayCompression.text = "LZW压缩";
    grayCompression.value = true;

var grayAliasing = panel3.add("statictext", undefined, undefined, {name: "grayAliasing"});
    grayAliasing.text = "抗锯齿:";

var grayAntiAliasing_array = ["无","-","优化图稿","-","优化文字"];
var grayAntiAliasing = panel3.add("dropdownlist", undefined, undefined, {name: "grayAntiAliasing", items: grayAntiAliasing_array});
    grayAntiAliasing.selection = 0;

var grayPpiInput = panel3.add("statictext", undefined, undefined, {name: "grayPpiInput"});
    grayPpiInput.text = "PPI:";

var grayPpi_array = ["72", "150", "300", "360", "600"];
var grayPpi = panel3.add("dropdownlist", undefined, undefined, {name: "grayPpi", items: grayPpi_array});
    grayPpi.selection = 3;
    grayPpi.preferredSize.width = 70;

// GRAYCUSTOM
// ==========
var grayStaticText = grayCustom.add("statictext", undefined, undefined, {name: "grayStaticText"});
    grayStaticText.text = "选择画板：";

var graySelectGroup = grayCustom.add("group");
    graySelectGroup.spacing = 5;
var graySelectAllCheck = graySelectGroup.add("checkbox", undefined, "全选");
graySelectAllCheck.value = false;

// GROUP4
// ======
var group4 = dialog.add("group", undefined, {name: "group4"});
    group4.orientation = "row";
    group4.alignChildren = ["left","top"];
    group4.spacing = 10;
    group4.margins = 0;
    group4.alignment = ["center","top"];

var ok = group4.add("button", undefined, undefined, {name: "ok"});
    ok.text = "导出";

var cancel = group4.add("button", undefined, undefined, {name: "cancel"});
    cancel.text = "取消";
cancel.onClick = function() {
    dialog.close(false);
}

var grayArtboardSet = {};
var cmykArtboardSet = {};
var grayProcessMap = {};
var cmykProcessMap = {};
var grayCheckboxArray = [];
var cmykCheckboxArray = [];
var thumbnailFileMap = {};
var doc = activeDocument;
var artboards = doc.artboards;
var docName = sanitizeExportName(doc.name.replace(/\.[^\.]+$/, "")) || "export";
// YunLi 面板调用时不弹窗, 错误直接回传面板
var yunliMode = false;
var yunliCarryLayers = [];
var yunliLayerExport = null;
var yunliJpgTempDir = null;
var yunliBoardEntries = null;

var scriptFile = new File($.fileName);
var scriptFolder = scriptFile.parent;

var logStream = false;
var logFile = null;

function log(msg) {
    if (logStream && logFile) logFile.writeln(msg);
}

var myDocs = new Folder(Folder.myDocuments.fsName);
var exportFolder = myDocs.fsName;
if (!exportFolder || exportFolder === "" || !myDocs.exists) {
    myDocs = new Folder("C:\\Users\\" + $.userName + "\\Documents");
    exportFolder = myDocs.fsName;
}
if (!exportFolder || exportFolder === "") {
    exportFolder = "C:\\Users\\" + $.userName + "\\Documents";
}
if (exportFolder.indexOf("\\\\") === 0) {
    exportFolder = "\\\\" + exportFolder.substring(2).replace(/[\/\\]+/g, "\\");
} else {
    exportFolder = exportFolder.replace(/[\/\\]+/g, "\\");
}
if (!exportFolder.match(/\\$/)) exportFolder += "\\";
exportFolder += "YM_AI_Scripts\\artboard_thumbnails\\";
log("缩略图目录: " + exportFolder);
if (!Folder(exportFolder).exists) Folder(exportFolder).create();

try {
    var oldFiles = Folder(exportFolder).getFiles("*.png");
    for (var f = 0; f < oldFiles.length; f++) {
        oldFiles[f].remove();
    }
    log("旧缩略图已清理");
} catch(e) {}

function showPreview(artboardName, highPath) {
    var thumbInfo = thumbnailFileMap[artboardName];
    var previewPath = highPath || (thumbInfo ? thumbInfo.high : null);

    var previewDialog = new Window("dialog", "预览: " + artboardName);
    previewDialog.orientation = "column";
    previewDialog.alignChildren = "center";

    var imgFile = new File(previewPath);
    if (imgFile.exists) {
        var img = previewDialog.add("image", undefined, imgFile);
        var maxSize = 600;
        img.maximumSize = [maxSize, maxSize];
    } else {
        previewDialog.add("statictext", undefined, "预览图片不存在: " + previewPath);
    }

    var btnRow = previewDialog.add("group");
    btnRow.orientation = "row";
    var closeBtn = btnRow.add("button", undefined, "关闭");
    closeBtn.onClick = function() {
        previewDialog.close();
    };

    previewDialog.layout.layout(true);
    previewDialog.show();
}

function loadSettings() {
    var configFile = new File(exportFolder + "..\\settings.txt");
    if (configFile.exists) {
        try {
            configFile.open("r");
            var content = configFile.read();
            configFile.close();
            if (content.indexOf("log=true") >= 0) {
                return true;
            }
        } catch(e) {}
    }
    return false;
}

logCheckbox.value = loadSettings();

function saveSettings(enableLog) {
    var configFile = new File(exportFolder + "..\\settings.txt");
    try {
        configFile.open("w");
        configFile.writeln("log=" + enableLog);
        configFile.close();
    } catch(e) {}
}

function initLog() {
    if (logCheckbox.value) {
        // YunLi 面板路径下脚本位于安装目录(Program Files),写日志会因 UAC 静默失败,改写文档目录
        var logDir = yunliMode ? (Folder.myDocuments.fsName + "\\YM_AI_Scripts") : scriptFolder.fsName;
        var logFolder = new Folder(logDir);
        if (!logFolder.exists) { try { logFolder.create(); } catch (eLd) {} }
        logFile = new File(logDir + "\\export_log.txt");
        logStream = logFile.open("a");
        if (logStream) {
            logFile.writeln("=== 导出开始: " + new Date().toLocaleString() + " ===");
            logFile.writeln("文档: " + doc.name);
        }
    }
}

log("========== 导出UV机TIFF ==========");
log("文档: " + doc.name);
log("画板数量: " + doc.artboards.length);
log("日志启用: " + (logCheckbox.value ? "是" : "否"));

	if (!$.global.YUNLI_EXPORT) initLog();



function preloadThumbnailsSync() {
    var previewItems = [];
    var maxThumbSize = 36;
    var maxPreviewSize = 600;

    for (var i = 0; i < doc.artboards.length; i++) {
        doc.artboards.setActiveArtboardIndex(i);
        var artboard = doc.artboards[i];
        var previewPath = null;
        var previewHighPath = null;
        var randomNum = new Date().getTime();

        var artboardRect = artboard.artboardRect;
        var artboardWidth = artboardRect[2] - artboardRect[0];
        var artboardHeight = Math.abs(artboardRect[3] - artboardRect[1]);

        var thumbScale = Math.min(maxThumbSize / artboardWidth, maxThumbSize / artboardHeight) * 100;
        var previewScale = Math.min(maxPreviewSize / artboardWidth, maxPreviewSize / artboardHeight) * 100;

        try {
            previewPath = exportFolder + "preview_" + i + "_" + randomNum + ".png";
            var previewOptions = new ExportOptionsPNG24();
            previewOptions.transparency = false;
            previewOptions.artBoardClipping = true;
            previewOptions.horizontalScale = thumbScale;
            previewOptions.verticalScale = thumbScale;
            doc.exportFile(new File(previewPath), ExportType.PNG24, previewOptions);
            log("缩略图已导出: " + previewPath + " (缩放: " + thumbScale + "%)");

            previewHighPath = exportFolder + "preview_high_" + i + "_" + randomNum + ".png";
            var previewHighOptions = new ExportOptionsPNG24();
            previewHighOptions.transparency = false;
            previewHighOptions.artBoardClipping = true;
            previewHighOptions.horizontalScale = previewScale;
            previewHighOptions.verticalScale = previewScale;
            doc.exportFile(new File(previewHighPath), ExportType.PNG24, previewHighOptions);
            log("高清预览图已导出: " + previewHighPath + " (缩放: " + previewScale + "%)");
        } catch (e) {
            log("缩略图导出失败: " + artboard.name + " - " + e.message);
            previewPath = null;
            previewHighPath = null;
        }

        thumbnailFileMap[artboard.name] = { thumb: previewPath, high: previewHighPath };
        previewItems.push({ artboard: artboard, imgPath: previewPath, highPath: previewHighPath });
    }
    return previewItems;
}

function buildArtboardOptions(previewItems) {
    for (var i = 0; i < previewItems.length; i++) {
        addThumbnailToUI(previewItems[i].artboard, previewItems[i].imgPath, previewItems[i].highPath);
    }
    dialog.layout.layout(true);
}
function addThumbnailToUI(artboard, imgPath, highPath) {
    var artboardName = artboard.name;

    var grayRow = grayCustom.add("group");
    grayRow.orientation = "row";
    grayRow.alignChildren = ["left", "center"];
    grayRow.spacing = 5;

    var grayCheckbox = grayRow.add("checkbox", undefined, artboardName);
    grayCheckbox.value = false;
    grayCheckbox.onClick = function() {
        if(this.value) {
            grayArtboardSet[this.text] = true;
        } else {
            delete grayArtboardSet[this.text];
            delete grayProcessMap[this.text];
        }
    };
    grayCheckboxArray.push(grayCheckbox);

    var grayProcessArray = ["无", "烫金", "烫银", "UV1", "UV2", "UV3", "UV4", "UV5"];
    var grayProcessDropdown = grayRow.add("dropdownlist", undefined, undefined, {items: grayProcessArray});
    grayProcessDropdown.selection = 0;
    grayProcessDropdown.preferredSize.width = 60;
    grayProcessDropdown.onChange = function() {
        if(grayCheckbox.value) {
            grayProcessMap[artboardName] = this.selection.text;
        }
    };

    var cmykRow = cmykCustom.add("group");
    cmykRow.orientation = "row";
    cmykRow.alignChildren = ["left", "center"];
    cmykRow.spacing = 5;

    var cmykCheckbox = cmykRow.add("checkbox", undefined, artboardName);
    cmykCheckbox.value = false;
    cmykCheckbox.onClick = function() {
        if(this.value) {
            cmykArtboardSet[this.text] = true;
        } else {
            delete cmykArtboardSet[this.text];
            delete cmykProcessMap[this.text];
        }
    };
    cmykCheckboxArray.push(cmykCheckbox);

    var cmykProcessArray = ["无", "烫金", "烫银", "UV1", "UV2", "UV3", "UV4", "UV5"];
    var cmykProcessDropdown = cmykRow.add("dropdownlist", undefined, undefined, {items: cmykProcessArray});
    cmykProcessDropdown.selection = 0;
    cmykProcessDropdown.preferredSize.width = 60;
    cmykProcessDropdown.onChange = function() {
        if(cmykCheckbox.value) {
            cmykProcessMap[artboardName] = this.selection.text;
        }
    };



    if (imgPath) {
        log("检查缩略图: " + imgPath);
        var imgFile = new File(imgPath);
        log("图片文件存在: " + imgFile.exists);
        if (imgFile.exists) {
            try {
                var uiImage = ScriptUI.newImage(imgFile);
                log("UI图片创建: " + (uiImage ? "成功" : "失败"));
                if (uiImage) {
                    (function(name, img, highImgPath) {
                        var thumbImage = grayRow.add("image", undefined, img);
                        thumbImage.size = [40, 40];
                        thumbImage.helpTip = "点击放大预览: " + name;
                        thumbImage.addEventListener("click", function() {
                            showPreview(name, highImgPath);
                        });
                    })(artboardName, uiImage, highPath);

                    (function(name, img, highImgPath) {
                        var thumbImage = cmykRow.add("image", undefined, img);
                        thumbImage.size = [40, 40];
                        thumbImage.helpTip = "点击放大预览: " + name;
                        thumbImage.addEventListener("click", function() {
                            showPreview(name, highImgPath);
                        });
                    })(artboardName, uiImage, highPath);
                }
            } catch(e) {
                log("缩略图加载错误: " + e.message);
            }
        }
    }
}

cmykSelectAllCheck.onClick = function() {
    if(this.value) {
        for (var i = 0; i < cmykCheckboxArray.length; i++) {
            cmykCheckboxArray[i].value = true;
            cmykArtboardSet[artboards[i].name] = true;
        }
    } else {
        for (var i = 0; i < cmykCheckboxArray.length; i++) {
            cmykCheckboxArray[i].value = false;
        }
        cmykArtboardSet = {};
    }
};

graySelectAllCheck.onClick = function() {
    if(this.value) {
        for (var i = 0; i < grayCheckboxArray.length; i++) {
            grayCheckboxArray[i].value = true;
            grayArtboardSet[artboards[i].name] = true;
        }
    } else {
        for (var i = 0; i < grayCheckboxArray.length; i++) {
            grayCheckboxArray[i].value = false;
        }
        grayArtboardSet = {};
    }
};

function cleanupTempFiles() {
    try {
        var thumbnailFolder = new Folder(exportFolder);
        if (thumbnailFolder.exists) {
            var files = thumbnailFolder.getFiles("*.png");
            for (var i = 0; i < files.length; i++) {
                files[i].remove();
            }
        }
    } catch(e) {}
}

llButton.onClick = function() {
    var folder = Folder.selectDialog("选择导出文件夹");
    if (!folder) {
        return;
    }
    ljInput.text = folder.fsName;
    ljInput.enabled = true;
}

ok.onClick = function() {
    function countKeys(obj) {
        var count = 0;
        for (var key in obj) {
            if (obj.hasOwnProperty(key)) count++;
        }
        return count;
    }
    var grayCount = countKeys(grayArtboardSet);
    var cmykCount = countKeys(cmykArtboardSet);
    if(ljInput.text === "") {
        alert("未选择导出文件夹！", "错误");
    } else {
        if(grayCount == 0 && cmykCount == 0) {
            alert("未选择画板！", "错误");
        } else {
            dialog.close(true);
        }
    }
}

// 快速导出 多个画板到单个TIFF 文件
function exportArtboardsToTIFF(resolution, artboardRange, imageColorSpace, filePath, antiAliasing, IZWCompression) {
    try {
        var exportOptions = new ExportOptionsTIFF();
        exportOptions.resolution = resolution;
        exportOptions.artboardRange = artboardRange;
        exportOptions.saveMultipleArtboards = true;
        exportOptions.imageColorSpace = imageColorSpace;
        exportOptions.antiAliasing = antiAliasing;
        exportOptions.LZWCompression = IZWCompression;

        doc.exportFile(filePath, ExportType.TIFF, exportOptions);
        return true;
    } catch(e) {
        if (yunliMode) throw e;
        alert("导出TIFF 失败: " + e.message, "错误");
        return false;
    }
}

function getAntiAliasing(value) {
    if(!value || value === "无") {
        return AntiAliasingMethod.None;
    } else if(value === "优化图稿") {
        return AntiAliasingMethod.ARTOPTIMIZED;
    } else if(value === "优化文字") {
        return AntiAliasingMethod.TYPEOPTIMIZED;
    } else {
        return AntiAliasingMethod.None;
    }
}

// 文件名安全化: 去掉 Windows 不允许的字符并兜底
function sanitizeExportName(value) {
    var text = String(value === null || value === undefined ? "" : value);
    text = text.replace(/[\\\/:\*\?"<>\|]+/g, "_").replace(/^\s+|\s+$/g, "");
    return text === "" ? "layer" : text;
}

// PSD 导出: antiAliasing 是布尔值, 与 TIFF 的 AntiAliasingMethod 枚举不同
function exportArtboardToPSD(resolution, artboardRange, imageColorSpace, filePath, antiAliasingText) {
    var options = new ExportOptionsPhotoshop();
    options.resolution = resolution;
    options.artboardRange = String(artboardRange);
    options.saveMultipleArtboards = true;
    options.imageColorSpace = imageColorSpace;
    options.antiAliasing = (antiAliasingText !== "无");
    options.writeLayers = true;
    options.editableText = true;
    options.maximumEditability = true;
    options.embedICCProfile = true;
    doc.exportFile(filePath, ExportType.PHOTOSHOP, options);
}

// JPG 直出兜底: ExportOptionsJPEG 无法指定色彩模式, 缩放大小的上限为 776.19%
function exportArtboardToJpgDirect(resolution, abIndex0, filePath, antiAliasingText) {
    var scalePct = Math.min(776.19, (Number(resolution) / 72.0) * 100.0);
    if (!isFinite(scalePct) || scalePct <= 0) scalePct = 100;
    var options = new ExportOptionsJPEG();
    options.artBoardClipping = true;
    options.qualitySetting = 100;
    options.optimization = true;
    options.antiAliasing = (antiAliasingText !== "无");
    options.horizontalScale = scalePct;
    options.verticalScale = scalePct;
    doc.artboards.setActiveArtboardIndex(abIndex0);
    doc.exportFile(filePath, ExportType.JPEG, options);
}

	function selectDropdownText(dropdown, text) {
	    var wanted = String(text);
	    var i;
	    for (i = 0; i < dropdown.items.length; i++) {
	        if (dropdown.items[i].text === wanted) {
	            dropdown.selection = i;
	            return;
	        }
	    }
	}
	function fillArtboardSet(set, map, boards) {
	    var i;
	    for (i = 0; i < boards.length; i++) {
	        if (!boards[i] || !boards[i].name) continue;
	        set[boards[i].name] = true;
	        map[boards[i].name] = boards[i].process || "无";
	    }
	}
	function countOwnKeys(obj) {
	    var count = 0;
	    var key;
	    for (key in obj) {
	        if (obj.hasOwnProperty(key)) count++;
	    }
	    return count;
	}
	// YunLi 面板传入参数时跳过缩略图和这个对话框，导出仍走下面原来的分组逻辑。
	function applyYunLiExport(raw) {
	    var p = raw || {};
	    var cmyk = p.cmyk || {};
	    var gray = p.gray || {};
	    if (!p.folder) throw new Error("未选择导出文件夹！");
	    ljInput.text = String(p.folder);
	    logCheckbox.value = !!p.log;
	    cmykCompression.value = cmyk.lzw !== false;
	    grayCompression.value = gray.lzw !== false;
	    selectDropdownText(cmykPpi, cmyk.ppi || "360");
	    selectDropdownText(grayPpi, gray.ppi || "360");
	    selectDropdownText(cmykAntiAliasing, cmyk.antialias || "无");
	    selectDropdownText(grayAntiAliasing, gray.antialias || "无");
	    cmykArtboardSet = {};
	    grayArtboardSet = {};
	    cmykProcessMap = {};
	    grayProcessMap = {};
	    fillArtboardSet(cmykArtboardSet, cmykProcessMap, cmyk.boards || []);
	    fillArtboardSet(grayArtboardSet, grayProcessMap, gray.boards || []);
    yunliBoardEntries = [];
    var yunliCmykBoardsRaw = cmyk.boards || [];
    var yunliGrayBoardsRaw = gray.boards || [];
    var yunliBoardLoop;
    for (yunliBoardLoop = 0; yunliBoardLoop < yunliCmykBoardsRaw.length; yunliBoardLoop++) {
        var yunliCmykItem = yunliCmykBoardsRaw[yunliBoardLoop];
        if (!yunliCmykItem || !yunliCmykItem.name) continue;
        var yunliCmykIdx = parseInt(yunliCmykItem.index, 10);
        if (!isFinite(yunliCmykIdx) || yunliCmykIdx < 0 || yunliCmykIdx >= artboards.length) yunliCmykIdx = -1;
        yunliBoardEntries.push({ name: String(yunliCmykItem.name), process: yunliCmykItem.process || "无", index: yunliCmykIdx, color: "cmyk" });
    }
    for (yunliBoardLoop = 0; yunliBoardLoop < yunliGrayBoardsRaw.length; yunliBoardLoop++) {
        var yunliGrayItem = yunliGrayBoardsRaw[yunliBoardLoop];
        if (!yunliGrayItem || !yunliGrayItem.name) continue;
        var yunliGrayIdx = parseInt(yunliGrayItem.index, 10);
        if (!isFinite(yunliGrayIdx) || yunliGrayIdx < 0 || yunliGrayIdx >= artboards.length) yunliGrayIdx = -1;
        yunliBoardEntries.push({ name: String(yunliGrayItem.name), process: yunliGrayItem.process || "无", index: yunliGrayIdx, color: "gray" });
    }

	    // 常驻携带图层: 所有导出图里都可见的顶层图层(如印刷标记图层)
	    yunliCarryLayers = [];
	    var carryRaw = p.carryLayers || [];
	    for (var ci = 0; ci < carryRaw.length; ci++) {
	        var cIdx = parseInt(carryRaw[ci], 10);
	        if (isFinite(cIdx) && cIdx >= 0 && cIdx < doc.layers.length) yunliCarryLayers.push(cIdx);
	    }

	    // 按图层导出: 每个图层单独出图, 可分别选四色或灰度
	    yunliLayerExport = null;
	    var layerRaw = p.layerExport || null;
	    if (layerRaw && layerRaw.layers && layerRaw.layers.length) {
	        var items = [];
	        for (var li = 0; li < layerRaw.layers.length; li++) {
	            var it = layerRaw.layers[li] || {};
	            var iIdx = parseInt(it.index, 10);
	            if (!isFinite(iIdx) || iIdx < 0 || iIdx >= doc.layers.length) continue;
	            items.push({
	                index: iIdx,
	                name: it.name ? String(it.name) : String(doc.layers[iIdx].name),
	                color: it.color === "gray" ? "gray" : "cmyk"
	            });
	        }
	        if (items.length) {
	            yunliLayerExport = {
	                format: layerRaw.format === "psd" ? "psd" : (layerRaw.format === "jpg" ? "jpg" : "tif"),
	                antialias: layerRaw.antialias || "优化文字",
	                ppi: parseInt(layerRaw.ppi, 10) || 360,
	                scope: layerRaw.scope === "active" ? "active" : String(layerRaw.scope === undefined ? "all" : layerRaw.scope),
	                lzw: layerRaw.lzw !== false,
	                layers: items
	            };
	        }
	    }
	    yunliJpgTempDir = p.jpgTempDir ? String(p.jpgTempDir) : null;

	    if (countOwnKeys(cmykArtboardSet) + countOwnKeys(grayArtboardSet) === 0 && !yunliLayerExport) {
	        throw new Error("请至少选择一个画板或导出图层！");
	    }
	    initLog();
	}
	var previewItems = [];
	var myReturn = false;
	var origActiveArtboard = 0;
	try { origActiveArtboard = doc.artboards.getActiveArtboardIndex(); } catch (eAbInit) { origActiveArtboard = 0; }
	if ($.global.YUNLI_EXPORT) {
	    yunliMode = true;
	    var yunliExportPayload = $.global.YUNLI_EXPORT;
	    $.global.YUNLI_EXPORT = null;
	    applyYunLiExport(yunliExportPayload);
	    myReturn = true;
	} else {
	    try {
	        previewItems = preloadThumbnailsSync();
	    } finally {
	        try { doc.artboards.setActiveArtboardIndex(origActiveArtboard); } catch (eAbPre) {}
	    }
	    buildArtboardOptions(previewItems);
	    myReturn = dialog.show();
	    if (myReturn != true && logFile) {
	        try { logFile.close(); } catch (eLogCancel) {}
	        logFile = null;
	    }
	}

var exportedCount = 0;
var jpgJobs = [];
var origLayerVisible = [];

if (myReturn == true) {

    var artboardIndexMap = {};
    for (var y = 0; y < artboards.length; y++) {
        artboardIndexMap[artboards[y].name] = y + 1;
    }

    function getObjectKeys(obj) {
        var keys = [];
        for (var key in obj) {
            if (obj.hasOwnProperty(key)) {
                keys.push(key);
            }
        }
        return keys;
    }

    var grayArtboardNames = getObjectKeys(grayArtboardSet);
    var cmykArtboardNames = getObjectKeys(cmykArtboardSet);

    var resolveBoardIndex0 = function (entry) {
        if (entry && typeof entry.index === "number" && entry.index >= 0 && entry.index < artboards.length) return entry.index;
        if (entry && artboardIndexMap[entry.name]) {
            var mapped = artboardIndexMap[entry.name] - 1;
            if (mapped >= 0 && mapped < artboards.length) return mapped;
        }
        return -1;
    };
    var boardNameCountInGroup = function (group, name) {
        var cnt = 0;
        for (var bi = 0; bi < group.length; bi++) {
            if (group[bi] && group[bi].name === name) cnt++;
        }
        return cnt;
    };

    var grayProcessGroups = {};
    var cmykProcessGroups = {};
    var groupBuild;
    if (yunliMode && yunliBoardEntries && yunliBoardEntries.length > 0) {
        for (groupBuild = 0; groupBuild < yunliBoardEntries.length; groupBuild++) {
            var boardEntry = yunliBoardEntries[groupBuild];
            var targetGroups = boardEntry.color === "gray" ? grayProcessGroups : cmykProcessGroups;
            if (!targetGroups[boardEntry.process]) targetGroups[boardEntry.process] = [];
            targetGroups[boardEntry.process].push({ name: boardEntry.name, process: boardEntry.process, index: boardEntry.index });
        }
    } else {
        for (groupBuild = 0; groupBuild < grayArtboardNames.length; groupBuild++) {
            var grayName = grayArtboardNames[groupBuild];
            var grayProc = grayProcessMap[grayName] || "无";
            if (!grayProcessGroups[grayProc]) grayProcessGroups[grayProc] = [];
            grayProcessGroups[grayProc].push({ name: grayName, process: grayProc, index: (artboardIndexMap[grayName] || 1) - 1 });
        }
        for (groupBuild = 0; groupBuild < cmykArtboardNames.length; groupBuild++) {
            var cmykName = cmykArtboardNames[groupBuild];
            var cmykProc = cmykProcessMap[cmykName] || "无";
            if (!cmykProcessGroups[cmykProc]) cmykProcessGroups[cmykProc] = [];
            cmykProcessGroups[cmykProc].push({ name: cmykName, process: cmykProc, index: (artboardIndexMap[cmykName] || 1) - 1 });
        }
    }

    // 导出前后必须完整恢复图层可见性与活动画板, 无论成功或失败
    var layerSnap;
    for (layerSnap = 0; layerSnap < doc.layers.length; layerSnap++) {
        origLayerVisible.push(!!doc.layers[layerSnap].visible);
    }
    try { origActiveArtboard = doc.artboards.getActiveArtboardIndex(); } catch (eAb0) { origActiveArtboard = 0; }

    try {
        // 常驻携带图层: 在所有导出图里都强制可见(如印刷标记图层)
        if (yunliMode && yunliCarryLayers.length > 0) {
            for (var carry = 0; carry < yunliCarryLayers.length; carry++) {
                var carryIdx = yunliCarryLayers[carry];
                if (carryIdx >= 0 && carryIdx < doc.layers.length) {
                    try { doc.layers[carryIdx].visible = true; } catch (eCarryVis) {}
                }
            }
        }

        if(grayArtboardNames.length > 0) {
            var grayPpiValue = parseInt(grayPpi.selection ? grayPpi.selection.text : "360", 10) || 360;
            var grayAntiAliasValue = getAntiAliasing(grayAntiAliasing.selection ? grayAntiAliasing.selection.text : "无");

            for (var process in grayProcessGroups) {
                var processArtboards = grayProcessGroups[process];
                var processSuffix = process === "无" ? "_gray" : ("_" + process);
                // 若四色分支同时存在相同工艺名，给灰度文件追加 _gray 后缀避免被四色覆盖。
                if (cmykArtboardNames.length > 0 && process !== "无" && cmykProcessGroups[process]) {
                    processSuffix = "_" + process + "_gray";
                }
                var grayStem = docName + processSuffix;
                var grayFilePath = new File(ljInput.text + "/" + grayStem + ".tif");
                log("正在导出灰度TIFF: " + grayFilePath.fullName + " (PPI: " + grayPpiValue + ")");

                for(var i = 0; i < processArtboards.length; i++) {
                    var gEntry = processArtboards[i];
                    var gAb0 = resolveBoardIndex0(gEntry);
                    if (gAb0 >= 0) {
                        var gCallStem = grayStem + (boardNameCountInGroup(processArtboards, gEntry.name) > 1 ? ("_ab" + (gAb0 + 1)) : "");
                        var gCallFile = new File(ljInput.text + "/" + gCallStem + ".tif");
                        exportArtboardsToTIFF(grayPpiValue, gAb0 + 1, ImageColorSpace.GrayScale, gCallFile, grayAntiAliasValue, grayCompression.value);
                        exportedCount++;
                        log("  - 导出画板: " + gEntry.name + " (工艺: " + process + ")");
                    }
                }
            }
        }
        if(cmykArtboardNames.length > 0) {
            var cmykPpiValue = parseInt(cmykPpi.selection ? cmykPpi.selection.text : "360", 10) || 360;
            var cmykAntiAliasValue = getAntiAliasing(cmykAntiAliasing.selection ? cmykAntiAliasing.selection.text : "无");

            for (var process in cmykProcessGroups) {
                var processArtboards = cmykProcessGroups[process];
                var processSuffix = process === "无" ? "" : "_" + process;
                var cmykStem = docName + processSuffix;
                var cmykFilePath = new File(ljInput.text + "/" + cmykStem + ".tif");
                log("正在导出CMYK TIFF: " + cmykFilePath.fullName + " (PPI: " + cmykPpiValue + ")");

                for(var i = 0; i < processArtboards.length; i++) {
                    var cEntry = processArtboards[i];
                    var cAb0 = resolveBoardIndex0(cEntry);
                    if (cAb0 >= 0) {
                        var cCallStem = cmykStem + (boardNameCountInGroup(processArtboards, cEntry.name) > 1 ? ("_ab" + (cAb0 + 1)) : "");
                        var cCallFile = new File(ljInput.text + "/" + cCallStem + ".tif");
                        exportArtboardsToTIFF(cmykPpiValue, cAb0 + 1, ImageColorSpace.CMYK, cCallFile, cmykAntiAliasValue, cmykCompression.value);
                        exportedCount++;
                        log("  - 导出画板: " + cEntry.name + " (工艺: " + process + ")");
                    }
                }
            }
        }

        // 按图层导出: 每个选中图层单独出图, 只保留该图层与常驻携带图层可见
        if (yunliMode && yunliLayerExport) {
            var lx = yunliLayerExport;
            var layerFmt = lx.format;
            var layerPpi = lx.ppi;
            var layerAaText = lx.antialias;
            var layerAaMethod = getAntiAliasing(layerAaText);
            var layerLzw = lx.lzw !== false;

            var targetAb = [];
            if (lx.scope === "active") {
                targetAb.push(origActiveArtboard);
            } else if (lx.scope === "all") {
                for (var abAll = 0; abAll < artboards.length; abAll++) targetAb.push(abAll);
            } else {
                var abOne = parseInt(lx.scope, 10);
                if (!isFinite(abOne) || abOne < 0 || abOne >= artboards.length) {
                    throw new Error("指定的画板编号无效（共 " + artboards.length + " 个画板），请刷新后重试。");
                }
                targetAb.push(abOne);
            }

            var usedStems = {};
            for (var lxi = 0; lxi < lx.layers.length; lxi++) {
                var layerItem = lx.layers[lxi];
                var rawSafe = sanitizeExportName(layerItem.name);
                var safeName = rawSafe;
                var stemIdx = 2;
                while (usedStems[safeName.toLowerCase()]) {
                    safeName = rawSafe + "_" + stemIdx;
                    stemIdx++;
                }
                usedStems[safeName.toLowerCase()] = true;

                for (var vk = 0; vk < doc.layers.length; vk++) {
                    var keepVisible = (vk === layerItem.index);
                    if (!keepVisible) {
                        for (var ck = 0; ck < yunliCarryLayers.length; ck++) {
                            if (yunliCarryLayers[ck] === vk) { keepVisible = true; break; }
                        }
                    }
                    try {
                        doc.layers[vk].visible = keepVisible;
                    } catch (eLayerVis) {
                        throw new Error("切换图层「" + (doc.layers[vk].name || ("图层 " + (vk + 1))) + "」可见性失败，请退出隔离模式并检查图层状态后重试。");
                    }
                }

                var layerColorSpace = (layerItem.color === "gray") ? ImageColorSpace.GrayScale : ImageColorSpace.CMYK;
                var baseStem = docName + "_" + safeName;

                for (var ti = 0; ti < targetAb.length; ti++) {
                    var ab0 = targetAb[ti];
                    var ab1 = ab0 + 1;
                    var curSafeAb = sanitizeExportName(artboards[ab0].name);
                    var abDupCount = 0;
                    for (var dupIdx = 0; dupIdx < artboards.length; dupIdx++) {
                        if (artboards[dupIdx] && sanitizeExportName(artboards[dupIdx].name).toLowerCase() === curSafeAb.toLowerCase()) abDupCount++;
                    }
                    var layerStem = baseStem + (abDupCount > 1 ? ("_ab" + ab1) : "");
                    var abSuffix = artboards.length > 1 ? ("_" + curSafeAb + (abDupCount > 1 ? ("_ab" + ab1) : "")) : "";

                    if (layerFmt === "tif") {
                        var tifFile = new File(ljInput.text + "/" + layerStem + ".tif");
                        exportArtboardsToTIFF(layerPpi, ab1, layerColorSpace, tifFile, layerAaMethod, layerLzw);
                        exportedCount++;
                        log("  - 按图层导出 TIFF: " + safeName + " / " + artboards[ab0].name);
                    } else if (layerFmt === "psd") {
                        var psdFile = new File(ljInput.text + "/" + layerStem + ".psd");
                        exportArtboardToPSD(layerPpi, ab1, layerColorSpace, psdFile, layerAaText);
                        exportedCount++;
                        log("  - 按图层导出 PSD: " + safeName + " / " + artboards[ab0].name);
                    } else {
                        var jpgPath = ljInput.text + "/" + baseStem + abSuffix + ".jpg";
                        if (yunliJpgTempDir) {
                            var jobDir = yunliJpgTempDir + "/j" + (jpgJobs.length + 1);
                            var jobFolder = new Folder(jobDir);
                            if (!jobFolder.exists) jobFolder.create();
                            exportArtboardsToTIFF(layerPpi, ab1, layerColorSpace, new File(jobDir + "/out.tif"), layerAaMethod, false);
                            var produced = jobFolder.getFiles("*.tif");
                            if (!produced || produced.length === 0) throw new Error("JPG 临时 TIFF 未生成。");
                            jpgJobs.push({
                                tempTif: produced[0].fsName,
                                targetJpg: jpgPath,
                                ppi: layerPpi,
                                color: layerItem.color
                            });
                        } else {
                            exportArtboardToJpgDirect(layerPpi, ab0, new File(jpgPath), layerAaText);
                        }
                        exportedCount++;
                        log("  - 按图层导出 JPG: " + safeName + " / " + artboards[ab0].name);
                    }
                }
            }
        }

        cleanupTempFiles();
        log("========== 导出完成 ==========");
        log("CMYK画板: " + cmykArtboardNames.join(", "));
        log("灰度画板: " + grayArtboardNames.join(", "));
        if (yunliLayerExport) {
            for (var lg = 0; lg < yunliLayerExport.layers.length; lg++) {
                log("按图层: " + yunliLayerExport.layers[lg].name + " (" + yunliLayerExport.layers[lg].color + ")");
            }
        }
    } finally {
        for (var rv = 0; rv < doc.layers.length && rv < origLayerVisible.length; rv++) {
            try { doc.layers[rv].visible = origLayerVisible[rv]; } catch (eRestoreVis) {}
        }
        try { doc.artboards.setActiveArtboardIndex(origActiveArtboard); } catch (eRestoreAb) {}
        if (logFile) {
            try { logFile.close(); } catch (eLogClose) {}
            logFile = null;
        }
    }

    saveSettings(logCheckbox.value);

    if (yunliMode) {
        $.global.YUNLI_EXPORT_RESULT = { done: true, count: exportedCount, jpgJobs: jpgJobs };
    }
}
