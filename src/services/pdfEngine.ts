import '../utils/polyfills';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from '../workers/pdfWorker.ts?worker&url';
import {
  PDFDocument,
  PDFName,
  PDFString,
  StandardFonts,
  degrees,
  rgb,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import { createWorker } from 'tesseract.js';
import type {
  AttachmentInfo,
  DocumentOverlays,
  ExtractedTextItem,
  FontFamily,
  ImageCrop,
  OutlineNode,
  PageModel,
  PageObject,
  ShapeObject,
  StrokeObject,
  TextObject,
} from '../types/editor';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type PdfJsDocument = pdfjsLib.PDFDocumentProxy;
const activeRenderTasks = new WeakMap<HTMLCanvasElement, pdfjsLib.RenderTask>();

export function normalizeRotation(deg: number): 0 | 90 | 180 | 270 {
  const n = ((deg % 360) + 360) % 360;
  if (n === 90 || n === 180 || n === 270) return n;
  return 0;
}

export async function loadPdfJsDocument(buffer: ArrayBuffer): Promise<PdfJsDocument> {
  // Always slice so PDF.js worker transfer never detaches caller's ArrayBuffer
  const copy = new Uint8Array(buffer.slice(0));
  const loadingTask = pdfjsLib.getDocument({
    data: copy,
    useSystemFonts: true,
  });
  return loadingTask.promise;
}

export async function extractPagesMetadata(
  pdfDoc: PdfJsDocument,
  sourceDocId: string
): Promise<PageModel[]> {
  const pages: PageModel[] = [];
  for (let i = 1; i <= pdfDoc.numPages; i++) {
    const page = await pdfDoc.getPage(i);
    const rot = normalizeRotation(page.rotate);
    const viewport = page.getViewport({ scale: 1, rotation: rot });
    pages.push({
      id: crypto.randomUUID(),
      sourceDocId,
      sourcePageIndex: i - 1,
      width: Math.round(viewport.width * 100) / 100,
      height: Math.round(viewport.height * 100) / 100,
      originalWidth: Math.round(viewport.width * 100) / 100,
      originalHeight: Math.round(viewport.height * 100) / 100,
      originalRotation: rot,
      rotation: rot,
      objects: [],
    });
  }
  return pages;
}

export async function extractDocumentOutline(pdfDoc: PdfJsDocument): Promise<OutlineNode[]> {
  try {
    const outline = await pdfDoc.getOutline();
    if (!outline) return [];

    const mapNode = async (item: {
      title: string;
      dest: string | unknown[] | null;
      items?: unknown[];
    }): Promise<OutlineNode> => {
      let pageIndex: number | null = null;
      try {
        let destArray: unknown[] | null = null;
        if (typeof item.dest === 'string') {
          destArray = await pdfDoc.getDestination(item.dest);
        } else if (Array.isArray(item.dest)) {
          destArray = item.dest;
        }
        if (destArray && destArray[0]) {
          pageIndex = await pdfDoc.getPageIndex(destArray[0] as Parameters<typeof pdfDoc.getPageIndex>[0]);
        }
      } catch {
        pageIndex = null;
      }

      const children = Array.isArray(item.items)
        ? await Promise.all(
            (item.items as Array<{ title: string; dest: string | unknown[] | null; items?: unknown[] }>).map(
              mapNode
            )
          )
        : [];

      return {
        title: item.title || 'Untitled Bookmark',
        pageIndex,
        items: children,
      };
    };

    return Promise.all(outline.map(mapNode));
  } catch {
    return [];
  }
}

export async function extractDocumentAttachments(pdfDoc: PdfJsDocument): Promise<AttachmentInfo[]> {
  try {
    const attachments = await pdfDoc.getAttachments();
    if (!attachments) return [];
    return Object.values(attachments).map((att) => ({
      name: att.filename || 'attachment',
      size: att.content?.byteLength ?? 0,
      content: att.content,
    }));
  } catch {
    return [];
  }
}

export async function renderPdfPageToCanvas(
  pdfDoc: PdfJsDocument,
  pageIndexZeroBased: number,
  targetWidthPx: number,
  targetHeightPx: number,
  rotation: 0 | 90 | 180 | 270,
  canvas: HTMLCanvasElement
): Promise<void> {
  const prevTask = activeRenderTasks.get(canvas);
  if (prevTask) {
    try {
      prevTask.cancel();
    } catch {
      // ignore
    }
    activeRenderTasks.delete(canvas);
  }

  const page = await pdfDoc.getPage(pageIndexZeroBased + 1);
  const baseViewport = page.getViewport({ scale: 1, rotation });
  const scaleX = targetWidthPx / baseViewport.width;
  const scaleY = targetHeightPx / baseViewport.height;
  const scale = Math.min(scaleX, scaleY);

  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const viewport = page.getViewport({ scale: scale * dpr, rotation });

  const pixelW = Math.max(1, Math.round(targetWidthPx * dpr));
  const pixelH = Math.max(1, Math.round(targetHeightPx * dpr));

  canvas.width = pixelW;
  canvas.height = pixelH;
  canvas.style.width = `${Math.round(targetWidthPx)}px`;
  canvas.style.height = `${Math.round(targetHeightPx)}px`;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, pixelW, pixelH);

  // Center the PDF page if custom dimensions differ from original aspect ratio
  const offsetX = Math.max(0, (pixelW - viewport.width) / 2);
  const offsetY = Math.max(0, (pixelH - viewport.height) / 2);
  ctx.translate(offsetX, offsetY);

  const renderTask = page.render({
    canvasContext: ctx,
    viewport,
    canvas,
  });
  activeRenderTasks.set(canvas, renderTask);

  try {
    await renderTask.promise;
  } catch (err) {
    if (err && typeof err === 'object' && 'name' in err && err.name === 'RenderingCancelledException') {
      return;
    }
    throw err;
  } finally {
    if (activeRenderTasks.get(canvas) === renderTask) {
      activeRenderTasks.delete(canvas);
    }
    ctx.restore();
  }
}

export async function extractSelectableText(
  pdfDoc: PdfJsDocument,
  pageModel: PageModel
): Promise<ExtractedTextItem[]> {
  if (pageModel.sourceDocId === 'blank' || pageModel.sourcePageIndex < 0) {
    return [];
  }

  const page = await pdfDoc.getPage(pageModel.sourcePageIndex + 1);
  const baseViewport = page.getViewport({ scale: 1, rotation: pageModel.rotation });
  const scaleX = pageModel.width / baseViewport.width;
  const scaleY = pageModel.height / baseViewport.height;
  const fitScale = Math.min(scaleX, scaleY);
  const offsetX = Math.max(0, (pageModel.width - baseViewport.width * fitScale) / 2);
  const offsetY = Math.max(0, (pageModel.height - baseViewport.height * fitScale) / 2);

  const viewport = page.getViewport({ scale: fitScale, rotation: pageModel.rotation });
  const textContent = await page.getTextContent();

  interface RawSpan {
    text: string;
    x: number;
    y: number;
    width: number;
    height: number;
    fontSize: number;
    fontName: string;
  }

  const rawSpans: RawSpan[] = [];
  for (const rawItem of textContent.items) {
    if (!('str' in rawItem) || !rawItem.str.trim()) continue;
    const tx = pdfjsLib.Util.transform(viewport.transform, rawItem.transform);
    const fontHeight = Math.hypot(tx[2], tx[3]) || Math.hypot(tx[0], tx[1]) || 12;
    const width = Math.max(4, rawItem.width * fitScale);
    const height = Math.max(8, fontHeight * 1.2);
    const x = tx[4] + offsetX;
    const y = tx[5] - fontHeight * 0.88 + offsetY;
    rawSpans.push({
      text: rawItem.str,
      x,
      y,
      width,
      height,
      fontSize: Math.round(fontHeight * 10) / 10,
      fontName: rawItem.fontName || 'Helvetica',
    });
  }

  // Merge spans on the same baseline line for natural Word-like phrase/line editing
  rawSpans.sort((a, b) => (Math.abs(a.y - b.y) < 4 ? a.x - b.x : a.y - b.y));
  const merged: ExtractedTextItem[] = [];

  for (const span of rawSpans) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      Math.abs(prev.y - span.y) <= Math.max(4, prev.fontSize * 0.35) &&
      span.x - (prev.x + prev.width) <= prev.fontSize * 1.5 &&
      span.x >= prev.x - 4
    ) {
      const gap = span.x - (prev.x + prev.width);
      const joiner = gap > prev.fontSize * 0.18 ? ' ' : '';
      prev.text = `${prev.text}${joiner}${span.text}`;
      const newRight = Math.max(prev.x + prev.width, span.x + span.width);
      prev.width = newRight - prev.x;
      prev.height = Math.max(prev.height, span.height);
    } else {
      merged.push({
        id: crypto.randomUUID(),
        text: span.text,
        x: span.x,
        y: span.y,
        width: span.width,
        height: span.height,
        fontSize: span.fontSize,
        fontName: span.fontName,
      });
    }
  }

  return merged;
}

export async function runPageOcr(
  pdfDoc: PdfJsDocument,
  pageModel: PageModel,
  onProgress?: (progress: number) => void
): Promise<TextObject[]> {
  const ocrScale = 2.0;
  const offscreen = document.createElement('canvas');

  if (pageModel.sourceDocId !== 'blank' && pageModel.sourcePageIndex >= 0) {
    const page = await pdfDoc.getPage(pageModel.sourcePageIndex + 1);
    const baseViewport = page.getViewport({ scale: 1, rotation: pageModel.rotation });
    const fitScale = Math.min(pageModel.width / baseViewport.width, pageModel.height / baseViewport.height);
    const viewport = page.getViewport({ scale: fitScale * ocrScale, rotation: pageModel.rotation });
    offscreen.width = Math.round(pageModel.width * ocrScale);
    offscreen.height = Math.round(pageModel.height * ocrScale);
    const ctx = offscreen.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, offscreen.width, offscreen.height);
      const offsetX = Math.max(0, (offscreen.width - viewport.width) / 2);
      const offsetY = Math.max(0, (offscreen.height - viewport.height) / 2);
      ctx.translate(offsetX, offsetY);
      await page.render({ canvasContext: ctx, viewport, canvas: offscreen }).promise;
    }
  } else {
    offscreen.width = Math.round(pageModel.width * ocrScale);
    offscreen.height = Math.round(pageModel.height * ocrScale);
    const ctx = offscreen.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, offscreen.width, offscreen.height);
    }
  }

  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.(Math.round(m.progress * 100));
      }
    },
  });

  try {
    const result = await worker.recognize(offscreen, {}, { blocks: true });
    const textObjects: TextObject[] = [];
    const blocks = result.data.blocks ?? [];
    for (const block of blocks) {
      for (const para of block.paragraphs ?? []) {
        for (const line of para.lines ?? []) {
          const text = line.text.trim();
          if (!text) continue;
          const x = line.bbox.x0 / ocrScale;
          const y = line.bbox.y0 / ocrScale;
          const width = Math.max(40, (line.bbox.x1 - line.bbox.x0) / ocrScale + 8);
          const height = Math.max(14, (line.bbox.y1 - line.bbox.y0) / ocrScale + 4);
          const estFontSize = Math.max(8, Math.min(48, Math.round(height * 0.72)));

          textObjects.push({
            id: crypto.randomUUID(),
            type: 'text',
            x,
            y,
            width,
            height,
            content: text,
            fontFamily: 'Arial',
            fontSize: estFontSize,
            bold: false,
            italic: false,
            underline: false,
            strikethrough: false,
            textAlign: 'left',
            color: '#0f172a',
            backgroundColor: '#ffffff',
            highlightColor: 'transparent',
            lineHeight: 1.25,
            letterSpacing: 0,
            listType: 'none',
            opacity: 1,
            isEditedOriginal: true,
          });
        }
      }
    }
    return textObjects;
  } finally {
    await worker.terminate();
  }
}

export async function processImageFile(file: File): Promise<{
  src: string;
  originalSrc: string;
  mimeType: 'image/png' | 'image/jpeg';
  naturalWidth: number;
  naturalHeight: number;
}> {
  const isJpeg = file.type === 'image/jpeg' || file.type === 'image/jpg';
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Unsupported or corrupt image file'));
    image.src = rawUrl;
  });

  const naturalWidth = img.naturalWidth || 400;
  const naturalHeight = img.naturalHeight || 300;

  // Rasterize SVG/WEBP/other formats cleanly to PNG so pdf-lib can always embed them
  if (file.type === 'image/png' || isJpeg) {
    const mimeType = isJpeg ? 'image/jpeg' : 'image/png';
    return {
      src: rawUrl,
      originalSrc: rawUrl,
      mimeType,
      naturalWidth,
      naturalHeight,
    };
  }

  const canvas = document.createElement('canvas');
  // Upscale small SVGs so they print crisply
  const scale = naturalWidth < 400 ? 2 : 1;
  canvas.width = Math.max(1, Math.round(naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const pngUrl = canvas.toDataURL('image/png');
  return {
    src: pngUrl,
    originalSrc: pngUrl,
    mimeType: 'image/png',
    naturalWidth: canvas.width,
    naturalHeight: canvas.height,
  };
}

export async function applyImageCrop(
  originalSrc: string,
  crop: ImageCrop,
  mimeType: 'image/png' | 'image/jpeg'
): Promise<string> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Unable to load image for cropping'));
    image.src = originalSrc;
  });

  const sx = Math.max(0, Math.round(crop.x * img.naturalWidth));
  const sy = Math.max(0, Math.round(crop.y * img.naturalHeight));
  const sw = Math.max(1, Math.round(crop.width * img.naturalWidth));
  const sh = Math.max(1, Math.round(crop.height * img.naturalHeight));

  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext('2d');
  if (!ctx) return originalSrc;
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  return canvas.toDataURL(mimeType);
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const cleaned = hex.replace('#', '').trim();
  if (cleaned.length === 3) {
    const r = parseInt(cleaned[0] + cleaned[0], 16) / 255;
    const g = parseInt(cleaned[1] + cleaned[1], 16) / 255;
    const b = parseInt(cleaned[2] + cleaned[2], 16) / 255;
    return { r, g, b };
  }
  if (cleaned.length === 6) {
    const r = parseInt(cleaned.slice(0, 2), 16) / 255;
    const g = parseInt(cleaned.slice(2, 4), 16) / 255;
    const b = parseInt(cleaned.slice(4, 6), 16) / 255;
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return { r, g, b };
    }
  }
  return { r: 0.06, g: 0.09, b: 0.16 };
}

function isWinAnsiSafe(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    // Allow printable ASCII, newline, tab, and standard Latin-1 printable range
    if (code === 9 || code === 10 || code === 13) continue;
    if (code >= 32 && code <= 255) continue;
    // Allow common bullet & typographic punctuation present in WinAnsi
    if (code === 0x2022 || code === 0x2013 || code === 0x2014 || code === 0x2018 || code === 0x2019 || code === 0x201c || code === 0x201d) {
      continue;
    }
    return false;
  }
  return true;
}

function selectStandardFontKey(
  family: FontFamily,
  bold: boolean,
  italic: boolean
): StandardFonts {
  const isSerif = family === 'Times New Roman' || family === 'Georgia';
  const isMono = family === 'Courier New';

  if (isMono) {
    if (bold && italic) return StandardFonts.CourierBoldOblique;
    if (bold) return StandardFonts.CourierBold;
    if (italic) return StandardFonts.CourierOblique;
    return StandardFonts.Courier;
  }
  if (isSerif) {
    if (bold && italic) return StandardFonts.TimesRomanBoldItalic;
    if (bold) return StandardFonts.TimesRomanBold;
    if (italic) return StandardFonts.TimesRomanItalic;
    return StandardFonts.TimesRoman;
  }
  if (bold && italic) return StandardFonts.HelveticaBoldOblique;
  if (bold) return StandardFonts.HelveticaBold;
  if (italic) return StandardFonts.HelveticaOblique;
  return StandardFonts.Helvetica;
}

function wrapParagraphLines(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
  letterSpacing: number
): string[] {
  if (!text) return [''];
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  const measure = (s: string) =>
    font.widthOfTextAtSize(s, fontSize) + Math.max(0, s.length - 1) * letterSpacing;

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (measure(candidate) <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

async function renderTextObjectToPngDataUrl(obj: TextObject): Promise<string> {
  const scale = 3;
  const w = Math.max(20, Math.ceil(obj.width));
  const h = Math.max(20, Math.ceil(obj.height));
  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.scale(scale, scale);
  if (obj.backgroundColor && obj.backgroundColor !== 'transparent') {
    ctx.fillStyle = obj.backgroundColor;
    ctx.fillRect(0, 0, w, h);
  }

  ctx.globalAlpha = obj.opacity;
  const fontPrefix = `${obj.italic ? 'italic ' : ''}${obj.bold ? 'bold ' : ''}`;
  ctx.font = `${fontPrefix}${obj.fontSize}px "${obj.fontFamily}", sans-serif`;
  ctx.fillStyle = obj.color;
  ctx.textBaseline = 'top';

  const pad = 4;
  const maxW = Math.max(10, w - pad * 2);
  const paragraphs = obj.content.split('\n');
  let cursorY = pad;
  const stepY = obj.fontSize * obj.lineHeight;

  paragraphs.forEach((para, idx) => {
    const prefix =
      obj.listType === 'bullet' ? '• ' : obj.listType === 'number' ? `${idx + 1}. ` : '';
    const fullText = prefix + para;
    const words = fullText.split(/\s+/);
    let line = '';
    const lines: string[] = [];
    for (const word of words) {
      const cand = line ? `${line} ${word}` : word;
      if (ctx.measureText(cand).width <= maxW || !line) {
        line = cand;
      } else {
        lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
    if (lines.length === 0) lines.push('');

    for (const l of lines) {
      const lw = ctx.measureText(l).width;
      let lx = pad;
      if (obj.textAlign === 'center') lx = pad + (maxW - lw) / 2;
      else if (obj.textAlign === 'right') lx = pad + (maxW - lw);

      if (obj.highlightColor && obj.highlightColor !== 'transparent') {
        ctx.fillStyle = obj.highlightColor;
        ctx.fillRect(lx - 1, cursorY, lw + 2, obj.fontSize * 1.15);
      }
      ctx.fillStyle = obj.color;
      ctx.fillText(l, lx, cursorY);

      if (obj.underline) {
        ctx.fillRect(lx, cursorY + obj.fontSize * 1.05, lw, Math.max(1, obj.fontSize * 0.06));
      }
      if (obj.strikethrough) {
        ctx.fillRect(lx, cursorY + obj.fontSize * 0.52, lw, Math.max(1, obj.fontSize * 0.06));
      }
      cursorY += stepY;
    }
  });

  return canvas.toDataURL('image/png');
}

function addUriLinkAnnotation(
  pdfDoc: PDFDocument,
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  height: number,
  url: string
) {
  const safeUrl = url.startsWith('http://') || url.startsWith('https://') || url.startsWith('mailto:')
    ? url
    : `https://${url}`;

  const linkAnnotation = pdfDoc.context.obj({
    Type: 'Annot',
    Subtype: 'Link',
    Rect: [x, y, x + width, y + height],
    Border: [0, 0, 0],
    A: {
      Type: 'Action',
      S: 'URI',
      URI: PDFString.of(safeUrl),
    },
  });

  const linkRef = pdfDoc.context.register(linkAnnotation);
  const annots = page.node.lookup(PDFName.of('Annots'));
  if (annots && 'push' in annots && typeof annots.push === 'function') {
    annots.push(linkRef);
  } else {
    page.node.set(PDFName.of('Annots'), pdfDoc.context.obj([linkRef]));
  }
}

async function drawPageObjectsOnPdfPage(
  outPdf: PDFDocument,
  pdfPage: PDFPage,
  pageModel: PageModel,
  fontCache: Map<StandardFonts, PDFFont>
) {
  const pageH = pageModel.height;

  const getFont = async (key: StandardFonts): Promise<PDFFont> => {
    const existing = fontCache.get(key);
    if (existing) return existing;
    const loaded = await outPdf.embedFont(key);
    fontCache.set(key, loaded);
    return loaded;
  };

  for (const obj of pageModel.objects) {
    if (obj.type === 'whiteout') {
      const c = hexToRgb(obj.color);
      pdfPage.drawRectangle({
        x: obj.x,
        y: pageH - (obj.y + obj.height),
        width: obj.width,
        height: obj.height,
        color: rgb(c.r, c.g, c.b),
      });
    } else if (obj.type === 'stroke') {
      drawStrokeToPdf(pdfPage, obj, pageH);
    } else if (obj.type === 'shape') {
      drawShapeToPdf(pdfPage, obj, pageH);
    } else if (obj.type === 'image' || obj.type === 'signature') {
      await drawImageToPdf(outPdf, pdfPage, obj.src, obj.x, obj.y, obj.width, obj.height, obj.opacity, obj.rotation, pageH);
    } else if (obj.type === 'text') {
      await drawTextToPdf(outPdf, pdfPage, obj, pageH, getFont);
    } else if (obj.type === 'stamp') {
      const font = await getFont(StandardFonts.HelveticaBold);
      const c = hexToRgb(obj.color);
      const pdfY = pageH - (obj.y + obj.height);
      const rad = (-obj.rotation * Math.PI) / 180;
      const cx = obj.x + obj.width / 2;
      const cy = pdfY + obj.height / 2;
      // Draw subtle rotated stamp border & text centered around cx, cy
      pdfPage.drawRectangle({
        x: obj.x,
        y: pdfY,
        width: obj.width,
        height: obj.height,
        borderColor: rgb(c.r, c.g, c.b),
        borderWidth: 2,
        opacity: obj.opacity,
        borderOpacity: obj.opacity,
      });
      const fontSize = Math.max(10, Math.min(24, obj.height * 0.42));
      const tw = font.widthOfTextAtSize(obj.text, fontSize);
      pdfPage.drawText(obj.text, {
        x: cx - (tw / 2) * Math.cos(rad),
        y: cy - (fontSize * 0.35),
        size: fontSize,
        font,
        color: rgb(c.r, c.g, c.b),
        opacity: obj.opacity,
        rotate: degrees(-obj.rotation),
      });
    } else if (obj.type === 'link') {
      const c = hexToRgb('#2563eb');
      const pdfY = pageH - (obj.y + obj.height);
      addUriLinkAnnotation(outPdf, pdfPage, obj.x, pdfY, obj.width, obj.height, obj.url);
      if (obj.label) {
        const font = await getFont(StandardFonts.Helvetica);
        pdfPage.drawText(obj.label, {
          x: obj.x + 2,
          y: pdfY + obj.height / 2 - 4,
          size: 10,
          font,
          color: rgb(c.r, c.g, c.b),
        });
      }
      pdfPage.drawLine({
        start: { x: obj.x, y: pdfY + 1 },
        end: { x: obj.x + obj.width, y: pdfY + 1 },
        thickness: 0.75,
        color: rgb(c.r, c.g, c.b),
        opacity: 0.65,
      });
    } else if (obj.type === 'comment') {
      const c = hexToRgb(obj.color);
      const pdfY = pageH - obj.y - 20;
      pdfPage.drawRectangle({
        x: obj.x,
        y: pdfY,
        width: 20,
        height: 20,
        color: rgb(c.r, c.g, c.b),
        borderColor: rgb(0.2, 0.2, 0.2),
        borderWidth: 0.8,
        opacity: 0.9,
      });
      const font = await getFont(StandardFonts.Helvetica);
      if (obj.text.trim()) {
        pdfPage.drawText(obj.text.slice(0, 120), {
          x: obj.x + 24,
          y: pdfY + 6,
          size: 8.5,
          font,
          color: rgb(0.15, 0.2, 0.28),
        });
      }
    }
  }
}

function drawStrokeToPdf(pdfPage: PDFPage, obj: StrokeObject, pageH: number) {
  if (obj.points.length < 2) return;
  const c = hexToRgb(obj.color);
  const color = rgb(c.r, c.g, c.b);
  for (let i = 1; i < obj.points.length; i++) {
    const p1 = obj.points[i - 1];
    const p2 = obj.points[i];
    pdfPage.drawLine({
      start: { x: p1.x, y: pageH - p1.y },
      end: { x: p2.x, y: pageH - p2.y },
      thickness: obj.strokeWidth,
      color,
      opacity: obj.opacity,
    });
  }
}

function drawShapeToPdf(pdfPage: PDFPage, obj: ShapeObject, pageH: number) {
  const sc = hexToRgb(obj.strokeColor);
  const strokeRgb = rgb(sc.r, sc.g, sc.b);
  const hasFill = obj.fillColor && obj.fillColor !== 'transparent';
  const fc = hasFill ? hexToRgb(obj.fillColor) : null;

  if (obj.shape === 'rect') {
    pdfPage.drawRectangle({
      x: obj.x,
      y: pageH - (obj.y + obj.height),
      width: obj.width,
      height: obj.height,
      borderColor: strokeRgb,
      borderWidth: obj.strokeWidth,
      color: fc ? rgb(fc.r, fc.g, fc.b) : undefined,
      opacity: obj.opacity,
      borderOpacity: obj.opacity,
    });
  } else if (obj.shape === 'circle') {
    pdfPage.drawEllipse({
      x: obj.x + obj.width / 2,
      y: pageH - (obj.y + obj.height / 2),
      xScale: Math.max(1, obj.width / 2),
      yScale: Math.max(1, obj.height / 2),
      borderColor: strokeRgb,
      borderWidth: obj.strokeWidth,
      color: fc ? rgb(fc.r, fc.g, fc.b) : undefined,
      opacity: obj.opacity,
      borderOpacity: obj.opacity,
    });
  } else if (obj.shape === 'line' || obj.shape === 'arrow') {
    const x1 = obj.x1 ?? obj.x;
    const y1 = obj.y1 ?? obj.y;
    const x2 = obj.x2 ?? obj.x + obj.width;
    const y2 = obj.y2 ?? obj.y + obj.height;
    const py1 = pageH - y1;
    const py2 = pageH - y2;
    pdfPage.drawLine({
      start: { x: x1, y: py1 },
      end: { x: x2, y: py2 },
      thickness: obj.strokeWidth,
      color: strokeRgb,
      opacity: obj.opacity,
    });
    if (obj.shape === 'arrow') {
      const angle = Math.atan2(py2 - py1, x2 - x1);
      const headLen = Math.max(8, obj.strokeWidth * 3.5);
      const a1 = angle + Math.PI * 0.82;
      const a2 = angle - Math.PI * 0.82;
      pdfPage.drawLine({
        start: { x: x2, y: py2 },
        end: { x: x2 + headLen * Math.cos(a1), y: py2 + headLen * Math.sin(a1) },
        thickness: obj.strokeWidth,
        color: strokeRgb,
        opacity: obj.opacity,
      });
      pdfPage.drawLine({
        start: { x: x2, y: py2 },
        end: { x: x2 + headLen * Math.cos(a2), y: py2 + headLen * Math.sin(a2) },
        thickness: obj.strokeWidth,
        color: strokeRgb,
        opacity: obj.opacity,
      });
    }
  }
}

async function drawImageToPdf(
  outPdf: PDFDocument,
  pdfPage: PDFPage,
  src: string,
  x: number,
  y: number,
  width: number,
  height: number,
  opacity: number,
  rotation: number,
  pageH: number
) {
  try {
    const res = await fetch(src);
    const bytes = new Uint8Array(await res.arrayBuffer());
    const isJpeg = src.startsWith('data:image/jpeg') || src.startsWith('data:image/jpg');
    const embedded = isJpeg ? await outPdf.embedJpg(bytes) : await outPdf.embedPng(bytes);

    const pdfY = pageH - (y + height);
    if (!rotation) {
      pdfPage.drawImage(embedded, {
        x,
        y: pdfY,
        width,
        height,
        opacity,
      });
    } else {
      // Rotate cleanly around image center
      const cx = x + width / 2;
      const cy = pdfY + height / 2;
      const rad = (-rotation * Math.PI) / 180;
      const dx = -width / 2;
      const dy = -height / 2;
      const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
      pdfPage.drawImage(embedded, {
        x: cx + rx,
        y: cy + ry,
        width,
        height,
        opacity,
        rotate: degrees(-rotation),
      });
    }
  } catch (err) {
    console.warn('Skipping invalid image during export:', err);
  }
}

async function drawTextToPdf(
  outPdf: PDFDocument,
  pdfPage: PDFPage,
  obj: TextObject,
  pageH: number,
  getFont: (key: StandardFonts) => Promise<PDFFont>
) {
  // If text has non-WinAnsi characters, render high-DPI PNG so export never fails and preserves exact glyphs
  if (!isWinAnsiSafe(obj.content)) {
    const pngUrl = await renderTextObjectToPngDataUrl(obj);
    if (pngUrl) {
      await drawImageToPdf(
        outPdf,
        pdfPage,
        pngUrl,
        obj.x,
        obj.y,
        obj.width,
        obj.height,
        obj.opacity,
        0,
        pageH
      );
    }
    return;
  }

  if (obj.backgroundColor && obj.backgroundColor !== 'transparent') {
    const bg = hexToRgb(obj.backgroundColor);
    pdfPage.drawRectangle({
      x: obj.x,
      y: pageH - (obj.y + obj.height),
      width: obj.width,
      height: obj.height,
      color: rgb(bg.r, bg.g, bg.b),
      opacity: obj.opacity,
    });
  }

  const fontKey = selectStandardFontKey(obj.fontFamily, obj.bold, obj.italic);
  const font = await getFont(fontKey);
  const tc = hexToRgb(obj.color);
  const textColor = rgb(tc.r, tc.g, tc.b);

  const pad = 4;
  const maxW = Math.max(12, obj.width - pad * 2);
  const paragraphs = obj.content.split('\n');
  const lineStep = obj.fontSize * obj.lineHeight;
  let currentBaselineY = pageH - obj.y - pad - obj.fontSize * 0.88;

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
    const rawPara = paragraphs[pIdx];
    const prefix =
      obj.listType === 'bullet' ? '• ' : obj.listType === 'number' ? `${pIdx + 1}. ` : '';
    const wrapped = wrapParagraphLines(
      prefix + rawPara,
      font,
      obj.fontSize,
      maxW,
      obj.letterSpacing
    );

    for (let lIdx = 0; lIdx < wrapped.length; lIdx++) {
      const line = wrapped[lIdx];
      const lineWidth =
        font.widthOfTextAtSize(line, obj.fontSize) +
        Math.max(0, line.length - 1) * obj.letterSpacing;

      let drawX = obj.x + pad;
      if (obj.textAlign === 'center') {
        drawX = obj.x + pad + Math.max(0, (maxW - lineWidth) / 2);
      } else if (obj.textAlign === 'right') {
        drawX = obj.x + pad + Math.max(0, maxW - lineWidth);
      }

      if (obj.highlightColor && obj.highlightColor !== 'transparent' && line.trim()) {
        const hc = hexToRgb(obj.highlightColor);
        pdfPage.drawRectangle({
          x: drawX - 1,
          y: currentBaselineY - obj.fontSize * 0.22,
          width: lineWidth + 2,
          height: obj.fontSize * 1.15,
          color: rgb(hc.r, hc.g, hc.b),
          opacity: obj.opacity,
        });
      }

      // Justified non-final lines distribute spacing across words
      const isJustifyLine =
        obj.textAlign === 'justify' && lIdx < wrapped.length - 1 && line.includes(' ');

      if (isJustifyLine) {
        const parts = line.split(' ');
        const wordsTotalW = parts.reduce(
          (sum, w) => sum + font.widthOfTextAtSize(w, obj.fontSize),
          0
        );
        const spaceGap = Math.max(
          font.widthOfTextAtSize(' ', obj.fontSize),
          (maxW - wordsTotalW) / Math.max(1, parts.length - 1)
        );
        let wx = obj.x + pad;
        for (const part of parts) {
          pdfPage.drawText(part, {
            x: wx,
            y: currentBaselineY,
            size: obj.fontSize,
            font,
            color: textColor,
            opacity: obj.opacity,
          });
          wx += font.widthOfTextAtSize(part, obj.fontSize) + spaceGap;
        }
      } else if (obj.letterSpacing > 0 && line.length > 1) {
        let cx = drawX;
        for (const ch of line) {
          pdfPage.drawText(ch, {
            x: cx,
            y: currentBaselineY,
            size: obj.fontSize,
            font,
            color: textColor,
            opacity: obj.opacity,
          });
          cx += font.widthOfTextAtSize(ch, obj.fontSize) + obj.letterSpacing;
        }
      } else {
        pdfPage.drawText(line, {
          x: drawX,
          y: currentBaselineY,
          size: obj.fontSize,
          font,
          color: textColor,
          opacity: obj.opacity,
        });
      }

      if (obj.underline && line.trim()) {
        pdfPage.drawLine({
          start: { x: drawX, y: currentBaselineY - obj.fontSize * 0.14 },
          end: {
            x: drawX + (isJustifyLine ? maxW : lineWidth),
            y: currentBaselineY - obj.fontSize * 0.14,
          },
          thickness: Math.max(0.7, obj.fontSize * 0.06),
          color: textColor,
          opacity: obj.opacity,
        });
      }
      if (obj.strikethrough && line.trim()) {
        pdfPage.drawLine({
          start: { x: drawX, y: currentBaselineY + obj.fontSize * 0.32 },
          end: {
            x: drawX + (isJustifyLine ? maxW : lineWidth),
            y: currentBaselineY + obj.fontSize * 0.32,
          },
          thickness: Math.max(0.7, obj.fontSize * 0.06),
          color: textColor,
          opacity: obj.opacity,
        });
      }

      currentBaselineY -= lineStep;
    }
  }
}

async function drawGlobalOverlaysOnPdfPage(
  pdfPage: PDFPage,
  pageModel: PageModel,
  pageIndex: number,
  totalPages: number,
  overlays: DocumentOverlays,
  fontCache: Map<StandardFonts, PDFFont>
) {
  const getFont = async (key: StandardFonts): Promise<PDFFont> => {
    const existing = fontCache.get(key);
    if (existing) return existing;
    const loaded = await pdfPage.doc.embedFont(key);
    fontCache.set(key, loaded);
    return loaded;
  };

  const w = pageModel.width;
  const h = pageModel.height;

  // Watermark
  if (overlays.watermark.enabled && overlays.watermark.text.trim()) {
    const font = await getFont(StandardFonts.HelveticaBold);
    const c = hexToRgb(overlays.watermark.color);
    const size = overlays.watermark.fontSize;
    const text = overlays.watermark.text;
    const tw = font.widthOfTextAtSize(text, size);
    const rad = (-overlays.watermark.rotation * Math.PI) / 180;
    pdfPage.drawText(text, {
      x: w / 2 - (tw / 2) * Math.cos(rad),
      y: h / 2 - (tw / 2) * Math.sin(rad) - size * 0.3,
      size,
      font,
      color: rgb(c.r, c.g, c.b),
      opacity: overlays.watermark.opacity,
      rotate: degrees(-overlays.watermark.rotation),
    });
  }

  // Header
  if (overlays.header.enabled) {
    const font = await getFont(StandardFonts.Helvetica);
    const c = hexToRgb(overlays.header.color);
    const size = overlays.header.fontSize;
    const y = h - 24;
    if (overlays.header.left) {
      pdfPage.drawText(overlays.header.left, { x: 32, y, size, font, color: rgb(c.r, c.g, c.b) });
    }
    if (overlays.header.center) {
      const tw = font.widthOfTextAtSize(overlays.header.center, size);
      pdfPage.drawText(overlays.header.center, {
        x: (w - tw) / 2,
        y,
        size,
        font,
        color: rgb(c.r, c.g, c.b),
      });
    }
    if (overlays.header.right) {
      const tw = font.widthOfTextAtSize(overlays.header.right, size);
      pdfPage.drawText(overlays.header.right, {
        x: w - 32 - tw,
        y,
        size,
        font,
        color: rgb(c.r, c.g, c.b),
      });
    }
  }

  // Footer
  if (overlays.footer.enabled) {
    const font = await getFont(StandardFonts.Helvetica);
    const c = hexToRgb(overlays.footer.color);
    const size = overlays.footer.fontSize;
    const y = 20;
    if (overlays.footer.left) {
      pdfPage.drawText(overlays.footer.left, { x: 32, y, size, font, color: rgb(c.r, c.g, c.b) });
    }
    if (overlays.footer.center) {
      const tw = font.widthOfTextAtSize(overlays.footer.center, size);
      pdfPage.drawText(overlays.footer.center, {
        x: (w - tw) / 2,
        y,
        size,
        font,
        color: rgb(c.r, c.g, c.b),
      });
    }
    if (overlays.footer.right) {
      const tw = font.widthOfTextAtSize(overlays.footer.right, size);
      pdfPage.drawText(overlays.footer.right, {
        x: w - 32 - tw,
        y,
        size,
        font,
        color: rgb(c.r, c.g, c.b),
      });
    }
  }

  // Page numbers
  if (overlays.pageNumbers.enabled) {
    const font = await getFont(StandardFonts.Helvetica);
    const c = hexToRgb(overlays.pageNumbers.color);
    const size = overlays.pageNumbers.fontSize;
    const num = overlays.pageNumbers.startFrom + pageIndex;
    const total = overlays.pageNumbers.startFrom + totalPages - 1;
    let label = `${num}`;
    if (overlays.pageNumbers.format === 'page-n') label = `Page ${num}`;
    else if (overlays.pageNumbers.format === 'n-of-total') label = `Page ${num} of ${total}`;

    const tw = font.widthOfTextAtSize(label, size);
    const pos = overlays.pageNumbers.position;
    const y = pos.startsWith('top') ? h - 24 : 20;
    let x = (w - tw) / 2;
    if (pos.endsWith('left')) x = 32;
    else if (pos.endsWith('right')) x = w - 32 - tw;

    pdfPage.drawText(label, { x, y, size, font, color: rgb(c.r, c.g, c.b) });
  }
}

export async function exportDocumentToPdf(
  sourceDocs: Record<string, ArrayBuffer>,
  pages: PageModel[],
  overlays: DocumentOverlays,
  selectedIndices?: number[]
): Promise<Uint8Array> {
  const outPdf = await PDFDocument.create();
  const loadedSources = new Map<string, PDFDocument>();
  const fontCache = new Map<StandardFonts, PDFFont>();

  const indicesToExport =
    selectedIndices && selectedIndices.length > 0
      ? selectedIndices
      : pages.map((_, idx) => idx);

  for (let i = 0; i < indicesToExport.length; i++) {
    const pageIdx = indicesToExport[i];
    const pageModel = pages[pageIdx];
    if (!pageModel) continue;

    let pdfPage: PDFPage;

    if (pageModel.sourceDocId === 'blank' || pageModel.sourcePageIndex < 0) {
      pdfPage = outPdf.addPage([pageModel.width, pageModel.height]);
    } else {
      let srcPdf = loadedSources.get(pageModel.sourceDocId);
      if (!srcPdf) {
        const buf = sourceDocs[pageModel.sourceDocId];
        if (!buf) {
          pdfPage = outPdf.addPage([pageModel.width, pageModel.height]);
        } else {
          srcPdf = await PDFDocument.load(buf.slice(0), { ignoreEncryption: true });
          loadedSources.set(pageModel.sourceDocId, srcPdf);
        }
      }

      if (srcPdf) {
        const srcPage = srcPdf.getPage(pageModel.sourcePageIndex);
        const isUnrotatedZero =
          pageModel.rotation === 0 &&
          pageModel.originalRotation === 0 &&
          Math.abs(pageModel.width - pageModel.originalWidth) < 1 &&
          Math.abs(pageModel.height - pageModel.originalHeight) < 1;

        const cropBox = srcPage.getCropBox();
        const hasCropOffset = Math.abs(cropBox.x) > 0.5 || Math.abs(cropBox.y) > 0.5;

        if (isUnrotatedZero && !hasCropOffset) {
          const [copied] = await outPdf.copyPages(srcPdf, [pageModel.sourcePageIndex]);
          pdfPage = outPdf.addPage(copied);
        } else {
          // Embed page into an upright normalized page of exact target dimensions,
          // preserving all vector paths, fonts, and images with exact orientation
          pdfPage = outPdf.addPage([pageModel.width, pageModel.height]);
          const embedded = await outPdf.embedPage(srcPage);
          const rot = pageModel.rotation;
          const rotW = rot === 90 || rot === 270 ? embedded.height : embedded.width;
          const rotH = rot === 90 || rot === 270 ? embedded.width : embedded.height;
          const scale = Math.min(pageModel.width / rotW, pageModel.height / rotH);
          const drawnW = embedded.width * scale;
          const drawnH = embedded.height * scale;

          // Center inside target page dimensions
          const boxW = rotW * scale;
          const boxH = rotH * scale;
          const ox = (pageModel.width - boxW) / 2;
          const oy = (pageModel.height - boxH) / 2;

          // Map visual rotation (0, 90 CW, 180, 270 CW) to pdf-lib CCW drawPage coordinates
          if (rot === 0) {
            pdfPage.drawPage(embedded, {
              x: ox,
              y: oy,
              width: drawnW,
              height: drawnH,
              rotate: degrees(0),
            });
          } else if (rot === 90) {
            pdfPage.drawPage(embedded, {
              x: ox,
              y: oy + boxH,
              width: drawnW,
              height: drawnH,
              rotate: degrees(-90),
            });
          } else if (rot === 180) {
            pdfPage.drawPage(embedded, {
              x: ox + boxW,
              y: oy + boxH,
              width: drawnW,
              height: drawnH,
              rotate: degrees(180),
            });
          } else {
            // 270 CW == +90 CCW
            pdfPage.drawPage(embedded, {
              x: ox + boxW,
              y: oy,
              width: drawnW,
              height: drawnH,
              rotate: degrees(90),
            });
          }
        }
      } else {
        pdfPage = outPdf.addPage([pageModel.width, pageModel.height]);
      }
    }

    await drawPageObjectsOnPdfPage(outPdf, pdfPage, pageModel, fontCache);
    await drawGlobalOverlaysOnPdfPage(
      pdfPage,
      pageModel,
      i,
      indicesToExport.length,
      overlays,
      fontCache
    );
  }

  return outPdf.save();
}

export async function createBlankPdfBytes(width = 612, height = 792): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create();
  doc.addPage([width, height]);
  const bytes = await doc.save();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export async function createSamplePdfBytes(): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create();
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const regular = await doc.embedFont(StandardFonts.Helvetica);

  // Page 1
  const p1 = doc.addPage([612, 792]);
  p1.drawRectangle({ x: 48, y: 716, width: 516, height: 3, color: rgb(0.15, 0.39, 0.92) });
  p1.drawText('PROJECT DESIGN & DELIVERY SPECIFICATION', {
    x: 48,
    y: 730,
    size: 18,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });
  p1.drawText('Document Reference: SPEC-2026-04   |   Status: Ready for Review', {
    x: 48,
    y: 696,
    size: 10.5,
    font: regular,
    color: rgb(0.39, 0.45, 0.55),
  });

  p1.drawText('1. Executive Overview', {
    x: 48,
    y: 652,
    size: 13,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });
  const introLines = [
    'This sample PDF document lets you test every editing capability directly in the',
    'workspace. Click any existing text line to edit or replace it, draw smoothly with',
    'the Pen and Highlighter tools, insert formatted rich text, or drop images and',
    'signatures anywhere on the page.',
  ];
  introLines.forEach((line, idx) => {
    p1.drawText(line, {
      x: 48,
      y: 628 - idx * 18,
      size: 11,
      font: regular,
      color: rgb(0.18, 0.23, 0.31),
    });
  });

  p1.drawRectangle({
    x: 48,
    y: 440,
    width: 516,
    height: 92,
    color: rgb(0.97, 0.98, 0.99),
    borderColor: rgb(0.82, 0.85, 0.9),
    borderWidth: 1,
  });
  p1.drawText('Key Milestones & Deliverables', {
    x: 64,
    y: 508,
    size: 12,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });
  p1.drawText('Phase 1: Architecture & Document Pipeline Verification', {
    x: 64,
    y: 484,
    size: 10.5,
    font: regular,
    color: rgb(0.24, 0.3, 0.38),
  });
  p1.drawText('Phase 2: Interactive Canvas, Rich Text Formatting & OCR', {
    x: 64,
    y: 464,
    size: 10.5,
    font: regular,
    color: rgb(0.24, 0.3, 0.38),
  });

  p1.drawText('Authorized Signature:', {
    x: 48,
    y: 376,
    size: 11,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });
  p1.drawLine({
    start: { x: 175, y: 374 },
    end: { x: 400, y: 374 },
    thickness: 1,
    color: rgb(0.58, 0.64, 0.72),
  });

  // Page 2
  const p2 = doc.addPage([612, 792]);
  p2.drawText('2. Technical Review & Page Operations', {
    x: 48,
    y: 730,
    size: 15,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });
  p2.drawText(
    'Use the left thumbnail rail or Page Manager to reorder, rotate, duplicate, split,',
    { x: 48, y: 696, size: 11, font: regular, color: rgb(0.18, 0.23, 0.31) }
  );
  p2.drawText(
    'extract, or merge additional PDF files. Exported PDFs preserve all edits.',
    { x: 48, y: 678, size: 11, font: regular, color: rgb(0.18, 0.23, 0.31) }
  );

  p2.drawRectangle({
    x: 48,
    y: 520,
    width: 245,
    height: 110,
    borderColor: rgb(0.8, 0.84, 0.89),
    borderWidth: 1,
  });
  p2.drawText('Review Note Area', {
    x: 62,
    y: 604,
    size: 11,
    font: bold,
    color: rgb(0.15, 0.39, 0.92),
  });
  p2.drawText('Try placing a Stamp, Comment,', {
    x: 62,
    y: 580,
    size: 10,
    font: regular,
    color: rgb(0.3, 0.36, 0.44),
  });
  p2.drawText('or Link annotation inside this box.', {
    x: 62,
    y: 564,
    size: 10,
    font: regular,
    color: rgb(0.3, 0.36, 0.44),
  });

  const bytes = await doc.save();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}
