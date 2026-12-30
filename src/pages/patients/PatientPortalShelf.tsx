/*
 * "Portál pacienta" on the patient card: whether the patient can sign in, the access sent by one button, and - for a child -
 * the parents the desk has confirmed. Only for those who may edit patients; hidden on a server that does not know it yet.
 */
import { useState } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  confirmPortalGuardian, portalAccessKey, portalGuardiansKey, readPortalAccess, readPortalGuardians, revokePortalGuardian, serverSentence,
} from '../../api/patientPortal';
import type { GuardianRelationship, PortalGuardian } from '../../api/patientPortal';
import type { Patient } from '../../api/patients';
import { usePermission } from '../../auth/usePermission';
import { PortalLinkButton } from '../../components/booking/patient/PortalLinkButton';
import PatientPicker from '../../components/patients/PatientPicker';
import { EntityChip, MUTED_SX, Shelf, TARGET_SX, cardSurface } from '../../ui/shelf';
import { RELATIONSHIP, accessLine, guardianLine } from './portalAccess';

function Guardians({ childId }: { childId: string }) {
  const queryClient = useQueryClient();
  const key = portalGuardiansKey(childId);
  const guardians = useQuery({ queryKey: key, queryFn: () => readPortalGuardians(childId), retry: false });
  const [adding, setAdding] = useState(false);
  const [person, setPerson] = useState<Patient | null>(null);
  const [relationship, setRelationship] = useState<GuardianRelationship>('parent');
  const [ending, setEnding] = useState<PortalGuardian | null>(null);

  const confirm = useMutation({
    mutationFn: () => confirmPortalGuardian(childId, person!.id, relationship),
    onSuccess: () => { setAdding(false); setPerson(null); setRelationship('parent'); return queryClient.invalidateQueries({ queryKey: key }); },
  });
  const revoke = useMutation({
    mutationFn: (link: PortalGuardian) => revokePortalGuardian(childId, link.id),
    onSuccess: () => { setEnding(null); return queryClient.invalidateQueries({ queryKey: key }); },
  });

  const view = guardians.data;
  if (view === undefined || (!view.canAdd && view.items.length === 0)) return null;
  return (
    <Box sx={{ borderTop: '1px solid', borderColor: 'divider', pt: 2 }}>
      <Typography component="h3" sx={{ fontWeight: 700 }}>Zákonní zástupci</Typography>
      <Typography variant="body2" sx={MUTED_SX}>Ve svém portálu uvidí termíny, výsledky a dokumenty dítěte.</Typography>
      <Stack component="ul" spacing={1.25} aria-label="Zákonní zástupci v portálu" sx={{ listStyle: 'none', m: 0, p: 0, mt: view.items.length > 0 ? 1.5 : 0 }}>
        {view.items.map((g) => (
          <Box component="li" key={g.id} sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 1.5, opacity: g.state === 'active' ? 1 : 0.7 }}>
            <Box sx={{ flex: '1 1 180px', minWidth: 0 }}>
              <EntityChip entity={{ kind: 'patient', id: g.guardianPatientId, label: g.guardianName }} />
              <Typography variant="body2" sx={{ ...MUTED_SX, mt: 0.25 }}>{guardianLine(g, view.accessUntil)}</Typography>
            </Box>
            {g.state === 'active' ? <Button color="error" onClick={() => { revoke.reset(); setEnding(g); }} aria-label={`Ukončit přístup: ${g.guardianName}`} sx={TARGET_SX}>Ukončit přístup</Button> : null}
          </Box>
        ))}
      </Stack>

      {!view.canAdd ? null : !adding ? (
        <Button variant="outlined" onClick={() => { confirm.reset(); setAdding(true); }} sx={{ ...TARGET_SX, mt: 1.5 }}>Přidat zástupce</Button>
      ) : (
        <Stack spacing={1.5} sx={{ mt: 2 }}>
          <PatientPicker value={person} onChange={setPerson} label="Rodič nebo zástupce" excludeId={childId} />
          <TextField select label="Vztah k dítěti" value={relationship} onChange={(e) => setRelationship(e.target.value as GuardianRelationship)}>
            {Object.entries(RELATIONSHIP).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
          </TextField>
          <Typography variant="body2" sx={MUTED_SX}>Potvrďte jen toho, u koho jste vztah k dítěti ověřili. Přístup skončí sám, až bude dítěti 18 let.</Typography>
          {confirm.isError ? <Typography role="alert" variant="body2" sx={{ color: 'error.main' }}>{serverSentence(confirm.error, 'Přístup se nepodařilo potvrdit. Zkuste to prosím znovu.')}</Typography> : null}
          <Stack direction="row" spacing={1}>
            <Button variant="contained" disabled={person === null || confirm.isPending} onClick={() => confirm.mutate()} sx={TARGET_SX}>{confirm.isPending ? 'Ukládám…' : 'Potvrdit přístup'}</Button>
            <Button onClick={() => setAdding(false)} disabled={confirm.isPending} sx={TARGET_SX}>Zrušit</Button>
          </Stack>
        </Stack>
      )}

      <Dialog open={ending !== null} onClose={revoke.isPending ? undefined : () => setEnding(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Ukončit přístup?</DialogTitle>
        <DialogContent>
          <DialogContentText>{ending?.guardianName} hned přestane v portálu vidět údaje tohoto dítěte.</DialogContentText>
          {revoke.isError ? <Typography role="alert" variant="body2" sx={{ color: 'error.main', mt: 1.5 }}>{serverSentence(revoke.error, 'Přístup se nepodařilo ukončit. Zkuste to prosím znovu.')}</Typography> : null}
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={() => setEnding(null)} disabled={revoke.isPending}>Zrušit</Button>
          <Button variant="contained" color="error" onClick={() => { if (ending !== null) revoke.mutate(ending); }} disabled={revoke.isPending}>Ukončit přístup</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

export default function PatientPortalShelf({ patientId }: { patientId: string }) {
  const mayEdit = usePermission('patients.edit');
  const access = useQuery({ queryKey: portalAccessKey(patientId), queryFn: () => readPortalAccess(patientId), enabled: mayEdit, retry: false });
  if (!mayEdit || access.data === undefined) return null;
  return (
    <Shelf id="portal" title="Portál pacienta" layout="free" stagger={false}>
      <Stack spacing={2} sx={(t) => ({ ...cardSurface(t, false), p: 2 })}>
        <Box>
          <Typography sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>{access.data.email ?? 'Bez e-mailu'}</Typography>
          <Typography variant="body2" sx={MUTED_SX}>{accessLine(access.data)}</Typography>
        </Box>
        <PortalLinkButton patientId={patientId} />
        <Guardians childId={patientId} />
      </Stack>
    </Shelf>
  );
}
