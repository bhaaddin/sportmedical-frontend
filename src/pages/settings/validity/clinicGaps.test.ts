import { describe, expect, it } from 'vitest';
import { clinicFieldsIn, clinicFieldsOfSaved, missingOf, missingText, redMissing, splitMissing } from './clinicGaps';

const clinic = { name: '', email: 'zz@example.invalid', phone: '', address: '', bookingEnabled: true, openingHours: null };

describe('missing clinic details', () => {
  it('lists every empty detail the text uses, the name too', () => {
    const text = '{{klinika.nazev}} {{klinika.telefon}} {{klinika.email}} {{klinika.adresa}} {{klinika.mesto}} {{klinika.hodiny}} {{klinika.parkovani}}';
    expect(missingOf(clinicFieldsIn(text), clinic, { city: '', parking: '' })).toEqual(['name', 'phone', 'address', 'city', 'hours', 'parking']);
  });
  it('ignores details the text does not use and details that are filled', () => {
    expect(missingOf(clinicFieldsIn('{{klinika.mesto}} {{klinika.parkovani}}'), clinic, { city: 'Praha 4', parking: '' })).toEqual(['parking']);
  });
  it('writes the marker the preview shows', () => {
    expect(missingText('city')).toBe('[Město / čtvrť není nastavené]');
    expect(missingText('phone')).toBe('[Telefon ordinace není nastavený]');
  });
  it('paints the marker red in the text, never inside an attribute', () => {
    const m = missingText('city');
    const out = redMissing(`<img alt="${m}"><b>${m}</b> [jiný text]`);
    expect(out).toContain(`<img alt="${m}">`);
    expect(out).toMatch(/<b><span data-missing="" style="color:#C62828[^"]*">\[Město \/ čtvrť není nastavené\]<\/span><\/b> \[jiný text\]$/);
  });
  it('cuts a plain line at the markers', () => {
    expect(splitMissing(`Volejte ${missingText('phone')}.`)).toEqual([
      { text: 'Volejte ', missing: false }, { text: missingText('phone'), missing: true }, { text: '.', missing: false },
    ]);
  });

  it('reads what a saved e-mail needs from its text and from the list the editor wrote', () => {
    expect(clinicFieldsOfSaved('<p>{{klinika.telefon}}</p><!--needs:klinika.adresa,klinika.hodiny-->')).toEqual(['phone', 'address', 'hours']);
    expect(clinicFieldsOfSaved('<p>{{klient.jmeno}}</p>')).toEqual([]);
  });
});
