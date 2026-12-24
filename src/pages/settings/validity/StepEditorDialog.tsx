/*
 * The text of one reminder, written like in Word: the subject and the text as visual boxes, the client's and the
 * clinic's details as chips ("Jméno", "Platnost do") that drop in where the caret is, and the e-mail as it goes out next to
 * it, refreshed as you type. No HTML anywhere. "Hotovo" hands the text back to the page (saved with the page's Uložit);
 * "Poslat zkušební e-mail" sends THIS text, saved or not.
 */
import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Tooltip, Typography } from '@mui/material';
import { useMutation, useQuery } from '@tanstack/react-query';
import { readPublicClinic } from '../../../api/clinicSettings';
import { usePermission } from '../../../auth/usePermission';
import { ClinicDataDialog } from './ClinicDataDialog';
import { CLINIC_FIELDS, markMissing, missingClinicFields } from './clinicGaps';
import type { ClinicField } from './clinicGaps';
import { useTranslation } from 'react-i18next';
import { validityApi } from '../../../api/validity';
import type { EmailLook, RenderedStep, ValiditySteps, ValidityStep } from '../../../api/validity';
import { errorText } from '../../../components/booking/errorText';
import { HtmlPreview } from '../../../components/messages/HtmlPreview';
import { useIsPhone } from '../../../layout/useDevice';
import { TARGET_SX } from '../../../ui/shelf';
import { offsetText } from '../../validity/validityModel';
import { RichTextEditor } from '../messages/RichTextEditor';
import type { RichTextHandle } from '../messages/RichTextEditor';
import { placeholderLabel } from '../messages/richText';
import type { PlaceholderInfo } from '../messages/richText';

const PREVIEW_DELAY_MS = 600;

export function placeholdersOf(list: ValiditySteps['placeholders']): PlaceholderInfo[] {
  return list.map((p) => ({ key: p.key, description: p.label, sample: p.sample }));
}

interface Props {
  step: ValidityStep;
  placeholders: PlaceholderInfo[];
  look: EmailLook;
  onApply: (subject: string, bodyHtml: string) => void;
  onClose: () => void;
  onToast: (text: string) => void;
}

export function StepEditorDialog({ step, placeholders, look, onApply, onClose, onToast }: Props) {
  const { t } = useTranslation();
  const phone = useIsPhone();
  const [subject, setSubject] = useState(step.subject);
  const [body, setBody] = useState(step.bodyHtml);
  // Clinic details come from Údaje ordinace; an empty one shows red in the preview and can be filled right here.
  const clinic = useQuery({ queryKey: ['public-clinic'], queryFn: readPublicClinic, retry: false, staleTime: 60_000 });
  const missing = missingClinicFields(subject + body, clinic.data);
  const missingKey = missing.join(',');
  const [filling, setFilling] = useState<ClinicField[] | null>(null);
  // Údaje ordinace are the owner's and administrator's (settings.clinic.manage); others are told whom to ask.
  const mayFill = usePermission('settings.clinic.manage');
  const fill = () => { if (mayFill) setFilling(missing); };
  const [preview, setPreview] = useState<RenderedStep | null>(null);
  const subjectRef = useRef<RichTextHandle | null>(null);
  const bodyRef = useRef<RichTextHandle | null>(null);
  const lastBox = useRef<'subject' | 'body'>('body');

  const previewMutation = useMutation({
    mutationFn: (draft: { subject: string; body: string }) => validityApi.preview({ ...step, subject: draft.subject, bodyHtml: draft.body }, look),
    onSuccess: setPreview,
  });
  const test = useMutation({
    mutationFn: () => validityApi.testSend({ ...step, subject, bodyHtml: body }, look),
    onSuccess: (result) => onToast(`Zkušební e-mail odeslán na ${result.sentTo}.`),
  });

  const { mutate: refresh } = previewMutation;
  useEffect(() => {
    if (subject.trim() === '' || body.trim() === '') return undefined;
    const draft = markMissing(subject, body, missingKey === '' ? [] : (missingKey.split(',') as ClinicField[]));
    const timer = window.setTimeout(() => refresh(draft), PREVIEW_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [subject, body, look, refresh, missingKey]);

  const insert = (key: string) => (lastBox.current === 'subject' ? subjectRef : bodyRef).current?.insertPlaceholder(key);
  const complete = subject.trim() !== '' && body.trim() !== '';

  return (
    <Dialog open onClose={onClose} fullScreen={phone} fullWidth maxWidth="xl" aria-labelledby="validity-step-title">
      <DialogTitle id="validity-step-title">{`Text e-mailu: ${offsetText(step.offsetDays)}`}</DialogTitle>
      <DialogContent dividers>
        <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: '1fr', lg: 'minmax(0,1fr) minmax(0,1fr)' }, alignItems: 'start' }}>
          <Stack spacing={2}>
            {test.error != null ? <Alert severity="error">{errorText(test.error, t)}</Alert> : null}
            <RichTextEditor ref={subjectRef} label="Předmět" value={subject} onChange={setSubject} placeholders={placeholders} singleLine onFocus={() => { lastBox.current = 'subject'; }} />
            <RichTextEditor ref={bodyRef} label="Text" value={body} onChange={setBody} placeholders={placeholders} onFocus={() => { lastBox.current = 'body'; }} />
            {placeholders.length > 0 ? (
              <Box>
                <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>Vložit údaj</Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mb: 1 }}>Klikněte a údaj se doplní za každého klienta zvlášť.</Typography>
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
          <Box sx={{ position: { lg: 'sticky' }, top: { lg: 0 } }}>
            <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>Takhle e-mail přijde</Typography>
            {preview !== null ? (
              <>
                <Typography variant="body2" sx={{ mb: 1, color: 'text.secondary' }}>Předmět: <b>{preview.subject}</b></Typography>
                <HtmlPreview html={preview.html} height={phone ? 480 : 620} dark onMarkClick={mayFill ? fill : undefined} />
              </>
            ) : (
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>{previewMutation.isError ? 'Náhled se nepodařilo připravit.' : 'Připravuji náhled…'}</Typography>
            )}
            {previewMutation.error != null ? <Alert severity="warning" sx={{ mt: 1 }}>{errorText(previewMutation.error, t)}</Alert> : null}
            {missing.length > 0 ? (
              <Alert severity="error" sx={{ mt: 1 }} data-testid="clinic-data-missing">
                <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>V e-mailu chybí:</Typography>
                <Stack spacing={0.5}>
                  {CLINIC_FIELDS.filter((f) => missing.includes(f.field)).map((f) => (mayFill ? (
                    <Button
                      key={f.field}
                      size="small"
                      color="error"
                      onClick={fill}
                      sx={{ ...TARGET_SX, justifyContent: 'flex-start', textAlign: 'left' }}
                    >
                      {`${f.missing} – doplnit`}
                    </Button>
                  ) : (
                    <Typography key={f.field} variant="body2">{f.missing}</Typography>
                  )))}
                  {!mayFill ? <Typography variant="body2" sx={{ mt: 0.5 }}>Doplnit je může majitel nebo správce v Údajích ordinace.</Typography> : null}
                </Stack>
              </Alert>
            ) : null}
          </Box>
        </Box>
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap', gap: 1, px: 3, py: 2 }}>
        <Button variant="outlined" disabled={test.isPending || !complete} onClick={() => test.mutate()} sx={TARGET_SX}>
          {test.isPending ? 'Odesílám…' : 'Poslat zkušební e-mail'}
        </Button>
        <Box sx={{ flexGrow: 1 }} />
        <Button onClick={onClose} sx={TARGET_SX}>Zrušit</Button>
        <Button variant="contained" disabled={!complete} onClick={() => onApply(subject, body)} sx={TARGET_SX}>Hotovo</Button>
      </DialogActions>
      {filling !== null ? (
        <ClinicDataDialog
          fields={filling}
          onClose={() => setFilling(null)}
          onSaved={() => { setFilling(null); onToast('Údaje ordinace uloženy.'); }}
        />
      ) : null}
    </Dialog>
  );
}
