/*
 * The e-mail designer's data: what the four e-mails (before / on / after the end of validity, and the check after a
 * pause) may look like, the four motifs and what every section of them can be set to. `KindDesign` is exactly what is
 * saved as `designJson`; everything else here is fixed configuration. Pure, no React and no browser.
 *
 * Ported from the owner-approved prototype (Platnost/prototyp/zdroj/editor.template.html); the wording is Czech.
 */
import { lum, mixHex } from './colorMath';

import type { ValidityTemplate } from '../../../../api/validity';
export type KindId = 'before' | 'on' | 'after' | 'check';
export const KIND_IDS: readonly KindId[] = ['before', 'on', 'after', 'check'];
export const KIND_TAB: Record<KindId, string> = { before: 'Před koncem', on: 'V den konce', after: 'Po konci', check: 'Kontrola' };
export const KIND_ABOUT: Record<KindId, string> = {
  before: 'Před koncem platnosti',
  on: 'V den konce platnosti',
  after: 'Po konci platnosti',
  check: 'Kontrola po pauze: „Proběhla už prohlídka?“',
};

export type MotifId = 'motiv1' | 'motiv2' | 'motiv3' | 'motiv4';
export const MOTIF_IDS: readonly MotifId[] = ['motiv1', 'motiv2', 'motiv3', 'motiv4'];
export type IconStyle = 'duo' | 'soft' | 'solid' | 'line';
export const ICON_STYLES: Record<IconStyle, string> = { duo: 'Dvoubarevné', soft: 'V jemném kroužku', solid: 'V plném kroužku', line: 'Čárové' };
export type ShadowId = 'none' | 'soft' | 'glow' | 'lift' | '3d';

/** Every setting of the one button the e-mail has ("Vybrat termín" and "Navigovat" share the same set). */
export interface ButtonOpts {
  style?: 'fill' | 'gradient' | 'soft' | 'outline' | null;
  color?: string | null;
  color2?: string | null;
  text?: string | null;
  scolor?: string | null;
  h?: number | null;
  fs?: number | null;
  w?: number | null;
  wmode?: 'auto' | 'full' | 'px' | null;
  align?: 'left' | 'center' | 'right' | null;
  r?: number | null;
  weight?: number | null;
  upper?: boolean | null;
  shadow?: ShadowId | null;
  fxOp?: number | null;
  fxBlur?: number | null;
  fxY?: number | null;
  fxSpread?: number | null;
  icon?: string | null;
}

export interface SectionState {
  show: boolean;
  bg: string;
  fg: string;
  btn?: string;
  card?: string;
  band?: string;
  layout?: number;
  dbg: string;
  dfg: string;
  dcard?: string;
  muted?: string | null;
  fields: Record<string, string>;
  icons: Record<string, string>;
  /** `mono` = monogram, `none` = no face, else an image URL / data URL. */
  portrait?: string;
  iconStyle?: IconStyle | null;
  iconColor?: string | null;
  headPx?: number | null;
  bodyPx?: number | null;
  media?: 'photo' | 'color' | 'gradient';
  mcolor?: string | null;
  g1?: string | null;
  g2?: string | null;
  gdir?: 'h' | 'v' | 'd';
  b?: ButtonOpts;
}

export interface MotifColors { page: string; paper: string; ink: string; accent: string; muted: string }

export interface MotifState {
  colors: MotifColors;
  photo: string;
  subject: string;
  /** Subjects of the situations that have one of their own (a changed booking); `subject` is the first of them. */
  subjects?: Record<string, string>;
  preheader: string;
  iconStyle: IconStyle;
  iconColor: string | null;
  sections: Record<string, SectionState>;
}

/** The design of ONE e-mail kind: which motif is chosen and the editable state of each of the four motifs. */
export interface KindDesign<M extends string = MotifId> {
  v: 1;
  design: M;
  designs: Record<M, MotifState>;
  logo: string | null;
  /** Height of the logo in the header, px (default LOGO_H). Same in all kinds, like the logo. */
  logoH?: number;
  /** Whether the clinic's name is written next to an uploaded logo (default: not, the logo usually holds it). */
  logoName?: LogoName;
  /** Whether the end of validity is written in the subject (kinds with SUBJECT_DATE only; default: yes). */
  subjectDate?: boolean;
}
/** The chosen motif's state. */
export function motifOf(kd: KindDesign<string>): MotifState {
  const state = kd.designs[kd.design];
  if (state === undefined) throw new Error(`The design has no motif "${kd.design}".`);
  return state;
}
export type LogoName = 'hide' | 'beside' | 'below';
export const LOGO_H = 40;
export type DesignDoc = Record<KindId, KindDesign>;

/* ── placeholders ── */

export const PLACEHOLDERS: ReadonlyArray<readonly [string, string]> = [
  ['klient.osloveni', 'Oslovení'], ['klient.jmeno', 'Jméno klienta'], ['klient.mohl', 'mohl/mohla'], ['klient.byl', 'byl/byla'], ['klient.objednal', 'objednal/objednala'],
  ['prohlidka.datum', 'Poslední prohlídka'], ['prohlidka.datum_slovy', 'Poslední prohlídka slovy'], ['prohlidka.platnost_do', 'Platnost do'],
  ['prohlidka.dni', 'Počet dní'], ['prohlidka.kdy', 'Kdy končí platnost'],
  ['klinika.nazev', 'Název ordinace'], ['klinika.telefon', 'Telefon ordinace'], ['klinika.email', 'E-mail ordinace'],
  ['klinika.mesto', 'Město / čtvrť'], ['klinika.adresa', 'Adresa'], ['klinika.hodiny', 'Otevírací hodiny'], ['klinika.parkovani', 'Parkování / MHD'],
];
export const PH_LABEL: Record<string, string> = Object.fromEntries(PLACEHOLDERS);

/* ── labels of the editor ── */

export const FIELD_LABEL: Record<string, string> = {
  callLabel: 'Popisek telefonu', writeLabel: 'Popisek e-mailu', bubble: 'Text zprávy', hoursTitle: 'Nadpis hodin', legal: 'Proč e-mail dostáváte',
  person: 'Jméno (vizitka)', nav: 'Text odkazu Navigovat', parking: 'Parkování / MHD', place: 'Text vpravo v hlavičce', kicker: 'Malý nadpis',
  title: 'Nadpis', text: 'Text', l1: 'Popisek 1', v1: 'Hodnota 1', l2: 'Popisek 2', v2: 'Hodnota 2', hint: 'Poznámka', sign: 'Podpis', role: 'Pod podpisem',
  mail: 'E-mail', phone: 'Telefon', company: 'Firma', address: 'Adresa', unsub: 'Odkaz na odhlášení', t1: 'Krok 01 – nadpis', p1: 'Krok 01 – text',
  t2: 'Krok 02 – nadpis', p2: 'Krok 02 – text', a1: 'Hlavní odpověď', s1: 'Popisek pod hlavní', a2: 'Druhá odpověď', s2: 'Popisek pod druhou',
  optq: 'Otázka před odhlášením', a3: 'Odkaz na odhlášení', ticket: 'Malý nadpis lístku', stubLabel: 'Nápis nad datem', stub: 'Nápis na útržku',
  ps: 'Text P.S. (podtržené = odkaz)', planTitle: 'Nadpis plánu', planNote: 'Věta pod plánem',
};
export const MULTILINE_FIELDS: ReadonlySet<string> = new Set(['text', 'ps']);
export const ICON_SLOT: Record<string, string> = {
  arrow: 'Šipka', web: 'Ikonka u online objednání', parking: 'Ikonka u parkování', i1: 'Ikonka 1', i2: 'Ikonka 2', mail: 'Ikonka u e-mailu', phone: 'Ikonka u telefonu',
  address: 'Ikonka u adresy', hours: 'Ikonka u hodin', kick: 'Ikonka u malého nadpisu',
};
/** In the "booked" section the two answer icons are named after what they answer. */
export const BOOKED_ICON_SLOT: Record<string, string> = { i1: 'Ikonka hlavní odpovědi', i2: 'Ikonka druhé odpovědi' };

export interface LayoutDef { name: string; fields: readonly string[]; icons: readonly string[]; portrait?: boolean; band?: boolean }
export const SECTION_LAYOUTS: Record<string, Record<number, LayoutDef>> = {
  contact: {
    1: { name: '1 · Karty', fields: ['kicker', 'title', 'text', 'callLabel', 'phone', 'writeLabel', 'mail'], icons: ['phone', 'mail', 'arrow'] },
    2: { name: '2 · Vizitka', fields: ['kicker', 'title', 'text', 'person', 'role', 'callLabel', 'phone', 'writeLabel', 'mail'], icons: ['phone', 'mail', 'arrow'], portrait: true },
    3: { name: '3 · Tmavý panel', fields: ['kicker', 'title', 'text', 'callLabel', 'phone', 'writeLabel', 'mail'], icons: ['phone', 'mail', 'arrow'], band: true },
    4: { name: '4 · Konverzace', fields: ['kicker', 'title', 'person', 'role', 'bubble', 'callLabel', 'phone', 'writeLabel', 'mail'], icons: ['phone', 'mail'], portrait: true },
  },
  booked: {
    1: { name: '1 · Rychlá odpověď', fields: ['kicker', 'title', 'text', 'a1', 's1', 'a2', 's2', 'optq', 'a3'], icons: ['kick', 'i1', 'i2'] },
    2: { name: '2 · Vstupenka', fields: ['ticket', 'title', 'text', 'stubLabel', 'stub', 'a1', 'a2', 'a3'], icons: ['i1'] },
    3: { name: '3 · Osobní P.S.', fields: ['title', 'ps', 'planTitle', 'planNote', 'a3'], icons: [] },
  },
  footer: {
    1: { name: '1 · Velká mapa', fields: ['title', 'address', 'hoursTitle', 'parking', 'company', 'legal', 'unsub'], icons: ['address', 'hours', 'parking'] },
    2: { name: '2 · Karta na mapě', fields: ['title', 'address', 'hoursTitle', 'parking', 'company', 'legal', 'unsub'], icons: ['address', 'hours', 'parking'] },
    3: { name: '3 · Dva sloupce', fields: ['title', 'address', 'hoursTitle', 'parking', 'company', 'legal', 'unsub'], icons: ['address', 'hours', 'parking'] },
    4: { name: '4 · Tmavý závěr', fields: ['title', 'address', 'hoursTitle', 'parking', 'company', 'legal', 'unsub'], icons: ['address', 'hours', 'parking'], band: true },
  },
};

/** Photos that ship with the motifs (public/email); a design stores the path, the renderer adds the web's address. */
export const PHOTO_CHOICES: ReadonlyArray<readonly [string, string]> = [
  ['/email/motiv1.jpg', 'Běžec'], ['/email/motiv2.jpg', 'Běžkyně u Vltavy'], ['/email/motiv3.jpg', 'Dráha'], ['/email/motiv4.jpg', 'Běžkyně – detail'],
];

/* ── motifs ── */

const SANS = "'Inter','Segoe UI',Helvetica,Arial,sans-serif";

export interface SectionDef {
  key: string;
  label: string;
  bg: string;
  fg: string;
  card?: string;
  band?: string;
  btn?: string;
  layout?: number;
  photo?: boolean;
  portrait?: boolean;
  icons?: Record<string, string>;
  fields: Record<string, string>;
}
export interface MotifDef {
  name: string;
  tag: string;
  photo: string;
  radius: number;
  fonts: { head: string; body: string; mono: string };
  colors: MotifColors;
  dark: { page: string; paper: string; alt: string; ink: string; muted: string; line: string };
  /** Hero title of the "check" e-mail (the other kinds keep the motif's own). */
  checkTitle: string;
  sections: SectionDef[];
}

const CONTACT = (bg: string, fg: string, card: string, band: string): SectionDef => ({
  key: 'contact', label: 'Potřebujete poradit?', bg, fg, card, band, layout: 1, portrait: true,
  icons: { phone: 'phone-call', mail: 'envelope-simple', arrow: 'arrow-up-right' },
  fields: {
    kicker: 'Naše recepce', title: 'Potřebujete poradit?',
    text: 'Nejste si jistí výběrem prohlídky? Nebo se Vám žádný z termínů nehodí? Zavolejte nám nebo napište. Rádi s Vámi projdeme možnosti a najdeme vhodný termín.',
    callLabel: 'Zavolat na recepci', phone: '{{klinika.telefon}}', writeLabel: 'Napsat e-mail', mail: '{{klinika.email}}',
    person: 'Lucie Králová', role: 'Recepce · odpovídáme ještě týž den',
    bubble: 'Dobrý den, nevíte si rady s výběrem prohlídky, nebo Vám žádný z termínů nesedí? Zavolejte mi nebo napište – společně najdeme to pravé.',
  },
});
const LOCATION = (bg: string, fg: string, card: string, band: string): SectionDef => ({
  key: 'footer', label: 'Kde nás najdete – patička', bg, fg, card, band, layout: 1,
  icons: { address: 'map-pin', hours: 'clock', parking: 'car' },
  fields: {
    title: 'Kde nás najdete', address: '{{klinika.adresa}}', hoursTitle: 'Ordinační hodiny', parking: '{{klinika.parkovani}}', nav: 'Navigovat',
    company: '{{klinika.nazev}}', legal: 'Tento e-mail dostáváte jako náš klient – připomínáme Vám platnost sportovní prohlídky.', unsub: 'Odhlásit připomínky',
  },
});
const BOOKED = (bg: string, fg: string): SectionDef => ({
  key: 'booked', label: 'Už máte termín?', bg, fg, card: mixHex(bg, fg, 0.05), layout: 1, icons: { i1: 'calendar-check', i2: 'seal-check', kick: 'lightning' },
  fields: {
    kicker: 'Rychlá odpověď', title: 'Už máte termín?',
    text: 'Pokud jste se už {{klient.objednal}} – třeba telefonicky nebo přes klub – dejte nám vědět jedním klepnutím. Připomínky k této prohlídce pak zastavíme.',
    a1: 'Termín už mám', s1: 'Klepněte a potvrďte', a2: 'Prohlídku mám za sebou', s2: 'Zastavíme připomínky', optq: 'Nechcete už žádné připomínky?', a3: 'Nepřeji si další připomínky',
    ticket: 'Vstupenka k odpovědi', stubLabel: 'Platnost do', stub: 'Máte termín?',
    ps: 'Pokud už termín máte, je všechno v pořádku. Stačí nám to <u>jedním klepnutím potvrdit</u> a další připomínky k této prohlídce už nepošleme.',
    planTitle: 'Plán připomínek k Vaší prohlídce', planNote: 'Jakmile nám dáte vědět, zbývající připomínky zrušíme.',
  },
});

export const MOTIFS: Record<MotifId, MotifDef> = {
  motiv1: {
    name: 'Motiv 1', tag: 'tmavý, sportovní', photo: '/email/motiv1.jpg', radius: 12,
    fonts: { head: "'Archivo','Arial Black',Arial,sans-serif", body: SANS, mono: "'Archivo'" },
    colors: { page: '#e8e8e6', paper: '#ffffff', ink: '#16171a', accent: '#ff6a2b', muted: '#5a5d63' },
    dark: { page: '#0b0c0e', paper: '#141518', alt: '#1d1e22', ink: '#f2f2f1', muted: '#a5a8ae', line: '#2b2d32' },
    checkTitle: 'Proběhla už <span style="color:#ff6a2b">prohlídka?</span>',
    sections: [
      { key: 'header', label: 'Hlavička s logem', bg: '#0e0f12', fg: '#ffffff', fields: { place: '{{klinika.mesto}}' } },
      { key: 'hero', label: 'Fotka s nadpisem', bg: '#0e0f12', fg: '#ffffff', photo: true, fields: { kicker: 'Sportovní prohlídka', title: 'Ať Vás ve sportu nic <span style="color:#ff6a2b">nezastaví.</span>' } },
      { key: 'intro', label: 'Oslovení a úvod', bg: '#ffffff', fg: '#16171a', fields: { title: '{{klient.osloveni}},', text: 'od Vaší poslední návštěvy u nás brzy uplyne rok. Ozýváme se s předstihem, abyste si {{klient.mohl}} v klidu vybrat termín, který Vám zapadne mezi tréninky i do běžného života.' } },
      { key: 'dates', label: 'Karta s daty a tlačítko', bg: '#ffffff', fg: '#16171a', card: '#f4f4f2', icons: { i1: 'calendar-dots', i2: 'hourglass' }, fields: { l1: 'Poslední návštěva', v1: '{{prohlidka.datum_slovy}}', l2: 'Do konce platnosti', v2: '{{prohlidka.dni}}', hint: 'Vaše prohlídka platí do {{prohlidka.platnost_do}}.' } },
      { key: 'button', label: 'Tlačítko Objednat', bg: '#ffffff', fg: '#16171a', btn: '#ff6a2b', fields: { text: 'Vybrat termín prohlídky →' } },
      BOOKED('#ffffff', '#16171a'),
      { key: 'end', label: 'Poděkování a podpis', bg: '#0e0f12', fg: '#ffffff', portrait: true, fields: { title: 'Děkujeme za Vaši důvěru.', text: 'Ať se chystáte na závod, nebo běháte pro radost, přejeme Vám, ať Vás pohyb těší i v další sezóně.', sign: 'Váš tým {{klinika.nazev}}', role: 'Sportovní medicína a diagnostika' } },
      CONTACT('#ffffff', '#16171a', '#f4f4f2', '#0e0f12'),
      LOCATION('#ffffff', '#16171a', '#ffffff', '#0e0f12'),
    ],
  },
  motiv2: {
    name: 'Motiv 2', tag: 'teplý, elegantní', photo: '/email/motiv2.jpg', radius: 50,
    fonts: { head: "'Fraunces',Georgia,'Times New Roman',serif", body: SANS, mono: "'Fraunces'" },
    colors: { page: '#ece6dc', paper: '#fbf6ee', ink: '#2e2620', accent: '#a5441c', muted: '#6b5d52' },
    dark: { page: '#120f0c', paper: '#1c1814', alt: '#2a221c', ink: '#f3ebe2', muted: '#b9ab9c', line: '#3a322b' },
    checkTitle: 'Máte prohlídku <i style="color:#a5441c">už za sebou?</i>',
    sections: [
      { key: 'header', label: 'Hlavička s logem', bg: '#fbf6ee', fg: '#2e2620', fields: { place: '{{klinika.mesto}}' } },
      { key: 'hero', label: 'Nadpis a fotka', bg: '#fbf6ee', fg: '#2e2620', photo: true, fields: { kicker: 'Pravidelná sportovní prohlídka', title: 'Čas na chvíli <i style="color:#a5441c">pro Vaše zdraví.</i>' } },
      { key: 'dates', label: 'Štítek s datem a tlačítko', bg: '#fbf6ee', fg: '#2e2620', card: '#fffdf9', icons: { i1: 'calendar-dots' }, fields: { l1: 'Poslední návštěva', v1: '{{prohlidka.datum}}' } },
      { key: 'intro', label: 'Oslovení a úvod', bg: '#fbf6ee', fg: '#2e2620', fields: { title: '{{klient.osloveni}},', text: 'jaký byl Váš sportovní rok? Až se uvidíme, rádi si poslechneme, co se Vám povedlo i co máte před sebou.<br><br>Za pár týdnů to bude rok, co jste u nás {{klient.byl}} na prohlídce. Pokud se blíží čas na nový posudek, můžete si už teď v klidu vybrat termín.' } },
      { key: 'button', label: 'Tlačítko Objednat', bg: '#fbf6ee', fg: '#ffffff', btn: '#a5441c', fields: { text: 'Vybrat si termín →' } },
      BOOKED('#fbf6ee', '#2e2620'),
      { key: 'end', label: 'Poděkování a podpis', bg: '#f2e2d1', fg: '#2e2620', portrait: true, fields: { title: 'Těšíme se na Vás.', text: 'Děkujeme, že nám svěřujete péči o své zdraví. Přejeme Vám spoustu dnů, kdy se na trénink budete těšit už od rána.', sign: 'Váš tým {{klinika.nazev}}', role: 'Sportovní medicína a diagnostika' } },
      CONTACT('#fbf6ee', '#2e2620', '#fffdf9', '#2e2620'),
      LOCATION('#fbf6ee', '#2e2620', '#fffdf9', '#2e2620'),
    ],
  },
  motiv3: {
    name: 'Motiv 3', tag: 'výrazný, plakátový', photo: '/email/motiv3.jpg', radius: 0,
    fonts: { head: "'Archivo','Arial Black',Arial,sans-serif", body: SANS, mono: "'Archivo'" },
    colors: { page: '#e6e6df', paper: '#f6f5ef', ink: '#10242e', accent: '#ff5a1f', muted: '#435965' },
    dark: { page: '#071117', paper: '#0e1c24', alt: '#14303c', ink: '#eef2f0', muted: '#9fb3bc', line: '#24363f' },
    checkTitle: 'PROHLÍDKA <span style="color:#ff5a1f">HOTOVÁ?</span>',
    sections: [
      { key: 'header', label: 'Hlavička s logem', bg: '#f6f5ef', fg: '#10242e', fields: { place: '{{klinika.mesto}}' } },
      { key: 'hero', label: 'Velký nadpis', bg: '#f6f5ef', fg: '#10242e', fields: { kicker: 'Pravidelná prohlídka', title: 'DALŠÍ ROK V <span style="color:#ff5a1f">POHYBU.</span>' } },
      { key: 'dates', label: 'Fotka se štítkem', bg: '#10242e', fg: '#ffffff', photo: true, fields: { v2: '{{prohlidka.dni}}', l2: 'do konce platnosti' } },
      { key: 'intro', label: 'Oslovení a úvod', bg: '#f6f5ef', fg: '#10242e', fields: { title: '{{klient.osloveni}},', text: 'naposledy jsme se viděli <b>{{prohlidka.datum_slovy}}</b>. Než si do kalendáře zapíšete další závod nebo soustředění, nechte si v něm místo i na sportovní prohlídku.' } },
      { key: 'steps', label: 'Kroky 01 / 02', bg: '#f6f5ef', fg: '#10242e', icons: { i1: 'shield-check', i2: 'calendar-check' }, fields: { t1: 'Zkontrolujte si platnost', p1: 'Vaše prohlídka platí do {{prohlidka.platnost_do}}.', t2: 'Vyberte si den, který Vám vyhovuje', p2: 'Termín zabere jen pár minut.' } },
      { key: 'button', label: 'Tlačítko Objednat', bg: '#f6f5ef', fg: '#ffffff', btn: '#10242e', fields: { text: 'NAJÍT VOLNÝ TERMÍN →' } },
      BOOKED('#f6f5ef', '#10242e'),
      { key: 'end', label: 'Poděkování a podpis', bg: '#10242e', fg: '#ffffff', portrait: true, fields: { title: 'Držíme Vám palce.', text: 'Ať je Vaším cílem osobní rekord, nebo první kilometry po pauze, děkujeme, že můžeme být u toho.', sign: 'Váš tým {{klinika.nazev}}', role: 'Sportovní medicína a diagnostika' } },
      CONTACT('#f6f5ef', '#10242e', '#ffffff', '#10242e'),
      LOCATION('#f6f5ef', '#10242e', '#ffffff', '#10242e'),
    ],
  },
  motiv4: {
    name: 'Motiv 4', tag: 'Signature – luxusní, minimalistický', photo: '/email/motiv4.jpg', radius: 0,
    fonts: { head: "'Cormorant Garamond',Garamond,Georgia,serif", body: SANS, mono: "'Cormorant Garamond'" },
    colors: { page: '#eeeae3', paper: '#fdfbf7', ink: '#1d1b18', accent: '#9a7748', muted: '#6f685f' },
    dark: { page: '#0e0d0b', paper: '#171614', alt: '#211f1b', ink: '#f1ece4', muted: '#aba296', line: '#35322c' },
    checkTitle: 'Jak <i style="color:#9a7748">dopadla</i> prohlídka?',
    sections: [
      { key: 'header', label: 'Hlavička s logem', bg: '#fdfbf7', fg: '#1d1b18', fields: { place: '{{klinika.mesto}}' } },
      { key: 'hero', label: 'Nadpis a fotka', bg: '#fdfbf7', fg: '#1d1b18', photo: true, fields: { kicker: 'Osobní připomínka', title: 'Vaše zdraví <i style="color:#9a7748">si zaslouží</i> pozornost.' } },
      { key: 'intro', label: 'Oslovení a úvod', bg: '#fdfbf7', fg: '#1d1b18', fields: { title: '{{klient.osloveni}},', text: 'brzy uplyne rok od Vaší poslední sportovní prohlídky. Rádi bychom Vás opět přivítali – v klidu, bez čekání a v termínu, který zvolíte sami.' } },
      { key: 'dates', label: 'Data a tlačítko', bg: '#fdfbf7', fg: '#1d1b18', icons: { i1: '', i2: '' }, fields: { l1: 'Poslední návštěva', v1: '{{prohlidka.datum_slovy}}', l2: 'Platnost do', v2: '{{prohlidka.platnost_do}}' } },
      { key: 'button', label: 'Tlačítko Objednat', bg: '#fdfbf7', fg: '#fdfbf7', btn: '#1d1b18', fields: { text: 'REZERVOVAT TERMÍN' } },
      BOOKED('#fdfbf7', '#1d1b18'),
      { key: 'end', label: 'Poděkování a podpis', bg: '#f5f0e7', fg: '#1d1b18', portrait: true, fields: { title: 'S úctou a těšením na shledanou', text: 'Děkujeme za důvěru, kterou nám dáváte.', sign: 'MUDr. Jana Dvořáková', role: 'vedoucí lékařka · {{klinika.nazev}}' } },
      CONTACT('#fdfbf7', '#1d1b18', '#f5f0e7', '#1d1b18'),
      LOCATION('#fdfbf7', '#1d1b18', '#ffffff', '#1d1b18'),
    ],
  },
};

/* ── texts of each kind ── */

export const SUBJECT: Record<KindId, string> = {
  before: 'Blíží se čas pravidelné sportovní prohlídky',
  on: 'Dnes končí platnost Vaší sportovní prohlídky',
  after: 'Platnost Vaší prohlídky skončila – rádi Vás opět uvidíme',
  check: 'Proběhla už Vaše sportovní prohlídka?',
};
export const PREHEADER: Record<KindId, string> = {
  before: 'Vyberte si termín s předstihem – ať Vás nic nezdrží v tréninku ani na závodech.',
  on: 'Nový termín si vyberete během minuty. Rádi Vás uvidíme.',
  after: 'Bez platné prohlídky Vás klub nemusí pustit k zápasu. Objednejte se, rádi Vás uvidíme.',
  check: 'Stačí jedno klepnutí – a nebudeme Vás zbytečně obtěžovat.',
};
const BOOKED_AFTER: Record<string, string> = {
  'booked.title': 'Prohlídku už máte za sebou?',
  'booked.text': 'Pokud jste mezitím na prohlídce {{klient.byl}} – u nás nebo jinde – dejte nám vědět jedním klepnutím. Připomínky ukončíme a ozveme se až před koncem platnosti té nové.',
  'booked.a1': 'Prohlídku mám za sebou', 'booked.a2': 'Termín už mám', 'booked.stub': 'Hotovo?', 'booked.stubLabel': 'Platnost skončila',
  'booked.ps': 'Pokud už jste na prohlídce {{klient.byl}}, stačí nám to <u>jedním klepnutím potvrdit</u> – další připomínky pak nepřijdou.',
};
const BOOKED_CHECK: Record<string, string> = {
  'booked.kicker': 'Krátká otázka', 'booked.title': 'Proběhla už prohlídka?',
  'booked.text': 'Pokud jste na prohlídce {{klient.byl}} – u nás nebo jinde – dejte nám vědět jedním klepnutím. Nová platnost se pak počítá od ní. Pokud ne, rádi Vám pomůžeme s termínem.',
  'booked.a1': 'Prohlídku mám za sebou', 'booked.s1': 'Nová platnost od ní', 'booked.a2': 'Termín mám teprve objednaný', 'booked.s2': 'Zeptáme se znovu později',
  'booked.ticket': 'Krátká otázka', 'booked.stub': 'Hotovo?', 'booked.stubLabel': 'Platnost skončila',
  'booked.ps': 'Pokud už jste na prohlídce {{klient.byl}}, stačí nám to <u>jedním klepnutím potvrdit</u> – další připomínky pak nepřijdou. Pokud ne, objednejte se prosím.',
};
/** Kind-specific default texts, `section.field`. Kinds not listed (before) keep the motif's own. */
const KIND_TEXT: Partial<Record<KindId, Record<string, string>>> = {
  on: {
    'intro.text': 'dnes, {{prohlidka.platnost_do}}, končí platnost Vaší sportovní prohlídky. Abyste mohli dál bez omezení trénovat i závodit, objednejte se prosím na novou co nejdříve.',
    'dates.l2': 'Konec platnosti', 'dates.v2': 'dnes', 'hero.kicker': 'Dnes končí platnost',
  },
  after: {
    ...BOOKED_AFTER,
    'intro.text': 'platnost Vaší sportovní prohlídky skončila {{prohlidka.kdy}} ({{prohlidka.platnost_do}}). Bez platného posudku Vás klub nemusí pustit k zápasu ani závodu – objednejte se prosím, rádi Vás opět uvidíme.',
    'dates.l2': 'od konce platnosti', 'dates.v2': '{{prohlidka.dni}}', 'hero.kicker': 'Platnost skončila',
  },
  check: {
    ...BOOKED_CHECK,
    'intro.text': 'před nějakou dobou jsme Vám připomínali konec platnosti sportovní prohlídky a od té doby jsme o Vás neslyšeli. Dejte nám prosím jedním klepnutím vědět, jak to dopadlo – ať Vás zbytečně neobtěžujeme.',
    'dates.l2': 'Platnost do', 'dates.v2': '{{prohlidka.platnost_do}}', 'dates.hint': 'Vaše prohlídka platila do {{prohlidka.platnost_do}}.', 'hero.kicker': 'Krátká otázka',
  },
};

/** The default days the preview can pretend to be at, when the reminders give none of that kind. */
export const KIND_DAYS: Record<KindId, number[]> = { before: [-60, -30, -7], on: [0], after: [7, 14], check: [30] };

/** After / check answer "I had it done" first, the others "I have a date" first; the answer links follow the texts. */
export const answersSwapped = (kind: KindId): boolean => kind === 'after' || kind === 'check';

/* ── dark mode defaults and fresh state ── */

/** The editable state of one motif as it ships: colours, icons and the texts `fieldsOf` gives. */
export function freshSections(d: MotifDef, fieldsOf: (s: SectionDef) => Record<string, string> = (s) => ({ ...s.fields })): Record<string, SectionState> {
  const sections: Record<string, SectionState> = {};
  for (const s of d.sections) {
    const state: SectionState = { show: true, bg: s.bg, fg: s.fg, ...darkOf(d, s), fields: fieldsOf(s), icons: { ...(s.icons ?? {}) } };
    if (s.btn !== undefined) state.btn = s.btn;
    if (s.card !== undefined) state.card = s.card;
    if (s.band !== undefined) state.band = s.band;
    if (s.layout !== undefined) state.layout = s.layout;
    if (s.portrait === true) state.portrait = 'mono';
    sections[s.key] = state;
  }
  return sections;
}

function darkOf(d: MotifDef, s: SectionDef): { dbg: string; dfg: string; dcard?: string } {
  if (lum(s.bg) > 0.5) return { dbg: s.bg === d.colors.paper ? d.dark.paper : d.dark.alt, dfg: d.dark.ink, dcard: s.card ? d.dark.alt : undefined };
  return { dbg: s.bg, dfg: s.fg, dcard: s.card };
}

export function freshMotif(kind: KindId, id: MotifId): MotifState {
  const d = MOTIFS[id];
  const sections = freshSections(d, (s) => {
    const fields = { ...s.fields };
    for (const [k, v] of Object.entries(KIND_TEXT[kind] ?? {})) {
      const [sk, fk] = k.split('.');
      if (id === 'motiv4' && k.startsWith('dates.') && kind !== 'check') continue; // Signature always shows the exact "Platnost do" date
      if (sk === s.key && fk !== undefined && fk in fields) fields[fk] = v;
    }
    if (kind === 'check' && s.key === 'hero') fields.title = d.checkTitle;
    return fields;
  });
  return {
    colors: { ...d.colors }, photo: d.photo, subject: SUBJECT[kind], preheader: PREHEADER[kind],
    iconStyle: id === 'motiv4' ? 'line' : id === 'motiv2' ? 'duo' : 'soft', iconColor: null, sections,
  };
}

export function freshKind(kind: KindId, logo: string | null = null): KindDesign {
  return {
    v: 1, design: 'motiv1', logo, ...(SUBJECT_DATE[kind] === undefined ? {} : { subjectDate: true }),
    designs: { motiv1: freshMotif(kind, 'motiv1'), motiv2: freshMotif(kind, 'motiv2'), motiv3: freshMotif(kind, 'motiv3'), motiv4: freshMotif(kind, 'motiv4') },
  };
}
export const freshDoc = (): DesignDoc => ({ before: freshKind('before'), on: freshKind('on'), after: freshKind('after'), check: freshKind('check') });

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Fills what a saved (older) state lacks from the fresh one; never overwrites what is there. */
function fillMissing(dst: Record<string, unknown>, src: Record<string, unknown>): void {
  for (const [k, v] of Object.entries(src)) {
    const have = dst[k];
    if (have === undefined) dst[k] = structuredClone(v);
    else if (isObject(v) && isObject(have)) fillMissing(have, v);
  }
}

/** Reads a saved `designJson`; anything unreadable gives the fresh design of that kind. */
export const parseKind = (kind: KindId, json: string | null | undefined): KindDesign => parseDesign(freshKind(kind), json);

/** Reads a saved design over the fresh one `base`; anything unreadable gives `base`. */
export function parseDesign<M extends string>(base: KindDesign<M>, json: string | null | undefined): KindDesign<M> {
  if (json === null || json === undefined || json.trim() === '') return base;
  try {
    const parsed: unknown = JSON.parse(json);
    if (!isObject(parsed) || !isObject(parsed.designs)) return base;
    fillMissing(parsed, base as unknown as Record<string, unknown>);
    const result = parsed as unknown as KindDesign<M>;
    if (!(result.design in base.designs)) result.design = base.design;
    return result;
  } catch {
    return base;
  }
}

export const serializeKind = (design: KindDesign<string>): string => JSON.stringify(design);

/** The same look for all four e-mails: motif, colours, icons and photos of `from`, with every kind's own texts. */
export function copyLookToAll(doc: DesignDoc, from: KindId): DesignDoc {
  const source = doc[from];
  const motif = source.design;
  const next = structuredClone(doc);
  for (const kind of KIND_IDS) {
    if (kind === from) continue;
    const own = next[kind].designs[motif];
    const copy = structuredClone(source.designs[motif]);
    copy.subject = own.subject;
    copy.preheader = own.preheader;
    for (const key of Object.keys(copy.sections)) {
      const target = own.sections[key];
      const section = copy.sections[key];
      if (target !== undefined && section !== undefined) section.fields = target.fields;
    }
    next[kind].design = motif;
    next[kind].designs[motif] = copy;
  }
  return next;
}

/** Plain text of an HTML fragment (tags out, a few entities decoded); placeholders stay `{{key}}`. */
export function plainText(html: string): string {
  return String(html)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/** What a kind's design says as a plain subject / short fallback body (the e-mail itself is the designed `html`). */
export const subjectOf = (kind: KindId, design: KindDesign): string => subjectWithDate(kind, design, plainText(design.designs[design.design].subject));

const DUE_DATE = '{{prohlidka.platnost_do}}';
/**
 * How the end of validity joins the subject. Before the end it goes first: a phone shows only some 40 characters.
 * The day itself already says "dnes", so there the date only follows.
 */
export const SUBJECT_DATE: Partial<Record<KindId, (subject: string) => string>> = {
  before: (subject) => `Platnost do ${DUE_DATE} · ${subject}`,
  on: (subject) => `${subject} (${DUE_DATE})`,
};
/** Whether the person has already put the date into the subject's own text (then it is never written twice). */
export const subjectHasOwnDate = (design: KindDesign): boolean => design.designs[design.design].subject.includes(DUE_DATE);
function subjectWithDate(kind: KindId, design: KindDesign, subject: string): string {
  const join = SUBJECT_DATE[kind];
  // An empty subject stays empty, so the page still says that one is needed.
  if (join === undefined || design.subjectDate === false || subject.trim() === '' || subjectHasOwnDate(design)) return subject;
  return join(subject.trim());
}
export function fallbackBody(design: KindDesign): string {
  const intro = design.designs[design.design].sections.intro;
  const escapeHtml = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  if (intro === undefined) return '<p>{{klient.osloveni}},</p>';
  return `<p>${escapeHtml(plainText(intro.fields.title ?? ''))}</p><p>${escapeHtml(plainText(intro.fields.text ?? ''))}</p>`;
}

/** The designs of the four e-mails as the server holds them (a kind it has none for starts from the fresh design). */
export function docFromTemplates(items: readonly ValidityTemplate[]): DesignDoc {
  const doc = Object.fromEntries(KIND_IDS.map((kind) => [kind, parseKind(kind, items.find((t) => t.kind === kind)?.designJson)])) as DesignDoc;
  const logo = KIND_IDS.map((k) => doc[k].logo).find((l) => l !== null) ?? null;
  for (const kind of KIND_IDS) doc[kind].logo = logo;
  return doc;
}
