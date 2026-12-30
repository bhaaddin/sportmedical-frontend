/*
 * "V e-mailu chybí": the clinic details an e-mail shows and nobody has filled in, each with a button that fills them in on
 * the spot. Used by the editor in Nastavení and wherever an e-mail is sent by hand; until they are there, nothing is sent.
 */
import { Suspense, lazy, useState } from 'react';
import { Alert, Button, Stack, Typography } from '@mui/material';
import { usePermission } from '../../../auth/usePermission';
import { TARGET_SX } from '../../../ui/shelf/shelfStyle';
import { CLINIC_FIELDS, fieldsOfPlaceholders } from './clinicGaps';
import type { ClinicField } from './clinicGaps';

const ClinicDataDialog = lazy(() => import('./ClinicDataDialog').then((m) => ({ default: m.ClinicDataDialog })));

export function MissingDetails({ missing, onSaved }: { missing: readonly ClinicField[]; onSaved: (message: string) => void }) {
  const mayFill = usePermission('settings.clinic.manage');
  const [filling, setFilling] = useState<ClinicField[] | null>(null);
  return (
    <>
      {missing.length > 0 ? (
        <Alert severity="error" data-testid="clinic-data-missing">
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>V e-mailu chybí:</Typography>
          <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', columnGap: 1.5, rowGap: 0.5, alignItems: 'center' }}>
            {CLINIC_FIELDS.filter((f) => missing.includes(f.field)).map((f) => (mayFill ? (
              <Button key={f.field} size="small" color="error" onClick={() => setFilling([...missing])} sx={{ ...TARGET_SX, justifyContent: 'flex-start', textAlign: 'left' }}>{`${f.missing} – doplnit`}</Button>
            ) : (
              <Typography key={f.field} variant="body2">{f.missing}</Typography>
            )))}
            <Typography variant="body2" sx={{ flexBasis: '100%' }}>
              Dokud údaje nebudou vyplněné, e-mail se neodešle.{mayFill ? '' : ' Doplnit je může majitel nebo správce v Údajích ordinace.'}
            </Typography>
          </Stack>
        </Alert>
      ) : null}
      {filling !== null ? (
        <Suspense fallback={null}>
          <ClinicDataDialog fields={filling} onClose={() => setFilling(null)} onSaved={(message) => { setFilling(null); onSaved(message ?? 'Údaje ordinace uloženy.'); }} />
        </Suspense>
      ) : null}
    </>
  );
}

/** The same for a list from the server, which names the details by their placeholders. */
export function MissingByName({ placeholders, onSaved }: { placeholders: readonly string[]; onSaved: (message: string) => void }) {
  return <MissingDetails missing={fieldsOfPlaceholders(placeholders)} onSaved={onSaved} />;
}
