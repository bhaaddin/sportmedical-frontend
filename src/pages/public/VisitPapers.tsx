/* /rezervace/:token/podklady - what somebody still owes before their visit: the registration, the questionnaire, the výpis.
   The link of their own booking is who they are. The page says only whether a thing is here, never what is in it. */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { Alert, Box, Button, CircularProgress, Typography } from '@mui/material';
import { CheckCircleOutlined, ErrorOutlined, EventBusyOutlined, HourglassEmptyOutlined } from '@mui/icons-material';
import {
  VisitPaperworkError, isOwed, loadVisitQuestionnaire, openVisitRegistration, readVisitPaperwork, sendVisitReport, submitVisitQuestionnaire,
} from '../../api/visitPaperwork';
import type { VisitPaperState, VisitPaperwork } from '../../api/visitPaperwork';
import { readPublicClinic } from '../../api/clinicSettings';
import type { PublicClinic } from '../../api/clinicSettings';
import type { LoadedQuestionnaire } from '../../api/publicQuestionnaire';
import HealthQuestionnaire from '../../components/public/HealthQuestionnaire';
import { ARCHIVO, BRAND, clinicMoment } from '../../components/public/brand';
import { NoticeScreen, PageTitle, Pane, PublicMain, SOFT_TEXT, ctaSx, ghostSx } from '../../components/public/kit';
import { usePageTitle } from '../../hooks/usePageTitle';
import { answersForSubmission } from '../../services/publicIntake/healthQuestionnaire';
import type { Answers } from '../../services/publicIntake/healthQuestionnaire';
import PublicLayout from './PublicLayout';

const ACCEPTED = 'application/pdf,image/jpeg,image/png,image/webp';
const MOST_BYTES = 25 * 1024 * 1024;

/** "ne starší než 12 měsíců" - how old a výpis the visit accepts. */
const notOlderThan = (months: number | null): string =>
  months === null ? '' : ` Nesmí být starší než ${months} ${months === 1 ? 'měsíc' : months < 5 ? 'měsíce' : 'měsíců'}.`;

/** "Úterý 26. ledna v 9:00". */
const visitMoment = (utc: string): string => {
  const said = clinicMoment(utc).replace(/ 0(\d:)/, ' $1');
  return said.charAt(0).toUpperCase() + said.slice(1);
};

const LOOK: Record<'missing' | 'expired' | 'toCheck' | 'done', { icon: typeof ErrorOutlined; color: string; word: string }> = {
  missing: { icon: ErrorOutlined, color: BRAND.warn, word: 'Chybí' },
  expired: { icon: ErrorOutlined, color: BRAND.warn, word: 'Potřebujeme nový' },
  toCheck: { icon: HourglassEmptyOutlined, color: SOFT_TEXT, word: 'Kontrolujeme' },
  done: { icon: CheckCircleOutlined, color: BRAND.success, word: 'Hotovo' },
};
const lookOf = (state: VisitPaperState) => LOOK[isOwed(state) || state === 'toCheck' ? (state as keyof typeof LOOK) : 'done'];

function Paper({ id, title, state, text, children }: { id: string; title: string; state: VisitPaperState; text: string; children?: ReactNode }) {
  const { icon: Icon, color, word } = lookOf(state);
  return (
    <Box
      component="li"
      data-testid={`paper-${id}`}
      data-state={state}
      sx={{ display: 'flex', gap: 1.75, py: 2.5, borderTop: `1px solid ${BRAND.line}`, '&:first-of-type': { borderTop: 0 } }}
    >
      <Icon aria-hidden sx={{ fontSize: 30, color, mt: 0.25 }} />
      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.75 }}>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 2 }}>
          <Typography component="h2" sx={{ m: 0, fontFamily: ARCHIVO, fontWeight: 700, fontSize: 19 }}>{title}</Typography>
          <Typography component="span" sx={{ fontSize: 15, fontWeight: 600, color }}>{word}</Typography>
        </Box>
        {text !== '' && <Typography sx={{ fontSize: 16, lineHeight: 1.55, color: SOFT_TEXT }}>{text}</Typography>}
        {children !== undefined && children !== null && children !== false && <Box sx={{ mt: 0.75 }}>{children}</Box>}
      </Box>
    </Box>
  );
}

export default function VisitPapers() {
  usePageTitle('Podklady k prohlídce');
  const { token = '' } = useParams();
  const [clinic, setClinic] = useState<PublicClinic | null>(null);
  const [papers, setPapers] = useState<VisitPaperwork | null>(null);
  const [failed, setFailed] = useState<VisitPaperworkError | null>(null);
  const [form, setForm] = useState<{ questionnaire: LoadedQuestionnaire; female: boolean } | null>(null);
  const [busy, setBusy] = useState<'registration' | 'questionnaire' | 'report' | null>(null);
  const [complaint, setComplaint] = useState<{ of: 'registration' | 'questionnaire' | 'report'; text: string } | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let left = false;
    void readPublicClinic().then((details) => { if (!left) setClinic(details); });
    return () => { left = true; };
  }, []);

  const load = useCallback(async (): Promise<void> => {
    try {
      setPapers(await readVisitPaperwork(token));
      setFailed(null);
    } catch (error) {
      setFailed(error instanceof VisitPaperworkError ? error : new VisitPaperworkError('Podklady se nepodařilo načíst.'));
    }
  }, [token]);
  useEffect(() => { void load(); }, [load]);

  const run = async (of: 'registration' | 'questionnaire' | 'report', work: () => Promise<void>): Promise<void> => {
    setBusy(of);
    setComplaint(null);
    try {
      await work();
    } catch (error) {
      setComplaint({ of, text: error instanceof VisitPaperworkError ? error.message : 'Něco se nepovedlo. Zkuste to prosím znovu.' });
    } finally {
      setBusy(null);
    }
  };

  const register = () => run('registration', async () => {
    window.location.assign(papers?.booking.needsRegistration === true
      ? `/rezervace/${encodeURIComponent(token)}/registrace`
      : await openVisitRegistration(token));
  });
  const openQuestionnaire = () => run('questionnaire', async () => { setForm(await loadVisitQuestionnaire(token)); });
  const sendQuestionnaire = (answers: Answers) => run('questionnaire', async () => {
    const submission = answersForSubmission(answers, form?.questionnaire ?? null);
    if (submission === undefined) return;
    await submitVisitQuestionnaire(token, submission);
    setForm(null);
    await load();
  });
  const sendReport = (file: File | undefined) => {
    if (picker.current !== null) picker.current.value = '';
    if (file === undefined) return;
    if (file.size > MOST_BYTES) { setComplaint({ of: 'report', text: 'Soubor je větší než povolených 25 MB.' }); return; }
    void run('report', async () => { await sendVisitReport(token, file); await load(); });
  };
  const said = (of: 'registration' | 'questionnaire' | 'report') =>
    complaint?.of === of && <Alert severity="warning" sx={{ mb: 1.5 }}>{complaint.text}</Alert>;

  if (failed !== null && papers === null) {
    return (
      <PublicLayout clinic={clinic}>
        <NoticeScreen head={<PageTitle>Podklady k prohlídce</PageTitle>}>
          <EventBusyOutlined aria-hidden sx={{ fontSize: 44, color: SOFT_TEXT }} />
          <Typography sx={{ fontFamily: ARCHIVO, fontWeight: 700, fontSize: 21 }}>{failed.message}</Typography>
          {failed.gone
            ? <Typography sx={{ color: SOFT_TEXT }}>Poslali jsme vám novější e-mail? Použijte prosím odkaz v něm. Potřebujete poradit? Ozvěte se nám{clinic?.phone ? ` na ${clinic.phone}` : ''}.</Typography>
            : <Box><Button variant="contained" onClick={() => { void load(); }} sx={ctaSx(48)}>Zkusit znovu</Button></Box>}
        </NoticeScreen>
      </PublicLayout>
    );
  }
  if (papers === null) {
    return (
      <PublicLayout clinic={clinic}>
        <NoticeScreen><Box role="status" aria-label="Načítáme podklady" sx={{ display: 'grid', placeItems: 'center' }}><CircularProgress /></Box></NoticeScreen>
      </PublicLayout>
    );
  }

  const { booking, registration, questionnaire, report } = papers;
  const states = [registration, questionnaire, report];
  const missing = states.filter(isOwed).length;
  const withRegistration = isOwed(registration);
  const title = missing > 0 ? 'Co ještě chybí k prohlídce' : states.includes('toCheck') ? 'Děkujeme, máme vše' : 'Máte vše připraveno';

  return (
    <PublicLayout clinic={clinic}>
      <PublicMain maxWidth="none" workspace columns="minmax(0, 2fr) minmax(0, 3fr)" head={<PageTitle>{title}</PageTitle>} gap={2.5}>
        <Pane>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, py: { md: 1 } }}>
            <Typography data-testid="papers-when" sx={{ fontFamily: ARCHIVO, fontWeight: 700, fontSize: 21 }}>
              {visitMoment(booking.startUtc)}
            </Typography>
            <Typography sx={{ fontSize: 16, color: SOFT_TEXT }}>{booking.activityName}</Typography>
            {(booking.clubName ?? '') !== '' && <Typography sx={{ fontSize: 16, color: SOFT_TEXT }}>Klub: {booking.clubName}</Typography>}
            <Typography sx={{ mt: 1, fontSize: 16, lineHeight: 1.55 }}>
              {missing > 0 ? 'Termín máte potvrzený. Podklady prosím doplňte před návštěvou.' : 'Termín máte potvrzený a nic dalšího posílat nemusíte.'}
            </Typography>
            {papers.atTheDesk.length > 0 && (
              <Typography sx={{ fontSize: 16, lineHeight: 1.55, color: SOFT_TEXT }}>Na recepci ještě podepíšete: {papers.atTheDesk.join(', ')}.</Typography>
            )}
            <Box sx={{ mt: 1.5 }}>
              <Button variant="outlined" href={`/rezervace/${encodeURIComponent(token)}`} sx={ghostSx(46)}>Změnit nebo zrušit termín</Button>
            </Box>
          </Box>
        </Pane>

        <Pane>
          <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
            {registration !== 'notNeeded' && registration !== 'onCard' && (
              <Paper
                id="registration"
                title="Registrace"
                state={registration}
                text={withRegistration
                  ? `Vyplňte své údaje${isOwed(questionnaire) ? ' a zdravotní dotazník' : ''}. Stačí jednou, příště už je mít budeme.`
                  : registration === 'toCheck' ? 'Registraci máme. Recepce ji zkontroluje.' : ''}
              >
                {withRegistration && (
                  <>
                    {said('registration')}
                    <Button variant="contained" disabled={busy !== null} onClick={() => { void register(); }} sx={ctaSx(48)}>Vyplnit registraci</Button>
                  </>
                )}
              </Paper>
            )}
            {questionnaire !== 'notNeeded' && (
              <Paper
                id="questionnaire"
                title="Zdravotní dotazník"
                state={questionnaire}
                text={!isOwed(questionnaire) ? '' : withRegistration ? 'Je součástí registrace, vyplníte ho rovnou s ní.' : 'Na místě už pak nic vyplňovat nebudete.'}
              >
                {isOwed(questionnaire) && !withRegistration && (
                  <>
                    {form === null && said('questionnaire')}
                    <Button variant="contained" disabled={busy !== null} onClick={() => { void openQuestionnaire(); }} sx={ctaSx(48)}>
                      {busy === 'questionnaire' && form === null ? 'Otevírám…' : 'Vyplnit dotazník'}
                    </Button>
                  </>
                )}
              </Paper>
            )}
            {report !== 'notNeeded' && (
              <Paper
                id="report"
                title="Výpis ze zdravotní dokumentace"
                state={report}
                text={report === 'toCheck'
                  ? 'Výpis jsme dostali. Recepce ho zkontroluje, a kdyby něco chybělo, ozveme se vám.'
                  : isOwed(report)
                    ? `${papers.reportReturned ? 'Poslaný výpis nešel použít, pošlete prosím nový.' : 'Vystaví vám ho váš praktický lékař.'}${notOlderThan(papers.reportValidityMonths)}`
                    : ''}
              >
                {isOwed(report) && (booking.needsRegistration === true
                  ? <Typography sx={{ fontSize: 16, fontWeight: 600 }}>Nahrajete ho tady, jakmile vyplníte registraci.</Typography>
                  : (
                    <>
                      {said('report')}
                      <input ref={picker} hidden type="file" accept={ACCEPTED} data-testid="report-file" onChange={(event) => sendReport(event.target.files?.[0])} />
                      <Button
                        variant={missing === 1 ? 'contained' : 'outlined'}
                        disabled={busy !== null}
                        onClick={() => picker.current?.click()}
                        sx={missing === 1 ? ctaSx(48) : ghostSx(48)}
                      >
                        {busy === 'report' ? 'Odesílám…' : 'Nahrát výpis'}
                      </Button>
                      <Typography sx={{ mt: 1, fontSize: 14, color: SOFT_TEXT }}>Stačí fotka z telefonu, nebo soubor PDF.</Typography>
                    </>
                  ))}
              </Paper>
            )}
          </Box>
        </Pane>
      </PublicMain>
      {form !== null && (
        <HealthQuestionnaire
          open
          onClose={() => { if (busy === null) setForm(null); }}
          female={form.female}
          questionnaire={form.questionnaire}
          loadFailed={false}
          palette={BRAND}
          sending={{
            busy: busy === 'questionnaire',
            error: complaint?.of === 'questionnaire' ? complaint.text : null,
            onSend: (answers) => { void sendQuestionnaire(answers); },
          }}
        />
      )}
    </PublicLayout>
  );
}
