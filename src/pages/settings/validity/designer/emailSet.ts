/*
 * What the designer needs to know about a group of e-mails it edits. The validity reminders are one set (DesignerPanel),
 * the e-mails about an appointment another (settings/bookingEmails): the same screen, controls and rules for both.
 */
import type { ReactNode } from 'react';
import type { ClinicField } from '../clinicGaps';
import type { ClinicInfo, Gender } from './clinicInfo';
import type { KindDesign, LayoutDef, MotifDef } from './designModel';
import type { BuildImages } from './emailBuild';
import type { RenderResult } from './emailRender';

export type AnyDesign = KindDesign<string>;
export type AnyDoc = Record<string, AnyDesign>;

/** What the preview pretends besides the kind: the patient, and which case (a reminder day, a missing registration…). */
export interface PreviewCase { gender: Gender; which: number; info: ClinicInfo }

export interface ButtonSlot { section: string; title: string; textKey: string; /** The button can be left out of the e-mail. */ optional?: boolean }

export interface EmailSet {
  kinds: readonly string[];
  tab: Record<string, string>;
  about: Record<string, string>;
  motifs: (kind: string) => Record<string, MotifDef>;
  layouts: Record<string, Record<number, LayoutDef>>;
  photos: ReadonlyArray<readonly [string, string]>;
  placeholders: ReadonlyArray<readonly [string, string]>;
  /** Labels of texts and icons that are not in the common list: `kind:section.field`, then `section.field`, then `field`. */
  fieldLabel?: Record<string, string>;
  iconLabel?: Record<string, string>;
  /** Buttons set in a section's panel. */
  buttons: (section: string, kind: string) => ButtonSlot[];
  /** Sections without a panel of their own: they are set in the panel of the section named here. */
  ownerOf: (section: string, kind: string) => string;
  /** Parts the e-mail always has. */
  locked?: (section: string, kind: string) => boolean;
  /** Every e-mail has a logo of its own (their openings differ in colour); else one for all. */
  logoPerKind?: boolean;
  /** False when the e-mail is not for a patient: the preview then has none to choose. */
  patient?: boolean;
  cases: (kind: string) => ReadonlyArray<readonly [number, string]>;
  caseLabel: string;
  defaultCase: (kind: string) => number;
  /** The case in which a part that is not always sent can be seen. */
  caseOf?: (section: string, kind: string) => number | undefined;
  /** The case in which one text of a section can be seen, when only some cases have it. */
  caseOfField?: (section: string, field: string, kind: string) => number | undefined;
  /** An e-mail with a subject for every situation: the key in `subjects` (`null` = the main one), its label and its case. */
  subjects?: (kind: string) => ReadonlyArray<{ key: string | null; label: string; which: number }> | undefined;
  fresh: (kind: string, logo: string | null) => AnyDesign;
  draw: (kind: string, design: AnyDesign, preview: PreviewCase & { images: BuildImages; dark: boolean; outline: string }) => RenderResult;
  /** The clinic details the e-mail shows; while one is empty, the server does not send it. */
  needs: (kind: string, design: AnyDesign) => ClinicField[];
  /** Builds the e-mail as it would be saved and sends it to the test address. */
  /** The result shows the same case as the preview where the server can. */
  testSend: (kind: string, preview: PreviewCase & { images: BuildImages }) => Promise<{ sentTo: string }>;
  /** The look of one e-mail for all of them (only where they share their looks). */
  copyLook?: { label: string; done: string; run: (doc: AnyDoc, from: string) => AnyDoc };
  /** Settings of the subject under its text. */
  subjectExtra?: (kind: string, design: AnyDesign, subject: string, edit: (change: (design: AnyDesign) => void) => void) => ReactNode;
}
