export type Lang = 'zh' | 'en';
export type Tool = 'select' | 'text' | 'check';
export type Align = 'left' | 'center' | 'right';
export type VAlign = 'top' | 'middle' | 'bottom';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TextElement extends Box {
  id: string;
  page: number;
  text: string;
  fontSize: number;
  color: string;
  align: Align;
  valign: VAlign;
  lineHeight: number;
  autoFit: boolean;
  maxFontSize?: number;
  kind: 'text' | 'check';
}

export interface FillCell extends Box {
  text: string;
  empty: boolean;
  bands: Box[];
  checker?: boolean;
}

export interface CheckSpot extends Box {
  source: 'glyph' | 'cell';
}

export interface LineField extends Box {
  lineY: number;
}

export interface PageGeometry {
  page: number;
  width: number;
  height: number;
  cells: FillCell[];
  checks: CheckSpot[];
  lines: LineField[];
  detectedAt: number;
}

export interface PageMeta {
  index: number;
  width: number;
  height: number;
  rotation: number;
}

export interface LoadedDoc {
  name: string;
  bytes: Uint8Array;
  pdf: any;
  pages: PageMeta[];
  createdAt: number;
}

export interface SavedSession {
  name: string;
  bytes: Uint8Array;
  edits: TextElement[];
  updatedAt: number;
}

export interface ProjectFile {
  kind: 'bluefill-project';
  version: 1;
  name: string;
  pdfBase64: string;
  edits: TextElement[];
  savedAt: number;
}

export const isCheck = (el: TextElement) => el.kind === 'check';
