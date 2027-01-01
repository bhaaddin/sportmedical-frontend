/*
 * The designer of the e-mails about an appointment and of those to a club: the same screen as the validity reminders (EmailDesigner), with a form of
 * its own for each e-mail. A lazy chunk: the page loads it with a dynamic import.
 */
import { useMemo } from 'react';
import { emailTemplatesApi } from '../../../api/emailTemplates';
import type { PublicClinic } from '../../../api/clinicSettings';
import { validityApi } from '../../../api/validity';
import type { ClinicExtra } from '../validity/designer/clinicInfo';
import type { AnyDoc, ButtonSlot, EmailSet } from '../validity/designer/emailSet';
import { EmailDesigner } from '../validity/designer/EmailDesigner';
import {
  BOOKING_FIELD_LABEL, BOOKING_ICON_LABEL, BOOKING_LAYOUTS, BOOKING_MOTIFS, BOOKING_PICTURES, BOOKING_PLACEHOLDERS, PREVIEW_CASES, SUBJECT_SLOTS,
  bookingSample, caseOfField, caseOfSection, freshBooking, lockedSections,
} from './bookingDesign';
import type { BookingDoc } from './bookingDesign';
import { buildBooking, neededByBooking } from './bookingBuild';
import { BOOKING_ABOUT, BOOKING_TAB, isClubKind, isPortalKind } from './bookingKinds';
import type { BookingKind } from './bookingKinds';
import { CLUB_PICTURES, CLUB_PLACEHOLDERS } from './clubDesign';
import { PORTAL_PICTURES, PORTAL_PLACEHOLDERS } from './portalDesign';
import { renderBooking } from './bookingRender';

/** The panel that sets the main button of each e-mail; the reminder has none. */
const MAIN_BUTTON: Record<BookingKind, { panel: string; title: string } | null> = {
  created: { panel: 'intro', title: 'Tlačítko do kalendáře' },
  moved: { panel: 'intro', title: 'Tlačítko do kalendáře' },
  remind: null,
  cancelled: { panel: 'again', title: 'Tlačítko pro nový termín' },
  paperwork: { panel: 'intro', title: 'Tlačítko pro doplnění podkladů' },
  clubInvite: { panel: 'intro', title: 'Tlačítko na objednávku' },
  clubBooked: null,
  clubMoved: null,
  clubCancelled: null,
  portalAccess: { panel: 'intro', title: 'Tlačítko pro nastavení hesla' },
  portalPassword: { panel: 'intro', title: 'Tlačítko pro nové heslo' },
  portalEmail: null,
};

function buttonsOf(section: string, kind: BookingKind): ButtonSlot[] {
  const main = MAIN_BUTTON[kind];
  if (main !== null && section === main.panel) return [{ section: 'button', title: main.title, textKey: 'text', optional: !lockedSections(kind).includes('button') }];
  if (section === 'manage') return [{ section, title: 'Tlačítko „Změnit nebo zrušit“', textKey: 'btn' }];
  if (section === 'finish') return [{ section, title: 'Tlačítko registrace', textKey: 'btn' }];
  if (section === 'players') return [{ section, title: 'Tlačítko pro hráče', textKey: 'btn' }];
  if (section === 'footer') return [{ section, title: 'Tlačítko „Navigovat“', textKey: 'nav' }];
  return [];
}

function bookingSet(kinds: readonly BookingKind[], arrivalMinutes: number, docNow: () => BookingDoc): EmailSet {
  const club = kinds.every(isClubKind);
  const own = club ? [CLUB_PICTURES, CLUB_PLACEHOLDERS] as const : kinds.every(isPortalKind) ? [PORTAL_PICTURES, PORTAL_PLACEHOLDERS] as const : [BOOKING_PICTURES, BOOKING_PLACEHOLDERS] as const;
  return {
    kinds, tab: BOOKING_TAB, about: BOOKING_ABOUT,
    motifs: (kind) => BOOKING_MOTIFS[kind as BookingKind],
    layouts: BOOKING_LAYOUTS, photos: own[0], placeholders: own[1], fieldLabel: BOOKING_FIELD_LABEL, iconLabel: BOOKING_ICON_LABEL,
    buttons: (section, kind) => buttonsOf(section, kind as BookingKind),
    ownerOf: (section, kind) => (section === 'button' ? (MAIN_BUTTON[kind as BookingKind]?.panel ?? section) : section),
    locked: (section, kind) => lockedSections(kind as BookingKind).includes(section),
    ...(club ? { patient: false } : {}),
    logoPerKind: true,
    cases: (kind) => PREVIEW_CASES[kind as BookingKind],
    caseLabel: 'Situace v náhledu',
    defaultCase: (kind) => PREVIEW_CASES[kind as BookingKind][0]![0],
    caseOf: (section, kind) => caseOfSection(section, kind as BookingKind),
    caseOfField: (section, field, kind) => caseOfField(section, field, kind as BookingKind),
    subjects: (kind) => (kind === 'moved' ? SUBJECT_SLOTS : undefined),
    fresh: (kind, logo) => freshBooking(kind as BookingKind, logo),
    draw: (kind, design, { gender, which, info, images, dark, outline }) => renderBooking({
      kind: kind as BookingKind, design, mode: 'preview', data: bookingSample(kind as BookingKind, gender, which, arrivalMinutes, info), clinic: info,
      origin: window.location.origin, images, dark, outline,
    }),
    needs: (kind, design) => neededByBooking(kind as BookingKind, design),
    testSend: async (kind, { info, images, which }) => {
      const k = kind as BookingKind;
      const ready = await buildBooking(k, docNow()[k], { clinic: info, origin: window.location.origin, images, upload: validityApi.uploadAsset });
      return emailTemplatesApi.testSendDesign(ready, k === 'moved' && which <= 2 ? which : 0);
    },
  };
}

export interface BookingDesignerProps {
  kinds: readonly BookingKind[];
  doc: BookingDoc;
  onDoc: (doc: BookingDoc) => void;
  initialKind?: BookingKind;
  clinic: PublicClinic | undefined;
  extra?: ClinicExtra;
  arrivalMinutes: number;
  errors: Record<string, string>;
  onToast: (text: string) => void;
}

export default function BookingDesigner({ kinds, doc, onDoc, initialKind, clinic, extra, arrivalMinutes, errors, onToast }: BookingDesignerProps) {
  const set = useMemo(() => bookingSet(kinds, arrivalMinutes, () => doc), [kinds, arrivalMinutes, doc]);
  return <EmailDesigner set={set} doc={doc} onDoc={(next: AnyDoc) => onDoc(next as BookingDoc)} initialKind={initialKind} clinic={clinic} extra={extra} errors={errors} onToast={onToast} />;
}
