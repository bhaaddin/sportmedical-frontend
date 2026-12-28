/*
 * The pictures of the e-mail, drawn in the browser: icons (Phosphor, as sharp PNG at 3x), the round monogram and the
 * map. E-mail programs do not show SVG but they show PNG; the saved e-mail carries these as https pictures (they are
 * uploaded once, see `emailBuild.ts`). Browser only (canvas); the renderer itself never touches this file.
 */
import { hexA } from './colorMath';
import type { IconStyle } from './designModel';
import type { ImageSource } from './emailRender';
import { fontCss } from './emailRender';
import { ICON_DATA } from './iconData';
import { MISSING_STYLE } from '../clinicGaps';
import { drawRealMap, ensureMap, mapBaseFor, mapStateFor } from './realMap';

export interface BrowserImages extends ImageSource {
  /** Resolves when every picture asked for so far is drawn. */
  settled: () => Promise<void>;
}

/** The SVG of one icon in one style (the picture a PNG is drawn from). */
export function iconSvg(name: string, color: string, style: IconStyle): string | null {
  const entry = ICON_DATA[name];
  if (entry === undefined) return null;
  const ring = style === 'soft' || style === 'solid';
  const body = style === 'line' ? entry[2] : entry[1];
  const fillC = style === 'solid' ? '#ffffff' : color;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">${ring ? `<circle cx="128" cy="128" r="128" fill="${style === 'solid' ? color : hexA(color, 0.12)}"/>` : ''}<g fill="${fillC}"${ring ? ' transform="translate(68 68) scale(.47)"' : ''}>${body}</g></svg>`;
}

const FONT_FAMILIES = ['600 78px Archivo', '600 78px Fraunces', '600 78px "Cormorant Garamond"'];

/** Makes the e-mail fonts available to this page (the monogram letters are drawn in them). */
export function ensureEmailFonts(): Promise<void> {
  if (typeof document === 'undefined') return Promise.resolve();
  if (document.getElementById('sm-email-fonts') === null) {
    const style = document.createElement('style');
    style.id = 'sm-email-fonts';
    style.textContent = fontCss(window.location.origin);
    document.head.append(style);
  }
  return Promise.all(FONT_FAMILIES.map((f) => (document.fonts?.load(f) ?? Promise.resolve([])).catch(() => []))).then(() => undefined);
}

/** The red note under the pin of the sample map, in the look of the other missing details. */
function sampleLabel(g: CanvasRenderingContext2D, x: number, top: number): void {
  const lines = ['Ukázka mapy', 'Adresa není nastavená'];
  g.font = '700 34px Arial, sans-serif';
  const w = Math.max(...lines.map((l) => g.measureText(l).width)) + 44;
  g.fillStyle = MISSING_STYLE.backgroundColor;
  g.beginPath();
  g.roundRect(x - w / 2, top, w, 108, 12);
  g.fill();
  g.fillStyle = MISSING_STYLE.color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(l, x, top + 33 + i * 42));
}

export function createBrowserImages(onReadyNow: () => void): BrowserImages {
  let readyTimer: ReturnType<typeof setTimeout> | undefined;
  /** Pictures finish one by one; the caller hears about a burst of them once. */
  const onReady = () => { clearTimeout(readyTimer); readyTimer = setTimeout(onReadyNow, 50); };
  const cache = new Map<string, string>();
  const waiting = new Set<string>();
  let idle: Array<() => void> = [];
  const settle = () => { if (waiting.size === 0) { const run = idle; idle = []; run.forEach((fn) => fn()); } };

  const svgToPng = (key: string, svg: string, size: number): string | null => {
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    if (!waiting.has(key)) {
      waiting.add(key);
      const image = new Image();
      image.onload = () => {
        const cv = document.createElement('canvas');
        cv.width = size;
        cv.height = size;
        cv.getContext('2d')?.drawImage(image, 0, 0, size, size);
        cache.set(key, cv.toDataURL('image/png'));
        waiting.delete(key);
        onReady();
        settle();
      };
      image.onerror = () => { waiting.delete(key); settle(); };
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    }
    return null;
  };

  void ensureEmailFonts().then(() => {
    for (const key of [...cache.keys()]) if (key.startsWith('mono|')) cache.delete(key);
    onReady();
  });

  return {
    icon: (name, color, style) => {
      const svg = iconSvg(name, color, style);
      return svg === null ? null : svgToPng(`${name}|${color}|${style}`, svg, 192);
    },
    monogram: (text, bg, fg, font) => {
      const key = `mono|${text}|${bg}|${fg}|${font}`;
      const hit = cache.get(key);
      if (hit !== undefined) return hit;
      const cv = document.createElement('canvas');
      cv.width = 192;
      cv.height = 192;
      const g = cv.getContext('2d');
      if (g === null) return '';
      g.fillStyle = bg;
      g.beginPath();
      g.arc(96, 96, 96, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = fg;
      g.font = `600 78px ${font}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, 96, 100);
      const url = cv.toDataURL('image/png');
      cache.set(key, url);
      return url;
    },
    map: (accent, dark, W, Hh, pinX, pinY, address) => {
      // The real map of the clinic once it is ready (realMap.ts); until then, and when there is none, a drawn illustration.
      const base = address === undefined ? null : mapBaseFor(address);
      // Not made yet: ask for it once; the caller hears when it is ready, and settled() waits for it (saving a template).
      if (address !== undefined && base === null && mapStateFor(address).state === 'loading') {
        const wait = `real-map|${address}`;
        if (!waiting.has(wait)) {
          waiting.add(wait);
          void ensureMap(address).then((state) => { waiting.delete(wait); if (state.state === 'ok') { for (const k of [...cache.keys()]) if (k.startsWith('map|drawn')) cache.delete(k); onReady(); } settle(); });
        }
      }
      // No address at all: only the live preview asks for a map then, and it says that it is a sample.
      const sample = address !== undefined && address.trim() === '';
      const key = `map|${base !== null ? `real|${base.address}` : sample ? 'sample' : 'drawn'}|${accent}|${dark}|${W}|${Hh}|${pinX}|${pinY}`;
      const hit = cache.get(key);
      if (hit !== undefined) return hit;
      const cv = document.createElement('canvas');
      cv.width = W;
      cv.height = Hh;
      const g = cv.getContext('2d');
      if (g === null) return '';
      if (base !== null) {
        drawRealMap(g, base, W, Hh, pinX, pinY, dark);
      } else {
        const C = dark
          ? { land: '#202328', park: '#233127', water: '#24394a', road: '#33373e', main: '#454a52', mainIn: '#5a6068', block: '#25282e' }
          : { land: '#eeede8', park: '#dde8d3', water: '#c9dbe6', road: '#ffffff', main: '#ffffff', mainIn: '#f3d9a6', block: '#e6e4dd' };
        g.fillStyle = C.land;
        g.fillRect(0, 0, W, Hh);
        let seed = 11;
        const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
        g.fillStyle = C.block;
        for (let i = 0; i < (W * Hh) / 9000; i++) g.fillRect(rnd() * W, rnd() * Hh, 20 + rnd() * 40, 14 + rnd() * 30);
        g.fillStyle = C.park;
        g.fillRect(W * 0.66, Hh * 0.06, W * 0.28, Hh * 0.26);
        g.fillRect(W * 0.05, Hh * 0.68, W * 0.22, Hh * 0.24);
        g.strokeStyle = C.water;
        g.lineWidth = Hh * 0.08;
        g.beginPath();
        g.moveTo(-20, Hh * 0.84);
        g.bezierCurveTo(W * 0.3, Hh * 0.62, W * 0.5, Hh * 1.05, W + 20, Hh * 0.76);
        g.stroke();
        g.lineCap = 'round';
        g.strokeStyle = C.road;
        g.lineWidth = Math.max(4, W / 110);
        for (let x = 20; x < W; x += 54 + rnd() * 26) { g.beginPath(); g.moveTo(x, -10); g.lineTo(x + rnd() * 70 - 35, Hh + 10); g.stroke(); }
        for (let y = 24; y < Hh; y += 52 + rnd() * 24) { g.beginPath(); g.moveTo(-10, y); g.lineTo(W + 10, y + rnd() * 60 - 30); g.stroke(); }
        const main = () => { g.beginPath(); g.moveTo(-10, Hh * 0.36); g.bezierCurveTo(W * 0.35, Hh * 0.26, W * 0.6, Hh * 0.6, W + 10, Hh * 0.46); g.stroke(); };
        g.strokeStyle = C.main;
        g.lineWidth = Math.max(12, W / 40);
        main();
        g.strokeStyle = C.mainIn;
        g.lineWidth = Math.max(3, W / 180);
        main();
      }
      const px = W * pinX;
      const py = Hh * pinY;
      const u = Math.max(1, W / 560);
      g.fillStyle = hexA(accent, 0.16);
      g.beginPath();
      g.arc(px, py, 54 * u, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = hexA(accent, 0.24);
      g.beginPath();
      g.arc(px, py, 26 * u, 0, Math.PI * 2);
      g.fill();
      g.shadowColor = 'rgba(0,0,0,.30)';
      g.shadowBlur = 14 * u;
      g.shadowOffsetY = 6 * u;
      g.fillStyle = accent;
      g.beginPath();
      g.arc(px, py - 34 * u, 24 * u, Math.PI * 0.88, Math.PI * 0.12);
      g.lineTo(px, py);
      g.closePath();
      g.fill();
      g.shadowColor = 'transparent';
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(px, py - 34 * u, 9 * u, 0, Math.PI * 2);
      g.fill();
      if (sample) sampleLabel(g, px, py + 20 * u);
      const url = cv.toDataURL('image/jpeg', 0.86);
      cache.set(key, url);
      return url;
    },
    settled: () => (waiting.size === 0 ? Promise.resolve() : new Promise<void>((resolve) => { idle.push(resolve); })),
  };
}

/** Reads a picture the person chose, scaled down so it stays small enough to upload (and to keep the e-mail light). */
export function readImageFile(file: File, maxSide: number, type: 'image/jpeg' | 'image/png'): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const k = Math.min(1, maxSide / Math.max(image.width, image.height));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(image.width * k));
      cv.height = Math.max(1, Math.round(image.height * k));
      const g = cv.getContext('2d');
      if (g === null) { URL.revokeObjectURL(url); reject(new Error('canvas')); return; }
      if (type === 'image/jpeg') { g.fillStyle = '#ffffff'; g.fillRect(0, 0, cv.width, cv.height); }
      g.drawImage(image, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url);
      resolve(cv.toDataURL(type, 0.86));
    };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
    image.src = url;
  });
}
