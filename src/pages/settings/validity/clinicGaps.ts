/*
 * Clinic details a reminder text uses (Telefon ordinace, …) come from Údaje ordinace. When one is empty the sent
 * e-mail would have a gap, so the live preview shows a red "… není nastavený" in its place instead.
 */
import type { PublicClinic } from '../../../api/clinicSettings';
import { PUBLIC_CLINIC_KEYS } from '../../../api/clinicSettings';

export type ClinicField = 'name' | 'phone' | 'email' | 'address' | 'city' | 'hours' | 'parking' | 'entrance';

/** Town, parking and the entrance are not on the public clinic card; they come from their own settings. */
export interface ClinicGapExtra { city: string; parking: string; entrance?: string }

export const CLINIC_FIELDS: ReadonlyArray<{ field: ClinicField; placeholder: string; label: string; missing: string; settingKey: string }> = [
  { field: 'name', placeholder: 'klinika.nazev', label: 'Název ordinace', missing: 'Název ordinace není nastavený', settingKey: PUBLIC_CLINIC_KEYS.name },
  { field: 'phone', placeholder: 'klinika.telefon', label: 'Telefon ordinace', missing: 'Telefon ordinace není nastavený', settingKey: PUBLIC_CLINIC_KEYS.phone },
  { field: 'email', placeholder: 'klinika.email', label: 'E-mail ordinace', missing: 'E-mail ordinace není nastavený', settingKey: PUBLIC_CLINIC_KEYS.email },
  { field: 'address', placeholder: 'klinika.adresa', label: 'Adresa', missing: 'Adresa ordinace není nastavená', settingKey: PUBLIC_CLINIC_KEYS.address },
  { field: 'city', placeholder: 'klinika.mesto', label: 'Město / čtvrť', missing: 'Město / čtvrť není nastavené', settingKey: PUBLIC_CLINIC_KEYS.city },
  { field: 'hours', placeholder: 'klinika.hodiny', label: 'Otevírací doba', missing: 'Otevírací doba není nastavená', settingKey: PUBLIC_CLINIC_KEYS.openingHours },
  { field: 'parking', placeholder: 'klinika.parkovani', label: 'Parkování / MHD', missing: 'Parkování / MHD není nastavené', settingKey: PUBLIC_CLINIC_KEYS.parking },
  { field: 'entrance', placeholder: 'klinika.vchod', label: 'Kudy ke vchodu', missing: 'Cesta ke vchodu není nastavená', settingKey: PUBLIC_CLINIC_KEYS.entrance },
];

/** What the saved e-mails carry drawn or written in (the map, the initials, the hours table); the rest the server fills in when it sends. */
export const BAKED_FIELDS: readonly ClinicField[] = ['address', 'name', 'hours'];

/** The "[… není nastavený]" text the live preview shows in place of an empty detail. */
export const missingText = (field: ClinicField): string => `[${CLINIC_FIELDS.find((f) => f.field === field)?.missing ?? ''}]`;

const valueOf = (field: ClinicField, clinic: PublicClinic, extra?: ClinicGapExtra): string => {
  switch (field) {
    case 'hours': return clinic.openingHours ?? '';
    case 'city': return extra?.city ?? '';
    case 'parking': return extra?.parking ?? '';
    case 'entrance': return extra?.entrance ?? '';
    default: return clinic[field];
  }
};

const uses = (text: string, placeholder: string) => new RegExp(`\\{\\{\\s*${placeholder.replace('.', '\\.')}\\s*\\}\\}`).test(text);

/** The clinic details a text uses, in a fixed order. */
export const clinicFieldsIn = (text: string): ClinicField[] => CLINIC_FIELDS.filter((f) => uses(text, f.placeholder)).map((f) => f.field);

/** What a saved e-mail needs: the details it names and the list the editor wrote into it (neededDetails.ts). */
export const clinicFieldsOfSaved = (html: string): ClinicField[] => {
  const listed = [...html.matchAll(/<!--needs:([a-z.,]*)-->/g)].flatMap((m) => (m[1] ?? '').split(','));
  return CLINIC_FIELDS.filter((f) => listed.includes(f.placeholder) || uses(html, f.placeholder)).map((f) => f.field);
};

/** Those of them that Údaje ordinace leave empty. */
export const missingOf = (needed: readonly ClinicField[], clinic: PublicClinic | undefined, extra?: ClinicGapExtra): ClinicField[] =>
  (clinic === undefined ? [] : needed.filter((field) => valueOf(field, clinic, extra).trim() === ''));

/** The server names a missing detail by its placeholder. */
export const fieldsOfPlaceholders = (placeholders: readonly string[]): ClinicField[] =>
  CLINIC_FIELDS.filter((f) => placeholders.includes(f.placeholder)).map((f) => f.field);

/** Red on a light chip: readable on a white card, on a photo, on an orange button and in the dark mode alike. */
export const MISSING_STYLE = { color: '#C62828', backgroundColor: '#FDECEA', fontWeight: 700, borderRadius: '4px', padding: '0 4px' } as const;
const MISSING_CSS = 'color:#C62828;background-color:#FDECEA;font-weight:700;border-radius:4px;padding:0 4px;-webkit-box-decoration-break:clone;box-decoration-break:clone';
const MARKERS = CLINIC_FIELDS.map((f) => missingText(f.field).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');

/** The live preview's html with every "[… není nastavený]" in red. Only text is touched, never an attribute (alt, href). */
export const redMissing = (html: string): string =>
  html.replace(new RegExp(`<[^>]*>|${MARKERS}`, 'g'), (m) => (m.startsWith('<') ? m : `<span data-missing="" style="${MISSING_CSS}">${m}</span>`));

/** A plain text (the inbox line) cut into pieces, so that the missing details can be shown in red. */
export const splitMissing = (text: string): Array<{ text: string; missing: boolean }> =>
  text.split(new RegExp(`(${MARKERS})`)).map((part, i) => ({ text: part, missing: i % 2 === 1 })).filter((p) => p.text !== '');
