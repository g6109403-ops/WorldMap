import { useEffect, useMemo, useRef, useState } from 'react';
import { Crosshair, ImagePlus, Loader2, LocateFixed, MapPin, Search, Star, Trash2, X, Camera } from 'lucide-react';
import type { CategoryId, Place, PlaceFields } from '@shared/types.ts';
import { CATEGORIES, FPV_DIFFICULTY_LABELS, FPV_RISKS, FPV_SPOT_TYPES } from '@shared/categories.ts';
import { fromHours, toHours, UNIT_LABELS } from '@shared/duration.ts';
import type { DurationUnit } from '@shared/settings.ts';
import { useStore, errMsg } from '../store.ts';
import { api, thumbUrl } from '../api.ts';
import { parseCoord, parseLatLngPair, formatBytes } from '../lib/format.ts';
import { ACCEPT_MEDIA, readPhotoMeta, type PhotoMeta } from '../lib/media.ts';
import { CategoryIcon, Field, Toggle } from './ui.tsx';
import { useGeocodeSearch } from './SearchBox.tsx';

interface Pending {
  key: string;
  file: File;
  url: string | null;
  meta: PhotoMeta;
}

const EMPTY: PlaceFields = {
  name: '', country: '', region: '', category: 'voyage', lat: 0, lng: 0, description: '', visitDate: null,
  durationHours: null, notes: '', favorite: false, tripId: null, fpvDifficulty: null, fpvSpotType: null,
  fpvRisks: [], fpvRiskNotes: '', fpvLastFlight: null,
};

function initialFields(place: Place | undefined, preset: Partial<PlaceFields> | undefined): PlaceFields {
  if (place) {
    const { id: _i, createdAt: _c, updatedAt: _u, media: _m, ...fields } = place;
    return fields;
  }
  return { ...EMPTY, ...preset };
}

export default function PlaceForm() {
  const editor = useStore((s) => s.editor);
  const placeId = editor?.kind === 'place' ? editor.placeId : null;
  const preset = editor?.kind === 'place' ? editor.preset : undefined;
  const place = useStore((s) => s.places.find((p) => p.id === placeId));
  const trips = useStore((s) => s.trips);
  const settings = useStore((s) => s.settings);
  const draft = useStore((s) => s.draft);
  const pickMode = useStore((s) => s.pickMode);
  const { setDraft, setPickMode, closeEditor, savePlace, uploadFiles, selectPlace, toast, confirm, deleteMedia } = useStore.getState();

  const [f, setF] = useState<PlaceFields>(() => initialFields(place, preset));
  const [latText, setLatText] = useState(() => (place || preset?.lat != null ? String(place?.lat ?? preset?.lat) : ''));
  const [lngText, setLngText] = useState(() => (place || preset?.lng != null ? String(place?.lng ?? preset?.lng) : ''));
  const initDur = place?.durationHours ? fromHours(place.durationHours) : null;
  const [durValue, setDurValue] = useState(initDur ? String(initDur.value) : '');
  const [durUnit, setDurUnit] = useState<DurationUnit>(initDur?.unit ?? settings.defaultDurationUnit);
  const [pending, setPending] = useState<Pending[]>([]);
  const [saving, setSaving] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [locating, setLocating] = useState(false);
  const [locQuery, setLocQuery] = useState('');
  const [locOpen, setLocOpen] = useState(false);
  const [customRisk, setCustomRisk] = useState('');
  const dirty = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const geo = useGeocodeSearch(locQuery, locOpen);

  const set = <K extends keyof PlaceFields>(k: K, v: PlaceFields[K]) => {
    dirty.current = true;
    setF((prev) => ({ ...prev, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: '' }));
  };

  // Synchronisation : position choisie sur la carte / par recherche → champs du formulaire
  useEffect(() => {
    if (!draft || draft.src === 'form') return;
    setLatText(String(draft.lat));
    setLngText(String(draft.lng));
    setErrors((e) => ({ ...e, lat: '', lng: '' }));
    if (draft.src === 'map') {
      dirty.current = true;
      setLocating(true);
      api
        .geocodeReverse(draft.lat, draft.lng)
        .then((r) => {
          if (!r) return;
          setF((prev) => ({ ...prev, country: prev.country || r.country, region: prev.region || r.region }));
        })
        .catch(() => undefined)
        .finally(() => setLocating(false));
    }
  }, [draft]);

  useEffect(() => () => pending.forEach((p) => p.url && URL.revokeObjectURL(p.url)), []); // eslint-disable-line

  const onCoordInput = (which: 'lat' | 'lng', text: string) => {
    dirty.current = true;
    const pair = parseLatLngPair(text);
    if (pair) {
      setLatText(String(pair.lat));
      setLngText(String(pair.lng));
      setDraft({ ...pair, src: 'form' });
      return;
    }
    const latT = which === 'lat' ? text : latText;
    const lngT = which === 'lng' ? text : lngText;
    if (which === 'lat') setLatText(text);
    else setLngText(text);
    const lat = parseCoord(latT, 90);
    const lng = parseCoord(lngT, 180);
    if (lat != null && lng != null) setDraft({ lat, lng, src: 'form' });
  };

  const photoGps = useMemo(() => pending.find((p) => p.meta.lat != null)?.meta, [pending]);

  const addFiles = async (files: File[]) => {
    dirty.current = true;
    const items: Pending[] = files.map((file) => ({
      key: `${file.name}-${file.size}-${Math.random()}`,
      file,
      url: file.type.startsWith('image/') || file.type.startsWith('video/') ? URL.createObjectURL(file) : null,
      meta: {},
    }));
    setPending((p) => [...p, ...items]);
    for (const it of items) {
      const meta = await readPhotoMeta(it.file);
      if (meta.lat == null && !meta.date) continue;
      setPending((p) => p.map((x) => (x.key === it.key ? { ...x, meta } : x)));
      if (meta.date) setF((prev) => (prev.visitDate ? prev : { ...prev, visitDate: meta.date! }));
    }
  };

  const removePending = (key: string) => {
    setPending((p) => {
      const it = p.find((x) => x.key === key);
      if (it?.url) URL.revokeObjectURL(it.url);
      return p.filter((x) => x.key !== key);
    });
  };

  const cancel = async () => {
    if (dirty.current && !(await confirm({ title: 'Abandonner les modifications ?', message: 'Les informations saisies ne seront pas enregistrées.', confirmLabel: 'Abandonner', danger: true }))) return;
    const back = placeId;
    closeEditor();
    if (back) selectPlace(back);
  };

  const validate = (): PlaceFields | null => {
    const errs: Record<string, string> = {};
    const lat = parseCoord(latText, 90);
    const lng = parseCoord(lngText, 180);
    if (!f.name.trim()) errs.name = 'Donnez un nom à ce lieu';
    if (lat == null) errs.lat = latText ? 'Latitude invalide (entre -90 et 90)' : 'Position requise';
    if (lng == null) errs.lng = lngText ? 'Longitude invalide (entre -180 et 180)' : 'Position requise';
    let durationHours: number | null = null;
    if (durValue.trim()) {
      const v = Number(durValue.replace(',', '.'));
      if (!Number.isFinite(v) || v < 0) errs.duration = 'Durée invalide';
      else durationHours = toHours(v, durUnit) || null;
    }
    setErrors(errs);
    if (Object.values(errs).some(Boolean)) return null;
    return { ...f, name: f.name.trim(), lat: lat!, lng: lng!, durationHours };
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const fields = validate();
    if (!fields) return;
    try {
      setSaving('Enregistrement…');
      const saved = await savePlace(placeId, fields);
      if (pending.length) {
        await uploadFiles({ placeId: saved.id }, pending.map((p) => p.file), (done, total) => setSaving(`Envoi des médias ${Math.min(done + 1, total)}/${total}…`));
      }
      toast(placeId ? 'Lieu mis à jour' : 'Lieu ajouté à la carte', 'success');
      closeEditor();
      selectPlace(saved.id);
    } catch (err) {
      toast(errMsg(err), 'error');
    } finally {
      setSaving(null);
    }
  };

  const removeExisting = async (mediaId: string) => {
    const m = place?.media.find((x) => x.id === mediaId);
    if (!m || !(await confirm({ title: 'Supprimer ce média ?', message: `« ${m.originalName} » sera définitivement supprimé.`, confirmLabel: 'Supprimer', danger: true }))) return;
    try {
      await deleteMedia(m);
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  };

  const isFpv = f.category === 'fpv';
  const toggleRisk = (r: string) => set('fpvRisks', f.fpvRisks.includes(r) ? f.fpvRisks.filter((x) => x !== r) : [...f.fpvRisks, r]);

  return (
    <aside className="drawer drawer--form" data-testid="place-form">
      <header className="drawer__header">
        <h2 className="drawer__title">{placeId ? 'Modifier le lieu' : isFpv ? 'Nouveau spot FPV' : 'Nouveau lieu'}</h2>
        <button className="icon-btn" onClick={cancel} aria-label="Fermer"><X size={18} /></button>
      </header>

      <form className="drawer__scroll form" onSubmit={submit} id="place-form" noValidate>
        <Field label="Nom du lieu *" hint={errors.name && <span className="error">{errors.name}</span>}>
          <input className={`input${errors.name ? ' is-invalid' : ''}`} value={f.name} onChange={(e) => set('name', e.target.value)} autoFocus={!placeId} placeholder="Ex. Machu Picchu" data-testid="field-name" maxLength={200} />
        </Field>

        <div className="field">
          <span className="field__label">Catégorie</span>
          <div className="cat-picker" role="radiogroup">
            {CATEGORIES.map((c) => (
              <button
                type="button"
                key={c.id}
                role="radio"
                aria-checked={f.category === c.id}
                className={`cat-picker__item${f.category === c.id ? ' is-active' : ''}`}
                style={{ ['--c' as string]: c.color[settings.theme] }}
                onClick={() => set('category', c.id as CategoryId)}
                data-testid={`field-category-${c.id}`}
              >
                <CategoryIcon id={c.id} size={18} />
                <span>{c.short}</span>
              </button>
            ))}
          </div>
        </div>

        <fieldset className="form__group">
          <legend>Emplacement</legend>
          <div className="loc-search">
            <Search size={15} className="loc-search__icon" />
            <input
              className="input"
              placeholder="Rechercher une adresse ou un lieu…"
              value={locQuery}
              data-testid="field-location-search"
              onChange={(e) => {
                setLocQuery(e.target.value);
                setLocOpen(true);
              }}
              onFocus={() => setLocOpen(true)}
              onBlur={() => setTimeout(() => setLocOpen(false), 200)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (geo.results[0]) (document.querySelector('[data-testid="loc-result"]') as HTMLButtonElement | null)?.click();
                }
              }}
            />
            {locOpen && locQuery.trim().length >= 3 && (
              <div className="loc-search__results">
                {geo.loading && <div className="search__status"><Loader2 size={14} className="spin" /> Recherche…</div>}
                {geo.error && <div className="search__status search__status--error">{geo.error}</div>}
                {!geo.loading && !geo.error && geo.results.length === 0 && <div className="search__status">Aucun résultat</div>}
                {geo.results.map((r, i) => (
                  <button
                    type="button"
                    key={i}
                    className="search__item"
                    data-testid="loc-result"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      dirty.current = true;
                      setDraft({ lat: +r.lat.toFixed(6), lng: +r.lng.toFixed(6), src: 'search' });
                      setF((prev) => ({ ...prev, name: prev.name || r.name, country: prev.country || r.country, region: prev.region || r.region }));
                      setLocQuery('');
                      setLocOpen(false);
                    }}
                  >
                    <span className="search__item-icon"><MapPin size={15} /></span>
                    <span className="search__item-body">
                      <span className="search__item-label">{r.name}</span>
                      <span className="search__item-sub">{r.displayName}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="loc-actions">
            <button type="button" className={`btn btn--sm ${pickMode ? 'btn--primary' : 'btn--ghost'}`} onClick={() => setPickMode(!pickMode)} data-testid="pick-on-map">
              <Crosshair size={15} /> {pickMode ? 'Cliquez sur la carte…' : 'Choisir sur la carte'}
            </button>
            {photoGps && (
              <button type="button" className="btn btn--sm btn--ghost" onClick={() => setDraft({ lat: photoGps.lat!, lng: photoGps.lng!, src: 'map' })} data-testid="use-photo-gps">
                <Camera size={15} /> Position de la photo
              </button>
            )}
            {'geolocation' in navigator && (
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                title="Utiliser ma position actuelle"
                onClick={() =>
                  navigator.geolocation.getCurrentPosition(
                    (pos) => setDraft({ lat: +pos.coords.latitude.toFixed(6), lng: +pos.coords.longitude.toFixed(6), src: 'map' }),
                    () => toast('Position actuelle indisponible', 'error'),
                    { timeout: 10000 },
                  )
                }
              >
                <LocateFixed size={15} />
              </button>
            )}
          </div>

          <div className="grid-2">
            <Field label="Latitude *" hint={errors.lat && <span className="error">{errors.lat}</span>}>
              <input className={`input mono${errors.lat ? ' is-invalid' : ''}`} value={latText} onChange={(e) => onCoordInput('lat', e.target.value)} placeholder="48.858370" inputMode="decimal" data-testid="field-lat" />
            </Field>
            <Field label="Longitude *" hint={errors.lng && <span className="error">{errors.lng}</span>}>
              <input className={`input mono${errors.lng ? ' is-invalid' : ''}`} value={lngText} onChange={(e) => onCoordInput('lng', e.target.value)} placeholder="2.294481" inputMode="decimal" data-testid="field-lng" />
            </Field>
          </div>
          <p className="form__tip">Astuce : collez « lat, lng » dans un champ, ou faites un clic droit sur la carte. Le repère est déplaçable.</p>

          <div className="grid-2">
            <Field label={locating ? 'Pays (localisation…)' : 'Pays'}>
              <input className="input" value={f.country} onChange={(e) => set('country', e.target.value)} placeholder="Pérou" data-testid="field-country" />
            </Field>
            <Field label="Ville ou région">
              <input className="input" value={f.region} onChange={(e) => set('region', e.target.value)} placeholder="Cusco" data-testid="field-region" />
            </Field>
          </div>
        </fieldset>

        <fieldset className="form__group">
          <legend>Visite</legend>
          <div className="grid-2">
            <Field label="Date de visite">
              <input className="input" type="date" value={f.visitDate ?? ''} onChange={(e) => set('visitDate', e.target.value || null)} data-testid="field-date" />
            </Field>
            <Field label="Temps passé sur place" hint={errors.duration && <span className="error">{errors.duration}</span>}>
              <div className="input-group">
                <input className={`input${errors.duration ? ' is-invalid' : ''}`} value={durValue} onChange={(e) => { dirty.current = true; setDurValue(e.target.value); }} inputMode="decimal" placeholder="—" data-testid="field-duration" />
                <select className="input" value={durUnit} onChange={(e) => setDurUnit(e.target.value as DurationUnit)} data-testid="field-duration-unit">
                  {(Object.keys(UNIT_LABELS) as DurationUnit[]).map((u) => <option key={u} value={u}>{UNIT_LABELS[u]}</option>)}
                </select>
              </div>
            </Field>
          </div>
          <Field label="Voyage">
            <select className="input" value={f.tripId ?? ''} onChange={(e) => set('tripId', e.target.value || null)} data-testid="field-trip">
              <option value="">Aucun voyage</option>
              {trips.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>
        </fieldset>

        {isFpv && (
          <fieldset className="form__group form__group--fpv" data-testid="fpv-fields">
            <legend>Spot FPV</legend>
            <div className="field">
              <span className="field__label">Difficulté de vol : <strong>{FPV_DIFFICULTY_LABELS[f.fpvDifficulty ?? 0] || 'non évaluée'}</strong></span>
              <div className="difficulty-picker">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button type="button" key={n} className={n <= (f.fpvDifficulty ?? 0) ? 'on' : ''} onClick={() => set('fpvDifficulty', f.fpvDifficulty === n ? null : n)} title={FPV_DIFFICULTY_LABELS[n]} data-testid={`field-difficulty-${n}`}>
                    {n}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid-2">
              <Field label="Type de spot">
                <select className="input" value={f.fpvSpotType ?? ''} onChange={(e) => set('fpvSpotType', e.target.value || null)} data-testid="field-spot-type">
                  <option value="">—</option>
                  {FPV_SPOT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </Field>
              <Field label="Date du dernier vol">
                <input className="input" type="date" value={f.fpvLastFlight ?? ''} onChange={(e) => set('fpvLastFlight', e.target.value || null)} data-testid="field-last-flight" />
              </Field>
            </div>
            <div className="field">
              <span className="field__label">Risques et obstacles à proximité</span>
              <div className="chips chips--select">
                {[...FPV_RISKS, ...f.fpvRisks.filter((r) => !FPV_RISKS.includes(r))].map((r) => (
                  <button type="button" key={r} className={`chip chip--toggle${f.fpvRisks.includes(r) ? ' is-on' : ''}`} onClick={() => toggleRisk(r)} data-testid="field-risk">
                    {r}
                  </button>
                ))}
              </div>
              <div className="input-group">
                <input
                  className="input"
                  placeholder="Autre risque…"
                  value={customRisk}
                  onChange={(e) => setCustomRisk(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const r = customRisk.trim();
                      if (r && !f.fpvRisks.includes(r)) set('fpvRisks', [...f.fpvRisks, r]);
                      setCustomRisk('');
                    }
                  }}
                  data-testid="field-custom-risk"
                />
              </div>
            </div>
            <Field label="Détails sur les risques">
              <textarea className="input" rows={2} value={f.fpvRiskNotes} onChange={(e) => set('fpvRiskNotes', e.target.value)} placeholder="Ligne haute tension au nord, zone de décollage dégagée…" data-testid="field-risk-notes" />
            </Field>
          </fieldset>
        )}

        <Field label={isFpv ? 'Description du lieu' : 'Description personnelle'}>
          <textarea className="input" rows={4} value={f.description} onChange={(e) => set('description', e.target.value)} placeholder="Ce qui rend ce lieu unique…" data-testid="field-description" />
        </Field>
        <Field label="Notes personnelles">
          <textarea className="input" rows={3} value={f.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Conseils, contacts, souvenirs…" data-testid="field-notes" />
        </Field>

        <Toggle checked={f.favorite} onChange={(v) => set('favorite', v)} label={<><Star size={14} /> Lieu favori</>} testId="field-favorite" />

        <fieldset className="form__group">
          <legend>{isFpv ? 'Photos et vidéos' : 'Photos'}</legend>
          <div
            className="dropzone"
            onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add('is-over'); }}
            onDragLeave={(e) => e.currentTarget.classList.remove('is-over')}
            onDrop={(e) => {
              e.preventDefault();
              e.currentTarget.classList.remove('is-over');
              const files = [...e.dataTransfer.files].filter((x) => x.type.startsWith('image/') || x.type.startsWith('video/'));
              if (files.length) addFiles(files);
            }}
            onClick={() => fileRef.current?.click()}
          >
            <ImagePlus size={22} />
            <span>Glissez vos photos ici ou <u>parcourez</u></span>
            <small>Plusieurs fichiers acceptés · images et vidéos</small>
            <input ref={fileRef} type="file" accept={ACCEPT_MEDIA} multiple hidden data-testid="field-photos" onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; if (files.length) addFiles(files); }} />
          </div>
          {(place?.media.length || pending.length) ? (
            <div className="thumbs" data-testid="form-thumbs">
              {place?.media.map((m) => (
                <div key={m.id} className="thumb">
                  {m.kind === 'video' ? <video src={`/media/${encodeURIComponent(m.filename)}#t=0.5`} preload="metadata" muted /> : <img src={thumbUrl(m)} alt="" />}
                  <button type="button" className="thumb__remove" onClick={() => removeExisting(m.id)} aria-label="Supprimer"><Trash2 size={13} /></button>
                </div>
              ))}
              {pending.map((p) => (
                <div key={p.key} className="thumb thumb--pending" title={`${p.file.name} · ${formatBytes(p.file.size)}`} data-testid="pending-thumb">
                  {p.url && p.file.type.startsWith('video/') ? <video src={p.url} muted /> : p.url ? <img src={p.url} alt="" /> : <span>{p.file.name}</span>}
                  {p.meta.lat != null && <span className="thumb__gps" title="Contient une position GPS"><MapPin size={11} /></span>}
                  <button type="button" className="thumb__remove" onClick={() => removePending(p.key)} aria-label="Retirer"><X size={13} /></button>
                </div>
              ))}
            </div>
          ) : null}
        </fieldset>
      </form>

      <footer className="drawer__footer">
        <button type="button" className="btn btn--ghost" onClick={cancel}>Annuler</button>
        <button type="submit" form="place-form" className="btn btn--primary" disabled={!!saving} data-testid="save-place">
          {saving ? <><Loader2 size={16} className="spin" /> {saving}</> : placeId ? 'Enregistrer' : 'Ajouter le lieu'}
        </button>
      </footer>
    </aside>
  );
}
