/* =========================================================================
 * YunLi 原生 Illustrator SDK 工具模块 (native_tools.c)
 *
 * 功能:
 *   1. splitInspect / splitRun:
 *      基于 AIRasterSuite 的 100% 原始像素级无损裁切(不重采样、保留原 DPI、
 *      透明通道、专色填充、叠印与混合模式), 并可按矩形刀线建独立剪切蒙版。
 *   2. spotSelectInspect / spotSelectRun:
 *      基于 AICustomColorSuite / AIPathStyleSuite / AIMatchingArtSuite 的
 *      极速专色百分比选区(等于 / 以下<= / 以上>=), 支持矢量与着色位图。
 *
 * 所有结构体与槽位索引均按 AI 2027 SDK 头文件精确核对, Windows x64 使用
 * #pragma pack(push, 8) 与官方 MSVC ABI 一致。
 * ========================================================================= */
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <stdio.h>
#include <math.h>
#include <wchar.h>

#include "native_tools.h"

#pragma pack(push, 8)

typedef int      SPErr;
typedef int      AIErr;
typedef int      AIBoolean;
typedef uint8_t  AIBool8;
typedef double   AIReal;
typedef float    AIFloat;
typedef void    *SPPluginRef;
typedef void    *AIArtHandle;
typedef void    *AILayerHandle;
typedef void    *AIDocumentHandle;
typedef void    *AIAppContextHandle;
typedef void    *AICustomColorHandle;
typedef void    *AIArtStyleHandle;
typedef void    *AIStyleParser;
typedef void    *AIParserPaintField;
typedef void    *AIPatternHandle;
typedef void    *AIGradientHandle;
typedef void   **AIMdMemoryHandle;

typedef struct { double pad[16]; } AIArtStylePaintDataBuf;

typedef struct { void *fImpl; } AIArtboardProps;
typedef struct { void *fImpl; } AIArtboardList;
typedef struct { void *fImpl; } UStr;
typedef struct { void *fImpl; } AIColorSpaceObj;

typedef struct { AIReal h, v; } AIRealPoint;
typedef struct { AIReal left, top, right, bottom; } AIRealRect;
typedef struct { AIReal a, b, c, d, tx, ty; } AIRealMatrix;
typedef struct { int32_t left, top, right, bottom; } AIRect;

typedef struct {
    int32_t top, left, bottom, right, front, back;
} AISlice;

#define kMaxChannels 32
typedef struct {
    void    *data;
    AISlice  bounds;
    int32_t  rowBytes;
    int32_t  colBytes;
    int32_t  planeBytes;
    int16_t  channelInterleave[kMaxChannels];
} AITile;

typedef struct {
    uint16_t flags;
    AIRect   bounds;
    int32_t  byteWidth;
    int16_t  colorSpace;
    int16_t  bitsPerPixel;
    int16_t  originalColorSpace;
} AIRasterRecord;

typedef struct {
    AIRealPoint p, in, out;
    AIBoolean   corner;
} AIPathSegment;

typedef struct {
    int16_t type;
    int32_t whichAttr;
    int32_t attr;
} AIMatchingArtSpec;

/* AIColor / AIPathStyle (严格对齐 AIColor.h & AIPathStyle.h, pack 8) */
enum {
    kGrayColor = 0,
    kFourColor = 1,
    kPattern = 2,
    kCustomColor = 3,
    kGradient = 4,
    kThreeColor = 5,
    kNoneColor = 6,
    kAdvanceColor = 7
};

#define kCustomSpotColor         0x0001
#define kCustomRegistrationColor 0x0002

typedef struct { AIReal gray; } AIGrayColorStyle;
typedef struct { AIReal cyan, magenta, yellow, black; } AIFourColorStyle;
typedef struct { AIReal red, green, blue; } AIThreeColorStyle;
typedef struct { AIReal l, a, b; } AILabColorStyle;

typedef union {
    AIFourColorStyle  f;
    AIThreeColorStyle rgb;
    AIGrayColorStyle  gray;
    AILabColorStyle   lab;
} AICustomColorUnion;

typedef struct {
    int32_t            kind;
    AICustomColorUnion c;
    int16_t            flag;
} AICustomColor;

typedef struct {
    AICustomColorHandle color;
    AIReal              tint; /* 0 = 100% ink, 1 = 0% ink */
} AICustomColorStyle;

typedef struct {
    AIPatternHandle pattern;
    AIReal          shiftDist;
    AIReal          shiftAngle;
    AIRealPoint     scale;
    AIReal          rotate;
    AIBoolean       reflect;
    AIReal          reflectAngle;
    AIReal          shearAngle;
    AIReal          shearAxis;
    AIRealMatrix    transform;
} AIPatternStyle;

typedef struct {
    AIGradientHandle gradient;
    AIRealPoint      gradientOrigin;
    AIReal           gradientAngle;
    AIReal           gradientLength;
    AIRealMatrix     matrix;
    AIReal           hiliteAngle;
    AIReal           hiliteLength;
} AIGradientStyle;

typedef union {
    AIGrayColorStyle   g;
    AIFourColorStyle   f;
    AIThreeColorStyle  rgb;
    AICustomColorStyle c;
    AIPatternStyle     p;
    AIGradientStyle    b;
} AIColorUnion;

typedef struct {
    int32_t      kind;
    AIColorUnion c;
} AIColor;

typedef struct {
    AIColor   color;
    AIBoolean overprint;
} AIFillStyle;

typedef struct {
    int16_t length;
    AIFloat offset;
    AIFloat array[6];
} AIDashStyle;

typedef struct {
    AIColor     color;
    AIBoolean   overprint;
    AIReal      width;
    AIDashStyle dash;
    int32_t     cap;
    int32_t     join;
    AIReal      miterLimit;
} AIStrokeStyle;

typedef struct {
    AIBoolean     fillPaint;
    AIBoolean     strokePaint;
    AIFillStyle   fill;
    AIStrokeStyle stroke;
    AIBoolean     clip;
    AIBoolean     lockClip;
    AIBoolean     evenodd;
    AIReal        resolution;
} AIPathStyle;

/* AIPathStyleMap (严格对齐 AIColor.h & AIPathStyle.h, 供 GetCurrentPathStyle 使用) */
typedef struct { AIBoolean gray; } AIGrayColorStyleMap;
typedef struct { AIBoolean cyan, magenta, yellow, black; } AIFourColorStyleMap;
typedef struct { AIBoolean red, green, blue; } AIThreeColorStyleMap;
typedef struct { AIBoolean color, tint; } AICustomColorStyleMap;
typedef struct { AIBoolean fields[10]; } AIPatternStyleMap;
typedef struct { AIBoolean fields[7]; } AIGradientStyleMap;

typedef union {
    AIGrayColorStyleMap   g;
    AIFourColorStyleMap   f;
    AIThreeColorStyleMap  rgb;
    AICustomColorStyleMap c;
    AIPatternStyleMap     p;
    AIGradientStyleMap    b;
} AIColorUnionMap;

typedef struct {
    AIBoolean       kind;
    AIColorUnionMap c;
} AIColorMap;

typedef struct {
    AIColorMap color;
    AIBoolean  overprint;
} AIFillStyleMap;

typedef struct {
    AIBoolean length;
    AIBoolean offset;
    AIBoolean array[6];
} AIDashStyleMap;

typedef struct {
    AIColorMap     color;
    AIBoolean      overprint;
    AIBoolean      width;
    AIDashStyleMap dash;
    AIBoolean      cap;
    AIBoolean      join;
    AIBoolean      miterLimit;
} AIStrokeStyleMap;

typedef struct {
    AIBoolean        fillPaint;
    AIBoolean        strokePaint;
    AIFillStyleMap   fill;
    AIStrokeStyleMap stroke;
    AIBoolean        clip;
    AIBoolean        lockClip;
    AIBoolean        evenodd;
    AIBoolean        resolution;
} AIPathStyleMap;

/* 常量 (AIArt.h / AITypes.h / AIRasterTypes.h) */
enum {
    kAnyArt          = -1,
    kUnknownArt      = 0,
    kGroupArt        = 1,
    kPathArt         = 2,
    kCompoundPathArt = 3,
    kPlacedArt       = 7,
    kRasterArt       = 9,
    kPluginArt       = 10,
    kMeshArt         = 11,
    kTextFrameArt    = 12,
    kSymbolArt       = 13
};

enum {
    kVisitColorsDirectOnly  = 0x0004,
    kVisitColorsSolidOnly   = 0x0008,
    kVisitColorsFillsOnly   = 0x0010,
    kVisitColorsStrokesOnly = 0x0020,
    kVisitColorsReadOnly    = 0x0040,
    kVisitColorsInResultArt = 0x0080
};

#define kStyleHasCustomColors 0x0008u
#define kCanceledErr4cc       ((AIErr)0x53544F50) /* 'STOP' */

typedef void (*AIAdjustColorFunc)(AIColor *color, void *userData, AIErr *result, AIBoolean *altered);

enum {
    kPlaceDefault        = 0,
    kPlaceAbove          = 1,
    kPlaceBelow          = 2,
    kPlaceInsideOnTop    = 3,
    kPlaceInsideOnBottom = 4,
    kPlaceAboveAll       = 5,
    kPlaceBelowAll       = 6
};

#define kArtSelected             0x00000001
#define kArtLocked               0x00000002
#define kArtHidden               0x00000004
#define kArtFullySelected        0x00000008
#define kArtSelectedTopLevelGroups 0x00000040
#define kArtPartOfCompound       0x00000800
#define kArtIsClipMask           0x00001000
#define kFirstBeforeSecond       1
#define kFirstAfterSecond        2
#define kVisibleBounds           0x0000
#define kNoStrokeBounds          0x0002
#define kExcludeHiddenObjectBounds 0x0010
#define kExcludeGuideBounds      0x0040
#define kTransferStyle           (1U << 1)
#define kTransferOpacityMask     (1U << 2)
#define kColorSpaceHasAlpha      0x10

/* AITransformArtOptions (严格对齐 AITransformArt.h) */
enum {
    kTransformObjects            = (1 << 0),
    kTransformFillGradients      = (1 << 1),
    kTransformFillPatterns       = (1 << 2),
    kTransformStrokePatterns     = (1 << 3),
    kScaleLines                  = (1 << 4),
    kTransformLinkedMasks        = (1 << 5),
    kTransformNotifyPluginGroups = (1 << 8),
    kTransformStrokeGradients    = (1 << 10)
};

/* ---------------- SDK Suites (按脚本核对的精确槽位) ---------------- */

typedef struct {
    SPErr (*AcquireSuite)(const char *name, int version, const void **suite);
} SPBasicSuiteMin;

typedef struct {
    void *Initialize;                                              /* 0 */
    SPErr (*InitializeUTF16)(UStr *str, const uint16_t *u, size_t n); /* 1 */
    void *InitializeUTF32Char;                                     /* 2 */
    SPErr (*Destroy)(UStr *str);                                   /* 3 */
    void *pad4_37[34];                                             /* 4..37 */
    size_t (*UTF_16)(const UStr *str, const uint16_t **buf);       /* 38 */
} AIUnicodeStringSuiteEx;

typedef struct {
    void *GetPlatformAppWindow;                                    /* 0 */
    AIErr (*PushAppContext)(SPPluginRef plugin, AIAppContextHandle *ctx); /* 1 */
    AIErr (*PopAppContext)(AIAppContextHandle ctx);                /* 2 */
} AIAppContextSuiteMin;

typedef struct {
    AIErr (*SetUndoTextUS)(const UStr *undoText, const UStr *redoText); /* 0 */
} AIUndoSuiteMin;

typedef struct {
    void *pad0_18[19];                                             /* 0..18 */
    AIErr (*RedrawDocument)(void);                                 /* 19 */
    AIErr (*GetDocument)(AIDocumentHandle *doc);                   /* 20 */
} AIDocumentSuiteMin;

typedef struct {
    AIErr (*NewArt)(int16_t type, int16_t paintOrder, AIArtHandle prep, AIArtHandle *newArt); /* 0 */
    AIErr (*DisposeArt)(AIArtHandle art);                          /* 1 */
    AIErr (*ReorderArt)(AIArtHandle art, int16_t paintOrder, AIArtHandle prep); /* 2 */
    AIErr (*DuplicateArt)(AIArtHandle art, int16_t paintOrder, AIArtHandle prep, AIArtHandle *newArt); /* 3 */
    AIErr (*GetFirstArtOfLayer)(AILayerHandle layer, AIArtHandle *art); /* 4 */
    AIErr (*GetLayerOfArt)(AIArtHandle art, AILayerHandle *layer); /* 5 */
    AIErr (*GetArtType)(AIArtHandle art, short *type);             /* 6 */
    AIErr (*GetArtUserAttr)(AIArtHandle art, int32_t whichAttr, int32_t *attr); /* 7 */
    AIErr (*SetArtUserAttr)(AIArtHandle art, int32_t whichAttr, int32_t attr);  /* 8 */
    AIErr (*GetArtParent)(AIArtHandle art, AIArtHandle *parent);   /* 9 */
    AIErr (*GetArtFirstChild)(AIArtHandle art, AIArtHandle *child);/* 10 */
    AIErr (*GetArtSibling)(AIArtHandle art, AIArtHandle *sibling); /* 11 */
    void *GetArtPriorSibling;                                      /* 12 */
    AIErr (*GetArtBounds)(AIArtHandle art, AIRealRect *bounds);    /* 13 */
    AIErr (*SetArtBounds)(AIArtHandle art);                        /* 14 */
    void *pad15_16[2];                                             /* 15..16 */
    AIErr (*GetArtTransformBounds)(AIArtHandle art, AIRealMatrix *xform, int32_t flags, AIRealRect *bounds); /* 17 */
    void *pad18_19[2];                                             /* 18..19 */
    AIErr (*GetArtOrder)(AIArtHandle art1, AIArtHandle art2, short *order); /* 20 */
    void *pad21_34[14];                                            /* 21..34 */
    AIErr (*SetArtName)(AIArtHandle art, const UStr *name);        /* 35 */
    void *pad36;                                                  /* 36 */
    AIErr (*IsArtLayerGroup)(AIArtHandle art, AIBoolean *isLayerGroup); /* 37 */
    void *pad38_41[4];                                             /* 38..41 */
    AIErr (*TransferAttributes)(AIArtHandle src, AIArtHandle dst, uint32_t which); /* 42 */
} AIArtSuiteMin;

typedef struct {
    AIErr (*GetRasterInfo)(AIArtHandle raster, AIRasterRecord *info); /* 0 */
    AIErr (*SetRasterInfo)(AIArtHandle raster, AIRasterRecord *info); /* 1 */
    void *pad2_3[2];                                               /* 2..3 */
    AIErr (*GetRasterMatrix)(AIArtHandle raster, AIRealMatrix *matrix); /* 4 */
    AIErr (*SetRasterMatrix)(AIArtHandle raster, AIRealMatrix *matrix); /* 5 */
    AIErr (*GetRasterBoundingBox)(AIArtHandle raster, AIRealRect *bbox); /* 6 */
    AIErr (*SetRasterBoundingBox)(AIArtHandle raster, AIRealRect *bbox); /* 7 */
    AIErr (*GetRasterTile)(AIArtHandle raster, AISlice *artSlice, AITile *workTile, AISlice *workSlice); /* 8 */
    AIErr (*SetRasterTile)(AIArtHandle raster, AISlice *artSlice, AITile *workTile, AISlice *workSlice); /* 9 */
    void *pad10_20[11];                                            /* 10..20 */
    AIErr (*SetColorSpaceInfo)(AIArtHandle raster, const AIColorSpaceObj *cs); /* 21 */
    AIErr (*GetColorSpaceInfo)(AIArtHandle raster, AIColorSpaceObj *cs);       /* 22 */
    AIErr (*SetOverprint)(AIArtHandle raster, AIBoolean enable);   /* 23 */
    AIErr (*GetOverprint)(AIArtHandle raster, AIBoolean *status);  /* 24 */
    AIErr (*IsColorized)(AIArtHandle raster, AIBoolean *isCol, AIBoolean *isAdd); /* 25 */
} AIRasterSuiteMin;

typedef struct {
    AIErr (*GetPathSegmentCount)(AIArtHandle path, int16_t *count); /* 0 */
    AIErr (*SetPathSegmentCount)(AIArtHandle path, int16_t count);  /* 1 */
    void *GetPathSegments;                                         /* 2 */
    AIErr (*SetPathSegments)(AIArtHandle path, int16_t segNum, int16_t count, const AIPathSegment segs[]); /* 3 */
    void *pad4_5[2];                                               /* 4..5 */
    AIErr (*GetPathClosed)(AIArtHandle path, AIBoolean *closed);   /* 6 */
    AIErr (*SetPathClosed)(AIArtHandle path, AIBoolean closed);    /* 7 */
    AIErr (*GetPathGuide)(AIArtHandle path, AIBoolean *isGuide);   /* 8 */
} AIPathSuiteMin;

typedef struct {
    AIErr (*GetPathStyle)(AIArtHandle path, AIPathStyle *style, AIBoolean *outHasAdvFill); /* 0 */
    AIErr (*SetPathStyle)(AIArtHandle path, const AIPathStyle *style);                     /* 1 */
    AIErr (*GetCurrentPathStyle)(AIPathStyle *style, AIPathStyleMap *stylemap,
                                 void **advStrokeParams, AIBoolean *outHasAdvFill);        /* 2 */
    void *pad3_21[19];                                                                     /* 3..21 */
    AIErr (*AdjustObjectAIColors)(AIArtHandle art, AIAdjustColorFunc cb, void *clientData,
                                  uint16_t controlFlags, AIBoolean *madeReplacement);      /* 22 */
    AIErr (*GetPathStyleEx)(AIArtHandle path, AIPathStyle *style,
                            AIBoolean *fillVisible, AIBoolean *strokeVisible);             /* 23 */
    void *SetPathStyleEx;                                                                  /* 24 */
    AIErr (*GetCurrentPathStyleEx)(AIPathStyle *style, AIPathStyleMap *stylemap,
                                   AIBoolean *fillVisible, AIBoolean *strokeVisible);      /* 25 */
} AIPathStyleSuiteMin;

typedef struct {
    AIErr    (*GetStyledArt)(AIArtHandle art, AIArtHandle *styledArt);                     /* 0 */
    AIErr    (*GetArtStyle)(AIArtHandle art, AIArtStyleHandle *artStyle);                  /* 1 */
    void    *pad2_5[4];                                                                    /* 2..5 */
    AIErr    (*SetArtStyle)(AIArtHandle art, AIArtStyleHandle artStyle);                   /* 6 */
    void    *pad7_10[4];                                                                   /* 7..10 */
    AIErr    (*GetPaintAttributes)(AIArtStyleHandle artStyle, AIPathStyle *style,
                                   void *paintData);                                       /* 11 */
    void    *pad12_31[20];                                                                 /* 12..31 */
    AIErr    (*TransformObjectArtStyle)(AIArtHandle art, AIRealMatrix *matrix,
                                        AIReal lineScale, int32_t flags);                  /* 32 */
    uint32_t (*ExamineStyle)(AIArtStyleHandle artStyle, uint32_t checkFor);                /* 33 */
} AIArtStyleSuiteMin;

typedef struct {
    AIErr (*TransformArt)(AIArtHandle art, AIRealMatrix *matrix, AIReal lineScale, int32_t flags); /* 0 */
} AITransformArtSuiteMin;

typedef struct {
    AIErr     (*NewParser)(AIStyleParser *parser);                                         /* 0 */
    AIErr     (*DisposeParser)(AIStyleParser parser);                                      /* 1 */
    AIErr     (*ParseStyle)(AIStyleParser parser, AIArtStyleHandle artStyle);              /* 2 */
    void     *MergeStyleIntoParser;                                                        /* 3 */
    AIBoolean (*IsStyleParseable)(AIStyleParser parser);                                   /* 4 */
    void     *pad5_6[2];                                                                   /* 5..6 */
    int32_t   (*CountPaintFields)(AIStyleParser parser);                                   /* 7 */
    void     *pad8_10[3];                                                                  /* 8..10 */
    AIErr     (*GetNthPaintField)(AIStyleParser parser, int32_t n, AIParserPaintField *pf);/* 11 */
    void     *pad12_40[29];                                                                /* 12..40 */
    AIBoolean (*IsFill)(AIParserPaintField pf);                                            /* 41 */
    AIBoolean (*IsStroke)(AIParserPaintField pf);                                          /* 42 */
    AIErr     (*GetFill)(AIParserPaintField pf, AIFillStyle *fill, void *paintData);       /* 43 */
    AIErr     (*GetStroke)(AIParserPaintField pf, AIStrokeStyle *stroke, void *paintData); /* 44 */
    void     *pad45_76[32];                                                                /* 45..76 */
    AIErr     (*GetPaintFieldVisible)(AIParserPaintField pf, AIBoolean *visible);          /* 77 */
} AIArtStyleParserSuiteMin;

typedef struct {
    AIErr (*GetSelectedArt)(AIArtHandle ***matches, int32_t *numMatches); /* 0 */
    AIErr (*GetMatchingArt)(AIMatchingArtSpec *specs, int16_t numSpecs, AIArtHandle ***matches, int32_t *numMatches); /* 1 */
    void *pad2_6[5];                                               /* 2..6 */
    AIErr (*DeselectAll)(void);                                    /* 7 */
} AIMatchingArtSuiteMin;

typedef struct {
    void *MdMemoryNewHandle;                                       /* 0 */
    AIErr (*MdMemoryDisposeHandle)(AIMdMemoryHandle hMem);         /* 1 */
} AIMdMemorySuiteMin;

typedef struct {
    AIErr (*CountLayers)(int32_t *count);                          /* 0 */
    AIErr (*GetNthLayer)(int32_t index, AILayerHandle *layer);     /* 1 */
    AIErr (*GetCurrentLayer)(AILayerHandle *layer);                /* 2 */
    AIErr (*SetCurrentLayer)(AILayerHandle layer);                 /* 3 */
    AIErr (*GetFirstLayer)(AILayerHandle *first);                  /* 4 */
    AIErr (*GetNextLayer)(AILayerHandle layer, AILayerHandle *next);/* 5 */
    AIErr (*InsertLayer)(AILayerHandle layer, int16_t paintOrder, AILayerHandle *newLayer); /* 6 */
    void *DeleteLayer;                                             /* 7 */
    AIErr (*GetLayerTitle)(AILayerHandle layer, UStr *title);       /* 8 */
    AIErr (*SetLayerTitle)(AILayerHandle layer, const UStr *title);/* 9 */
    void *pad10_11[2];                                             /* 10..11 */
    AIErr (*GetLayerVisible)(AILayerHandle layer, AIBoolean *vis); /* 12 */
    AIErr (*SetLayerVisible)(AILayerHandle layer, AIBoolean vis);  /* 13 */
    void *pad14_15[2];                                             /* 14..15 */
    AIErr (*GetLayerEditable)(AILayerHandle layer, AIBoolean *ed); /* 16 */
    AIErr (*SetLayerEditable)(AILayerHandle layer, AIBoolean ed);  /* 17 */
    void *pad18_28[11];                                            /* 18..28 */
    AIErr (*GetLayerIsTemplate)(AILayerHandle layer, AIBoolean *isTemplate); /* 29 */
    void *pad30_33[4];                                             /* 30..33 */
    AIErr (*GetLayerFirstChild)(AILayerHandle layer, AILayerHandle *child); /* 34 */
} AILayerSuiteMin;

typedef struct {
    void *pad0_1[2];
    AIErr (*Dispose)(AIArtboardProps *props);                     /* 2 */
    AIErr (*GetPosition)(const AIArtboardProps *props, AIRealRect *bounds); /* 3 */
    void *pad4_6[3];
    AIErr (*GetName)(const AIArtboardProps *props, UStr *name);    /* 7 */
    void *pad8_10[3];
    AIErr (*GetArtboardList)(AIArtboardList *list);               /* 11 */
    AIErr (*ReleaseArtboardList)(AIArtboardList *list);           /* 12 */
    void *pad13_14[2];
    AIErr (*GetCount)(const AIArtboardList *list, int32_t *count); /* 15 */
    AIErr (*GetActive)(const AIArtboardList *list, int32_t *index);/* 16 */
    void *pad17_18[2];
    AIErr (*GetArtboardProperties)(AIArtboardList *list, int32_t index, AIArtboardProps *props); /* 19 */
} AIArtboardSuiteMin;

typedef struct {
    AIErr (*GetGroupClipped)(AIArtHandle group, AIBoolean *clipped); /* 0 */
    AIErr (*SetGroupClipped)(AIArtHandle group, AIBoolean clipped);  /* 1 */
} AIGroupSuiteMin;

typedef struct {
    void *pad0_13[14];                                             /* 0..13 */
    AIErr (*DeleteColorSpace)(AIColorSpaceObj *cs);                /* 14 */
    void *pad15_16[2];                                             /* 15..16 */
    int32_t (*GetNumComponents)(const AIColorSpaceObj *cs);        /* 17 */
    int32_t (*GetNumColorComponents)(const AIColorSpaceObj *cs);   /* 18 */
    void *pad19_25[7];                                             /* 19..25 */
    AIErr (*GetNthColorant)(const AIColorSpaceObj *cs, int32_t n, UStr *name); /* 26 */
} AIColorSpaceSuiteMin;

typedef struct {
    void *pad0_1[2];                                               /* 0..1 */
    AIErr (*GetCustomColor)(AICustomColorHandle cc, AICustomColor *color); /* 2 */
    void *SetCustomColor;                                          /* 3 */
    AIErr (*GetCustomColorName)(AICustomColorHandle cc, UStr *name); /* 4 */
    void *SetCustomColorName;                                      /* 5 */
    AIErr (*CountCustomColors)(int32_t *count);                    /* 6 */
    AIErr (*GetNthCustomColor)(int32_t n, AICustomColorHandle *cc);/* 7 */
    AIErr (*GetCustomColorByName)(const UStr *name, AICustomColorHandle *cc); /* 8 */
} AICustomColorSuiteMin;

typedef struct {
    int32_t (*GetBlendingMode)(AIArtHandle art);                   /* 0 */
    AIErr   (*SetBlendingMode)(AIArtHandle art, int32_t mode);     /* 1 */
    AIReal  (*GetOpacity)(AIArtHandle art);                        /* 2 */
    AIErr   (*SetOpacity)(AIArtHandle art, AIReal opacity);        /* 3 */
} AIBlendStyleSuiteMin;

#pragma pack(pop)

/* ---------------- 全局套件缓存 ---------------- */
static struct {
    SPBasicSuiteMin       *basic;
    SPPluginRef            self;
    AIUnicodeStringSuiteEx *ustr;
    YunLiLogFn             log;
    int                    ready;
    AIAppContextSuiteMin  *ctx;
    AIUndoSuiteMin        *undo;
    AIDocumentSuiteMin    *doc;
    AIArtSuiteMin         *art;
    AIRasterSuiteMin      *raster;
    AIPathSuiteMin        *path;
    AIPathStyleSuiteMin   *style;
    AIMatchingArtSuiteMin *match;
    AIMdMemorySuiteMin    *mem;
    AILayerSuiteMin       *layer;
    AIArtboardSuiteMin    *artboard;
    AIGroupSuiteMin       *group;
    AIColorSpaceSuiteMin  *cs;
    AICustomColorSuiteMin *cc;
    AIBlendStyleSuiteMin      *blend;
    AIArtStyleSuiteMin        *artStyle;
    AIArtStyleParserSuiteMin  *styleParser;
    int                        styleParserVer;
    int                        pathStyleVer;
    AITransformArtSuiteMin    *xform;
} N;

YUNLI_NATIVE_API void __cdecl YunLiNativeInit(void *basicSuite, void *pluginSelf, void *unicodeSuite, YunLiLogFn logFn)
{
    memset(&N, 0, sizeof(N));
    N.basic = (SPBasicSuiteMin *)basicSuite;
    N.self  = (SPPluginRef)pluginSelf;
    N.ustr  = (AIUnicodeStringSuiteEx *)unicodeSuite;
    N.log   = logFn;
}

static AIDocumentHandle g_imposeDoc = NULL;
static void ClearImposePicked(void);

YUNLI_NATIVE_API void __cdecl YunLiNativeShutdown(void)
{
    g_imposeDoc = NULL;
    ClearImposePicked();
    memset(&N, 0, sizeof(N));
}

static int PaintFieldIsVisible(AIParserPaintField pf)
{
    AIBoolean vis = 1;
    if (N.styleParserVer >= 6 && N.styleParser && N.styleParser->GetPaintFieldVisible && pf) {
        if (N.styleParser->GetPaintFieldVisible(pf, &vis) == 0 && !vis) return 0;
    }
    return 1;
}

static const void *AcquireRange(const char *name, int maxVer, int minVer)
{
    if (!N.basic || !N.basic->AcquireSuite) return NULL;
    for (int v = maxVer; v >= minVer; v--) {
        const void *s = NULL;
        if (N.basic->AcquireSuite(name, v, &s) == 0 && s) return s;
    }
    if (N.log) N.log(name, -1);
    return NULL;
}

static int EnsureSuites(void)
{
    if (N.ready) return 1;
    if (!N.basic || !N.ustr) return 0;
    N.ctx   = (AIAppContextSuiteMin *) AcquireRange("AI Context Suite", 10, 8);
    N.undo  = (AIUndoSuiteMin *)       AcquireRange("AI Undo Suite", 12, 10);
    N.doc   = (AIDocumentSuiteMin *)   AcquireRange("AI Document Suite", 21, 16);
    N.art   = (AIArtSuiteMin *)        AcquireRange("AI Art Suite", 21, 16);
    N.raster= (AIRasterSuiteMin *)     AcquireRange("AI Raster Suite", 11, 10);
    N.path  = (AIPathSuiteMin *)       AcquireRange("AI Path Suite", 13, 11);
    {
        const void *ps = NULL;
        N.pathStyleVer = 0;
        for (int v = 14; v >= 13; v--) {
            const void *s = NULL;
            if (N.basic->AcquireSuite("AI Path Style Suite", v, &s) == 0 && s) {
                ps = s;
                N.pathStyleVer = v;
                break;
            }
        }
        N.style = (AIPathStyleSuiteMin *)ps;
    }
    N.match = (AIMatchingArtSuiteMin *)AcquireRange("AI Matching Art Suite", 7, 6);
    N.mem   = (AIMdMemorySuiteMin *)   AcquireRange("AI MdMemory Suite", 3, 3);
    N.layer = (AILayerSuiteMin *)      AcquireRange("AI Layer Suite", 13, 12);
    N.artboard = (AIArtboardSuiteMin *)AcquireRange("AI Artboard Suite", 9, 1);
    N.group = (AIGroupSuiteMin *)      AcquireRange("AI Group Suite", 5, 4);
    N.cs    = (AIColorSpaceSuiteMin *) AcquireRange("AI Color Space Suite", 7, 5);
    N.cc    = (AICustomColorSuiteMin *)AcquireRange("AI Custom Color Suite", 8, 6);
    N.blend = (AIBlendStyleSuiteMin *) AcquireRange("AI Blend Style Suite", 5, 4);
    N.artStyle = (AIArtStyleSuiteMin *)AcquireRange("AI Art Style Suite", 8, 6);
    {
        const void *sp = NULL;
        for (int v = 9; v >= 5; v--) {
            const void *s = NULL;
            if (N.basic->AcquireSuite("AI Art Style Parser Suite", v, &s) == 0 && s) {
                sp = s;
                N.styleParserVer = v;
                break;
            }
        }
        N.styleParser = (AIArtStyleParserSuiteMin *)sp;
    }
    N.xform = (AITransformArtSuiteMin *)AcquireRange("AI Transform Art Suite", 3, 1);
    if (!N.doc || !N.art || !N.raster || !N.path || !N.style || !N.match || !N.mem || !N.layer || !N.group || !N.cc) {
        return 0;
    }
    N.ready = 1;
    return 1;
}

/* ---------------- 字符串与 JSON 工具 ---------------- */

typedef struct {
    char  *buf;
    size_t len;
    size_t cap;
    int    oom;
} StrBuf;

static void SbGrow(StrBuf *sb, size_t need)
{
    if (sb->oom) return;
    if (sb->len + need + 1 <= sb->cap) return;
    size_t ncap = sb->cap ? sb->cap * 2 : 1024;
    while (ncap < sb->len + need + 1) {
        if (ncap > ((size_t)-1) / 2) { sb->oom = 1; return; }
        ncap *= 2;
    }
    char *nb = (char *)realloc(sb->buf, ncap);
    if (!nb) { sb->oom = 1; return; }
    sb->buf = nb;
    sb->cap = ncap;
}

static void SbAppendN(StrBuf *sb, const char *s, size_t n)
{
    if (sb->oom) return;
    SbGrow(sb, n);
    if (sb->oom || !sb->buf || sb->len + n + 1 > sb->cap) return;
    memcpy(sb->buf + sb->len, s, n);
    sb->len += n;
    sb->buf[sb->len] = '\0';
}

static void SbAppend(StrBuf *sb, const char *s)
{
    SbAppendN(sb, s, strlen(s));
}

static void SbAppendFmt(StrBuf *sb, const char *fmt, ...)
{
    if (sb->oom) return;
    char tmp[256];
    va_list ap, ap2;
    va_start(ap, fmt);
    va_copy(ap2, ap);
    int n = vsnprintf(tmp, sizeof(tmp), fmt, ap);
    va_end(ap);
    if (n <= 0) { va_end(ap2); return; }
    if (n < (int)sizeof(tmp)) {
        va_end(ap2);
        SbAppendN(sb, tmp, (size_t)n);
        return;
    }
    char *dyn = (char *)malloc((size_t)n + 1);
    if (!dyn) {
        va_end(ap2);
        sb->oom = 1;
        return;
    }
    int n2 = vsnprintf(dyn, (size_t)n + 1, fmt, ap2);
    va_end(ap2);
    if (n2 > 0) SbAppendN(sb, dyn, (size_t)(n2 < n ? n2 : n));
    free(dyn);
}

static void SbAppendJsonStr(StrBuf *sb, const char *utf8)
{
    SbAppendN(sb, "\"", 1);
    if (utf8) {
        for (const unsigned char *p = (const unsigned char *)utf8; *p; p++) {
            unsigned char c = *p;
            if (c == '"') SbAppendN(sb, "\\\"", 2);
            else if (c == '\\') SbAppendN(sb, "\\\\", 2);
            else if (c == '\n') SbAppendN(sb, "\\n", 2);
            else if (c == '\r') SbAppendN(sb, "\\r", 2);
            else if (c == '\t') SbAppendN(sb, "\\t", 2);
            else if (c < 0x20) SbAppendFmt(sb, "\\u%04x", (unsigned)c);
            else SbAppendN(sb, (const char *)p, 1);
        }
    }
    SbAppendN(sb, "\"", 1);
}

static int UStrToUtf8(const UStr *u, char *out, int outCap)
{
    if (!out || outCap <= 0) return 0;
    out[0] = '\0';
    if (!u || !u->fImpl || !N.ustr || !N.ustr->UTF_16) return 0;
    const uint16_t *wptr = NULL;
    size_t wlen = N.ustr->UTF_16(u, &wptr);
    if (!wptr || wlen == 0) return 0;
    int n = WideCharToMultiByte(CP_UTF8, 0, (const wchar_t *)wptr, (int)wlen, out, outCap - 1, NULL, NULL);
    if (n > 0) {
        out[n] = '\0';
        return n;
    }
    if (GetLastError() == ERROR_INSUFFICIENT_BUFFER) {
        int fullLen = WideCharToMultiByte(CP_UTF8, 0, (const wchar_t *)wptr, (int)wlen, NULL, 0, NULL, NULL);
        if (fullLen > 0) {
            char *tmp = (char *)malloc((size_t)fullLen + 1);
            if (tmp) {
                int got = WideCharToMultiByte(CP_UTF8, 0, (const wchar_t *)wptr, (int)wlen, tmp, fullLen, NULL, NULL);
                if (got > 0) {
                    int copyLen = got < outCap - 1 ? got : outCap - 1;
                    while (copyLen > 0 && ((unsigned char)tmp[copyLen] & 0xC0) == 0x80) copyLen--;
                    memcpy(out, tmp, (size_t)copyLen);
                    out[copyLen] = '\0';
                    free(tmp);
                    return copyLen;
                }
                free(tmp);
            }
        }
    }
    out[0] = '\0';
    return 0;
}

static int Utf8ToUStr(const char *utf8, UStr *out)
{
    out->fImpl = NULL;
    if (!utf8 || !N.ustr) return 0;
    int wlen = MultiByteToWideChar(CP_UTF8, 0, utf8, -1, NULL, 0);
    if (wlen <= 0) return 0;
    wchar_t *wb = (wchar_t *)malloc((size_t)wlen * sizeof(wchar_t));
    if (!wb) return 0;
    MultiByteToWideChar(CP_UTF8, 0, utf8, -1, wb, wlen);
    SPErr err = N.ustr->InitializeUTF16(out, (const uint16_t *)wb, (size_t)(wlen - 1));
    free(wb);
    return err == 0;
}

static char *ReadFileUtf8(const wchar_t *path)
{
    HANDLE h = CreateFileW(path, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE,
                           NULL, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL);
    if (h == INVALID_HANDLE_VALUE) return NULL;
    DWORD sz = GetFileSize(h, NULL);
    if (sz == INVALID_FILE_SIZE || sz > 4 * 1024 * 1024) { CloseHandle(h); return NULL; }
    char *buf = (char *)malloc(sz + 1);
    if (!buf) { CloseHandle(h); return NULL; }
    DWORD rd = 0;
    BOOL ok = ReadFile(h, buf, sz, &rd, NULL);
    CloseHandle(h);
    if (!ok) { free(buf); return NULL; }
    buf[rd] = '\0';
    return buf;
}

static int WriteFileUtf8(const wchar_t *path, const char *data, size_t len)
{
    HANDLE h = CreateFileW(path, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS,
                           FILE_ATTRIBUTE_NORMAL, NULL);
    if (h == INVALID_HANDLE_VALUE) return 0;
    DWORD wr = 0;
    BOOL ok = WriteFile(h, data, (DWORD)len, &wr, NULL) && wr == (DWORD)len;
    CloseHandle(h);
    return ok ? 1 : 0;
}

/* 极简 JSON 字段提取(请求固定由 YunLiCore.exe 序列化为平面 JSON) */
static const char *JsonFindKey(const char *json, const char *key)
{
    char pat[128];
    snprintf(pat, sizeof(pat), "\"%s\"", key);
    const char *p = json;
    while (p && (p = strstr(p, pat)) != NULL) {
        const char *q = p + strlen(pat);
        while (*q == ' ' || *q == '\t' || *q == '\r' || *q == '\n') q++;
        if (*q == ':') {
            q++;
            while (*q == ' ' || *q == '\t' || *q == '\r' || *q == '\n') q++;
            return q;
        }
        p += strlen(pat);
    }
    return NULL;
}

static int JsonGetStr(const char *json, const char *key, char *out, int cap)
{
    if (!out || cap <= 0) return 0;
    const char *p = JsonFindKey(json, key);
    if (!p || *p != '"') return 0;
    p++;
    char *tmp = (char *)malloc((size_t)cap);
    if (!tmp) return 0;
    int oi = 0;
    while (*p && *p != '"' && oi + 4 < cap) {
        if (*p == '\\' && p[1]) {
            p++;
            if (*p == 'n') tmp[oi++] = '\n';
            else if (*p == 'r') tmp[oi++] = '\r';
            else if (*p == 't') tmp[oi++] = '\t';
            else if (*p == 'u' && p[1] && p[2] && p[3] && p[4]) {
                char hex[5] = { p[1], p[2], p[3], p[4], 0 };
                wchar_t wc = (wchar_t)strtoul(hex, NULL, 16);
                p += 4;
                if (wc >= 0xD800 && wc <= 0xDBFF &&
                    p[1] == '\\' && p[2] == 'u' && p[3] && p[4] && p[5] && p[6]) {
                    char hex2[5] = { p[3], p[4], p[5], p[6], 0 };
                    wchar_t wc2 = (wchar_t)strtoul(hex2, NULL, 16);
                    if (wc2 >= 0xDC00 && wc2 <= 0xDFFF) {
                        wchar_t pair[2] = { wc, wc2 };
                        int n = WideCharToMultiByte(CP_UTF8, 0, pair, 2, tmp + oi, cap - oi - 1, NULL, NULL);
                        if (n > 0) oi += n;
                        p += 6;
                    } else {
                        int n = WideCharToMultiByte(CP_UTF8, 0, &wc, 1, tmp + oi, cap - oi - 1, NULL, NULL);
                        if (n > 0) oi += n;
                    }
                } else {
                    int n = WideCharToMultiByte(CP_UTF8, 0, &wc, 1, tmp + oi, cap - oi - 1, NULL, NULL);
                    if (n > 0) oi += n;
                }
            } else {
                tmp[oi++] = *p;
            }
            p++;
        } else {
            tmp[oi++] = *p++;
        }
    }
    tmp[oi] = '\0';
    memcpy(out, tmp, (size_t)oi + 1);
    free(tmp);
    return 1;
}

static double JsonGetNum(const char *json, const char *key, double defVal)
{
    const char *p = JsonFindKey(json, key);
    if (!p) return defVal;
    char *end = NULL;
    double v = strtod(p, &end);
    return (end && end != p) ? v : defVal;
}

static int JsonGetBool(const char *json, const char *key, int defVal)
{
    const char *p = JsonFindKey(json, key);
    if (!p) return defVal;
    if (strncmp(p, "true", 4) == 0) return 1;
    if (strncmp(p, "false", 5) == 0) return 0;
    return defVal;
}

/* ---------------- 图层与选区辅助 ---------------- */

typedef struct {
    AIArtHandle *items;
    int          count;
    int          cap;
} ArtVec;

static int ArtVecContains(const ArtVec *v, AIArtHandle h)
{
    for (int i = 0; i < v->count; i++) if (v->items[i] == h) return 1;
    return 0;
}

static void ArtVecPushUnique(ArtVec *v, AIArtHandle h)
{
    if (!h || ArtVecContains(v, h)) return;
    if (v->count >= v->cap) {
        int nc = v->cap ? v->cap * 2 : 64;
        AIArtHandle *ni = (AIArtHandle *)realloc(v->items, (size_t)nc * sizeof(AIArtHandle));
        if (!ni) return;
        v->items = ni;
        v->cap = nc;
    }
    v->items[v->count++] = h;
}

static void ArtVecFree(ArtVec *v)
{
    free(v->items);
    v->items = NULL;
    v->count = v->cap = 0;
}

static int IsArtVisibleAndUnlocked(AIArtHandle art)
{
    AILayerHandle layer = NULL;
    if (N.art->GetLayerOfArt(art, &layer) == 0 && layer) {
        AIBoolean vis = 1, ed = 1;
        if (N.layer->GetLayerVisible(layer, &vis) == 0 && !vis) return 0;
        if (N.layer->GetLayerEditable(layer, &ed) == 0 && !ed) return 0;
    }
    AIArtHandle cur = art;
    while (cur) {
        int32_t attr = 0;
        if (N.art->GetArtUserAttr(cur, kArtHidden | kArtLocked, &attr) == 0) {
            if (attr & (kArtHidden | kArtLocked)) return 0;
        }
        AIArtHandle par = NULL;
        if (N.art->GetArtParent(cur, &par) != 0 || par == cur) break;
        cur = par;
    }
    return 1;
}

static int PathOrCompoundHasFill(AIArtHandle art);
static int CompoundHasClosedPath(AIArtHandle art);

typedef struct {
    AIArtHandle art;
    AIRealRect  bounds;
} CompoundChildRect;

static int IsCompoundChildClosedPath(AIArtHandle ch, int requireNoFill, int allowLocked)
{
    if (!ch) return 0;
    if (allowLocked) {
        int32_t attr = 0;
        if (N.art->GetArtUserAttr(ch, kArtHidden, &attr) == 0 && (attr & kArtHidden)) return 0;
    } else {
        if (!IsArtVisibleAndUnlocked(ch)) return 0;
    }
    short t = 0;
    if (N.art->GetArtType(ch, &t) != 0 || t != kPathArt) return 0;
    int32_t attr = 0;
    if (N.art->GetArtUserAttr(ch, kArtIsClipMask, &attr) == 0 && (attr & kArtIsClipMask)) return 0;
    AIBoolean isGuide = 0, closed = 0;
    N.path->GetPathGuide(ch, &isGuide);
    N.path->GetPathClosed(ch, &closed);
    if (isGuide || !closed) return 0;
    if (requireNoFill && PathOrCompoundHasFill(ch)) return 0;
    return 1;
}

static int CompoundRectContained(const CompoundChildRect *items, int count, int idx)
{
    const AIRealRect *a = &items[idx].bounds;
    for (int j = 0; j < count; j++) {
        if (j == idx) continue;
        const AIRealRect *b = &items[j].bounds;
        if (b->left <= a->left + 0.5 && b->right >= a->right - 0.5 &&
            b->bottom <= a->bottom + 0.5 && b->top >= a->top - 0.5) {
            int same = fabs(b->left - a->left) <= 0.5 && fabs(b->right - a->right) <= 0.5 &&
                       fabs(b->bottom - a->bottom) <= 0.5 && fabs(b->top - a->top) <= 0.5;
            if (!same || j < idx) return 1;
        }
    }
    return 0;
}

/* 从复合路径中拆出独立外轮廓刀线(例如整版多格刀模); 少于 2 个外框时返回 0 并清空 out */
static int CollectCompoundOuterPaths(AIArtHandle cp, int requireNoFill, int allowLocked, ArtVec *out)
{
    if (!out) return 0;
    out->count = 0;
    if (!cp) return 0;
    short t = 0;
    if (N.art->GetArtType(cp, &t) != 0 || t != kCompoundPathArt) return 0;
    if (allowLocked) {
        int32_t attr = 0;
        if (N.art->GetArtUserAttr(cp, kArtHidden, &attr) == 0 && (attr & kArtHidden)) return 0;
    } else {
        if (!IsArtVisibleAndUnlocked(cp)) return 0;
    }
    if (requireNoFill && PathOrCompoundHasFill(cp)) return 0;

    CompoundChildRect *items = NULL;
    int count = 0, cap = 0;
    AIArtHandle ch = NULL;
    if (N.art->GetArtFirstChild(cp, &ch) == 0) {
        while (ch) {
            if (IsCompoundChildClosedPath(ch, requireNoFill, allowLocked)) {
                AIRealRect rb;
                if (N.art->GetArtTransformBounds(ch, NULL, kVisibleBounds | kNoStrokeBounds, &rb) == 0 &&
                    (rb.right - rb.left) > 0.5 && (rb.top - rb.bottom) > 0.5) {
                    if (count >= cap) {
                        int nc = cap ? cap * 2 : 8;
                        CompoundChildRect *ni = (CompoundChildRect *)realloc(items, (size_t)nc * sizeof(*ni));
                        if (!ni) break;
                        items = ni;
                        cap = nc;
                    }
                    items[count].art = ch;
                    items[count].bounds = rb;
                    count++;
                }
            }
            AIArtHandle nx = NULL;
            if (N.art->GetArtSibling(ch, &nx) != 0) break;
            ch = nx;
        }
    }
    int outer = 0;
    for (int i = 0; i < count; i++) {
        if (!CompoundRectContained(items, count, i)) outer++;
    }
    if (outer >= 2) {
        for (int i = 0; i < count; i++) {
            if (!CompoundRectContained(items, count, i)) ArtVecPushUnique(out, items[i].art);
        }
    } else {
        out->count = 0;
    }
    free(items);
    return out->count;
}

static void CollectSelectedTree(AIArtHandle art, ArtVec *rasters, ArtVec *rects, int *placedCount)
{
    if (!art || !IsArtVisibleAndUnlocked(art)) return;
    short type = 0;
    if (N.art->GetArtType(art, &type) != 0) return;

    if (type == kRasterArt) {
        ArtVecPushUnique(rasters, art);
        return;
    }
    if (type == kPlacedArt) {
        (*placedCount)++;
        return;
    }
    if (type == kPathArt) {
        AIBoolean isGuide = 0, closed = 0;
        int32_t attr = 0;
        N.path->GetPathGuide(art, &isGuide);
        N.path->GetPathClosed(art, &closed);
        N.art->GetArtUserAttr(art, kArtIsClipMask, &attr);
        if (!isGuide && closed && !(attr & kArtIsClipMask)) {
            AIRealRect rb;
            if (N.art->GetArtTransformBounds(art, NULL, kVisibleBounds | kNoStrokeBounds, &rb) == 0) {
                if ((rb.right - rb.left) > 0.5 && (rb.top - rb.bottom) > 0.5) {
                    ArtVecPushUnique(rects, art);
                }
            }
        }
        return;
    }
    if (type == kCompoundPathArt) {
        ArtVec outer = {0};
        if (CollectCompoundOuterPaths(art, 0, 0, &outer) >= 2) {
            for (int i = 0; i < outer.count; i++) ArtVecPushUnique(rects, outer.items[i]);
        } else {
            int32_t attr = 0;
            N.art->GetArtUserAttr(art, kArtIsClipMask, &attr);
            if (!(attr & kArtIsClipMask) && CompoundHasClosedPath(art)) {
                AIRealRect rb;
                if (N.art->GetArtTransformBounds(art, NULL, kVisibleBounds | kNoStrokeBounds, &rb) == 0) {
                    if ((rb.right - rb.left) > 0.5 && (rb.top - rb.bottom) > 0.5) {
                        ArtVecPushUnique(rects, art);
                    }
                }
            }
        }
        ArtVecFree(&outer);
        return;
    }
    if (type == kGroupArt) {
        AIArtHandle child = NULL;
        if (N.art->GetArtFirstChild(art, &child) == 0) {
            while (child) {
                CollectSelectedTree(child, rasters, rects, placedCount);
                AIArtHandle next = NULL;
                if (N.art->GetArtSibling(child, &next) != 0) break;
                child = next;
            }
        }
    }
}

static int GatherSelectionForSplit(ArtVec *rasters, ArtVec *rects, int *placedCount)
{
    *placedCount = 0;
    AIArtHandle **matches = NULL;
    int32_t num = 0;
    if (N.match->GetSelectedArt(&matches, &num) != 0) return 0;
    if (matches && num > 0) {
        for (int32_t i = 0; i < num; i++) {
            CollectSelectedTree((*matches)[i], rasters, rects, placedCount);
        }
    }
    if (matches) N.mem->MdMemoryDisposeHandle((AIMdMemoryHandle)matches);
    return 1;
}

static int RectsIntersect(const AIRealRect *a, const AIRealRect *b)
{
    return !(a->right <= b->left || a->left >= b->right || a->top <= b->bottom || a->bottom >= b->top);
}

static const char *ColorSpaceLabel(int16_t cs, int16_t bpp)
{
    int base = cs & ~kColorSpaceHasAlpha;
    int alpha = (cs & kColorSpaceHasAlpha) != 0;
    if (base == 0 && bpp == 1) return alpha ? "1-bit 位图(透明)" : "1-bit 位图";
    if (base == 0) return alpha ? "灰度(带透明)" : "灰度";
    if (base == 1) return alpha ? "RGB(带透明)" : "RGB";
    if (base == 2) return alpha ? "CMYK(带透明)" : "CMYK";
    if (base == 4) return alpha ? "专色分色(带透明)" : "专色分色";
    if (base == 5) return alpha ? "多通道专色(带透明)" : "多通道专色";
    if (base == 6) return alpha ? "索引色(带透明)" : "索引色";
    return "位图";
}

/* 提取位图的专色名称(优先 PathStyle, 其次 ColorSpace colorants) */
static void GetRasterSpotInfo(AIArtHandle raster, char *spotOut, int spotCap, double *tintOut)
{
    spotOut[0] = '\0';
    *tintOut = 100.0;

    AIPathStyle st;
    AIBoolean hasAdv = 0;
    memset(&st, 0, sizeof(st));
    if (N.style->GetPathStyle(raster, &st, &hasAdv) == 0 && st.fillPaint && st.fill.color.kind == kCustomColor && st.fill.color.c.c.color) {
        AICustomColor cc;
        memset(&cc, 0, sizeof(cc));
        if (N.cc->GetCustomColor(st.fill.color.c.c.color, &cc) == 0 &&
            (cc.flag & kCustomSpotColor) && !(cc.flag & kCustomRegistrationColor)) {
            UStr uname = {0};
            if (N.cc->GetCustomColorName(st.fill.color.c.c.color, &uname) == 0) {
                UStrToUtf8(&uname, spotOut, spotCap);
                N.ustr->Destroy(&uname);
            }
            *tintOut = (1.0 - st.fill.color.c.c.tint) * 100.0;
            if (*tintOut < 0.0) *tintOut = 0.0;
            if (*tintOut > 100.0) *tintOut = 100.0;
            if (spotOut[0]) return;
        }
    }

    if (N.cs) {
        AIColorSpaceObj csObj = {0};
        if (N.raster->GetColorSpaceInfo(raster, &csObj) == 0 && csObj.fImpl) {
            int32_t nc = N.cs->GetNumColorComponents(&csObj);
            for (int32_t i = 0; i < nc; i++) {
                UStr cname = {0};
                if (N.cs->GetNthColorant(&csObj, i, &cname) == 0) {
                    char buf[256];
                    UStrToUtf8(&cname, buf, sizeof(buf));
                    N.ustr->Destroy(&cname);
                    if (buf[0] && strcmp(buf, "Gray") != 0 && strcmp(buf, "Black") != 0 &&
                        strcmp(buf, "Cyan") != 0 && strcmp(buf, "Magenta") != 0 && strcmp(buf, "Yellow") != 0 &&
                        strcmp(buf, "Red") != 0 && strcmp(buf, "Green") != 0 && strcmp(buf, "Blue") != 0) {
                        strncpy(spotOut, buf, (size_t)spotCap - 1);
                        spotOut[spotCap - 1] = '\0';
                        break;
                    }
                }
            }
            N.cs->DeleteColorSpace(&csObj);
        }
    }
}

static AILayerHandle SplitArtLayer(AIArtHandle art, AILayerHandle fallback)
{
    AILayerHandle layer = NULL;
    return N.art->GetLayerOfArt(art, &layer) == 0 && layer ? layer : fallback;
}

static void GetLayerTitleUtf8(AILayerHandle layer, char *out, int cap)
{
    out[0] = '\0';
    if (!layer) return;
    UStr title = {0};
    if (N.layer->GetLayerTitle(layer, &title) == 0) UStrToUtf8(&title, out, cap);
    if (title.fImpl) N.ustr->Destroy(&title);
}

static AIArtHandle FindLayerTopChild(AIArtHandle art, AIArtHandle layerRoot)
{
    for (int depth = 0; art && depth < 256; depth++) {
        AIArtHandle parent = NULL;
        if (N.art->GetArtParent(art, &parent) != 0 || parent == art) break;
        if (parent == layerRoot) return art;
        art = parent;
    }
    return NULL;
}

static void SummarizeLayerNames(const AILayerHandle *layers, int count,
                                char *out, int cap, int *uniqueCountOut)
{
    AILayerHandle first = NULL;
    int unique = 0;
    for (int i = 0; i < count; i++) {
        if (!layers[i]) continue;
        int j = 0;
        while (j < i && layers[j] != layers[i]) j++;
        if (j < i) continue;
        if (!first) first = layers[i];
        unique++;
    }
    GetLayerTitleUtf8(first, out, cap);
    if (!out[0]) snprintf(out, (size_t)cap, "原图层");
    if (unique > 1) {
        size_t len = strlen(out);
        snprintf(out + len, (size_t)cap - len, " 等 %d 个图层", unique);
    }
    *uniqueCountOut = unique;
}

/* ---------------- 命令 1: splitInspect ---------------- */

static void HandleSplitInspect(StrBuf *out)
{
    AIDocumentHandle docH = NULL;
    if (N.doc->GetDocument(&docH) != 0 || !docH) {
        SbAppend(out, "{\"ok\":false,\"error\":\"请先打开文档。\"}");
        return;
    }

    ArtVec rasters = {0}, rects = {0};
    int placed = 0;
    GatherSelectionForSplit(&rasters, &rects, &placed);

    SbAppend(out, "{\"ok\":true,\"data\":{");
    SbAppendFmt(out, "\"rasterCount\":%d,\"rectCount\":%d,\"placedCount\":%d", rasters.count, rects.count, placed);

    if (rasters.count == 1) {
        AIArtHandle r = rasters.items[0];
        AIRasterRecord rec;
        AIRealMatrix m;
        AIRealRect sb;
        memset(&rec, 0, sizeof(rec));
        memset(&m, 0, sizeof(m));
        memset(&sb, 0, sizeof(sb));
        N.raster->GetRasterInfo(r, &rec);
        N.raster->GetRasterMatrix(r, &m);
        N.art->GetArtBounds(r, &sb);

        int w = rec.bounds.right - rec.bounds.left;
        int h = rec.bounds.bottom - rec.bounds.top;
        double sx = hypot(m.a, m.b);
        double sy = hypot(m.c, m.d);
        double dpiX = sx > 1e-9 ? 72.0 / sx : 72.0;
        double dpiY = sy > 1e-9 ? 72.0 / sy : 72.0;

        int overlap = 0;
        for (int i = 0; i < rects.count; i++) {
            AIRealRect rb;
            if (N.art->GetArtTransformBounds(rects.items[i], NULL, kVisibleBounds | kNoStrokeBounds, &rb) == 0) {
                if (RectsIntersect(&rb, &sb)) overlap++;
            }
        }

        char spotName[256];
        double tint = 100.0;
        GetRasterSpotInfo(r, spotName, sizeof(spotName), &tint);

        SbAppendFmt(out, ",\"width\":%d,\"height\":%d,\"bitsPerPixel\":%d,\"hasAlpha\":%s,\"dpiX\":%.1f,\"dpiY\":%.1f,\"overlapCount\":%d",
            w, h, (int)rec.bitsPerPixel, (rec.colorSpace & kColorSpaceHasAlpha) ? "true" : "false",
            dpiX, dpiY, overlap);
        SbAppend(out, ",\"colorSpace\":");
        SbAppendJsonStr(out, ColorSpaceLabel(rec.colorSpace, rec.bitsPerPixel));
        SbAppend(out, ",\"spot\":");
        SbAppendJsonStr(out, spotName);
        SbAppendFmt(out, ",\"tint\":%.1f", tint);
        if (rects.count > 0) {
            AILayerHandle *layers = malloc((size_t)rects.count * sizeof(*layers));
            if (layers) {
                AILayerHandle srcLayer = SplitArtLayer(r, NULL);
                for (int i = 0; i < rects.count; i++) {
                    layers[i] = SplitArtLayer(rects.items[i], srcLayer);
                }
                char title[1056];
                int layerCount;
                SummarizeLayerNames(layers, rects.count, title, sizeof(title), &layerCount);
                SbAppend(out, ",\"targetLayer\":");
                SbAppendJsonStr(out, title);
                SbAppendFmt(out, ",\"targetLayerCount\":%d", layerCount);
                free(layers);
            }
        }
    }

    SbAppend(out, "}}");
    ArtVecFree(&rasters);
    ArtVecFree(&rects);
}

/* ---------------- 命令 2: splitRun (原生像素级无损裁切) ---------------- */

typedef struct {
    AIRealRect    bounds;
    AIArtHandle   art;
    AILayerHandle layer;
} SplitRectItem;

typedef struct {
    AILayerHandle layer;
    AIArtHandle   layerRoot;
    AIArtHandle   prevArt;
} SplitLayerSlot;

static int CmpRectBounds(const void *pa, const void *pb)
{
    const AIRealRect *a = &((const SplitRectItem *)pa)->bounds;
    const AIRealRect *b = &((const SplitRectItem *)pb)->bounds;
    if (fabs(a->top - b->top) > 5.0) return (b->top > a->top) ? 1 : -1;
    if (a->left < b->left) return -1;
    if (a->left > b->left) return 1;
    return 0;
}

/* 按实际 ArtBounds 自校准矩阵 Y 符号 (+1 或 -1), 彻底消除坐标系歧义 */
static double CalibrateRasterYSign(const AIRealMatrix *m, int w, int h, const AIRealRect *artBounds)
{
    double errNeg = 0.0, errPos = 0.0;
    double signs[2] = { -1.0, 1.0 };
    for (int s = 0; s < 2; s++) {
        double ys = signs[s];
        double cx[4] = { 0, (double)w, (double)w, 0 };
        double cy[4] = { 0, 0, (double)h, (double)h };
        double minX = 1e30, maxX = -1e30, minY = 1e30, maxY = -1e30;
        for (int i = 0; i < 4; i++) {
            double x = m->a * cx[i] + m->c * (ys * cy[i]) + m->tx;
            double y = m->b * cx[i] + m->d * (ys * cy[i]) + m->ty;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
        }
        double err = fabs(minX - artBounds->left) + fabs(maxX - artBounds->right)
                   + fabs(maxY - artBounds->top) + fabs(minY - artBounds->bottom);
        if (s == 0) errNeg = err; else errPos = err;
    }
    return (errNeg <= errPos) ? -1.0 : 1.0;
}

/* 按色彩空间与位深计算位图像素通道数; 不匹配(如 16 位深)时给出明确错误并返回 -1 */
static int ComputeRasterChannels(const AIRasterRecord *rec, int hasCS, const AIColorSpaceObj *cs, char *errOut, int errCap)
{
    if (errOut && errCap > 0) errOut[0] = '\0';
    if (!rec) return -1;
    if (rec->bitsPerPixel == 1) return 1;
    if (rec->bitsPerPixel <= 0 || rec->bitsPerPixel > 8 * kMaxChannels || (rec->bitsPerPixel % 8) != 0) {
        if (errOut && errCap > 0)
            snprintf(errOut, (size_t)errCap, "暂不支持 %d 位位图无损分切，请先转为 8 位模式后重试。", (int)rec->bitsPerPixel);
        return -1;
    }
    int bytesPerPixel = rec->bitsPerPixel / 8;
    int baseCS = rec->colorSpace & ~kColorSpaceHasAlpha;
    int alpha = (rec->colorSpace & kColorSpaceHasAlpha) ? 1 : 0;
    int numChannels = 0;
    if (baseCS == 4 || baseCS == 5) {
        if (hasCS && cs && N.cs && N.cs->GetNumComponents) {
            int32_t comps = N.cs->GetNumComponents(cs);
            if (comps > 0 && comps <= kMaxChannels) numChannels = comps;
        }
        if (numChannels <= 0) numChannels = bytesPerPixel;
        if (numChannels < bytesPerPixel && alpha && numChannels + 1 == bytesPerPixel) numChannels = bytesPerPixel;
    } else if (baseCS == 0 || baseCS == 6) {
        numChannels = 1 + alpha;
    } else if (baseCS == 1 || baseCS == 3) {
        numChannels = 3 + alpha;
    } else if (baseCS == 2) {
        numChannels = 4 + alpha;
    } else {
        numChannels = bytesPerPixel;
    }
    if (numChannels > kMaxChannels) {
        if (errOut && errCap > 0) snprintf(errOut, (size_t)errCap, "位图通道数超过上限，无法无损分切。");
        return -1;
    }
    if (bytesPerPixel != numChannels) {
        if (errOut && errCap > 0)
            snprintf(errOut, (size_t)errCap,
                "暂不支持 %d 位深位图无损分切（%d 字节/像素，%d 通道），请先转为 8 位模式后重试。",
                (int)rec->bitsPerPixel, bytesPerPixel, numChannels);
        return -1;
    }
    return numChannels;
}

static AIErr CopyRasterRegionLossless(AIArtHandle srcArt, AIArtHandle dstArt,
                                      const AIRasterRecord *srcRec,
                                      int px0, int py0, int cropW, int cropH, int numChannels)
{
    const int STRIP = 256;
    int baseLeft = srcRec->bounds.left;
    int baseTop  = srcRec->bounds.top;
    int srcWidth = srcRec->bounds.right - baseLeft;

    if (srcRec->bitsPerPixel == 1) {
        /* 1-bit 位图按字节对齐读取再精确移位打包, 支持任意非 8 倍数 px0 */
        int alignedPx0 = px0 & ~7;
        int bitShift   = px0 & 7;
        int readW      = ((px0 + cropW + 7) & ~7) - alignedPx0;
        if (alignedPx0 + readW > srcWidth) readW = srcWidth - alignedPx0;
        if (readW <= 0) return -1;
        int srcRowBytes = (readW + 7) / 8;
        int dstRowBytes = (cropW + 7) / 8;

        uint8_t *srcBuf = (uint8_t *)malloc((size_t)srcRowBytes * STRIP);
        uint8_t *dstBuf = (uint8_t *)malloc((size_t)dstRowBytes * STRIP);
        if (!srcBuf || !dstBuf) { free(srcBuf); free(dstBuf); return -1; }

        AIErr err = 0;
        for (int y = 0; y < cropH && err == 0; y += STRIP) {
            int sh = (y + STRIP <= cropH) ? STRIP : (cropH - y);

            AISlice sArt = { baseTop + py0 + y, baseLeft + alignedPx0,
                             baseTop + py0 + y + sh, baseLeft + alignedPx0 + readW, 0, 1 };
            AISlice sWrk = { 0, 0, sh, readW, 0, 1 };
            AITile  tSrc;
            memset(&tSrc, 0, sizeof(tSrc));
            tSrc.data = srcBuf;
            tSrc.bounds = sWrk;
            tSrc.rowBytes = srcRowBytes;
            tSrc.colBytes = 0;
            tSrc.planeBytes = 0;
            tSrc.channelInterleave[0] = 0;

            err = N.raster->GetRasterTile(srcArt, &sArt, &tSrc, &sWrk);
            if (err != 0) break;

            memset(dstBuf, 0, (size_t)dstRowBytes * (size_t)sh);
            for (int r = 0; r < sh; r++) {
                const uint8_t *sr = srcBuf + (size_t)r * (size_t)srcRowBytes;
                uint8_t       *dr = dstBuf + (size_t)r * (size_t)dstRowBytes;
                if (bitShift == 0) {
                    memcpy(dr, sr, (size_t)dstRowBytes);
                } else {
                    for (int b = 0; b < dstRowBytes; b++) {
                        uint8_t hi = (uint8_t)(sr[b] << bitShift);
                        uint8_t lo = (b + 1 < srcRowBytes) ? (uint8_t)(sr[b + 1] >> (8 - bitShift)) : 0;
                        dr[b] = (uint8_t)(hi | lo);
                    }
                }
                if ((cropW & 7) != 0 && dstRowBytes > 0) {
                    dr[dstRowBytes - 1] &= (uint8_t)(0xFFu << (8 - (cropW & 7)));
                }
            }

            AISlice dArt = { y, 0, y + sh, cropW, 0, 1 };
            AISlice dWrk = { 0, 0, sh, cropW, 0, 1 };
            AITile  tDst;
            memset(&tDst, 0, sizeof(tDst));
            tDst.data = dstBuf;
            tDst.bounds = dWrk;
            tDst.rowBytes = dstRowBytes;
            tDst.colBytes = 0;
            tDst.planeBytes = 0;
            tDst.channelInterleave[0] = 0;

            err = N.raster->SetRasterTile(dstArt, &dArt, &tDst, &dWrk);
        }
        free(srcBuf);
        free(dstBuf);
        return err;
    }

    /* 8/16/24/32/40-bit 多通道位图原始字节无损搬运 */
    int bytesPerPixel = srcRec->bitsPerPixel / 8;
    if (bytesPerPixel <= 0) return -1;
    if (numChannels <= 0 || numChannels > kMaxChannels) numChannels = bytesPerPixel;
    int rowBytes = cropW * bytesPerPixel;
    uint8_t *buf = (uint8_t *)malloc((size_t)rowBytes * STRIP);
    if (!buf) return -1;

    AIErr err = 0;
    for (int y = 0; y < cropH && err == 0; y += STRIP) {
        int sh = (y + STRIP <= cropH) ? STRIP : (cropH - y);
        AISlice sArt = { baseTop + py0 + y, baseLeft + px0,
                         baseTop + py0 + y + sh, baseLeft + px0 + cropW, 0, numChannels };
        AISlice dArt = { y, 0, y + sh, cropW, 0, numChannels };
        AISlice sWrk = { 0, 0, sh, cropW, 0, numChannels };
        AITile  tile;
        memset(&tile, 0, sizeof(tile));
        tile.data = buf;
        tile.bounds = sWrk;
        tile.rowBytes = rowBytes;
        tile.colBytes = bytesPerPixel;
        tile.planeBytes = 0;
        for (int c = 0; c < numChannels; c++) tile.channelInterleave[c] = (int16_t)c;

        err = N.raster->GetRasterTile(srcArt, &sArt, &tile, &sWrk);
        if (err != 0) break;
        err = N.raster->SetRasterTile(dstArt, &dArt, &tile, &sWrk);
    }
    free(buf);
    return err;
}

static void HandleSplitRun(const char *reqJson, StrBuf *out)
{
    DWORD t0 = GetTickCount();
    AIDocumentHandle docH = NULL;
    if (N.doc->GetDocument(&docH) != 0 || !docH) {
        SbAppend(out, "{\"ok\":false,\"error\":\"请先打开文档。\"}");
        return;
    }

    int padPx      = (int)JsonGetNum(reqJson, "padPx", 2.0);
    int applyMask  = JsonGetBool(reqJson, "applyMask", 1);
    /* 旧版面板只传 hideSource，仍按旧请求的方式处理原图。 */
    int deleteSource = JsonGetBool(reqJson, "deleteSource", !JsonFindKey(reqJson, "hideSource"));
    int hideSource   = JsonGetBool(reqJson, "hideSource", 0);
    int skipEmpty  = JsonGetBool(reqJson, "skipEmpty", 1);
    if (padPx < 0) padPx = 0;
    if (padPx > 64) padPx = 64;

    ArtVec rasters = {0}, rects = {0};
    int placed = 0;
    GatherSelectionForSplit(&rasters, &rects, &placed);

    if (rasters.count == 0) {
        if (placed > 0)
            SbAppend(out, "{\"ok\":false,\"error\":\"检测到选中的是外部链接图，请先在「链接」面板中嵌入后再试。\"}");
        else
            SbAppend(out, "{\"ok\":false,\"error\":\"未在选中对象中找到嵌入位图，请同时选中位图和矩形刀线框。\"}");
        ArtVecFree(&rasters); ArtVecFree(&rects);
        return;
    }
    if (rasters.count > 1) {
        SbAppend(out, "{\"ok\":false,\"error\":\"请只选中 1 张嵌入位图和对应的矩形刀线框。\"}");
        ArtVecFree(&rasters); ArtVecFree(&rects);
        return;
    }
    if (rects.count == 0) {
        SbAppend(out, "{\"ok\":false,\"error\":\"未在选中对象中找到闭合矩形刀线框。\"}");
        ArtVecFree(&rasters); ArtVecFree(&rects);
        return;
    }

    AIArtHandle srcArt = rasters.items[0];
    AIRasterRecord srcRec;
    AIRealMatrix srcMat;
    AIRealRect srcBounds;
    memset(&srcRec, 0, sizeof(srcRec));
    memset(&srcMat, 0, sizeof(srcMat));
    memset(&srcBounds, 0, sizeof(srcBounds));
    if (N.raster->GetRasterInfo(srcArt, &srcRec) != 0 ||
        N.raster->GetRasterMatrix(srcArt, &srcMat) != 0 ||
        (N.art->GetArtTransformBounds(srcArt, NULL, kVisibleBounds | kNoStrokeBounds, &srcBounds) != 0 &&
         N.art->GetArtBounds(srcArt, &srcBounds) != 0)) {
        SbAppend(out, "{\"ok\":false,\"error\":\"无法读取原位图信息。\"}");
        ArtVecFree(&rasters); ArtVecFree(&rects);
        return;
    }

    int srcW = srcRec.bounds.right - srcRec.bounds.left;
    int srcH = srcRec.bounds.bottom - srcRec.bounds.top;
    if (srcW <= 0 || srcH <= 0) {
        SbAppend(out, "{\"ok\":false,\"error\":\"原位图像素尺寸无效。\"}");
        ArtVecFree(&rasters); ArtVecFree(&rects);
        return;
    }

    double det = srcMat.a * srcMat.d - srcMat.b * srcMat.c;
    if (fabs(det) < 1e-12) {
        SbAppend(out, "{\"ok\":false,\"error\":\"原位图变换矩阵不可逆。\"}");
        ArtVecFree(&rasters); ArtVecFree(&rects);
        return;
    }
    double ySign = CalibrateRasterYSign(&srcMat, srcW, srcH, &srcBounds);

    /* 排序时保留每条刀线的对象与所在图层。 */
    SplitRectItem *rlist = malloc((size_t)rects.count * sizeof(*rlist));
    SplitLayerSlot *slots = calloc((size_t)rects.count, sizeof(*slots));
    AILayerHandle *usedLayers = malloc((size_t)rects.count * sizeof(*usedLayers));
    if (!rlist || !slots || !usedLayers) {
        free(rlist); free(slots); free(usedLayers);
        SbAppend(out, "{\"ok\":false,\"error\":\"内存不足。\"}");
        ArtVecFree(&rasters); ArtVecFree(&rects);
        return;
    }
    AILayerHandle srcLayer = SplitArtLayer(srcArt, NULL);
    int rcount = 0;
    for (int i = 0; i < rects.count; i++) {
        AIArtHandle art = rects.items[i];
        AIRealRect bounds;
        if (N.art->GetArtTransformBounds(art, NULL, kVisibleBounds | kNoStrokeBounds, &bounds) == 0) {
            rlist[rcount++] = (SplitRectItem){ bounds, art, SplitArtLayer(art, srcLayer) };
        }
    }
    qsort(rlist, (size_t)rcount, sizeof(*rlist), CmpRectBounds);
    int slotCount = 0, usedCount = 0;

    /* 读取原图的色彩空间、叠印、混合模式、不透明度与样式 */
    AIColorSpaceObj srcCS = {0};
    int hasCS = (N.cs && N.raster->GetColorSpaceInfo(srcArt, &srcCS) == 0 && srcCS.fImpl != NULL);
    char channelErr[256] = {0};
    int numChannels = ComputeRasterChannels(&srcRec, hasCS, hasCS ? &srcCS : NULL, channelErr, sizeof(channelErr));
    if (numChannels <= 0) {
        if (hasCS) N.cs->DeleteColorSpace(&srcCS);
        free(usedLayers);
        free(slots);
        free(rlist);
        ArtVecFree(&rasters);
        ArtVecFree(&rects);
        SbAppend(out, "{\"ok\":false,\"error\":");
        SbAppendJsonStr(out, channelErr[0] ? channelErr : "无法识别位图通道格式。");
        SbAppend(out, "}");
        return;
    }
    int baseCS = srcRec.colorSpace & ~kColorSpaceHasAlpha;
    int needCSInfo = hasCS && (baseCS == 4 || baseCS == 5 || baseCS == 6);

    AIBoolean srcOverprint = 0;
    int hasOverprint = (N.raster->GetOverprint(srcArt, &srcOverprint) == 0);
    int32_t srcBlendMode = 0;
    AIReal  srcOpacity   = 1.0;
    if (N.blend) {
        srcBlendMode = N.blend->GetBlendingMode(srcArt);
        srcOpacity   = N.blend->GetOpacity(srcArt);
    }

    char spotName[256];
    double tintPct = 100.0;
    GetRasterSpotInfo(srcArt, spotName, sizeof(spotName), &tintPct);

    /* 设置 Undo 文案 */
    if (N.undo) {
        UStr uUndo = {0}, uRedo = {0};
        if (Utf8ToUStr("撤销图片分切", &uUndo) && Utf8ToUStr("重做图片分切", &uRedo)) {
            N.undo->SetUndoTextUS(&uUndo, &uRedo);
        }
        if (uUndo.fImpl) N.ustr->Destroy(&uUndo);
        if (uRedo.fImpl) N.ustr->Destroy(&uRedo);
    }

    /* 无填充无描边的纯净蒙版路径样式 */
    AIPathStyle emptyStyle;
    memset(&emptyStyle, 0, sizeof(emptyStyle));
    emptyStyle.fillPaint = 0;
    emptyStyle.strokePaint = 0;
    emptyStyle.fill.color.kind = kNoneColor;
    emptyStyle.stroke.color.kind = kNoneColor;
    emptyStyle.resolution = 800.0;

    int created = 0, skipped = 0;
    AIErr lastErr = 0;

    for (int i = 0; i < rcount; i++) {
        SplitRectItem item = rlist[i];
        AIRealRect rb = item.bounds;
        if (skipEmpty && !RectsIntersect(&rb, &srcBounds)) {
            skipped++;
            continue;
        }

        /* 4 个角反投影到源像素坐标 */
        double ax[4] = { rb.left, rb.right, rb.right, rb.left };
        double ay[4] = { rb.top,  rb.top,   rb.bottom, rb.bottom };
        double minPx = 1e30, maxPx = -1e30, minPy = 1e30, maxPy = -1e30;
        for (int k = 0; k < 4; k++) {
            double rx = ax[k] - srcMat.tx;
            double ry = ay[k] - srcMat.ty;
            double xLocal = ( srcMat.d * rx - srcMat.c * ry) / det;
            double yLocal = (-srcMat.b * rx + srcMat.a * ry) / det;
            double px = xLocal;
            double py = yLocal * ySign;
            if (px < minPx) minPx = px;
            if (px > maxPx) maxPx = px;
            if (py < minPy) minPy = py;
            if (py > maxPy) maxPy = py;
        }

        int usePad = applyMask ? padPx : 0;
        int px0 = (int)floor(minPx) - usePad;
        int py0 = (int)floor(minPy) - usePad;
        int px1 = (int)ceil(maxPx)  + usePad;
        int py1 = (int)ceil(maxPy)  + usePad;
        if (px0 < 0) px0 = 0;
        if (py0 < 0) py0 = 0;
        if (px1 > srcW) px1 = srcW;
        if (py1 > srcH) py1 = srcH;

        int cropW = px1 - px0;
        int cropH = py1 - py0;
        if (cropW <= 0 || cropH <= 0) {
            skipped++;
            continue;
        }

        AILayerHandle targetLayer = item.layer;
        SplitLayerSlot *slot = NULL;
        while (targetLayer) {
            int index = 0;
            while (index < slotCount && slots[index].layer != targetLayer) index++;
            slot = &slots[index];
            if (index < slotCount) break;

            AIArtHandle layerRoot = NULL;
            if (N.art->GetFirstArtOfLayer(targetLayer, &layerRoot) == 0 && layerRoot &&
                IsArtVisibleAndUnlocked(layerRoot)) {
                slot->layer = targetLayer;
                slot->layerRoot = layerRoot;
                slotCount++;
                break;
            }
            slot = NULL;
            targetLayer = targetLayer == srcLayer ? NULL : srcLayer;
        }
        if (!slot) {
            lastErr = -1;
            break;
        }

        int16_t placeOrder = kPlaceInsideOnBottom;
        AIArtHandle placePrep = slot->layerRoot;
        if (slot->prevArt) {
            placeOrder = kPlaceBelow;
            placePrep = slot->prevArt;
        } else {
            int sameLayer = targetLayer == srcLayer;
            AIArtHandle anchor = FindLayerTopChild(sameLayer ? srcArt : item.art, slot->layerRoot);
            if (anchor) {
                placeOrder = sameLayer ? kPlaceAbove : kPlaceBelow;
                placePrep = anchor;
            }
        }

        AIArtHandle grp = NULL;
        if (applyMask) {
            lastErr = N.art->NewArt(kGroupArt, placeOrder, placePrep, &grp);
            if (lastErr != 0 || !grp) {
                if (grp) N.art->DisposeArt(grp);
                if (lastErr == 0) lastErr = -1;
                break;
            }
        }

        AIArtHandle dstArt = NULL;
        lastErr = N.art->NewArt(kRasterArt, grp ? kPlaceInsideOnBottom : placeOrder,
                                grp ? grp : placePrep, &dstArt);
        if (lastErr != 0 || !dstArt) {
            if (grp || dstArt) N.art->DisposeArt(grp ? grp : dstArt);
            if (lastErr == 0) lastErr = -1;
            break;
        }

        AIRasterRecord dstRec = srcRec;
        dstRec.flags = (uint16_t)(srcRec.flags & (0x0002 | 0x0004 | 0x0008)); /* 仅保留 Mask/Invert/GraySubtractive */
        dstRec.bounds.left   = 0;
        dstRec.bounds.top    = 0;
        dstRec.bounds.right  = cropW;
        dstRec.bounds.bottom = cropH;
        dstRec.byteWidth = (srcRec.bitsPerPixel == 1)
            ? ((cropW + 7) / 8)
            : (cropW * (srcRec.bitsPerPixel / 8));

        lastErr = N.raster->SetRasterInfo(dstArt, &dstRec);
        if (lastErr == 0 && needCSInfo) {
            /* 非标准色彩空间(Separation/NChannel/Indexed)必须保留调色板/专色通道表，失败则中止且绝不删原图 */
            lastErr = N.raster->SetColorSpaceInfo(dstArt, &srcCS);
        }
        if (lastErr == 0) {
            lastErr = CopyRasterRegionLossless(srcArt, dstArt, &srcRec, px0, py0, cropW, cropH, numChannels);
        }
        if (lastErr != 0) {
            N.art->DisposeArt(grp ? grp : dstArt);
            break;
        }

        /* 精确平移矩阵: 本地像素 (0,0) -> 原图像素 (px0, py0) */
        AIRealMatrix dstMat = srcMat;
        double dx = (double)px0;
        double dy = ySign * (double)py0;
        dstMat.tx = srcMat.a * dx + srcMat.c * dy + srcMat.tx;
        dstMat.ty = srcMat.b * dx + srcMat.d * dy + srcMat.ty;
        lastErr = N.raster->SetRasterMatrix(dstArt, &dstMat);

        /* 尽力搬运专色填充/外观/透明蒙版/叠印/混合模式/不透明度(单个属性不支持不阻断分切) */
        if (lastErr == 0) {
            (void)N.art->TransferAttributes(srcArt, dstArt, kTransferStyle | kTransferOpacityMask);
            if (hasOverprint && baseCS != 1) (void)N.raster->SetOverprint(dstArt, srcOverprint);
            if (N.blend) {
                (void)N.blend->SetBlendingMode(dstArt, srcBlendMode);
                (void)N.blend->SetOpacity(dstArt, srcOpacity);
            }
            lastErr = N.art->SetArtBounds(dstArt);
        }
        if (lastErr != 0) {
            N.art->DisposeArt(grp ? grp : dstArt);
            break;
        }

        char nameBuf[64];
        snprintf(nameBuf, sizeof(nameBuf), "卡位_%02d", created + 1);
        UStr uName = {0};
        if (Utf8ToUStr(nameBuf, &uName)) {
            N.art->SetArtName(grp ? grp : dstArt, &uName);
            N.ustr->Destroy(&uName);
        }

        if (grp) {
            AIArtHandle maskPath = NULL;
            lastErr = N.art->NewArt(kPathArt, kPlaceInsideOnTop, grp, &maskPath);
            if (lastErr == 0 && !maskPath) lastErr = -1;
            if (lastErr == 0) {
                AIPathSegment segs[4];
                double xs[4] = { rb.left, rb.right, rb.right, rb.left };
                double ys[4] = { rb.top,  rb.top,   rb.bottom, rb.bottom };
                for (int k = 0; k < 4; k++) {
                    segs[k].p.h = segs[k].in.h = segs[k].out.h = xs[k];
                    segs[k].p.v = segs[k].in.v = segs[k].out.v = ys[k];
                    segs[k].corner = 1;
                }
                lastErr = N.path->SetPathSegmentCount(maskPath, 4);
                if (lastErr == 0) lastErr = N.path->SetPathSegments(maskPath, 0, 4, segs);
                if (lastErr == 0) lastErr = N.path->SetPathClosed(maskPath, 1);
                if (lastErr == 0) lastErr = N.style->SetPathStyle(maskPath, &emptyStyle);
                /* 先将组标记为剪切组，再为顶层路径设置剪切标记。 */
                if (lastErr == 0) lastErr = N.group->SetGroupClipped(grp, 1);
                if (lastErr == 0) lastErr = N.art->SetArtUserAttr(maskPath, kArtIsClipMask, kArtIsClipMask);
                if (lastErr == 0) lastErr = N.art->SetArtBounds(maskPath);
                if (lastErr == 0) lastErr = N.art->SetArtBounds(grp);
            }
            if (lastErr != 0) {
                N.art->DisposeArt(grp);
                break;
            }
        }
        if (!slot->prevArt) usedLayers[usedCount++] = targetLayer;
        slot->prevArt = grp ? grp : dstArt;
        created++;
    }

    char layerTitle[1056];
    int usedLayerCount;
    SummarizeLayerNames(usedLayers, usedCount, layerTitle, sizeof(layerTitle), &usedLayerCount);
    if (hasCS) N.cs->DeleteColorSpace(&srcCS);
    free(usedLayers);
    free(slots);
    free(rlist);

    int deletedSource = 0, hiddenSource = 0;
    AIErr sourceErr = 0;
    if (lastErr == 0 && created > 0) {
        if (deleteSource) {
            sourceErr = N.art->DisposeArt(srcArt);
            deletedSource = sourceErr == 0;
        } else if (hideSource) {
            sourceErr = N.art->SetArtUserAttr(srcArt, kArtHidden, kArtHidden);
            hiddenSource = sourceErr == 0;
        }
    }
    N.match->DeselectAll();
    N.doc->RedrawDocument();

    double sx = hypot(srcMat.a, srcMat.b);
    double dpi = sx > 1e-9 ? 72.0 / sx : 72.0;
    DWORD elapsed = GetTickCount() - t0;

    if (lastErr != 0 && created == 0) {
        SbAppendFmt(out, "{\"ok\":false,\"error\":\"原生裁切失败（错误码 0x%08X）。\"}", (unsigned)lastErr);
    } else {
        SbAppend(out, "{\"ok\":true,\"data\":{");
        SbAppendFmt(out, "\"count\":%d,\"skipped\":%d,\"width\":%d,\"height\":%d,\"dpi\":%.1f,\"applyMask\":%s,\"elapsedMs\":%lu,\"layer\":",
            created, skipped, srcW, srcH, dpi, applyMask ? "true" : "false", (unsigned long)elapsed);
        SbAppendJsonStr(out, layerTitle);
        SbAppendFmt(out, ",\"layerCount\":%d,\"deletedSource\":%s,\"hiddenSource\":%s,\"partial\":%s",
            usedLayerCount, deletedSource ? "true" : "false", hiddenSource ? "true" : "false", lastErr ? "true" : "false");
        if (sourceErr != 0) SbAppend(out, ",\"sourceActionFailed\":true");
        SbAppend(out, ",\"spot\":");
        SbAppendJsonStr(out, spotName);
        SbAppend(out, ",\"colorSpace\":");
        SbAppendJsonStr(out, ColorSpaceLabel(srcRec.colorSpace, srcRec.bitsPerPixel));
        SbAppend(out, "}}");
    }

    ArtVecFree(&rasters);
    ArtVecFree(&rects);
}

/* ---------------- 命令 3 & 4: 专色百分比选区 ---------------- */

static int ExtractSpotFromColor(const AIColor *col, const char *whereLabel,
                                char *spotOut, int spotCap, double *pctOut, const char **whereOut)
{
    if (!col || col->kind != kCustomColor || !col->c.c.color) return 0;
    AICustomColor cc;
    memset(&cc, 0, sizeof(cc));
    if (N.cc->GetCustomColor(col->c.c.color, &cc) != 0) return 0;
    if (!(cc.flag & kCustomSpotColor) || (cc.flag & kCustomRegistrationColor)) return 0;
    UStr uname = {0};
    if (N.cc->GetCustomColorName(col->c.c.color, &uname) == 0) {
        UStrToUtf8(&uname, spotOut, spotCap);
        N.ustr->Destroy(&uname);
        if (spotOut[0]) {
            double pct = (1.0 - col->c.c.tint) * 100.0;
            if (pct < 0.0) pct = 0.0;
            if (pct > 100.0) pct = 100.0;
            *pctOut = pct;
            *whereOut = whereLabel;
            return 1;
        }
    }
    return 0;
}

static int ExtractSpotFromPathStyle(const AIPathStyle *st, const AIPathStyleMap *map,
                                    char *spotOut, int spotCap, double *pctOut, const char **whereOut)
{
    for (int pass = 0; pass < 2; pass++) {
        int active = (pass == 0) ? st->fillPaint : st->strokePaint;
        const AIColor *col = (pass == 0) ? &st->fill.color : &st->stroke.color;
        if (map) {
            int paintOk = (pass == 0) ? map->fillPaint : map->strokePaint;
            const AIColorMap *cmap = (pass == 0) ? &map->fill.color : &map->stroke.color;
            if (!paintOk || !active || !cmap->kind || col->kind != kCustomColor ||
                !cmap->c.c.color || !col->c.c.color || !cmap->c.c.tint) continue;
        } else {
            if (!active || col->kind != kCustomColor || !col->c.c.color) continue;
        }
        if (ExtractSpotFromColor(col, (pass == 0) ? "fill" : "stroke", spotOut, spotCap, pctOut, whereOut)) {
            return 1;
        }
    }
    return 0;
}

/* 遍历 AIArtStyle 外观面板中的全部填充与描边层(覆盖 ActiveStyle / Stack / Conduit Filter) */
static int ExtractSpotFromArtStyle(AIArtStyleHandle style,
                                   char *spotOut, int spotCap, double *pctOut, const char **whereOut)
{
    if (!style) return 0;
    if (N.styleParser && N.styleParser->NewParser && N.styleParser->ParseStyle &&
        N.styleParser->CountPaintFields && N.styleParser->GetNthPaintField &&
        N.styleParser->DisposeParser) {
        AIStyleParser parser = NULL;
        if (N.styleParser->NewParser(&parser) == 0 && parser) {
            int found = 0;
            if (N.styleParser->ParseStyle(parser, style) == 0 &&
                (!N.styleParser->IsStyleParseable || N.styleParser->IsStyleParseable(parser))) {
                int32_t cnt = N.styleParser->CountPaintFields(parser);
                for (int32_t i = 0; i < cnt && !found; i++) {
                    AIParserPaintField pf = NULL;
                    if (N.styleParser->GetNthPaintField(parser, i, &pf) != 0 || !pf) continue;
                    if (!PaintFieldIsVisible(pf)) continue;
                    AIArtStylePaintDataBuf pd;
                    memset(&pd, 0, sizeof(pd));
                    if (N.styleParser->IsFill && N.styleParser->GetFill && N.styleParser->IsFill(pf)) {
                        AIFillStyle fs;
                        memset(&fs, 0, sizeof(fs));
                        if (N.styleParser->GetFill(pf, &fs, &pd) == 0) {
                            found = ExtractSpotFromColor(&fs.color, "fill", spotOut, spotCap, pctOut, whereOut);
                        }
                    } else if (N.styleParser->IsStroke && N.styleParser->GetStroke && N.styleParser->IsStroke(pf)) {
                        AIStrokeStyle ss;
                        memset(&ss, 0, sizeof(ss));
                        if (N.styleParser->GetStroke(pf, &ss, &pd) == 0) {
                            found = ExtractSpotFromColor(&ss.color, "stroke", spotOut, spotCap, pctOut, whereOut);
                        }
                    }
                }
                N.styleParser->DisposeParser(parser);
                return found;
            }
            N.styleParser->DisposeParser(parser);
        }
    }
    if (N.artStyle && N.artStyle->GetPaintAttributes) {
        AIPathStyle st;
        AIArtStylePaintDataBuf pd;
        memset(&st, 0, sizeof(st));
        memset(&pd, 0, sizeof(pd));
        if (N.artStyle->GetPaintAttributes(style, &st, &pd) == 0) {
            if (ExtractSpotFromPathStyle(&st, NULL, spotOut, spotCap, pctOut, whereOut)) return 1;
        }
    }
    return 0;
}

typedef struct {
    char       *spotOut;
    int         spotCap;
    double     *pctOut;
    const char **whereOut;
    const char *label;
    int         found;
} SpotInspectCtx;

static void SpotInspectCallback(AIColor *color, void *userData, AIErr *result, AIBoolean *altered)
{
    (void)result;
    if (altered) *altered = 0;
    SpotInspectCtx *ctx = (SpotInspectCtx *)userData;
    if (!ctx || ctx->found) return;
    if (ExtractSpotFromColor(color, ctx->label, ctx->spotOut, ctx->spotCap, ctx->pctOut, ctx->whereOut)) {
        ctx->found = 1;
    }
}

static int ExtractArtSpotSample(AIArtHandle art, char *spotOut, int spotCap, double *pctOut, const char **whereOut)
{
    short type = 0;
    if (N.art->GetArtType(art, &type) != 0) return 0;

    /* 优先检查对象自身的外观样式(如带专色外观填充的编组) */
    if (N.artStyle && N.artStyle->GetArtStyle) {
        AIArtStyleHandle ownStyle = NULL;
        if (N.artStyle->GetArtStyle(art, &ownStyle) == 0 && ownStyle) {
            if (ExtractSpotFromArtStyle(ownStyle, spotOut, spotCap, pctOut, whereOut)) return 1;
        }
    }

    if (type == kGroupArt || type == kCompoundPathArt) {
        AIArtHandle ch = NULL;
        if (N.art->GetArtFirstChild(art, &ch) == 0) {
            while (ch) {
                if (IsArtVisibleAndUnlocked(ch) &&
                    ExtractArtSpotSample(ch, spotOut, spotCap, pctOut, whereOut)) return 1;
                AIArtHandle nx = NULL;
                if (N.art->GetArtSibling(ch, &nx) != 0) break;
                ch = nx;
            }
        }
        /* 兜底: 编组/复合路径外观中的渐变或效果专色 */
        if (N.style && N.style->AdjustObjectAIColors) {
            SpotInspectCtx ic = { spotOut, spotCap, pctOut, whereOut, "fill", 0 };
            N.style->AdjustObjectAIColors(art, SpotInspectCallback, &ic,
                kVisitColorsReadOnly | kVisitColorsSolidOnly | kVisitColorsFillsOnly, NULL);
            if (ic.found) return 1;
            ic.label = "stroke";
            N.style->AdjustObjectAIColors(art, SpotInspectCallback, &ic,
                kVisitColorsReadOnly | kVisitColorsSolidOnly | kVisitColorsStrokesOnly, NULL);
            if (ic.found) return 1;
        }
        return 0;
    }
    if (type == kPathArt) {
        AIBoolean isGuide = 0;
        N.path->GetPathGuide(art, &isGuide);
        if (isGuide) return 0;
    }

    AIPathStyle st;
    AIBoolean hasAdv = 0, fillVis = 1, strokeVis = 1;
    memset(&st, 0, sizeof(st));
    int gotStyle = 0;
    if (N.pathStyleVer >= 13 && N.style->GetPathStyleEx) {
        gotStyle = (N.style->GetPathStyleEx(art, &st, &fillVis, &strokeVis) == 0);
    } else if (N.style->GetPathStyle) {
        gotStyle = (N.style->GetPathStyle(art, &st, &hasAdv) == 0);
    }
    if (gotStyle) {
        if (!fillVis) st.fillPaint = 0;
        if (!strokeVis) st.strokePaint = 0;
        if (ExtractSpotFromPathStyle(&st, NULL, spotOut, spotCap, pctOut, whereOut)) return 1;
    }

    /* 覆盖可编辑文字、外观多填充/多描边、渐变、网格、混合/封套与符号 */
    if (N.style && N.style->AdjustObjectAIColors) {
        SpotInspectCtx ic = { spotOut, spotCap, pctOut, whereOut, "fill", 0 };
        N.style->AdjustObjectAIColors(art, SpotInspectCallback, &ic,
            kVisitColorsReadOnly | kVisitColorsSolidOnly | kVisitColorsInResultArt | kVisitColorsFillsOnly, NULL);
        if (ic.found) return 1;
        ic.label = "stroke";
        N.style->AdjustObjectAIColors(art, SpotInspectCallback, &ic,
            kVisitColorsReadOnly | kVisitColorsSolidOnly | kVisitColorsInResultArt | kVisitColorsStrokesOnly, NULL);
        if (ic.found) return 1;
    }

    if (type == kRasterArt) {
        double rTint = 100.0;
        GetRasterSpotInfo(art, spotOut, spotCap, &rTint);
        if (spotOut[0]) {
            *pctOut = rTint;
            *whereOut = "fill";
            return 1;
        }
    }
    return 0;
}

static void HandleSpotSelectInspect(StrBuf *out)
{
    AIDocumentHandle docH = NULL;
    if (N.doc->GetDocument(&docH) != 0 || !docH) {
        SbAppend(out, "{\"ok\":false,\"error\":\"请先打开文档。\"}");
        return;
    }

    SbAppend(out, "{\"ok\":true,\"data\":{\"spots\":[");
    int32_t ccCount = 0;
    int emitted = 0;
    if (N.cc->CountCustomColors(&ccCount) == 0) {
        for (int32_t i = 0; i < ccCount; i++) {
            AICustomColorHandle h = NULL;
            if (N.cc->GetNthCustomColor(i, &h) != 0 || !h) continue;
            AICustomColor cc;
            memset(&cc, 0, sizeof(cc));
            if (N.cc->GetCustomColor(h, &cc) != 0) continue;
            if (!(cc.flag & kCustomSpotColor) || (cc.flag & kCustomRegistrationColor)) continue;
            UStr uname = {0};
            if (N.cc->GetCustomColorName(h, &uname) == 0) {
                char buf[256];
                UStrToUtf8(&uname, buf, sizeof(buf));
                N.ustr->Destroy(&uname);
                if (buf[0]) {
                    if (emitted++) SbAppendN(out, ",", 1);
                    SbAppendJsonStr(out, buf);
                }
            }
        }
    }
    SbAppend(out, "]");

    /* 读取当前选区专色样本: 优先 GetCurrentPathStyle(与颜色面板一致,覆盖文字/外观/组合), 再递归兜底 */
    AIArtHandle **sel = NULL;
    int32_t selCount = 0;
    char sampleSpot[256] = {0};
    double samplePct = 100.0;
    const char *sampleWhere = "";
    int hasSample = 0;
    if (N.match->GetSelectedArt(&sel, &selCount) == 0 && sel) {
        if (selCount > 0 && N.style && (N.style->GetCurrentPathStyleEx || N.style->GetCurrentPathStyle)) {
            union { AIPathStyle s; unsigned char pad[1024]; } curSt;
            union { AIPathStyleMap m; unsigned char pad[512]; } curMap;
            AIBoolean hasAdv = 0, fillVis = 1, strokeVis = 1;
            memset(&curSt, 0, sizeof(curSt));
            memset(&curMap, 0, sizeof(curMap));
            int gotCur = 0;
            if (N.pathStyleVer >= 13 && N.style->GetCurrentPathStyleEx) {
                gotCur = (N.style->GetCurrentPathStyleEx(&curSt.s, &curMap.m, &fillVis, &strokeVis) == 0);
            } else if (N.style->GetCurrentPathStyle) {
                gotCur = (N.style->GetCurrentPathStyle(&curSt.s, &curMap.m, NULL, &hasAdv) == 0);
            }
            if (gotCur) {
                if (!fillVis) curSt.s.fillPaint = 0;
                if (!strokeVis) curSt.s.strokePaint = 0;
                hasSample = ExtractSpotFromPathStyle(&curSt.s, &curMap.m, sampleSpot, sizeof(sampleSpot), &samplePct, &sampleWhere);
            }
        }
        for (int32_t i = 0; i < selCount && !hasSample; i++) {
            hasSample = ExtractArtSpotSample((*sel)[i], sampleSpot, sizeof(sampleSpot), &samplePct, &sampleWhere);
        }
        N.mem->MdMemoryDisposeHandle((AIMdMemoryHandle)sel);
    }
    SbAppendFmt(out, ",\"selection\":%d", (int)selCount);
    if (hasSample) {
        SbAppend(out, ",\"sample\":{\"spot\":");
        SbAppendJsonStr(out, sampleSpot);
        SbAppendFmt(out, ",\"percent\":%.2f,\"where\":", samplePct);
        SbAppendJsonStr(out, sampleWhere);
        SbAppend(out, "}");
    } else {
        SbAppend(out, ",\"sample\":null");
    }
    SbAppend(out, "}}");
}

static int MatchPercent(double actual, double target, const char *mode, double tol)
{
    const double eps = 0.05;
    if (strcmp(mode, "gt") == 0)  return actual > target + eps;
    if (strcmp(mode, "gte") == 0) return actual >= target - eps;
    if (strcmp(mode, "lt") == 0)  return actual < target - eps;
    if (strcmp(mode, "lte") == 0) return actual <= target + eps;
    return fabs(actual - target) <= (tol > eps ? tol : eps);
}

typedef struct {
    AICustomColorHandle targetCC;
    const char         *spotName;
    double              targetPct;
    const char         *mode;
    double              tol;
    int                 matched;
} SpotMatchCtx;

static int IsTargetCustomColor(AICustomColorHandle cc, AICustomColorHandle targetCC, const char *spotName)
{
    if (!cc) return 0;
    if (cc == targetCC) return 1;
    UStr uname = {0};
    if (N.cc->GetCustomColorName(cc, &uname) == 0) {
        char buf[256];
        UStrToUtf8(&uname, buf, sizeof(buf));
        N.ustr->Destroy(&uname);
        if (buf[0] && strcmp(buf, spotName) == 0) return 1;
    }
    return 0;
}

static int MatchColorSpot(const AIColor *color, const SpotMatchCtx *ctx)
{
    if (!color || color->kind != kCustomColor || !color->c.c.color) return 0;
    if (!IsTargetCustomColor(color->c.c.color, ctx->targetCC, ctx->spotName)) return 0;
    double pct = (1.0 - color->c.c.tint) * 100.0;
    if (pct < 0.0) pct = 0.0;
    if (pct > 100.0) pct = 100.0;
    return MatchPercent(pct, ctx->targetPct, ctx->mode, ctx->tol);
}

static void SpotMatchCallback(AIColor *color, void *userData, AIErr *result, AIBoolean *altered)
{
    (void)result;
    if (altered) *altered = 0;
    SpotMatchCtx *ctx = (SpotMatchCtx *)userData;
    if (!ctx || ctx->matched) return;
    if (MatchColorSpot(color, ctx)) {
        ctx->matched = 1;
    }
}

static int MatchArtByColors(AIArtHandle art, const SpotMatchCtx *baseCtx, int matchFill, int matchStroke)
{
    if (!N.style || !N.style->AdjustObjectAIColors) return 0;
    SpotMatchCtx ctx = *baseCtx;
    ctx.matched = 0;
    uint16_t flags = (uint16_t)(kVisitColorsReadOnly | kVisitColorsSolidOnly | kVisitColorsInResultArt);
    if (matchFill && !matchStroke) flags |= kVisitColorsFillsOnly;
    else if (!matchFill && matchStroke) flags |= kVisitColorsStrokesOnly;
    N.style->AdjustObjectAIColors(art, SpotMatchCallback, &ctx, flags, NULL);
    return ctx.matched;
}

static int MatchPathStyleDirect(AIArtHandle art, const SpotMatchCtx *ctx, int matchFill, int matchStroke)
{
    if (!N.style) return 0;
    AIPathStyle st;
    AIBoolean hasAdv = 0, fillVis = 1, strokeVis = 1;
    memset(&st, 0, sizeof(st));
    if (N.pathStyleVer >= 13 && N.style->GetPathStyleEx) {
        if (N.style->GetPathStyleEx(art, &st, &fillVis, &strokeVis) != 0) return 0;
    } else if (N.style->GetPathStyle) {
        if (N.style->GetPathStyle(art, &st, &hasAdv) != 0) return 0;
    } else {
        return 0;
    }
    if (matchFill && fillVis && st.fillPaint && MatchColorSpot(&st.fill.color, ctx)) return 1;
    if (matchStroke && strokeVis && st.strokePaint && MatchColorSpot(&st.stroke.color, ctx)) return 1;
    return 0;
}

static int MatchRasterSpotChannels(AIArtHandle raster, const SpotMatchCtx *ctx)
{
    if (!N.cs || !N.raster || !N.raster->GetColorSpaceInfo) return 0;
    if (!MatchPercent(100.0, ctx->targetPct, ctx->mode, ctx->tol)) return 0;
    AIColorSpaceObj csObj = {0};
    int matched = 0;
    if (N.raster->GetColorSpaceInfo(raster, &csObj) == 0 && csObj.fImpl) {
        int32_t nc = N.cs->GetNumColorComponents(&csObj);
        for (int32_t i = 0; i < nc && !matched; i++) {
            UStr cname = {0};
            if (N.cs->GetNthColorant(&csObj, i, &cname) == 0) {
                char buf[256];
                UStrToUtf8(&cname, buf, sizeof(buf));
                N.ustr->Destroy(&cname);
                if (buf[0] && strcmp(buf, ctx->spotName) == 0) matched = 1;
            }
        }
        N.cs->DeleteColorSpace(&csObj);
    }
    return matched;
}

/* 遍历对象自身 AIArtStyle 的全部外观填充/描边层(支持 ActiveStyle / 多填多描 / Conduit Filter 编组)
   返回: 1=命中, 0=已成功解析并按可见性确认未命中, -1=无法解析(调用方可回退) */
static int MatchArtStylePaintFieldsEx(AIArtStyleHandle style, const SpotMatchCtx *ctx, int matchFill, int matchStroke)
{
    if (!style) return -1;
    if (N.styleParser && N.styleParser->NewParser && N.styleParser->ParseStyle &&
        N.styleParser->CountPaintFields && N.styleParser->GetNthPaintField &&
        N.styleParser->DisposeParser) {
        AIStyleParser parser = NULL;
        if (N.styleParser->NewParser(&parser) == 0 && parser) {
            if (N.styleParser->ParseStyle(parser, style) == 0 &&
                (!N.styleParser->IsStyleParseable || N.styleParser->IsStyleParseable(parser))) {
                int hit = 0;
                int32_t cnt = N.styleParser->CountPaintFields(parser);
                for (int32_t i = 0; i < cnt && !hit; i++) {
                    AIParserPaintField pf = NULL;
                    if (N.styleParser->GetNthPaintField(parser, i, &pf) != 0 || !pf) continue;
                    if (!PaintFieldIsVisible(pf)) continue;
                    AIArtStylePaintDataBuf pd;
                    memset(&pd, 0, sizeof(pd));
                    if (matchFill && N.styleParser->IsFill && N.styleParser->GetFill && N.styleParser->IsFill(pf)) {
                        AIFillStyle fs;
                        memset(&fs, 0, sizeof(fs));
                        if (N.styleParser->GetFill(pf, &fs, &pd) == 0 && MatchColorSpot(&fs.color, ctx)) {
                            hit = 1;
                        }
                    } else if (matchStroke && N.styleParser->IsStroke && N.styleParser->GetStroke && N.styleParser->IsStroke(pf)) {
                        AIStrokeStyle ss;
                        memset(&ss, 0, sizeof(ss));
                        if (N.styleParser->GetStroke(pf, &ss, &pd) == 0 && MatchColorSpot(&ss.color, ctx)) {
                            hit = 1;
                        }
                    }
                }
                N.styleParser->DisposeParser(parser);
                return hit;
            }
            N.styleParser->DisposeParser(parser);
        }
    }
    if (N.artStyle && N.artStyle->GetPaintAttributes) {
        AIPathStyle st;
        AIArtStylePaintDataBuf pd;
        memset(&st, 0, sizeof(st));
        memset(&pd, 0, sizeof(pd));
        if (N.artStyle->GetPaintAttributes(style, &st, &pd) == 0) {
            if (matchFill && st.fillPaint && MatchColorSpot(&st.fill.color, ctx)) return 1;
            if (matchStroke && st.strokePaint && MatchColorSpot(&st.stroke.color, ctx)) return 1;
        }
    }
    return -1;
}

static int MatchArtStylePaintFields(AIArtStyleHandle style, const SpotMatchCtx *ctx, int matchFill, int matchStroke)
{
    return MatchArtStylePaintFieldsEx(style, ctx, matchFill, matchStroke) == 1 ? 1 : 0;
}

static int MatchArtOwnStyleEx(AIArtHandle art, const SpotMatchCtx *ctx, int matchFill, int matchStroke)
{
    if (!N.artStyle || !N.artStyle->GetArtStyle) return -1;
    AIArtStyleHandle style = NULL;
    if (N.artStyle->GetArtStyle(art, &style) != 0 || !style) return -1;
    return MatchArtStylePaintFieldsEx(style, ctx, matchFill, matchStroke);
}

static int MatchArtOwnStyle(AIArtHandle art, const SpotMatchCtx *ctx, int matchFill, int matchStroke)
{
    return MatchArtOwnStyleEx(art, ctx, matchFill, matchStroke) == 1 ? 1 : 0;
}

static AIArtHandle GetTopmostCompoundAncestor(AIArtHandle art)
{
    AIArtHandle topCompound = NULL;
    AIArtHandle cur = art;
    while (cur) {
        short t = 0;
        if (N.art->GetArtType(cur, &t) == 0 && t == kCompoundPathArt) {
            topCompound = cur;
        }
        AIArtHandle par = NULL;
        if (N.art->GetArtParent(cur, &par) != 0 || !par || par == cur) break;
        cur = par;
    }
    return topCompound ? topCompound : art;
}

/* 递归选中对象及其子路径: Illustrator 中复合路径/编组需将内部子路径一并标为 kArtSelected 才能在画布和选区中完整生效 */
static void SelectArtRecursive(AIArtHandle art)
{
    if (!art) return;
    int32_t attr = 0;
    if (N.art->GetArtUserAttr(art, kArtHidden | kArtLocked, &attr) == 0 && (attr & (kArtHidden | kArtLocked))) {
        return;
    }
    short type = 0;
    if (N.art->GetArtType(art, &type) != 0) return;
    if (type == kCompoundPathArt || type == kGroupArt) {
        AIArtHandle ch = NULL;
        if (N.art->GetArtFirstChild(art, &ch) == 0) {
            while (ch) {
                SelectArtRecursive(ch);
                AIArtHandle nx = NULL;
                if (N.art->GetArtSibling(ch, &nx) != 0) break;
                ch = nx;
            }
        }
    }
    N.art->SetArtUserAttr(art, kArtSelected, kArtSelected);
}

/* 递归检查复合路径下所有子路径(兼容复合路径内嵌套编组的结构) */
static int MatchCompoundChildren(AIArtHandle container, const SpotMatchCtx *ctx, int matchFill, int matchStroke)
{
    AIArtHandle ch = NULL;
    if (N.art->GetArtFirstChild(container, &ch) != 0) return 0;
    while (ch) {
        if (IsArtVisibleAndUnlocked(ch)) {
            short t = 0;
            if (N.art->GetArtType(ch, &t) == 0) {
                if (t == kPathArt) {
                    if (MatchPathStyleDirect(ch, ctx, matchFill, matchStroke)) return 1;
                    int own = MatchArtOwnStyleEx(ch, ctx, matchFill, matchStroke);
                    if (own == 1) return 1;
                    if (own < 0 && MatchArtByColors(ch, ctx, matchFill, matchStroke)) return 1;
                } else if (t == kGroupArt || t == kCompoundPathArt) {
                    if (MatchArtOwnStyle(ch, ctx, matchFill, matchStroke)) return 1;
                    if (MatchCompoundChildren(ch, ctx, matchFill, matchStroke)) return 1;
                }
            }
        }
        AIArtHandle nx = NULL;
        if (N.art->GetArtSibling(ch, &nx) != 0) break;
        ch = nx;
    }
    return 0;
}

static void HandleSpotSelectRun(const char *reqJson, StrBuf *out)
{
    AIDocumentHandle docH = NULL;
    if (N.doc->GetDocument(&docH) != 0 || !docH) {
        SbAppend(out, "{\"ok\":false,\"error\":\"请先打开文档。\"}");
        return;
    }

    char spotName[256] = {0};
    char mode[16]      = "eq";
    JsonGetStr(reqJson, "spot", spotName, sizeof(spotName));
    JsonGetStr(reqJson, "mode", mode, sizeof(mode));
    double targetPct   = JsonGetNum(reqJson, "percent", 100.0);
    double tol         = JsonGetNum(reqJson, "tolerance", 0.5);
    int matchFill      = JsonGetBool(reqJson, "matchFill", 1);
    int matchStroke    = JsonGetBool(reqJson, "matchStroke", 1);

    if (!spotName[0]) {
        SbAppend(out, "{\"ok\":false,\"error\":\"请选择目标专色。\"}");
        return;
    }
    if (!matchFill && !matchStroke) {
        SbAppend(out, "{\"ok\":false,\"error\":\"请至少勾选「填充」或「描边」。\"}");
        return;
    }
    if (targetPct < 0.0 || targetPct > 100.0) {
        SbAppend(out, "{\"ok\":false,\"error\":\"专色百分比必须在 0 到 100 之间。\"}");
        return;
    }
    if (tol < 0.0) tol = 0.0;

    UStr uSpot = {0};
    AICustomColorHandle targetCC = NULL;
    if (!Utf8ToUStr(spotName, &uSpot) || N.cc->GetCustomColorByName(&uSpot, &targetCC) != 0 || !targetCC) {
        if (uSpot.fImpl) N.ustr->Destroy(&uSpot);
        SbAppend(out, "{\"ok\":false,\"error\":\"当前文档中找不到该专色，请刷新专色列表。\"}");
        return;
    }
    N.ustr->Destroy(&uSpot);

    AIMatchingArtSpec spec;
    spec.type = kAnyArt;
    spec.whichAttr = 0;
    spec.attr = 0;

    AIArtHandle **all = NULL;
    int32_t allCount = 0;
    if (N.match->GetMatchingArt(&spec, 1, &all, &allCount) != 0) {
        SbAppend(out, "{\"ok\":false,\"error\":\"无法遍历文档对象。\"}");
        return;
    }

    SpotMatchCtx baseCtx;
    baseCtx.targetCC  = targetCC;
    baseCtx.spotName  = spotName;
    baseCtx.targetPct = targetPct;
    baseCtx.mode      = mode;
    baseCtx.tol       = tol;
    baseCtx.matched   = 0;

    ArtVec picked = {0};
    if (all && allCount > 0) {
        for (int32_t i = 0; i < allCount; i++) {
            AIArtHandle art = (*all)[i];
            if (!art || !IsArtVisibleAndUnlocked(art)) continue;

            short type = 0;
            if (N.art->GetArtType(art, &type) != 0) continue;

            AIArtHandle topTarget = GetTopmostCompoundAncestor(art);
            if (ArtVecContains(&picked, topTarget)) continue;

            if (type == kPathArt) {
                AIBoolean isGuide = 0;
                N.path->GetPathGuide(art, &isGuide);
                if (isGuide) continue;
            }

            /* 编组仅在自身外观面板(含多填充/多描边/ActiveStyle)命中目标专色时才选中, 绝不因普通子对象误选整组 */
            if (type == kGroupArt) {
                if (topTarget != art) {
                    /* 复合路径内嵌套编组: 若自身外观命中则选中外层复合路径 */
                    if (MatchArtOwnStyle(art, &baseCtx, matchFill, matchStroke)) {
                        ArtVecPushUnique(&picked, topTarget);
                    }
                    continue;
                }
                AIArtHandle par = NULL;
                if (N.art->GetArtParent(art, &par) != 0 || !par || par == art) continue; /* 跳过图层根组 */
                if (MatchArtOwnStyle(art, &baseCtx, matchFill, matchStroke)) {
                    ArtVecPushUnique(&picked, art);
                }
                continue;
            }

            int hit = 0;
            if (type == kPathArt) {
                /* 优先走支持可见性的 styleParser 与 GetPathStyleEx；仅当样式不可解析时才回退 AdjustObjectAIColors */
                hit = MatchPathStyleDirect(art, &baseCtx, matchFill, matchStroke);
                if (!hit) {
                    int own = MatchArtOwnStyleEx(art, &baseCtx, matchFill, matchStroke);
                    if (own == 1) hit = 1;
                    else if (own < 0) hit = MatchArtByColors(art, &baseCtx, matchFill, matchStroke);
                }
            } else if (type == kCompoundPathArt) {
                int own = MatchArtOwnStyleEx(art, &baseCtx, matchFill, matchStroke);
                hit = (own == 1);
                if (!hit) hit = MatchPathStyleDirect(art, &baseCtx, matchFill, matchStroke);
                if (!hit) hit = MatchCompoundChildren(art, &baseCtx, matchFill, matchStroke);
                if (!hit && own < 0) hit = MatchArtByColors(art, &baseCtx, matchFill, matchStroke);
            } else if (type == kRasterArt) {
                hit = MatchPathStyleDirect(art, &baseCtx, matchFill, matchStroke);
                if (!hit) {
                    int own = MatchArtOwnStyleEx(art, &baseCtx, matchFill, matchStroke);
                    if (own == 1) hit = 1;
                    else if (own < 0) hit = MatchArtByColors(art, &baseCtx, matchFill, matchStroke);
                }
                if (!hit && matchFill) {
                    hit = MatchRasterSpotChannels(art, &baseCtx);
                }
            } else if (type == kTextFrameArt || type == kMeshArt || type == kPluginArt ||
                       type == kSymbolArt || type == kPlacedArt || type >= 14) {
                hit = MatchArtOwnStyle(art, &baseCtx, matchFill, matchStroke);
                if (!hit) hit = MatchArtByColors(art, &baseCtx, matchFill, matchStroke);
            }

            if (hit) {
                ArtVecPushUnique(&picked, topTarget);
            }
        }
    }
    if (all) N.mem->MdMemoryDisposeHandle((AIMdMemoryHandle)all);

    N.match->DeselectAll();
    for (int i = 0; i < picked.count; i++) {
        SelectArtRecursive(picked.items[i]);
    }
    N.doc->RedrawDocument();

    SbAppend(out, "{\"ok\":true,\"data\":{");
    SbAppendFmt(out, "\"matched\":%d,\"percent\":%.2f,\"mode\":", picked.count, targetPct);
    SbAppendJsonStr(out, mode);
    SbAppend(out, ",\"spot\":");
    SbAppendJsonStr(out, spotName);
    SbAppend(out, "}}");

    ArtVecFree(&picked);
}

/* ---------------- 命令 5 & 6: 批量蒙版 (按刀线覆盖范围原位建立剪切蒙版) ---------------- */

static int ArtStyleHasVisibleFill(AIArtStyleHandle style)
{
    if (!style) return 0;
    if (N.styleParser && N.styleParser->NewParser && N.styleParser->ParseStyle &&
        N.styleParser->CountPaintFields && N.styleParser->GetNthPaintField &&
        N.styleParser->DisposeParser) {
        AIStyleParser parser = NULL;
        if (N.styleParser->NewParser(&parser) == 0 && parser) {
            int hasFill = 0;
            if (N.styleParser->ParseStyle(parser, style) == 0 &&
                (!N.styleParser->IsStyleParseable || N.styleParser->IsStyleParseable(parser))) {
                int32_t cnt = N.styleParser->CountPaintFields(parser);
                for (int32_t i = 0; i < cnt && !hasFill; i++) {
                    AIParserPaintField pf = NULL;
                    if (N.styleParser->GetNthPaintField(parser, i, &pf) != 0 || !pf) continue;
                    if (!PaintFieldIsVisible(pf)) continue;
                    if (N.styleParser->IsFill && N.styleParser->GetFill && N.styleParser->IsFill(pf)) {
                        AIFillStyle fs;
                        AIArtStylePaintDataBuf pd;
                        memset(&fs, 0, sizeof(fs));
                        memset(&pd, 0, sizeof(pd));
                        if (N.styleParser->GetFill(pf, &fs, &pd) == 0 && fs.color.kind != kNoneColor) {
                            hasFill = 1;
                        }
                    }
                }
            }
            N.styleParser->DisposeParser(parser);
            return hasFill;
        }
    }
    if (N.artStyle && N.artStyle->GetPaintAttributes) {
        AIPathStyle st;
        AIArtStylePaintDataBuf pd;
        memset(&st, 0, sizeof(st));
        memset(&pd, 0, sizeof(pd));
        if (N.artStyle->GetPaintAttributes(style, &st, &pd) == 0) {
            if (st.fillPaint && st.fill.color.kind != kNoneColor) return 1;
        }
    }
    return 0;
}

static int PathOrCompoundHasFill(AIArtHandle art)
{
    if (!art) return 0;
    if (N.artStyle && N.artStyle->GetArtStyle) {
        AIArtStyleHandle own = NULL;
        if (N.artStyle->GetArtStyle(art, &own) == 0 && own && ArtStyleHasVisibleFill(own)) return 1;
    }
    short type = 0;
    if (N.art->GetArtType(art, &type) != 0) return 0;
    if (type == kPathArt) {
        AIPathStyle st;
        AIBoolean hasAdv = 0;
        memset(&st, 0, sizeof(st));
        if (N.style->GetPathStyle(art, &st, &hasAdv) == 0 && st.fillPaint && st.fill.color.kind != kNoneColor) {
            return 1;
        }
        return 0;
    }
    if (type == kCompoundPathArt || type == kGroupArt) {
        AIArtHandle ch = NULL;
        if (N.art->GetArtFirstChild(art, &ch) == 0) {
            while (ch) {
                if (PathOrCompoundHasFill(ch)) return 1;
                AIArtHandle nx = NULL;
                if (N.art->GetArtSibling(ch, &nx) != 0) break;
                ch = nx;
            }
        }
    }
    return 0;
}

static int CompoundHasClosedPath(AIArtHandle art)
{
    AIArtHandle ch = NULL;
    if (N.art->GetArtFirstChild(art, &ch) != 0) return 0;
    while (ch) {
        short t = 0;
        if (N.art->GetArtType(ch, &t) == 0) {
            if (t == kPathArt) {
                AIBoolean closed = 0, isGuide = 0;
                N.path->GetPathGuide(ch, &isGuide);
                N.path->GetPathClosed(ch, &closed);
                if (!isGuide && closed) return 1;
            } else if (t == kGroupArt || t == kCompoundPathArt) {
                if (CompoundHasClosedPath(ch)) return 1;
            }
        }
        AIArtHandle nx = NULL;
        if (N.art->GetArtSibling(ch, &nx) != 0) break;
        ch = nx;
    }
    return 0;
}

static int GetArtEffectiveBounds(AIArtHandle art, AIRealRect *out);

static int GetArtVisualBounds(AIArtHandle art, AIRealRect *out)
{
    memset(out, 0, sizeof(*out));
    if (!art) return 0;
    if (N.art->GetArtTransformBounds(art, NULL,
            kVisibleBounds | kNoStrokeBounds | kExcludeGuideBounds | kExcludeHiddenObjectBounds, out) == 0) {
        return 1;
    }
    return (N.art->GetArtBounds(art, out) == 0);
}

/* 递归平移对象及其渐变、图案、不透明度蒙版(AITransformArtSuite::TransformArt 不深层遍历编组与复合路径) */
static AIErr TranslateArtRecursive(AIArtHandle art, AIRealMatrix *mat, int inCompound)
{
    if (!art || !mat || !N.xform || !N.xform->TransformArt) return -1;
    short type = 0;
    AIErr err = N.art->GetArtType(art, &type);
    if (err) return err;

    if (type == kGroupArt || type == kCompoundPathArt) {
        int childInCompound = (type == kCompoundPathArt) ? 1 : inCompound;
        AIArtHandle ch = NULL;
        AIErr firstErr = N.art->GetArtFirstChild(art, &ch);
        while (ch) {
            AIArtHandle nx = NULL;
            err = N.art->GetArtSibling(ch, &nx);
            if (err && !firstErr) firstErr = err;
            err = TranslateArtRecursive(ch, mat, childInCompound);
            if (err && !firstErr) firstErr = err;
            ch = nx;
        }
        if (N.artStyle && N.artStyle->TransformObjectArtStyle) {
            err = N.artStyle->TransformObjectArtStyle(art, mat, 1.0,
                kTransformObjects | kTransformFillGradients | kTransformFillPatterns |
                kTransformStrokePatterns | kTransformStrokeGradients);
            if (err && !firstErr) firstErr = err;
        }
        err = N.xform->TransformArt(art, mat, 1.0, kTransformLinkedMasks);
        if (err && !firstErr) firstErr = err;
        err = N.art->SetArtBounds(art);
        return firstErr ? firstErr : err;
    }

    int canStyleAtParent = (inCompound && N.artStyle && N.artStyle->TransformObjectArtStyle);
    int32_t flags = canStyleAtParent
        ? (kTransformObjects | kScaleLines | kTransformNotifyPluginGroups)
        : (kTransformObjects | kTransformFillGradients | kTransformFillPatterns |
           kTransformStrokePatterns | kTransformStrokeGradients | kScaleLines |
           kTransformLinkedMasks | kTransformNotifyPluginGroups);
    return N.xform->TransformArt(art, mat, 1.0, flags);
}

static int IsClosedDieCutGeometry(AIArtHandle art, int requireNoFill)
{
    int32_t attr = 0;
    if (N.art->GetArtUserAttr(art, kArtIsClipMask, &attr) == 0 && (attr & kArtIsClipMask)) return 0;

    short type = 0;
    if (N.art->GetArtType(art, &type) != 0) return 0;
    if (type == kPathArt) {
        AIBoolean isGuide = 0, closed = 0;
        N.path->GetPathGuide(art, &isGuide);
        N.path->GetPathClosed(art, &closed);
        if (isGuide || !closed) return 0;
    } else if (type == kCompoundPathArt) {
        if (!CompoundHasClosedPath(art)) return 0;
    } else {
        return 0;
    }

    AIRealRect rb;
    if (!GetArtVisualBounds(art, &rb)) return 0;
    if ((rb.right - rb.left) <= 0.5 || (rb.top - rb.bottom) <= 0.5) return 0;

    if (requireNoFill && PathOrCompoundHasFill(art)) return 0;
    return 1;
}

static int IsClosedDieCutShape(AIArtHandle art, int requireNoFill)
{
    return art && IsArtVisibleAndUnlocked(art) && IsClosedDieCutGeometry(art, requireNoFill);
}

/* 判断编组是否为纯刀线编组(非剪切组, 至少含 1 条刀线且所有非参考线叶子均为闭合刀线) */
static int IsPureDieCutGroupRec(AIArtHandle grp, int requireNoFill, int *foundCount)
{
    if (!grp || !IsArtVisibleAndUnlocked(grp)) return 0;
    short type = 0;
    if (N.art->GetArtType(grp, &type) != 0 || type != kGroupArt) return 0;
    AIBoolean clipped = 0;
    if (N.group->GetGroupClipped(grp, &clipped) == 0 && clipped) return 0;
    if (requireNoFill && N.artStyle && N.artStyle->GetArtStyle) {
        AIArtStyleHandle own = NULL;
        if (N.artStyle->GetArtStyle(grp, &own) == 0 && own && ArtStyleHasVisibleFill(own)) return 0;
    }
    AIArtHandle ch = NULL;
    if (N.art->GetArtFirstChild(grp, &ch) != 0 || !ch) return 0;
    while (ch) {
        short ct = 0;
        if (N.art->GetArtType(ch, &ct) == 0) {
            if (ct == kPathArt) {
                AIBoolean isGuide = 0, closed = 0;
                N.path->GetPathGuide(ch, &isGuide);
                N.path->GetPathClosed(ch, &closed);
                if (!isGuide) {
                    if (!closed) {
                        /* 刀线编组内混入开放折痕线不否决整组；带填充的开放对象仍拒绝 */
                        if (requireNoFill && PathOrCompoundHasFill(ch)) return 0;
                    } else {
                        if (!IsClosedDieCutShape(ch, requireNoFill)) return 0;
                        (*foundCount)++;
                    }
                }
            } else if (ct == kCompoundPathArt) {
                if (!IsClosedDieCutShape(ch, requireNoFill)) return 0;
                (*foundCount)++;
            } else if (ct == kGroupArt) {
                if (!IsPureDieCutGroupRec(ch, requireNoFill, foundCount)) return 0;
            } else {
                return 0;
            }
        }
        AIArtHandle nx = NULL;
        if (N.art->GetArtSibling(ch, &nx) != 0) break;
        ch = nx;
    }
    return (*foundCount) > 0;
}

static int IsPureDieCutGroup(AIArtHandle grp, int requireNoFill)
{
    int found = 0;
    return IsPureDieCutGroupRec(grp, requireNoFill, &found);
}

static void ExtractDieCutsFromContainer(AIArtHandle art, int requireNoFill, ArtVec *dieCuts, ArtVec *containers)
{
    if (!art) return;
    short type = 0;
    if (N.art->GetArtType(art, &type) != 0) return;
    if (type == kPathArt) {
        if (IsClosedDieCutShape(art, requireNoFill)) {
            ArtVecPushUnique(dieCuts, art);
        }
        return;
    }
    if (type == kCompoundPathArt) {
        ArtVec outer = {0};
        if (CollectCompoundOuterPaths(art, requireNoFill, 0, &outer) >= 2) {
            if (containers) ArtVecPushUnique(containers, art);
            for (int i = 0; i < outer.count; i++) ArtVecPushUnique(dieCuts, outer.items[i]);
            ArtVecFree(&outer);
            return;
        }
        ArtVecFree(&outer);
        if (IsClosedDieCutShape(art, requireNoFill)) {
            ArtVecPushUnique(dieCuts, art);
        }
        return;
    }
    if (type == kGroupArt) {
        AIArtHandle ch = NULL;
        if (N.art->GetArtFirstChild(art, &ch) == 0) {
            while (ch) {
                ExtractDieCutsFromContainer(ch, requireNoFill, dieCuts, containers);
                AIArtHandle nx = NULL;
                if (N.art->GetArtSibling(ch, &nx) != 0) break;
                ch = nx;
            }
        }
    }
}

static int IsDieCutCandidateArt(AIArtHandle h, int requireNoFill)
{
    if (!h || !IsArtVisibleAndUnlocked(h)) return 0;
    short t = 0;
    if (N.art->GetArtType(h, &t) != 0) return 0;
    if (t == kPathArt) {
        AIBoolean isGuide = 0;
        N.path->GetPathGuide(h, &isGuide);
        if (isGuide) return 0;
        return IsClosedDieCutShape(h, requireNoFill);
    }
    if (t == kCompoundPathArt) {
        if (IsClosedDieCutShape(h, requireNoFill)) return 1;
        ArtVec outer = {0};
        int multi = CollectCompoundOuterPaths(h, requireNoFill, 0, &outer) >= 2;
        ArtVecFree(&outer);
        return multi;
    }
    if (t == kGroupArt) {
        return IsPureDieCutGroup(h, requireNoFill);
    }
    return 0;
}

static int AddDieCutCandidateArt(AIArtHandle h, int requireNoFill, ArtVec *dieCuts, ArtVec *containers)
{
    if (!IsDieCutCandidateArt(h, requireNoFill)) return 0;
    short t = 0;
    if (N.art->GetArtType(h, &t) != 0) return 0;
    if (t == kCompoundPathArt) {
        ArtVec outer = {0};
        if (CollectCompoundOuterPaths(h, requireNoFill, 0, &outer) >= 2) {
            if (containers) ArtVecPushUnique(containers, h);
            for (int i = 0; i < outer.count; i++) ArtVecPushUnique(dieCuts, outer.items[i]);
            ArtVecFree(&outer);
            return 1;
        }
        ArtVecFree(&outer);
        ArtVecPushUnique(dieCuts, h);
        return 1;
    }
    if (t == kGroupArt) {
        if (containers) ArtVecPushUnique(containers, h);
        ExtractDieCutsFromContainer(h, requireNoFill, dieCuts, containers);
        return 1;
    }
    ArtVecPushUnique(dieCuts, h);
    return 1;
}

/* 按文档真实渲染堆叠顺序排序(从最顶层到最底层), 严格保持遮挡层级 */
static void SortArtsByPaintOrder(ArtVec *vec)
{
    if (!vec || vec->count <= 1 || !N.art->GetArtOrder) return;
    for (int i = 1; i < vec->count; i++) {
        AIArtHandle key = vec->items[i];
        int j = i - 1;
        while (j >= 0) {
            short ord = 0;
            if (N.art->GetArtOrder(key, vec->items[j], &ord) == 0 && ord == kFirstBeforeSecond) {
                vec->items[j + 1] = vec->items[j];
                j--;
            } else {
                break;
            }
        }
        vec->items[j + 1] = key;
    }
}

static int HasAncestorInVec(AIArtHandle art, const ArtVec *set)
{
    AIArtHandle cur = art;
    while (cur) {
        AIArtHandle par = NULL;
        if (N.art->GetArtParent(cur, &par) != 0 || !par || par == cur) break;
        if (ArtVecContains(set, par)) return 1;
        cur = par;
    }
    return 0;
}

static void CollectTopSelectedArts(ArtVec *out)
{
    AIArtHandle **matches = NULL;
    int32_t num = 0;

    AIMatchingArtSpec spec;
    spec.type = kAnyArt;
    spec.whichAttr = kArtSelectedTopLevelGroups;
    spec.attr = kArtSelectedTopLevelGroups;
    if (N.match->GetMatchingArt(&spec, 1, &matches, &num) == 0 && matches && num > 0) {
        for (int32_t i = 0; i < num; i++) {
            AIArtHandle h = (*matches)[i];
            if (!h || !IsArtVisibleAndUnlocked(h)) continue;
            AIArtHandle par = NULL;
            if (N.art->GetArtParent(h, &par) != 0 || !par || par == h) continue; /* 跳过图层根组 */
            short t = 0;
            if (N.art->GetArtType(h, &t) == 0 && t == kPathArt) {
                AIBoolean isGuide = 0;
                N.path->GetPathGuide(h, &isGuide);
                if (isGuide) continue;
            }
            ArtVecPushUnique(out, h);
        }
        N.mem->MdMemoryDisposeHandle((AIMdMemoryHandle)matches);
    } else {
        if (matches) N.mem->MdMemoryDisposeHandle((AIMdMemoryHandle)matches);
        matches = NULL;
        num = 0;
        if (N.match->GetSelectedArt(&matches, &num) == 0 && matches && num > 0) {
            ArtVec raw = {0};
            for (int32_t i = 0; i < num; i++) {
                AIArtHandle h = (*matches)[i];
                if (!h || !IsArtVisibleAndUnlocked(h)) continue;
                AIArtHandle par = NULL;
                if (N.art->GetArtParent(h, &par) != 0 || !par || par == h) continue;
                ArtVecPushUnique(&raw, h);
            }
            for (int i = 0; i < raw.count; i++) {
                AIArtHandle h = raw.items[i];
                if (HasAncestorInVec(h, &raw)) continue;
                short t = 0;
                if (N.art->GetArtType(h, &t) == 0 && t == kPathArt) {
                    AIBoolean isGuide = 0;
                    N.path->GetPathGuide(h, &isGuide);
                    if (isGuide) continue;
                }
                ArtVecPushUnique(out, h);
            }
            ArtVecFree(&raw);
        }
        if (matches) N.mem->MdMemoryDisposeHandle((AIMdMemoryHandle)matches);
    }

    SortArtsByPaintOrder(out);
}

static void PartitionDieCutsAndContents(const ArtVec *topSel, const char *detectMode,
                                        ArtVec *dieCuts, ArtVec *dieCutContainers, ArtVec *contents,
                                        const char **usedModeOut)
{
    int forceTop = (detectMode && strcmp(detectMode, "top") == 0);
    *usedModeOut = forceTop ? "top" : "nofill";

    if (!forceTop) {
        for (int i = 0; i < topSel->count; i++) {
            AIArtHandle h = topSel->items[i];
            if (!AddDieCutCandidateArt(h, 1, dieCuts, dieCutContainers)) {
                ArtVecPushUnique(contents, h);
            }
        }
        if (dieCuts->count > 0) return;
        /* 若未找到无填充刀线且至少选中 2 个对象, 自动兜底按图层/堆叠关系识别刀线 */
        ArtVecFree(dieCuts);
        ArtVecFree(dieCutContainers);
        ArtVecFree(contents);
    }

    if (topSel->count >= 2) {
        /* 跨图层: 优先取顶层对象所在层的全部闭合刀线/刀线组/复合路径刀模 */
        AILayerHandle layer0 = SplitArtLayer(topSel->items[0], NULL);
        int crossLayer = 0;
        if (layer0) {
            for (int i = 1; i < topSel->count; i++) {
                if (SplitArtLayer(topSel->items[i], NULL) != layer0) { crossLayer = 1; break; }
            }
        }
        if (crossLayer && layer0) {
            int layer0Cuts = 0;
            for (int i = 0; i < topSel->count; i++) {
                AIArtHandle h = topSel->items[i];
                if (SplitArtLayer(h, NULL) == layer0 && AddDieCutCandidateArt(h, 0, dieCuts, dieCutContainers)) {
                    layer0Cuts++;
                } else {
                    ArtVecPushUnique(contents, h);
                }
            }
            if (layer0Cuts > 0 && contents->count > 0) {
                *usedModeOut = "top";
                return;
            }
            /* 顶层所在层没有可识别刀线时, 尝试其余对象全部为刀线候选的图层 */
            AILayerHandle *layers = (AILayerHandle *)calloc((size_t)topSel->count, sizeof(*layers));
            AILayerHandle bestLayer = NULL;
            if (layers) {
                int layerN = 0;
                for (int i = 0; i < topSel->count; i++) {
                    AILayerHandle lh = SplitArtLayer(topSel->items[i], NULL);
                    if (!lh) continue;
                    int seen = 0;
                    for (int k = 0; k < layerN; k++) if (layers[k] == lh) { seen = 1; break; }
                    if (!seen) layers[layerN++] = lh;
                }
                for (int k = 0; k < layerN && !bestLayer; k++) {
                    AILayerHandle candLayer = layers[k];
                    if (candLayer == layer0) continue;
                    int total = 0, allCand = 1;
                    for (int i = 0; i < topSel->count; i++) {
                        if (SplitArtLayer(topSel->items[i], NULL) != candLayer) continue;
                        total++;
                        if (!IsDieCutCandidateArt(topSel->items[i], 0)) { allCand = 0; break; }
                    }
                    if (total > 0 && allCand) bestLayer = candLayer;
                }
                free(layers);
            }
            dieCuts->count = 0;
            dieCutContainers->count = 0;
            contents->count = 0;
            if (bestLayer) {
                for (int i = 0; i < topSel->count; i++) {
                    AIArtHandle h = topSel->items[i];
                    if (SplitArtLayer(h, NULL) == bestLayer) {
                        AddDieCutCandidateArt(h, 0, dieCuts, dieCutContainers);
                    } else {
                        ArtVecPushUnique(contents, h);
                    }
                }
                if (dieCuts->count > 0) {
                    *usedModeOut = "top";
                    return;
                }
            }
        }

        /* 同层多白框/多刀线: 按堆叠从顶到底收集互不相交的刀线候选,
           遇到非刀线或与前序刀线相交时停止, 后续全部归入内容(至少保留 1 个内容对象)。 */
        ArtVec scanCuts = {0}, scanContainers = {0}, scanContents = {0};
        int stop = 0;
        for (int i = 0; i < topSel->count; i++) {
            AIArtHandle h = topSel->items[i];
            if (!stop && i == topSel->count - 1 && scanContents.count == 0) {
                ArtVecPushUnique(&scanContents, h);
                stop = 1;
                continue;
            }
            if (stop) {
                ArtVecPushUnique(&scanContents, h);
                continue;
            }
            if (!IsDieCutCandidateArt(h, 0)) {
                ArtVecPushUnique(&scanContents, h);
                stop = 1;
                continue;
            }
            ArtVec candUnits = {0};
            if (!AddDieCutCandidateArt(h, 0, &candUnits, NULL) || candUnits.count == 0) {
                ArtVecFree(&candUnits);
                ArtVecPushUnique(&scanContents, h);
                stop = 1;
                continue;
            }
            int overlap = 0;
            for (int u = 0; u < candUnits.count && !overlap; u++) {
                AIRealRect ub;
                if (!GetArtVisualBounds(candUnits.items[u], &ub)) continue;
                for (int k = 0; k < scanCuts.count && !overlap; k++) {
                    AIRealRect kb;
                    if (!GetArtVisualBounds(scanCuts.items[k], &kb)) continue;
                    if (RectsIntersect(&ub, &kb)) overlap = 1;
                }
            }
            ArtVecFree(&candUnits);
            if (overlap) {
                ArtVecPushUnique(&scanContents, h);
                stop = 1;
                continue;
            }
            AddDieCutCandidateArt(h, 0, &scanCuts, &scanContainers);
        }
        if (scanCuts.count > 0 && scanContents.count > 0) {
            *usedModeOut = "top";
            for (int i = 0; i < scanCuts.count; i++) ArtVecPushUnique(dieCuts, scanCuts.items[i]);
            for (int i = 0; i < scanContainers.count; i++) ArtVecPushUnique(dieCutContainers, scanContainers.items[i]);
            for (int i = 0; i < scanContents.count; i++) ArtVecPushUnique(contents, scanContents.items[i]);
            ArtVecFree(&scanCuts);
            ArtVecFree(&scanContainers);
            ArtVecFree(&scanContents);
            return;
        }
        ArtVecFree(&scanCuts);
        ArtVecFree(&scanContainers);
        ArtVecFree(&scanContents);
    }

    /* 兜底无法区分时全部归入 contents 以便前端给出清晰提示 */
    for (int i = 0; i < topSel->count; i++) ArtVecPushUnique(contents, topSel->items[i]);
}

static AIRealRect ExpandRectByPt(const AIRealRect *r, double tolPt)
{
    AIRealRect out = *r;
    out.left   -= tolPt;
    out.right  += tolPt;
    out.top    += tolPt;
    out.bottom -= tolPt;
    if (out.left > out.right) {
        double mid = 0.5 * (r->left + r->right);
        out.left = out.right = mid;
    }
    if (out.bottom > out.top) {
        double mid = 0.5 * (r->bottom + r->top);
        out.bottom = out.top = mid;
    }
    return out;
}

static void ClearArtPaintForMask(AIArtHandle art, const AIPathStyle *emptyStyle)
{
    if (!art) return;
    if (N.artStyle && N.artStyle->SetArtStyle) {
        N.artStyle->SetArtStyle(art, NULL);
    }
    short type = 0;
    if (N.art->GetArtType(art, &type) != 0) return;
    if (type == kPathArt) {
        N.style->SetPathStyle(art, emptyStyle);
    } else if (type == kCompoundPathArt || type == kGroupArt) {
        AIArtHandle ch = NULL;
        if (N.art->GetArtFirstChild(art, &ch) == 0) {
            while (ch) {
                ClearArtPaintForMask(ch, emptyStyle);
                AIArtHandle nx = NULL;
                if (N.art->GetArtSibling(ch, &nx) != 0) break;
                ch = nx;
            }
        }
    }
}

/* 递归清理搬空后的原刀线容器(编组/复合路径), 非空容器保留不动 */
static void DisposeIfEmptyContainer(AIArtHandle container)
{
    if (!container) return;
    short type = 0;
    if (N.art->GetArtType(container, &type) != 0) return;
    if (type != kGroupArt && type != kCompoundPathArt) return;
    if (type == kGroupArt) {
        AIArtHandle ch = NULL;
        if (N.art->GetArtFirstChild(container, &ch) == 0) {
            while (ch) {
                AIArtHandle nx = NULL;
                N.art->GetArtSibling(ch, &nx);
                short ct = 0;
                if (N.art->GetArtType(ch, &ct) == 0 && (ct == kGroupArt || ct == kCompoundPathArt)) {
                    DisposeIfEmptyContainer(ch);
                }
                ch = nx;
            }
        }
    }
    AIArtHandle ch2 = NULL;
    if (N.art->GetArtFirstChild(container, &ch2) != 0 || !ch2) {
        N.art->DisposeArt(container);
    }
}

static void HandleBatchMaskInspect(const char *reqJson, StrBuf *out)
{
    AIDocumentHandle docH = NULL;
    if (N.doc->GetDocument(&docH) != 0 || !docH) {
        SbAppend(out, "{\"ok\":false,\"error\":\"请先打开文档。\"}");
        return;
    }

    char detectMode[32] = "auto";
    JsonGetStr(reqJson, "detectMode", detectMode, sizeof(detectMode));
    double tolMm = JsonGetNum(reqJson, "toleranceMm", 0.0);
    if (tolMm < -50.0) tolMm = -50.0;
    if (tolMm > 50.0)  tolMm = 50.0;
    double tolPt = tolMm * (72.0 / 25.4);

    ArtVec topSel = {0}, dieCuts = {0}, dieCutGroups = {0}, contents = {0};
    CollectTopSelectedArts(&topSel);
    const char *usedMode = "nofill";
    PartitionDieCutsAndContents(&topSel, detectMode, &dieCuts, &dieCutGroups, &contents, &usedMode);

    int matchedDieCuts = 0;
    int sharedContents = 0;
    if (dieCuts.count > 0 && contents.count > 0) {
        AIRealRect *cBoxes = (AIRealRect *)calloc((size_t)contents.count, sizeof(AIRealRect));
        int *cValid        = (int *)calloc((size_t)contents.count, sizeof(int));
        int *hitCount      = (int *)calloc((size_t)contents.count, sizeof(int));
        if (cBoxes && cValid && hitCount) {
            for (int j = 0; j < contents.count; j++) {
                cValid[j] = GetArtEffectiveBounds(contents.items[j], &cBoxes[j]);
            }
            for (int d = 0; d < dieCuts.count; d++) {
                AIRealRect dBox;
                if (!GetArtEffectiveBounds(dieCuts.items[d], &dBox)) continue;
                AIRealRect testBox = ExpandRectByPt(&dBox, tolPt);
                int hits = 0;
                for (int j = 0; j < contents.count; j++) {
                    if (!cValid[j]) continue;
                    if (RectsIntersect(&cBoxes[j], &testBox)) {
                        hitCount[j]++;
                        hits++;
                    }
                }
                if (hits > 0) matchedDieCuts++;
            }
            for (int j = 0; j < contents.count; j++) {
                if (hitCount[j] > 1) sharedContents++;
            }
        }
        free(cBoxes);
        free(cValid);
        free(hitCount);
    }

    SbAppend(out, "{\"ok\":true,\"data\":{");
    SbAppendFmt(out, "\"dieCutCount\":%d,\"contentCount\":%d,\"matchedDieCuts\":%d,\"sharedContents\":%d,\"usedMode\":",
        dieCuts.count, contents.count, matchedDieCuts, sharedContents);
    SbAppendJsonStr(out, usedMode);
    SbAppend(out, "}}");

    ArtVecFree(&topSel);
    ArtVecFree(&dieCuts);
    ArtVecFree(&dieCutGroups);
    ArtVecFree(&contents);
}

static void HandleBatchMaskRun(const char *reqJson, StrBuf *out)
{
    DWORD t0 = GetTickCount();
    AIDocumentHandle docH = NULL;
    if (N.doc->GetDocument(&docH) != 0 || !docH) {
        SbAppend(out, "{\"ok\":false,\"error\":\"请先打开文档。\"}");
        return;
    }

    char detectMode[32] = "auto";
    JsonGetStr(reqJson, "detectMode", detectMode, sizeof(detectMode));
    double tolMm    = JsonGetNum(reqJson, "toleranceMm", 0.0);
    int skipEmpty   = JsonGetBool(reqJson, "skipEmpty", 1);
    int centerAlign = JsonGetBool(reqJson, "centerAlign", 0);
    if (tolMm < -50.0) tolMm = -50.0;
    if (tolMm > 50.0)  tolMm = 50.0;
    double tolPt = tolMm * (72.0 / 25.4);

    ArtVec topSel = {0}, dieCuts = {0}, dieCutGroups = {0}, contents = {0};
    CollectTopSelectedArts(&topSel);
    const char *usedMode = "nofill";
    PartitionDieCutsAndContents(&topSel, detectMode, &dieCuts, &dieCutGroups, &contents, &usedMode);

    if (dieCuts.count == 0) {
        SbAppend(out, "{\"ok\":false,\"error\":\"未识别到闭合刀线，请同时选中刀线和要蒙版的对象。\"}");
        ArtVecFree(&topSel); ArtVecFree(&dieCuts); ArtVecFree(&dieCutGroups); ArtVecFree(&contents);
        return;
    }
    if (contents.count == 0) {
        SbAppend(out, "{\"ok\":false,\"error\":\"未找到需要被蒙版的内容对象，请同时选中刀线和内容对象。\"}");
        ArtVecFree(&topSel); ArtVecFree(&dieCuts); ArtVecFree(&dieCutGroups); ArtVecFree(&contents);
        return;
    }

    int D = dieCuts.count;
    int C = contents.count;
    AIRealRect *cBoxes = (AIRealRect *)calloc((size_t)C, sizeof(AIRealRect));
    int *cValid        = (int *)calloc((size_t)C, sizeof(int));
    int *hitCount      = (int *)calloc((size_t)C, sizeof(int));
    int *usedCount     = (int *)calloc((size_t)C, sizeof(int));
    unsigned char *mat = (unsigned char *)calloc((size_t)D * (size_t)C, 1);
    int *dieHits       = (int *)calloc((size_t)D, sizeof(int));
    if (!cBoxes || !cValid || !hitCount || !usedCount || !mat || !dieHits) {
        free(cBoxes); free(cValid); free(hitCount); free(usedCount); free(mat); free(dieHits);
        ArtVecFree(&topSel); ArtVecFree(&dieCuts); ArtVecFree(&dieCutGroups); ArtVecFree(&contents);
        SbAppend(out, "{\"ok\":false,\"error\":\"内存不足。\"}");
        return;
    }

    for (int j = 0; j < C; j++) {
        cValid[j] = GetArtEffectiveBounds(contents.items[j], &cBoxes[j]);
    }
    for (int d = 0; d < D; d++) {
        AIRealRect dBox;
        if (!GetArtEffectiveBounds(dieCuts.items[d], &dBox)) continue;
        AIRealRect testBox = ExpandRectByPt(&dBox, tolPt);
        for (int j = 0; j < C; j++) {
            if (!cValid[j]) continue;
            if (RectsIntersect(&cBoxes[j], &testBox)) {
                mat[(size_t)d * (size_t)C + (size_t)j] = 1;
                hitCount[j]++;
                dieHits[d]++;
            }
        }
    }

    /* 设置 Undo 文案, 支持一次 Ctrl+Z 完整撤销 */
    if (N.undo) {
        UStr uUndo = {0}, uRedo = {0};
        if (Utf8ToUStr("撤销批量蒙版", &uUndo) && Utf8ToUStr("重做批量蒙版", &uRedo)) {
            N.undo->SetUndoTextUS(&uUndo, &uRedo);
        }
        if (uUndo.fImpl) N.ustr->Destroy(&uUndo);
        if (uRedo.fImpl) N.ustr->Destroy(&uRedo);
    }

    AIPathStyle emptyStyle;
    memset(&emptyStyle, 0, sizeof(emptyStyle));
    emptyStyle.fillPaint = 0;
    emptyStyle.strokePaint = 0;
    emptyStyle.fill.color.kind = kNoneColor;
    emptyStyle.stroke.color.kind = kNoneColor;
    emptyStyle.resolution = 800.0;

    ArtVec createdGroups = {0};
    int created = 0, skipped = 0, duplicated = 0, maskedItems = 0, aligned = 0;
    AIErr lastErr = 0;

    for (int d = 0; d < D; d++) {
        if (dieHits[d] == 0 && skipEmpty) {
            skipped++;
            continue;
        }

        AIArtHandle dieCut = dieCuts.items[d];
        /* 原位锚点: 优先建在首个命中内容对象的正上方, 保留在内容原图层与堆叠位; 空刀线则建在原刀线(复合路径需上浮至外层)上方 */
        AIArtHandle anchor = dieCut;
        for (int j = 0; j < C; j++) {
            if (mat[(size_t)d * (size_t)C + (size_t)j]) {
                anchor = contents.items[j];
                break;
            }
        }
        anchor = GetTopmostCompoundAncestor(anchor);

        AIArtHandle grp = NULL;
        lastErr = N.art->NewArt(kGroupArt, kPlaceAbove, anchor, &grp);
        if (lastErr != 0 || !grp) break;

        ArtVec placedItems = {0};
        /* 按原始堆叠顺序(从顶到底)依次放入剪切组底部, 100% 保持原图层前后关系 */
        for (int j = 0; j < C; j++) {
            if (!mat[(size_t)d * (size_t)C + (size_t)j]) continue;
            AIArtHandle obj = contents.items[j];
            usedCount[j]++;
            if (usedCount[j] < hitCount[j]) {
                AIArtHandle dup = NULL;
                if (N.art->DuplicateArt(obj, kPlaceInsideOnBottom, grp, &dup) == 0 && dup) {
                    duplicated++;
                    maskedItems++;
                    ArtVecPushUnique(&placedItems, dup);
                }
            } else {
                if (N.art->ReorderArt(obj, kPlaceInsideOnBottom, grp) == 0) {
                    maskedItems++;
                    ArtVecPushUnique(&placedItems, obj);
                }
            }
        }

        /* 若开启按刀线居中: 以组内下方对象联合边界中心为基准, 平移对齐到该刀线几何中心 */
        if (centerAlign && placedItems.count > 0 && N.xform && N.xform->TransformArt) {
            AIRealRect dBox, uBox;
            memset(&uBox, 0, sizeof(uBox));
            int uValid = 0;
            for (int k = 0; k < placedItems.count; k++) {
                AIRealRect b;
                if (!GetArtEffectiveBounds(placedItems.items[k], &b)) continue;
                if (!uValid) {
                    uBox = b;
                    uValid = 1;
                } else {
                    if (b.left   < uBox.left)   uBox.left   = b.left;
                    if (b.right  > uBox.right)  uBox.right  = b.right;
                    if (b.top    > uBox.top)    uBox.top    = b.top;
                    if (b.bottom < uBox.bottom) uBox.bottom = b.bottom;
                }
            }
            if (uValid && GetArtEffectiveBounds(dieCut, &dBox)) {
                double dx = 0.5 * (dBox.left + dBox.right) - 0.5 * (uBox.left + uBox.right);
                double dy = 0.5 * (dBox.top  + dBox.bottom) - 0.5 * (uBox.top  + uBox.bottom);
                if (fabs(dx) > 1e-4 || fabs(dy) > 1e-4) {
                    AIRealMatrix tr;
                    tr.a = 1.0; tr.b = 0.0;
                    tr.c = 0.0; tr.d = 1.0;
                    tr.tx = dx; tr.ty = dy;
                    for (int k = 0; k < placedItems.count; k++) {
                        TranslateArtRecursive(placedItems.items[k], &tr, 0);
                    }
                }
                aligned++;
            }
        }
        ArtVecFree(&placedItems);

        /* 直接用原刀线作为剪切蒙版路径(置于剪切组最顶层、清除填描、先设剪切组再设 kArtIsClipMask) */
        lastErr = N.art->ReorderArt(dieCut, kPlaceInsideOnTop, grp);
        if (lastErr == 0) {
            ClearArtPaintForMask(dieCut, &emptyStyle);
            lastErr = N.group->SetGroupClipped(grp, 1);
        }
        if (lastErr == 0) {
            lastErr = N.art->SetArtUserAttr(dieCut, kArtIsClipMask, kArtIsClipMask);
        }
        if (lastErr != 0) {
            N.group->SetGroupClipped(grp, 0);
            N.art->SetArtUserAttr(dieCut, kArtIsClipMask, 0);
            N.art->ReorderArt(dieCut, kPlaceAbove, grp);
            AIArtHandle ch = NULL;
            while (N.art->GetArtFirstChild(grp, &ch) == 0 && ch) {
                if (N.art->ReorderArt(ch, kPlaceAbove, grp) != 0) break;
            }
            N.art->DisposeArt(grp);
            break;
        }
        N.art->SetArtBounds(dieCut);
        N.art->SetArtBounds(grp);

        ArtVecPushUnique(&createdGroups, grp);
        created++;
    }

    /* 清理已搬空的原刀线编组/复合路径容器 */
    for (int g = 0; g < dieCutGroups.count; g++) {
        DisposeIfEmptyContainer(dieCutGroups.items[g]);
    }

    N.match->DeselectAll();
    for (int i = 0; i < createdGroups.count; i++) {
        SelectArtRecursive(createdGroups.items[i]);
    }
    N.doc->RedrawDocument();

    DWORD elapsed = GetTickCount() - t0;
    if (lastErr != 0 && created == 0) {
        SbAppendFmt(out, "{\"ok\":false,\"error\":\"批量蒙版失败（错误码 0x%08X）。\"}", (unsigned)lastErr);
    } else if (created == 0) {
        SbAppend(out, "{\"ok\":false,\"error\":\"没有刀线与内容对象存在重叠，未建立剪切蒙版。\"}");
    } else {
        SbAppend(out, "{\"ok\":true,\"data\":{");
        SbAppendFmt(out, "\"count\":%d,\"skipped\":%d,\"duplicated\":%d,\"maskedItems\":%d,\"aligned\":%d,\"dieCutCount\":%d,\"elapsedMs\":%lu,\"usedMode\":",
            created, skipped, duplicated, maskedItems, aligned, D, (unsigned long)elapsed);
        SbAppendJsonStr(out, usedMode);
        SbAppend(out, "}}");
    }

    free(cBoxes); free(cValid); free(hitCount); free(usedCount); free(mat); free(dieHits);
    ArtVecFree(&createdGroups);
    ArtVecFree(&topSel);
    ArtVecFree(&dieCuts);
    ArtVecFree(&dieCutGroups);
    ArtVecFree(&contents);
}

static int IsImposeGuide(AIArtHandle art);
static int GetArtEffectiveBounds(AIArtHandle art, AIRealRect *out);

typedef struct {
    int byBoard, allBoards, selectedOnly, keepLayers, combined;
    char shape[16];
    double marginPt;
    int hasWidth, hasHeight;
    double widthPt, heightPt;
} AutoMaskOptions;

typedef struct {
    AIArtHandle art;
    AILayerHandle layer;
    AIRealRect bounds;
    int bounded, uses;
} AutoMaskItem;

typedef struct {
    AIRealRect bounds;
    AILayerHandle layer;
    int *items;
    int count, capacity;
    AIArtHandle group;
} AutoMaskJob;

typedef struct {
    AutoMaskItem *items;
    AutoMaskJob *jobs;
    int jobCount, jobCapacity;
    int selectedCount, validCount, invalidBounds;
    int artboardCount, activeIndex, targetArtboards, matchedArtboards, matchedItems;
    AIRealRect activeBounds;
    int baseCount;
    int uniformWidth, uniformHeight, uniformDiameter;
    double baseWidthPt, baseHeightPt, baseDiameterPt;
    char activeName[1024];
    ArtVec layers;
} AutoMaskPlan;

static int ReadOptionalSizeMm(const char *req, const char *key, int *hasOut, double *ptOut)
{
    const char *p = JsonFindKey(req, key);
    *hasOut = 0;
    *ptOut = 0.0;
    if (!p || strncmp(p, "null", 4) == 0) return 1;
    char *end = NULL;
    double mm = strtod(p, &end);
    if (end == p || !isfinite(mm) || mm < 0.1 || mm > 50000.0) return 0;
    *hasOut = 1;
    *ptOut = mm * (72.0 / 25.4);
    return 1;
}

static const char *ReadAutoMaskOptions(const char *req, AutoMaskOptions *options)
{
    *options = (AutoMaskOptions){0};
    char mode[16], scope[16], target[16], group[16];
    if (!JsonGetStr(req, "mode", mode, sizeof(mode)) || !*mode) strcpy(mode, "object");
    JsonGetStr(req, "shape", options->shape, sizeof(options->shape));
    if (strcmp(options->shape, "circle") != 0 && strcmp(options->shape, "ellipse") != 0) strcpy(options->shape, "rect");
    if (!JsonGetStr(req, "artboardScope", scope, sizeof(scope)) || !*scope) strcpy(scope, "all");
    if (!JsonGetStr(req, "targetScope", target, sizeof(target)) || !*target) strcpy(target, "all");
    if (!JsonGetStr(req, "groupMode", group, sizeof(group)) || !*group) strcpy(group, "each");
    double margin = JsonGetNum(req, "marginMm", 0.0);
    if (!isfinite(margin) || margin < -500.0 || margin > 500.0)
        return "边距必须在 -500 到 500 mm 之间。";
    if (!ReadOptionalSizeMm(req, "widthMm", &options->hasWidth, &options->widthPt) ||
        !ReadOptionalSizeMm(req, "heightMm", &options->hasHeight, &options->heightPt))
        return "蒙版尺寸必须在 0.1 到 50000 mm 之间。";
    options->byBoard = strcmp(mode, "artboard") == 0;
    options->allBoards = strcmp(scope, "all") == 0;
    options->selectedOnly = strcmp(target, "selected") == 0;
    options->keepLayers = !options->selectedOnly && JsonGetBool(req, "keepLayers", 1);
    options->combined = strcmp(group, "combined") == 0;
    options->marginPt = margin * (72.0 / 25.4);
    return NULL;
}

static int ValidMaskBounds(const AIRealRect *r)
{
    double w = r->right - r->left, h = r->top - r->bottom;
    return isfinite(w) && isfinite(h) && w > 0.1 && h > 0.1;
}

static AIErr CreateShapeMaskPath(AIArtHandle grp, const AIRealRect *rect, const char *shape,
                                 const AIPathStyle *emptyStyle, AIArtHandle *outPath)
{
    if (!ValidMaskBounds(rect)) return -1;
    AIPathSegment segs[4] = {0};
    if (strcmp(shape, "circle") == 0 || strcmp(shape, "ellipse") == 0) {
        double rx = (rect->right - rect->left) * 0.5;
        double ry = (rect->top - rect->bottom) * 0.5;
        double cx = rect->left + rx, cy = rect->bottom + ry;
        if (strcmp(shape, "circle") == 0) rx = ry = fmin(rx, ry);
        const double k = 0.5522847498307936;
        double kx = rx * k, ky = ry * k;
        AIPathSegment smooth[4] = {
            {{cx, cy + ry}, {cx - kx, cy + ry}, {cx + kx, cy + ry}, 0},
            {{cx + rx, cy}, {cx + rx, cy + ky}, {cx + rx, cy - ky}, 0},
            {{cx, cy - ry}, {cx + kx, cy - ry}, {cx - kx, cy - ry}, 0},
            {{cx - rx, cy}, {cx - rx, cy - ky}, {cx - rx, cy + ky}, 0},
        };
        memcpy(segs, smooth, sizeof(segs));
    } else {
        double xs[] = {rect->left, rect->right, rect->right, rect->left};
        double ys[] = {rect->top, rect->top, rect->bottom, rect->bottom};
        for (int i = 0; i < 4; i++) {
            segs[i].p.h = segs[i].in.h = segs[i].out.h = xs[i];
            segs[i].p.v = segs[i].in.v = segs[i].out.v = ys[i];
            segs[i].corner = 1;
        }
    }
    AIErr err = N.art->NewArt(kPathArt, kPlaceInsideOnTop, grp, outPath);
    if (err || !*outPath) return err ? err : -1;
    if (!err) err = N.path->SetPathSegmentCount(*outPath, 4);
    if (!err) err = N.path->SetPathSegments(*outPath, 0, 4, segs);
    if (!err) err = N.path->SetPathClosed(*outPath, 1);
    if (!err) err = N.style->SetPathStyle(*outPath, emptyStyle);
    if (!err) err = N.group->SetGroupClipped(grp, 1);
    if (!err) err = N.art->SetArtUserAttr(*outPath, kArtIsClipMask, kArtIsClipMask);
    if (!err) err = N.art->SetArtBounds(*outPath);
    if (!err) err = N.art->SetArtBounds(grp);
    return err;
}

static int WalkEditableLayers(AILayerHandle layer, ArtVec *arts)
{
    while (layer) {
        AIBoolean visible = 0, editable = 0, isTemplate = 0;
        if (N.layer->GetLayerVisible(layer, &visible) != 0 ||
            N.layer->GetLayerEditable(layer, &editable) != 0 ||
            N.layer->GetLayerIsTemplate(layer, &isTemplate) != 0) return 0;
        if (visible && editable && !isTemplate) {
            AIArtHandle root = NULL, art = NULL;
            if (N.art->GetFirstArtOfLayer(layer, &root) != 0) return 0;
            if (root && N.art->GetArtFirstChild(root, &art) != 0) return 0;
            for (; art; ) {
                AILayerHandle parentLayer = NULL;
                if (N.art->GetLayerOfArt(art, &parentLayer) != 0) return 0;
                AIBoolean layerGroup = 0;
                if (N.art->IsArtLayerGroup(art, &layerGroup) != 0) return 0;
                if (parentLayer == layer && !layerGroup && IsArtVisibleAndUnlocked(art) && !IsImposeGuide(art) && !ArtVecContains(arts, art)) {
                    int previous = arts->count;
                    ArtVecPushUnique(arts, art);
                    if (arts->count == previous) return 0;
                }
                AIArtHandle next = NULL;
                if (N.art->GetArtSibling(art, &next) != 0) return 0;
                art = next;
            }
            AILayerHandle child = NULL;
            if (N.layer->GetLayerFirstChild(layer, &child) != 0 || !WalkEditableLayers(child, arts)) return 0;
        }
        AILayerHandle next = NULL;
        if (N.layer->GetNextLayer(layer, &next) != 0) return 0;
        layer = next;
    }
    return 1;
}

static void FreeAutoMaskPlan(AutoMaskPlan *plan)
{
    for (int i = 0; i < plan->jobCount; i++) free(plan->jobs[i].items);
    free(plan->jobs);
    free(plan->items);
    ArtVecFree(&plan->layers);
}

static int AddAutoMaskJob(AutoMaskPlan *plan, const AIRealRect *bounds, AILayerHandle layer)
{
    if (plan->jobCount == plan->jobCapacity) {
        int capacity = plan->jobCapacity ? plan->jobCapacity * 2 : 16;
        AutoMaskJob *jobs = (AutoMaskJob *)realloc(plan->jobs, (size_t)capacity * sizeof(*jobs));
        if (!jobs) return -1;
        plan->jobs = jobs;
        plan->jobCapacity = capacity;
    }
    int index = plan->jobCount++;
    AutoMaskJob *job = &plan->jobs[index];
    memset(job, 0, sizeof(*job));
    job->bounds = *bounds;
    job->layer = layer;
    return index;
}

static int AddAutoMaskItem(AutoMaskPlan *plan, int jobIndex, int itemIndex)
{
    if (jobIndex < 0) return 0;
    AutoMaskJob *job = &plan->jobs[jobIndex];
    if (job->count == job->capacity) {
        int capacity = job->capacity ? job->capacity * 2 : 8;
        int *items = (int *)realloc(job->items, (size_t)capacity * sizeof(*items));
        if (!items) return 0;
        job->items = items;
        job->capacity = capacity;
    }
    job->items[job->count++] = itemIndex;
    AutoMaskItem *item = &plan->items[itemIndex];
    item->uses++;
    plan->matchedItems++;
    ArtVecPushUnique(&plan->layers, item->layer);
    return 1;
}

static void RecordAutoMaskBaseSize(AutoMaskPlan *plan, const AIRealRect *src)
{
    if (!ValidMaskBounds(src)) return;
    double width = src->right - src->left, height = src->top - src->bottom;
    double diameter = fmin(width, height);
    const double epsPt = 0.05 * (72.0 / 25.4);
    if (plan->baseCount == 0) {
        plan->baseWidthPt = width;
        plan->baseHeightPt = height;
        plan->baseDiameterPt = diameter;
        plan->uniformWidth = plan->uniformHeight = plan->uniformDiameter = 1;
    } else {
        if (fabs(width - plan->baseWidthPt) > epsPt) plan->uniformWidth = 0;
        if (fabs(height - plan->baseHeightPt) > epsPt) plan->uniformHeight = 0;
        if (fabs(diameter - plan->baseDiameterPt) > epsPt) plan->uniformDiameter = 0;
    }
    plan->baseCount++;
}

static AIRealRect ApplyAutoMaskBounds(const AIRealRect *src, const AutoMaskOptions *options)
{
    AIRealRect bounds = ExpandRectByPt(src, options->marginPt);
    double cx = (src->left + src->right) * 0.5, cy = (src->bottom + src->top) * 0.5;
    if (options->hasWidth) {
        double half = options->widthPt * 0.5;
        bounds.left = cx - half;
        bounds.right = cx + half;
    }
    if (options->hasHeight) {
        double half = options->heightPt * 0.5;
        bounds.bottom = cy - half;
        bounds.top = cy + half;
    }
    return bounds;
}

static int PlanArtboardMask(AutoMaskPlan *plan, const AutoMaskOptions *options, AIRealRect bounds, int count)
{
    RecordAutoMaskBaseSize(plan, &bounds);
    bounds = ApplyAutoMaskBounds(&bounds, options);
    if (!ValidMaskBounds(&bounds)) {
        plan->invalidBounds++;
        return 1;
    }
    AIRealRect filterBounds = bounds;
    if (strcmp(options->shape, "circle") == 0) {
        double w = bounds.right - bounds.left, h = bounds.top - bounds.bottom;
        double side = fmin(w, h);
        double cx = (bounds.left + bounds.right) * 0.5, cy = (bounds.bottom + bounds.top) * 0.5;
        filterBounds.left = cx - side * 0.5;
        filterBounds.right = cx + side * 0.5;
        filterBounds.bottom = cy - side * 0.5;
        filterBounds.top = cy + side * 0.5;
    }
    plan->targetArtboards++;
    int start = plan->jobCount;
    for (int i = 0; i < count; i++) {
        AutoMaskItem *item = &plan->items[i];
        if (!item->bounded || !RectsIntersect(&item->bounds, &filterBounds)) continue;
        AILayerHandle layer = options->keepLayers ? item->layer : NULL;
        int job = start;
        while (job < plan->jobCount && plan->jobs[job].layer != layer) job++;
        if (job == plan->jobCount) job = AddAutoMaskJob(plan, &bounds, layer);
        if (!AddAutoMaskItem(plan, job, i)) return 0;
    }
    if (plan->jobCount > start) plan->matchedArtboards++;
    return 1;
}

static const char *PlanArtboardMasks(AutoMaskPlan *plan, const AutoMaskOptions *options, int count)
{
    if (!N.artboard) return "当前 Illustrator 版本不支持原生画板蒙版。";
    AIArtboardList list = {0};
    AIErr err = N.artboard->GetArtboardList(&list);
    if (!err) err = N.artboard->GetCount(&list, &plan->artboardCount);
    if (!err) err = N.artboard->GetActive(&list, &plan->activeIndex);
    if (!err && (plan->activeIndex < 0 || plan->activeIndex >= plan->artboardCount)) err = -1;
    int first = options->allBoards ? 0 : plan->activeIndex;
    int end = options->allBoards ? plan->artboardCount : first + 1;
    int haveMemory = 1;
    for (int i = first; !err && haveMemory && i < end; i++) {
        AIArtboardProps props = {0};
        AIRealRect bounds = {0};
        err = N.artboard->GetArtboardProperties(&list, i, &props);
        if (!err) err = N.artboard->GetPosition(&props, &bounds);
        if (!err && i == plan->activeIndex) {
            plan->activeBounds = bounds;
            UStr name = {0};
            if (Utf8ToUStr("", &name) && N.artboard->GetName(&props, &name) == 0) {
                UStrToUtf8(&name, plan->activeName, sizeof(plan->activeName));
            }
            if (name.fImpl) N.ustr->Destroy(&name);
        }
        if (props.fImpl) N.artboard->Dispose(&props);
        if (!err) haveMemory = PlanArtboardMask(plan, options, bounds, count);
    }
    if (list.fImpl) N.artboard->ReleaseArtboardList(&list);
    if (err) return "无法读取画板范围。";
    return haveMemory ? NULL : "内存不足。";
}

static int PlanObjectMasks(AutoMaskPlan *plan, const AutoMaskOptions *options, int count)
{
    AIRealRect combined = {0};
    int job = -1;
    if (options->combined) {
        int haveBounds = 0;
        for (int i = 0; i < count; i++) {
            AutoMaskItem *item = &plan->items[i];
            if (!item->bounded) continue;
            if (!haveBounds) combined = item->bounds;
            else {
                combined.left = fmin(combined.left, item->bounds.left);
                combined.top = fmax(combined.top, item->bounds.top);
                combined.right = fmax(combined.right, item->bounds.right);
                combined.bottom = fmin(combined.bottom, item->bounds.bottom);
            }
            haveBounds = 1;
        }
        if (haveBounds) RecordAutoMaskBaseSize(plan, &combined);
        combined = ApplyAutoMaskBounds(&combined, options);
        if (!haveBounds || !ValidMaskBounds(&combined)) {
            plan->invalidBounds = count;
            return 1;
        }
        job = AddAutoMaskJob(plan, &combined, NULL);
    }
    for (int i = 0; i < count; i++) {
        AutoMaskItem *item = &plan->items[i];
        if (!item->bounded) {
            plan->invalidBounds++;
            continue;
        }
        if (!options->combined) {
            RecordAutoMaskBaseSize(plan, &item->bounds);
            AIRealRect bounds = ApplyAutoMaskBounds(&item->bounds, options);
            if (!ValidMaskBounds(&bounds)) {
                plan->invalidBounds++;
                continue;
            }
            job = AddAutoMaskJob(plan, &bounds, item->layer);
        }
        if (!AddAutoMaskItem(plan, job, i)) return 0;
        plan->validCount++;
    }
    return 1;
}

static const char *BuildAutoMaskPlan(AutoMaskPlan *plan, const AutoMaskOptions *options)
{
    AIDocumentHandle doc = NULL;
    if (N.doc->GetDocument(&doc) != 0 || !doc) return "请先打开文档。";
    ArtVec selection = {0};
    CollectTopSelectedArts(&selection);
    plan->selectedCount = selection.count;
    ArtVec all = {0};
    ArtVec *arts = &selection;
    const char *error = NULL;
    if (options->byBoard && !options->selectedOnly) {
        arts = &all;
        AILayerHandle first = NULL;
        if (N.layer->GetFirstLayer(&first) != 0 || !WalkEditableLayers(first, arts)) {
            error = "无法读取可编辑图层中的对象。";
        }
        if (!error) SortArtsByPaintOrder(arts);
    }
    if (!error && arts->count) {
        plan->items = (AutoMaskItem *)calloc((size_t)arts->count, sizeof(*plan->items));
        if (!plan->items) error = "内存不足。";
    }
    if (!error) {
        for (int i = 0; i < arts->count; i++) {
            AutoMaskItem *item = &plan->items[i];
            item->art = arts->items[i];
            AIBoolean layerGroup = 0;
            int32_t attrs = 0;
            item->bounded = N.art->GetLayerOfArt(item->art, &item->layer) == 0 && item->layer &&
                N.art->IsArtLayerGroup(item->art, &layerGroup) == 0 && !layerGroup &&
                N.art->GetArtUserAttr(item->art, kArtIsClipMask | kArtPartOfCompound, &attrs) == 0 && !attrs &&
                (arts == &all || !HasAncestorInVec(item->art, arts)) && GetArtEffectiveBounds(item->art, &item->bounds);
        }
        if (options->byBoard) error = PlanArtboardMasks(plan, options, arts->count);
        else if (!PlanObjectMasks(plan, options, arts->count)) error = "内存不足。";
    }
    ArtVecFree(&selection);
    ArtVecFree(&all);
    return error;
}

static const char *PrepareAutoMask(const char *req, AutoMaskPlan *plan, AutoMaskOptions *options)
{
    const char *error = ReadAutoMaskOptions(req, options);
    if (error) return error;
    return BuildAutoMaskPlan(plan, options);
}

static void AppendAutoMaskError(StrBuf *out, const char *error)
{
    SbAppend(out, "{\"ok\":false,\"error\":");
    SbAppendJsonStr(out, error);
    SbAppend(out, "}");
}

static void HandleBatchMaskAutoInspect(const char *req, StrBuf *out)
{
    AutoMaskPlan plan = {0};
    AutoMaskOptions options;
    const char *error = PrepareAutoMask(req, &plan, &options);
    if (error) {
        AppendAutoMaskError(out, error);
        FreeAutoMaskPlan(&plan);
        return;
    }
    const double mmPerPt = 25.4 / 72.0;
    SbAppend(out, "{\"ok\":true,\"data\":{");
    if (options.byBoard) {
        SbAppendFmt(out, "\"artboardCount\":%d,\"activeIndex\":%d,\"activeName\":",
            plan.artboardCount, plan.activeIndex);
        SbAppendJsonStr(out, plan.activeName);
        SbAppendFmt(out, ",\"activeWidthMm\":%.2f,\"activeHeightMm\":%.2f,\"selectedCount\":%d,"
            "\"targetArtboards\":%d,\"matchedArtboards\":%d,\"matchedItems\":%d,\"layerCount\":%d,\"invalidBounds\":%d",
            (plan.activeBounds.right - plan.activeBounds.left) * mmPerPt,
            (plan.activeBounds.top - plan.activeBounds.bottom) * mmPerPt,
            plan.selectedCount, plan.targetArtboards, plan.matchedArtboards, plan.matchedItems,
            plan.layers.count, plan.invalidBounds);
    } else {
        SbAppendFmt(out, "\"selectedCount\":%d,\"validCount\":%d,\"invalidCount\":%d",
            plan.selectedCount, plan.validCount, plan.invalidBounds);
    }
    SbAppendFmt(out, ",\"baseCount\":%d,\"widthMm\":%.2f,\"heightMm\":%.2f,\"diameterMm\":%.2f,"
        "\"uniformWidth\":%s,\"uniformHeight\":%s,\"uniformDiameter\":%s}}",
        plan.baseCount, plan.baseWidthPt * mmPerPt, plan.baseHeightPt * mmPerPt,
        plan.baseDiameterPt * mmPerPt, plan.uniformWidth ? "true" : "false",
        plan.uniformHeight ? "true" : "false", plan.uniformDiameter ? "true" : "false");
    FreeAutoMaskPlan(&plan);
}

typedef struct {
    AIArtHandle art, parent, next;
    int moved;
} AutoMaskMove;

static AIErr ApplyAutoMaskJob(AutoMaskPlan *plan, AutoMaskJob *job, const char *shape,
                             const AIPathStyle *emptyStyle, int *duplicated, int *recoveryFailed)
{
    AutoMaskMove *moves = (AutoMaskMove *)calloc((size_t)job->count, sizeof(*moves));
    if (!moves) return -1;
    AIArtHandle group = NULL, path = NULL;
    AIArtHandle anchor = plan->items[job->items[0]].art;
    AIErr err = N.art->NewArt(kGroupArt, kPlaceAbove, anchor, &group);
    if (!err && !group) err = -1;
    int copies = 0;
    for (int i = 0; !err && i < job->count; i++) {
        AutoMaskItem *item = &plan->items[job->items[i]];
        AutoMaskMove *move = &moves[i];
        move->art = item->art;
        if (item->uses > 1) {
            AIArtHandle copy = NULL;
            err = N.art->DuplicateArt(item->art, kPlaceInsideOnBottom, group, &copy);
            if (!err && !copy) err = -1;
            if (!err) copies++;
        } else {
            err = N.art->GetArtParent(item->art, &move->parent);
            if (!err && !move->parent) err = -1;
            if (!err) err = N.art->GetArtSibling(item->art, &move->next);
            if (!err) {
                err = N.art->ReorderArt(item->art, kPlaceInsideOnBottom, group);
                move->moved = !err;
            }
        }
    }
    if (!err) err = CreateShapeMaskPath(group, &job->bounds, shape, emptyStyle, &path);
    if (!err) {
        for (int i = 0; i < job->count; i++) plan->items[job->items[i]].uses--;
        job->group = group;
        *duplicated += copies;
    } else if (group) {
        /* 先按相反顺序移回原件，确保删组时只会删除本次新建内容。 */
        for (int i = job->count - 1; i >= 0; i--) {
            AutoMaskMove *move = &moves[i];
            if (!move->moved) continue;
            AIErr restore = move->next ? N.art->ReorderArt(move->art, kPlaceAbove, move->next) :
                N.art->ReorderArt(move->art, kPlaceInsideOnBottom, move->parent);
            if (restore) *recoveryFailed = 1;
        }
        if (!*recoveryFailed && N.art->DisposeArt(group) != 0) *recoveryFailed = 1;
    }
    free(moves);
    return err;
}

static void HandleBatchMaskAutoRun(const char *req, StrBuf *out)
{
    DWORD start = GetTickCount();
    AutoMaskPlan plan = {0};
    AutoMaskOptions options;
    const char *error = PrepareAutoMask(req, &plan, &options);
    if (error || !plan.jobCount) {
        if (!error) {
            if (plan.invalidBounds) error = "边距调整后没有可用的蒙版范围，请检查边距和对象尺寸。";
            else if (options.byBoard) error = "所选画板范围内没有可蒙版的对象。";
            else error = "请先选中要蒙版的对象。";
        }
        AppendAutoMaskError(out, error);
        FreeAutoMaskPlan(&plan);
        return;
    }

    if (N.undo) {
        UStr undo = {0}, redo = {0};
        if (Utf8ToUStr("撤销自动蒙版", &undo) && Utf8ToUStr("重做自动蒙版", &redo)) {
            N.undo->SetUndoTextUS(&undo, &redo);
        }
        if (undo.fImpl) N.ustr->Destroy(&undo);
        if (redo.fImpl) N.ustr->Destroy(&redo);
    }
    AIPathStyle emptyStyle = {0};
    emptyStyle.fill.color.kind = kNoneColor;
    emptyStyle.stroke.color.kind = kNoneColor;
    emptyStyle.resolution = 800.0;
    int created = 0, duplicated = 0, maskedItems = 0, recoveryFailed = 0;
    AIErr err = 0;
    for (; created < plan.jobCount; created++) {
        AutoMaskJob *job = &plan.jobs[created];
        err = ApplyAutoMaskJob(&plan, job, options.shape, &emptyStyle, &duplicated, &recoveryFailed);
        if (err) break;
        maskedItems += job->count;
    }
    if (created) {
        N.match->DeselectAll();
        for (int i = 0; i < created; i++) SelectArtRecursive(plan.jobs[i].group);
    }
    N.doc->RedrawDocument();
    if (err) {
        SbAppendFmt(out, "{\"ok\":false,\"error\":\"自动蒙版在完成 %d 组后中止（错误码 0x%08X）。%s\"}",
            created, (unsigned)err, created || recoveryFailed ? "可用 Ctrl+Z 撤回本次改动。" : "");
    } else {
        int skipped = options.byBoard ? plan.targetArtboards - plan.matchedArtboards : plan.invalidBounds;
        SbAppendFmt(out, "{\"ok\":true,\"data\":{\"count\":%d,\"skipped\":%d,\"duplicated\":%d,\"maskedItems\":%d,"
            "\"artboardCount\":%d,\"invalidBounds\":%d,\"selectedCount\":%d,\"groupMode\":\"%s\",\"elapsedMs\":%lu,\"shape\":",
            created, skipped, duplicated, maskedItems, plan.matchedArtboards,
            plan.invalidBounds, plan.selectedCount, options.combined ? "combined" : "each", GetTickCount() - start);
        SbAppendJsonStr(out, options.shape);
        SbAppend(out, "}}");
    }
    FreeAutoMaskPlan(&plan);
}

/* ---------------- 自动拼版 ---------------- */

typedef struct {
    AILayerHandle handle;
    char id[48];
    char name[256];
    int depth;
    int visible;
    int editable;
    int isTemplate;
} ImposeLayerInfo;

typedef struct {
    ImposeLayerInfo *entries;
    int count;
    int capacity;
} ImposeLayers;

static ArtVec g_imposePickedDies;
static ArtVec g_imposePickedDieRoots;
static ArtVec g_imposePickedItems;
static ArtVec g_imposeResults;
static int g_imposeItemsManual;

static void ClearImposeObjectSources(void)
{
    ArtVecFree(&g_imposePickedDies);
    ArtVecFree(&g_imposePickedDieRoots);
    ArtVecFree(&g_imposePickedItems);
    g_imposeItemsManual = 0;
}

static void ClearImposePicked(void)
{
    ClearImposeObjectSources();
    ArtVecFree(&g_imposeResults);
}

typedef struct {
    AIArtHandle art;
    AILayerHandle layer;
    double cx, cy, width, height;
    double primary, secondary;
    int index;
} ImposeSlot;

static int IsImposeGuide(AIArtHandle art)
{
    short type = 0;
    AIBoolean guide = 0;
    return N.art->GetArtType(art, &type) == 0 && type == kPathArt &&
           N.path->GetPathGuide(art, &guide) == 0 && guide;
}

static int GetArtEffectiveBounds(AIArtHandle art, AIRealRect *out)
{
    short type = 0;
    if (N.art->GetArtType(art, &type) != 0) return 0;
    if (type != kGroupArt) return GetArtVisualBounds(art, out);

    AIBoolean clipped = 0;
    AIArtHandle child = NULL;
    if (N.group->GetGroupClipped(art, &clipped) != 0 ||
        N.art->GetArtFirstChild(art, &child) != 0) return 0;
    int found = 0;
    while (child) {
        int32_t mask = 0;
        int32_t hidden = 0;
        AIRealRect bounds;
        int haveBounds = 0;
        if (clipped) {
            haveBounds = N.art->GetArtUserAttr(child, kArtIsClipMask, &mask) == 0 &&
                         (mask & kArtIsClipMask) && GetArtVisualBounds(child, &bounds);
        } else if (N.art->GetArtUserAttr(child, kArtHidden, &hidden) == 0 &&
                   !(hidden & kArtHidden) && !IsImposeGuide(child)) {
            haveBounds = GetArtEffectiveBounds(child, &bounds);
        }
        if (haveBounds) {
            if (found) {
                out->left = fmin(out->left, bounds.left);
                out->top = fmax(out->top, bounds.top);
                out->right = fmax(out->right, bounds.right);
                out->bottom = fmin(out->bottom, bounds.bottom);
            } else {
                *out = bounds;
                found = 1;
            }
        }
        AIArtHandle next = NULL;
        if (N.art->GetArtSibling(child, &next) != 0) return 0;
        child = next;
    }
    return found || (clipped && GetArtVisualBounds(art, out));
}

static int ReadImposeSlot(AIArtHandle art, ImposeSlot *slot)
{
    AIRealRect bounds;
    if (!GetArtEffectiveBounds(art, &bounds)) return 0;
    slot->width = bounds.right - bounds.left;
    slot->height = bounds.top - bounds.bottom;
    if (!isfinite(slot->width) || !isfinite(slot->height) ||
        slot->width <= 0.5 || slot->height <= 0.5) return 0;
    slot->art = art;
    slot->cx = bounds.left + slot->width * 0.5;
    slot->cy = bounds.bottom + slot->height * 0.5;
    return N.art->GetLayerOfArt(art, &slot->layer) == 0 && slot->layer;
}

static int AddImposeLayer(ImposeLayers *layers, AIDocumentHandle doc, AILayerHandle layer,
                          int depth, const ImposeLayerInfo *parent)
{
    AIBoolean visible = 0, editable = 0, isTemplate = 0;
    if (N.layer->GetLayerVisible(layer, &visible) != 0 ||
        N.layer->GetLayerEditable(layer, &editable) != 0 ||
        N.layer->GetLayerIsTemplate(layer, &isTemplate) != 0) return 0;

    ImposeLayerInfo info = {0};
    info.handle = layer;
    info.depth = depth;
    info.visible = visible && (!parent || parent->visible);
    info.editable = editable && (!parent || parent->editable);
    info.isTemplate = isTemplate || (parent && parent->isTemplate);
    snprintf(info.id, sizeof(info.id), "%llx:%llx", (unsigned long long)(uintptr_t)doc,
             (unsigned long long)(uintptr_t)layer);
    GetLayerTitleUtf8(layer, info.name, sizeof(info.name));

    if (layers->count == layers->capacity) {
        if (layers->capacity > INT32_MAX / 2) return 0;
        int capacity = layers->capacity ? layers->capacity * 2 : 16;
        ImposeLayerInfo *entries = realloc(layers->entries, (size_t)capacity * sizeof(*entries));
        if (!entries) return 0;
        layers->entries = entries;
        layers->capacity = capacity;
    }
    layers->entries[layers->count++] = info;

    AILayerHandle child = NULL;
    if (N.layer->GetLayerFirstChild(layer, &child) != 0) return 0;
    while (child) {
        if (!AddImposeLayer(layers, doc, child, depth + 1, &info)) return 0;
        AILayerHandle next = NULL;
        if (N.layer->GetNextLayer(child, &next) != 0) return 0;
        child = next;
    }
    return 1;
}

static int CollectImposeLayers(AIDocumentHandle doc, ImposeLayers *layers)
{
    AILayerHandle layer = NULL;
    if (N.layer->GetFirstLayer(&layer) != 0) {
        int32_t count = 0;
        if (N.layer->CountLayers(&count) != 0) return 0;
        for (int32_t i = 0; i < count; i++) {
            if (N.layer->GetNthLayer(i, &layer) != 0 || !layer) return 0;
            int alreadyListed = 0;
            for (int j = 0; j < layers->count; j++) {
                if (layers->entries[j].handle == layer) { alreadyListed = 1; break; }
            }
            if (!alreadyListed && !AddImposeLayer(layers, doc, layer, 0, NULL)) return 0;
        }
        return 1;
    }
    while (layer) {
        if (!AddImposeLayer(layers, doc, layer, 0, NULL)) return 0;
        AILayerHandle next = NULL;
        if (N.layer->GetNextLayer(layer, &next) != 0) return 0;
        layer = next;
    }
    return 1;
}

static int FindImposeLayerById(const ImposeLayers *layers, const char *id)
{
    if (!*id) return -1;
    for (int i = 0; i < layers->count; i++) {
        if (strcmp(layers->entries[i].id, id) == 0) return i;
    }
    return -1;
}

static int IsImposeArtVisible(AIArtHandle art)
{
    while (art) {
        int32_t attr = 0;
        AIArtHandle parent = NULL;
        if (N.art->GetArtUserAttr(art, kArtHidden, &attr) == 0 && (attr & kArtHidden)) return 0;
        if (N.art->GetArtParent(art, &parent) != 0 || parent == art) break;
        art = parent;
    }
    return 1;
}

static int AppendImposeArt(ArtVec *out, AIArtHandle art)
{
    int previous = out->count;
    ArtVecPushUnique(out, art);
    return out->count > previous;
}

static int IsUsableImposeArt(const ImposeLayers *layers, AIArtHandle art, int forItems)
{
    ImposeSlot slot;
    AIBoolean isLayerGroup = 0;
    if (N.art->IsArtLayerGroup(art, &isLayerGroup) != 0 || isLayerGroup || IsImposeGuide(art) ||
        !IsImposeArtVisible(art) || (forItems && !IsArtVisibleAndUnlocked(art)) ||
        !ReadImposeSlot(art, &slot)) return 0;
    for (int i = 0; i < layers->count; i++) {
        const ImposeLayerInfo *layer = &layers->entries[i];
        if (layer->handle == slot.layer) return layer->visible && (!forItems || (layer->editable && !layer->isTemplate));
    }
    return 0;
}

static int MarkLivePickedSubtree(AIArtHandle art, const ArtVec *picked, unsigned char *seen, int *found)
{
    for (int i = 0; i < picked->count; i++) {
        if (!seen[i] && art == picked->items[i]) {
            seen[i] = 1;
            if (++*found == picked->count) return 1;
            break;
        }
    }
    short type = 0;
    if (N.art->GetArtType(art, &type) != 0) return 0;
    if (type != kGroupArt && type != kCompoundPathArt) return 1;
    AIArtHandle child = NULL;
    if (N.art->GetArtFirstChild(art, &child) != 0) return 0;
    while (child) {
        if (!MarkLivePickedSubtree(child, picked, seen, found)) return 0;
        if (*found == picked->count) return 1;
        AIArtHandle next = NULL;
        if (N.art->GetArtSibling(child, &next) != 0) return 0;
        child = next;
    }
    return 1;
}

static int PruneImposePicked(const ImposeLayers *layers, ArtVec *picked, int forItems, ArtVec *out)
{
    if (!picked->count) return 1;
    unsigned char *seen = calloc((size_t)picked->count, 1);
    if (!seen) return 0;
    int found = 0, ok = 1;
    for (int i = 0; ok && i < layers->count && found < picked->count; i++) {
        AIArtHandle root = NULL;
        ok = N.art->GetFirstArtOfLayer(layers->entries[i].handle, &root) == 0 &&
             (!root || MarkLivePickedSubtree(root, picked, seen, &found));
    }
    for (int i = 0; ok && i < picked->count; i++) {
        AIArtHandle art = picked->items[i];
        if (seen[i] && IsUsableImposeArt(layers, art, forItems)) ok = AppendImposeArt(out, art);
    }
    if (ok && out->count != picked->count) {
        /* 固定来源部分失效时，要求重新识别整组选区。 */
        ArtVecFree(picked);
        out->count = 0;
    }
    free(seen);
    return ok;
}

static int CollectImposeLayerArts(const ImposeLayerInfo *layer, int forItems, ArtVec *out)
{
    if (!layer->visible || (forItems && (!layer->editable || layer->isTemplate))) return 1;
    AIArtHandle root = NULL, art = NULL;
    if (N.art->GetFirstArtOfLayer(layer->handle, &root) != 0 ||
        (root && N.art->GetArtFirstChild(root, &art) != 0)) return 0;
    while (art) {
        AILayerHandle owner = NULL;
        AIBoolean layerGroup = 0;
        if (N.art->GetLayerOfArt(art, &owner) != 0 ||
            N.art->IsArtLayerGroup(art, &layerGroup) != 0) return 0;
        if (owner == layer->handle && !layerGroup && !IsImposeGuide(art)) {
            ImposeSlot slot;
            int usable = forItems ? IsArtVisibleAndUnlocked(art) && ReadImposeSlot(art, &slot) : IsImposeArtVisible(art);
            if (usable && !AppendImposeArt(out, art)) return 0;
        }
        AIArtHandle next = NULL;
        if (N.art->GetArtSibling(art, &next) != 0) return 0;
        art = next;
    }
    return 1;
}

static int IsUnclippedImposeGroup(AIArtHandle art)
{
    short type = 0;
    AIBoolean clipped = 0;
    return N.art->GetArtType(art, &type) == 0 && type == kGroupArt &&
           N.group->GetGroupClipped(art, &clipped) == 0 && !clipped;
}

/* 忽略 SDK 浮点舍入。贴边格位仍是两个独立格位。 */
static const double kImposeBoundsEpsilon = 0.01;

static int ImposeBoundsContain(const AIRealRect *outer, const AIRealRect *inner)
{
    return outer->left <= inner->left + kImposeBoundsEpsilon &&
           outer->right >= inner->right - kImposeBoundsEpsilon &&
           outer->bottom <= inner->bottom + kImposeBoundsEpsilon &&
           outer->top >= inner->top - kImposeBoundsEpsilon;
}

static int ImposeBoundsOverlap(const AIRealRect *a, const AIRealRect *b)
{
    return fmin(a->right, b->right) - fmax(a->left, b->left) > kImposeBoundsEpsilon &&
           fmin(a->top, b->top) - fmax(a->bottom, b->bottom) > kImposeBoundsEpsilon;
}

/* 同一格的成品框与出血框共用外框。无法分开的组保留其原始结构。 */
static int ReduceImposeDieSlots(AIArtHandle group, const ArtVec *details, ArtVec *out, int start)
{
    int count = out->count - start;
    if (count <= 1) {
        out->count = start;
        return AppendImposeArt(out, group);
    }
    AIRealRect *bounds = calloc((size_t)count, sizeof(*bounds));
    unsigned char *contained = calloc((size_t)count, 1);
    int ok = bounds && contained;
    for (int i = 0; ok && i < count; i++) ok = GetArtEffectiveBounds(out->items[start + i], &bounds[i]);
    for (int i = 0; ok && i < count; i++) {
        for (int j = 0; j < count; j++) {
            if (i != j && ImposeBoundsContain(&bounds[j], &bounds[i]) &&
                (j < i || !ImposeBoundsContain(&bounds[i], &bounds[j]))) {
                contained[i] = 1;
                break;
            }
        }
    }
    int canSplit = ok;
    for (int i = 0; canSplit && i < count; i++) {
        if (contained[i]) continue;
        for (int j = i + 1; j < count; j++) {
            if (!contained[j] && ImposeBoundsOverlap(&bounds[i], &bounds[j])) {
                canSplit = 0;
                break;
            }
        }
    }
    for (int i = 0; canSplit && i < details->count; i++) {
        AIRealRect detail;
        int insideSlot = 0;
        if (GetArtEffectiveBounds(details->items[i], &detail)) {
            for (int j = 0; j < count && !insideSlot; j++) {
                insideSlot = !contained[j] && ImposeBoundsContain(&bounds[j], &detail);
            }
        }
        canSplit = insideSlot;
    }
    int kept = start;
    if (canSplit) {
        for (int i = 0; i < count; i++) {
            if (!contained[i]) out->items[kept++] = out->items[start + i];
        }
    }
    free(bounds);
    free(contained);
    if (!ok) return 0;
    out->count = kept > start + 1 ? kept : start;
    return out->count > start || AppendImposeArt(out, group);
}

static int AppendImposeDieArt(AIArtHandle art, ArtVec *out)
{
    short type = 0;
    if (N.art->GetArtType(art, &type) == 0 && type == kCompoundPathArt) {
        ArtVec subs = {0};
        if (CollectCompoundOuterPaths(art, 0, 1, &subs) >= 2) {
            int start = out->count;
            for (int s = 0; s < subs.count; s++) {
                ImposeSlot subSlot;
                if (ReadImposeSlot(subs.items[s], &subSlot)) {
                    if (!AppendImposeArt(out, subs.items[s])) { ArtVecFree(&subs); return 0; }
                }
            }
            ArtVecFree(&subs);
            if (out->count > start) return 1;
            return AppendImposeArt(out, art);
        }
        ArtVecFree(&subs);
    }
    return AppendImposeArt(out, art);
}

static int CollectImposeDieGroup(AIArtHandle group, ArtVec *out)
{
    ArtVec details = {0};
    AIArtHandle child = NULL;
    int start = out->count;
    int ok = N.art->GetArtFirstChild(group, &child) == 0;
    while (ok && child) {
        if (IsImposeArtVisible(child) && !IsImposeGuide(child)) {
            int before = out->count;
            if (IsUnclippedImposeGroup(child)) ok = CollectImposeDieGroup(child, out);
            else if (IsClosedDieCutGeometry(child, 0)) ok = AppendImposeDieArt(child, out);
            if (ok && out->count == before) ok = AppendImposeArt(&details, child);
        }
        AIArtHandle next = NULL;
        if (ok) ok = N.art->GetArtSibling(child, &next) == 0;
        child = next;
    }
    if (ok && out->count > start) ok = ReduceImposeDieSlots(group, &details, out, start);
    ArtVecFree(&details);
    return ok;
}

static int CollectImposeDieCuts(const ArtVec *top, ArtVec *out)
{
    for (int i = 0; i < top->count; i++) {
        AIArtHandle art = top->items[i];
        int before = out->count;
        if (IsUnclippedImposeGroup(art) && !CollectImposeDieGroup(art, out)) return 0;
        if (out->count == before) {
            ImposeSlot slot;
            int handled = 0;
            short at = 0;
            if (N.art->GetArtType(art, &at) == 0 && at == kCompoundPathArt) {
                ArtVec subs = {0};
                if (CollectCompoundOuterPaths(art, 0, 1, &subs) >= 2) {
                    for (int s = 0; s < subs.count; s++) {
                        ImposeSlot subSlot;
                        if (ReadImposeSlot(subs.items[s], &subSlot)) {
                            if (!AppendImposeArt(out, subs.items[s])) { ArtVecFree(&subs); return 0; }
                            handled = 1;
                        }
                    }
                }
                ArtVecFree(&subs);
            }
            if (!handled && ReadImposeSlot(art, &slot) && !AppendImposeArt(out, art)) return 0;
        }
    }
    return 1;
}

static int CollectLayerDieCuts(const ImposeLayerInfo *layer, ArtVec *out)
{
    ArtVec top = {0};
    int ok = CollectImposeLayerArts(layer, 0, &top) && CollectImposeDieCuts(&top, out);
    ArtVecFree(&top);
    return ok;
}

static int CollectPickedDieCuts(const ImposeLayers *layers, const ArtVec *selection, ArtVec *roots, ArtVec *out)
{
    for (int i = 0; i < selection->count; i++) {
        AIArtHandle art = selection->items[i];
        if (!HasAncestorInVec(art, selection) && IsUsableImposeArt(layers, art, 0) &&
            !AppendImposeArt(roots, art)) return 0;
    }
    return CollectImposeDieCuts(roots, out);
}

static int LayerNameContains(const char *name, const char *const *words, int count)
{
    char lower[256];
    size_t i = 0;
    for (; name[i] && i < sizeof(lower) - 1; i++) {
        char c = name[i];
        lower[i] = c >= 'A' && c <= 'Z' ? (char)(c + ('a' - 'A')) : c;
    }
    lower[i] = '\0';
    for (int j = 0; j < count; j++) if (strstr(lower, words[j])) return 1;
    return 0;
}

static int PickDefaultImposeLayer(const ImposeLayers *layers, int excluded, int forItems)
{
    static const char *const dieWords[] = { "刀线", "刀版", "刀模", "套刀", "模切", "切线", "刀口", "格位", "卡位",
        "dieline", "die-line", "die_line", "diecut", "die-cut", "die_cut", "cutline", "die", "cut" };
    static const char *const itemWords[] = { "印刷", "四色", "彩印", "图稿", "图案", "画面", "内容", "卡牌", "拼版", "设计", "主图",
        "印面", "正面", "背面", "print", "cmyk", "4c", "artwork", "graphic", "card", "art", "content", "design", "item" };
    int best = -1, bestScore = -1;
    for (int i = 0; i < layers->count; i++) {
        if (i == excluded) continue;
        const ImposeLayerInfo *layer = &layers->entries[i];
        int score = 0;
        if (layer->visible && (!forItems || (layer->editable && !layer->isTemplate))) {
            ArtVec arts = {0};
            int ok = forItems ? CollectImposeLayerArts(layer, 1, &arts) : CollectLayerDieCuts(layer, &arts);
            int hasArt = ok && arts.count > 0;
            ArtVecFree(&arts);
            int looksDie = LayerNameContains(layer->name, dieWords, sizeof(dieWords) / sizeof(dieWords[0]));
            int looksItem = LayerNameContains(layer->name, itemWords, sizeof(itemWords) / sizeof(itemWords[0]));
            score = hasArt;
            if (forItems) {
                static const char *const markWords[] = { "标记", "色标", "套准", "registration", "marks" };
                int looksMark = LayerNameContains(layer->name, markWords, sizeof(markWords) / sizeof(markWords[0]));
                if (looksItem && !looksMark && hasArt) score = 5;
                else if (!looksDie && !looksMark && hasArt) score = 3;
                else if (looksItem && !looksMark) score = 2;
            } else {
                if (looksDie && hasArt) score = 5;
                else if (looksDie) score = 3;
                else if (!looksItem && hasArt) score = 2;
            }
        }
        if (score > bestScore) { best = i; bestScore = score; }
        if (score == 5) break;
    }
    return best;
}

static void PickDefaultImposeLayers(const ImposeLayers *layers, int *dieIdx, int *itemIdx)
{
    if (layers->count <= 1) {
        *dieIdx = *itemIdx = layers->count - 1;
        return;
    }
    if (*dieIdx < 0) *dieIdx = PickDefaultImposeLayer(layers, *itemIdx, 0);
    if (*itemIdx < 0) *itemIdx = PickDefaultImposeLayer(layers, *dieIdx, 1);
}

static int RemoveImposeOverlap(ArtVec *items, const ArtVec *dieCuts)
{
    int kept = 0;
    for (int i = 0; i < items->count; i++) {
        AIArtHandle art = items->items[i];
        if (ArtVecContains(dieCuts, art) || HasAncestorInVec(art, dieCuts)) continue;
        ArtVec source = { &art, 1, 1 };
        int wrapsDieCut = 0;
        for (int j = 0; j < dieCuts->count && !wrapsDieCut; j++) {
            wrapsDieCut = HasAncestorInVec(dieCuts->items[j], &source);
        }
        if (!wrapsDieCut) items->items[kept++] = art;
    }
    int removed = items->count - kept;
    items->count = kept;
    return removed;
}

static int CompareNumber(const void *left, const void *right)
{
    double a = *(const double *)left, b = *(const double *)right;
    return (a > b) - (a < b);
}

static int CompareImposePrimary(const void *left, const void *right)
{
    const ImposeSlot *a = left, *b = right;
    int cmp = CompareNumber(&a->primary, &b->primary);
    return cmp ? cmp : (a->index > b->index) - (a->index < b->index);
}

static int CompareImposeSecondary(const void *left, const void *right)
{
    const ImposeSlot *a = left, *b = right;
    int cmp = CompareNumber(&a->secondary, &b->secondary);
    return cmp ? cmp : CompareImposePrimary(left, right);
}

static int SortSpatialItems(ImposeSlot *slots, int count, const char *order, int *rows, int *cols,
                            int *regularGrid)
{
    *rows = *cols = 0;
    if (regularGrid) *regularGrid = 0;
    if (count == 0) return 1;
    int vertical = order[0] == 'v';
    int snake = strstr(order, "-snake-") != NULL;
    int reversePrimary = strcmp(order, "h-lr-bt") == 0 || strcmp(order, "v-tb-rl") == 0;
    int reverseSecondary = strcmp(order, "h-rl-tb") == 0 || strcmp(order, "v-bt-lr") == 0;
    double *sizes = malloc((size_t)count * sizeof(*sizes));
    if (!sizes) return 0;
    double smallestPrimary = slots[0].height, smallestSecondary = slots[0].width;
    if (vertical) {
        smallestPrimary = slots[0].width;
        smallestSecondary = slots[0].height;
    }
    for (int i = 0; i < count; i++) {
        ImposeSlot *slot = &slots[i];
        sizes[i] = vertical ? slot->width : slot->height;
        smallestPrimary = fmin(smallestPrimary, sizes[i]);
        smallestSecondary = fmin(smallestSecondary, vertical ? slot->height : slot->width);
        slot->primary = vertical ? slot->cx : -slot->cy;
        slot->secondary = vertical ? -slot->cy : slot->cx;
        if (reversePrimary) slot->primary = -slot->primary;
        if (reverseSecondary) slot->secondary = -slot->secondary;
        slot->index = i;
    }
    qsort(sizes, (size_t)count, sizeof(*sizes), CompareNumber);
    double median = (sizes[(count - 1) / 2] + sizes[count / 2]) * 0.5;
    double tolerance = fmax(median * 0.45, 2.0);
    free(sizes);
    qsort(slots, (size_t)count, sizeof(*slots), CompareImposePrimary);

    double primaryAlignment = smallestPrimary * 0.1;
    double secondaryAlignment = smallestSecondary * 0.1;
    int groups = 0, maxBand = 0, firstBand = 0, aligned = 1;
    for (int start = 0; start < count;) {
        int end = start + 1;
        while (end < count && slots[end].primary - slots[start].primary <= tolerance) end++;
        int band = end - start;
        int reverseBand = snake && groups % 2;
        if (regularGrid && slots[end - 1].primary - slots[start].primary > primaryAlignment) aligned = 0;
        if (reverseBand) {
            for (int i = start; i < end; i++) slots[i].secondary = -slots[i].secondary;
        }
        qsort(slots + start, (size_t)band, sizeof(*slots), CompareImposeSecondary);
        if (regularGrid && aligned) {
            if (!groups) firstBand = band;
            if (band != firstBand) aligned = 0;
            for (int col = 0; aligned && col < band; col++) {
                double center = reverseBand ? -slots[end - 1 - col].secondary : slots[start + col].secondary;
                if (fabs(center - slots[col].secondary) > secondaryAlignment ||
                    (col > 0 && slots[col].secondary - slots[col - 1].secondary <= secondaryAlignment)) aligned = 0;
            }
        }
        if (band > maxBand) maxBand = band;
        groups++;
        start = end;
    }
    *rows = vertical ? maxBand : groups;
    *cols = vertical ? groups : maxBand;
    if (regularGrid) *regularGrid = aligned;
    return 1;
}

/* 空位分配: k 为当前空位区内的 0-based 序号, emptyCount 为该空位区总格数;
   返回对象索引, -1 表示留空。 */
static int ImposeEmptySource(const char *emptyMode, int k, int emptyCount, int itemCount)
{
    if (emptyCount <= 0 || itemCount <= 0 || k < 0 || k >= emptyCount) return -1;
    if (strcmp(emptyMode, "last") == 0) return itemCount - 1;
    if (strcmp(emptyMode, "first") == 0) return 0;
    if (strcmp(emptyMode, "cycle") == 0) return k % itemCount;
    if (strcmp(emptyMode, "full_sets") == 0) {
        int extraSlots = (emptyCount / itemCount) * itemCount;
        return k < extraSlots ? (k % itemCount) : -1;
    }
    return -1; /* "empty" */
}

/* 排列方案 x 空位处理的最终落位: 返回第 index 格应放的对象索引, -1 表示该格留空。 */
static int ImposeSlotSource(const char *fill, const char *emptyMode, int index,
                            int dieCount, int itemCount, int bandSize, int regularGrid)
{
    if (dieCount <= 0 || itemCount <= 0 || index < 0 || index >= dieCount) return -1;
    if (strcmp(fill, "band_equal") == 0) {
        if (!regularGrid || bandSize <= 0 || dieCount % bandSize != 0) return -1;
        int bands = dieCount / bandSize;
        if (bands < itemCount) return -1;
        int perItem = (bands / itemCount) * bandSize;
        int mainSlots = perItem * itemCount;
        if (index < mainSlots) return index / perItem;
        return ImposeEmptySource(emptyMode, index - mainSlots, dieCount - mainSlots, itemCount);
    }
    if (itemCount >= dieCount) return index;
    if (strcmp(fill, "once") == 0) {
        if (index < itemCount) return index;
        return ImposeEmptySource(emptyMode, index - itemCount, dieCount - itemCount, itemCount);
    }
    if (strcmp(fill, "cycle") == 0) {
        int mainSlots = (dieCount / itemCount) * itemCount;
        if (index < mainSlots) return index % itemCount;
        return ImposeEmptySource(emptyMode, index - mainSlots, dieCount - mainSlots, itemCount);
    }
    if (strcmp(fill, "group") == 0) {
        int perItem = dieCount / itemCount;
        int mainSlots = perItem * itemCount;
        if (index < mainSlots) return index / perItem;
        return ImposeEmptySource(emptyMode, index - mainSlots, dieCount - mainSlots, itemCount);
    }
    if (strcmp(fill, "row_repeat") == 0) {
        if (!regularGrid || bandSize <= 0 || dieCount % bandSize != 0) return -1;
        int bands = dieCount / bandSize;
        int groupBands = 1 + (itemCount - 1) / bandSize;
        int groupSlots = groupBands * bandSize;
        int repeatCount = bands / groupBands;
        int mainSlots = repeatCount * groupSlots;
        if (index < mainSlots) {
            int inGroup = index % groupSlots;
            if (inGroup < itemCount) return inGroup;
            return ImposeEmptySource(emptyMode, inGroup - itemCount, groupSlots - itemCount, itemCount);
        }
        return ImposeEmptySource(emptyMode, index - mainSlots, dieCount - mainSlots, itemCount);
    }
    return index < itemCount ? index : -1;
}

static ImposeSlot *ReadImposeSlots(const ArtVec *vec)
{
    if (!vec->count) return NULL;
    ImposeSlot *slots = calloc((size_t)vec->count, sizeof(*slots));
    if (!slots) return NULL;
    for (int i = 0; i < vec->count; i++) {
        if (!ReadImposeSlot(vec->items[i], &slots[i])) {
            free(slots);
            return NULL;
        }
    }
    return slots;
}

static const char *ImposeOrientation(const ImposeSlot *slot)
{
    if (slot->width > slot->height * 1.05) return "landscape";
    if (slot->height > slot->width * 1.05) return "portrait";
    return "";
}

static const char *UniformImposeOrientation(const ImposeSlot *slots, int count)
{
    if (!slots || count == 0) return "";
    const char *orientation = ImposeOrientation(&slots[0]);
    for (int i = 1; *orientation && i < count; i++) {
        if (strcmp(orientation, ImposeOrientation(&slots[i])) != 0) return "";
    }
    return orientation;
}

static int CheckImposeRegularGrid(const ArtVec *dieCuts, int *rowsOut, int *colsOut)
{
    int rows = 0, cols = 0, regularGrid = 0;
    ImposeSlot *slots = ReadImposeSlots(dieCuts);
    if (slots && SortSpatialItems(slots, dieCuts->count, "h-lr-tb", &rows, &cols, &regularGrid) && regularGrid) {
        int verticalRows = 0, verticalCols = 0, verticalGrid = 0;
        regularGrid = SortSpatialItems(slots, dieCuts->count, "v-tb-lr", &verticalRows, &verticalCols, &verticalGrid) &&
                      verticalGrid && rows == verticalRows && cols == verticalCols;
    }
    free(slots);
    if (rowsOut) *rowsOut = rows;
    if (colsOut) *colsOut = cols;
    return regularGrid;
}

static void WriteImposeStatus(StrBuf *out, const ImposeLayers *layers,
                              const ImposeLayerInfo *die, const ImposeLayerInfo *item,
                              const ArtVec *dieCuts, const ArtVec *items, int objectMode,
                              int pickedDieCount, int pickedItemCount, int selectionIsResult)
{
    int rows = 0, cols = 0;
    int regularGrid = CheckImposeRegularGrid(dieCuts, &rows, &cols);
    ImposeSlot *slots = ReadImposeSlots(dieCuts);
    ImposeSlot *sources = ReadImposeSlots(items);
    const char *slotOrientation = UniformImposeOrientation(slots, dieCuts->count);
    const char *itemOrientation = UniformImposeOrientation(sources, items->count);
    free(slots);
    free(sources);
    SbAppend(out, "{\"ok\":true,\"data\":{\"layers\":[");
    for (int i = 0; i < layers->count; i++) {
        const ImposeLayerInfo *layer = &layers->entries[i];
        SbAppend(out, i ? ",{\"id\":" : "{\"id\":");
        SbAppendJsonStr(out, layer->id);
        SbAppend(out, ",\"name\":");
        SbAppendJsonStr(out, layer->name);
        SbAppendFmt(out, ",\"depth\":%d,\"visible\":%s,\"editable\":%s,\"isTemplate\":%s}",
            layer->depth, layer->visible ? "true" : "false", layer->editable ? "true" : "false",
            layer->isTemplate ? "true" : "false");
    }
    SbAppend(out, "],\"dieLayerId\":");
    SbAppendJsonStr(out, die ? die->id : "");
    SbAppend(out, ",\"itemLayerId\":");
    SbAppendJsonStr(out, item ? item->id : "");
    SbAppendFmt(out, ",\"sourceMode\":\"%s\",\"pickedDieCount\":%d,\"pickedItemCount\":%d",
        objectMode ? "object" : "layer", pickedDieCount, pickedItemCount);
    SbAppendFmt(out, ",\"objectSource\":\"%s\",\"selectionIsResult\":%s,\"regularGrid\":%s,"
        "\"slotOrientation\":\"%s\",\"itemOrientation\":\"%s\"",
        g_imposeItemsManual ? "manual" : "auto", selectionIsResult ? "true" : "false",
        regularGrid ? "true" : "false", slotOrientation, itemOrientation);
    SbAppendFmt(out, ",\"dieCount\":%d,\"itemCount\":%d,\"rows\":%d,\"cols\":%d,"
        "\"sameLayer\":%s,\"dieHidden\":%s,\"itemHidden\":%s,\"itemLocked\":%s,\"itemTemplate\":%s}}",
        dieCuts->count, items->count, rows, cols, die && die == item ? "true" : "false",
        die && !die->visible ? "true" : "false", item && !item->visible ? "true" : "false",
        item && !item->editable ? "true" : "false", item && item->isTemplate ? "true" : "false");
}

static AIRealMatrix MakeImposeMatrix(const ImposeSlot *src, const ImposeSlot *dst, const char *rotation)
{
    AIRealMatrix mat = {1, 0, 0, 1, 0, 0};
    const char *srcOrientation = ImposeOrientation(src), *dstOrientation = ImposeOrientation(dst);
    int autoRotate = strcmp(rotation, "auto") == 0 && *srcOrientation && *dstOrientation &&
        strcmp(srcOrientation, dstOrientation) != 0;
    if (autoRotate || strcmp(rotation, "90") == 0) mat = (AIRealMatrix){0, -1, 1, 0, 0, 0};
    else if (strcmp(rotation, "180") == 0) mat = (AIRealMatrix){-1, 0, 0, -1, 0, 0};
    else if (strcmp(rotation, "270") == 0) mat = (AIRealMatrix){0, 1, -1, 0, 0, 0};
    mat.tx = dst->cx - (mat.a * src->cx + mat.c * src->cy);
    mat.ty = dst->cy - (mat.b * src->cx + mat.d * src->cy);
    return mat;
}

typedef struct {
    int source;
    int move;
    AIArtHandle dieAnchor;
    AIRealMatrix matrix;
} ImposePlacement;

static void SetImposeUndoText(void)
{
    if (!N.undo || !N.undo->SetUndoTextUS) return;
    UStr undo = {0}, redo = {0};
    if (Utf8ToUStr("撤销自动拼版", &undo) && Utf8ToUStr("重做自动拼版", &redo)) {
        N.undo->SetUndoTextUS(&undo, &redo);
    }
    if (undo.fImpl) N.ustr->Destroy(&undo);
    if (redo.fImpl) N.ustr->Destroy(&redo);
}

static void HandleImposeRun(const char *req, StrBuf *out, const ArtVec *dieCuts, const ArtVec *items,
                            int reportResultSelection)
{
    DWORD started = GetTickCount();
    int dieCount = dieCuts->count, itemCount = items->count;
    if (!N.xform || !N.xform->TransformArt) {
        SbAppend(out, "{\"ok\":false,\"error\":\"当前 Illustrator 缺少拼版所需的变换接口。\"}");
        return;
    }
    char placement[16], order[24], fill[24], emptyMode[24], itemOrder[16], rotation[16];
    if (!JsonGetStr(req, "placement", placement, sizeof(placement)) || !*placement) strcpy(placement, "move");
    if (!JsonGetStr(req, "order", order, sizeof(order)) || !*order) strcpy(order, "h-lr-tb");
    if (!JsonGetStr(req, "fillMode", fill, sizeof(fill)) || !*fill) strcpy(fill, "once");
    /* 旧版把「排列」和「补空」揉在 fillMode 一个字段里, 这里映射成两个维度。 */
    int hasEmpty = JsonGetStr(req, "emptyMode", emptyMode, sizeof(emptyMode)) && *emptyMode;
    if (!hasEmpty) {
        if (strcmp(fill, "tail") == 0) strcpy(emptyMode, "last");
        else if (strcmp(fill, "equal_cycle") == 0) strcpy(emptyMode, "cycle");
        else if (strcmp(fill, "cycle") == 0) strcpy(emptyMode, "cycle");
        else if (strcmp(fill, "row_repeat") == 0) strcpy(emptyMode, "last");
        else strcpy(emptyMode, "empty");
        if (strcmp(fill, "tail") == 0 || strcmp(fill, "equal_cycle") == 0) strcpy(fill, "band_equal");
    }
    if (!JsonGetStr(req, "itemOrder", itemOrder, sizeof(itemOrder)) || !*itemOrder) strcpy(itemOrder, "pos_h");
    if (!JsonGetStr(req, "rotation", rotation, sizeof(rotation)) || !*rotation) strcpy(rotation, "0");
    int move = strcmp(placement, "copy") != 0;
    int repeatBands = strcmp(fill, "row_repeat") == 0;
    int bandEqual = strcmp(fill, "band_equal") == 0;
    int rows, cols, ignoredRows, ignoredCols, regularGrid = 0;
    ImposeSlot *slots = ReadImposeSlots(dieCuts);
    ImposeSlot *srcs = ReadImposeSlots(items);
    ImposePlacement *placements = NULL;
    int *remaining = calloc((size_t)itemCount, sizeof(*remaining));
    ArtVec results = {0};
    if (!slots || !srcs || !remaining ||
        !SortSpatialItems(slots, dieCount, order, &rows, &cols, NULL) ||
        (strcmp(itemOrder, "layer") != 0 && !SortSpatialItems(srcs, itemCount,
            strcmp(itemOrder, "pos_v") == 0 ? "v-tb-lr" : "h-lr-tb", &ignoredRows, &ignoredCols, NULL))) {
        SbAppend(out, "{\"ok\":false,\"error\":\"无法读取拼版边界，请检查图层内的对象。\"}");
        goto done;
    }
    regularGrid = CheckImposeRegularGrid(dieCuts, NULL, NULL);
    int bandSize = order[0] == 'v' ? rows : cols;
    /* 旧版把「末尾补齐/均等循环补」直接当成 band_equal; 不能整行均分时回退按格均分。 */
    if (!hasEmpty && bandEqual) {
        int bands = bandSize > 0 ? dieCount / bandSize : 0;
        if (!regularGrid || bandSize <= 0 || dieCount % bandSize != 0 || bands < itemCount) {
            strcpy(fill, "group");
            bandEqual = 0;
        }
    }
    if (repeatBands && !regularGrid && itemCount < dieCount) {
        SbAppend(out, "{\"ok\":false,\"error\":\"整行复排需要对齐且完整的刀线网格。\"}");
        goto done;
    }
    if (bandEqual) {
        /* 只按整行(列)均等分配, 无法整除时明确拒绝, 避免排出版面错位。 */
        int vertical = order[0] == 'v';
        int bands = bandSize > 0 ? dieCount / bandSize : 0;
        if (!regularGrid || bandSize <= 0 || dieCount % bandSize != 0) {
            SbAppend(out, "{\"ok\":false,\"error\":\"按整行均等需要对齐且完整的刀线网格。\"}");
            goto done;
        }
        if (itemCount > bands) {
            SbAppendFmt(out, "{\"ok\":false,\"error\":\"当前仅 %d %s，对象数超过%s数，请换%s或调整排列方案。\"}",
                bands, vertical ? "列" : "行", vertical ? "列" : "行", vertical ? "横向顺序" : "纵向顺序");
            goto done;
        }
    }
    placements = calloc((size_t)dieCount, sizeof(*placements));
    if (!placements) {
        SbAppend(out, "{\"ok\":false,\"error\":\"内存不足，请减少拼版格位后重试。\"}");
        goto done;
    }
    for (int i = 1; strcmp(itemOrder, "layer") == 0 && i < itemCount; i++) {
        ImposeSlot key = srcs[i];
        int j = i;
        short orderResult = 0;
        while (j > 0 && N.art->GetArtOrder(key.art, srcs[j - 1].art, &orderResult) == 0 &&
               orderResult == kFirstBeforeSecond) {
            srcs[j] = srcs[j - 1];
            j--;
        }
        srcs[j] = key;
    }
    int unused = itemCount, placeCount = 0;
    for (int i = 0; i < dieCount; i++) {
        int source = ImposeSlotSource(fill, emptyMode, i, dieCount, itemCount, bandSize, regularGrid);
        if (source < 0 || source >= itemCount) continue;
        if (remaining[source]++ == 0) unused--;
        ImposePlacement *next = &placements[placeCount++];
        next->source = source;
        if (srcs[source].layer == slots[i].layer) {
            AIArtHandle root = NULL;
            if (N.art->GetFirstArtOfLayer(slots[i].layer, &root) != 0 || !root ||
                !(next->dieAnchor = FindLayerTopChild(slots[i].art, root))) {
                SbAppend(out, "{\"ok\":false,\"error\":\"无法确认刀线在同图层中的叠放位置。\"}");
                goto done;
            }
        }
        next->matrix = MakeImposeMatrix(&srcs[source], &slots[i], rotation);
    }
    if (placeCount <= 0) {
        SbAppend(out, "{\"ok\":false,\"error\":\"当前排列方案没有可放置的格位，请调整排列方案或空位处理。\"}");
        goto done;
    }
    results.items = malloc((size_t)placeCount * sizeof(*results.items));
    results.cap = placeCount;
    if (!results.items) {
        SbAppend(out, "{\"ok\":false,\"error\":\"内存不足，请减少拼版格位后重试。\"}");
        goto done;
    }
    SetImposeUndoText();
    int placed = 0, moved = 0;
    AIErr err = 0;
    for (int i = 0; i < placeCount; i++) {
        ImposePlacement *next = &placements[i];
        const ImposeSlot *src = &srcs[next->source];
        next->move = move && remaining[next->source] == 1;
        remaining[next->source]--;
        /* 从外部叠在刀线组下方，避免结果进入刀线组。 */
        AIArtHandle dieAnchor = next->dieAnchor;
        int attemptedChange = 0;
        AIArtHandle target = src->art;
        if (next->move) {
            if (dieAnchor) {
                short orderResult = 0;
                err = N.art->GetArtOrder(target, dieAnchor, &orderResult);
                if (!err && orderResult == kFirstBeforeSecond) {
                    attemptedChange = 1;
                    err = N.art->ReorderArt(target, kPlaceBelow, dieAnchor);
                }
            }
        } else {
            target = NULL;
            err = N.art->DuplicateArt(src->art, dieAnchor ? kPlaceBelow : kPlaceAbove,
                dieAnchor ? dieAnchor : src->art, &target);
            if (!err && !target) err = -1;
        }
        AIRealMatrix *mat = &next->matrix;
        if (!err && (mat->a != 1.0 || fabs(mat->tx) > 1e-4 || fabs(mat->ty) > 1e-4)) {
            attemptedChange = 1;
            err = TranslateArtRecursive(target, mat, 0);
        }
        if (err) {
            if (next->move && attemptedChange) results.items[results.count++] = target;
            else if (!next->move && target) N.art->DisposeArt(target);
            break;
        }
        results.items[results.count++] = target;
        placed++;
        moved += next->move;
    }
    if (results.count) {
        ArtVecFree(&g_imposeResults);
        g_imposeResults = results;
        results = (ArtVec){0};
        N.match->DeselectAll();
        for (int i = 0; i < g_imposeResults.count; i++) SelectArtRecursive(g_imposeResults.items[i]);
    }
    N.doc->RedrawDocument();
    if (err) {
        SbAppendFmt(out, "{\"ok\":false,\"error\":\"第 %d 格拼版失败（错误码 0x%08X，已放置 %d 格）。如画板已发生变化，请按 Ctrl+Z 撤回后重试。\"}",
            placed + 1, (unsigned)err, placed);
    } else {
        SbAppendFmt(out, "{\"ok\":true,\"data\":{\"placed\":%d,\"moved\":%d,\"copied\":%d,\"emptySlots\":%d,"
            "\"unusedItems\":%d,\"rows\":%d,\"cols\":%d,\"selectionIsResult\":%s,\"elapsedMs\":%lu}}",
            placed, moved, placed - moved, dieCount - placed, unused, rows, cols,
            reportResultSelection ? "true" : "false", GetTickCount() - started);
    }
done:
    ArtVecFree(&results);
    free(remaining);
    free(placements);
    free(srcs);
    free(slots);
}

static int IsImposeResultSelection(const ArtVec *selection)
{
    if (!selection->count || !g_imposeResults.count) return 0;
    for (int i = 0; i < selection->count; i++) {
        AIArtHandle art = selection->items[i];
        if (!ArtVecContains(&g_imposeResults, art) && !HasAncestorInVec(art, &g_imposeResults)) return 0;
    }
    return 1;
}

static int CollectImposeSelectedItems(const ImposeLayers *layers, const ArtVec *selection, ArtVec *out)
{
    for (int i = 0; i < selection->count; i++) {
        AIArtHandle art = selection->items[i];
        if (!HasAncestorInVec(art, selection) && IsUsableImposeArt(layers, art, 1) &&
            !AppendImposeArt(out, art)) return 0;
    }
    return 1;
}

static void HandleImpose(const char *action, const char *req, StrBuf *out)
{
    AIDocumentHandle doc = NULL;
    if (N.doc->GetDocument(&doc) != 0 || !doc) {
        g_imposeDoc = NULL;
        ClearImposePicked();
        SbAppend(out, "{\"ok\":false,\"error\":\"请先打开文档。\"}");
        return;
    }

    char sourceMode[16] = {0};
    JsonGetStr(req, "sourceMode", sourceMode, sizeof(sourceMode));
    int run = strcmp(action, "imposeRun") == 0;
    int pickDies = strcmp(action, "imposePickDies") == 0;
    int pickItems = strcmp(action, "imposePickItems") == 0;
    int clearObject = strcmp(action, "imposeClearObject") == 0;
    int objectMode = pickDies || pickItems || clearObject || strcmp(sourceMode, "object") == 0;
    int changedDoc = doc != g_imposeDoc;
    ImposeLayers layers = {0};
    ArtVec dieCuts = {0}, dieRoots = {0}, items = {0}, selection = {0};
    const char *layerChanged = "所选图层已变更或文档已切换，请重新核对图层后再拼版。";
    const char *error = objectMode ? "文档已切换，请重新设置刀线格位和拼版对象后再拼版。" : layerChanged;
    if (changedDoc) {
        ClearImposePicked();
        g_imposeDoc = doc;
        if (run) goto done;
    }
    error = "无法读取文档图层，请刷新后重试。";
    if (!CollectImposeLayers(doc, &layers)) goto done;
    error = "无法读取拼版格位或对象，请刷新后重试。";

    if (objectMode) {
        CollectTopSelectedArts(&selection);
        int selectionIsResult = IsImposeResultSelection(&selection);
        if (clearObject) {
            ClearImposeObjectSources();
        } else if (pickDies) {
            if (!CollectPickedDieCuts(&layers, &selection, &dieRoots, &dieCuts)) goto done;
            if (!dieCuts.count) {
                error = "请先在画布中选中闭合刀线或格位对象。";
                goto done;
            }
            /* 重新识别刀线时保留用户已手动固定的拼版对象，仅在下方剔除与新刀线重叠的项 */
        } else {
            if (!PruneImposePicked(&layers, &g_imposePickedDies, 0, &dieCuts) ||
                !PruneImposePicked(&layers, &g_imposePickedDieRoots, 0, &dieRoots)) goto done;
            if (!dieCuts.count || !dieRoots.count) {
                ArtVecFree(&g_imposePickedDies);
                ArtVecFree(&g_imposePickedDieRoots);
                dieCuts.count = dieRoots.count = 0;
            }
        }
        if (!clearObject && g_imposeItemsManual && !pickItems) {
            if (!PruneImposePicked(&layers, &g_imposePickedItems, 1, &items)) goto done;
            int excluded = RemoveImposeOverlap(&items, &dieCuts);
            excluded += RemoveImposeOverlap(&items, &dieRoots);
            if (excluded) {
                ArtVecFree(&g_imposePickedItems);
                items.count = 0;
            }
        } else if (pickItems || (dieCuts.count && !selectionIsResult)) {
            if (!CollectImposeSelectedItems(&layers, &selection, &items)) goto done;
            int excluded = RemoveImposeOverlap(&items, &dieCuts);
            excluded += RemoveImposeOverlap(&items, &dieRoots);
            if (pickItems && !items.count) {
                error = excluded ? "当前选中的是已识别刀线，请选中要拼版的图稿对象。" :
                    "请先在画布中选中要拼版的可见、未锁定对象。";
                goto done;
            }
        }
        if (pickItems) g_imposeItemsManual = 1;
        selectionIsResult = !g_imposeItemsManual && selectionIsResult;
        error = NULL;
        if (!run) WriteImposeStatus(out, &layers, NULL, NULL, &dieCuts, &items, 1,
            dieCuts.count, g_imposeItemsManual ? items.count : 0, selectionIsResult);
        else if (!dieCuts.count) error = "请先在画布中选中刀线并点击「识别刀线」。";
        else if (selectionIsResult) error = "当前选中的是刚拼版的结果，请重新框选要拼版的对象。";
        else if (!items.count) error = g_imposeItemsManual ? "已识别对象失效，请重新识别对象。" :
            "请先在画布中选中要拼版的图稿对象。";
        else HandleImposeRun(req, out, &dieCuts, &items, !g_imposeItemsManual);
        if (pickDies) {
            ArtVecFree(&g_imposePickedDies);
            ArtVecFree(&g_imposePickedDieRoots);
            g_imposePickedDies = dieCuts;
            g_imposePickedDieRoots = dieRoots;
            dieCuts = (ArtVec){0};
            dieRoots = (ArtVec){0};
        } else if (pickItems) {
            ArtVecFree(&g_imposePickedItems);
            g_imposePickedItems = items;
            items = (ArtVec){0};
        }
        goto done;
    }

    char dieId[48] = {0}, itemId[48] = {0};
    JsonGetStr(req, "dieLayerId", dieId, sizeof(dieId));
    JsonGetStr(req, "itemLayerId", itemId, sizeof(itemId));
    int dieIdx = changedDoc ? -1 : FindImposeLayerById(&layers, dieId);
    int itemIdx = changedDoc ? -1 : FindImposeLayerById(&layers, itemId);
    if (!run) PickDefaultImposeLayers(&layers, &dieIdx, &itemIdx);
    const ImposeLayerInfo *die = dieIdx < 0 ? NULL : &layers.entries[dieIdx];
    const ImposeLayerInfo *item = itemIdx < 0 ? NULL : &layers.entries[itemIdx];
    if (run) {
        const char *issue = NULL;
        if (!die || !item) issue = layerChanged;
        else if (layers.count < 2) issue = "至少需要两个图层，单图层文档请切到「按对象」。";
        else if (die == item) issue = "刀线和拼版对象请选择不同的图层。";
        else if (!die->visible) issue = "刀线图层已隐藏，请换一层或显示该图层。";
        else if (!item->visible) issue = "对象图层已隐藏，请换一层或显示该图层。";
        else if (item->isTemplate) issue = "模板图层不能作为对象图层。";
        else if (!item->editable) issue = "对象图层已锁定，请换一层或解锁该图层。";
        if (issue) {
            error = issue;
            goto done;
        }
    }
    if (die && item && die != item) {
        if (!CollectLayerDieCuts(die, &dieCuts) || !CollectImposeLayerArts(item, 1, &items)) goto done;
        RemoveImposeOverlap(&items, &dieCuts);
    }
    error = NULL;
    if (!run) WriteImposeStatus(out, &layers, die, item, &dieCuts, &items, 0,
        g_imposePickedDies.count, g_imposePickedItems.count, 0);
    else if (!dieCuts.count) error = "刀线图层没有可用格位。";
    else if (!items.count) error = "对象图层没有可用的拼版对象。";
    else HandleImposeRun(req, out, &dieCuts, &items, 0);

done:
    if (error) {
        SbAppend(out, "{\"ok\":false,\"error\":");
        SbAppendJsonStr(out, error);
        SbAppend(out, "}");
    }
    ArtVecFree(&selection);
    ArtVecFree(&dieCuts);
    ArtVecFree(&dieRoots);
    ArtVecFree(&items);
    free(layers.entries);
}

/* ---------------- WM_COPYDATA 总入口 (运行于 Illustrator 主线程) ---------------- */

static int IsSafeIpcPath(const wchar_t *path)
{
    if (!path || !path[0]) return 0;
    if (wcsstr(path, L"..") != NULL) return 0;
    wchar_t tempDir[MAX_PATH], ipcRoot[MAX_PATH], fullIpc[MAX_PATH], fullPath[MAX_PATH];
    DWORD tn = GetTempPathW(MAX_PATH, tempDir);
    if (tn == 0 || tn >= MAX_PATH) return 0;
    int rn = _snwprintf(ipcRoot, MAX_PATH, L"%syunli-ipc", tempDir);
    if (rn <= 0 || rn >= MAX_PATH) return 0;
    if (!_wfullpath(fullIpc, ipcRoot, MAX_PATH)) return 0;
    if (!_wfullpath(fullPath, path, MAX_PATH)) return 0;
    size_t rootLen = wcslen(fullIpc);
    while (rootLen > 0 && (fullIpc[rootLen - 1] == L'\\' || fullIpc[rootLen - 1] == L'/')) {
        fullIpc[--rootLen] = L'\0';
    }
    if (rootLen == 0) return 0;
    if (_wcsnicmp(fullPath, fullIpc, rootLen) != 0) return 0;
    return fullPath[rootLen] == L'\\' || fullPath[rootLen] == L'/';
}

YUNLI_NATIVE_API int __cdecl YunLiNativeHandleCopyData(const COPYDATASTRUCT *cds)
{
    if (!cds || cds->dwData != YUNLI_IPC_MAGIC || !cds->lpData || cds->cbData < 4 || cds->cbData > 16384) return 0;

    /* 负载格式: L"<reqPath>|<resPath>" */
    size_t wlen = cds->cbData / sizeof(wchar_t);
    wchar_t *copy = (wchar_t *)malloc((wlen + 1) * sizeof(wchar_t));
    if (!copy) return 0;
    memcpy(copy, cds->lpData, wlen * sizeof(wchar_t));
    copy[wlen] = 0;

    wchar_t *sep = wcschr(copy, L'|');
    if (!sep) { free(copy); return 0; }
    *sep = 0;
    const wchar_t *reqPath = copy;
    const wchar_t *resPath = sep + 1;
    if (!IsSafeIpcPath(reqPath) || !IsSafeIpcPath(resPath)) {
        free(copy);
        return 0;
    }

    StrBuf out = {0};
    char *reqJson = ReadFileUtf8(reqPath);
    if (!reqJson) {
        SbAppend(&out, "{\"ok\":false,\"error\":\"无法读取原生请求文件。\"}");
    } else if (!EnsureSuites()) {
        SbAppend(&out, "{\"ok\":false,\"error\":\"当前 Illustrator 版本缺少所需原生 SDK 套件。\"}");
    } else {
        char action[64] = {0};
        JsonGetStr(reqJson, "action", action, sizeof(action));

        AIAppContextHandle appCtx = NULL;
        int pushed = (N.ctx && N.ctx->PushAppContext(N.self, &appCtx) == 0 && appCtx != NULL);

        if (strcmp(action, "splitInspect") == 0)           HandleSplitInspect(&out);
        else if (strcmp(action, "splitRun") == 0)          HandleSplitRun(reqJson, &out);
        else if (strcmp(action, "batchMaskInspect") == 0)  HandleBatchMaskInspect(reqJson, &out);
        else if (strcmp(action, "batchMaskRun") == 0)      HandleBatchMaskRun(reqJson, &out);
        else if (strcmp(action, "batchMaskAutoInspect") == 0) HandleBatchMaskAutoInspect(reqJson, &out);
        else if (strcmp(action, "batchMaskAutoRun") == 0)  HandleBatchMaskAutoRun(reqJson, &out);
        else if (strcmp(action, "imposeStatus") == 0 || strcmp(action, "imposeRun") == 0 ||
                 strcmp(action, "imposePickDies") == 0 || strcmp(action, "imposePickItems") == 0 ||
                 strcmp(action, "imposeClearObject") == 0) {
            HandleImpose(action, reqJson, &out);
        }
        else if (strcmp(action, "spotSelectInspect") == 0) HandleSpotSelectInspect(&out);
        else if (strcmp(action, "spotSelectRun") == 0)     HandleSpotSelectRun(reqJson, &out);
        else SbAppend(&out, "{\"ok\":false,\"error\":\"不支持的原生操作。\"}");

        if (pushed) N.ctx->PopAppContext(appCtx);
    }

    int wrote = 0;
    if (out.oom) {
        static const char kOom[] = "{\"ok\":false,\"error\":\"内存不足，无法生成响应。\"}";
        wrote = WriteFileUtf8(resPath, kOom, sizeof(kOom) - 1);
    } else if (out.buf) {
        wrote = WriteFileUtf8(resPath, out.buf, out.len);
    }
    free(out.buf);
    free(reqJson);
    free(copy);
    return wrote;
}

BOOL WINAPI DllMain(HINSTANCE hinstDLL, DWORD fdwReason, LPVOID lpvReserved)
{
    (void)hinstDLL;
    (void)fdwReason;
    (void)lpvReserved;
    return TRUE;
}
