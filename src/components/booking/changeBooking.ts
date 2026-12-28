/*
 * The hand-over "change this booking in the calendar": the router state the calendar (`BoardSurface`) reads once per history
 * entry. Used by every place that shows a booking away from the calendar.
 */
import { pragueDateKey } from '../../utils/time';

export const CHANGE_BOOKING_PATH = '/planovani';

export const changeBookingState = (booking: { id: string; calendarId: string; startUtc: string }) => ({
  date: pragueDateKey(booking.startUtc),
  changeAppointment: { id: booking.id, calendarId: booking.calendarId, startUtc: booking.startUtc },
});
