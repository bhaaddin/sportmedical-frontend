/* The four e-mails about an appointment: their names and codes. Kept apart from the designs so a list can name them without loading the designer. */
export type BookingKind = 'created' | 'moved' | 'remind' | 'cancelled';
export const BOOKING_KINDS: readonly BookingKind[] = ['created', 'moved', 'remind', 'cancelled'];
/** The message of the server each e-mail is the look of. */
export const BOOKING_CODE: Record<BookingKind, string> = {
  created: 'booking-confirmation', moved: 'booking-rescheduled', remind: 'booking-reminder', cancelled: 'booking-cancelled',
};
export const bookingKindOf = (code: string | null | undefined): BookingKind | undefined => BOOKING_KINDS.find((k) => BOOKING_CODE[k] === code);
export const BOOKING_TAB: Record<BookingKind, string> = { created: 'Potvrzení', moved: 'Změna rezervace', remind: 'Připomínka', cancelled: 'Zrušení' };
export const BOOKING_ABOUT: Record<BookingKind, string> = {
  created: 'Potvrzení nové rezervace',
  moved: 'Změna termínu nebo činnosti',
  remind: 'Připomínka před termínem',
  cancelled: 'Zrušení rezervace',
};
/** The name of the e-mail in the list of all messages. */
export const BOOKING_TITLE: Record<BookingKind, string> = { created: 'Potvrzení rezervace', moved: 'Změna rezervace', remind: 'Připomínka termínu', cancelled: 'Zrušení termínu' };
export const BOOKING_WHEN: Record<BookingKind, string> = {
  created: 'Odejde hned po objednání, ať objednala recepce nebo pacient přes web',
  moved: 'Odejde, když recepce změní termín nebo činnost',
  remind: 'Odejde před termínem podle nastavení v části Kalendář a připomínky',
  cancelled: 'Odejde, když termín zruší recepce',
};

export const BOOKING_EMAILS_PATH = '/nastaveni/emaily-rezervace';
/** The settings page with this e-mail open. */
export const bookingEmailLink = (kind: BookingKind): string => `${BOOKING_EMAILS_PATH}?email=${BOOKING_CODE[kind]}`;
