import { z } from 'zod';

/**
 * Response shapes for the booking contract, parts 4.1 to 4.4.
 *
 * Every response is parsed, so a contract drift shows up here as one clear
 * failure instead of as `undefined` halfway down a component tree. Contract 9.7
 * also rules out `any` in new code, which parsing gives us for free.
 */

/** Contract 3.1: new endpoints answer with `ApiResult<T>`; `client.ts` unwraps it. */
export function unwrapApiResult(payload: unknown): unknown {
  if (
    payload &&
    typeof payload === 'object' &&
    !Array.isArray(payload) &&
    'success' in payload &&
    'data' in payload
  ) {
    return (payload as { data: unknown }).data;
  }
  return payload;
}

/** Parses a response that the interceptor may or may not have unwrapped already. */
export function parseResponse<T>(schema: z.ZodType<T>, payload: unknown): T {
  return schema.parse(unwrapApiResult(payload));
}

/**
 * An instant on the wire. 3.3 says UTC, and this holds the API to it - but UTC
 * has two spellings and the same server uses both: appointments come back
 * `2026-09-15T06:00:00Z` while partner orders come back
 * `2026-09-10T09:22:00.297664+00:00`. Both are the same moment.
 *
 * Insisting on the `Z` form cost a screen: the partner list parsed clean in
 * every field except two timestamps, and the whole page rendered nothing.
 * A zero offset is accepted; a non-zero one is still refused, because that
 * would be a real breach of 3.3 rather than a spelling of it.
 */
const isoUtc = z
  .string()
  .refine((v) => /(?:Z|[+-]00:00)$/.test(v), {
    message: 'expected an ISO 8601 instant in UTC',
  });

const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'expected yyyy-MM-dd with no zone' });

/* ── 4.1 Calendars ── */

export const calendarSchema = z.object({
  id: z.string(),
  name: z.string(),
  color: z.string(),
  location: z.string().nullish().transform((v) => v ?? ''),
  displayStepMinutes: z.number().int().positive(),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
  /**
   * Which služba this calendar runs - and a calendar that runs none offers
   * nothing on any day.
   *
   * Not a warning, a silence: `OfferedActivityIdsAsync` returns `[]` for a
   * calendar with no service, so the grid is empty, availability is empty, and
   * the day says nothing about why. Booking added the field after finding the
   * filter shipped without any way to set what it filtered on.
   *
   * Nullable, because a calendar made before the field existed has none - and
   * that is exactly the state a screen has to point at rather than hide.
   */
  clinicServiceId: z.string().nullish().transform((v) => v ?? null),
  /**
   * 4.1: both are optional and unset means "no limit". They only bite on public
   * booking (4.4), which is phase 2 - which is exactly why they are read and
   * carried here. Under the v27 rule a `PUT` that leaves them out **deletes**
   * them, so a screen that never showed them would still be able to throw them
   * away, and nobody would notice until phase 2 arrived and the limits were
   * gone.
   */
  publicMinimumNoticeMinutes: z.number().int().nullish().transform((v) => v ?? null),
  publicHorizonDays: z.number().int().nullish().transform((v) => v ?? null),
  /**
   * How long a held slot is kept while the patient registers, and how late they
   * may cancel online. Unset means the system's own answer - fifteen minutes
   * and twenty-four hours - not zero, which would hold nothing and allow no
   * cancellation at all.
   */
  publicHoldMinutes: z.number().int().nullish().transform((v) => v ?? null),
  publicCancellationHours: z.number().int().nullish().transform((v) => v ?? null),
});
export type Calendar = z.infer<typeof calendarSchema>;

export const calendarListSchema = z.array(calendarSchema);

export const calendarInputSchema = z.object({
  name: z.string().trim().min(1),
  color: z.string(),
  location: z.string().trim(),
  displayStepMinutes: z.number().int().positive(),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
  /**
   * `PUT` is the whole calendar, so leaving this out clears it - and a
   * calendar whose service has been cleared stops offering anything at all,
   * quietly. Every screen that edits one sends back what it was given.
   */
  clinicServiceId: z.string().nullable(),
  /*
   * All four are edited on the Kalendare screen now. They used to be carried
   * and never shown, with a note saying public booking was phase 2; phase 2
   * arrived on 18. 9. 2026, and a limit nobody can set is not a limit.
   */
  publicMinimumNoticeMinutes: z.number().int().nullable(),
  publicHorizonDays: z.number().int().nullable(),
  publicHoldMinutes: z.number().int().nullable(),
  publicCancellationHours: z.number().int().nullable(),
});
export type CalendarInput = z.infer<typeof calendarInputSchema>;

/* ── 4.1 Access (screen 5.3) ── */

/**
 * Why a row cannot be unticked. Screen 5.3 has to explain this rather than hide
 * it: Owner and Administrator always have access, and a worker assigned to a day
 * of the calendar gets it automatically.
 */
export const accessLockSchema = z.enum(['role', 'assignedWorker']);
export type AccessLock = z.infer<typeof accessLockSchema>;

export const calendarAccessEntrySchema = z.object({
  userId: z.string(),
  displayName: z.string(),
  role: z.string(),
  hasAccess: z.boolean(),
  lockedBy: accessLockSchema.nullish().transform((v) => v ?? null),
});
export type CalendarAccessEntry = z.infer<typeof calendarAccessEntrySchema>;

export const calendarAccessSchema = z.array(calendarAccessEntrySchema);

/* ── 4.3 Activities ── */

/** The server-side enum order; index = the numeric value on the wire. */
export const QUESTIONNAIRE_REQUIREMENTS = ['NotAsked', 'Optional', 'Required'] as const;
export type QuestionnaireRequirementName = (typeof QUESTIONNAIRE_REQUIREMENTS)[number];
/** What to send: the API binds the enum from its number, not from its name. */
export const questionnaireRequirementToWire = (v: QuestionnaireRequirementName): number =>
  QUESTIONNAIRE_REQUIREMENTS.indexOf(v);

export const activitySchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  durationMinutes: z.number().int().positive(),
  color: z.string(),
  publicNote: z.string().nullish().transform((v) => v ?? ''),
  isPubliclyBookable: z.boolean(),
  /**
   * Which optional consents this činnost will not be booked without.
   *
   * Consent to the examination itself is not here and never will be: zákon
   * č. 372/2011 Sb. requires it for every činnost. Marketing is not here
   * either — consent that must be given to get the service is not freely
   * given, and under GDPR that is not consent.
   */
  requiresReportByEmail: z.boolean().nullish().transform((v) => v ?? false),
  requiresClubSharing: z.boolean().nullish().transform((v) => v ?? false),
  /**
   * Whether the health questionnaire is asked for, and whether it must be
   * filled in.
   *
   * The owner's own example — prohlídka povinný, diagnostika nepovinný —
   * changed here rather than in the source. Absent means NotAsked, which is
   * what every činnost meant before the setting existed.
   */
  questionnaireRequirement: z
    .union([z.enum(['NotAsked', 'Optional', 'Required']), z.number().int()])
    .nullish()
    // The API serializes the enum as a number (0, 1, 2) unless a string
    // converter is configured; both spellings are accepted so a client
    // never fails to read an activity over a serialization detail.
    .transform((v) => (typeof v === 'number' ? QUESTIONNAIRE_REQUIREMENTS[v] ?? 'NotAsked' : v ?? 'NotAsked')),
  sortOrder: z.number().int(),
  /** 4.3: `DELETE` discards rather than deletes, so the row stays in the list. */
  isActive: z.boolean(),
  /**
   * 4.3 (v25): the price has one home, and it is the price list. The activity
   * only points at an item; `priceCzk` is read through that link on every
   * answer and is `null` - not zero - when there is no link. Two lists of the
   * same eight things drift apart, so there is no second list.
   */
  serviceItemId: z.string().nullish().transform((v) => v ?? null),
  priceCzk: z.number().nullish().transform((v) => v ?? null),
  /**
   * Which služba this činnost belongs to - and it belongs to exactly one.
   *
   * Not the price list. `serviceItemId` above points at a row of the ceník and
   * decides what a visit costs; this points at a `ClinicService` and decides
   * what it is - which required documents it inherits, and which calendar can
   * offer it. Two fields, two questions, and the pair is why the screens stop
   * calling anything "služba" except this one.
   *
   * Nullish on the way in: a činnost created before the field existed has
   * none, and that is exactly the state the screen has to point at.
   */
  clinicServiceId: z.string().nullish().transform((v) => v ?? null),
  /**
   * Which questionnaire this činnost asks for. `null` is the clinic's default
   * questionnaire - not "none"; whether one is asked at all is
   * `questionnaireRequirement`.
   */
  questionnaireDefinitionId: z.string().nullish().transform((v) => v ?? null),
  /* Etapa 2, C1: the činnost's own colour (override) and the one actually drawn. */
  colorHex: z.string().nullable().optional(),
  effectiveColorHex: z.string().nullable().optional(),
  /** How many bookings may run at once; absent reads as 1. */
  parallelCapacity: z.number().int().nullable().optional(),
  /** Etapa 2, C1: the document templates this činnost makes the patient deliver (default none). */
  requiredDocumentTemplateIds: z.array(z.string()).nullish().transform((v) => v ?? []),
});
export type Activity = z.infer<typeof activitySchema>;


export const activityInputSchema = z.object({
  name: z.string().trim().min(1),
  /** 5.6: any length. No fixed list, no 15-minute step. */
  durationMinutes: z.number().int().positive(),
  color: z.string(),
  publicNote: z.string().trim(),
  isPubliclyBookable: z.boolean(),
  /**
   * Which optional consents this činnost will not be booked without.
   *
   * Consent to the examination itself is not here and never will be: zákon
   * č. 372/2011 Sb. requires it for every činnost. Marketing is not here
   * either — consent that must be given to get the service is not freely
   * given, and under GDPR that is not consent.
   */
  requiresReportByEmail: z.boolean().nullish().transform((v) => v ?? false),
  requiresClubSharing: z.boolean().nullish().transform((v) => v ?? false),
  /**
   * Whether the health questionnaire is asked for, and whether it must be
   * filled in.
   *
   * The owner's own example — prohlídka povinný, diagnostika nepovinný —
   * changed here rather than in the source. Absent means NotAsked, which is
   * what every činnost meant before the setting existed.
   */
  questionnaireRequirement: z
    .enum(['NotAsked', 'Optional', 'Required'])
    .nullish()
    .transform((v) => v ?? 'NotAsked'),
  sortOrder: z.number().int(),
  /**
   * 4.3 (v25): `PUT` is the whole activity. Left out or sent as `null`, this
   * **clears the link to the price list** - so every screen that edits an
   * activity has to send back the one it was given, untouched, or renaming an
   * activity would quietly take its price away.
   */
  serviceItemId: z.string().nullable(),
  /**
   * Required by the server, and refused outright without it - not warned
   * about. The owner asked for it that way and the reason holds: a činnost
   * under no service inherits no document rule, so it asks the patient for
   * nothing and looks exactly like one where everything is in order.
   *
   * `PUT` is the whole činnost here as everywhere, so leaving it out means
   * clearing it, and there is no such state to clear to.
   */
  clinicServiceId: z.string().min(1),
  /**
   * `PUT` is the whole činnost, so this is sent back as it came - left out, it
   * would switch the činnost back to the clinic's default questionnaire.
   */
  questionnaireDefinitionId: z.string().nullable(),
  /**
   * Etapa 2, C1. Optional here so the older screens that build an input keep
   * compiling, but a screen that edits a činnost must send them back as it read
   * them (see `activityToInput`): `PUT` is the whole činnost.
   */
  colorHex: z.string().nullable().optional(),
  parallelCapacity: z.number().int().min(1).optional(),
  requiredDocumentTemplateIds: z.array(z.string()).optional(),
});
export type ActivityInput = z.infer<typeof activityInputSchema>;

/* ── 3.1 Warnings ── */

/**
 * A warning leaves `success` true and `message` empty and rides in `warnings`
 * alone, so an empty array is the plain case and nothing has to be inferred.
 * Any endpoint that can warn returns the same shape on the read and on the
 * write, because a warning describes state rather than the course of an action.
 */

/** A day a warning points at, so the owner knows where to look. */
export const affectedDaySchema = z.object({
  periodId: z.string(),
  periodName: z.string(),
  dayOfWeek: z.number().int().min(0).max(6),
});
export type AffectedDay = z.infer<typeof affectedDaySchema>;

/**
 * The context shape is decided by the code, and 3.1 keeps the list of codes in
 * one table rather than in the prose at each endpoint. Unknown codes stay
 * readable - the message still shows - so a new code cannot break the screen.
 */
export const warningContextSchema = z
  .object({
    affectedDays: z.array(affectedDaySchema).nullish().transform((v) => v ?? []),
    dayOfWeek: z.number().int().min(0).max(6).nullish().transform((v) => v ?? null),
    /**
     * 4.3 (v25): the four `price.*` warnings are about one activity each, so
     * the same code can arrive several times in one answer. Everything that
     * lists or dismisses a warning has to key on this too - keying on the code
     * alone would show one row and hide the rest.
     */
    activityId: z.string().nullish().transform((v) => v ?? null),
  })
  .partial()
  .passthrough();

export const activityWarningSchema = z.object({
  code: z.string(),
  message: z.string(),
  context: warningContextSchema.nullish().transform((v) => v ?? null),
});
export type ActivityWarning = z.infer<typeof activityWarningSchema>;

/**
 * What makes a warning one warning. The code alone does not: since v25 four of
 * them are per activity, so `price.unlinked` legitimately arrives once for
 * every activity without a price.
 */
export function warningKey(warning: ActivityWarning): string {
  return warning.context?.activityId
    ? `${warning.code}:${warning.context.activityId}`
    : warning.code;
}

/** Every day a warning names, whichever of the two context shapes it uses. */
export function warningDays(warning: ActivityWarning): number[] {
  const context = warning.context;
  if (!context) return [];
  const fromList = (context.affectedDays ?? []).map((day) => day.dayOfWeek);
  const single = typeof context.dayOfWeek === 'number' ? [context.dayOfWeek] : [];
  return Array.from(new Set([...fromList, ...single]));
}

export const activitySaveResultSchema = z.object({
  activity: activitySchema,
  warnings: z.array(activityWarningSchema).nullish().transform((v) => v ?? []),
});
export type ActivitySaveResult = z.infer<typeof activitySaveResultSchema>;

/** 4.3, v6: the read is symmetric with the write and carries the same warnings. */
export const activityListResultSchema = z.object({
  activities: z.array(activitySchema).nullish().transform((v) => v ?? []),
  warnings: z.array(activityWarningSchema).nullish().transform((v) => v ?? []),
});
export type ActivityListResult = z.infer<typeof activityListResultSchema>;

/* ── 4.4 Availability ── */

/**
 * The only source of free times (6.1). Nothing in this codebase may derive a
 * free slot from working hours, activity length or existing bookings.
 */
export const availabilitySlotSchema = z.object({
  startUtc: isoUtc,
  endUtc: isoUtc,
  /**
   * Why a start is offered (only with `staffStarts=true`): `blockStart`, `endAligned`, `step` or `chained`
   * (right after the previous booking and the clinic's pause). Absent on the public list.
   */
  kinds: z.array(z.string()).optional(),
});
export type AvailabilitySlot = z.infer<typeof availabilitySlotSchema>;

export const availabilityListSchema = z.array(availabilitySlotSchema);

/** The free places one booking could be changed to, per calendar (its own time counts as free). */
export const appointmentPlacesSchema = z.object({
  calendarId: z.string(),
  slots: z.array(availabilitySlotSchema),
});
export type AppointmentPlaces = z.infer<typeof appointmentPlacesSchema>;
export const appointmentPlacesListSchema = z.array(appointmentPlacesSchema);

/* ── Paperwork readiness (4.5, v29; codes v30) ── */

/**
 * Whether the patient's paperwork is in order for this appointment.
 *
 * Three things about this field are load-bearing:
 *
 *   - **`null` is not `{ ready: false }`.** Since v32 the values are live, and
 *     `null` narrowed to one case: the register does not know this patient. It
 *     is still drawn as nothing at all - no tick, no warning triangle. "Nobody
 *     could look" and "something is missing" are different claims, and a screen
 *     that conflates them tells people to chase paperwork that was handed in,
 *     or reassures them about paperwork nobody checked.
 *   - **The reasons are words.** They were going to be integers; this lane
 *     asked for strings and the booking lane agreed in v30. A number would have
 *     bought one more lookup table of the kind that has already gone missing
 *     twice here - `status` lost its table for six versions, and `status`
 *     against `action` still trips people up.
 *   - **An unknown reason is drawn as unknown**, the same tolerance the status
 *     codes get. A new code must never take the screen down.
 */
export const PAPERWORK_REASONS = [
  'questionnaire_missing',
  'questionnaire_expired',
  'report_missing',
  'consent_missing',
  'registration_incomplete',
  'document_missing',
] as const;
export type PaperworkReason = (typeof PAPERWORK_REASONS)[number];

export const paperworkSchema = z
  .object({
    ready: z.boolean(),
    missing: z.array(z.string()).nullish().transform((v) => v ?? []),
    missingConsents: z.array(z.string()).nullish(),
  })
  .nullish()
  .transform((v) => v ?? null);
export type Paperwork = z.infer<typeof paperworkSchema>;

/** True for a reason the contract names; anything else is shown as unknown. */
export function isKnownPaperworkReason(code: string): code is PaperworkReason {
  return (PAPERWORK_REASONS as readonly string[]).includes(code);
}

/* ── 4.5 Bookings ── */

/**
 * The six statuses of 4.5. There is no "late" among them: 6.2 makes that a
 * display, recomputed on the client from the rule in `isLate`.
 *
 * The list is closed - a new status is a change of contract - but an unknown
 * one must not take the screen down, so the value is parsed as a plain string
 * and classified here. An unknown status renders as unknown and counts towards
 * nothing.
 */
/**
 * 4.5 (v18): `status` travels as a number, and these are the six the domain
 * has. The contract named them in prose until v11, then lost the table in a
 * rewrite; the names below come from the table the booking lane restored from
 * `AppointmentStatus`, not from a guess on this side.
 *
 * ⚠️ This is NOT the same numbering as `HistoryLine.action`. `3` is
 * *completed* as a status and *cancelled* as an action; `4` is *cancelled* as
 * a status and *arrived* as an action. One shared table would be silently wrong
 * half the time, so the two live apart and neither is derived from the other.
 */
export const BOOKING_STATUS_NAMES = [
  "Scheduled",
  "Confirmed",
  "CheckedIn",
  "Completed",
  "Cancelled",
  "NoShow",
] as const;

export type KnownBookingStatus = (typeof BOOKING_STATUS_NAMES)[number];

/** Parsed as a plain number: an unknown code must not bring the list down. */
export const bookingStatusSchema = z.number().int();

/** The name of a status code, or null when the code is one we do not know. */
export function statusName(code: number): KnownBookingStatus | null {
  return BOOKING_STATUS_NAMES[code] ?? null;
}

/** Which day-overview tally a status belongs to (4.5). */
export type StatusTally =
  | "booked"
  | "arrived"
  | "noShow"
  | "cancelled"
  | "unknown";

export function statusTally(code: number): StatusTally {
  switch (code) {
    case 0: // Scheduled
    case 1: // Confirmed
      return "booked";
    case 2: // CheckedIn
    case 3: // Completed
      return "arrived";
    case 4: // Cancelled
      return "cancelled";
    case 5: // NoShow
      return "noShow";
    default:
      return "unknown";
  }
}

/**
 * 6.2, written as 4.5 writes it: only an appointment still expected can be
 * late. Takes the numeric code, so the old string comparison cannot come back.
 */
export function isLateStatus(code: number): boolean {
  return code === 0 || code === 1;
}

/**
 * Which status changes 4.5 allows, transcribed from the transition table the
 * booking lane restored from `AppointmentStatusRule.CanMove` - not from memory,
 * and not from what the buttons happen to be called.
 *
 * The screen asks this before it offers a button. A refused move comes back as
 * `409`, which 6.3 says to treat as an outcome rather than an error - but an
 * action that can never succeed should not be offered in the first place.
 *
 * Two entries are deliberate and easy to mistake for bugs:
 *   - `2 -> 5` exists. Marking a present patient absent is how a mis-click gets
 *     corrected, so it is allowed and merely confirmed (4.5, v23 note).
 *   - `3 -> 4` does not. A completed appointment happened; it cannot be undone.
 *     Until 9. 9. 2026 the table let it through and the entity refused, which
 *     is how the `500` this lane reported came about.
 */
export function canChangeStatus(from: number, to: number): boolean {
  // Cancelling: anything except an appointment already cancelled or completed.
  if (to === 4) return from !== 3 && from !== 4;
  switch (from) {
    case 0: // Scheduled
      return to === 1 || to === 2 || to === 5;
    case 1: // Confirmed
      return to === 2 || to === 5;
    case 2: // CheckedIn
      return to === 0 || to === 3 || to === 5;
    case 5: // NoShow
      return to === 0 || to === 2;
    default:
      // Completed, Cancelled and anything unknown: nowhere but 4.
      return false;
  }
}

/**
 * A status nothing leaves. Derived from the transition table rather than
 * written out, so it follows the table instead of having to be remembered
 * alongside it: today that is `3` completed and `4` cancelled, and if 4.5 ever
 * opens a way out of one of them this answer changes with it.
 *
 * It is what "still open" means, and a move is only offered while an
 * appointment is still open - the server refuses the rest with `409`, and an
 * action that can never succeed should not be offered in the first place.
 */
export function isTerminalStatus(code: number): boolean {
  return BOOKING_STATUS_NAMES.every((_name, to) => !canChangeStatus(code, to));
}

/**
 * A day of one calendar - 4.5 `GET /api/calendars/{id}/day`.
 *
 * `isRunningLate` arrives computed but is never stored (6.2); the screen
 * recomputes it locally with `isLate` so the number moves without a reload.
 */
/**
 * How the visit stands with the till: no invoice, one owed, one partly paid,
 * one paid. The server's words; anything else reads as `none`.
 */
export const APPOINTMENT_PAYMENT_STATES = ['none', 'unpaid', 'partial', 'paid'] as const;
export type AppointmentPaymentState = (typeof APPOINTMENT_PAYMENT_STATES)[number];
export function isPaymentState(value: unknown): value is AppointmentPaymentState {
  return typeof value === 'string' && (APPOINTMENT_PAYMENT_STATES as readonly string[]).includes(value);
}

export const dayAppointmentSchema = z.object({
  id: z.string(),
  /** Which column the row belongs to; present on the range answer and on /day. */
  calendarId: z.string().nullish().transform((v) => v ?? null),
  patientId: z.string(),
  activityId: z.string(),
  activityName: z.string(),
  startUtc: isoUtc,
  endUtc: isoUtc,
  status: bookingStatusSchema,
  isRunningLate: z.boolean(),
  checkedInUtc: isoUtc.nullish().transform((v) => v ?? null),
  /** 4.5, v29: the same field the detail carries, so the grid can mark it. */
  paperwork: paperworkSchema,
  /**
   * Whose slot it is: the registered patient's name, or the name a walk-in was taken
   * under. `null` for an event booked under no name. When `patientId` is empty the
   * slot has no register entry and this is the only name there is. Optional so the
   * grid's own fixtures need not carry it; absent reads the same as none.
   */
  patientName: z.string().nullable().optional(),
  /** Contact phone for a slot with no registered patient; absent or `null` otherwise. */
  unregisteredPhone: z.string().nullable().optional(),
  /** E-mail of an athlete who took the slot through a club's link; absent or `null` otherwise. */
  unregisteredEmail: z.string().nullable().optional(),
  /**
   * G3 (3. 10. 2026): the row names its partner, its discount and its payment.
   * All optional, so a grid fixture or an older server reads as "no partner,
   * no discount, no invoice" rather than failing; a payment state the server
   * has not named yet reads as absent, which `paymentView` draws as `none`.
   */
  partnerName: z.string().nullable().optional(),
  clubDiscountPercent: z.number().nullable().optional(),
  paymentState: z.enum(APPOINTMENT_PAYMENT_STATES).nullable().optional().catch(undefined),
  invoiceId: z.string().nullable().optional(),
  /** Etapa 2 (calendar): heads in a group/club booking; absent reads as one person. */
  headcount: z.number().int().positive().nullable().optional(),
  /** Etapa 2, C2: desk quick registration - the deadline and whether it is still ticking. */
  registrationDeadlineUtc: z.string().nullable().optional(),
  quickRegistrationPending: z.boolean().nullable().optional(),
  /**
   * Etapa 12: the price the desk agreed for this visit, and the price list's
   * figure at the time. `agreedPriceCzk` is `null` when the list price stands;
   * both are optional so an older server reads as "list price".
   */
  agreedPriceCzk: z.number().nullable().optional(),
  listPriceCzk: z.number().nullable().optional(),
});
export type DayAppointment = z.infer<typeof dayAppointmentSchema>;
export const dayAppointmentListSchema = z.array(dayAppointmentSchema);

/** 4.5: who booked it, who moved it, who cancelled it and why. */
export const historyLineSchema = z.object({
  action: z.number().int(),
  actorId: z.string(),
  actorDisplayName: z.string().nullish().transform((v) => v ?? null),
  atUtc: isoUtc,
  reason: z.string().nullish().transform((v) => v ?? null),
  oldValue: z.string().nullish().transform((v) => v ?? null),
  newValue: z.string().nullish().transform((v) => v ?? null),
});
export type HistoryLine = z.infer<typeof historyLineSchema>;
export const historyListSchema = z.array(historyLineSchema);

/**
 * History actions - a **different** numbering from `status` above. Same
 * tolerance: an unknown action renders as unknown rather than dropping the row.
 */
export const HISTORY_ACTION_NAMES: Record<number, string> = {
  0: "booked",
  1: "confirmed",
  2: "rescheduled",
  3: "cancelled",
  4: "arrived",
  5: "noShow",
  6: "undone",
  7: "completed",
  8: "overridden",
  9: "activityChanged",
  10: "patientAttached",
  11: "priceChanged",
  12: "confirmationSent",
  13: "paperworkRequested",
};

export function historyActionName(code: number): string | null {
  return HISTORY_ACTION_NAMES[code] ?? null;
}

export const createAppointmentInputSchema = z.object({
  patientId: z.string().min(1),
  calendarId: z.string(),
  activityId: z.string(),
  startUtc: isoUtc,
  source: z.number().int().min(0).max(2),
  /** Holds the slot instead of booking it; confirmed separately, expires by itself. */
  holdMinutes: z.number().int().positive().optional(),
  /** 6.4: an override never goes out without a reason typed by a person. */
  overrideReason: z.string().trim().min(1).optional(),
  /**
   * 5.9 step 4, and 4.5 since v26. Free text; the server trims the edges and
   * truncates beyond 2 000 characters rather than refusing the booking, so a
   * long note never costs somebody their slot.
   */
  note: z.string().nullable().optional(),
  /**
   * Etapa 12: the amount the desk agreed, in Kč (whole or two decimals, never
   * negative). `null` or absent means the price list's figure stands. Sent as a
   * number whenever the desk typed one, even when it equals the list price.
   */
  agreedPriceCzk: z.number().min(0).nullable().optional(),
});
export type CreateAppointmentInput = z.infer<typeof createAppointmentInputSchema>;

/**
 * Booking a slot for nobody on the register: a walk-in taken by name, or an event
 * with no patient at all (CGM's "Udalost bez vazby"). No `patientId` and no
 * `source` - the server fixes the source to the desk. The činnost still has to be
 * offered and the time still has to be free; only the patient checks fall away.
 */
export const createUnregisteredInputSchema = z.object({
  calendarId: z.string(),
  activityId: z.string(),
  startUtc: isoUtc,
  /** The walk-in's name; empty for a pure event. */
  name: z.string().nullable().optional(),
  /** Contact phone, optional. */
  phone: z.string().nullable().optional(),
  overrideReason: z.string().trim().min(1).optional(),
  note: z.string().nullable().optional(),
  /** Etapa 12: the agreed price, as on `createAppointmentInputSchema`. */
  agreedPriceCzk: z.number().min(0).nullable().optional(),
});
export type CreateUnregisteredInput = z.infer<typeof createUnregisteredInputSchema>;

/**
 * `AppointmentView` - what `POST`, `/confirm`, `/time` and, since v26,
 * `GET .../appointments/{id}` all answer with. The whole shape, from the table
 * 4.5 keeps, rather than the handful of fields the first draft guessed at.
 *
 * `activityName` and `checkedInUtc` are here because this lane asked for them:
 * without the name the detail would hold a guid and have to fetch the whole
 * activity codebook for one label, and without the arrival time it could not
 * say "přišel v 9:12" about a fact the server already had. The booking lane
 * added both in v27 - and found, while doing it, that completing an appointment
 * had been wiping `checkedInUtc`.
 *
 * The patient's name is deliberately absent and will stay absent: identity
 * belongs to the register, so the detail asks for it by `patientId`.
 */
export const appointmentSchema = z.object({
  id: z.string(),
  calendarId: z.string(),
  patientId: z.string(),
  activityId: z.string(),
  /** Empty when the activity is gone, so it is never assumed to be there. */
  activityName: z.string().nullish().transform((v) => v ?? ''),
  startUtc: isoUtc,
  endUtc: isoUtc,
  status: bookingStatusSchema,
  source: z.number().int().nullish().transform((v) => v ?? null),
  workerUserId: z.string().nullish().transform((v) => v ?? null),
  heldUntilUtc: isoUtc.nullish().transform((v) => v ?? null),
  overrideReason: z.string().nullish().transform((v) => v ?? null),
  /** 5.8, v26. `null` when there is none - never an empty string. */
  note: z.string().nullish().transform((v) => v ?? null),
  checkedInUtc: isoUtc.nullish().transform((v) => v ?? null),
  /** 4.5, v29. `null` while the register cannot answer - see `paperworkSchema`. */
  paperwork: paperworkSchema,
  /** The name a slot with no registered patient was taken under; `null` otherwise. */
  unregisteredName: z.string().nullish().transform((v) => v ?? null),
  /** Contact phone for a slot with no registered patient; `null` otherwise. */
  unregisteredPhone: z.string().nullish().transform((v) => v ?? null),
  /** E-mail of an athlete who took the slot through a club's link; absent or `null` otherwise. */
  unregisteredEmail: z.string().nullable().optional(),
  /** Etapa 2, C2: when a desk quick registration must be completed by, and whether it still waits. */
  registrationDeadlineUtc: z.string().nullable().optional(),
  quickRegistrationPending: z.boolean().nullable().optional(),
  /**
   * Etapa 12: the agreed price and the list price at booking. `agreedPriceCzk`
   * is `null` while the price list stands; both optional for an older server.
   */
  agreedPriceCzk: z.number().nullable().optional(),
  listPriceCzk: z.number().nullable().optional(),
  /**
   * The version this row was read at (`pg-xmin-v1.…`) on a single read; `null` on a list row. Sent back as
   * `If-Match` on a move so a change made by somebody else in between is a 412, not a silent overwrite.
   */
  concurrencyToken: z.string().nullish(),
}).passthrough();
export type Appointment = z.infer<typeof appointmentSchema>;

/** 4.5: booking answers with the appointment and any non-blocking warnings. */
export const bookedAppointmentSchema = z.object({
  appointment: appointmentSchema,
  warnings: z.array(activityWarningSchema).nullish().transform((v) => v ?? []),
});
export type BookedAppointment = z.infer<typeof bookedAppointmentSchema>;


/* ── 4.7 Partner reservations (screens 5.10, 5.11) ── */

/**
 * What kind of partner an order belongs to.
 *
 * A **third** numeric enum in this contract, after `status` and the history
 * `action`, and the only one the document does not tabulate - 4.7 says "klub /
 * agentúra / iné" in prose and the API takes `0` / `1` / `2`. Measured on
 * 10. 9. 2026 by sending each: all three are accepted, and the strings that
 * would match the prose are refused with `400`.
 *
 * The order is taken from the prose in 4.7 and is therefore the one thing here
 * that is inferred rather than measured. Reported to the booking lane; until
 * they tabulate it, an unknown value renders as unknown rather than guessing.
 */
export const PARTNER_TYPE_NAMES: Record<number, string> = {
  0: 'club',
  1: 'agency',
  2: 'other',
};
export function partnerTypeName(code: number): string | null {
  return PARTNER_TYPE_NAMES[code] ?? null;
}

/** One activity a partner asked for. Counts come from appointments (4.7). */
export const partnerOrderItemSchema = z.object({
  activityId: z.string(),
  activityName: z.string().nullish().transform((v) => v ?? ''),
  durationMinutes: z.number().int(),
  requestedCount: z.number().int(),
  bookedCount: z.number().int(),
  remaining: z.number().int(),
  requiredMinutes: z.number().int(),
});
export type PartnerOrderItem = z.infer<typeof partnerOrderItemSchema>;

/**
 * A day and time held for the partner.
 *
 * **The deadline lives here, not on the order.** 4.7 is explicit: `releaseDate`
 * is per window, and extending it is a `PUT` on the order's `deadlines` rather
 * than an `/extend` action, which does not exist.
 */
export const partnerWindowSchema = z.object({
  id: z.string(),
  date: dateOnly,
  startTime: z.string(),
  endTime: z.string(),
  coveredMinutes: z.number().int(),
  releaseDate: dateOnly.nullish().transform((v) => v ?? null),
  warnDate: dateOnly.nullish().transform((v) => v ?? null),
  partnerReminderDate: dateOnly.nullish().transform((v) => v ?? null),
  releasedAt: isoUtc.nullish().transform((v) => v ?? null),
  isExclusive: z.boolean(),
});
export type PartnerWindow = z.infer<typeof partnerWindowSchema>;

/**
 * 4.7 `PartnerOrderView`.
 *
 * `bookedCount`, `remaining` and the minute totals are **computed from
 * appointments on every read**. The screen must never keep a running total of
 * its own beside them - 4.7 says so, and two numbers over one fact drift.
 */
export const partnerOrderSchema = z.object({
  id: z.string(),
  calendarId: z.string(),
  partnerName: z.string(),
  partnerType: z.number().int(),
  note: z.string().nullish().transform((v) => v ?? ''),
  contactEmail: z.string().nullish().transform((v) => v ?? null),
  linkSentAt: isoUtc.nullish().transform((v) => v ?? null),
  expiresAt: isoUtc.nullish().transform((v) => v ?? null),
  isRevoked: z.boolean(),
  requestedCount: z.number().int(),
  bookedCount: z.number().int(),
  requiredMinutes: z.number().int(),
  coveredMinutes: z.number().int(),
  missingMinutes: z.number().int(),
  items: z.array(partnerOrderItemSchema).nullish().transform((v) => v ?? []),
  windows: z.array(partnerWindowSchema).nullish().transform((v) => v ?? []),
});
export type PartnerOrder = z.infer<typeof partnerOrderSchema>;
export const partnerOrderListSchema = z.array(partnerOrderSchema);

/** 4.7: what falls due on a given day. Sending it is phase 2. */
export const partnerNoticeSchema = z.object({
  kind: z.string(),
  orderId: z.string(),
  partnerName: z.string(),
  contactEmail: z.string().nullish().transform((v) => v ?? null),
  windowId: z.string(),
  windowDate: dateOnly,
  releaseDate: dateOnly.nullish().transform((v) => v ?? null),
  bookedCount: z.number().int(),
  requestedCount: z.number().int(),
});
export type PartnerNotice = z.infer<typeof partnerNoticeSchema>;
export const partnerNoticeListSchema = z.array(partnerNoticeSchema);

/* ── 4.6 Day summary ── */

const namedCountSchema = z.object({
  id: z.string(),
  name: z.string(),
  count: z.number().int(),
});

/**
 * 4.6 `GET /api/day/summary`. `freeMinutesLeft` is minutes, never places:
 * the owner decided that on 9. 9. 2026, because the same 90 minutes is two
 * slots or three depending on the activity. Do not divide it.
 */
export const daySummarySchema = z.object({
  date: dateOnly,
  booked: z.number().int(),
  arrived: z.number().int(),
  runningLate: z.number().int(),
  didNotCome: z.number().int(),
  cancelled: z.number().int(),
  byActivity: z.array(namedCountSchema).nullish().transform((v) => v ?? []),
  byCalendar: z.array(namedCountSchema).nullish().transform((v) => v ?? []),
  workingMinutes: z.number().int(),
  bookedMinutes: z.number().int(),
  unusedMinutes: z.number().int(),
  freeMinutesLeft: z.number().int(),
  /**
   * 4.6, v29: the `PODKLADY ✓ n ⚠ m` line, counted across the appointments that
   * will happen - cancelled ones do not count - with `who` already assembled,
   * so 5.12 never has to walk the day's appointments to build the list.
   */
  paperwork: z
    .object({
      ready: z.number().int(),
      missing: z.number().int(),
      who: z
        .array(
          z.object({
            appointmentId: z.string(),
            patientId: z.string(),
            calendarId: z.string(),
            activityName: z.string(),
            startUtc: isoUtc,
            missing: z.array(z.string()).nullish().transform((v) => v ?? []),
    missingConsents: z.array(z.string()).nullish(),
          }),
        )
        .nullish()
        .transform((v) => v ?? []),
    })
    .nullish()
    .transform((v) => v ?? null),
  nextAppointment: z
    .object({
      appointmentId: z.string(),
      calendarId: z.string(),
      calendarName: z.string(),
      activityName: z.string(),
      startUtc: isoUtc,
    })
    .nullish()
    .transform((v) => v ?? null),
  /**
   * Calendars shut today only because their worker is recorded out. Their
   * hours are already left out of `workingMinutes`; this says who and where.
   */
  absent: z
    .array(
      z.object({
        calendarId: z.string(),
        calendarName: z.string(),
        workerUserId: z.string(),
        workerDisplayName: z.string().nullish().transform((v) => v ?? null),
      }),
    )
    .nullish()
    .transform((v) => v ?? []),
});
export type DaySummary = z.infer<typeof daySummarySchema>;

/* ── 4.5 Time blocks ── */

export const timeBlockSchema = z.object({
  id: z.string(),
  startUtc: isoUtc,
  endUtc: isoUtc,
  reason: z.string().nullish().transform((v) => v ?? ''),
  /* Etapa 2, C4: a club block carries the club it is for and its colour; a manual one is plain. */
  kind: z.enum(['manual', 'club']).nullable().optional().catch(undefined),
  clubBlockId: z.string().nullable().optional(),
  clubId: z.string().nullable().optional(),
  clubName: z.string().nullable().optional(),
  colorHex: z.string().nullable().optional(),
  /*
   * Stage 2, R13 (contract stage2-contract.md): a club block says which order holds the time and how far its players have got.
   * All optional - an older server sends none of it and the block is drawn as before. Nothing is ever deleted by the flags:
   * `holdExpired` only REPORTS that an empty stretch is past its hold.
   */
  clubOrderId: z.string().nullable().optional(),
  orderCode: z.string().nullable().optional(),
  orderStatus: z.string().nullable().optional(),
  activityIds: z.array(z.string()).nullable().optional(),
  seats: z.number().int().nullable().optional(),
  registered: z.number().int().nullable().optional(),
  playersMissing: z.boolean().nullable().optional(),
  windowEmpty: z.boolean().nullable().optional(),
  holdUntilUtc: z.string().nullable().optional(),
  holdExpired: z.boolean().nullable().optional(),
  /*
   * Stage 8, R22 - never sent by a server. The board makes these two itself: `pendingHold` marks a stand-in for time an order gives a club
   * but that is no block yet (requested = the club asked for the day, offered = the desk offered it); `holdDerived` marks hold fields
   * that were completed from the club-order list because an older server sent none (so the release button is not offered on them).
   */
  pendingHold: z.enum(['requested', 'offered']).optional(),
  holdDerived: z.boolean().optional(),
});
export type TimeBlock = z.infer<typeof timeBlockSchema>;
export const timeBlockListSchema = z.array(timeBlockSchema);

export { dateOnly as dateOnlySchema, isoUtc as isoUtcSchema };

/* ── 4.2 Working hours, periods and exceptions ── */

export const schedulePeriodSchema = z.object({
  id: z.string(),
  name: z.string(),
  validFrom: dateOnly,
  validTo: dateOnly.nullish().transform((v) => v ?? null),
});
export type SchedulePeriod = z.infer<typeof schedulePeriodSchema>;
export const schedulePeriodListSchema = z.array(schedulePeriodSchema);

export const schedulePeriodInputSchema = z.object({
  name: z.string().trim().min(1),
  validFrom: dateOnly,
  validTo: dateOnly.nullable(),
});
export type SchedulePeriodInput = z.infer<typeof schedulePeriodInputSchema>;

/**
 * Who a change of validity would strand - 4.2, v14.
 *
 * The row carries no patient: a name has no business on the working-hours
 * screen, so the API does not send one. Whoever needs to know who opens the
 * appointment where they have the right to.
 *
 * The `token` is the acknowledgement. It ages: if someone books into the
 * window between looking and saving, the save is refused and the list has to be
 * fetched again. That is the mechanism working, not a fault.
 */
export const impactedAppointmentSchema = z.object({
  appointmentId: z.string(),
  startUtc: isoUtc,
  durationMinutes: z.number().int().positive(),
});
export type ImpactedAppointment = z.infer<typeof impactedAppointmentSchema>;

export const impactReportSchema = z.object({
  periodId: z.string(),
  validFrom: dateOnly,
  validTo: dateOnly.nullish().transform((v) => v ?? null),
  appointments: z.array(impactedAppointmentSchema).nullish().transform((v) => v ?? []),
  token: z.string().nullish().transform((v) => v ?? null),
});
export type ImpactReport = z.infer<typeof impactReportSchema>;

/**
 * How the calendar turns out on a given day - 4.2 `…/preview`, after the
 * period, the cycle, an exception and a holiday have all been applied.
 *
 * This is the only source of "which dates does this row fall on". The lane used
 * to compute that locally in `utils/weekCycle.ts`; that file is gone, because a
 * second computation of the same thing is exactly what 6.1 forbids - it agreed
 * with the server right up until one of the two changed.
 */
export const previewDaySchema = z.object({
  date: dateOnly,
  isOpen: z.boolean(),
  closedBecause: z.string().nullish().transform((v) => v ?? null),
  startTime: z.string().nullish().transform((v) => v ?? null),
  endTime: z.string().nullish().transform((v) => v ?? null),
  breakStart: z.string().nullish().transform((v) => v ?? null),
  breakEnd: z.string().nullish().transform((v) => v ?? null),
  workerUserId: z.string().nullish().transform((v) => v ?? null),
  workerDisplayName: z.string().nullish().transform((v) => v ?? null),
  isChangedByOverride: z.boolean(),
  offeredActivityIds: z.array(z.string()).nullish().transform((v) => v ?? []),
  /**
   * Stage 2, R17: the day's lunch is a one-day exception of the weekly one (`breakStart` / `breakEnd` are already the EFFECTIVE lunch).
   * `null` / absent = the weekly lunch stands (an older server never sends it).
   */
  lunchException: z
    .object({
      kind: z.enum(['moved', 'removed']),
      originalStart: z.string().nullish().transform((v) => v ?? null),
      originalEnd: z.string().nullish().transform((v) => v ?? null),
    })
    .nullish(),
});
export type PreviewDay = z.infer<typeof previewDaySchema>;
export const previewListSchema = z.array(previewDaySchema);

/**
 * The dates a week cycle falls on - 4.2 `…/periods/{pid}/cycle`.
 *
 * A different question from `preview`: this one is the raw cycle, with no
 * exception, holiday or other row applied. It answers "when does this cycle
 * land", which is what belongs under the cycle picker, and it answers it for a
 * candidate the owner has not saved yet.
 *
 * Week 0 is the week `validFrom` falls in, counted from its Monday - so "even"
 * and "odd" here are even and odd **from the start of the period**, never
 * calendar weeks of the year.
 */
export const cycleDatesSchema = z.array(dateOnly);

const timeOfDay = z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, { message: 'expected HH:mm' });

export const workingHourSchema = z.object({
  id: z.string(),
  schedulePeriodId: z.string().nullish().transform((v) => v ?? null),
  /** 0 = Sunday, as .NET DayOfWeek serialises it. */
  dayOfWeek: z.number().int().min(0).max(6),
  startTime: timeOfDay,
  endTime: timeOfDay,
  breakStart: timeOfDay.nullish().transform((v) => v ?? null),
  breakEnd: timeOfDay.nullish().transform((v) => v ?? null),
  repeatEveryNWeeks: z.number().int().positive(),
  weekOffset: z.number().int().min(0),
  workerUserId: z.string().nullish().transform((v) => v ?? null),
  /** The name to show; the identifier alone is of no use on screen. */
  workerDisplayName: z.string().nullish().transform((v) => v ?? null),
  /**
   * The contract lists this, the API does not send it - a row existing is what
   * makes the day a working day, and removing the day removes the row. Treated
   * as true when absent rather than rejecting the whole answer, which is what
   * silently emptied this screen.
   */
  isActive: z.boolean().nullish().transform((v) => v ?? true),
});
export type WorkingHour = z.infer<typeof workingHourSchema>;
export const workingHourListSchema = z.array(workingHourSchema);

/** What the client may set. The period and the worker name belong to the server. */
export const workingHourInputSchema = workingHourSchema.omit({
  id: true,
  schedulePeriodId: true,
  workerDisplayName: true,
});
export type WorkingHourInput = z.infer<typeof workingHourInputSchema>;

export const scheduleExceptionSchema = z.object({
  id: z.string(),
  date: dateOnly,
  isClosed: z.boolean(),
  startTime: timeOfDay.nullish().transform((v) => v ?? null),
  endTime: timeOfDay.nullish().transform((v) => v ?? null),
  workerUserId: z.string().nullish().transform((v) => v ?? null),
  reason: z.string().nullish().transform((v) => v ?? ''),
  /**
   * v38: worked as usual at the desk, not offered online. Always true when
   * `isClosed` is - closed for everybody includes the web.
   */
  isClosedToPublic: z.boolean().nullish().transform((v) => v ?? false),
});
export type ScheduleException = z.infer<typeof scheduleExceptionSchema>;
export const scheduleExceptionListSchema = z.array(scheduleExceptionSchema);

/* Optional on the way out: the server defaults it to false (4.2, v38). */
export const scheduleExceptionInputSchema = scheduleExceptionSchema
  .omit({ id: true })
  .partial({ isClosedToPublic: true });
export type ScheduleExceptionInput = z.infer<typeof scheduleExceptionInputSchema>;

/* ── 4.2 Day-activity grid (screen 5.7) ── */

/**
 * Which activity is done on which day of a period. It hangs off the period, not
 * off a working-hour row: one day can have several rows (an even-week and an
 * odd-week Monday), and the activities would have to be duplicated in each.
 */
export const dayActivityRowSchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  activityIds: z.array(z.string()).nullish().transform((v) => v ?? []),
  /**
   * The same activities with the window each one is offered in (`from`/`to`,
   * null = the whole working day). The API sends it next to `activityIds` and,
   * when a save carries it, it wins over the ids - so a copy of a day keeps the
   * windows instead of quietly widening them to the whole day.
   */
  activities: z.preprocess(
    (value) => value ?? undefined,
    z
      .array(
        z.object({
          activityId: z.string(),
          from: z.string().nullish().transform((v) => v ?? null),
          to: z.string().nullish().transform((v) => v ?? null),
        }),
      )
      .optional(),
  ),
});
export type DayActivityRow = z.infer<typeof dayActivityRowSchema>;

/**
 * Same shape on read and on write, per the warnings rule in 3.1: a warning
 * describes the state of the grid, not the course of an action, and that state
 * is the same whether it was just written or only read. So the owner sees
 * `working_day_without_activity` when the screen opens, not only after a save.
 */
const dayActivityRowsSchema = z.array(dayActivityRowSchema);

/**
 * The read answers with a bare array of rows; the documented `{ rows, warnings }`
 * object is accepted too, because the contract carried both shapes at once and
 * either may turn up. Rejecting the array is what silently emptied screen 5.7.
 */
export const dayActivityGridSchema = z
  .union([
    dayActivityRowsSchema,
    z.object({
      rows: dayActivityRowsSchema.nullish().transform((v) => v ?? []),
      days: dayActivityRowsSchema.nullish().transform((v) => v ?? []),
      warnings: z.array(activityWarningSchema).nullish().transform((v) => v ?? []),
    }),
  ])
  .transform((value) =>
    Array.isArray(value)
      ? { rows: value, warnings: [] as ActivityWarning[] }
      : { rows: value.rows.length > 0 ? value.rows : value.days, warnings: value.warnings },
  );
export type DayActivityGrid = { rows: DayActivityRow[]; warnings: ActivityWarning[] };
