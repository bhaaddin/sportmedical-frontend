/*
 * ClubOverviewDeck - the panel under the calendar on a club's own screen while nothing is being planned. It answers two
 * questions: where the club's order is (the five steps on top) and what there is to do now.
 *
 *   the club has not filled the order in    send the link again, or fill it in for the club
 *   the club has answered                   how many places fit the days it chose; add a day, or check and confirm
 *   players are signing up                  one circle per činnost: places taken, and under it how many players are ready.
 *                                           A circle opens the window with the players (`ReadinessWindow`).
 *
 * Everything else of the order is one button away ("Otevřít objednávku"); a new order is started from the toolbar.
 */
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { clubReadinessApi, readinessKey } from '../../api/clubReadiness';
import { fetchBlockableActivities } from '../../api/clubBlocks';
import { hasLinkToSend } from '../../components/clubs/orders/orderWindows';
import type { ClubGroup } from './clubGroups';
import { emptyDeckReason } from './ClubDeckEmpty';
import { useClubPlanner, type ClubPlannerValue } from './ClubPlannerContext';
import { dayOf, dayWords, figuresFrom, percentTaken, rangeWords, type ActivityFigures } from './readiness';
import { ReadinessOrb, ReadyBar } from './ReadinessOrb';
import { useRequestedFit } from './useRequestedFit';
import './readiness.css';

const STEPS = ['Odkaz odeslán', 'Klub vyplnil', 'Termíny potvrzeny', 'Hráči se přihlašují', 'Prohlídky'];
/** Circles the panel has room for; with more, the last place says how many are left. */
const ROOM = 6;

function stepNow(group: ClubGroup, today: string): number {
  switch (group.root.status) {
    case 'Invited': return 1;
    case 'Requested': return 2;
    case 'Confirmed': return group.firstDate !== null && group.firstDate <= today ? 4 : 3;
    default: return 4;
  }
}

function Path({ now }: { now: number }) {
  return (
    <ol className="rd-path" aria-label="Kde objednávka je">
      {STEPS.map((text, i) => (
        <li key={text} className={i === now ? 'is-now' : i > now ? 'is-next' : undefined} aria-current={i === now ? 'step' : undefined}><i />{text}</li>
      ))}
    </ol>
  );
}

export const useReadiness = (orderId: string, enabled = true) =>
  useQuery({ queryKey: readinessKey(orderId), queryFn: () => clubReadinessApi.get(orderId), enabled, retry: false });

/** The colour a činnost has in the calendar. */
export function useActivityColor(): (activityId: string) => string {
  const activities = useQuery({ queryKey: ['club-block-activities'], queryFn: fetchBlockableActivities, staleTime: 5 * 60 * 1000 });
  return (id) => activities.data?.find((a) => a.id === id)?.colorHex ?? '#1b8aff';
}

function Circle({ figures: f, small, onOpen }: { figures: ActivityFigures; small: boolean; onOpen: () => void }) {
  const colorOf = useActivityColor();
  return (
    <button type="button" className="rd-activity" data-testid="ov-activity" data-activity-id={f.activityId} onClick={onOpen}>
      <ReadinessOrb percent={percentTaken(f)} color={colorOf(f.activityId)} size={small ? 46 : 86} />
      <span>
        <span className="rd-name" title={f.name}>{f.name}</span>
        {small ? (
          <span className="rd-line"><span><b>{f.taken}</b> z {f.seats}</span>{f.ready === null || f.taken === 0 ? null : <span>připraveno <b>{f.ready}</b> z {f.taken}</span>}</span>
        ) : (
          <>
            <span className="rd-line">Přihlášeno <b>{f.taken} z {f.seats}</b></span>
            {f.ready === null || f.taken === 0 ? null : <span className="rd-line"><span>Připraveno</span><b>{f.ready} z {f.taken}</b></span>}
          </>
        )}
        {f.ready === null || f.taken === 0 ? null : <ReadyBar ready={f.ready} of={f.taken} />}
      </span>
    </button>
  );
}

function Players({ group, club }: { group: ClubGroup; club: ClubPlannerValue }) {
  const readiness = useReadiness(group.id);
  const figures = figuresFrom(readiness.data, group.orders);
  const shown = figures.length > ROOM ? figures.slice(0, ROOM - 1) : figures;
  const rest = figures.length - shown.length;
  const small = figures.length > 3;
  return (
    <>
      <div className={`rd-activities${small ? ' is-small' : ''}`} data-count={figures.length}>
        {shown.map((f) => <Circle key={f.activityId} figures={f} small={small} onOpen={() => club.openActivity(f.activityId)} />)}
        {rest > 0 ? (
          <button type="button" className="rd-activity rd-more" data-testid="ov-more-activities" onClick={() => club.openActivity(figures[shown.length]!.activityId)}>
            <b>+{rest}</b><span>Další činnosti</span>
          </button>
        ) : null}
      </div>
      {readiness.isError ? (
        <p className="rd-note" role="status">Připravenost hráčů se nepodařilo načíst. <button type="button" onClick={() => void readiness.refetch()}>Zkusit znovu</button></p>
      ) : null}
    </>
  );
}

function Say({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="rd-say" data-testid="club-overview-say"><strong>{title}</strong>{children === undefined ? null : <span>{children}</span>}</div>;
}

interface Action { id: string; label: string; go?: boolean; run: () => void }

function Actions({ of }: { of: (Action | null)[] }) {
  return (
    <div className="rd-actions" data-testid="club-overview-actions" role="group" aria-label="Co dál">
      {of.map((a) => (a === null ? null : <button key={a.id} type="button" className={`rd-btn${a.go ? ' is-go' : ''}`} data-testid={a.id} onClick={a.run}>{a.label}</button>))}
    </div>
  );
}

function Requested({ group, club, open }: { group: ClubGroup; club: ClubPlannerValue; open: Action }) {
  const order = group.root;
  const fit = useRequestedFit(order);
  const days = order.requestedDates ?? [];
  const wants = `Klub chce ${order.totalSeats} ${order.totalSeats === 1 ? 'místo' : order.totalSeats < 5 ? 'místa' : 'míst'}`;
  const short = fit !== null && fit < order.totalSeats;
  return (
    <div className="rd-row">
      {short ? (
        <Say title={`${wants}, vejde se ${fit}`}>{fit > 0 ? `Přidejte den, nebo potvrďte jen ${fit} míst.` : 'Přidejte den, nebo s klubem domluvte jiný termín.'}</Say>
      ) : (
        <Say title={fit === null ? 'Klub objednávku vyplnil' : `${wants}, vejdou se všichni`}>
          {days.length > 0 ? `Klub si vybral ${days.length === 1 ? dayWords(days[0]!) : rangeWords(days[0]!, days[days.length - 1]!)}.` : 'Zkontrolujte ji a potvrďte termíny.'}
        </Say>
      )}
      <Actions of={[
        short ? { id: 'ov-add-day', label: 'Přidat den', run: () => club.planRequest(order) } : null,
        { id: 'ov-process-request', label: 'Zkontrolovat a potvrdit', go: true, run: () => club.processOrder(order) },
        open,
      ]} />
    </div>
  );
}

export function ClubOverviewDeck() {
  const club = useClubPlanner();
  if (club === null) return null;
  const group = club.selected;
  const frame = (children: ReactNode) => (
    <section className="planning-cards club-overview-deck" id="planning-cards" aria-label="Objednávka klubu" data-testid="club-overview-deck" data-status={group?.root.status ?? 'none'} data-order={group?.code ?? ''}>
      <div className="rd rd-dock">{children}</div>
    </section>
  );
  if (group === null) {
    return frame(
      <div className="rd-row">
        <Say title={emptyDeckReason(null, null)}>Pošlete klubu odkaz na objednávku, nebo ji vyplňte sami.</Say>
        <Actions of={[{ id: 'ov-new-order', label: 'Nová objednávka klubu', go: true, run: club.newOrder }]} />
      </div>,
    );
  }

  const order = group.root;
  const open: Action = { id: 'ov-open-order', label: 'Otevřít objednávku', run: () => club.openOrder(order.id) };
  const linkable = hasLinkToSend(order);

  if (order.status === 'Invited') {
    return frame(
      <>
        <Path now={1} />
        <div className="rd-row">
          <Say title="Klub zatím nevyplnil objednávku">{order.createdAtUtc !== '' ? `Objednávka na klub čeká od ${dayOf(order.createdAtUtc)}.` : 'Objednávka čeká na klub.'}</Say>
          <Actions of={[
            linkable && order.formUrl !== '' ? { id: 'ov-fill-in', label: 'Vyplnit za klub', run: () => { window.open(order.formUrl, '_blank', 'noopener'); } } : null,
            linkable ? { id: 'ov-send-link', label: 'Poslat odkaz znovu', go: true, run: () => club.sendLink(order) } : null,
            open,
          ]} />
        </div>
      </>,
    );
  }
  if (order.status === 'Requested') return frame(<><Path now={2} /><Requested group={group} club={club} open={open} /></>);
  return frame(
    <div className="rd-split">
      <div>
        <Path now={stepNow(group, club.data.today)} />
        <Players group={group} club={club} />
      </div>
      <Actions of={[
        linkable && group.nextDate !== null ? { id: 'ov-remind-club', label: 'Připomenout klubu', go: true, run: () => club.sendLink(order) } : null,
        open,
      ]} />
    </div>,
  );
}

export default ClubOverviewDeck;
