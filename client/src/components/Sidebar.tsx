import { LayoutDashboard, Plane, Star, Settings as SettingsIcon, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useStore, type Panel } from '../store.ts';
import { CategoryIcon } from './ui.tsx';
import type { Place, Trip } from '@shared/types.ts';

const ITEMS: { id: Exclude<Panel, null>; label: string; icon: React.ReactNode; count?: (s: { places: Place[]; trips: Trip[] }) => number }[] = [
  { id: 'dashboard', label: 'Vue générale', icon: <LayoutDashboard size={19} /> },
  { id: 'trips', label: 'Mes voyages', icon: <Plane size={19} />, count: (s) => s.trips.length },
  { id: 'fpv', label: 'Mes spots drone', icon: <CategoryIcon id="fpv" size={19} />, count: (s) => s.places.filter((p) => p.category === 'fpv').length },
  { id: 'favorites', label: 'Mes lieux favoris', icon: <Star size={19} />, count: (s) => s.places.filter((p) => p.favorite).length },
];

export default function Sidebar() {
  const panel = useStore((s) => s.panel);
  const collapsed = useStore((s) => s.sidebarCollapsed);
  const togglePanel = useStore((s) => s.togglePanel);
  const toggleSidebar = useStore((s) => s.toggleSidebar);
  const places = useStore((s) => s.places);
  const trips = useStore((s) => s.trips);
  const state = { places, trips };

  const item = (it: (typeof ITEMS)[number] | { id: 'settings'; label: string; icon: React.ReactNode; count?: undefined }) => {
    const n = it.count?.(state);
    return (
      <button
        key={it.id}
        className={`nav-item${panel === it.id ? ' is-active' : ''}`}
        onClick={() => togglePanel(it.id)}
        title={collapsed ? it.label : undefined}
        data-testid={`nav-${it.id}`}
        aria-pressed={panel === it.id}
      >
        <span className="nav-item__icon">{it.icon}</span>
        <span className="nav-item__label">{it.label}</span>
        {n !== undefined && n > 0 && <span className="nav-item__count">{n}</span>}
      </button>
    );
  };

  return (
    <aside className={`sidebar${collapsed ? ' is-collapsed' : ''}`} data-testid="sidebar">
      <div className="sidebar__brand">
        <img src="/favicon.svg" alt="" width={30} height={30} />
        <span className="sidebar__title">WorldMap</span>
      </div>
      <nav className="sidebar__nav">{ITEMS.map(item)}</nav>
      <div className="sidebar__bottom">
        {item({ id: 'settings', label: 'Paramètres', icon: <SettingsIcon size={19} /> })}
        <button className="nav-item nav-item--muted" onClick={toggleSidebar} title={collapsed ? 'Déplier le menu' : 'Replier le menu'} data-testid="sidebar-toggle">
          <span className="nav-item__icon">{collapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}</span>
          <span className="nav-item__label">Replier le menu</span>
        </button>
      </div>
    </aside>
  );
}
