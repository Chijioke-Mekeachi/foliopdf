import React from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Bold,
  Crop,
  Italic,
  List,
  ListOrdered,
  Lock,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ScanText,
  Sliders,
  Strikethrough,
  Trash2,
  Underline,
  Unlock,
  X,
} from 'lucide-react';
import {
  AVAILABLE_FONTS,
  PAGE_SIZE_PRESETS,
  type DrawingSettings,
  type FontFamily,
  type ImageObject,
  type PageModel,
  type PageObject,
  type ShapeKind,
  type ShapeObject,
  type StampObject,
  type TextDefaultSettings,
  type TextObject,
  type ToolType,
} from '../types/editor';

const COLOR_SWATCHES = [
  '#0f172a',
  '#334155',
  '#dc2626',
  '#ea580c',
  '#ca8a04',
  '#16a34a',
  '#2563eb',
  '#7c3aed',
  '#db2777',
  '#ffffff',
];

const STAMP_PRESETS = ['APPROVED', 'CONFIDENTIAL', 'DRAFT', 'REVIEWED', 'VOID'];

interface RightSidebarProps {
  activeTool: ToolType;
  activePage: PageModel | null;
  selectedObject: PageObject | null;
  drawingSettings: DrawingSettings;
  textDefaults: TextDefaultSettings;
  ocrRunning: boolean;
  ocrProgress: number;
  onUpdateDrawingSettings: (patch: Partial<DrawingSettings>) => void;
  onUpdateTextDefaults: (patch: Partial<TextDefaultSettings>) => void;
  onUpdateObject: (
    pageId: string,
    objectId: string,
    patch: Partial<PageObject>,
    commit?: boolean
  ) => void;
  onDeleteObject: (pageId: string, objectId: string) => void;
  onMoveObjectOrder: (pageId: string, objectId: string, dir: 'forward' | 'backward') => void;
  onOpenCropModal: (pageId: string, img: ImageObject) => void;
  onReplaceImage: (pageId: string, objectId: string) => void;
  onRotatePage: (pageId: string, delta: 90 | -90) => void;
  onResizePage: (pageId: string, width: number, height: number) => void;
  onRunOcr: (pageId: string) => void;
  onOpenOverlaysModal: () => void;
  isMobileDrawer?: boolean;
  onCloseDrawer?: () => void;
}

export const RightSidebar: React.FC<RightSidebarProps> = ({
  activeTool,
  activePage,
  selectedObject,
  drawingSettings,
  textDefaults,
  ocrRunning,
  ocrProgress,
  onUpdateDrawingSettings,
  onUpdateTextDefaults,
  onUpdateObject,
  onDeleteObject,
  onMoveObjectOrder,
  onOpenCropModal,
  onReplaceImage,
  onRotatePage,
  onResizePage,
  onRunOcr,
  onOpenOverlaysModal,
  isMobileDrawer = false,
  onCloseDrawer,
}) => {
  const isTextMode = selectedObject?.type === 'text' || activeTool === 'text';
  const textProps: TextDefaultSettings | TextObject =
    selectedObject?.type === 'text' ? selectedObject : textDefaults;

  const setTextProp = (patch: Partial<TextDefaultSettings>) => {
    onUpdateTextDefaults(patch);
    if (activePage && selectedObject?.type === 'text') {
      onUpdateObject(activePage.id, selectedObject.id, patch, true);
    }
  };

  const showDrawingSection =
    activeTool === 'pen' ||
    activeTool === 'pencil' ||
    activeTool === 'highlighter' ||
    activeTool === 'shape' ||
    activeTool === 'whiteout' ||
    activeTool === 'stamp' ||
    selectedObject?.type === 'shape' ||
    selectedObject?.type === 'stroke' ||
    selectedObject?.type === 'stamp';

  return (
    <aside
      className={
        isMobileDrawer
          ? 'w-full h-full bg-white dark:bg-slate-900 flex flex-col overflow-y-auto'
          : 'hidden lg:flex w-72 shrink-0 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex-col h-full overflow-y-auto'
      }
    >
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
          <Sliders className="w-3.5 h-3.5 text-blue-600" />
          Properties Inspector
        </span>
        <div className="flex items-center gap-2">
          {activePage && selectedObject && (
            <button
              type="button"
              onClick={() => onDeleteObject(activePage.id, selectedObject.id)}
              className="text-xs text-red-600 dark:text-red-400 hover:underline inline-flex items-center gap-1"
            >
              <Trash2 className="w-3 h-3" />
              Delete
            </button>
          )}
          {isMobileDrawer && (
            <button
              type="button"
              onClick={onCloseDrawer}
              className="min-h-[36px] min-w-[36px] rounded-md flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
              aria-label="Close properties panel"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="p-4 space-y-5 text-xs">
        {/* TEXT PROPERTIES & WORD-LIKE FORMATTING */}
        {isTextMode && (
          <section className="space-y-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="font-semibold text-slate-800 dark:text-slate-100">
              Text & Font Formatting
            </h3>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  Font Family
                </label>
                <select
                  value={textProps.fontFamily}
                  onChange={(e) => setTextProp({ fontFamily: e.target.value as FontFamily })}
                  className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 text-xs text-slate-800 dark:text-slate-100"
                >
                  {AVAILABLE_FONTS.map((font) => (
                    <option key={font} value={font}>
                      {font}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  Size (pt)
                </label>
                <input
                  type="number"
                  min={6}
                  max={144}
                  value={textProps.fontSize}
                  onChange={(e) =>
                    setTextProp({ fontSize: Math.max(6, Math.min(144, Number(e.target.value) || 12)) })
                  }
                  className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 text-xs tabular-nums text-slate-800 dark:text-slate-100"
                />
              </div>
            </div>

            {/* Style toggles: B, I, U, S */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setTextProp({ bold: !textProps.bold })}
                className={`flex-1 py-1.5 rounded border flex items-center justify-center ${
                  textProps.bold
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
                title="Bold"
              >
                <Bold className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setTextProp({ italic: !textProps.italic })}
                className={`flex-1 py-1.5 rounded border flex items-center justify-center ${
                  textProps.italic
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
                title="Italic"
              >
                <Italic className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setTextProp({ underline: !textProps.underline })}
                className={`flex-1 py-1.5 rounded border flex items-center justify-center ${
                  textProps.underline
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
                title="Underline"
              >
                <Underline className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setTextProp({ strikethrough: !textProps.strikethrough })}
                className={`flex-1 py-1.5 rounded border flex items-center justify-center ${
                  textProps.strikethrough
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
                title="Strikethrough"
              >
                <Strikethrough className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Alignment + Lists */}
            <div className="flex items-center gap-1">
              {(
                [
                  ['left', AlignLeft],
                  ['center', AlignCenter],
                  ['right', AlignRight],
                  ['justify', AlignJustify],
                ] as const
              ).map(([align, Icon]) => (
                <button
                  key={align}
                  type="button"
                  onClick={() => setTextProp({ textAlign: align })}
                  className={`flex-1 py-1.5 rounded border flex items-center justify-center ${
                    textProps.textAlign === align
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                  title={`Align ${align}`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              ))}
              <button
                type="button"
                onClick={() =>
                  setTextProp({ listType: textProps.listType === 'bullet' ? 'none' : 'bullet' })
                }
                className={`flex-1 py-1.5 rounded border flex items-center justify-center ${
                  textProps.listType === 'bullet'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
                title="Bulleted list"
              >
                <List className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setTextProp({ listType: textProps.listType === 'number' ? 'none' : 'number' })
                }
                className={`flex-1 py-1.5 rounded border flex items-center justify-center ${
                  textProps.listType === 'number'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
                title="Numbered list"
              >
                <ListOrdered className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Colors: Font, Highlight, Background */}
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  Text Color
                </label>
                <input
                  type="color"
                  value={textProps.color}
                  onChange={(e) => setTextProp({ color: e.target.value })}
                  className="w-full h-7 rounded cursor-pointer border border-slate-200 dark:border-slate-700 bg-transparent"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  Highlight
                </label>
                <div className="flex items-center gap-1">
                  <input
                    type="color"
                    value={textProps.highlightColor === 'transparent' ? '#fef08a' : textProps.highlightColor}
                    onChange={(e) => setTextProp({ highlightColor: e.target.value })}
                    className="w-full h-7 rounded cursor-pointer border border-slate-200 dark:border-slate-700 bg-transparent"
                  />
                  {textProps.highlightColor !== 'transparent' && (
                    <button
                      type="button"
                      onClick={() => setTextProp({ highlightColor: 'transparent' })}
                      className="text-[10px] text-slate-500 hover:text-red-500"
                      title="Clear highlight"
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  Box Fill
                </label>
                <div className="flex items-center gap-1">
                  <input
                    type="color"
                    value={textProps.backgroundColor === 'transparent' ? '#ffffff' : textProps.backgroundColor}
                    onChange={(e) => setTextProp({ backgroundColor: e.target.value })}
                    className="w-full h-7 rounded cursor-pointer border border-slate-200 dark:border-slate-700 bg-transparent"
                  />
                  {textProps.backgroundColor !== 'transparent' && (
                    <button
                      type="button"
                      onClick={() => setTextProp({ backgroundColor: 'transparent' })}
                      className="text-[10px] text-slate-500 hover:text-red-500"
                      title="Transparent fill"
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Line spacing & Letter spacing */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  <span>Line Spacing</span>
                  <span className="tabular-nums">{textProps.lineHeight.toFixed(2)}</span>
                </label>
                <input
                  type="range"
                  min={0.9}
                  max={2.5}
                  step={0.05}
                  value={textProps.lineHeight}
                  onChange={(e) => setTextProp({ lineHeight: Number(e.target.value) })}
                  className="w-full accent-blue-600"
                />
              </div>
              <div>
                <label className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  <span>Letter Spacing</span>
                  <span className="tabular-nums">{textProps.letterSpacing}px</span>
                </label>
                <input
                  type="range"
                  min={-1}
                  max={8}
                  step={0.5}
                  value={textProps.letterSpacing}
                  onChange={(e) => setTextProp({ letterSpacing: Number(e.target.value) })}
                  className="w-full accent-blue-600"
                />
              </div>
            </div>
          </section>
        )}

        {/* IMAGE PROPERTIES */}
        {activePage && selectedObject?.type === 'image' && (
          <section className="space-y-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-slate-800 dark:text-slate-100">
                Image Properties
              </h3>
              <button
                type="button"
                onClick={() =>
                  onUpdateObject(
                    activePage.id,
                    selectedObject.id,
                    { lockAspectRatio: !selectedObject.lockAspectRatio },
                    true
                  )
                }
                className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300 hover:text-blue-600"
              >
                {selectedObject.lockAspectRatio ? (
                  <Lock className="w-3 h-3 text-blue-600" />
                ) : (
                  <Unlock className="w-3 h-3" />
                )}
                Aspect Ratio
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Width (pt)</label>
                <input
                  type="number"
                  value={Math.round(selectedObject.width)}
                  onChange={(e) => {
                    const nw = Math.max(16, Number(e.target.value) || 50);
                    const nh = selectedObject.lockAspectRatio
                      ? (nw * selectedObject.height) / Math.max(1, selectedObject.width)
                      : selectedObject.height;
                    onUpdateObject(activePage.id, selectedObject.id, { width: nw, height: nh }, true);
                  }}
                  className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Height (pt)</label>
                <input
                  type="number"
                  value={Math.round(selectedObject.height)}
                  onChange={(e) => {
                    const nh = Math.max(16, Number(e.target.value) || 50);
                    const nw = selectedObject.lockAspectRatio
                      ? (nh * selectedObject.width) / Math.max(1, selectedObject.height)
                      : selectedObject.width;
                    onUpdateObject(activePage.id, selectedObject.id, { width: nw, height: nh }, true);
                  }}
                  className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="flex justify-between text-[11px] text-slate-500 mb-1">
                <span>Opacity</span>
                <span className="tabular-nums">{Math.round(selectedObject.opacity * 100)}%</span>
              </label>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={selectedObject.opacity}
                onChange={(e) =>
                  onUpdateObject(
                    activePage.id,
                    selectedObject.id,
                    { opacity: Number(e.target.value) },
                    true
                  )
                }
                className="w-full accent-blue-600"
              />
            </div>

            <div>
              <label className="flex justify-between text-[11px] text-slate-500 mb-1">
                <span>Rotation</span>
                <span className="tabular-nums">{selectedObject.rotation}°</span>
              </label>
              <input
                type="range"
                min={-180}
                max={180}
                step={1}
                value={selectedObject.rotation}
                onChange={(e) =>
                  onUpdateObject(
                    activePage.id,
                    selectedObject.id,
                    { rotation: Number(e.target.value) },
                    true
                  )
                }
                className="w-full accent-blue-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onOpenCropModal(activePage.id, selectedObject)}
                className="py-1.5 px-2 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-1 font-medium"
              >
                <Crop className="w-3.5 h-3.5" />
                Crop Image
              </button>
              <button
                type="button"
                onClick={() => onReplaceImage(activePage.id, selectedObject.id)}
                className="py-1.5 px-2 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-1 font-medium"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Replace
              </button>
              <button
                type="button"
                onClick={() => onMoveObjectOrder(activePage.id, selectedObject.id, 'forward')}
                className="py-1.5 px-2 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-1"
              >
                <ArrowUp className="w-3.5 h-3.5" />
                Bring Forward
              </button>
              <button
                type="button"
                onClick={() => onMoveObjectOrder(activePage.id, selectedObject.id, 'backward')}
                className="py-1.5 px-2 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-1"
              >
                <ArrowDown className="w-3.5 h-3.5" />
                Send Back
              </button>
            </div>
          </section>
        )}

        {/* DRAWING, SHAPES, WHITEOUT & STAMP PROPERTIES */}
        {showDrawingSection && (
          <section className="space-y-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="font-semibold text-slate-800 dark:text-slate-100">
              {activeTool === 'shape'
                ? 'Shape Settings'
                : activeTool === 'whiteout'
                ? 'Whiteout / Redact'
                : activeTool === 'stamp'
                ? 'Stamp Settings'
                : 'Pen & Stroke Settings'}
            </h3>

            {(activeTool === 'shape' || selectedObject?.type === 'shape') && (
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Shape Geometry</label>
                <div className="grid grid-cols-4 gap-1">
                  {(['rect', 'circle', 'line', 'arrow'] as ShapeKind[]).map((kind) => {
                    const active =
                      selectedObject?.type === 'shape'
                        ? (selectedObject as ShapeObject).shape === kind
                        : drawingSettings.shapeKind === kind;
                    return (
                      <button
                        key={kind}
                        type="button"
                        onClick={() => {
                          onUpdateDrawingSettings({ shapeKind: kind });
                          if (activePage && selectedObject?.type === 'shape') {
                            onUpdateObject(activePage.id, selectedObject.id, { shape: kind }, true);
                          }
                        }}
                        className={`py-1.5 rounded border capitalize text-[11px] font-medium ${
                          active
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {kind}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTool === 'whiteout' ? (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => onUpdateDrawingSettings({ whiteoutColor: '#ffffff' })}
                  className={`flex-1 py-1.5 rounded border font-medium ${
                    drawingSettings.whiteoutColor === '#ffffff'
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  Whiteout
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateDrawingSettings({ whiteoutColor: '#000000' })}
                  className={`flex-1 py-1.5 rounded border font-medium ${
                    drawingSettings.whiteoutColor === '#000000'
                      ? 'border-blue-600 bg-slate-900 text-white'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  Black Redact
                </button>
              </div>
            ) : activeTool === 'stamp' || selectedObject?.type === 'stamp' ? (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1">
                  {STAMP_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        onUpdateDrawingSettings({ stampText: preset });
                        if (activePage && selectedObject?.type === 'stamp') {
                          onUpdateObject(activePage.id, selectedObject.id, { text: preset }, true);
                        }
                      }}
                      className={`px-2 py-1 rounded border text-[10px] font-semibold ${
                        (selectedObject?.type === 'stamp'
                          ? (selectedObject as StampObject).text
                          : drawingSettings.stampText) === preset
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={
                    selectedObject?.type === 'stamp'
                      ? (selectedObject as StampObject).text
                      : drawingSettings.stampText
                  }
                  onChange={(e) => {
                    onUpdateDrawingSettings({ stampText: e.target.value });
                    if (activePage && selectedObject?.type === 'stamp') {
                      onUpdateObject(activePage.id, selectedObject.id, { text: e.target.value }, true);
                    }
                  }}
                  placeholder="Custom stamp label"
                  className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1"
                />
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1.5">Color</label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {COLOR_SWATCHES.map((swatch) => (
                      <button
                        key={swatch}
                        type="button"
                        onClick={() => {
                          onUpdateDrawingSettings({ color: swatch });
                          if (activePage && selectedObject?.type === 'shape') {
                            onUpdateObject(
                              activePage.id,
                              selectedObject.id,
                              { strokeColor: swatch },
                              true
                            );
                          }
                        }}
                        style={{ backgroundColor: swatch }}
                        className={`w-5 h-5 rounded-full border ${
                          drawingSettings.color === swatch
                            ? 'ring-2 ring-blue-600 ring-offset-1 border-white'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}
                      />
                    ))}
                    <input
                      type="color"
                      value={drawingSettings.color}
                      onChange={(e) => {
                        onUpdateDrawingSettings({ color: e.target.value });
                        if (activePage && selectedObject?.type === 'shape') {
                          onUpdateObject(
                            activePage.id,
                            selectedObject.id,
                            { strokeColor: e.target.value },
                            true
                          );
                        }
                      }}
                      title="Custom color"
                      className="w-6 h-6 rounded cursor-pointer border border-slate-300 dark:border-slate-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="flex justify-between text-[11px] text-slate-500 mb-1">
                    <span>Stroke Thickness</span>
                    <span className="tabular-nums">{drawingSettings.strokeWidth} px</span>
                  </label>
                  <input
                    type="range"
                    min={1}
                    max={20}
                    step={0.5}
                    value={drawingSettings.strokeWidth}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      onUpdateDrawingSettings({ strokeWidth: val });
                      if (activePage && selectedObject?.type === 'shape') {
                        onUpdateObject(activePage.id, selectedObject.id, { strokeWidth: val }, true);
                      }
                    }}
                    className="w-full accent-blue-600"
                  />
                </div>

                <div>
                  <label className="flex justify-between text-[11px] text-slate-500 mb-1">
                    <span>Opacity</span>
                    <span className="tabular-nums">{Math.round(drawingSettings.opacity * 100)}%</span>
                  </label>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={drawingSettings.opacity}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      onUpdateDrawingSettings({ opacity: val });
                      if (activePage && selectedObject?.type === 'shape') {
                        onUpdateObject(activePage.id, selectedObject.id, { opacity: val }, true);
                      }
                    }}
                    className="w-full accent-blue-600"
                  />
                </div>
              </>
            )}
          </section>
        )}

        {/* PAGE PROPERTIES */}
        {activePage && (
          <section className="space-y-3">
            <h3 className="font-semibold text-slate-800 dark:text-slate-100">Page Properties</h3>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onRotatePage(activePage.id, -90)}
                className="py-1.5 px-2 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Rotate Left
              </button>
              <button
                type="button"
                onClick={() => onRotatePage(activePage.id, 90)}
                className="py-1.5 px-2 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-1"
              >
                <RotateCw className="w-3.5 h-3.5" />
                Rotate Right
              </button>
            </div>

            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Page Dimensions</label>
              <select
                value=""
                onChange={(e) => {
                  const preset = PAGE_SIZE_PRESETS[e.target.value];
                  if (preset) onResizePage(activePage.id, preset.width, preset.height);
                }}
                className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 text-xs"
              >
                <option value="" disabled>
                  Current: {Math.round(activePage.width)} × {Math.round(activePage.height)} pt
                </option>
                {Object.entries(PAGE_SIZE_PRESETS).map(([key, p]) => (
                  <option key={key} value={key}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  const minSide = Math.min(activePage.width, activePage.height);
                  const maxSide = Math.max(activePage.width, activePage.height);
                  onResizePage(activePage.id, minSide, maxSide);
                }}
                className={`py-1.5 rounded border font-medium ${
                  activePage.height >= activePage.width
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                Portrait
              </button>
              <button
                type="button"
                onClick={() => {
                  const minSide = Math.min(activePage.width, activePage.height);
                  const maxSide = Math.max(activePage.width, activePage.height);
                  onResizePage(activePage.id, maxSide, minSide);
                }}
                className={`py-1.5 rounded border font-medium ${
                  activePage.width > activePage.height
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                Landscape
              </button>
            </div>

            <div className="pt-2 space-y-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                disabled={ocrRunning}
                onClick={() => onRunOcr(activePage.id)}
                className="w-full py-2 px-3 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-medium flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                <ScanText className="w-3.5 h-3.5 text-blue-600" />
                {ocrRunning ? `Running OCR (${ocrProgress}%)` : 'Run OCR on This Page'}
              </button>
              <button
                type="button"
                onClick={onOpenOverlaysModal}
                className="w-full py-2 px-3 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
              >
                Headers, Footers & Watermark
              </button>
            </div>
          </section>
        )}
      </div>
    </aside>
  );
};
