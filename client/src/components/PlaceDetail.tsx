import { useState } from 'react';
import { Calendar, Clock, Copy, ExternalLink, MapPin, Pencil, Plane, Star, Trash2, X, Gauge, AlertTriangle, Tag, Navigation } from 'lucide-react';
import { FPV_DIFFICULTY_LABELS } from '@shared/categories.ts';
import { formatDuration } from '@shared/duration.ts';
import { useStore, errMsg } from '../store.ts';
import { formatCoord, formatDate } from '../lib/format.ts';
import { CategoryBadge, Gallery, UploadProgress, useUploader } from './ui.tsx';

export default function PlaceDetail() {
  const id = useStore((s) => s.selectedPlaceId);
  const place = useStore((s) => s.places.find((p) => p.id === id));
  const trip = useStore((s) => s.trips.find((t) => t.id === place?.tripId));
  const display = useStore((s) => s.settings.durationDisplay);
  const selectPlace = useStore((s) => s.selectPlace);
  const openEditor = useStore((s) => s.openEditor);
  const toggleFavorite = useStore((s) => s.toggleFavorite);
  const deletePlace = useStore((s) => s.deletePlace);
  const confirm = useStore((s) => s.confirm);
  const toast = useStore((s) => s.toast);
  const openTrip = useStore((s) => s.openTrip);
  const showTripOnMap = useStore((s) => s.showTripOnMap);
  const command = useStore((s) => s.command);
  const { upload, progress } = useUploader({ placeId: id ?? undefined });
  const [gpsMenu, setGpsMenu] = useState(false);

  if (!place) return null;
  const coords = `${place.lat.toFixed(6)}, ${place.lng.toFixed(6)}`;
  const isFpv = place.category === 'fpv';

  const remove = async () => {
    const ok = await confirm({
      title: 'Supprimer ce lieu ?',
      message: `« ${place.name} » et ses ${place.media.length} média(s) seront définitivement supprimés.`,
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (!ok) return;
    try {
      await deletePlace(place.id);
      toast('Lieu supprimé', 'success');
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(coords);
      toast('Coordonnées copiées', 'success');
    } catch {
      toast(coords);
    }
    setGpsMenu(false);
  };

  return (
    <aside className="drawer" data-testid="place-detail" key={place.id}>
      <header className="drawer__header">
        <CategoryBadge id={place.category} />
        <div className="drawer__header-actions">
          <button
            className={`icon-btn${place.favorite ? ' is-fav' : ''}`}
            onClick={() => toggleFavorite(place.id)}
            title={place.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
            aria-pressed={place.favorite}
            data-testid="detail-favorite"
          >
            <Star size={18} fill={place.favorite ? 'currentColor' : 'none'} />
          </button>
          <button className="icon-btn" onClick={() => selectPlace(null)} aria-label="Fermer" data-testid="detail-close"><X size={18} /></button>
        </div>
      </header>

      <div className="drawer__scroll">
        <h1 className="detail__title" data-testid="detail-name">{place.name}</h1>
        {(place.region || place.country) && (
          <p className="detail__subtitle"><MapPin size={14} /> {[place.region, place.country].filter(Boolean).join(', ')}</p>
        )}

        <section className="detail__section">
          <Gallery media={place.media} onAdd={upload} testId="detail-gallery" />
          <UploadProgress progress={progress} />
        </section>

        <section className="detail__facts">
          <div className="fact">
            <Calendar size={15} />
            <span className="fact__label">Date de visite</span>
            <span className="fact__value" data-testid="detail-date">{formatDate(place.visitDate)}</span>
          </div>
          <div className="fact">
            <Clock size={15} />
            <span className="fact__label">Temps passé</span>
            <span className="fact__value" data-testid="detail-duration">{formatDuration(place.durationHours, display)}</span>
          </div>
          <div className="fact fact--gps">
            <Navigation size={15} />
            <span className="fact__label">Coordonnées GPS</span>
            <span className="fact__value">
              <button className="link" onClick={() => command({ type: 'fly', lat: place.lat, lng: place.lng, zoom: 14 })} title="Centrer la carte" data-testid="detail-coords">
                {formatCoord(place.lat, place.lng)}
              </button>
            </span>
            <div className="fact__menu">
              <button className="btn btn--ghost btn--sm" onClick={() => setGpsMenu((v) => !v)} data-testid="open-gps">
                <ExternalLink size={14} /> Ouvrir
              </button>
              {gpsMenu && (
                <div className="popover popover--small" onMouseLeave={() => setGpsMenu(false)}>
                  <a className="popover__item" href={`https://www.openstreetmap.org/?mlat=${place.lat}&mlon=${place.lng}#map=16/${place.lat}/${place.lng}`} target="_blank" rel="noreferrer">OpenStreetMap</a>
                  <a className="popover__item" href={`https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`} target="_blank" rel="noreferrer">Google Maps</a>
                  <a className="popover__item" href={`https://earth.google.com/web/search/${place.lat},${place.lng}`} target="_blank" rel="noreferrer">Google Earth (3D)</a>
                  <a className="popover__item" href={`geo:${place.lat},${place.lng}`}>Application GPS (geo:)</a>
                  <button className="popover__item" onClick={copy}><Copy size={13} /> Copier « {coords} »</button>
                </div>
              )}
            </div>
          </div>
          {trip && (
            <div className="fact">
              <Plane size={15} />
              <span className="fact__label">Voyage</span>
              <span className="fact__value">
                <button className="link" onClick={() => { openTrip(trip.id); showTripOnMap(trip.id); }}>{trip.name}</button>
              </span>
            </div>
          )}
        </section>

        {isFpv && (
          <section className="detail__section fpv-card" data-testid="detail-fpv">
            <h3 className="section-title">Spot FPV</h3>
            <div className="fpv-card__grid">
              <div>
                <span className="fact__label"><Gauge size={13} /> Difficulté</span>
                <span className="difficulty" title={FPV_DIFFICULTY_LABELS[place.fpvDifficulty ?? 0]}>
                  {[1, 2, 3, 4, 5].map((n) => <span key={n} className={n <= (place.fpvDifficulty ?? 0) ? 'on' : ''} />)}
                  <em data-testid="detail-fpv-difficulty">{place.fpvDifficulty ? FPV_DIFFICULTY_LABELS[place.fpvDifficulty] : 'Non évaluée'}</em>
                </span>
              </div>
              <div>
                <span className="fact__label"><Tag size={13} /> Type de spot</span>
                <span className="fact__value" data-testid="detail-fpv-type">{place.fpvSpotType ?? '—'}</span>
              </div>
              <div>
                <span className="fact__label"><Calendar size={13} /> Dernier vol</span>
                <span className="fact__value">{formatDate(place.fpvLastFlight)}</span>
              </div>
            </div>
            {(place.fpvRisks.length > 0 || place.fpvRiskNotes) && (
              <div className="fpv-card__risks">
                <span className="fact__label"><AlertTriangle size={13} /> Risques et obstacles</span>
                <div className="chips">
                  {place.fpvRisks.map((r) => <span key={r} className="chip chip--warn">{r}</span>)}
                </div>
                {place.fpvRiskNotes && <p className="prose">{place.fpvRiskNotes}</p>}
              </div>
            )}
          </section>
        )}

        {place.description && (
          <section className="detail__section">
            <h3 className="section-title">Description</h3>
            <p className="prose" data-testid="detail-description">{place.description}</p>
          </section>
        )}
        {place.notes && (
          <section className="detail__section">
            <h3 className="section-title">Notes personnelles</h3>
            <p className="prose prose--note">{place.notes}</p>
          </section>
        )}
      </div>

      <footer className="drawer__footer">
        <button className="btn btn--danger-ghost" onClick={remove} data-testid="detail-delete"><Trash2 size={16} /> Supprimer</button>
        <button className="btn btn--primary" onClick={() => openEditor({ kind: 'place', placeId: place.id })} data-testid="detail-edit"><Pencil size={16} /> Modifier</button>
      </footer>
    </aside>
  );
}
