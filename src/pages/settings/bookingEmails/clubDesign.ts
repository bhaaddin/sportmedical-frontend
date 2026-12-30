/*
 * The four e-mails to a club: the link to its order form, the confirmation with the link for the players, a change and a
 * cancellation. They share one colour family and pictures of their own, so nobody takes them for an e-mail about one patient.
 * The club's name comes from the club's card; nobody types it.
 */
import type { SectionDef } from '../validity/designer/designModel';
import { HELP, PAPER, bring, button, contact, footer, opening, part } from './bookingParts';
import type { Tone } from './bookingParts';
import type { ClubKind } from './bookingKinds';

const NIGHT = { deep: '#2b1857', onDeep: PAPER, panel: '#2b1857', tone: '#5a35b5', mid: '#7a57cf', pale: '#f5f1fd', hi: '#ffc83d', ink: '#221740', muted: '#655c7c' };
export const CLUB_TONES: Record<ClubKind, Tone> = {
  clubInvite: NIGHT, clubBooked: NIGHT, clubMoved: NIGHT, clubCancelled: { ...NIGHT, deep: '#ebe4f8', onDeep: '#221740', hi: '#5a35b5' },
};

export const CLUB_PLACEHOLDERS: ReadonlyArray<readonly [string, string]> = [
  ['klub.nazev', 'Název klubu'], ['objednavka.cislo', 'Číslo objednávky'], ['objednavka.sluzba', 'Služba'], ['objednavka.mista', 'Počet míst'], ['den.1', 'První den'], ['den.1.cas', 'První den – hodiny'],
  ['odkaz.formular', 'Adresa objednávky'], ['odkaz.hraci', 'Adresa pro hráče'], ['zprava', 'Vzkaz recepce'],
  ['klinika.nazev', 'Název ordinace'], ['klinika.telefon', 'Telefon ordinace'], ['klinika.email', 'E-mail ordinace'],
  ['klinika.mesto', 'Město / čtvrť'], ['klinika.adresa', 'Adresa'], ['klinika.hodiny', 'Otevírací hodiny'], ['klinika.parkovani', 'Parkování / MHD'], ['klinika.vchod', 'Kudy ke vchodu'],
];

export const CLUB_LABEL: Record<string, string> = {
  'term.club': 'Popisek klubu', 'term.days': 'Popisek dnů', 'term.acts': 'Popisek činností', 'term.sum': 'Popisek součtu', 'term.no': 'Popisek čísla objednávky',
  'players.btn': 'Text tlačítka', 'players.copy': 'Popisek adresy',
  'steps.t1': 'Krok 1 – nadpis', 'steps.p1': 'Krok 1 – text', 'steps.t2': 'Krok 2 – nadpis', 'steps.p2': 'Krok 2 – text', 'steps.t3': 'Krok 3 – nadpis', 'steps.p3': 'Krok 3 – text',
};

export const CLUB_PICTURE: Record<ClubKind, string> = {
  clubInvite: '/email/klub-objednavka.jpg', clubBooked: '/email/klub-potvrzeni.jpg', clubMoved: '/email/klub-zmena.jpg', clubCancelled: '/email/klub-zruseni.jpg',
};
export const CLUB_PICTURES: ReadonlyArray<readonly [string, string]> = [
  [CLUB_PICTURE.clubInvite, 'Tabule trenéra'], [CLUB_PICTURE.clubBooked, 'Dresy'], [CLUB_PICTURE.clubMoved, 'Střídání'], [CLUB_PICTURE.clubCancelled, 'Píšťalka'],
];

const clubOpening = (t: Tone, icon: string, title: string): SectionDef =>
  opening(t, icon, { badge: 'Klubová objednávka', title, date: `<span style="color:${t.hi}">{{klub.nazev}}</span>` });
const card = (t: Tone, days: string, icon = 'trophy'): SectionDef => part(t, 'term', 'Karta s klubem, dny a činnostmi', {
  club: 'Klub', days, acts: 'Činnosti', sum: 'Celkem', no: 'Číslo objednávky',
}, { card: PAPER, icons: { club: icon } });
const hello = (t: Tone, text: string, label = 'Oslovení a text'): SectionDef => part(t, 'intro', label, { title: 'Dobrý den,', text });
const message = (t: Tone): SectionDef => part(t, 'message', 'Vzkaz recepce (jen když ho napíše)', { title: 'Vzkaz z ordinace', text: '{{zprava}}' }, { card: t.pale, icons: { note: 'chat-circle-text' } });
const players = (t: Tone, title: string, text: string): SectionDef => part(t, 'players', 'Odkaz pro hráče a rodiče', {
  title, text, btn: 'Otevřít přihlášení hráčů', copy: 'Adresa ke zkopírování',
}, { fg: t.ink, card: t.pale, btn: t.tone, icons: { note: 'person-simple-run' } });
const note = (t: Tone, title: string, text: string): SectionDef => part(t, 'note', 'Soubor do kalendáře', { title, text }, { card: t.pale, icons: { note: 'calendar-check' } });
const foot = (t: Tone, layout: number, title: string): SectionDef => footer(t, layout, title, 'Tento e-mail se týká objednávky Vašeho klubu u nás.');
const HELP_CLUB = 'S objednávkou i s výběrem dnů Vám rádi pomůžeme.';

export const CLUB_PARTS: Record<ClubKind, (t: Tone) => SectionDef[]> = {
  clubInvite: (t) => [
    clubOpening(t, 'trophy', 'Objednejte<br>svůj tým.'),
    card(t, 'Dny, ze kterých můžete vybírat'),
    hello(t, 'pro klub <b>{{klub.nazev}}</b> jsme připravili objednávku. Vyberete v ní činnosti, počty hráčů a dny, které Vám vyhovují. Zabere to jen pár minut.', 'Oslovení, text a tlačítko'),
    button(t, 'Vyplnit objednávku'),
    message(t),
    part(t, 'steps', 'Jak to probíhá', {
      title: 'Jak to probíhá',
      t1: 'Vyplníte objednávku', p1: 'Stačí činnosti, počty hráčů a dny. Jména hráčů psát nemusíte.',
      t2: 'Potvrdíme Vám termíny', p2: 'Čas pro Váš klub zarezervujeme a pošleme Vám odkaz pro hráče.',
      t3: 'Hráči se přihlásí sami', p3: 'Každý hráč nebo rodič si přes odkaz vybere svůj čas.',
    }),
    contact(t, HELP, HELP_CLUB),
    foot(t, 1, 'Kudy k nám'),
  ],
  clubBooked: (t) => [
    clubOpening(t, 'check', 'Váš tým má<br>rezervováno.'),
    card(t, 'Rezervované dny'),
    hello(t, 'objednávku klubu <b>{{klub.nazev}}</b> jsme potvrdili. Čas máte zarezervovaný, teď už se stačí přihlásit.'),
    players(t, 'Odkaz pro hráče a rodiče', 'Přepošlete prosím tento odkaz hráčům a rodičům. Každý si v něm sám vybere svůj čas.'),
    message(t),
    note(t, 'Termíny do kalendáře', 'Soubor v příloze stačí otevřít a rezervované dny se uloží do Vašeho kalendáře.'),
    { ...bring(t), label: 'Co si mají hráči vzít s sebou', fields: { ...bring(t).fields, title: 'Co si mají hráči vzít s sebou' } },
    contact(t, HELP, HELP_CLUB),
    foot(t, 1, 'Kudy k nám'),
  ],
  clubMoved: (t) => [
    clubOpening(t, 'arrows-left-right', 'Termíny týmu<br>se změnily.'),
    card(t, 'Nově platí'),
    hello(t, 'rezervace klubu <b>{{klub.nazev}}</b> se změnila. Platí dny a hodiny uvedené výše, původní už neplatí.'),
    message(t),
    players(t, 'Odkaz pro hráče zůstává stejný', 'Nic nového hráčům posílat nemusíte. O změně jim ale prosím dejte vědět.'),
    note(t, 'Oprava v kalendáři', 'Soubor v příloze stačí otevřít a dny ve Vašem kalendáři se upraví.'),
    contact(t, 'Změna se Vám nehodí?', 'Zavolejte nám nebo napište. Najdeme společně jiné dny.'),
    foot(t, 1, 'Kudy k nám'),
  ],
  clubCancelled: (t) => [
    clubOpening(t, 'x-circle', 'Rezervace<br>je zrušená.'),
    card(t, 'Zrušené dny', 'x-circle'),
    hello(t, 'rezervaci klubu <b>{{klub.nazev}}</b> jsme museli zrušit. Víme, že to celému týmu mění plány, a mrzí nás to.'),
    message(t),
    note(t, 'Dejte prosím vědět hráčům', 'Odkaz pro hráče už neplatí. Soubor v příloze odstraní zrušené dny z Vašeho kalendáře.'),
    contact(t, 'Domluvíme nové dny', 'Zavolejte nám nebo napište a najdeme pro Váš tým náhradní termín.'),
    foot(t, 5, 'Kde nás najdete'),
  ],
};

export const CLUB_SUBJECT: Record<ClubKind, string> = {
  clubInvite: 'Objednávka pro klub {{klub.nazev}} • vyberte prosím termíny',
  clubBooked: 'Klub {{klub.nazev}} má rezervováno • uvnitř je odkaz pro hráče',
  clubMoved: 'Změna termínů • klub {{klub.nazev}}',
  clubCancelled: 'Zrušení rezervace • klub {{klub.nazev}}',
};
export const CLUB_PREHEADER: Record<ClubKind, string> = {
  clubInvite: 'Vyplníte činnosti, počty hráčů a dny. Hráči se pak přihlásí sami.',
  clubBooked: 'Přepošlete odkaz hráčům a rodičům, každý si vybere svůj čas.',
  clubMoved: 'Které dny a hodiny teď pro Váš klub platí.',
  clubCancelled: 'Omlouváme se za změnu. Rádi domluvíme nové dny.',
};

const PLAIN: ReadonlyArray<readonly [number, string]> = [[0, 'Bez vzkazu'], [1, 'Se vzkazem'], [2, 'Hodně dnů']];
export const CLUB_CASES: Record<ClubKind, ReadonlyArray<readonly [number, string]>> = {
  clubInvite: [[0, 'S nabídkou dnů'], [3, 'Bez nabídky'], [1, 'Se vzkazem']], clubBooked: PLAIN, clubMoved: PLAIN, clubCancelled: PLAIN,
};

/** How many days and činnosti an e-mail lists by name; the server knows the same number (ClubEmailDocument.MaxRows). */
export const CLUB_ROWS = 8;
const DAYS = ['pondělí 18. ledna 2027', 'úterý 19. ledna 2027', 'pátek 22. ledna 2027', 'pondělí 25. ledna 2027', 'úterý 26. ledna 2027', 'středa 27. ledna 2027', 'čtvrtek 28. ledna 2027', 'pátek 29. ledna 2027'];

/** The preview's club; `which` is the case (1 = with a message, 2 = many days, 3 = no days offered). */
export function clubSample(kind: ClubKind, which: number): Record<string, string> {
  const invite = kind === 'clubInvite';
  const days = which === 3 ? [] : DAYS.slice(0, which === 2 ? CLUB_ROWS : 3);
  const acts = invite ? [] : [['Komplexní sportovní prohlídka', '18 míst'], ['Základní sportovní prohlídka', '6 míst']];
  return {
    'klub.nazev': 'FC Příklad', 'objednavka.cislo': 'KO-1A2B3C4D', 'objednavka.sluzba': 'Sportovní lékařské prohlídky', 'objednavka.mista': invite ? '' : '24 míst',
    ...Object.fromEntries(days.flatMap((day, i) => [[`den.${i + 1}`, day], [`den.${i + 1}.cas`, invite ? '' : i % 2 === 0 ? '8:00–12:00' : '8:00–14:30']])),
    'den.dalsi': which === 2 ? 'a další 4 dny' : '',
    ...Object.fromEntries(acts.flatMap(([name, seats], i) => [[`cinnost.${i + 1}`, name!], [`cinnost.${i + 1}.mista`, seats!]])),
    'odkaz.formular': invite ? 'https://vase-ordinace.cz/klub-objednavka/ukazka' : '', 'odkaz.hraci': invite ? '' : 'https://vase-ordinace.cz/klub/ukazka',
    zprava: which === 1 ? 'Prosíme, aby hráči přišli v dresu. Šatna je v přízemí vlevo.' : '',
  };
}
