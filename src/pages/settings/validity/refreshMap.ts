/*
 * When the clinic's address, name or opening hours change, the saved e-mails (validity reminders, appointments and clubs) are drawn again.
 *
 * The e-mails carry their map and the initials of the clinic as pictures (e-mail programs show nothing live) and the
 * opening hours as a ready table, so a change means drawing the saved designs again and saving them. This runs on its own after the address is saved in
 * Údaje ordinace or in the designer's "doplnit", and once more when the validity settings are opened and the saved
 * e-mails were made for another address (an address changed elsewhere). The drafts on screen are not touched: only
 * what the server holds is drawn again.
 *
 * What happened is kept in the setting `pub.emailMap` ({ address, name, hours, state, reason?, at }), so every screen can say why
 * the e-mails show the drawn illustration instead of the real map.
 */
import { PUBLIC_CLINIC_KEYS, readSettings, saveSettings } from '../../../api/clinicSettings';
import { emailTemplatesApi } from '../../../api/emailTemplates';
import { validityApi } from '../../../api/validity';
import { buildAllBooking } from '../bookingEmails/bookingBuild';
import { bookingDocOf } from '../bookingEmails/bookingDesign';
import { ALL_KINDS, BOOKING_CODE } from '../bookingEmails/bookingKinds';
import { buildAllTemplates } from './designer/emailBuild';
import { createBrowserImages } from './designer/browserImages';
import { CLINIC_EXTRA_KEYS, clinicExtraOf, clinicInfoOf } from './designer/clinicInfo';
import { docFromTemplates } from './designer/designModel';
import { ensureMap, normAddress } from './designer/realMap';
import type { MapState } from './designer/realMap';

export const EMAIL_MAP_KEY = 'pub.emailMap';

/** The clinic details that are drawn into the saved e-mails. */
export interface DrawnDetails { address: string; name: string; hours: string }

/** Raised when the saved e-mails must be drawn again because the drawing itself changed (2: the list of needed details, the way to the clinic; 3: the club in every e-mail of an athlete). */
export const DRAWN_VERSION = 3;

export interface EmailMapRecord {
  drawn?: number;
  address: string;
  /** Missing in a record written before the name and the hours were followed too: the e-mails are drawn once more. */
  name?: string;
  hours?: string;
  state: MapState['state'];
  reason?: string;
  at: string;
}

export const readEmailMapRecord = async (): Promise<EmailMapRecord | null> => {
  const raw = (await readSettings([EMAIL_MAP_KEY]))[EMAIL_MAP_KEY];
  if (raw === undefined || raw.trim() === '') return null;
  try {
    const parsed = JSON.parse(raw) as Partial<EmailMapRecord>;
    return typeof parsed.address === 'string' && typeof parsed.state === 'string' ? (parsed as EmailMapRecord) : null;
  } catch {
    return null;
  }
};

export interface RefreshOutcome {
  /** False when no e-mail is designed yet: nothing to draw again (the designer uses the new map when it is saved). */
  rebuilt: boolean;
  map: MapState;
}

/** Whether the saved e-mails need drawing again (they were made for other details, or the last map failed). */
export function needsRefresh(record: EmailMapRecord | null, now: DrawnDetails): boolean {
  if (record === null) return true;
  return record.drawn !== DRAWN_VERSION || record.address !== normAddress(now.address) || record.name !== normAddress(now.name) || record.hours !== normAddress(now.hours) || record.state === 'failed' || record.state === 'loading';
}

/** Draws the saved e-mails again with the clinic's current details and saves them. */
export async function refreshEmailMap(): Promise<RefreshOutcome> {
  // The stored settings, not the public card: the browser may still hold the card from before the address was saved.
  const K = PUBLIC_CLINIC_KEYS;
  const [stored, templates, steps, bookings] = await Promise.all([
    readSettings([K.name, K.email, K.phone, K.address, K.openingHours, CLINIC_EXTRA_KEYS.city, CLINIC_EXTRA_KEYS.parking, CLINIC_EXTRA_KEYS.entrance]),
    validityApi.templates(),
    validityApi.steps(),
    // A server without the designed appointment e-mails has none to draw.
    emailTemplatesApi.designs().catch(() => ({ items: [] })),
  ]);
  const hours = (stored[K.openingHours] ?? '').trim();
  const clinic = clinicInfoOf({
    name: stored[K.name] ?? '', email: stored[K.email] ?? '', phone: stored[K.phone] ?? '', address: stored[K.address] ?? '', bookingEnabled: true,
    ...(hours !== '' ? { openingHours: hours } : {}),
  }, clinicExtraOf(stored));
  const map = await ensureMap(clinic.address);
  const record: EmailMapRecord = {
    drawn: DRAWN_VERSION,
    address: normAddress(clinic.address),
    name: normAddress(clinic.name),
    hours: normAddress(clinic.hoursText),
    state: map.state,
    ...(map.state === 'failed' ? { reason: map.reason } : {}),
    at: new Date().toISOString(),
  };
  const images = createBrowserImages(() => undefined);
  const designed = templates.items.some((t) => (t.designJson ?? '') !== '' && (t.html ?? '') !== '');
  if (designed) {
    const built = await buildAllTemplates({
      doc: docFromTemplates(templates.items),
      clinic,
      stepOffsets: steps.items.map((s) => s.offsetDays),
      origin: window.location.origin,
      images,
      upload: validityApi.uploadAsset,
    });
    await validityApi.saveTemplates(built);
  }
  const saved = new Set(bookings.items.filter((b) => (b.designJson ?? '') !== '' && (b.html ?? '') !== '').map((b) => b.code));
  if (saved.size > 0) {
    const built = await buildAllBooking(bookingDocOf(bookings.items, ALL_KINDS.filter((kind) => saved.has(BOOKING_CODE[kind]))), { clinic, origin: window.location.origin, images, upload: validityApi.uploadAsset });
    await emailTemplatesApi.saveDesigns(built);
  }
  await saveSettings({ [EMAIL_MAP_KEY]: JSON.stringify(record) });
  return { rebuilt: designed || saved.size > 0, map };
}

/** One sentence for the person in the clinic about what the e-mails now show. */
export function mapOutcomeText(map: MapState): { severity: 'success' | 'warning' | 'info'; text: string } {
  switch (map.state) {
    case 'ok':
      return { severity: 'success', text: 'Mapa v e-mailech je vyrobena pro aktuální adresu ordinace.' };
    case 'notFound':
      return { severity: 'warning', text: `Adresu „${map.address}“ se na mapě nepodařilo najít. Zkontrolujte ulici, číslo popisné a město (např. Ulice 12, 140 00 Praha 4). Do té doby je v e-mailech kreslená ilustrační mapa.` };
    case 'failed':
      return { severity: 'warning', text: `Skutečnou mapu se nepodařilo vyrobit: ${map.reason} Do té doby je v e-mailech kreslená ilustrační mapa.` };
    case 'noAddress':
      return { severity: 'info', text: 'Adresa ordinace je prázdná: e-maily teď nezobrazí mapu, adresu ani tlačítko Navigovat.' };
    default:
      return { severity: 'info', text: 'Mapa se ještě připravuje.' };
  }
}
