import { useMemo } from 'react';
import { Clock, Flag, MapPinned, Plane, Plus, Star, Map as MapIcon } from 'lucide-react';
import { computeStats } from '@shared/stats.ts';
import { formatDuration } from '@shared/duration.ts';
import { CATEGORIES } from '@shared/categories.ts';
import { useStore } from '../store.ts';
import Panel from './Panel.tsx';
import { CategoryIcon, EmptyState, PlaceRow } from '../components/ui.tsx';
import { formatDate } from '../lib/format.ts';

export default function DashboardPanel() {
  const places = useStore((s) => s.places);
  const trips = useStore((s) => s.trips);
  const settings = useStore((s) => s.settings);
  const openEditor = useStore((s) => s.openEditor);
  const togglePanel = useStore((s) => s.togglePanel);
  const stats = useMemo(() => computeStats(places, trips, 5), [places, trips]);
  const total = Math.max(1, stats.places);

  const tiles = [
    { key: 'countries', label: 'Pays visités', value: stats.countries, icon: <Flag size={16} />, title: stats.countryList.join(', ') },
    { key: 'places', label: 'Lieux enregistrés', value: stats.places, icon: <MapPinned size={16} /> },
    { key: 'fpv', label: 'Spots FPV', value: stats.fpvSpots, icon: <CategoryIcon id="fpv" size={16} />, onClick: () => togglePanel('fpv') },
    { key: 'time', label: 'Temps passé', value: stats.totalHours ? formatDuration(stats.totalHours, settings.durationDisplay) : '—', icon: <Clock size={16} /> },
    { key: 'trips', label: 'Voyages', value: stats.trips, icon: <Plane size={16} />, onClick: () => togglePanel('trips') },
    { key: 'favorites', label: 'Favoris', value: stats.favorites, icon: <Star size={16} />, onClick: () => togglePanel('favorites') },
  ];

  return (
    <Panel title="Vue générale" subtitle="Votre carnet de voyage en un coup d'œil" testId="panel-dashboard">
      <div className="stats" data-testid="stats">
        {tiles.map((t) => (
          <button key={t.key} className={`stat${t.onClick ? ' stat--link' : ''}`} onClick={t.onClick} disabled={!t.onClick} title={t.title} data-testid={`stat-${t.key}`}>
            <span className="stat__label">{t.icon}{t.label}</span>
            <span className="stat__value">{t.value}</span>
          </button>
        ))}
      </div>

      {stats.places > 0 ? (
        <>
          <h3 className="section-title">Répartition par catégorie</h3>
          <div className="breakdown" role="img" aria-label="Répartition des lieux par catégorie">
            <div className="breakdown__bar">
              {CATEGORIES.filter((c) => stats.byCategory[c.id]).map((c) => (
                <span
                  key={c.id}
                  style={{ flexGrow: stats.byCategory[c.id], background: c.color[settings.theme] }}
                  title={`${c.label} : ${stats.byCategory[c.id]} (${Math.round((stats.byCategory[c.id] / total) * 100)} %)`}
                />
              ))}
            </div>
            <ul className="breakdown__legend">
              {CATEGORIES.filter((c) => stats.byCategory[c.id]).map((c) => (
                <li key={c.id}>
                  <span className="breakdown__swatch" style={{ background: c.color[settings.theme] }} />
                  <span>{c.short}</span>
                  <strong>{stats.byCategory[c.id]}</strong>
                </li>
              ))}
            </ul>
          </div>

          <h3 className="section-title">Derniers lieux ajoutés</h3>
          <div className="list" data-testid="recent-places">
            {stats.recent.map((p) => (
              <PlaceRow key={p.id} place={p} meta={[p.country, `ajouté le ${formatDate(p.createdAt, 'short')}`].filter(Boolean).join(' · ')} />
            ))}
          </div>

          {stats.countryList.length > 0 && (
            <>
              <h3 className="section-title">Pays visités</h3>
              <div className="chips">{stats.countryList.map((c) => <span key={c} className="chip">{c}</span>)}</div>
            </>
          )}
        </>
      ) : (
        <EmptyState icon={<MapIcon size={28} />} title="Votre carte est vide">
          <p>Ajoutez votre premier lieu avec le bouton ci-dessous, une recherche, ou un clic droit sur la carte.</p>
          <button className="btn btn--primary" onClick={() => openEditor({ kind: 'place', placeId: null })}><Plus size={16} /> Ajouter un lieu</button>
        </EmptyState>
      )}
    </Panel>
  );
}
