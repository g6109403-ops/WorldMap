import { useEffect } from 'react';
import { Loader2, RefreshCw, WifiOff } from 'lucide-react';
import { useStore } from './store.ts';
import { api } from './api.ts';
import Sidebar from './components/Sidebar.tsx';
import TopBar from './components/TopBar.tsx';
import MapView from './components/MapView.tsx';
import Legend from './components/Legend.tsx';
import PlaceDetail from './components/PlaceDetail.tsx';
import PlaceForm from './components/PlaceForm.tsx';
import { ConfirmDialog, Lightbox, Toasts } from './components/Overlays.tsx';
import DashboardPanel from './panels/DashboardPanel.tsx';
import TripsPanel, { TripForm } from './panels/TripsPanel.tsx';
import FpvPanel from './panels/FpvPanel.tsx';
import FavoritesPanel from './panels/FavoritesPanel.tsx';
import SettingsPanel from './panels/SettingsPanel.tsx';

export default function App() {
  const ready = useStore((s) => s.ready);
  const loadError = useStore((s) => s.loadError);
  const load = useStore((s) => s.load);
  const theme = useStore((s) => s.settings.theme);
  const panel = useStore((s) => s.panel);
  const editor = useStore((s) => s.editor);
  const editorNonce = useStore((s) => s.editorNonce);
  const selectedPlaceId = useStore((s) => s.selectedPlaceId);
  const pickMode = useStore((s) => s.pickMode);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0d0f13' : '#f4f5f7');
  }, [theme]);

  // Signale au serveur que la fenêtre est ouverte (arrêt automatique en mode application)
  useEffect(() => {
    const beat = () => api.heartbeat().catch(() => undefined);
    beat();
    const t = setInterval(beat, 20000);
    return () => clearInterval(t);
  }, []);

  // Échap : ferme la fiche ouverte / annule la sélection sur la carte
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const s = useStore.getState();
      if (s.lightbox || s.confirmRequest || (s.editor && s.editor.kind === 'trip')) return;
      if (s.pickMode) s.setPickMode(false);
      else if (s.selectedPlaceId && !s.editor) s.selectPlace(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const placeEditor = editor?.kind === 'place';

  return (
    <div className="app" data-ready={ready ? 'true' : 'false'}>
      <Sidebar />
      <main className="main">
        <MapView />
        <TopBar />
        {ready && (
          <>
            {panel === 'dashboard' && <DashboardPanel />}
            {panel === 'trips' && <TripsPanel />}
            {panel === 'fpv' && <FpvPanel />}
            {panel === 'favorites' && <FavoritesPanel />}
            {panel === 'settings' && <SettingsPanel />}
            {placeEditor ? <PlaceForm key={editorNonce} /> : selectedPlaceId && <PlaceDetail />}
            <Legend />
          </>
        )}
        {pickMode && <div className="pick-hint" data-testid="pick-hint">Cliquez sur la carte pour placer le lieu · Échap pour annuler</div>}
        {!ready && (
          <div className="splash">
            {loadError ? (
              <div className="splash__error">
                <WifiOff size={28} />
                <p>{loadError}</p>
                <button className="btn btn--primary" onClick={load}><RefreshCw size={16} /> Réessayer</button>
              </div>
            ) : (
              <Loader2 size={28} className="spin" />
            )}
          </div>
        )}
      </main>
      {editor?.kind === 'trip' && <TripForm key={editorNonce} />}
      <Lightbox />
      <ConfirmDialog />
      <Toasts />
    </div>
  );
}
