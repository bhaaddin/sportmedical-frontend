/*
 * From the four designs to what the server stores and sends: the subject, the whole e-mail with every client detail left as
 * `{{key}}`, and the design itself. The pictures drawn in the browser are uploaded and replaced by their addresses.
 */
import type { BookingEmailDraft } from '../../../api/emailTemplates';
import { serializeKind } from '../validity/designer/designModel';
import type { ClinicInfo } from '../validity/designer/clinicInfo';
import { drawSettled, replaceDataUrls } from '../validity/designer/emailBuild';
import type { BuildImages } from '../validity/designer/emailBuild';
import { savedSubject } from './bookingDesign';
import type { BookingDesign, BookingDoc } from './bookingDesign';
import { BOOKING_CODE, BOOKING_KINDS } from './bookingKinds';
import type { BookingKind } from './bookingKinds';
import { renderBooking } from './bookingRender';

export interface BookingBuildContext {
  clinic: ClinicInfo;
  origin: string;
  images: BuildImages;
  /** Uploads a data URL and returns its https address (`validityApi.uploadAsset`). */
  upload: (dataUrl: string) => Promise<string>;
}

export async function buildBooking(kind: BookingKind, design: BookingDesign, { clinic, origin, images, upload }: BookingBuildContext): Promise<BookingEmailDraft> {
  const result = await drawSettled(() => renderBooking({ kind, design, mode: 'template', data: {}, clinic, origin, images }), images);
  const [html, designJson] = await replaceDataUrls([result.html, serializeKind(design)], upload);
  return { code: BOOKING_CODE[kind], subject: savedSubject(kind, design), html: html ?? '', designJson: designJson ?? '' };
}

export async function buildAllBooking(doc: BookingDoc, ctx: BookingBuildContext): Promise<BookingEmailDraft[]> {
  const out: BookingEmailDraft[] = [];
  for (const kind of BOOKING_KINDS) out.push(await buildBooking(kind, doc[kind], ctx));
  return out;
}
