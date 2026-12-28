/*
 * "Změnit rezervaci" in the calendar: which free places are drawn where. Pure rules, no DOM.
 *
 * The places come from the server (`appointmentsApi.places`) - per calendar, the booking's own time counted as free - and
 * nothing here decides whether a time is free (6.1). This only turns them into the board's days and minutes, leaves out the
 * place where nothing would change, and finds a neighbour for the "earlier / later" arrows.
 */
import type { Appointment, AppointmentPlaces } from '../../../../api/bookingContracts';
import { spanOnDay } from '../../../../components/booking/grid/timeRange';
import { pragueDateKey, type DateOnly } from '../../../../utils/time';

export interface FreePlace {
  /** Calendar and start: one place. */
  key: string;
  calendarId: string;
  startUtc: string;
  endUtc: string;
  day: DateOnly;
  /** Wall-clock minutes. */
  start: number;
  end: number;
  /** The time the booking has now, free for the new činnost. */
  original: boolean;
  /** Where the next free start of the same calendar cuts this one off on the board (its own end when none does). */
  until: number;
}

const at = (iso: string): number => new Date(iso).getTime();

export function freePlaces(answer: readonly AppointmentPlaces[], booking: Pick<Appointment, 'calendarId' | 'activityId' | 'startUtc'>, activityId: string): FreePlace[] {
  const out: FreePlace[] = [];
  for (const { calendarId, slots } of answer) {
    slots.forEach((slot, i) => {
      const original = at(slot.startUtc) === at(booking.startUtc);
      if (original && activityId === booking.activityId && calendarId === booking.calendarId) return;
      const day = pragueDateKey(slot.startUtc);
      const { start, end } = spanOnDay(slot.startUtc, slot.endUtc, day);
      const next = slots[i + 1];
      const nextStart = next && pragueDateKey(next.startUtc) === day ? spanOnDay(next.startUtc, next.endUtc, day).start : end;
      out.push({ key: `${calendarId}|${slot.startUtc}`, calendarId, startUtc: slot.startUtc, endUtc: slot.endUtc, day, start, end, original, until: Math.min(end, nextStart) });
    });
  }
  return out.sort((a, b) => at(a.startUtc) - at(b.startUtc));
}

/** The free place before (-1) or after (+1) the chosen one, in the same calendar and on the days read; `null` at the edge. */
export function neighbour(places: readonly FreePlace[], chosen: FreePlace, direction: -1 | 1): FreePlace | null {
  const own = places.filter((p) => p.calendarId === chosen.calendarId);
  const i = own.findIndex((p) => p.key === chosen.key);
  return i < 0 ? null : (own[i + direction] ?? null);
}

export const placesOn = (places: readonly FreePlace[], day: DateOnly): FreePlace[] => places.filter((p) => p.day === day);

/** `1 volný čas`, `3 volné časy`, `7 volných časů`. */
export function freeCount(count: number): string {
  if (count === 0) return 'bez volna';
  if (count === 1) return '1 volný čas';
  return count < 5 ? `${count} volné časy` : `${count} volných časů`;
}
