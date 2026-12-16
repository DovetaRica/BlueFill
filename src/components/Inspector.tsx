import { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  Check,
  Copy,
  Info,
  Layers,
  Loader2,
  Sparkles,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import type { PageGeometry, TextElement } from '../types';

interface InspectorProps {
  edits: TextElement[];
  selected: TextElement | null;
  currentPage: number;
  pageCount: number;
  geometry: PageGeometry | null;
  scanning: boolean;
  t: (key: string, vars?: Record<string, string | number>) => string;
  onSelect: (id: string | null) => void;
  onGoToPage: (page: number) => void;
  onPatch: (id: string, patch: Partial<TextElement>) => void;
  onLiveEditStart: () => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  onClearPage: () => void;
}

const COLORS = ['#0f172a', '#1d4ed8', '#0f766e', '#b91c1c', '#7c3aed', '#475569'];

export function Inspector({
  edits,
  selected,
  currentPage,
  pageCount,
  geometry,
  scanning,
  t,
  onSelect,
  onGoToPage,
  onPatch,
  onLiveEditStart,
  onDelete,
  onDuplicate,
  onClearPage,
}: InspectorProps) {
  const editStarted = useRef(false);
  const [sizeDraft, setSizeDraft] = useState(selected?.fontSize ?? 10);

  useEffect(() => {
    setSizeDraft(selected?.fontSize ?? 10);
  }, [selected?.id, selected?.fontSize]);

  useEffect(() => {
    editStarted.current = false;
  }, [selected?.id]);

  const pageEntries = edits.filter((item) => item.page === currentPage);
  const totalEntries = edits.length;

  return (
    <aside className="inspector">
      <div className="inspector__head">
        <div className="inspector__title">
          <span>{selected ? t('inspectorStyle') : t('workspaceInspector')}</span>
          {selected && <span className="inspector__crumb">· {t('inspectorPage', { page: selected.page + 1 })}</span>}
        </div>
        {selected ? (
          <button type="button" className="icon-btn" onClick={() => onSelect(null)} title={t('close')}>
            <X size={17} />
          </button>
        ) : (
          <span className="inspector__count">{totalEntries} {t('entryWord')}</span>
        )}
      </div>

      {!selected && (
        <>
          <div className="inspector__scroll">
            <div className="inspector-section">
              <div className="inspector-section__head">
                <Layers size={15} />
                {t('workspaceEntries')}
                <span>{totalEntries}</span>
              </div>
              {totalEntries === 0 ? (
                <div className="entries-empty">
                  <div className="entries-empty__icon"><Type size={21} /></div>
                  <strong>{t('workspaceNoSelection')}</strong>
                  <p>{t('workspaceAddHint')}</p>
                </div>
              ) : (
                <div className="entries-list">
                  {edits.map((item) => (
                    <button
                      type="button"
                      key={item.id}
                      className="entry-row"
                      onClick={() => {
                        onGoToPage(item.page);
                        onSelect(item.id);
                      }}
                    >
                      <span className="entry-row__page">{item.page + 1}</span>
                      <span className={`entry-row__text${item.kind === 'check' ? ' is-check' : ''}`}>
                        {item.kind === 'check' ? <Check size={13} /> : item.text.trim() || ' '}
                      </span>
                      <span className="entry-row__meta">
                        {item.kind === 'check' ? t('inspectorCheckLabel') : `${Math.round(item.fontSize * 10) / 10} pt`}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="inspector-section">
              <div className="inspector-section__head">
                <Sparkles size={15} />
                {t('workspaceDetected')}
              </div>
              {scanning ? (
                <div className="scan-row">
                  <Loader2 size={14} className="spin" /> {t('workspaceScanning')}
                </div>
              ) : geometry ? (
                <>
                  <div className="stat-grid">
                    <div className="stat">
                      <strong>{geometry.cells.length}</strong>
                      <span>{t('workspaceCells')}</span>
                    </div>
                    <div className="stat">
                      <strong>{geometry.checks.length}</strong>
                      <span>{t('workspaceChecks')}</span>
                    </div>
                    <div className="stat">
                      <strong>{geometry.lines.length}</strong>
                      <span>{t('inspectorUnderlines')}</span>
                    </div>
                  </div>
                  <div className="scan-tip">
                    {t('workspaceScanDone')} · {t('inspectorPage', { page: currentPage + 1 })}
                  </div>
                </>
              ) : (
                <div className="scan-row muted">{t('workspaceScanNone')}</div>
              )}
            </div>

            <div className="inspector-tip">
              <Info size={15} />
              <p>{t('inspectorTip')}</p>
            </div>
          </div>

          <div className="inspector__footer">
            <div className="page-count-line">
              <span>{t('inspectorPage', { page: currentPage + 1 })}</span>
              <span>{pageEntries.length} {t('entryWord')}</span>
            </div>
            <button type="button" className="subtle-danger" disabled={!pageEntries.length} onClick={onClearPage}>
              <Trash2 size={14} /> {t('inspectorClearPage')}
            </button>
            <div className="page-dots">
              {Array.from({ length: pageCount }).map((_, index) => (
                <button
                  key={index}
                  type="button"
                  className={`page-dot${index === currentPage ? ' is-active' : ''}${edits.some((item) => item.page === index) ? ' has-content' : ''}`}
                  onClick={() => onGoToPage(index)}
                  title={t('inspectorPage', { page: index + 1 })}
                />
              ))}
            </div>
          </div>
        </>
      )}

      {selected && (
        <>
          <div className="inspector__scroll">
            <div className="selected-preview">
              <div className={`selected-preview__glyph${selected.kind === 'check' ? ' is-check' : ''}`}>
                {selected.kind === 'check' ? <Check size={24} strokeWidth={3} /> : <Type size={24} />}
              </div>
              <div>
                <strong>{selected.kind === 'check' ? t('inspectorCheckLabel') : t('inspectorFreeText')}</strong>
                <span>
                  {t('inspectorPage', { page: selected.page + 1 })} · {Math.round(selected.fontSize * 10) / 10} pt
                </span>
              </div>
            </div>

            <label className="field-block">
              <span className="field-label">{t('inspectorText')}</span>
              <textarea
                className="text-input text-input--area"
                value={selected.text}
                placeholder={t('inspectorTextPlaceholder')}
                rows={selected.kind === 'check' ? 1 : 3}
                onFocus={() => {
                  editStarted.current = false;
                }}
                onChange={(event) => {
                  if (!editStarted.current) {
                    editStarted.current = true;
                    onLiveEditStart();
                  }
                  onPatch(selected.id, { text: event.target.value });
                }}
              />
            </label>

            <div className="field-block">
              <span className="field-label">{t('inspectorFontSize')}</span>
              <div className="stepper-row">
                <button
                  type="button"
                  className="stepper"
                  onClick={() => onPatch(selected.id, { fontSize: Math.max(4, selected.fontSize - 0.5), autoFit: false })}
                >
                  −
                </button>
                <input
                  className="number-input"
                  type="number"
                  min={4}
                  max={48}
                  step={0.5}
                  value={sizeDraft}
                  onChange={(event) => setSizeDraft(Number(event.target.value))}
                  onBlur={() => {
                    const next = Number.isFinite(sizeDraft) ? Math.max(4, Math.min(48, sizeDraft)) : selected.fontSize;
                    if (next !== selected.fontSize) onPatch(selected.id, { fontSize: next, autoFit: false });
                    setSizeDraft(next);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.currentTarget.blur();
                  }}
                />
                <button
                  type="button"
                  className="stepper"
                  onClick={() => onPatch(selected.id, { fontSize: Math.min(48, selected.fontSize + 0.5), autoFit: false })}
                >
                  +
                </button>
                <label className="auto-fit">
                  <input
                    type="checkbox"
                    checked={selected.autoFit}
                    onChange={(event) => onPatch(selected.id, { autoFit: event.target.checked })}
                  />
                  <span>{t('inspectorAutoFit')}</span>
                </label>
              </div>
            </div>

            <div className="field-block">
              <span className="field-label">{t('inspectorAlign')}</span>
              <div className="segmented">
                <button type="button" className={selected.align === 'left' ? 'is-active' : ''} onClick={() => onPatch(selected.id, { align: 'left' })} title={t('alignLeft')}>
                  <AlignLeft size={16} />
                </button>
                <button type="button" className={selected.align === 'center' ? 'is-active' : ''} onClick={() => onPatch(selected.id, { align: 'center' })} title={t('alignCenter')}>
                  <AlignCenter size={16} />
                </button>
                <button type="button" className={selected.align === 'right' ? 'is-active' : ''} onClick={() => onPatch(selected.id, { align: 'right' })} title={t('alignRight')}>
                  <AlignRight size={16} />
                </button>
              </div>
            </div>

            <div className="field-block">
              <span className="field-label">{t('inspectorVAlign')}</span>
              <div className="segmented">
                <button type="button" className={selected.valign === 'top' ? 'is-active' : ''} onClick={() => onPatch(selected.id, { valign: 'top' })} title={t('vAlignTop')}>
                  <AlignVerticalJustifyStart size={16} />
                </button>
                <button type="button" className={selected.valign === 'middle' ? 'is-active' : ''} onClick={() => onPatch(selected.id, { valign: 'middle' })} title={t('vAlignMiddle')}>
                  <AlignVerticalJustifyCenter size={16} />
                </button>
                <button type="button" className={selected.valign === 'bottom' ? 'is-active' : ''} onClick={() => onPatch(selected.id, { valign: 'bottom' })} title={t('vAlignBottom')}>
                  <AlignVerticalJustifyEnd size={16} />
                </button>
              </div>
            </div>

            <div className="field-block">
              <span className="field-label">{t('inspectorColor')}</span>
              <div className="swatches">
                {COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    className={`swatch${selected.color.toLowerCase() === color ? ' is-active' : ''}`}
                    style={{ background: color }}
                    onClick={() => onPatch(selected.id, { color })}
                    title={color}
                  >
                    {selected.color.toLowerCase() === color && <Check size={12} />}
                  </button>
                ))}
                <label className="custom-color" title={t('inspectorColor')}>
                  <input type="color" value={selected.color} onChange={(event) => onPatch(selected.id, { color: event.target.value })} />
                  <span style={{ background: selected.color }} />
                </label>
              </div>
            </div>

            <div className="position-grid">
              <div>
                <span>{t('inspectorX')}</span>
                <strong>{Math.round(selected.x)}</strong>
              </div>
              <div>
                <span>{t('inspectorY')}</span>
                <strong>{Math.round(selected.y)}</strong>
              </div>
              <div>
                <span>{t('inspectorW')}</span>
                <strong>{Math.round(selected.w)}</strong>
              </div>
              <div>
                <span>{t('inspectorH')}</span>
                <strong>{Math.round(selected.h)}</strong>
              </div>
            </div>

            {selected.kind === 'check' && <div className="check-note">{t('inspectorCheckBody')}</div>}
          </div>

          <div className="inspector__footer inspector__footer--actions">
            <button type="button" className="secondary-action" onClick={() => onDuplicate(selected.id)}>
              <Copy size={15} /> {t('inspectorDuplicate')}
            </button>
            <button type="button" className="danger-action" onClick={() => onDelete(selected.id)}>
              <Trash2 size={15} /> {t('inspectorDelete')}
            </button>
          </div>
        </>
      )}
    </aside>
  );
}
