/*
 * Clinic details a reminder text uses (Telefon ordinace, …) come from Údaje ordinace. When one is empty the sent
 * e-mail would have a gap, so the live preview shows a red "… není nastavený" in its place instead.
 */
import type { PublicClinic } from '../../../api/clinicSettings';
import { PUBLIC_CLINIC_KEYS } from '../../../api/clinicSettings';

export type ClinicField = 'name' | 'phone' | 'email' | 'address' | 'city' | 'hours' | 'parking';

/** Town and parking are not on the public clinic card; they come from their own settings. */
export interface ClinicGapExtra { city: string; parking: string }

export const CLINIC_FIELDS: ReadonlyArray<{ field: ClinicField; placeholder: string; label: string; missing: string; settingKey: string }> = [
  { field: 'name', placeholder: 'klinika.nazev', label: 'Název ordinace', missing: 'Název ordinace není nastavený', settingKey: PUBLIC_CLINIC_KEYS.name },
  { field: 'phone', placeholder: 'klinika.telefon', label: 'Telefon ordinace', missing: 'Telefon ordinace není nastavený', settingKey: PUBLIC_CLINIC_KEYS.phone },
  { field: 'email', placeholder: 'klinika.email', label: 'E-mail ordinace', missing: 'E-mail ordinace není nastavený', settingKey: PUBLIC_CLINIC_KEYS.email },
  { field: 'address', placeholder: 'klinika.adresa', label: 'Adresa', missing: 'Adresa ordinace není nastavená', settingKey: PUBLIC_CLINIC_KEYS.address },
  { field: 'city', placeholder: 'klinika.mesto', label: 'Město / čtvrť', missing: 'Město / čtvrť není nastavené', settingKey: PUBLIC_CLINIC_KEYS.city },
  { field: 'hours', placeholder: 'klinika.hodiny', label: 'Otevírací doba', missing: 'Otevírací doba není nastavená', settingKey: PUBLIC_CLINIC_KEYS.openingHours },
  { field: 'parking', placeholder: 'klinika.parkovani', label: 'Parkování / MHD', missing: 'Parkování / MHD není nastavené', settingKey: PUBLIC_CLINIC_KEYS.parking },
];

/** The "[… není nastavený]" text the live preview shows in place of an empty detail. */
export const missingText = (field: ClinicField): string => `[${CLINIC_FIELDS.find((f) => f.field === field)?.missing ?? ''}]`;

const valueOf = (field: ClinicField, clinic: PublicClinic, extra?: ClinicGapExtra): string => {
  switch (field) {
    case 'hours': return clinic.openingHours ?? '';
    case 'city': return extra?.city ?? '';
    case 'parking': return extra?.parking ?? '';
    default: return clinic[field];
  }
};

const uses = (text: string, placeholder: string) => new RegExp(`\\{\\{\\s*${placeholder.replace('.', '\\.')}\\s*\\}\\}`).test(text);
const pattern = (placeholder: string) => new RegExp(`\\{\\{\\s*${placeholder.replace('.', '\\.')}\\s*\\}\\}`, 'g');

/** The clinic details the text uses that Údaje ordinace leave empty, in a fixed order. */
export function missingClinicFields(text: string, clinic: PublicClinic | undefined, extra?: ClinicGapExtra): ClinicField[] {
  if (clinic === undefined) return [];
  // An empty name is never a gap: the server writes "SportMedical Diagnostics" then.
  return CLINIC_FIELDS.filter((f) => f.field !== 'name' && uses(text, f.placeholder) && valueOf(f.field, clinic, extra).trim() === '').map((f) => f.field);
}

/** The draft as the preview is asked for it: each missing detail becomes a red, clickable "… není nastavený". */
export function markMissing(subject: string, body: string, missing: ClinicField[]): { subject: string; body: string } {
  let s = subject;
  let b = body;
  for (const f of CLINIC_FIELDS.filter((x) => missing.includes(x.field))) {
    s = s.replace(pattern(f.placeholder), `[${f.missing}]`);
    b = b.replace(
      pattern(f.placeholder),
      `<span data-missing="${f.field}" style="color:#C62828;font-weight:700;text-decoration:underline;cursor:pointer">${f.missing}</span>`,
    );
  }
  return { subject: s, body: b };
}
