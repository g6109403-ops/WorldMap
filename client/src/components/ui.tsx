import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ImagePlus, Play, X, Star } from 'lucide-react';
import type { CategoryId, Media, Place } from '@shared/types.ts';
import { getCategory } from '@shared/categories.ts';
import { formatDuration } from '@shared/duration.ts';
import { categorySvg } from '../lib/icons.ts';
import { thumbUrl } from '../api.ts';
import { useStore } from '../store.ts';
import { formatDate } from '../lib/format.ts';
import { ACCEPT_MEDIA } from '../lib/media.ts';

export function CategoryIcon({ id, size = 16, strokeWidth = 2 }: { id: CategoryId; size?: number; strokeWidth?: number }) {
  return <span className="cat-icon" dangerouslySetInnerHTML={{ __html: categorySvg(id, size, strokeWidth) }} />;
}

export function useCategoryColor(id: CategoryId) {
  const theme = useStore((s) => s.settings.theme);
  return getCategory(id).color[theme];
}

export function CategoryBadge({ id }: { id: CategoryId }) {
  const color = useCategoryColor(id);
  return (
    <span className="badge" style={{ ['--c' as string]: color }}>
      <span className="badge__dot" />
      <CategoryIcon id={id} size={13} />
      {getCategory(id).label}
    </span>
  );
}

export function CategoryDot({ id, size = 30 }: { id: CategoryId; size?: number }) {
  const color = useCategoryColor(id);
  return (
    <span className={`cat-dot cat-dot--${id}`} style={{ ['--c' as string]: color, width: size, height: size }}>
      <CategoryIcon id={id} size={Math.round(size * 0.5)} strokeWidth={2.2} />
    </span>
  );
}

export function Field({ label, hint, children, className = '' }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={`field ${className}`}>
      <span className="field__label">{label}</span>
      {children}
      {hint && <span className="field__hint">{hint}</span>}
    </label>
  );
}

export function Toggle({ checked, onChange, label, testId }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; testId?: string }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} data-testid={testId} />
      <span className="toggle__track"><span className="toggle__thumb" /></span>
      <span className="toggle__label">{label}</span>
    </label>
  );
}

export function Segmented<T extends string>({ value, options, onChange, testId }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; testId?: string }) {
  return (
    <div className="segmented" role="radiogroup" data-testid={testId}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={value === o.value ? 'is-active' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Modal({ title, onClose, children, footer, width = 520, testId }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: number; testId?: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  // Portail : la modale couvre toute la fenêtre, même ouverte depuis un panneau
  return createPortal(
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ width }} role="dialog" aria-modal="true" data-testid={testId}>
        <header className="modal__header">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer"><X size={18} /></button>
        </header>
        <div className="modal__body">{children}</div>
        {footer && <footer className="modal__footer">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

export function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty__icon">{icon}</div>
      <p className="empty__title">{title}</p>
      {children && <div className="empty__text">{children}</div>}
    </div>
  );
}

export function PlaceRow({ place, meta, onClick }: { place: Place; meta?: ReactNode; onClick?: () => void }) {
  const selectPlace = useStore((s) => s.selectPlace);
  const display = useStore((s) => s.settings.durationDisplay);
  const cover = place.media.find((m) => m.kind === 'photo');
  return (
    <button className="place-row" onClick={onClick ?? (() => selectPlace(place.id, { fly: true }))} data-testid="place-row">
      {cover ? <img className="place-row__thumb" src={thumbUrl(cover)} alt="" loading="lazy" /> : <CategoryDot id={place.category} size={40} />}
      <span className="place-row__body">
        <span className="place-row__name">
          {place.name}
          {place.favorite && <Star size={12} className="star-inline" fill="currentColor" />}
        </span>
        <span className="place-row__meta">
          {meta ?? [[place.region, place.country].filter(Boolean).join(', '), place.visitDate && formatDate(place.visitDate, 'short'), place.durationHours && formatDuration(place.durationHours, display)].filter(Boolean).join(' · ')}
        </span>
      </span>
    </button>
  );
}

export function Gallery({ media, onAdd, testId = 'gallery' }: { media: Media[]; onAdd?: (files: File[]) => void; testId?: string }) {
  const openLightbox = useStore((s) => s.openLightbox);
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className={`gallery gallery--n${Math.min(media.length, 5)}`} data-testid={testId}>
      {media.map((m, i) => (
        <button key={m.id} className="gallery__item" onClick={() => openLightbox(media, i)} title={m.originalName} data-testid="gallery-item">
          {m.kind === 'video' ? (
            <>
              <video src={`/media/${encodeURIComponent(m.filename)}#t=0.5`} preload="metadata" muted />
              <span className="gallery__play"><Play size={18} fill="currentColor" /></span>
            </>
          ) : (
            <img src={thumbUrl(m)} alt={m.originalName} loading="lazy" />
          )}
        </button>
      ))}
      {onAdd && (
        <button className="gallery__add" onClick={() => inputRef.current?.click()} data-testid="gallery-add">
          <ImagePlus size={20} />
          <span>Ajouter</span>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT_MEDIA}
            multiple
            hidden
            data-testid="gallery-input"
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = '';
              if (files.length) onAdd(files);
            }}
          />
        </button>
      )}
    </div>
  );
}

export function useUploader(owner: { placeId?: string; tripId?: string }) {
  const uploadFiles = useStore((s) => s.uploadFiles);
  const toast = useStore((s) => s.toast);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const upload = async (files: File[]) => {
    setProgress({ done: 0, total: files.length });
    const ok = await uploadFiles(owner, files, (done, total) => setProgress({ done, total }));
    setProgress(null);
    if (ok) toast(ok > 1 ? `${ok} fichiers ajoutés` : 'Fichier ajouté', 'success');
  };
  return { upload, progress };
}

export function UploadProgress({ progress }: { progress: { done: number; total: number } | null }) {
  if (!progress) return null;
  return (
    <div className="upload-progress">
      <div className="upload-progress__bar" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
      <span>Envoi {Math.min(progress.done + 1, progress.total)} / {progress.total}…</span>
    </div>
  );
}
