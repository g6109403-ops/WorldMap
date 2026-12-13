import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Download, Info, Trash2, X } from 'lucide-react';
import { useStore, errMsg } from '../store.ts';
import { mediaUrl } from '../api.ts';
import { formatBytes } from '../lib/format.ts';

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const dismiss = useStore((s) => s.dismissToast);
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast--${t.kind}`} role="status" onClick={() => dismiss(t.id)}>
          {t.kind === 'success' ? <CheckCircle2 size={16} /> : t.kind === 'error' ? <AlertTriangle size={16} /> : <Info size={16} />}
          <span>{t.message}</span>
        </div>
      ))}
    </div>
  );
}

export function ConfirmDialog() {
  const req = useStore((s) => s.confirmRequest);
  useEffect(() => {
    if (!req) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') req.resolve(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [req]);
  if (!req) return null;
  return (
    <div className="overlay overlay--top" onMouseDown={(e) => e.target === e.currentTarget && req.resolve(false)}>
      <div className="modal confirm" role="alertdialog" aria-modal="true" data-testid="confirm-dialog">
        <div className="confirm__body">
          <div className={`confirm__icon${req.danger ? ' is-danger' : ''}`}>{req.danger ? <Trash2 size={20} /> : <Info size={20} />}</div>
          <div>
            <h2>{req.title}</h2>
            <p>{req.message}</p>
          </div>
        </div>
        <footer className="modal__footer">
          <button className="btn btn--ghost" onClick={() => req.resolve(false)}>Annuler</button>
          <button className={`btn ${req.danger ? 'btn--danger' : 'btn--primary'}`} onClick={() => req.resolve(true)} autoFocus data-testid="confirm-ok">
            {req.confirmLabel ?? 'Confirmer'}
          </button>
        </footer>
      </div>
    </div>
  );
}

export function Lightbox() {
  const lb = useStore((s) => s.lightbox);
  const close = useStore((s) => s.closeLightbox);
  const confirm = useStore((s) => s.confirm);
  const deleteMedia = useStore((s) => s.deleteMedia);
  const toast = useStore((s) => s.toast);
  const [index, setIndex] = useState(0);

  useEffect(() => setIndex(lb?.index ?? 0), [lb]);
  const count = lb?.media.length ?? 0;
  const go = (d: number) => setIndex((i) => (i + d + count) % count);

  useEffect(() => {
    if (!lb) return;
    const onKey = (e: KeyboardEvent) => {
      if (useStore.getState().confirmRequest) return;
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!lb || !count) return null;
  const m = lb.media[Math.min(index, count - 1)];
  const remove = async () => {
    const ok = await confirm({ title: 'Supprimer ce média ?', message: `« ${m.originalName} » sera définitivement supprimé.`, confirmLabel: 'Supprimer', danger: true });
    if (!ok) return;
    try {
      await deleteMedia(m);
      const rest = lb.media.filter((x) => x.id !== m.id);
      if (!rest.length) close();
      else useStore.setState({ lightbox: { media: rest, index: Math.min(index, rest.length - 1) } });
      toast('Média supprimé', 'success');
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  return (
    <div className="lightbox" data-testid="lightbox" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <header className="lightbox__bar">
        <span className="lightbox__title">
          {m.originalName} <em>{formatBytes(m.size)}</em>
        </span>
        <span className="lightbox__count">{index + 1} / {count}</span>
        <div className="lightbox__actions">
          <a className="icon-btn" href={mediaUrl(m.filename)} download={m.originalName} title="Télécharger l'original"><Download size={18} /></a>
          <button className="icon-btn" onClick={remove} title="Supprimer"><Trash2 size={18} /></button>
          <button className="icon-btn" onClick={close} title="Fermer (Échap)" aria-label="Fermer"><X size={20} /></button>
        </div>
      </header>
      <div className="lightbox__stage" onMouseDown={(e) => e.target === e.currentTarget && close()}>
        {m.kind === 'video' ? (
          <video key={m.id} src={mediaUrl(m.filename)} controls autoPlay className="lightbox__media" />
        ) : (
          <img key={m.id} src={mediaUrl(m.filename)} alt={m.originalName} className="lightbox__media" data-testid="lightbox-image" />
        )}
      </div>
      {count > 1 && (
        <>
          <button className="lightbox__nav lightbox__nav--prev" onClick={() => go(-1)} aria-label="Précédent"><ChevronLeft size={28} /></button>
          <button className="lightbox__nav lightbox__nav--next" onClick={() => go(1)} aria-label="Suivant"><ChevronRight size={28} /></button>
        </>
      )}
    </div>
  );
}
