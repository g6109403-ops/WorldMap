import { useEffect, useRef, useState } from 'react';
import { Globe2, Plus, SlidersHorizontal, Check, Star, X } from 'lucide-react';
import { CATEGORIES } from '@shared/categories.ts';
import type { CategoryId } from '@shared/types.ts';
import { useStore } from '../store.ts';
import SearchBox from './SearchBox.tsx';
import { CategoryIcon, Toggle } from './ui.tsx';

export default function TopBar() {
  const openEditor = useStore((s) => s.openEditor);
  const command = useStore((s) => s.command);
  return (
    <div className="topbar">
      <SearchBox />
      <FilterMenu />
      <button className="btn btn--glass" onClick={() => command({ type: 'world' })} title="Revenir à la vue globale du monde" data-testid="world-view">
        <Globe2 size={17} />
        <span className="hide-sm">Vue globale</span>
      </button>
      <button className="btn btn--primary" onClick={() => openEditor({ kind: 'place', placeId: null })} data-testid="add-place">
        <Plus size={17} />
        <span className="hide-sm">Ajouter un lieu</span>
      </button>
    </div>
  );
}

export function toggleCategory(visible: CategoryId[], id: CategoryId): CategoryId[] {
  return visible.includes(id) ? visible.filter((c) => c !== id) : [...visible, id];
}

function FilterMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const settings = useStore((s) => s.settings);
  const updateSettings = useStore((s) => s.updateSettings);
  const filters = useStore((s) => s.filters);
  const setFilters = useStore((s) => s.setFilters);
  const trips = useStore((s) => s.trips);
  const places = useStore((s) => s.places);
  const showTripOnMap = useStore((s) => s.showTripOnMap);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const hidden = CATEGORIES.length - settings.visibleCategories.length;
  const active = hidden + (filters.tripId ? 1 : 0) + (filters.favoritesOnly ? 1 : 0);
  const reset = () => {
    updateSettings({ visibleCategories: CATEGORIES.map((c) => c.id) });
    setFilters({ tripId: null, favoritesOnly: false });
  };

  return (
    <div className="filter" ref={ref}>
      <button className={`btn btn--glass${active ? ' has-badge' : ''}`} onClick={() => setOpen((o) => !o)} data-testid="filter-button" aria-expanded={open}>
        <SlidersHorizontal size={17} />
        <span className="hide-sm">Filtres</span>
        {active > 0 && <span className="btn__badge">{active}</span>}
      </button>
      {open && (
        <div className="popover filter__popover" data-testid="filter-popover">
          <div className="popover__section">
            <div className="popover__title">Catégories</div>
            {CATEGORIES.map((c) => {
              const on = settings.visibleCategories.includes(c.id);
              const n = places.filter((p) => p.category === c.id).length;
              return (
                <button
                  key={c.id}
                  className={`filter__cat${on ? ' is-on' : ''}`}
                  style={{ ['--c' as string]: c.color[settings.theme] }}
                  onClick={() => updateSettings((s) => ({ visibleCategories: toggleCategory(s.visibleCategories, c.id) }))}
                  data-testid={`filter-cat-${c.id}`}
                  aria-pressed={on}
                >
                  <span className="filter__check">{on && <Check size={12} strokeWidth={3} />}</span>
                  <CategoryIcon id={c.id} size={15} />
                  <span className="filter__cat-label">{c.label}</span>
                  <span className="filter__count">{n}</span>
                </button>
              );
            })}
          </div>
          <div className="popover__section">
            <div className="popover__title">Voyage</div>
            <select
              className="input"
              value={filters.tripId ?? ''}
              data-testid="filter-trip"
              onChange={(e) => (e.target.value ? showTripOnMap(e.target.value) : setFilters({ tripId: null }))}
            >
              <option value="">Tous les lieux</option>
              {trips.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </div>
          <div className="popover__section">
            <Toggle checked={filters.favoritesOnly} onChange={(v) => setFilters({ favoritesOnly: v })} label={<><Star size={14} /> Favoris uniquement</>} testId="filter-favorites" />
          </div>
          {active > 0 && (
            <button className="btn btn--ghost btn--sm btn--block" onClick={reset}><X size={14} /> Réinitialiser les filtres</button>
          )}
        </div>
      )}
    </div>
  );
}
