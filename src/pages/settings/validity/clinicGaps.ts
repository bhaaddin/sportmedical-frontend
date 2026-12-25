/*
 * Clinic details a reminder text uses (Telefon ordinace, …) come from Údaje ordinace. When one is empty the sent
 * e-mail would have a gap, so the live preview shows a red "… není nastavený" in its place instead.
 */
import type { PublicClinic } from '../../../api/clinicSettings';
import { PUBLIC_CLINIC_KEYS } from '../../../api/clinicSettings';

export type ClinicField = 'name' | 'phone' | 'email';

export const CLINIC_FIELDS: ReadonlyArray<{ field: ClinicField; placeholder: string; label: string; missing: string; settingKey: string }> = [
  { field: 'name', placeholder: 'klinika.nazev', label: 'Název ordinace', missing: 'Název ordinace není nastavený', settingKey: PUBLIC_CLINIC_KEYS.name },
  { field: 'phone', placeholder: 'klinika.telefon', label: 'Telefon ordinace', missing: 'Telefon ordinace není nastavený', settingKey: PUBLIC_CLINIC_KEYS.phone },
  { field: 'email', placeholder: 'klinika.email', label: 'E-mail ordinace', missing: 'E-mail ordinace není nastavený', settingKey: PUBLIC_CLINIC_KEYS.email },
];

const uses = (text: string, placeholder: string) => new RegExp(`\\{\\{\\s*${placeholder.replace('.', '\\.')}\\s*\\}\\}`).test(text);
const pattern = (placeholder: string) => new RegExp(`\\{\\{\\s*${placeholder.replace('.', '\\.')}\\s*\\}\\}`, 'g');

/** The clinic details the text uses that Údaje ordinace leave empty, in a fixed order. */
export function missingClinicFields(text: string, clinic: PublicClinic | undefined): ClinicField[] {
  if (clinic === undefined) return [];
  // An empty name is never a gap: the server writes "SportMedical Diagnostics" then.
  return CLINIC_FIELDS.filter((f) => f.field !== 'name' && uses(text, f.placeholder) && clinic[f.field].trim() === '').map((f) => f.field);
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
