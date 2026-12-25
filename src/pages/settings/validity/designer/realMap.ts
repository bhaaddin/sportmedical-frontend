/*
 * The real map of the clinic for the validity e-mails, from OpenStreetMap.
 *
 * The address from Údaje ordinace is looked up once (Nominatim), the map tiles around it are fetched once and put
 * together into one picture in the browser. The e-mail never loads anything from OpenStreetMap: the drawn picture is
 * uploaded with the other pictures when the e-mails are saved. A new address makes a new map (see refreshMap.ts).
 *
 * The OpenStreetMap rules are kept: one look-up per address (remembered in this browser), a few tiles per address
 * (the browser caches them), and the credit "© OpenStreetMap" on the picture.
 */

export type MapState =
  | { state: 'noAddress' }
  | { state: 'loading'; address: string }
  | { state: 'ok'; address: string; label: string }
  | { state: 'notFound'; address: string }
  | { state: 'failed'; address: string; reason: string };

/** The tiles around the clinic put together, and where the clinic is on them (pixels at TILE_ZOOM). */
export interface MapBase {
  address: string;
  image: HTMLCanvasElement;
  px: number;
  py: number;
}

export const TILE_ZOOM = 16;
const TILE = 256;
/** How far the pictures reach from the pin, in pixels at TILE_ZOOM (the e-mails draw them at twice the size). */
const REACH_X = 560;
const REACH_Y = 320;
const TIMEOUT_MS = 15_000;
const GEO_KEY = 'sm.validity.map.geo.v1';
const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
const TILES = 'https://tile.openstreetmap.org';

export const OSM_CREDIT = '© OpenStreetMap';

/** The address as it is looked up: one line, single spaces. */
export const normAddress = (address: string): string => address.replace(/\s+/g, ' ').trim();

interface Geo { lat: number; lon: number; label: string }

function readGeoCache(): Record<string, Geo | null> {
  try {
    const raw = localStorage.getItem(GEO_KEY);
    const parsed: unknown = raw === null ? {} : JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, Geo | null>) : {};
  } catch {
    return {};
  }
}

function writeGeoCache(all: Record<string, Geo | null>): void {
  try {
    // Only the last few addresses are kept: this is a clinic, not a map application.
    const keys = Object.keys(all);
    for (const k of keys.slice(0, Math.max(0, keys.length - 8))) delete all[k];
    localStorage.setItem(GEO_KEY, JSON.stringify(all));
  } catch {
    /* a full or blocked storage only means the next look-up asks again */
  }
}

class MapError extends Error {}

async function fetchWithTimeout(url: string, what: string): Promise<Response> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctl.signal });
    if (res.status === 429) throw new MapError(`služba OpenStreetMap je právě přetížená (${what}). Zkuste to prosím za pár minut.`);
    if (!res.ok) throw new MapError(`služba OpenStreetMap odpověděla chybou ${res.status} (${what}).`);
    return res;
  } catch (error) {
    if (error instanceof MapError) throw error;
    if (ctl.signal.aborted) throw new MapError(`služba OpenStreetMap neodpověděla včas (${what}). Zkontrolujte připojení k internetu a zkuste to znovu.`);
    throw new MapError(`služba OpenStreetMap není dostupná (${what}). Zkontrolujte připojení k internetu, případně zda ji síť ordinace neblokuje.`);
  } finally {
    clearTimeout(timer);
  }
}

async function geocode(address: string): Promise<Geo | null> {
  const cached = readGeoCache();
  if (address in cached) return cached[address] ?? null;
  const url = `${NOMINATIM}?format=jsonv2&limit=1&accept-language=cs&countrycodes=cz,sk&q=${encodeURIComponent(address)}`;
  const res = await fetchWithTimeout(url, 'hledání adresy');
  const rows: unknown = await res.json().catch(() => null);
  if (!Array.isArray(rows)) throw new MapError('služba OpenStreetMap vrátila nečitelnou odpověď (hledání adresy).');
  const first = rows[0] as { lat?: string; lon?: string; display_name?: string } | undefined;
  const lat = Number(first?.lat);
  const lon = Number(first?.lon);
  const geo = first !== undefined && Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon, label: String(first.display_name ?? address) } : null;
  writeGeoCache({ ...cached, [address]: geo });
  return geo;
}

/** The pixel of a place at a zoom (Web Mercator, as the tiles are cut). */
export function lonLatToPixel(lon: number, lat: number, zoom: number): { x: number; y: number } {
  const n = TILE * 2 ** zoom;
  const s = Math.sin((lat * Math.PI) / 180);
  return { x: ((lon + 180) / 360) * n, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n };
}

async function tilesAround(geo: Geo): Promise<{ image: HTMLCanvasElement; px: number; py: number }> {
  const c = lonLatToPixel(geo.lon, geo.lat, TILE_ZOOM);
  const x0 = Math.floor((c.x - REACH_X) / TILE);
  const x1 = Math.floor((c.x + REACH_X) / TILE);
  const y0 = Math.floor((c.y - REACH_Y) / TILE);
  const y1 = Math.floor((c.y + REACH_Y) / TILE);
  const cv = document.createElement('canvas');
  cv.width = (x1 - x0 + 1) * TILE;
  cv.height = (y1 - y0 + 1) * TILE;
  const g = cv.getContext('2d');
  if (g === null) throw new MapError('prohlížeč neumí kreslit obrázky.');
  const jobs: Array<Promise<void>> = [];
  for (let x = x0; x <= x1; x += 1) {
    for (let y = y0; y <= y1; y += 1) {
      jobs.push((async () => {
        const res = await fetchWithTimeout(`${TILES}/${TILE_ZOOM}/${x}/${y}.png`, 'podklad mapy');
        const bitmap = await createImageBitmap(await res.blob());
        g.drawImage(bitmap, (x - x0) * TILE, (y - y0) * TILE);
        bitmap.close();
      })());
    }
  }
  await Promise.all(jobs);
  return { image: cv, px: c.x - x0 * TILE, py: c.y - y0 * TILE };
}

/* One map at a time: the one for the clinic's current address. */
let current: { address: string; base: MapBase | null; state: MapState; run: Promise<MapState> } | null = null;

/** The map of an address, when it is ready (the drawn illustration is used meanwhile and when there is none). */
export function mapBaseFor(address: string): MapBase | null {
  const a = normAddress(address);
  return current !== null && current.address === a ? current.base : null;
}

export function mapStateFor(address: string): MapState {
  const a = normAddress(address);
  if (a === '') return { state: 'noAddress' };
  return current !== null && current.address === a ? current.state : { state: 'loading', address: a };
}

/**
 * Makes the map of the address (once; the same address again is answered at once). Never throws: what went wrong is
 * in the answer, in words for the person in the clinic. `retry` asks again after a failure or a not-found address.
 */
export function ensureMap(address: string, retry = false): Promise<MapState> {
  const a = normAddress(address);
  if (a === '') return Promise.resolve({ state: 'noAddress' });
  const again = retry && current !== null && current.address === a && (current.state.state === 'failed' || current.state.state === 'notFound');
  if (current !== null && current.address === a && !again) return current.run;
  if (again) {
    const cache = readGeoCache();
    if (a in cache && cache[a] === null) { delete cache[a]; writeGeoCache(cache); }
  }
  const entry: NonNullable<typeof current> = { address: a, base: null, state: { state: 'loading', address: a }, run: Promise.resolve<MapState>({ state: 'loading', address: a }) };
  entry.run = (async (): Promise<MapState> => {
    try {
      const geo = await geocode(a);
      if (geo === null) return { state: 'notFound', address: a };
      const t = await tilesAround(geo);
      entry.base = { address: a, ...t };
      return { state: 'ok', address: a, label: geo.label };
    } catch (error) {
      return { state: 'failed', address: a, reason: error instanceof MapError ? error.message : 'neznámá chyba při kreslení mapy.' };
    }
  })().then((s) => { entry.state = s; return s; });
  current = entry;
  return entry.run;
}

/** Forgets the map (tests). */
export const resetMap = (): void => { current = null; };

/**
 * Draws the real map W×H (pixels of the picture; the e-mail shows it at half that size) with the clinic at
 * (pinX, pinY) of the picture, dark when asked, and the OpenStreetMap credit in the corner. The pin is drawn by the caller.
 */
export function drawRealMap(g: CanvasRenderingContext2D, base: MapBase, W: number, H: number, pinX: number, pinY: number, dark: boolean): void {
  const sw = W / 2;
  const sh = H / 2;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  if (dark) g.filter = 'invert(1) hue-rotate(180deg) brightness(0.92) contrast(0.88) saturate(0.7)';
  g.drawImage(base.image, base.px - pinX * sw, base.py - pinY * sh, sw, sh, 0, 0, W, H);
  g.filter = 'none';
  const u = Math.max(1, W / 680);
  const fs = Math.round(11 * u);
  g.font = `500 ${fs}px Arial, Helvetica, sans-serif`;
  const tw = g.measureText(OSM_CREDIT).width;
  const pad = 5 * u;
  g.fillStyle = dark ? 'rgba(20,22,26,.78)' : 'rgba(255,255,255,.82)';
  g.fillRect(W - tw - pad * 2, H - fs - pad * 2, tw + pad * 2, fs + pad * 2);
  g.fillStyle = dark ? '#d7d9dc' : '#33373b';
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.fillText(OSM_CREDIT, W - tw - pad, H - fs / 2 - pad);
}
