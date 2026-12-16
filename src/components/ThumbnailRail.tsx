import { useEffect, useState } from 'react';
import { FileText, Loader2 } from 'lucide-react';
import type { LoadedDoc, TextElement } from '../types';
import { renderThumbnail } from '../lib/pdf';

export function ThumbnailRail({
  doc,
  currentPage,
  edits,
  t,
  onGoToPage,
}: {
  doc: LoadedDoc;
  currentPage: number;
  edits: TextElement[];
  t: (key: string, vars?: Record<string, string | number>) => string;
  onGoToPage: (page: number) => void;
}) {
  const [thumbs, setThumbs] = useState<(string | null)[]>(() => doc.pages.map(() => null));

  useEffect(() => {
    let cancelled = false;
    setThumbs(doc.pages.map(() => null));
    (async () => {
      for (let index = 0; index < doc.pages.length; index++) {
        try {
          const url = await renderThumbnail(doc, index);
          if (cancelled) return;
          setThumbs((previous) => {
            const next = [...previous];
            next[index] = url;
            return next;
          });
        } catch {
          // A failed thumbnail is non-fatal.
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [doc]);

  return (
    <aside className="thumb-rail">
      <div className="thumb-rail__head">
        <FileText size={14} />
        <span>{t('workspaceAllPages')}</span>
        <span className="thumb-rail__count">{doc.pages.length}</span>
      </div>
      <div className="thumb-list">
        {doc.pages.map((page, index) => {
          const count = edits.filter((item) => item.page === index).length;
          return (
            <button
              type="button"
              key={page.index}
              className={`thumb${index === currentPage ? ' is-active' : ''}`}
              onClick={() => onGoToPage(index)}
              title={t('inspectorPage', { page: index + 1 })}
            >
              <div className="thumb__paper" style={{ aspectRatio: `${page.width} / ${page.height}` }}>
                {thumbs[index] ? <img src={thumbs[index]!} alt="" draggable={false} /> : <Loader2 size={14} className="spin" />}
                {count > 0 && <span className="thumb__badge">{count}</span>}
              </div>
              <span className="thumb__number">{String(index + 1).padStart(2, '0')}</span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
