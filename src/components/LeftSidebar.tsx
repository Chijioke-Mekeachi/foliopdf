import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Copy,
  Download,
  FilePlus2,
  GripVertical,
  Layers,
  Paperclip,
  RotateCw,
  Trash2,
  X,
} from 'lucide-react';
import { renderPdfPageToCanvas, type PdfJsDocument } from '../services/pdfEngine';
import type { AttachmentInfo, OutlineNode, PageModel } from '../types/editor';

interface ThumbnailItemProps {
  page: PageModel;
  index: number;
  isActive: boolean;
  pdfDocs: Record<string, PdfJsDocument>;
  onSelect: () => void;
  onRotate: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onDragStart: (idx: number) => void;
  onDragOver: (e: React.DragEvent, idx: number) => void;
  onDrop: (idx: number) => void;
  isDragTarget: boolean;
}

const ThumbnailItem: React.FC<ThumbnailItemProps> = React.memo(
  ({
    page,
    index,
    isActive,
    pdfDocs,
    onSelect,
    onRotate,
    onDuplicate,
    onDelete,
    onDragStart,
    onDragOver,
    onDrop,
    isDragTarget,
  }) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const thumbW = 132;
    const thumbH = Math.round((page.height / page.width) * thumbW);

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (page.sourceDocId === 'blank' || page.sourcePageIndex < 0) {
        canvas.width = thumbW;
        canvas.height = thumbH;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, thumbW, thumbH);
        }
        return;
      }
      const doc = pdfDocs[page.sourceDocId];
      if (!doc) return;
      renderPdfPageToCanvas(
        doc,
        page.sourcePageIndex,
        thumbW,
        thumbH,
        page.rotation,
        canvas
      ).catch(() => {});
    }, [pdfDocs, page.sourceDocId, page.sourcePageIndex, page.rotation, thumbW, thumbH]);

    return (
      <div
        draggable
        onDragStart={() => onDragStart(index)}
        onDragOver={(e) => onDragOver(e, index)}
        onDrop={() => onDrop(index)}
        onClick={onSelect}
        className={`group relative rounded-lg p-2 cursor-pointer transition-colors border ${
          isDragTarget
            ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
            : isActive
            ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/30'
            : 'border-transparent hover:bg-slate-100 dark:hover:bg-slate-800/70'
        }`}
      >
        <div className="flex items-center justify-between mb-1.5 px-0.5">
          <div className="flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">
            <GripVertical className="w-3.5 h-3.5 text-slate-400 cursor-grab" />
            <span>Page {index + 1}</span>
          </div>
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
          >
            <button
              type="button"
              onClick={onRotate}
              title="Rotate 90° clockwise"
              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
            >
              <RotateCw className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={onDuplicate}
              title="Duplicate page"
              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
            >
              <Copy className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={onDelete}
              title="Delete page"
              className="p-1 rounded hover:bg-red-100 dark:hover:bg-red-950 text-red-600 dark:text-red-400"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="mx-auto bg-white shadow-sm ring-1 ring-slate-200 dark:ring-slate-700 overflow-hidden flex items-center justify-center">
          <canvas ref={canvasRef} className="block max-w-full" />
        </div>
      </div>
    );
  }
);
ThumbnailItem.displayName = 'ThumbnailItem';

interface LeftSidebarProps {
  pages: PageModel[];
  activePageId: string | null;
  pdfDocs: Record<string, PdfJsDocument>;
  outline: OutlineNode[];
  attachments: AttachmentInfo[];
  onSelectPage: (pageId: string) => void;
  onSelectPageIndex: (index: number) => void;
  onRotatePage: (pageId: string) => void;
  onDuplicatePage: (pageId: string) => void;
  onDeletePage: (pageId: string) => void;
  onReorderPages: (fromIdx: number, toIdx: number) => void;
  onInsertBlankPage: () => void;
  onOpenPageManager: () => void;
  isMobileDrawer?: boolean;
  onCloseDrawer?: () => void;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  pages,
  activePageId,
  pdfDocs,
  outline,
  attachments,
  onSelectPage,
  onSelectPageIndex,
  onRotatePage,
  onDuplicatePage,
  onDeletePage,
  onReorderPages,
  onInsertBlankPage,
  onOpenPageManager,
  isMobileDrawer = false,
  onCloseDrawer,
}) => {
  const [tab, setTab] = useState<'thumbnails' | 'outline' | 'attachments'>('thumbnails');
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);

  const renderOutlineNodes = (nodes: OutlineNode[], depth = 0) =>
    nodes.map((node, i) => (
      <div key={`${depth}-${i}-${node.title}`}>
        <button
          type="button"
          disabled={node.pageIndex === null}
          onClick={() => {
            if (node.pageIndex !== null) onSelectPageIndex(node.pageIndex);
          }}
          style={{ paddingLeft: 10 + depth * 12 }}
          className="w-full text-left py-1.5 pr-2 text-xs rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-between gap-2 disabled:opacity-50"
        >
          <span className="truncate">{node.title}</span>
          {node.pageIndex !== null && (
            <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
              {node.pageIndex + 1}
            </span>
          )}
        </button>
        {node.items.length > 0 && renderOutlineNodes(node.items, depth + 1)}
      </div>
    ));

  const downloadAttachment = (att: AttachmentInfo) => {
    const copy = new Uint8Array(att.content);
    const blob = new Blob([copy], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = att.name;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <aside
      className={
        isMobileDrawer
          ? 'w-full h-full bg-white dark:bg-slate-900 flex flex-col'
          : 'hidden lg:flex w-60 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex-col h-full'
      }
    >
      {isMobileDrawer && (
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between pt-mobile-safe">
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
            Pages, Outline & Files
          </span>
          <button
            type="button"
            onClick={onCloseDrawer}
            className="min-h-[36px] min-w-[36px] rounded-md flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
            aria-label="Close pages drawer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {/* Sidebar Tabs */}
      <div className="flex items-center border-b border-slate-200 dark:border-slate-800 px-2 pt-2 gap-1">
        <button
          type="button"
          onClick={() => setTab('thumbnails')}
          className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-t-md border-b-2 transition-colors whitespace-nowrap ${
            tab === 'thumbnails'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-slate-50 dark:bg-slate-800/50'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          Pages
        </button>
        <button
          type="button"
          onClick={() => setTab('outline')}
          className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-t-md border-b-2 transition-colors whitespace-nowrap ${
            tab === 'outline'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-slate-50 dark:bg-slate-800/50'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          Outline
        </button>
        <button
          type="button"
          onClick={() => setTab('attachments')}
          className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-t-md border-b-2 transition-colors whitespace-nowrap ${
            tab === 'attachments'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-slate-50 dark:bg-slate-800/50'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <Paperclip className="w-3.5 h-3.5" />
          Files
        </button>
      </div>

      {/* Sidebar Body */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {tab === 'thumbnails' && (
          <>
            <div className="flex items-center gap-1.5 pb-1.5">
              <button
                type="button"
                onClick={onInsertBlankPage}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 whitespace-nowrap"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                Blank Page
              </button>
              <button
                type="button"
                onClick={onOpenPageManager}
                className="px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 whitespace-nowrap"
              >
                Manage
              </button>
            </div>

            {pages.map((p, idx) => (
              <ThumbnailItem
                key={p.id}
                page={p}
                index={idx}
                isActive={p.id === activePageId}
                pdfDocs={pdfDocs}
                onSelect={() => onSelectPage(p.id)}
                onRotate={() => onRotatePage(p.id)}
                onDuplicate={() => onDuplicatePage(p.id)}
                onDelete={() => onDeletePage(p.id)}
                onDragStart={(i) => setDragFrom(i)}
                onDragOver={(e, i) => {
                  e.preventDefault();
                  setDragOver(i);
                }}
                onDrop={(toIdx) => {
                  if (dragFrom !== null && dragFrom !== toIdx) {
                    onReorderPages(dragFrom, toIdx);
                  }
                  setDragFrom(null);
                  setDragOver(null);
                }}
                isDragTarget={dragOver === idx && dragFrom !== idx}
              />
            ))}
          </>
        )}

        {tab === 'outline' && (
          <div>
            {outline.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 p-3 text-center">
                No document outline or bookmarks embedded in this PDF.
              </p>
            ) : (
              renderOutlineNodes(outline)
            )}
          </div>
        )}

        {tab === 'attachments' && (
          <div className="space-y-1.5">
            {attachments.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 p-3 text-center">
                No embedded file attachments found in this PDF.
              </p>
            ) : (
              attachments.map((att, idx) => (
                <div
                  key={`${att.name}-${idx}`}
                  className="flex items-center justify-between p-2 rounded-md border border-slate-200 dark:border-slate-800 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium truncate text-slate-800 dark:text-slate-200">
                      {att.name}
                    </div>
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      {(att.size / 1024).toFixed(1)} KB
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => downloadAttachment(att)}
                    className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-blue-600"
                    title="Download attachment"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
