/*
 * Nobody is booked without an e-mail that works (the owner, 29. 12. 2026): the confirmation, every change and the reminder go
 * there. The missing or wrong one is put right in the place where the patient was picked, and the booking goes on.
 */
import { Suspense, lazy, useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Box } from '@mui/material';
import { checkPublicEmail } from '../../../api/publicContactCheck';
import { usePermission } from '../../../auth/usePermission';
import type { PatientCardData } from './patientCard';

/* Its own chunk: most patients have an e-mail that works, and the booking dialog opens without the form. */
const ContactEdit = lazy(() => import('../../patients/ContactEdit').then((m) => ({ default: m.ContactEdit })));

/* The box itself says what is wrong with the address; the sentence above it says what to do. */
const SAYS = {
  missing: { fix: 'Pacient nemá zadaný e-mail. Před objednáním ho prosím doplňte.', ask: 'Pacient nemá zadaný e-mail, proto ho nelze objednat.' },
  wrong: { fix: 'Před objednáním prosím opravte e-mail pacienta.', ask: 'E-mail pacienta není ve správném formátu, proto ho nelze objednat.' },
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
        {mayEdit ? SAYS[problem].fix : `${SAYS[problem].ask} K úpravě pacienta nemáte oprávnění, požádejte správce.`}
      </Alert>
      {mayEdit ? (
        <Box sx={{ mt: 2 }}><Suspense fallback={null}>
          <ContactEdit
            patientId={patientId}
            email={email}
            phone={card.phone ?? ''}
            why={problem === 'missing' ? 'Nový kontakt' : 'Překlep'}
            onSaved={() => {}}
            onCancel={onBack}
          />
        </Suspense></Box>
      ) : null}
    </Box>
  );
}
