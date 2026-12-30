/*
 * The e-mail renderer: a design (state of one kind) plus a context in, the e-mail's HTML out. Pure: no DOM, no
 * canvas, no requests - the pictures come from an `ImageSource` the caller hands in, so the same code draws the live
 * preview (sample client, `mode: 'preview'`) and the e-mail that is saved (`mode: 'template'`, every client detail
 * left as `{{key}}` for the server to fill in).
 *
 * Tables, inline styles, 680 px, Outlook (VML), dark mode (prefers-color-scheme and [data-ogsb]) and the mobile classes
 * come from the owner-approved prototype (Platnost/prototyp/zdroj/editor.template.html) and are kept as they are.
 */
import { hexA, lum, mixHex } from './colorMath';
import { LOGO_H, MOTIFS, answersSwapped, motifOf, plainText, subjectOf } from './designModel';
import type { ButtonOpts, IconStyle, KindDesign, KindId, MotifDef, MotifId, MotifState, SectionState, ShadowId } from './designModel';
import { FONT_FACES } from './fontFaces';
import { redMissing } from '../clinicGaps';

export interface ImageSource {
  /** A PNG data URL of the icon, or null while it is still being drawn (the caller renders again when ready). */
  icon: (name: string, color: string, style: IconStyle) => string | null;
  monogram: (text: string, bg: string, fg: string, font: string) => string;
  /** The clinic's map: the real one of `address` when it is ready, else a drawn illustration. */
  map: (accent: string, dark: boolean, w: number, h: number, pinX: number, pinY: number, address?: string) => string;
}

/** What the parts of an e-mail are drawn with: the same colours, icons, buttons and dark mode in every kind of e-mail. */
export interface RenderKit {
  preview: boolean;
  /** Styles for the dark mode of a mail program; a part adds its own. */
  dark: string[];
  /** The body and the heading typeface. */
  B: string;
  H: string;
  state: MotifState;
  S: (section: string) => SectionState;
  F: (section: string, field: string) => string;
  /** A client detail: the sample in the preview, `{{key}}` in the saved e-mail. */
  D: (key: string) => string;
  /** A piece that is sent only when the detail `key` is known (the server leaves out `<!--if:key-->…<!--/if:key-->`). */
  onlyWith: (key: string, html: string) => string;
  link: (key: string) => string;
  sec: (section: string, inner: string, extra?: string) => string;
  card: (section: string) => string;
  ico: (section: string, slot: string, w?: number, style?: IconStyle | null) => string;
  smallIco: (section: string, slot: string, color: string, w?: number, style?: IconStyle) => string;
  mu: (section: string) => string;
  line: (section: string) => string;
  btnHtml: (section: string, def: ButtonDefaults, label: string, href: string) => string;
  /** How far the shadow of a section's button reaches below it (after `btnHtml`). */
  btnReach: (section: string) => number;
  media: (section: string) => { photo: boolean; css: string; fill: string; base: string };
  vmlFill: (fill: string, h: number, inner: string) => string;
  vmlBg: (src: string, h: number, color: string, inner: string) => string;
  photo: string;
  logo: string;
}

/** An e-mail that is not a validity reminder: its own look and parts; the contact, the footer and the page are the shared ones. */
export interface CustomEmail {
  motif: MotifDef;
  subject: string;
  /** The title of the document, ready to be written, when the subject is not plain text (it has parts). */
  title?: string;
  /** Everything above the contact, as table rows. */
  body: (kit: RenderKit) => string[];
  mobileCss: string;
}

export interface RenderInput {
  kind: KindId;
  design: KindDesign<string>;
  /** Set for the e-mails about an appointment; `kind` and the reminder days then do not matter. */
  custom?: CustomEmail;
  /** `preview` fills the sample data in; `template` leaves every `{{key}}` (and puts the server's links in). */
  mode: 'preview' | 'template';
  /** Sample values for `preview` (ignored by `template`). */
  data: Record<string, string>;
  /** The clinic's name, for the monogram and the logo's alt text. */
  clinicName: string;
  /** Opening hours as rows [days, time]; none = the hours block is left out. */
  hours: ReadonlyArray<readonly [string, string]>;
  /** A Google Maps search address built from the clinic address. */
  mapsUrl: string;
  /**
   * The clinic's address. Empty: the e-mail leaves out the map, the address line and the Navigovat button (they would
   * point nowhere). Left out (older callers, tests): treated as known.
   */
  address?: string;
  /** The web's address (photos and fonts are fetched from `${origin}/email/...`). */
  origin: string;
  images: ImageSource;
  /** Reminder days of all steps (sorted); the plan timeline draws one dot for each. */
  planOffsets: readonly number[];
  /** The reminder this e-mail is drawn for (the timeline's "tento e-mail"). */
  nowOffset: number;
  /** Preview only: draw it as the dark mode of a mail program does. */
  dark?: boolean;
  /** Preview only: sections can be clicked; the value is the outline colour (from the application's theme). */
  outline?: string;
}

export interface ButtonDefaults { style: string; color: string; text: string; bg: string; h: number; fs: number; r: number; weight: number; upper: boolean; wmode: string; w: number; align: string; maxW: number; shadow: string; icon: string; inline?: boolean }

export interface RenderResult {
  subject: string;
  preheader: string;
  html: string;
  /** The size of each section's heading and text as drawn (the font sliders' default). */
  fontBase: Record<string, { head: number; body: number }>;
  /** What each button is when nothing was changed. */
  btnDef: Record<string, ButtonDefaults>;
  /** Timeline cells of the plan block as they read for the reminder `offset` (the e-mail holds `{{plan.casova_osa}}`). */
  planCells: (offset: number) => string;
  /** How many pictures were not ready yet (the result is complete only when 0). */
  missing: number;
}

export const esc = (v: string): string => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] ?? c));
const fillWith = (html: string, data: Record<string, string>): string =>
  String(html).replace(/\{\{\s*([\w.]+)\s*\}\}/g, (m: string, k: string) => (k in data ? esc(data[k] ?? '') : m));
const dayWord = (n: number): string => (n === 1 ? 'den' : n >= 2 && n <= 4 ? 'dny' : 'dní');

const FX_DEF: Record<string, { op: number; blur: number; y: number; spread: number }> = {
  soft: { op: 42, blur: 24, y: 10, spread: 0 }, glow: { op: 62, blur: 34, y: 0, spread: 6 }, lift: { op: 85, blur: 38, y: 30, spread: -14 }, '3d': { op: 50, blur: 0, y: 5, spread: 0 },
};
export const fxOf = (o: { shadow?: ShadowId | string | null; fxOp?: number | null; fxBlur?: number | null; fxY?: number | null; fxSpread?: number | null }) => {
  const d0 = FX_DEF[o.shadow ?? 'soft'] ?? FX_DEF.soft!;
  return { op: o.fxOp ?? d0.op, blur: o.fxBlur ?? d0.blur, y: o.fxY ?? d0.y, spread: o.fxSpread ?? d0.spread };
};

/** The @font-face rules of the e-mail, pointing at the web's own copies. */
export const fontCss = (origin: string): string => FONT_FACES.replace(/__FONTS__/g, `${origin}/email/fonts`);

/** The e-mail's width in the viewer: below this the mobile classes take over. */
const MOBILE_CSS = '@media (max-width:520px){.px{padding-left:24px!important;padding-right:24px!important}.pximg{padding:0 24px!important}.big{font-size:40px!important}.hero{height:300px!important}.stack{display:block!important;width:100%!important;border-left:0!important;border-right:0!important;box-sizing:border-box}.tile{margin-bottom:12px}.big2{font-size:36px!important}.mv{font-size:14.5px!important}.tstub{border-radius:18px 18px 0 0!important;width:100%!important}.tbody{border-radius:0 0 18px 18px!important;border-left:0!important;border-top:2px dashed rgba(0,0,0,.18)!important}.psl{font-size:34px!important;width:52px!important}.vz{border-radius:0!important}.mapbg{padding:20px!important}}';

export function renderEmail(input: RenderInput): RenderResult {
  const { kind, design: kd, mode, images } = input;
  const preview = mode === 'preview';
  const custom = input.custom;
  const id: string = custom === undefined ? kd.design : '';
  const d = custom?.motif ?? MOTIFS[kd.design as MotifId];
  const c = motifOf(kd);
  const col = c.colors;
  const dk = d.dark;
  const B = d.fonts.body;
  const H = d.fonts.head;
  const icol = c.iconColor ?? col.accent;
  const ac = col.accent;
  let missing = 0;
  const fontBase: RenderResult['fontBase'] = {};
  const btnDef: RenderResult['btnDef'] = {};
  const btnFx: Record<string, number> = {};
  const dark: string[] = [];

  const S = (k: string): SectionState => {
    const s = c.sections[k];
    if (s === undefined) throw new Error(`The design has no section "${k}".`);
    return s;
  };
  const photoUrl = (src: string): string => (src.startsWith('/') ? `${input.origin}${src}` : src);
  const photo = photoUrl(c.photo);
  /** A client detail: the sample in the preview, the placeholder in the saved e-mail. */
  const D = (key: string): string => (preview ? esc(input.data[key] ?? '') : `{{${key}}}`);
  const F = (k: string, f: string): string => {
    const raw = S(k).fields[f] ?? '';
    return preview ? fillWith(raw, input.data) : raw;
  };
  const plainF = (k: string, f: string): string => plainText(F(k, f));
  const img = (src: string, w: number, extra = ''): string => `<img src="${src}" width="${w}" height="${w}" alt="" style="display:block;width:${w}px;height:${w}px;border:0;${extra}">`;
  const icon = (name: string, color: string, style: IconStyle): string | null => {
    const src = images.icon(name, color, style);
    if (src === null) missing += 1;
    return src;
  };

  const isDarkBg = (k: string): boolean => lum(S(k).bg) < 0.5;
  const muted = (k: string): string => S(k).muted ?? col.muted;
  const mu = (k: string): string => {
    dark.push(`.m-${k}{color:${lum(S(k).dbg) < 0.5 ? (isDarkBg(k) ? hexA(S(k).dfg, 0.74) : dk.muted) : muted(k)}!important}`);
    return `class="m-${k}" style="color:${isDarkBg(k) ? hexA(S(k).fg, 0.74) : muted(k)}`;
  };
  const secIcol = (k: string): string => S(k).iconColor ?? icol;
  const secStyle = (k: string, fallback?: IconStyle | null): IconStyle => S(k).iconStyle ?? fallback ?? c.iconStyle;
  const headFam = H.split(',')[0] ?? H;
  const scaled = (k: string, html: string): string => {
    let head = 0;
    let body = 0;
    html.replace(/font:([^;"]*)/g, (m: string, decl: string) => {
      const px = Number.parseFloat((/(\d+(?:\.\d+)?)px/.exec(decl) ?? [])[1] ?? '0');
      if (decl.includes(headFam)) head = Math.max(head, px);
      else body = Math.max(body, px);
      return m;
    });
    fontBase[k] = { head: head || 30, body: body || 16 };
    const s = S(k);
    const hf = s.headPx ? s.headPx / fontBase[k].head : 1;
    const bf = s.bodyPx ? s.bodyPx / fontBase[k].body : 1;
    if (hf === 1 && bf === 1) return html;
    return html.replace(/font:([^;"]*)/g, (_m: string, decl: string) => `font:${decl.replace(/(\d+(?:\.\d+)?)px/, (_x: string, n: string) => `${Math.round(Number(n) * (decl.includes(headFam) ? hf : bf) * 10) / 10}px`)}`);
  };
  const line = (k: string): string => (isDarkBg(k) ? hexA(S(k).fg, 0.16) : hexA(col.ink, 0.12));
  dark.push(`.hl{border-color:${dk.line}!important}`);
  const sec = (k: string, inner: string, extra = ''): string => {
    const s = S(k);
    if (s.show === false) return '';
    dark.push(`.s-${k}{background-color:${s.dbg}!important;color:${s.dfg}!important}.f-${k}{color:${s.dfg}!important;border-color:${s.dfg}!important}`);
    return `<tr><td${input.outline === undefined ? '' : ` data-sec="${k}"`} class="s-${k}" bgcolor="${s.bg}" style="background-color:${s.bg};color:${s.fg};${extra}">${scaled(k, inner)}</td></tr>`;
  };
  const card = (k: string): string => {
    const s = S(k);
    if (s.dcard !== undefined) dark.push(`.c-${k}{background-color:${s.dcard}!important}`);
    return s.card ?? '#ffffff';
  };
  const ico = (k: string, slot: string, w = 44, style: IconStyle | null = null): string => {
    const n = S(k).icons[slot];
    if (n === undefined || n === '') return '';
    const src = icon(n, secIcol(k), secStyle(k, style));
    return src === null ? `<span style="display:block;width:${w}px;height:${w}px"></span>` : img(src, w);
  };
  const kick = (k: string, color = col.accent, center = false): string =>
    `<div style="font:600 11px/1.4 ${B};letter-spacing:2.4px;text-transform:uppercase;color:${color}">${center ? '' : `<span style="display:inline-block;width:28px;height:2px;background:${color};vertical-align:middle;margin:-2px 12px 0 0"></span>`}${F(k, 'kicker')}</div>`;

  /* ── links: the server's placeholders in the saved e-mail, `#` in the preview ── */
  const hash = (v: string): string => (preview ? '#' : v);
  const links = {
    book: hash('{{odkaz.objednat}}'),
    answer: (which: 'booked' | 'examined' | 'unsubscribe') => hash(`{{odkaz.odpoved}}?odpoved=${which}`),
    unsub: hash('{{odkaz.odhlasit}}'),
    tel: preview ? `tel:${plainF('contact', 'phone').replace(/[^\d+]/g, '')}` : 'tel:{{klinika.telefon}}',
    mail: preview ? `mailto:${plainF('contact', 'mail')}` : 'mailto:{{klinika.email}}',
    maps: input.mapsUrl.replace(/&(?!amp;)/g, '&amp;'),
  };
  const swapped = answersSwapped(kind);
  const firstAnswer = swapped ? 'examined' : 'booked';
  const secondAnswer = swapped ? 'booked' : 'examined';

  /* ── the one button style of the e-mail ── */
  const btnHtml = (k: string, def: ButtonDefaults, label: string, href: string): string => {
    const own = Object.fromEntries(Object.entries(S(k).b ?? {}).filter(([, v]) => v !== null && v !== undefined)) as ButtonOpts;
    const o = { ...def, ...own } as ButtonDefaults & ButtonOpts & { color2?: string; scolor?: string; fxOp?: number; fxBlur?: number; fxY?: number; fxSpread?: number };
    btnDef[k] = def;
    const style = o.style;
    const colr = o.color ?? def.color;
    const c2 = o.color2 ?? col.ink;
    const tc = o.text ?? (style === 'outline' || style === 'soft' ? colr : style === 'gradient' ? '#ffffff' : def.text);
    const fs = o.fs ?? def.fs;
    const h = Math.max(o.h ?? def.h, fs + 14);
    const lh = fs + 4;
    const pv = Math.max(4, Math.round((h - lh) / 2)) - (style === 'outline' ? 2 : 0);
    const mode2 = o.wmode;
    const W = mode2 === 'full' ? def.maxW : mode2 === 'px' ? Math.min(o.w ?? 280, def.maxW) : null;
    const ls = o.upper ? 'letter-spacing:2px;text-transform:uppercase;' : '';
    const scol = o.scolor ?? colr;
    const fx = fxOf(o);
    const a = fx.op / 100;
    const sh = ({
      none: '',
      soft: `box-shadow:0 ${fx.y}px ${fx.blur}px ${fx.spread}px ${hexA(scol, a)};`,
      glow: `box-shadow:0 0 0 ${Math.max(0, Math.round(fx.spread))}px ${hexA(scol, a * 0.32)},0 ${fx.y}px ${fx.blur}px ${fx.spread}px ${hexA(scol, a)};`,
      lift: `box-shadow:0 ${Math.round(fx.y / 5)}px ${Math.round(fx.blur / 3)}px ${hexA(scol, a * 0.25)},0 ${fx.y}px ${fx.blur}px ${fx.spread}px ${hexA(scol, a)};`,
    } as Record<string, string>)[o.shadow ?? 'none'] ?? '';
    const bottom = o.shadow === '3d' ? `border-bottom:${fx.y}px solid ${o.scolor ?? mixHex(colr, '#000000', 0.2 + a * 0.4)};` : '';
    btnFx[k] = o.shadow && o.shadow !== 'none' && o.shadow !== '3d' ? Math.max(0, fx.y + fx.blur + fx.spread) : 0;
    const soft = mixHex(o.bg, colr, 0.13);
    const bgCss = style === 'fill' ? `background-color:${colr}` : style === 'gradient' ? `background-color:${colr};background-image:linear-gradient(135deg,${colr},${c2})` : style === 'soft' ? `background-color:${soft}` : 'background-color:transparent';
    const bgAttr = style === 'outline' ? '' : `bgcolor="${style === 'soft' ? soft : colr}"`;
    const border = style === 'outline' ? `border:2px solid ${colr};` : '';
    const accentFix = lum(S(k).dbg) < 0.5 && lum(colr) < (style === 'fill' || style === 'gradient' ? 0.2 : 0.25);
    if (style === 'fill' || style === 'gradient') dark.push(`.b-${k}{background-color:${accentFix ? col.accent : colr}!important}`);
    else dark.push(`.bt-${k}{color:${accentFix ? col.accent : colr}!important}`, `.b-${k}{border-color:${accentFix ? col.accent : colr}!important}`);
    const iname = o.icon;
    const isz = fs + 4;
    const isrc = iname ? icon(iname, tc, 'line') : null;
    const icHtml = isrc ? `<img src="${isrc}" width="${isz}" height="${isz}" alt="" style="display:inline-block;width:${isz}px;height:${isz}px;border:0;vertical-align:-${Math.round(fs / 4)}px;margin-right:10px">` : '';
    const labelPlain = plainText(label);
    const vmlW = W ?? Math.min(def.maxW, Math.round(labelPlain.length * fs * 0.6 + 80 + (isrc ? isz + 10 : 0)));
    const vml = `<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${href}" style="height:${h}px;v-text-anchor:middle;width:${vmlW}px" arcsize="${Math.min(50, Math.round(((o.r ?? def.r) / h) * 100))}%" ${style === 'outline' ? `strokecolor="${colr}" strokeweight="2px" fillcolor="${o.bg}"` : `stroke="f" fillcolor="${style === 'soft' ? soft : colr}"`}>${style === 'gradient' ? `<v:fill type="gradient" color="${colr}" color2="${c2}" angle="45"/>` : ''}<w:anchorlock/><center style="color:${tc};font-family:Arial,sans-serif;font-size:${fs}px;font-weight:bold;${o.upper ? 'letter-spacing:2px;' : ''}">${esc(o.upper ? labelPlain.toUpperCase() : labelPlain)}</center></v:roundrect><![endif]-->`;
    const tblAttr = mode2 === 'full' ? 'width="100%"' : def.inline ? '' : `align="${o.align ?? def.align}"`;
    const tblStyle = `border-collapse:separate;${def.inline ? `display:inline-table;margin:6px 8px ${Math.min(60, btnFx[k] ?? 0)}px 0;` : ''}${mode2 === 'px' ? `width:${W}px;` : ''}`;
    const rad = o.r ?? def.r;
    return `${vml}<!--[if !mso]><!--><table role="presentation" cellpadding="0" cellspacing="0" ${tblAttr} style="${tblStyle}"><tr><td class="b-${k}" align="center" ${bgAttr} ${W ? `width="${W}"` : ''} style="border-radius:${rad}px;${bgCss};${border}${bottom}${sh}"><a href="${href}" class="bt-${k}" style="display:block;padding:${pv}px ${W ? 16 : Math.round(fs * 1.9)}px;font:${o.weight ?? def.weight} ${fs}px/${lh}px ${B};${ls}color:${tc};text-decoration:none;border-radius:${rad}px;white-space:nowrap">${icHtml}${label}</a></td></tr></table><!--<![endif]-->`;
  };
  const button = (k: string, { width = 584, align = 'left', upper = false }: { width?: number; align?: string; upper?: boolean } = {}): string =>
    btnHtml(k, {
      style: 'fill', color: S(k).btn ?? col.accent, text: S(k).fg, bg: S(k).bg, h: 56, fs: upper ? 13 : 16, r: d.radius, weight: 600, upper, wmode: align === 'center' ? 'auto' : 'full', w: 320, align, maxW: width, shadow: 'none', icon: '',
    }, F(k, 'text'), links.book);
  const navBtn = (onDark: boolean): string =>
    btnHtml('footer', {
      style: onDark ? 'outline' : 'fill', color: onDark ? '#ffffff' : ac, text: '#ffffff', bg: S('footer').band ?? S('footer').bg, h: 46, fs: 14, r: Math.min(d.radius, 28), weight: 600, upper: false,
      wmode: 'auto', w: 220, align: 'left', maxW: 300, shadow: 'none', icon: S('footer').icons.address ?? '', inline: true,
    }, F('footer', 'nav'), links.maps);

  /* ── hero / photo background ── */
  const GRAD: Record<string, [string, string]> = { h: ['90deg', '90'], v: ['180deg', '0'], d: ['135deg', '45'] };
  const media = (k: string) => {
    const s = S(k);
    const m = s.media ?? 'photo';
    const g1 = s.g1 ?? col.accent;
    const g2 = s.g2 ?? col.ink;
    const mc = s.mcolor ?? col.accent;
    const dir = GRAD[s.gdir ?? 'd'] ?? GRAD.d!;
    return {
      photo: m === 'photo',
      css: m === 'color' ? `background-color:${mc}` : `background-color:${g1};background-image:linear-gradient(${dir[0]},${g1},${g2})`,
      fill: m === 'color' ? `<v:fill type="solid" color="${mc}"/>` : `<v:fill type="gradient" color="${g1}" color2="${g2}" angle="${dir[1]}"/>`,
      base: m === 'color' ? mc : g1,
    };
  };
  const vmlFill = (fill: string, h: number, inner: string): string => `<!--[if gte mso 9]><v:rect xmlns:v="urn:schemas-microsoft-com:vml" fill="true" stroke="false" style="width:680px;height:${h}px">${fill}<v:textbox inset="0,0,0,0"><![endif]--><div>${inner}</div><!--[if gte mso 9]></v:textbox></v:rect><![endif]-->`;
  const vmlBg = (src: string, h: number, color: string, inner: string): string => `<!--[if gte mso 9]><v:rect xmlns:v="urn:schemas-microsoft-com:vml" fill="true" stroke="false" style="width:680px;height:${h}px"><v:fill type="frame" src="${src}" color="${color}"/><v:textbox inset="0,0,0,0"><![endif]--><div>${inner}</div><!--[if gte mso 9]></v:textbox></v:rect><![endif]-->`;
  const center = id === 'motiv2' || id === 'motiv4';
  const r: string[] = [];

  /** Only what the clinic can switch on and off per patient; the reminders have no such parts. */
  const onlyWith = (key: string, html: string): string => (html === '' ? '' : preview ? ((input.data[key] ?? '') === '' ? '' : html) : `<!--if:${key}-->${html}<!--/if:${key}-->`);

  /* ── header ── */
  const hfg = S('header').fg;
  const nameOut = D('klinika.nazev');
  const logoTxt = id === 'motiv4'
    ? `<span class="f-header" style="font:600 17px/1 ${H};letter-spacing:4px;text-transform:uppercase;color:${hfg}">${nameOut}</span>`
    : `<span class="f-header" style="font:${id === 'motiv2' ? `600 21px/1 ${H}` : `800 19px/1 ${H};letter-spacing:-.4px`};color:${hfg}">${(() => {
      const src = icon('lightning', custom === undefined ? col.accent : hfg, 'duo');
      return src ? `<img src="${src}" width="22" height="22" alt="" style="display:inline-block;width:22px;height:22px;border:0;vertical-align:-4px;margin-right:6px">` : '';
    })()}${nameOut}</span>`;
  const lh = Math.max(16, Math.min(160, Math.round(kd.logoH ?? LOGO_H)));
  const lImg = (block: boolean) => `<img src="${photoUrl(kd.logo ?? '')}" alt="${nameOut}" height="${lh}" style="display:${block ? 'block' : 'inline-block'};height:${lh}px;width:auto;${block ? 'max-width:100%;' : ''}border:0">`;
  /* The bare name in the motif's type, without the lightning mark: it stands beside or below a real logo. */
  const nameTxt = (size: number) => `<span class="f-header" style="font:${id === 'motiv4' ? `600 ${size - 3}px/1.15 ${H};letter-spacing:4px;text-transform:uppercase` : id === 'motiv2' ? `600 ${size + 1}px/1.15 ${H}` : `800 ${size}px/1.15 ${H};letter-spacing:-.4px`};color:${hfg}">${nameOut}</span>`;
  const nameSize = Math.max(15, Math.min(26, Math.round(lh * 0.48)));
  const how = kd.logoName ?? 'hide';
  const logo = !kd.logo ? logoTxt
    : how === 'beside'
      ? `<table role="presentation" cellpadding="0" cellspacing="0"${id === 'motiv4' ? ' align="center" style="margin:0 auto"' : ''}><tr><td style="vertical-align:middle;padding-right:12px">${lImg(false)}</td><td style="vertical-align:middle">${nameTxt(nameSize)}</td></tr></table>`
      : how === 'below'
        ? `${lImg(id !== 'motiv4')}<div style="margin-top:8px">${nameTxt(nameSize)}</div>`
        : lImg(id !== 'motiv4');
  if (custom !== undefined) {
    // drawn by the e-mail's own body
  } else if (id === 'motiv4') {
    r.push(sec('header', `<div class="px" style="padding:44px 48px 0;text-align:center">${logo}<div ${mu('header')};font:500 11px ${B};letter-spacing:2.6px;text-transform:uppercase;margin-top:12px">${F('header', 'place')}</div>
      <div class="hl" style="width:56px;border-top:1px solid ${col.accent};margin:26px auto 0;line-height:0;font-size:0">&nbsp;</div></div>`));
  } else {
    r.push(sec('header', `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td class="px" style="padding:26px 48px">${logo}</td><td class="px" align="right" ${mu('header')};padding:26px 48px;font:500 11px ${B};letter-spacing:1.8px;text-transform:uppercase">${F('header', 'place')}</td></tr></table>`,
      id === 'motiv2' ? `border-bottom:1px solid ${line('header')}` : ''));
  }

  /* ── motif 1 ── */
  if (id === 'motiv1') {
    const heroIn = `<div class="px" style="padding:0 48px">${kick('hero')}<div class="big" style="font:800 54px/1.0 ${H};letter-spacing:-1.8px;margin-top:18px;max-width:380px">${F('hero', 'title')}</div></div>`;
    const hm = media('hero');
    r.push(sec('hero', hm.photo
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td class="hero" background="${photo}" bgcolor="${S('hero').bg}" valign="middle" style="background-color:${S('hero').bg};background-image:linear-gradient(90deg,rgba(10,10,12,.94) 0%,rgba(10,10,12,.72) 38%,rgba(10,10,12,0) 78%),url('${photo}');background-size:cover;background-position:68% center;height:360px">${vmlBg(photo, 360, S('hero').bg, heroIn)}</td></tr></table>`
      : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td class="hero" bgcolor="${hm.base}" valign="middle" style="${hm.css};height:360px">${vmlFill(hm.fill, 360, heroIn)}</td></tr></table>`));
    r.push(sec('intro', `<div class="px" style="padding:52px 48px 8px"><div style="font:600 30px/1.2 ${H};letter-spacing:-.6px">${F('intro', 'title')}</div><div ${mu('intro')};font:400 16px/1.7 ${B};margin-top:16px">${F('intro', 'text')}</div></div>`));
    r.push(sec('dates', `<div class="px" style="padding:28px 48px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="c-dates" bgcolor="${card('dates')}" style="background-color:${S('dates').card};border-radius:16px"><tr>
      <td class="stack" width="50%" valign="top" style="padding:26px 0 22px 28px">${ico('dates', 'i1')}<div ${mu('dates')};font:600 11px ${B};letter-spacing:1.6px;text-transform:uppercase;margin:16px 0 6px">${F('dates', 'l1')}</div><div style="font:600 22px/1.2 ${H};letter-spacing:-.3px">${F('dates', 'v1')}</div></td>
      <td class="stack" width="50%" valign="top" style="padding:26px 28px 22px 28px;border-left:1px solid ${line('dates')}">${ico('dates', 'i2')}<div ${mu('dates')};font:600 11px ${B};letter-spacing:1.6px;text-transform:uppercase;margin:16px 0 6px">${F('dates', 'l2')}</div><div style="font:600 22px/1.2 ${H};letter-spacing:-.3px">${F('dates', 'v2')}</div></td></tr>
      <tr><td colspan="2" class="hl" ${mu('dates')};font:400 13px ${B};padding:14px 28px 18px;border-top:1px solid ${line('dates')}">${F('dates', 'hint')}</td></tr></table></div>`));
  }
  /* ── motif 2 ── */
  if (id === 'motiv2') {
    r.push(sec('hero', `<div class="px" style="text-align:center;padding:48px 48px 32px">${kick('hero', col.accent, true)}<div class="big" style="font:400 50px/1.04 ${H};letter-spacing:-1.4px;margin-top:16px">${F('hero', 'title')}</div></div>
      <div style="padding:0 32px">${media('hero').photo ? `<img src="${photo}" width="616" alt="" style="display:block;width:100%;max-width:616px;height:auto;border-radius:300px 300px 10px 10px;border:0">`
        : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate"><tr><td bgcolor="${media('hero').base}" style="${media('hero').css};height:300px;border-radius:300px 300px 10px 10px;font-size:0;line-height:0">&nbsp;</td></tr></table>`}</div>`));
    r.push(sec('dates', `<div style="text-align:center;padding:22px 32px 0"><table role="presentation" align="center" cellpadding="0" cellspacing="0" class="c-dates" bgcolor="${card('dates')}" style="background-color:${S('dates').card};border:1px solid ${line('dates')};border-radius:60px"><tr>
      <td style="padding:10px 6px 10px 16px">${ico('dates', 'i1', 28)}</td><td style="padding:10px 22px 10px 4px;font:400 14px ${B}"><span ${mu('dates')}">${F('dates', 'l1')}</span>&nbsp; <b>${F('dates', 'v1')}</b></td></tr></table></div>`));
    r.push(sec('intro', `<div class="px" style="padding:40px 56px 4px"><div style="font:400 32px/1.2 ${H};letter-spacing:-.6px">${F('intro', 'title')}</div><div ${mu('intro')};font:400 16px/1.75 ${B};margin-top:16px">${F('intro', 'text')}</div></div>`));
  }
  /* ── motif 3 ── */
  if (id === 'motiv3') {
    r.push(sec('hero', `<div class="px" style="padding:30px 48px 34px;border-top:1px solid ${line('hero')}">${kick('hero')}<div class="big" style="font:800 64px/.92 ${H};letter-spacing:-2.6px;margin-top:16px">${F('hero', 'title')}</div></div>`));
    const badge = `<table role="presentation" cellpadding="0" cellspacing="0" align="right"><tr><td class="s-dates" bgcolor="${S('dates').bg}" style="background-color:${S('dates').bg};color:${S('dates').fg};padding:24px 28px;font:400 14px/1.3 ${B}"><div style="font:800 54px/1 ${H};letter-spacing:-2px">${F('dates', 'v2')}</div><div style="margin-top:6px;text-transform:uppercase;letter-spacing:1.6px;font-size:11px;font-weight:600">${F('dates', 'l2')}</div></td><td width="48" style="font-size:0">&nbsp;</td></tr></table>`;
    const dm = media('dates');
    const dIn = `<div style="height:200px;line-height:200px;font-size:0">&nbsp;</div>${badge}`;
    r.push(sec('dates', dm.photo
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td class="hero" background="${photo}" bgcolor="${S('dates').bg}" valign="bottom" style="background-color:${S('dates').bg};background-image:url('${photo}');background-size:cover;background-position:center;height:320px">${vmlBg(photo, 320, S('dates').bg, dIn)}</td></tr></table>`
      : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td class="hero" bgcolor="${dm.base}" valign="bottom" style="${dm.css};height:320px">${vmlFill(dm.fill, 320, dIn)}</td></tr></table>`));
    r.push(sec('intro', `<div class="px" style="padding:48px 48px 4px"><div style="font:800 28px/1.2 ${H};letter-spacing:-.6px">${F('intro', 'title')}</div><div ${mu('intro')};font:400 16px/1.7 ${B};margin-top:16px">${F('intro', 'text')}</div></div>`));
    r.push(sec('steps', `<div class="px" style="padding:30px 48px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="f-steps" style="border-top:2px solid ${S('steps').fg}">
      ${[1, 2].map((i) => `<tr><td valign="top" width="64" class="hl" style="padding:22px 0;border-bottom:1px solid ${line('steps')};font:800 26px/1 ${H};color:${col.accent}">0${i}</td><td valign="top" class="hl" style="padding:22px 0;border-bottom:1px solid ${line('steps')}"><div style="font:600 18px/1.3 ${B}">${F('steps', `t${i}`)}</div><div ${mu('steps')};font:400 14px/1.6 ${B};margin-top:4px">${F('steps', `p${i}`)}</div></td><td valign="top" width="44" align="right" class="hl" style="padding:18px 0;border-bottom:1px solid ${line('steps')}">${ico('steps', `i${i}`, 36)}</td></tr>`).join('')}</table></div>`));
  }
  /* ── motif 4 – Signature ── */
  if (id === 'motiv4') {
    r.push(sec('hero', `<div class="px" style="text-align:center;padding:40px 56px 36px">${kick('hero', col.accent, true)}<div class="big" style="font:500 52px/1.06 ${H};letter-spacing:-.6px;margin-top:18px">${F('hero', 'title')}</div></div>
      <div style="padding:0 96px" class="pximg">${media('hero').photo ? `<img src="${photo}" width="488" alt="" style="display:block;width:100%;max-width:488px;height:auto;border:0">`
        : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td bgcolor="${media('hero').base}" style="${media('hero').css};height:390px;font-size:0;line-height:0">&nbsp;</td></tr></table>`}</div>`));
    r.push(sec('intro', `<div class="px" style="padding:44px 96px 0;text-align:center"><div style="font:500 26px/1.3 ${H}">${F('intro', 'title')}</div><div ${mu('intro')};font:400 15.5px/1.8 ${B};margin-top:14px">${F('intro', 'text')}</div></div>`));
    const cell = (l: string, v: string, i: string, first: boolean): string => `<td class="stack hl" width="50%" align="center" valign="top" style="padding:22px 12px;${first ? `border-right:1px solid ${line('dates')}` : ''}">${ico('dates', i, 36)}<div ${mu('dates')};font:600 10.5px ${B};letter-spacing:2.4px;text-transform:uppercase;margin:${S('dates').icons[i] ? 12 : 0}px 0 8px">${F('dates', l)}</div><div style="font:500 24px/1.2 ${H}">${F('dates', v)}</div></td>`;
    r.push(sec('dates', `<div class="px" style="padding:36px 96px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="hl" style="border-top:1px solid ${line('dates')};border-bottom:1px solid ${line('dates')}"><tr>${cell('l1', 'v1', 'i1', true)}${cell('l2', 'v2', 'i2', false)}</tr></table></div>`));
  }

  /* ── shared parts ── */
  let bookedAt = -1;
  if (custom === undefined) {
  const btnPad = id === 'motiv4' ? 'padding:36px 96px 0' : id === 'motiv2' ? 'padding:36px 48px 0' : 'padding:34px 48px 0';
  const btnInner = button('button', { width: id === 'motiv4' ? 488 : id === 'motiv2' ? 320 : 584, align: id === 'motiv2' ? 'center' : 'left', upper: id === 'motiv4' || id === 'motiv3' });
  r.push(sec('button', `<div class="px" style="${btnPad};text-align:${S('button').b?.align ?? (id === 'motiv2' ? 'center' : 'left')};padding-bottom:${Math.min(70, btnFx.button ?? 0)}px">${btnInner}</div>`));
  bookedAt = r.length;
  r.push('');
  const pt = S('end').portrait;
  const signText = plainF('end', 'sign');
  const initials = (id === 'motiv4' ? signText.replace(/^MUDr\.\s*/, '') : input.clinicName).split(/\s+/).map((w) => w[0] ?? '').join('').slice(0, 2).toUpperCase() || (preview ? '?' : '');
  /* Without a clinic name there are no initials: the preview shows "?", the saved e-mail leaves the round picture out. */
  const ptSrc = pt === 'none' || (initials === '' && (!pt || pt === 'mono')) ? null : !pt || pt === 'mono' ? images.monogram(initials, id === 'motiv4' ? '#1d1b18' : col.accent, id === 'motiv4' ? '#e9dcc7' : '#ffffff', d.fonts.mono) : photoUrl(pt);
  const sign = `<table role="presentation" cellpadding="0" cellspacing="0" ${center ? 'align="center"' : ''}><tr>${ptSrc ? `<td valign="middle" style="padding-right:16px"><img src="${ptSrc}" width="56" height="56" alt="" style="display:block;width:56px;height:56px;border-radius:50%;border:0;object-fit:cover"></td>` : ''}
    <td valign="middle" style="text-align:left"><div style="font:${id === 'motiv4' ? `italic 500 22px/1.2 ${H}` : `600 15px/1.3 ${B}`}">${F('end', 'sign')}</div><div ${mu('end')};font:400 13px/1.4 ${B};margin-top:3px">${F('end', 'role')}</div></td></tr></table>`;
  const endTitle = id === 'motiv4' ? `font:italic 500 30px/1.25 ${H}` : id === 'motiv2' ? `font:400 32px/1.2 ${H};letter-spacing:-.6px` : `font:${id === 'motiv3' ? 800 : 700} 32px/1.15 ${H};letter-spacing:-.8px`;
  r.push(sec('end', `<div class="px" style="padding:56px ${id === 'motiv4' ? 96 : 48}px;${center ? 'text-align:center;' : ''}"><div style="${endTitle}">${F('end', 'title')}</div><div ${mu('end')};font:400 16px/1.7 ${B};margin:16px 0 28px">${F('end', 'text')}</div>${sign}</div>`));
  }
  const serifHead = id === 'motiv2' || id === 'motiv4';
  const smallIco = (k: string, slot: string, color: string, w = 18, style: IconStyle = 'line'): string => {
    const n = S(k).icons[slot];
    const src = n ? icon(n, color === ac ? secIcol(k) : color, S(k).iconStyle === 'line' || !S(k).iconStyle ? style : 'duo') : null;
    return src ? `<img src="${src}" width="${w}" height="${w}" alt="" style="display:inline-block;width:${w}px;height:${w}px;border:0;vertical-align:-4px;margin-right:9px">` : '';
  };
  const title2 = (k: string, ctr = false, size = 30): string => `<div style="font:${serifHead ? `500 ${size}px/1.2 ${H}` : `${id === 'motiv3' ? 800 : 700} ${size - 2}px/1.2 ${H};letter-spacing:-.6px`};${ctr ? 'text-align:center' : ''}">${F(k, 'title')}</div>`;
  const face = (k: string, initialsFrom: string, w: number): string => {
    const p = S(k).portrait;
    if (p === 'none') return '';
    const ini = plainText(initialsFrom).split(/\s+/).map((x) => x[0] ?? '').join('').slice(0, 2).toUpperCase();
    return `<img src="${!p || p === 'mono' ? images.monogram(ini, ac, '#ffffff', d.fonts.mono) : photoUrl(p)}" width="${w}" height="${w}" alt="" style="display:block;width:${w}px;height:${w}px;border-radius:50%;border:0;object-fit:cover">`;
  };

  /* ── "Už máte termín?" – three layouts; the answers lead to the patient's answer page ── */
  const planAll = [...new Set(input.planOffsets)].sort((a, b) => a - b);
  const planList = planAll.length > 0 ? planAll : [-30, -7, 14];
  let planCellsFn: (offset: number) => string = () => '';
  if (custom === undefined) {
    const k = 'booked';
    const L0 = S(k).layout ?? 1;
    const A = col.accent;
    const ink = S(k).fg;
    const tint = card(k);
    const pr = Math.min(d.radius, 28);
    const sh = id === 'motiv2' || id === 'motiv4';
    const I1 = swapped ? 'i2' : 'i1';
    const I2 = swapped ? 'i1' : 'i2';
    const tsize = sh ? 34 : 28;
    const tw = sh ? (id === 'motiv4' ? 500 : 400) : 800;
    const tls = sh ? '-.2px' : '-.7px';
    const pad = id === 'motiv4' ? 96 : 42;
    const cap = (txt: string, color: string, slot?: string): string => `<div style="font:700 11px/1 ${B};letter-spacing:2.2px;text-transform:uppercase;color:${color}">${slot ? smallIco(k, slot, color, 15) : ''}${txt}</div>`;
    const ansLink = (txt: string, color: string, href: string): string => `<a href="${href}" class="m-${k}" style="color:${color};text-decoration:underline;text-underline-offset:3px">${txt}</a>`;
    const icoAt = (slot: string, color: string, style: IconStyle, w: number): string => {
      const n = S(k).icons[slot];
      const src = n ? icon(n, color, style) : null;
      return src ? `<img src="${src}" width="${w}" height="${w}" alt="" style="display:block;width:${w}px;height:${w}px;border:0">` : '';
    };
    const muted0 = isDarkBg(k) ? hexA(ink, 0.74) : muted(k);
    const href1 = links.answer(firstAnswer);
    const href2 = links.answer(secondAnswer);
    const hrefNo = links.answer('unsubscribe');
    const lab = (o: number): string => (o === 0 ? 'v den konce' : o < 0 ? `${-o} ${dayWord(-o)} před` : `${o} ${dayWord(o)} po`);
    const dotLine = mixHex(S(k).bg, ink, 0.18);
    const cells = (now: number): string => planList.map((o) => {
      const done = o < now;
      const cur = o === now;
      const dot = cur ? `<div style="width:16px;height:16px;border-radius:50%;background-color:${A};border:4px solid ${mixHex(S(k).bg, A, 0.25)};margin:0 auto"></div>`
        : `<div style="width:12px;height:12px;border-radius:50%;background-color:${done ? mixHex(S(k).bg, ink, 0.45) : S(k).bg};border:2px solid ${done ? mixHex(S(k).bg, ink, 0.45) : mixHex(S(k).bg, ink, 0.25)};margin:2px auto"></div>`;
      return `<td width="${Math.floor(100 / planList.length)}%" align="center" valign="top" style="padding:0 2px">${dot}<div ${cur ? `class="f-${k}" style="color:${ink}` : mu(k)};font:${cur ? 700 : 500} 12px/1.35 ${B};margin-top:8px">${lab(o)}</div><div ${cur ? `style="color:${A}` : mu(k)};font:400 11px/1.3 ${B};margin-top:2px">${cur ? 'tento e-mail' : done ? 'odesláno' : 'připravujeme'}</div></td>`;
    }).join('');
    planCellsFn = cells;
    let inner = '';
    if (L0 === 1) {
      const tile = (slot: string, label: string, subText: string, primary: boolean, href: string): string => `<td class="stack" width="50%" valign="top" style="padding:6px"><a href="${href}" class="${primary ? '' : `c-${k}`}" style="display:block;text-decoration:none;background-color:${primary ? A : S(k).bg};border:1.5px solid ${primary ? A : line(k)};border-radius:${pr}px;padding:18px 18px 16px">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${S(k).icons[slot] ? `<td width="46" valign="middle">${icoAt(slot, primary ? '#ffffff' : A, primary ? 'line' : 'soft', 36)}</td>` : ''}
          <td valign="middle" style="padding-left:10px"><div class="${primary ? '' : `f-${k}`}" style="font:700 15.5px/1.3 ${B};color:${primary ? '#ffffff' : ink}">${label}</div><div ${primary ? 'style="color:rgba(255,255,255,.82)' : mu(k)};font:400 12.5px/1.4 ${B};margin-top:2px">${subText}</div></td>
          <td width="20" align="right" valign="middle" style="font:600 18px/1 ${B};color:${primary ? '#ffffff' : A}">→</td></tr></table></a></td>`;
      inner = `<div class="px" style="padding:40px ${pad}px 44px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="c-${k}" bgcolor="${tint}" style="background-color:${tint};border-radius:${Math.min(d.radius + 6, 30)}px;border-collapse:separate"><tr><td style="padding:30px 22px 26px">
        <div style="padding:0 6px">${cap(F(k, 'kicker'), A, 'kick')}
        <div class="big2" style="font:${tw} ${tsize}px/1.15 ${H};letter-spacing:${tls};margin-top:12px">${F(k, 'title')}</div>
        <div ${mu(k)};font:400 15px/1.65 ${B};margin-top:10px">${F(k, 'text')}</div></div>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:14px"><tr>${tile(I1, F(k, 'a1'), F(k, 's1'), true, href1)}${tile(I2, F(k, 'a2'), F(k, 's2'), false, href2)}</tr></table>
        <div ${mu(k)};padding:12px 6px 0;font:400 13px/1.5 ${B}">${F(k, 'optq')} ${ansLink(F(k, 'a3'), muted0, hrefNo)}</div>
      </td></tr></table></div>`;
    }
    if (L0 === 2) {
      inner = `<div class="px" style="padding:40px ${pad}px 44px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate"><tr>
        <td class="stack tstub" width="176" valign="middle" align="center" style="background-color:${A};border-radius:${pr}px 0 0 ${pr}px;padding:28px 16px;color:#ffffff">
          <table role="presentation" align="center" cellpadding="0" cellspacing="0"><tr><td>${icoAt(I1, '#ffffff', 'line', 40)}</td></tr></table>
          <div style="font:700 10.5px/1.3 ${B};letter-spacing:2.4px;text-transform:uppercase;color:rgba(255,255,255,.85);margin-top:16px">${F(k, 'stubLabel')}</div>
          <div style="font:${tw} ${sh ? 28 : 24}px/1.1 ${H};font-variant-numeric:lining-nums;color:#ffffff;margin-top:6px">${D('prohlidka.platnost_do')}</div>
          <div style="width:44px;height:0;border-top:1px solid rgba(255,255,255,.4);margin:16px auto 12px"></div>
          <div style="font:700 10.5px/1.3 ${B};letter-spacing:2.4px;text-transform:uppercase;color:#ffffff">${F(k, 'stub')}</div></td>
        <td class="stack tbody c-${k}" valign="middle" bgcolor="${tint}" style="background-color:${tint};border-left:2px dashed ${mixHex(tint, ink, 0.28)};border-radius:0 ${pr}px ${pr}px 0;padding:26px 28px 26px 26px">
          ${cap(F(k, 'ticket'), muted0)}
          <div class="big2" style="font:${tw} ${tsize - 2}px/1.15 ${H};letter-spacing:${tls};margin-top:10px">${F(k, 'title')}</div>
          <div ${mu(k)};font:400 14.5px/1.6 ${B};margin-top:8px">${F(k, 'text')}</div>
          <table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:16px;border-collapse:separate"><tr><td class="f-${k}" style="border:2px solid ${ink};border-radius:${pr}px"><a href="${href1}" class="f-${k}" style="display:block;padding:11px 20px;font:700 14px/18px ${B};color:${ink};text-decoration:none">${smallIco(k, I1, A, 17)}${F(k, 'a1')} →</a></td></tr></table>
          <div ${mu(k)};margin-top:12px;font:400 13px/1.5 ${B}">${ansLink(F(k, 'a2'), muted0, href2)} &nbsp;·&nbsp; ${ansLink(F(k, 'a3'), muted0, hrefNo)}</div></td></tr></table></div>`;
      dark.push(`.tbody{border-left-color:${hexA(S(k).dfg, 0.3)}!important}`);
    }
    if (L0 === 3) {
      const ps = F(k, 'ps').replace(/<u>(.*?)<\/u>/, `<a href="${href1}" style="color:${A};font-weight:600;text-decoration:underline;text-underline-offset:3px">$1</a>`);
      const timeline = kind === 'check' ? '' : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:26px;border-top:1px solid ${line(k)}"><tr><td style="padding-top:20px">
          ${cap(F(k, 'planTitle'), muted0)}
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:18px;background-image:linear-gradient(${dotLine},${dotLine});background-size:${Math.round(100 - 100 / planList.length)}% 2px;background-position:center 8px;background-repeat:no-repeat"><tr>${preview ? cells(input.nowOffset) : '{{plan.casova_osa}}'}</tr></table>
          <div ${mu(k)};font:400 12.5px/1.6 ${B};margin-top:16px;text-align:center">${F(k, 'planNote')} · ${ansLink(F(k, 'a3'), muted0, hrefNo)}</div>
        </td></tr></table>`;
      const noTimeline = kind === 'check' ? `<div ${mu(k)};font:400 12.5px/1.6 ${B};margin-top:22px">${ansLink(F(k, 'a3'), muted0, hrefNo)}</div>` : '';
      inner = `<div class="px" style="padding:40px ${id === 'motiv4' ? 96 : 48}px 46px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
          <td width="74" valign="top" class="psl" style="font:${sh ? '500 italic' : 800} 46px/0.9 ${H};color:${A};letter-spacing:-1px">P.S.</td>
          <td valign="top" style="padding-left:6px"><div style="font:${sh ? '500 italic' : tw} ${sh ? 27 : 22}px/1.3 ${H};letter-spacing:${sh ? '0' : '-.4px'}">${F(k, 'title')}</div>
            <div ${mu(k)};font:400 15.5px/1.7 ${B};margin-top:8px">${ps}</div></td></tr></table>${timeline}${noTimeline}</div>`;
    }
    r[bookedAt] = sec(k, inner);
  }

  if (custom !== undefined) {
    r.push(...custom.body({
      preview, dark, B, H, state: c, S, F, D, onlyWith, link: (key) => hash(`{{${key}}}`), sec, card, ico, smallIco, mu, line, btnHtml, btnReach: (k) => Math.min(60, btnFx[k] ?? 0),
      media, vmlFill, vmlBg, photo, logo,
    }));
  }

  /* ── "Potřebujete poradit?" – four layouts (no address, hours or navigation: those are in the footer) ── */
  const cs2 = S('contact');
  const cl = cs2.layout ?? 1;
  const ccard = card('contact');
  const cfg = cs2.fg;
  const sideKick = (k: string, color = ac): string => `<div style="text-align:center;font:600 11.5px ${B};letter-spacing:2.6px;text-transform:uppercase;color:${color}"><span style="display:inline-block;width:46px;height:1px;background:${color};vertical-align:middle;margin:0 16px 2px 0;opacity:.6"></span>${F(k, 'kicker')}<span style="display:inline-block;width:46px;height:1px;background:${color};vertical-align:middle;margin:0 0 2px 16px;opacity:.6"></span></div>`;
  const leftKick = (k: string): string => `<div style="font:600 11.5px ${B};letter-spacing:2.6px;text-transform:uppercase;color:${ac}"><span style="display:inline-block;width:28px;height:2px;background:${ac};vertical-align:middle;margin:-2px 12px 0 0"></span>${F(k, 'kicker')}</div>`;
  const bigTitle = (k: string, size: number, color = ''): string => `<div class="big2" style="font:${serifHead ? `400 ${size}px/1.1 ${H};letter-spacing:-1px` : `${id === 'motiv3' ? 800 : 700} ${size - 4}px/1.1 ${H};letter-spacing:-1.2px`};${color ? `color:${color};` : ''}">${F(k, 'title')}</div>`;
  const arrow = (color: string, w = 22): string => {
    const n = cs2.icons.arrow;
    const src = n ? icon(n, color === ac ? secIcol('contact') : color, 'line') : null;
    return src ? `<img src="${src}" width="${w}" height="${w}" alt="" style="display:inline-block;width:${w}px;height:${w}px;border:0;vertical-align:middle">` : '';
  };
  const shadow = 'box-shadow:0 10px 28px rgba(40,30,20,.07)';
  const mailNice = F('contact', 'mail').replace(/@(.+)$/, '@<wbr><span style="white-space:nowrap">$1</span>');
  let contact = '';
  if (cl === 1) {
    const ctile = (slot: string, label: string, value: string, href: string): string => `<td class="stack c-contact tile" width="50%" valign="top" bgcolor="${ccard}" style="background-color:${ccard};border:1px solid ${line('contact')};border-radius:${Math.min(d.radius, 26)}px;padding:28px 28px 24px;${shadow}">
      <a href="${href}" style="text-decoration:none;color:${cfg}" class="f-contact">${ico('contact', slot, 60, 'soft')}
      <div style="font:700 19px/1.3 ${B};margin-top:20px">${label}</div><div style="font:400 ${slot === 'mail' ? 16 : 19}px/1.4 ${B};margin-top:6px">${value}</div><div style="margin-top:10px">${arrow(ac)}</div></a></td>`;
    contact = `<div class="px" style="padding:60px 34px 56px">${sideKick('contact')}<div style="text-align:center;margin-top:16px">${bigTitle('contact', 46)}</div>
      <div ${mu('contact')};font:400 17px/1.65 ${B};text-align:center;margin:18px auto 0;max-width:500px">${F('contact', 'text')}</div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:34px;border-collapse:separate;border-spacing:12px 0"><tr>
      ${ctile('phone', F('contact', 'callLabel'), F('contact', 'phone'), links.tel)}${ctile('mail', F('contact', 'writeLabel'), mailNice, links.mail)}</tr></table></div>`;
  }
  if (cl === 2) {
    const tint = mixHex(ccard, ac, 0.1);
    dark.push(`.vz{background-color:${mixHex(dk.alt, ac, 0.14)}!important}`);
    const crow = (slot: string, label: string, value: string, href: string, last: boolean): string => `<tr><td class="hl" style="padding:20px 0;${last ? '' : `border-bottom:1px solid ${line('contact')}`}"><a href="${href}" class="f-contact" style="text-decoration:none;color:${cfg};display:block">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td width="56" valign="middle">${ico('contact', slot, 46, 'soft')}</td>
      <td valign="middle" style="padding-left:14px"><div ${mu('contact')};font:600 10.5px ${B};letter-spacing:1.8px;text-transform:uppercase">${label}</div><div class="mv" style="font:600 17px/1.35 ${B};margin-top:4px">${value}</div></td>
      <td width="30" align="right" valign="middle">${arrow(ac, 20)}</td></tr></table></a></td></tr>`;
    contact = `<div class="px" style="padding:60px 48px 56px">${leftKick('contact')}<div style="margin-top:16px">${bigTitle('contact', 42)}</div>
      <div ${mu('contact')};font:400 16px/1.65 ${B};margin-top:14px;max-width:520px">${F('contact', 'text')}</div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="c-contact" bgcolor="${ccard}" style="background-color:${ccard};border:1px solid ${line('contact')};border-radius:${Math.min(d.radius, 24)}px;margin-top:30px;border-collapse:separate;overflow:hidden;${shadow}"><tr>
      <td class="stack vz" width="38%" valign="middle" bgcolor="${tint}" style="background-color:${tint};padding:34px 20px;text-align:center;border-radius:${Math.min(d.radius, 24)}px 0 0 ${Math.min(d.radius, 24)}px">
        ${cs2.portrait === 'none' ? '' : `<table role="presentation" align="center" cellpadding="0" cellspacing="0"><tr><td>${face('contact', F('contact', 'person'), 96)}</td></tr></table>`}
        <div style="font:${serifHead ? `italic 500 24px/1.2 ${H}` : `700 18px/1.3 ${B}`};margin-top:16px">${F('contact', 'person')}</div><div ${mu('contact')};font:400 13px/1.5 ${B};margin-top:6px">${F('contact', 'role')}</div></td>
      <td class="stack" width="62%" valign="middle" style="padding:6px 28px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${crow('phone', F('contact', 'callLabel'), F('contact', 'phone'), links.tel, false)}${crow('mail', F('contact', 'writeLabel'), mailNice, links.mail, true)}</table></td></tr></table></div>`;
  }
  // The accent of an appointment e-mail is deep: on the dark panels it needs a lighter shade to be read.
  const onBand = custom !== undefined && lum(ac) < 0.5 ? mixHex(ac, '#ffffff', 0.55) : ac;
  if (cl === 3) {
    const band = cs2.band ?? '#10242e';
    const soft = 'rgba(255,255,255,.68)';
    const dcol = (slot: string, label: string, value: string, href: string, first: boolean): string => `<td class="stack" width="50%" valign="top" style="padding:8px 26px;${first ? 'border-right:1px solid rgba(255,255,255,.14)' : ''};text-align:center"><a href="${href}" style="text-decoration:none;color:#ffffff;display:block">
      <table role="presentation" align="center" cellpadding="0" cellspacing="0"><tr><td>${ico('contact', slot, 58, 'solid')}</td></tr></table>
      <div style="font:600 10.5px ${B};letter-spacing:2px;text-transform:uppercase;color:${soft};margin-top:18px">${label}</div>
      <div style="font:${serifHead ? `500 ${slot === 'mail' ? 19 : 28}px/1.25 ${H}` : `700 ${slot === 'mail' ? 16 : 24}px/1.3 ${H}`};margin-top:8px;word-break:break-word">${value}</div>
      <div style="margin-top:12px">${arrow(onBand, 22)}</div></a></td>`;
    contact = `<div class="px" style="padding:52px 40px 56px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate"><tr><td bgcolor="${band}" style="background-color:${band};color:#ffffff;border-radius:${Math.min(d.radius, 28)}px;padding:56px 24px 48px">
      ${sideKick('contact', onBand)}<div style="text-align:center;margin-top:16px">${bigTitle('contact', 46, '#ffffff')}</div>
      <div style="font:400 16px/1.65 ${B};color:${soft};text-align:center;margin:16px auto 0;max-width:460px">${F('contact', 'text')}</div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:40px"><tr>${dcol('phone', F('contact', 'callLabel'), F('contact', 'phone'), links.tel, true)}${dcol('mail', F('contact', 'writeLabel'), mailNice, links.mail, false)}</tr></table>
      </td></tr></table></div>`;
  }
  if (cl === 4) {
    const bub = ccard;
    const rr = '22px';
    const reply = (slot: string, label: string, value: string, href: string): string => `<tr><td align="right" style="padding-top:10px"><table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:separate"><tr><td class="fb" bgcolor="${ac}" style="background-color:${ac};border-radius:${rr} ${rr} 6px ${rr};padding:14px 20px">
      <a href="${href}" style="text-decoration:none;color:#ffffff;display:block;font:400 13px/1.4 ${B}">${(() => {
        const n = cs2.icons[slot];
        const src = n ? icon(n, '#ffffff', 'line') : null;
        return src ? `<img src="${src}" width="18" height="18" alt="" style="display:inline-block;width:18px;height:18px;border:0;vertical-align:-4px;margin-right:8px">` : '';
      })()}<b style="font-size:14px">${label}</b><br><span style="opacity:.85">${value}</span></a></td></tr></table></td></tr>`;
    dark.push(`.fb{background-color:${ac}!important}`);
    contact = `<div class="px" style="padding:60px 48px 56px">${leftKick('contact')}<div style="margin-top:16px">${bigTitle('contact', 42)}</div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:32px;border-collapse:separate"><tr>
      ${cs2.portrait === 'none' ? '' : `<td valign="bottom" width="62" style="padding-right:12px">${face('contact', F('contact', 'person'), 50)}</td>`}
      <td valign="bottom"><div ${mu('contact')};font:600 12px ${B};margin:0 0 8px 6px">${F('contact', 'person')} <span style="font-weight:400">· ${F('contact', 'role')}</span></div>
        <table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:separate;max-width:440px"><tr><td class="c-contact" bgcolor="${bub}" style="background-color:${bub};border:1px solid ${line('contact')};border-radius:${rr} ${rr} ${rr} 6px;padding:18px 22px;font:400 16px/1.6 ${B}">${F('contact', 'bubble')}</td></tr></table></td></tr></table>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:6px">${reply('phone', F('contact', 'callLabel'), F('contact', 'phone'), links.tel)}${reply('mail', F('contact', 'writeLabel'), F('contact', 'mail'), links.mail)}</table></div>`;
  }
  r.push(sec('contact', contact));

  /* ── footer – "Kde nás najdete": map, address, hours, navigation, company, unsubscribe ── */
  const fs = S('footer');
  const fl = fs.layout ?? 1;
  const fcard = card('footer');
  const hoursTable = (color: string, mutedStyle: string, w = '100%'): string => (input.hours.length === 0 ? '' : `<table role="presentation" width="${w}" cellpadding="0" cellspacing="0">${input.hours.map(([day, time], i) =>
    `<tr><td style="padding:7px 0;font:400 13.5px ${B};${mutedStyle}${i < input.hours.length - 1 ? `;border-bottom:1px dotted ${hexA(color, 0.22)}` : ''}">${esc(day)}</td><td align="right" class="ht" style="padding:7px 0;font:600 13.5px ${B};color:${color}${i < input.hours.length - 1 ? `;border-bottom:1px dotted ${hexA(color, 0.22)}` : ''}">${esc(time)}</td></tr>`).join('')}</table>`);
  dark.push(`.ht{color:${S('footer').dfg}!important}`);
  const capsLabel = (k: string, txt: string, extra = ''): string => `<div ${mu(k)};font:600 10.5px ${B};letter-spacing:2px;text-transform:uppercase;${extra}">${txt}</div>`;
  const hoursBlock = (k: string, size: number, color: string, mutedStyle = '', labelExtra = 'margin-bottom:4px'): string => (input.hours.length === 0 ? '' : `${capsLabel(k, smallIco('footer', 'hours', ac, size) + F('footer', 'hoursTitle'), labelExtra)}${hoursTable(color, mutedStyle)}`);
  /* Only the reminders can be unsubscribed; an e-mail about the patient's own appointment cannot. */
  const unsub = (attrs: string): string => (custom === undefined ? `<br><a href="${links.unsub}" ${attrs}>${F('footer', 'unsub')}</a>` : '');
  const legal = (ctr = true): string => `<div class="hl" style="border-top:1px solid ${line('footer')};margin:36px 0 18px;line-height:0;font-size:0">&nbsp;</div>
    <div ${mu('footer')};font:400 12px/1.65 ${B};${ctr ? 'text-align:center' : ''}"><b>${F('footer', 'company')}</b><br>${F('footer', 'legal')}${unsub(`${mu('footer')};text-decoration:underline"`)}</div>`;
  const addr = (k: string, size = 16): string => `<div style="font:600 ${size}px/1.5 ${B}">${smallIco(k, 'address', ac, 20)}${F(k, 'address')}</div>`;
  const parkText = (k: string, style: string): string => {
    const html = `<div ${style};font:400 13.5px/1.6 ${B};margin-top:12px">${smallIco(k, 'parking', ac, 18)}${F(k, 'parking')}</div>`;
    return custom === undefined ? html : onlyWith('klinika.parkovani', html);
  };
  /* How to find the entrance: only the appointment e-mails have it, and only when the clinic wrote it. */
  const way = (k: string, style: () => string): string => {
    if (plainF(k, 'way') === '') return '';
    const html = `<div ${style()};font:400 13.5px/1.6 ${B};margin-top:12px">${F(k, 'way')}</div>`;
    return /klinika\.vchod/.test(S(k).fields.way ?? '') ? onlyWith('klinika.vchod', html) : html;
  };
  const park = (k: string): string => `${way(k, () => mu(k))}${parkText(k, mu(k))}`;
  const mapAlt = preview ? esc(`Mapa – ${plainF('footer', 'address')}`) : 'Mapa – {{klinika.adresa}}';
  /* Without an address the e-mail has nothing to show on a map or to navigate to: map, address line and button are left out.
     The live preview keeps their place, with a drawn map marked as a sample, so that the layouts can be told apart. */
  const hasAddr = preview || input.address === undefined || input.address.trim() !== '';
  const mapImg = (w: number, h: number, px: number, py: number, dk = !!input.dark): string => images.map(ac, dk, w, h, px, py, input.address);
  const addrIf = (k: string, size?: number): string => (hasAddr ? addr(k, size) : '');
  const navIf = (onDark: boolean, wrap: (b: string) => string): string => (hasAddr ? wrap(navBtn(onDark)) : '');
  /* "Kudy k nám" with its heading only when there is something under it; the live preview keeps the place and marks what is missing. */
  const parks = plainF('footer', 'parking') !== '';
  const ways = custom !== undefined && plainF('footer', 'way') !== '';
  const withPlace = (html: string): string => {
    if (hasAddr || (fl !== 5 && input.hours.length > 0)) return html;
    if (fl === 5 || (!parks && !ways)) return '';
    if (custom === undefined || (ways && !/klinika\.vchod/.test(S('footer').fields.way ?? ''))) return html;
    return onlyWith('klinika.cesta', html);
  };
  let foot = '';
  if (fl === 1) {
    foot = `${hasAddr ? `<a href="${links.maps}"><img src="${mapImg(1360, 560, 0.5, 0.56)}" width="680" alt="${mapAlt}" style="display:block;width:100%;max-width:680px;height:auto;border:0"></a>` : ''}
      <div class="px" style="padding:40px 48px 44px">${withPlace(`${title2('footer', false, 28)}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:22px"><tr>
        <td class="stack" width="52%" valign="top" style="padding-right:28px">${addrIf('footer')}${park('footer')}${navIf(false, (b) => `<div style="margin-top:20px">${b}</div>`)}</td>
        <td class="stack" width="48%" valign="top" style="padding-top:4px">${hoursBlock('footer', 16, S('footer').fg, '', 'margin-bottom:6px')}</td></tr></table>`)}${legal()}</div>`;
  }
  if (fl === 2) {
    const mp = hasAddr ? mapImg(1360, 920, 0.74, 0.5) : '';
    dark.push('.c-footer{box-shadow:0 18px 40px rgba(0,0,0,.45)!important}');
    const cardHtml = `<table role="presentation" class="stack c-footer" width="330" cellpadding="0" cellspacing="0" bgcolor="${fcard}" style="background-color:${fcard};border-radius:${Math.min(d.radius, 18)}px;box-shadow:0 18px 40px rgba(20,20,20,.18);border-collapse:separate"><tr><td style="padding:28px 28px 26px">
      ${capsLabel('footer', F('footer', 'title'), `color:${ac};margin-bottom:12px`)}${addrIf('footer', 15)}
      <div style="margin-top:18px">${hoursBlock('footer', 15, S('footer').fg)}</div>${park('footer')}
      ${navIf(false, (b) => `<div style="margin-top:18px">${b}</div>`)}</td></tr></table>`;
    foot = hasAddr
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td class="mapbg" background="${mp}" bgcolor="${fs.bg}" valign="middle" style="background-image:url('${mp}');background-size:cover;background-position:center;background-color:${fs.bg};padding:40px 40px">
      ${vmlBg(mp, 460, fs.bg, cardHtml)}</td></tr></table><div class="px" style="padding:0 48px 44px">${legal()}</div>`
      : `${withPlace(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td bgcolor="${fs.bg}" valign="middle" style="background-color:${fs.bg};padding:40px 40px">${cardHtml}</td></tr></table>`)}<div class="px" style="padding:0 48px 44px">${legal()}</div>`;
  }
  if (fl === 3) {
    foot = `<div class="px" style="padding:52px 48px 44px">${withPlace(`${title2('footer', false, 28)}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="c-footer" bgcolor="${fcard}" style="background-color:${fcard};border-radius:${Math.min(d.radius, 18)}px;margin-top:22px;border:1px solid ${line('footer')};border-collapse:separate"><tr>
      ${hasAddr ? `<td class="stack" width="50%" valign="top" style="padding:10px"><a href="${links.maps}"><img src="${mapImg(600, 720, 0.5, 0.5)}" width="290" alt="Mapa" style="display:block;width:100%;max-width:290px;height:auto;border:0;border-radius:${Math.min(d.radius, 12)}px"></a></td>` : ''}
      <td class="stack" width="${hasAddr ? '50%' : '100%'}" valign="top" style="padding:22px 24px 22px ${hasAddr ? '14px' : '24px'}">${addrIf('footer', 15)}
        <div style="margin-top:18px">${hoursBlock('footer', 15, S('footer').fg)}</div>${park('footer')}
        ${navIf(false, (b) => `<div style="margin-top:16px">${b}</div>`)}</td></tr></table>`)}${legal()}</div>`;
  }
  if (fl === 4) {
    const band = fs.band ?? '#10242e';
    const soft = 'rgba(255,255,255,.64)';
    const wIco = (slot: string, w: number): string => smallIco('footer', slot, onBand, w);
    foot = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td bgcolor="${band}" style="background-color:${band};color:#ffffff"><div class="px" style="padding:60px 48px 44px;text-align:center">
      ${withPlace(`<div style="font:600 11px ${B};letter-spacing:2.6px;text-transform:uppercase;color:${onBand}">${F('footer', 'title')}</div>
      ${hasAddr ? `<div style="font:${serifHead ? `500 30px/1.3 ${H}` : `700 24px/1.35 ${H};letter-spacing:-.4px`};margin:14px auto 0;max-width:480px">${F('footer', 'address')}</div>
      <div style="padding:30px 0 0"><a href="${links.maps}"><img src="${mapImg(1120, 480, 0.5, 0.56, true)}" width="560" alt="Mapa" style="display:block;width:100%;max-width:560px;height:auto;border:0;margin:0 auto;border-radius:${Math.min(d.radius, 16)}px"></a></div>` : ''}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:30px;text-align:left"><tr>
        <td class="stack" width="50%" valign="top" style="padding:0 22px 0 0">${input.hours.length === 0 ? '' : `<div style="font:600 10.5px ${B};letter-spacing:2px;text-transform:uppercase;color:${soft};margin-bottom:4px">${wIco('hours', 15)}${F('footer', 'hoursTitle')}</div>${hoursTable('#ffffff', `color:${soft}`)}`}</td>
        <td class="stack" width="50%" valign="top" style="padding:0 0 0 22px">${custom === undefined ? `<div style="font:400 13.5px/1.6 ${B};color:${soft}">${wIco('parking', 18)}${F('footer', 'parking')}</div>` : `${way('footer', () => `style="color:${soft}`)}${parkText('footer', `style="color:${soft}`)}`}${navIf(true, (b) => `<div style="margin-top:16px">${b}</div>`)}</td></tr></table>`)}
      <div style="border-top:1px solid rgba(255,255,255,.14);margin:40px 0 18px;line-height:0;font-size:0">&nbsp;</div>
      <div style="font:400 12px/1.65 ${B};color:${soft}"><b style="color:#ffffff">${F('footer', 'company')}</b><br>${F('footer', 'legal')}${unsub(`style="color:${soft};text-decoration:underline"`)}</div></div></td></tr></table>`;
  }
  if (fl === 5) {
    foot = `<div class="px" style="padding:44px 48px 40px;text-align:center">${withPlace(`${title2('footer', true, 26)}
      ${hasAddr ? `<div style="margin-top:14px">${addr('footer', 15)}</div>` : ''}${navIf(false, (b) => `<div style="margin-top:16px">${b}</div>`)}`)}${legal()}</div>`;
  }
  r.push(sec('footer', foot));

  dark.push(`.pg{background-color:${dk.page}!important}.pp{background-color:${dk.paper}!important;color:${dk.ink}!important}`);
  const darkCss = dark.join('');
  const subjectText = custom?.subject ?? subjectOf(input.kind, input.design as KindDesign);
  const subjectPlain = preview ? plainText(fillWith(subjectText, input.data)) : subjectText;
  const pre = plainText(preview ? fillWith(c.preheader ?? '', input.data) : (c.preheader ?? ''));
  const pick = input.outline;
  const interactive = pick === undefined ? '' : `[data-sec]{cursor:pointer}[data-sec]:hover{outline:3px dashed ${pick};outline-offset:-3px}[data-sec].sel{outline:3px solid ${pick};outline-offset:-3px}`;
  const rows = preview ? redMissing(r.join('')) : r.join(''); // the marks are for the clinic's eyes, never in the saved e-mail
  const html = `<!doctype html><html lang="cs" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"${input.dark ? ' class="force-dark"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${custom?.title ?? esc(subjectPlain)}</title>
<!--[if mso]><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><style>*{font-family:Arial,Helvetica,sans-serif!important}</style><![endif]-->
<style>${fontCss(input.origin)}
body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{-ms-interpolation-mode:bicubic}a{text-decoration:none}
${interactive}
${MOBILE_CSS}${custom?.mobileCss ?? ''}
@media (prefers-color-scheme:dark){${darkCss}}
${darkCss.replace(/(^|\})\s*\./g, '$1html.force-dark .')}
${darkCss.replace(/(^|\})\s*\./g, '$1[data-ogsb] .')}</style></head>
<body class="pg" style="margin:0;padding:0;background-color:${col.page}"><div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${esc(pre)}${'&#847;&zwnj;&nbsp;'.repeat(40)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="pg" bgcolor="${col.page}" style="background-color:${col.page}"><tr><td align="center" style="padding:28px 10px">
<!--[if mso]><table role="presentation" width="680" cellpadding="0" cellspacing="0" align="center"><tr><td><![endif]-->
<table role="presentation" width="680" cellpadding="0" cellspacing="0" class="pp" style="width:100%;max-width:680px;background-color:${col.paper};color:${col.ink};font-family:${B};border-radius:4px;overflow:hidden">${rows}</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
  return { subject: subjectPlain, preheader: pre, html, fontBase, btnDef, planCells: planCellsFn, missing };
}
