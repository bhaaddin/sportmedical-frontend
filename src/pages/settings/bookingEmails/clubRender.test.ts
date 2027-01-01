/* The four e-mails to a club: each says whose order it is, carries the link it is sent for, and asks the server only for what it knows. */
import { describe, expect, it } from 'vitest';
import { clinicInfoOf } from '../validity/designer/clinicInfo';
import { motifOf, serializeKind } from '../validity/designer/designModel';
import { bookingDocOf, bookingSample, caseOfField, freshBooking, parseBooking } from './bookingDesign';
import type { BookingDesign } from './bookingDesign';
import { buildAllBooking } from './bookingBuild';
import { BOOKING_CODE, CLUB_KINDS } from './bookingKinds';
import type { BookingKind } from './bookingKinds';
import { renderBooking } from './bookingRender';
import { CLUB_ROWS } from './clubDesign';

const PNG = 'data:image/png;base64,AAAA';
const images = { icon: () => PNG, monogram: () => PNG, map: () => PNG, settled: () => Promise.resolve() };
const clinic = clinicInfoOf(
  { name: 'ZZ klinika', phone: '+420 000 000 000', email: 'zz@example.invalid', address: 'ZZ ulice 1, Praha', bookingEnabled: true, openingHours: 'Po–Pá 8:00–16:00' },
  { city: 'Praha', parking: 'Parkoviště' },
);
const template = (kind: BookingKind, design: BookingDesign = freshBooking(kind)) =>
  renderBooking({ kind, design, mode: 'template', data: {}, clinic, origin: 'https://app.test', images }).html;
const preview = (kind: BookingKind, which: number) =>
  renderBooking({ kind, design: freshBooking(kind), mode: 'preview', data: bookingSample(kind, 'M', which, 10, clinic), clinic, origin: 'https://app.test', images }).html;

/* The details ClubEmailDocument.cs fills in. */
const KNOWN = new Set([
  'klub.nazev', 'objednavka.cislo', 'objednavka.sluzba', 'objednavka.mista', 'den.dalsi', 'cinnost.dalsi', 'zprava', 'odkaz.formular', 'odkaz.hraci',
  ...Array.from({ length: CLUB_ROWS }, (_, i) => [`den.${i + 1}`, `den.${i + 1}.cas`, `cinnost.${i + 1}`, `cinnost.${i + 1}.mista`]).flat(),
  'klinika.nazev', 'klinika.telefon', 'klinika.email', 'klinika.adresa', 'klinika.mesto', 'klinika.parkovani', 'klinika.hodiny', 'klinika.vchod',
]);

describe.each(CLUB_KINDS)('club e-mail "%s"', (kind) => {
  it('is clearly about a club: the badge, the name twice and a picture of its own', () => {
    const html = template(kind);
    expect(html).toContain('Klubová objednávka');
    expect(html.match(/\{\{klub\.nazev\}\}/g)!.length).toBeGreaterThanOrEqual(2);
    expect(html).toContain('https://app.test/email/klub-');
    expect(html).not.toMatch(/FC Příklad|\{\{klient\./);
    expect(preview(kind, 0)).toContain('FC Příklad');
  });

  it('keeps the name and the link even when every part it may hide is hidden', () => {
    const hidden = freshBooking(kind);
    for (const section of Object.values(motifOf(hidden).sections)) section.show = false;
    const html = template(kind, parseBooking(kind, serializeKind(hidden)));
    expect(html).toContain('{{klub.nazev}}');
    if (kind === 'clubInvite') expect(html).toContain('href="{{odkaz.formular}}"');
    if (kind === 'clubBooked') expect(html).toContain('href="{{odkaz.hraci}}"');
  });

  it('asks the server only for details it knows and closes every optional part', () => {
    const html = template(kind);
    const used = [...html.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map((m) => m[1]!);
    expect(used.filter((key) => !KNOWN.has(key))).toEqual([]);
    const open: string[] = [];
    for (const mark of html.matchAll(/<!--(\/?)if:([\w.]+)-->/g)) {
      if (mark[1] === '') { expect(open).not.toContain(mark[2]); expect(KNOWN.has(mark[2]!)).toBe(true); open.push(mark[2]!); } else expect(open.pop()).toBe(mark[2]);
    }
    expect(open).toEqual([]);
  });

  it('shows the message of the desk only when there is one', () => {
    expect(preview(kind, 1)).toContain('Vzkaz z ordinace');
    expect(preview(kind, 0)).not.toContain('Vzkaz z ordinace');
  });
});

describe('what each club e-mail is for', () => {
  it('the invitation leads to the form and never to the players\' link', () => {
    const html = template('clubInvite');
    expect(html).toContain('Vyplnit objednávku');
    expect(html).not.toContain('odkaz.hraci');
    expect(preview('clubInvite', 0)).not.toContain('únor'); // the days come later, by the number of players
  });

  it('the confirmation gives the players\' link as a button and written out; agreeing is asked only of a club that ordered itself', () => {
    const html = template('clubBooked');
    expect(html).toMatch(/Odkaz pro hráče a rodiče[\s\S]*Přepošlete[\s\S]*>\{\{odkaz\.hraci\}\}</);
    expect(html).toContain('Odsouhlasit termíny');
    expect(preview('clubBooked', 0)).toContain('Odsouhlasit termíny');
    expect(preview('clubBooked', 3)).not.toContain('Odsouhlasit termíny');
  });

  it('a cancelled order has its days crossed out and no link', () => {
    expect(preview('clubCancelled', 0)).toMatch(/line-through">pondělí 18\. ledna 2027</);
    expect(template('clubCancelled')).not.toMatch(/odkaz\.(hraci|formular)/);
  });

  it('says how many days did not fit', () => {
    expect(preview('clubBooked', 2)).toContain('a další 4 dny');
  });

  it.each([['created', 2, 0], ['moved', 4, 0], ['remind', 0, 1], ['cancelled', 2, 0]] as const)('names the club in the e-mail "%s" of an athlete who came through its link', (kind, club, other) => {
    expect(preview(kind, club)).toMatch(/Klubová objednávka[\s\S]*FC Příklad/);
    // They change the place within the club's days and register for it; booking outside the club is not offered.
    expect(preview(kind, club).includes('Změnit nebo zrušit')).toBe(kind !== 'cancelled');
    expect(preview(kind, club).includes('Dokončit registraci')).toBe(kind === 'created' || kind === 'moved');
    expect(preview(kind, club)).not.toMatch(/náhradní termín/);
    expect(preview(kind, other)).not.toContain('Klubová objednávka');
    expect(template(kind)).toContain('<!--if:klub.nazev-->');
    expect(caseOfField('term', 'club', kind)).toBe(club);
  });
});

it('builds the four club e-mails with uploaded pictures', async () => {
  const built = await buildAllBooking(bookingDocOf([], CLUB_KINDS), { clinic, origin: 'https://app.test', images, upload: () => Promise.resolve('https://api.invalid/a.png') });
  expect(built.map((b) => b.code)).toEqual(CLUB_KINDS.map((k) => BOOKING_CODE[k]));
  for (const one of built) {
    expect(one.subject).toContain('{{klub.nazev}}');
    expect(one.html + one.designJson).not.toContain('data:image');
    expect(one.html.length).toBeLessThan(900 * 1024);
  }
});
