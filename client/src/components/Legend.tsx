import { useMemo } from 'react';
import { Star, X } from 'lucide-react';
import { CATEGORIES } from '@shared/categories.ts';
import { filterPlaces, useStore } from '../store.ts';
import { CategoryIcon } from './ui.tsx';
import { toggleCategory } from './TopBar.tsx';

/** Légende interactive (bas de la carte) + rappel des filtres actifs. */
export default function Legend() {
  const settings = useStore((s) => s.settings);
  const updateSettings = useStore((s) => s.updateSettings);
  const filters = useStore((s) => s.filters);
  const setFilters = useStore((s) => s.setFilters);
  const trips = useStore((s) => s.trips);
  const places = useStore((s) => s.places);
  const trip = trips.find((t) => t.id === filters.tripId);
  const visibleCount = useMemo(() => filterPlaces(places, settings, filters).length, [places, settings, filters]);

  return (
    <div className="legend-wrap">
      {(trip || filters.favoritesOnly) && (
        <div className="active-filters" data-testid="active-filters">
          {trip && (
            <span className="chip" style={{ ['--c' as string]: trip.color }}>
              <span className="chip__dot" /> Voyage : {trip.name}
              <button onClick={() => setFilters({ tripId: null })} aria-label="Retirer le filtre voyage" data-testid="clear-trip-filter"><X size={13} /></button>
            </span>
          )}
          {filters.favoritesOnly && (
            <span className="chip">
              <Star size={12} /> Favoris
              <button onClick={() => setFilters({ favoritesOnly: false })} aria-label="Retirer le filtre favoris"><X size={13} /></button>
            </span>
          )}
        </div>
      )}
      <div className="legend" data-testid="legend">
        {CATEGORIES.map((c) => {
          const on = settings.visibleCategories.includes(c.id);
          return (
            <button
              key={c.id}
              className={`legend__item legend__item--${c.id}${on ? '' : ' is-off'}`}
              style={{ ['--c' as string]: c.color[settings.theme] }}
              onClick={() => updateSettings((s) => ({ visibleCategories: toggleCategory(s.visibleCategories, c.id) }))}
              title={on ? `Masquer : ${c.label}` : `Afficher : ${c.label}`}
              data-testid={`legend-${c.id}`}
            >
              <span className="legend__swatch"><CategoryIcon id={c.id} size={11} strokeWidth={2.4} /></span>
              {c.short}
            </button>
          );
        })}
        <span className="legend__count" data-testid="visible-count">{visibleCount} lieu{visibleCount > 1 ? 'x' : ''}</span>
      </div>
    </div>
  );
}
