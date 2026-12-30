import { z } from 'zod';
import client from './client';
import { toBookingError } from './apiError';
import {
  appointmentSchema,
  availabilityListSchema,
  bookedAppointmentSchema,
  dayAppointmentListSchema,
  daySummarySchema,
  historyListSchema,
  parseResponse,
  timeBlockListSchema,
  timeBlockSchema,
  type Appointment,
  type AvailabilitySlot,
  type BookedAppointment,
  type CreateAppointmentInput,
  type CreateUnregisteredInput,
  type DayAppointment,
  type DaySummary,
  type HistoryLine,
  type TimeBlock,
  appointmentPlacesListSchema,
  type AppointmentPlaces,
} from './bookingContracts';
import { addDaysToDateOnly, pragueDateKey, type DateOnly } from '../utils/time';
import { createRangeCover, type CoverRules } from './dayRowsCover';

/**
 * Etapa 2, contract C2 - the desk's quick registration. The slot is already
 * chosen, so one call books it, creates the provisional patient and issues the
 * completion link. No date of birth, ever: four facts and a činnost.
 */
/** What the server says about telling the patient of a move (Etapa 12 BE-N). */
export interface MoveNotice {
  patientNotified: boolean;
  /** null = told; otherwise why not (not_requested, no_email, no_patient, no_change, patient_initiated, queue_failed, switched_off, wrong_email, clinic_details_missing). */
  reason: string | null;
}

export interface CreateQuickInput {
  activityId: string;
  startUtc: string | Date;
  firstName: string;
  lastName: string;
  /** Carries its dialling code (`+420…`); the server refuses a number without one. */
  phone: string;
  email: string;
  overrideReason?: string;
  note?: string | null;
  /**
   * Etapa 12: the price the desk agreed, in Kč. `null` means the list price
   * stands; a number whenever the desk typed one, even if it equals the list.
   */
  agreedPriceCzk?: number | null;
}

export const quickBookedSchema = z.object({
  appointment: appointmentSchema,
  patientId: z.string(),
  completionLink: z.object({
    /** `null` when the server does not know the public address; the token still builds one. */
    url: z.string().nullish().transform((v) => v ?? null),
    token: z.string(),
    expiresAtUtc: z.string().nullish().transform((v) => v ?? null),
  }),
  registrationDeadlineUtc: z.string().nullish().transform((v) => v ?? null),
});
export type QuickBooked = z.infer<typeof quickBookedSchema>;

/**
 * Appointments, blocks, the day and its summary - contract 4.4, 4.5 and 4.6.
 *
 * Replaces the `src/api/bookings.ts` this lane wrote earlier against
 * `/api/bookings/...`. Those paths never existed: they were a proposal in the
 * contract from before the backend was built, and the contract said so only in
 * its v13 correction. Everything here is a path the backend actually answers.
 *
 * Two rules run through the file:
 *  - 6.1, free times come from `getAvailability` and from nowhere else;
 *  - the calendar is in the path, never in the body, because access is checked
 *    on it and a calendar the user may not see answers 404, never 403 (6.5).
 */

/** 4.5: the server refuses a wider window with a 400, so say so before the trip. */
const MAX_RANGE_DAYS = 62;

function assertRangeWithinLimit(from: DateOnly, to: DateOnly): void {
  if (to < from || addDaysToDateOnly(from, MAX_RANGE_DAYS - 1) < to) {
    throw new Error(`Rozsah smí být nejvýše ${MAX_RANGE_DAYS} dní`);
  }
}

/*
 * A week is cut out of the month that is already here instead of asked for again (see dayRowsCover.ts). The rules are
 * the server's, checked against it window by window: a booking belongs to the range its start day (Prague) lies in; a
 * block belongs to every range that shares a Prague day with it. A call that can be cancelled goes straight to the server.
 */
export const DAY_COVER_RULES: CoverRules<Pick<DayAppointment, 'startUtc'>> = {
  inRange: (a, from, to) => {
    const day = pragueDateKey(a.startUtc);
    return day >= from && day <= to;
  },
  maxSpanDays: MAX_RANGE_DAYS,
};

export const BLOCK_COVER_RULES: CoverRules<Pick<TimeBlock, 'startUtc' | 'endUtc'>> = {
  inRange: (b, from, to) => pragueDateKey(b.startUtc) <= to && pragueDateKey(new Date(Date.parse(b.endUtc) - 1)) >= from,
  maxSpanDays: MAX_RANGE_DAYS,
};

const dayCover = createRangeCover<DayAppointment>(
  (ids, from, to) =>
    request(async () => {
      const res = await client.get('/api/day', {
        params: { from, to, calendarIds: ids === '' ? undefined : ids },
      });
      return parseResponse(dayAppointmentListSchema, res.data);
    }),
  DAY_COVER_RULES,
);

const blockCover = createRangeCover<TimeBlock>(
  (calendarId, from, to) =>
    request(async () => {
      const res = await client.get(`/api/calendars/${calendarId}/blocks`, { params: { from, to } });
      return parseResponse(timeBlockListSchema, res.data);
    }),
  BLOCK_COVER_RULES,
);

async function request<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    // Never a fallback value: a failed call must stay visible as a failure.
    throw toBookingError(error);
  }
}

/**
 * Every date parameter is required. Sending the request without one used to
 * bind it to 1 Jan of year 1 and answer `200` with an empty list, which reads
 * exactly like a free diary; the backend now answers `400` instead. Catching it
 * here means the screen never has to tell an empty day from an unasked question.
 */
function requireDate(value: string | undefined | null, field: string): string {
  if (!value) {
    throw new Error(`Chybí povinný datum: ${field}`);
  }
  return value;
}

/**
 * The same guard for a required identifier. `availability` without
 * `activityId` used to answer a misleading 404 "činnost nenalezena" and now
 * answers 400 naming the field; either way the screen should not have sent it.
 */
function requireId(value: string | undefined | null, field: string): string {
  if (!value) {
    throw new Error(`Chybí povinný údaj: ${field}`);
  }
  return value;
}

/** Times always go out with `Z`; a time without a zone is a safety net, not a contract. */
function asUtcInstant(value: string | Date): string {
  return typeof value === 'string' ? new Date(value).toISOString() : value.toISOString();
}

/** Test hook: forget the rows held for a smaller range. */
export function resetRangeCoversForTests(): void {
  dayCover.clear();
  blockCover.clear();
}

function rangeCovered(from: DateOnly, to: DateOnly, calendarIds?: string[]): Promise<DayAppointment[]> {
  return request(async () => {
    assertRangeWithinLimit(from, to);
    requireDate(from, 'from');
    requireDate(to, 'to');
  }).then(() => dayCover.read(calendarIds && calendarIds.length > 0 ? [...calendarIds].sort().join(',') : '', from, to));
}

/** Whether the patient was told, from the answer to a change of an appointment; `null` when the server does not say. */
function noticeOf(body: unknown): MoveNotice | null {
  const data = body !== null && typeof body === 'object' && 'data' in body ? (body as { data: unknown }).data : body;
  if (data === null || typeof data !== 'object' || !('patientNotified' in data)) return null;
  const d = data as { patientNotified?: unknown; reason?: unknown };
  return { patientNotified: d.patientNotified === true, reason: typeof d.reason === 'string' ? d.reason : null };
}

export const appointmentsApi = {
  /** The confirmation once more, with a new link (the one sent before stops working); the answer says whether it is on its way. */
  sendConfirmationAgain: (calendarId: string, id: string): Promise<MoveNotice> =>
    request(async () => {
      const res = await client.post(`/api/calendars/${requireId(calendarId, 'calendarId')}/appointments/${id}/confirmation`);
      return noticeOf(res.data) ?? { patientNotified: false, reason: null };
    }),

  /* ── The whole visible window (4.5) ── */

  /**
   * What fills the grid: one request for the entire range and every shown
   * calendar, not one per day (7.3). A week across three calendars used to be
   * twenty-one calls, because until v15 this endpoint did not exist and the
   * contract pointed at one that never had.
   *
   * Rows arrive sorted by `startUtc` and then by calendar, so the grid does not
   * sort. Leaving `calendarIds` out means every calendar the user may see, and
   * one they may not see simply does not appear - it is not betrayed by a 404
   * either (6.5).
   */
  range: (from: DateOnly, to: DateOnly, calendarIds?: string[], options: { signal?: AbortSignal } = {}): Promise<DayAppointment[]> =>
    options.signal === undefined ? rangeCovered(from, to, calendarIds) : request(async () => {
      assertRangeWithinLimit(from, to);
      const res = await client.get('/api/day', {
        params: {
          from: requireDate(from, 'from'),
          to: requireDate(to, 'to'),
          calendarIds: calendarIds && calendarIds.length > 0 ? calendarIds.join(',') : undefined,
        },
        signal: options.signal,
      });
      return parseResponse(dayAppointmentListSchema, res.data);
    }),

  /**
   * One appointment, by id - 4.5 since v26.
   *
   * The detail screen reads from here rather than from the row the grid holds:
   * a link to an appointment has something to live on, and a change made in
   * another window shows up instead of a stale copy. A calendar the user may
   * not see answers `404`, never `403` (6.5), and so does an id that is not
   * there - the two are indistinguishable on purpose.
   */
  get: (calendarId: string, id: string): Promise<Appointment> =>
    request(async () => {
      const res = await client.get(
        `/api/calendars/${requireId(calendarId, 'calendarId')}/appointments/${id}`,
      );
      return parseResponse(appointmentSchema, res.data);
    }),

  /* ── Booking (4.5) ── */

  /**
   * 6.3 forbids drawing the appointment before the server confirms it, so the
   * caller renders from this answer. A `409` is a normal outcome, not an error:
   * someone took the slot between the offer and the submit.
   *
   * `patientId` is required - an appointment that cannot be attributed to a real
   * patient is refused, and booking never creates one.
   */
  create: (input: CreateAppointmentInput): Promise<BookedAppointment> =>
    request(async () => {
      const res = await client.post(`/api/calendars/${input.calendarId}/appointments`, {
        ...input,
        startUtc: asUtcInstant(input.startUtc),
      });
      return parseResponse(bookedAppointmentSchema, res.data);
    }),

  /**
   * The second and third booking modes: a walk-in taken by name, or an event with
   * no patient at all. The činnost still has to be offered then and the time still
   * has to be free, but no patient is sent or looked up. Answers with the
   * appointment alone - there is no patient, so there are no patient warnings.
   */
  createUnregistered: (input: CreateUnregisteredInput): Promise<Appointment> =>
    request(async () => {
      const res = await client.post(
        `/api/calendars/${input.calendarId}/appointments/unregistered`,
        { ...input, startUtc: asUtcInstant(input.startUtc) },
      );
      return parseResponse(appointmentSchema, res.data);
    }),

  /**
   * Quick registration (C2): books first, then creates the provisional patient
   * and the link. The refusal is left as the raw axios error on purpose: the
   * server names the field that is wrong (`errors.field`) and the desk's form
   * points at that box, which a flattened `BookingApiError` would lose.
   */
  createQuick: async (calendarId: string, input: CreateQuickInput): Promise<QuickBooked> => {
    const res = await client.post(
      `/api/calendars/${requireId(calendarId, 'calendarId')}/appointments/quick`,
      { ...input, startUtc: asUtcInstant(input.startUtc) },
    );
    // Every sibling endpoint answers inside `{ success, message, data }`; accept a flat body too.
    const body: unknown = res.data;
    const inner =
      body !== null && typeof body === 'object' && 'data' in body && !('appointment' in body)
        ? (body as { data: unknown }).data
        : body;
    return parseResponse(quickBookedSchema, inner);
  },

  /**
   * A move is its own operation, not a cancel plus a new booking (4.5).
   *
   * `options.ifMatch` is the `concurrencyToken` of the single read the desk acted on: when the appointment has changed
   * since, the server answers 412 instead of overwriting. Absent, the move proceeds as before. The answer says whether
   * the patient was told (`reason`: null | not_requested | no_email | no_patient | no_change | switched_off | ...), or `null` from a
   * server that sends no such body.
   */
  reschedule: (
    calendarId: string,
    id: string,
    startUtc: string | Date,
    overrideReason?: string,
    options?: { notifyPatient?: boolean; ifMatch?: string | null },
  ): Promise<MoveNotice | null | void> =>
    request(async () => {
      /* Etapa 12: the desk decides whether the patient hears about the move (JSON body; absent = the server says yes). */
      const res = await client.put(
        `/api/calendars/${calendarId}/appointments/${id}/time`,
        options?.notifyPatient === undefined ? null : { notifyPatient: options.notifyPatient },
        {
          params: { startUtc: asUtcInstant(startUtc), overrideReason },
          ...(options?.ifMatch ? { headers: { 'If-Match': options.ifMatch } } : {}),
        },
      );
      return noticeOf(res.data);
    }),

  /**
   * Etapa 12: the agreed price of an appointment that already exists - a
   * sub-resource like `/time` and `/status`, so the move and the status are
   * untouched. `null` puts the price list's figure back.
   */
  setPrice: (calendarId: string, id: string, agreedPriceCzk: number | null): Promise<void> =>
    request(async () => {
      await client.put(
        `/api/calendars/${requireId(calendarId, 'calendarId')}/appointments/${id}/price`,
        { agreedPriceCzk },
      );
    }),

  /**
   * The free places a booking could be changed to: every start of the činnost between two days, in each calendar the server
   * would accept, the booking's own time counted as free. What it lists, `changeActivity` takes.
   */
  places: (calendarId: string, id: string, activityId: string, from: DateOnly, to: DateOnly): Promise<AppointmentPlaces[]> =>
    request(async () => {
      const res = await client.get(`/api/calendars/${requireId(calendarId, 'calendarId')}/appointments/${id}/places`, {
        params: { activityId: requireId(activityId, 'activityId'), from: requireDate(from, 'from'), to: requireDate(to, 'to') },
      });
      return parseResponse(appointmentPlacesListSchema, res.data);
    }),

  /**
   * NET-13: another činnost and exactly the place the desk picked, in one write, so the patient hears about it once. Refused
   * when somebody took the place meanwhile - never moved to a different one. `ifMatch` as for a move.
   */
  changeActivity: (
    calendarId: string,
    id: string,
    change: { activityId: string; startUtc: string; calendarId: string; notifyPatient: boolean; ifMatch?: string | null },
  ): Promise<MoveNotice | null> =>
    request(async () => {
      const { ifMatch, startUtc, ...rest } = change;
      const res = await client.put(
        `/api/calendars/${requireId(calendarId, 'calendarId')}/appointments/${id}/activity`,
        { ...rest, startUtc: asUtcInstant(startUtc), keepTime: false },
        ifMatch ? { headers: { 'If-Match': ifMatch } } : undefined,
      );
      return noticeOf(res.data);
    }),

  /** The reason is optional here and goes into the history; the patient reads it only when `tellPatient` is set. Nothing is deleted. */
  cancel: (calendarId: string, id: string, reason?: string, tellPatient = false): Promise<void> =>
    request(async () => {
      await client.delete(`/api/calendars/${calendarId}/appointments/${id}`, {
        params: { reason, ...(tellPatient ? { tellPatientReason: true } : {}) },
      });
    }),

  /**
   * Arrival and absence. 6.6 makes these the two reversible actions, so a screen
   * may treat them optimistically - and 6.2 forbids setting "did not come"
   * automatically, so this is only ever called by a person pressing a button.
   */
  setStatus: (calendarId: string, id: string, status: string, reason?: string): Promise<void> =>
    request(async () => {
      await client.put(`/api/calendars/${calendarId}/appointments/${id}/status`, null, {
        params: { status, reason },
      });
    }),

  history: (calendarId: string, id: string): Promise<HistoryLine[]> =>
    request(async () => {
      const res = await client.get(`/api/calendars/${calendarId}/appointments/${id}/history`);
      return parseResponse(historyListSchema, res.data);
    }),

  /* ── Blocked time (4.5) ── */

  blocks: (calendarId: string, from: DateOnly, to: DateOnly): Promise<TimeBlock[]> =>
    request(async () => {
      requireDate(from, 'from');
      requireDate(to, 'to');
    }).then(() => blockCover.read(calendarId, from, to)),

  createBlock: (
    calendarId: string,
    startUtc: string | Date,
    endUtc: string | Date,
    reason: string,
  ): Promise<TimeBlock> =>
    request(async () => {
      const res = await client.post(`/api/calendars/${calendarId}/blocks`, {
        startUtc: asUtcInstant(startUtc),
        endUtc: asUtcInstant(endUtc),
        reason,
      });
      return parseResponse(timeBlockSchema, res.data);
    }),

  deleteBlock: (calendarId: string, blockId: string): Promise<void> =>
    request(async () => {
      await client.delete(`/api/calendars/${calendarId}/blocks/${blockId}`);
    }),

  /* ── The day across the clinic (4.6) ── */

  /**
   * `calendarIds` is optional; leaving it out means every calendar this user may
   * see, and only those. The day belongs to the clinic, not to one column.
   */
  daySummary: (date: DateOnly, calendarIds?: string[], options: { signal?: AbortSignal } = {}): Promise<DaySummary> =>
    request(async () => {
      const res = await client.get('/api/day/summary', {
        params: {
          date: requireDate(date, 'date'),
          calendarIds: calendarIds && calendarIds.length > 0 ? calendarIds.join(',') : undefined,
        },
        signal: options.signal,
      });
      return parseResponse(daySummarySchema, res.data);
    }),

  /* ── Free times (4.4) ── */

  /**
   * The only source of free times (6.1), for one calendar and one activity -
   * the one the patient picked. The grid does not call this; it draws itself
   * from the day and the working hours.
   */
  getAvailability: (
    calendarId: string,
    activityId: string,
    from: DateOnly,
    to: DateOnly,
    /** The desk's list: every start that fits, with the reason it is offered (never for the public page). */
    options?: { staffStarts?: boolean },
  ): Promise<AvailabilitySlot[]> =>
    request(async () => {
      const res = await client.get(`/api/calendars/${calendarId}/availability`, {
        params: {
          activityId: requireId(activityId, 'activityId'),
          from: requireDate(from, 'from'),
          to: requireDate(to, 'to'),
          ...(options?.staffStarts ? { forPublic: false, staffStarts: true } : {}),
        },
      });
      return parseResponse(availabilityListSchema, res.data);
    }),
};

export default appointmentsApi;
