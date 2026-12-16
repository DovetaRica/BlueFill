import { useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  FileText,
  FolderOpen,
  HardDriveDownload,
  Languages,
  ShieldCheck,
  Sparkles,
  Type,
  X,
} from 'lucide-react';
import type { Lang, SavedSession } from '../types';
import { Wordmark, Spinner } from './ui';

interface StartScreenProps {
  lang: Lang;
  t: (key: string, vars?: Record<string, string | number>) => string;
  onToggleLang: () => void;
  onPickFile: () => void;
  onSample: (sample: 'workshop' | 'checklist') => void;
  onRestore: () => void;
  onDiscard: () => void;
  draft: SavedSession | null;
  loading: boolean;
  loadingLabel: string;
}

export function StartScreen({
  lang,
  t,
  onToggleLang,
  onPickFile,
  onSample,
  onRestore,
  onDiscard,
  draft,
  loading,
  loadingLabel,
}: StartScreenProps) {
  const [draftHidden, setDraftHidden] = useState(false);
  const showDraft = draft && !draftHidden;

  return (
    <div className="start-screen">
      <div className="start-grain" aria-hidden="true" />
      <header className="start-header">
        <Wordmark t={t} />
        <div className="start-header__right">
          <span className="privacy-pill">
            <ShieldCheck size={14} />
            {t('startLocalBadge')}
          </span>
          <button type="button" className="lang-button" onClick={onToggleLang}>
            <Languages size={15} />
            {t('langToggle')}
          </button>
        </div>
      </header>

      <main className="start-main">
        <section className="hero">
          <div className="hero-copy">
            <div className="eyebrow">
              <span className="eyebrow__line" />
              {t('startEyebrow')}
            </div>
            <h1 className="hero-title">
              {t('startTitleA')}
              <span className="hero-title__accent">
                {t('startTitleAccent')}
                <svg viewBox="0 0 220 12" preserveAspectRatio="none" aria-hidden="true">
                  <path d="M3 9c46-5 115-7 214-4" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
                </svg>
              </span>
              {t('startTitleB')}
            </h1>
            <p className="hero-lead">{t('startLead')}</p>
            <div className="hero-actions">
              <button type="button" className="primary-cta" onClick={onPickFile}>
                <FolderOpen size={19} />
                {t('startOpen')}
                <ArrowRight size={17} className="primary-cta__arrow" />
              </button>
              <button type="button" className="text-cta" onClick={() => onSample('workshop')}>
                {t('startSamples')}
                <ArrowRight size={15} />
              </button>
            </div>
            <p className="drop-note">
              <span>{t('startDrop')}</span>
              <span className="drop-note__dot">·</span>
              {t('startDropOr')} <button type="button" onClick={onPickFile}>{t('startChoose')}</button>
              <br />
              <small>{t('startSupported')}</small>
            </p>

            {showDraft && (
              <div className="draft-card">
                <div className="draft-card__icon">
                  <HardDriveDownload size={19} />
                </div>
                <div className="draft-card__text">
                  <strong>{t('startRestore')}</strong>
                  <span>
                    {draft.name} · {t('startRestoreMeta')}
                  </span>
                </div>
                <button type="button" className="draft-resume" onClick={onRestore}>
                  {t('startRestoreOpen')}
                </button>
                <button
                  type="button"
                  className="draft-close"
                  title={t('startRestoreDiscard')}
                  onClick={() => {
                    setDraftHidden(true);
                    onDiscard();
                  }}
                >
                  <X size={15} />
                </button>
              </div>
            )}
          </div>

          <div className="hero-visual" aria-hidden="true">
            <div className="hero-visual__glow" />
            <div className="paper paper--back" />
            <div className="paper paper--middle" />
            <div className="paper paper--front">
              <img src="./previews/workshop.jpg" alt="" draggable={false} />
              <div className="demo-entry demo-entry--name">
                <span>{lang === 'zh' ? '姓名' : 'Name'}</span>
                <strong>{lang === 'zh' ? '李小明' : 'LI Xiaoming'}</strong>
              </div>
              <div className="demo-entry demo-entry--group">
                <span>{lang === 'zh' ? '组别' : 'Group'}</span>
                <strong>Demo A</strong>
              </div>
              <div className="demo-check">
                <Check size={14} strokeWidth={3} />
              </div>
              <div className="demo-selection">
                <span className="demo-selection__dot" />
                {lang === 'zh' ? '自动吸附到单元格' : 'Snapped to cell'}
              </div>
            </div>
            <div className="saved-badge">
              <CheckCircle2 size={16} />
              {t('startDemoSaved')}
            </div>
            <div className="scan-badge">
              <Sparkles size={15} />
              {lang === 'zh' ? '智能识别 · 表格 / 勾选框 / 横线' : 'Smart detection · cells / boxes / lines'}
            </div>
          </div>
        </section>

        <section className="samples-section">
          <div className="section-heading">
            <h2>{t('startSamples')}</h2>
            <span>{t('pdfBadge')} · 2</span>
          </div>
          <div className="sample-grid">
            <button type="button" className="sample-card" onClick={() => onSample('workshop')}>
              <div className="sample-card__preview">
                <img src="./previews/workshop.jpg" alt="" loading="lazy" />
                <span className="sample-tag">{t('sampleBadge')}</span>
                <span className="sample-open">
                  {t('startOpen')} <ArrowRight size={14} />
                </span>
              </div>
              <div className="sample-card__body">
                <div className="sample-card__icon"><FileText size={19} /></div>
                <div className="sample-card__copy">
                  <strong>{t('sampleWorkshop')}</strong>
                  <span>{t('sampleWorkshopMeta')}</span>
                  <p>{t('sampleWorkshopDesc')}</p>
                  <div className="sample-tags">
                    <span>{t('tagFlat')}</span>
                    <span>{t('tagBilingual')}</span>
                    <span>{t('tagCheckbox')}</span>
                  </div>
                </div>
                <div className="sample-card__side">
                  <span className="sample-pages">1</span>
                  <span className="sample-arrow"><ArrowRight size={13} /></span>
                </div>
              </div>
            </button>
            <button type="button" className="sample-card" onClick={() => onSample('checklist')}>
              <div className="sample-card__preview">
                <img src="./previews/checklist.jpg" alt="" loading="lazy" />
                <span className="sample-tag">{t('sampleBadge')}</span>
                <span className="sample-open">
                  {t('startOpen')} <ArrowRight size={14} />
                </span>
              </div>
              <div className="sample-card__body">
                <div className="sample-card__icon sample-card__icon--warm"><CheckCircle2 size={19} /></div>
                <div className="sample-card__copy">
                  <strong>{t('sampleChecklist')}</strong>
                  <span>{t('sampleChecklistMeta')}</span>
                  <p>{t('sampleChecklistDesc')}</p>
                  <div className="sample-tags">
                    <span>{t('tagTable')}</span>
                    <span>{t('tagYesNo')}</span>
                    <span>{t('tagRemarks')}</span>
                  </div>
                </div>
                <div className="sample-card__side">
                  <span className="sample-pages">1</span>
                  <span className="sample-arrow"><ArrowRight size={13} /></span>
                </div>
              </div>
            </button>
          </div>
        </section>

        <section className="features">
          <div className="feature">
            <div className="feature__icon"><ShieldCheck size={20} /></div>
            <strong>{t('featureLocal')}</strong>
            <p>{t('featureLocalBody')}</p>
          </div>
          <div className="feature">
            <div className="feature__icon"><Type size={20} /></div>
            <strong>{t('featureChinese')}</strong>
            <p>{t('featureChineseBody')}</p>
          </div>
          <div className="feature">
            <div className="feature__icon"><Sparkles size={20} /></div>
            <strong>{t('featureSmart')}</strong>
            <p>{t('featureSmartBody')}</p>
          </div>
        </section>
      </main>

      <footer className="start-footer">
        <span>{t('startFooter')}</span>
        <span className="start-footer__local"><ShieldCheck size={13} /> {t('footerLocal')}</span>
      </footer>

      {loading && (
        <div className="loading-veil">
          <div className="loading-card">
            <Spinner size={26} />
            <strong>{loadingLabel}</strong>
            <span>{t('startSupported')}</span>
          </div>
        </div>
      )}
    </div>
  );
}
