import axios from 'axios';
import { client } from './client';

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '';

/* ── What the public may read ─────────────────────────────────────── */

/**
 * The clinic as a patient sees it.
 *
 * Every field may be empty, and empty means the owner has not filled it in —
 * never a placeholder. A page that has no telephone number leaves the sentence
 * out; it does not print one that belongs to nobody.
 */
export interface PublicClinic {
  name: string;
  email: string;
  phone: string;
  address: string;
  bookingEnabled: boolean;
  /**
   * Opening hours as one line ("Po–Pá 8:00–18:00"), as the clinic typed them
   * in the staff screen (setting `pub.openingHours`). `null`/absent when it
   * has not; the public pages then fall back to the line in
   * src/pages/public/content.ts. Never invented here.
   */
  openingHours?: string | null;
}

/**
 * Deliberately NOT the shared `client`: that one attaches a bearer token and
 * sends a 401 to the staff login screen, and everybody reading this is
 * anonymous.
 */
const publicClient = axios.create({
  baseURL: API_BASE,
  timeout: 10000,
  headers: { 'Content-Type': 'application/json' },
});

const CLINIC_TTL_MS = 5 * 60_000;
let clinicInFlight: Promise<PublicClinic> | null = null;
let clinicCached: { at: number; value: PublicClinic } | null = null;
/* After a save the browser may still hold the old answer (the server allows 30 s): the next read skips that copy. */
let clinicBust = false;

/** Forgets the shared answer (tests, and after the clinic's own settings are saved). */
export const resetPublicClinicCache = (): void => {
  clinicInFlight = null;
  clinicCached = null;
  clinicBust = true;
};

const fetchPublicClinicOnce = async (): Promise<PublicClinic> => {
  try {
    const fresh = clinicBust;
    clinicBust = false;
    const { data } = await publicClient.get<PublicClinic>('/api/public/clinic', fresh ? { params: { fresh: Date.now() } } : undefined);

    const value: PublicClinic = {
      name: data.name ?? '',
      email: data.email ?? '',
      phone: data.phone ?? '',
      address: data.address ?? '',
      bookingEnabled: data.bookingEnabled !== false,
      ...(typeof data.openingHours === 'string' && data.openingHours.trim() !== ''
        ? { openingHours: data.openingHours.trim() }
        : {}),
    };
    clinicCached = { at: Date.now(), value };
    return value;
  } catch {
    return { name: '', email: '', phone: '', address: '', bookingEnabled: true };
  }
};

/**
 * Never throws. A public page that cannot reach this still has to render: the
 * clinic's telephone number is a nice-to-have on a booking form, and losing the
 * whole screen over it would be the wrong trade.
 *
 * One request serves every caller: concurrent calls share the request in flight
 * and a good answer is reused for five minutes, so a page, its layout and its
 * footer no longer ask the server four or five times. A failed answer is not
 * kept - the next caller tries again.
 */
export const readPublicClinic = (): Promise<PublicClinic> => {
  if (clinicCached !== null && Date.now() - clinicCached.at < CLINIC_TTL_MS) {
    return Promise.resolve(clinicCached.value);
  }
  if (clinicInFlight === null) {
    clinicInFlight = fetchPublicClinicOnce().finally(() => { clinicInFlight = null; });
  }
  return clinicInFlight;
};

/* ── What an administrator may write ──────────────────────────────── */

interface SettingRow {
  key: string;
  value: string;
}

/**
 * Reads settings by key.
 *
 * Absent keys simply do not come back, which is how "never set" is told apart
 * from "set to empty" — the screen shows a blank field either way, but the save
 * does not invent a row for something nobody has touched.
 */
export const readSettings = async (keys: string[]): Promise<Record<string, string>> => {
  // The shared client has already unwrapped the { success, data } envelope, so
  // this is the rows themselves. Reading `.data` again found nothing, the screen
  // opened blank, and saving it wrote the blanks over the clinic's details.
  const { data } = await client.get<SettingRow[] | null>('/api/settings');

  const wanted = new Set(keys);
  const found: Record<string, string> = {};

  for (const row of data ?? []) {
    if (wanted.has(row.key)) found[row.key] = row.value ?? '';
  }

  return found;
};

/**
 * Writes them in one request.
 *
 * One call rather than one per field: a half-saved settings screen is a clinic
 * with a new telephone number and its old address.
 */
export const saveSettings = async (values: Record<string, string>): Promise<void> => {
  // The endpoint takes a plain key/value map, not a list of rows.
  await client.put('/api/settings/bulk', values);
  resetPublicClinicCache();
};

/** The keys the public-details screen owns. */
export const PUBLIC_CLINIC_KEYS = {
  name: 'pub.siteName',
  email: 'pub.contactEmail',
  phone: 'pub.contactPhone',
  address: 'pub.contactAddress',
  /** Town / quarter for the validity e-mails' header. */
  city: 'pub.contactCity',
  /** Parking / public transport line for the validity e-mails' footer. */
  parking: 'pub.parkingInfo',
  /** Which door to use, for the map part of the appointment e-mails. */
  entrance: 'pub.entranceInfo',
  bookingEnabled: 'pub.bookingEnabled',
  openingHours: 'pub.openingHours',
  /** The public address of the web (an origin such as https://www.example.cz): club links are made from it. */
  siteUrl: 'pub.siteUrl',
} as const;

/** The server refuses a longer text with a 400. */
export const OPENING_HOURS_MAX_LENGTH = 200;

/* Tests start every case with no remembered answer (see src/test/setup.ts). */
(globalThis as { __smResetPublicClinic?: () => void }).__smResetPublicClinic = resetPublicClinicCache;
