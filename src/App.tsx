import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Crop,
  Layers,
  Maximize,
  Minimize2,
  RotateCw,
  Save,
  ScanText,
  Sliders,
  SquareSlash,
  Trash2,
  Type,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { LeftSidebar } from './components/LeftSidebar';
import { LoadingScreen } from './components/LoadingScreen';
import {
  CropImageModal,
  LinkModal,
  OverlaysModal,
  PageManagerModal,
  SessionsModal,
  SignatureModal,
} from './components/Modals';
import { PageCanvas } from './components/PageCanvas';
import { RightSidebar } from './components/RightSidebar';
import { EditingToolbar, TopNav } from './components/Toolbar';
import {
  createBlankPdfBytes,
  createSamplePdfBytes,
  exportDocumentToPdf,
  extractDocumentAttachments,
  extractDocumentOutline,
  extractPagesMetadata,
  loadPdfJsDocument,
  normalizeRotation,
  processImageFile,
  runPageOcr,
  type PdfJsDocument,
} from './services/pdfEngine';
import {
  clonePages,
  createDefaultOverlays,
  deleteDocumentSession,
  listDocumentSessions,
  loadDocumentSession,
  loadWorkspacePrefs,
  saveDocumentSession,
  saveWorkspacePrefs,
} from './services/storage';
import type {
  AttachmentInfo,
  DocumentOverlays,
  DocumentSnapshot,
  DrawingSettings,
  ImageObject,
  OutlineNode,
  PageModel,
  PageObject,
  TextDefaultSettings,
  ToolType,
} from './types/editor';

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadWorkspacePrefs().theme);
  const [sessionId, setSessionId] = useState<string>(() => crypto.randomUUID());
  const [docName, setDocName] = useState<string>('Specification-Sample.pdf');
  const [sourceDocs, setSourceDocs] = useState<Record<string, ArrayBuffer>>({});
  const [pdfDocs, setPdfDocs] = useState<Record<string, PdfJsDocument>>({});
  const [pages, setPages] = useState<PageModel[]>([]);
  const [overlays, setOverlays] = useState<DocumentOverlays>(() => createDefaultOverlays());
  const [outline, setOutline] = useState<OutlineNode[]>([]);
  const [attachments, setAttachments] = useState<AttachmentInfo[]>([]);

  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<ToolType>('select');
  const [zoom, setZoom] = useState<number>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 0.58 : 1.05
  );

  const [drawingSettings, setDrawingSettings] = useState<DrawingSettings>({
    color: '#1d4ed8',
    strokeWidth: 2.5,
    opacity: 1,
    shapeKind: 'rect',
    shapeFillColor: 'transparent',
    whiteoutColor: '#ffffff',
    stampText: 'APPROVED',
    stampColor: '#16a34a',
  });

  const [textDefaults, setTextDefaults] = useState<TextDefaultSettings>({
    fontFamily: 'Arial',
    fontSize: 14,
    bold: false,
    italic: false,
    underline: false,
    strikethrough: false,
    textAlign: 'left',
    color: '#0f172a',
    backgroundColor: 'transparent',
    highlightColor: 'transparent',
    lineHeight: 1.35,
    letterSpacing: 0,
    listType: 'none',
  });

  // Undo/Redo history
  const [history, setHistory] = useState<DocumentSnapshot[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);

  // Loading & UI modals
  const [isLoadingDoc, setIsLoadingDoc] = useState<boolean>(true);
  const [loadingProgress, setLoadingProgress] = useState<number>(15);
  const [loadingMessage, setLoadingMessage] = useState<string>('Initializing workspace...');
  const [mobileDrawer, setMobileDrawer] = useState<'none' | 'pages' | 'properties'>('none');
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [ocrRunning, setOcrRunning] = useState<boolean>(false);
  const [ocrProgress, setOcrProgress] = useState<number>(0);
  const [toast, setToast] = useState<{ msg: string; kind: 'info' | 'error' } | null>(null);

  // Modals & Pending placements
  const [showSignatureModal, setShowSignatureModal] = useState(false);
  const [pendingSignaturePos, setPendingSignaturePos] = useState<{
    pageId: string;
    x: number;
    y: number;
  } | null>(null);

  const [cropTarget, setCropTarget] = useState<{ pageId: string; image: ImageObject } | null>(null);
  const [showPageManager, setShowPageManager] = useState(false);
  const [showOverlaysModal, setShowOverlaysModal] = useState(false);
  const [pendingLinkTarget, setPendingLinkTarget] = useState<{
    pageId: string;
    rect: { x: number; y: number; width: number; height: number };
  } | null>(null);
  const [showSessionsModal, setShowSessionsModal] = useState(false);
  const [savedSessions, setSavedSessions] = useState<
    Array<{ id: string; name: string; updatedAt: number; pageCount: number }>
  >([]);

  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    pageId: string;
    pdfCoords: { x: number; y: number };
    objectId: string | null;
  } | null>(null);

  const pdfInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const pendingImageActionRef = useRef<{
    mode: 'insert' | 'replace';
    pageId: string;
    x: number;
    y: number;
    replaceObjectId?: string;
  } | null>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const pageContainerRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const handPanRef = useRef<{ startX: number; startY: number; scrollLeft: number; scrollTop: number } | null>(
    null
  );

  const showToast = useCallback((msg: string, kind: 'info' | 'error' = 'info') => {
    setToast({ msg, kind });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // Apply Tailwind dark class + persist theme preference + sync mobile theme-color meta
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    saveWorkspacePrefs({ theme });
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#1d4ed8' : '#2563eb');
    }
  }, [theme]);

  const pushSnapshot = useCallback(
    (nextPages: PageModel[], nextOverlays: DocumentOverlays) => {
      const snap: DocumentSnapshot = {
        pages: clonePages(nextPages),
        overlays: structuredClone(nextOverlays),
      };
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIndex + 1);
        const updated = [...sliced, snap].slice(-40);
        setHistoryIndex(updated.length - 1);
        return updated;
      });
    },
    [historyIndex]
  );

  const commitDocumentState = useCallback(
    (nextPages: PageModel[], nextOverlays: DocumentOverlays = overlays) => {
      setPages(nextPages);
      setOverlays(nextOverlays);
      pushSnapshot(nextPages, nextOverlays);
    },
    [overlays, pushSnapshot]
  );

  const computeResponsiveZoom = useCallback((pageWidth: number): number => {
    if (typeof window === 'undefined') return 1.05;
    if (window.innerWidth < 768) {
      const avail = Math.max(260, window.innerWidth - 28);
      return Math.max(0.35, Math.min(1.2, Math.round((avail / pageWidth) * 100) / 100));
    }
    if (window.innerWidth < 1024) {
      const avail = Math.max(400, window.innerWidth - 64);
      return Math.max(0.5, Math.min(1.3, Math.round((avail / pageWidth) * 100) / 100));
    }
    return 1.05;
  }, []);

  const openPdfBuffer = useCallback(
    async (buffer: ArrayBuffer, name: string, existingSessionId?: string) => {
      setIsLoadingDoc(true);
      setLoadingProgress(35);
      setLoadingMessage(`Opening ${name}...`);
      try {
        const docId = 'primary';
        const pdfDoc = await loadPdfJsDocument(buffer);
        setLoadingProgress(70);
        setLoadingMessage('Extracting pages & document outline...');
        const [metaPages, docOutline, docAttachments] = await Promise.all([
          extractPagesMetadata(pdfDoc, docId),
          extractDocumentOutline(pdfDoc),
          extractDocumentAttachments(pdfDoc),
        ]);

        const nextSessionId = existingSessionId || crypto.randomUUID();
        const freshOverlays = createDefaultOverlays();
        setSessionId(nextSessionId);
        saveWorkspacePrefs({ lastSessionId: nextSessionId });
        setDocName(name);
        setSourceDocs({ [docId]: buffer.slice(0) });
        setPdfDocs({ [docId]: pdfDoc });
        setPages(metaPages);
        setOverlays(freshOverlays);
        setOutline(docOutline);
        setAttachments(docAttachments);
        setActivePageId(metaPages[0]?.id ?? null);
        setSelectedObjectId(null);
        if (metaPages[0]) {
          setZoom(computeResponsiveZoom(metaPages[0].width));
        }

        const initialSnap: DocumentSnapshot = {
          pages: clonePages(metaPages),
          overlays: structuredClone(freshOverlays),
        };
        setHistory([initialSnap]);
        setHistoryIndex(0);
        setLoadingProgress(100);
        setLoadingMessage('Workspace ready');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to open PDF document';
        showToast(msg, 'error');
      } finally {
        setIsLoadingDoc(false);
      }
    },
    [showToast, computeResponsiveZoom]
  );

  // Initial Boot: restore exact last active session (pages, edits, page index, zoom, scroll, tool)
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        setLoadingProgress(20);
        setLoadingMessage('Checking local saved workspace...');
        const prefs = loadWorkspacePrefs();
        const sessions = await listDocumentSessions();
        if (mounted) setSavedSessions(sessions);

        const targetId =
          prefs.lastSessionId && sessions.some((s) => s.id === prefs.lastSessionId)
            ? prefs.lastSessionId
            : sessions[0]?.id;

        if (targetId) {
          setLoadingProgress(45);
          setLoadingMessage('Restoring your last session...');
          const latest = await loadDocumentSession(targetId);
          if (latest && latest.pages.length > 0) {
            const loadedProxies: Record<string, PdfJsDocument> = {};
            for (const [docId, buf] of Object.entries(latest.sourceDocs)) {
              loadedProxies[docId] = await loadPdfJsDocument(buf);
            }
            if (!mounted) return;
            setLoadingProgress(80);
            setLoadingMessage('Preparing document canvas...');
            setSessionId(latest.id);
            saveWorkspacePrefs({ lastSessionId: latest.id });
            setDocName(latest.name);
            setSourceDocs(latest.sourceDocs);
            setPdfDocs(loadedProxies);
            setPages(latest.pages);
            setOverlays(latest.overlays);
            setActivePageId(
              latest.activePageId && latest.pages.some((p) => p.id === latest.activePageId)
                ? latest.activePageId
                : latest.pages[0]?.id ?? null
            );
            if (typeof latest.zoom === 'number') {
              setZoom(latest.zoom);
            } else if (latest.pages[0]) {
              setZoom(computeResponsiveZoom(latest.pages[0].width));
            }
            if (latest.activeTool) setActiveTool(latest.activeTool);
            if (latest.drawingSettings) setDrawingSettings(latest.drawingSettings);
            if (latest.textDefaults) setTextDefaults(latest.textDefaults);
            setLastSavedAt(latest.updatedAt);

            const firstProxy = loadedProxies.primary || Object.values(loadedProxies)[0];
            if (firstProxy) {
              setOutline(await extractDocumentOutline(firstProxy));
              setAttachments(await extractDocumentAttachments(firstProxy));
            }
            setHistory([
              {
                pages: clonePages(latest.pages),
                overlays: structuredClone(latest.overlays),
              },
            ]);
            setHistoryIndex(0);
            setLoadingProgress(100);
            setIsLoadingDoc(false);

            // Restore exact scroll offset after canvas mounts
            if (typeof latest.scrollTop === 'number' && latest.scrollTop > 0) {
              const savedScroll = latest.scrollTop;
              requestAnimationFrame(() => {
                setTimeout(() => {
                  if (workspaceRef.current) {
                    workspaceRef.current.scrollTop = savedScroll;
                  }
                }, 80);
              });
            }
            return;
          }
        }

        setLoadingProgress(40);
        setLoadingMessage('Creating starter document...');
        const sample = await createSamplePdfBytes();
        if (mounted) {
          await openPdfBuffer(sample, 'Specification-Sample.pdf');
        }
      } catch (err) {
        console.error('Initialization failed:', err);
        if (mounted) setIsLoadingDoc(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [openPdfBuffer, computeResponsiveZoom]);

  // Helper to persist full state snapshot immediately
  const persistCurrentState = useCallback(async () => {
    if (isLoadingDoc || pages.length === 0) return;
    const scrollTop = workspaceRef.current?.scrollTop ?? 0;
    saveWorkspacePrefs({ lastSessionId: sessionId, theme });
    await saveDocumentSession({
      id: sessionId,
      name: docName,
      updatedAt: Date.now(),
      pageCount: pages.length,
      sourceDocs,
      pages,
      overlays,
      activePageId,
      zoom,
      activeTool,
      scrollTop,
      drawingSettings,
      textDefaults,
    });
  }, [
    isLoadingDoc,
    pages,
    sessionId,
    theme,
    docName,
    sourceDocs,
    overlays,
    activePageId,
    zoom,
    activeTool,
    drawingSettings,
    textDefaults,
  ]);

  // Autosave to IndexedDB (fast 600ms debounce)
  useEffect(() => {
    if (isLoadingDoc || pages.length === 0) return;
    const timer = setTimeout(() => {
      persistCurrentState()
        .then(async () => {
          setLastSavedAt(Date.now());
          setSavedSessions(await listDocumentSessions());
        })
        .catch(() => {});
    }, 600);
    return () => clearTimeout(timer);
  }, [persistCurrentState, isLoadingDoc, pages.length]);

  // Flush persistence immediately if browser/mobile app backgrounds or closes
  useEffect(() => {
    const flushNow = () => {
      persistCurrentState().catch(() => {});
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    window.addEventListener('pagehide', flushNow);
    window.addEventListener('beforeunload', flushNow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushNow);
      window.removeEventListener('beforeunload', flushNow);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [persistCurrentState]);

  const scrollSaveTimerRef = useRef<number | null>(null);
  const handleWorkspaceScroll = useCallback(() => {
    const container = workspaceRef.current;
    if (!container || isLoadingDoc || pages.length === 0) return;

    const containerRect = container.getBoundingClientRect();
    const targetY = containerRect.top + containerRect.height * 0.35;
    let closestPageId: string | null = null;
    let minDistance = Infinity;
    for (const p of pages) {
      const el = pageContainerRefs.current[p.id];
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const center = r.top + r.height / 2;
      const dist = Math.abs(center - targetY);
      if (dist < minDistance) {
        minDistance = dist;
        closestPageId = p.id;
      }
    }
    if (closestPageId && closestPageId !== activePageId) {
      setActivePageId(closestPageId);
    }

    if (scrollSaveTimerRef.current) {
      window.clearTimeout(scrollSaveTimerRef.current);
    }
    scrollSaveTimerRef.current = window.setTimeout(() => {
      persistCurrentState().catch(() => {});
    }, 450);
  }, [isLoadingDoc, pages, activePageId, persistCurrentState]);

  useEffect(() => {
    return () => {
      if (scrollSaveTimerRef.current) {
        window.clearTimeout(scrollSaveTimerRef.current);
      }
    };
  }, []);

  const handleManualSave = useCallback(async () => {
    if (pages.length === 0) return;
    setIsSaving(true);
    try {
      await persistCurrentState();
      setLastSavedAt(Date.now());
      setSavedSessions(await listDocumentSessions());
      showToast('Document saved locally to browser storage.');
    } catch {
      showToast('Failed to save session locally.', 'error');
    } finally {
      setIsSaving(false);
    }
  }, [pages.length, persistCurrentState, showToast]);

  const handleUndo = useCallback(() => {
    if (historyIndex <= 0) return;
    const nextIdx = historyIndex - 1;
    const snap = history[nextIdx];
    if (!snap) return;
    setHistoryIndex(nextIdx);
    setPages(clonePages(snap.pages));
    setOverlays(structuredClone(snap.overlays));
    setSelectedObjectId(null);
  }, [history, historyIndex]);

  const handleRedo = useCallback(() => {
    if (historyIndex >= history.length - 1) return;
    const nextIdx = historyIndex + 1;
    const snap = history[nextIdx];
    if (!snap) return;
    setHistoryIndex(nextIdx);
    setPages(clonePages(snap.pages));
    setOverlays(structuredClone(snap.overlays));
    setSelectedObjectId(null);
  }, [history, historyIndex]);

  const handleUploadPdfFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      showToast('Please select a valid PDF file.', 'error');
      return;
    }
    const buf = await file.arrayBuffer();
    await openPdfBuffer(buf, file.name);
    showToast(`Opened "${file.name}"`);
  };

  const handleCreateBlankPdf = async () => {
    const buf = await createBlankPdfBytes();
    await openPdfBuffer(buf, 'Untitled-Document.pdf');
    showToast('Created new blank PDF document.');
  };

  const handleLoadSamplePdf = async () => {
    const buf = await createSamplePdfBytes();
    await openPdfBuffer(buf, 'Specification-Sample.pdf');
    showToast('Loaded sample PDF document.');
  };

  // Object CRUD
  const handleAddObject = useCallback(
    (pageId: string, obj: PageObject, commitHistory = true) => {
      setPages((prev) => {
        const next = prev.map((p) =>
          p.id === pageId ? { ...p, objects: [...p.objects, obj] } : p
        );
        if (commitHistory) pushSnapshot(next, overlays);
        return next;
      });
    },
    [overlays, pushSnapshot]
  );

  const handleUpdateObject = useCallback(
    (pageId: string, objectId: string, patch: Partial<PageObject>, commitHistory = false) => {
      setPages((prev) => {
        const next = prev.map((p) => {
          if (p.id !== pageId) return p;
          return {
            ...p,
            objects: p.objects.map((o) =>
              o.id === objectId ? ({ ...o, ...patch } as PageObject) : o
            ),
          };
        });
        if (commitHistory) pushSnapshot(next, overlays);
        return next;
      });
    },
    [overlays, pushSnapshot]
  );

  const handleDeleteObject = useCallback(
    (pageId: string, objectId: string) => {
      setPages((prev) => {
        const next = prev.map((p) =>
          p.id === pageId ? { ...p, objects: p.objects.filter((o) => o.id !== objectId) } : p
        );
        pushSnapshot(next, overlays);
        return next;
      });
      setSelectedObjectId((cur) => (cur === objectId ? null : cur));
    },
    [overlays, pushSnapshot]
  );

  const handleMoveObjectOrder = useCallback(
    (pageId: string, objectId: string, dir: 'forward' | 'backward') => {
      setPages((prev) => {
        const next = prev.map((p) => {
          if (p.id !== pageId) return p;
          const idx = p.objects.findIndex((o) => o.id === objectId);
          if (idx < 0) return p;
          const targetIdx = dir === 'forward' ? idx + 1 : idx - 1;
          if (targetIdx < 0 || targetIdx >= p.objects.length) return p;
          const copy = [...p.objects];
          const [item] = copy.splice(idx, 1);
          copy.splice(targetIdx, 0, item);
          return { ...p, objects: copy };
        });
        pushSnapshot(next, overlays);
        return next;
      });
    },
    [overlays, pushSnapshot]
  );

  // Page Operations
  const handleRotatePage = useCallback(
    (pageId: string, delta: 90 | -90 = 90) => {
      const next = pages.map((p) => {
        if (p.id !== pageId) return p;
        const nextRot = normalizeRotation(p.rotation + delta);
        const oldW = p.width;
        const oldH = p.height;

        // Rotate all existing annotations cleanly with the page
        const rotatedObjects = p.objects.map((obj) => {
          if (obj.type === 'stroke') {
            return {
              ...obj,
              points: obj.points.map((pt) =>
                delta === 90
                  ? { ...pt, x: oldH - pt.y, y: pt.x }
                  : { ...pt, x: pt.y, y: oldW - pt.x }
              ),
            };
          }
          if (obj.type === 'comment') {
            return delta === 90
              ? { ...obj, x: oldH - obj.y - 24, y: obj.x }
              : { ...obj, x: obj.y, y: oldW - obj.x - 24 };
          }
          if ('x' in obj && 'y' in obj && 'width' in obj && 'height' in obj) {
            if (delta === 90) {
              return {
                ...obj,
                x: oldH - obj.y - obj.height,
                y: obj.x,
                width: obj.height,
                height: obj.width,
              };
            }
            return {
              ...obj,
              x: obj.y,
              y: oldW - obj.x - obj.width,
              width: obj.height,
              height: obj.width,
            };
          }
          return obj;
        });

        return {
          ...p,
          rotation: nextRot,
          width: oldH,
          height: oldW,
          objects: rotatedObjects as PageObject[],
        };
      });
      commitDocumentState(next);
    },
    [pages, commitDocumentState]
  );

  const handleDuplicatePage = useCallback(
    (pageId: string) => {
      const idx = pages.findIndex((p) => p.id === pageId);
      if (idx < 0) return;
      const cloned: PageModel = {
        ...structuredClone(pages[idx]),
        id: crypto.randomUUID(),
        objects: pages[idx].objects.map((o) => ({ ...structuredClone(o), id: crypto.randomUUID() })),
      };
      const next = [...pages];
      next.splice(idx + 1, 0, cloned);
      commitDocumentState(next);
      setActivePageId(cloned.id);
    },
    [pages, commitDocumentState]
  );

  const handleDeletePage = useCallback(
    (pageId: string) => {
      if (pages.length <= 1) {
        showToast('A document must keep at least 1 page.', 'error');
        return;
      }
      const next = pages.filter((p) => p.id !== pageId);
      commitDocumentState(next);
      if (activePageId === pageId) {
        setActivePageId(next[0]?.id ?? null);
      }
    },
    [pages, activePageId, commitDocumentState, showToast]
  );

  const handleReorderPages = useCallback(
    (fromIdx: number, toIdx: number) => {
      const next = [...pages];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      commitDocumentState(next);
    },
    [pages, commitDocumentState]
  );

  const handleInsertBlankPage = useCallback(() => {
    const refPage = pages.find((p) => p.id === activePageId) ?? pages[0];
    const w = refPage ? refPage.width : 612;
    const h = refPage ? refPage.height : 792;
    const blank: PageModel = {
      id: crypto.randomUUID(),
      sourceDocId: 'blank',
      sourcePageIndex: -1,
      width: w,
      height: h,
      originalWidth: w,
      originalHeight: h,
      originalRotation: 0,
      rotation: 0,
      objects: [],
    };
    const idx = pages.findIndex((p) => p.id === activePageId);
    const next = [...pages];
    next.splice(idx >= 0 ? idx + 1 : next.length, 0, blank);
    commitDocumentState(next);
    setActivePageId(blank.id);
  }, [pages, activePageId, commitDocumentState]);

  const handleResizePage = useCallback(
    (pageId: string, width: number, height: number) => {
      const next = pages.map((p) => (p.id === pageId ? { ...p, width, height } : p));
      commitDocumentState(next);
    },
    [pages, commitDocumentState]
  );

  // Merge / Insert external PDFs
  const handleMergeFiles = useCallback(
    async (files: FileList) => {
      try {
        const addedDocs: Record<string, ArrayBuffer> = {};
        const addedProxies: Record<string, PdfJsDocument> = {};
        const addedPages: PageModel[] = [];

        for (const file of Array.from(files)) {
          const buf = await file.arrayBuffer();
          const docId = `merge_${crypto.randomUUID()}`;
          const proxy = await loadPdfJsDocument(buf);
          const meta = await extractPagesMetadata(proxy, docId);
          addedDocs[docId] = buf.slice(0);
          addedProxies[docId] = proxy;
          addedPages.push(...meta);
        }

        setSourceDocs((prev) => ({ ...prev, ...addedDocs }));
        setPdfDocs((prev) => ({ ...prev, ...addedProxies }));
        const nextPages = [...pages, ...addedPages];
        commitDocumentState(nextPages);
        showToast(`Inserted ${addedPages.length} pages into document.`);
      } catch {
        showToast('Failed to merge selected PDF file(s).', 'error');
      }
    },
    [pages, commitDocumentState, showToast]
  );

  // Export / Extract / Split PDF download helper
  const triggerPdfDownload = (bytes: Uint8Array, filename: string) => {
    const copy = new Uint8Array(bytes);
    const blob = new Blob([copy], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = useCallback(async () => {
    if (pages.length === 0) return;
    setIsExporting(true);
    try {
      const bytes = await exportDocumentToPdf(sourceDocs, pages, overlays);
      triggerPdfDownload(bytes, docName);
      showToast('Exported edited PDF successfully.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'PDF export failed';
      showToast(msg, 'error');
    } finally {
      setIsExporting(false);
    }
  }, [sourceDocs, pages, overlays, docName, showToast]);

  const handleExtractPages = useCallback(
    async (indices: number[]) => {
      if (indices.length === 0) return;
      try {
        const bytes = await exportDocumentToPdf(sourceDocs, pages, overlays, indices);
        triggerPdfDownload(bytes, `extracted-${docName}`);
        showToast(`Extracted ${indices.length} page(s) into a separate PDF.`);
      } catch {
        showToast('Failed to extract pages.', 'error');
      }
    },
    [sourceDocs, pages, overlays, docName, showToast]
  );

  const handleSplitRange = useCallback(
    async (startPage1: number, endPage1: number) => {
      const s = Math.max(1, Math.min(startPage1, endPage1));
      const e = Math.min(pages.length, Math.max(startPage1, endPage1));
      const indices: number[] = [];
      for (let i = s - 1; i <= e - 1; i++) indices.push(i);
      await handleExtractPages(indices);
    },
    [pages.length, handleExtractPages]
  );

  // OCR on page
  const handleRunOcr = useCallback(
    async (pageId: string) => {
      const page = pages.find((p) => p.id === pageId);
      if (!page) return;
      const doc = page.sourceDocId === 'blank' ? null : pdfDocs[page.sourceDocId];
      if (!doc && page.sourceDocId !== 'blank') return;

      setOcrRunning(true);
      setOcrProgress(0);
      try {
        // For blank pages or regular PDFs
        if (!doc) {
          showToast('Page has no scanned PDF image to OCR.', 'info');
          setOcrRunning(false);
          return;
        }
        const recognized = await runPageOcr(doc, page, setOcrProgress);
        if (recognized.length === 0) {
          showToast('OCR completed — no text detected on this page.');
        } else {
          const next = pages.map((p) =>
            p.id === pageId
              ? { ...p, ocrDone: true, objects: [...p.objects, ...recognized] }
              : p
          );
          commitDocumentState(next);
          showToast(`OCR recognized ${recognized.length} editable text line(s).`);
        }
      } catch {
        showToast('OCR processing failed.', 'error');
      } finally {
        setOcrRunning(false);
        setOcrProgress(0);
      }
    },
    [pages, pdfDocs, commitDocumentState, showToast]
  );

  // Image handling
  const handleImageFileSelected = async (file: File) => {
    try {
      const info = await processImageFile(file);
      const pending = pendingImageActionRef.current;
      const targetPageId = pending?.pageId || activePageId || pages[0]?.id;
      if (!targetPageId) return;

      if (pending?.mode === 'replace' && pending.replaceObjectId) {
        handleUpdateObject(
          targetPageId,
          pending.replaceObjectId,
          {
            src: info.src,
            originalSrc: info.originalSrc,
            mimeType: info.mimeType,
            naturalWidth: info.naturalWidth,
            naturalHeight: info.naturalHeight,
            crop: undefined,
          },
          true
        );
        showToast('Replaced image.');
      } else {
        const page = pages.find((p) => p.id === targetPageId);
        const maxW = page ? page.width * 0.45 : 240;
        const scale = Math.min(1, maxW / info.naturalWidth);
        const w = Math.max(48, Math.round(info.naturalWidth * scale));
        const h = Math.max(48, Math.round(info.naturalHeight * scale));
        const x = pending ? Math.max(8, pending.x - w / 2) : 60;
        const y = pending ? Math.max(8, pending.y - h / 2) : 60;

        const imgObj: ImageObject = {
          id: crypto.randomUUID(),
          type: 'image',
          x,
          y,
          width: w,
          height: h,
          src: info.src,
          originalSrc: info.originalSrc,
          mimeType: info.mimeType,
          opacity: 1,
          rotation: 0,
          lockAspectRatio: true,
          naturalWidth: info.naturalWidth,
          naturalHeight: info.naturalHeight,
        };
        handleAddObject(targetPageId, imgObj, true);
        setSelectedObjectId(imgObj.id);
        setActiveTool('select');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to process image';
      showToast(msg, 'error');
    } finally {
      pendingImageActionRef.current = null;
    }
  };

  // Zoom Helpers
  const activePage = useMemo(
    () => pages.find((p) => p.id === activePageId) ?? pages[0] ?? null,
    [pages, activePageId]
  );
  const activePageIndex = useMemo(
    () => (activePage ? pages.findIndex((p) => p.id === activePage.id) : 0),
    [pages, activePage]
  );

  const selectedObject = useMemo(() => {
    if (!activePage || !selectedObjectId) return null;
    return activePage.objects.find((o) => o.id === selectedObjectId) ?? null;
  }, [activePage, selectedObjectId]);

  const scrollToPage = useCallback((pageId: string) => {
    setActivePageId(pageId);
    const el = pageContainerRefs.current[pageId];
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const fitWidth = useCallback(() => {
    if (!workspaceRef.current || !activePage) return;
    const availW = workspaceRef.current.clientWidth - 64;
    setZoom(Math.max(0.3, Math.min(3, availW / activePage.width)));
  }, [activePage]);

  const fitPage = useCallback(() => {
    if (!workspaceRef.current || !activePage) return;
    const availW = workspaceRef.current.clientWidth - 64;
    const availH = workspaceRef.current.clientHeight - 88;
    const z = Math.min(availW / activePage.width, availH / activePage.height);
    setZoom(Math.max(0.3, Math.min(3, z)));
  }, [activePage]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleManualSave();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        setZoom((z) => Math.min(3, Math.round((z + 0.15) * 100) / 100));
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault();
        setZoom((z) => Math.max(0.25, Math.round((z - 0.15) * 100) / 100));
        return;
      }

      if (isEditingInput) return;

      if ((e.key === 'Delete' || e.key === 'Backspace') && activePage && selectedObjectId) {
        e.preventDefault();
        handleDeleteObject(activePage.id, selectedObjectId);
        return;
      }
      if (e.key === 'Escape') {
        setSelectedObjectId(null);
        setActiveTool('select');
        setContextMenu(null);
        return;
      }

      const shortcutMap: Record<string, ToolType> = {
        v: 'select',
        h: 'hand',
        p: 'pen',
        n: 'pencil',
        m: 'highlighter',
        e: 'eraser',
        t: 'text',
        i: 'image',
        s: 'shape',
        g: 'signature',
        w: 'whiteout',
        a: 'stamp',
        c: 'comment',
        l: 'link',
      };
      const mapped = shortcutMap[e.key.toLowerCase()];
      if (mapped && !e.ctrlKey && !e.metaKey && !e.altKey) {
        setActiveTool(mapped);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleUndo,
    handleRedo,
    handleManualSave,
    activePage,
    selectedObjectId,
    handleDeleteObject,
  ]);

  // Close context menu on any outside click
  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [contextMenu]);

  const handleSelectTool = (tool: ToolType) => {
    setActiveTool(tool);
    if (tool === 'image' && activePage) {
      pendingImageActionRef.current = {
        mode: 'insert',
        pageId: activePage.id,
        x: activePage.width / 2,
        y: activePage.height / 2,
      };
      imageInputRef.current?.click();
    } else if (tool === 'signature' && activePage) {
      setPendingSignaturePos({
        pageId: activePage.id,
        x: activePage.width / 2 - 90,
        y: activePage.height / 2 - 28,
      });
      setShowSignatureModal(true);
    }
  };

  if (isLoadingDoc) {
    return <LoadingScreen message={loadingMessage} progress={loadingProgress} />;
  }

  return (
    <div className="h-[100dvh] w-screen flex flex-col overflow-hidden bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Hidden File Inputs */}
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleUploadPdfFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/jpg,image/webp,image/svg+xml"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleImageFileSelected(f);
          e.target.value = '';
        }}
      />

      {/* Top Navigation */}
      <TopNav
        docName={docName}
        onRenameDoc={setDocName}
        canUndo={historyIndex > 0}
        canRedo={historyIndex < history.length - 1}
        isSaving={isSaving}
        isExporting={isExporting}
        lastSavedAt={lastSavedAt}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onSaveLocal={handleManualSave}
        onExportPdf={handleExportPdf}
        onUploadPdf={() => pdfInputRef.current?.click()}
        onOpenSessions={async () => {
          setSavedSessions(await listDocumentSessions());
          setShowSessionsModal(true);
        }}
      />

      {/* Top Editing Toolbar */}
      <EditingToolbar
        activeTool={activeTool}
        onSelectTool={handleSelectTool}
        onOpenPageManager={() => setShowPageManager(true)}
        onRunOcrCurrent={() => {
          if (activePage) handleRunOcr(activePage.id);
        }}
        ocrRunning={ocrRunning}
      />

      {/* Main 3-Pane Studio Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Desktop Left Sidebar */}
        <LeftSidebar
          pages={pages}
          activePageId={activePage?.id ?? null}
          pdfDocs={pdfDocs}
          outline={outline}
          attachments={attachments}
          onSelectPage={scrollToPage}
          onSelectPageIndex={(idx) => {
            const p = pages[idx];
            if (p) scrollToPage(p.id);
          }}
          onRotatePage={(id) => handleRotatePage(id, 90)}
          onDuplicatePage={handleDuplicatePage}
          onDeletePage={handleDeletePage}
          onReorderPages={handleReorderPages}
          onInsertBlankPage={handleInsertBlankPage}
          onOpenPageManager={() => setShowPageManager(true)}
        />

        {/* Center Document Viewport */}
        <main className="relative flex-1 min-w-0 flex flex-col bg-slate-200/80 dark:bg-slate-950">
          <div
            ref={workspaceRef}
            onScroll={handleWorkspaceScroll}
            onDragOver={(e) => {
              if (Array.from(e.dataTransfer.types).includes('Files')) e.preventDefault();
            }}
            onDrop={(e) => {
              const f = e.dataTransfer?.files?.[0];
              if (!f) return;
              if (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')) {
                e.preventDefault();
                handleUploadPdfFile(f);
              }
            }}
            onPointerDown={(e) => {
              if (activeTool === 'hand' && workspaceRef.current) {
                handPanRef.current = {
                  startX: e.clientX,
                  startY: e.clientY,
                  scrollLeft: workspaceRef.current.scrollLeft,
                  scrollTop: workspaceRef.current.scrollTop,
                };
              }
            }}
            onPointerMove={(e) => {
              if (handPanRef.current && workspaceRef.current) {
                workspaceRef.current.scrollLeft =
                  handPanRef.current.scrollLeft - (e.clientX - handPanRef.current.startX);
                workspaceRef.current.scrollTop =
                  handPanRef.current.scrollTop - (e.clientY - handPanRef.current.startY);
              }
            }}
            onPointerUp={() => {
              handPanRef.current = null;
            }}
            className={`flex-1 overflow-auto p-3 sm:p-6 pb-20 ${
              activeTool === 'hand' ? 'cursor-grab active:cursor-grabbing' : ''
            }`}
          >
            {pages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center gap-3 text-center">
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  Drop a PDF here or upload a file to begin editing.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => pdfInputRef.current?.click()}
                    className="px-4 py-2 rounded-md bg-blue-600 text-white text-xs font-medium"
                  >
                    Upload PDF
                  </button>
                  <button
                    type="button"
                    onClick={handleCreateBlankPdf}
                    className="px-4 py-2 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium"
                  >
                    New Blank PDF
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center">
                {pages.map((p, idx) => (
                  <div
                    key={p.id}
                    ref={(el) => {
                      pageContainerRefs.current[p.id] = el;
                    }}
                  >
                    <PageCanvas
                      page={p}
                      pageIndex={idx}
                      totalPages={pages.length}
                      zoom={zoom}
                      pdfDocs={pdfDocs}
                      overlays={overlays}
                      activeTool={activeTool}
                      selectedObjectId={activePage?.id === p.id ? selectedObjectId : null}
                      drawingSettings={drawingSettings}
                      textDefaults={textDefaults}
                      onSelectPage={(pid) => setActivePageId(pid)}
                      onSelectObject={(pid, oid) => {
                        setActivePageId(pid);
                        setSelectedObjectId(oid);
                      }}
                      onAddObject={handleAddObject}
                      onUpdateObject={handleUpdateObject}
                      onDeleteObject={handleDeleteObject}
                      onContextMenu={(e, pageId, pdfCoords, objectId) => {
                        setActivePageId(pageId);
                        if (objectId) setSelectedObjectId(objectId);
                        setContextMenu({
                          x: e.clientX,
                          y: e.clientY,
                          pageId,
                          pdfCoords,
                          objectId,
                        });
                      }}
                      onRequestImageUploadAt={(pageId, x, y) => {
                        pendingImageActionRef.current = { mode: 'insert', pageId, x, y };
                        imageInputRef.current?.click();
                      }}
                      onRequestSignatureAt={(pageId, x, y) => {
                        setPendingSignaturePos({ pageId, x, y });
                        setShowSignatureModal(true);
                      }}
                      onRequestLinkAt={(pageId, rect) => {
                        setPendingLinkTarget({ pageId, rect });
                      }}
                      onRunOcr={handleRunOcr}
                      onImageDrop={async (pageId, file, x, y) => {
                        pendingImageActionRef.current = { mode: 'insert', pageId, x, y };
                        await handleImageFileSelected(file);
                      }}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Floating Desktop Zoom & Navigation Bar */}
          {pages.length > 0 && (
            <div className="hidden lg:flex absolute bottom-4 left-1/2 -translate-x-1/2 z-30 items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 shadow-lg text-xs">
              <button
                type="button"
                disabled={activePageIndex <= 0}
                onClick={() => {
                  const prev = pages[activePageIndex - 1];
                  if (prev) scrollToPage(prev.id);
                }}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
                title="Previous page"
              >
                <ChevronUp className="w-4 h-4" />
              </button>
              <span className="px-1.5 tabular-nums font-medium text-slate-700 dark:text-slate-200">
                {activePageIndex + 1} / {pages.length}
              </span>
              <button
                type="button"
                disabled={activePageIndex >= pages.length - 1}
                onClick={() => {
                  const next = pages[activePageIndex + 1];
                  if (next) scrollToPage(next.id);
                }}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
                title="Next page"
              >
                <ChevronDown className="w-4 h-4" />
              </button>

              <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-1" />

              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.25, Math.round((z - 0.15) * 100) / 100))}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                title="Zoom Out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="w-12 text-center tabular-nums font-medium">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, Math.round((z + 0.15) * 100) / 100))}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                title="Zoom In"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>

              <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-1" />

              <button
                type="button"
                onClick={fitWidth}
                className="px-2 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 whitespace-nowrap"
                title="Fit page width"
              >
                <Maximize className="w-3 h-3" />
                Fit Width
              </button>
              <button
                type="button"
                onClick={fitPage}
                className="px-2 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 whitespace-nowrap"
                title="Fit page to screen"
              >
                <Minimize2 className="w-3 h-3" />
                Fit Page
              </button>
            </div>
          )}
        </main>

        {/* Desktop Right Sidebar: Properties Inspector */}
        <RightSidebar
          activeTool={activeTool}
          activePage={activePage}
          selectedObject={selectedObject}
          drawingSettings={drawingSettings}
          textDefaults={textDefaults}
          ocrRunning={ocrRunning}
          ocrProgress={ocrProgress}
          onUpdateDrawingSettings={(patch) => setDrawingSettings((d) => ({ ...d, ...patch }))}
          onUpdateTextDefaults={(patch) => setTextDefaults((t) => ({ ...t, ...patch }))}
          onUpdateObject={handleUpdateObject}
          onDeleteObject={handleDeleteObject}
          onMoveObjectOrder={handleMoveObjectOrder}
          onOpenCropModal={(pageId, img) => setCropTarget({ pageId, image: img })}
          onReplaceImage={(pageId, objectId) => {
            pendingImageActionRef.current = {
              mode: 'replace',
              pageId,
              x: 0,
              y: 0,
              replaceObjectId: objectId,
            };
            imageInputRef.current?.click();
          }}
          onRotatePage={handleRotatePage}
          onResizePage={handleResizePage}
          onRunOcr={handleRunOcr}
          onOpenOverlaysModal={() => setShowOverlaysModal(true)}
        />
      </div>

      {/* Mobile & Tablet Thumb-Zone Bottom Control Bar */}
      <nav className="lg:hidden shrink-0 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md pb-mobile-safe px-2 py-1 flex items-center justify-between gap-1 z-30">
        <button
          type="button"
          onClick={() => setMobileDrawer((d) => (d === 'pages' ? 'none' : 'pages'))}
          className={`min-h-[42px] px-2.5 rounded-lg flex flex-col items-center justify-center text-[10px] font-medium ${
            mobileDrawer === 'pages'
              ? 'text-blue-600 bg-blue-50 dark:bg-blue-950/50'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <Layers className="w-4 h-4 mb-0.5" />
          <span>Pages</span>
        </button>

        <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg px-1 py-0.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.25, Math.round((z - 0.12) * 100) / 100))}
            className="min-h-[36px] min-w-[34px] flex items-center justify-center text-slate-700 dark:text-slate-200"
            aria-label="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={fitWidth}
            className="min-h-[36px] px-1.5 text-[11px] font-semibold tabular-nums text-slate-700 dark:text-slate-200"
            title="Tap to fit page width"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3, Math.round((z + 0.12) * 100) / 100))}
            className="min-h-[36px] min-w-[34px] flex items-center justify-center text-slate-700 dark:text-slate-200"
            aria-label="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleManualSave}
          disabled={isSaving}
          className="min-h-[42px] px-2.5 rounded-lg flex flex-col items-center justify-center text-[10px] font-medium text-slate-600 dark:text-slate-300"
        >
          <Save className="w-4 h-4 mb-0.5" />
          <span>{isSaving ? 'Saving' : 'Save'}</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileDrawer((d) => (d === 'properties' ? 'none' : 'properties'))}
          className={`min-h-[42px] px-2.5 rounded-lg flex flex-col items-center justify-center text-[10px] font-medium ${
            mobileDrawer === 'properties'
              ? 'text-blue-600 bg-blue-50 dark:bg-blue-950/50'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <Sliders className="w-4 h-4 mb-0.5" />
          <span>Style</span>
        </button>
      </nav>

      {/* Mobile Pages Slide-Over Drawer */}
      {mobileDrawer === 'pages' && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-xs flex"
          onClick={() => setMobileDrawer('none')}
        >
          <div
            className="w-[82vw] max-w-xs h-full shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <LeftSidebar
              isMobileDrawer
              onCloseDrawer={() => setMobileDrawer('none')}
              pages={pages}
              activePageId={activePage?.id ?? null}
              pdfDocs={pdfDocs}
              outline={outline}
              attachments={attachments}
              onSelectPage={(pid) => {
                scrollToPage(pid);
                setMobileDrawer('none');
              }}
              onSelectPageIndex={(idx) => {
                const p = pages[idx];
                if (p) {
                  scrollToPage(p.id);
                  setMobileDrawer('none');
                }
              }}
              onRotatePage={(id) => handleRotatePage(id, 90)}
              onDuplicatePage={handleDuplicatePage}
              onDeletePage={handleDeletePage}
              onReorderPages={handleReorderPages}
              onInsertBlankPage={handleInsertBlankPage}
              onOpenPageManager={() => {
                setMobileDrawer('none');
                setShowPageManager(true);
              }}
            />
          </div>
        </div>
      )}

      {/* Mobile Properties Bottom Sheet */}
      {mobileDrawer === 'properties' && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-xs flex items-end"
          onClick={() => setMobileDrawer('none')}
        >
          <div
            className="w-full max-h-[78dvh] rounded-t-2xl overflow-hidden shadow-2xl border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pb-mobile-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto my-2" />
            <div className="h-[calc(78dvh-28px)]">
              <RightSidebar
                isMobileDrawer
                onCloseDrawer={() => setMobileDrawer('none')}
                activeTool={activeTool}
                activePage={activePage}
                selectedObject={selectedObject}
                drawingSettings={drawingSettings}
                textDefaults={textDefaults}
                ocrRunning={ocrRunning}
                ocrProgress={ocrProgress}
                onUpdateDrawingSettings={(patch) => setDrawingSettings((d) => ({ ...d, ...patch }))}
                onUpdateTextDefaults={(patch) => setTextDefaults((t) => ({ ...t, ...patch }))}
                onUpdateObject={handleUpdateObject}
                onDeleteObject={handleDeleteObject}
                onMoveObjectOrder={handleMoveObjectOrder}
                onOpenCropModal={(pageId, img) => {
                  setMobileDrawer('none');
                  setCropTarget({ pageId, image: img });
                }}
                onReplaceImage={(pageId, objectId) => {
                  setMobileDrawer('none');
                  pendingImageActionRef.current = {
                    mode: 'replace',
                    pageId,
                    x: 0,
                    y: 0,
                    replaceObjectId: objectId,
                  };
                  imageInputRef.current?.click();
                }}
                onRotatePage={handleRotatePage}
                onResizePage={handleResizePage}
                onRunOcr={(pid) => {
                  setMobileDrawer('none');
                  handleRunOcr(pid);
                }}
                onOpenOverlaysModal={() => {
                  setMobileDrawer('none');
                  setShowOverlaysModal(true);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Context Menu */}
      {contextMenu && (
        <div
          style={{
            left: Math.max(8, Math.min(contextMenu.x, (typeof window !== 'undefined' ? window.innerWidth : 800) - 204)),
            top: Math.max(8, Math.min(contextMenu.y, (typeof window !== 'undefined' ? window.innerHeight : 600) - 220)),
          }}
          className="fixed z-50 w-48 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl py-1 text-xs"
        >
          {contextMenu.objectId ? (
            <>
              <button
                type="button"
                onClick={() => {
                  const p = pages.find((pg) => pg.id === contextMenu.pageId);
                  const obj = p?.objects.find((o) => o.id === contextMenu.objectId);
                  if (p && obj && 'x' in obj && 'y' in obj) {
                    const dup = {
                      ...structuredClone(obj),
                      id: crypto.randomUUID(),
                      x: obj.x + 16,
                      y: obj.y + 16,
                    } as PageObject;
                    handleAddObject(p.id, dup, true);
                    setSelectedObjectId(dup.id);
                  }
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                <Copy className="w-3.5 h-3.5" /> Duplicate Object
              </button>
              {(() => {
                const p = pages.find((pg) => pg.id === contextMenu.pageId);
                const obj = p?.objects.find((o) => o.id === contextMenu.objectId);
                if (obj?.type === 'image') {
                  return (
                    <button
                      type="button"
                      onClick={() => setCropTarget({ pageId: contextMenu.pageId, image: obj })}
                      className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                    >
                      <Crop className="w-3.5 h-3.5" /> Crop Image
                    </button>
                  );
                }
                return null;
              })()}
              <button
                type="button"
                onClick={() =>
                  handleMoveObjectOrder(contextMenu.pageId, contextMenu.objectId!, 'forward')
                }
                className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Bring Forward
              </button>
              <button
                type="button"
                onClick={() =>
                  handleMoveObjectOrder(contextMenu.pageId, contextMenu.objectId!, 'backward')
                }
                className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Send Backward
              </button>
              <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
              <button
                type="button"
                onClick={() => handleDeleteObject(contextMenu.pageId, contextMenu.objectId!)}
                className="w-full px-3 py-1.5 text-left text-red-600 hover:bg-red-50 dark:hover:bg-red-950/60 flex items-center gap-2"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  const id = crypto.randomUUID();
                  handleAddObject(
                    contextMenu.pageId,
                    {
                      id,
                      type: 'text',
                      x: contextMenu.pdfCoords.x,
                      y: contextMenu.pdfCoords.y,
                      width: 200,
                      height: 44,
                      content: 'New text',
                      ...textDefaults,
                      opacity: 1,
                    },
                    true
                  );
                  setSelectedObjectId(id);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                <Type className="w-3.5 h-3.5" /> Insert Text Here
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = crypto.randomUUID();
                  handleAddObject(
                    contextMenu.pageId,
                    {
                      id,
                      type: 'whiteout',
                      x: contextMenu.pdfCoords.x,
                      y: contextMenu.pdfCoords.y,
                      width: 120,
                      height: 28,
                      color: '#ffffff',
                    },
                    true
                  );
                  setSelectedObjectId(id);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                <SquareSlash className="w-3.5 h-3.5" /> Add Whiteout Here
              </button>
              <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
              <button
                type="button"
                onClick={() => handleRotatePage(contextMenu.pageId, 90)}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                <RotateCw className="w-3.5 h-3.5" /> Rotate Page 90°
              </button>
              <button
                type="button"
                onClick={() => handleRunOcr(contextMenu.pageId)}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                <ScanText className="w-3.5 h-3.5" /> Run OCR on Page
              </button>
            </>
          )}
        </div>
      )}

      {/* Modals */}
      {showSignatureModal && (
        <SignatureModal
          onClose={() => setShowSignatureModal(false)}
          onInsertSignature={(src, width, height) => {
            const targetId = pendingSignaturePos?.pageId || activePage?.id;
            if (!targetId) return;
            const id = crypto.randomUUID();
            handleAddObject(
              targetId,
              {
                id,
                type: 'signature',
                x: pendingSignaturePos?.x ?? 80,
                y: pendingSignaturePos?.y ?? 120,
                width,
                height,
                src,
                opacity: 1,
                rotation: 0,
              },
              true
            );
            setSelectedObjectId(id);
            setActiveTool('select');
          }}
        />
      )}

      {cropTarget && (
        <CropImageModal
          image={cropTarget.image}
          onClose={() => setCropTarget(null)}
          onApply={(newSrc, crop, newWidth, newHeight) => {
            handleUpdateObject(
              cropTarget.pageId,
              cropTarget.image.id,
              { src: newSrc, crop, width: newWidth, height: newHeight },
              true
            );
          }}
        />
      )}

      {showPageManager && (
        <PageManagerModal
          pages={pages}
          pdfDocs={pdfDocs}
          onClose={() => setShowPageManager(false)}
          onReorder={handleReorderPages}
          onRotateSelected={(ids) => {
            const next = pages.map((p) => {
              if (!ids.includes(p.id)) return p;
              return {
                ...p,
                rotation: normalizeRotation(p.rotation + 90),
                width: p.height,
                height: p.width,
              };
            });
            commitDocumentState(next);
          }}
          onDeleteSelected={(ids) => {
            const next = pages.filter((p) => !ids.includes(p.id));
            if (next.length === 0) return;
            commitDocumentState(next);
            setActivePageId(next[0].id);
          }}
          onDuplicatePage={handleDuplicatePage}
          onInsertBlank={handleInsertBlankPage}
          onMergeFiles={handleMergeFiles}
          onExtractSelected={handleExtractPages}
          onSplitRange={handleSplitRange}
        />
      )}

      {showOverlaysModal && (
        <OverlaysModal
          overlays={overlays}
          onClose={() => setShowOverlaysModal(false)}
          onSave={(nextOverlays) => commitDocumentState(pages, nextOverlays)}
        />
      )}

      {pendingLinkTarget && (
        <LinkModal
          onClose={() => setPendingLinkTarget(null)}
          onConfirm={(url, label) => {
            const id = crypto.randomUUID();
            handleAddObject(
              pendingLinkTarget.pageId,
              {
                id,
                type: 'link',
                x: pendingLinkTarget.rect.x,
                y: pendingLinkTarget.rect.y,
                width: pendingLinkTarget.rect.width,
                height: pendingLinkTarget.rect.height,
                url,
                label: label || undefined,
              },
              true
            );
            setSelectedObjectId(id);
            setActiveTool('select');
          }}
        />
      )}

      {showSessionsModal && (
        <SessionsModal
          sessions={savedSessions}
          onClose={() => setShowSessionsModal(false)}
          onUploadPdf={() => pdfInputRef.current?.click()}
          onCreateBlankPdf={handleCreateBlankPdf}
          onLoadSamplePdf={handleLoadSamplePdf}
          onLoadSession={async (id) => {
            const s = await loadDocumentSession(id);
            if (!s) return;
            const proxies: Record<string, PdfJsDocument> = {};
            for (const [docId, buf] of Object.entries(s.sourceDocs)) {
              proxies[docId] = await loadPdfJsDocument(buf);
            }
            setSessionId(s.id);
            saveWorkspacePrefs({ lastSessionId: s.id });
            setDocName(s.name);
            setSourceDocs(s.sourceDocs);
            setPdfDocs(proxies);
            setPages(s.pages);
            setOverlays(s.overlays);
            setActivePageId(
              s.activePageId && s.pages.some((p) => p.id === s.activePageId)
                ? s.activePageId
                : s.pages[0]?.id ?? null
            );
            if (typeof s.zoom === 'number') setZoom(s.zoom);
            if (s.activeTool) setActiveTool(s.activeTool);
            if (s.drawingSettings) setDrawingSettings(s.drawingSettings);
            if (s.textDefaults) setTextDefaults(s.textDefaults);
            setSelectedObjectId(null);
            setHistory([
              { pages: clonePages(s.pages), overlays: structuredClone(s.overlays) },
            ]);
            setHistoryIndex(0);
            showToast(`Loaded "${s.name}"`);
          }}
          onDeleteSession={async (id) => {
            await deleteDocumentSession(id);
            setSavedSessions(await listDocumentSessions());
          }}
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-20 lg:bottom-16 left-4 right-4 sm:left-auto sm:right-5 z-50 px-4 py-2.5 rounded-lg text-xs font-medium shadow-lg border text-center sm:text-left ${
            toast.kind === 'error'
              ? 'bg-red-600 text-white border-red-700'
              : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-800 dark:border-slate-200'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}
