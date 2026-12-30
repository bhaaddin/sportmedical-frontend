/*
 * "Poslat potvrzení znovu" (the owner, 29. 12. 2026): after a wrong e-mail is corrected, or when the patient says that nothing
 * arrived. One button that says where the confirmation goes and what became of it; it stands in the window of a booking and
 * under a corrected e-mail on the patient's card.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import { appointmentsApi } from '../../api/appointments';
import type { DayAppointment } from '../../api/bookingContracts';
import { errorText } from './errorText';

export const SEND_CONFIRMATION_AGAIN = 'Poslat potvrzení znovu';

const NOT_SENT: Record<string, string> = {
  no_email: 'Pacient nemá zadaný e-mail. Nejdříve ho prosím doplňte.',
  clinic_details_missing: 'V Údajích ordinace chybí údaje, které e-mail obsahuje. Dokud je nedoplníte, e-mail se neodešle.',
  wrong_email: 'E-mail pacienta není ve správném formátu. Nejdříve ho prosím opravte.',
  no_patient: 'Rezervace nemá pacienta, není komu potvrzení poslat.',
  just_sent: 'Potvrzení odešlo před chvílí. Znovu ho můžete poslat za minutu.',
  switched_off: 'Potvrzení rezervace je vypnuté v Nastavení, Komunikace.',
};

/** Only a booking still to come and not begun has a confirmation to send. */
export const confirmable = (a: Pick<DayAppointment, 'status' | 'startUtc' | 'calendarId'>): boolean =>
  a.calendarId !== null && (a.status === 0 || a.status === 1) && Date.parse(a.startUtc) > Date.now();

export interface ConfirmationAgainProps {
  calendarId: string;
  appointmentId: string;
  email: string;
  /** Beside other quiet buttons, or the thing to do now. */
  variant?: 'text' | 'contained';
  /** The question it stands under, in a frame of its own; the answer takes the place of both. */
  ask?: string;
}

export function ConfirmationAgain({ calendarId, appointmentId, email, variant = 'text', ask }: ConfirmationAgainProps) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const send = useMutation({
    mutationFn: () => appointmentsApi.sendConfirmationAgain(calendarId, appointmentId),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['appointment', calendarId, appointmentId] });
      void client.invalidateQueries({ queryKey: ['appointment-history', calendarId, appointmentId] });
    },
  });

  if (send.data?.patientNotified) return <Alert severity="success">Potvrzení odchází na {email}.</Alert>;
  const why = send.error ? errorText(send.error, t)
    : send.data ? NOT_SENT[send.data.reason ?? ''] ?? 'Potvrzení se nepodařilo odeslat. Zkuste to prosím znovu.' : null;

  const offer = (
    <Stack spacing={1} sx={{ alignItems: 'flex-start' }}>
      <Button size="small" variant={variant} disabled={send.isPending} onClick={() => send.mutate()} sx={{ minHeight: 44 }}>
        {send.isPending ? 'Odesílám…' : SEND_CONFIRMATION_AGAIN}
      </Button>
      {why !== null ? <Box sx={{ width: '100%' }}><Alert severity="warning">{why}</Alert></Box> : null}
    </Stack>
  );
  return ask === undefined ? offer : (
    <Alert severity="info" sx={{ '& .MuiAlert-message': { flex: 1 } }}>
      <Typography sx={{ mb: 1, fontSize: 15 }}>{ask}</Typography>
      {offer}
    </Alert>
  );
}
