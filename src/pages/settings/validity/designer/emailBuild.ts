/*
 * From the designer's state to what the server stores and sends: per kind the `designJson`, the plain `subject`, a short
 * plain `bodyHtml` fallback, the whole e-mail `html` (every client detail left as `{{key}}`, no sample data) and the
 * `plan` timeline for each reminder. Every picture drawn in the browser (icons, monogram, map, a custom logo or photo) is
 * uploaded once and replaced by its https address, so no `data:` URL is left in anything that is saved or sent.
 */
import type { PlanFragment, ValidityTemplate } from '../../../../api/validity';
import type { ClinicField } from '../clinicGaps';
import type { ClinicInfo } from './clinicInfo';
import { mapsUrlOf } from './clinicInfo';
import type { DesignDoc, KindDesign, KindId } from './designModel';
import { KIND_IDS, fallbackBody, serializeKind, subjectOf } from './designModel';
import { renderEmail } from './emailRender';
import type { ImageSource, RenderResult } from './emailRender';
import { neededDetails, withNeeds } from './neededDetails';

export interface BuildImages extends ImageSource {
  settled: () => Promise<void>;
}

export interface BuildContext {
  doc: DesignDoc;
  clinic: ClinicInfo;
  /** The days of the reminders (every step), for the plan timeline. */
  stepOffsets: readonly number[];
  origin: string;
  images: BuildImages;
  /** Uploads a data URL and returns its https address (`validityApi.uploadAsset`). */
  upload: (dataUrl: string) => Promise<string>;
}

export const DATA_URL = /data:image\/(?:png|jpe?g);base64,[A-Za-z0-9+/=]+/g;

/** A short content hash of a picture: the same picture is uploaded once per session. */
export function contentHash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${text.length}:${(4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16)}`;
}

const uploaded = new Map<string, Promise<string>>();
/** Forgets what was uploaded (tests). */
export const resetUploadCache = (): void => uploaded.clear();

function uploadOnce(dataUrl: string, upload: BuildContext['upload']): Promise<string> {
  const key = contentHash(dataUrl);
  const hit = uploaded.get(key);
  if (hit !== undefined) return hit;
  const run = upload(dataUrl).catch((error: unknown) => { uploaded.delete(key); throw error; });
  uploaded.set(key, run);
  return run;
}

/** Replaces every `data:` picture in the texts by its uploaded address (a few uploads at a time). */
export async function replaceDataUrls(texts: readonly string[], upload: BuildContext['upload'], parallel = 6): Promise<string[]> {
  const urls = [...new Set(texts.flatMap((t) => t.match(DATA_URL) ?? []))];
  const mapping = new Map<string, string>();
  let next = 0;
  const worker = async (): Promise<void> => {
    for (;;) {
      const i = next;
      next += 1;
      const url = urls[i];
      if (url === undefined) return;
      mapping.set(url, await uploadOnce(url, upload));
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallel, urls.length) }, worker));
  return texts.map((t) => t.replace(DATA_URL, (m) => mapping.get(m) ?? m));
}

export const planOffsetsOf = (offsets: readonly number[]): number[] => [...new Set(offsets)].sort((a, b) => a - b);

/** Draws until every picture is in place. */
export async function drawSettled(draw: () => RenderResult, images: BuildImages): Promise<RenderResult> {
  let result = draw();
  // Icons and the real map are made asynchronously: wait once for the real map (the first drawing has the drawn
  // illustration in its place), then again until every icon is there (a name that does not exist never will be).
  for (let i = 0; i < 6 && (i === 0 || result.missing > 0); i += 1) {
    await images.settled();
    result = draw();
  }
  return result;
}

const drawTemplate = (kind: KindId, design: KindDesign, clinic: ClinicInfo, images: ImageSource, origin: string, offsets: readonly number[]): RenderResult => renderEmail({
  kind, design, mode: 'template', data: {}, clinicName: clinic.name, hours: clinic.hours, mapsUrl: mapsUrlOf(clinic.address), address: clinic.address,
  origin, images, planOffsets: offsets, nowOffset: offsets[0] ?? 0,
});

/** The clinic details this reminder shows. */
export const neededByReminder = (kind: KindId, design: KindDesign): ClinicField[] =>
  neededDetails((clinic, images) => drawTemplate(kind, design, clinic, images, '', []), subjectOf(kind, design));

/** One kind, ready to save (or to send as a test). */
export async function buildTemplate(kind: KindId, ctx: BuildContext): Promise<ValidityTemplate> {
  const design = ctx.doc[kind];
  const offsets = planOffsetsOf(ctx.stepOffsets);
  const draw = () => drawTemplate(kind, design, ctx.clinic, ctx.images, ctx.origin, offsets);
  const result = await drawSettled(draw, ctx.images);
  const plan: PlanFragment[] = kind === 'check' ? [] : offsets.map((offsetDays) => ({ offsetDays, html: result.planCells(offsetDays) }));
  const [html, designJson, ...planHtml] = await replaceDataUrls([result.html, serializeKind(design), ...plan.map((p) => p.html)], ctx.upload);
  return {
    kind,
    subject: subjectOf(kind, design),
    bodyHtml: fallbackBody(design),
    designJson: designJson ?? null,
    html: html === undefined ? null : withNeeds(html, neededByReminder(kind, design)),
    plan: plan.map((p, i) => ({ offsetDays: p.offsetDays, html: planHtml[i] ?? p.html })),
  };
}

export async function buildAllTemplates(ctx: BuildContext): Promise<ValidityTemplate[]> {
  const out: ValidityTemplate[] = [];
  for (const kind of KIND_IDS) out.push(await buildTemplate(kind, ctx));
  return out;
}
