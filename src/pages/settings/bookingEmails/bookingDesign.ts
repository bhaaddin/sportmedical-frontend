/*
 * The e-mails about an appointment - created, moved, reminder, cancelled, what is still missing - and those to a club (clubDesign.ts) as designs of
 * the same editor that makes the validity reminders. Every e-mail has a form of its own (the owner's draft "Rezervácie V2") and a list of looks with
 * one look so far: a further one is a further entry of BOOKING_MOTIFS, nothing else.
 *
 * Pure configuration and data, no React and no browser. What the parts look like is in bookingRender.ts.
 */
import { ALL_KINDS, BOOKING_CODE, BOOKING_KINDS, isClubKind, isPortalKind } from './bookingKinds';
import type { BookingKind } from './bookingKinds';
import { mixHex } from '../validity/designer/colorMath';
import { SECTION_LAYOUTS, freshSections, motifOf, parseDesign, plainText } from '../validity/designer/designModel';
import type { KindDesign, LayoutDef, MotifDef, MotifState, SectionDef } from '../validity/designer/designModel';
import { clinicSample } from '../validity/designer/clinicInfo';
import type { ClinicInfo, Gender } from '../validity/designer/clinicInfo';
import { BODY, HEAD, HELP, HELP_TEXT, PAPER, bring, button, contact, finish, footer, manage, opening, part } from './bookingParts';
import type { Tone } from './bookingParts';
import { CLUB_CASES, CLUB_LABEL, CLUB_PARTS, CLUB_PICTURE, CLUB_PICTURES, CLUB_PREHEADER, CLUB_SUBJECT, CLUB_TONES, clubSample, withTodaysWords } from './clubDesign';
import { PORTAL_CASES, PORTAL_LABEL, PORTAL_PARTS, PORTAL_PICTURE, PORTAL_PICTURES, PORTAL_PREHEADER, PORTAL_SUBJECT, PORTAL_TONES, portalSample } from './portalDesign';

export type BookingDesign = KindDesign<string>;
/** The designs of one page: the e-mails about an appointment, those to a club, or those about the portal. */
export type BookingDoc = Record<BookingKind, BookingDesign>;
export const kindsIn = (doc: BookingDoc): BookingKind[] => ALL_KINDS.filter((kind) => kind in doc);

/* ── the client's details the texts can carry ── */

export const BOOKING_PLACEHOLDERS: ReadonlyArray<readonly [string, string]> = [
  ['klient.osloveni', 'Oslovení'], ['klient.cele_jmeno', 'Celé jméno'], ['klient.jmeno', 'Jméno klienta'], ['klient.mohl', 'mohl/mohla'], ['klient.byl', 'byl/byla'], ['klient.vybral', 'vybral/vybrala'],
  ['termin.nazev', 'Rezervovaná služba'], ['termin.skupina', 'Skupina služeb'], ['termin.kdy', 'Kdy (zítra, ve čtvrtek…)'], ['termin.kdy_titulek', 'Kdy – velké písmeno'],
  ['termin.den', 'Den v týdnu'], ['termin.den_ve', 've čtvrtek'], ['termin.datum_slovy', 'Datum slovy'], ['termin.datum_kratke', 'Datum bez roku'],
  ['termin.zacatek', 'Začátek'], ['termin.konec', 'Konec'], ['termin.prichod', 'Čas příchodu'], ['termin.predem', 'O kolik dříve přijít'], ['termin.delka', 'Délka'],
  ['termin.puvodni_den', 'Původní den'], ['termin.puvodni_datum_kratke', 'Původní datum'], ['termin.puvodni_zacatek', 'Původní čas'],
  ['klub.nazev', 'Název klubu'], ['termin.puvodni_nazev', 'Původní služba'], ['termin.puvodni_skupina', 'Původní skupina služeb'], ['termin.puvodni_delka', 'Původní délka'], ['duvod', 'Důvod zrušení'],
  ['klinika.nazev', 'Název ordinace'], ['klinika.telefon', 'Telefon ordinace'], ['klinika.email', 'E-mail ordinace'],
  ['klinika.mesto', 'Město / čtvrť'], ['klinika.adresa', 'Adresa'], ['klinika.hodiny', 'Otevírací hodiny'], ['klinika.parkovani', 'Parkování / MHD'], ['klinika.vchod', 'Kudy ke vchodu'],
];

/* ── labels of the editor ── */

/** `section.field` first, then `field`; what is not here keeps the reminders' label. */
export const BOOKING_FIELD_LABEL: Record<string, string> = {
  ...CLUB_LABEL, ...PORTAL_LABEL,
  badge: 'Štítek vpravo nahoře', date: 'Řádek pod nadpisem', btn: 'Text tlačítka', way: 'Kudy k nám – vchod', sign: 'Podpis',
  'moved:header.title': 'Nadpis – změna termínu', 'header.title_c': 'Nadpis – změna činnosti', 'header.title_b': 'Nadpis – změna termínu i činnosti',
  'moved:intro.text': 'Text – změna termínu', 'intro.text_c': 'Text – změna činnosti', 'intro.text_b': 'Text – změna termínu i činnosti',
  'term.stay': 'Popisek, když termín zůstává', 'term.so': 'Popisek původní služby', 'term.sn': 'Popisek nové služby', 'term.len': 'Popisek délky',
  ...Object.fromEntries(['created', 'moved', 'remind', 'cancelled', 'paperwork'].map((kind) => [`${kind}:term.club`, 'Popisek klubu (jen z klubového odkazu)'])), 'term.l1': 'Popisek služby', 'term.old': 'Popisek původního termínu', 'term.neu': 'Popisek nového termínu', 'button.text': 'Text tlačítka',
  'arrive.l1': 'Popisek', 'arrive.v1': 'Čas příchodu', 'arrive.hint': 'Řádek pod časem',
  'missing.t1': 'Registrace – nadpis', 'missing.p1': 'Registrace – text', 'missing.t2': 'Zdravotní dotazník – nadpis', 'missing.p2': 'Zdravotní dotazník – text',
  'missing.t3': 'Výpis – nadpis', 'missing.p3': 'Výpis – text', 'missing.t4': 'Výpis, který nešel použít – nadpis', 'missing.p4': 'Výpis, který nešel použít – text',
  b1: 'Položka 1', b2: 'Položka 2', b3: 'Položka 3', b4: 'Položka 4', b5: 'Položka 5',
  t1: 'Příchod – nadpis', p1: 'Příchod – text', t2: 'Začátek – nadpis', p2: 'Začátek – text', t3: 'Konec – nadpis', p3: 'Konec – text',
};
export const BOOKING_ICON_LABEL: Record<string, string> = {
  club: 'Ikonka u klubu', badge: 'Ikonka ve štítku', service: 'Ikonka u služby', person: 'Ikonka u jména', time: 'Ikonka u délky', cancel: 'Ikonka u zrušeného termínu', item: 'Ikonka u položek', note: 'Ikonka', registration: 'Ikonka u registrace', questionnaire: 'Ikonka u dotazníku', report: 'Ikonka u výpisu',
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
  ['/email/rezervace-potvrzeni.jpg', 'Stopky'], ['/email/rezervace-zmena.jpg', 'Kalendáře'], ['/email/rezervace-pripominka.jpg', 'Východ slunce'], ['/email/rezervace-zruseni.jpg', 'Obálka'], ['/email/rezervace-podklady.jpg', 'Seznam podkladů'],
];
export const isDrawnPicture = (src: string): boolean => [...BOOKING_PICTURES, ...CLUB_PICTURES, ...PORTAL_PICTURES].some(([own]) => own === src);

/* ── the parts ── */

const CLUB_ORDER = 'Klubová objednávka';

const TONES: Record<BookingKind, Tone> = {
  created: { deep: '#083e38', onDeep: PAPER, panel: '#083e38', tone: '#00604f', mid: '#0b8a70', pale: '#eff8f4', hi: '#a4f6c6', ink: '#172425', muted: '#566664' },
  moved: { deep: '#192142', onDeep: PAPER, panel: '#192142', tone: '#324da9', mid: '#4a68d4', pale: '#f1f4fe', hi: '#b3c6ff', ink: '#192039', muted: '#59617d' },
  remind: { deep: '#ffb758', onDeep: '#332117', panel: '#332117', tone: '#943d12', mid: '#c9601d', pale: '#fff6e8', hi: '#943d12', ink: '#332117', muted: '#735a49' },
  cancelled: { deep: '#faeae7', onDeep: '#39222a', panel: '#39222a', tone: '#913a47', mid: '#b8505e', pale: '#fff6f3', hi: '#a64148', ink: '#39222a', muted: '#785c64' },
  paperwork: { deep: '#2c1c4d', onDeep: PAPER, panel: '#2c1c4d', tone: '#6b3fa8', mid: '#8759c8', pale: '#f7f3fd', hi: '#d9c6ff', ink: '#241a36', muted: '#675d78' },
  ...CLUB_TONES, ...PORTAL_TONES,
};

const PARTS: Record<BookingKind, (t: Tone) => SectionDef[]> = {
  created: (t) => [
    opening(t, 'check', { badge: 'Potvrzeno', title: `Váš termín je <span style="color:${t.hi}">potvrzený.</span>` }),
    part(t, 'term', 'Karta s termínem', { l1: 'Rezervovaná služba', club: CLUB_ORDER }, { card: PAPER, icons: { service: 'heartbeat', person: 'user', time: 'clock' } }),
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
    opening(t, 'arrows-left-right', {
      badge: 'Změněno',
      title: `Váš termín<br><span style="color:${t.hi}">se změnil.</span>`,
      title_c: `Vaše<br>vyšetření<br><span style="color:${t.hi}">se změnilo.</span>`,
      title_b: `Vaše<br>rezervace<br><span style="color:${t.hi}">se změnila.</span>`,
    }),
    part(t, 'term', 'Karta s termínem', {
      old: 'Původní termín', neu: 'Nový termín', stay: 'Termín zůstává', l1: 'Rezervovaná služba', so: 'Původní služba', sn: 'Nová služba', len: 'Délka', club: CLUB_ORDER,
    }, { card: PAPER, icons: { service: 'heartbeat', time: 'clock', person: 'user' } }),
    part(t, 'intro', 'Oslovení, text a tlačítko', {
      title: '{{klient.osloveni}},', text: 'Váš nový termín je <b>{{termin.den_ve}} {{termin.datum_slovy}} v {{termin.zacatek}}</b>. Původní termín už neplatí.',
      text_c: 'nově Vás čeká <b>{{termin.nazev}}</b>. Termín zůstává beze změny: <b>{{termin.den_ve}} {{termin.datum_slovy}} v {{termin.zacatek}}</b>.',
      text_b: 'nově Vás čeká <b>{{termin.nazev}}</b>, a to <b>{{termin.den_ve}} {{termin.datum_slovy}} v {{termin.zacatek}}</b>. Původní rezervace už neplatí.',
    }),
    part(t, 'note', 'Vše je domluveno', { title: 'Vše je domluveno', text: 'Změnu už máme v rezervaci zapsanou. Zbývá jen upravit záznam ve Vašem kalendáři.' }, { card: t.pale, icons: { note: 'check' } }),
    button(t, 'Upravit termín v kalendáři'),
    finish(t),
    part(t, 'same', 'Co zůstává stejné', { title: 'Co zůstává stejné', l1: 'Délka', v1: '{{termin.delka}}', l2: 'Místo', v2: '{{klinika.adresa}}' }, { icons: { i1: 'clock', i2: 'map-pin' } }),
    manage(t, 'Změna se Vám nehodí?', ''),
    contact(t, HELP, HELP_TEXT),
    footer(t, 1, 'Kudy k nám'),
  ],
  remind: (t) => [
    opening(t, 'bell-ringing', { badge: 'Připomínka', title: '{{termin.kdy_titulek}}<br><span style="font-size:1.25em">v {{termin.zacatek}}</span>', date: '{{termin.den}} {{termin.datum_slovy}}' }),
    part(t, 'arrive', 'Příchod na recepci', { l1: 'Příchod na recepci', v1: '{{termin.prichod}}', hint: '{{klinika.adresa}}' }, { bg: '#ffedd0', icons: { i1: 'clock' } }),
    part(t, 'term', 'Rezervovaná služba', { l1: 'Rezervovaná služba', club: CLUB_ORDER }, { icons: { service: 'heartbeat', person: 'user', time: 'clock' } }),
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
    part(t, 'term', 'Karta se zrušeným termínem', { old: 'Zrušený termín', l1: 'Zrušená služba', club: CLUB_ORDER }, { card: PAPER, icons: { cancel: 'x-circle', service: 'heartbeat' } }),
    part(t, 'intro', 'Oslovení a text', {
      title: '{{klient.osloveni}},', text: 'Váš termín {{termin.den_ve}} {{termin.datum_kratke}} v {{termin.zacatek}} jsme museli zrušit. Víme, že Vám tím měníme plány, a mrzí nás to.',
    }),
    part(t, 'reason', 'Důvod zrušení (jen když ho recepce pošle)', { title: 'Důvod zrušení', text: '{{duvod}}' }, { card: t.pale, icons: { note: 'chat-circle-text' } }),
    part(t, 'again', 'Náhradní termín a tlačítko (ne z klubového odkazu)', {
      title: 'Najdeme Vám jiný termín',
      text: 'Vyberte si prosím nový čas online. Pokud Vás brzy čeká závod nebo potřebujete posudek do určitého dne, zavolejte nám. Projdeme s Vámi nejbližší volné termíny.',
    }),
    button(t, 'Vybrat náhradní termín'),
    part(t, 'end', 'Poděkování a podpis', { text: 'Děkujeme za pochopení.', sign: 'Tým {{klinika.nazev}}' }),
    contact(t, 'Raději nám napíšete?', 'Ozvěte se nám, jak je Vám to milejší.'),
    footer(t, 5, 'Kde nás najdete'),
  ],
  paperwork: (t) => [
    opening(t, 'clock-countdown', { badge: 'Před prohlídkou', title: `Co nám ještě<br><span style="color:${t.hi}">od Vás chybí.</span>`, date: '' }),
    part(t, 'term', 'Karta s termínem', { l1: 'Rezervovaná služba', club: CLUB_ORDER }, { card: PAPER, icons: { service: 'heartbeat', person: 'user', time: 'clock' } }),
    part(t, 'intro', 'Oslovení, text a tlačítko', {
      title: '{{klient.osloveni}},', text: 'Váš termín <b>{{termin.den_ve}} {{termin.datum_kratke}} v {{termin.zacatek}}</b> platí. Aby prohlídka proběhla bez zdržení, doplňte prosím předem, co ještě nemáme.',
    }),
    part(t, 'missing', 'Seznam toho, co chybí', {
      title: 'Zbývá doplnit',
      t1: 'Registrace', p1: 'Vaše údaje a zdravotní dotazník. Vyplníte je v klidu doma.',
      t2: 'Zdravotní dotazník', p2: 'Odpovědi si lékař projde ještě před Vaším příchodem.',
      t3: 'Výpis ze zdravotní dokumentace', p3: 'Vystaví Vám ho praktický lékař. Nám stačí fotka z telefonu, nebo soubor PDF.',
      t4: 'Nový výpis ze zdravotní dokumentace', p4: 'Výpis, který jste poslali, jsme bohužel nemohli použít. Pošlete nám prosím jiný.',
    }, { card: t.pale, icons: { registration: 'user', questionnaire: 'heart', report: 'stethoscope' } }),
    button(t, 'Doplnit teď'),
    part(t, 'note', 'Odkaz je osobní', { title: 'Odkaz je jen pro Vás', text: 'Nepřeposílejte ho prosím nikomu dalšímu, vede k Vaší rezervaci.' }, { card: PAPER, icons: { note: 'shield-check' } }),
    contact(t, HELP, 'Rádi Vám s podklady poradíme.'),
    footer(t, 1, 'Kudy k nám'),
  ],
  ...CLUB_PARTS, ...PORTAL_PARTS,
};

const PICTURE: Record<BookingKind, string> = {
  created: '/email/rezervace-potvrzeni.jpg', moved: '/email/rezervace-zmena.jpg', remind: '/email/rezervace-pripominka.jpg', cancelled: '/email/rezervace-zruseni.jpg', paperwork: '/email/rezervace-podklady.jpg',
  ...CLUB_PICTURE, ...PORTAL_PICTURE,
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
  created: { zaklad: firstLook('created') },
  moved: { zaklad: firstLook('moved') },
  remind: { zaklad: firstLook('remind') },
  cancelled: { zaklad: firstLook('cancelled') },
  paperwork: { zaklad: firstLook('paperwork') },
  clubInvite: { zaklad: firstLook('clubInvite') },
  clubBooked: { zaklad: firstLook('clubBooked') },
  clubMoved: { zaklad: firstLook('clubMoved') },
  clubCancelled: { zaklad: firstLook('clubCancelled') },
  portalAccess: { zaklad: firstLook('portalAccess') },
  portalPassword: { zaklad: firstLook('portalPassword') },
  portalEmail: { zaklad: firstLook('portalEmail') },
};

const SUBJECT: Record<BookingKind, string> = {
  created: 'Rezervace potvrzena • {{termin.datum_kratke}} v {{termin.zacatek}}',
  moved: 'Změna termínu • nově {{termin.den_ve}} {{termin.datum_kratke}} v {{termin.zacatek}}',
  remind: 'Uvidíme se {{termin.kdy}} v {{termin.zacatek}} • {{termin.nazev}}',
  cancelled: 'Zrušení termínu • {{termin.datum_kratke}} v {{termin.zacatek}}',
  paperwork: 'Co nám ještě chybí k prohlídce • {{termin.datum_kratke}} v {{termin.zacatek}}',
  ...CLUB_SUBJECT, ...PORTAL_SUBJECT,
};
/** A changed booking has a subject for each situation; the first is SUBJECT.moved. */
const SUBJECTS: Partial<Record<BookingKind, Record<string, string>>> = {
  moved: {
    c: 'Změna rezervace • {{termin.nazev}}, {{termin.datum_kratke}} v {{termin.zacatek}}',
    b: 'Změna rezervace • {{termin.nazev}}, nově {{termin.den_ve}} {{termin.datum_kratke}} v {{termin.zacatek}}',
  },
};
const PREHEADER: Record<BookingKind, string> = {
  created: 'Vše k Vaší návštěvě včetně cesty na recepci.',
  moved: 'Co se změnilo a co zůstává stejné.',
  remind: 'Co si připravit a kudy se dostanete na recepci.',
  cancelled: 'Omlouváme se za změnu. Rádi Vám pomůžeme s náhradním termínem.',
  paperwork: 'Stačí pár minut z telefonu nebo počítače. Termín Vám zůstává.',
  ...CLUB_PREHEADER, ...PORTAL_PREHEADER,
};

/* ── fresh, saved, checked ── */

/** The parts an e-mail cannot do without: the booked service with the patient's name (or the club), and the link it was sent for. */
const LOCKED: Partial<Record<BookingKind, readonly string[]>> = { clubInvite: ['term', 'button'], clubBooked: ['term', 'players'], portalAccess: ['term', 'button'], portalPassword: ['term', 'button'], paperwork: ['term', 'missing', 'button'] };
export const lockedSections = (kind: BookingKind): readonly string[] => LOCKED[kind] ?? ['term'];

const freshMotif = (kind: BookingKind, d: MotifDef): MotifState => {
  const sections = freshSections(d);
  // The opening keeps its colours in the dark mode: its picture does not change either.
  const header = sections.header!;
  header.dbg = header.bg;
  header.dfg = header.fg;
  return { colors: { ...d.colors }, photo: d.photo, subject: SUBJECT[kind], ...(SUBJECTS[kind] ? { subjects: { ...SUBJECTS[kind] } } : {}), preheader: PREHEADER[kind], iconStyle: 'soft', iconColor: TONES[kind].mid, sections };
};

export function freshBooking(kind: BookingKind, logo: string | null = null): BookingDesign {
  const looks = BOOKING_MOTIFS[kind];
  return { v: 1, design: Object.keys(looks)[0]!, logo, designs: Object.fromEntries(Object.entries(looks).map(([id, d]) => [id, freshMotif(kind, d)])) };
}

export function parseBooking(kind: BookingKind, json: string | null | undefined): BookingDesign {
  const design = parseDesign(freshBooking(kind), json);
  for (const state of Object.values(design.designs)) {
    for (const key of lockedSections(kind)) {
      const section = state.sections[key];
      if (section !== undefined) section.show = true;
    }
  }
  return design;
}

const savedJson = (kind: BookingKind, json: string | null | undefined) => (kind.startsWith('club') && json ? withTodaysWords(json) : json);
/** The designs as the server holds them; an e-mail it has none for starts from the shipped look. */
export const bookingDocOf = (items: ReadonlyArray<{ code: string; designJson: string | null }>, kinds: readonly BookingKind[] = BOOKING_KINDS): BookingDoc =>
  Object.fromEntries(kinds.map((k) => [k, parseBooking(k, savedJson(k, items.find((i) => i.code === BOOKING_CODE[k])?.designJson))])) as BookingDoc;

/** What can have changed: the preview's case, the server's key for it, the suffix of its own texts and how the editor calls it. */
export const CHANGES = [
  { which: 0, key: 'zmena.jen_termin', field: '', name: 'Změna termínu' },
  { which: 1, key: 'zmena.jen_cinnost', field: '_c', name: 'Změna činnosti' },
  { which: 2, key: 'zmena.oboji', field: '_b', name: 'Změna termínu i činnosti' },
] as const;
const subjectKey = (field: string): string | null => (field === '' ? null : field.slice(1));
export const SUBJECT_SLOTS = CHANGES.map(({ field, name, which }) => ({ key: subjectKey(field), label: `Předmět – ${name.toLowerCase()}`, which }));

/** The subject of one situation (`_c`, `_b`), or the only one. */
export const bookingSubject = (design: BookingDesign, field = ''): string => {
  const motif = motifOf(design);
  const key = subjectKey(field);
  return plainText(key === null ? motif.subject : (motif.subjects?.[key] ?? ''));
};
/** The subject as it is saved: with a part for every situation where there is more than one. */
export const savedSubject = (kind: BookingKind, design: BookingDesign, text: (plain: string) => string = (plain) => plain): string => (kind !== 'moved'
  ? text(bookingSubject(design))
  : CHANGES.map(({ key, field }) => `<!--if:${key}-->${text(bookingSubject(design, field))}<!--/if:${key}-->`).join(''));

/** What keeps an e-mail from being saved, in the words the editor shows. */
export function bookingProblems(doc: BookingDoc): Record<string, string> {
  const out: Record<string, string> = {};
  for (const kind of kindsIn(doc)) {
    const subjects = (kind === 'moved' ? CHANGES.map(({ field }) => field) : ['']).map((field) => bookingSubject(doc[kind], field));
    if (subjects.includes('')) out[`template.${kind}`] = 'Napište předmět e-mailu.';
    else if (subjects.some((subject) => subject.length > 200)) out[`template.${kind}`] = 'Předmět je příliš dlouhý (nejvýše 200 znaků).';
  }
  return out;
}

/* ── the preview's patient ── */

const FROM_CLUB = 'Z klubového odkazu';
/** What the preview can pretend: whether the registration is finished, how soon the visit is, whether a reason is sent, an athlete's place. */
export const PREVIEW_CASES: Record<BookingKind, ReadonlyArray<readonly [number, string]>> = {
  created: [[0, 'Hotová registrace'], [1, 'Registrace chybí'], [2, FROM_CLUB]],
  moved: [[0, 'Termín'], [1, 'Činnost'], [2, 'Obojí'], [3, 'Registrace chybí'], [4, FROM_CLUB]],
  remind: [[1, 'Den předem'], [3, '3 dny předem'], [0, FROM_CLUB]],
  cancelled: [[0, 'Bez důvodu'], [1, 'S důvodem'], [2, FROM_CLUB]],
  paperwork: [[0, 'Dotazník a výpis'], [1, 'Nový hráč'], [3, 'Výpis nešel použít'], [2, FROM_CLUB]],
  ...CLUB_CASES, ...PORTAL_CASES,
};
const clubCase = (kind: BookingKind): number | undefined => PREVIEW_CASES[kind].find(([, name]) => name === FROM_CLUB)?.[0];
/** The preview case in which a part that is not always sent can be seen. */
export const caseOfSection = (section: string, kind: BookingKind): number | undefined => (section === 'finish' ? (kind === 'moved' ? 3 : 1) : section === 'reason' || section === 'message' ? 1 : undefined);
/** The case in which one text of a changed booking can be seen. */
export const caseOfField = (section: string, field: string, kind: BookingKind): number | undefined => {
  if (field === 'club') return clubCase(kind);
  if (section === 'missing') return field.endsWith('1') ? 1 : field.endsWith('4') ? 3 : field === 'title' ? undefined : 0;
  if (kind !== 'moved') return undefined;
  const id = `${section}.${field}`;
  if (id === 'term.stay') return 1;
  if (['term.so', 'term.sn', 'term.len'].includes(id)) return 2;
  if (['term.old', 'term.neu', 'term.l1', 'header.title', 'intro.text'].includes(id)) return 0;
  return CHANGES.find((c) => c.field !== '' && field.endsWith(c.field))?.which;
};

const minutesText = (n: number): string => `${n} ${n === 1 ? 'minuta' : n >= 2 && n <= 4 ? 'minuty' : 'minut'}`;

export function bookingSample(kind: BookingKind, gender: Gender, which: number, arrivalMinutes: number, clinic: ClinicInfo): Record<string, string> {
  if (isClubKind(kind)) return { ...clinicSample(clinic), ...clubSample(kind, which) };
  if (isPortalKind(kind)) return { ...clinicSample(clinic), ...portalSample(kind, gender === 'F') };
  const F = gender === 'F';
  const arrival = 9 * 60 - arrivalMinutes;
  const activity = kind === 'moved' && (which === 1 || which === 2);
  const time = kind === 'moved' && which !== 1;
  const club = which === clubCase(kind);
  const yes = (holds: boolean): string => (holds ? 'ano' : '');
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
    'termin.den_cislo': '14', 'termin.mesic': 'leden', 'termin.puvodni_den_cislo': '13', 'termin.puvodni_mesic': 'leden',
    'termin.puvodni_nazev': activity ? (which === 2 ? 'Vstupní konzultace' : 'Základní sportovní prohlídka') : '',
    'termin.puvodni_skupina': which === 2 ? 'Fyzioterapie' : 'Sportovní lékařské prohlídky', 'termin.puvodni_delka': which === 2 ? '45 minut' : '30 minut',
    'zmena.termin': yes(time), 'zmena.cinnost': yes(activity), 'zmena.jen_termin': yes(time && !activity), 'zmena.jen_cinnost': yes(activity && !time), 'zmena.oboji': yes(activity && time),
    'zmena.sluzba': yes(activity && which === 2), 'zmena.jina_delka': yes(activity), 'zmena.stejna_delka': yes(kind === 'moved' && !activity),
    // An athlete changes their place within the club's days and registers for it; booking outside the club is not offered.
    'odkaz.sprava': '#', 'odkaz.kalendar': '#', 'odkaz.objednat': club ? '' : '#', 'odkaz.dokonceni': (kind === 'created' && which === 1) || (kind === 'moved' && which === 3) || (club && (kind === 'created' || kind === 'moved')) ? '#' : '',
    'klub.nazev': club ? 'FC Příklad' : '',
    'odkaz.podklady': kind === 'paperwork' ? '#' : '', 'chybi.registrace': yes(kind === 'paperwork' && which === 1), 'chybi.dotaznik': yes(kind === 'paperwork' && (which === 0 || which === 2)),
    'chybi.vypis': yes(kind === 'paperwork' && which !== 3), 'chybi.vypis_znovu': yes(kind === 'paperwork' && which === 3),
    duvod: kind === 'cancelled' && which === 1 ? 'Lékař onemocněl.' : '',
  };
}
