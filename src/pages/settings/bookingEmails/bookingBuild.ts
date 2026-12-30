/*
 * From the designs to what the server stores and sends: the subject, the whole e-mail with every client detail left as
 * `{{key}}`, and the design itself. The pictures drawn in the browser are uploaded and replaced by their addresses.
 */
import type { BookingEmailDraft } from '../../../api/emailTemplates';
import { serializeKind } from '../validity/designer/designModel';
import type { ClinicField } from '../validity/clinicGaps';
import type { ClinicInfo } from '../validity/designer/clinicInfo';
import { neededDetails, withNeeds } from '../validity/designer/neededDetails';
import { drawSettled, replaceDataUrls } from '../validity/designer/emailBuild';
import type { BuildImages } from '../validity/designer/emailBuild';
import { kindsIn, savedSubject } from './bookingDesign';
import type { BookingDesign, BookingDoc } from './bookingDesign';
import { BOOKING_CODE } from './bookingKinds';
import type { BookingKind } from './bookingKinds';
import { renderBooking } from './bookingRender';

export interface BookingBuildContext {
  clinic: ClinicInfo;
  origin: string;
  images: BuildImages;
  /** Uploads a data URL and returns its https address (`validityApi.uploadAsset`). */
  upload: (dataUrl: string) => Promise<string>;
}

/** The clinic details this e-mail shows. */
export const neededByBooking = (kind: BookingKind, design: BookingDesign): ClinicField[] =>
  neededDetails((clinic, images) => renderBooking({ kind, design, mode: 'template', data: {}, clinic, origin: '', images }), savedSubject(kind, design));

export async function buildBooking(kind: BookingKind, design: BookingDesign, { clinic, origin, images, upload }: BookingBuildContext): Promise<BookingEmailDraft> {
  const result = await drawSettled(() => renderBooking({ kind, design, mode: 'template', data: {}, clinic, origin, images }), images);
  const [html, designJson] = await replaceDataUrls([result.html, serializeKind(design)], upload);
  return { code: BOOKING_CODE[kind], subject: savedSubject(kind, design), html: withNeeds(html ?? '', neededByBooking(kind, design)), designJson: designJson ?? '' };
}

export async function buildAllBooking(doc: BookingDoc, ctx: BookingBuildContext): Promise<BookingEmailDraft[]> {
  const out: BookingEmailDraft[] = [];
  for (const kind of kindsIn(doc)) out.push(await buildBooking(kind, doc[kind], ctx));
  return out;
}
