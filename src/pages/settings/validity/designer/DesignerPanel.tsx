/*
 * The designer of the validity reminders (Nastavení → Platnost prohlídek): four e-mails (Před koncem / V den konce / Po konci /
 * Kontrola) with four motifs, edited in the shared designer. A lazy chunk: the page loads it with a dynamic import.
 */
import { useMemo } from 'react';
import { Box, Typography } from '@mui/material';
import { validityApi } from '../../../../api/validity';
import type { PublicClinic } from '../../../../api/clinicSettings';
import { missingText } from '../clinicGaps';
import { mapsUrlOf, sampleData } from './clinicInfo';
import type { ClinicExtra } from './clinicInfo';
import { Hint, Seg } from './controls';
import {
  KIND_ABOUT, KIND_DAYS, KIND_IDS, KIND_TAB, MOTIFS, PHOTO_CHOICES, PLACEHOLDERS, SECTION_LAYOUTS, SUBJECT_DATE, copyLookToAll, freshKind, subjectHasOwnDate,
} from './designModel';
import type { DesignDoc, KindDesign, KindId } from './designModel';
import { buildTemplate, neededByReminder, planOffsetsOf } from './emailBuild';
import { EmailDesigner } from './EmailDesigner';
import { renderEmail } from './emailRender';
import type { AnyDoc, EmailSet } from './emailSet';

export interface DesignerPanelProps {
  doc: DesignDoc;
  onDoc: (doc: DesignDoc) => void;
  clinic: PublicClinic | undefined;
  /** The town and parking text of Údaje ordinace. */
  extra?: ClinicExtra;
  /** The days of all reminders (steps): the preview's days and the plan timeline come from them. */
  stepOffsets: number[];
  errors: Record<string, string>;
  onToast: (text: string) => void;
}

const dayLabel = (o: number): string => (o === 0 ? 'v den konce' : o < 0 ? `${-o} dní před` : `${o} dní po`);
const kindOfOffset = (o: number): KindId => (o < 0 ? 'before' : o === 0 ? 'on' : 'after');

/** The days a kind's preview can pretend to be at: the reminders of that kind, else typical ones. */
function dayOptions(kind: KindId, offsets: readonly number[]): number[] {
  if (kind === 'check') return KIND_DAYS.check;
  const own = planOffsetsOf(offsets).filter((o) => kindOfOffset(o) === kind);
  return own.length > 0 ? own : KIND_DAYS[kind];
}

/** The reminders as a set of the designer; `doc` is needed only to build the test e-mail. */
function reminderSet(offsets: readonly number[], docNow: () => DesignDoc): EmailSet {
  const planOffsets = offsets.length === 0 ? [-30, -7, 14] : [...offsets];
  const days = (kind: string) => dayOptions(kind as KindId, offsets);
  return {
    kinds: KIND_IDS, tab: KIND_TAB, about: KIND_ABOUT,
    motifs: () => MOTIFS, layouts: SECTION_LAYOUTS, photos: PHOTO_CHOICES, placeholders: PLACEHOLDERS,
    buttons: (section) => (section === 'dates' ? [{ section: 'button', title: 'Tlačítko „Vybrat termín“', textKey: 'text', optional: true }]
      : section === 'footer' ? [{ section: 'footer', title: 'Tlačítko „Navigovat“', textKey: 'nav' }] : []),
    ownerOf: (section) => (section === 'button' ? 'dates' : section),
    cases: (kind) => days(kind).map((o) => [o, dayLabel(o)] as const),
    caseLabel: 'Kolik dní',
    defaultCase: (kind) => { const o = days(kind); return o.includes(-30) ? -30 : (o[Math.floor((o.length - 1) / 2)] ?? 0); },
    fresh: (kind, logo) => freshKind(kind as KindId, logo),
    draw: (kind, design, { gender, which, info, images, dark, outline }) => renderEmail({
      kind: kind as KindId, design, mode: 'preview', data: sampleData(gender, which, info), clinicName: info.name, hours: info.hours.length > 0 ? info.hours : [[missingText('hours'), '']], mapsUrl: mapsUrlOf(info.address), address: info.address,
      origin: window.location.origin, images, planOffsets, nowOffset: which, dark, outline,
    }),
    needs: (kind, design) => neededByReminder(kind as KindId, design as KindDesign),
    testSend: async (kind, { which, info, images }) => {
      const ready = await buildTemplate(kind as KindId, {
        doc: docNow(), clinic: info, stepOffsets: [...offsets], origin: window.location.origin, images, upload: validityApi.uploadAsset,
      });
      return validityApi.testSend(
        { id: null, offsetDays: which, enabled: true, subject: ready.subject, bodyHtml: ready.bodyHtml },
        undefined, undefined,
        { kind: kind as KindId, subject: ready.subject, html: ready.html ?? '', plan: ready.plan ?? [] },
      );
    },
    copyLook: {
      label: 'Použít stejný vzhled pro všechny', done: 'Vzhled je teď stejný ve všech čtyřech e-mailech. Texty zůstaly každému vlastní.',
      run: (doc, from) => copyLookToAll(doc as DesignDoc, from as KindId),
    },
    subjectExtra: (kind, design, subject, edit) => (SUBJECT_DATE[kind as KindId] === undefined ? null : (
      <Box sx={{ mt: 1.5 }}>
        <Typography variant="body2" sx={{ mb: 0.75 }}>Datum konce platnosti v předmětu</Typography>
        <Seg label="Datum konce platnosti v předmětu" items={[['on', 'S datem'], ['off', 'Bez data']] as const} value={design.subjectDate === false ? 'off' : 'on'} onPick={(v) => edit((k) => { k.subjectDate = v === 'on'; })} />
        <Hint>{subjectHasOwnDate(design as KindDesign) ? 'Datum už máte přímo v textu předmětu, podruhé se nepřidá.' : `Pacient uvidí: ${subject}`}</Hint>
      </Box>
    )),
  };
}

export default function DesignerPanel({ doc, onDoc, clinic, extra, stepOffsets, errors, onToast }: DesignerPanelProps) {
  const offsetsKey = planOffsetsOf(stepOffsets).join(',');
  const set = useMemo(() => reminderSet(offsetsKey === '' ? [] : offsetsKey.split(',').map(Number), () => doc), [offsetsKey, doc]);
  return <EmailDesigner set={set} doc={doc} onDoc={(next: AnyDoc) => onDoc(next as DesignDoc)} clinic={clinic} extra={extra} errors={errors} onToast={onToast} />;
}
