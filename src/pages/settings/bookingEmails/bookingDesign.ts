/*
 * The four e-mails about an appointment - created, moved, reminder, cancelled - as designs of the same editor that makes
 * the validity reminders. Every e-mail has a form of its own (the owner's draft "Rezervácie V2") and a list of looks with
 * one look so far: a further one is a further entry of BOOKING_MOTIFS, nothing else.
 *
 * Pure configuration and data, no React and no browser. What the parts look like is in bookingRender.ts.
 */
import { mixHex } from '../validity/designer/colorMath';
import { SECTION_LAYOUTS, freshSections, motifOf, parseDesign, plainText } from '../validity/designer/designModel';
import type { KindDesign, LayoutDef, MotifDef, MotifState, SectionDef } from '../validity/designer/designModel';
import { clinicSample } from '../validity/designer/clinicInfo';
import type { ClinicInfo, Gender } from '../validity/designer/clinicInfo';

export type BookingKind = 'created' | 'moved' | 'remind' | 'cancelled';
export const BOOKING_KINDS: readonly BookingKind[] = ['created', 'moved', 'remind', 'cancelled'];
/** The message of the server each e-mail is the look of. */
export const BOOKING_CODE: Record<BookingKind, string> = {
  created: 'booking-confirmation', moved: 'booking-rescheduled', remind: 'booking-reminder', cancelled: 'booking-cancelled',
};
export const bookingKindOf = (code: string | null | undefined): BookingKind | undefined => BOOKING_KINDS.find((k) => BOOKING_CODE[k] === code);
export const BOOKING_TAB: Record<BookingKind, string> = { created: 'Potvrzení', moved: 'Změna termínu', remind: 'Připomínka', cancelled: 'Zrušení' };
export const BOOKING_ABOUT: Record<BookingKind, string> = {
  created: 'Potvrzení nové rezervace',
  moved: 'Změna termínu rezervace',
  remind: 'Připomínka před termínem',
  cancelled: 'Zrušení rezervace',
};

export type BookingDesign = KindDesign<string>;
export type BookingDoc = Record<BookingKind, BookingDesign>;

/* ── the client's details the texts can carry ── */

export const BOOKING_PLACEHOLDERS: ReadonlyArray<readonly [string, string]> = [
  ['klient.osloveni', 'Oslovení'], ['klient.cele_jmeno', 'Celé jméno'], ['klient.jmeno', 'Jméno klienta'], ['klient.mohl', 'mohl/mohla'], ['klient.byl', 'byl/byla'], ['klient.vybral', 'vybral/vybrala'],
  ['termin.nazev', 'Rezervovaná služba'], ['termin.skupina', 'Skupina služeb'], ['termin.kdy', 'Kdy (zítra, ve čtvrtek…)'], ['termin.kdy_titulek', 'Kdy – velké písmeno'],
  ['termin.den', 'Den v týdnu'], ['termin.den_ve', 've čtvrtek'], ['termin.datum_slovy', 'Datum slovy'], ['termin.datum_kratke', 'Datum bez roku'],
  ['termin.zacatek', 'Začátek'], ['termin.konec', 'Konec'], ['termin.prichod', 'Čas příchodu'], ['termin.predem', 'O kolik dříve přijít'], ['termin.delka', 'Délka'],
  ['termin.puvodni_den', 'Původní den'], ['termin.puvodni_datum_kratke', 'Původní datum'], ['termin.puvodni_zacatek', 'Původní čas'], ['duvod', 'Důvod zrušení'],
  ['klinika.nazev', 'Název ordinace'], ['klinika.telefon', 'Telefon ordinace'], ['klinika.email', 'E-mail ordinace'],
  ['klinika.mesto', 'Město / čtvrť'], ['klinika.adresa', 'Adresa'], ['klinika.hodiny', 'Otevírací hodiny'], ['klinika.parkovani', 'Parkování / MHD'],
];

/* ── labels of the editor ── */

/** `section.field` first, then `field`; what is not here keeps the reminders' label. */
export const BOOKING_FIELD_LABEL: Record<string, string> = {
  badge: 'Štítek vpravo nahoře', date: 'Řádek pod nadpisem', btn: 'Text tlačítka', way: 'Kudy k nám – vchod', sign: 'Podpis',
  'term.l1': 'Popisek služby', 'term.old': 'Popisek původního termínu', 'term.neu': 'Popisek nového termínu', 'button.text': 'Text tlačítka',
  'arrive.l1': 'Popisek', 'arrive.v1': 'Čas příchodu', 'arrive.hint': 'Řádek pod časem',
  b1: 'Položka 1', b2: 'Položka 2', b3: 'Položka 3', b4: 'Položka 4', b5: 'Položka 5',
  t1: 'Příchod – nadpis', p1: 'Příchod – text', t2: 'Začátek – nadpis', p2: 'Začátek – text', t3: 'Konec – nadpis', p3: 'Konec – text',
};
export const BOOKING_ICON_LABEL: Record<string, string> = {
  badge: 'Ikonka ve štítku', service: 'Ikonka u služby', person: 'Ikonka u jména', time: 'Ikonka u délky', cancel: 'Ikonka u zrušeného termínu', item: 'Ikonka u položek', note: 'Ikonka',
};

const withWay = (l: LayoutDef): LayoutDef => ({ ...l, fields: l.fields.filter((f) => f !== 'unsub').flatMap((f) => (f === 'address' ? ['address', 'way'] : [f])) });
/** The contact is the reminders' own; the footer adds the entrance and a layout without a map, and has nothing to unsubscribe. */
export const BOOKING_LAYOUTS: Record<string, Record<number, LayoutDef>> = {
  contact: SECTION_LAYOUTS.contact!,
  footer: {
    ...Object.fromEntries(Object.entries(SECTION_LAYOUTS.footer!).map(([n, l]) => [Number(n), withWay(l)])),
    5: { name: '5 · Bez mapy', fields: ['title', 'address', 'company', 'legal'], icons: ['address'] },
  },
};

/** The owner's own pictures; the texts of the opening are placed for them, so nothing is laid over them. */
export const BOOKING_PICTURES: ReadonlyArray<readonly [string, string]> = [
  ['/email/rezervace-potvrzeni.jpg', 'Stopky'], ['/email/rezervace-zmena.jpg', 'Kalendáře'], ['/email/rezervace-pripominka.jpg', 'Východ slunce'], ['/email/rezervace-zruseni.jpg', 'Obálka'],
];
export const isDrawnPicture = (src: string): boolean => BOOKING_PICTURES.some(([own]) => own === src);

/* ── the parts ── */

const HEAD = "'Helvetica Neue',Helvetica,Arial,sans-serif";
const BODY = "'Segoe UI',-apple-system,Roboto,Arial,sans-serif";
const MANAGE = 'Změnit nebo zrušit termín';
const PAPER = '#ffffff';

/** `deep` = behind the picture, `tone` = accent, `mid` = icons (readable on white and on a dark page), `panel` = the dark panel of a layout. */
interface Tone { deep: string; onDeep: string; panel: string; tone: string; mid: string; pale: string; hi: string; ink: string; muted: string }
const TONES: Record<BookingKind, Tone> = {
  created: { deep: '#083e38', onDeep: PAPER, panel: '#083e38', tone: '#00604f', mid: '#0b8a70', pale: '#eff8f4', hi: '#a4f6c6', ink: '#172425', muted: '#566664' },
  moved: { deep: '#192142', onDeep: PAPER, panel: '#192142', tone: '#324da9', mid: '#4a68d4', pale: '#f1f4fe', hi: '#b3c6ff', ink: '#192039', muted: '#59617d' },
  remind: { deep: '#ffb758', onDeep: '#332117', panel: '#332117', tone: '#943d12', mid: '#c9601d', pale: '#fff6e8', hi: '#943d12', ink: '#332117', muted: '#735a49' },
  cancelled: { deep: '#faeae7', onDeep: '#39222a', panel: '#39222a', tone: '#913a47', mid: '#b8505e', pale: '#fff6f3', hi: '#a64148', ink: '#39222a', muted: '#785c64' },
};

type Texts = Record<string, string>;
const part = (t: Tone, key: string, label: string, fields: Texts, more: Partial<SectionDef> = {}): SectionDef => ({ key, label, bg: PAPER, fg: t.ink, fields, ...more });

const opening = (t: Tone, icon: string, fields: Texts): SectionDef => part(t, 'header', 'Úvod s logem a obrázkem', fields, { bg: t.deep, fg: t.onDeep, photo: true, icons: { badge: icon } });
const button = (t: Tone, text: string): SectionDef => part(t, 'button', 'Tlačítko', { text }, { fg: PAPER, btn: t.tone });
const manage = (t: Tone, title: string, text: string): SectionDef => part(t, 'manage', 'Změnit nebo zrušit termín', { title, text, btn: MANAGE });
const bring = (t: Tone): SectionDef => part(t, 'bring', 'Co si vzít s sebou', {
  title: 'Co si vzít s sebou', b1: 'Kartičku zdravotní pojišťovny', b2: 'Nové lékařské zprávy, pokud nějaké máte', b3: 'Na zátěžový test sportovní oblečení a čistou obuv', b4: '', b5: '',
}, { card: t.pale, icons: { item: 'check' } });
const finish = (t: Tone): SectionDef => part(t, 'finish', 'Dokončení registrace (jen když chybí)', {
  title: 'Dokončete prosím registraci', text: 'Chybí nám ještě pár Vašich údajů. Když je vyplníte předem, na recepci už nic vypisovat nebudete.', btn: 'Dokončit registraci',
}, { card: t.pale, icons: { note: 'shield-check' } });
const contact = (t: Tone, title: string, text: string): SectionDef => part(t, 'contact', 'Potřebujete poradit?', {
  kicker: 'Naše recepce', title, text, callLabel: 'Zavolat na recepci', phone: '{{klinika.telefon}}', writeLabel: 'Napsat e-mail', mail: '{{klinika.email}}',
  person: 'Vaše recepce', role: '{{klinika.nazev}}', bubble: 'Dobrý den, potřebujete poradit s přípravou nebo s termínem? Stačí zavolat nebo napsat.',
}, { bg: t.pale, card: PAPER, band: t.panel, layout: 1, portrait: true, icons: { phone: 'phone-call', mail: 'envelope-simple', arrow: 'arrow-up-right' } });
const footer = (t: Tone, layout: number, title: string): SectionDef => part(t, 'footer', 'Kudy k nám – mapa a patička', {
  title, address: '{{klinika.adresa}}',
  way: 'Vchod najdete z ulice <b>Jihlavská</b>, u červené plastiky ve tvaru cibule. Z ulice 5. května Vás navigace může zavést do garáží.',
  hoursTitle: 'Ordinační hodiny', parking: '{{klinika.parkovani}}', nav: 'Navigovat', company: '{{klinika.nazev}}', legal: 'Tento e-mail se týká Vaší rezervace u nás.',
}, { card: PAPER, band: t.panel, layout, icons: { address: 'map-pin', hours: 'clock', parking: 'car' } });

const HELP = 'Potřebujete poradit?';
const HELP_TEXT = 'Rádi Vám s přípravou i výběrem termínu pomůžeme.';

const PARTS: Record<BookingKind, (t: Tone) => SectionDef[]> = {
  created: (t) => [
    opening(t, 'check', { badge: 'Potvrzeno', title: `Váš termín je <span style="color:${t.hi}">potvrzený.</span>` }),
    part(t, 'term', 'Karta s termínem', { l1: 'Rezervovaná služba' }, { card: PAPER, icons: { service: 'heartbeat', person: 'user', time: 'clock' } }),
    part(t, 'intro', 'Oslovení, text a tlačítko', {
      title: '{{klient.osloveni}},',
      text: 'děkujeme, že jste si {{klient.vybral}} naši ordinaci. Budeme se na Vás těšit <b>{{termin.den_ve}} v {{termin.zacatek}}</b>. Na recepci prosím dorazte v {{termin.prichod}}, ať máte na vše čas.',
    }),
    button(t, 'Přidat do kalendáře'),
    finish(t),
    bring(t),
    manage(t, '', ''),
    contact(t, HELP, HELP_TEXT),
    footer(t, 1, 'Kudy k nám'),
  ],
  moved: (t) => [
    opening(t, 'arrows-left-right', { badge: 'Přesunuto', title: `Váš termín<br><span style="color:${t.hi}">se změnil.</span>` }),
    part(t, 'term', 'Karta s termínem', { old: 'Původní termín', neu: 'Nový termín', l1: 'Rezervovaná služba' }, { card: PAPER, icons: { service: 'heartbeat', person: 'user' } }),
    part(t, 'intro', 'Oslovení, text a tlačítko', {
      title: '{{klient.osloveni}},', text: 'Váš nový termín je <b>{{termin.den_ve}} {{termin.datum_slovy}} v {{termin.zacatek}}</b>. Původní termín už neplatí.',
    }),
    part(t, 'note', 'Vše je domluveno', { title: 'Vše je domluveno', text: 'Změnu už máme v rezervaci zapsanou. Zbývá jen upravit čas ve Vašem kalendáři.' }, { card: t.pale, icons: { note: 'check' } }),
    button(t, 'Upravit termín v kalendáři'),
    finish(t),
    part(t, 'same', 'Co zůstává stejné', { title: 'Co zůstává stejné', l1: 'Délka', v1: '{{termin.delka}}', l2: 'Místo', v2: '{{klinika.adresa}}' }, { icons: { i1: 'clock', i2: 'map-pin' } }),
    manage(t, 'Nový čas se Vám nehodí?', ''),
    contact(t, HELP, HELP_TEXT),
    footer(t, 1, 'Kudy k nám'),
  ],
  remind: (t) => [
    opening(t, 'bell-ringing', { badge: 'Připomínka', title: '{{termin.kdy_titulek}}<br><span style="font-size:1.25em">v {{termin.zacatek}}</span>', date: '{{termin.den}} {{termin.datum_slovy}}' }),
    part(t, 'arrive', 'Příchod na recepci', { l1: 'Příchod na recepci', v1: '{{termin.prichod}}', hint: '{{klinika.adresa}}' }, { bg: '#ffedd0', icons: { i1: 'clock' } }),
    part(t, 'term', 'Rezervovaná služba', { l1: 'Rezervovaná služba' }, { icons: { service: 'heartbeat', person: 'user', time: 'clock' } }),
    part(t, 'intro', 'Oslovení a text', {
      title: '{{klient.osloveni}},', text: 'těšíme se na Vás {{termin.kdy}} v {{termin.zacatek}}. Aby bylo všechno po ruce, připravili jsme krátký seznam, co si vzít s sebou.',
    }),
    bring(t),
    part(t, 'plan', 'Program návštěvy', {
      title: 'Program Vaší návštěvy', t1: 'Příchod na recepci', p1: 'Prosíme, přijďte o {{termin.predem}} dříve.', t2: 'Začátek vyšetření', p2: 'Potrvá přibližně {{termin.delka}}.',
      t3: 'Předpokládaný konec', p3: 'Na závěr s Vámi lékař probere výsledky.',
    }),
    manage(t, 'Nemůžete dorazit?', 'Dejte nám prosím vědět co nejdříve, abychom mohli čas nabídnout někomu dalšímu.'),
    contact(t, HELP, HELP_TEXT),
    footer(t, 1, 'Kudy k nám'),
  ],
  cancelled: (t) => [
    opening(t, 'x-circle', { badge: 'Zrušeno', title: `Omlouváme se<br><i style="font-family:Georgia,serif;font-weight:400;color:${t.hi}">za zrušení termínu.</i>` }),
    part(t, 'term', 'Karta se zrušeným termínem', { old: 'Zrušený termín', l1: 'Zrušená služba' }, { card: PAPER, icons: { cancel: 'x-circle', service: 'heartbeat' } }),
    part(t, 'intro', 'Oslovení a text', {
      title: '{{klient.osloveni}},', text: 'Váš termín {{termin.den_ve}} {{termin.datum_kratke}} v {{termin.zacatek}} jsme museli zrušit. Víme, že Vám tím měníme plány, a mrzí nás to.',
    }),
    part(t, 'reason', 'Důvod zrušení (jen když ho recepce pošle)', { title: 'Důvod zrušení', text: '{{duvod}}' }, { card: t.pale, icons: { note: 'chat-circle-text' } }),
    part(t, 'again', 'Náhradní termín a tlačítko', {
      title: 'Najdeme Vám jiný termín',
      text: 'Vyberte si prosím nový čas online. Pokud Vás brzy čeká závod nebo potřebujete posudek do určitého dne, zavolejte nám. Projdeme s Vámi nejbližší volné termíny.',
    }),
    button(t, 'Vybrat náhradní termín'),
    part(t, 'end', 'Poděkování a podpis', { text: 'Děkujeme za pochopení.', sign: 'Tým {{klinika.nazev}}' }),
    contact(t, 'Raději nám napíšete?', 'Ozvěte se nám, jak je Vám to milejší.'),
    footer(t, 5, 'Kde nás najdete'),
  ],
};

const PICTURE: Record<BookingKind, string> = {
  created: '/email/rezervace-potvrzeni.jpg', moved: '/email/rezervace-zmena.jpg', remind: '/email/rezervace-pripominka.jpg', cancelled: '/email/rezervace-zruseni.jpg',
};

const firstLook = (kind: BookingKind): MotifDef => {
  const t = TONES[kind];
  const night = mixHex(t.ink, '#000000', 0.45);
  return {
    name: 'Vzhled 1', tag: 'ilustrace', photo: PICTURE[kind], radius: 14,
    fonts: { head: HEAD, body: BODY, mono: 'Helvetica,Arial' },
    colors: { page: '#e8ebee', paper: PAPER, ink: t.ink, accent: t.tone, muted: t.muted },
    dark: { page: mixHex(night, '#000000', 0.45), paper: night, alt: mixHex(night, '#ffffff', 0.08), ink: '#f1f3f4', muted: '#b4bbc1', line: mixHex(night, '#ffffff', 0.18) },
    checkTitle: '',
    sections: PARTS[kind](t),
  };
};

/** The looks of each e-mail. One for now; the picker shows whatever is here. */
export const BOOKING_MOTIFS: Record<BookingKind, Record<string, MotifDef>> = {
  created: { zaklad: firstLook('created') }, moved: { zaklad: firstLook('moved') }, remind: { zaklad: firstLook('remind') }, cancelled: { zaklad: firstLook('cancelled') },
};

const SUBJECT: Record<BookingKind, string> = {
  created: 'Rezervace potvrzena • {{termin.datum_kratke}} v {{termin.zacatek}}',
  moved: 'Změna termínu • nově {{termin.den_ve}} {{termin.datum_kratke}} v {{termin.zacatek}}',
  remind: 'Uvidíme se {{termin.kdy}} v {{termin.zacatek}} • {{termin.nazev}}',
  cancelled: 'Zrušení termínu • {{termin.datum_kratke}} v {{termin.zacatek}}',
};
const PREHEADER: Record<BookingKind, string> = {
  created: 'Vše k Vaší návštěvě včetně cesty na recepci.',
  moved: 'Původní termín už neplatí. Místo zůstává stejné.',
  remind: 'Co si připravit a kudy se dostanete na recepci.',
  cancelled: 'Omlouváme se za změnu. Rádi Vám pomůžeme s náhradním termínem.',
};

/* ── fresh, saved, checked ── */

/** The parts the e-mail cannot do without: they carry the booked service and the patient's name. */
export const LOCKED_SECTIONS: ReadonlySet<string> = new Set(['term']);

const freshMotif = (kind: BookingKind, d: MotifDef): MotifState => {
  const sections = freshSections(d);
  // The opening keeps its colours in the dark mode: its picture does not change either.
  const header = sections.header!;
  header.dbg = header.bg;
  header.dfg = header.fg;
  return { colors: { ...d.colors }, photo: d.photo, subject: SUBJECT[kind], preheader: PREHEADER[kind], iconStyle: 'soft', iconColor: TONES[kind].mid, sections };
};

export function freshBooking(kind: BookingKind, logo: string | null = null): BookingDesign {
  const looks = BOOKING_MOTIFS[kind];
  return { v: 1, design: Object.keys(looks)[0]!, logo, designs: Object.fromEntries(Object.entries(looks).map(([id, d]) => [id, freshMotif(kind, d)])) };
}

export function parseBooking(kind: BookingKind, json: string | null | undefined): BookingDesign {
  const design = parseDesign(freshBooking(kind), json);
  for (const state of Object.values(design.designs)) {
    for (const key of LOCKED_SECTIONS) {
      const section = state.sections[key];
      if (section !== undefined) section.show = true;
    }
  }
  return design;
}

/** The designs as the server holds them; an e-mail it has none for starts from the shipped look. */
export const bookingDocOf = (items: ReadonlyArray<{ code: string; designJson: string | null }>): BookingDoc =>
  Object.fromEntries(BOOKING_KINDS.map((k) => [k, parseBooking(k, items.find((i) => i.code === BOOKING_CODE[k])?.designJson)])) as BookingDoc;

export const bookingSubject = (design: BookingDesign): string => plainText(motifOf(design).subject);

/** What keeps an e-mail from being saved, in the words the editor shows. */
export function bookingProblems(doc: BookingDoc): Record<string, string> {
  const out: Record<string, string> = {};
  for (const kind of BOOKING_KINDS) {
    const subject = bookingSubject(doc[kind]);
    if (subject === '') out[`template.${kind}`] = 'Napište předmět e-mailu.';
    else if (subject.length > 200) out[`template.${kind}`] = 'Předmět je příliš dlouhý (nejvýše 200 znaků).';
  }
  return out;
}

/* ── the preview's patient ── */

/** What the preview can pretend: whether the registration is finished, how soon the visit is, whether a reason is sent. */
export const PREVIEW_CASES: Record<BookingKind, ReadonlyArray<readonly [number, string]>> = {
  created: [[0, 'Hotová registrace'], [1, 'Registrace chybí']],
  moved: [[0, 'Hotová registrace'], [1, 'Registrace chybí']],
  remind: [[1, 'Den předem'], [3, '3 dny předem']],
  cancelled: [[0, 'Bez důvodu'], [1, 'S důvodem']],
};
/** The preview case in which a part that is not always sent can be seen. */
export const CASE_OF_SECTION: Record<string, number> = { finish: 1, reason: 1 };

const minutesText = (n: number): string => `${n} ${n === 1 ? 'minuta' : n >= 2 && n <= 4 ? 'minuty' : 'minut'}`;

export function bookingSample(kind: BookingKind, gender: Gender, which: number, arrivalMinutes: number, clinic: ClinicInfo): Record<string, string> {
  const F = gender === 'F';
  const arrival = 9 * 60 - arrivalMinutes;
  const kdy = kind === 'remind' && which === 1 ? 'zítra' : 've čtvrtek 14. ledna';
  return {
    ...clinicSample(clinic),
    'klient.osloveni': F ? 'Dobrý den, paní Nováková' : 'Dobrý den, pane Nováku', 'klient.cele_jmeno': F ? 'Jana Nováková' : 'Jan Novák', 'klient.jmeno': F ? 'Jana' : 'Jan',
    'klient.mohl': F ? 'mohla' : 'mohl', 'klient.byl': F ? 'byla' : 'byl', 'klient.vybral': F ? 'vybrala' : 'vybral',
    'termin.nazev': 'Komplexní sportovní prohlídka', 'termin.skupina': 'Sportovní lékařské prohlídky',
    'termin.den': 'čtvrtek', 'termin.den_ve': 've čtvrtek', 'termin.datum_slovy': '14. ledna 2027', 'termin.datum_kratke': '14. ledna',
    'termin.zacatek': '9:00', 'termin.konec': '10:00', 'termin.prichod': `${Math.floor(arrival / 60)}:${String(arrival % 60).padStart(2, '0')}`,
    'termin.predem': minutesText(arrivalMinutes), 'termin.delka': '60 minut',
    'termin.kdy': kdy, 'termin.kdy_titulek': kdy.charAt(0).toUpperCase() + kdy.slice(1),
    'termin.puvodni_den': 'středa', 'termin.puvodni_datum_kratke': '13. ledna', 'termin.puvodni_zacatek': '10:00',
    'odkaz.sprava': '#', 'odkaz.kalendar': '#', 'odkaz.objednat': '#', 'odkaz.dokonceni': (kind === 'created' || kind === 'moved') && which === 1 ? '#' : '',
    duvod: kind === 'cancelled' && which === 1 ? 'Lékař onemocněl.' : '',
  };
}
