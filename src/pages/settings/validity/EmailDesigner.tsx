/*
 * The reminder e-mail in one place: three texts (before the end of validity, on the day, after it) picked with a switch,
 * one look for all of them, and the e-mail drawn next to it exactly as that kind goes out. Each reminder only says WHEN;
 * what it says comes from here. Written like in Word: chips for the client's details, no HTML. A clinic detail the text
 * uses but Údaje ordinace leave empty shows red in the preview and can be filled on the spot.
 */
import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Chip, Stack, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from '@mui/material';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { readPublicClinic } from '../../../api/clinicSettings';
import { TEMPLATE_KINDS, validityApi } from '../../../api/validity';
import type { EmailLook, RenderedStep, TemplateKind, ValidityTemplate, ValidityTemplates } from '../../../api/validity';
import { usePermission } from '../../../auth/usePermission';
import { errorText } from '../../../components/booking/errorText';
import { HtmlPreview } from '../../../components/messages/HtmlPreview';
import { MUTED_SX, TARGET_SX } from '../../../ui/shelf';
import { offsetText } from '../../validity/validityModel';
import { RichTextEditor } from '../messages/RichTextEditor';
import type { RichTextHandle } from '../messages/RichTextEditor';
import { placeholderLabel } from '../messages/richText';
import type { PlaceholderInfo } from '../messages/richText';
import { ClinicDataDialog } from './ClinicDataDialog';
import { CLINIC_FIELDS, markMissing, missingClinicFields } from './clinicGaps';
import type { ClinicField } from './clinicGaps';
import { LookFields } from './LookEditor';
import { isHex, KIND_LABEL, kindOf, LOOK_COLORS, sampleOffset } from './validityModel';

const PREVIEW_DELAY_MS = 600;

export function placeholdersOf(list: ValidityTemplates['placeholders']): PlaceholderInfo[] {
  return list.map((p) => ({ key: p.key, description: p.label, sample: p.sample }));
}

interface Props {
  templates: ValidityTemplate[];
  onTemplate: (kind: TemplateKind, change: Partial<Pick<ValidityTemplate, 'subject' | 'bodyHtml'>>) => void;
  placeholders: PlaceholderInfo[];
  look: EmailLook;
  originalLook: EmailLook;
  onLook: (patch: Partial<EmailLook>) => void;
  /** The days of every reminder, to say which reminders use which text and to pick the preview's sample day. */
  offsets: number[];
  errors: Record<string, string>;
  onToast: (text: string) => void;
}

export function EmailDesigner({ templates, onTemplate, placeholders, look, originalLook, onLook, offsets, errors, onToast }: Props) {
  const { t } = useTranslation();
  const [kind, setKind] = useState<TemplateKind>('before');
  const [wide, setWide] = useState(true);
  const [preview, setPreview] = useState<RenderedStep | null>(null);
  const [filling, setFilling] = useState<ClinicField[] | null>(null);
  const subjectRef = useRef<RichTextHandle | null>(null);
  const bodyRef = useRef<RichTextHandle | null>(null);
  const lastBox = useRef<'subject' | 'body'>('body');

  const tpl = templates.find((x) => x.kind === kind) ?? { kind, subject: '', bodyHtml: '' };
  const sample = sampleOffset(kind, offsets);
  const users = offsets.filter((o) => kindOf(o) === kind).sort((a, b) => a - b);

  const clinic = useQuery({ queryKey: ['public-clinic'], queryFn: readPublicClinic, retry: false, staleTime: 60_000 });
  const missing = missingClinicFields(tpl.subject + tpl.bodyHtml, clinic.data);
  const missingKey = missing.join(',');
  // Údaje ordinace are the owner's and administrator's (settings.clinic.manage); others are told whom to ask.
  const mayFill = usePermission('settings.clinic.manage');
  const fill = () => { if (mayFill) setFilling(missing); };

  const previewMutation = useMutation({
    mutationFn: (args: { subject: string; body: string; look: EmailLook }) =>
      validityApi.preview({ id: null, offsetDays: sample, enabled: true, subject: args.subject, bodyHtml: args.body }, args.look),
    onSuccess: setPreview,
  });
  const test = useMutation({
    mutationFn: () => validityApi.testSend({ id: null, offsetDays: sample, enabled: true, subject: tpl.subject, bodyHtml: tpl.bodyHtml }, look),
    onSuccess: (result) => onToast(`Zkušební e-mail odeslán na ${result.sentTo}.`),
  });

  const complete = tpl.subject.trim() !== '' && tpl.bodyHtml.trim() !== '';
  const colorsOk = LOOK_COLORS.every((c) => isHex(look[c.key]));
  const lookJson = JSON.stringify(look);
  const { mutate: refresh } = previewMutation;
  useEffect(() => {
    if (!complete || !colorsOk) return undefined;
    const draft = markMissing(tpl.subject, tpl.bodyHtml, missingKey === '' ? [] : (missingKey.split(',') as ClinicField[]));
    const timer = window.setTimeout(() => refresh({ ...draft, look: JSON.parse(lookJson) as EmailLook }), PREVIEW_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [tpl.subject, tpl.bodyHtml, complete, colorsOk, lookJson, missingKey, sample, refresh]);

  const insert = (key: string) => (lastBox.current === 'subject' ? subjectRef : bodyRef).current?.insertPlaceholder(key);

  return (
    <Stack spacing={2.5}>
      <Box>
        <ToggleButtonGroup
          exclusive
          value={kind}
          onChange={(_, v: TemplateKind | null) => { if (v !== null) { setKind(v); setPreview(null); } }}
          aria-label="Který e-mail"
          sx={{ flexWrap: 'wrap' }}
        >
          {TEMPLATE_KINDS.map((k) => (
            <ToggleButton key={k} value={k} sx={{ minHeight: 44, px: 2, textTransform: 'none', fontWeight: 650 }}>
              {KIND_LABEL[k]}
              {errors[`template.${k}`] !== undefined ? <Box component="span" sx={{ color: 'error.main', ml: 0.75 }}>!</Box> : null}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <Typography variant="body2" sx={{ ...MUTED_SX, mt: 1 }} data-testid="kind-users">
          {users.length === 0
            ? 'Tento e-mail zatím žádná připomínka nepoužívá.'
            : `Pošle se u připomínek: ${users.map((o) => offsetText(o)).join(', ')}.`}
        </Typography>
        {errors[`template.${kind}`] !== undefined ? <Alert severity="warning" sx={{ mt: 1 }}>{errors[`template.${kind}`]}</Alert> : null}
      </Box>

      <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: '1fr', lg: 'minmax(0,1fr) minmax(0,1fr)' }, alignItems: 'start' }}>
        <Stack spacing={3} sx={{ minWidth: 0 }}>
          <Stack spacing={2} key={kind}>
            <RichTextEditor ref={subjectRef} label="Předmět" value={tpl.subject} onChange={(v) => onTemplate(kind, { subject: v })} placeholders={placeholders} singleLine onFocus={() => { lastBox.current = 'subject'; }} />
            <RichTextEditor ref={bodyRef} label="Text" value={tpl.bodyHtml} onChange={(v) => onTemplate(kind, { bodyHtml: v })} placeholders={placeholders} onFocus={() => { lastBox.current = 'body'; }} />
            {placeholders.length > 0 ? (
              <Box>
                <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>Vložit údaj</Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mb: 1 }}>
                  Klikněte a údaj se doplní za každého klienta zvlášť. „Kdy končí platnost“ napíše podle připomínky „za 30 dní“, „za týden“, „dnes“ nebo „před dvěma týdny“.
                </Typography>
                <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
                  {placeholders.map((p) => (
                    <Tooltip key={p.key} describeChild title={p.sample ? `Např.: ${p.sample}` : ''}>
                      <Chip
                        label={placeholderLabel(p.key, p.description)}
                        color="primary"
                        variant="outlined"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => insert(p.key)}
                        sx={{ cursor: 'pointer', minHeight: 44 }}
                      />
                    </Tooltip>
                  ))}
                </Stack>
              </Box>
            ) : null}
          </Stack>

          <Box>
            <Typography sx={{ fontWeight: 700, mb: 0.5 }}>Vzhled</Typography>
            <Typography variant="body2" sx={{ ...MUTED_SX, mb: 2 }}>Stejný pro všechny tři e-maily.</Typography>
            <LookFields look={look} original={originalLook} onChange={onLook} errors={errors} />
          </Box>
        </Stack>

        <Box sx={{ minWidth: 0, position: { lg: 'sticky' }, top: { lg: 0 } }}>
          <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 1, mb: 1, flexWrap: 'wrap' }}>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>{`Takhle přijde e-mail „${KIND_LABEL[kind]}“`}</Typography>
            <ToggleButtonGroup size="small" exclusive value={wide ? 'wide' : 'narrow'} onChange={(_, v: string | null) => { if (v !== null) setWide(v === 'wide'); }} aria-label="Šířka náhledu">
              <ToggleButton value="narrow" sx={{ minHeight: 44, px: 2 }}>Telefon</ToggleButton>
              <ToggleButton value="wide" sx={{ minHeight: 44, px: 2 }}>Počítač</ToggleButton>
            </ToggleButtonGroup>
          </Stack>
          <Typography variant="caption" sx={{ ...MUTED_SX, display: 'block', mb: 1 }}>{`Ukázka pro připomínku ${offsetText(sample)}, s vymyšleným klientem.`}</Typography>
          {preview !== null ? (
            <>
              <Typography variant="body2" sx={{ mb: 1, color: 'text.secondary' }}>Předmět: <b>{preview.subject}</b></Typography>
              <Box data-testid="look-preview" sx={{ mx: 'auto', width: '100%', maxWidth: wide ? '100%' : 375 }}>
                <HtmlPreview html={preview.html} title="Náhled e-mailu" height={600} dark onMarkClick={mayFill ? fill : undefined} />
              </Box>
            </>
          ) : (
            <Typography variant="body2" sx={MUTED_SX}>{previewMutation.isError ? 'Náhled se nepodařilo připravit.' : complete ? 'Připravuji náhled…' : 'Doplňte předmět i text.'}</Typography>
          )}
          {previewMutation.error != null ? <Alert severity="warning" sx={{ mt: 1 }}>{errorText(previewMutation.error, t)}</Alert> : null}
          {missing.length > 0 ? (
            <Alert severity="error" sx={{ mt: 1 }} data-testid="clinic-data-missing">
              <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>V e-mailu chybí:</Typography>
              <Stack spacing={0.5}>
                {CLINIC_FIELDS.filter((f) => missing.includes(f.field)).map((f) => (mayFill ? (
                  <Button key={f.field} size="small" color="error" onClick={fill} sx={{ ...TARGET_SX, justifyContent: 'flex-start', textAlign: 'left' }}>
                    {`${f.missing} – doplnit`}
                  </Button>
                ) : (
                  <Typography key={f.field} variant="body2">{f.missing}</Typography>
                )))}
                {!mayFill ? <Typography variant="body2" sx={{ mt: 0.5 }}>Doplnit je může majitel nebo správce v Údajích ordinace.</Typography> : null}
              </Stack>
            </Alert>
          ) : null}
          {test.error != null ? <Alert severity="error" sx={{ mt: 1 }}>{errorText(test.error, t)}</Alert> : null}
          <Button variant="outlined" disabled={test.isPending || !complete} onClick={() => test.mutate()} sx={{ ...TARGET_SX, mt: 1.5 }}>
            {test.isPending ? 'Odesílám…' : 'Poslat zkušební e-mail'}
          </Button>
        </Box>
      </Box>

      {filling !== null ? (
        <ClinicDataDialog fields={filling} onClose={() => setFilling(null)} onSaved={() => { setFilling(null); onToast('Údaje ordinace uloženy.'); }} />
      ) : null}
    </Stack>
  );
}
