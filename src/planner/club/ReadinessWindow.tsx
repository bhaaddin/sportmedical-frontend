/*
 * The players of a club's order, činnost by činnost: who has signed up, what each of them still owes before the visit,
 * and what the desk can do about it - write to one player or to everybody, and check an extract a player uploaded.
 * The visit itself is never touched here: whatever is missing, the player keeps the appointment.
 */
import { Dialog } from '@mui/material';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { clubReadinessApi, readinessKey, type PaperworkRequestOutcome, type PaperworkState, type ReadinessActivity, type ReadinessPlayer } from '../../api/clubReadiness';
import { documentsApi } from '../../api/documents';
import { usePermission } from '../../auth/usePermission';
import { useDevice } from '../../layout/useDevice';
import { addDaysToDateOnly, parseDateOnly, pragueDateKey, toDateOnly } from '../../utils/time';
import type { ClubGroup } from './clubGroups';
import { useActivityColor, useReadiness } from './ClubOverviewDeck';
import {
  OUTCOME_TEXT, STEPS, dayOf, figuresOf, hourOf, isMissing, missingSteps, percentTaken, playerState, rangeWords, sentSummary, shortDay, toPlayers, visitWords,
  type PlayerState, type Step,
} from './readiness';
import { ReadinessOrb, ReadyBar } from './ReadinessOrb';
import '@fontsource/archivo/700.css';
import './readiness.css';

const SHORT: Record<Step, string> = { registration: 'Registrace', questionnaire: 'Dotazník', report: 'Výpis' };
const LONG: Record<Step, string> = { registration: 'Registrace', questionnaire: 'Zdravotní dotazník', report: 'Výpis ze zdravotní dokumentace' };
const IN_MAIL: Record<Step, string> = { registration: 'registrační údaje', questionnaire: 'zdravotní dotazník', report: 'výpis ze zdravotní dokumentace' };
const MARK: Record<PaperworkState, 'ok' | 'miss' | 'wait' | 'none'> = { done: 'ok', missing: 'miss', expired: 'miss', toCheck: 'wait', notNeeded: 'none', onCard: 'none' };
const UNDER: Record<PaperworkState, string> = { done: 'hotovo', missing: 'chybí', expired: 'prošlý', toCheck: 'ke kontrole', notNeeded: 'není třeba', onCard: 'v kartotéce' };
const IN_DETAIL: Record<PaperworkState, string> = {
  done: 'Máme v pořádku', missing: 'Chybí', expired: 'Platnost skončila, hráč musí dodat nový', toCheck: 'Hráč nahrál, čeká na vás',
  notNeeded: 'U této činnosti není třeba', onCard: 'Už je v kartotéce',
};
const ORDER: Record<PlayerState, number> = { missing: 0, toCheck: 1, ready: 2 };
type Filter = 'all' | PlayerState;
const FILTERS: readonly [Filter, string][] = [['all', 'Všichni'], ['missing', 'Něco chybí'], ['toCheck', 'Ke kontrole'], ['ready', 'Připraveni']];

/** Somebody who was just written to is not written to again (the server refuses it for a few minutes as well). */
const JUST_NOW_MS = 5 * 60 * 1000;
const justAsked = (p: ReadinessPlayer): boolean => p.requestedAtUtc !== null && Date.now() - Date.parse(p.requestedAtUtc) < JUST_NOW_MS;
const canAsk = (p: ReadinessPlayer): boolean => p.upcoming && p.hasEmail && playerState(p) === 'missing';

const ICONS: Record<'ok' | 'miss' | 'wait', ReactNode> = {
  ok: <path d="M3 8.5l3.2 3.2L13 4.8" />,
  miss: <path d="M8 3.2v5.6M8 12.6v.1" />,
  wait: <><path d="M1.5 8S4 3.6 8 3.6 14.5 8 14.5 8 12 12.4 8 12.4 1.5 8 1.5 8Z" /><circle cx="8" cy="8" r="1.8" /></>,
};

function Mark({ state, text = true }: { state: PaperworkState; text?: boolean }) {
  const mark = MARK[state];
  return (
    <span className={`rd-mark is-${mark}`}>
      <i>{mark === 'none' ? null : <svg viewBox="0 0 16 16" aria-hidden="true">{ICONS[mark]}</svg>}</i>
      {text ? UNDER[state] : null}
    </span>
  );
}

const known = (p: ReadinessPlayer): string =>
  p.registration === 'onCard' ? 'Je v kartotéce' : p.patientId !== null && isMissing(p.registration) ? 'Registraci nedokončil' : 'Nový hráč';

function Row({ player: p, chosen, onChoose }: { player: ReadinessPlayer; chosen: boolean; onChoose: () => void }) {
  return (
    <button type="button" className={`rd-player is-${playerState(p)}`} data-testid="readiness-player" aria-pressed={chosen} onClick={onChoose}>
      <span className="rd-when"><b>{hourOf(p.startUtc)}</b>{shortDay(p.startUtc)}</span>
      <span className="rd-who">
        <b>{p.name}</b>
        <span>{playerState(p) === 'missing' && p.requestedAtUtc !== null ? (justAsked(p) ? 'Odesláno právě teď' : `Připomenuto ${dayOf(p.requestedAtUtc)}`) : known(p)}</span>
      </span>
      <span className="rd-track">{STEPS.map((s) => <Mark key={s} state={p[s]} />)}</span>
    </button>
  );
}

/** Months between a report's day and the visit decide whether it still counts; the desk sees it before confirming. */
function tooOld(issued: string, months: number | null, visitUtc: string): boolean {
  if (months === null || issued === '') return false;
  const end = parseDateOnly(issued);
  end.setMonth(end.getMonth() + months);
  return toDateOnly(end) < pragueDateKey(visitUtc);
}

function ReportCheck({ orderId, player: p, months, onDone }: { orderId: string; player: ReadinessPlayer; months: number | null; onDone: (mail: PaperworkRequestOutcome | null) => void }) {
  const may = usePermission('documents.manage');
  const [issued, setIssued] = useState('');
  const [openError, setOpenError] = useState(false);
  const today = pragueDateKey(new Date());
  const review = useMutation({
    mutationFn: (accepted: boolean) => clubReadinessApi.reviewReport(orderId, p.appointmentId, accepted, accepted ? issued : null),
    onSuccess: onDone,
  });
  /* The tab is opened with the click, otherwise the browser blocks it. */
  const open = async (documentId: string) => {
    setOpenError(false);
    const tab = window.open('', '_blank');
    try {
      const url = await documentsApi.content(documentId);
      if (tab !== null) tab.location.href = url;
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      tab?.close();
      setOpenError(true);
    }
  };
  return (
    <>
      {p.waitingReports.map((r, i) => (
        <div className="rd-doc" key={r.documentId}>
          <div className="rd-page" aria-hidden="true">{[100, 100, 100, 60, 100, 100, 40].map((width, n) => <i key={n} style={{ width: `${width}%` }} />)}</div>
          <div>
            <b>{p.waitingReports.length > 1 ? `Výpis ${i + 1}` : 'Výpis od hráče'}</b>
            <span>nahráno {dayOf(r.uploadedAt)}</span>
            <button type="button" className="rd-link" onClick={() => void open(r.documentId)}>Otevřít výpis</button>
          </div>
        </div>
      ))}
      {openError ? <p className="rd-error" role="alert">Výpis se nepodařilo otevřít. Zkuste to prosím znovu.</p> : null}
      {may ? (
        <>
          <label className="rd-field">Datum vystavení
            <input type="date" value={issued} max={today} min={addDaysToDateOnly(today, -365 * 20)} onChange={(e) => setIssued(e.target.value)} />
          </label>
          {tooOld(issued, months, p.startUtc) ? <p className="rd-hint">V den prohlídky už výpis neplatí. Vraťte ho hráči, ať dodá nový.</p> : null}
          <div className="rd-grow" />
          {review.isError ? <p className="rd-error" role="alert">{review.error.message}</p> : null}
          <div className="rd-decide">
            <button type="button" className="rd-btn is-go" disabled={issued === '' || review.isPending} onClick={() => review.mutate(true)}>Potvrdit výpis</button>
            <button type="button" className="rd-btn" disabled={review.isPending} onClick={() => review.mutate(false)}>Vrátit hráči</button>
          </div>
        </>
      ) : (
        <>
          <div className="rd-grow" />
          <p className="rd-hint">Výpis potvrdí kolega, který má v Nastavení povoleno „Měnit dokumenty pacienta“.</p>
        </>
      )}
    </>
  );
}

function Detail({ orderId, player: p, months, mayAsk, ask, onDone, onBack }: {
  orderId: string; player: ReadinessPlayer; months: number | null; mayAsk: boolean;
  ask: { send: () => void; pending: boolean; problem: string | null }; onDone: (mail: PaperworkRequestOutcome | null) => void; onBack: (() => void) | null;
}) {
  const state = playerState(p);
  const missing = missingSteps(p);
  const asked = justAsked(p);
  return (
    <aside className="rd-side" aria-label={p.name} data-testid="readiness-detail">
      {onBack === null ? null : <button type="button" className="rd-link" onClick={onBack}>Zpět na seznam</button>}
      <h3>{p.name}</h3>
      <p className="rd-soft">{visitWords(p.startUtc)}</p>
      <p className="rd-soft">{p.registration === 'onCard' ? 'Je v kartotéce, registraci nepotřebuje' : known(p)}</p>
      <div className="rd-items">
        {STEPS.map((s) => (
          <div key={s} className="rd-item"><Mark state={p[s]} text={false} /><div><b>{LONG[s]}</b><span>{s === 'report' && p.reportReturned && isMissing(p.report) ? 'Vrátili jsme ho hráči, čekáme na nový' : IN_DETAIL[p[s]]}</span></div></div>
        ))}
      </div>
      {p.atTheDesk.length > 0 ? <p className="rd-hint">Na recepci ještě podepíše: {p.atTheDesk.join(', ')}.</p> : null}
      {p.waitingReports.length > 0 && p.report === 'toCheck' ? (
        <ReportCheck key={p.appointmentId} orderId={orderId} player={p} months={months} onDone={onDone} />
      ) : state === 'missing' ? (
        p.upcoming ? (
          <>
            <p className="rd-soft rd-label">{p.hasEmail ? 'Hráč dostane tento e-mail' : 'Hráč nemá zadaný e-mail, kontaktujte ho prosím telefonicky.'}</p>
            {p.hasEmail ? (
              <div className="rd-mail"><b>K prohlídce nám ještě chybí</b><ul>{missing.map((s) => <li key={s}>{IN_MAIL[s]}</li>)}</ul><u>Doplnit teď</u></div>
            ) : null}
            <div className="rd-grow" />
            {ask.problem !== null ? <p className="rd-error" role="alert">{ask.problem}</p> : null}
            {mayAsk && p.hasEmail ? (
              <button type="button" className="rd-btn is-go" disabled={asked || ask.pending} onClick={ask.send}>{asked ? 'Odesláno právě teď' : ask.pending ? 'Odesílám…' : 'Poslat, co chybí'}</button>
            ) : null}
          </>
        ) : <p className="rd-hint">Prohlídka už začala, podklady doplníte s hráčem na místě.</p>
      ) : (
        <><div className="rd-grow" /><p className="rd-done">Hráč je připravený, nic od něj nepotřebujeme.</p></>
      )}
    </aside>
  );
}

const byNeed = (a: ReadinessPlayer, b: ReadinessPlayer): number =>
  ORDER[playerState(a)] - ORDER[playerState(b)] || a.startUtc.localeCompare(b.startUtc) || a.name.localeCompare(b.name, 'cs');

function Activity({ orderId, activity: a, onChanged }: { orderId: string; activity: ReadinessActivity; onChanged: () => Promise<unknown> }) {
  const phone = useDevice() === 'phone';
  const mayAsk = usePermission('bookings.edit');
  const colorOf = useActivityColor();
  const [filter, setFilter] = useState<Filter>('all');
  const players = [...a.players].sort(byNeed);
  const [chosen, setChosen] = useState<string | null>(phone ? null : (players[0]?.appointmentId ?? null));
  const f = figuresOf(a);
  const count = (s: Filter) => (s === 'all' ? players.length : players.filter((p) => playerState(p) === s).length);
  const owes = (s: Step) => players.filter((p) => isMissing(p[s])).length;
  const shown = filter === 'all' ? players : players.filter((p) => playerState(p) === filter);
  const player = players.find((p) => p.appointmentId === chosen) ?? null;
  const free = Math.max(0, a.seats - f.taken);

  const ask = useMutation({
    mutationFn: (appointmentIds: string[]) => clubReadinessApi.request(orderId, appointmentIds),
    onSuccess: onChanged,
  });
  const answered = ask.data ?? [];
  const one = answered.find((r) => r.appointmentId === chosen);
  /* A výpis went back but its e-mail did not: said at the player, the check itself is gone by then. */
  const [notTold, setNotTold] = useState<{ id: string; why: string } | null>(null);
  const unsent = notTold !== null && notTold.id === chosen && ask.data === undefined ? `Výpis je vrácený, ale e-mail hráči neodešel. ${notTold.why}` : null;
  const problem = ask.isError && ask.variables?.length === 1 ? ask.error.message : one !== undefined && one.outcome !== 'Queued' ? OUTCOME_TEXT[one.outcome] : null;

  const owing = players.filter((p) => p.upcoming && playerState(p) === 'missing');
  const left = owing.filter((p) => canAsk(p) && !justAsked(p)).map((p) => p.appointmentId);
  const many = answered.length > 1 ? sentSummary(answered.map((r) => r.outcome)) : null;

  return (
    <>
      <div className={`rd-body${phone && player !== null ? ' is-detail' : ''}`}>
        <div className="rd-sum">
          <ReadinessOrb percent={percentTaken(f)} color={colorOf(a.activityId)} size={phone ? 86 : 136} />
          <div className="rd-sum-text">
            <strong>Přihlášeno {f.taken} z {a.seats}</strong>
            <span className="rd-soft">{free > 0 ? `volných míst: ${free}` : 'plně obsazeno'}</span>
            <div className="rd-sum-ready"><span>Připraveno</span><span>{f.ready} z {f.taken}</span></div>
            <ReadyBar ready={f.ready ?? 0} of={f.taken} />
          </div>
          <dl>
            {STEPS.map((s) => <div key={s} className={owes(s) > 0 ? 'is-miss' : undefined}><dt>{SHORT[s]} chybí</dt><dd>{owes(s)}</dd></div>)}
            <div className={count('toCheck') > 0 ? 'is-wait' : undefined}><dt>Ke kontrole</dt><dd>{count('toCheck')}</dd></div>
          </dl>
        </div>
        <div className="rd-list">
          <div className="rd-filters" role="group" aria-label="Zobrazit hráče">
            {FILTERS.map(([key, label]) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>{label} {count(key)}</button>)}
          </div>
          <div className="rd-head" aria-hidden="true"><span>Termín</span><span>Hráč</span><span>{STEPS.map((s) => <span key={s}>{SHORT[s]}</span>)}</span></div>
          <div className="rd-rows">
            {shown.map((p) => <Row key={p.appointmentId} player={p} chosen={p.appointmentId === chosen} onChoose={() => { ask.reset(); setChosen(p.appointmentId); }} />)}
            {shown.length === 0 ? <p className="rd-empty">{players.length === 0 ? 'Zatím se nikdo nepřihlásil.' : 'Tady teď nikdo není.'}</p> : null}
          </div>
        </div>
        {player === null ? (phone ? null : <aside className="rd-side" />) : (
          <Detail
            orderId={orderId} player={player} months={a.reportValidityMonths} mayAsk={mayAsk}
            ask={{ send: () => ask.mutate([player.appointmentId]), pending: ask.isPending, problem: problem ?? unsent }}
            onDone={(mail) => { setNotTold(mail === null || mail === 'Queued' ? null : { id: player.appointmentId, why: OUTCOME_TEXT[mail] }); void onChanged(); }} onBack={phone ? () => setChosen(null) : null}
          />
        )}
      </div>
      <div className="rd-foot">
        <p role="status">
          {many !== null && many.problems.length > 0 ? <><b>{many.sent > 0 ? `Odesláno ${toPlayers(many.sent)}.` : 'Nic se neodeslalo.'}</b> {many.problems.join(' ')}</>
            : ask.isError && (ask.variables?.length ?? 0) > 1 ? <b>{ask.error.message}</b>
              : owing.length > 0 ? <><b>Podklady chybí {toPlayers(owing.length)}.</b> Termín jim zůstává.</>
                : <b>{players.length === 0 ? 'Místa čekají na hráče.' : 'Nikomu nic nechybí.'}</b>}
        </p>
        {mayAsk && owing.some(canAsk) ? (
          <button type="button" className={`rd-btn${left.length > 0 ? ' is-go' : ''}`} disabled={left.length === 0 || ask.isPending} onClick={() => ask.mutate(left)}>
            {left.length > 0 ? 'Poslat všem, co jim chybí' : 'Všem odesláno'}
          </button>
        ) : null}
      </div>
    </>
  );
}

export function ReadinessWindow({ group, clubName, startAt, onClose }: { group: ClubGroup; clubName: string; startAt: string; onClose: () => void }) {
  const phone = useDevice() === 'phone';
  const queryClient = useQueryClient();
  const readiness = useReadiness(group.id);
  const colorOf = useActivityColor();
  const [shownId, setShownId] = useState(startAt);
  const activities = readiness.data?.activities ?? [];
  const activity = activities.find((a) => a.activityId === shownId) ?? activities[0];
  const name = activity?.name ?? group.orders.flatMap((o) => o.activitySeats).find((a) => a.activityId === shownId)?.activityName ?? '';

  return (
    <Dialog open onClose={onClose} fullScreen={phone} maxWidth={false} aria-labelledby="readiness-title" slotProps={{ paper: { className: 'rd rd-window', elevation: 0 }, backdrop: { className: 'rd-veil' } }} data-testid="readiness-window">
      <div className="rd-top">
        <div><h2 id="readiness-title">{name}</h2><p className="rd-soft">{clubName}{group.firstDate === null ? '' : `, ${rangeWords(group.firstDate, group.lastDate ?? group.firstDate)}`}</p></div>
        <button type="button" className="rd-close" aria-label="Zavřít" onClick={onClose}><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M2 2l14 14M16 2L2 16" /></svg></button>
      </div>
      {activities.length > 1 ? (
        <div className="rd-tabs" role="group" aria-label="Činnosti">
          {activities.map((a) => {
            const { missing } = figuresOf(a);
            return (
              <button key={a.activityId} type="button" aria-pressed={a.activityId === activity?.activityId} style={{ '--tone': colorOf(a.activityId) } as CSSProperties} onClick={() => setShownId(a.activityId)}>
                <i />{a.name}{missing > 0 ? <em>chybí {missing}</em> : null}
              </button>
            );
          })}
        </div>
      ) : null}
      {activity !== undefined ? (
        <Activity key={activity.activityId} orderId={group.id} activity={activity} onChanged={() => queryClient.invalidateQueries({ queryKey: readinessKey(group.id) })} />
      ) : (
        <div className="rd-body rd-wait-for" role="status">
          {readiness.isError ? <p>Hráče se nepodařilo načíst. <button type="button" className="rd-link" onClick={() => void readiness.refetch()}>Zkusit znovu</button></p>
            : <p>{readiness.data === undefined ? 'Načítám hráče…' : 'Objednávka zatím nemá žádnou činnost.'}</p>}
        </div>
      )}
    </Dialog>
  );
}
