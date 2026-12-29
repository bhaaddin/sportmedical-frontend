/*
 * The desk corrects a patient's e-mail and telephone (the owner, 29. 12. 2026: a wrong address that was already stored could be
 * corrected only by the patient). One form for the window of a booking and for the patient's card.
 *
 * Only what was changed is sent, so a telephone can be corrected while the right e-mail is still being found out. The server
 * judges the new address and records who changed it and why.
 */
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { Alert, Box, Button, Dialog, DialogContent, DialogTitle, Stack, TextField, Typography } from '@mui/material';
import type { DayAppointment } from '../../api/bookingContracts';
import { patientIdentityApi, type ContactChange } from '../../api/patientIdentity';
import { usePermission } from '../../auth/usePermission';
import { formatPragueTime } from '../../utils/time';
import { ConfirmationAgain, confirmable } from '../booking/ConfirmationAgain';
import FormField from '../registration/FormField';
import { EmailTextField } from '../ui/EmailTextField';
import { PhoneField } from '../ui/PhoneField';
import { shortDay } from './patientActivity';

export const EDIT_CONTACTS = 'Upravit e-mail a telefon';
const REASONS = ['Překlep', 'Nový kontakt'];

const digits = (phone: string): string => phone.replace(/[^+\d]/g, '');

/** The refusal under its own box, or one sentence for the whole form. The server's general sentence is not worth showing. */
function refusalOf(error: unknown): { email?: string; phone?: string; general?: string } {
  if (!isAxiosError(error) || error.response === undefined) return { general: 'Server neodpovídá. Zkuste to prosím znovu.' };
  const { status, data } = error.response;
  const errors = ((data as { errors?: Record<string, string[]> } | undefined)?.errors) ?? {};
  if (errors['email'] || errors['phone']) return { ...(errors['email'] ? { email: errors['email'][0] } : {}), ...(errors['phone'] ? { phone: errors['phone'][0] } : {}) };
  if (status === 403) return { general: 'K úpravě pacienta nemáte oprávnění.' };
  if (status === 409) return { general: 'Pacienta právě upravil někdo jiný. Zkuste to prosím znovu.' };
  return { general: 'Změnu se nepodařilo uložit. Zkontrolujte údaje a zkuste to znovu.' };
}

export interface ContactEditProps {
  patientId: string;
  email: string;
  phone: string;
  /** With the new e-mail when that is what changed: a confirmation can be sent to it. */
  onSaved: (newEmail: string | null) => void;
  onCancel: () => void;
  /** The reason to start with, where the screen knows it. */
  why?: string;
}

export function ContactEdit({ patientId, email, phone, onSaved, onCancel, why = '' }: ContactEditProps) {
  const client = useQueryClient();
  const [nextEmail, setNextEmail] = useState(email);
  const [nextPhone, setNextPhone] = useState(phone);
  const [reason, setReason] = useState(why);
  const [refused, setRefused] = useState(false);

  const change: ContactChange = {
    ...(nextEmail.trim() !== email.trim() ? { email: nextEmail.trim() } : {}),
    ...(digits(nextPhone) !== digits(phone) ? { phone: digits(nextPhone) } : {}),
  };
  const save = useMutation({
    mutationFn: () => patientIdentityApi.updateContacts(patientId, change, reason),
    onSuccess: async () => {
      await Promise.all([['patient', patientId], ['patient-card', patientId], ['patient-profile', patientId], ['patient-audit', patientId], ['patients']]
        .map((queryKey) => client.invalidateQueries({ queryKey })));
      onSaved(change.email || null);
    },
  });
  const refusal = save.error ? refusalOf(save.error) : {};
  const changed = change.email !== undefined || change.phone !== undefined;
  const removed = [change.email === '' ? 'E-mail' : null, change.phone === '' ? 'Telefon' : null].filter(Boolean).join(' a ');

  return (
    <Box
      component="form"
      noValidate
      data-testid="contact-edit"
      onSubmit={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (changed && reason.trim() !== '' && !save.isPending && !(refused && change.email !== undefined)) save.mutate();
      }}
    >
      <Stack spacing={2}>
        <FormField label="E-mail">
          {(id) => (
            <EmailTextField
              id={id}
              fullWidth
              autoFocus
              askOnOpen
              value={nextEmail}
              onChange={(next) => { setNextEmail(next); save.reset(); }}
              onRefusedChange={setRefused}
              disabled={save.isPending}
              error={refusal.email !== undefined}
              helperText={refusal.email}
            />
          )}
        </FormField>
        <FormField label="Telefon">
          {(id) => (
            <PhoneField
              id={id}
              value={nextPhone}
              onChange={(next) => { setNextPhone(next); save.reset(); }}
              disabled={save.isPending}
              error={refusal.phone !== undefined}
              helperText={refusal.phone}
              showCountryNote={false}
            />
          )}
        </FormField>
        <Box>
          <FormField label="Důvod změny" required>
            {(id) => (
              <TextField
                id={id}
                required
                fullWidth
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                disabled={save.isPending}
                slotProps={{ htmlInput: { maxLength: 500 } }}
              />
            )}
          </FormField>
          <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
            {REASONS.map((text) => (
              <Button key={text} size="small" variant="outlined" disabled={save.isPending} onClick={() => setReason(text)} sx={{ minHeight: 44 }}>{text}</Button>
            ))}
          </Stack>
        </Box>
        {removed !== '' ? <Alert severity="warning">{removed} se z karty pacienta odstraní.</Alert> : null}
        {refusal.general !== undefined ? <Alert severity="error">{refusal.general}</Alert> : null}
        <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>
          Další e-maily půjdou na novou adresu.
        </Typography>
        <Stack direction="row" spacing={1.25} sx={{ justifyContent: 'flex-end', '& .MuiButton-root': { minHeight: 46 } }}>
          <Button variant="outlined" onClick={onCancel} disabled={save.isPending}>Zpět</Button>
          <Button type="submit" variant="contained" disabled={!changed || reason.trim() === '' || save.isPending || (refused && change.email !== undefined)}>
            {save.isPending ? 'Ukládám…' : 'Uložit změnu'}
          </Button>
        </Stack>
      </Stack>
    </Box>
  );
}

export interface ContactEditButtonProps extends Omit<ContactEditProps, 'onCancel' | 'onSaved' | 'why'> {
  /** The bookings of the coming two months, of any patient; null when they could not be read. */
  bookings: readonly DayAppointment[] | null;
  onSaved: () => void;
}

/** The same form behind a button, for a screen that has no place of its own for it. A new e-mail offers the confirmations. */
export function ContactEditButton({ bookings, onSaved, ...contact }: ContactEditButtonProps) {
  const mayConfirm = usePermission('bookings.edit');
  const [open, setOpen] = useState(false);
  const [newEmail, setNewEmail] = useState<string | null>(null);
  const close = () => setOpen(false);
  const own = (bookings ?? [])
    .filter((a) => a.patientId === contact.patientId && confirmable(a))
    .sort((a, b) => Date.parse(a.startUtc) - Date.parse(b.startUtc));

  return (
    <>
      <Button size="small" variant="outlined" onClick={() => { setNewEmail(null); setOpen(true); }}>{EDIT_CONTACTS}</Button>
      <Dialog open={open} onClose={close} maxWidth="xs" fullWidth>
        <DialogTitle>{newEmail === null ? EDIT_CONTACTS : 'E-mail je uložený'}</DialogTitle>
        <DialogContent>
          <Box sx={{ pt: 1 }}>
            {newEmail === null ? (
              <ContactEdit {...contact} onCancel={close} onSaved={(saved) => { onSaved(); if (saved !== null && mayConfirm) setNewEmail(saved); else close(); }} />
            ) : (
              <Stack spacing={2}>
                <Typography sx={{ overflowWrap: 'anywhere' }}>
                  {own.length > 0 ? `Poslat potvrzení rezervace na ${newEmail}?`
                    : bookings === null ? 'Rezervace pacienta se nepodařilo načíst. Potvrzení pošlete z kalendáře.'
                      : 'V příštích dvou měsících pacient žádnou rezervaci nemá. Potvrzení pozdější rezervace pošlete z kalendáře.'}
                </Typography>
                {own.map((a) => (
                  <Box key={a.id}>
                    <Typography sx={{ fontWeight: 700, mb: 0.75 }}>
                      {shortDay(a.startUtc)} v {formatPragueTime(a.startUtc)}{a.activityName === '' ? '' : `, ${a.activityName}`}
                    </Typography>
                    <ConfirmationAgain calendarId={a.calendarId!} appointmentId={a.id} email={newEmail} variant="contained" />
                  </Box>
                ))}
                <Button variant="outlined" onClick={close} sx={{ alignSelf: 'flex-end', minHeight: 46 }}>Hotovo</Button>
              </Stack>
            )}
          </Box>
        </DialogContent>
      </Dialog>
    </>
  );
}
