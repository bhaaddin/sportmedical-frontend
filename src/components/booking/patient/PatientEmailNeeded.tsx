/*
 * Nobody is booked without an e-mail that works (the owner, 29. 12. 2026): the confirmation, every change and the reminder go
 * there. The missing or wrong one is put right in the place where the patient was picked, and the booking goes on.
 */
import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Box } from '@mui/material';
import { checkPublicEmail } from '../../../api/publicContactCheck';
import { usePermission } from '../../../auth/usePermission';
import { ContactEdit } from '../../patients/ContactEdit';
import type { PatientCardData } from './patientCard';

const SAYS = {
  missing: 'Pacient nemá e-mail, nic by mu nepřišlo. Doplňte ho, pak ho objednáte.',
  wrong: 'E-mail pacienta je špatně, nic by mu nepřišlo. Opravte ho, pak ho objednáte.',
} as const;

export interface PatientEmailNeededProps {
  patientId: string;
  card: PatientCardData;
  /** False while the patient cannot be booked because of the e-mail. */
  onReady: (ready: boolean) => void;
  /** Leaves this patient for another one. */
  onBack: () => void;
}

export function PatientEmailNeeded({ patientId, card, onReady, onBack }: PatientEmailNeededProps) {
  const mayEdit = usePermission('patients.edit');
  const email = card.email ?? '';
  /* A server that does not answer stops nobody here: it judges the address again when the booking is saved. */
  const check = useQuery({
    queryKey: ['email-check', email],
    queryFn: () => checkPublicEmail(email),
    enabled: email !== '',
    staleTime: 60_000,
    retry: false,
  });
  const problem = email === '' ? 'missing' : check.data?.parses === false ? 'wrong' : null;

  const report = useRef(onReady);
  useEffect(() => {
    report.current = onReady;
  });
  useEffect(() => {
    report.current(problem === null);
    return () => report.current(true);
  }, [problem]);

  if (problem === null) return null;
  return (
    <Box sx={{ mt: 1.5 }}>
      <Alert severity="error">
        {SAYS[problem]}
        {mayEdit ? null : ' K úpravě pacienta nemáte oprávnění, požádejte správce.'}
      </Alert>
      {mayEdit ? (
        <Box sx={{ mt: 2 }}>
          <ContactEdit
            patientId={patientId}
            email={email}
            phone={card.phone ?? ''}
            why={problem === 'missing' ? 'Nový kontakt' : 'Překlep'}
            onSaved={() => {}}
            onCancel={onBack}
          />
        </Box>
      ) : null}
    </Box>
  );
}
