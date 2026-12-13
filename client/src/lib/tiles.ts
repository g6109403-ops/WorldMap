import L from 'leaflet';
import { MAX_ZOOM } from './basemaps.ts';

export { MAX_ZOOM, TILES, resolveBasemap, type TileDef, type TileKey } from './basemaps.ts';

// ---------------------------------------------------------------------------------------------
// Couche de tuiles avec nouvelles tentatives
// ---------------------------------------------------------------------------------------------

/** Délais (ms) entre les tentatives d'une tuile en échec : 4 essais au maximum, puis attente d'un signal. */
export const RETRY_DELAYS = [1000, 2500, 6000];
/** Intervalle minimal entre deux relances automatiques des zones en échec (déplacement de la carte). */
const SWEEP_INTERVAL_MS = 20_000;

interface WmTile extends HTMLImageElement {
  _wmUrl?: string;
  _wmKey?: string;
  _wmTries?: number;
  _wmTimer?: number;
  _wmFailed?: boolean;
}

interface LeafletTile {
  el: WmTile;
  coords: L.Coords;
  loaded?: number;
  current: boolean;
}

export interface TileStatus {
  pending: number;
  failed: number;
}

/**
 * TileLayer Leaflet qui :
 *  - retente une tuile en échec (erreur HTTP ou coupure réseau) avec un délai croissant et aléatoire ;
 *  - ne retente jamais une tuile qui n'est plus affichée (aucune requête inutile) ;
 *  - garde la liste des tuiles en échec définitif pour les relancer au retour du réseau,
 *    lors d'un déplacement (au plus toutes les 20 s) ou à la demande (bouton « Réessayer ») ;
 *  - émet `wmstatus` à chaque changement (tuiles en attente / en échec) et `wmfailure` à chaque échec.
 */
export class ReliableTileLayer extends L.TileLayer {
  private lastSweep = 0;
  private statusFrame = 0;

  private get tiles(): Record<string, LeafletTile> {
    return (this as any)._tiles;
  }

  private isCurrent(tile: WmTile): boolean {
    return !!tile._wmKey && this.tiles?.[tile._wmKey]?.el === tile;
  }

  createTile(coords: L.Coords, done: L.DoneCallback): HTMLElement {
    const tile = super.createTile(coords, done) as WmTile;
    tile._wmUrl = tile.src;
    tile._wmKey = (this as any)._tileCoordsToKey(coords);
    tile._wmTries = 0;
    return tile;
  }

  // Méthodes internes de Leaflet surchargées (liées par createTile au moment de la création de la tuile)
  _tileOnLoad(done: L.DoneCallback, tile: WmTile) {
    if (tile._wmFailed) tile._wmFailed = false;
    (L.TileLayer.prototype as any)._tileOnLoad.call(this, done, tile);
    this.emitStatus();
  }

  _tileOnError(done: L.DoneCallback, tile: WmTile, e: Error) {
    if (!this.isCurrent(tile)) return; // tuile retirée entre-temps : rien à faire
    const tries = tile._wmTries ?? 0;
    const retry = tries < RETRY_DELAYS.length && navigator.onLine !== false;
    this.fire('wmfailure', { tile, final: !retry });
    if (!this.isCurrent(tile)) return; // un écouteur a pu retirer la couche (bascule de secours)
    if (retry) {
      tile._wmTries = tries + 1;
      const delay = RETRY_DELAYS[tries] * (0.8 + Math.random() * 0.4);
      tile._wmTimer = window.setTimeout(() => {
        tile._wmTimer = undefined;
        if (this.isCurrent(tile) && this._map) tile.src = tile._wmUrl!;
      }, delay);
      return;
    }
    tile._wmFailed = true;
    (L.TileLayer.prototype as any)._tileOnError.call(this, done, tile, e);
    this.emitStatus();
  }

  /** Relance toutes les tuiles affichées en échec définitif. Renvoie le nombre de tuiles relancées. */
  retryFailed(): number {
    let n = 0;
    for (const t of Object.values(this.tiles ?? {})) {
      const tile = t.el;
      if (!tile._wmFailed) continue;
      tile._wmFailed = false;
      tile._wmTries = 0;
      t.loaded = undefined; // la tuile redevient « en attente » pour Leaflet
      tile.src = tile._wmUrl!;
      n++;
    }
    this.lastSweep = Date.now();
    if (n) this.emitStatus();
    return n;
  }

  status(): TileStatus {
    let pending = 0;
    let failed = 0;
    for (const t of Object.values(this.tiles ?? {})) {
      if (t.el._wmFailed) failed++;
      else if (!t.loaded) pending++;
    }
    return { pending, failed };
  }

  private emitStatus = () => {
    cancelAnimationFrame(this.statusFrame);
    this.statusFrame = requestAnimationFrame(() => this.fire('wmstatus', this.status()));
  };

  private onOnline = () => this.retryFailed();

  private onMoveEnd = () => {
    if (Date.now() - this.lastSweep > SWEEP_INTERVAL_MS && this.status().failed) this.retryFailed();
  };

  private onTileGone = (e: L.LeafletEvent) => {
    const tile = (e as L.TileEvent).tile as WmTile;
    if (tile._wmTimer) clearTimeout(tile._wmTimer);
    tile._wmTimer = undefined;
    this.emitStatus();
  };

  onAdd(map: L.Map): this {
    super.onAdd(map);
    window.addEventListener('online', this.onOnline);
    map.on('moveend', this.onMoveEnd);
    this.on('tileloadstart', this.emitStatus);
    this.on('tileunload tileabort', this.onTileGone);
    return this;
  }

  onRemove(map: L.Map): this {
    window.removeEventListener('online', this.onOnline);
    map.off('moveend', this.onMoveEnd);
    this.off('tileloadstart', this.emitStatus);
    this.off('tileunload tileabort', this.onTileGone);
    for (const t of Object.values(this.tiles ?? {})) if (t.el._wmTimer) clearTimeout(t.el._wmTimer);
    cancelAnimationFrame(this.statusFrame);
    super.onRemove(map);
    return this;
  }
}

/** Options communes : fluidité pendant les zooms et limitation des requêtes inutiles. */
export function tileOptions(nativeZoom: number, extra: L.TileLayerOptions = {}): L.TileLayerOptions {
  return {
    maxZoom: MAX_ZOOM,
    maxNativeZoom: nativeZoom,
    // Pendant un zoom animé, on ne charge pas les niveaux intermédiaires : seules les tuiles
    // du niveau final sont demandées (moins de requêtes abandonnées lors des zooms rapides).
    updateWhenZooming: false,
    updateInterval: 150,
    // Garde davantage de tuiles autour de la vue : un aller-retour ne recharge rien.
    keepBuffer: 3,
    ...extra,
  };
}
