export type ToolType =
  | 'select'
  | 'hand'
  | 'pen'
  | 'pencil'
  | 'highlighter'
  | 'eraser'
  | 'text'
  | 'image'
  | 'shape'
  | 'signature'
  | 'comment'
  | 'link'
  | 'whiteout'
  | 'stamp';

export type ShapeKind = 'rect' | 'circle' | 'line' | 'arrow';

export type FontFamily =
  | 'Arial'
  | 'Times New Roman'
  | 'Calibri'
  | 'Verdana'
  | 'Georgia'
  | 'Helvetica'
  | 'Roboto'
  | 'Open Sans'
  | 'Courier New';

export const AVAILABLE_FONTS: FontFamily[] = [
  'Arial',
  'Times New Roman',
  'Calibri',
  'Verdana',
  'Georgia',
  'Helvetica',
  'Roboto',
  'Open Sans',
  'Courier New',
];

export type TextAlign = 'left' | 'center' | 'right' | 'justify';
export type ListType = 'none' | 'bullet' | 'number';

export interface StrokePoint {
  x: number;
  y: number;
  pressure?: number;
}

export interface StrokeObject {
  id: string;
  type: 'stroke';
  tool: 'pen' | 'pencil' | 'highlighter';
  points: StrokePoint[];
  color: string;
  strokeWidth: number;
  opacity: number;
}

export interface ShapeObject {
  id: string;
  type: 'shape';
  shape: ShapeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  // Used for line/arrow endpoints relative to page top-left
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  opacity: number;
  rotation: number;
}

export interface TextObject {
  id: string;
  type: 'text';
  x: number;
  y: number;
  width: number;
  height: number;
  content: string;
  fontFamily: FontFamily;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  textAlign: TextAlign;
  color: string;
  backgroundColor: string;
  highlightColor: string;
  lineHeight: number;
  letterSpacing: number;
  listType: ListType;
  opacity: number;
  isEditedOriginal?: boolean;
}

export interface ImageCrop {
  x: number; // 0..1
  y: number; // 0..1
  width: number; // 0..1
  height: number; // 0..1
}

export interface ImageObject {
  id: string;
  type: 'image';
  x: number;
  y: number;
  width: number;
  height: number;
  src: string;
  originalSrc: string;
  mimeType: 'image/png' | 'image/jpeg';
  opacity: number;
  rotation: number;
  lockAspectRatio: boolean;
  crop?: ImageCrop;
  naturalWidth: number;
  naturalHeight: number;
}

export interface SignatureObject {
  id: string;
  type: 'signature';
  x: number;
  y: number;
  width: number;
  height: number;
  src: string;
  opacity: number;
  rotation: number;
}

export interface WhiteoutObject {
  id: string;
  type: 'whiteout';
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
}

export interface CommentObject {
  id: string;
  type: 'comment';
  x: number;
  y: number;
  author: string;
  text: string;
  color: string;
  createdAt: number;
  resolved?: boolean;
}

export interface LinkObject {
  id: string;
  type: 'link';
  x: number;
  y: number;
  width: number;
  height: number;
  url: string;
  label?: string;
}

export interface StampObject {
  id: string;
  type: 'stamp';
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  color: string;
  rotation: number;
  opacity: number;
}

export type PageObject =
  | StrokeObject
  | ShapeObject
  | TextObject
  | ImageObject
  | SignatureObject
  | WhiteoutObject
  | CommentObject
  | LinkObject
  | StampObject;

export interface ExtractedTextItem {
  id: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  fontName: string;
}

export interface PageModel {
  id: string;
  sourceDocId: string; // 'blank' if blank page
  sourcePageIndex: number; // 0-based index in source PDF, -1 for blank
  width: number; // current visual width in PDF points
  height: number; // current visual height in PDF points
  originalWidth: number;
  originalHeight: number;
  originalRotation: 0 | 90 | 180 | 270;
  rotation: 0 | 90 | 180 | 270;
  objects: PageObject[];
  ocrDone?: boolean;
}

export interface DocumentOverlays {
  header: {
    enabled: boolean;
    left: string;
    center: string;
    right: string;
    fontSize: number;
    color: string;
  };
  footer: {
    enabled: boolean;
    left: string;
    center: string;
    right: string;
    fontSize: number;
    color: string;
  };
  pageNumbers: {
    enabled: boolean;
    position: 'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-right' | 'top-center';
    format: 'n' | 'page-n' | 'n-of-total';
    startFrom: number;
    fontSize: number;
    color: string;
  };
  watermark: {
    enabled: boolean;
    text: string;
    fontSize: number;
    color: string;
    opacity: number;
    rotation: number;
  };
}

export interface OutlineNode {
  title: string;
  pageIndex: number | null;
  items: OutlineNode[];
}

export interface AttachmentInfo {
  name: string;
  size: number;
  content: Uint8Array;
}

export interface DrawingSettings {
  color: string;
  strokeWidth: number;
  opacity: number;
  shapeKind: ShapeKind;
  shapeFillColor: string;
  whiteoutColor: string;
  stampText: string;
  stampColor: string;
}

export interface TextDefaultSettings {
  fontFamily: FontFamily;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  textAlign: TextAlign;
  color: string;
  backgroundColor: string;
  highlightColor: string;
  lineHeight: number;
  letterSpacing: number;
  listType: ListType;
}

export interface DocumentSnapshot {
  pages: PageModel[];
  overlays: DocumentOverlays;
}

export interface SavedDocumentSession {
  id: string;
  name: string;
  updatedAt: number;
  pageCount: number;
  sourceDocs: Record<string, ArrayBuffer>;
  pages: PageModel[];
  overlays: DocumentOverlays;
  activePageId?: string | null;
  zoom?: number;
  activeTool?: ToolType;
  scrollTop?: number;
  drawingSettings?: DrawingSettings;
  textDefaults?: TextDefaultSettings;
}

export const PAGE_SIZE_PRESETS: Record<string, { label: string; width: number; height: number }> = {
  letter: { label: 'US Letter (8.5 × 11 in)', width: 612, height: 792 },
  a4: { label: 'A4 (210 × 297 mm)', width: 595.28, height: 841.89 },
  legal: { label: 'US Legal (8.5 × 14 in)', width: 612, height: 1008 },
  a3: { label: 'A3 (297 × 420 mm)', width: 841.89, height: 1190.55 },
  tabloid: { label: 'Tabloid (11 × 17 in)', width: 792, height: 1224 },
};
