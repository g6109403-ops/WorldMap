import { useRef, useState } from 'react';
import { Download, FolderOpen, Upload, Archive, Moon, Sun, Loader2 } from 'lucide-react';
import { CATEGORIES } from '@shared/categories.ts';
import { markerSize, SIZE_TIERS } from '@shared/markerSize.ts';
import { MARKER_SIZE_LIMITS, type Basemap, type DurationDisplay, type DurationUnit, type MarkerSettings, type SizeScale } from '@shared/settings.ts';
import { formatDuration, UNIT_LABELS } from '@shared/duration.ts';
import { useStore, errMsg } from '../store.ts';
import { api } from '../api.ts';
import Panel from './Panel.tsx';
import { CategoryIcon, Field, Segmented, Toggle } from '../components/ui.tsx';
import { toggleCategory } from '../components/TopBar.tsx';

const SCALES: { value: SizeScale; label: string; help: string }[] = [
  { value: 'log', label: 'Progressive', help: 'Logarithmique : les écarts entre courtes durées restent visibles, les longs séjours sont compressés. Recommandé.' },
  { value: 'sqrt', label: 'Modérée', help: 'Racine carrée : plus contrastée, les longs séjours ressortent davantage.' },
  { value: 'steps', label: 'Paliers', help: 'Quatre tailles : quelques heures (< 12 h), une journée (≤ 36 h), plusieurs jours (< 2 sem.), plusieurs semaines.' },
];

const REFS = [
  { value: 24 * 7, label: '1 semaine' },
  { value: 24 * 14, label: '2 semaines' },
  { value: 24 * 30, label: '1 mois' },
  { value: 24 * 90, label: '3 mois' },
  { value: 24 * 365, label: '1 an' },
];

const BASEMAPS: { value: Basemap; label: string }[] = [
  { value: 'auto', label: 'Selon le thème' },
  { value: 'dark', label: 'Sombre' },
  { value: 'light', label: 'Clair' },
  { value: 'osm', label: 'OpenStreetMap' },
  { value: 'satellite', label: 'Satellite' },
];

export default function SettingsPanel() {
  const settings = useStore((s) => s.settings);
  const updateSettings = useStore((s) => s.updateSettings);
  const dataDir = useStore((s) => s.dataDir);
  const m = settings.markers;
  const setM = (patch: Partial<MarkerSettings>) => updateSettings((s) => ({ markers: { ...s.markers, ...patch } }));

  return (
    <Panel title="Paramètres" testId="panel-settings" wide>
      <section className="settings-section">
        <h3 className="section-title">Apparence</h3>
        <Field label="Thème">
          <Segmented
            value={settings.theme}
            onChange={(theme) => updateSettings({ theme })}
            options={[
              { value: 'dark', label: <><Moon size={14} /> Sombre</> },
              { value: 'light', label: <><Sun size={14} /> Clair</> },
            ]}
            testId="setting-theme"
          />
        </Field>
        <Field label="Fond de carte" hint={basemapHint(settings.basemap, !!settings.stadiaApiKey)}>
          <select className="input" value={settings.basemap} onChange={(e) => updateSettings({ basemap: e.target.value as Basemap })} data-testid="setting-basemap">
            {BASEMAPS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
          </select>
        </Field>
        <StadiaKeyField value={settings.stadiaApiKey} onSave={(stadiaApiKey) => updateSettings({ stadiaApiKey })} />
      </section>

      <section className="settings-section">
        <h3 className="section-title">Taille des marqueurs</h3>
        <Toggle checked={m.durationSizing} onChange={(v) => setM({ durationSizing: v })} label="Taille selon le temps passé sur place" testId="setting-duration-sizing" />
        {m.durationSizing ? (
          <>
            <Field label="Échelle de représentation" hint={SCALES.find((s) => s.value === m.scale)?.help}>
              <Segmented value={m.scale} onChange={(scale) => setM({ scale })} options={SCALES.map((s) => ({ value: s.value, label: s.label }))} testId="setting-scale" />
            </Field>
            <Range label="Taille minimale" value={m.minSize} min={MARKER_SIZE_LIMITS.min} max={60} onChange={(v) => setM({ minSize: v, maxSize: Math.max(v, m.maxSize) })} testId="setting-min-size" />
            <Range label="Taille maximale" value={m.maxSize} min={20} max={MARKER_SIZE_LIMITS.max} onChange={(v) => setM({ maxSize: v, minSize: Math.min(v, m.minSize) })} testId="setting-max-size" />
            {m.scale !== 'steps' && (
              <Field label="Taille maximale atteinte à partir de" hint="Au-delà, tous les marqueurs ont la taille maximale : évite que les très longs séjours écrasent les autres.">
                <select className="input" value={m.refMaxHours} onChange={(e) => setM({ refMaxHours: Number(e.target.value) })} data-testid="setting-ref">
                  {REFS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
              </Field>
            )}
          </>
        ) : (
          <Range label="Taille fixe" value={m.fixedSize} min={MARKER_SIZE_LIMITS.min} max={60} onChange={(v) => setM({ fixedSize: v })} testId="setting-fixed-size" />
        )}
        <MarkerPreview markers={m} theme={settings.theme} display={settings.durationDisplay} />
        <p className="form__tip">Les petits marqueurs s'affichent toujours au-dessus des grands pour rester cliquables.</p>
      </section>

      <section className="settings-section">
        <h3 className="section-title">Affichage de la carte</h3>
        <div className="field">
          <span className="field__label">Catégories visibles</span>
          <div className="check-grid">
            {CATEGORIES.map((c) => (
              <label key={c.id} className="check-item check-item--compact" style={{ ['--c' as string]: c.color[settings.theme] }}>
                <input
                  type="checkbox"
                  checked={settings.visibleCategories.includes(c.id)}
                  onChange={() => updateSettings((s) => ({ visibleCategories: toggleCategory(s.visibleCategories, c.id) }))}
                  data-testid={`setting-cat-${c.id}`}
                />
                <span className="cat-swatch"><CategoryIcon id={c.id} size={13} /></span>
                {c.label}
              </label>
            ))}
          </div>
        </div>
        <Toggle checked={settings.showTripRoutes} onChange={(v) => updateSettings({ showTripRoutes: v })} label="Tracer l'itinéraire lors du filtrage par voyage" />
      </section>

      <section className="settings-section">
        <h3 className="section-title">Durées</h3>
        <Field label="Affichage des durées">
          <Segmented<DurationDisplay>
            value={settings.durationDisplay}
            onChange={(durationDisplay) => updateSettings({ durationDisplay })}
            options={[
              { value: 'auto', label: 'Automatique' },
              { value: 'hours', label: 'Heures' },
              { value: 'days', label: 'Jours' },
            ]}
            testId="setting-duration-display"
          />
        </Field>
        <Field label="Unité de saisie par défaut">
          <select className="input" value={settings.defaultDurationUnit} onChange={(e) => updateSettings({ defaultDurationUnit: e.target.value as DurationUnit })}>
            {(Object.keys(UNIT_LABELS) as DurationUnit[]).map((u) => <option key={u} value={u}>{UNIT_LABELS[u]}</option>)}
          </select>
        </Field>
      </section>

      <BackupSection dataDir={dataDir} />
    </Panel>
  );
}

function basemapHint(basemap: Basemap, stadia: boolean): string {
  if (basemap === 'osm') return 'OpenStreetMap standard.';
  if (basemap === 'satellite') return 'Imagerie satellite Esri, avec les noms de lieux.';
  return stadia
    ? 'Fonds Stadia Maps « Alidade Smooth » (votre clé API). Secours automatique : OpenStreetMap.'
    : 'Fonds OpenStreetMap (rendu sombre ou atténué selon le thème). Secours automatique : Esri.';
}

/** Clé Stadia Maps facultative : sans clé, Stadia n'autorise que le développement local. */
function StadiaKeyField({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  const valid = /^[\w-]{0,100}$/.test(draft.trim());
  const dirty = draft.trim() !== value;
  return (
    <Field
      label="Clé API Stadia Maps (facultative)"
      hint={
        valid
          ? 'Pour retrouver les fonds Stadia « Alidade Smooth » de la version 1 : créez une clé gratuite (usage personnel) sur stadiamaps.com, puis collez-la ici.'
          : <span className="error">Clé invalide (lettres, chiffres, tirets).</span>
      }
    >
      <div className="input-row">
        <input
          className={`input mono${valid ? '' : ' is-invalid'}`}
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={draft}
          placeholder="Aucune clé : fonds OpenStreetMap"
          onChange={(e) => setDraft(e.target.value)}
          data-testid="setting-stadia-key"
        />
        <button type="button" className="btn btn--ghost btn--sm" disabled={!valid || !dirty} onClick={() => onSave(draft.trim())} data-testid="setting-stadia-save">
          Enregistrer
        </button>
      </div>
    </Field>
  );
}

function Range({ label, value, min, max, onChange, testId }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void; testId?: string }) {
  return (
    <label className="field range">
      <span className="field__label">{label} <strong>{value} px</strong></span>
      <input type="range" min={min} max={max} step={1} value={value} onChange={(e) => onChange(Number(e.target.value))} data-testid={testId} />
    </label>
  );
}

function MarkerPreview({ markers, theme, display }: { markers: MarkerSettings; theme: 'dark' | 'light'; display: DurationDisplay }) {
  const color = CATEGORIES[0].color[theme];
  return (
    <div className="marker-preview" data-testid="marker-preview">
      {SIZE_TIERS.map((t) => {
        const size = markerSize(t.hours, markers);
        return (
          <div key={t.label} className="marker-preview__item">
            <div className="marker-preview__stage">
              <div className="wm-marker" style={{ ['--c' as string]: color, ['--s' as string]: `${size}px` }} data-size={size}>
                <span className="wm-marker__shape" />
              </div>
            </div>
            <span className="marker-preview__label">{t.label}</span>
            <span className="marker-preview__sub">{formatDuration(t.hours, display)} · {size}px</span>
          </div>
        );
      })}
    </div>
  );
}

function BackupSection({ dataDir }: { dataDir: string }) {
  const { confirm, toast, reloadAll } = useStore.getState();
  const fileRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<'replace' | 'merge'>('replace');
  const [busy, setBusy] = useState(false);

  const onFile = async (file: File) => {
    const ok = await confirm({
      title: mode === 'replace' ? 'Restaurer cette sauvegarde ?' : 'Fusionner cette sauvegarde ?',
      message:
        mode === 'replace'
          ? `Toutes les données actuelles seront remplacées par le contenu de « ${file.name} ». Une sauvegarde de sécurité est créée automatiquement avant l'import.`
          : `Les lieux et voyages de « ${file.name} » seront ajoutés (ou mis à jour s'ils existent déjà). Une sauvegarde de sécurité est créée avant l'import.`,
      confirmLabel: mode === 'replace' ? 'Remplacer mes données' : 'Fusionner',
      danger: mode === 'replace',
    });
    if (!ok) return;
    setBusy(true);
    try {
      const s = await api.importBackup(file, mode);
      await reloadAll();
      toast(`Import réussi : ${s.places} lieux, ${s.trips} voyages, ${s.media} médias${s.missingMedia ? ` (${s.missingMedia} média(s) introuvable(s))` : ''}.`, 'success');
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="settings-section">
      <h3 className="section-title">Données et sauvegardes</h3>
      <div className="backup-actions">
        <a className="backup-card" href="/api/backup" download data-testid="backup-zip">
          <Archive size={20} />
          <span><strong>Sauvegarde complète</strong><small>Archive .zip : données + photos et vidéos</small></span>
        </a>
        <a className="backup-card" href="/api/export" download data-testid="export-json">
          <Download size={20} />
          <span><strong>Exporter en JSON</strong><small>Lieux, voyages et paramètres (sans les fichiers)</small></span>
        </a>
      </div>

      <div className="import-box">
        <Field label="Importer / restaurer (.zip ou .json)">
          <Segmented
            value={mode}
            onChange={setMode}
            options={[
              { value: 'replace', label: 'Remplacer' },
              { value: 'merge', label: 'Fusionner' },
            ]}
            testId="import-mode"
          />
        </Field>
        <button className="btn btn--ghost btn--block" onClick={() => fileRef.current?.click()} disabled={busy} data-testid="import-button">
          {busy ? <Loader2 size={16} className="spin" /> : <Upload size={16} />} Choisir un fichier de sauvegarde…
        </button>
        <input ref={fileRef} type="file" accept=".json,.zip,application/json,application/zip" hidden data-testid="import-input" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
      </div>

      <div className="data-dir">
        <span className="field__label">Dossier des données</span>
        <code title={dataDir}>{dataDir}</code>
        <button className="btn btn--ghost btn--sm" onClick={() => api.openDataDir().catch((e) => toast(errMsg(e), 'error'))}><FolderOpen size={14} /> Ouvrir</button>
      </div>
      <p className="form__tip">Une copie de la base est faite automatiquement chaque jour (7 dernières conservées) dans le sous-dossier « backups ».</p>
    </section>
  );
}
