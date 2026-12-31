/* ══════════════════════════════════════════════════════════════
   PATIENT PORTAL API CLIENT

   Two audiences:
   - the patient: anonymous. No bearer — the portal token IS the identity, the
     same model as the manage and completion links. `person` opens a child the
     clinic confirmed as theirs; the server refuses anybody else.
   - the desk: gives the access and confirms who represents a child, through the
     shared authenticated client.
   ══════════════════════════════════════════════════════════════ */

import axios from 'axios';
import client from './client';
import { toLoadedQuestionnaire } from './publicQuestionnaire';
import type { LoadedQuestionnaire, ServerQuestionnaire } from './publicQuestionnaire';
import type { answersForSubmission } from '../services/publicIntake/healthQuestionnaire';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

/** Anonymous client — no bearer, no redirect to /login. */
const publicClient = axios.create({
  baseURL: API_BASE,
  timeout: 20000,
  headers: { 'Content-Type': 'application/json' },
});

publicClient.interceptors.response.use((res) => {
  if (res.data && typeof res.data === 'object' && 'success' in res.data && 'data' in res.data) {
    res.data = res.data.data;
  }
  return res;
});

export interface PortalAppointment {
  /** The appointment, for cancelling it from the portal. */
  id: string;
  activityName: string;
  startUtc: string;
  endUtc: string;
  status: string;
  /**
   * Until when the patient may still cancel it themselves (the clinic's deadline,
   * worked out by the server); null when they no longer can, or it is over.
   */
  cancelUntilUtc: string | null;
  /** Whether the patient may move it themselves; absent on an older API. */
  canMove?: boolean;
  /**
   * Etapa 12: what the visit costs. `agreedPriceCzk` is the price the clinic
   * agreed with this patient (null when the price list applies); `listPriceCzk`
   * is the list's figure. Both absent on an older API - read as "no price".
   */
  agreedPriceCzk?: number | null;
  listPriceCzk?: number | null;
  /** The club whose order the place is in; null for an ordinary booking, absent on an older API. */
  clubName?: string | null;
  /** The club is invoiced for the visit: the patient pays nothing. */
  clubPays?: boolean;
}

export interface PortalDocument {
  id: string;
  title: string;
  /** When the clinic released it to the patient. */
  issuedAtUtc: string;
}

export interface PortalInvoice {
  number: string;
  issuedAtUtc: string;
  dueAtUtc: string;
  totalCzk: number;
  paidCzk: number;
  remainingCzk: number;
  status: string;
}

/** One training zone of a measurement, as the doctor entered it. */
export interface PortalTrainingZone {
  name: string;
  fromBpm?: number | null;
  toBpm?: number | null;
  note?: string | null;
}

/**
 * One diagnostic session as the patient's own portal shows it (Výsledky).
 *
 * The measured values are real columns of the session (contract C-M). The
 * doctor's own notes are NEVER part of this: `rawPractitionerNotes` is not
 * sent to the portal. A value the session does not carry arrives null, absent
 * or 0 and is shown as "—".
 */
export interface PortalResult {
  id: string;
  /** When the session was recorded. */
  sessionDate: string;
  /** yyyy-MM-dd - the day of the measurement; absent on older sessions. */
  measuredOn?: string | null;
  practitionerName?: string | null;
  restingHeartRateBpm?: number | null;
  maxHeartRateBpm?: number | null;
  vo2MaxMlMinKg?: number | null;
  anaerobicThresholdBpm?: number | null;
  /** The anaerobic threshold as a share of VO₂max, 0-100. */
  thresholdPercentVo2Max?: number | null;
  maxPowerWatts?: number | null;
  weightKg?: number | null;
  /** Computed by the server (power / weight), 2 decimals; null unless both exist. */
  powerPerKg?: number | null;
  trainingZones?: PortalTrainingZone[] | null;
  device?: string | null;
  protocolType?: string | null;
  systolicBloodPressure?: number | null;
  diastolicBloodPressure?: number | null;
  bodyFatPercentage?: number | null;
  muscleMassKg?: number | null;
}

export interface PortalDashboard {
  givenName: string;
  familyName: string;
  appointments: PortalAppointment[];
  pastAppointments: PortalAppointment[];
  documents: PortalDocument[];
  /** May be absent when reached through an older API; treat undefined as none. */
  invoices?: PortalInvoice[];
  /**
   * Whether the patient has set a password, so they can sign in by e-mail
   * instead of by link. Absent on an older API — read as false.
   */
  hasPassword?: boolean;
  /** The e-mail they sign in with. Absent on an older API — read as null. */
  email?: string | null;
  /**
   * The patient's own measurements, newest first. Absent on an API that does not
   * send them yet — the Výsledky tab then says there are none, it invents nothing.
   */
  results?: PortalResult[];
  /** Who is signed in and what they are to do; absent on an older API. */
  me?: PortalMe | null;
}

/** A child the clinic confirmed as the signed-in person's. */
export interface PortalChild {
  id: string;
  givenName: string;
  familyName: string;
  age: number;
  /** yyyy-MM-dd: the last day the parent sees the record (the day before the 18th birthday). */
  accessUntil: string;
}

/** What is to be filled in before a visit; the server names the first visit it is needed for. */
export interface PortalPaperwork {
  kind: 'questionnaire' | 'questionnaire-expired' | 'registration';
  appointmentId: string;
  appointmentStartUtc: string;
}

/** Until when the last examination is valid. Sent only when the record is certainly this patient's. */
export interface PortalValidity {
  examType: string;
  /** yyyy-MM-dd */
  lastExamDate: string;
  /** yyyy-MM-dd */
  validUntil: string;
  /** Negative once it has run out. */
  daysLeft: number;
}

export interface PortalMe {
  patientId: string;
  /** False while a child's record is open. */
  isSelf: boolean;
  signedInName: string;
  phone: string | null;
  children: PortalChild[];
  paperwork: PortalPaperwork | null;
  validity: PortalValidity | null;
}

const portalUrl = (token: string, rest = ''): string => `/api/patient-portal/${encodeURIComponent(token)}${rest}`;

/** `person` is a child's id, or null for the signed-in patient. */
const forPerson = (person: string | null | undefined): { params?: { person: string } } =>
  person ? { params: { person } } : {};

/** The dashboard of the patient or of their child, or null for an unknown/revoked token. */
export async function openPortal(token: string, person: string | null = null): Promise<PortalDashboard | null> {
  try {
    const res = await publicClient.get<PortalDashboard>(portalUrl(token), forPerson(person));
    return res.data;
  } catch {
    return null;
  }
}

/* ── Signing in by e-mail and password ── */

/** Where the browser keeps the portal token between pages of one tab. */
export const PORTAL_TOKEN_KEY = 'sm-portal-token';

/**
 * sessionStorage, not localStorage: the portal is the patient's medical
 * record, and a shared computer must forget it when the tab closes. Every
 * read and write is guarded — a private window or blocked storage must not
 * cost anybody the page.
 */
export function rememberPortalToken(token: string): void {
  try {
    window.sessionStorage.setItem(PORTAL_TOKEN_KEY, token);
  } catch {
    /* storage refused — the URL still carries the token */
  }
}

export function readPortalToken(): string | null {
  try {
    const token = window.sessionStorage.getItem(PORTAL_TOKEN_KEY);
    return token !== null && token.trim() !== '' ? token : null;
  } catch {
    return null;
  }
}

export function forgetPortalToken(): void {
  try {
    window.sessionStorage.removeItem(PORTAL_TOKEN_KEY);
  } catch {
    /* nothing to forget */
  }
}

/** A sign-in or password call the server refused, with its status and message. */
export class PortalAuthError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'PortalAuthError';
    this.status = status;
  }
}

/**
 * What the patient is told for each refusal of the sign-in form.
 *
 * 401 is always the same neutral sentence — it must not say which of the two
 * fields was wrong. 423 (locked) and 409 (no password yet / conflict) carry the
 * server's own sentence, because only it knows the time or the reason. 429 is
 * the rate limiter.
 */
export function portalSignInMessage(status: number, serverMessage: string | undefined): string {
  const said = serverMessage?.trim() ?? '';
  switch (status) {
    case 401:
      return 'Neplatné přihlašovací údaje.';
    case 423:
      return said !== '' ? said : 'Účet je dočasně uzamčen. Zkuste to prosím později.';
    case 409:
      return said !== '' ? said : 'K tomuto účtu zatím není nastavené heslo. Použijte odkaz, který jste dostali.';
    case 429:
      return 'Příliš mnoho pokusů. Zkuste to prosím za chvíli znovu.';
    case 0:
      return 'Nepodařilo se spojit se serverem. Zkontrolujte připojení.';
    default:
      return said !== '' ? said : 'Přihlášení se nepodařilo. Zkuste to prosím znovu.';
  }
}

const toAuthError = (error: unknown, fallback: string): PortalAuthError => {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status ?? 0;
    const data = error.response?.data as { message?: string } | undefined;
    return new PortalAuthError(data?.message?.trim() || fallback, status);
  }
  return new PortalAuthError(fallback, 0);
};

/**
 * Signs in with e-mail and password; resolves to the portal token. Refusals
 * arrive as PortalAuthError carrying the HTTP status for portalSignInMessage.
 */
export async function portalLogin(email: string, password: string): Promise<string> {
  try {
    const res = await publicClient.post<{ token: string }>('/api/patient-portal/login', {
      email: email.trim(),
      password,
    });
    const token = res.data?.token;
    if (typeof token !== 'string' || token === '') {
      throw new PortalAuthError('Přihlášení se nepodařilo. Zkuste to prosím znovu.', 500);
    }
    return token;
  } catch (error) {
    if (error instanceof PortalAuthError) throw error;
    throw toAuthError(error, 'Přihlášení se nepodařilo. Zkuste to prosím znovu.');
  }
}

/** Sets the first password for the patient behind this token. */
export async function setPortalPassword(token: string, password: string): Promise<void> {
  try {
    await publicClient.post(`/api/patient-portal/${encodeURIComponent(token)}/password`, { password });
  } catch (error) {
    throw toAuthError(error, 'Heslo se nepodařilo nastavit.');
  }
}

/** Replaces the password; the current one is required. */
export async function changePortalPassword(
  token: string,
  currentPassword: string,
  password: string,
): Promise<void> {
  try {
    await publicClient.post(`/api/patient-portal/${encodeURIComponent(token)}/password`, {
      currentPassword,
      password,
    });
  } catch (error) {
    throw toAuthError(error, 'Heslo se nepodařilo změnit.');
  }
}

/** Ends this device's sign-in on the server. Never stops the patient from leaving the page. */
export async function signOutHere(token: string): Promise<void> {
  try {
    await publicClient.post(`/api/patient-portal/${encodeURIComponent(token)}/sign-out`);
  } catch {
    /* the browser forgets the token either way, and the sign-in runs out on its own */
  }
}

/** Revokes every portal session of this patient, this one included. */
export async function signOutEverywhere(token: string): Promise<void> {
  try {
    await publicClient.post(`/api/patient-portal/${encodeURIComponent(token)}/sign-out-everywhere`);
  } catch (error) {
    throw toAuthError(error, 'Odhlášení se nepodařilo.');
  }
}

/**
 * Where a released document opens for this token. A plain link rather than a
 * fetch: the browser shows the PDF or image itself, and the token in the path is
 * the identity, exactly as for the dashboard. The server answers 404 for anything
 * the token's patient was not given.
 */
export function portalDocumentUrl(token: string, documentId: string, person: string | null = null): string {
  const query = person === null ? '' : `?person=${encodeURIComponent(person)}`;
  return `${API_BASE}${portalUrl(token, `/documents/${encodeURIComponent(documentId)}`)}${query}`;
}

/** A portal cancellation the server refused, with its own Czech message. */
export class PortalCancelError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'PortalCancelError';
    this.status = status;
  }
}

/**
 * Cancels one of the patient's own upcoming appointments from the portal (15.05).
 * The server applies the same deadline the manage link does; a refusal arrives as
 * PortalCancelError with the server's message (too late, not found).
 */
export async function cancelPortalAppointment(token: string, appointmentId: string, person: string | null = null): Promise<void> {
  try {
    await publicClient.post(portalUrl(token, `/appointments/${encodeURIComponent(appointmentId)}/cancel`), undefined, forPerson(person));
  } catch (error) {
    if (axios.isAxiosError(error) && error.response) {
      const data = error.response.data as { message?: string } | undefined;
      throw new PortalCancelError(data?.message ?? 'Termín se nepodařilo zrušit.', error.response.status);
    }
    throw error;
  }
}

/* ── What the patient arranges themselves ── */

/** A refusal with the server's own sentence, and the box it belongs to when there is one. */
export class PortalRequestError extends Error {
  readonly status: number;
  readonly fields: Record<string, string>;

  constructor(message: string, status: number, fields: Record<string, string> = {}) {
    super(message);
    this.name = 'PortalRequestError';
    this.status = status;
    this.fields = fields;
  }
}

const TOO_MANY = 'Příliš mnoho pokusů. Zkuste to prosím za chvíli znovu.';
const NO_CONNECTION = 'Nepodařilo se spojit se serverem. Zkontrolujte připojení.';

const refusal = (error: unknown, fallback: string): PortalRequestError => {
  if (!axios.isAxiosError(error)) return new PortalRequestError(fallback, 0);
  if (error.response === undefined) return new PortalRequestError(NO_CONNECTION, 0);
  const { status, data } = error.response as { status: number; data?: { message?: unknown; errors?: Record<string, unknown> } };
  if (status === 429) return new PortalRequestError(TOO_MANY, status);
  const fields = Object.fromEntries(
    Object.entries(data?.errors ?? {}).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );
  return new PortalRequestError(typeof data?.message === 'string' && data.message.trim() !== '' ? data.message : fallback, status, fields);
};

export interface PortalFreeTime {
  startUtc: string;
  endUtc: string;
}

/** The times an appointment can move to between two days (yyyy-MM-dd, at most 62 of them). */
export async function portalFreeTimes(
  token: string, person: string | null, appointmentId: string, from: string, to: string,
): Promise<PortalFreeTime[]> {
  try {
    const res = await publicClient.get<PortalFreeTime[]>(
      portalUrl(token, `/appointments/${encodeURIComponent(appointmentId)}/free-times`),
      { params: { ...forPerson(person).params, from, to } },
    );
    return res.data;
  } catch (error) {
    throw refusal(error, 'Volné termíny se nepodařilo načíst.');
  }
}

export async function movePortalAppointment(
  token: string, person: string | null, appointmentId: string, startUtc: string,
): Promise<void> {
  try {
    await publicClient.post(portalUrl(token, `/appointments/${encodeURIComponent(appointmentId)}/reschedule`), { startUtc }, forPerson(person));
  } catch (error) {
    throw refusal(error, 'Termín se nepodařilo přesunout.');
  }
}

/** The questionnaire to fill in; `female` decides whether the questions for women belong to it. */
export async function loadPortalQuestionnaire(
  token: string, person: string | null,
): Promise<{ questionnaire: LoadedQuestionnaire; female: boolean }> {
  try {
    const res = await publicClient.get<{ questionnaire: ServerQuestionnaire; female: boolean }>(portalUrl(token, '/questionnaire'), forPerson(person));
    return { questionnaire: toLoadedQuestionnaire(res.data.questionnaire), female: res.data.female };
  } catch (error) {
    throw refusal(error, 'Dotazník se nepodařilo načíst.');
  }
}

export async function submitPortalQuestionnaire(
  token: string, person: string | null, answers: NonNullable<ReturnType<typeof answersForSubmission>>,
): Promise<void> {
  try {
    await publicClient.post(portalUrl(token, '/questionnaire'), answers, forPerson(person));
  } catch (error) {
    throw refusal(error, 'Dotazník se nepodařilo odeslat.');
  }
}

/** The path of the page where an unfinished registration is completed. */
export async function openPortalRegistration(token: string, person: string | null): Promise<string> {
  try {
    const res = await publicClient.post<{ path: string }>(portalUrl(token, '/registration'), undefined, forPerson(person));
    return res.data.path;
  } catch (error) {
    throw refusal(error, 'Registraci se nepodařilo otevřít.');
  }
}

export interface PortalContactsChange {
  /** Left out, the value stays as it is. */
  email?: string;
  phone?: string;
  currentPassword?: string;
}

export async function changePortalContacts(token: string, person: string | null, change: PortalContactsChange): Promise<void> {
  try {
    await publicClient.post(portalUrl(token, '/contacts'), change, forPerson(person));
  } catch (error) {
    throw refusal(error, 'Změnu se nepodařilo uložit.');
  }
}

/* ── Forgotten password and the first one ── */

/** Asks for a link to a new password. The server answers the same whether or not it knows the address. */
export async function askForNewPassword(email: string): Promise<void> {
  try {
    await publicClient.post('/api/patient-portal/forgot-password', { email: email.trim() });
  } catch (error) {
    throw refusal(error, 'Žádost se nepodařilo odeslat. Zkuste to prosím znovu.');
  }
}

export interface PasswordLink {
  givenName: string;
  familyName: string;
  email: string;
  hasPassword: boolean;
}

/** Whose link it is, or null when it has expired, was used, or never existed. The token travels in the body, never in the address. */
export async function readPasswordLink(token: string): Promise<PasswordLink | null> {
  try {
    const res = await publicClient.post<PasswordLink>('/api/patient-portal/new-password/check', { token });
    return res.data;
  } catch (error) {
    const refused = refusal(error, 'Odkaz se nepodařilo ověřit.');
    if (refused.status === 404) return null;
    throw refused;
  }
}

/** Sets the password behind the link and signs in; resolves to the portal token. */
export async function setPasswordByLink(token: string, password: string): Promise<string> {
  try {
    const res = await publicClient.post<{ token: string }>('/api/patient-portal/new-password', { token, password });
    return res.data.token;
  } catch (error) {
    throw refusal(error, 'Heslo se nepodařilo uložit.');
  }
}

/* ── The desk ── */

/** Issues (or re-issues) a patient's personal portal token; returns it once. */
export async function issuePortalLink(patientId: string): Promise<string> {
  const res = await client.post<{ token: string }>(
    `/api/v1/patients/${patientId}/portal-link`,
    {},
  );
  return res.data.token;
}

/** The server's own sentence from a refused request of the desk, or `otherwise`. */
export function serverSentence(error: unknown, otherwise: string): string {
  const message = (error as { response?: { data?: { message?: unknown } } } | null)?.response?.data?.message;
  return typeof message === 'string' && message.trim() !== '' ? message : otherwise;
}

export interface PortalAccessState {
  email: string | null;
  hasAccount: boolean;
  hasPassword: boolean;
  lastLoginUtc: string | null;
  accessSentAtUtc: string | null;
}

export const portalAccessKey = (patientId: string) => ['portal-access', patientId] as const;
export const portalGuardiansKey = (childId: string) => ['portal-guardians', childId] as const;

export const readPortalAccess = async (patientId: string): Promise<PortalAccessState> => {
  const { data } = await client.get<PortalAccessState>(`/api/v1/patients/${patientId}/portal-access`);
  if (typeof data?.hasAccount !== 'boolean') throw new Error('Unexpected answer about the portal access.');
  return data;
};

/** Sends the patient their access by e-mail. */
export const sendPortalAccess = async (patientId: string): Promise<void> => {
  await client.post(`/api/v1/patients/${patientId}/portal-access/email`);
};

export type GuardianRelationship = 'parent' | 'legal-guardian' | 'other';

export interface PortalGuardian {
  id: string;
  guardianPatientId: string;
  guardianName: string;
  relationship: GuardianRelationship;
  /** `adult`: the child has come of age and the access ended by itself. */
  state: 'active' | 'adult' | 'revoked';
  confirmedAtUtc: string | null;
  revokedAtUtc: string | null;
}

export interface PortalGuardians {
  items: PortalGuardian[];
  /** yyyy-MM-dd; null without a date of birth. */
  accessUntil: string | null;
  canAdd: boolean;
}

export const readPortalGuardians = async (childId: string): Promise<PortalGuardians> =>
  (await client.get<PortalGuardians>(`/api/v1/patients/${childId}/portal-guardians`)).data;

export const confirmPortalGuardian = async (
  childId: string, guardianPatientId: string, relationship: GuardianRelationship,
): Promise<void> => {
  await client.post(`/api/v1/patients/${childId}/portal-guardians`, { guardianPatientId, relationship });
};

export const revokePortalGuardian = async (childId: string, linkId: string): Promise<void> => {
  await client.post(`/api/v1/patients/${childId}/portal-guardians/${linkId}/revoke`);
};
