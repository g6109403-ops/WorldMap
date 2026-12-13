import { Star } from 'lucide-react';
import { useStore } from '../store.ts';
import Panel from './Panel.tsx';
import { EmptyState, PlaceRow } from '../components/ui.tsx';

export default function FavoritesPanel() {
  const places = useStore((s) => s.places);
  const favorites = places.filter((p) => p.favorite).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  return (
    <Panel title="Mes lieux favoris" subtitle={`${favorites.length} favori${favorites.length > 1 ? 's' : ''}`} testId="panel-favorites">
      {favorites.length ? (
        <div className="list" data-testid="favorites-list">
          {favorites.map((p) => <PlaceRow key={p.id} place={p} />)}
        </div>
      ) : (
        <EmptyState icon={<Star size={28} />} title="Aucun favori">
          <p>Cliquez sur l'étoile dans la fiche d'un lieu pour le retrouver ici.</p>
        </EmptyState>
      )}
    </Panel>
  );
}
