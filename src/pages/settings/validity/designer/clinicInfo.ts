/*
 * What the designer knows about the clinic (from Údaje ordinace, `/api/public/clinic`) and the sample client the preview
 * pretends to write to. The saved e-mail never carries any of the sample: it keeps `{{key}}`; only the opening-hours
 * table and the map link are baked from the clinic's own details.
 */
import type { PublicClinic } from '../../../../api/clinicSettings';
import { missingText } from '../clinicGaps';

export interface ClinicInfo {
  /** Empty when the clinic has not filled it in: the preview says so, and the server sends no reminder until it is there. */
  name: string;
  phone: string;
  email: string;
  address: string;
  /** The town / quarter of the header's right corner (setting `pub.contactCity`); empty when not set, as the server then sends it. */
  city: string;
  /** Parking / public transport (setting `pub.parkingInfo`); empty when not set. */
  parking: string;
  /** Which door to use (setting `pub.entranceInfo`); empty when not set. Only the appointment e-mails show it. */
  entrance: string;
  hoursText: string;
  hours: Array<readonly [string, string]>;
}

/** Údaje ordinace that the public clinic endpoint does not carry: read with the staff settings (`readSettings`). */
export const CLINIC_EXTRA_KEYS = { city: 'pub.contactCity', parking: 'pub.parkingInfo', entrance: 'pub.entranceInfo' } as const;
export interface ClinicExtra { city: string; parking: string; entrance?: string }
export const clinicExtraOf = (values: Record<string, string> | undefined): ClinicExtra => ({
  city: (values?.[CLINIC_EXTRA_KEYS.city] ?? '').trim(),
  parking: (values?.[CLINIC_EXTRA_KEYS.parking] ?? '').trim(),
  entrance: (values?.[CLINIC_EXTRA_KEYS.entrance] ?? '').trim(),
});

const TIME = '(?:\\d{1,2}(?:[:.]\\d{2})?\\s*[–—-]\\s*\\d{1,2}(?:[:.]\\d{2})?|zavřeno|zavreno)';
const HOURS_ROW = new RegExp(`^(.*?)[\\s:,]+(${TIME})\\s*$`, 'i');

/** "Po–Pá 7:00–18:00; So 8:00–12:00" becomes rows of [days, time]; text that is not that stays one row. */
export function hoursRows(text: string): Array<readonly [string, string]> {
  const parts = text.split(/\s*(?:;|\n|\|)\s*/).map((p) => p.trim()).filter((p) => p !== '');
  return parts.map((part) => {
    const m = HOURS_ROW.exec(part);
    return m === null || (m[1] ?? '').trim() === '' ? ([part, ''] as const) : ([(m[1] ?? '').trim(), (m[2] ?? '').trim()] as const);
  });
}

export function clinicInfoOf(clinic: PublicClinic | undefined, extra?: ClinicExtra): ClinicInfo {
  const text = (clinic?.openingHours ?? '').trim();
  const address = (clinic?.address ?? '').trim();
  return {
    name: (clinic?.name ?? '').trim(),
    phone: (clinic?.phone ?? '').trim(),
    email: (clinic?.email ?? '').trim(),
    address,
    city: extra?.city ?? '',
    parking: extra?.parking ?? '',
    entrance: extra?.entrance ?? '',
    hoursText: text,
    hours: hoursRows(text),
  };
}

/** A Google Maps search for the address. Without an address the placeholder stays and the server fills it in. */
export function mapsUrlOf(address: string): string {
  return address === ''
    ? 'https://www.google.com/maps/search/?api=1&query={{klinika.adresa}}'
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

export type Gender = 'M' | 'F';

/** The clinic's own details for a preview; an empty one says that it is missing. */
export const clinicSample = (clinic: ClinicInfo): Record<string, string> => ({
  'klinika.nazev': clinic.name === '' ? missingText('name') : clinic.name,
  'klinika.telefon': clinic.phone === '' ? missingText('phone') : clinic.phone,
  'klinika.email': clinic.email === '' ? missingText('email') : clinic.email,
  'klinika.mesto': clinic.city === '' ? missingText('city') : clinic.city,
  'klinika.adresa': clinic.address === '' ? missingText('address') : clinic.address,
  'klinika.hodiny': clinic.hoursText === '' ? missingText('hours') : clinic.hoursText,
  'klinika.parkovani': clinic.parking === '' ? missingText('parking') : clinic.parking,
  'klinika.vchod': clinic.entrance === '' ? missingText('entrance') : clinic.entrance,
});

/** The sample client of the preview: invented, with the clinic's own details filled in. */
export function sampleData(gender: Gender, offset: number, clinic: ClinicInfo): Record<string, string> {
  const n = Math.abs(offset);
  const dny = n === 1 ? 'den' : n <= 4 ? 'dny' : 'dní';
  const kdy = offset === 0 ? 'dnes' : offset < 0 ? (n === 7 ? 'za týden' : `za ${n} ${dny}`) : (n === 14 ? 'před dvěma týdny' : n === 7 ? 'před týdnem' : `před ${n} ${n === 1 ? 'dnem' : 'dny'}`);
  const F = gender === 'F';
  return {
    'klient.osloveni': F ? 'Dobrý den, paní Nováková' : 'Dobrý den, pane Nováku',
    'klient.jmeno': F ? 'Jana' : 'Jan',
    'klient.mohl': F ? 'mohla' : 'mohl',
    'klient.byl': F ? 'byla' : 'byl',
    'klient.objednal': F ? 'objednala' : 'objednal',
    'prohlidka.datum': '24. 1. 2026',
    'prohlidka.datum_slovy': '24. ledna 2026',
    'prohlidka.platnost_do': '24. 1. 2027',
    'prohlidka.dni': offset === 0 ? 'dnes' : `${n} ${dny}`,
    'prohlidka.kdy': kdy,
    ...clinicSample(clinic),
  };
}
