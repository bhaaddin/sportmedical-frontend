/*
 * Fill the clinic details a reminder uses right where they are missing, without leaving the half-written text.
 * Saves only the fields shown; the full screen stays one click away (Otevřít Údaje ordinace).
 */
import { useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from '@mui/material';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link as RouterLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { OPENING_HOURS_MAX_LENGTH, saveSettings } from '../../../api/clinicSettings';
import { errorText } from '../../../components/booking/errorText';
import { useIsPhone } from '../../../layout/useDevice';
import { TARGET_SX } from '../../../ui/shelf';
import { BAKED_FIELDS, CLINIC_FIELDS } from './clinicGaps';
import type { ClinicField } from './clinicGaps';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const PLACEHOLDER: Partial<Record<ClinicField, string>> = {
  name: 'Ordinace Příklad',
  address: 'Ulice 12, 140 00 Praha 4',
  city: 'Praha 4 · Michle',
  hours: 'Po–Pá 8:00–18:00 · So 8:00–12:00',
  parking: 'Parkování v garážích · metro C 5 minut pěšky',
  entrance: 'Vchod je z ulice Příkladná, druhé dveře vlevo',
};

export function ClinicDataDialog({ fields, onClose, onSaved }: { fields: ClinicField[]; onClose: () => void; onSaved: (message?: string) => void }) {
  const { t } = useTranslation();
  const phone = useIsPhone();
  const queryClient = useQueryClient();
  const shown = CLINIC_FIELDS.filter((f) => fields.includes(f.field));
  const [values, setValues] = useState<Record<string, string>>({});
  const value = (field: ClinicField) => values[field] ?? '';
  const emailBad = fields.includes('email') && value('email').trim() !== '' && !EMAIL.test(value('email').trim());
  /* Whatever is filled is saved; an empty field stays missing and is still listed afterwards. */
  const filled = shown.filter((f) => value(f.field).trim() !== '');
  const ready = filled.length > 0 && !emailBad;
  const newAddress = filled.some((f) => f.field === 'address');
  const redraws = filled.some((f) => BAKED_FIELDS.includes(f.field));

  const save = useMutation({
    mutationFn: async (): Promise<string | undefined> => {
      await saveSettings(Object.fromEntries(filled.map((f) => [f.settingKey, value(f.field).trim()])));
      if (!redraws) return undefined;
      // The saved e-mails carry the map, the initials and the hours of the clinic as they were: they are drawn again
      // (see refreshMap.ts). A failure here does not undo the save.
      try {
        const { refreshEmailMap, mapOutcomeText } = await import('./refreshMap');
        const outcome = await refreshEmailMap();
        return `Údaje ordinace uloženy. ${newAddress ? mapOutcomeText(outcome.map).text : 'Uložené e-maily je už mají.'}`;
      } catch {
        return 'Údaje ordinace uloženy. Uložené e-maily se ale nepodařilo překreslit – stane se to při dalším otevření této stránky.';
      }
    },
    onSuccess: async (message) => {
      await queryClient.invalidateQueries({ queryKey: ['public-clinic'] });
      await queryClient.invalidateQueries({ queryKey: ['validity', 'clinic-extra'] });
      onSaved(message);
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
              placeholder={PLACEHOLDER[f.field]}
              slotProps={f.field === 'hours' ? { htmlInput: { maxLength: OPENING_HOURS_MAX_LENGTH } } : undefined}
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
          {save.isPending ? (newAddress ? 'Ukládám a kreslím mapu…' : 'Ukládám…') : 'Uložit'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
