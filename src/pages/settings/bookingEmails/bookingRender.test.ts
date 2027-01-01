/* The five appointment e-mails: what every one of them must carry, how the saved form differs from the preview, and what a saved design may not break. */
import { describe, expect, it } from 'vitest';
import { clinicInfoOf } from '../validity/designer/clinicInfo';
import { motifOf, serializeKind } from '../validity/designer/designModel';
import { bookingDocOf, bookingProblems, bookingSample, BOOKING_LAYOUTS, BOOKING_PLACEHOLDERS, freshBooking, parseBooking, savedSubject } from './bookingDesign';
import type { BookingDesign } from './bookingDesign';
import { buildAllBooking, neededByBooking } from './bookingBuild';
import { BOOKING_CODE, BOOKING_KINDS } from './bookingKinds';
import type { BookingKind } from './bookingKinds';
import { renderBooking } from './bookingRender';

const PNG = 'data:image/png;base64,AAAA';
const images = { icon: () => PNG, monogram: () => PNG, map: () => PNG, settled: () => Promise.resolve() };
const clinic = clinicInfoOf(
  { name: 'ZZ klinika', phone: '+420 000 000 000', email: 'zz@example.invalid', address: 'ZZ ulice 1, Praha', bookingEnabled: true, openingHours: 'Po–Pá 8:00–16:00' },
  { city: 'Praha', parking: 'Parkoviště' },
);
const template = (kind: BookingKind, design: BookingDesign = freshBooking(kind)) =>
  renderBooking({ kind, design, mode: 'template', data: {}, clinic, origin: 'https://app.test', images }).html;
const preview = (kind: BookingKind, which: number, design: BookingDesign = freshBooking(kind), dark = false) =>
  renderBooking({ kind, design, mode: 'preview', data: bookingSample(kind, 'M', which, 10, clinic), clinic, origin: 'https://app.test', images, dark }).html;

/** Every combination of layouts of one e-mail, one section at a time. */
const layoutsOf = (kind: BookingKind): BookingDesign[] => Object.keys(motifOf(freshBooking(kind)).sections).flatMap((section) =>
  Object.keys(BOOKING_LAYOUTS[section] ?? {}).map((layout) => {
    const design = freshBooking(kind);
    motifOf(design).sections[section]!.layout = Number(layout);
    return design;
  }));

describe.each(BOOKING_KINDS)('e-mail "%s"', (kind) => {
  it('always names the patient and the reserved service', () => {
    for (const design of [freshBooking(kind), ...layoutsOf(kind)]) {
      const html = template(kind, design);
      expect(html).toContain('{{klient.cele_jmeno}}');
      expect(html).toContain('{{termin.nazev}}');
    }
    expect(preview(kind, 0)).toContain('Jan Novák');
    expect(preview(kind, 0)).toContain('Komplexní sportovní prohlídka');
  });

  it('keeps them even when the design hides every part it may hide', () => {
    const hidden = freshBooking(kind);
    for (const section of Object.values(motifOf(hidden).sections)) section.show = false;
    const html = template(kind, parseBooking(kind, serializeKind(hidden)));
    expect(html).toContain('{{klient.cele_jmeno}}');
    expect(html).toContain('{{termin.nazev}}');
  });

  it('asks the server only for details it knows and never leaves sample data in the saved form', () => {
    const known = new Set([
      ...BOOKING_PLACEHOLDERS.map(([key]) => key),
      'odkaz.sprava', 'odkaz.kalendar', 'odkaz.dokonceni', 'odkaz.objednat', 'odkaz.podklady', 'duvod',
      'klinika.nazev', 'klinika.telefon', 'klinika.email', 'klinika.adresa', 'klinika.mesto', 'klinika.parkovani', 'klinika.hodiny', 'klinika.vchod', 'klinika.cesta',
      'klient.cele_jmeno', 'termin.skupina', 'termin.konec', 'termin.prichod', 'termin.predem', 'termin.delka', 'termin.kdy_titulek', 'termin.datum_kratke',
      'termin.puvodni_den', 'termin.puvodni_datum_kratke', 'termin.puvodni_zacatek',
      'termin.den_cislo', 'termin.mesic', 'termin.puvodni_den_cislo', 'termin.puvodni_mesic',
      'termin.puvodni_nazev', 'termin.puvodni_skupina', 'termin.puvodni_delka',
    ]);
    const html = template(kind);
    const used = [...html.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map((m) => m[1]!);
    expect(used.filter((key) => !known.has(key))).toEqual([]);
    expect(html).not.toMatch(/Novák|9:00/);
    expect(html).not.toContain('odkaz.odhlasit');
  });

  it('closes every optional part, and never puts one inside another of the same key (the server could not tell them apart)', () => {
    for (const design of [freshBooking(kind), ...layoutsOf(kind)]) {
      const open: string[] = [];
      for (const mark of template(kind, design).matchAll(/<!--(\/?)if:([\w.]+)-->/g)) {
        if (mark[1] === '') { expect(open).not.toContain(mark[2]); open.push(mark[2]!); } else expect(open.pop()).toBe(mark[2]);
      }
      expect(open).toEqual([]);
    }
  });

  it('is an e-mail: no script, no svg, an opening picture that can be exchanged for a colour', () => {
    const html = template(kind);
    expect(html).not.toMatch(/<script|<svg/);
    expect(html).toContain('https://app.test/email/rezervace-');
    const own = freshBooking(kind);
    Object.assign(motifOf(own).sections.header!, { media: 'color', bg: '#123456' });
    expect(template(kind, own)).not.toContain('/email/rezervace-');
    expect(template(kind, own)).toContain('#123456');
  });

  it('survives being saved and read again', () => {
    const design = freshBooking(kind);
    expect(serializeKind(parseBooking(kind, serializeKind(design)))).toBe(serializeKind(design));
    expect(serializeKind(parseBooking(kind, 'not json'))).toBe(serializeKind(design));
  });
});

describe('parts that are not always sent', () => {
  it('asks for the registration only when it is not finished', () => {
    expect(preview('created', 1)).toContain('Dokončit registraci');
    expect(preview('created', 0)).not.toContain('Dokončit registraci');
    expect(template('created')).toContain('<!--if:odkaz.dokonceni-->');
  });

  it('takes the way to the entrance from the clinic settings and leaves it out when it is empty', () => {
    expect(template('created')).toContain('<!--if:klinika.vchod-->');
    expect(preview('created', 0)).toContain('Cesta ke vchodu není nastavená');
  });

  it('shows the old and the new day of a moved appointment on two leaves of a calendar', () => {
    const live = preview('moved', 0);
    expect(live).toMatch(/line-through">13<[\s\S]*>středa<[\s\S]*>14<[\s\S]*>čtvrtek</);
    const saved = template('moved');
    for (const key of ['puvodni_den_cislo', 'puvodni_mesic', 'den_cislo', 'mesic']) expect(saved).toContain(`{{termin.${key}}}`);
    expect(template('created')).not.toContain('{{termin.den_cislo}}');
  });

  it('says only what changed about a booking: the time, the activity, or both', () => {
    const [time, activity, both] = [0, 1, 2].map((which) => preview('moved', which)) as [string, string, string];
    expect(time).toMatch(/Původní termín[\s\S]*Nový termín[\s\S]*Rezervovaná služba/);
    expect(time).not.toMatch(/Původní služba|Termín zůstává|45 minut|&rarr;/);
    expect(activity).toMatch(/Termín zůstává[\s\S]*Původní služba[\s\S]*Základní sportovní prohlídka[\s\S]*Nová služba[\s\S]*30 minut[\s\S]*&rarr; 60 minut/);
    expect(activity).not.toMatch(/Původní termín|line-through">13<|Fyzioterapie|Rezervovaná služba/);
    expect(both).toMatch(/line-through">13<[\s\S]*Vstupní konzultace[\s\S]*Fyzioterapie[\s\S]*Sportovní lékařské prohlídky/);
    expect(both).not.toContain('Termín zůstává');
    // What takes longer now is not among what stays the same.
    expect(time).toContain('>Délka<');
    expect(activity).not.toContain('>Délka<');
  });

  it('never mentions a price', () => {
    for (const which of [0, 1, 2]) expect(preview('moved', which)).not.toMatch(/Kč|\bcena\b/i);
  });

  it('has a title and a subject for each kind of change, in the preview and saved', () => {
    const subject = (which: number) => renderBooking({ kind: 'moved', design: freshBooking('moved'), mode: 'preview', data: bookingSample('moved', 'M', which, 10, clinic), clinic, origin: 'https://app.test', images }).subject;
    expect([0, 1, 2].map(subject)).toEqual([
      'Změna termínu • nově ve čtvrtek 14. ledna v 9:00', 'Změna rezervace • Komplexní sportovní prohlídka, 14. ledna v 9:00', 'Změna rezervace • Komplexní sportovní prohlídka, nově ve čtvrtek 14. ledna v 9:00',
    ]);
    const saved = savedSubject('moved', freshBooking('moved'));
    for (const key of ['zmena.jen_termin', 'zmena.jen_cinnost', 'zmena.oboji']) {
      expect(saved).toContain(`<!--if:${key}-->`);
      expect(template('moved')).toContain(`<!--if:${key}-->`);
    }
    expect(saved.length).toBeLessThan(1000);
    expect(savedSubject('created', freshBooking('created'))).not.toContain('<!--');
  });

  it('shows the sample map in the preview without an address, and never sends one', () => {
    const none = { ...clinic, address: '' };
    const html = (mode: 'preview' | 'template') => renderBooking({
      kind: 'created', design: freshBooking('created'), mode, data: bookingSample('created', 'M', 0, 10, none), clinic: none, origin: 'https://app.test', images,
    }).html;
    expect(html('preview')).toContain('alt="Mapa');
    expect(html('template')).not.toContain('alt="Mapa');
    expect(html('template')).not.toContain('Navigovat');
  });

  it('leaves the line about the place out when the clinic has no address', () => {
    expect(template('moved')).toMatch(/<!--if:klinika\.adresa--><tr>/);
  });

  it('lists only what this patient still owes, with one button to the page where it is done', () => {
    const [known, newcomer, , returned] = [0, 1, 2, 3].map((which) => preview('paperwork', which)) as [string, string, string, string];
    expect(known).toMatch(/Zdravotní dotazník[\s\S]*Výpis ze zdravotní dokumentace/);
    expect(known).not.toMatch(/>Registrace<|Nový výpis/);
    expect(newcomer).toContain('>Registrace<');
    expect(newcomer).not.toContain('>Zdravotní dotazník<');
    expect(returned).toContain('Nový výpis ze zdravotní dokumentace');
    const saved = template('paperwork');
    for (const key of ['chybi.registrace', 'chybi.dotaznik', 'chybi.vypis', 'chybi.vypis_znovu', 'odkaz.podklady']) expect(saved).toContain(`<!--if:${key}-->`);
    expect(saved).toContain('href="{{odkaz.podklady}}"');
  });

  it('tells the reason of a cancellation only when the desk gave one to the patient', () => {
    expect(preview('cancelled', 1)).toContain('Lékař onemocněl.');
    expect(preview('cancelled', 0)).not.toContain('Důvod zrušení');
    expect(template('cancelled')).toContain('<!--if:duvod-->');
  });
});

describe('saving', () => {
  it('builds all the e-mails with uploaded pictures and no data address left', async () => {
    const upload = () => Promise.resolve('https://api.invalid/a.png');
    const built = await buildAllBooking(bookingDocOf([]), { clinic, origin: 'https://app.test', images, upload });
    expect(built.map((b) => b.code)).toEqual(BOOKING_KINDS.map((k) => BOOKING_CODE[k]));
    for (const one of built) {
      expect(one.subject).not.toBe('');
      expect(one.html + one.designJson).not.toContain('data:image');
      expect(one.html.length).toBeLessThan(900 * 1024);
    }
  });

  it('refuses an empty subject', () => {
    const doc = bookingDocOf([]);
    motifOf(doc.moved).subject = '<p>&nbsp;</p>';
    expect(Object.keys(bookingProblems(doc))).toEqual(['template.moved']);
    const other = bookingDocOf([]);
    motifOf(other.moved).subjects!.b = ' ';
    expect(Object.keys(bookingProblems(other))).toEqual(['template.moved']);
  });
});

describe('the clinic details an e-mail needs', () => {
  const nothing = clinicInfoOf({ name: 'ZZ klinika', phone: '', email: '', address: '', bookingEnabled: true }, { city: '', parking: '' });
  const footer = (layout: number, over: Record<string, string> = {}): BookingDesign => {
    const design = freshBooking('created');
    const part = motifOf(design).sections.footer!;
    part.layout = layout;
    Object.assign(part.fields, over);
    return design;
  };

  it('are read from what it really shows, so a layout without parking does not ask for it', () => {
    expect(neededByBooking('created', footer(1))).toEqual(expect.arrayContaining(['address', 'hours', 'parking', 'entrance']));
    const short = neededByBooking('created', footer(5));
    expect(short).toContain('address');
    expect(short).not.toContain('parking');
    expect(short).not.toContain('hours');
    const hidden = footer(1);
    motifOf(hidden).sections.footer!.show = false;
    expect(neededByBooking('created', hidden)).not.toContain('hours');
  });

  it('are saved with the e-mail for the server', async () => {
    const [saved] = await buildAllBooking({ created: freshBooking('created') } as never, { clinic: nothing, origin: 'https://app.test', images, upload: () => Promise.resolve('https://app.test/x.png') });
    expect(saved!.html).toMatch(/<!--needs:[a-z.,]*klinika\.adresa,[a-z.,]*klinika\.hodiny[a-z.,]*--><\/body>/);
  });

  it.each([1, 2, 3, 4, 5])('leave the heading of an empty "Kudy k nám" out (layout %i)', (layout) => {
    const draw = (over: Record<string, string>) => renderBooking({ kind: 'created', design: footer(layout, { title: 'ZZ KUDY', ...over }), mode: 'template', data: {}, clinic: nothing, origin: '', images }).html;
    expect(draw({ parking: '', way: '' })).not.toContain('ZZ KUDY');
    const html = draw({});
    if (layout === 5) expect(html).not.toContain('ZZ KUDY');
    else expect(html).toMatch(/<!--if:klinika\.cesta-->[\s\S]*ZZ KUDY[\s\S]*<!--\/if:klinika\.cesta-->/);
    expect(template('created', footer(layout, { title: 'ZZ KUDY' }))).toContain('ZZ KUDY');
  });
});
