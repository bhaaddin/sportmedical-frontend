/* The cards of the overview that ask for something: papers before a visit, the validity, an amount to pay. */

import { useState } from 'react';
import { Alert, Box, Button, LinearProgress, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import {
  PortalRequestError, loadPortalQuestionnaire, openPortalRegistration, submitPortalQuestionnaire,
} from '../../../api/patientPortal';
import type { PortalInvoice, PortalPaperwork, PortalValidity } from '../../../api/patientPortal';
import type { LoadedQuestionnaire } from '../../../api/publicQuestionnaire';
import HealthQuestionnaire from '../../../components/public/HealthQuestionnaire';
import { ARCHIVO, BRAND, czk } from '../../../components/public/brand';
import { LANDING_PATH } from '../../../components/public/PublicHeader';
import { Panel, ctaSx, ghostSx } from '../../../components/public/kit';
import { answersForSubmission } from '../../../services/publicIntake/healthQuestionnaire';
import type { Answers } from '../../../services/publicIntake/healthQuestionnaire';
import { Headline, Pill, Quiet, Section, linkSx } from './parts';
import { dateAndTime, longDay, shortDay, validityStanding } from './portalText';

const PAPERS: Record<PortalPaperwork['kind'], { title: string; text: string; button: string }> = {
  questionnaire: { title: 'Vyplňte dotazník před návštěvou', text: 'Na místě už pak nic vyplňovat nebudete.', button: 'Vyplnit dotazník' },
  'questionnaire-expired': { title: 'Vyplňte dotazník znovu', text: 'Od posledního vyplnění uplynula delší doba a údaje se mohly změnit.', button: 'Vyplnit dotazník' },
  registration: { title: 'Dokončete registraci', text: 'Chybí nám některé vaše údaje a zdravotní dotazník. Na místě už pak nic vyplňovat nebudete.', button: 'Dokončit registraci' },
};

/** The papers missing for a visit, with the button that opens them here and now. */
export function PaperworkCard({ token, person, paperwork, onDone }: {
  token: string; person: string | null; paperwork: PortalPaperwork; onDone: () => void;
}) {
  const [form, setForm] = useState<{ questionnaire: LoadedQuestionnaire; female: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [complaint, setComplaint] = useState<string | null>(null);
  const said = PAPERS[paperwork.kind];
  if (said === undefined) return null;

  const run = async (work: () => Promise<void>, fallback: string): Promise<void> => {
    setBusy(true);
    setComplaint(null);
    try {
      await work();
    } catch (error) {
      setComplaint(error instanceof PortalRequestError ? error.message : fallback);
    } finally {
      setBusy(false);
    }
  };

  const open = () => run(async () => {
    if (paperwork.kind === 'registration') window.location.assign(await openPortalRegistration(token, person));
    else setForm(await loadPortalQuestionnaire(token, person));
  }, 'Nepodařilo se to otevřít. Zkuste to prosím znovu.');

  const send = (answers: Answers) => run(async () => {
    const submission = answersForSubmission(answers, form?.questionnaire ?? null);
    if (submission === undefined) return;
    await submitPortalQuestionnaire(token, person, submission);
    setForm(null);
    onDone();
  }, 'Dotazník se nepodařilo odeslat.');

  return (
    <Panel sx={{ bgcolor: '#FFF6EB', borderColor: '#F2D9B8', gap: 1.25 }} labelledBy="portal-paperwork">
      <Typography component="h2" id="portal-paperwork" sx={{ m: 0, fontFamily: ARCHIVO, fontWeight: 700, fontSize: 19, color: BRAND.warn }}>{said.title}</Typography>
      <Typography sx={{ fontSize: 14, color: BRAND.warn, lineHeight: 1.55 }}>
        Potřebujeme to k termínu {dateAndTime(paperwork.appointmentStartUtc)}. {said.text}
      </Typography>
      {complaint !== null && form === null && <Alert severity="warning">{complaint}</Alert>}
      <Box><Button variant="contained" disabled={busy} onClick={() => { void open(); }} sx={ctaSx(46)}>{busy && form === null ? 'Otevírám…' : said.button}</Button></Box>
      {form !== null && (
        <HealthQuestionnaire
          open
          onClose={() => { if (!busy) setForm(null); }}
          female={form.female}
          questionnaire={form.questionnaire}
          loadFailed={false}
          palette={BRAND}
          sending={{ busy, error: complaint, onSend: (answers) => { void send(answers); } }}
        />
      )}
    </Panel>
  );
}

/** Until when the last examination is valid, and the way to the next one. */
export function ValidityCard({ validity }: { validity: PortalValidity }) {
  const { usedPercent, label, tone } = validityStanding(validity.lastExamDate, validity.validUntil, validity.daysLeft);
  const bar = { ok: BRAND.success, soon: BRAND.accentDark, over: '#A3271B' }[tone];
  return (
    <Section id="portal-validity" title="Platnost prohlídky" action={<Pill tone={tone}>{label}</Pill>}>
      <Headline>{tone === 'over' ? `skončila ${longDay(validity.validUntil)}` : `do ${longDay(validity.validUntil)}`}</Headline>
      <LinearProgress
        variant="determinate"
        value={100 - usedPercent}
        aria-label="Zbývající platnost prohlídky"
        sx={{ height: 8, borderRadius: 4, bgcolor: '#EFE9E0', '& .MuiLinearProgress-bar': { bgcolor: bar, borderRadius: 4 } }}
      />
      <Quiet>Poslední prohlídka {longDay(validity.lastExamDate)}{validity.examType.trim() === '' ? '' : ` · ${validity.examType}`}</Quiet>
      <Box>
        <Button variant={tone === 'ok' ? 'outlined' : 'contained'} component={RouterLink} to={LANDING_PATH} sx={tone === 'ok' ? ghostSx(46) : ctaSx(46)}>
          Objednat další prohlídku
        </Button>
      </Box>
    </Section>
  );
}

/** What is left to pay, one line; the documents tab has the list. */
export function ToPayCard({ invoices, onOpen }: { invoices: PortalInvoice[]; onOpen: () => void }) {
  const unpaid = invoices.filter((invoice) => invoice.remainingCzk > 0);
  if (unpaid.length === 0) return null;
  const total = unpaid.reduce((sum, invoice) => sum + invoice.remainingCzk, 0);
  return (
    <Section id="portal-to-pay" title={`K úhradě ${czk(total) ?? ''}`} action={<Pill tone="soon">Nezaplaceno</Pill>}>
      <Quiet>
        {unpaid.length === 1
          ? `Faktura ${unpaid[0].number} · splatnost ${shortDay(unpaid[0].dueAtUtc)}`
          : `Nezaplacené faktury: ${unpaid.length}`}
      </Quiet>
      <Box><Button onClick={onOpen} sx={{ ...linkSx, ml: -1 }}>Zobrazit doklady</Button></Box>
    </Section>
  );
}
