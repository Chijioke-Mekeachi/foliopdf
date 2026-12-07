import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FilePlus2,
  Files,
  FolderOpen,
  RotateCw,
  Scissors,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { applyImageCrop, renderPdfPageToCanvas, type PdfJsDocument } from '../services/pdfEngine';
import {
  deleteSavedSignature,
  listSavedSignatures,
  saveSignatureItem,
  type SavedSignature,
} from '../services/storage';
import type { DocumentOverlays, ImageCrop, ImageObject, PageModel } from '../types/editor';

/* -------------------------------------------------------------------------- */
/* Signature Modal                                                            */
/* -------------------------------------------------------------------------- */
export const SignatureModal: React.FC<{
  onClose: () => void;
  onInsertSignature: (src: string, width: number, height: number) => void;
}> = ({ onClose, onInsertSignature }) => {
  const [mode, setMode] = useState<'draw' | 'type' | 'saved'>('draw');
  const [penColor, setPenColor] = useState('#0f172a');
  const [typedText, setTypedText] = useState('Alex Morgan');
  const [saved, setSaved] = useState<SavedSignature[]>([]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);

  useEffect(() => {
    listSavedSignatures().then(setSaved).catch(() => {});
  }, []);

  const clearCanvas = () => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx?.clearRect(0, 0, c.width, c.height);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current;
    if (!c) return;
    c.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const rect = c.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * c.width;
    const y = ((e.clientY - rect.top) / rect.height) * c.height;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.strokeStyle = penColor;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const c = canvasRef.current;
    if (!c) return;
    const rect = c.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * c.width;
    const y = ((e.clientY - rect.top) / rect.height) * c.height;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.lineTo(x, y);
      ctx.stroke();
    }
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
  };

  const buildDataUrl = (): string | null => {
    if (mode === 'draw') {
      const c = canvasRef.current;
      if (!c) return null;
      return c.toDataURL('image/png');
    }
    if (mode === 'type') {
      if (!typedText.trim()) return null;
      const off = document.createElement('canvas');
      off.width = 480;
      off.height = 140;
      const ctx = off.getContext('2d');
      if (!ctx) return null;
      ctx.font = 'italic 54px Georgia, serif';
      ctx.fillStyle = penColor;
      ctx.textBaseline = 'middle';
      ctx.fillText(typedText, 20, 72);
      return off.toDataURL('image/png');
    }
    return null;
  };

  const handleInsertAndOptionallySave = async (saveToLibrary: boolean) => {
    const src = buildDataUrl();
    if (!src) return;
    if (saveToLibrary) {
      const item: SavedSignature = {
        id: crypto.randomUUID(),
        label: mode === 'type' ? typedText : `Signature ${new Date().toLocaleDateString()}`,
        src,
        createdAt: Date.now(),
      };
      await saveSignatureItem(item);
      setSaved(await listSavedSignatures());
    }
    onInsertSignature(src, 180, 56);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Create & Insert Signature
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-3 flex gap-1 border-b border-slate-200 dark:border-slate-800">
          {(['draw', 'type', 'saved'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`px-3 py-2 text-xs font-medium border-b-2 capitalize ${
                mode === m
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {m === 'saved' ? `Saved (${saved.length})` : m}
            </button>
          ))}
        </div>

        <div className="p-5 space-y-4">
          {mode === 'draw' && (
            <>
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-slate-500">Ink:</span>
                  {['#0f172a', '#1d4ed8', '#dc2626'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setPenColor(c)}
                      style={{ backgroundColor: c }}
                      className={`w-5 h-5 rounded-full border ${
                        penColor === c ? 'ring-2 ring-blue-500 ring-offset-1' : 'border-slate-300'
                      }`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={clearCanvas}
                  className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  Clear Pad
                </button>
              </div>
              <canvas
                ref={canvasRef}
                width={480}
                height={160}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                style={{ touchAction: 'none' }}
                className="w-full h-40 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 cursor-crosshair"
              />
            </>
          )}

          {mode === 'type' && (
            <div className="space-y-3">
              <input
                type="text"
                value={typedText}
                onChange={(e) => setTypedText(e.target.value)}
                placeholder="Type your signature"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
              />
              <div
                style={{ fontFamily: 'Georgia, serif', color: penColor }}
                className="h-28 rounded-lg border border-slate-200 dark:border-slate-700 bg-white flex items-center justify-center text-3xl italic select-none"
              >
                {typedText || 'Preview'}
              </div>
            </div>
          )}

          {mode === 'saved' && (
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {saved.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">
                  No saved signatures yet. Draw or type one and click Save & Insert.
                </p>
              ) : (
                saved.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onInsertSignature(item.src, 180, 56);
                        onClose();
                      }}
                      className="flex items-center gap-3 flex-1 text-left"
                    >
                      <img
                        src={item.src}
                        alt={item.label}
                        className="h-10 w-32 object-contain bg-white rounded border border-slate-200 p-1"
                      />
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                        {item.label}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteSavedSignature(item.id);
                        setSaved(await listSavedSignatures());
                      }}
                      className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {mode !== 'saved' && (
          <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => handleInsertAndOptionallySave(true)}
              className="px-3 py-1.5 rounded-md text-xs font-medium border border-blue-600 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950"
            >
              Save & Insert
            </button>
            <button
              type="button"
              onClick={() => handleInsertAndOptionallySave(false)}
              className="px-4 py-1.5 rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700"
            >
              Insert
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Image Crop Modal                                                           */
/* -------------------------------------------------------------------------- */
export const CropImageModal: React.FC<{
  image: ImageObject;
  onClose: () => void;
  onApply: (newSrc: string, crop: ImageCrop, newWidth: number, newHeight: number) => void;
}> = ({ image, onClose, onApply }) => {
  const [crop, setCrop] = useState<ImageCrop>(
    image.crop ?? { x: 0, y: 0, width: 1, height: 1 }
  );

  const handleConfirm = async () => {
    const newSrc = await applyImageCrop(image.originalSrc, crop, image.mimeType);
    const ratio = (image.naturalWidth * crop.width) / Math.max(1, image.naturalHeight * crop.height);
    const newW = image.width;
    const newH = Math.max(20, newW / Math.max(0.1, ratio));
    onApply(newSrc, crop, newW, newH);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Crop Image</h2>
          <button type="button" onClick={onClose} className="p-1 rounded text-slate-500">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div className="relative mx-auto w-72 h-52 bg-slate-100 dark:bg-slate-950 rounded border border-slate-200 dark:border-slate-800 flex items-center justify-center overflow-hidden">
            <img
              src={image.originalSrc}
              alt="Crop preview"
              className="max-w-full max-h-full object-contain"
            />
            <div
              style={{
                left: `${crop.x * 100}%`,
                top: `${crop.y * 100}%`,
                width: `${crop.width * 100}%`,
                height: `${crop.height * 100}%`,
              }}
              className="absolute border-2 border-blue-600 bg-blue-500/10 pointer-events-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="flex justify-between text-slate-500 mb-1">
                <span>Left Inset</span>
                <span className="tabular-nums">{Math.round(crop.x * 100)}%</span>
              </label>
              <input
                type="range"
                min={0}
                max={0.75}
                step={0.02}
                value={crop.x}
                onChange={(e) => {
                  const nx = Number(e.target.value);
                  setCrop((c) => ({ ...c, x: nx, width: Math.min(c.width, 1 - nx) }));
                }}
                className="w-full accent-blue-600"
              />
            </div>
            <div>
              <label className="flex justify-between text-slate-500 mb-1">
                <span>Top Inset</span>
                <span className="tabular-nums">{Math.round(crop.y * 100)}%</span>
              </label>
              <input
                type="range"
                min={0}
                max={0.75}
                step={0.02}
                value={crop.y}
                onChange={(e) => {
                  const ny = Number(e.target.value);
                  setCrop((c) => ({ ...c, y: ny, height: Math.min(c.height, 1 - ny) }));
                }}
                className="w-full accent-blue-600"
              />
            </div>
            <div>
              <label className="flex justify-between text-slate-500 mb-1">
                <span>Crop Width</span>
                <span className="tabular-nums">{Math.round(crop.width * 100)}%</span>
              </label>
              <input
                type="range"
                min={0.15}
                max={1 - crop.x}
                step={0.02}
                value={crop.width}
                onChange={(e) => setCrop((c) => ({ ...c, width: Number(e.target.value) }))}
                className="w-full accent-blue-600"
              />
            </div>
            <div>
              <label className="flex justify-between text-slate-500 mb-1">
                <span>Crop Height</span>
                <span className="tabular-nums">{Math.round(crop.height * 100)}%</span>
              </label>
              <input
                type="range"
                min={0.15}
                max={1 - crop.y}
                step={0.02}
                value={crop.height}
                onChange={(e) => setCrop((c) => ({ ...c, height: Number(e.target.value) }))}
                className="w-full accent-blue-600"
              />
            </div>
          </div>
        </div>
        <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setCrop({ x: 0, y: 0, width: 1, height: 1 })}
            className="px-3 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 mr-auto"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="px-4 py-1.5 rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700"
          >
            Apply Crop
          </button>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Page Manager Modal (Reorder, Rotate, Delete, Extract, Merge, Split)        */
/* -------------------------------------------------------------------------- */
const MiniGridThumb: React.FC<{
  page: PageModel;
  pdfDocs: Record<string, PdfJsDocument>;
}> = ({ page, pdfDocs }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const w = 110;
  const h = Math.round((page.height / page.width) * w);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    if (page.sourceDocId === 'blank' || page.sourcePageIndex < 0) {
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, w, h);
      }
      return;
    }
    const doc = pdfDocs[page.sourceDocId];
    if (!doc) return;
    renderPdfPageToCanvas(doc, page.sourcePageIndex, w, h, page.rotation, c).catch(() => {});
  }, [pdfDocs, page.sourceDocId, page.sourcePageIndex, page.rotation, w, h]);

  return <canvas ref={ref} className="block max-w-full bg-white shadow-xs border border-slate-200" />;
};

export const PageManagerModal: React.FC<{
  pages: PageModel[];
  pdfDocs: Record<string, PdfJsDocument>;
  onClose: () => void;
  onReorder: (fromIdx: number, toIdx: number) => void;
  onRotateSelected: (ids: string[]) => void;
  onDeleteSelected: (ids: string[]) => void;
  onDuplicatePage: (id: string) => void;
  onInsertBlank: () => void;
  onMergeFiles: (files: FileList) => void;
  onExtractSelected: (indices: number[]) => void;
  onSplitRange: (startPage1: number, endPage1: number) => void;
}> = ({
  pages,
  pdfDocs,
  onClose,
  onReorder,
  onRotateSelected,
  onDeleteSelected,
  onDuplicatePage,
  onInsertBlank,
  onMergeFiles,
  onExtractSelected,
  onSplitRange,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [splitStart, setSplitStart] = useState(1);
  const [splitEnd, setSplitEnd] = useState(Math.max(1, pages.length));
  const mergeInputRef = useRef<HTMLInputElement>(null);

  const toggleId = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]));
  };

  const selectedIndices = pages
    .map((p, idx) => (selectedIds.includes(p.id) ? idx : -1))
    .filter((i) => i >= 0);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-5xl max-h-[88vh] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Page Management & Document Assembly
            </h2>
            <p className="text-xs text-slate-500">
              Drag pages to reorder · Select multiple pages to rotate, delete, extract, or split
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded text-slate-500 hover:text-slate-800">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Action Bar */}
        <div className="px-5 py-2.5 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() =>
              setSelectedIds(selectedIds.length === pages.length ? [] : pages.map((p) => p.id))
            }
            className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-medium"
          >
            {selectedIds.length === pages.length ? 'Deselect All' : 'Select All'}
          </button>
          <button
            type="button"
            disabled={selectedIds.length === 0}
            onClick={() => onRotateSelected(selectedIds)}
            className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 inline-flex items-center gap-1 disabled:opacity-40"
          >
            <RotateCw className="w-3.5 h-3.5" />
            Rotate ({selectedIds.length})
          </button>
          <button
            type="button"
            disabled={selectedIds.length === 0 || selectedIds.length >= pages.length}
            onClick={() => {
              onDeleteSelected(selectedIds);
              setSelectedIds([]);
            }}
            className="px-2.5 py-1.5 rounded border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 bg-white dark:bg-slate-900 inline-flex items-center gap-1 disabled:opacity-40"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete ({selectedIds.length})
          </button>
          <button
            type="button"
            disabled={selectedIndices.length === 0}
            onClick={() => onExtractSelected(selectedIndices)}
            className="px-2.5 py-1.5 rounded border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 bg-white dark:bg-slate-900 inline-flex items-center gap-1 disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            Extract to PDF
          </button>

          <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 mx-1" />

          <button
            type="button"
            onClick={onInsertBlank}
            className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 inline-flex items-center gap-1"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            Insert Blank Page
          </button>

          <input
            ref={mergeInputRef}
            type="file"
            accept="application/pdf"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onMergeFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />
          <button
            type="button"
            onClick={() => mergeInputRef.current?.click()}
            className="px-2.5 py-1.5 rounded bg-blue-600 text-white hover:bg-blue-700 inline-flex items-center gap-1 font-medium"
          >
            <Files className="w-3.5 h-3.5" />
            Merge / Insert PDF
          </button>

          {/* Split Range */}
          <div className="ml-auto flex items-center gap-1.5">
            <span className="text-slate-500">Split pages:</span>
            <input
              type="number"
              min={1}
              max={pages.length}
              value={splitStart}
              onChange={(e) => setSplitStart(Math.max(1, Number(e.target.value) || 1))}
              className="w-12 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1 text-center tabular-nums"
            />
            <span>to</span>
            <input
              type="number"
              min={1}
              max={pages.length}
              value={splitEnd}
              onChange={(e) => setSplitEnd(Math.min(pages.length, Number(e.target.value) || pages.length))}
              className="w-12 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1 text-center tabular-nums"
            />
            <button
              type="button"
              onClick={() => onSplitRange(splitStart, splitEnd)}
              className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 font-medium"
            >
              <Scissors className="w-3.5 h-3.5" />
              Split PDF
            </button>
          </div>
        </div>

        {/* Pages Grid */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-4">
          {pages.map((p, idx) => {
            const isSel = selectedIds.includes(p.id);
            return (
              <div
                key={p.id}
                draggable
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIdx !== null && dragIdx !== idx) onReorder(dragIdx, idx);
                  setDragIdx(null);
                }}
                onClick={() => toggleId(p.id)}
                className={`group relative rounded-lg p-3 border cursor-pointer flex flex-col items-center gap-2 transition-colors ${
                  isSel
                    ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <div className="w-full flex items-center justify-between text-xs">
                  <span className="font-medium tabular-nums">Page {idx + 1}</span>
                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => onDuplicatePage(p.id)}
                      title="Duplicate"
                      className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 opacity-0 group-hover:opacity-100"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    <span
                      onClick={() => toggleId(p.id)}
                      className={`w-4 h-4 rounded border flex items-center justify-center ${
                        isSel
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {isSel && <Check className="w-3 h-3" />}
                    </span>
                  </div>
                </div>
                <MiniGridThumb page={p} pdfDocs={pdfDocs} />
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {Math.round(p.width)}×{Math.round(p.height)} pt
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Document Overlays Modal (Headers, Footers, Page Numbers, Watermark)        */
/* -------------------------------------------------------------------------- */
export const OverlaysModal: React.FC<{
  overlays: DocumentOverlays;
  onClose: () => void;
  onSave: (next: DocumentOverlays) => void;
}> = ({ overlays, onClose, onSave }) => {
  const [draft, setDraft] = useState<DocumentOverlays>(() => structuredClone(overlays));

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-xl rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Headers, Footers, Page Numbers & Watermark
          </h2>
          <button type="button" onClick={onClose} className="p-1 text-slate-500">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[70vh] overflow-y-auto text-xs">
          {/* Header */}
          <div className="space-y-2 pb-4 border-b border-slate-200 dark:border-slate-800">
            <label className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
              <input
                type="checkbox"
                checked={draft.header.enabled}
                onChange={(e) =>
                  setDraft({ ...draft, header: { ...draft.header, enabled: e.target.checked } })
                }
                className="accent-blue-600"
              />
              Enable Header
            </label>
            {draft.header.enabled && (
              <div className="grid grid-cols-3 gap-2">
                <input
                  placeholder="Left text"
                  value={draft.header.left}
                  onChange={(e) =>
                    setDraft({ ...draft, header: { ...draft.header, left: e.target.value } })
                  }
                  className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5"
                />
                <input
                  placeholder="Center text"
                  value={draft.header.center}
                  onChange={(e) =>
                    setDraft({ ...draft, header: { ...draft.header, center: e.target.value } })
                  }
                  className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5"
                />
                <input
                  placeholder="Right text"
                  value={draft.header.right}
                  onChange={(e) =>
                    setDraft({ ...draft, header: { ...draft.header, right: e.target.value } })
                  }
                  className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5"
                />
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="space-y-2 pb-4 border-b border-slate-200 dark:border-slate-800">
            <label className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
              <input
                type="checkbox"
                checked={draft.footer.enabled}
                onChange={(e) =>
                  setDraft({ ...draft, footer: { ...draft.footer, enabled: e.target.checked } })
                }
                className="accent-blue-600"
              />
              Enable Footer
            </label>
            {draft.footer.enabled && (
              <div className="grid grid-cols-3 gap-2">
                <input
                  placeholder="Left text"
                  value={draft.footer.left}
                  onChange={(e) =>
                    setDraft({ ...draft, footer: { ...draft.footer, left: e.target.value } })
                  }
                  className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5"
                />
                <input
                  placeholder="Center text"
                  value={draft.footer.center}
                  onChange={(e) =>
                    setDraft({ ...draft, footer: { ...draft.footer, center: e.target.value } })
                  }
                  className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5"
                />
                <input
                  placeholder="Right text"
                  value={draft.footer.right}
                  onChange={(e) =>
                    setDraft({ ...draft, footer: { ...draft.footer, right: e.target.value } })
                  }
                  className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5"
                />
              </div>
            )}
          </div>

          {/* Page Numbers */}
          <div className="space-y-2 pb-4 border-b border-slate-200 dark:border-slate-800">
            <label className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
              <input
                type="checkbox"
                checked={draft.pageNumbers.enabled}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    pageNumbers: { ...draft.pageNumbers, enabled: e.target.checked },
                  })
                }
                className="accent-blue-600"
              />
              Enable Page Numbers
            </label>
            {draft.pageNumbers.enabled && (
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={draft.pageNumbers.position}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      pageNumbers: {
                        ...draft.pageNumbers,
                        position: e.target.value as DocumentOverlays['pageNumbers']['position'],
                      },
                    })
                  }
                  className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5"
                >
                  <option value="bottom-center">Bottom Center</option>
                  <option value="bottom-right">Bottom Right</option>
                  <option value="bottom-left">Bottom Left</option>
                  <option value="top-center">Top Center</option>
                  <option value="top-right">Top Right</option>
                </select>
                <select
                  value={draft.pageNumbers.format}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      pageNumbers: {
                        ...draft.pageNumbers,
                        format: e.target.value as DocumentOverlays['pageNumbers']['format'],
                      },
                    })
                  }
                  className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5"
                >
                  <option value="n">1, 2, 3...</option>
                  <option value="page-n">Page 1</option>
                  <option value="n-of-total">Page 1 of N</option>
                </select>
                <input
                  type="number"
                  min={1}
                  value={draft.pageNumbers.startFrom}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      pageNumbers: {
                        ...draft.pageNumbers,
                        startFrom: Math.max(1, Number(e.target.value) || 1),
                      },
                    })
                  }
                  className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 tabular-nums"
                />
              </div>
            )}
          </div>

          {/* Watermark */}
          <div className="space-y-2">
            <label className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
              <input
                type="checkbox"
                checked={draft.watermark.enabled}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    watermark: { ...draft.watermark, enabled: e.target.checked },
                  })
                }
                className="accent-blue-600"
              />
              Enable Diagonal Watermark
            </label>
            {draft.watermark.enabled && (
              <div className="grid grid-cols-3 gap-2 items-center">
                <input
                  placeholder="Watermark text"
                  value={draft.watermark.text}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      watermark: { ...draft.watermark, text: e.target.value },
                    })
                  }
                  className="col-span-2 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5"
                />
                <input
                  type="number"
                  min={18}
                  max={120}
                  value={draft.watermark.fontSize}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      watermark: { ...draft.watermark, fontSize: Number(e.target.value) || 48 },
                    })
                  }
                  className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 tabular-nums"
                />
              </div>
            )}
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(draft);
              onClose();
            }}
            className="px-4 py-1.5 rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700"
          >
            Apply to Document
          </button>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Hyperlink Modal                                                            */
/* -------------------------------------------------------------------------- */
export const LinkModal: React.FC<{
  onClose: () => void;
  onConfirm: (url: string, label: string) => void;
}> = ({ onClose, onConfirm }) => {
  const [url, setUrl] = useState('https://');
  const [label, setLabel] = useState('');

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold">Add PDF Hyperlink</h2>
          <button type="button" onClick={onClose} className="p-1 text-slate-500">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-3 text-xs">
          <div>
            <label className="block text-slate-500 mb-1">Destination URL</label>
            <input
              autoFocus
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com"
              className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Display Label (optional)</label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Visit link"
              className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2"
            />
          </div>
        </div>
        <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!url.trim()}
            onClick={() => {
              onConfirm(url.trim(), label.trim());
              onClose();
            }}
            className="px-4 py-1.5 rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            Insert Link
          </button>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Local Sessions / Open File Modal                                           */
/* -------------------------------------------------------------------------- */
export const SessionsModal: React.FC<{
  sessions: Array<{ id: string; name: string; updatedAt: number; pageCount: number }>;
  onClose: () => void;
  onLoadSession: (id: string) => void;
  onDeleteSession: (id: string) => void;
  onUploadPdf: () => void;
  onCreateBlankPdf: () => void;
  onLoadSamplePdf: () => void;
}> = ({
  sessions,
  onClose,
  onLoadSession,
  onDeleteSession,
  onUploadPdf,
  onCreateBlankPdf,
  onLoadSamplePdf,
}) => {
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold">Documents & Local Saved Sessions</h2>
          <button type="button" onClick={onClose} className="p-1 text-slate-500">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-4 text-xs">
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onUploadPdf();
              }}
              className="py-2.5 px-3 rounded-lg bg-blue-600 text-white hover:bg-blue-700 font-medium flex items-center justify-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload PDF
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onCreateBlankPdf();
              }}
              className="py-2.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium flex items-center justify-center gap-1.5"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              New Blank PDF
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onLoadSamplePdf();
              }}
              className="py-2.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium flex items-center justify-center gap-1.5"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Sample PDF
            </button>
          </div>

          <div className="space-y-2">
            <h3 className="font-semibold text-slate-700 dark:text-slate-300">
              Saved in Browser (IndexedDB)
            </h3>
            {sessions.length === 0 ? (
              <p className="text-slate-500 py-4 text-center">
                No locally saved editing sessions yet.
              </p>
            ) : (
              <div className="max-h-60 overflow-y-auto space-y-1.5">
                {sessions.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onLoadSession(s.id);
                        onClose();
                      }}
                      className="text-left flex-1 min-w-0"
                    >
                      <div className="font-medium truncate text-slate-900 dark:text-slate-100">
                        {s.name}
                      </div>
                      <div className="text-[11px] text-slate-400 tabular-nums">
                        {s.pageCount} pages · Saved {new Date(s.updatedAt).toLocaleString()}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSession(s.id)}
                      className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950 rounded"
                      title="Delete saved session"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

