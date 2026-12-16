import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import type { Box, PageGeometry, PageMeta, TextElement, Tool } from '../types';
import { findBandAt, findCellAt, findCheckAt, findLineAt } from '../lib/detect';
import { TEXT_PADDING } from '../lib/text';
import type { LoadedDoc } from '../types';

interface PageViewProps {
  doc: LoadedDoc;
  meta: PageMeta;
  zoom: number;
  edits: TextElement[];
  geometry: PageGeometry | null;
  scanning: boolean;
  tool: Tool;
  selectedId: string | null;
  editingId: string | null;
  showHints: boolean;
  t: (key: string, vars?: Record<string, string | number>) => string;
  onRegisterPage: (page: number, element: HTMLDivElement | null) => void;
  onSelect: (id: string | null) => void;
  onEdit: (id: string | null) => void;
  onCreateText: (page: number, box: Box, options?: { autoFit?: boolean; fontSize?: number; valign?: 'top' | 'middle' | 'bottom'; align?: 'left' | 'center' | 'right' }) => string;
  onToggleCheck: (page: number, box: Box) => void;
  onTextChange: (id: string, text: string) => void;
  onLiveEditStart: () => void;
  onLiveUpdate: (id: string, patch: Partial<TextElement>) => void;
}

type HoverTarget = { kind: 'cell' | 'check' | 'line'; box: Box } | null;
type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se';
type Interaction =
  | { mode: 'move'; startX: number; startY: number; origin: TextElement; moved: boolean; started: boolean }
  | { mode: 'resize'; corner: ResizeCorner; startX: number; startY: number; origin: TextElement; moved: boolean; started: boolean };

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function TextBox({
  element,
  zoom,
  pageWidth,
  pageHeight,
  selected,
  editing,
  t,
  onSelect,
  onEdit,
  onTextChange,
  onLiveUpdate,
  onLiveEditStart,
}: {
  element: TextElement;
  zoom: number;
  pageWidth: number;
  pageHeight: number;
  selected: boolean;
  editing: boolean;
  t: (key: string) => string;
  onSelect: () => void;
  onEdit: () => void;
  onTextChange: (text: string) => void;
  onLiveUpdate: (patch: Partial<TextElement>) => void;
  onLiveEditStart: () => void;
}) {
  const interaction = useRef<Interaction | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const textEditStarted = useRef(false);

  useEffect(() => {
    if (editing && textareaRef.current) {
      textEditStarted.current = false;
      textareaRef.current.focus({ preventScroll: true });
      const length = textareaRef.current.value.length;
      textareaRef.current.setSelectionRange(length, length);
    }
  }, [editing]);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    onSelect();
    if (editing) return;
    const target = event.target as HTMLElement;
    const handle = target.closest('[data-handle]') as HTMLElement | null;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    (event.currentTarget as HTMLElement).dataset.dragging = 'true';
    const common = {
      startX: event.clientX,
      startY: event.clientY,
      origin: { ...element },
      moved: false,
      started: false,
    };
    if (handle) {
      interaction.current = { ...common, mode: 'resize', corner: handle.dataset.handle as ResizeCorner };
    } else {
      interaction.current = { ...common, mode: 'move' };
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = interaction.current;
    if (!state) return;
    event.stopPropagation();
    const dx = (event.clientX - state.startX) / zoom;
    const dy = (event.clientY - state.startY) / zoom;
    if (!state.moved && Math.abs(dx) < 1.2 && Math.abs(dy) < 1.2) return;
    if (!state.started) {
      state.started = true;
      onLiveEditStart();
    }
    state.moved = true;
    if (state.mode === 'move') {
      const x = clamp(state.origin.x + dx, 0, Math.max(0, pageWidth - state.origin.w));
      const y = clamp(state.origin.y + dy, 0, Math.max(0, pageHeight - state.origin.h));
      onLiveUpdate({ x, y });
    } else {
      const origin = state.origin;
      let x = origin.x;
      let y = origin.y;
      let w = origin.w;
      let h = origin.h;
      const minW = 18;
      const minH = 12;
      if (state.corner.includes('e')) w = clamp(origin.w + dx, minW, pageWidth - origin.x);
      if (state.corner.includes('s')) h = clamp(origin.h + dy, minH, pageHeight - origin.y);
      if (state.corner.includes('w')) {
        const right = origin.x + origin.w;
        x = clamp(origin.x + dx, 0, right - minW);
        w = right - x;
      }
      if (state.corner.includes('n')) {
        const bottom = origin.y + origin.h;
        y = clamp(origin.y + dy, 0, bottom - minH);
        h = bottom - y;
      }
      onLiveUpdate({ x, y, w, h });
    }
  };

  const end = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!interaction.current) return;
    event.stopPropagation();
    interaction.current = null;
    (event.currentTarget as HTMLElement).dataset.dragging = 'false';
    if ((event.currentTarget as HTMLElement).hasPointerCapture(event.pointerId)) {
      (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
    }
  };

  const style: React.CSSProperties = {
    left: element.x * zoom,
    top: element.y * zoom,
    width: element.w * zoom,
    height: element.h * zoom,
    zIndex: selected ? 30 : 10,
  };
  const textStyle: React.CSSProperties = {
    fontSize: element.fontSize * zoom,
    lineHeight: element.lineHeight,
    color: element.color,
    textAlign: element.align,
    padding: TEXT_PADDING * zoom,
    justifyContent: element.valign === 'top' ? 'flex-start' : element.valign === 'bottom' ? 'flex-end' : 'center',
  };

  return (
    <div
      className={`textbox${selected ? ' is-selected' : ''}${editing ? ' is-editing' : ''}${element.kind === 'check' ? ' textbox--check' : ''}`}
      style={style}
      data-textbox={element.id}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={end}
      onPointerCancel={end}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => {
        event.stopPropagation();
        onEdit();
      }}
      title={selected ? t('hintSelected') : t('hintDrag')}
    >
      {editing ? (
        <textarea
          ref={textareaRef}
          className="textbox__editor"
          style={textStyle}
          value={element.text}
          spellCheck={false}
          onChange={(event) => {
            if (!textEditStarted.current) {
              textEditStarted.current = true;
              onLiveEditStart();
            }
            onTextChange(event.target.value);
          }}
          onBlur={() => onEdit()}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              event.currentTarget.blur();
            }
          }}
          onClick={(event) => event.stopPropagation()}
        />
      ) : (
        <div className="textbox__content" style={textStyle}>
          <span>{element.text || '\u00a0'}</span>
        </div>
      )}
      {selected && !editing && element.kind !== 'check' && (
        <>
          <span className="resize-handle resize-handle--nw" data-handle="nw" />
          <span className="resize-handle resize-handle--ne" data-handle="ne" />
          <span className="resize-handle resize-handle--sw" data-handle="sw" />
          <span className="resize-handle resize-handle--se" data-handle="se" />
        </>
      )}
      {selected && !editing && element.kind === 'check' && <span className="resize-handle resize-handle--se" data-handle="se" />}
    </div>
  );
}

export function PageView(props: PageViewProps) {
  const {
    doc,
    meta,
    zoom,
    edits,
    geometry,
    scanning,
    tool,
    selectedId,
    editingId,
    showHints,
    t,
    onRegisterPage,
    onSelect,
    onEdit,
    onCreateText,
    onToggleCheck,
    onTextChange,
    onLiveEditStart,
    onLiveUpdate,
  } = props;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const [rendering, setRendering] = useState(true);
  const [hover, setHover] = useState<HoverTarget>(null);

  useEffect(() => {
    let cancelled = false;
    let task: any = null;
    setRendering(true);
    (async () => {
      const page = await doc.pdf.getPage(meta.index + 1);
      if (cancelled || !canvasRef.current) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale: zoom * dpr });
      const canvas = canvasRef.current;
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const context = canvas.getContext('2d');
      if (!context) return;
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      task = page.render({ canvasContext: context, viewport, canvas });
      try {
        await task.promise;
      } catch (error: any) {
        if (error?.name !== 'RenderingCancelledException') console.warn('PDF render failed', error);
      }
      if (!cancelled) setRendering(false);
    })();
    return () => {
      cancelled = true;
      try {
        task?.cancel();
      } catch {
        // ignore
      }
    };
  }, [doc, meta.index, zoom]);

  const pageEdits = useMemo(() => edits.filter((item) => item.page === meta.index), [edits, meta.index]);
  const hasEntryIn = useCallback(
    (box: Box, checkKind = false) =>
      pageEdits.some(
        (item) =>
          (checkKind ? item.kind === 'check' : true) &&
          item.x + item.w / 2 >= box.x &&
          item.x + item.w / 2 <= box.x + box.w &&
          item.y + item.h / 2 >= box.y &&
          item.y + item.h / 2 <= box.y + box.h,
      ),
    [pageEdits],
  );

  const pointFromEvent = (event: React.PointerEvent<HTMLDivElement> | React.MouseEvent<HTMLDivElement>) => {
    const rect = overlayRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return { x: (event.clientX - rect.left) / zoom, y: (event.clientY - rect.top) / zoom };
  };

  const findTarget = useCallback(
    (x: number, y: number): HoverTarget => {
      if (!geometry) return null;
      if (tool === 'text' || tool === 'check') {
        const check = findCheckAt(geometry, x, y, 2.5);
        if (check) return { kind: 'check', box: check };
        if (tool === 'text') {
          const line = findLineAt(geometry, x, y);
          if (line) return { kind: 'line', box: line };
        }
        const cell = findCellAt(geometry, x, y);
        if (cell) {
          if (tool === 'check' && cell.empty) return { kind: 'cell', box: cell };
          const band = findBandAt(cell, x, y);
          if (band) return { kind: 'cell', box: band };
        }
        if (tool === 'check') {
          const line = findLineAt(geometry, x, y);
          if (line) return { kind: 'line', box: line };
        }
      }
      return null;
    },
    [geometry, tool],
  );

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (tool === 'select') {
      if (hover) setHover(null);
      return;
    }
    const point = pointFromEvent(event);
    if (!point) return;
    const next = findTarget(point.x, point.y);
    if (!next) {
      if (hover) setHover(null);
      return;
    }
    if (
      !hover ||
      hover.kind !== next.kind ||
      Math.abs(hover.box.x - next.box.x) > 0.3 ||
      Math.abs(hover.box.y - next.box.y) > 0.3 ||
      Math.abs(hover.box.w - next.box.w) > 0.3 ||
      Math.abs(hover.box.h - next.box.h) > 0.3
    ) {
      setHover(next);
    }
  };

  const createFromPoint = (x: number, y: number) => {
    if (tool === 'select') {
      onSelect(null);
      onEdit(null);
      return;
    }
    if (!geometry) {
      if (tool === 'text') {
        const id = onCreateText(meta.index, { x: clamp(x - 2, 4, meta.width - 44), y: clamp(y - 11, 4, meta.height - 30), w: 150, h: 24 }, { autoFit: false, fontSize: 10, valign: 'top' });
        onEdit(id);
      } else {
        onToggleCheck(meta.index, { x: x - 8, y: y - 8, w: 16, h: 16 });
      }
      return;
    }
    const check = findCheckAt(geometry, x, y, 2.5);
    if (check) {
      onToggleCheck(meta.index, check);
      return;
    }
    if (tool === 'check') {
      const cell = findCellAt(geometry, x, y);
      if (cell && cell.empty) {
        onToggleCheck(meta.index, cell);
      } else {
        onToggleCheck(meta.index, { x: x - 8, y: y - 8, w: 16, h: 16 });
      }
      return;
    }
    const line = findLineAt(geometry, x, y);
    if (line) {
      const id = onCreateText(
        meta.index,
        { x: line.x, y: line.y, w: line.w, h: line.h },
        { autoFit: true, fontSize: 9.5, valign: 'bottom' },
      );
      onEdit(id);
      return;
    }
    const cell = findCellAt(geometry, x, y);
    if (cell) {
      const band = findBandAt(cell, x, y);
      if (band) {
        const fontSize = clamp(band.h * 0.56, 5.5, 11);
        const valign = band.h > 36 ? 'top' : 'middle';
        const id = onCreateText(meta.index, band, { autoFit: true, fontSize, valign });
        onEdit(id);
        return;
      }
    }
    const id = onCreateText(meta.index, { x: clamp(x - 2, 4, meta.width - 44), y: clamp(y - 11, 4, meta.height - 30), w: 150, h: 24 }, { autoFit: false, fontSize: 10, valign: 'top' });
    onEdit(id);
  };

  const handleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.target !== overlayRef.current) return;
    const point = pointFromEvent(event);
    if (!point) return;
    createFromPoint(point.x, point.y);
  };

  const label = hover?.kind === 'check' ? t('hintCheck') : hover?.kind === 'line' ? t('hintLine') : t('hintCell');
  const labelTop = hover ? Math.max(2, Math.min(meta.height - 18, hover.box.y - 21)) : 0;

  return (
    <div className={`page-shell${scanning ? ' is-scanning' : ''}`} data-page-index={meta.index}>
      <div className="page-topline">
        <span className="page-number">{String(meta.index + 1).padStart(2, '0')}</span>
        <span className={`page-scan${geometry ? ' is-done' : ''}`}>
          {scanning ? (
            <>
              <Loader2 size={12} className="spin" /> {t('workspaceScanning')}
            </>
          ) : geometry ? (
            <>
              <Sparkles size={12} /> {geometry.cells.length} {t('workspaceCells')}
            </>
          ) : (
            <>{t('workspaceScanNone')}</>
          )}
        </span>
      </div>
      <div
        className="page-frame"
        ref={(element) => {
          if (element) onRegisterPage(meta.index, element);
        }}
        style={{ width: meta.width * zoom, height: meta.height * zoom }}
      >
        <canvas ref={canvasRef} className="page-canvas" style={{ width: meta.width * zoom, height: meta.height * zoom }} />
        {rendering && <div className="page-render-shimmer" />}
        <div
          ref={overlayRef}
          className={`page-overlay tool-${tool}`}
          style={{ width: meta.width * zoom, height: meta.height * zoom }}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHover(null)}
          onClick={handleClick}
        >
          {geometry && showHints && tool !== 'select' &&
            geometry.cells
              .filter((cell) => cell.empty && cell.bands.length > 0 && !hasEntryIn(cell))
              .map((cell, index) => (
                <span
                  key={`dot-${index}-${cell.x.toFixed(1)}-${cell.y.toFixed(1)}`}
                  className="fill-dot"
                  style={{ left: (cell.x + 3.2) * zoom, top: (cell.y + 3.2) * zoom }}
                />
              ))}
          {geometry && tool === 'text' &&
            geometry.lines
              .filter((line) => !hasEntryIn(line))
              .map((line, index) => (
              <span
                key={`line-${index}-${line.x.toFixed(1)}`}
                className="line-hint"
                style={{
                  left: line.x * zoom,
                  top: line.lineY * zoom,
                  width: line.w * zoom,
                }}
              />
            ))}
          {geometry && tool === 'check' &&
            geometry.checks
              .filter((check) => !hasEntryIn(check, true))
              .map((check, index) => (
              <span
                key={`check-${index}-${check.x.toFixed(1)}-${check.y.toFixed(1)}`}
                className="check-hint"
                style={{
                  left: (check.x - 1) * zoom,
                  top: (check.y - 1) * zoom,
                  width: (check.w + 2) * zoom,
                  height: (check.h + 2) * zoom,
                }}
              />
            ))}

          {pageEdits.map((element) => (
            <TextBox
              key={element.id}
              element={element}
              zoom={zoom}
              pageWidth={meta.width}
              pageHeight={meta.height}
              selected={selectedId === element.id}
              editing={editingId === element.id}
              t={t}
              onSelect={() => onSelect(element.id)}
              onEdit={() => onEdit(editingId === element.id ? null : element.id)}
              onTextChange={(text) => onTextChange(element.id, text)}
              onLiveUpdate={(patch) => onLiveUpdate(element.id, patch)}
              onLiveEditStart={onLiveEditStart}
            />
          ))}

          {hover && (
            <>
              <span
                className={`hover-target hover-target--${hover.kind}`}
                style={{
                  left: hover.box.x * zoom,
                  top: hover.box.y * zoom,
                  width: hover.box.w * zoom,
                  height: hover.box.h * zoom,
                }}
              />
              <span
                className="hover-label"
                style={{ left: hover.box.x * zoom, top: labelTop * zoom }}
              >
                {label}
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
