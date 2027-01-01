/*
 * The designed e-mails to a club and the one that asks its players for their papers, saved without anybody opening Nastavení: until an
 * e-mail has a saved design the server sends its old plain wording, and nobody must ever get that. Only the e-mails that have none are drawn, with the look the designer
 * starts from. What the clinic has saved stays, but for one case: a design from before the club agreed to its terms is drawn again with
 * its own look and words, because without the button the club could not agree. A heavy chunk, loaded by clubEmailsReady.ts.
 */
import { PUBLIC_CLINIC_KEYS as K, readSettings } from '../../../api/clinicSettings';
import { emailTemplatesApi } from '../../../api/emailTemplates';
import type { BookingEmailDesigns } from '../../../api/emailTemplates';
import { validityApi } from '../../../api/validity';
import { PUBLIC_SITE_URL_KEY, normalizeBase } from '../../../components/clubs/orders/absoluteLink';
import { missingOf } from '../validity/clinicGaps';
import { createBrowserImages } from '../validity/designer/browserImages';
import { CLINIC_EXTRA_KEYS, clinicExtraOf, clinicInfoOf } from '../validity/designer/clinicInfo';
import { ensureMap } from '../validity/designer/realMap';
import { buildAllBooking, neededByBooking } from './bookingBuild';
import { bookingDocOf } from './bookingDesign';
import { BOOKING_CODE, CLUB_KINDS } from './bookingKinds';
import { isOutdatedClubDesign } from './clubDesign';

const KINDS = [...CLUB_KINDS, 'paperwork' as const];
const toDraw = ({ items }: BookingEmailDesigns) => KINDS.filter((kind) => items.some((i) => i.code === BOOKING_CODE[kind] && ((i.html ?? '') === '' || isOutdatedClubDesign(kind, i.designJson))));

/**
 * `onlyComplete`: leave everything as it is while a clinic detail the e-mails show is empty. A designed e-mail with a gap is
 * held back by the server, so switching to it unasked would stop the confirmations.
 * True once every one of them has a design.
 */
export async function designClubEmails(onlyComplete: boolean): Promise<boolean> {
  const before = await emailTemplatesApi.designs();
  const kinds = toDraw(before);
  if (kinds.length === 0) return true;
  // The stored settings, not the public card, which the browser may hold from before a change.
  const stored = await readSettings([K.name, K.email, K.phone, K.address, K.openingHours, ...Object.values(CLINIC_EXTRA_KEYS), PUBLIC_SITE_URL_KEY]);
  const card = { name: stored[K.name] ?? '', email: stored[K.email] ?? '', phone: stored[K.phone] ?? '', address: stored[K.address] ?? '', bookingEnabled: true, openingHours: stored[K.openingHours] ?? '' };
  const extra = clinicExtraOf(stored);
  const doc = bookingDocOf(before.items, kinds);
  if (onlyComplete && kinds.some((kind) => missingOf(neededByBooking(kind, doc[kind]), card, extra).length > 0)) return false;
  await ensureMap(card.address);
  // The pictures are served by the public site: nobody chose to save here, so the address this app happens to run on must not get in.
  const origin = normalizeBase(stored[PUBLIC_SITE_URL_KEY]) || window.location.origin;
  const built = await buildAllBooking(doc, { clinic: clinicInfoOf(card, extra), origin, images: createBrowserImages(() => undefined), upload: validityApi.uploadAsset });
  // Drawing takes a while: what somebody saved meanwhile stays.
  const still = toDraw(await emailTemplatesApi.designs()).map((kind) => BOOKING_CODE[kind]);
  const items = built.filter((b) => still.includes(b.code));
  if (items.length > 0) await emailTemplatesApi.saveDesigns(items);
  return true;
}
