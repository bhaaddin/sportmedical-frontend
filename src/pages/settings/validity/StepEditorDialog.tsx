/*
 * The text of one reminder, written like in Word: the subject and the text as visual boxes, the client's and the
 * clinic's details as chips ("Jméno", "Platnost do") that drop in where the caret is, and the e-mail as it goes out next to
 * it, refreshed as you type. No HTML anywhere. "Hotovo" hands the text back to the page (saved with the page's Uložit);
 * "Poslat zkušební e-mail" sends THIS text, saved or not.
 */
import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Tooltip, Typography } from '@mui/material';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link as RouterLink } from 'react-router-dom';
import { readPublicClinic } from '../../../api/clinicSettings';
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
  // The clinic's phone and e-mail come from Údaje ordinace; when they are empty the e-mail would show a gap.
  const clinic = useQuery({ queryKey: ['public-clinic'], queryFn: readPublicClinic, retry: false, staleTime: 60_000 });
  const missingClinic = clinic.data === undefined ? [] : [
    ...(/\{\{\s*klinika\.telefon\s*\}\}/.test(subject + body) && clinic.data.phone.trim() === '' ? ['telefon'] : []),
    ...(/\{\{\s*klinika\.email\s*\}\}/.test(subject + body) && clinic.data.email.trim() === '' ? ['e-mail'] : []),
  ];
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
    const timer = window.setTimeout(() => refresh({ subject, body }), PREVIEW_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [subject, body, look, refresh]);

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
                <HtmlPreview html={preview.html} height={phone ? 480 : 620} dark />
              </>
            ) : (
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>{previewMutation.isError ? 'Náhled se nepodařilo připravit.' : 'Připravuji náhled…'}</Typography>
            )}
            {previewMutation.error != null ? <Alert severity="warning" sx={{ mt: 1 }}>{errorText(previewMutation.error, t)}</Alert> : null}
            {missingClinic.length > 0 ? (
              <Alert
                severity="warning"
                sx={{ mt: 1 }}
                data-testid="clinic-data-missing"
                action={<Button component={RouterLink} to="/admin" size="small" sx={TARGET_SX}>Doplnit</Button>}
              >
                {`V Údajích ordinace chybí ${missingClinic.join(' a ')} – v e-mailu by zůstalo prázdné místo.`}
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
    </Dialog>
  );
}
