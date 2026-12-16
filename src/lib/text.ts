import type { AppFont } from './font';

export const TEXT_PADDING = 1.3;
export const LINE_HEIGHT = 1.22;
export const MIN_FONT_SIZE = 4;
export const MAX_FONT_SIZE = 36;

const CJK = '\\u3000-\\u303f\\u3400-\\u4dbf\\u4e00-\\u9fff\\uf900-\\ufaff\\uff00-\\uffef';
const TOKEN_RE = new RegExp(`([${CJK}])|(\\s+)|([^${CJK}\\s]+)`, 'g');

export function measureText(font: AppFont, text: string, size: number): number {
  if (!text) return 0;
  const run = font.layout(text);
  return (run.advanceWidth / font.unitsPerEm) * size;
}

function tokenize(text: string): string[] {
  const tokens: string[] = [];
  let match: RegExpExecArray | null;
  TOKEN_RE.lastIndex = 0;
  while ((match = TOKEN_RE.exec(text)) !== null) {
    tokens.push(match[0]);
  }
  return tokens;
}

function breakLongToken(font: AppFont, token: string, size: number, maxWidth: number): string[] {
  const pieces: string[] = [];
  let current = '';
  for (const char of Array.from(token)) {
    const candidate = current + char;
    if (current && measureText(font, candidate, size) > maxWidth) {
      pieces.push(current);
      current = char;
    } else {
      current = candidate;
    }
  }
  if (current) pieces.push(current);
  return pieces.length ? pieces : [token];
}

export function wrapText(font: AppFont, text: string, size: number, maxWidth: number): string[] {
  const width = Math.max(1, maxWidth);
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
  const lines: string[] = [];
  for (const paragraph of paragraphs) {
    if (paragraph === '') {
      lines.push('');
      continue;
    }
    const tokens = tokenize(paragraph);
    let line = '';
    for (const token of tokens) {
      const whitespace = /^\s+$/.test(token);
      if (whitespace) {
        if (line) line += token;
        continue;
      }
      const candidate = line + token;
      if (measureText(font, candidate, size) <= width || line.trim() === '') {
        if (line.trim() === '' && measureText(font, token, size) > width) {
          const parts = breakLongToken(font, token, size, width);
          for (let i = 0; i < parts.length; i++) {
            if (i === parts.length - 1) line = parts[i];
            else lines.push(parts[i]);
          }
        } else {
          line = candidate;
        }
      } else {
        lines.push(line.replace(/\s+$/, ''));
        if (measureText(font, token, size) > width) {
          const parts = breakLongToken(font, token, size, width);
          for (let i = 0; i < parts.length; i++) {
            if (i === parts.length - 1) line = parts[i];
            else lines.push(parts[i]);
          }
        } else {
          line = token;
        }
      }
    }
    if (line || lines.length === 0) lines.push(line.replace(/\s+$/, ''));
  }
  return lines.length ? lines : [''];
}

export interface LayoutResult {
  lines: string[];
  widths: number[];
  fontSize: number;
  lineHeight: number;
  totalHeight: number;
}

export function layoutText(font: AppFont, text: string, fontSize: number, width: number, lineHeightFactor = LINE_HEIGHT): LayoutResult {
  const innerWidth = Math.max(1, width - TEXT_PADDING * 2);
  const lines = wrapText(font, text, fontSize, innerWidth);
  const widths = lines.map((line) => measureText(font, line, fontSize));
  return {
    lines,
    widths,
    fontSize,
    lineHeight: lineHeightFactor,
    totalHeight: lines.length * fontSize * lineHeightFactor,
  };
}

export function fitFontSize(
  font: AppFont,
  text: string,
  width: number,
  height: number,
  max = 12,
  min = MIN_FONT_SIZE,
): number {
  const innerWidth = Math.max(1, width - TEXT_PADDING * 2);
  const innerHeight = Math.max(1, height - TEXT_PADDING * 2);
  const safeWidth = Math.max(1, innerWidth - Math.min(2.5, innerWidth * 0.02));
  for (let size = Math.min(max, MAX_FONT_SIZE); size >= min; size -= 0.25) {
    const lines = wrapText(font, text, size, safeWidth);
    const totalHeight = lines.length * size * LINE_HEIGHT;
    if (totalHeight <= innerHeight + 0.3) {
      const widest = Math.max(0, ...lines.map((line) => measureText(font, line, size)));
      if (widest <= safeWidth + 0.5) return Math.round(size * 4) / 4;
    }
  }
  return min;
}

export function fontRatios(font: AppFont) {
  const ascent = font.ascent / font.unitsPerEm;
  const descent = Math.abs(font.descent / font.unitsPerEm);
  return { ascent, descent };
}

export function baselineOffset(font: AppFont, fontSize: number, lineHeightFactor = LINE_HEIGHT): number {
  const { ascent, descent } = fontRatios(font);
  const lineBox = fontSize * lineHeightFactor;
  const glyphBox = (ascent + descent) * fontSize;
  return Math.max(0, (lineBox - glyphBox) / 2) + ascent * fontSize;
}
