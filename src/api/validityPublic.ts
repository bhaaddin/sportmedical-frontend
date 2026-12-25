import axios from 'axios';
import { z } from 'zod';
import { parseResponse } from './bookingContracts';

/*
 * The answer page a patient reaches from a reminder e-mail (`/pripominka/:token`). Anonymous: the staff client would
 * bounce a 401 to the staff login. The token is the identity; it is only ever put in the path, never logged.
 */

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '';

const publicClient = axios.create({
  baseURL: API_BASE,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

/** The link matches no client (`validity.link_unknown`). */
export class ReminderLinkUnknownError extends Error {}

export type ReminderAnswer = 'booked' | 'examined' | 'unsubscribe';

/** v2: where a booked term is ("u nás" / "jinde") and, optionally, its date (`YYYY-MM-DD`). */
export type ReminderWhere = 'here' | 'elsewhere';
export interface ReminderAnswerDetail {
  where?: ReminderWhere;
  date?: string;
}

/** The patient's gender as the clinic has it, only for the word forms (absolvoval / absolvovala). */
export type ReminderGender = 'M' | 'F' | null;

const reminderSchema = z.object({
  firstName: z.string().nullish().transform((v) => v ?? ''),
  clinicName: z.string().nullish().transform((v) => v ?? ''),
  clinicPhone: z.string().nullish().transform((v) => v ?? null),
  status: z.string().default('active'),
  bookingUrl: z.string().nullish().transform((v) => v ?? ''),
  gender: z.string().nullish().transform((v): ReminderGender => (v === 'M' || v === 'F' ? v : null)),
});
export type Reminder = z.infer<typeof reminderSchema>;

const answeredSchema = z.object({ status: z.string() });

const path = (token: string) => `/api/public/validity/${encodeURIComponent(token)}`;

function failure(error: unknown): never {
  if (axios.isAxiosError(error) && error.response?.status === 404) throw new ReminderLinkUnknownError('unknown');
  throw new Error('request');
}

export async function readReminder(token: string): Promise<Reminder> {
  try {
    return parseResponse(reminderSchema, (await publicClient.get(path(token))).data);
  } catch (error) {
    return failure(error);
  }
}

export async function answerReminder(token: string, answer: ReminderAnswer, detail: ReminderAnswerDetail = {}): Promise<string> {
  const body: { answer: ReminderAnswer; where?: ReminderWhere; date?: string } = { answer };
  if (detail.where !== undefined) body.where = detail.where;
  if (detail.date !== undefined && detail.date !== '') body.date = detail.date;
  try {
    return parseResponse(answeredSchema, (await publicClient.post(`${path(token)}/answer`, body)).data).status;
  } catch (error) {
    return failure(error);
  }
}

const bookedSchema = z.object({ bookingUrl: z.string() });

/** Logs the "Objednat se" click (a reaction, it does not stop reminders) and returns where booking happens. */
export async function trackBooking(token: string): Promise<string> {
  try {
    return parseResponse(bookedSchema, (await publicClient.post(`${path(token)}/book`)).data).bookingUrl;
  } catch (error) {
    return failure(error);
  }
}
