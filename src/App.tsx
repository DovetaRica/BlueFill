import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import type { Lang, LoadedDoc, ProjectFile, SavedSession, TextElement } from './types';
import { translate } from './i18n';
import { base64ToBytes, buildFilledPdf, bytesToBase64, destroyPdf, downloadBytes, downloadText, loadPdf, PdfOpenError, safePdfName, SaveError } from './lib/pdf';
import { clearDraft, loadDraft, saveDraft } from './lib/storage';
import { loadAppFont, type AppFont } from './lib/font';
import { StartScreen } from './components/StartScreen';
import { Workspace } from './components/Workspace';
import { Modal, Spinner } from './components/ui';

type ToastTone = 'default' | 'success' | 'danger';
type ToastState = { id: number; message: string; tone: ToastTone } | null;

function readLang(): Lang {
  try {
    const stored = localStorage.getItem('bluefill.lang');
    if (stored === 'en' || stored === 'zh') return stored;
  } catch {
    // ignore
  }
  return 'zh';
}

function isProjectFile(file: File) {
  return file.name.toLowerCase().endsWith('.json') || file.type === 'application/json';
}

function parseProject(text: string): ProjectFile {
  const data = JSON.parse(text);
  if (!data || data.kind !== 'bluefill-project' || typeof data.pdfBase64 !== 'string' || !Array.isArray(data.edits)) {
    throw new Error('Invalid project');
  }
  return data as ProjectFile;
}

export default function App() {
  const [lang, setLang] = useState<Lang>(readLang);
  const [screen, setScreen] = useState<'start' | 'workspace'>('start');
  const [doc, setDoc] = useState<LoadedDoc | null>(null);
  const [edits, setEdits] = useState<TextElement[]>([]);
  const [font, setFont] = useState<AppFont | null>(null);
  const [draft, setDraft] = useState<SavedSession | null>(null);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingLabel, setLoadingLabel] = useState('');
  const [saving, setSaving] = useState(false);
  const [toastState, setToastState] = useState<ToastState>(null);
  const [errorState, setErrorState] = useState<{ title: string; body: string } | null>(null);
  const [passwordRequest, setPasswordRequest] = useState<{ bytes: Uint8Array; name: string; initialEdits: TextElement[] } | null>(null);
  const [passwordValue, setPasswordValue] = useState('');
  const [passwordError, setPasswordError] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const dragDepth = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimer = useRef<number | null>(null);
  const docRef = useRef<LoadedDoc | null>(null);
  const editsRef = useRef<TextElement[]>([]);
  const draftTimer = useRef<number | null>(null);

  const t = useMemo(() => (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars), [lang]);

  useEffect(() => {
    docRef.current = doc;
  }, [doc]);
  useEffect(() => {
    editsRef.current = edits;
  }, [edits]);

  useEffect(() => {
    try {
      localStorage.setItem('bluefill.lang', lang);
    } catch {
      // ignore
    }
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  }, [lang]);

  useEffect(() => {
    if (doc) {
      document.title = `${doc.name} · BlueFill`;
    } else {
      document.title = lang === 'zh' ? '蓝填 BlueFill · PDF 表单填写器' : 'BlueFill · PDF form filler';
    }
  }, [doc, lang]);

  useEffect(() => {
    let cancelled = false;
    loadDraft()
      .then((session) => {
        if (!cancelled) setDraft(session);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setDraftLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadAppFont()
      .then((loaded) => {
        if (!cancelled) setFont(loaded);
      })
      .catch((error) => console.warn('Font preload failed', error));
    return () => {
      cancelled = true;
    };
  }, []);

  const toast = useCallback((message: string, tone: ToastTone = 'default') => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToastState({ id: Date.now(), message, tone });
    toastTimer.current = window.setTimeout(() => setToastState(null), 3600);
  }, []);

  const openFilePicker = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const toggleLang = useCallback(() => {
    setLang((current) => (current === 'zh' ? 'en' : 'zh'));
  }, []);

  const persistDraft = useCallback((loadedDoc: LoadedDoc, nextEdits: TextElement[]) => {
    if (!loadedDoc) return;
    if (draftTimer.current) window.clearTimeout(draftTimer.current);
    draftTimer.current = window.setTimeout(() => {
      saveDraft({ name: loadedDoc.name, bytes: loadedDoc.bytes, edits: nextEdits })
        .then((session) => {
          setDraft(session);
        })
        .catch((error) => console.warn('Autosave failed', error));
    }, 700);
  }, []);

  useEffect(() => {
    if (!doc || loading) return;
    persistDraft(doc, edits);
    return () => {
      if (draftTimer.current) window.clearTimeout(draftTimer.current);
    };
  }, [doc, edits, loading, persistDraft]);

  const applyLoaded = useCallback(async (loaded: LoadedDoc, initialEdits: TextElement[], previous: LoadedDoc | null) => {
    if (previous) await destroyPdf(previous);
    docRef.current = loaded;
    editsRef.current = initialEdits;
    setDoc(loaded);
    setEdits(initialEdits);
    setScreen('workspace');
    setDraft({ name: loaded.name, bytes: loaded.bytes, edits: initialEdits, updatedAt: Date.now() });
  }, []);

  const openPdfBytes = useCallback(async (bytes: Uint8Array, name: string, initialEdits: TextElement[] = [], password?: string) => {
    setLoading(true);
    setLoadingLabel(t('loadingPdf'));
    const previous = docRef.current;
    try {
      const loaded = await loadPdf(bytes, name, password);
      await applyLoaded(loaded, initialEdits, previous);
      toast(t('toastOpened', { name }), 'success');
      if (loaded.pages.some((page) => page.rotation % 360 !== 0)) {
        window.setTimeout(() => toast(t('toastRotatedPages'), 'danger'), 900);
      }
    } catch (error) {
      if (error instanceof PdfOpenError && error.code === 'password') {
        setPasswordError(!!password);
        setPasswordValue('');
        setPasswordRequest({ bytes, name, initialEdits });
      } else {
        setErrorState({ title: t('errorTitle'), body: t('errorOpenBody') });
      }
    } finally {
      setLoading(false);
    }
  }, [applyLoaded, t, toast]);

  const openProject = useCallback(async (project: ProjectFile) => {
    setLoading(true);
    setLoadingLabel(t('loadingPdf'));
    try {
      const bytes = base64ToBytes(project.pdfBase64);
      const loaded = await loadPdf(bytes, project.name || t('untitled'));
      await applyLoaded(loaded, project.edits || [], docRef.current);
      toast(t('toastProjectImported'), 'success');
      if (loaded.pages.some((page) => page.rotation % 360 !== 0)) {
        window.setTimeout(() => toast(t('toastRotatedPages'), 'danger'), 900);
      }
    } catch {
      setErrorState({ title: t('errorTitle'), body: t('toastProjectFailed') });
    } finally {
      setLoading(false);
    }
  }, [applyLoaded, t, toast]);

  const openProjectText = useCallback(async (text: string) => {
    try {
      const project = parseProject(text);
      await openProject(project);
    } catch {
      toast(t('toastProjectFailed'), 'danger');
    }
  }, [openProject, t, toast]);

  const handleFile = useCallback(async (file: File) => {
    if (isProjectFile(file)) {
      try {
        const text = await file.text();
        await openProjectText(text);
      } catch {
        toast(t('toastOpenFailed'), 'danger');
      }
      return;
    }
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      toast(t('toastPickPdf'), 'danger');
      return;
    }
    try {
      const buffer = await file.arrayBuffer();
      await openPdfBytes(new Uint8Array(buffer), file.name);
    } catch {
      toast(t('toastOpenFailed'), 'danger');
    }
  }, [openPdfBytes, openProjectText, t, toast]);

  const openSample = useCallback(async (sample: 'workshop' | 'checklist') => {
    setLoading(true);
    setLoadingLabel(t('loadingPdf'));
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}samples/${sample}.pdf`);
      if (!response.ok) throw new Error('Sample not found');
      const buffer = await response.arrayBuffer();
      const name = sample === 'workshop' ? 'workshop.pdf' : 'checklist.pdf';
      await openPdfBytes(new Uint8Array(buffer), name);
    } catch {
      setLoading(false);
      toast(t('toastOpenFailed'), 'danger');
    }
  }, [openPdfBytes, t, toast]);

  const restoreDraft = useCallback(async () => {
    if (!draft) return;
    const bytes = draft.bytes instanceof Uint8Array ? draft.bytes : new Uint8Array(draft.bytes as ArrayBuffer);
    await openPdfBytes(bytes, draft.name, draft.edits || []);
    toast(t('toastRestored'), 'success');
  }, [draft, openPdfBytes, t, toast]);

  const discardDraft = useCallback(async () => {
    setDraft(null);
    await clearDraft();
    toast(t('toastCleared'));
  }, [t, toast]);

  const savePdf = useCallback(async (currentEdits?: TextElement[]) => {
    if (!doc || saving) return;
    const pendingEdits = currentEdits ?? editsRef.current;
    if (!pendingEdits.length) {
      toast(t('toastNoEdits'));
      return;
    }
    setSaving(true);
    try {
      const readyFont = font || (await loadAppFont());
      if (!font) setFont(readyFont);
      const bytes = await buildFilledPdf(doc, pendingEdits, readyFont, { fileName: doc.name });
      downloadBytes(bytes, safePdfName(doc.name));
      toast(t('toastSaved'), 'success');
      await saveDraft({ name: doc.name, bytes: doc.bytes, edits: pendingEdits }).then(setDraft).catch(() => undefined);
    } catch (error) {
      console.error(error);
      if (error instanceof SaveError && error.code === 'rotation') {
        toast(lang === 'zh' ? '暂不支持旋转页面，请在原 PDF 中取消旋转后重试' : 'Rotated pages are not supported yet', 'danger');
      } else {
        toast(t('toastSaveFailed'), 'danger');
      }
    } finally {
      setSaving(false);
    }
  }, [doc, font, lang, saving, t, toast]);

  const exportProject = useCallback((currentEdits?: TextElement[]) => {
    if (!doc) return;
    const project: ProjectFile = {
      kind: 'bluefill-project',
      version: 1,
      name: doc.name,
      pdfBase64: bytesToBase64(doc.bytes),
      edits: currentEdits ?? editsRef.current,
      savedAt: Date.now(),
    };
    const base = doc.name.replace(/\.pdf$/i, '') || 'bluefill-project';
    downloadText(JSON.stringify(project), `${base}.bluefill.json`);
    toast(t('toastProjectExported'), 'success');
  }, [doc, t, toast]);

  const closeDocument = useCallback(async () => {
    const current = docRef.current;
    const currentEdits = editsRef.current.map((item) => ({ ...item }));
    if (current) {
      try {
        await saveDraft({ name: current.name, bytes: current.bytes, edits: currentEdits });
      } catch {
        // ignore
      }
      await destroyPdf(current);
    }
    if (draftTimer.current) window.clearTimeout(draftTimer.current);
    docRef.current = null;
    editsRef.current = [];
    setDoc(null);
    setEdits([]);
    setScreen('start');
    setDraft((previous) => current ? { name: current.name, bytes: current.bytes, edits: currentEdits, updatedAt: Date.now() } : previous);
  }, []);

  useEffect(() => {
    const onDragEnter = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      dragDepth.current += 1;
      setDragActive(true);
    };
    const onDragOver = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    };
    const onDragLeave = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes('Files')) return;
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setDragActive(false);
    };
    const onDrop = (event: DragEvent) => {
      event.preventDefault();
      dragDepth.current = 0;
      setDragActive(false);
      const file = event.dataTransfer?.files?.[0];
      if (file) void handleFile(file);
    };
    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [handleFile]);

  const onInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void handleFile(file);
  };

  const submitPassword = useCallback(() => {
    const request = passwordRequest;
    if (!request) return;
    setPasswordRequest(null);
    setPasswordError(false);
    void openPdfBytes(request.bytes, request.name, request.initialEdits, passwordValue);
  }, [openPdfBytes, passwordRequest, passwordValue]);

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.json,application/pdf,application/json"
        className="file-input"
        onChange={onInputChange}
      />
      {screen === 'start' || !doc ? (
        <StartScreen
          lang={lang}
          t={t}
          onToggleLang={toggleLang}
          onPickFile={openFilePicker}
          onSample={openSample}
          onRestore={restoreDraft}
          onDiscard={discardDraft}
          draft={draftLoaded ? draft : null}
          loading={loading}
          loadingLabel={loadingLabel || t('loadingPdf')}
        />
      ) : (
        <Workspace
          doc={doc}
          edits={edits}
          setEdits={setEdits}
          font={font}
          lang={lang}
          t={t}
          onToggleLang={toggleLang}
          onOpen={openFilePicker}
          onSave={savePdf}
          saving={saving}
          onClose={closeDocument}
          onExportProject={exportProject}
          onImportProject={openFilePicker}
          toast={toast}
        />
      )}

      {loading && screen === 'workspace' && (
        <div className="app-loading">
          <div className="app-loading__card">
            <Spinner size={24} />
            <span>{loadingLabel || t('loadingPdf')}</span>
          </div>
        </div>
      )}

      {dragActive && (
        <div className="drop-veil">
          <div className="drop-card">
            <div className="drop-card__icon"><FilePlus2Icon /></div>
            <strong>{t('dropActive')}</strong>
            <span>{t('startSupported')}</span>
          </div>
        </div>
      )}

      {toastState && (
        <div className={`toast toast--${toastState.tone}`} key={toastState.id}>
          {toastState.tone === 'success' ? <CheckCircle2 size={17} /> : toastState.tone === 'danger' ? <AlertTriangle size={17} /> : <Info size={17} />}
          <span>{toastState.message}</span>
        </div>
      )}

      <Modal
        open={!!errorState}
        title={errorState?.title || t('errorTitle')}
        onClose={() => setErrorState(null)}
        footer={<button type="button" className="primary-small" onClick={() => setErrorState(null)}>{t('confirm')}</button>}
      >
        <p className="modal-copy">{errorState?.body}</p>
      </Modal>

      <Modal
        open={!!passwordRequest}
        title={t('passwordTitle')}
        onClose={() => { setPasswordRequest(null); setPasswordError(false); setPasswordValue(''); }}
        footer={
          <>
            <button type="button" className="secondary-small" onClick={() => { setPasswordRequest(null); setPasswordError(false); setPasswordValue(''); }}>
              {t('cancel')}
            </button>
            <button type="button" className="primary-small" onClick={submitPassword}>
              {t('passwordOpen')}
            </button>
          </>
        }
      >
        <p className="modal-copy">{t('passwordBody')}</p>
        <input
          className="text-input password-input"
          type="password"
          autoFocus
          value={passwordValue}
          placeholder={t('passwordPlaceholder')}
          onChange={(event) => setPasswordValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') submitPassword();
          }}
        />
        {passwordError && <div className="password-error">{t('passwordWrong')}</div>}
      </Modal>
    </>
  );
}

function FilePlus2Icon() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
      <path d="M14 2v6h6M12 18v-6M9 15h6" />
    </svg>
  );
}
