import { z } from 'zod';
import client from './client';
import { toBookingError } from './apiError';
import { parseResponse } from './bookingContracts';

/*
 * Platnost prohlídek: the staff side of the examination-validity reminders (docs/CONTRACT.md, `api/v1/validity`).
 * Its own module so the staff shell never carries it until the module's screens are opened.
 *
 * What never travels here: a birth number or an insurance number. The import reads them from the file on the server and
 * the answers never repeat them. Nothing in this file logs a response body.
 */

/* ── what a client's standing can be ── */

export const CLIENT_STATUSES = ['waiting', 'sent', 'booked', 'examined', 'unsubscribed', 'noEmail'] as const;
export type ClientFilter = 'all' | (typeof CLIENT_STATUSES)[number];

const count = z.number().nullish().transform((v) => v ?? 0);
const text = z.string().nullish().transform((v) => v ?? null);

const overviewSchema = z.object({
  total: count,
  waiting: count,
  sent: count,
  booked: count,
  examined: count,
  unsubscribed: count,
  noEmail: count,
  /** v2: answered "booked elsewhere" (Objednaný jinde). */
  bookedElsewhere: count,
  dueNext30Days: count,
  sentLast30Days: count,
  enabled: z.boolean().default(false),
  lastImportAtUtc: text,
});
export type ValidityOverview = z.infer<typeof overviewSchema>;

const nextStepSchema = z.object({ offsetDays: z.number(), date: z.string() });

const clientRowSchema = z.object({
  id: z.string(),
  fullName: z.string(),
  email: text,
  phone: text,
  birthDate: text,
  examType: text,
  lastExamDate: z.string(),
  dueDate: z.string(),
  status: z.string(),
  lastSentAtUtc: text,
  nextStep: nextStepSchema.nullish().transform((v) => v ?? null),
  homeOffice: text,
  /** v2 deadlines (YYYY-MM-DD): check the booking here by / the exam elsewhere is dated / reminders resume on. */
  verifyUntil: text,
  elsewhereDate: text,
  resumeOn: text,
});
export type ClientRow = z.infer<typeof clientRowSchema>;

const clientPageSchema = z.object({ items: z.array(clientRowSchema), total: count });
export type ClientPage = z.infer<typeof clientPageSchema>;

const historyEntrySchema = z.object({
  atUtc: z.string(),
  kind: z.string(),
  text: z.string().default(''),
  actor: text,
});
export type HistoryEntry = z.infer<typeof historyEntrySchema>;

const clientDetailSchema = clientRowSchema.extend({ history: z.array(historyEntrySchema).default([]) });
export type ClientDetail = z.infer<typeof clientDetailSchema>;

export type StatusAction = 'booked' | 'examined' | 'active' | 'unsubscribed';
export interface StatusChange {
  status: StatusAction;
  /** YYYY-MM-DD; only for "examined" (the server takes today when it is left out). */
  examDate?: string;
  /** Reactivating somebody who unsubscribed has to be said out loud. */
  confirmUnsubscribed?: boolean;
}

const importErrorSchema = z.object({ row: z.number(), reason: z.string() });
const importResultSchema = z.object({
  dryRun: z.boolean().default(false),
  rows: count,
  created: count,
  updated: count,
  unchanged: count,
  duplicatesInFile: count,
  skippedNoEmail: count,
  skippedUnsubscribed: count,
  errors: z.array(importErrorSchema).default([]),
  batchId: text,
});
export type ImportResult = z.infer<typeof importResultSchema>;

const importHistorySchema = z.object({
  items: z.array(z.object({
    id: z.string(),
    atUtc: z.string(),
    actor: text,
    rows: count,
    created: count,
    updated: count,
    unchanged: count,
    duplicatesInFile: count,
    skippedNoEmail: count,
  })),
});
export type ImportHistoryItem = z.infer<typeof importHistorySchema>['items'][number];

const planSchema = z.object({
  days: z.array(z.object({ date: z.string(), count })).default([]),
  byStep: z.array(z.object({ offsetDays: z.number(), count })).default([]),
});
export type ValidityPlan = z.infer<typeof planSchema>;

/* ── settings ── */

const hex = z.string();
export const emailLookSchema = z.object({
  brandColor: hex,
  backgroundColor: hex,
  textColor: hex,
  buttonColor: hex,
  buttonTextColor: hex,
  logoUrl: text,
  headerTitle: z.string().default(''),
  footerText: z.string().default(''),
  bookButtonText: z.string().default(''),
  showAnswerLinks: z.boolean().default(true),
});
export type EmailLook = z.infer<typeof emailLookSchema>;

/** v2: what happens after a client answers (docs/CONTRACT.md "followUp"). A missing block means these defaults. */
export const FOLLOW_UP_DEFAULTS = { verifyHereDays: 14, pauseElsewhereDays: 30, elsewhereGraceDays: 1 } as const;
export const followUpSchema = z.object({
  verifyHereDays: z.number().default(FOLLOW_UP_DEFAULTS.verifyHereDays),
  pauseElsewhereDays: z.number().default(FOLLOW_UP_DEFAULTS.pauseElsewhereDays),
  elsewhereGraceDays: z.number().default(FOLLOW_UP_DEFAULTS.elsewhereGraceDays),
});
export type FollowUp = z.infer<typeof followUpSchema>;

export const validitySettingsSchema = z.object({
  enabled: z.boolean().default(false),
  testEmail: text,
  defaultValidityMonths: z.number().default(12),
  examTypes: z.array(z.object({ name: z.string(), validityMonths: z.number() })).default([]),
  bookingUrl: text,
  sendFromHour: z.number().default(9),
  sendToHour: z.number().default(18),
  dailyLimit: z.number().default(100),
  look: emailLookSchema,
  /** Absent in settings saved before v2: read it as `settings.followUp ?? FOLLOW_UP_DEFAULTS`. */
  followUp: followUpSchema.optional(),
});
export type ValiditySettings = z.infer<typeof validitySettingsSchema>;

const stepSchema = z.object({
  id: text,
  offsetDays: z.number(),
  enabled: z.boolean().default(true),
  subject: z.string().default(''),
  bodyHtml: z.string().default(''),
});
export type ValidityStep = z.infer<typeof stepSchema>;

const stepsSchema = z.object({
  items: z.array(stepSchema),
  placeholders: z.array(z.object({ key: z.string(), label: z.string(), sample: z.string().default('') })).default([]),
});
export type ValiditySteps = z.infer<typeof stepsSchema>;

/** The four e-mail texts: before / on / after the end of validity, and `check` ("Proběhla už prohlídka?") after a pause. */
export const TEMPLATE_KINDS = ['before', 'on', 'after', 'check'] as const;
export type TemplateKind = (typeof TEMPLATE_KINDS)[number];

/** The timeline of the "plan" block of one reminder, as HTML (it replaces `{{plan.casova_osa}}`). */
const planFragmentSchema = z.object({ offsetDays: z.number(), html: z.string() });
export type PlanFragment = z.infer<typeof planFragmentSchema>;

const templateSchema = z.object({
  kind: z.enum(TEMPLATE_KINDS),
  subject: z.string().default(''),
  bodyHtml: z.string().default(''),
  /** The designer's state of this kind (the server only keeps it). */
  designJson: text,
  /** The whole e-mail document with `{{key}}` left in. When set, it is what is sent. */
  html: text,
  plan: z.array(planFragmentSchema).nullish().transform((v) => v ?? null),
});
export type ValidityTemplate = z.infer<typeof templateSchema>;
const templatesSchema = z.object({
  items: z.array(templateSchema),
  placeholders: z.array(z.object({ key: z.string(), label: z.string(), sample: z.string().default('') })).default([]),
});
export type ValidityTemplates = z.infer<typeof templatesSchema>;

const renderedSchema = z.object({ subject: z.string(), html: z.string() });
export type RenderedStep = z.infer<typeof renderedSchema>;
const sentSchema = z.object({ sentTo: z.string() });
const assetSchema = z.object({ url: z.string() });

/** An unsaved design, as preview and test-send take it (v2). */
export interface DesignDraft {
  kind: TemplateKind;
  subject: string;
  html: string;
  plan: PlanFragment[];
}

async function request<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw toBookingError(error);
  }
}

const BASE = '/api/v1/validity';

export interface ClientQuery {
  status: ClientFilter;
  q: string;
  page: number;
  pageSize: number;
}

export const validityApi = {
  overview: (): Promise<ValidityOverview> =>
    request(async () => parseResponse(overviewSchema, (await client.get(`${BASE}/overview`)).data)),

  clients: (query: ClientQuery): Promise<ClientPage> =>
    request(async () => parseResponse(clientPageSchema, (await client.get(`${BASE}/clients`, {
      params: { status: query.status, q: query.q === '' ? undefined : query.q, page: query.page, pageSize: query.pageSize },
    })).data)),

  client: (id: string): Promise<ClientDetail> =>
    request(async () => parseResponse(clientDetailSchema, (await client.get(`${BASE}/clients/${encodeURIComponent(id)}`)).data)),

  setStatus: (id: string, change: StatusChange): Promise<ClientRow> =>
    request(async () => parseResponse(clientRowSchema, (await client.post(`${BASE}/clients/${encodeURIComponent(id)}/status`, change)).data)),

  /** `dryRun` shows what the file would do and writes nothing. */
  importFile: (file: File, dryRun: boolean): Promise<ImportResult> =>
    request(async () => {
      const form = new FormData();
      form.append('file', file);
      const res = await client.post<unknown>(`${BASE}/import`, form, {
        params: { dryRun },
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 120_000,
      });
      return parseResponse(importResultSchema, res.data);
    }),

  imports: (): Promise<ImportHistoryItem[]> =>
    request(async () => parseResponse(importHistorySchema, (await client.get(`${BASE}/imports`)).data).items),

  plan: (days = 30): Promise<ValidityPlan> =>
    request(async () => parseResponse(planSchema, (await client.get(`${BASE}/plan`, { params: { days } })).data)),

  settings: (): Promise<ValiditySettings> =>
    request(async () => parseResponse(validitySettingsSchema, (await client.get(`${BASE}/settings`)).data)),

  saveSettings: (settings: ValiditySettings): Promise<ValiditySettings> =>
    request(async () => parseResponse(validitySettingsSchema, (await client.put(`${BASE}/settings`, settings)).data)),

  steps: (): Promise<ValiditySteps> =>
    request(async () => parseResponse(stepsSchema, (await client.get(`${BASE}/steps`)).data)),

  saveSteps: (items: ValidityStep[]): Promise<ValiditySteps> =>
    request(async () => parseResponse(stepsSchema, (await client.put(`${BASE}/steps`, { items })).data)),

  /** The three e-mail texts, always before / on / after. */
  templates: (): Promise<ValidityTemplates> =>
    request(async () => parseResponse(templatesSchema, (await client.get(`${BASE}/templates`)).data)),

  saveTemplates: (items: ValidityTemplate[]): Promise<ValidityTemplates> =>
    request(async () => parseResponse(templatesSchema, (await client.put(`${BASE}/templates`, { items })).data)),

  preview: (step: ValidityStep, look?: EmailLook, draft?: DesignDraft): Promise<RenderedStep> =>
    request(async () => parseResponse(renderedSchema, (await client.post(`${BASE}/preview`, { step, look, ...draft })).data)),

  testSend: (step: ValidityStep, look?: EmailLook, to?: string, draft?: DesignDraft): Promise<{ sentTo: string }> =>
    request(async () => parseResponse(sentSchema, (await client.post(`${BASE}/steps/test-send`, { step, look, to, ...draft })).data)),

  /** Uploads one image (a data URL, png or jpeg, up to 1.5 MB) for use in e-mails; the same picture gives the same https URL. */
  uploadAsset: (dataUrl: string): Promise<string> =>
    request(async () => parseResponse(assetSchema, (await client.post(`${BASE}/assets`, { dataUrl })).data).url),
};
