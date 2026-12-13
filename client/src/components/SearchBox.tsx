import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Loader2, MapPin, Plane, X, Globe2 } from 'lucide-react';
import type { GeocodeResult } from '@shared/types.ts';
import { useStore, errMsg } from '../store.ts';
import { api } from '../api.ts';
import { normalize } from '../lib/format.ts';
import { CategoryDot } from './ui.tsx';

type Item =
  | { kind: 'place'; id: string; label: string; sub: string }
  | { kind: 'trip'; id: string; label: string; sub: string }
  | { kind: 'world'; result: GeocodeResult; label: string; sub: string };

export function useGeocodeSearch(query: string, enabled = true) {
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const q = query.trim();
    if (!enabled || q.length < 3) {
      setResults([]);
      setLoading(false);
      setError(null);
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        setResults(await api.geocodeSearch(q, ctrl.signal));
        setError(null);
      } catch (e) {
        if ((e as Error).name !== 'AbortError') {
          setError(errMsg(e));
          setResults([]);
        }
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 450);
    return () => {
      ctrl.abort();
      clearTimeout(t);
    };
  }, [query, enabled]);
  return { results, loading, error };
}

export default function SearchBox() {
  const places = useStore((s) => s.places);
  const trips = useStore((s) => s.trips);
  const selectPlace = useStore((s) => s.selectPlace);
  const showTripOnMap = useStore((s) => s.showTripOnMap);
  const openTrip = useStore((s) => s.openTrip);
  const command = useStore((s) => s.command);
  const setSearchPin = useStore((s) => s.setSearchPin);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const world = useGeocodeSearch(query, open);

  const local = useMemo<Item[]>(() => {
    const q = normalize(query.trim());
    if (!q) return [];
    const ps: Item[] = places
      .filter((p) => normalize(`${p.name} ${p.country} ${p.region}`).includes(q))
      .slice(0, 6)
      .map((p) => ({ kind: 'place', id: p.id, label: p.name, sub: [p.region, p.country].filter(Boolean).join(', ') }));
    const ts: Item[] = trips
      .filter((t) => normalize(`${t.name} ${t.destinations}`).includes(q))
      .slice(0, 3)
      .map((t) => ({ kind: 'trip', id: t.id, label: t.name, sub: t.destinations || 'Voyage' }));
    return [...ps, ...ts];
  }, [query, places, trips]);

  const items: Item[] = useMemo(
    () => [...local, ...world.results.map((r): Item => ({ kind: 'world', result: r, label: r.name, sub: r.displayName }))],
    [local, world.results],
  );

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => !boxRef.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    document.addEventListener('mousedown', onDoc);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const choose = (it: Item) => {
    setOpen(false);
    inputRef.current?.blur();
    if (it.kind === 'place') selectPlace(it.id, { fly: true });
    else if (it.kind === 'trip') {
      openTrip(it.id);
      showTripOnMap(it.id);
    } else {
      const r = it.result;
      if (r.bbox) command({ type: 'fit', bounds: [[r.bbox[0], r.bbox[2]], [r.bbox[1], r.bbox[3]]], maxZoom: 13 });
      else command({ type: 'fly', lat: r.lat, lng: r.lng, zoom: 11 });
      setSearchPin(r);
    }
  };

  const showDropdown = open && query.trim().length > 0;
  return (
    <div className="search" ref={boxRef}>
      <Search size={17} className="search__icon" />
      <input
        ref={inputRef}
        className="search__input"
        placeholder="Rechercher un pays, une ville, un lieu…"
        value={query}
        data-testid="search-input"
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, items.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === 'Enter' && items[active]) choose(items[active]);
          else if (e.key === 'Escape') setOpen(false);
        }}
      />
      {query ? (
        <button className="search__clear" onClick={() => setQuery('')} aria-label="Effacer"><X size={15} /></button>
      ) : (
        <kbd className="search__kbd">Ctrl K</kbd>
      )}
      {showDropdown && (
        <div className="search__dropdown" data-testid="search-results">
          {local.length > 0 && <div className="search__group">Mes lieux et voyages</div>}
          {items.map((it, i) => {
            const first = it.kind === 'world' && (i === 0 || items[i - 1].kind !== 'world');
            const place = it.kind === 'place' ? places.find((p) => p.id === it.id) : null;
            return (
              <div key={`${it.kind}-${i}`}>
                {first && <div className="search__group">Dans le monde</div>}
                <button
                  className={`search__item${i === active ? ' is-active' : ''}`}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(it)}
                  data-testid={`search-item-${it.kind}`}
                >
                  <span className="search__item-icon">
                    {place ? <CategoryDot id={place.category} size={26} /> : it.kind === 'trip' ? <Plane size={16} /> : <MapPin size={16} />}
                  </span>
                  <span className="search__item-body">
                    <span className="search__item-label">{it.label}</span>
                    <span className="search__item-sub">{it.sub}</span>
                  </span>
                </button>
              </div>
            );
          })}
          {world.loading && (
            <div className="search__status"><Loader2 size={14} className="spin" /> Recherche dans le monde…</div>
          )}
          {!world.loading && world.error && <div className="search__status search__status--error"><Globe2 size={14} /> {world.error}</div>}
          {!world.loading && !world.error && items.length === 0 && query.trim().length >= 3 && <div className="search__status">Aucun résultat</div>}
          {query.trim().length < 3 && local.length === 0 && <div className="search__status">Tapez au moins 3 caractères…</div>}
        </div>
      )}
    </div>
  );
}
