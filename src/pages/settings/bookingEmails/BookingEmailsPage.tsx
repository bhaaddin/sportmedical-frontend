/* ══════════════════════════════════════════════════════════════
   E-MAILY REZERVACE  (route: /nastaveni/emaily-rezervace)

   The four e-mails about an appointment (confirmation, change, reminder, cancellation): which of them go out, how early the
   patient should come, and how each looks and reads. The same designer as the validity reminders, one save bar.
   ══════════════════════════════════════════════════════════════ */
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Alert, Box, Snackbar, Stack, Switch, TextField, Typography } from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { readPublicClinic, readSettings } from '../../../api/clinicSettings';
import { emailTemplatesApi } from '../../../api/emailTemplates';
import type { BookingEmailDesigns } from '../../../api/emailTemplates';
import { validityApi } from '../../../api/validity';
import { errorText } from '../../../components/booking/errorText';
import { MUTED_SX } from '../../../ui/shelf';
import { CommunicationTabs } from '../messages/CommunicationTabs';
import { TEMPLATES_KEY } from '../messages/MessageRows';
import { isNotDeployed } from '../messages/messagesModel';
import { SettingsBoard } from '../SettingsBoard';
import { SettingsScreen } from '../SettingsFrame';
import { CLINIC_EXTRA_KEYS, clinicExtraOf } from '../validity/designer/clinicInfo';
import { serializeKind } from '../validity/designer/designModel';
import { useRefreshedEmails } from '../validity/useRefreshedEmails';
import { bookingDocOf, bookingProblems } from './bookingDesign';
import type { BookingDoc } from './bookingDesign';
import { BOOKING_CODE, BOOKING_KINDS, BOOKING_TITLE, BOOKING_WHEN, bookingKindOf } from './bookingKinds';
import type { BookingKind } from './bookingKinds';

const DESIGNS_KEY = ['email-templates', 'designs'] as const;
const CLINIC_KEY = ['public-clinic'] as const;
const CLINIC_EXTRA_KEY = ['validity', 'clinic-extra'] as const;
const readClinicExtra = () => readSettings([CLINIC_EXTRA_KEYS.city, CLINIC_EXTRA_KEYS.parking]).then(clinicExtraOf, () => clinicExtraOf(undefined));

const MAX_ARRIVAL = 120;

const BookingDesigner = lazy(() => import('./BookingDesigner'));

type Sending = Record<BookingKind, boolean>;
const sendingOf = (data: BookingEmailDesigns): Sending =>
  Object.fromEntries(BOOKING_KINDS.map((k) => [k, data.items.find((i) => i.code === BOOKING_CODE[k])?.autoSend ?? false])) as Sending;
const docJson = (doc: BookingDoc): string => BOOKING_KINDS.map((k) => serializeKind(doc[k])).join('\n');
const minutesOf = (text: string): number | null => (/^\d{1,3}$/.test(text.trim()) && Number(text) <= MAX_ARRIVAL ? Number(text) : null);

interface Draft { doc: BookingDoc; sending: Sending; arrival: string }
const draftOf = (data: BookingEmailDesigns): Draft => ({ doc: bookingDocOf(data.items), sending: sendingOf(data), arrival: String(data.arrivalMinutes) });

export default function BookingEmailsPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const designsQuery = useQuery({ queryKey: DESIGNS_KEY, queryFn: emailTemplatesApi.designs, retry: false });
  const clinicQuery = useQuery({ queryKey: CLINIC_KEY, queryFn: readPublicClinic, retry: false, staleTime: 60_000 });
  const extraQuery = useQuery({ queryKey: CLINIC_EXTRA_KEY, queryFn: readClinicExtra, retry: false, staleTime: 60_000 });

  const [draft, setDraft] = useState<Draft | null>(null);
  const [tried, setTried] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const loaded = designsQuery.data;
  const saved = useMemo(() => (loaded === undefined ? null : draftOf(loaded)), [loaded]);
  useEffect(() => { if (saved !== null && draft === null) setDraft(saved); }, [saved, draft]);

  const hasDesign = (kind: BookingKind): boolean => (loaded?.items.find((i) => i.code === BOOKING_CODE[kind])?.html ?? '') !== '';
  // Until an e-mail is saved from here the server sends its old plain text, so the page offers to save it.
  const notDesigned = loaded !== undefined && !BOOKING_KINDS.every(hasDesign);
  const designChanged = draft !== null && saved !== null && docJson(draft.doc) !== docJson(saved.doc);
  const arrivalChanged = draft !== null && saved !== null && draft.arrival.trim() !== saved.arrival;
  const switched = draft !== null && saved !== null ? BOOKING_KINDS.filter((k) => draft.sending[k] !== saved.sending[k]) : [];
  const dirty = notDesigned || designChanged || arrivalChanged || switched.length > 0;

  const minutes = draft === null ? null : minutesOf(draft.arrival);
  const problems = useMemo(() => (draft === null ? {} : bookingProblems(draft.doc)), [draft]);
  const anyProblem = minutes === null || Object.keys(problems).length > 0;

  useRefreshedEmails(loaded === undefined ? undefined : BOOKING_KINDS.some(hasDesign), clinicQuery.data, (message) => {
    void queryClient.invalidateQueries({ queryKey: DESIGNS_KEY });
    if (message !== null) setToast(message);
  });

  const save = useMutation({
    mutationFn: async ({ doc, sending }: Draft) => {
      let answer = loaded!;
      // The look first: an e-mail must not be switched on while its old text is still the one that goes out.
      if (designChanged || notDesigned || arrivalChanged) {
        const [{ buildAllBooking }, { createBrowserImages }, { clinicInfoOf }] = await Promise.all([import('./bookingBuild'), import('../validity/designer/browserImages'), import('../validity/designer/clinicInfo')]);
        const clinic = clinicInfoOf(await readPublicClinic(), await readClinicExtra());
        const built = designChanged || notDesigned
          ? await buildAllBooking(doc, { clinic, origin: window.location.origin, images: createBrowserImages(() => undefined), upload: validityApi.uploadAsset })
          : [];
        answer = await emailTemplatesApi.saveDesigns(built, minutes!);
        queryClient.setQueryData(DESIGNS_KEY, answer);
      }
      for (const kind of switched) {
        await emailTemplatesApi.setAutoSend(BOOKING_CODE[kind], sending[kind]);
        answer = { ...answer, items: answer.items.map((i) => (i.code === BOOKING_CODE[kind] ? { ...i, autoSend: sending[kind] } : i)) };
        queryClient.setQueryData(DESIGNS_KEY, answer);
      }
      return answer;
    },
    onSuccess: (answer) => {
      setDraft(draftOf(answer));
      setTried(false);
      setToast('E-maily rezervace uloženy.');
      void queryClient.invalidateQueries({ queryKey: TEMPLATES_KEY, exact: true });
    },
  });

  const onSave = () => {
    setTried(true);
    if (draft !== null && !anyProblem) save.mutate(draft);
  };
  const onDiscard = () => { setDraft(saved); setTried(false); save.reset(); };
  const patch = (change: Partial<Draft>) => setDraft((d) => (d === null ? d : { ...d, ...change }));

  const notDeployed = designsQuery.isError && isNotDeployed(designsQuery.error);
  const failed = designsQuery.isError && !notDeployed;

  return (
    <SettingsScreen
      title="E-maily rezervace"
      subtitle="Potvrzení, změna, připomínka a zrušení termínu: kdy odejdou a jak vypadají"
      aside={false}
      loading={!designsQuery.isError && draft === null}
      error={failed ? 'E-maily se nepodařilo načíst.' : undefined}
      onRetry={() => { void designsQuery.refetch(); }}
      save={notDeployed || failed ? undefined : { dirty, saving: save.isPending, onSave, onDiscard }}
    >
      <CommunicationTabs />
      {notDeployed ? <Alert severity="info">Server tuto funkci zatím nemá. E-maily rezervace půjde upravovat, jakmile se nasadí nová verze.</Alert> : null}
      {draft !== null ? (
        <Stack spacing={3}>
          {tried && anyProblem ? <Alert severity="warning">Než půjde uložit, opravte označená místa.</Alert> : null}
          {save.error != null ? <Alert severity="error">{errorText(save.error, t)}</Alert> : null}
          {notDesigned ? <Alert severity="info" data-testid="booking-not-designed">Pacientům zatím odcházejí původní textové e-maily. Nový vzhled se začne posílat, jakmile ho uložíte.</Alert> : null}

          <SettingsBoard id="booking-sending" title="Odesílání" hint="Které e-maily odejdou pacientovi samy">
            <Box role="list" aria-label="Které e-maily rezervace posílat">
              {BOOKING_KINDS.map((kind) => (
                <Box key={kind} role="listitem" sx={{ display: 'flex', alignItems: 'center', gap: 2, minHeight: 56, py: 0.75, '& + &': { borderTop: '1px solid', borderColor: 'divider' } }}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 700 }}>{BOOKING_TITLE[kind]}</Typography>
                    <Typography variant="body2" sx={MUTED_SX}>{BOOKING_WHEN[kind]}</Typography>
                  </Box>
                  <Switch
                    checked={draft.sending[kind]}
                    onChange={(_event, on) => patch({ sending: { ...draft.sending, [kind]: on } })}
                    slotProps={{ input: { 'aria-label': `Posílat: ${BOOKING_TITLE[kind]}` } }}
                    sx={{ '@media (max-width: 1279.95px)': { p: 1.5, width: 68, height: 52 } }}
                  />
                </Box>
              ))}
            </Box>
            <TextField
              label="Příchod na recepci před termínem"
              value={draft.arrival}
              onChange={(e) => patch({ arrival: e.target.value })}
              error={tried && minutes === null}
              helperText={tried && minutes === null ? `Zadejte celé číslo od 0 do ${MAX_ARRIVAL}.` : 'Podle toho se v e-mailech spočítá čas příchodu, například 8:50 pro termín v 9:00.'}
              slotProps={{ htmlInput: { inputMode: 'numeric' }, input: { endAdornment: <Typography sx={MUTED_SX}>minut</Typography> } }}
              sx={{ mt: 2, width: '100%', maxWidth: 420 }}
            />
          </SettingsBoard>

          <SettingsBoard id="booking-look" title="Vzhled a texty" hint="Každý e-mail má vlastní podobu. Náhled ukazuje přesně ten, který odejde.">
            <Suspense fallback={<Typography sx={MUTED_SX}>Načítám editor e-mailů…</Typography>}>
              <BookingDesigner
                doc={draft.doc}
                onDoc={(doc) => patch({ doc })}
                initialKind={bookingKindOf(params.get('email'))}
                clinic={clinicQuery.data}
                extra={extraQuery.data}
                arrivalMinutes={minutes ?? 0}
                errors={tried ? problems : {}}
                onToast={setToast}
              />
            </Suspense>
          </SettingsBoard>
        </Stack>
      ) : null}

      <Snackbar open={toast !== null} autoHideDuration={4000} onClose={() => setToast(null)} message={toast ?? ''} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} />
    </SettingsScreen>
  );
}
