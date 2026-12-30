/* The designed e-mail with a club's link: what would go out now, and sending it - for an order or a reservation made without one. */
import { z } from 'zod';
import client from './client';
import { clubCall, toOrder, unwrap } from './clubOrders';
import type { ClubOrderView } from './clubOrders';

const BASE = '/api/v1/club-orders';

const EmailSchema = z.object({
  subject: z.string(),
  bodyHtml: z.string(),
  /** Placeholders of the clinic details the e-mail shows and nobody has filled in; until they are, the server sends nothing. */
  missingDetails: z.array(z.string()).nullish().transform((v) => v ?? []),
});
export type ClubLinkEmail = z.infer<typeof EmailSchema>;

export interface ClubLinkInput { email: string; message?: string; remember?: boolean }

const preview = (path: string, message: string): Promise<ClubLinkEmail> =>
  clubCall(async () => EmailSchema.parse((await client.post(`${path}/link-preview`, message === '' ? {} : { message })).data));

export const clubLinkEmailApi = {
  /**
   * "Odeslat klubu e-mailem": the order form while the order waits for the club, the players' link once it is confirmed.
   * `remember` keeps the address on the club's card when the card has none.
   */
  send: (orderId: string, input: ClubLinkInput): Promise<ClubOrderView> =>
    clubCall(async () => toOrder(unwrap((await client.post(`${BASE}/${orderId}/send-link`, input)).data))),
  /** The e-mail `send` would send now, with this club's name, days and link. Sends nothing. */
  preview: (orderId: string, message: string) => preview(`${BASE}/${orderId}`, message),
  /** The same for a reservation: the id of a block, or of an older reservation. */
  previewReservation: (id: string, message: string) => preview(`${BASE}/reservations/${id}`, message),
  sendReservation: (id: string, input: ClubLinkInput): Promise<void> =>
    clubCall(async () => { await client.post(`${BASE}/reservations/${id}/send-link`, input); }),
};
