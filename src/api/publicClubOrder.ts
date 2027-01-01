import axios from 'axios';
import { unwrapEnvelope, webHttp } from '../web/http';

/*
 * The public club order form (/klub-objednavka/:token) — contract C-O, public part.
 * Anonymous: the order's `formToken` is the only credential. Every number (prices,
 * the minimum of players, the needed minutes) is the server's; nothing here computes one.
 */

export type ClubPaymentMethod = 'ClubInvoice' | 'PerPerson';

export interface OrderActivity {
  activityId: string;
  name: string;
  durationMinutes: number;
  unitPriceCzk: number;
}

export interface OrderService {
  serviceId: string;
  serviceName: string;
  activities: OrderActivity[];
}

export interface ActivitySeat {
  activityId: string;
  seats: number;
}

/** A requested window: dates yyyy-MM-dd, times HH:mm. */
export interface OrderRange {
  fromDate: string;
  toDate: string;
  dailyFrom?: string | null;
  dailyTo?: string | null;
}

export interface OrderContact {
  name: string;
  phone: string;
  email: string;
}

export interface OrderDraft {
  serviceId: string | null;
  activitySeats: ActivitySeat[];
  ranges: OrderRange[];
  paymentMethod: ClubPaymentMethod | null;
  contact: OrderContact | null;
  note: string | null;
}

export interface OrderForm {
  clubName: string;
  status: string;
  services: OrderService[];
  paymentMethods: ClubPaymentMethod[];
  draft: OrderDraft | null;
  minimumPlayers: number | null;
  /** Relative `/klub/{token}` once the order is confirmed; players register through it. */
  registrationUrl: string | null;
  registrationOpen: boolean;
}

export interface QuoteDiscount {
  kind: string;
  label: string;
  percent: number | null;
  amountCzk: number;
}

export interface OrderQuote {
  listTotalCzk: number;
  discounts: QuoteDiscount[];
  totalCzk: number;
  totalSeats: number;
  neededMinutes: number;
}

export interface SubmitInput {
  serviceId: string;
  activitySeats: ActivitySeat[];
  ranges: OrderRange[];
  paymentMethod: ClubPaymentMethod;
  contact: OrderContact;
  note?: string;
}

export interface SubmitResult {
  status: string;
  reference: string;
}

/** The link does not exist (404), was cancelled (410) or the order is already processed (409). */
export class ClubOrderLinkError extends Error {
  readonly kind: 'notFound' | 'gone' | 'processed';
  constructor(kind: 'notFound' | 'gone' | 'processed') {
    super(kind);
    this.kind = kind;
  }
}

/** A 400 with the server's field errors: `{ errors: { field: [messages] } }`. */
export class ClubOrderValidationError extends Error {
  readonly errors: Record<string, string[]>;
  constructor(errors: Record<string, string[]>) {
    super('validation');
    this.errors = errors;
  }
}

const base = (token: string): string => `/api/public/club-order/${encodeURIComponent(token)}`;

function linkError(error: unknown): never {
  if (axios.isAxiosError(error) && error.response) {
    const s = error.response.status;
    if (s === 404) throw new ClubOrderLinkError('notFound');
    if (s === 410) throw new ClubOrderLinkError('gone');
    if (s === 409) throw new ClubOrderLinkError('processed');
  }
  throw error;
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

export async function getOrderForm(token: string): Promise<OrderForm> {
  try {
    const { data } = await webHttp.get<unknown>(base(token));
    const raw = unwrapEnvelope(data) as OrderForm;
    return {
      clubName: str(raw.clubName),
      status: str(raw.status),
      services: Array.isArray(raw.services) ? raw.services.map((s) => ({
        serviceId: String(s.serviceId),
        serviceName: str(s.serviceName),
        activities: (Array.isArray(s.activities) ? s.activities : []).map((a) => ({
          activityId: String(a.activityId), name: str(a.name), durationMinutes: num(a.durationMinutes), unitPriceCzk: num(a.unitPriceCzk),
        })),
      })) : [],
      paymentMethods: Array.isArray(raw.paymentMethods) ? raw.paymentMethods : [],
      draft: raw.draft ?? null,
      minimumPlayers: typeof raw.minimumPlayers === 'number' ? raw.minimumPlayers : null,
      registrationUrl: typeof raw.registrationUrl === 'string' && raw.registrationUrl.trim() !== '' ? raw.registrationUrl : null,
      registrationOpen: raw.registrationOpen === true,
    };
  } catch (error) {
    return linkError(error);
  }
}

/** Prices a selection. Pass the `AbortSignal` of the latest request so older ones can be cancelled. */
export async function quoteOrder(token: string, body: { serviceId: string; activitySeats: ActivitySeat[] }, signal?: AbortSignal): Promise<OrderQuote> {
  const { data } = await webHttp.post<unknown>(`${base(token)}/quote`, body, { signal });
  const raw = unwrapEnvelope(data) as OrderQuote;
  return {
    listTotalCzk: num(raw.listTotalCzk),
    discounts: Array.isArray(raw.discounts) ? raw.discounts : [],
    totalCzk: num(raw.totalCzk),
    totalSeats: num(raw.totalSeats),
    neededMinutes: num(raw.neededMinutes),
  };
}

export async function submitOrder(token: string, body: SubmitInput): Promise<SubmitResult> {
  try {
    const { data } = await webHttp.post<unknown>(`${base(token)}/submit`, body);
    const raw = unwrapEnvelope(data) as SubmitResult;
    return { status: str(raw.status), reference: str(raw.reference) };
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 400) {
      const errors = (error.response.data as { errors?: Record<string, string[]> } | undefined)?.errors;
      throw new ClubOrderValidationError(errors ?? {});
    }
    return linkError(error);
  }
}

/* ══════════════════════════════════════════════════════════════
   THE CLUB'S PORTAL (Etapa 11) — GET /api/public/club-portal/{token}

   The same link the club already has. Once the order is no longer `Invited` the page is a read-only portal:
   the windows the clinic confirmed, who is booked in them, the changes the desk announced. Tolerant reader:
   a missing field reads as empty, an unknown status as `Requested`.
   ══════════════════════════════════════════════════════════════ */

export type PortalStatus = 'Invited' | 'Requested' | 'Confirmed' | 'Completed' | 'Cancelled';

export interface PortalActivity {
  activityId: string;
  name: string;
  durationMinutes: number;
  seats: number;
  registered: number;
  /** Etapa 12: the price per player, CZK; null when the server sends none (older server, or an unpriced činnost). */
  priceCzk: number | null;
}

/** Etapa 12: what the order costs, as the server priced it (the same figures the desk and the invoice use). */
export interface PortalPriceQuote {
  listTotalCzk: number;
  discounts: { label: string; amountCzk: number }[];
  totalCzk: number;
}

/**
 * Etapa 12: where the invoicing stands, when the server says. Read tolerantly from
 * `billing` / `invoice` / `invoiceNumber` / `invoiceState`; `None` when it says nothing.
 */
export interface PortalBilling {
  state: 'None' | 'ToInvoice' | 'Invoiced';
  invoiceNumber: string | null;
}

/** One window the clinic confirmed: a day with its hours and the činnosti it allows (empty = all of them). */
export interface PortalWindow {
  date: string;
  startLocal: string;
  endLocal: string;
  activityIds: string[];
  calendarName: string;
}

export interface PortalAthlete {
  name: string;
  activityName: string;
  date: string;
  startLocal: string;
  endLocal: string;
  status: 'Booked' | 'Cancelled';
}

export interface PortalNotice {
  atUtc: string;
  text: string;
}

export interface ClubPortal {
  reference: string;
  clubName: string;
  serviceName: string;
  status: PortalStatus;
  paymentMethod: ClubPaymentMethod | null;
  activities: PortalActivity[];
  windows: PortalWindow[];
  athletes: PortalAthlete[];
  /** Newest first. */
  notices: PortalNotice[];
  /** Relative `/klub/{token}`, only when the order is confirmed. */
  registrationUrl: string | null;
  clinic: { phone: string; email: string };
  /** Etapa 12: the order's price; null when the server has not priced it (the page then says "bez ceny"). */
  priceQuote: PortalPriceQuote | null;
  /** Etapa 12: the whole group's price when the order is one of several on one invoice; null otherwise. */
  groupPriceQuote: PortalPriceQuote | null;
  billing: PortalBilling;
  /** The key of the planned terms while the clinic waits for the club to agree to them; null when it does not. */
  termsToAgree: string | null;
  termsAgreedAtUtc: string | null;
}

/** A price quote as the server sends it; null for anything that is not one. */
function toPriceQuote(raw: unknown): PortalPriceQuote | null {
  if (raw === null || typeof raw !== 'object') return null;
  const q = obj(raw);
  if (typeof q.totalCzk !== 'number' || !Number.isFinite(q.totalCzk)) return null;
  return {
    listTotalCzk: typeof q.listTotalCzk === 'number' && Number.isFinite(q.listTotalCzk) ? q.listTotalCzk : q.totalCzk,
    discounts: list<unknown>(q.discounts)
      .map((d) => {
        const x = obj(d);
        return { label: str(x.label), amountCzk: num(x.amountCzk) };
      })
      .filter((d) => d.amountCzk !== 0 || d.label !== ''),
    totalCzk: q.totalCzk,
  };
}

/** The invoicing state from whichever field the server uses; `None` when it names none. */
function toBilling(r: Record<string, unknown>): PortalBilling {
  const billing = obj(r.billing);
  const invoice = obj(r.invoice);
  const number = [billing.invoiceNumber, invoice.invoiceNumber, invoice.number, r.invoiceNumber]
    .find((v): v is string => typeof v === 'string' && v.trim() !== '') ?? null;
  const state = [billing.state, r.invoiceState, r.billingState].find((v): v is string => typeof v === 'string') ?? '';
  if (number !== null || /^invoiced$/i.test(state)) return { state: 'Invoiced', invoiceNumber: number };
  if (/^(toinvoice|to_invoice|pending|awaitinginvoice)$/i.test(state)) return { state: 'ToInvoice', invoiceNumber: null };
  return { state: 'None', invoiceNumber: null };
}

const PORTAL_STATUSES: readonly PortalStatus[] = ['Invited', 'Requested', 'Confirmed', 'Completed', 'Cancelled'];
const list = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const obj = (v: unknown): Record<string, unknown> => (v !== null && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const day = (v: unknown): string => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : '');
const clock = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 5) : '');

export function toPortal(raw: unknown): ClubPortal {
  const r = obj(raw);
  const clinic = obj(r.clinic);
  return {
    reference: str(r.reference),
    clubName: str(r.clubName),
    serviceName: str(r.serviceName),
    status: PORTAL_STATUSES.includes(r.status as PortalStatus) ? (r.status as PortalStatus) : 'Requested',
    paymentMethod: r.paymentMethod === 'ClubInvoice' || r.paymentMethod === 'PerPerson' ? r.paymentMethod : null,
    activities: list<unknown>(r.activities).map((a) => {
      const x = obj(a);
      const price = [x.priceCzk, x.unitPriceCzk].find((v): v is number => typeof v === 'number' && Number.isFinite(v)) ?? null;
      return { activityId: str(x.activityId), name: str(x.name), durationMinutes: num(x.durationMinutes), seats: num(x.seats), registered: num(x.registered), priceCzk: price };
    }),
    windows: list<unknown>(r.windows).map((w) => {
      const x = obj(w);
      return {
        date: day(x.date),
        startLocal: clock(x.startLocal),
        endLocal: clock(x.endLocal),
        activityIds: list<unknown>(x.activityIds).filter((id): id is string => typeof id === 'string' && id !== ''),
        calendarName: str(x.calendarName),
      };
    }).filter((w) => w.date !== ''),
    athletes: list<unknown>(r.athletes).map((a) => {
      const x = obj(a);
      return {
        name: str(x.name),
        activityName: str(x.activityName),
        date: day(x.date),
        startLocal: clock(x.startLocal),
        endLocal: clock(x.endLocal),
        status: x.status === 'Cancelled' ? 'Cancelled' as const : 'Booked' as const,
      };
    }).filter((a) => a.date !== ''),
    notices: list<unknown>(r.notices).map((n) => {
      const x = obj(n);
      return { atUtc: str(x.atUtc), text: str(x.text) };
    }).filter((n) => n.text.trim() !== ''),
    registrationUrl: typeof r.registrationUrl === 'string' && r.registrationUrl.trim() !== '' ? r.registrationUrl : null,
    clinic: { phone: str(clinic.phone), email: str(clinic.email) },
    priceQuote: toPriceQuote(r.priceQuote),
    groupPriceQuote: toPriceQuote(r.groupPriceQuote),
    billing: toBilling(r),
    termsToAgree: typeof r.termsToAgree === 'string' && r.termsToAgree !== '' ? r.termsToAgree : null,
    termsAgreedAtUtc: typeof r.termsAgreedAtUtc === 'string' && r.termsAgreedAtUtc !== '' ? r.termsAgreedAtUtc : null,
  };
}

/** The club's portal. A 404 is `ClubOrderLinkError('notFound')`; a cancelled order answers 200 with status Cancelled. */
export async function getClubPortal(token: string, signal?: AbortSignal): Promise<ClubPortal> {
  try {
    const { data } = await webHttp.get<unknown>(`/api/public/club-portal/${encodeURIComponent(token)}`, { signal });
    return toPortal(unwrapEnvelope(data));
  } catch (error) {
    return linkError(error);
  }
}

/** The club agrees to the terms it has on its screen (`termsToAgree`); the answer is the portal as it is now. */
export async function agreeToTerms(token: string, termsKey: string): Promise<ClubPortal> {
  const { data } = await webHttp.post<unknown>(`/api/public/club-portal/${encodeURIComponent(token)}/agree`, { termsKey });
  return toPortal(unwrapEnvelope(data));
}
