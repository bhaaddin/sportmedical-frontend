/*
 * The designed e-mails of the booking: four to a patient about an appointment, four to a club about its order. Their names and
 * codes only, kept apart from the designs so a list can name them without loading the designer.
 */
type PatientKind = 'created' | 'moved' | 'remind' | 'cancelled';
export type ClubKind = 'clubInvite' | 'clubBooked' | 'clubMoved' | 'clubCancelled';
export type BookingKind = PatientKind | ClubKind;
/** The message of the server each e-mail is the look of, its name in the lists, its tab, what it is about and when it goes. */
const ABOUT: Record<BookingKind, readonly [code: string, title: string, tab: string, about: string, when: string]> = {
  created: ['booking-confirmation', 'Potvrzení rezervace', 'Potvrzení', 'Potvrzení nové rezervace', 'Odejde hned po objednání, ať objednala recepce nebo pacient přes web'],
  moved: ['booking-rescheduled', 'Změna rezervace', 'Změna rezervace', 'Změna termínu nebo činnosti', 'Odejde, když recepce změní termín nebo činnost'],
  remind: ['booking-reminder', 'Připomínka termínu', 'Připomínka', 'Připomínka před termínem', 'Odejde před termínem podle nastavení v části Kalendář a připomínky'],
  cancelled: ['booking-cancelled', 'Zrušení termínu', 'Zrušení', 'Zrušení rezervace', 'Odejde, když termín zruší recepce'],
  clubInvite: ['club-order-invitation', 'Odkaz na objednávku', 'Odkaz na objednávku', 'Klub dostane odkaz na objednávkový formulář', 'Posíláte ho sami tlačítkem „Odeslat klubu e-mailem“'],
  clubBooked: ['club-block-booked', 'Potvrzení s odkazem pro hráče', 'Potvrzení', 'Potvrzená objednávka a odkaz pro hráče', 'Odejde, když objednávku klubu potvrdíte'],
  clubMoved: ['club-block-moved', 'Změna termínů', 'Změna termínů', 'Změna dnů nebo hodin klubu', 'Odejde, když klubu změníte dny nebo hodiny'],
  clubCancelled: ['club-block-cancelled', 'Zrušení objednávky', 'Zrušení', 'Zrušená objednávka klubu', 'Odejde, když objednávku klubu zrušíte'],
};
export const BOOKING_KINDS: readonly BookingKind[] = ['created', 'moved', 'remind', 'cancelled'];
export const CLUB_KINDS: readonly BookingKind[] = ['clubInvite', 'clubBooked', 'clubMoved', 'clubCancelled'];
export const ALL_KINDS: readonly BookingKind[] = [...BOOKING_KINDS, ...CLUB_KINDS];
export const isClubKind = (kind: BookingKind): kind is ClubKind => CLUB_KINDS.includes(kind);

const pick = (at: 0 | 1 | 2 | 3 | 4): Record<BookingKind, string> => Object.fromEntries(ALL_KINDS.map((k) => [k, ABOUT[k][at]])) as Record<BookingKind, string>;
export const BOOKING_CODE = pick(0);
export const BOOKING_TITLE = pick(1);
export const BOOKING_TAB = pick(2);
export const BOOKING_ABOUT = pick(3);
export const BOOKING_WHEN = pick(4);
export const bookingKindOf = (code: string | null | undefined): BookingKind | undefined => ALL_KINDS.find((k) => BOOKING_CODE[k] === code);

export const BOOKING_EMAILS_PATH = '/nastaveni/emaily-rezervace';
export const CLUB_EMAILS_PATH = '/nastaveni/emaily-kluby';
/** The settings page with this e-mail open. */
export const bookingEmailLink = (kind: BookingKind): string => `${isClubKind(kind) ? CLUB_EMAILS_PATH : BOOKING_EMAILS_PATH}?email=${BOOKING_CODE[kind]}`;
