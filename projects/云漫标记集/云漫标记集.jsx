
////////////////////////////////////////////////////////////JSON/////////////////////////////////////////////////////////////////
//  JSON文件
//  json2.js
//  2023-05-10
//  Public Domain.
//  NO WARRANTY EXPRESSED OR IMPLIED. USE AT YOUR OWN RISK.

//  USE YOUR OWN COPY. IT IS EXTREMELY UNWISE TO LOAD CODE FROM SERVERS YOU DO
//  NOT CONTROL.

//  This file creates a global JSON object containing two methods: stringify
//  and parse. This file provides the ES5 JSON capability to ES3 systems.
//  If a project might run on IE8 or earlier, then this file should be included.
//  This file does nothing on ES5 systems.

//      JSON.stringify(value, replacer, space)
//          value       any JavaScript value, usually an object or array.
//          replacer    an optional parameter that determines how object
//                      values are stringified for objects. It can be a
//                      function or an array of strings.
//          space       an optional parameter that specifies the indentation
//                      of nested structures. If it is omitted, the text will
//                      be packed without extra whitespace. If it is a number,
//                      it will specify the number of spaces to indent at each
//                      level. If it is a string (such as "\t" or "&nbsp;"),
//                      it contains the characters used to indent at each level.
//          This method produces a JSON text from a JavaScript value.
//          When an object value is found, if the object contains a toJSON
//          method, its toJSON method will be called and the result will be
//          stringified. A toJSON method does not serialize: it returns the
//          value represented by the name/value pair that should be serialized,
//          or undefined if nothing should be serialized. The toJSON method
//          will be passed the key associated with the value, and this will be
//          bound to the value.

//          For example, this would serialize Dates as ISO strings.

//              Date.prototype.toJSON = function (key) {
//                  function f(n) {
//                      // Format integers to have at least two digits.
//                      return (n < 10)
//                          ? "0" + n
//                          : n;
//                  }
//                  return this.getUTCFullYear()   + "-" +
//                       f(this.getUTCMonth() + 1) + "-" +
//                       f(this.getUTCDate())      + "T" +
//                       f(this.getUTCHours())     + ":" +
//                       f(this.getUTCMinutes())   + ":" +
//                       f(this.getUTCSeconds())   + "Z";
//              };

//          You can provide an optional replacer method. It will be passed the
//          key and value of each member, with this bound to the containing
//          object. The value that is returned from your method will be
//          serialized. If your method returns undefined, then the member will
//          be excluded from the serialization.

//          If the replacer parameter is an array of strings, then it will be
//          used to select the members to be serialized. It filters the results
//          such that only members with keys listed in the replacer array are
//          stringified.

//          Values that do not have JSON representations, such as undefined or
//          functions, will not be serialized. Such values in objects will be
//          dropped; in arrays they will be replaced with null. You can use
//          a replacer function to replace those with JSON values.

//          JSON.stringify(undefined) returns undefined.

//          The optional space parameter produces a stringification of the
//          value that is filled with line breaks and indentation to make it
//          easier to read.

//          If the space parameter is a non-empty string, then that string will
//          be used for indentation. If the space parameter is a number, then
//          the indentation will be that many spaces.

//          Example:

//          text = JSON.stringify(["e", {pluribus: "unum"}]);
//          // text is '["e",{"pluribus":"unum"}]'

//          text = JSON.stringify(["e", {pluribus: "unum"}], null, "\t");
//          // text is '[\n\t"e",\n\t{\n\t\t"pluribus": "unum"\n\t}\n]'

//          text = JSON.stringify([new Date()], function (key, value) {
//              return this[key] instanceof Date
//                  ? "Date(" + this[key] + ")"
//                  : value;
//          });
//          // text is '["Date(---current time---)"]'

//      JSON.parse(text, reviver)
//          This method parses a JSON text to produce an object or array.
//          It can throw a SyntaxError exception.

//          The optional reviver parameter is a function that can filter and
//          transform the results. It receives each of the keys and values,
//          and its return value is used instead of the original value.
//          If it returns what it received, then the structure is not modified.
//          If it returns undefined then the member is deleted.

//          Example:

//          // Parse the text. Values that look like ISO date strings will
//          // be converted to Date objects.

//          myData = JSON.parse(text, function (key, value) {
//              var a;
//              if (typeof value === "string") {
//                  a =
//   /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2}(?:\.\d*)?)Z$/.exec(value);
//                  if (a) {
//                      return new Date(Date.UTC(
//                         +a[1], +a[2] - 1, +a[3], +a[4], +a[5], +a[6]
//                      ));
//                  }
//                  return value;
//              }
//          });

//          myData = JSON.parse(
//              "[\"Date(09/09/2001)\"]",
//              function (key, value) {
//                  var d;
//                  if (
//                      typeof value === "string"
//                      && value.slice(0, 5) === "Date("
//                      && value.slice(-1) === ")"
//                  ) {
//                      d = new Date(value.slice(5, -1));
//                      if (d) {
//                          return d;
//                      }
//                  }
//                  return value;
//              }
//          );

//  This is a reference implementation. You are free to copy, modify, or
//  redistribute.

/*jslint
    eval, for, this
*/

/*property
    JSON, apply, call, charCodeAt, getUTCDate, getUTCFullYear, getUTCHours,
    getUTCMinutes, getUTCMonth, getUTCSeconds, hasOwnProperty, join,
    lastIndex, length, parse, prototype, push, replace, slice, stringify,
    test, toJSON, toString, valueOf
*/


// Create a JSON object only if one does not already exist. We create the
// methods in a closure to avoid creating global variables.
if (typeof JSON !== "object") {
    JSON = {};
}

(function () {
    "use strict";

    var rx_one = /^[\],:{}\s]*$/;
    var rx_two = /\\(?:["\\\/bfnrt]|u[0-9a-fA-F]{4})/g;
    var rx_three = /"[^"\\\n\r]*"|true|false|null|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?/g;
    var rx_four = /(?:^|:|,)(?:\s*\[)+/g;
    var rx_escapable = /[\\"\u0000-\u001f\u007f-\u009f\u00ad\u0600-\u0604\u070f\u17b4\u17b5\u200c-\u200f\u2028-\u202f\u2060-\u206f\ufeff\ufff0-\uffff]/g;
    var rx_dangerous = /[\u0000\u00ad\u0600-\u0604\u070f\u17b4\u17b5\u200c-\u200f\u2028-\u202f\u2060-\u206f\ufeff\ufff0-\uffff]/g;

    function f(n) {
        // Format integers to have at least two digits.
        return (n < 10)
            ? "0" + n
            : n;
    }

    function this_value() {
        return this.valueOf();
    }

    if (typeof Date.prototype.toJSON !== "function") {

        Date.prototype.toJSON = function () {

            return isFinite(this.valueOf())
                ? (
                    this.getUTCFullYear()
                    + "-"
                    + f(this.getUTCMonth() + 1)
                    + "-"
                    + f(this.getUTCDate())
                    + "T"
                    + f(this.getUTCHours())
                    + ":"
                    + f(this.getUTCMinutes())
                    + ":"
                    + f(this.getUTCSeconds())
                    + "Z"
                )
                : null;
        };

        Boolean.prototype.toJSON = this_value;
        Number.prototype.toJSON = this_value;
        String.prototype.toJSON = this_value;
    }

    var gap;
    var indent;
    var meta;
    var rep;


    function quote(string) {

// If the string contains no control characters, no quote characters, and no
// backslash characters, then we can safely slap some quotes around it.
// Otherwise we must also replace the offending characters with safe escape
// sequences.

        rx_escapable.lastIndex = 0;
        return rx_escapable.test(string)
            ? "\"" + string.replace(rx_escapable, function (a) {
                var c = meta[a];
                return typeof c === "string"
                    ? c
                    : "\\u" + ("0000" + a.charCodeAt(0).toString(16)).slice(-4);
            }) + "\""
            : "\"" + string + "\"";
    }


    function str(key, holder) {

// Produce a string from holder[key].

        var i;          // The loop counter.
        var k;          // The member key.
        var v;          // The member value.
        var length;
        var mind = gap;
        var partial;
        var value = holder[key];

// If the value has a toJSON method, call it to obtain a replacement value.

        if (
            value
            && typeof value === "object"
            && typeof value.toJSON === "function"
        ) {
            value = value.toJSON(key);
        }

// If we were called with a replacer function, then call the replacer to
// obtain a replacement value.

        if (typeof rep === "function") {
            value = rep.call(holder, key, value);
        }

// What happens next depends on the value's type.

        switch (typeof value) {
        case "string":
            return quote(value);

        case "number":

// JSON numbers must be finite. Encode non-finite numbers as null.

            return (isFinite(value))
                ? String(value)
                : "null";

        case "boolean":
        case "null":

// If the value is a boolean or null, convert it to a string. Note:
// typeof null does not produce "null". The case is included here in
// the remote chance that this gets fixed someday.

            return String(value);

// If the type is "object", we might be dealing with an object or an array or
// null.

        case "object":

// Due to a specification blunder in ECMAScript, typeof null is "object",
// so watch out for that case.

            if (!value) {
                return "null";
            }

// Make an array to hold the partial results of stringifying this object value.

            gap += indent;
            partial = [];

// Is the value an array?

            if (Object.prototype.toString.apply(value) === "[object Array]") {

// The value is an array. Stringify every element. Use null as a placeholder
// for non-JSON values.

                length = value.length;
                for (i = 0; i < length; i += 1) {
                    partial[i] = str(i, value) || "null";
                }

// Join all of the elements together, separated with commas, and wrap them in
// brackets.

                v = partial.length === 0
                    ? "[]"
                    : gap
                        ? (
                            "[\n"
                            + gap
                            + partial.join(",\n" + gap)
                            + "\n"
                            + mind
                            + "]"
                        )
                        : "[" + partial.join(",") + "]";
                gap = mind;
                return v;
            }

// If the replacer is an array, use it to select the members to be stringified.

            if (rep && typeof rep === "object") {
                length = rep.length;
                for (i = 0; i < length; i += 1) {
                    if (typeof rep[i] === "string") {
                        k = rep[i];
                        v = str(k, value);
                        if (v) {
                            partial.push(quote(k) + (
                                (gap)
                                    ? ": "
                                    : ":"
                            ) + v);
                        }
                    }
                }
            } else {

// Otherwise, iterate through all of the keys in the object.

                for (k in value) {
                    if (Object.prototype.hasOwnProperty.call(value, k)) {
                        v = str(k, value);
                        if (v) {
                            partial.push(quote(k) + (
                                (gap)
                                    ? ": "
                                    : ":"
                            ) + v);
                        }
                    }
                }
            }

// Join all of the member texts together, separated with commas,
// and wrap them in braces.

            v = partial.length === 0
                ? "{}"
                : gap
                    ? "{\n" + gap + partial.join(",\n" + gap) + "\n" + mind + "}"
                    : "{" + partial.join(",") + "}";
            gap = mind;
            return v;
        }
    }

// If the JSON object does not yet have a stringify method, give it one.

    if (typeof JSON.stringify !== "function") {
        meta = {    // table of character substitutions
            "\b": "\\b",
            "\t": "\\t",
            "\n": "\\n",
            "\f": "\\f",
            "\r": "\\r",
            "\"": "\\\"",
            "\\": "\\\\"
        };
        JSON.stringify = function (value, replacer, space) {

// The stringify method takes a value and an optional replacer, and an optional
// space parameter, and returns a JSON text. The replacer can be a function
// that can replace values, or an array of strings that will select the keys.
// A default replacer method can be provided. Use of the space parameter can
// produce text that is more easily readable.

            var i;
            gap = "";
            indent = "";

// If the space parameter is a number, make an indent string containing that
// many spaces.

            if (typeof space === "number") {
                for (i = 0; i < space; i += 1) {
                    indent += " ";
                }

// If the space parameter is a string, it will be used as the indent string.

            } else if (typeof space === "string") {
                indent = space;
            }

// If there is a replacer, it must be a function or an array.
// Otherwise, throw an error.

            rep = replacer;
            if (replacer && typeof replacer !== "function" && (
                typeof replacer !== "object"
                || typeof replacer.length !== "number"
            )) {
                throw new Error("JSON.stringify");
            }

// Make a fake root object containing our value under the key of "".
// Return the result of stringifying the value.

            return str("", {"": value});
        };
    }


// If the JSON object does not yet have a parse method, give it one.

    if (typeof JSON.parse !== "function") {
        JSON.parse = function (text, reviver) {

// The parse method takes a text and an optional reviver function, and returns
// a JavaScript value if the text is a valid JSON text.

            var j;

            function walk(holder, key) {

// The walk method is used to recursively walk the resulting structure so
// that modifications can be made.

                var k;
                var v;
                var value = holder[key];
                if (value && typeof value === "object") {
                    for (k in value) {
                        if (Object.prototype.hasOwnProperty.call(value, k)) {
                            v = walk(value, k);
                            if (v !== undefined) {
                                value[k] = v;
                            } else {
                                delete value[k];
                            }
                        }
                    }
                }
                return reviver.call(holder, key, value);
            }


// Parsing happens in four stages. In the first stage, we replace certain
// Unicode characters with escape sequences. JavaScript handles many characters
// incorrectly, either silently deleting them, or treating them as line endings.

            text = String(text);
            rx_dangerous.lastIndex = 0;
            if (rx_dangerous.test(text)) {
                text = text.replace(rx_dangerous, function (a) {
                    return (
                        "\\u"
                        + ("0000" + a.charCodeAt(0).toString(16)).slice(-4)
                    );
                });
            }

// In the second stage, we run the text against regular expressions that look
// for non-JSON patterns. We are especially concerned with "()" and "new"
// because they can cause invocation, and "=" because it can cause mutation.
// But just to be safe, we want to reject all unexpected forms.

// We split the second stage into 4 regexp operations in order to work around
// crippling inefficiencies in IE's and Safari's regexp engines. First we
// replace the JSON backslash pairs with "@" (a non-JSON character). Second, we
// replace all simple value tokens with "]" characters. Third, we delete all
// open brackets that follow a colon or comma or that begin the text. Finally,
// we look to see that the remaining characters are only whitespace or "]" or
// "," or ":" or "{" or "}". If that is so, then the text is safe for eval.

            if (
                rx_one.test(
                    text
                        .replace(rx_two, "@")
                        .replace(rx_three, "]")
                        .replace(rx_four, "")
                )
            ) {

// In the third stage we use the eval function to compile the text into a
// JavaScript structure. The "{" operator is subject to a syntactic ambiguity
// in JavaScript: it can begin a block or an object literal. We wrap the text
// in parens to eliminate the ambiguity.

                j = eval("(" + text + ")");

// In the optional fourth stage, we recursively walk the new structure, passing
// each name/value pair to a reviver function for possible transformation.

                return (typeof reviver === "function")
                    ? walk({"": j}, "")
                    : j;
            }

// If the text is not JSON parseable, then a SyntaxError is thrown.

            throw new SyntaxError("JSON.parse");
        };
    }}());
////////////////////////////////////////////////////////////JSON/////////////////////////////////////////////////////////////////

var doc;
var selectedSpotColorNames = [];
var spotColorSelectorItems = [];

// 已确认的自用专色名称库。
// 界面仍显示 Illustrator 中的原始色板名，生成标识时才统一为常规名称/最小短码。
// 未收录的专色不做猜测，保留原名；AutoCAD Color 4 在列表中直接排除。
var spotColorNameLibrary = [
    { aliases: ["PANTONE 1205 C", "1205c"], display: "1205c", compact: "1205c" },
    { aliases: ["白墨", "White"], display: "白墨", compact: "W" },
    { aliases: ["白墨2", "White2"], display: "白墨2", compact: "W2" },
    { aliases: ["nixiang", "逆向", "纳米"], display: "纳米", compact: "SN" },
    { aliases: ["烫金", "Gold Foil"], display: "烫金", compact: "GF" },
    { aliases: ["烫银", "冷烫银", "Silver Foil"], display: "烫银", compact: "SF" },
    { aliases: ["烫色", "Color Foil"], display: "烫色", compact: "CF" },
    { aliases: ["消光", "Matte"], display: "消光", compact: "SM" },
    { aliases: ["专红", "Spot Red"], display: "专红", compact: "SR" },
    { aliases: ["专黄", "Spot Yellow"], display: "专黄", compact: "SY" },
    { aliases: ["橙色", "Orange"], display: "橙色", compact: "SO" },
    { aliases: ["绿色", "Green"], display: "绿色", compact: "SG" },
    { aliases: ["紫色", "Violet"], display: "紫色", compact: "SV" }
];

	if (app.documents.length == 0) {
	    if ($.global.YUNLI_MARKS) {
	        throw new Error("请先打开文档。");
	    }
	    alert("请先建立一个新文件", "错误");
    try {
        doc = app.documents.add();
    } catch (e) {
        doc = null;
    }
} else {
    try {
        doc = app.activeDocument;
    } catch (e) {
        doc = null;
    }
}
    
// DIALOG
// ======
var dialog = new Window("dialog"); 
    dialog.text = "云漫标记集 Ver 0.7.4.4";
    dialog.alignChildren = ["center","center"]; 
    dialog.spacing = 10; 
    dialog.margins = 23; 

// GENERALGROUP1
// =============
var GeneralGroup1 = dialog.add("group", undefined, {name: "GeneralGroup1"}); 
    GeneralGroup1.orientation = "row"; 
    GeneralGroup1.alignChildren = ["left","top"]; 
    GeneralGroup1.spacing = 10; 
    GeneralGroup1.margins = 0; 

// GROUP1
// ======
var group1 = GeneralGroup1.add("group", undefined, {name: "group1"}); 
    group1.orientation = "column"; 
    group1.alignChildren = ["left","center"]; 
    group1.spacing = 10; 
    group1.margins = 0; 

// PANEL_1
// =======
var Panel_1 = group1.add("panel", undefined, undefined, {name: "Panel_1"}); 
    Panel_1.text = "标记参数"; 
    Panel_1.preferredSize.width = 148; 
    Panel_1.orientation = "column"; 
    Panel_1.alignChildren = ["left","center"]; 
    Panel_1.spacing = 10; 
    Panel_1.margins = 23; 
    Panel_1.alignment = ["left","center"]; 

// MARKGROUP_1
// ===========
var Markgroup_1 = Panel_1.add("group", undefined, {name: "Markgroup_1"}); 
    Markgroup_1.orientation = "row"; 
    Markgroup_1.alignChildren = ["left","center"]; 
    Markgroup_1.spacing = 4; 
    Markgroup_1.margins = 0; 

var statictext1 = Markgroup_1.add("statictext", undefined, undefined, {name: "statictext1"}); 
    statictext1.helpTip = "标记半径大小。"; 
    statictext1.text = "大小："; 

var markRadiusMMInput = Markgroup_1.add('edittext {properties: {name: "markRadiusMMInput"}}'); 
    markRadiusMMInput.helpTip = "单位毫米，最小4mm"; 
    markRadiusMMInput.text = 6; 
    markRadiusMMInput.preferredSize.width = 40; 

var statictext2 = Markgroup_1.add("statictext", undefined, undefined, {name: "statictext2"}); 
    statictext2.text = "mm"; 

// MARKGROUP_2
// ===========
var Markgroup_2 = Panel_1.add("group", undefined, {name: "Markgroup_2"}); 
    Markgroup_2.orientation = "row"; 
    Markgroup_2.alignChildren = ["left","center"]; 
    Markgroup_2.spacing = 4; 
    Markgroup_2.margins = 0; 

var statictext3 = Markgroup_2.add("statictext", undefined, undefined, {name: "statictext3"}); 
    statictext3.helpTip = "标记与文档之间的出血偏移间隔。"; 
    statictext3.text = "偏移："; 

var offsetMMInput = Markgroup_2.add('edittext {properties: {name: "offsetMMInput"}}'); 
    offsetMMInput.helpTip = "单位毫米，最小0mm"; 
    offsetMMInput.text = 2; 
    offsetMMInput.preferredSize.width = 40; 

var statictext4 = Markgroup_2.add("statictext", undefined, undefined, {name: "statictext4"}); 
    statictext4.text = "mm"; 

// MARKGROUP_3
// ===========
var Markgroup_3 = Panel_1.add("group", undefined, {name: "Markgroup_3"}); 
    Markgroup_3.orientation = "row"; 
    Markgroup_3.alignChildren = ["left","center"]; 
    Markgroup_3.spacing = 4; 
    Markgroup_3.margins = 0; 

var statictext5 = Markgroup_3.add("statictext", undefined, undefined, {name: "statictext5"}); 
    statictext5.helpTip = "标记线宽粗细"; 
    statictext5.text = "线宽："; 

var lineWidthInput = Markgroup_3.add('edittext {properties: {name: "lineWidthInput"}}'); 
    lineWidthInput.text = 0.07; 
    lineWidthInput.preferredSize.width = 40; 

var statictext6 = Markgroup_3.add("statictext", undefined, undefined, {name: "statictext6"}); 
    statictext6.text = "mm"; 

// MARKGROUP_4
// ===========
var Markgroup_4 = Panel_1.add("group", undefined, {name: "Markgroup_4"}); 
    Markgroup_4.orientation = "row"; 
    Markgroup_4.alignChildren = ["left","center"]; 
    Markgroup_4.spacing = 4; 
    Markgroup_4.margins = 0; 

var statictext7 = Markgroup_4.add("statictext", undefined, undefined, {name: "statictext7"});
    statictext7.helpTip = "标记线宽粗细";
    statictext7.text = "位置：";

var positionDropdown_array = ["外侧","内侧"];
var positionDropdown = Markgroup_4.add("dropdownlist", undefined, undefined, {name: "positionDropdown", items: positionDropdown_array});
    positionDropdown.selection = 0;

// PANEL_1
// =======
var divider1 = Panel_1.add("panel", undefined, undefined, {name: "divider1"}); 
    divider1.alignment = "fill"; 

var PrintingCornerLine = Panel_1.add("checkbox", undefined, undefined, {name: "PrintingCornerLine"}); 
    PrintingCornerLine.text = "印刷角线"; 
    PrintingCornerLine.value = true; 

var hotStampingMark = Panel_1.add("checkbox", undefined, undefined, {name: "hotStampingMark"}); 
    hotStampingMark.text = "冷烫标记"; 
    hotStampingMark.value = false; 

var cuttingMark = Panel_1.add("checkbox", undefined, undefined, {name: "cuttingMark"}); 
    cuttingMark.text = "马克点"; 
    cuttingMark.value = true; 

var Bisector = Panel_1.add("checkbox", undefined, undefined, {name: "Bisector"}); 
    Bisector.text = "等分线"; 

var Grating = Panel_1.add("checkbox", undefined, undefined, {name: "Grating"}); 
    Grating.text = "对位线"; 

// GENERALGROUP1_2
// ===============
var GeneralGroup1_2 = GeneralGroup1.add("group", undefined, {name: "GeneralGroup1_2"}); 
    GeneralGroup1_2.orientation = "column"; 
    GeneralGroup1_2.alignChildren = ["left","center"]; 
    GeneralGroup1_2.spacing = 10; 
    GeneralGroup1_2.margins = 0; 

// PANEL_2
// =======
var Panel_2 = GeneralGroup1_2.add("panel", undefined, undefined, {name: "Panel_2"}); 
    Panel_2.text = "选项"; 
    Panel_2.preferredSize.width = 148; 
    Panel_2.orientation = "column"; 
    Panel_2.alignChildren = ["left","center"]; 
    Panel_2.spacing = 10; 
    Panel_2.margins = 23; 
    Panel_2.alignment = ["left","center"]; 

var AdaptiveArtboard = Panel_2.add("checkbox", undefined, undefined, {name: "AdaptiveArtboard"}); 
    AdaptiveArtboard.helpTip = "是否扩展画板到标记大小。默认扩展。"; 
    AdaptiveArtboard.text = "自适应画板"; 
    AdaptiveArtboard.value = true; 

var whiteInkLayer = Panel_2.add("checkbox", undefined, undefined, {name: "whiteInkLayer"}); 
    whiteInkLayer.helpTip = "仅在启用冷烫标记后可选；白墨仅作为冷烫标记底色，不改变纸张/画板尺寸。"; 
    whiteInkLayer.text = "添加白墨图层";
    whiteInkLayer.value = false;
    whiteInkLayer.enabled = false; 

var PrintingColorSeparation = Panel_2.add("checkbox", undefined, undefined, {name: "PrintingColorSeparation"}); 
    PrintingColorSeparation.text = "添加印刷分色"; 
    PrintingColorSeparation.value = true; 

var FileInformation = Panel_2.add("checkbox", undefined, undefined, {name: "FileInformation"}); 
    FileInformation.text = "添加文档信息"; 
    FileInformation.value = true; 

// PANEL_3
// =======
var Panel_3 = GeneralGroup1_2.add("panel", undefined, undefined, {name: "Panel_3"}); 
    Panel_3.enabled = false; 
    Panel_3.text = "等分线"; 
    Panel_3.preferredSize.width = 148; 
    Panel_3.orientation = "column"; 
    Panel_3.alignChildren = ["right","top"]; 
    Panel_3.spacing = 10; 
    Panel_3.margins = 23; 

// BISECTORGROUP_1
// ===============
var Bisectorgroup_1 = Panel_3.add("group", undefined, {name: "Bisectorgroup_1"}); 
    Bisectorgroup_1.orientation = "row"; 
    Bisectorgroup_1.alignChildren = ["left","center"]; 
    Bisectorgroup_1.spacing = 4; 
    Bisectorgroup_1.margins = 0; 

var statictext8 = Bisectorgroup_1.add("statictext", undefined, undefined, {name: "statictext8"}); 
    statictext8.helpTip = "切割线水平数量"; 
    statictext8.text = "水平数："; 

var horizontalDirection = Bisectorgroup_1.add('edittext {properties: {name: "horizontalDirection"}}'); 
    horizontalDirection.helpTip = "单位毫米"; 
    horizontalDirection.text = 2; 
    horizontalDirection.preferredSize.width = 40; 

// BISECTORGROUP_2
// ===============
var Bisectorgroup_2 = Panel_3.add("group", undefined, {name: "Bisectorgroup_2"}); 
    Bisectorgroup_2.orientation = "row"; 
    Bisectorgroup_2.alignChildren = ["left","center"]; 
    Bisectorgroup_2.spacing = 4; 
    Bisectorgroup_2.margins = 0; 

var statictext9 = Bisectorgroup_2.add("statictext", undefined, undefined, {name: "statictext9"}); 
    statictext9.helpTip = "水平切割线之间间距"; 
    statictext9.text = "间距："; 

var spacing_1 = Bisectorgroup_2.add('edittext {properties: {name: "spacing_1"}}'); 
    spacing_1.helpTip = "单位毫米"; 
    spacing_1.text = 6; 
    spacing_1.preferredSize.width = 40; 

// BISECTORGROUP_3
// ===============
var Bisectorgroup_3 = Panel_3.add("group", undefined, {name: "Bisectorgroup_3"}); 
    Bisectorgroup_3.orientation = "row"; 
    Bisectorgroup_3.alignChildren = ["left","center"]; 
    Bisectorgroup_3.spacing = 4; 
    Bisectorgroup_3.margins = 0; 

var statictext10 = Bisectorgroup_3.add("statictext", undefined, undefined, {name: "statictext10"}); 
    statictext10.helpTip = "切割线垂直数量"; 
    statictext10.text = "垂直数："; 

var verticalDirection = Bisectorgroup_3.add('edittext {properties: {name: "verticalDirection"}}'); 
    verticalDirection.helpTip = "单位毫米"; 
    verticalDirection.text = 4; 
    verticalDirection.preferredSize.width = 40; 

// BISECTORGROUP_4
// ===============
var Bisectorgroup_4 = Panel_3.add("group", undefined, {name: "Bisectorgroup_4"}); 
    Bisectorgroup_4.orientation = "row"; 
    Bisectorgroup_4.alignChildren = ["left","center"]; 
    Bisectorgroup_4.spacing = 4; 
    Bisectorgroup_4.margins = 0; 

var statictext11 = Bisectorgroup_4.add("statictext", undefined, undefined, {name: "statictext11"}); 
    statictext11.helpTip = "垂直切割线之间间距"; 
    statictext11.text = "间距："; 

var spacing_2 = Bisectorgroup_4.add('edittext {properties: {name: "spacing_2"}}'); 
    spacing_2.helpTip = "单位毫米"; 
    spacing_2.text = 6; 
    spacing_2.preferredSize.width = 40; 

// BOTTOMGROUP
// ===========
// 备注与专色选择属于生成前的补充信息，放在主参数区下方保持同一层级。
var BottomGroup = dialog.add("group", undefined, {name: "BottomGroup"});
    BottomGroup.orientation = "row";
    BottomGroup.alignChildren = ["left", "top"];
    BottomGroup.spacing = 10;
    BottomGroup.margins = 0;

// COMMENTPANEL
// ============
var Commentpanel = BottomGroup.add("panel", undefined, undefined, {name: "Commentpanel"});
    Commentpanel.text = "文档备注";
    Commentpanel.preferredSize.width = 148;
    Commentpanel.orientation = "column";
    Commentpanel.alignChildren = ["left", "top"];
    Commentpanel.spacing = 10;
    Commentpanel.margins = 10;

var Comment_text = Commentpanel.add('edittext {properties: {name: "Comment_text"}}');
    Comment_text.preferredSize.width = 120;

// SPOTCOLORPANEL
// ===============
var spotColorSelectionPanel = BottomGroup.add("panel", undefined, undefined, {name: "spotColorSelectionPanel"});
    spotColorSelectionPanel.text = "专色";
    spotColorSelectionPanel.helpTip = "勾选后加入标识";
    spotColorSelectionPanel.preferredSize.width = 148;
    spotColorSelectionPanel.orientation = "row";
    spotColorSelectionPanel.alignChildren = ["left", "center"];
    spotColorSelectionPanel.spacing = 6;
    spotColorSelectionPanel.margins = 10;

var spotColorSelectionGroup = spotColorSelectionPanel.add("group", undefined, {name: "spotColorSelectionGroup"});
    spotColorSelectionGroup.orientation = "column";
    spotColorSelectionGroup.alignChildren = ["left", "top"];
    spotColorSelectionGroup.spacing = 6;
    spotColorSelectionGroup.margins = 0;

// BUTTONGROUP1
// ============
var buttongroup1 = dialog.add("group", undefined, {name: "buttongroup1"}); 
    buttongroup1.orientation = "row"; 
    buttongroup1.alignChildren = ["left","center"]; 
    buttongroup1.spacing = 25; 
    buttongroup1.margins = 0; 

var ok = buttongroup1.add("button", undefined, undefined, {name: "ok"}); 
    ok.text = "确定"; 

var cancel = buttongroup1.add("button", undefined, undefined, {name: "cancel"}); 
    cancel.text = "取消"; 

if (!doc && app.documents.length > 0) {
    try {
        doc = app.activeDocument;
    } catch (e) {
        doc = null;
    }
}

initializeSpotColorSelector(doc);
PrintingColorSeparation.onClick = function () {
    spotColorSelectionPanel.enabled = PrintingColorSeparation.value;
    for (var i = 0; i < spotColorSelectorItems.length; i++) {
        spotColorSelectorItems[i].control.enabled = PrintingColorSeparation.value;
    }
};

// 记录脚本启动时是否以“选中对象”为目标。
// 后续会取消对象选择，因此不能再依赖 doc.selection.length 判断该模式。
var selectionMode = false;
try {
    selectionMode = !!(doc && doc.selection && doc.selection.length > 0);
} catch (e) {
    selectionMode = false;
}

if (selectionMode) {
    dialog.text = dialog.text + "（已选中对象）";
    AdaptiveArtboard.enabled = false;
    AdaptiveArtboard.value = false;
    hotStampingMark.value = false;
    whiteInkLayer.value = false;
    whiteInkLayer.enabled = false;
}

var direction = {
    value: false
}
var cb6 = {
    value: false
}

positionDropdown.onChange = function(e) {
    positionDropdown.selection.text === "内侧" ? direction.value = true : direction.value = false;
    if(direction.value) {
        AdaptiveArtboard.value = false;
        AdaptiveArtboard.enabled = false;
        PrintingCornerLine.value = false;
        PrintingCornerLine.enabled = false;
    } else {
        if (!selectionMode) {
            AdaptiveArtboard.enabled = true;
        }
        PrintingCornerLine.enabled = true;
    }
}

// 白墨只服务于冷烫标记：未启用冷烫时不可选择，并强制取消勾选。
hotStampingMark.onClick = function () {
    if (hotStampingMark.value) {
        whiteInkLayer.enabled = true;
    } else {
        whiteInkLayer.value = false;
        whiteInkLayer.enabled = false;
    }
}

FileInformation.onClick = function () {
    FileInformation.value ? Comment_text.enabled = true : Comment_text.enabled = false
}
Bisector.onClick = function () {
    Bisector.value ? Panel_3.enabled = true : Panel_3.enabled = false
}
Grating.onClick = function () {
    if (Grating.value) lineWidthInput.text = "0.04";
}
var onClickCount = 0;
statictext5.addEventListener('click', function() {
    onClickCount += 1;
    if (onClickCount >= 5) {
        lineWidthInput.enabled = true
    }
});

var exportFolder = Folder.myDocuments + "/YM_AI_Scripts";
if (!Folder(exportFolder).exists) Folder(exportFolder).create();

var storageFile = new File(exportFolder + "/ym_settings.json");

function logRuntimeWarning(message) {
    try {
        $.writeln("[云漫标记集] " + message);
        return true;
    } catch (e) {
        return false;
    }
}

function closeFileSafely(file) {
    try {
        file.close();
        return true;
    } catch (e) {
        return false;
    }
}

function loadStoredParams(file) {
    if (!file.exists) return null;
    try {
        if (!file.open("r")) return null;
        var raw = file.read();
        file.close();
        if (!raw) return null;
        var parsed = JSON.parse(raw);
        return parsed && typeof parsed === "object" ? parsed : null;
    } catch (e) {
        closeFileSafely(file);
        logRuntimeWarning("设置文件读取失败，已使用默认设置：" + e.message);
        return null;
    }
}

function saveStoredParams(file, data) {
    try {
        if (!file.open("w")) return false;
        file.write(JSON.stringify(data));
        file.close();
        return true;
    } catch (e) {
        closeFileSafely(file);
        logRuntimeWarning("设置文件保存失败：" + e.message);
        return false;
    }
}

var params = {
    "lineWidthInputEnabled" : lineWidthInput.enabled
}
var savedParams = loadStoredParams(storageFile);
if (savedParams) {
    // 更新参数
    if (typeof savedParams.lineWidthInputEnabled === "boolean") {
        lineWidthInput.enabled = savedParams.lineWidthInputEnabled;
        params.lineWidthInputEnabled = savedParams.lineWidthInputEnabled;
    }
}

function parseFiniteInput(text) {
    var normalized = String(text).replace(/^\s+|\s+$/g, "");
    if (!normalized) return null;
    var value = Number(normalized);
    return isFinite(value) ? value : null;
}

var validatedInputs = null;
// 确定按钮事件
ok.onClick = function() {
    var markAreaMM = parseFiniteInput(markRadiusMMInput.text);
    var offsetMM = parseFiniteInput(offsetMMInput.text);
    var lineWidthMM = parseFiniteInput(lineWidthInput.text);
    var horizontalCount = parseFiniteInput(horizontalDirection.text);
    var verticalCount = parseFiniteInput(verticalDirection.text);
    var horizontalSpaceMM = parseFiniteInput(spacing_1.text);
    var verticalSpaceMM = parseFiniteInput(spacing_2.text);

    if (markAreaMM === null || offsetMM === null || markAreaMM < 4 || offsetMM < 0) {
        alert("输入的标记大小必须大于等于4mm且偏移大于等于0mm！", "错误");
        return;
    }
    if (lineWidthMM === null || lineWidthMM <= 0) {
        alert("线宽必须是大于0的数字！", "错误");
        return;
    }
    if (horizontalCount === null || verticalCount === null
        || horizontalCount < 1 || verticalCount < 1
        || Math.floor(horizontalCount) !== horizontalCount
        || Math.floor(verticalCount) !== verticalCount) {
        alert("等分线的水平数和垂直数必须是大于等于1的整数！", "错误");
        return;
    }
    if (horizontalSpaceMM === null || verticalSpaceMM === null
        || horizontalSpaceMM < 0 || verticalSpaceMM < 0) {
        alert("等分线间距必须是大于等于0的数字！", "错误");
        return;
    }

    collectSelectedSpotColorNames();
    validatedInputs = {
        markAreaMM: markAreaMM,
        offsetMM: offsetMM,
        lineWidthMM: lineWidthMM,
        horizontalCount: horizontalCount,
        verticalCount: verticalCount,
        horizontalSpaceMM: horizontalSpaceMM,
        verticalSpaceMM: verticalSpaceMM
    };
    dialog.close(true);
}

	// YunLi 面板传入参数时不弹出这个对话框，控件值仍走原来的生成逻辑。
	function applyYunLiMarks(raw) {
	    var p = raw || {};
	    function num(v, fallback) {
	        var n = parseFiniteInput(v === undefined || v === null ? "" : String(v));
	        return n === null ? fallback : n;
	    }
	    function flag(v, fallback) {
	        if (v === undefined || v === null) return fallback;
	        return v === true || v === "true";
	    }
	    markRadiusMMInput.text = String(num(p.size, 6));
	    offsetMMInput.text = String(num(p.offset, 2));
	    lineWidthInput.text = String(num(p.stroke, 0.07));
	    var inside = flag(p.inside, false);
	    positionDropdown.selection = inside ? 1 : 0;
	    direction.value = inside;
	    var markAreaMM = parseFiniteInput(markRadiusMMInput.text);
	    var offsetMM = parseFiniteInput(offsetMMInput.text);
	    var lineWidthMM = parseFiniteInput(lineWidthInput.text);
	    var horizontalCount = num(p.hCount, 2);
	    var verticalCount = num(p.vCount, 4);
	    var horizontalSpaceMM = num(p.hSpace, 6);
	    var verticalSpaceMM = num(p.vSpace, 6);
	    horizontalDirection.text = String(horizontalCount);
	    verticalDirection.text = String(verticalCount);
	    spacing_1.text = String(horizontalSpaceMM);
	    spacing_2.text = String(verticalSpaceMM);
	    if (markAreaMM === null || offsetMM === null || markAreaMM < 4 || offsetMM < 0) {
	        throw new Error("输入的标记大小必须大于等于4mm且偏移大于等于0mm！");
	    }
	    if (lineWidthMM === null || lineWidthMM <= 0) {
	        throw new Error("线宽必须是大于0的数字！");
	    }
	    if (horizontalCount < 1 || verticalCount < 1
	        || Math.floor(horizontalCount) !== horizontalCount
	        || Math.floor(verticalCount) !== verticalCount) {
	        throw new Error("等分线的水平数和垂直数必须是大于等于1的整数！");
	    }
	    if (horizontalSpaceMM < 0 || verticalSpaceMM < 0) {
	        throw new Error("等分线间距必须是大于等于0的数字！");
	    }
	    PrintingCornerLine.value = flag(p.cornerLine, true);
	    hotStampingMark.value = flag(p.hotStamp, false);
	    cuttingMark.value = flag(p.cutMark, true);
	    Bisector.value = flag(p.bisector, false);
	    Grating.value = flag(p.grating, false);
	    AdaptiveArtboard.value = flag(p.adaptArtboard, true);
	    whiteInkLayer.value = flag(p.whiteInk, false);
	    PrintingColorSeparation.value = flag(p.separation, true);
	    FileInformation.value = flag(p.fileInfo, true);
	    Comment_text.text = p.comment ? String(p.comment) : "";
	    if (selectionMode) {
	        AdaptiveArtboard.value = false;
	        hotStampingMark.value = false;
	        whiteInkLayer.value = false;
	    }
	    if (direction.value) {
	        AdaptiveArtboard.value = false;
	        PrintingCornerLine.value = false;
	    }
	    if (!hotStampingMark.value) whiteInkLayer.value = false;
	    var wanted = p.spots || [];
	    var i, j, on;
	    for (i = 0; i < spotColorSelectorItems.length; i++) {
	        on = false;
	        for (j = 0; j < wanted.length; j++) {
	            if (wanted[j] === spotColorSelectorItems[i].name) on = true;
	        }
	        spotColorSelectorItems[i].control.value = on;
	    }
	    collectSelectedSpotColorNames();
	    validatedInputs = {
	        markAreaMM: markAreaMM,
	        offsetMM: offsetMM,
	        lineWidthMM: lineWidthMM,
	        horizontalCount: horizontalCount,
	        verticalCount: verticalCount,
	        horizontalSpaceMM: horizontalSpaceMM,
	        verticalSpaceMM: verticalSpaceMM
	    };
	    return true;
	}
	var myReturn = false;
	var runningInYunLi = !!$.global.YUNLI_MARKS;
	if (runningInYunLi) {
	    var yunliMarksPayload = $.global.YUNLI_MARKS;
	    $.global.YUNLI_MARKS = null;
	    myReturn = applyYunLiMarks(yunliMarksPayload);
	} else {
	    dialog.center();
	    myReturn = dialog.show();
	}
var activeDocumentForRun = null;
var printMarkNotePrefix = "com.yunli.tools.print-marks/v1\n";
var originalActiveLayer = null;
var originalActiveArtboardIndex = -1;
var documentContextReady = false;
try {
    // 对话框显示期间可能关闭了原文档，生成前重新获取当前文档。
    if (myReturn == true && app.documents.length > 0) {
        activeDocumentForRun = app.activeDocument;
        if (activeDocumentForRun) {
            originalActiveLayer = activeDocumentForRun.activeLayer;
            originalActiveArtboardIndex = activeDocumentForRun.artboards.getActiveArtboardIndex();
            documentContextReady = true;
        }
    }
} catch (e) {
    activeDocumentForRun = null;
    documentContextReady = false;
}
if (myReturn == true && documentContextReady) {
    doc = activeDocumentForRun;
    var pointTomm = 2.83464566929134;
    var markArea = validatedInputs.markAreaMM * pointTomm; // 用户输入的大小
    var markOffset = direction.value
        ? -((validatedInputs.markAreaMM + validatedInputs.offsetMM) * pointTomm)
        : validatedInputs.offsetMM * pointTomm; // 用户输入标记与画板间距
    var strokeWidth = validatedInputs.lineWidthMM * pointTomm; // 整体描边线条宽度
    var registrationMarkWidth = validatedInputs.lineWidthMM * pointTomm; // 套准标记线条宽度
    var markSpacing = 30 * pointTomm; // 冷烫标记相邻间距（毫米）
    var markRadius = markArea / 2; // 角线十字圆半径
    var reticleLength = markArea / 2; // 标记里十字线从相交点出发每端延伸的长度
    var margin = markArea * 0.03; // 白底沿标记排列方向的覆盖余量
    var stripWidth = markArea; // 白底厚度与标记区域一致，不向纸张外缘额外扩展
    var compensation = markOffset + markRadius * 2; // 宽度补偿

    var documentColorSpace;
    // 不自动判断图稿实际使用的专色；专色完全由用户在界面中手动勾选。
    var documentMonochrome = { isMonochrome: false, color: null };
    var fonts = app.textFonts; // 字体信息
    var infoTextFont = getPreferredInfoFont(fonts);
    var fontSize = 9; // 字体大小
    var textHeight = 0; // 单位MM 字高
    var regRoundSize = 3.6 * pointTomm; // 四边套准圆大小
    var pw = 0;
    var ph = 0;
    var x = 0;
    var y = 0;
    var left = 0;
    var top = 0;
    var right = 0;
    var bottom = 0;
    var regGroup, topMarksGroup, rightMarksGroup, bottomMarksGroup,
        leftMarksGroup, cornerMarkGroup, textGroup, alignmentLineGroup;
    var documentInformationTextContent, dimensionInformationTextContent;

    var spotColorInfo = getSelectedSpotColorInfo(doc, selectedSpotColorNames);

    // 冷烫信息布局异常统一收集，避免多画板时连续弹窗。
    var layoutWarnings = [];
    var currentLayoutContext = "";

    // 等分线参数
    var hBisector = validatedInputs.horizontalCount;
    var vBisector = validatedInputs.verticalCount;
    var hBSpace = validatedInputs.horizontalSpaceMM * pointTomm;
    var vBSpace = validatedInputs.verticalSpaceMM * pointTomm;
    var mCMYK = [createCMYKColor(100, 0, 0, 0), createCMYKColor(0, 100, 0, 0), createCMYKColor(0, 0, 100, 0), createCMYKColor(0, 0, 0, 100)];
    
    // 获取文档颜色模式
    documentColorSpace = doc.documentColorSpace;

    var markLayerName = "标记图层";
    var whiteLayerName = "白墨层";
    var markLayer = getLayerByName(markLayerName);
    var whiteLayer = getLayerByName(whiteLayerName);
    var processColors;
    var docName;
    var markRun = { createdGroups: [], createdLayers: [], resizedArtboards: [], hiddenGroups: [], newWhiteSpot: null };
    var runSucceeded = false;

    try {
        var selectedObjects = doc.selection;
        var targets = getPrintMarkTargets(selectedObjects);
        var generateWhiteInk = targets[0].scope.kind === "artboard" && whiteInkLayer.value && hotStampingMark.value;
        collectPreviousPrintMarks(markLayer, "marks", targets);
        collectPreviousPrintMarks(whiteLayer, "white", targets);
        assertPrintMarkLayerWritable(markLayer);
        if (generateWhiteInk) assertPrintMarkLayerWritable(whiteLayer);
        assertPreviousPrintMarksWritable(targets);

        if (!markLayer) markLayer = addPrintMarkLayer(markLayerName, markRun);
        if (generateWhiteInk && !whiteLayer) {
            whiteLayer = addPrintMarkLayer(whiteLayerName, markRun);
        }
        doc.activeLayer = markLayer;
        processColors = resolveRegistrationColor(doc);

        if (!runningInYunLi && targets.length >= 50) {
            alert("注意:页面数量超过 50 时需要较多的内存与较长的运行时间，请耐心等候。\n当出现 \"PARM\"错误时，请关掉一些不用的软件以释放可用内存！", "提示");
        }
        for (var j = 0; j < targets.length; j++) {
            generatePrintMarks(targets[j], markRun);
        }
        stagePreviousPrintMarks(targets, markRun);
        runSucceeded = true;
    } catch (e) {
        rollbackPrintMarkRun(markRun);
        if (runningInYunLi) throw e;
        alert(e.message || String(e), "无法生成标记");
    } finally {
        restoreDocumentContext(doc, originalActiveLayer, originalActiveArtboardIndex);
    }

    if (runSucceeded) {
        removeReplacedPrintMarks(markRun);
        showLayoutWarnings();
    }

    params.lineWidthInputEnabled = lineWidthInput.enabled;

    // 保存参数到本地文件（YunLi 面板嵌入模式不覆盖独立脚本配置）
    if (!runningInYunLi) saveStoredParams(storageFile, params);
} else if (myReturn == true) {
    if (runningInYunLi) throw new Error("当前没有可用文档，已取消生成。");
    alert("当前没有可用文档，已取消生成。", "错误");
}

// 画板不提供 UUID。记录名称和实测边界，名称重复且边界无法区分时保留旧组。
function getPrintMarkTargets(selection) {
    if (selection && selection.length > 0) {
        var selectedBounds = getBounds(selection);
        if (!isPrintMarkRect(selectedBounds, true)) throw new Error("当前选区没有可用的对象边界。");
        var ids = [];
        for (var i = 0; i < selection.length; i++) {
            var id = getPrintMarkItemId(selection[i]);
            if (!id) {
                ids = [];
                break;
            }
            ids.push(id);
        }
        return [{ scope: { kind: "selection", ids: ids.sort() }, before: selectedBounds, previous: [] }];
    }

    var targets = [];
    var artboards = doc.artboards;
    for (var j = 0; j < artboards.length; j++) {
        var board = artboards[j];
        var name = String(board.name);
        var uniqueName = !!name;
        for (var k = 0; uniqueName && k < artboards.length; k++) {
            if (k !== j && String(artboards[k].name) === name) uniqueName = false;
        }
        targets.push({
            index: j, artboard: board, before: board.artboardRect,
            scope: { kind: "artboard", name: name, uniqueName: uniqueName }, previous: []
        });
    }
    if (!targets.length) throw new Error("当前文档没有可用画板。");
    return targets;
}

function getPrintMarkItemId(item) {
    try { return item.uuid ? String(item.uuid) : ""; } catch (e) { return ""; }
}

function isPrintMarkRect(bounds, allowLine) {
    if (!bounds || bounds.length !== 4) return false;
    for (var i = 0; i < 4; i++) {
        if (typeof bounds[i] !== "number" || !isFinite(bounds[i])) return false;
    }
    return allowLine ? bounds[2] >= bounds[0] && bounds[1] >= bounds[3]
        : bounds[2] > bounds[0] && bounds[1] > bounds[3];
}

function samePrintMarkRect(a, b) {
    for (var i = 0; i < 4; i++) {
        if (Math.abs(a[i] - b[i]) > 0.01) return false;
    }
    return true;
}

function findPreviousPrintMarkTarget(record, targets) {
    var scope = record.scope;
    if (scope.kind === "selection") {
        var current = targets[0].scope;
        if (current.kind !== "selection" || current.ids.length === 0
            || current.ids.length !== scope.ids.length) return null;
        for (var j = 0; j < current.ids.length; j++) {
            if (current.ids[j] !== scope.ids[j]) return null;
        }
        return targets[0];
    }

    var nameMatch = null;
    var boundsMatch = null;
    var exactMatch = null;
    var boundsCount = 0;
    var exactCount = 0;
    for (var i = 0; i < targets.length; i++) {
        var target = targets[i];
        if (target.scope.kind !== "artboard") continue;
        var sameName = target.scope.name === scope.name;
        if (sameName && scope.uniqueName && target.scope.uniqueName) nameMatch = target;
        if (samePrintMarkRect(target.before, scope.applied) || samePrintMarkRect(target.before, scope.base)) {
            boundsMatch = target;
            boundsCount++;
            if (sameName) {
                exactMatch = target;
                exactCount++;
            }
        }
    }
    if (exactCount === 1) return exactMatch;
    if (nameMatch) return nameMatch;
    return boundsCount === 1 ? boundsMatch : null;
}

function readPrintMarkNote(group, role) {
    var note = group.note || "";
    if (note.indexOf(printMarkNotePrefix) !== 0) return null;
    try {
        var record = JSON.parse(note.substring(printMarkNotePrefix.length));
        if (!record || record.role !== role || !record.scope) return null;
        // 复制生成组时，Illustrator 会复制备注，但不会沿用源对象 UUID。
        if (record.id && record.id !== getPrintMarkItemId(group)) return null;
        var scope = record.scope;
        if (scope.kind === "artboard" && typeof scope.name === "string"
            && isPrintMarkRect(scope.base) && isPrintMarkRect(scope.applied)) return record;
        if (scope.kind === "selection" && scope.ids instanceof Array && scope.ids.length > 0) return record;
    } catch (e) {}
    return null;
}

function collectPreviousPrintMarks(layer, role, targets) {
    if (!layer) return;
    for (var i = 0; i < layer.groupItems.length; i++) {
        var group = layer.groupItems[i];
        if (group.parent !== layer) continue;
        var record = readPrintMarkNote(group, role);
        if (!record) continue;
        var target = findPreviousPrintMarkTarget(record, targets);
        if (target) target.previous.push({ group: group, layer: layer, role: role, scope: record.scope });
    }
}

function assertPrintMarkLayerWritable(layer) {
    var issue = getLayerWriteIssue(layer);
    if (issue) throw new Error(issue + "\n请先显示并解锁该图层后重试。");
}

function assertPreviousPrintMarksWritable(targets) {
    for (var i = 0; i < targets.length; i++) {
        var previous = targets[i].previous;
        for (var j = 0; j < previous.length; j++) {
            assertPrintMarkLayerWritable(previous[j].layer);
            if (previous[j].group.locked) throw new Error("旧印刷标记组已锁定，请先解锁后重试。");
        }
    }
}

function addPrintMarkLayer(name, run) {
    var layer = doc.layers.add();
    run.createdLayers.push(layer);
    layer.name = name;
    return layer;
}

function addPrintMarkGroup(layer, name, run) {
    var group = layer.groupItems.add();
    run.createdGroups.push(group);
    group.name = name;
    return group;
}

function writePrintMarkNote(group, scope, role) {
    group.note = printMarkNotePrefix + JSON.stringify({ role: role, id: getPrintMarkItemId(group), scope: scope });
    if (!readPrintMarkNote(group, role) && (scope.kind !== "selection" || scope.ids.length > 0)) {
        throw new Error("无法保存印刷标记的归属信息。");
    }
}

function getPrintMarkBase(target) {
    var hiddenBase = null;
    for (var i = 0; i < target.previous.length; i++) {
        var old = target.previous[i];
        if (old.role !== "marks" || !samePrintMarkRect(target.before, old.scope.applied)) continue;
        if (!old.group.hidden) return old.scope.base;
        if (!hiddenBase) hiddenBase = old.scope.base;
    }
    return hiddenBase || target.before;
}

function generatePrintMarks(target, run) {
    var scope = target.scope;
    var base = target.before;
    var scopeLabel = "选中对象";
    docName = "文件名: " + getDisplayFileName();
    if (target.artboard) {
        doc.artboards.setActiveArtboardIndex(target.index);
        scopeLabel = "画板 " + (target.index + 1);
        docName += "  页码: " + doc.artboards.length + "-" + (target.index + 1);
        base = getPrintMarkBase(target);
    }
    currentLayoutContext = scopeLabel;
    left = x = base[0];
    top = base[1];
    right = base[2];
    bottom = y = base[3];
    pw = right - left;
    ph = top - bottom;

    var markGroup = addPrintMarkGroup(markLayer, "印刷标记 · " + scopeLabel, run);
    main(markGroup);
    var whiteGroup = null;
    if (generateWhiteInk) {
        whiteGroup = addPrintMarkGroup(whiteLayer, "冷烫白底 · " + scopeLabel, run);
        createBorderRectanglesInsideArtboard(whiteGroup, run);
    }

    if (target.artboard) {
        scope.base = base;
        scope.applied = target.before.slice(0);
        if (AdaptiveArtboard.value) {
            var pad = markOffset + markArea;
            var expanded = [left - pad, top + pad, right + pad, bottom - pad];
            if (!samePrintMarkRect(target.before, expanded)) {
                run.resizedArtboards.push(target);
                target.artboard.artboardRect = expanded;
                scope.applied = target.artboard.artboardRect;
            }
        }
    }
    writePrintMarkNote(markGroup, scope, "marks");
    if (whiteGroup) writePrintMarkNote(whiteGroup, scope, "white");
}

function stagePreviousPrintMarks(targets, run) {
    for (var i = 0; i < targets.length; i++) {
        var previous = targets[i].previous;
        for (var j = 0; j < previous.length; j++) {
            var group = previous[j].group;
            var wasHidden = group.hidden;
            run.hiddenGroups.push({ group: group, wasHidden: wasHidden });
            if (!wasHidden) group.hidden = true;
        }
    }
}

function removeReplacedPrintMarks(run) {
    for (var i = 0; i < run.hiddenGroups.length; i++) {
        // 若宿主拒绝删除，旧组保持隐藏，下一次执行仍可按归属清理。
        removePrintMarkItem(run.hiddenGroups[i].group, "已隐藏的旧印刷标记");
    }
}

function removePrintMarkItem(item, label) {
    try { item.remove(); } catch (e) { logRuntimeWarning("无法移除" + label + "：" + e.message); }
}

function rollbackPrintMarkRun(run) {
    for (var i = run.hiddenGroups.length - 1; i >= 0; i--) {
        var state = run.hiddenGroups[i];
        try { state.group.hidden = state.wasHidden; }
        catch (e) { logRuntimeWarning("无法恢复旧印刷标记显示状态：" + e.message); }
    }
    for (var j = run.resizedArtboards.length - 1; j >= 0; j--) {
        var target = run.resizedArtboards[j];
        try { target.artboard.artboardRect = target.before; }
        catch (e) { logRuntimeWarning("无法恢复画板尺寸：" + e.message); }
    }
    for (var k = run.createdGroups.length - 1; k >= 0; k--) {
        removePrintMarkItem(run.createdGroups[k], "本轮生成组");
    }
    for (var m = run.createdLayers.length - 1; m >= 0; m--) {
        removePrintMarkItem(run.createdLayers[m], "本轮生成图层");
    }
    if (run.newWhiteSpot) removePrintMarkItem(run.newWhiteSpot, "本轮建立的白墨专色");
}

function main(markGroup) {
    regGroup = markGroup.groupItems.add();
    topMarksGroup = markGroup.groupItems.add();
    rightMarksGroup = markGroup.groupItems.add();
    bottomMarksGroup = markGroup.groupItems.add();
    leftMarksGroup = markGroup.groupItems.add();
    cornerMarkGroup = markGroup.groupItems.add();
    textGroup = markGroup.groupItems.add();
    alignmentLineGroup = markGroup.groupItems.add();

    if (hotStampingMark.value) {
        createMark();
    }
    
    if (cuttingMark.value) {
        // 左上
        createCornerMark(left - markOffset - markRadius, top + markOffset + markRadius, markRadius, cornerMarkGroup);
        // 右上
        createCornerMark(right + markOffset + markRadius, top + markOffset + markRadius, markRadius, cornerMarkGroup);
        // 左下
        createCornerMark(left - markOffset - markRadius, bottom - markOffset - markRadius, markRadius, cornerMarkGroup);
        // 右下
        createCornerMark(right + markOffset + markRadius, bottom - markOffset - markRadius, markRadius, cornerMarkGroup);
    }

    if (PrintingCornerLine.value) {
        regmark();
    }

    if (Grating.value) {
        createAlignmentLine(left - markOffset - markRadius, top + markOffset + markRadius, markRadius, alignmentLineGroup, "left");
        createAlignmentLine(right + markOffset + markRadius, top + markOffset + markRadius, markRadius, alignmentLineGroup, "right");
        createAlignmentLine(left - markOffset - markRadius, top + markOffset + markRadius, markRadius, alignmentLineGroup, "top");   
        createAlignmentLine(left - markOffset - markRadius, bottom - markOffset - markRadius, markRadius, alignmentLineGroup, "bottom");
    } else if (PrintingCornerLine.value) {
        if (!Grating.value) {
        // 左上
        createAngularLine(left - markOffset - markRadius, top + markOffset + markRadius, markRadius, cornerMarkGroup, "upperLeft");
        // // 右上
        createAngularLine(right + markOffset + markRadius, top + markOffset + markRadius, markRadius, cornerMarkGroup, "upperRight");
        // // 左下
        createAngularLine(left - markOffset - markRadius, bottom - markOffset - markRadius, markRadius, cornerMarkGroup, "leftLower");
        // // 右下
        createAngularLine(right + markOffset + markRadius, bottom - markOffset - markRadius, markRadius, cornerMarkGroup, "lowRight");
        }
    }
    
    if (Bisector.value) {
        bisector();
    }
    // 创建文字
    if (FileInformation.value) {
        documentInformationTextContent = docName + filenameDate();
        dimensionInformationTextContent = pagesize();
        if (Comment_text.text) {
            documentInformationTextContent += " 注释 : " + Comment_text.text + "。";
        }
        createText();
    }
    // 创建分色信息
    if (PrintingColorSeparation.value) {
        colorname();
    }
}

// 创建识别标识：四边都生成；中点留给角线，向两边每 30mm 铺一颗，距扩展后边角不足 30mm 则停
function createMark() {
    var midX = (left + right) / 2;
    var midY = (top + bottom) / 2;
    var expanded = getExpandedArtboardBounds();
    placeHotStampMarksOnEdge(midX, top + markOffset + reticleLength, "h", expanded.left, expanded.right, topMarksGroup);
    placeHotStampMarksOnEdge(midX, bottom - markOffset - reticleLength, "h", expanded.left, expanded.right, bottomMarksGroup);
    placeHotStampMarksOnEdge(right + markOffset + reticleLength, midY, "v", expanded.bottom, expanded.top, rightMarksGroup);
    placeHotStampMarksOnEdge(left - markOffset - reticleLength, midY, "v", expanded.bottom, expanded.top, leftMarksGroup);
}

function getExpandedArtboardBounds() {
    var extraLeft = 0;
    var extraRight = 0;
    var extraTop = 0;
    var extraBottom = 0;
    if (AdaptiveArtboard.value) {
        var pad = markOffset + markArea; // 白墨不改变扩展范围
        extraLeft = extraRight = extraTop = extraBottom = pad;
    }
    return {
        left: left - extraLeft,
        right: right + extraRight,
        top: top + extraTop,
        bottom: bottom - extraBottom
    };
}

function collectOutwardPositions(mid, end) {
    var tol = 0.05 * pointTomm;
    var sign = end > mid ? 1 : -1;
    var positions = [];
    var step = 1;
    while (step < 200) {
        var p = mid + sign * step * markSpacing;
        var remaining = (sign > 0) ? (end - p) : (p - end);
        if (remaining + tol < markSpacing) break;
        positions.push(p);
        step++;
    }
    return positions;
}

function filterHotStampPositions(positions, cx, cy, axis) {
    var out = [];
    for (var i = 0; i < positions.length; i++) {
        var mx = (axis === "h") ? positions[i] : cx;
        var my = (axis === "h") ? cy : positions[i];
        if (cuttingMark.value && isCoveredByCornerMark(mx, my)) continue;
        out.push(positions[i]);
    }
    return out;
}

function getHotStampEdgePositions(cx, cy, axis, low, high) {
    var mid = (axis === "h") ? cx : cy;
    return {
        low: filterHotStampPositions(collectOutwardPositions(mid, low), cx, cy, axis),
        high: filterHotStampPositions(collectOutwardPositions(mid, high), cx, cy, axis)
    };
}

function placeHotStampSequence(positions, cx, cy, axis, group) {
    for (var i = 0; i < positions.length; i++) {
        var mx = (axis === "h") ? positions[i] : cx;
        var my = (axis === "h") ? cy : positions[i];
        createMarkWithNumber(mx, my, (i % 2) + 1, group, processColors);
    }
}

function placeHotStampMarksOnEdge(cx, cy, axis, low, high, group) {
    var parts = getHotStampEdgePositions(cx, cy, axis, low, high);
    placeHotStampSequence(parts.low, cx, cy, axis, group);
    placeHotStampSequence(parts.high, cx, cy, axis, group);
}

function isCoveredByCornerMark(mx, my) {
    var r = markRadius;
    var cover = r + reticleLength;
    var coverSq = cover * cover;
    var corners = [
        [left - markOffset - r, top + markOffset + r],
        [right + markOffset + r, top + markOffset + r],
        [left - markOffset - r, bottom - markOffset - r],
        [right + markOffset + r, bottom - markOffset - r]
    ];
    for (var i = 0; i < corners.length; i++) {
        var dx = mx - corners[i][0];
        var dy = my - corners[i][1];
        if (dx * dx + dy * dy < coverSq) return true;
    }
    return false;
}
// 1 = 圆十字，2 = 四角圆弧十字
function createMarkWithNumber(x, y, number, group, color) {
    switch (number) {
        case 1:
            createCircularReticle(x, y, (markArea / 4), reticleLength, group, color);
            break;
        case 2:
            createCircularReticleFourSidesArc(x, y, reticleLength * 0.33, reticleLength, group, color);
            break;
        default:
            if (runningInYunLi) throw new Error("生成失败！");
            alert("生成失败！");
            break;
    }
}

// 圆形十字线四边弧线
function createCircularReticleFourSidesArc(x, y, offset, length, group, color) {

    var radius = length / 4; 
    var fourSidesLength = (length - radius - offset) * 0.85 //四边线长

    // 绘制垂直线（穿过中心点）
    var verticalLine = group.pathItems.add();
    verticalLine.setEntirePath([[x, y - length], [x, y + length]]);

    // 绘制水平线（穿过中心点）
    var horizontalLine = group.pathItems.add();
    horizontalLine.setEntirePath([[x - length, y], [x + length, y]]);

    // 左上角半圆
    var topLeftCornerHalfCirclePath = group.pathItems.add();
    topLeftCornerHalfCirclePath.setEntirePath([[x - radius - offset - fourSidesLength, y + offset], [x - radius - offset, y + offset], [x - offset, y + radius + offset], [x - offset, y + radius + offset + fourSidesLength]]);
    var topLeftCornerStartPoint = topLeftCornerHalfCirclePath.pathPoints[1];
    topLeftCornerStartPoint.rightDirection = [x - offset, y + offset];
    topLeftCornerStartPoint.leftDirection = topLeftCornerStartPoint.anchor;
    topLeftCornerStartPoint.pointType = PointType.SMOOTH;

    // 右上角半圆
    var topRightCornerHalfCirclePath = group.pathItems.add();
    topRightCornerHalfCirclePath.setEntirePath([[x + radius + offset + fourSidesLength, y + offset], [x + radius + offset, y + offset], [x + offset, y + radius + offset], [x + offset, y + radius + offset + fourSidesLength]]);
    var topRightCornerStartPoint = topRightCornerHalfCirclePath.pathPoints[1];
    topRightCornerStartPoint.rightDirection = [x + offset, y + offset];
    topRightCornerStartPoint.leftDirection = topRightCornerStartPoint.anchor;
    topRightCornerStartPoint.pointType = PointType.SMOOTH;

    // 左下角半圆
    var bottomLeftCornerHalfCirclePath = group.pathItems.add();
    bottomLeftCornerHalfCirclePath.setEntirePath([[x - radius - offset - fourSidesLength, y - offset], [x - radius - offset, y - offset], [x - offset, y - radius - offset], [x - offset, y - radius - offset - fourSidesLength]]);
    var bottomLeftCornerStartPoint = bottomLeftCornerHalfCirclePath.pathPoints[1];
    bottomLeftCornerStartPoint.rightDirection = [x - offset, y - offset];
    bottomLeftCornerStartPoint.leftDirection = bottomLeftCornerStartPoint.anchor;
    bottomLeftCornerStartPoint.pointType = PointType.SMOOTH;

    // 右下角半圆
    var bottomRightCornerHalfCirclePath = group.pathItems.add();
    bottomRightCornerHalfCirclePath.setEntirePath([[x + radius + offset + fourSidesLength, y - offset], [x + radius + offset, y - offset], [x + offset, y - radius - offset], [x + offset, y - radius - offset - fourSidesLength]]);
    var bottomRightCornerStartPoint = bottomRightCornerHalfCirclePath.pathPoints[1];
    bottomRightCornerStartPoint.rightDirection = [x + offset, y - offset];
    bottomRightCornerStartPoint.leftDirection = bottomRightCornerStartPoint.anchor;
    bottomRightCornerStartPoint.pointType = PointType.SMOOTH;

    topLeftCornerHalfCirclePath.stroked = true;
    topLeftCornerHalfCirclePath.filled = false;
    topLeftCornerHalfCirclePath.strokeWidth = registrationMarkWidth;
    topLeftCornerHalfCirclePath.strokeColor = color;

    topRightCornerHalfCirclePath.stroked = true;
    topRightCornerHalfCirclePath.filled = false;
    topRightCornerHalfCirclePath.strokeWidth = registrationMarkWidth;
    topRightCornerHalfCirclePath.strokeColor = color;

    bottomLeftCornerHalfCirclePath.stroked = true;
    bottomLeftCornerHalfCirclePath.filled = false;
    bottomLeftCornerHalfCirclePath.strokeWidth = registrationMarkWidth;
    bottomLeftCornerHalfCirclePath.strokeColor = color;

    bottomRightCornerHalfCirclePath.stroked = true;
    bottomRightCornerHalfCirclePath.filled = false;
    bottomRightCornerHalfCirclePath.strokeWidth = registrationMarkWidth;
    bottomRightCornerHalfCirclePath.strokeColor = color;

    verticalLine.stroked = true;
    verticalLine.filled = false;
    verticalLine.strokeWidth = registrationMarkWidth;
    verticalLine.strokeColor = color;

    horizontalLine.stroked = true;
    horizontalLine.filled = false;
    horizontalLine.strokeWidth = registrationMarkWidth;
    horizontalLine.strokeColor = color;
}
// 圆形十字线
function createCircularReticle(x, y, circleRadius, length, group, color) {
    
    var circle = group.pathItems.ellipse(y + circleRadius, x - circleRadius, circleRadius * 2, circleRadius * 2, false, true);

    var verticalLine = group.pathItems.add();
    verticalLine.setEntirePath([[x, y - length], [x, y + length]]);

    var horizontalLine = group.pathItems.add();
    horizontalLine.setEntirePath([[x - length, y], [x + length, y]]);

    circle.stroked = true;
    circle.strokeWidth = registrationMarkWidth;
    circle.filled = false;
    circle.strokeColor = color;

    verticalLine.stroked = true;
    verticalLine.filled = false;
    verticalLine.strokeWidth = registrationMarkWidth;
    verticalLine.strokeColor = color;

    horizontalLine.stroked = true;
    horizontalLine.filled = false;
    horizontalLine.strokeWidth = registrationMarkWidth;
    horizontalLine.strokeColor = color;
}
// 辅助函数用于生成实心圆和白色十字线标记
function createCornerMark(x, y, radius, group) {
    // 创建一个实心圆作为角标记，并添加到组
    var mark = group.pathItems.ellipse(y + radius, x - radius, radius * 2, radius * 2, false, true);
    mark.stroked = false;
    mark.filled = true;
    mark.fillColor = processColors;
}
// 绘制对位线
function createAlignmentLine(x, y, radius, group, g) {
    var pts = null;
    switch (g) {
        case "left": // 左边
            pts = [
                [x + radius, y + radius],
                [x + radius, y - radius - markOffset],
                [x - radius, y - radius - markOffset],
                [x + radius, y - radius - markOffset],
                [x + radius, y - 3 * radius - ph - 2 * markOffset],
                [x + radius, y - radius - ph - markOffset],
                [x - radius, y - radius - ph - markOffset]
            ];
            break;
        case "right": // 右边
            pts = [
                [x - radius, y + radius],
                [x - radius, y - radius - markOffset],
                [x + radius, y - radius - markOffset],
                [x - radius, y - radius - markOffset],
                [x - radius, y - 3 * radius - ph - 2 * markOffset],
                [x - radius, y - radius - ph - markOffset],
                [x + radius, y - radius - ph - markOffset]
            ];
            break;
        case "top": // 上边
            pts = [
                [x - radius, y - radius],
                [x + radius + markOffset, y - radius],
                [x + radius + markOffset, y + radius],
                [x + radius + markOffset, y - radius],
                [x + radius + markOffset + pw, y - radius],
                [x + radius + markOffset + pw, y + radius],
                [x + radius + markOffset + pw, y - radius],
                [x + 3 * radius + 2 * markOffset + pw, y - radius]
            ];
            break;
        case "bottom": // 下边
            pts = [
                [x - radius, y + radius],
                [x + radius + markOffset, y + radius],
                [x + radius + markOffset, y - radius],
                [x + radius + markOffset, y + radius],
                [x + radius + markOffset + pw, y + radius],
                [x + radius + markOffset + pw, y - radius],
                [x + radius + markOffset + pw, y + radius],
                [x + 3 * radius + 2 * markOffset + pw, y + radius]
            ];
            break;
        default:
            if (runningInYunLi) throw new Error("类型错误！");
            alert("类型错误！");
            return;
    }

    var linePath = group.pathItems.add();
    linePath.setEntirePath(pts);
    linePath.stroked = true;
    linePath.filled = false;
    linePath.strokeWidth = strokeWidth;
    linePath.strokeColor = processColors;
}
// 生成角线
function createAngularLine(x, y, radius, group, g) {
    // 绘制垂直线
    var verticalAngularLine = group.pathItems.add();
    // 绘制水平线
    var horizontalAngularLine = group.pathItems.add();

    switch (g) {
        case "upperLeft" :// 左上角
            verticalAngularLine.setEntirePath([[x + radius, y + radius], [x + radius, y - radius - markOffset], [x - radius, y - radius - markOffset]]);
            horizontalAngularLine.setEntirePath([[x - radius, y - radius], [x + radius + markOffset, y - radius], [x + radius + markOffset, y + radius]]);
            break;
        case "upperRight" :// 右上角
            verticalAngularLine.setEntirePath([[x - radius, y + radius], [x - radius, y - radius - markOffset], [x + radius, y - radius - markOffset]]);
            horizontalAngularLine.setEntirePath([[x + radius, y - radius], [x - radius - markOffset, y - radius], [x - radius - markOffset, y + radius]]);
            break;
        case "leftLower" :// 左下角
            verticalAngularLine.setEntirePath([[x + radius, y - radius], [x + radius, y + radius + markOffset], [x - radius, y + radius + markOffset]]);
            horizontalAngularLine.setEntirePath([[x - radius, y + radius], [x + radius + markOffset, y + radius], [x + radius + markOffset, y - radius]]);
            break;
        case "lowRight" :// 右下角
            verticalAngularLine.setEntirePath([[x - radius, y - radius], [x - radius, y + radius + markOffset], [x + radius, y + radius + markOffset]]);
            horizontalAngularLine.setEntirePath([[x + radius, y + radius], [x - radius - markOffset, y + radius], [x - radius - markOffset, y - radius]]);
            break;
        default:
            if (runningInYunLi) throw new Error("类型错误！");
            alert("类型错误！");
            break;
    }
    verticalAngularLine.stroked = true;
    verticalAngularLine.filled = false;
    verticalAngularLine.strokeWidth = strokeWidth;
    verticalAngularLine.strokeColor = processColors;

    horizontalAngularLine.stroked = true;
    horizontalAngularLine.filled = false;
    horizontalAngularLine.strokeWidth = strokeWidth;
    horizontalAngularLine.strokeColor = processColors;
}
// 四边对准线
function regmark() {
    var lineGroup = cornerMarkGroup.groupItems.add();
    var ellipse = lineGroup.pathItems.ellipse((regRoundSize / 2) + y, (-regRoundSize / 2) + x, regRoundSize, regRoundSize, false, true);
    ellipse.filled = false;
    ellipse.stroked = true;
    ellipse.strokeWidth = strokeWidth;
    ellipse.strokeColor = processColors;

    var line = new Array(2);
    for (var i = 0; i < 2; i += 1) {
        line[i] = lineGroup.pathItems.add();
        line[i].filled = false;
        line[i].stroked = true;
        line[i].strokeWidth = strokeWidth;
        line[i].strokeColor = processColors;
    }
    line[0].setEntirePath([
        [-(markArea / 2) + x, y],
        [(markArea / 2) + x, y]
    ]);
    line[1].setEntirePath([
        [x, -(markArea + markOffset) + y],
        [x, markArea + markOffset + y]
    ]);

    lineGroup.position = [(-lineGroup.width - markOffset) + x, ((ph + lineGroup.height) / 2) + y];
    lineGroup.duplicate().position = [pw + markOffset + x, ((ph + lineGroup.height) / 2) + y];
    lineGroup.duplicate();
    lineGroup.rotate(90);
    lineGroup.position = [((pw - lineGroup.width) / 2) + x, -markOffset + y];
    lineGroup.duplicate().position = [((pw - lineGroup.width) / 2) + x, ph + lineGroup.height + markOffset + y];
}
// 等分线
// 所有等分线的横向/纵向端点与角线的最外边界严格一致：
// 外侧模式 = 成品边界 ± (markOffset + markArea)；
// 内侧模式因 markOffset 为负值，同一公式会自然落到成品内部。
function createBisectorTick(group, x1, y1, x2, y2) {
    var line = group.pathItems.add();
    line.setEntirePath([[x1, y1], [x2, y2]]);
    line.filled = false;
    line.stroked = true;
    line.strokeWidth = strokeWidth;
    line.strokeColor = processColors;
    return line;
}

function bisector() {
    var lineGroup = regGroup.groupItems.add();

    // 与 createAngularLine / 外围标记使用同一套边界。
    var leftOuter = x - markOffset - markArea;
    var leftInner = x - markOffset;
    var rightInner = x + pw + markOffset;
    var rightOuter = x + pw + markOffset + markArea;
    var bottomOuter = y - markOffset - markArea;
    var bottomInner = y - markOffset;
    var topInner = y + ph + markOffset;
    var topOuter = y + ph + markOffset + markArea;

    // 纵向等分：在左右两侧生成水平短线。
    if (vBisector > 1) {
        if (vBSpace == 0) {
            var vEquidistant = ph / vBisector;
            for (var vML = 1; vML < vBisector; vML += 1) {
                var vPos = y + (vML * vEquidistant);
                createBisectorTick(lineGroup, leftOuter, vPos, leftInner, vPos);
                createBisectorTick(lineGroup, rightInner, vPos, rightOuter, vPos);
            }
        } else {
            var vEquidistantGap = (ph + vBSpace) / vBisector;
            for (var vMLGap = 1; vMLGap < vBisector; vMLGap += 1) {
                var vPosA = y + (vMLGap * vEquidistantGap);
                var vPosB = (y - vBSpace) + (vMLGap * vEquidistantGap);
                createBisectorTick(lineGroup, leftOuter, vPosA, leftInner, vPosA);
                createBisectorTick(lineGroup, leftOuter, vPosB, leftInner, vPosB);
                createBisectorTick(lineGroup, rightInner, vPosA, rightOuter, vPosA);
                createBisectorTick(lineGroup, rightInner, vPosB, rightOuter, vPosB);
            }
        }
    }

    // 横向等分：在上下两侧生成垂直短线。
    // 旧版 hBSpace == 0 时底边使用了 1.5*markArea / 0.5*markArea，
    // 会在默认 6mm 标记、2mm 偏移时比角线多伸出 1mm；这里统一改为精确边界。
    if (hBisector > 1) {
        if (hBSpace == 0) {
            var hEquidistant = pw / hBisector;
            for (var hML = 1; hML < hBisector; hML += 1) {
                var hPos = x + (hML * hEquidistant);
                createBisectorTick(lineGroup, hPos, bottomOuter, hPos, bottomInner);
                createBisectorTick(lineGroup, hPos, topInner, hPos, topOuter);
            }
        } else {
            var hEquidistantGap = (pw + hBSpace) / hBisector;
            for (var hMLGap = 1; hMLGap < hBisector; hMLGap += 1) {
                var hPosA = (x + (hMLGap * hEquidistantGap)) - hBSpace;
                var hPosB = x + (hMLGap * hEquidistantGap);
                createBisectorTick(lineGroup, hPosA, bottomOuter, hPosA, bottomInner);
                createBisectorTick(lineGroup, hPosB, bottomOuter, hPosB, bottomInner);
                createBisectorTick(lineGroup, hPosA, topInner, hPosA, topOuter);
                createBisectorTick(lineGroup, hPosB, topInner, hPosB, topOuter);
            }
        }
    }
}
// 创建标识白墨底色
function createBorderRectanglesInsideArtboard(rectangleGroup, markRun) {

    // 颜色名称
    var spotColorName = "White";
    // 定义一个新的专色
    var whiteInkSpot;
    if (spotColorExists(spotColorName)) {
        whiteInkSpot = doc.spots.getByName(spotColorName);
    } else {
        // 定义一个新的专色
        whiteInkSpot = doc.spots.add();
        markRun.newWhiteSpot = whiteInkSpot;
        whiteInkSpot.name = spotColorName;
        // 设置专色类型
        whiteInkSpot.colorType = ColorModel.SPOT;
        whiteInkSpot.color = createCMYKColor(100, 0, 0, 0);;
    }

    var spotColor = new SpotColor();
    spotColor.spot = whiteInkSpot;
    spotColor.tint = 100;

    if (hotStampingMark.value) {
        createWhiteInkByHotStampRange(rectangleGroup, spotColor);
    } else if (PrintingCornerLine.value) {
        createRectangle(rectangleGroup, left + margin, top + stripWidth + markOffset, (right - left) / 2 - (markArea + markOffset + margin), stripWidth, spotColor);
        createRectangle(rectangleGroup, left + (right - left) / 2 + (markArea + markOffset), top + stripWidth + markOffset, (right - left) / 2 - (markArea + markOffset + margin), stripWidth, spotColor);
        createRectangle(rectangleGroup, left + margin, bottom - markOffset, (right - left) / 2 - (markArea + markOffset + margin), stripWidth, spotColor);
        createRectangle(rectangleGroup, left + (right - left) / 2 + (markArea + markOffset), bottom - markOffset, (right - left) / 2 - (markArea + markOffset + margin), stripWidth, spotColor);
        createRectangle(rectangleGroup, left - stripWidth - markOffset, top - margin, stripWidth, (top - bottom) / 2 - (markArea + markOffset + margin), spotColor);
        createRectangle(rectangleGroup, left - stripWidth - markOffset, top - (top - bottom) / 2 - (markArea + markOffset), stripWidth, (top - bottom) / 2 - (markArea + markOffset + margin), spotColor);
        createRectangle(rectangleGroup, right + markOffset, top - margin, stripWidth, (top - bottom) / 2 - (markArea + markOffset + margin), spotColor);
        createRectangle(rectangleGroup, right + markOffset, top - (top - bottom) / 2 - (markArea + markOffset), stripWidth, (top - bottom) / 2 - (markArea + markOffset + margin), spotColor);
    } else {
        createRectangle(rectangleGroup, left + margin, top + stripWidth + markOffset, right - left - margin * 2, stripWidth, spotColor);
        createRectangle(rectangleGroup, left + margin, bottom - markOffset, right - left - margin * 2, stripWidth, spotColor);
        createRectangle(rectangleGroup, left - stripWidth - markOffset, top - margin, stripWidth, top - bottom - margin * 2, spotColor);
        createRectangle(rectangleGroup, right + markOffset, top - margin, stripWidth, top - bottom - margin * 2, spotColor);
    }

}

function getPositionRange(positions) {
    if (!positions || positions.length === 0) return null;
    var minP = positions[0];
    var maxP = positions[0];
    for (var i = 1; i < positions.length; i++) {
        if (positions[i] < minP) minP = positions[i];
        if (positions[i] > maxP) maxP = positions[i];
    }
    return { min: minP, max: maxP };
}

function addWhiteInkAlongPositions(axis, positions, stripLeft, stripTop, rectangleGroup, color) {
    var range = getPositionRange(positions);
    if (!range) return;
    var pad = reticleLength + margin;
    if (axis === "h") {
        createRectangle(rectangleGroup, range.min - pad, stripTop, (range.max + pad) - (range.min - pad), stripWidth, color);
    } else {
        createRectangle(rectangleGroup, stripLeft, range.max + pad, stripWidth, (range.max + pad) - (range.min - pad), color);
    }
}

function createWhiteInkByHotStampRange(rectangleGroup, spotColor) {
    var midX = (left + right) / 2;
    var midY = (top + bottom) / 2;
    var expanded = getExpandedArtboardBounds();
    var topY = top + markOffset + reticleLength;
    var bottomY = bottom - markOffset - reticleLength;
    var rightX = right + markOffset + reticleLength;
    var leftX = left - markOffset - reticleLength;

    var topParts = getHotStampEdgePositions(midX, topY, "h", expanded.left, expanded.right);
    var bottomParts = getHotStampEdgePositions(midX, bottomY, "h", expanded.left, expanded.right);
    var rightParts = getHotStampEdgePositions(rightX, midY, "v", expanded.bottom, expanded.top);
    var leftParts = getHotStampEdgePositions(leftX, midY, "v", expanded.bottom, expanded.top);

    addWhiteInkAlongPositions("h", topParts.low, 0, top + stripWidth + markOffset, rectangleGroup, spotColor);
    addWhiteInkAlongPositions("h", topParts.high, 0, top + stripWidth + markOffset, rectangleGroup, spotColor);
    addWhiteInkAlongPositions("h", bottomParts.low, 0, bottom - markOffset, rectangleGroup, spotColor);
    addWhiteInkAlongPositions("h", bottomParts.high, 0, bottom - markOffset, rectangleGroup, spotColor);
    addWhiteInkAlongPositions("v", leftParts.low, left - stripWidth - markOffset, 0, rectangleGroup, spotColor);
    addWhiteInkAlongPositions("v", leftParts.high, left - stripWidth - markOffset, 0, rectangleGroup, spotColor);
    addWhiteInkAlongPositions("v", rightParts.low, right + markOffset, 0, rectangleGroup, spotColor);
    addWhiteInkAlongPositions("v", rightParts.high, right + markOffset, 0, rectangleGroup, spotColor);
}
// 创建填充块
function createRectangle(rectangleGroup, x, y, rectWidth, rectHeight, color) {
    if (!isFinite(rectWidth) || !isFinite(rectHeight) || rectWidth <= 0 || rectHeight <= 0) {
        addLayoutWarning("版面过小，已跳过无效的白墨区域。");
        return null;
    }
    var rect = rectangleGroup.pathItems.rectangle(y, x, rectWidth, rectHeight);
    rect.filled = true;
    rect.fillColor = color;
    rect.stroked = false;
    rect.blendingMode = BlendModes.DARKEN;
}
// 辅助函数用于将组水平居中到画板中心
function horizontallyCenterGroupToArtboard(group) {
    var artboardCenterX = (left + right) / 2;
    var bounds = group.visibleBounds;
    var groupCenterX = (bounds[0] + bounds[2]) / 2;
    var deltaX = artboardCenterX - groupCenterX;
    group.translate(deltaX, 0);
}
// 辅助函数用于将组垂直居中到画板中心
function verticallyCenterGroupToArtboard(group) {
    var artboardCenterY = (top + bottom) / 2;
    var bounds = group.visibleBounds;
    var groupCenterY = (bounds[1] + bounds[3]) / 2;
    var deltaY = artboardCenterY - groupCenterY;
    group.translate(0, deltaY);
}
// 冷烫布局警告：同一条信息只记录一次，最后统一提示。
function addLayoutWarning(message) {
    var prefix = currentLayoutContext ? (currentLayoutContext + "：") : "";
    var full = prefix + message;
    for (var i = 0; i < layoutWarnings.length; i++) {
        if (layoutWarnings[i] === full) return;
    }
    layoutWarnings.push(full);
}

function showLayoutWarnings() {
    // 冷烫信息采用自动降级策略：文件名/尺寸/日期/备注都属于可省略信息，
    // 不再因为正常的空间不足弹窗打断批量生成。
    // 仅写入 ExtendScript 控制台，方便调试；生产使用时保持静默。
    if (!layoutWarnings || layoutWarnings.length === 0) return;
    try {
        for (var i = 0; i < layoutWarnings.length; i++) {
            $.writeln("[云漫标记集] " + layoutWarnings[i]);
        }
    } catch (e) {
        logRuntimeWarning("布局警告输出失败：" + e.message);
    }
}

// ========================== 冷烫信息自适应布局 v0.7.3 ==========================
// 所有模式显示文件名时统一去除最后一个扩展名（.ai/.eps/.pdf 等）
function getDisplayFileName() {
    var name = doc.name;
    var dotIndex = name.lastIndexOf(".");
    if (dotIndex > 0) {
        name = name.substring(0, dotIndex);
    }
    return name;
}

// 获取不带“日期:”标签的日期
function getCompactDate() {
    var today = new Date();
    return today.getFullYear() + "-" + (today.getMonth() + 1) + "-" + today.getDate();
}

// 多画板沿用旧规则：总页数-当前页；单画板不显示页号
function getCompactPageNumber() {
    if (doc.artboards.length <= 1) return "";
    return doc.artboards.length + "-" + (doc.artboards.getActiveArtboardIndex() + 1);
}

function round2(value) {
    return Math.round(value * 100) / 100;
}

// 将点尺寸转换为紧凑尺寸文本，不带“尺寸:”标签
function compactSizeFromPoints(widthPt, heightPt) {
    var unit = "mm";
    var sizeX = round2(widthPt / pointTomm);
    var sizeY = round2(heightPt / pointTomm);

    switch (doc.rulerUnits) {
        case RulerUnits.Centimeters:
            unit = "cm";
            sizeX = round2((widthPt / pointTomm) / 10);
            sizeY = round2((heightPt / pointTomm) / 10);
            break;
        case RulerUnits.Inches:
            unit = "in";
            sizeX = round2(widthPt / 72);
            sizeY = round2(heightPt / 72);
            break;
        case RulerUnits.Millimeters:
            unit = "mm";
            sizeX = round2((widthPt / pointTomm) + 0.001);
            sizeY = round2((heightPt / pointTomm) + 0.001);
            break;
        case RulerUnits.Points:
            unit = "pt";
            sizeX = round2(widthPt);
            sizeY = round2(heightPt);
            break;
        case RulerUnits.Pixels:
            unit = "px";
            sizeX = round2(widthPt);
            sizeY = round2(heightPt);
            break;
        case RulerUnits.Qs:
            unit = "Ha";
            sizeX = round2(widthPt * 1.41111);
            sizeY = round2(heightPt * 1.41111);
            break;
    }
    return sizeX + "×" + sizeY + unit;
}

// 判断当前是否存在会向成品边界外延伸的元素。
function hasOutwardMarkElements() {
    return hotStampingMark.value ||
        cuttingMark.value ||
        PrintingCornerLine.value ||
        Grating.value ||
        Bisector.value;
}

// 计算纸张/输出范围相对原始成品边界每一侧需要增加的尺寸。
// 1. 自适应画板开启时，必须与最终扩展后的画板尺寸一致；
// 2. 选中对象生成标记时虽然不会修改画板，但尺寸仍应反映标记实际占用的纸张范围；
// 3. 手动关闭自适应画板但仍生成外侧标记时，同样显示实际纸张需求尺寸。
function getOutputExpansionPad() {
    if (direction.value) return 0;

    var pad = 0;

    // 纸张/输出尺寸只由标记最外缘决定。
    // 白墨限定在 markArea 内，因此无论是否启用白墨，尺寸都完全一致。
    if (AdaptiveArtboard.value || hasOutwardMarkElements()) {
        pad = markOffset + markArea;
    }

    // 选中对象模式下 AdaptiveArtboard 会关闭，但 hasOutwardMarkElements()
    // 仍会让尺寸反映对象外侧标记实际占用的纸张范围。
    return Math.max(0, pad);
}

function getOutputSizePoints() {
    var pad = getOutputExpansionPad();
    return {
        width: (right - left) + pad * 2,
        height: (top - bottom) + pad * 2
    };
}

// 冷烫模式显示最终纸张/扩展后尺寸，而不是原始成品尺寸。
function getHotStampCompactSize() {
    var outputSize = getOutputSizePoints();
    return compactSizeFromPoints(outputSize.width, outputSize.height);
}

function makeInfoZone(l, t, r, b) {
    return { left: l, top: t, right: r, bottom: b };
}

function zoneWidth(zone) {
    return Math.max(0, zone.right - zone.left);
}

function zoneHeight(zone) {
    return Math.max(0, zone.top - zone.bottom);
}

function getInfoGuard() {
    return 0.10 * pointTomm;
}

function zoneUsableWidth(zone) {
    if (!zone) return 0;
    return Math.max(0, zoneWidth(zone) - getInfoGuard() * 2);
}

function zoneUsableHeight(zone) {
    if (!zone) return 0;
    return Math.max(0, zoneHeight(zone) - getInfoGuard() * 2);
}

function getOutermostPosition(list, lowSide) {
    if (!list || list.length === 0) return null;
    var value = list[0];
    for (var i = 1; i < list.length; i++) {
        if (lowSide) {
            if (list[i] < value) value = list[i];
        } else {
            if (list[i] > value) value = list[i];
        }
    }
    return value;
}

// 底边：low=左下角剩余区，high=右下角剩余区
function getHotStampBottomInfoZones() {
    // 信息必须同时避开冷烫标记和四角“印刷角线”。
    // 角线的内侧边界落在原始画板 left/right 上，因此信息区不得继续使用
    // left-markOffset / right+markOffset 作为端点，否则会穿过角线。
    var safe = 1.5 * pointTomm;
    var crossPad = 0.35 * pointTomm;
    var midX = (left + right) / 2;
    var cy = bottom - markOffset - reticleLength;
    var expanded = getExpandedArtboardBounds();
    var parts = getHotStampEdgePositions(midX, cy, "h", expanded.left, expanded.right);
    var lowMark = getOutermostPosition(parts.low, true);
    var highMark = getOutermostPosition(parts.high, false);

    // 左右端严格收在原始画板角线以内。
    var lowStart = left + safe;
    var lowEnd = lowMark !== null ? lowMark - reticleLength - safe : midX - safe;
    var highStart = highMark !== null ? highMark + reticleLength + safe : midX + safe;
    var highEnd = right - safe;
    var bandTop = bottom - markOffset - crossPad;
    var bandBottom = bottom - markOffset - markArea + crossPad;

    return {
        low: makeInfoZone(lowStart, bandTop, Math.max(lowStart, lowEnd), bandBottom),
        high: makeInfoZone(Math.min(highStart, highEnd), bandTop, highEnd, bandBottom)
    };
}

// 顶边：low=左上角剩余区，high=右上角剩余区
function getHotStampTopInfoZones() {
    var safe = 1.5 * pointTomm;
    var crossPad = 0.35 * pointTomm;
    var midX = (left + right) / 2;
    var cy = top + markOffset + reticleLength;
    var expanded = getExpandedArtboardBounds();
    var parts = getHotStampEdgePositions(midX, cy, "h", expanded.left, expanded.right);
    var lowMark = getOutermostPosition(parts.low, true);
    var highMark = getOutermostPosition(parts.high, false);

    var lowStart = left + safe;
    var lowEnd = lowMark !== null ? lowMark - reticleLength - safe : midX - safe;
    var highStart = highMark !== null ? highMark + reticleLength + safe : midX + safe;
    var highEnd = right - safe;
    var bandTop = top + markOffset + markArea - crossPad;
    var bandBottom = top + markOffset + crossPad;

    return {
        low: makeInfoZone(lowStart, bandTop, Math.max(lowStart, lowEnd), bandBottom),
        high: makeInfoZone(Math.min(highStart, highEnd), bandTop, highEnd, bandBottom)
    };
}

// 左边：low=左下角剩余区，high=左上角剩余区
function getHotStampLeftInfoZones() {
    var safe = 1.5 * pointTomm;
    var crossPad = 0.35 * pointTomm;
    var midY = (top + bottom) / 2;
    var cx = left - markOffset - reticleLength;
    var expanded = getExpandedArtboardBounds();
    var parts = getHotStampEdgePositions(cx, midY, "v", expanded.bottom, expanded.top);
    var lowMark = getOutermostPosition(parts.low, true);
    var highMark = getOutermostPosition(parts.high, false);

    // 上下端严格收在原始画板角线以内。
    var lowStart = bottom + safe;
    var lowEnd = lowMark !== null ? lowMark - reticleLength - safe : midY - safe;
    var highStart = highMark !== null ? highMark + reticleLength + safe : midY + safe;
    var highEnd = top - safe;
    var bandLeft = left - markOffset - markArea + crossPad;
    var bandRight = left - markOffset - crossPad;

    return {
        low: makeInfoZone(bandLeft, Math.max(lowStart, lowEnd), bandRight, lowStart),
        high: makeInfoZone(bandLeft, highEnd, bandRight, Math.min(highStart, highEnd))
    };
}

// 右边：low=右下角剩余区，high=右上角剩余区
function getHotStampRightInfoZones() {
    var safe = 1.5 * pointTomm;
    var crossPad = 0.35 * pointTomm;
    var midY = (top + bottom) / 2;
    var cx = right + markOffset + reticleLength;
    var expanded = getExpandedArtboardBounds();
    var parts = getHotStampEdgePositions(cx, midY, "v", expanded.bottom, expanded.top);
    var lowMark = getOutermostPosition(parts.low, true);
    var highMark = getOutermostPosition(parts.high, false);

    var lowStart = bottom + safe;
    var lowEnd = lowMark !== null ? lowMark - reticleLength - safe : midY - safe;
    var highStart = highMark !== null ? highMark + reticleLength + safe : midY + safe;
    var highEnd = top - safe;
    var bandLeft = right + markOffset + crossPad;
    var bandRight = right + markOffset + markArea - crossPad;

    return {
        low: makeInfoZone(bandLeft, Math.max(lowStart, lowEnd), bandRight, lowStart),
        high: makeInfoZone(bandLeft, highEnd, bandRight, Math.min(highStart, highEnd))
    };
}

function getPreferredInfoFont(fontCollection) {
    var preferredNames = ["MicrosoftYaHei", "MicrosoftYaHeiUI", "ArialMT"];
    var lastError = null;
    for (var i = 0; i < preferredNames.length; i++) {
        try {
            return fontCollection.getByName(preferredNames[i]);
        } catch (e) {
            lastError = e;
        }
    }
    if (fontCollection.length > 0) return fontCollection[0];
    throw new Error("当前 Illustrator 中没有可用字体。" + (lastError ? " " + lastError.message : ""));
}

function setupInfoTextFrame(frame, size) {
    frame.textRange.characterAttributes.size = size;
    frame.textRange.characterAttributes.textFont = infoTextFont;
    frame.textRange.characterAttributes.fillColor = processColors;
    frame.textRange.characterAttributes.leading = size * 1.02;
}

function frameFitsZone(frame, zone) {
    var usableW = zoneUsableWidth(zone);
    var usableH = zoneUsableHeight(zone);
    if (usableW <= 0 || usableH <= 0) return false;

    var vb = frame.visibleBounds;
    var w = vb[2] - vb[0];
    var h = vb[1] - vb[3];

    // 与最终放置使用完全相同的 guard，避免“fit=true 但 place=false”导致文字被删除。
    var tol = 0.01 * pointTomm;
    return w <= Math.max(0, usableW - tol)
        && h <= Math.max(0, usableH - tol);
}

function getFrameSize(frame) {
    var vb = frame.visibleBounds;
    return {
        width: vb[2] - vb[0],
        height: vb[1] - vb[3]
    };
}

// 连续缩放字号；使用扣除 guard 后的真实可用宽高。
function shrinkInfoFrameToZone(frame, zone, startSize, minSize) {
    var usableW = zoneUsableWidth(zone);
    var usableH = zoneUsableHeight(zone);
    if (usableW <= 0 || usableH <= 0) return false;

    var size = startSize;
    setupInfoTextFrame(frame, size);

    for (var i = 0; i < 24; i++) {
        if (frameFitsZone(frame, zone)) return true;

        var fs = getFrameSize(frame);
        if (fs.width <= 0 || fs.height <= 0) return false;

        var ratioW = usableW / fs.width;
        var ratioH = usableH / fs.height;
        var ratio = Math.min(ratioW, ratioH);
        if (!isFinite(ratio) || ratio <= 0) return false;

        // 留 3% 余量，避免 Illustrator 字体 bounds 的小数误差导致刚好压线。
        var nextSize = size * ratio * 0.97;
        if (nextSize >= size - 0.05) nextSize = size - 0.2;
        if (nextSize < minSize) nextSize = minSize;

        if (Math.abs(nextSize - size) < 0.01) break;
        size = nextSize;
        setupInfoTextFrame(frame, size);

        if (size <= minSize + 0.01) break;
    }

    return frameFitsZone(frame, zone);
}

function frameInsideZone(frame, zone) {
    if (!zone) return false;
    var vb = frame.visibleBounds;
    var guard = getInfoGuard();
    // 多画板越靠后，页面项目的绝对坐标越大，Illustrator 返回的 visibleBounds
    // 会出现极小的浮点舍入误差。放置函数本来就把文字贴在 guard 边界上，
    // 因此复核时允许 0.03mm 数值误差，避免第二页以后被误判越界并删除。
    var epsilon = 0.03 * pointTomm;
    return vb[0] + epsilon >= zone.left + guard
        && vb[2] - epsilon <= zone.right - guard
        && vb[1] - epsilon <= zone.top - guard
        && vb[3] + epsilon >= zone.bottom + guard;
}

function clampFrameInsideZone(frame, zone) {
    if (!zone) return false;

    var vb = frame.visibleBounds;
    var guard = getInfoGuard();
    var leftLimit = zone.left + guard;
    var rightLimit = zone.right - guard;
    var topLimit = zone.top - guard;
    var bottomLimit = zone.bottom + guard;
    var availableW = Math.max(0, rightLimit - leftLimit);
    var availableH = Math.max(0, topLimit - bottomLimit);
    var frameW = vb[2] - vb[0];
    var frameH = vb[1] - vb[3];

    // 如果几何尺寸本身已经超过可用区域，平移不可能解决，直接返回失败。
    var sizeEps = 0.03 * pointTomm;
    if (frameW > availableW + sizeEps || frameH > availableH + sizeEps) {
        return false;
    }

    var dx = 0;
    var dy = 0;

    if (vb[0] < leftLimit) dx = leftLimit - vb[0];
    if (vb[2] + dx > rightLimit) dx += rightLimit - (vb[2] + dx);
    if (vb[1] > topLimit) dy = topLimit - vb[1];
    if (vb[3] + dy < bottomLimit) dy += bottomLimit - (vb[3] + dy);

    if (Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001) frame.translate(dx, dy);
    return frameInsideZone(frame, zone);
}

function placeFrameInZone(frame, zone, hAlign, vAlign) {
    if (!zone) return false;

    var vb = frame.visibleBounds;
    var frameW = vb[2] - vb[0];
    var frameH = vb[1] - vb[3];
    var guard = getInfoGuard();
    var usableLeft = zone.left + guard;
    var usableRight = zone.right - guard;
    var usableTop = zone.top - guard;
    var usableBottom = zone.bottom + guard;
    var usableW = Math.max(0, usableRight - usableLeft);
    var usableH = Math.max(0, usableTop - usableBottom);

    var sizeEps = 0.03 * pointTomm;
    if (frameW > usableW + sizeEps || frameH > usableH + sizeEps) return false;

    var targetLeft;
    var targetTop;

    if (hAlign === "right") targetLeft = usableRight - frameW;
    else if (hAlign === "center") targetLeft = usableLeft + (usableW - frameW) / 2;
    else targetLeft = usableLeft;

    if (vAlign === "bottom") targetTop = usableBottom + frameH;
    else if (vAlign === "center") targetTop = usableBottom + (usableH + frameH) / 2;
    else targetTop = usableTop;

    frame.translate(targetLeft - vb[0], targetTop - vb[1]);
    return clampFrameInsideZone(frame, zone);
}

function middleEllipsis(text, keepChars) {
    if (text.length <= keepChars) return text;
    if (keepChars <= 3) return safePrefix(text, Math.max(1, keepChars - 1)) + "…";
    var body = keepChars - 1;
    var leftChars = Math.ceil(body * 0.65);
    var rightChars = body - leftChars;
    return safePrefix(text, leftChars) + "…" + safeSuffix(text, rightChars);
}

function isHighSurrogateCode(code) {
    return code >= 0xD800 && code <= 0xDBFF;
}

function isLowSurrogateCode(code) {
    return code >= 0xDC00 && code <= 0xDFFF;
}

function safePrefix(text, count) {
    var end = Math.min(Math.max(0, count), text.length);
    if (end > 0 && end < text.length) {
        var prev = text.charCodeAt(end - 1);
        var next = text.charCodeAt(end);
        if (isHighSurrogateCode(prev) && isLowSurrogateCode(next)) end--;
    }
    return text.substring(0, end);
}

function safeSuffix(text, count) {
    var start = Math.max(0, text.length - Math.max(0, count));
    if (start > 0 && start < text.length) {
        var current = text.charCodeAt(start);
        var prev = text.charCodeAt(start - 1);
        if (isLowSurrogateCode(current) && isHighSurrogateCode(prev)) start--;
    }
    return text.substring(start);
}

// 文件名没有固定结构，放不下时只从末尾截断并添加一个省略号。
// keepChars 表示省略号之前尽量保留的前缀长度；实际调用方仍按渲染尺寸逐级尝试。
// 同时避免把 emoji / 扩展字符的 UTF-16 代理对从中间截断。
function truncateFilenameFromEnd(filename, keepChars) {
    if (!filename) return "";
    if (keepChars >= filename.length) return filename;
    var marker = "…";
    var maxPrefixChars = filename.length - marker.length - 1;
    if (maxPrefixChars < 1) return filename;
    if (keepChars > maxPrefixChars) keepChars = maxPrefixChars;
    if (keepChars < 1) keepChars = 1;
    return safePrefix(filename, keepChars) + marker;
}

// 文件名特别长时，允许文件名自身拆成两行；尺寸仍完整独占最后一行。
function splitFilenameNearMiddle(filename) {
    if (!filename || filename.length < 6) return null;
    var mid = Math.floor(filename.length / 2);
    var split = mid;
    var bestDistance = filename.length;
    var separators = " _-—–·";

    for (var i = 1; i < filename.length - 1; i++) {
        if (separators.indexOf(filename.charAt(i)) >= 0) {
            var d = Math.abs(i - mid);
            if (d < bestDistance) {
                bestDistance = d;
                split = i + 1;
            }
        }
    }

    if (split <= 1 || split >= filename.length - 1) split = mid;
    return filename.substring(0, split) + "\r" + filename.substring(split);
}

function fitHotStampMainInfo(frame, zone, filename, sizeText) {
    var fileLabel = "文件名: ";
    var sizeLabel = "尺寸: ";
    var normalSizes = [9, 8.5, 8, 7.5, 7, 6.5];
    var compactSizes = [6.5, 6, 5.5, 5, 4.5, 4, 3.5];

    // 1. 完整字段 + 完整文件名。
    frame.contents = fileLabel + filename + "\r" + sizeLabel + sizeText;
    for (var i = 0; i < normalSizes.length; i++) {
        setupInfoTextFrame(frame, normalSizes[i]);
        if (frameFitsZone(frame, zone)) return true;
    }

    // 2. 保留字段，文件名按实际空间从末尾逐级截断。
    for (var s = 0; s < compactSizes.length; s++) {
        for (var keep = filename.length - 1; keep >= 2; keep--) {
            frame.contents = fileLabel + truncateFilenameFromEnd(filename, keep)
                + "\r" + sizeLabel + sizeText;
            setupInfoTextFrame(frame, compactSizes[s]);
            if (frameFitsZone(frame, zone)) return true;
        }
    }

    // 3. 字段名也允许省略，但尽量同时保留“文件名 + 尺寸”。
    for (var s2 = 0; s2 < compactSizes.length; s2++) {
        for (var keep2 = filename.length; keep2 >= 2; keep2--) {
            var name2 = keep2 >= filename.length ? filename : truncateFilenameFromEnd(filename, keep2);
            frame.contents = name2 + "\r" + sizeText;
            setupInfoTextFrame(frame, compactSizes[s2]);
            if (frameFitsZone(frame, zone)) return true;
        }
    }

    // 4. 两项无法共存时优先留下尺寸（纸张计算最直接），字段可省略。
    for (var z = 0; z < compactSizes.length; z++) {
        frame.contents = sizeLabel + sizeText;
        setupInfoTextFrame(frame, compactSizes[z]);
        if (frameFitsZone(frame, zone)) return true;
        frame.contents = sizeText;
        setupInfoTextFrame(frame, compactSizes[z]);
        if (frameFitsZone(frame, zone)) return true;
    }

    // 5. 连尺寸都放不下：该区域允许完全省略，不再强行越界。
    return false;
}

function fitHotStampSecondaryInfo(frame, zone, pageText, dateText) {
    var dateLabel = "日期: ";
    var sizes = [9, 8.5, 8, 7.5, 7, 6.5, 6, 5.5, 5, 4.5];

    // 1. 首选：页码数值 + 日期字段（单画板则只有日期字段）。
    var fullText = pageText
        ? (pageText + " " + dateLabel + dateText)
        : (dateLabel + dateText);
    for (var i = 0; i < sizes.length; i++) {
        frame.contents = fullText;
        setupInfoTextFrame(frame, sizes[i]);
        if (frameFitsZone(frame, zone)) return true;
    }

    // 2. 多画板允许换行。
    if (pageText) {
        for (var j = 0; j < sizes.length; j++) {
            frame.contents = pageText + "\r" + dateLabel + dateText;
            setupInfoTextFrame(frame, sizes[j]);
            if (frameFitsZone(frame, zone)) return true;
        }
    }

    // 3. 空间继续不足时，页码和“日期:”字段都可省略，优先保留日期本体。
    for (var k = 0; k < sizes.length; k++) {
        frame.contents = dateText;
        setupInfoTextFrame(frame, sizes[k]);
        if (frameFitsZone(frame, zone)) return true;
    }

    // 4. 最终可完全省略。
    return false;
}

// 冷烫模式备注：使用布局分配的外围信息区。优先单行，其次两行，最后才截短。
function fitHotStampCommentInfo(frame, zone, commentText) {
    var label = "备注: ";
    var sizes = [9, 8.5, 8, 7.5, 7, 6.5, 6, 5.5, 5, 4.5];

    // 1. 完整备注。
    for (var i = 0; i < sizes.length; i++) {
        frame.contents = label + commentText;
        setupInfoTextFrame(frame, sizes[i]);
        if (frameFitsZone(frame, zone)) return true;
    }

    // 2. 字段独占一行。
    for (var j = 0; j < sizes.length; j++) {
        frame.contents = "备注:\r" + commentText;
        setupInfoTextFrame(frame, sizes[j]);
        if (frameFitsZone(frame, zone)) return true;
    }

    // 3. 截短备注；字段保留时优先。
    for (var keep = commentText.length - 1; keep >= 2; keep--) {
        var shortComment = middleEllipsis(commentText, keep);
        for (var k = 0; k < sizes.length; k++) {
            frame.contents = label + shortComment;
            setupInfoTextFrame(frame, sizes[k]);
            if (frameFitsZone(frame, zone)) return true;
        }
    }

    // 4. 连字段也占空间时允许只留截短后的备注正文。
    for (var keep2 = commentText.length - 1; keep2 >= 2; keep2--) {
        var shortBody = middleEllipsis(commentText, keep2);
        for (var q = 0; q < sizes.length; q++) {
            frame.contents = shortBody;
            setupInfoTextFrame(frame, sizes[q]);
            if (frameFitsZone(frame, zone)) return true;
        }
    }

    return false;
}

// 四角信息始终留在外围标识区；只按画板长边切换排版方向。
// 横版沿上下边横排，竖版及正方形沿左右边旋转 270 度。
function getHotStampInfoLayout() {
    if (pw > ph) {
        var topZones = getHotStampTopInfoZones();
        var bottomZones = getHotStampBottomInfoZones();
        return {
            rotation: 0,
            comment: { zone: topZones.low, hAlign: "left", vAlign: "center" },
            secondary: { zone: topZones.high, hAlign: "right", vAlign: "center" },
            color: { zone: bottomZones.low, hAlign: "left", vAlign: "center" },
            main: { zone: bottomZones.high, hAlign: "right", vAlign: "center" }
        };
    }

    var leftZones = getHotStampLeftInfoZones();
    var rightZones = getHotStampRightInfoZones();
    return {
        rotation: 270,
        // 横版整体顺时针旋转 90°：左上→右上，右上→右下，左下→左上，右下→左下。
        comment: { zone: rightZones.high, hAlign: "center", vAlign: "top" },
        secondary: { zone: rightZones.low, hAlign: "center", vAlign: "bottom" },
        color: { zone: leftZones.high, hAlign: "center", vAlign: "top" },
        main: { zone: leftZones.low, hAlign: "center", vAlign: "bottom" }
    };
}

// 分色标识跟随四角旋转布局；备注在竖版右上，不再占用左上专色区。
function getHotStampColorLayout(layout) {
    return layout.color;
}

function rotateHotStampInfoFrame(frame, rotation) {
    if (rotation) frame.rotate(rotation);
}

function createHotStampText() {
    var filename = getDisplayFileName();
    var sizeText = getHotStampCompactSize();
    var dateText = getCompactDate();
    var pageText = getCompactPageNumber();
    var layout = getHotStampInfoLayout();
    var commentLayout = layout.comment;
    var secondaryLayout = layout.secondary;
    var mainLayout = layout.main;

    // 文件名 + 尺寸，位置由横/竖版旋转布局决定。
    var mainFrame = textGroup.textFrames.add();
    mainFrame.name = "documentInformationText";
    mainFrame.contents = "文件名: " + filename + " 尺寸: " + sizeText;
    setupInfoTextFrame(mainFrame, fontSize);
    mainFrame.position = [0, 0];
    rotateHotStampInfoFrame(mainFrame, layout.rotation);
    var mainInfoFits = fitHotStampMainInfo(mainFrame, mainLayout.zone, filename, sizeText);
    if (mainInfoFits) {
        if (!placeFrameInZone(mainFrame, mainLayout.zone, mainLayout.hAlign, mainLayout.vAlign)) {
            // 空间不足时非必要信息允许省略。
            mainFrame.remove();
        }
    } else {
        // 绝不为了“看得到”而让文字穿过角线或其它区域。
        // 文件名/尺寸属于可省略信息，绝不为显示它们而越界。
        mainFrame.remove();
    }

    // 日期信息，位置由横/竖版旋转布局决定；单画板只显示“日期:”，多画板显示“总页数-当前页 日期: ...”。
    // 页码仍然不加“页码:”字段。
    var secondaryFrame = textGroup.textFrames.add();
    secondaryFrame.name = "hotStampSecondaryInformationText";
    secondaryFrame.contents = pageText
        ? (pageText + " 日期: " + dateText)
        : ("日期: " + dateText);
    setupInfoTextFrame(secondaryFrame, fontSize);
    secondaryFrame.position = [0, 0];
    rotateHotStampInfoFrame(secondaryFrame, layout.rotation);
    var secondaryInfoFits = fitHotStampSecondaryInfo(secondaryFrame, secondaryLayout.zone, pageText, dateText);
    if (secondaryInfoFits) {
        if (!placeFrameInZone(secondaryFrame, secondaryLayout.zone, secondaryLayout.hAlign, secondaryLayout.vAlign)) {
            secondaryFrame.remove();
        }
    } else {
        secondaryFrame.remove();
    }

    // 备注信息，位置由横/竖版旋转布局决定；只有填写了文档备注时才生成。
    if (Comment_text.text) {
        var commentFrame = textGroup.textFrames.add();
        commentFrame.name = "hotStampCommentInformationText";
        commentFrame.contents = "备注: " + Comment_text.text;
        setupInfoTextFrame(commentFrame, fontSize);
        commentFrame.position = [0, 0];
        rotateHotStampInfoFrame(commentFrame, layout.rotation);
        var commentInfoFits = fitHotStampCommentInfo(commentFrame, commentLayout.zone, Comment_text.text);
        if (commentInfoFits) {
            if (!placeFrameInZone(commentFrame, commentLayout.zone, commentLayout.hAlign, commentLayout.vAlign)) {
                commentFrame.remove();
            }
        } else {
            commentFrame.remove();
        }
    }
}

function appendStyledPart(record, text, color) {
    if (record.text.length > 0) record.text += " ";
    var start = record.text.length;
    record.text += text;
    record.ranges.push({ start: start, end: record.text.length, color: color });
}

function normalizeSpotColorLookupName(name) {
    return String(name == null ? "" : name)
        .replace(/^\s+|\s+$/g, "")
        .toLowerCase();
}

function findSpotColorNameEntry(name) {
    var normalized = normalizeSpotColorLookupName(name);
    var i;
    var j;

    for (i = 0; i < spotColorNameLibrary.length; i++) {
        for (j = 0; j < spotColorNameLibrary[i].aliases.length; j++) {
            if (normalizeSpotColorLookupName(spotColorNameLibrary[i].aliases[j]) === normalized) {
                return spotColorNameLibrary[i];
            }
        }
    }

    return null;
}

function getSpotColorLabel(name, compact) {
    var entry = findSpotColorNameEntry(name);
    if (!entry) return String(name == null ? "" : name);
    return compact ? entry.compact : entry.display;
}

function isIgnoredSpotColorName(name) {
    return normalizeSpotColorLookupName(name) === "autocad color 4";
}

function getMonochromeTextColor() {
    var color = documentMonochrome.color;
    if (spotColorInfo.length > 0) {
        var spotColor = new SpotColor();
        spotColor.spot = doc.spots.getByName(spotColorInfo[0].name);
        spotColor.tint = 100;
        return spotColor;
    }
    return color;
}

function buildHotStampColorRecord(level) {
    var record = { text: "", ranges: [] };
    if (documentMonochrome.isMonochrome) {
        var monoText = level === 0 ? "单色(COLOUR)" : (level === 1 ? "单色" : "1C");
        appendStyledPart(record, monoText, getMonochromeTextColor());
        return record;
    }

    var labels;
    if (level === 0) labels = ["青色(C)", "洋红(M)", "黄色(Y)", "黑色(K)"];
    else if (level === 1) labels = ["青(C)", "红(M)", "黄(Y)", "黑(K)"];
    else labels = ["C", "M", "Y", "K"];

    for (var i = 0; i < 4; i++) appendStyledPart(record, labels[i], mCMYK[i]);

    for (var h = 0; h < spotColorInfo.length; h++) {
        var sc = new SpotColor();
        sc.spot = doc.spots.getByName(spotColorInfo[h].name);
        sc.tint = 100;
        // 普通层级保留专色库中的中文名称；压缩层级切换到最小英文短码。
        // 普通标识和冷烫标识共用同一套名称规则，不添加括号。
        var spotName = getSpotColorLabel(spotColorInfo[h].name, level >= 2);
        appendStyledPart(record, spotName, sc);
    }
    return record;
}

function applyStyledColors(frame, record) {
    for (var i = 0; i < record.ranges.length; i++) {
        var range = record.ranges[i];
        for (var j = range.start; j < range.end; j++) {
            frame.textRange.characters[j].characterAttributes.fillColor = range.color;
        }
    }
}

function setStyledRecord(frame, record, size) {
    frame.contents = record.text;
    setupInfoTextFrame(frame, size);
    applyStyledColors(frame, record);
}

function buildHotStampColorRecordMultiline() {
    var record = { text: "", ranges: [] };

    if (documentMonochrome.isMonochrome) {
        appendStyledPart(record, "单色", getMonochromeTextColor());
        return record;
    }

    var labels = ["C", "M", "Y", "K"];
    for (var i = 0; i < 4; i++) appendStyledPart(record, labels[i], mCMYK[i]);

    var hasSpot = false;
    for (var h = 0; h < spotColorInfo.length; h++) {
        if (!hasSpot) {
            record.text += "\r";
            hasSpot = true;
        } else {
            record.text += " ";
        }
        var sc = new SpotColor();
        sc.spot = doc.spots.getByName(spotColorInfo[h].name);
        sc.tint = 100;
        var start = record.text.length;
        record.text += getSpotColorLabel(spotColorInfo[h].name, false);
        record.ranges.push({ start: start, end: record.text.length, color: sc });
    }

    return record;
}

// 冷烫极限兜底：专色名称、中文色名都可以省略，但 CMYK 标识必须最后保留。
// 单色文档则用 1C，避免错误宣称为 CMYK。
function buildHotStampMinimalColorRecord(tight) {
    var record = { text: "", ranges: [] };
    if (documentMonochrome.isMonochrome) {
        appendStyledPart(record, "1C", getMonochromeTextColor());
        return record;
    }

    var letters = ["C", "M", "Y", "K"];
    for (var i = 0; i < 4; i++) {
        if (!tight && record.text.length > 0) record.text += " ";
        var start = record.text.length;
        record.text += letters[i];
        record.ranges.push({ start: start, end: record.text.length, color: mCMYK[i] });
    }
    return record;
}

function fitHotStampColorInfo(frame, zone) {
    var levelSizes = [
        [9, 8.5, 8],
        [9, 8.5, 8, 7.5],
        [9, 8.5, 8, 7.5, 7, 6.5, 6, 5.5, 5, 4.5]
    ];

    // 1. 尽量保留完整分色 + 专色信息。
    for (var level = 0; level < 3; level++) {
        var record = buildHotStampColorRecord(level);
        for (var s = 0; s < levelSizes[level].length; s++) {
            setStyledRecord(frame, record, levelSizes[level][s]);
            if (frameFitsZone(frame, zone)) return true;
        }
    }

    // 2. 专色过多时允许两行。
    var multilineRecord = buildHotStampColorRecordMultiline();
    var multilineSizes = [6.5, 6, 5.5, 5, 4.5, 4, 3.5];
    for (var i = 0; i < multilineSizes.length; i++) {
        setStyledRecord(frame, multilineRecord, multilineSizes[i]);
        if (frameFitsZone(frame, zone)) return true;
    }

    // 3. 真正空间不足时，所有专色名/中文标签全部省略，只保留 C M Y K。
    var minimalSpaced = buildHotStampMinimalColorRecord(false);
    var minimalSizes = [6.5, 6, 5.5, 5, 4.5, 4, 3.5, 3];
    for (var m = 0; m < minimalSizes.length; m++) {
        setStyledRecord(frame, minimalSpaced, minimalSizes[m]);
        if (frameFitsZone(frame, zone)) return true;
    }

    // 4. 最窄区域再压成 CMYK（无空格），这是冷烫信息的最后保底项。
    var minimalTight = buildHotStampMinimalColorRecord(true);
    var tightSizes = [5, 4.5, 4, 3.5, 3, 2.5];
    for (var t = 0; t < tightSizes.length; t++) {
        setStyledRecord(frame, minimalTight, tightSizes[t]);
        if (frameFitsZone(frame, zone)) return true;
    }

    // 仍然放不下说明版面小到 CMYK 本身都无法安全落位。
    return false;
}

function placeMinimalCMYK(frame, preferredZone, hAlign, vAlign) {
    var minimalRecord = buildHotStampMinimalColorRecord(true);
    var sizes = [3, 2.5, 2, 1.75, 1.5];
    hAlign = hAlign || "left";
    vAlign = vAlign || "center";

    if (!preferredZone || zoneWidth(preferredZone) <= 0 || zoneHeight(preferredZone) <= 0) return false;
    for (var i = 0; i < sizes.length; i++) {
        setStyledRecord(frame, minimalRecord, sizes[i]);
        if (frameFitsZone(frame, preferredZone)
            && placeFrameInZone(frame, preferredZone, hAlign, vAlign)) {
            return true;
        }
    }
    return false;
}

function createHotStampColorInfo() {
    // 冷烫模式使用四角旋转布局中的专色区。
    // CMYK 是唯一强制保留项；中文色名和专色名称放不下时可逐级省略。
    var layout = getHotStampInfoLayout();
    var colorLayout = getHotStampColorLayout(layout);

    var frame = textGroup.textFrames.add();
    frame.name = "hotStampColorInformationText";
    setStyledRecord(frame, buildHotStampColorRecord(0), fontSize);
    frame.position = [0, 0];
    rotateHotStampInfoFrame(frame, layout.rotation);

    var colorInfoFits = fitHotStampColorInfo(frame, colorLayout.zone);
    if (colorInfoFits) {
        // 重要：fitHotStampColorInfo() 可能最终选到 2.5pt。
        // 旧版在定位失败后错误地把它重新放大到 3pt，造成“明明能 fit 却报 CMYK 放不下”的假警告。
        // 这里保留已经选中的内容和字号直接定位。
        if (placeFrameInZone(frame, colorLayout.zone, colorLayout.hAlign, colorLayout.vAlign)) return;
    }

    // 最终只保留 CMYK，并继续限制在专色布局对应的外围标识区内。
    // 不弹窗；其它信息本就允许省略，批量生成不应被正常降级打断。
    if (!placeMinimalCMYK(frame, colorLayout.zone, colorLayout.hAlign, colorLayout.vAlign)) {
        addLayoutWarning("极端小版面：CMYK 标识也无法在专色布局对应的外围标识区安全放置，已省略。 ");
        frame.remove();
    }
}

// 文档信息入口：冷烫外侧模式使用新布局，其余情况完全沿用 v0.7.2
function createText () {
    if (hotStampingMark.value && !direction.value) {
        createHotStampText();
    } else {
        createTextLegacy();
    }
}

// 分色信息入口：冷烫外侧模式使用角部剩余空间，其余情况沿用 v0.7.2
function colorname() {
    if (hotStampingMark.value && !direction.value) {
        createHotStampColorInfo();
    } else {
        colornameLegacy();
    }
}

// 创建文档信息
function createTextLegacy () {
    
    var documentInformationTextX, documentInformationTextY,
        dimensionInformationTextX, dimensionInformationTextY, rotationAngle;

    // 画板文档信息
    var documentInformationTextFrame = textGroup.textFrames.add();
    documentInformationTextFrame.name = "documentInformationText";
    documentInformationTextFrame.contents = documentInformationTextContent;
    documentInformationTextFrame.textRange.characterAttributes.size = fontSize;
    documentInformationTextFrame.textRange.characterAttributes.textFont = infoTextFont;
    documentInformationTextFrame.textRange.characterAttributes.fillColor = processColors;

    var dimensionInformationTextContentFrame = textGroup.textFrames.add();
    dimensionInformationTextContentFrame.name = "dimensionInformationText";
    dimensionInformationTextContentFrame.contents = dimensionInformationTextContent;
    dimensionInformationTextContentFrame.textRange.characterAttributes.size = fontSize;
    dimensionInformationTextContentFrame.textRange.characterAttributes.textFont = infoTextFont;
    dimensionInformationTextContentFrame.textRange.characterAttributes.fillColor = processColors;

    textHeight = documentInformationTextFrame.textRange.characterAttributes.size * 0.3528 * pointTomm;
    var textWidth = documentInformationTextFrame.width;
    var dimensionInformationTextWidth = dimensionInformationTextContentFrame.width;
    if (pw > ph) {
        // 宽度大于高度，在底部左下角添加文字
        if(direction.value) {
            if (hotStampingMark.value) {
                documentInformationTextY = bottom;
                dimensionInformationTextY = bottom;
            } else {
                documentInformationTextY = bottom;
                dimensionInformationTextY = bottom;
            }
            documentInformationTextX = right - textWidth - dimensionInformationTextWidth;
            dimensionInformationTextX = right - dimensionInformationTextWidth;
        } else {
            if (hotStampingMark.value) {
                documentInformationTextY = bottom - markOffset - markArea;
                dimensionInformationTextY = bottom - markOffset - markArea;
            } else {
                documentInformationTextY = bottom - markOffset;
                dimensionInformationTextY = bottom - markOffset;
            }
            documentInformationTextX = right - textWidth - markArea - dimensionInformationTextWidth;
            dimensionInformationTextX = right - markArea - dimensionInformationTextWidth;
        }
        rotationAngle = 0;
    } else {
        // 宽度小于高度，在左下角添加文字
        if(direction.value) {
            if (hotStampingMark.value) {
                documentInformationTextX = left;
                dimensionInformationTextX = left;
            } else {
                documentInformationTextX = left;
                dimensionInformationTextX = left;
            }
            documentInformationTextY = bottom + textWidth + dimensionInformationTextWidth;
            dimensionInformationTextY = bottom + dimensionInformationTextWidth;
        } else {
            if (hotStampingMark.value) {
                documentInformationTextX = left - markOffset - markArea;
                dimensionInformationTextX = left - markOffset - markArea;
            } else {
                documentInformationTextX = left - markOffset;
                dimensionInformationTextX = left - markOffset;
            }
            documentInformationTextY = bottom + markArea * 2 + textWidth + dimensionInformationTextWidth;
            dimensionInformationTextY = bottom + markArea * 2 + dimensionInformationTextWidth;
        }
        rotationAngle = 270;
    }
    // 设置文字的位置
    documentInformationTextFrame.position = [documentInformationTextX, documentInformationTextY];
    dimensionInformationTextContentFrame.position = [dimensionInformationTextX, dimensionInformationTextY];
    // 确保旋转后位置不变
    if (rotationAngle !== 0) {
        documentInformationTextFrame.rotate(rotationAngle, true, true, true, true, Transformation.TOPLEFT);
        dimensionInformationTextContentFrame.rotate(rotationAngle, true, true, true, true, Transformation.TOPLEFT);
    }
    // 轮廓操作
//~     dimensionInformationTextFrame.createOutline();
}
// 创建分色信息
function colornameLegacy() {
    var textRef = textGroup.textFrames.add();
    var rotationAngle = 0;

    // CMYK 与手动勾选的专色必须共用一个文字框。
    // 坐标和旋转仍沿用旧版普通模式，避免专色被单独推到另一条基线。
    var colorRecord = buildHotStampColorRecord(0);
    textRef.contents = colorRecord.text;
    textRef.textRange.characterAttributes.size = fontSize;
    textRef.textRange.characterAttributes.textFont = infoTextFont;
    textRef.textRange.characterAttributes.fillColor = processColors;
    applyStyledColors(textRef, colorRecord);

    if (pw > ph) {
        if(direction.value) {
            if (hotStampingMark.value) {
                textRef.top = y;
            } else {
                textRef.top = y;
            }
            textRef.left = x;
        } else {
            if (hotStampingMark.value) {
                textRef.top = y - markOffset - markArea;
            } else {
                textRef.top = y - markOffset;
            }
            textRef.left = x + markArea;
        }
        rotationAngle = 0;
    } else {
        if(direction.value) {
            if (hotStampingMark.value) {
                textRef.left = x;
            } else {
                textRef.left = x;
            }
            textRef.top = y + ph;
        } else {
            if (hotStampingMark.value) {
                textRef.left = x - markOffset - markArea;
            } else {
                textRef.left = x - markOffset;
            }
            textRef.top = y + ph - markArea;
        }

        rotationAngle = 270;
    }

    if (rotationAngle !== 0) {
        textRef.rotate(rotationAngle, true, true, true, true, Transformation.TOPLEFT);
    }
    textHeight = textRef.textRange.characterAttributes.size * 0.3528 * pointTomm;
}
function initializeSpotColorSelector(documentRef) {
    var spots = documentRef ? getSelectableSpotColors(documentRef) : [];
    if (spots.length === 0) {
        spotColorSelectionGroup.add("statictext", undefined, documentRef ? "无专色" : "无可用文档");
        return;
    }

    // 面板宽度固定为 148pt；专色多时按控件实际宽度自动分行，避免撑大对话框。
    var maxRowWidth = 126;
    var rowSpacing = spotColorSelectionGroup.spacing;
    var currentRow = null;
    var currentRowWidth = 0;
    for (var i = 0; i < spots.length; i++) {
        if (!currentRow) {
            currentRow = spotColorSelectionGroup.add("group");
            currentRow.orientation = "row";
            currentRow.alignChildren = ["left", "center"];
            currentRow.spacing = rowSpacing;
            currentRow.margins = 0;
        }

        var checkbox = currentRow.add("checkbox", undefined, spots[i].name);
        var checkboxWidth = getSpotColorControlWidth(checkbox, spots[i].name);
        if (currentRowWidth > 0 && currentRowWidth + rowSpacing + checkboxWidth > maxRowWidth) {
            currentRow.remove(checkbox);
            currentRow = spotColorSelectionGroup.add("group");
            currentRow.orientation = "row";
            currentRow.alignChildren = ["left", "center"];
            currentRow.spacing = rowSpacing;
            currentRow.margins = 0;
            currentRowWidth = 0;
            checkbox = currentRow.add("checkbox", undefined, spots[i].name);
            checkboxWidth = getSpotColorControlWidth(checkbox, spots[i].name);
        }

        checkbox.helpTip = "勾选后将“" + spots[i].name + "”加入标记。";
        checkbox.value = false;
        spotColorSelectorItems.push({ name: spots[i].name, spot: spots[i], control: checkbox });
        currentRowWidth += (currentRowWidth > 0 ? rowSpacing : 0) + checkboxWidth;
    }
}

function getSpotColorControlWidth(control, name) {
    var preferredWidth = control.preferredSize && control.preferredSize.width;
    if (preferredWidth && preferredWidth > 0) return preferredWidth;

    // 某些 Illustrator 版本在布局完成前不会返回 preferredSize，使用保守估算兜底。
    var width = 24;
    var text = String(name);
    for (var i = 0; i < text.length; i++) {
        width += text.charCodeAt(i) > 255 ? 12 : 7;
    }
    return width;
}

function getSelectableSpotColors(documentRef) {
    var spots = [];
    var seenNames = [];

    // 先从色板读取 SpotColor，兼容部分 Illustrator 版本中 doc.spots 过滤结果不完整的情况。
    for (var i = 0; i < documentRef.swatches.length; i++) {
        var swatch = documentRef.swatches[i];
        if (!swatch.color || swatch.color.typename !== "SpotColor" || !swatch.color.spot) continue;
        var swatchSpot = swatch.color.spot;
        if (swatchSpot.colorType === ColorModel.REGISTRATION
            || isIgnoredSpotColorName(swatchSpot.name)
            || containsSpotName(seenNames, swatchSpot.name)) continue;
        seenNames.push(swatchSpot.name);
        spots.push(swatchSpot);
    }

    // 色板没有返回时，再从官方 Spots 集合补充；这里不判断专色是否实际用于图稿。
    for (var j = 0; j < documentRef.spots.length; j++) {
        var spot = documentRef.spots[j];
        if (spot.colorType === ColorModel.REGISTRATION
            || isIgnoredSpotColorName(spot.name)
            || containsSpotName(seenNames, spot.name)) continue;
        seenNames.push(spot.name);
        spots.push(spot);
    }
    return spots;
}

function containsSpotName(names, name) {
    for (var i = 0; i < names.length; i++) {
        if (names[i] === name) return true;
    }
    return false;
}

function collectSelectedSpotColorNames() {
    selectedSpotColorNames = [];
    for (var i = 0; i < spotColorSelectorItems.length; i++) {
        if (spotColorSelectorItems[i].control.value) {
            selectedSpotColorNames.push(spotColorSelectorItems[i].name);
        }
    }
}

function getSelectedSpotColorInfo(documentRef, selectedNames) {
    var selectedInfo = [];
    var spots = getSelectableSpotColors(documentRef);
    for (var i = 0; i < spots.length; i++) {
        if (containsSpotName(selectedNames, spots[i].name)) {
            selectedInfo.push(getSpotColorInfo(spots[i]));
        }
    }
    return selectedInfo;
}

// 获取分色信息。只保留通用属性，避免把 LAB/RGB 专色误当成 CMYK 读取。
function getSpotColorInfo(spotColor) {
    return {
        color: spotColor.color,
        name: spotColor.name,
        kind: spotColor.spotKind,
        typename: spotColor.typename,
        colorType: spotColor.colorType
    };
}
// 获取图层
function getLayerByName(name) {
    var layers = doc.layers;
    for (var i = 0; i < layers.length; i++) {
        if (layers[i].name === name) {
            return layers[i];
        }
    }
    return null;
}

function getLayerWriteIssue(layer) {
    if (!layer) return "";
    if (!layer.visible) return "图层“" + layer.name + "”当前不可见。";
    if (layer.locked) return "图层“" + layer.name + "”当前已锁定。";
    return "";
}

function restoreDocumentContext(documentRef, activeLayer, activeArtboardIndex) {
    try {
        if (documentRef.artboards.length > 0) {
            documentRef.artboards.setActiveArtboardIndex(activeArtboardIndex);
        }
    } catch (e) {
        logRuntimeWarning("无法恢复原活动画板：" + e.message);
    }
    try {
        if (activeLayer) documentRef.activeLayer = activeLayer;
    } catch (e) {
        logRuntimeWarning("无法恢复原活动图层：" + e.message);
    }
}
// 获取尺寸信息
// 始终显示最终纸张/输出范围尺寸：
// - 普通画板 + 自适应画板：显示扩展后的尺寸；
// - 冷烫模式：显示包含外围标记后的尺寸（白墨不参与尺寸计算）；
// - 选中对象生成标记：即使画板不扩展，也显示对象 + 外围标记所需纸张尺寸。
function pagesize() {
    var outputSize = getOutputSizePoints();
    var widthPt = outputSize.width;
    var heightPt = outputSize.height;
    var sizeUnit = "MM";
    var sizeX = widthPt;
    var sizeY = heightPt;
    switch (doc.rulerUnits) {
        case RulerUnits.Centimeters:
            sizeUnit = " 厘米 ";
            sizeX = Math.round(((widthPt / pointTomm) / 10) * 100) / 100;
            sizeY = Math.round(((heightPt / pointTomm) / 10) * 100) / 100;
            break;
        case RulerUnits.Inches:
            sizeUnit = " 英吋 ";
            sizeX = Math.round((widthPt / 72) * 100) / 100;
            sizeY = Math.round((heightPt / 72) * 100) / 100;
            break;
        case RulerUnits.Millimeters:
            sizeUnit = " 毫米 ";
            sizeX = Math.round(((widthPt / pointTomm) + 0.001) * 100) / 100;
            sizeY = Math.round(((heightPt / pointTomm) + 0.001) * 100) / 100;
            break;
        case RulerUnits.Points:
            sizeUnit = " 点 ";
            sizeX = Math.round(widthPt * 100) / 100;
            sizeY = Math.round(heightPt * 100) / 100;
            break;
        case RulerUnits.Pixels:
            sizeUnit = " 像素 ";
            sizeX = Math.round(widthPt * 100) / 100;
            sizeY = Math.round(heightPt * 100) / 100;
            break;
        case RulerUnits.Qs:
            sizeUnit = " Ha ";
            sizeX = Math.round(widthPt * 141.111) / 100;
            sizeY = Math.round(heightPt * 141.111) / 100;
            break;
    }
    return " 尺寸 : " + sizeX + "X" + sizeY + sizeUnit;
}
// 获取时间
function filenameDate() {
    var today = new Date();
    // 获取年、月、日
    var year = today.getFullYear();
    var month = today.getMonth() + 1;
    var day = today.getDate();
    return " 日期 : " + year + "-" + month+ "-" + day;
}
// 创建颜色
function createCMYKColor(c, m, y, k) {
    var color = new CMYKColor();
    color.cyan = c;
    color.magenta = m;
    color.yellow = y;
    color.black = k;
    return color;
}
// 安全获取套版色：按 ColorModel.REGISTRATION 查找，兜底 swatches[1]/swatches[0]/单黑 CMYK。
function resolveRegistrationColor(targetDoc) {
    var i;
    try {
        if (targetDoc && targetDoc.spots) {
            for (i = 0; i < targetDoc.spots.length; i++) {
                var sp = targetDoc.spots[i];
                if (sp && sp.colorType === ColorModel.REGISTRATION) {
                    var reg = new SpotColor();
                    reg.spot = sp;
                    reg.tint = 100;
                    return reg;
                }
            }
        }
    } catch (eRegSpot) {}
    try {
        if (targetDoc && targetDoc.swatches) {
            for (i = 0; i < targetDoc.swatches.length; i++) {
                var sw = targetDoc.swatches[i];
                if (sw && sw.color && sw.color.typename === "SpotColor" && sw.color.spot &&
                    sw.color.spot.colorType === ColorModel.REGISTRATION) {
                    return sw.color;
                }
            }
            if (targetDoc.swatches.length > 1) return targetDoc.swatches[1].color;
            if (targetDoc.swatches.length > 0) return targetDoc.swatches[0].color;
        }
    } catch (eRegSw) {}
    return CMYKColor(0, 0, 0, 100);
}
// 判断专色是否存在的函数（与 doc.spots.getByName 保持一致）
function spotColorExists(name) {
    try {
        var spots = app.activeDocument.spots;
        for (var i = 0; i < spots.length; i++) {
            if (spots[i] && spots[i].name === name) return true;
        }
    } catch (eSp) {}
    return false;
}
function findClippingMaskItem(groupItem) {
    if (!groupItem || !groupItem.pageItems) return null;
    for (var k = 0; k < groupItem.pageItems.length; k++) {
        var child = groupItem.pageItems[k];
        if (!child) continue;
        try {
            if (child.typename === "PathItem" && child.clipping) return child;
            if (child.typename === "CompoundPathItem" && child.pathItems && child.pathItems.length > 0 && child.pathItems[0].clipping) {
                return child;
            }
            if (child.typename === "TextFrame" && child.textPath && child.textPath.clipping) return child;
        } catch (eClipCheck) {}
    }
    if (groupItem.pathItems && groupItem.pathItems.length > 0) return groupItem.pathItems[0];
    return null;
}
function readItemBoundsCopy(item, useVisible) {
    var b = useVisible ? item.visibleBounds : item.geometricBounds;
    return [b[0], b[1], b[2], b[3]];
}
function getBounds(obj) {
    var vgb1 = [];
    var vgb2 = [];
    var n = obj.length;
    if (n > 0) {
        var useVis = !!cb6.value;
        var mask0 = (obj[0].typename == "GroupItem" && obj[0].clipped && obj[0].pageItems.length > 1)
            ? findClippingMaskItem(obj[0]) : null;
        if (mask0) {
            vgb1 = readItemBoundsCopy(mask0, false);
        } else {
            vgb1 = readItemBoundsCopy(obj[0], useVis);
        }
        if (n > 1) {
            for (var i = 1; i < n; i += 1) {
                var maskI = (obj[i].typename == "GroupItem" && obj[i].clipped && obj[i].pageItems.length > 1)
                    ? findClippingMaskItem(obj[i]) : null;
                if (maskI) {
                    vgb2 = readItemBoundsCopy(maskI, useVis);
                } else {
                    vgb2 = readItemBoundsCopy(obj[i], useVis);
                }
                if (vgb1[0] > vgb2[0]) {
                    vgb1[0] = vgb2[0];
                }
                if (vgb1[1] < vgb2[1]) {
                    vgb1[1] = vgb2[1];
                }
                if (vgb1[2] < vgb2[2]) {
                    vgb1[2] = vgb2[2];
                }
                if (vgb1[3] > vgb2[3]) {
                    vgb1[3] = vgb2[3];
                }
            }
        }
    }
    return vgb1;
}
