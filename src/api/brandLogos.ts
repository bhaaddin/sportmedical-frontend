/*
 * Loga ordinace: one shared library of the clinic's logos. Each logo is an image stored once through the
 * public assets endpoint (an immutable https address that e-mail clients can load), and the list of them
 * - name and address - lives in the setting `brand.logos`. Every screen that needs a logo (the e-mail
 * designer, the layout of the other e-mails) picks from this list instead of keeping its own copy.
 */
import { z } from 'zod';
import { readSettings, saveSettings } from './clinicSettings';
import { validityApi } from './validity';

export const BRAND_LOGOS_KEY = 'brand.logos';
/** react-query key of the library, shared by the library card and every picker. */
export const BRAND_LOGOS_QUERY = ['brand-logos'] as const;

const logoSchema = z.object({ id: z.string().min(1), name: z.string(), url: z.string().url() });
export type BrandLogo = z.infer<typeof logoSchema>;

/** The stored list; a missing or unreadable value is an empty library, never an error the screen must show. */
export const parseLogos = (raw: string | undefined): BrandLogo[] => {
  if (raw === undefined || raw.trim() === '') return [];
  try {
    const parsed = z.array(logoSchema).safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
};

export const brandLogosApi = {
  list: async (): Promise<BrandLogo[]> => parseLogos((await readSettings([BRAND_LOGOS_KEY]))[BRAND_LOGOS_KEY]),
  save: async (logos: BrandLogo[]): Promise<void> => {
    await saveSettings({ [BRAND_LOGOS_KEY]: JSON.stringify(logos) });
  },
  /** Stores the image (a PNG or JPEG data URL) and returns its public address. */
  upload: (dataUrl: string): Promise<string> => validityApi.uploadAsset(dataUrl),
};

/** A new id that does not need the network. */
export const newLogoId = (): string =>
  (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `logo-${Date.now()}-${Math.random().toString(36).slice(2)}`);

/** A readable default name from a file name: "logo_horizontal-bezove.png" -> "logo horizontal bezove". */
export const nameFromFile = (fileName: string): string =>
  fileName.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Logo';
