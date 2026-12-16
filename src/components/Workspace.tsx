import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileJson,
  FilePlus2,
  FileUp,
  Keyboard,
  Languages,
  Maximize2,
  MoreHorizontal,
  MousePointer2,
  Redo2,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { AppFont } from '../lib/font';
import { fitFontSize } from '../lib/text';
import { detectPage } from '../lib/detect';
import { fileSizeLabel } from '../lib/pdf';
import type { Box, Lang, LoadedDoc, PageGeometry, TextElement, Tool } from '../types';
import { PageView } from './PageView';
import { ThumbnailRail } from './ThumbnailRail';
import { Inspector } from './Inspector';
import { Kbd, Modal, Spinner, Wordmark } from './ui';

interface WorkspaceProps {
  doc: LoadedDoc;
  edits: TextElement[];
  setEdits: React.Dispatch<React.SetStateAction<TextElement[]>>;
  font: AppFont | null;
  lang: Lang;
  t: (key: string, vars?: Record<string, string | number>) => string;
  onToggleLang: () => void;
  onOpen: () => void;
  onSave: (current?: TextElement[]) => void | Promise<void>;
  saving: boolean;
  onClose: () => void;
  onExportProject: (current?: TextElement[]) => void;
  onImportProject: () => void;
  toast: (message: string, tone?: 'default' | 'success' | 'danger') => void;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const STORAGE_HINT = 'bluefill.hint.dismissed';

function makeId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `t-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function emptyGeometry(meta: { index: number; width: number; height: number }): PageGeometry {
  return { page: meta.index, width: meta.width, height: meta.height, cells: [], checks: [], lines: [], detectedAt: Date.now() };
}

export function Workspace({
  doc,
  edits,
  setEdits,
  font,
  lang,
  t,
  onToggleLang,
  onOpen,
  onSave,
  saving,
  onClose,
  onExportProject,
  onImportProject,
  toast,
}: WorkspaceProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const pageRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const editsRef = useRef(edits);
  const historyRef = useRef<TextElement[][]>([]);
  const redoRef = useRef<TextElement[][]>([]);
  const justCreatedIdRef = useRef<string | null>(null);
  const [historyTick, setHistoryTick] = useState(0);
  const [tool, setTool] = useState<Tool>('text');
  const [currentPage, setCurrentPage] = useState(0);
  const currentPageRef = useRef(0);
  const [zoom, setZoom] = useState(0.95);
  const [fitMode, setFitMode] = useState(true);
  const fitModeRef = useRef(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showHints, setShowHints] = useState(true);
  const [geometries, setGeometries] = useState<Record<number, PageGeometry>>({});
  const [scanning, setScanning] = useState<Set<number>>(new Set());
  const [menuOpen, setMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [showIntro, setShowIntro] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_HINT) !== '1';
    } catch {
      return true;
    }
  });

  const selected = edits.find((item) => item.id === selectedId) || null;
  const canUndo = historyRef.current.length > 0;
  const canRedo = redoRef.current.length > 0;

  useEffect(() => {
    editsRef.current = edits;
  }, [edits]);

  useEffect(() => {
    currentPageRef.current = currentPage;
  }, [currentPage]);

  useEffect(() => {
    fitModeRef.current = fitMode;
  }, [fitMode]);

  const pushHistory = useCallback((snapshot?: TextElement[]) => {
    const value = (snapshot || editsRef.current).map((item) => ({ ...item }));
    const last = historyRef.current[historyRef.current.length - 1];
    if (last && JSON.stringify(last) === JSON.stringify(value)) return;
    historyRef.current.push(value);
    if (historyRef.current.length > 80) historyRef.current.shift();
    redoRef.current = [];
    setHistoryTick((tick) => tick + 1);
  }, []);

  const applyEdits = useCallback(
    (updater: TextElement[] | ((previous: TextElement[]) => TextElement[])) => {
      const previous = editsRef.current;
      const next = typeof updater === 'function' ? updater(previous) : updater;
      editsRef.current = next;
      setEdits(next);
    },
    [setEdits],
  );

  const refit = useCallback((element: TextElement, text = element.text, maxSize = element.fontSize): TextElement => {
    if (!font || !element.autoFit) return element;
    const size = fitFontSize(font, text, element.w, element.h, maxSize, 4);
    return Math.abs(size - element.fontSize) > 0.01 ? { ...element, fontSize: size } : element;
  }, [font]);

  const updateText = useCallback((id: string, text: string) => {
    applyEdits((previous) =>
      previous.map((item) => {
        if (item.id !== id) return item;
        const updated = { ...item, text };
        return refit(updated, text, item.maxFontSize ?? Math.max(item.fontSize, 12));
      }),
    );
  }, [applyEdits, refit]);

  const onLiveEditStart = useCallback(() => {
    if (justCreatedIdRef.current && selectedId === justCreatedIdRef.current) {
      justCreatedIdRef.current = null;
      return;
    }
    justCreatedIdRef.current = null;
    pushHistory();
  }, [pushHistory, selectedId]);

  const onLiveUpdate = useCallback((id: string, patch: Partial<TextElement>) => {
    applyEdits((previous) =>
      previous.map((item) => {
        if (item.id !== id) return item;
        const updated = { ...item, ...patch };
        if (updated.autoFit && font && ('w' in patch || 'h' in patch)) {
          return refit(updated, updated.text, updated.maxFontSize ?? Math.max(updated.fontSize, 12));
        }
        return updated;
      }),
    );
  }, [applyEdits, font, refit]);

  const patchElement = useCallback((id: string, patch: Partial<TextElement>) => {
    const textOnly = Object.keys(patch).length === 1 && 'text' in patch;
    if (!textOnly) pushHistory();
    applyEdits((previous) =>
      previous.map((item) => {
        if (item.id !== id) return item;
        let updated = { ...item, ...patch };
        if ('text' in patch) {
          updated = refit(updated, String(patch.text ?? ''), item.maxFontSize ?? Math.max(item.fontSize, 12));
        } else if (patch.autoFit && font) {
          updated = refit(updated, updated.text, updated.maxFontSize ?? Math.max(updated.fontSize, 12));
        }
        return updated;
      }),
    );
  }, [applyEdits, font, pushHistory, refit]);

  const createText = useCallback((
    page: number,
    box: Box,
    options?: { autoFit?: boolean; fontSize?: number; valign?: 'top' | 'middle' | 'bottom'; align?: 'left' | 'center' | 'right' },
  ) => {
    pushHistory();
    const fontSize = options?.fontSize ?? 10;
    const element: TextElement = {
      id: makeId(),
      page,
      x: box.x,
      y: box.y,
      w: box.w,
      h: box.h,
      text: '',
      fontSize,
      maxFontSize: fontSize,
      color: '#0f172a',
      align: options?.align ?? 'left',
      valign: options?.valign ?? 'top',
      lineHeight: 1.22,
      autoFit: options?.autoFit ?? false,
      kind: 'text',
    };
    applyEdits((previous) => [...previous, element]);
    setSelectedId(element.id);
    setEditingId(element.id);
    justCreatedIdRef.current = element.id;
    return element.id;
  }, [applyEdits, pushHistory]);

  const toggleCheck = useCallback((page: number, box: Box) => {
    const centerX = box.x + box.w / 2;
    const centerY = box.y + box.h / 2;
    const existing = editsRef.current.find(
      (item) =>
        item.kind === 'check' &&
        item.page === page &&
        Math.abs(item.x + item.w / 2 - centerX) < Math.max(14, box.w / 2) &&
        Math.abs(item.y + item.h / 2 - centerY) < Math.max(14, box.h / 2),
    );
    pushHistory();
    if (existing) {
      applyEdits((previous) => previous.filter((item) => item.id !== existing.id));
      if (selectedId === existing.id) setSelectedId(null);
      return;
    }
    const size = clamp(Math.min(box.w, box.h) * 0.72, 9, 22);
    const width = Math.max(14, Math.min(box.w, 40));
    const height = Math.max(14, Math.min(box.h, 40));
    const element: TextElement = {
      id: makeId(),
      page,
      x: centerX - width / 2,
      y: centerY - height / 2,
      w: width,
      h: height,
      text: '✓',
      fontSize: size,
      maxFontSize: size,
      color: '#0f766e',
      align: 'center',
      valign: 'middle',
      lineHeight: 1,
      autoFit: false,
      kind: 'check',
    };
    applyEdits((previous) => [...previous, element]);
    setSelectedId(element.id);
  }, [applyEdits, pushHistory, selectedId]);

  const deleteElement = useCallback((id: string) => {
    pushHistory();
    applyEdits((previous) => previous.filter((item) => item.id !== id));
    setSelectedId((current) => (current === id ? null : current));
    setEditingId((current) => (current === id ? null : current));
  }, [applyEdits, pushHistory]);

  const duplicateElement = useCallback((id: string) => {
    const source = editsRef.current.find((item) => item.id === id);
    if (!source) return;
    pushHistory();
    const page = doc.pages[source.page];
    const copy: TextElement = {
      ...source,
      id: makeId(),
      x: clamp(source.x + 8, 0, page.width - source.w),
      y: clamp(source.y + 8, 0, page.height - source.h),
    };
    applyEdits((previous) => [...previous, copy]);
    setSelectedId(copy.id);
  }, [applyEdits, doc.pages, pushHistory]);

  const undo = useCallback(() => {
    const previous = historyRef.current.pop();
    if (!previous) return;
    redoRef.current.push(editsRef.current.map((item) => ({ ...item })));
    applyEdits(previous);
    setEditingId(null);
    setSelectedId((id) => (previous.some((item) => item.id === id) ? id : null));
    setHistoryTick((tick) => tick + 1);
    toast(t('toastUndo'));
  }, [applyEdits, t, toast]);

  const redo = useCallback(() => {
    const next = redoRef.current.pop();
    if (!next) return;
    historyRef.current.push(editsRef.current.map((item) => ({ ...item })));
    applyEdits(next);
    setEditingId(null);
    setSelectedId((id) => (next.some((item) => item.id === id) ? id : null));
    setHistoryTick((tick) => tick + 1);
    toast(t('toastRedo'));
  }, [applyEdits, t, toast]);

  const goToPage = useCallback((page: number) => {
    const target = clamp(page, 0, doc.pages.length - 1);
    setCurrentPage(target);
    currentPageRef.current = target;
    setEditingId(null);
    const element = pageRefs.current[target];
    const container = scrollRef.current;
    if (element && container) {
      const containerRect = container.getBoundingClientRect();
      const elementRect = element.getBoundingClientRect();
      const top = elementRect.top - containerRect.top + container.scrollTop - 26;
      container.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }
  }, [doc.pages.length]);

  const computeFit = useCallback(() => {
    const container = scrollRef.current;
    if (!container) return;
    const maxWidth = Math.max(...doc.pages.map((page) => page.width));
    const available = container.clientWidth - 112;
    const next = clamp(available / maxWidth, 0.45, 1.35);
    setZoom(Math.round(next * 100) / 100);
  }, [doc.pages]);

  useLayoutEffect(() => {
    setCurrentPage(0);
    currentPageRef.current = 0;
    setSelectedId(null);
    setEditingId(null);
    setGeometries({});
    setScanning(new Set());
    setTool('text');
    setFitMode(true);
    fitModeRef.current = true;
    requestAnimationFrame(() => {
      computeFit();
      scrollRef.current?.scrollTo({ top: 0 });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc]);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    const observer = new ResizeObserver(() => {
      if (fitModeRef.current) computeFit();
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [computeFit]);

  useEffect(() => {
    let cancelled = false;
    const done = new Set<number>();
    const pages = doc.pages;
    (async () => {
      while (done.size < pages.length && !cancelled) {
        let index = pages.findIndex((_, i) => !done.has(i));
        if (index < 0) break;
        if (!done.has(currentPageRef.current)) index = currentPageRef.current;
        done.add(index);
        setScanning((previous) => new Set(previous).add(index));
        try {
          const page = await doc.pdf.getPage(index + 1);
          const geometry = await detectPage(page, pages[index]);
          if (cancelled) return;
          setGeometries((previous) => ({ ...previous, [index]: geometry }));
        } catch (error) {
          console.warn('Detection failed', error);
          if (!cancelled) setGeometries((previous) => ({ ...previous, [index]: emptyGeometry(pages[index]) }));
        }
        if (cancelled) return;
        setScanning((previous) => {
          const next = new Set(previous);
          next.delete(index);
          return next;
        });
        await new Promise((resolve) => setTimeout(resolve, 45));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [doc]);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const threshold = container.getBoundingClientRect().top + 110;
        let next = 0;
        for (let index = 0; index < doc.pages.length; index++) {
          const element = pageRefs.current[index];
          if (!element) continue;
          if (element.getBoundingClientRect().top <= threshold) next = index;
        }
        if (next !== currentPageRef.current) {
          currentPageRef.current = next;
          setCurrentPage(next);
        }
      });
    };
    container.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      container.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [doc.pages.length]);

  useEffect(() => {
    if (!font) return;
    let changed = false;
    const next = editsRef.current.map((item) => {
      if (!item.autoFit) return item;
      const refitted = refit(item, item.text, item.maxFontSize ?? Math.max(item.fontSize, 12));
      if (refitted !== item) changed = true;
      return refitted;
    });
    if (changed) applyEdits(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [font]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const inEditor = !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      const mod = event.metaKey || event.ctrlKey;
      if (mod && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (inEditor) target?.blur();
        void onSave(editsRef.current);
        return;
      }
      if (mod && event.key.toLowerCase() === 'o') {
        event.preventDefault();
        onOpen();
        return;
      }
      if (inEditor) {
        if (event.key === 'Escape') {
          (target as HTMLElement).blur();
          setEditingId(null);
        }
        return;
      }
      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
        return;
      }
      if (mod && (event.key === '=' || event.key === '+')) {
        event.preventDefault();
        setFitMode(false);
        setZoom((current) => clamp(current + 0.1, 0.4, 2.5));
        return;
      }
      if (mod && event.key === '-') {
        event.preventDefault();
        setFitMode(false);
        setZoom((current) => clamp(current - 0.1, 0.4, 2.5));
        return;
      }
      if (event.key === 'Escape') {
        setEditingId(null);
        setSelectedId(null);
        return;
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedId) {
        event.preventDefault();
        deleteElement(selectedId);
        return;
      }
      if (selectedId && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
        event.preventDefault();
        const amount = event.shiftKey ? 10 : 1;
        const element = editsRef.current.find((item) => item.id === selectedId);
        if (!element) return;
        const page = doc.pages[element.page];
        let { x, y } = element;
        if (event.key === 'ArrowLeft') x -= amount;
        if (event.key === 'ArrowRight') x += amount;
        if (event.key === 'ArrowUp') y -= amount;
        if (event.key === 'ArrowDown') y += amount;
        x = clamp(x, 0, Math.max(0, page.width - element.w));
        y = clamp(y, 0, Math.max(0, page.height - element.h));
        patchElement(element.id, { x, y });
        return;
      }
      if (!mod && !event.altKey) {
        if (event.key.toLowerCase() === 'v') setTool('select');
        if (event.key.toLowerCase() === 't') setTool('text');
        if (event.key.toLowerCase() === 'c') setTool('check');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deleteElement, doc.pages, onOpen, onSave, patchElement, redo, selectedId, undo]);

  const dismissIntro = () => {
    setShowIntro(false);
    try {
      localStorage.setItem(STORAGE_HINT, '1');
    } catch {
      // ignore
    }
  };

  const changeZoom = (delta: number) => {
    setFitMode(false);
    fitModeRef.current = false;
    setZoom((current) => clamp(Math.round((current + delta) * 10) / 10, 0.4, 2.5));
  };

  const onFit = () => {
    setFitMode(true);
    fitModeRef.current = true;
    computeFit();
  };

  const entryCount = edits.length;

  useEffect(() => {
    if (editingId) return;
    const empty = editsRef.current.find((item) => item.kind === 'text' && !item.text.trim());
    if (!empty) return;
    applyEdits((previous) => previous.filter((item) => item.id !== empty.id));
    setSelectedId((current) => (current === empty.id ? null : current));
  }, [editingId, applyEdits]);

  useEffect(() => {
    if (import.meta.env.DEV) {
      (window as any).__bluefill = { edits, geometries, currentPage, zoom, tool, selectedId };
    }
  }, [edits, geometries, currentPage, zoom, tool, selectedId]);

  return (
    <div className="workspace">
      <header className="topbar">
        <div className="topbar__left">
          <Wordmark t={t} compact />
          <span className="topbar__divider" />
          <div className="file-chip">
            <div className="file-chip__icon"><FilePlus2 size={17} /></div>
            <div className="file-chip__text">
              <strong title={doc.name}>{doc.name}</strong>
              <span>
                {t('workspacePages', { n: doc.pages.length })} · {fileSizeLabel(doc.bytes.length)} · {entryCount} {t('entryWord')}
              </span>
            </div>
          </div>
          <span className="save-state"><span /> {t('workspaceAutoSaved')}</span>
        </div>

        <div className="topbar__center">
          <div className="tool-group" role="group" aria-label={t('toolSelect')}>
            <button
              type="button"
              className={`tool-button${tool === 'select' ? ' is-active' : ''}`}
              onClick={() => setTool('select')}
              title={t('toolSelectTip')}
            >
              <MousePointer2 size={17} />
              <span>{t('toolSelect')}</span>
            </button>
            <button
              type="button"
              className={`tool-button${tool === 'text' ? ' is-active' : ''}`}
              onClick={() => setTool('text')}
              title={t('toolTextTip')}
            >
              <Type size={17} />
              <span>{t('toolText')}</span>
            </button>
            <button
              type="button"
              className={`tool-button${tool === 'check' ? ' is-active' : ''}`}
              onClick={() => setTool('check')}
              title={t('toolCheckTip')}
            >
              <Check size={17} />
              <span>{t('toolCheck')}</span>
            </button>
          </div>
          <span className="topbar__divider" />
          <div className="history-group">
            <button type="button" className="icon-btn" onClick={undo} disabled={!canUndo} title={t('undo')} aria-label={t('undo')}>
              <Undo2 size={17} />
            </button>
            <button type="button" className="icon-btn" onClick={redo} disabled={!canRedo} title={t('redo')} aria-label={t('redo')}>
              <Redo2 size={17} />
            </button>
          </div>
          <button
            type="button"
            className={`hint-toggle${showHints ? ' is-active' : ''}`}
            onClick={() => setShowHints((value) => !value)}
            title={showHints ? t('hideHints') : t('showHints')}
          >
            <ScanLine size={16} />
            <span>{showHints ? t('hideHints') : t('showHints')}</span>
          </button>
        </div>

        <div className="topbar__right">
          <button type="button" className="lang-button lang-button--small" onClick={onToggleLang}>
            <Languages size={14} />
            {t('langToggle')}
          </button>
          <div className="menu-anchor">
            <button type="button" className={`icon-btn${menuOpen ? ' is-active' : ''}`} onClick={() => setMenuOpen((value) => !value)} title={t('more')}>
              <MoreHorizontal size={19} />
            </button>
            {menuOpen && (
              <>
                <div className="menu-backdrop" onClick={() => setMenuOpen(false)} />
                <div className="menu">
                  <button type="button" onClick={() => { setMenuOpen(false); onOpen(); }}>
                    <FilePlus2 size={16} /> {t('workspaceOpenAnother')}
                  </button>
                  <button type="button" onClick={() => { setMenuOpen(false); onImportProject(); }}>
                    <FileUp size={16} /> {t('workspaceImportProject')}
                  </button>
                  <button type="button" onClick={() => { setMenuOpen(false); onExportProject(editsRef.current); }}>
                    <FileJson size={16} /> {t('workspaceExportProject')}
                  </button>
                  <span className="menu__sep" />
                  <button type="button" onClick={() => { setMenuOpen(false); setHelpOpen(true); }}>
                    <Keyboard size={16} /> {t('help')} <span className="menu__hint">?</span>
                  </button>
                  <button type="button" className="menu__danger" onClick={() => { setMenuOpen(false); setCloseOpen(true); }}>
                    <X size={16} /> {t('workspaceClose')}
                  </button>
                </div>
              </>
            )}
          </div>
          <button type="button" className="open-button" onClick={onOpen}>
            <FilePlus2 size={16} />
            <span>{t('open')}</span>
          </button>
          <button type="button" className="save-button" onClick={() => void onSave(editsRef.current)} disabled={saving}>
            {saving ? <Spinner size={16} /> : <Download size={16} />}
            <span>{saving ? t('workspaceSaving') : t('save')}</span>
          </button>
        </div>
      </header>

      <div className="workspace__body">
        <ThumbnailRail doc={doc} currentPage={currentPage} edits={edits} t={t} onGoToPage={goToPage} />

        <main className="canvas-area">
          <div
            className="canvas-scroll"
            ref={scrollRef}
            onMouseDown={(event) => {
              const target = event.target as HTMLElement;
              if (target === event.currentTarget || target.classList.contains('canvas-stack')) {
                setSelectedId(null);
                setEditingId(null);
              }
            }}
          >
            <div className="canvas-stack">
              {doc.pages.map((page) => (
                <PageView
                  key={page.index}
                  doc={doc}
                  meta={page}
                  zoom={zoom}
                  edits={edits}
                  geometry={geometries[page.index] || null}
                  scanning={!geometries[page.index]}
                  tool={tool}
                  selectedId={selectedId}
                  editingId={editingId}
                  showHints={showHints}
                  t={t}
                  onRegisterPage={(index, element) => { pageRefs.current[index] = element; }}
                  onSelect={(id) => {
                    setSelectedId(id);
                    if (id !== justCreatedIdRef.current) justCreatedIdRef.current = null;
                    if (id && id !== editingId) setEditingId(null);
                  }}
                  onEdit={(id) => {
                    setEditingId(id);
                    if (id) setSelectedId(id);
                  }}
                  onCreateText={createText}
                  onToggleCheck={toggleCheck}
                  onTextChange={updateText}
                  onLiveEditStart={onLiveEditStart}
                  onLiveUpdate={onLiveUpdate}
                />
              ))}
            </div>
          </div>

          <div className="canvas-status">
            <span className="canvas-status__local"><ShieldCheck size={13} /> {t('workspacePrivacyShort')}</span>
            <span className="canvas-status__dot" />
            <span>{doc.pages.length} {t('pageWord')}</span>
          </div>

          <div className="canvas-hud">
            <button type="button" className="hud-btn" onClick={() => goToPage(currentPage - 1)} disabled={currentPage === 0} title={t('prevPage')}>
              <ChevronLeft size={16} />
            </button>
            <button type="button" className="hud-page" onClick={() => goToPage(currentPage)} title={t('workspacePageOf', { page: currentPage + 1, total: doc.pages.length })}>
              {currentPage + 1} <span>/ {doc.pages.length}</span>
            </button>
            <button type="button" className="hud-btn" onClick={() => goToPage(currentPage + 1)} disabled={currentPage === doc.pages.length - 1} title={t('nextPage')}>
              <ChevronRight size={16} />
            </button>
            <span className="hud-sep" />
            <button type="button" className="hud-btn" onClick={() => changeZoom(-0.1)} title={t('zoomOut')}>
              <ZoomOut size={16} />
            </button>
            <span className="hud-zoom">{Math.round(zoom * 100)}%</span>
            <button type="button" className="hud-btn" onClick={() => changeZoom(0.1)} title={t('zoomIn')}>
              <ZoomIn size={16} />
            </button>
            <button type="button" className={`hud-fit${fitMode ? ' is-active' : ''}`} onClick={onFit} title={t('fitWidth')}>
              <Maximize2 size={14} /> {t('fit')}
            </button>
          </div>

          {showIntro && edits.length === 0 && (
            <div className="intro-hint">
              <div className="intro-hint__icon"><Sparkles size={18} /></div>
              <div>
                <strong>{tool === 'text' ? t('hintFirst') : tool === 'check' ? t('toolCheckTip') : t('workspaceAddHint')}</strong>
                <span>{t('hintDrag')}</span>
              </div>
              <button type="button" className="intro-hint__close" onClick={dismissIntro} aria-label={t('hintGotIt')}>
                <X size={15} />
              </button>
            </div>
          )}
        </main>

        <Inspector
          edits={edits}
          selected={selected}
          currentPage={currentPage}
          pageCount={doc.pages.length}
          geometry={geometries[currentPage] || null}
          scanning={scanning.has(currentPage)}
          t={t}
          onSelect={(id) => {
            setSelectedId(id);
            if (!id) setEditingId(null);
          }}
          onGoToPage={goToPage}
          onPatch={patchElement}
          onLiveEditStart={onLiveEditStart}
          onDelete={deleteElement}
          onDuplicate={duplicateElement}
          onClearPage={() => setClearOpen(true)}
        />
      </div>

      <Modal
        open={helpOpen}
        title={t('shortcutsTitle')}
        onClose={() => setHelpOpen(false)}
        width={560}
        footer={<button type="button" className="primary-small" onClick={() => setHelpOpen(false)}>{t('close')}</button>}
      >
        <div className="shortcut-grid">
          <span>{t('shortcutUndo')}</span><Kbd>Ctrl / ⌘ + Z</Kbd>
          <span>{t('shortcutRedo')}</span><Kbd>Ctrl / ⌘ + Shift + Z</Kbd>
          <span>{t('shortcutSave')}</span><Kbd>Ctrl / ⌘ + S</Kbd>
          <span>{t('shortcutOpen')}</span><Kbd>Ctrl / ⌘ + O</Kbd>
          <span>{t('shortcutDelete')}</span><Kbd>Delete</Kbd>
          <span>{t('shortcutEscape')}</span><Kbd>Esc</Kbd>
          <span>{t('shortcutNudge')}</span><Kbd>↑ ↓ ← →</Kbd>
          <span>{t('shortcutTools')}</span><Kbd>V / T / C</Kbd>
          <span>{t('shortcutZoom')}</span><Kbd>Ctrl / ⌘ + + / −</Kbd>
        </div>
        <div className="help-note"><ShieldCheck size={15} /> {t('footerLocal')}</div>
      </Modal>

      <Modal
        open={clearOpen}
        title={t('clearPageTitle')}
        onClose={() => setClearOpen(false)}
        footer={
          <>
            <button type="button" className="secondary-small" onClick={() => setClearOpen(false)}>{t('cancel')}</button>
            <button
              type="button"
              className="danger-small"
              onClick={() => {
                pushHistory();
                applyEdits((previous) => previous.filter((item) => item.page !== currentPage));
                setSelectedId(null);
                setEditingId(null);
                setClearOpen(false);
                toast(t('toastPageCleared'));
              }}
            >
              <Trash2 size={15} /> {t('clearPageConfirm')}
            </button>
          </>
        }
      >
        <p className="modal-copy">{t('clearPageBody')}</p>
      </Modal>

      <Modal
        open={closeOpen}
        title={t('closeDialogTitle')}
        onClose={() => setCloseOpen(false)}
        footer={
          <>
            <button type="button" className="secondary-small" onClick={() => setCloseOpen(false)}>{t('cancel')}</button>
            <button type="button" className="primary-small" onClick={() => { setCloseOpen(false); onClose(); }}>{t('closeDialogConfirm')}</button>
          </>
        }
      >
        <p className="modal-copy">{t('closeDialogBody')}</p>
      </Modal>

      <div className="hidden-history" aria-hidden="true">{historyTick}</div>
    </div>
  );
}
