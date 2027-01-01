/*
 * Who of a club's order has signed up and what each player still owes before the visit (`/club-orders/{id}/readiness`):
 * the registration of somebody the clinic does not know yet, the health questionnaire and the extract from the medical
 * records. The server decides what is needed; this only reads it, asks the players for the rest and passes on what the
 * desk decided about an extract a player uploaded.
 */
import { z } from 'zod';
import client from './client';
import { clubCall } from './clubOrders';

const STATES = ['done', 'missing', 'expired', 'toCheck', 'notNeeded', 'onCard'] as const;
export type PaperworkState = (typeof STATES)[number];
/** A state this build does not know is shown as missing: somebody looks at it instead of it passing for ready. */
export const paperworkState = z.enum(STATES).catch('missing');

const ReportSchema = z.object({ documentId: z.string(), uploadedAt: z.string(), contentType: z.string().catch('') });

const PlayerSchema = z.object({
  appointmentId: z.string(),
  startUtc: z.string(),
  endUtc: z.string(),
  patientId: z.string().nullish().transform((v) => v ?? null),
  name: z.string(),
  hasEmail: z.boolean(),
  /** The visit has not started yet: what is missing can still be asked for. */
  upcoming: z.boolean(),
  registration: paperworkState,
  questionnaire: paperworkState,
  report: paperworkState,
  /** The last extract was sent back to the player. */
  reportReturned: z.boolean().catch(false),
  waitingReports: z.array(ReportSchema).catch([]),
  /** What is signed on the spot; it does not count against the player. */
  atTheDesk: z.array(z.string()).catch([]),
  ready: z.boolean(),
  requestedAtUtc: z.string().nullish().transform((v) => v ?? null),
});
export type ReadinessPlayer = z.infer<typeof PlayerSchema>;

const ActivitySchema = z.object({
  activityId: z.string(),
  name: z.string(),
  seats: z.number(),
  reportValidityMonths: z.number().nullish().transform((v) => v ?? null),
  players: z.array(PlayerSchema),
});
export type ReadinessActivity = z.infer<typeof ActivitySchema>;

const ReadinessSchema = z.object({ orderId: z.string(), activities: z.array(ActivitySchema) });
export type ClubReadiness = z.infer<typeof ReadinessSchema>;

const OUTCOMES = ['Queued', 'NotFound', 'NothingMissing', 'JustSent', 'NoAddress', 'NoLink', 'Withheld', 'SwitchedOff', 'Failed'] as const;
export type PaperworkRequestOutcome = (typeof OUTCOMES)[number];
const outcome = z.enum(OUTCOMES).catch('Failed');
const ResultSchema = z.object({ appointmentId: z.string(), outcome });
export type PaperworkRequestResult = z.infer<typeof ResultSchema>;

const path = (orderId: string) => `/api/v1/club-orders/${orderId}/readiness`;
export const readinessKey = (orderId: string) => ['club-readiness', orderId] as const;

export const clubReadinessApi = {
  get: (orderId: string): Promise<ClubReadiness> => clubCall(async () => ReadinessSchema.parse((await client.get(path(orderId))).data)),
  /** Sends the players what they still owe; without a list, everybody with something missing. */
  request: (orderId: string, appointmentIds: string[] | null): Promise<PaperworkRequestResult[]> =>
    clubCall(async () => z.array(ResultSchema).parse((await client.post(`${path(orderId)}/requests`, { appointmentIds })).data)),
  /** The extract is fine (with the day it was issued), or goes back to the player, who gets an e-mail about it. */
  reviewReport: (orderId: string, appointmentId: string, accepted: boolean, issuedOn: string | null): Promise<PaperworkRequestOutcome | null> =>
    clubCall(async () =>
      z.object({ request: outcome.nullish().transform((v) => v ?? null) })
        .parse((await client.post(`${path(orderId)}/${appointmentId}/report`, { accepted, issuedOn })).data).request),
};
