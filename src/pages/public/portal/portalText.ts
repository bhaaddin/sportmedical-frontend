/* The portal's small texts, so every tab says a day, a price or a status the same way. */

import type { PortalAppointment } from '../../../api/patientPortal';
import type { CalendarEvent } from '../../../components/calendar/calendarLinks';
import { shownPrice } from '../../../components/booking/grid/appointmentPrice';

const DAY_MS = 24 * 3600 * 1000;
const PRAGUE = 'Europe/Prague';

/** What is still open for an appointment; "Completed" and the rest are said in the list of visits. */
export const STATUS_LABELS: Record<string, string> = {
  Scheduled: 'Naplánováno',
  Confirmed: 'Potvrzeno',
  CheckedIn: 'Přišli jste',
  Completed: 'Hotovo',
};

/**
 * "Cena: 1 600 Kč" - what the patient pays (Etapa 12, "ceny všude"). The agreed
 * price is shown as the plain amount: the patient sees their price, never the
 * list it was adjusted from. Without a figure the public site's own words.
 * A visit the club is invoiced for costs the patient nothing, so no amount is shown.
 */
export function patientPriceLine(appointment: PortalAppointment): string {
  if (appointment.clubPays === true) return 'Hradí klub';
  const price = shownPrice(appointment);
  return price.amountCzk === null ? 'Cena na dotaz' : `Cena: ${price.text}`;
}

/** The club whose order the place is in; empty for an ordinary booking. */
export const clubNameOf = (appointment: PortalAppointment): string => (appointment.clubName ?? '').trim();

/** The appointment as a calendar event (one builder for every page: components/calendar). */
export function portalEvent(appointment: PortalAppointment, address = ''): CalendarEvent {
  return {
    startUtc: appointment.startUtc,
    endUtc: appointment.endUtc,
    title: `SportMedical — ${appointment.activityName || 'Termín'}`,
    location: address.trim() === '' ? null : address.trim(),
    uid: `${appointment.id}@sportmedical-portal`,
  };
}

const deadlineAhead = (appointment: PortalAppointment): boolean =>
  appointment.cancelUntilUtc != null && new Date(appointment.cancelUntilUtc).getTime() > Date.now();

export const canStillCancel = deadlineAhead;
export const canStillMove = (appointment: PortalAppointment): boolean => appointment.canMove === true && deadlineAhead(appointment);

/** "8. ledna v 09:00": inside a sentence, where the day of the week would have to be inflected. */
export function dateAndTime(utc: string): string {
  const when = new Date(utc);
  return `${when.toLocaleDateString('cs-CZ', { day: 'numeric', month: 'long', timeZone: PRAGUE })} v ${when.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit', timeZone: PRAGUE })}`;
}

/** yyyy-MM-dd of an instant in the clinic's time. */
export const pragueDay = (utc: string | number | Date): string =>
  new Date(utc).toLocaleDateString('sv-SE', { timeZone: PRAGUE });

/** Whole days between two yyyy-MM-dd. */
const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** "dnes" / "zítra" / "za 3 dny", counted in calendar days; null when it is past. */
export function daysAway(utc: string): string | null {
  const days = daysBetween(pragueDay(Date.now()), pragueDay(utc));
  if (days < 0) return null;
  if (days === 0) return 'dnes';
  if (days === 1) return 'zítra';
  return days <= 4 ? `za ${days} dny` : `za ${days} dní`;
}

/** "30 minut" from the appointment's own start and end, or null. */
export function lengthText(appointment: PortalAppointment): string | null {
  const minutes = Math.round((new Date(appointment.endUtc).getTime() - new Date(appointment.startUtc).getTime()) / 60000);
  return Number.isFinite(minutes) && minutes > 0 ? `${minutes} minut` : null;
}

/** A yyyy-MM-dd as "23. června 2027". */
export const longDay = (iso: string): string =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'long', year: 'numeric', timeZone: PRAGUE });

/** An instant as "8. 1. 2027". */
export const shortDay = (utc: string): string => new Date(utc).toLocaleDateString('cs-CZ', { timeZone: PRAGUE });

/** "12 let", "1 rok", "3 roky". */
export const ageText = (age: number): string => `${age} ${age === 1 ? 'rok' : age >= 2 && age <= 4 ? 'roky' : 'let'}`;

/** How much of the validity is used up (0-100), and how the clinic would call its state. */
export function validityStanding(lastExamDate: string, validUntil: string, daysLeft: number): {
  usedPercent: number; label: 'Platí' | 'Brzy skončí' | 'Skončila'; tone: 'ok' | 'soon' | 'over';
} {
  const whole = Math.max(1, daysBetween(lastExamDate, validUntil));
  const usedPercent = Math.min(100, Math.max(0, Math.round(((whole - daysLeft) / whole) * 100)));
  if (daysLeft < 0) return { usedPercent: 100, label: 'Skončila', tone: 'over' };
  return daysLeft <= 60
    ? { usedPercent, label: 'Brzy skončí', tone: 'soon' }
    : { usedPercent, label: 'Platí', tone: 'ok' };
}
