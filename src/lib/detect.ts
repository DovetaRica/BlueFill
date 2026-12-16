import { OPS } from 'pdfjs-dist';
import type { PDFPageProxy } from 'pdfjs-dist';
import type { Box, CheckSpot, FillCell, LineField, PageGeometry, PageMeta } from '../types';

const OPS_NAMES = Object.fromEntries(Object.entries(OPS).map(([key, value]) => [value, key])) as Record<number, string>;
const PAINT_OPS = new Set([
  'stroke',
  'closeStroke',
  'fill',
  'eoFill',
  'fillStroke',
  'eoFillStroke',
  'closeFillStroke',
  'closeEOFillStroke',
]);
const DRAW_MOVE = 0;
const DRAW_LINE = 1;
const DRAW_CURVE = 2;
const DRAW_QUAD = 3;
const DRAW_CLOSE = 4;

type Matrix = [number, number, number, number, number, number];
type Segment = { x1: number; x2: number; y: number } | { x: number; y1: number; y2: number };
type TextBox = Box & { text: string };

interface RawLineH {
  y: number;
  x1: number;
  x2: number;
}
interface RawLineV {
  x: number;
  y1: number;
  y2: number;
}

function multiply(m: Matrix, t: Matrix): Matrix {
  return [
    m[0] * t[0] + m[2] * t[1],
    m[1] * t[0] + m[3] * t[1],
    m[0] * t[2] + m[2] * t[3],
    m[1] * t[2] + m[3] * t[3],
    m[0] * t[4] + m[2] * t[5] + m[4],
    m[1] * t[4] + m[3] * t[5] + m[5],
  ];
}

function apply(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

function parseSubpaths(array: Float32Array): Array<Array<[number, number]> & { closed?: boolean }> {
  const paths: Array<Array<[number, number]> & { closed?: boolean }> = [];
  let current: Array<[number, number]> & { closed?: boolean } = [];
  const flush = () => {
    if (current.length > 1) paths.push(current);
    current = [];
  };
  for (let i = 0; i < array.length; ) {
    const op = array[i++];
    if (op === DRAW_MOVE) {
      flush();
      current = [[array[i++], array[i++]]];
    } else if (op === DRAW_LINE) {
      current.push([array[i++], array[i++]]);
    } else if (op === DRAW_CURVE) {
      i += 6;
      current.push([array[i - 2], array[i - 1]]);
    } else if (op === DRAW_QUAD) {
      i += 4;
      current.push([array[i - 2], array[i - 1]]);
    } else if (op === DRAW_CLOSE) {
      if (current.length) {
        current.closed = true;
        flush();
      }
    } else {
      break;
    }
  }
  flush();
  return paths;
}

function clusterLines(segments: RawLineH[] | RawLineV[], axis: 'h' | 'v'): RawLineH[] | RawLineV[] {
  const key = axis === 'h' ? 'y' : 'x';
  const s1 = axis === 'h' ? 'x1' : 'y1';
  const s2 = axis === 'h' ? 'x2' : 'y2';
  const sorted = segments
    .map((segment) => ({ ...segment }))
    .sort((a: any, b: any) => a[key] - b[key] || a[s1] - b[s1]) as any[];
  const output: any[] = [];
  for (const segment of sorted) {
    let merged = false;
    for (const previous of output) {
      if (Math.abs(previous[key] - segment[key]) < 1.0 && segment[s1] <= previous[s2] + 2.0 && segment[s2] >= previous[s1] - 2.0) {
        previous[s1] = Math.min(previous[s1], segment[s1]);
        previous[s2] = Math.max(previous[s2], segment[s2]);
        merged = true;
        break;
      }
    }
    if (!merged) output.push({ ...segment });
  }
  return output.filter((segment) => segment[s2] - segment[s1] >= 4);
}

function lineCovers(lines: RawLineH[], y: number, x1: number, x2: number): boolean {
  return lines.some((line) => Math.abs(line.y - y) < 1.5 && line.x1 <= x1 + 1.2 && line.x2 >= x2 - 1.2);
}

function verticalCovers(lines: RawLineV[], x: number, y1: number, y2: number): boolean {
  return lines.some((line) => Math.abs(line.x - x) < 1.5 && line.y1 <= y1 + 1.2 && line.y2 >= y2 - 1.2);
}

function overlap(a1: number, a2: number, b1: number, b2: number): boolean {
  return Math.min(a2, b2) - Math.max(a1, b1) > 0.5;
}

function computeBands(cell: FillCell, textBoxes: TextBox[]): Box[] {
  const inset = 2.4;
  const left = cell.x + inset;
  const right = cell.x + cell.w - inset;
  const top = cell.y + 1.2;
  const bottom = cell.y + cell.h - 1.2;
  if (bottom - top < 7) return [];
  const relevant = textBoxes
    .filter((box) => overlap(box.x, box.x + box.w, left, right) && overlap(box.y, box.y + box.h, top, bottom))
    .map((box) => [Math.max(top, box.y - 0.5), Math.min(bottom, box.y + box.h + 0.5)] as [number, number])
    .sort((a, b) => a[0] - b[0]);
  const occupied: Array<[number, number]> = [];
  for (const interval of relevant) {
    const last = occupied[occupied.length - 1];
    if (last && interval[0] <= last[1] + 1.5) {
      last[1] = Math.max(last[1], interval[1]);
    } else {
      occupied.push([...interval]);
    }
  }
  const gaps: Array<[number, number]> = [];
  let cursor = top;
  for (const [start, end] of occupied) {
    if (start - cursor >= 7) gaps.push([cursor, start]);
    cursor = Math.max(cursor, end);
  }
  if (bottom - cursor >= 7) gaps.push([cursor, bottom]);
  return gaps
    .filter(([start, end]) => end - start >= 7 && right - left > 4)
    .sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))
    .map(([start, end]) => ({
      x: left,
      y: start + 0.8,
      w: right - left,
      h: Math.max(7, end - start - 1.6),
    }));
}

function textBoxesFor(page: PDFPageProxy, textContent: any): TextBox[] {
  const viewport = page.getViewport({ scale: 1 });
  const boxes: TextBox[] = [];
  for (const item of textContent.items as any[]) {
    if (!('str' in item) || !String(item.str).trim()) continue;
    const transform = item.transform as number[];
    const x = transform[4];
    const y = transform[5];
    const width = Number(item.width) || 0;
    const height = Number(item.height) || Math.abs(transform[3]) || 8;
    const p1 = viewport.convertToViewportPoint(x, y);
    const p2 = viewport.convertToViewportPoint(x + width, y + height);
    const left = Math.min(p1[0], p2[0]);
    const top = Math.min(p1[1], p2[1]);
    const boxW = Math.max(1, Math.abs(p2[0] - p1[0]));
    const boxH = Math.max(1, Math.abs(p2[1] - p1[1]));
    boxes.push({ x: left, y: top, w: boxW, h: boxH, text: String(item.str) });
  }
  return boxes;
}

function findCheckGlyphs(textContent: any, page: PDFPageProxy): CheckSpot[] {
  const viewport = page.getViewport({ scale: 1 });
  const checks: CheckSpot[] = [];
  for (const item of textContent.items as any[]) {
    if (!('str' in item)) continue;
    const str = String(item.str);
    if (!/[□☐]/.test(str)) continue;
    const transform = item.transform as number[];
    const height = Number(item.height) || Math.abs(transform[3]) || 8;
    for (let index = 0; index < str.length; index++) {
      if (!/[□☐]/.test(str[index])) continue;
      const width = Number(item.width) || 0;
      const charWidth = str.length ? width / str.length : height;
      const offset = index * charWidth;
      const point = viewport.convertToViewportPoint(transform[4] + offset, transform[5]);
      const size = Math.min(Math.max(height, 6), 14);
      checks.push({ x: point[0], y: point[1] - size, w: size, h: size, source: 'glyph' });
    }
  }
  return checks;
}

export async function detectPage(page: PDFPageProxy, meta: PageMeta): Promise<PageGeometry> {
  const viewport = page.getViewport({ scale: 1 });
  const width = viewport.width;
  const height = viewport.height;
  const operatorList = await page.getOperatorList();
  const textContent = await page.getTextContent();
  const textBoxes = textBoxesFor(page, textContent);

  const horizontal: RawLineH[] = [];
  const vertical: RawLineV[] = [];
  const smallRects: Box[] = [];
  let matrix: Matrix = [1, 0, 0, 1, 0, 0];
  const stack: Matrix[] = [];

  for (let i = 0; i < operatorList.fnArray.length; i++) {
    const fn = operatorList.fnArray[i];
    const name = OPS_NAMES[fn];
    if (name === 'save') {
      stack.push([...matrix] as Matrix);
      continue;
    }
    if (name === 'restore') {
      matrix = stack.pop() || [1, 0, 0, 1, 0, 0];
      continue;
    }
    if (name === 'transform') {
      matrix = multiply(matrix, operatorList.argsArray[i] as Matrix);
      continue;
    }
    if (name !== 'constructPath') continue;
    const [paintOp, pathData] = operatorList.argsArray[i] as [number, [Float32Array | null], number[]];
    if (!PAINT_OPS.has(OPS_NAMES[paintOp])) continue;
    if (!pathData?.[0]) continue;
    for (const subpath of parseSubpaths(pathData[0])) {
      const points = subpath.map(([x, y]) => {
        const [px, py] = apply(matrix, x, y);
        return viewport.convertToViewportPoint(px, py);
      });
      const xs = points.map((point) => point[0]);
      const ys = points.map((point) => point[1]);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      const w = maxX - minX;
      const h = maxY - minY;
      if (w < 0.75 && h >= 3) vertical.push({ x: (minX + maxX) / 2, y1: minY, y2: maxY });
      else if (h < 0.75 && w >= 3) horizontal.push({ y: (minY + maxY) / 2, x1: minX, x2: maxX });
      else if (h <= 2.1 && w >= 3) horizontal.push({ y: (minY + maxY) / 2, x1: minX, x2: maxX });
      else if (w <= 2.1 && h >= 3) vertical.push({ x: (minX + maxX) / 2, y1: minY, y2: maxY });
      else if (w >= 4 && w <= 20 && h >= 4 && h <= 20 && w / h > 0.5 && w / h < 2) {
        smallRects.push({ x: minX, y: minY, w, h });
      }
      if (!subpath.closed && points.length === 2) {
        const [a, b] = points;
        if (Math.abs(a[0] - b[0]) < 0.75 && Math.abs(a[1] - b[1]) >= 3) {
          vertical.push({ x: (a[0] + b[0]) / 2, y1: Math.min(a[1], b[1]), y2: Math.max(a[1], b[1]) });
        } else if (Math.abs(a[1] - b[1]) < 0.75 && Math.abs(a[0] - b[0]) >= 3) {
          horizontal.push({ y: (a[1] + b[1]) / 2, x1: Math.min(a[0], b[0]), x2: Math.max(a[0], b[0]) });
        }
      }
    }
  }

  const hLines = clusterLines(horizontal, 'h') as RawLineH[];
  const vLines = clusterLines(vertical, 'v') as RawLineV[];
  const xs = [...new Set(vLines.map((line) => Math.round(line.x * 2) / 2))].sort((a, b) => a - b);
  const ys = [...new Set(hLines.map((line) => Math.round(line.y * 2) / 2))].sort((a, b) => a - b);

  let rawCells: Box[] = [];
  for (let i = 0; i < xs.length; i++) {
    for (let j = i + 1; j < xs.length; j++) {
      const x1 = xs[i];
      const x2 = xs[j];
      const w = x2 - x1;
      if (w < 6 || w > width * 0.95) continue;
      for (let k = 0; k < ys.length; k++) {
        for (let l = k + 1; l < ys.length; l++) {
          const y1 = ys[k];
          const y2 = ys[l];
          const h = y2 - y1;
          if (h < 6 || h > height * 0.95) continue;
          if (w * h > width * height * 0.32) continue;
          if (!lineCovers(hLines, y1, x1, x2) || !lineCovers(hLines, y2, x1, x2)) continue;
          if (!verticalCovers(vLines, x1, y1, y2) || !verticalCovers(vLines, x2, y1, y2)) continue;
          rawCells.push({ x: x1, y: y1, w, h });
        }
      }
    }
  }

  rawCells.sort((a, b) => a.y - b.y || a.x - b.x || a.w - b.w);
  rawCells = rawCells.filter(
    (cell, idx) =>
      !rawCells.some(
        (other, jdx) =>
          jdx < idx &&
          Math.abs(other.x - cell.x) < 1.2 &&
          Math.abs(other.y - cell.y) < 1.2 &&
          Math.abs(other.w - cell.w) < 1.2 &&
          Math.abs(other.h - cell.h) < 1.2,
      ),
  );
  const leaves = rawCells.filter(
    (cell) =>
      !rawCells.some(
        (other) =>
          other !== cell &&
          other.x >= cell.x - 1 &&
          other.y >= cell.y - 1 &&
          other.x + other.w <= cell.x + cell.w + 1 &&
          other.y + other.h <= cell.y + cell.h + 1 &&
          (other.w < cell.w - 2 || other.h < cell.h - 2),
      ),
  );

  const cells: FillCell[] = [];
  const checks: CheckSpot[] = [];
  for (const box of leaves) {
    const inside = textBoxes.filter((textBox) => {
      const cx = textBox.x + textBox.w / 2;
      const cy = textBox.y + textBox.h / 2;
      return cx > box.x && cx < box.x + box.w && cy > box.y && cy < box.y + box.h;
    });
    const text = inside.map((item) => item.text).join('').trim();
    const isSmall = box.w <= 19 && box.h <= 19;
    if (isSmall && box.w >= 4 && box.h >= 4) {
      checks.push({ ...box, source: 'cell' });
      continue;
    }
    const cell: FillCell = { ...box, text, empty: !text, bands: [] };
    cell.bands = computeBands(cell, inside);
    cells.push(cell);
  }

  for (const rect of smallRects) {
    checks.push({ ...rect, source: 'cell' });
  }

  const checksGlyph = findCheckGlyphs(textContent, page);
  for (const check of checksGlyph) {
    if (!checks.some((existing) => Math.abs(existing.x - check.x) < 3 && Math.abs(existing.y - check.y) < 3)) {
      checks.push(check);
    }
  }

  const lineFields: LineField[] = [];
  for (const line of hLines) {
    const length = line.x2 - line.x1;
    if (length < 24 || length > width * 0.55) continue;
    if (line.x1 < 4 || line.x2 > width - 4) continue;
    const onCellEdge = cells.some(
      (cell) =>
        overlap(line.x1, line.x2, cell.x, cell.x + cell.w) &&
        (Math.abs(line.y - cell.y) < 2 || Math.abs(line.y - (cell.y + cell.h)) < 2),
    );
    if (onCellEdge) continue;
    const label = textBoxes.find(
      (textBox) =>
        textBox.y + textBox.h > line.y - 19 &&
        textBox.y < line.y + 2 &&
        textBox.x + textBox.w <= line.x1 + 12 &&
        textBox.x + textBox.w > line.x1 - 150,
    );
    if (!label) continue;
    if (!lineFields.some((field) => Math.abs(field.lineY - line.y) < 2 && overlap(field.x, field.x + field.w, line.x1, line.x2))) {
      const containingCell = cells.find(
        (cell) =>
          line.y >= cell.y - 1 &&
          line.y <= cell.y + cell.h + 1 &&
          line.x1 >= cell.x - 1 &&
          line.x2 <= cell.x + cell.w + 1,
      );
      const maxRight = containingCell ? containingCell.x + containingCell.w - 4 : width - 4;
      const fieldWidth = Math.min(Math.max(length, 120), Math.max(length, maxRight - line.x1));
      lineFields.push({
        x: line.x1,
        y: Math.max(0, line.y - 17.4),
        w: fieldWidth,
        h: 17,
        lineY: line.y,
      });
    }
  }

  const dedupedChecks = checks
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .filter(
      (check, idx) =>
        !checks.some(
          (other, jdx) =>
            jdx < idx &&
            Math.abs(other.x - check.x) < 2.5 &&
            Math.abs(other.y - check.y) < 2.5 &&
            Math.abs(other.w - check.w) < 2.5,
        ),
    );

  return {
    page: meta.index,
    width,
    height,
    cells,
    checks: dedupedChecks,
    lines: lineFields,
    detectedAt: Date.now(),
  };
}

export function findCellAt(geometry: PageGeometry, x: number, y: number): FillCell | undefined {
  return geometry.cells.find((cell) => x >= cell.x && x <= cell.x + cell.w && y >= cell.y && y <= cell.y + cell.h);
}

export function findBandAt(cell: FillCell, x: number, y: number): Box | undefined {
  return cell.bands.find((band) => x >= band.x && x <= band.x + band.w && y >= band.y && y <= band.y + band.h);
}

export function findCheckAt(geometry: PageGeometry, x: number, y: number, tolerance = 3): CheckSpot | undefined {
  return geometry.checks.find(
    (check) =>
      x >= check.x - tolerance &&
      x <= check.x + check.w + tolerance &&
      y >= check.y - tolerance &&
      y <= check.y + check.h + tolerance,
  );
}

export function findLineAt(geometry: PageGeometry, x: number, y: number): LineField | undefined {
  return geometry.lines.find(
    (line) =>
      x >= line.x - 2 &&
      x <= line.x + line.w + 2 &&
      y >= line.y - 1 &&
      y <= line.lineY + 5,
  );
}
