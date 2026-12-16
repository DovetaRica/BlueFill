import fontkit from '@pdf-lib/fontkit';

export interface GlyphPathCommand {
  command: string;
  args: number[];
}

export interface FontGlyph {
  advanceWidth: number;
  path: { commands: GlyphPathCommand[] };
}

export interface FontPosition {
  xAdvance: number;
  yAdvance?: number;
  xOffset?: number;
  yOffset?: number;
}

export interface FontRun {
  glyphs: FontGlyph[];
  positions: FontPosition[];
  advanceWidth: number;
}

export interface AppFont {
  unitsPerEm: number;
  ascent: number;
  descent: number;
  lineGap: number;
  layout: (text: string) => FontRun;
}

let fontPromise: Promise<AppFont> | null = null;
const FONT_URL = `${import.meta.env.BASE_URL}fonts/NotoSansSC-Regular.ttf`;

export function loadAppFont(): Promise<AppFont> {
  if (!fontPromise) {
    fontPromise = (async () => {
      const response = await fetch(FONT_URL);
      if (!response.ok) throw new Error(`Font request failed: ${response.status}`);
      const buffer = await response.arrayBuffer();
      const font = fontkit.create(new Uint8Array(buffer)) as unknown as AppFont;
      if (!font || !font.layout) throw new Error('Font could not be parsed');
      return font;
    })().catch((error) => {
      fontPromise = null;
      throw error;
    });
  }
  return fontPromise;
}

export function textToSvgPath(font: AppFont, text: string): { d: string; width: number } {
  const run = font.layout(text);
  const commands: string[] = [];
  let pen = 0;
  for (let i = 0; i < run.glyphs.length; i++) {
    const glyph = run.glyphs[i];
    const position = run.positions[i] || { xAdvance: glyph.advanceWidth };
    const offsetX = pen + (position.xOffset || 0);
    const offsetY = position.yOffset || 0;
    for (const command of glyph.path.commands) {
      const a = command.args;
      const nx = (v: number) => (v + offsetX).toFixed(2);
      const ny = (v: number) => (-v - offsetY).toFixed(2);
      switch (command.command) {
        case 'moveTo':
          commands.push(`M ${nx(a[0])} ${ny(a[1])}`);
          break;
        case 'lineTo':
          commands.push(`L ${nx(a[0])} ${ny(a[1])}`);
          break;
        case 'quadraticCurveTo':
          commands.push(`Q ${nx(a[0])} ${ny(a[1])} ${nx(a[2])} ${ny(a[3])}`);
          break;
        case 'bezierCurveTo':
          commands.push(`C ${nx(a[0])} ${ny(a[1])} ${nx(a[2])} ${ny(a[3])} ${nx(a[4])} ${ny(a[5])}`);
          break;
        case 'closePath':
          commands.push('Z');
          break;
        default:
          break;
      }
    }
    pen += position.xAdvance ?? glyph.advanceWidth;
  }
  return { d: commands.join(' '), width: pen };
}
