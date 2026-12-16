import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument, clip, endPath, popGraphicsState, pushGraphicsState, rectangle, rgb } from 'pdf-lib';
import type { LoadedDoc, PageMeta, TextElement } from '../types';
import type { AppFont } from './font';
import { textToSvgPath } from './font';
import { TEXT_PADDING, baselineOffset, fitFontSize, layoutText, measureText } from './text';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

export class PdfOpenError extends Error {
  code: 'password' | 'invalid' | 'unknown';
  constructor(message: string, code: 'password' | 'invalid' | 'unknown') {
    super(message);
    this.code = code;
  }
}

export class SaveError extends Error {
  code: 'rotation' | 'unknown';
  constructor(message: string, code: 'rotation' | 'unknown') {
    super(message);
    this.code = code;
  }
}

export async function loadPdf(bytes: Uint8Array, name: string, password?: string): Promise<LoadedDoc> {
  try {
    const task = pdfjsLib.getDocument({
      data: bytes.slice(),
      useSystemFonts: true,
      disableAutoFetch: true,
      password,
    });
    const pdf = await task.promise;
    const pages: PageMeta[] = [];
    for (let i = 0; i < pdf.numPages; i++) {
      const page = await pdf.getPage(i + 1);
      const viewport = page.getViewport({ scale: 1 });
      pages.push({
        index: i,
        width: viewport.width,
        height: viewport.height,
        rotation: page.rotate || 0,
      });
    }
    return { name, bytes, pdf, pages, createdAt: Date.now() };
  } catch (error: any) {
    if (error?.name === 'PasswordException' || error?.code === 1 || error?.code === 2) {
      throw new PdfOpenError('Password required', 'password');
    }
    if (error?.name === 'InvalidPDFException') {
      throw new PdfOpenError('Invalid PDF', 'invalid');
    }
    throw new PdfOpenError(error?.message || 'Could not open PDF', 'unknown');
  }
}

export async function destroyPdf(doc: LoadedDoc | null): Promise<void> {
  if (!doc) return;
  try {
    await doc.pdf.destroy();
  } catch {
    // Already destroyed.
  }
}

export async function renderThumbnail(doc: LoadedDoc, pageIndex: number): Promise<string> {
  const page = await doc.pdf.getPage(pageIndex + 1);
  const base = page.getViewport({ scale: 1 });
  const scale = Math.min(0.32, 260 / Math.max(base.width, base.height));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const context = canvas.getContext('2d');
  if (!context) return '';
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: context, viewport, canvas } as any).promise;
  return canvas.toDataURL('image/jpeg', 0.8);
}

function hexToRgb(hex: string) {
  const value = hex.replace('#', '').trim();
  const normalized = value.length === 3 ? value.split('').map((char) => char + char).join('') : value;
  const number = Number.parseInt(normalized || '111827', 16);
  return rgb(((number >> 16) & 255) / 255, ((number >> 8) & 255) / 255, (number & 255) / 255);
}

export interface SaveOptions {
  fileName?: string;
  onProgress?: (page: number, total: number) => void;
}

export async function buildFilledPdf(doc: LoadedDoc, edits: TextElement[], font: AppFont, options: SaveOptions = {}): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(doc.bytes.slice(), { updateMetadata: false });
  const pages = pdf.getPages();
  for (const edit of edits) {
    const meta = doc.pages[edit.page];
    if (meta && meta.rotation % 360 !== 0) {
      throw new SaveError('Rotated pages are not supported yet', 'rotation');
    }
  }

  for (let index = 0; index < pages.length; index++) {
    const page = pages[index];
    const pageHeight = page.getHeight();
    const items = edits.filter((item) => item.page === index && item.text.trim() !== '');
    if (!items.length) {
      options.onProgress?.(index + 1, pages.length);
      continue;
    }
    for (const item of items) {
      const width = Math.max(4, item.w);
      const height = Math.max(4, item.h);
      let fontSize = Math.max(3, Math.min(48, item.fontSize));
      if (item.autoFit) {
        fontSize = fitFontSize(font, item.text, width, height, Math.max(4, fontSize), 3);
      }
      const layout = layoutText(font, item.text, fontSize, width, item.lineHeight || 1.22);
      const totalHeight = layout.lines.length * fontSize * (item.lineHeight || 1.22);
      let topOffset = TEXT_PADDING;
      if (item.valign === 'middle') topOffset = (height - totalHeight) / 2;
      else if (item.valign === 'bottom') topOffset = height - totalHeight - TEXT_PADDING;
      topOffset = Math.max(0, topOffset);

      const clipX = Math.max(0, item.x);
      const clipY = Math.max(0, pageHeight - item.y - height);
      const clipW = Math.max(1, Math.min(width, page.getWidth() - clipX));
      const clipH = Math.max(1, Math.min(height, pageHeight - clipY));

      page.pushOperators(pushGraphicsState(), rectangle(clipX, clipY, clipW, clipH), clip(), endPath());

      for (let lineIndex = 0; lineIndex < layout.lines.length; lineIndex++) {
        const text = layout.lines[lineIndex];
        if (!text) continue;
        const lineWidth = measureText(font, text, fontSize);
        let startX = item.x + TEXT_PADDING;
        if (item.align === 'center') startX = item.x + (width - lineWidth) / 2;
        else if (item.align === 'right') startX = item.x + width - TEXT_PADDING - lineWidth;
        const topInBox = topOffset + lineIndex * fontSize * (item.lineHeight || 1.22);
        const topOnPage = item.y + topInBox;
        const baseline = pageHeight - (topOnPage + baselineOffset(font, fontSize, item.lineHeight || 1.22));
        if (text.trim()) {
          const { d } = textToSvgPath(font, text);
          if (d) {
            page.drawSvgPath(d, {
              x: startX,
              y: baseline,
              scale: fontSize / font.unitsPerEm,
              color: hexToRgb(item.color),
            });
          }
        }
      }
      page.pushOperators(popGraphicsState());
    }
    options.onProgress?.(index + 1, pages.length);
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  pdf.setProducer('BlueFill 1.0');
  pdf.setCreator('BlueFill — local-first PDF form filler');
  if (options.fileName) pdf.setTitle(options.fileName);
  pdf.setModificationDate(new Date());
  return pdf.save({ useObjectStreams: true, addDefaultPage: false });
}

export function downloadBytes(bytes: Uint8Array, filename: string) {
  const blob = new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadText(text: string, filename: string, type = 'application/json') {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + chunk, bytes.length)));
  }
  return btoa(binary);
}

export function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function safePdfName(name: string): string {
  const base = name.replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'document';
  return `${base}-filled.pdf`;
}

export function fileSizeLabel(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
