import { describe, expect, it } from 'vitest';
import { missingClinicFields, missingText } from './clinicGaps';

const clinic = { name: '', email: 'zz@example.invalid', phone: '', address: '', bookingEnabled: true, openingHours: null };

describe('missing clinic details', () => {
  it('lists every empty detail the text uses, the name never', () => {
    const text = '{{klinika.nazev}} {{klinika.telefon}} {{klinika.email}} {{klinika.adresa}} {{klinika.mesto}} {{klinika.hodiny}} {{klinika.parkovani}}';
    expect(missingClinicFields(text, clinic, { city: '', parking: '' })).toEqual(['phone', 'address', 'city', 'hours', 'parking']);
  });
  it('ignores details the text does not use and details that are filled', () => {
    expect(missingClinicFields('{{klinika.mesto}} {{klinika.parkovani}}', clinic, { city: 'Praha 4', parking: '' })).toEqual(['parking']);
  });
  it('writes the marker the preview shows', () => {
    expect(missingText('city')).toBe('[Město / čtvrť není nastavené]');
    expect(missingText('phone')).toBe('[Telefon ordinace není nastavený]');
  });
});
