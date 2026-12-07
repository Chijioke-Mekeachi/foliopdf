import React from 'react';
import {
  Download,
  Eraser,
  FileDown,
  FileText,
  FolderOpen,
  Hand,
  Highlighter,
  Image as ImageIcon,
  Layers,
  Link2,
  MessageSquare,
  Moon,
  MousePointer,
  PenTool,
  Pencil,
  Redo2,
  Save,
  ScanText,
  Shapes,
  Signature,
  SquareSlash,
  Stamp,
  Sun,
  Type,
  Undo2,
  Upload,
} from 'lucide-react';
import type { ToolType } from '../types/editor';

interface TopNavProps {
  docName: string;
  onRenameDoc: (name: string) => void;
  canUndo: boolean;
  canRedo: boolean;
  isSaving: boolean;
  isExporting: boolean;
  lastSavedAt: number | null;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onSaveLocal: () => void;
  onExportPdf: () => void;
  onUploadPdf: () => void;
  onOpenSessions: () => void;
}

export const TopNav: React.FC<TopNavProps> = ({
  docName,
  onRenameDoc,
  canUndo,
  canRedo,
  isSaving,
  isExporting,
  lastSavedAt,
  theme,
  onToggleTheme,
  onUndo,
  onRedo,
  onSaveLocal,
  onExportPdf,
  onUploadPdf,
  onOpenSessions,
}) => {
  return (
    <div className="shrink-0">
      {/* Mobile top safe-area & matching brand color fill */}
      <div className="md:hidden w-full bg-blue-600 dark:bg-blue-700 pt-mobile-safe px-3 pb-1 flex items-center justify-between text-[11px] font-medium text-blue-50">
        <span className="truncate">FolioPDF Studio</span>
        <span className="tabular-nums opacity-90 truncate max-w-[55%]">
          {lastSavedAt
            ? `Synced ${new Date(lastSavedAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}`
            : 'Auto-save ready'}
        </span>
      </div>

      <header className="min-h-12 px-2.5 md:px-4 py-1 md:py-0 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-2 md:gap-4">
        {/* Left: Brand & Document Name */}
        <div className="flex items-center gap-2 md:gap-3 min-w-0">
          <div className="hidden md:flex items-center gap-2 shrink-0">
            <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-xs">
              <FileText className="w-4 h-4" />
            </div>
            <span className="font-display font-bold text-sm tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              FolioPDF
            </span>
          </div>

          <div className="hidden md:block h-4 w-px bg-slate-200 dark:bg-slate-700 shrink-0" />

          <input
            type="text"
            value={docName}
            onChange={(e) => onRenameDoc(e.target.value)}
            aria-label="Document filename"
            className="text-xs font-medium text-slate-800 dark:text-slate-200 bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800 focus:bg-slate-100 dark:focus:bg-slate-800 px-1.5 md:px-2 py-1 rounded border border-transparent focus:border-blue-500 outline-none max-w-[108px] sm:max-w-[180px] md:max-w-[220px] truncate"
          />

          {lastSavedAt && (
            <span className="hidden lg:inline text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
              Saved{' '}
              {new Date(lastSavedAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          )}
        </div>

        {/* Center/Right: Actions */}
        <div className="flex items-center gap-1 md:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onUploadPdf}
            title="Open PDF"
            className="min-h-[36px] min-w-[36px] md:min-h-0 md:min-w-0 px-2 md:px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Open PDF</span>
          </button>

          <button
            type="button"
            onClick={onOpenSessions}
            title="Saved Documents & Templates"
            className="min-h-[36px] min-w-[36px] md:min-h-0 md:min-w-0 px-2 md:px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Files</span>
          </button>

          <div className="hidden sm:block h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5 md:mx-1" />

          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            className="min-h-[36px] min-w-[34px] md:min-h-0 md:min-w-0 p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center disabled:opacity-35"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Y / Ctrl+Shift+Z)"
            className="min-h-[36px] min-w-[34px] md:min-h-0 md:min-w-0 p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center disabled:opacity-35"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onSaveLocal}
            disabled={isSaving}
            title="Save session locally (Ctrl+S)"
            className="hidden sm:inline-flex px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 items-center gap-1.5 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isSaving ? 'Saving...' : 'Save'}</span>
          </button>

          <button
            type="button"
            onClick={onExportPdf}
            disabled={isExporting}
            title="Export edited PDF"
            className="min-h-[36px] md:min-h-0 px-2.5 md:px-3 py-1.5 rounded-md text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs disabled:opacity-60"
          >
            {isExporting ? (
              <FileDown className="w-3.5 h-3.5 animate-bounce" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span className="hidden xs:inline sm:inline">
              {isExporting ? 'Exporting...' : 'Export'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            title={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
            className="min-h-[36px] min-w-[36px] md:min-h-0 md:min-w-0 p-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 inline-flex items-center justify-center"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>
        </div>
      </header>
    </div>
  );
};

interface EditingToolbarProps {
  activeTool: ToolType;
  onSelectTool: (tool: ToolType) => void;
  onOpenPageManager: () => void;
  onRunOcrCurrent: () => void;
  ocrRunning: boolean;
}

const TOOL_GROUPS: Array<
  Array<{ id: ToolType; label: string; shortcut: string; Icon: React.FC<{ className?: string }> }>
> = [
  [
    { id: 'select', label: 'Select', shortcut: 'V', Icon: MousePointer },
    { id: 'hand', label: 'Hand', shortcut: 'H', Icon: Hand },
  ],
  [
    { id: 'pen', label: 'Pen', shortcut: 'P', Icon: PenTool },
    { id: 'pencil', label: 'Pencil', shortcut: 'N', Icon: Pencil },
    { id: 'highlighter', label: 'Highlight', shortcut: 'M', Icon: Highlighter },
    { id: 'eraser', label: 'Eraser', shortcut: 'E', Icon: Eraser },
  ],
  [
    { id: 'text', label: 'Text', shortcut: 'T', Icon: Type },
    { id: 'image', label: 'Image', shortcut: 'I', Icon: ImageIcon },
    { id: 'shape', label: 'Shapes', shortcut: 'S', Icon: Shapes },
    { id: 'signature', label: 'Sign', shortcut: 'G', Icon: Signature },
  ],
  [
    { id: 'whiteout', label: 'Whiteout', shortcut: 'W', Icon: SquareSlash },
    { id: 'stamp', label: 'Stamp', shortcut: 'A', Icon: Stamp },
    { id: 'comment', label: 'Comment', shortcut: 'C', Icon: MessageSquare },
    { id: 'link', label: 'Link', shortcut: 'L', Icon: Link2 },
  ],
];

export const EditingToolbar: React.FC<EditingToolbarProps> = ({
  activeTool,
  onSelectTool,
  onOpenPageManager,
  onRunOcrCurrent,
  ocrRunning,
}) => {
  return (
    <div className="h-12 md:h-11 shrink-0 px-2 md:px-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/95 flex items-center gap-1 md:gap-1.5 overflow-x-auto no-scrollbar">
      {TOOL_GROUPS.map((group, gIdx) => (
        <React.Fragment key={gIdx}>
          {gIdx > 0 && <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 mx-0.5 shrink-0" />}
          <div className="flex items-center gap-1 md:gap-0.5 shrink-0">
            {group.map(({ id, label, shortcut, Icon }) => {
              const active = activeTool === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectTool(id)}
                  title={`${label} (${shortcut})`}
                  className={`min-h-[38px] md:min-h-0 px-2.5 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4 md:w-3.5 md:h-3.5" />
                  <span className="hidden xl:inline">{label}</span>
                </button>
              );
            })}
          </div>
        </React.Fragment>
      ))}

      <div className="ml-auto flex items-center gap-1.5 shrink-0 pl-2">
        <button
          type="button"
          onClick={onRunOcrCurrent}
          disabled={ocrRunning}
          className="min-h-[38px] md:min-h-0 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
        >
          <ScanText className="w-3.5 h-3.5 text-blue-600" />
          <span>{ocrRunning ? 'OCR...' : 'OCR'}</span>
        </button>
        <button
          type="button"
          onClick={onOpenPageManager}
          className="min-h-[38px] md:min-h-0 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          <Layers className="w-3.5 h-3.5 text-blue-600" />
          <span className="hidden sm:inline">Page Manager</span>
          <span className="sm:hidden">Pages</span>
        </button>
      </div>
    </div>
  );
};
