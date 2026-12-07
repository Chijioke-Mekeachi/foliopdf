import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ExternalLink,
  MessageSquare,
  RotateCw,
  ScanText,
  Trash2,
} from 'lucide-react';
import {
  extractSelectableText,
  renderPdfPageToCanvas,
  type PdfJsDocument,
} from '../services/pdfEngine';
import type {
  CommentObject,
  DocumentOverlays,
  DrawingSettings,
  ExtractedTextItem,
  ImageObject,
  LinkObject,
  PageModel,
  PageObject,
  ShapeObject,
  StrokeObject,
  StrokePoint,
  TextDefaultSettings,
  TextObject,
  ToolType,
} from '../types/editor';

interface PageCanvasProps {
  page: PageModel;
  pageIndex: number;
  totalPages: number;
  zoom: number;
  pdfDocs: Record<string, PdfJsDocument>;
  overlays: DocumentOverlays;
  activeTool: ToolType;
  selectedObjectId: string | null;
  drawingSettings: DrawingSettings;
  textDefaults: TextDefaultSettings;
  onSelectPage: (pageId: string) => void;
  onSelectObject: (pageId: string, objectId: string | null) => void;
  onAddObject: (pageId: string, obj: PageObject, commitHistory?: boolean) => void;
  onUpdateObject: (
    pageId: string,
    objectId: string,
    patch: Partial<PageObject>,
    commitHistory?: boolean
  ) => void;
  onDeleteObject: (pageId: string, objectId: string) => void;
  onContextMenu: (
    e: React.MouseEvent,
    pageId: string,
    pdfCoords: { x: number; y: number },
    objectId: string | null
  ) => void;
  onRequestImageUploadAt: (pageId: string, x: number, y: number) => void;
  onRequestSignatureAt: (pageId: string, x: number, y: number) => void;
  onRequestLinkAt: (pageId: string, rect: { x: number; y: number; width: number; height: number }) => void;
  onRunOcr: (pageId: string) => void;
  onImageDrop: (pageId: string, file: File, x: number, y: number) => void;
}

function buildSmoothPath(points: StrokePoint[], zoom: number): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0];
    return `M ${p.x * zoom} ${p.y * zoom} L ${p.x * zoom + 0.1} ${p.y * zoom + 0.1}`;
  }
  let d = `M ${points[0].x * zoom} ${points[0].y * zoom}`;
  for (let i = 1; i < points.length - 1; i++) {
    const midX = ((points[i].x + points[i + 1].x) / 2) * zoom;
    const midY = ((points[i].y + points[i + 1].y) / 2) * zoom;
    d += ` Q ${points[i].x * zoom} ${points[i].y * zoom}, ${midX} ${midY}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x * zoom} ${last.y * zoom}`;
  return d;
}

function pointNearStroke(pt: { x: number; y: number }, stroke: StrokeObject, threshold = 10): boolean {
  const r = Math.max(threshold, stroke.strokeWidth + 4);
  for (const p of stroke.points) {
    if (Math.hypot(p.x - pt.x, p.y - pt.y) <= r) return true;
  }
  return false;
}

function pointInsideObject(pt: { x: number; y: number }, obj: PageObject): boolean {
  if (obj.type === 'stroke') return pointNearStroke(pt, obj);
  if (obj.type === 'comment') {
    return pt.x >= obj.x && pt.x <= obj.x + 24 && pt.y >= obj.y && pt.y <= obj.y + 24;
  }
  return pt.x >= obj.x && pt.x <= obj.x + obj.width && pt.y >= obj.y && pt.y <= obj.y + obj.height;
}

export const PageCanvas: React.FC<PageCanvasProps> = React.memo(
  ({
    page,
    pageIndex,
    totalPages,
    zoom,
    pdfDocs,
    overlays,
    activeTool,
    selectedObjectId,
    drawingSettings,
    textDefaults,
    onSelectPage,
    onSelectObject,
    onAddObject,
    onUpdateObject,
    onDeleteObject,
    onContextMenu,
    onRequestImageUploadAt,
    onRequestSignatureAt,
    onRequestLinkAt,
    onRunOcr,
    onImageDrop,
  }) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const pdfCanvasRef = useRef<HTMLCanvasElement>(null);

    const [isVisible, setIsVisible] = useState(pageIndex < 3);
    const [extractedText, setExtractedText] = useState<ExtractedTextItem[]>([]);
    const [textChecked, setTextChecked] = useState(false);
    const [editingTextId, setEditingTextId] = useState<string | null>(null);
    const [openCommentId, setOpenCommentId] = useState<string | null>(null);

    // Active drawing / drag state
    const [draftStroke, setDraftStroke] = useState<StrokeObject | null>(null);
    const [draftRect, setDraftRect] = useState<{
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    } | null>(null);
    const [isErasing, setIsErasing] = useState(false);

    // Drag / resize / rotate existing object state
    const interactionRef = useRef<{
      mode: 'move' | 'resize' | 'rotate';
      objectId: string;
      handle?: string;
      startMouseX: number;
      startMouseY: number;
      origX: number;
      origY: number;
      origW: number;
      origH: number;
      origRot: number;
      lockAspect: boolean;
    } | null>(null);

    const pixelWidth = Math.round(page.width * zoom);
    const pixelHeight = Math.round(page.height * zoom);

    // Lazy visibility observation for performance on multi-page PDFs
    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const obs = new IntersectionObserver(
        (entries) => {
          if (entries[0]?.isIntersecting) {
            setIsVisible(true);
          }
        },
        { rootMargin: '500px 0px' }
      );
      obs.observe(el);
      return () => obs.disconnect();
    }, []);

    // Render PDF page onto background canvas whenever visible, zoom, size, or rotation changes
    useEffect(() => {
      if (!isVisible) return;
      const canvas = pdfCanvasRef.current;
      if (!canvas) return;

      if (page.sourceDocId === 'blank' || page.sourcePageIndex < 0) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.max(1, Math.round(pixelWidth * dpr));
        canvas.height = Math.max(1, Math.round(pixelHeight * dpr));
        canvas.style.width = `${pixelWidth}px`;
        canvas.style.height = `${pixelHeight}px`;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        return;
      }

      const doc = pdfDocs[page.sourceDocId];
      if (!doc) return;

      let cancelled = false;
      renderPdfPageToCanvas(
        doc,
        page.sourcePageIndex,
        pixelWidth,
        pixelHeight,
        page.rotation,
        canvas
      ).catch((err) => {
        if (!cancelled) console.error('Render error:', err);
      });

      return () => {
        cancelled = true;
      };
    }, [
      isVisible,
      pdfDocs,
      page.sourceDocId,
      page.sourcePageIndex,
      page.rotation,
      pixelWidth,
      pixelHeight,
    ]);

    // Extract selectable text for existing PDF text editing
    useEffect(() => {
      if (!isVisible) return;
      if (page.sourceDocId === 'blank' || page.sourcePageIndex < 0) {
        setExtractedText([]);
        setTextChecked(true);
        return;
      }
      const doc = pdfDocs[page.sourceDocId];
      if (!doc) return;
      let cancelled = false;
      extractSelectableText(doc, page)
        .then((items) => {
          if (!cancelled) {
            setExtractedText(items);
            setTextChecked(true);
          }
        })
        .catch(() => {
          if (!cancelled) setTextChecked(true);
        });
      return () => {
        cancelled = true;
      };
    }, [isVisible, pdfDocs, page.sourceDocId, page.sourcePageIndex, page.rotation, page.width, page.height]);

    const toPdfCoords = useCallback(
      (clientX: number, clientY: number): { x: number; y: number } => {
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return { x: 0, y: 0 };
        return {
          x: Math.max(0, Math.min(page.width, (clientX - rect.left) / zoom)),
          y: Math.max(0, Math.min(page.height, (clientY - rect.top) / zoom)),
        };
      },
      [page.width, page.height, zoom]
    );

    const eraseAtPoint = useCallback(
      (pt: { x: number; y: number }) => {
        for (let i = page.objects.length - 1; i >= 0; i--) {
          const obj = page.objects[i];
          if (pointInsideObject(pt, obj)) {
            onDeleteObject(page.id, obj.id);
            break;
          }
        }
      },
      [page.id, page.objects, onDeleteObject]
    );

    const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      onSelectPage(page.id);

      const pt = toPdfCoords(e.clientX, e.clientY);

      if (activeTool === 'hand') {
        return; // Handled by workspace scroll container
      }

      if (activeTool === 'select') {
        onSelectObject(page.id, null);
        setEditingTextId(null);
        return;
      }

      if (activeTool === 'eraser') {
        e.currentTarget.setPointerCapture(e.pointerId);
        setIsErasing(true);
        eraseAtPoint(pt);
        return;
      }

      if (activeTool === 'pen' || activeTool === 'pencil' || activeTool === 'highlighter') {
        e.currentTarget.setPointerCapture(e.pointerId);
        const strokeWidth =
          activeTool === 'highlighter'
            ? Math.max(12, drawingSettings.strokeWidth * 3.5)
            : activeTool === 'pencil'
            ? Math.max(1, drawingSettings.strokeWidth * 0.65)
            : drawingSettings.strokeWidth;
        const opacity =
          activeTool === 'highlighter'
            ? Math.min(0.45, drawingSettings.opacity)
            : drawingSettings.opacity;
        setDraftStroke({
          id: crypto.randomUUID(),
          type: 'stroke',
          tool: activeTool,
          points: [{ x: pt.x, y: pt.y, pressure: e.pressure || 0.5 }],
          color: drawingSettings.color,
          strokeWidth,
          opacity,
        });
        return;
      }

      if (activeTool === 'shape' || activeTool === 'whiteout' || activeTool === 'link') {
        e.currentTarget.setPointerCapture(e.pointerId);
        setDraftRect({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
        return;
      }

      if (activeTool === 'text') {
        const newText: TextObject = {
          id: crypto.randomUUID(),
          type: 'text',
          x: Math.min(page.width - 180, Math.max(8, pt.x)),
          y: Math.min(page.height - 44, Math.max(8, pt.y)),
          width: 220,
          height: 54,
          content: 'Type text here',
          ...textDefaults,
          opacity: 1,
        };
        onAddObject(page.id, newText, true);
        onSelectObject(page.id, newText.id);
        setEditingTextId(newText.id);
        return;
      }

      if (activeTool === 'image') {
        onRequestImageUploadAt(page.id, pt.x, pt.y);
        return;
      }

      if (activeTool === 'signature') {
        onRequestSignatureAt(page.id, pt.x, pt.y);
        return;
      }

      if (activeTool === 'comment') {
        const newComment: CommentObject = {
          id: crypto.randomUUID(),
          type: 'comment',
          x: pt.x,
          y: pt.y,
          author: 'Reviewer',
          text: '',
          color: '#fef08a',
          createdAt: Date.now(),
        };
        onAddObject(page.id, newComment, true);
        onSelectObject(page.id, newComment.id);
        setOpenCommentId(newComment.id);
        return;
      }

      if (activeTool === 'stamp') {
        const stampW = 160;
        const stampH = 44;
        onAddObject(
          page.id,
          {
            id: crypto.randomUUID(),
            type: 'stamp',
            x: Math.max(8, Math.min(page.width - stampW - 8, pt.x - stampW / 2)),
            y: Math.max(8, Math.min(page.height - stampH - 8, pt.y - stampH / 2)),
            width: stampW,
            height: stampH,
            text: drawingSettings.stampText,
            color: drawingSettings.stampColor,
            rotation: -12,
            opacity: 0.85,
          },
          true
        );
      }
    };

    const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      const pt = toPdfCoords(e.clientX, e.clientY);

      if (isErasing) {
        eraseAtPoint(pt);
        return;
      }

      if (draftStroke) {
        setDraftStroke((prev) => {
          if (!prev) return null;
          const last = prev.points[prev.points.length - 1];
          if (last && Math.hypot(last.x - pt.x, last.y - pt.y) < 1.2) return prev;
          return {
            ...prev,
            points: [...prev.points, { x: pt.x, y: pt.y, pressure: e.pressure || 0.5 }],
          };
        });
        return;
      }

      if (draftRect) {
        setDraftRect((prev) => (prev ? { ...prev, x2: pt.x, y2: pt.y } : null));
        return;
      }

      if (interactionRef.current) {
        const st = interactionRef.current;
        const dx = (e.clientX - st.startMouseX) / zoom;
        const dy = (e.clientY - st.startMouseY) / zoom;

        if (st.mode === 'move') {
          onUpdateObject(
            page.id,
            st.objectId,
            {
              x: Math.max(0, Math.min(page.width - st.origW, st.origX + dx)),
              y: Math.max(0, Math.min(page.height - st.origH, st.origY + dy)),
            },
            false
          );
        } else if (st.mode === 'resize' && st.handle) {
          let nx = st.origX;
          let ny = st.origY;
          let nw = st.origW;
          let nh = st.origH;

          if (st.handle.includes('e')) nw = Math.max(16, st.origW + dx);
          if (st.handle.includes('s')) nh = Math.max(16, st.origH + dy);
          if (st.handle.includes('w')) {
            const nextW = Math.max(16, st.origW - dx);
            nx = st.origX + (st.origW - nextW);
            nw = nextW;
          }
          if (st.handle.includes('n')) {
            const nextH = Math.max(16, st.origH - dy);
            ny = st.origY + (st.origH - nextH);
            nh = nextH;
          }

          if (st.lockAspect && st.origW > 0 && st.origH > 0) {
            const ratio = st.origW / st.origH;
            if (st.handle === 'e' || st.handle === 'w') {
              nh = nw / ratio;
            } else {
              nw = nh * ratio;
            }
          }

          onUpdateObject(page.id, st.objectId, { x: nx, y: ny, width: nw, height: nh }, false);
        } else if (st.mode === 'rotate') {
          const rect = containerRef.current?.getBoundingClientRect();
          if (rect) {
            const cx = rect.left + (st.origX + st.origW / 2) * zoom;
            const cy = rect.top + (st.origY + st.origH / 2) * zoom;
            const angle = (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI + 90;
            onUpdateObject(page.id, st.objectId, { rotation: Math.round(angle) }, false);
          }
        }
      }
    };

    const handleCanvasPointerUp = () => {
      if (isErasing) {
        setIsErasing(false);
        return;
      }

      if (draftStroke) {
        if (draftStroke.points.length >= 2) {
          onAddObject(page.id, draftStroke, true);
        }
        setDraftStroke(null);
        return;
      }

      if (draftRect) {
        const x = Math.min(draftRect.x1, draftRect.x2);
        const y = Math.min(draftRect.y1, draftRect.y2);
        const width = Math.max(24, Math.abs(draftRect.x2 - draftRect.x1));
        const height = Math.max(18, Math.abs(draftRect.y2 - draftRect.y1));

        if (activeTool === 'shape') {
          const isLineLike =
            drawingSettings.shapeKind === 'line' || drawingSettings.shapeKind === 'arrow';
          const shapeObj: ShapeObject = {
            id: crypto.randomUUID(),
            type: 'shape',
            shape: drawingSettings.shapeKind,
            x,
            y,
            width,
            height,
            x1: isLineLike ? draftRect.x1 : undefined,
            y1: isLineLike ? draftRect.y1 : undefined,
            x2: isLineLike
              ? Math.hypot(draftRect.x2 - draftRect.x1, draftRect.y2 - draftRect.y1) < 10
                ? draftRect.x1 + 100
                : draftRect.x2
              : undefined,
            y2: isLineLike
              ? Math.hypot(draftRect.x2 - draftRect.x1, draftRect.y2 - draftRect.y1) < 10
                ? draftRect.y1
                : draftRect.y2
              : undefined,
            strokeColor: drawingSettings.color,
            fillColor: drawingSettings.shapeFillColor,
            strokeWidth: drawingSettings.strokeWidth,
            opacity: drawingSettings.opacity,
            rotation: 0,
          };
          onAddObject(page.id, shapeObj, true);
          onSelectObject(page.id, shapeObj.id);
        } else if (activeTool === 'whiteout') {
          const wo = {
            id: crypto.randomUUID(),
            type: 'whiteout' as const,
            x,
            y,
            width,
            height,
            color: drawingSettings.whiteoutColor,
          };
          onAddObject(page.id, wo, true);
          onSelectObject(page.id, wo.id);
        } else if (activeTool === 'link') {
          onRequestLinkAt(page.id, { x, y, width: Math.max(60, width), height: Math.max(22, height) });
        }
        setDraftRect(null);
        return;
      }

      if (interactionRef.current) {
        const st = interactionRef.current;
        interactionRef.current = null;
        // Commit final move/resize/rotate to undo stack
        const current = page.objects.find((o) => o.id === st.objectId);
        if (current) {
          onUpdateObject(page.id, st.objectId, current, true);
        }
      }
    };

    const startObjectInteraction = (
      e: React.PointerEvent,
      obj: PageObject,
      mode: 'move' | 'resize' | 'rotate',
      handle?: string
    ) => {
      if (activeTool === 'eraser') return;
      e.stopPropagation();
      onSelectPage(page.id);
      onSelectObject(page.id, obj.id);

      if ('x' in obj && 'y' in obj) {
        const w = 'width' in obj ? obj.width : 24;
        const h = 'height' in obj ? obj.height : 24;
        const rot = 'rotation' in obj ? obj.rotation : 0;
        const lockAspect = obj.type === 'image' ? (obj as ImageObject).lockAspectRatio : false;

        interactionRef.current = {
          mode,
          objectId: obj.id,
          handle,
          startMouseX: e.clientX,
          startMouseY: e.clientY,
          origX: obj.x,
          origY: obj.y,
          origW: w,
          origH: h,
          origRot: rot,
          lockAspect,
        };
      }
    };

    // Convert an existing PDF text span into a whiteout mask + editable TextObject
    const handleEditExistingText = (item: ExtractedTextItem) => {
      onSelectPage(page.id);
      const whiteoutId = crypto.randomUUID();
      const textId = crypto.randomUUID();
      onAddObject(
        page.id,
        {
          id: whiteoutId,
          type: 'whiteout',
          x: Math.max(0, item.x - 2),
          y: Math.max(0, item.y - 1),
          width: item.width + 6,
          height: item.height + 2,
          color: '#ffffff',
        },
        false
      );
      onAddObject(
        page.id,
        {
          id: textId,
          type: 'text',
          x: item.x,
          y: item.y,
          width: Math.max(item.width + 24, 120),
          height: Math.max(item.height + 8, 28),
          content: item.text,
          fontFamily: item.fontName.toLowerCase().includes('times')
            ? 'Times New Roman'
            : item.fontName.toLowerCase().includes('courier')
            ? 'Courier New'
            : 'Helvetica',
          fontSize: Math.max(8, Math.round(item.fontSize)),
          bold: item.fontName.toLowerCase().includes('bold'),
          italic: item.fontName.toLowerCase().includes('italic') || item.fontName.toLowerCase().includes('oblique'),
          underline: false,
          strikethrough: false,
          textAlign: 'left',
          color: '#0f172a',
          backgroundColor: 'transparent',
          highlightColor: 'transparent',
          lineHeight: 1.25,
          letterSpacing: 0,
          listType: 'none',
          opacity: 1,
          isEditedOriginal: true,
        },
        true
      );
      onSelectObject(page.id, textId);
      setEditingTextId(textId);
    };

    const cursorClass = useMemo(() => {
      if (activeTool === 'hand') return 'cursor-grab active:cursor-grabbing';
      if (activeTool === 'text') return 'cursor-text';
      if (
        activeTool === 'pen' ||
        activeTool === 'pencil' ||
        activeTool === 'highlighter' ||
        activeTool === 'shape' ||
        activeTool === 'whiteout' ||
        activeTool === 'link' ||
        activeTool === 'eraser'
      ) {
        return 'cursor-crosshair';
      }
      return 'cursor-default';
    }, [activeTool]);

    const strokesAndShapes = useMemo(() => {
      const list = page.objects.filter(
        (o): o is StrokeObject | ShapeObject => o.type === 'stroke' || o.type === 'shape'
      );
      if (draftStroke) list.push(draftStroke);
      return list;
    }, [page.objects, draftStroke]);

    const showScannedBanner =
      textChecked &&
      page.sourceDocId !== 'blank' &&
      page.sourcePageIndex >= 0 &&
      extractedText.length === 0 &&
      !page.ocrDone;

    const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
      const files = e.dataTransfer?.files;
      if (!files || files.length === 0) return;
      const file = files[0];
      if (file.type.startsWith('image/')) {
        e.preventDefault();
        e.stopPropagation();
        const pt = toPdfCoords(e.clientX, e.clientY);
        onImageDrop(page.id, file, pt.x, pt.y);
      }
    };

    const renderHandles = (obj: PageObject, isLocked = false) => {
      if (selectedObjectId !== obj.id || editingTextId === obj.id || isLocked) return null;
      const handles = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
      const posMap: Record<string, string> = {
        nw: '-top-1.5 -left-1.5 cursor-nwse-resize',
        n: '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize',
        ne: '-top-1.5 -right-1.5 cursor-nesw-resize',
        e: 'top-1/2 -translate-y-1/2 -right-1.5 cursor-ew-resize',
        se: '-bottom-1.5 -right-1.5 cursor-nwse-resize',
        s: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize',
        sw: '-bottom-1.5 -left-1.5 cursor-nesw-resize',
        w: 'top-1/2 -translate-y-1/2 -left-1.5 cursor-ew-resize',
      };
      return (
        <>
          {handles.map((h) => (
            <div
              key={h}
              onPointerDown={(e) => startObjectInteraction(e, obj, 'resize', h)}
              className={`absolute w-4 h-4 sm:w-3 sm:h-3 touch-none rounded-sm bg-white border-2 border-blue-600 shadow-sm z-30 ${posMap[h]}`}
            />
          ))}
          {(obj.type === 'image' || obj.type === 'signature' || obj.type === 'stamp') && (
            <div
              onPointerDown={(e) => startObjectInteraction(e, obj, 'rotate')}
              title="Drag to rotate"
              className="absolute -top-7 left-1/2 -translate-x-1/2 w-6 h-6 sm:w-5 sm:h-5 touch-none rounded-full bg-white border border-blue-600 text-blue-600 flex items-center justify-center shadow cursor-grab z-30"
            >
              <RotateCw className="w-3 h-3" />
            </div>
          )}
        </>
      );
    };

    return (
      <div className="flex flex-col items-center mb-6 group/page">
        {/* Subtle page number header above sheet */}
        <div
          className="w-full flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1.5 px-1"
          style={{ maxWidth: pixelWidth }}
        >
          <span className="tabular-nums font-medium">
            Page {pageIndex + 1} of {totalPages} · {Math.round(page.width)} × {Math.round(page.height)} pt
            {page.rotation !== 0 ? ` · ${page.rotation}°` : ''}
          </span>
          {showScannedBanner && (
            <button
              type="button"
              onClick={() => onRunOcr(page.id)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-colors"
            >
              <ScanText className="w-3.5 h-3.5" />
              Scanned page — Run OCR to edit text
            </button>
          )}
        </div>

        {/* Page Sheet */}
        <div
          ref={containerRef}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onDragOver={(e) => {
            if (Array.from(e.dataTransfer.types).includes('Files')) {
              e.preventDefault();
            }
          }}
          onDrop={handleDrop}
          onContextMenu={(e) => {
            e.preventDefault();
            const pt = toPdfCoords(e.clientX, e.clientY);
            const hit = [...page.objects].reverse().find((o) => pointInsideObject(pt, o));
            onContextMenu(e, page.id, pt, hit?.id ?? null);
          }}
          style={{
            width: pixelWidth,
            height: pixelHeight,
            touchAction:
              activeTool === 'pen' ||
              activeTool === 'pencil' ||
              activeTool === 'highlighter' ||
              activeTool === 'shape' ||
              activeTool === 'whiteout' ||
              activeTool === 'link' ||
              activeTool === 'eraser'
                ? 'none'
                : 'auto',
          }}
          className={`relative bg-white shadow-[0_2px_12px_rgba(15,23,42,0.12)] dark:shadow-[0_4px_20px_rgba(0,0,0,0.45)] ring-1 ring-slate-200 dark:ring-slate-800 select-none overflow-hidden ${cursorClass}`}
        >
          {/* Base PDF Rendered Canvas */}
          <canvas ref={pdfCanvasRef} className="block pointer-events-none" />

          {/* Selectable Existing PDF Text Layer (for Click-to-Edit) */}
          {(activeTool === 'select' || activeTool === 'text') && extractedText.length > 0 && (
            <div className="absolute inset-0 pointer-events-none pdf-text-overlay z-10">
              {extractedText.map((item) => (
                <div
                  key={item.id}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    handleEditExistingText(item);
                  }}
                  title="Double-click to edit existing PDF text"
                  style={{
                    left: item.x * zoom,
                    top: item.y * zoom,
                    width: item.width * zoom,
                    height: item.height * zoom,
                  }}
                  className="absolute pointer-events-auto cursor-text rounded-[2px] hover:bg-blue-500/10 hover:ring-1 hover:ring-blue-400/60"
                />
              ))}
            </div>
          )}

          {/* Whiteout / Redaction Areas */}
          {page.objects
            .filter((o) => o.type === 'whiteout')
            .map((obj) => (
              <div
                key={obj.id}
                onPointerDown={(e) => startObjectInteraction(e, obj, 'move')}
                style={{
                  left: obj.x * zoom,
                  top: obj.y * zoom,
                  width: obj.width * zoom,
                  height: obj.height * zoom,
                  backgroundColor: obj.color,
                }}
                className={`absolute z-10 ${
                  selectedObjectId === obj.id
                    ? 'ring-2 ring-blue-600'
                    : 'hover:ring-1 hover:ring-slate-400/60'
                }`}
              >
                {renderHandles(obj)}
              </div>
            ))}

          {/* SVG Layer for Strokes & Shapes */}
          <svg
            width={pixelWidth}
            height={pixelHeight}
            className="absolute inset-0 pointer-events-none z-20"
          >
            <defs>
              <marker
                id={`arrow-${page.id}`}
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="context-stroke" />
              </marker>
            </defs>

            {strokesAndShapes.map((obj) => {
              if (obj.type === 'stroke') {
                return (
                  <path
                    key={obj.id}
                    d={buildSmoothPath(obj.points, zoom)}
                    fill="none"
                    stroke={obj.color}
                    strokeWidth={obj.strokeWidth * zoom}
                    strokeOpacity={obj.opacity}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    style={{
                      mixBlendMode: obj.tool === 'highlighter' ? 'multiply' : 'normal',
                    }}
                  />
                );
              }
              const s = obj;
              const isSelected = selectedObjectId === s.id;
              if (s.shape === 'rect') {
                return (
                  <g key={s.id}>
                    <rect
                      x={s.x * zoom}
                      y={s.y * zoom}
                      width={s.width * zoom}
                      height={s.height * zoom}
                      stroke={s.strokeColor}
                      strokeWidth={s.strokeWidth * zoom}
                      fill={s.fillColor === 'transparent' ? 'none' : s.fillColor}
                      opacity={s.opacity}
                    />
                    {isSelected && (
                      <rect
                        x={s.x * zoom - 2}
                        y={s.y * zoom - 2}
                        width={s.width * zoom + 4}
                        height={s.height * zoom + 4}
                        fill="none"
                        stroke="#2563eb"
                        strokeWidth={1.5}
                        strokeDasharray="4 2"
                      />
                    )}
                  </g>
                );
              }
              if (s.shape === 'circle') {
                return (
                  <g key={s.id}>
                    <ellipse
                      cx={(s.x + s.width / 2) * zoom}
                      cy={(s.y + s.height / 2) * zoom}
                      rx={(s.width / 2) * zoom}
                      ry={(s.height / 2) * zoom}
                      stroke={s.strokeColor}
                      strokeWidth={s.strokeWidth * zoom}
                      fill={s.fillColor === 'transparent' ? 'none' : s.fillColor}
                      opacity={s.opacity}
                    />
                    {isSelected && (
                      <rect
                        x={s.x * zoom - 2}
                        y={s.y * zoom - 2}
                        width={s.width * zoom + 4}
                        height={s.height * zoom + 4}
                        fill="none"
                        stroke="#2563eb"
                        strokeWidth={1.5}
                        strokeDasharray="4 2"
                      />
                    )}
                  </g>
                );
              }
              const x1 = (s.x1 ?? s.x) * zoom;
              const y1 = (s.y1 ?? s.y) * zoom;
              const x2 = (s.x2 ?? s.x + s.width) * zoom;
              const y2 = (s.y2 ?? s.y + s.height) * zoom;
              return (
                <line
                  key={s.id}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={s.strokeColor}
                  strokeWidth={s.strokeWidth * zoom}
                  opacity={s.opacity}
                  strokeLinecap="round"
                  markerEnd={s.shape === 'arrow' ? `url(#arrow-${page.id})` : undefined}
                />
              );
            })}

            {/* Draft Rectangle / Shape Preview */}
            {draftRect && (
              <>
                {activeTool === 'shape' &&
                (drawingSettings.shapeKind === 'line' || drawingSettings.shapeKind === 'arrow') ? (
                  <line
                    x1={draftRect.x1 * zoom}
                    y1={draftRect.y1 * zoom}
                    x2={draftRect.x2 * zoom}
                    y2={draftRect.y2 * zoom}
                    stroke={drawingSettings.color}
                    strokeWidth={drawingSettings.strokeWidth * zoom}
                    strokeDasharray="4 3"
                  />
                ) : activeTool === 'shape' && drawingSettings.shapeKind === 'circle' ? (
                  <ellipse
                    cx={((draftRect.x1 + draftRect.x2) / 2) * zoom}
                    cy={((draftRect.y1 + draftRect.y2) / 2) * zoom}
                    rx={(Math.abs(draftRect.x2 - draftRect.x1) / 2) * zoom}
                    ry={(Math.abs(draftRect.y2 - draftRect.y1) / 2) * zoom}
                    stroke={drawingSettings.color}
                    strokeWidth={drawingSettings.strokeWidth * zoom}
                    fill={drawingSettings.shapeFillColor === 'transparent' ? 'none' : drawingSettings.shapeFillColor}
                    opacity={0.75}
                  />
                ) : (
                  <rect
                    x={Math.min(draftRect.x1, draftRect.x2) * zoom}
                    y={Math.min(draftRect.y1, draftRect.y2) * zoom}
                    width={Math.abs(draftRect.x2 - draftRect.x1) * zoom}
                    height={Math.abs(draftRect.y2 - draftRect.y1) * zoom}
                    stroke={activeTool === 'link' ? '#2563eb' : '#475569'}
                    strokeWidth={1.5}
                    strokeDasharray="4 3"
                    fill={
                      activeTool === 'whiteout'
                        ? drawingSettings.whiteoutColor
                        : activeTool === 'link'
                        ? 'rgba(37, 99, 235, 0.12)'
                        : drawingSettings.shapeFillColor === 'transparent'
                        ? 'none'
                        : drawingSettings.shapeFillColor
                    }
                    opacity={0.85}
                  />
                )}
              </>
            )}
          </svg>

          {/* Interactive Hit-Target Layer for Shapes (Selection & Drag) */}
          {page.objects
            .filter((o): o is ShapeObject => o.type === 'shape')
            .map((shape) => (
              <div
                key={`hit-${shape.id}`}
                onPointerDown={(e) => startObjectInteraction(e, shape, 'move')}
                style={{
                  left: shape.x * zoom,
                  top: shape.y * zoom,
                  width: Math.max(16, shape.width * zoom),
                  height: Math.max(16, shape.height * zoom),
                  pointerEvents: activeTool === 'select' ? 'auto' : 'none',
                }}
                className="absolute z-20 cursor-move"
              >
                {renderHandles(shape)}
              </div>
            ))}

          {/* Images & Signatures */}
          {page.objects
            .filter((o) => o.type === 'image' || o.type === 'signature')
            .map((obj) => (
              <div
                key={obj.id}
                onPointerDown={(e) => startObjectInteraction(e, obj, 'move')}
                style={{
                  left: obj.x * zoom,
                  top: obj.y * zoom,
                  width: obj.width * zoom,
                  height: obj.height * zoom,
                  transform: obj.rotation ? `rotate(${obj.rotation}deg)` : undefined,
                  opacity: obj.opacity,
                }}
                className={`absolute z-20 cursor-move ${
                  selectedObjectId === obj.id
                    ? 'ring-2 ring-blue-600'
                    : 'hover:ring-1 hover:ring-blue-400/60'
                }`}
              >
                <img
                  src={obj.src}
                  alt={obj.type === 'signature' ? 'Signature' : 'Inserted image'}
                  draggable={false}
                  className="w-full h-full object-fill pointer-events-none select-none"
                />
                {renderHandles(obj)}
              </div>
            ))}

          {/* Stamps */}
          {page.objects
            .filter((o) => o.type === 'stamp')
            .map((stamp) => (
              <div
                key={stamp.id}
                onPointerDown={(e) => startObjectInteraction(e, stamp, 'move')}
                style={{
                  left: stamp.x * zoom,
                  top: stamp.y * zoom,
                  width: stamp.width * zoom,
                  height: stamp.height * zoom,
                  transform: `rotate(${stamp.rotation}deg)`,
                  opacity: stamp.opacity,
                  borderColor: stamp.color,
                  color: stamp.color,
                }}
                className={`absolute z-20 border-2 rounded flex items-center justify-center font-bold tracking-wider cursor-move select-none ${
                  selectedObjectId === stamp.id ? 'ring-2 ring-blue-600 ring-offset-1' : ''
                }`}
              >
                <span style={{ fontSize: Math.max(10, stamp.height * 0.42 * zoom) }}>
                  {stamp.text}
                </span>
                {renderHandles(stamp)}
              </div>
            ))}

          {/* Hyperlinks */}
          {page.objects
            .filter((o): o is LinkObject => o.type === 'link')
            .map((link) => (
              <div
                key={link.id}
                onPointerDown={(e) => startObjectInteraction(e, link, 'move')}
                style={{
                  left: link.x * zoom,
                  top: link.y * zoom,
                  width: link.width * zoom,
                  height: link.height * zoom,
                }}
                title={`Link: ${link.url}`}
                className={`absolute z-20 flex items-center gap-1 px-1 cursor-move bg-blue-500/10 border-b border-blue-600 text-blue-700 ${
                  selectedObjectId === link.id ? 'ring-2 ring-blue-600' : ''
                }`}
              >
                <span
                  className="truncate underline"
                  style={{ fontSize: Math.max(9, 10 * zoom) }}
                >
                  {link.label || link.url}
                </span>
                <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-75" />
                {renderHandles(link)}
              </div>
            ))}

          {/* Rich Text Objects (Microsoft Word-like formatting) */}
          {page.objects
            .filter((o): o is TextObject => o.type === 'text')
            .map((textObj) => {
              const isSelected = selectedObjectId === textObj.id;
              const isEditing = editingTextId === textObj.id;
              const lines = textObj.content.split('\n');

              return (
                <div
                  key={textObj.id}
                  onPointerDown={(e) => {
                    if (isEditing) {
                      e.stopPropagation();
                      return;
                    }
                    startObjectInteraction(e, textObj, 'move');
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onSelectPage(page.id);
                    onSelectObject(page.id, textObj.id);
                    setEditingTextId(textObj.id);
                  }}
                  style={{
                    left: textObj.x * zoom,
                    top: textObj.y * zoom,
                    width: textObj.width * zoom,
                    minHeight: textObj.height * zoom,
                    backgroundColor:
                      textObj.backgroundColor === 'transparent'
                        ? 'transparent'
                        : textObj.backgroundColor,
                    opacity: textObj.opacity,
                  }}
                  className={`absolute z-20 p-1 transition-shadow ${
                    isEditing
                      ? 'ring-2 ring-blue-600 bg-white/95 cursor-text z-30'
                      : isSelected
                      ? 'ring-2 ring-blue-600 cursor-move'
                      : 'hover:ring-1 hover:ring-blue-400/60 cursor-move'
                  }`}
                >
                  {isEditing ? (
                    <textarea
                      autoFocus
                      value={textObj.content}
                      onChange={(e) => {
                        onUpdateObject(page.id, textObj.id, { content: e.target.value }, false);
                      }}
                      onBlur={() => {
                        onUpdateObject(page.id, textObj.id, { content: textObj.content }, true);
                      }}
                      style={{
                        fontFamily: `"${textObj.fontFamily}", sans-serif`,
                        fontSize: textObj.fontSize * zoom,
                        fontWeight: textObj.bold ? 700 : 400,
                        fontStyle: textObj.italic ? 'italic' : 'normal',
                        textDecoration: [
                          textObj.underline ? 'underline' : '',
                          textObj.strikethrough ? 'line-through' : '',
                        ]
                          .filter(Boolean)
                          .join(' '),
                        textAlign: textObj.textAlign,
                        color: textObj.color,
                        lineHeight: textObj.lineHeight,
                        letterSpacing: `${textObj.letterSpacing * zoom}px`,
                      }}
                      className="w-full h-full min-h-[1.5em] bg-transparent resize-none outline-none overflow-hidden"
                      rows={Math.max(2, lines.length)}
                    />
                  ) : (
                    <div
                      style={{
                        fontFamily: `"${textObj.fontFamily}", sans-serif`,
                        fontSize: textObj.fontSize * zoom,
                        fontWeight: textObj.bold ? 700 : 400,
                        fontStyle: textObj.italic ? 'italic' : 'normal',
                        textDecoration: [
                          textObj.underline ? 'underline' : '',
                          textObj.strikethrough ? 'line-through' : '',
                        ]
                          .filter(Boolean)
                          .join(' '),
                        textAlign: textObj.textAlign,
                        color: textObj.color,
                        lineHeight: textObj.lineHeight,
                        letterSpacing: `${textObj.letterSpacing * zoom}px`,
                        wordBreak: 'break-word',
                      }}
                    >
                      {lines.map((line, idx) => {
                        const prefix =
                          textObj.listType === 'bullet'
                            ? '• '
                            : textObj.listType === 'number'
                            ? `${idx + 1}. `
                            : '';
                        return (
                          <div key={idx} className="min-h-[1em]">
                            <span
                              style={{
                                backgroundColor:
                                  textObj.highlightColor && textObj.highlightColor !== 'transparent'
                                    ? textObj.highlightColor
                                    : 'transparent',
                              }}
                            >
                              {prefix}
                              {line || '\u00A0'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {renderHandles(textObj)}
                </div>
              );
            })}

          {/* Sticky Note Comments */}
          {page.objects
            .filter((o): o is CommentObject => o.type === 'comment')
            .map((comment) => {
              const isOpen = openCommentId === comment.id;
              return (
                <div
                  key={comment.id}
                  style={{ left: comment.x * zoom, top: comment.y * zoom }}
                  className="absolute z-30"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectPage(page.id);
                    onSelectObject(page.id, comment.id);
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setOpenCommentId(isOpen ? null : comment.id)}
                    style={{ backgroundColor: comment.color }}
                    className={`w-6 h-6 rounded shadow-md border border-amber-500/60 flex items-center justify-center text-slate-900 hover:scale-105 transition-transform ${
                      comment.resolved ? 'opacity-50' : ''
                    }`}
                    title={comment.text || 'Open comment'}
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                  </button>
                  {isOpen && (
                    <div
                      onPointerDown={(e) => e.stopPropagation()}
                      className="absolute left-7 top-0 w-60 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl p-2.5 text-xs z-40"
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          {comment.author}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateObject(
                                page.id,
                                comment.id,
                                { resolved: !comment.resolved },
                                true
                              )
                            }
                            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-emerald-600"
                            title={comment.resolved ? 'Reopen' : 'Resolve'}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteObject(page.id, comment.id)}
                            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-red-500"
                            title="Delete comment"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <textarea
                        value={comment.text}
                        placeholder="Write review note..."
                        onChange={(e) =>
                          onUpdateObject(page.id, comment.id, { text: e.target.value }, false)
                        }
                        onBlur={() =>
                          onUpdateObject(page.id, comment.id, { text: comment.text }, true)
                        }
                        rows={3}
                        className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-1.5 text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
                      />
                    </div>
                  )}
                </div>
              );
            })}

          {/* Live Document Overlays Preview: Watermark, Header, Footer, Page Numbers */}
          {overlays.watermark.enabled && overlays.watermark.text.trim() && (
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center overflow-hidden z-15">
              <span
                style={{
                  fontSize: overlays.watermark.fontSize * zoom,
                  color: overlays.watermark.color,
                  opacity: overlays.watermark.opacity,
                  transform: `rotate(${overlays.watermark.rotation}deg)`,
                }}
                className="font-bold tracking-widest whitespace-nowrap select-none"
              >
                {overlays.watermark.text}
              </span>
            </div>
          )}

          {overlays.header.enabled && (
            <div
              style={{
                top: 12 * zoom,
                left: 32 * zoom,
                right: 32 * zoom,
                fontSize: overlays.header.fontSize * zoom,
                color: overlays.header.color,
              }}
              className="absolute pointer-events-none flex items-center justify-between z-15"
            >
              <span>{overlays.header.left}</span>
              <span>{overlays.header.center}</span>
              <span>{overlays.header.right}</span>
            </div>
          )}

          {overlays.footer.enabled && (
            <div
              style={{
                bottom: 12 * zoom,
                left: 32 * zoom,
                right: 32 * zoom,
                fontSize: overlays.footer.fontSize * zoom,
                color: overlays.footer.color,
              }}
              className="absolute pointer-events-none flex items-center justify-between z-15"
            >
              <span>{overlays.footer.left}</span>
              <span>{overlays.footer.center}</span>
              <span>{overlays.footer.right}</span>
            </div>
          )}

          {overlays.pageNumbers.enabled && (
            <div
              style={{
                top: overlays.pageNumbers.position.startsWith('top') ? 12 * zoom : undefined,
                bottom: overlays.pageNumbers.position.startsWith('bottom') ? 12 * zoom : undefined,
                left: 32 * zoom,
                right: 32 * zoom,
                fontSize: overlays.pageNumbers.fontSize * zoom,
                color: overlays.pageNumbers.color,
                textAlign: overlays.pageNumbers.position.endsWith('left')
                  ? 'left'
                  : overlays.pageNumbers.position.endsWith('right')
                  ? 'right'
                  : 'center',
              }}
              className="absolute pointer-events-none z-15 tabular-nums"
            >
              {(() => {
                const n = overlays.pageNumbers.startFrom + pageIndex;
                const tot = overlays.pageNumbers.startFrom + totalPages - 1;
                if (overlays.pageNumbers.format === 'page-n') return `Page ${n}`;
                if (overlays.pageNumbers.format === 'n-of-total') return `Page ${n} of ${tot}`;
                return `${n}`;
              })()}
            </div>
          )}
        </div>
      </div>
    );
  }
);
PageCanvas.displayName = 'PageCanvas';
