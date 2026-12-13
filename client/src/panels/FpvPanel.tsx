import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { FPV_DIFFICULTY_LABELS, FPV_SPOT_TYPES } from '@shared/categories.ts';
import { useStore } from '../store.ts';
import Panel from './Panel.tsx';
import { CategoryIcon, EmptyState, PlaceRow } from '../components/ui.tsx';
import { formatDate } from '../lib/format.ts';

export default function FpvPanel() {
  const places = useStore((s) => s.places);
  const openEditor = useStore((s) => s.openEditor);
  const [type, setType] = useState('');
  const spots = useMemo(
    () =>
      places
        .filter((p) => p.category === 'fpv' && (!type || p.fpvSpotType === type))
        .sort((a, b) => (b.fpvLastFlight ?? '').localeCompare(a.fpvLastFlight ?? '') || a.name.localeCompare(b.name, 'fr')),
    [places, type],
  );
  const allCount = places.filter((p) => p.category === 'fpv').length;

  return (
    <Panel
      title="Mes spots drone"
      subtitle={`${allCount} spot${allCount > 1 ? 's' : ''} FPV`}
      testId="panel-fpv"
      actions={<button className="btn btn--primary btn--sm" onClick={() => openEditor({ kind: 'place', placeId: null, preset: { category: 'fpv' } })} data-testid="new-fpv"><Plus size={15} /> Nouveau spot</button>}
    >
      {allCount > 0 && (
        <select className="input mb" value={type} onChange={(e) => setType(e.target.value)} aria-label="Filtrer par type de spot">
          <option value="">Tous les types de spot</option>
          {FPV_SPOT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      )}
      {spots.length ? (
        <div className="list" data-testid="fpv-list">
          {spots.map((p) => (
            <PlaceRow
              key={p.id}
              place={p}
              meta={
                <>
                  {p.fpvDifficulty ? (
                    <span className="difficulty difficulty--mini" title={FPV_DIFFICULTY_LABELS[p.fpvDifficulty]}>
                      {[1, 2, 3, 4, 5].map((n) => <span key={n} className={n <= p.fpvDifficulty! ? 'on' : ''} />)}
                    </span>
                  ) : null}
                  {[p.fpvSpotType, p.fpvLastFlight && `vol le ${formatDate(p.fpvLastFlight, 'short')}`, p.fpvRisks.length ? `${p.fpvRisks.length} risque(s)` : null].filter(Boolean).join(' · ')}
                </>
              }
            />
          ))}
        </div>
      ) : (
        <EmptyState icon={<CategoryIcon id="fpv" size={28} />} title={allCount ? 'Aucun spot de ce type' : 'Aucun spot FPV'}>
          {!allCount && <p>Enregistrez vos spots avec difficulté, type de terrain, obstacles et date du dernier vol.</p>}
        </EmptyState>
      )}
    </Panel>
  );
}
