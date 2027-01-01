/* What somebody still owes before their visit, behind the link of their own booking. No account, so not the shared `client`. */
import axios from 'axios';
import type { ManagedBooking } from './publicManage';
import { toLoadedQuestionnaire } from './publicQuestionnaire';
import type { LoadedQuestionnaire, ServerQuestionnaire } from './publicQuestionnaire';
import type { answersForSubmission } from '../services/publicIntake/healthQuestionnaire';

const publicClient = axios.create({ baseURL: import.meta.env.VITE_API_BASE_URL ?? '', timeout: 15000 });

export type VisitPaperState = 'notNeeded' | 'missing' | 'expired' | 'toCheck' | 'done' | 'onCard';
/** Something the person still has to do: the thing is not here, or what is here will be too old. */
export const isOwed = (state: VisitPaperState): boolean => state === 'missing' || state === 'expired';

export interface VisitPaperwork {
  booking: ManagedBooking;
  registration: VisitPaperState;
  questionnaire: VisitPaperState;
  /** The výpis ze zdravotní dokumentace. */
  report: VisitPaperState;
  reportValidityMonths: number | null;
  /** The desk sent the last one back. */
  reportReturned: boolean;
  /** What is signed on the spot. */
  atTheDesk: string[];
}

export class VisitPaperworkError extends Error {
  /** The link is dead, the visit is over or cancelled. */
  readonly gone: boolean;

  constructor(message: string, gone = false) {
    super(message);
    this.name = 'VisitPaperworkError';
    this.gone = gone;
  }
}

const refusal = (error: unknown, fallback: string): VisitPaperworkError => {
  if (!axios.isAxiosError(error)) return new VisitPaperworkError(fallback);
  if (error.response === undefined) return new VisitPaperworkError('Nepodařilo se spojit se serverem. Zkontrolujte připojení.');
  const { status, data } = error.response as { status: number; data?: { message?: unknown } };
  if (status === 429) return new VisitPaperworkError('Příliš mnoho pokusů. Zkuste to prosím za chvíli znovu.');
  if (status === 413) return new VisitPaperworkError('Soubor je větší než povolených 25 MB.');
  return new VisitPaperworkError(typeof data?.message === 'string' && data.message.trim() !== '' ? data.message : fallback, status === 404);
};

const url = (token: string, rest = ''): string => `/api/public/booking/manage/${encodeURIComponent(token)}/paperwork${rest}`;

export async function readVisitPaperwork(token: string): Promise<VisitPaperwork> {
  try {
    return (await publicClient.get<VisitPaperwork>(url(token))).data;
  } catch (error) {
    throw refusal(error, 'Podklady se nepodařilo načíst. Zkuste to prosím za chvíli znovu.');
  }
}

/** The questionnaire to fill in; `female` decides whether the questions for women belong to it. */
export async function loadVisitQuestionnaire(token: string): Promise<{ questionnaire: LoadedQuestionnaire; female: boolean }> {
  try {
    const { data } = await publicClient.get<{ questionnaire: ServerQuestionnaire; female: boolean }>(url(token, '/questionnaire'));
    return { questionnaire: toLoadedQuestionnaire(data.questionnaire), female: data.female };
  } catch (error) {
    throw refusal(error, 'Dotazník se nepodařilo načíst.');
  }
}

export async function submitVisitQuestionnaire(token: string, answers: NonNullable<ReturnType<typeof answersForSubmission>>): Promise<void> {
  try {
    await publicClient.post(url(token, '/questionnaire'), answers);
  } catch (error) {
    throw refusal(error, 'Dotazník se nepodařilo odeslat.');
  }
}

/** Sends the výpis from a phone or a computer; the desk looks at it before the visit. */
export async function sendVisitReport(token: string, file: File): Promise<void> {
  const form = new FormData();
  form.append('file', file);
  try {
    await publicClient.post(url(token, '/report'), form, { timeout: 120000 });
  } catch (error) {
    throw refusal(error, 'Výpis se nepodařilo odeslat. Zkuste to prosím znovu.');
  }
}

/** The path of the page where a registration the desk has started is completed. */
export async function openVisitRegistration(token: string): Promise<string> {
  try {
    return (await publicClient.post<{ path: string }>(url(token, '/registration'))).data.path;
  } catch (error) {
    throw refusal(error, 'Registraci se nepodařilo otevřít.');
  }
}
