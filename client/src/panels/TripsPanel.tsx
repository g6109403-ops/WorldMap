import { useMemo, useState } from 'react';
import { ArrowLeft, CalendarDays, Eye, ListChecks, MapPin, Pencil, Plane, Plus, Search, Trash2 } from 'lucide-react';
import type { Trip, TripFields } from '@shared/types.ts';
import { TRIP_COLORS } from '@shared/categories.ts';
import { formatDuration } from '@shared/duration.ts';
import { useStore, errMsg } from '../store.ts';
import { thumbUrl } from '../api.ts';
import Panel from './Panel.tsx';
import { CategoryDot, EmptyState, Field, Gallery, Modal, PlaceRow, UploadProgress, useUploader } from '../components/ui.tsx';
import { formatRange, normalize, tripDays } from '../lib/format.ts';

export default function TripsPanel() {
  const tripDetailId = useStore((s) => s.tripDetailId);
  const trip = useStore((s) => s.trips.find((t) => t.id === tripDetailId));
  return trip ? <TripDetail trip={trip} /> : <TripList />;
}

function TripList() {
  const trips = useStore((s) => s.trips);
  const places = useStore((s) => s.places);
  const openTrip = useStore((s) => s.openTrip);
  const openEditor = useStore((s) => s.openEditor);
  return (
    <Panel
      title="Mes voyages"
      subtitle={`${trips.length} voyage${trips.length > 1 ? 's' : ''}`}
      testId="panel-trips"
      actions={<button className="btn btn--primary btn--sm" onClick={() => openEditor({ kind: 'trip', tripId: null })} data-testid="new-trip"><Plus size={15} /> Nouveau</button>}
    >
      {trips.length === 0 ? (
        <EmptyState icon={<Plane size={28} />} title="Aucun voyage pour l'instant">
          <p>Un voyage regroupe plusieurs lieux : créez-en un puis associez-y vos étapes.</p>
        </EmptyState>
      ) : (
        <div className="trip-cards">
          {trips.map((t) => {
            const count = places.filter((p) => p.tripId === t.id).length;
            const cover = t.media.find((m) => m.kind === 'photo') ?? places.find((p) => p.tripId === t.id && p.media.some((m) => m.kind === 'photo'))?.media.find((m) => m.kind === 'photo');
            return (
              <button key={t.id} className="trip-card" style={{ ['--c' as string]: t.color }} onClick={() => openTrip(t.id)} data-testid="trip-card">
                <span className="trip-card__cover">{cover ? <img src={thumbUrl(cover)} alt="" loading="lazy" /> : <Plane size={22} />}</span>
                <span className="trip-card__body">
                  <span className="trip-card__name">{t.name}</span>
                  <span className="trip-card__meta"><CalendarDays size={12} /> {formatRange(t.startDate, t.endDate)}</span>
                  <span className="trip-card__meta"><MapPin size={12} /> {count} lieu{count > 1 ? 'x' : ''}{t.destinations ? ` · ${t.destinations}` : ''}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </Panel>
  );
}

function TripDetail({ trip }: { trip: Trip }) {
  const allPlaces = useStore((s) => s.places);
  const display = useStore((s) => s.settings.durationDisplay);
  const filters = useStore((s) => s.filters);
  const { openTrip, openEditor, showTripOnMap, setFilters, deleteTrip, confirm, toast } = useStore.getState();
  const [managing, setManaging] = useState(false);
  const { upload, progress } = useUploader({ tripId: trip.id });
  const places = useMemo(
    () =>
      allPlaces
        .filter((p) => p.tripId === trip.id)
        .sort((a, b) => (a.visitDate ?? '9999').localeCompare(b.visitDate ?? '9999') || a.createdAt.localeCompare(b.createdAt)),
    [allPlaces, trip.id],
  );
  const hours = places.reduce((n, p) => n + (p.durationHours ?? 0), 0);
  const days = tripDays(trip.startDate, trip.endDate);
  const onMap = filters.tripId === trip.id;

  const remove = async () => {
    const ok = await confirm({
      title: 'Supprimer ce voyage ?',
      message: `« ${trip.name} » sera supprimé. Ses ${places.length} lieu(x) resteront sur la carte, sans voyage associé.`,
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteTrip(trip.id);
      toast('Voyage supprimé', 'success');
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  return (
    <Panel
      title={trip.name}
      subtitle={formatRange(trip.startDate, trip.endDate)}
      testId="trip-detail"
      onBack={<button className="icon-btn" onClick={() => openTrip(null)} aria-label="Retour aux voyages" data-testid="trip-back"><ArrowLeft size={18} /></button>}
      actions={<button className="icon-btn" onClick={() => openEditor({ kind: 'trip', tripId: trip.id })} title="Modifier" data-testid="trip-edit"><Pencil size={16} /></button>}
    >
      <div className="trip-hero" style={{ ['--c' as string]: trip.color }}>
        <div className="trip-hero__stats">
          <span><strong>{places.length}</strong> lieu{places.length > 1 ? 'x' : ''}</span>
          {days && <span><strong>{days}</strong> jour{days > 1 ? 's' : ''}</span>}
          {hours > 0 && <span><strong>{formatDuration(hours, display)}</strong> sur place</span>}
        </div>
        {trip.destinations && <p className="trip-hero__dest"><MapPin size={13} /> {trip.destinations}</p>}
      </div>

      <div className="btn-row">
        {onMap ? (
          <button className="btn btn--ghost btn--sm" onClick={() => setFilters({ tripId: null })} data-testid="trip-hide-map">Afficher tous les lieux</button>
        ) : (
          <button className="btn btn--primary btn--sm" onClick={() => showTripOnMap(trip.id)} disabled={!places.length} data-testid="trip-show-map"><Eye size={15} /> Voir sur la carte</button>
        )}
        <button className="btn btn--ghost btn--sm" onClick={() => setManaging(true)} data-testid="trip-manage-places"><ListChecks size={15} /> Gérer les lieux</button>
        <button className="btn btn--ghost btn--sm" onClick={() => openEditor({ kind: 'place', placeId: null, preset: { tripId: trip.id } })}><Plus size={15} /> Nouveau lieu</button>
      </div>

      {trip.description && <p className="prose">{trip.description}</p>}

      <h3 className="section-title">Photos principales</h3>
      <Gallery media={trip.media} onAdd={upload} testId="trip-gallery" />
      <UploadProgress progress={progress} />

      <h3 className="section-title">Lieux visités ({places.length})</h3>
      {places.length ? (
        <ol className="timeline" data-testid="trip-places">
          {places.map((p) => (
            <li key={p.id} style={{ ['--c' as string]: trip.color }}><PlaceRow place={p} /></li>
          ))}
        </ol>
      ) : (
        <p className="muted">Aucun lieu associé. Utilisez « Gérer les lieux » ou choisissez ce voyage dans la fiche d'un lieu.</p>
      )}

      <button className="btn btn--danger-ghost btn--sm btn--block mt" onClick={remove} data-testid="trip-delete"><Trash2 size={15} /> Supprimer le voyage</button>

      {managing && <TripPlacesModal trip={trip} onClose={() => setManaging(false)} />}
    </Panel>
  );
}

function TripPlacesModal({ trip, onClose }: { trip: Trip; onClose: () => void }) {
  const places = useStore((s) => s.places);
  const trips = useStore((s) => s.trips);
  const { setTripPlaces, toast } = useStore.getState();
  const [selected, setSelected] = useState(() => new Set(places.filter((p) => p.tripId === trip.id).map((p) => p.id)));
  const [q, setQ] = useState('');
  const [saving, setSaving] = useState(false);
  const list = useMemo(() => {
    const n = normalize(q);
    return places
      .filter((p) => !n || normalize(`${p.name} ${p.country} ${p.region}`).includes(n))
      .sort((a, b) => Number(selected.has(b.id)) - Number(selected.has(a.id)) || a.name.localeCompare(b.name, 'fr'));
  }, [places, q]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    setSaving(true);
    try {
      await setTripPlaces(trip.id, [...selected]);
      toast(`${selected.size} lieu(x) associé(s) au voyage`, 'success');
      onClose();
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={`Lieux du voyage « ${trip.name} »`}
      onClose={onClose}
      testId="trip-places-modal"
      footer={
        <>
          <span className="muted grow">{selected.size} sélectionné(s)</span>
          <button className="btn btn--ghost" onClick={onClose}>Annuler</button>
          <button className="btn btn--primary" onClick={save} disabled={saving} data-testid="trip-places-save">Enregistrer</button>
        </>
      }
    >
      <div className="loc-search mb">
        <Search size={15} className="loc-search__icon" />
        <input className="input" placeholder="Filtrer les lieux…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
      </div>
      <div className="check-list">
        {list.length === 0 && <p className="muted">Aucun lieu enregistré.</p>}
        {list.map((p) => {
          const other = p.tripId && p.tripId !== trip.id ? trips.find((t) => t.id === p.tripId) : null;
          return (
            <label key={p.id} className="check-item" data-testid="trip-place-option">
              <input
                type="checkbox"
                checked={selected.has(p.id)}
                onChange={(e) => {
                  const next = new Set(selected);
                  if (e.target.checked) next.add(p.id);
                  else next.delete(p.id);
                  setSelected(next);
                }}
              />
              <CategoryDot id={p.category} size={26} />
              <span className="check-item__body">
                <span>{p.name}</span>
                <small>{[p.region, p.country].filter(Boolean).join(', ')}{other ? ` · actuellement dans « ${other.name} »` : ''}</small>
              </span>
            </label>
          );
        })}
      </div>
    </Modal>
  );
}

export function TripForm() {
  const editor = useStore((s) => s.editor);
  const tripId = editor?.kind === 'trip' ? editor.tripId : null;
  const trip = useStore((s) => s.trips.find((t) => t.id === tripId));
  const tripsCount = useStore((s) => s.trips.length);
  const { closeEditor, saveTrip, openTrip, toast } = useStore.getState();
  const [f, setF] = useState<TripFields>(() =>
    trip
      ? { name: trip.name, destinations: trip.destinations, startDate: trip.startDate, endDate: trip.endDate, description: trip.description, color: trip.color }
      : { name: '', destinations: '', startDate: null, endDate: null, description: '', color: TRIP_COLORS[tripsCount % TRIP_COLORS.length] },
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof TripFields>(k: K, v: TripFields[K]) => setF((p) => ({ ...p, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.name.trim()) return setError('Donnez un nom à ce voyage');
    if (f.startDate && f.endDate && f.startDate > f.endDate) return setError('La date de fin doit suivre la date de début');
    setSaving(true);
    try {
      const saved = await saveTrip(tripId, { ...f, name: f.name.trim() });
      toast(tripId ? 'Voyage mis à jour' : 'Voyage créé', 'success');
      closeEditor();
      openTrip(saved.id);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={tripId ? 'Modifier le voyage' : 'Nouveau voyage'}
      onClose={closeEditor}
      testId="trip-form"
      footer={
        <>
          <button className="btn btn--ghost" onClick={closeEditor}>Annuler</button>
          <button className="btn btn--primary" type="submit" form="trip-form" disabled={saving} data-testid="save-trip">{tripId ? 'Enregistrer' : 'Créer le voyage'}</button>
        </>
      }
    >
      <form id="trip-form" className="form" onSubmit={submit} noValidate>
        <Field label="Nom du voyage *">
          <input className="input" value={f.name} onChange={(e) => set('name', e.target.value)} autoFocus placeholder="Ex. Road trip au Japon" data-testid="trip-name" maxLength={200} />
        </Field>
        <Field label="Pays ou destinations">
          <input className="input" value={f.destinations} onChange={(e) => set('destinations', e.target.value)} placeholder="Japon, Corée du Sud" data-testid="trip-destinations" />
        </Field>
        <div className="grid-2">
          <Field label="Date de début">
            <input className="input" type="date" value={f.startDate ?? ''} onChange={(e) => set('startDate', e.target.value || null)} data-testid="trip-start" />
          </Field>
          <Field label="Date de fin">
            <input className="input" type="date" value={f.endDate ?? ''} min={f.startDate ?? undefined} onChange={(e) => set('endDate', e.target.value || null)} data-testid="trip-end" />
          </Field>
        </div>
        <div className="field">
          <span className="field__label">Couleur de l'itinéraire</span>
          <div className="swatches">
            {TRIP_COLORS.map((c) => (
              <button type="button" key={c} className={`swatch${f.color === c ? ' is-active' : ''}`} style={{ background: c }} onClick={() => set('color', c)} aria-label={c} />
            ))}
          </div>
        </div>
        <Field label="Description">
          <textarea className="input" rows={4} value={f.description} onChange={(e) => set('description', e.target.value)} data-testid="trip-description" />
        </Field>
        {error && <p className="error">{error}</p>}
        {!tripId && <p className="form__tip">Vous pourrez ajouter des photos et associer des lieux une fois le voyage créé.</p>}
      </form>
    </Modal>
  );
}
