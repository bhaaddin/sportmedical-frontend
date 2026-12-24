/*
 * Fill the clinic details a reminder uses right where they are missing, without leaving the half-written text.
 * Saves only the fields shown; the full screen stays one click away (Otevřít Údaje ordinace).
 */
import { useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from '@mui/material';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link as RouterLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { saveSettings } from '../../../api/clinicSettings';
import { errorText } from '../../../components/booking/errorText';
import { useIsPhone } from '../../../layout/useDevice';
import { TARGET_SX } from '../../../ui/shelf';
import { CLINIC_FIELDS } from './clinicGaps';
import type { ClinicField } from './clinicGaps';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ClinicDataDialog({ fields, onClose, onSaved }: { fields: ClinicField[]; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const phone = useIsPhone();
  const queryClient = useQueryClient();
  const shown = CLINIC_FIELDS.filter((f) => fields.includes(f.field));
  const [values, setValues] = useState<Record<string, string>>({});
  const value = (field: ClinicField) => values[field] ?? '';
  const emailBad = fields.includes('email') && value('email').trim() !== '' && !EMAIL.test(value('email').trim());
  const ready = shown.every((f) => value(f.field).trim() !== '') && !emailBad;

  const save = useMutation({
    mutationFn: () => saveSettings(Object.fromEntries(shown.map((f) => [f.settingKey, value(f.field).trim()]))),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['public-clinic'] });
      onSaved();
    },
  });

  return (
    <Dialog open onClose={onClose} fullScreen={phone} fullWidth maxWidth="xs" aria-labelledby="clinic-data-title">
      <DialogTitle id="clinic-data-title">Doplnit údaje ordinace</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>Údaje se uloží do Údajů ordinace a doplní se do všech e-mailů.</Typography>
          {shown.map((f) => (
            <TextField
              key={f.field}
              label={f.label}
              value={value(f.field)}
              onChange={(e) => setValues((v) => ({ ...v, [f.field]: e.target.value }))}
              type={f.field === 'email' ? 'email' : f.field === 'phone' ? 'tel' : 'text'}
              error={f.field === 'email' && emailBad}
              helperText={f.field === 'email' && emailBad ? 'Zadejte celý e-mail, např. info@ordinace.cz' : ' '}
              autoFocus={f === shown[0]}
              fullWidth
            />
          ))}
          {save.error != null ? <Alert severity="error">{errorText(save.error, t)}</Alert> : null}
          <Button component={RouterLink} to="/admin" sx={{ ...TARGET_SX, alignSelf: 'flex-start' }}>Otevřít Údaje ordinace</Button>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose} sx={TARGET_SX}>Zrušit</Button>
        <Button variant="contained" disabled={!ready || save.isPending} onClick={() => save.mutate()} sx={TARGET_SX}>
          {save.isPending ? 'Ukládám…' : 'Uložit'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
