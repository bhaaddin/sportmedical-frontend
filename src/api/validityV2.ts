import { z } from 'zod';
import client from './client';
import { toBookingError } from './apiError';
import { parseResponse } from './bookingContracts';
import { validityApi } from './validity';
import type { ClientQuery, StatusChange } from './validity';

/*
 * Platnost prohlídek v2 (docs/CONTRACT.md "v2 – 2026-12-25"): the client screens' reads, widened with what v2 adds -
 * the status `bookedElsewhere`, the three deadlines (`verifyUntil`, `elsewhereDate`, `resumeOn`) and the new history
 * kinds. Kept beside `validity.ts` (which another lane owns) so the two merge without touching each other; the schemas
 * here parse the same endpoints and keep the new fields that the v1 schemas would strip. Nothing here logs a body.
 */

export const CLIENT_STATUSES_V2 = ['waiting', 'sent', 'booked', 'bookedElsewhere', 'examined', 'unsubscribed', 'noEmail'] as const;
export type ClientFilterV2 = 'all' | (typeof CLIENT_STATUSES_V2)[number];

const count = z.number().nullish().transform((v) => v ?? 0);
const text = z.string().nullish().transform((v) => v ?? null);

const overviewSchema = z.object({
  total: count,
  waiting: count,
  sent: count,
  booked: count,
  bookedElsewhere: count,
  examined: count,
  unsubscribed: count,
  noEmail: count,
  dueNext30Days: count,
  sentLast30Days: count,
  enabled: z.boolean().default(false),
  lastImportAtUtc: text,
});
export type ValidityOverviewV2 = z.infer<typeof overviewSchema>;

const rowSchema = z.object({
  id: z.string(),
  fullName: z.string(),
  email: text,
  phone: text,
  birthDate: text,
  examType: text,
  lastExamDate: z.string(),
  dueDate: z.string(),
  status: z.string(),
  lastSentAtUtc: text,
  nextStep: z.object({ offsetDays: z.number(), date: z.string() }).nullish().transform((v) => v ?? null),
  homeOffice: text,
  verifyUntil: text,
  elsewhereDate: text,
  resumeOn: text,
});
export type ClientRowV2 = z.infer<typeof rowSchema>;

const pageSchema = z.object({ items: z.array(rowSchema), total: count });

const detailSchema = rowSchema.extend({
  history: z.array(z.object({ atUtc: z.string(), kind: z.string(), text: z.string().default(''), actor: text })).default([]),
});
export type ClientDetailV2 = z.infer<typeof detailSchema>;

const BASE = '/api/v1/validity';

async function request<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw toBookingError(error);
  }
}

export interface ClientQueryV2 extends Omit<ClientQuery, 'status'> {
  status: ClientFilterV2;
}

export const validityV2Api = {
  overview: (): Promise<ValidityOverviewV2> =>
    request(async () => parseResponse(overviewSchema, (await client.get(`${BASE}/overview`)).data)),

  clients: (query: ClientQueryV2): Promise<{ items: ClientRowV2[]; total: number }> =>
    request(async () => parseResponse(pageSchema, (await client.get(`${BASE}/clients`, {
      params: { status: query.status, q: query.q === '' ? undefined : query.q, page: query.page, pageSize: query.pageSize },
    })).data)),

  client: (id: string): Promise<ClientDetailV2> =>
    request(async () => parseResponse(detailSchema, (await client.get(`${BASE}/clients/${encodeURIComponent(id)}`)).data)),

  /** The desk's own actions are unchanged from v1. */
  setStatus: (id: string, change: StatusChange) => validityApi.setStatus(id, change),
};
