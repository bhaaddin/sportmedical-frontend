/*
 * "Změnit rezervaci" - a booking changed straight in the calendar (the owner, 28. 12. 2026: "najlepšie bude, ak ma to hodí do
 * kalendára a rovno to tam zmením").
 *
 *   - the bar in place of the "Kalendáře" chips says whose booking it is and holds Služba and Činnost (služba first, never a
 *     flat list); another služba switches the board to the calendar that runs it;
 *   - the free places of that činnost light up on the board (Týden) or stand as tiles (Den, and the phone); the week arrows
 *     go on working, "Nejbližší volno" jumps over full weeks;
 *   - a click on a place writes nothing: the dock says what it was and what it will be, and its button does the change;
 *   - Esc and "Zrušit" leave the booking and the board's filters as they were.
 *
 * What is free is the server's answer for THIS booking (`appointmentsApi.places`), and the change sends back exactly the
 * place chosen, so the server never picks a different one. The same činnost in the same calendar is the plain move - it keeps
 * its "Vrátit zpět". Loaded when first used (`BoardSurface`), so the planner's first load does not carry it.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { appointmentsApi } from '../../../../api/appointments';
import type { Appointment } from '../../../../api/bookingContracts';
import { patientsApi } from '../../../../api/patients';
import { errorText } from '../../../../components/booking/errorText';
import { longDate } from '../../../../components/booking/grid/periodTitle';
import { formatMinutes, spanLabel } from '../../../../components/booking/grid/timeRange';
import { GRID_TEXT } from '../../../../components/booking/grid/gridText';
import { notToldText } from '../../../../components/booking/grid/moveDrag';
import { addDaysToDateOnly, formatPragueTime, pragueDateKey } from '../../../../utils/time';
import type { IsoDate } from '../../../model';
import type { PlannerView } from '../../../state/plannerState';
import { Icon } from '../../Icons';
import type { BoardCalendarData } from '../boardCalendar';
import { cardLeftWidth, type BoardGeometry } from '../boardGeometry';
import { boardSettings } from '../boardSettings';
import { yOfMinute } from '../spanBox';
import type { MoveUndo } from '../undoState';
import type { BoardNotice } from '../useBoardMove';
import { ChangeDay } from './ChangeDay';
import { ChangeDock, LEAVE_TEXT } from './ChangeDock';
import { freePlaces, neighbour, type FreePlace } from './changeModel';
import './change.css';

const NOBODY = '00000000-0000-0000-0000-000000000000';
/** "Nejbližší volno" asks four weeks at a time, three times. */
const LOOK_DAYS = 28;
const LOOK_WINDOWS = 3;
/** A place lower than this (design px) has no room for its time; the hover and the dock say it. */
const LABEL_FROM_PX = 13;

export interface ChangeRequest {
  appointmentId: string;
  calendarId: string;
}

export interface ChangeModeProps {
  request: ChangeRequest;
  calendar: BoardCalendarData;
  days: readonly { date: IsoDate; weekName: string; label: string }[];
  view: PlannerView;
  selectedDate: IsoDate;
  today: IsoDate;
  geometry: BoardGeometry;
  /** The calendars each day is split into, or null. */
  split: readonly string[] | null;
  boardEl: HTMLElement | null;
  dayEl: HTMLElement | null;
  onGo: (day: IsoDate) => void;
  /** Written: the board reloads and, for a plain move, offers the way back. */
  onChanged: (notice: BoardNotice | null, undo: MoveUndo | null) => Promise<void>;
  /** The change is over (it was written). */
  onClose: () => void;
  /** The desk leaves without a change: "Neměnit, nechat jak je", Esc. */
  onLeave: () => void;
}

export default function ChangeMode(props: ChangeModeProps) {
  const { request, onLeave } = props;
  const { t } = useTranslation();
  const booking = useQuery({
    queryKey: ['appointment', request.calendarId, request.appointmentId],
    queryFn: () => appointmentsApi.get(request.calendarId, request.appointmentId),
  });
  if (booking.data) return <ChangeBody {...props} booking={booking.data} reread={() => void booking.refetch()} />;
  return (
    <div className="calendar-strip change-bar" role="group" aria-label="Změna rezervace" data-testid="change-bar">
      <span className="change-status" role="status">{booking.isError ? errorText(booking.error, t) : 'Načítám rezervaci…'}</span>
      <button type="button" className="control change-cancel" onClick={onLeave}>{LEAVE_TEXT}</button>
    </div>
  );
}

function ChangeBody({
  calendar, days, view, selectedDate, today, geometry, split, boardEl, dayEl, onGo, onChanged, onClose, onLeave, booking, reread,
}: ChangeModeProps & { booking: Appointment; reread: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { catalogue, groups, calendarById, alias } = calendar;
  const current = catalogue.activities.get(booking.activityId) ?? null;
  const hasPatient = booking.patientId !== '' && booking.patientId !== NOBODY;
  const patient = useQuery({
    queryKey: ['patient', booking.patientId],
    queryFn: () => patientsApi.getById(booking.patientId),
    enabled: hasPatient,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const who = patient.data?.fullName || booking.unregisteredName || (hasPatient ? 'pacient' : 'rezervace bez pacienta');

  /* ---- what it will be for ---- */
  const services = useMemo(() => groups.filter((g) => g.serviceId !== null && g.activities.length > 0), [groups]);
  const [serviceId, setServiceId] = useState(() => current?.serviceId ?? '');
  const [activityId, setActivityId] = useState(booking.activityId);
  const service = services.find((g) => g.serviceId === serviceId) ?? null;
  const [chosen, setChosen] = useState<FreePlace | null>(null);
  const chooseService = (id: string) => {
    const offered = services.find((g) => g.serviceId === id)?.activities ?? [];
    setServiceId(id);
    setActivityId(id === current?.serviceId ? booking.activityId : offered.length === 1 ? offered[0]!.id : '');
    setChosen(null);
  };

  /* ---- where it could go, for the week on screen ---- */
  const from = days[0]!.date;
  const to = days[days.length - 1]!.date;
  const answer = useQuery({
    queryKey: ['appointment-places', booking.calendarId, booking.id, activityId, from, to],
    queryFn: () => appointmentsApi.places(booking.calendarId, booking.id, activityId, from, to),
    enabled: activityId !== '',
    refetchInterval: 60_000,
  });
  const places = useMemo(() => freePlaces(answer.data ?? [], booking, activityId), [answer.data, booking, activityId]);
  const offering = useMemo(() => new Set(places.map((p) => p.calendarId)), [places]);
  const loading = activityId !== '' && answer.isPending;

  /* ---- the board shows the calendars the činnost runs in; its own filters come back at the end ---- */
  const before = useRef(boardSettings.getState());
  const keepShown = useRef<string | null>(null);
  const currentOffers = offering.has(booking.calendarId);
  const shownKey = useMemo(() => {
    const ids = new Set(service?.calendarIds ?? [booking.calendarId]);
    if (currentOffers) ids.add(booking.calendarId);
    return [...ids].join(',');
  }, [service, currentOffers, booking.calendarId]);
  useEffect(() => boardSettings.show({ ticked: new Set(shownKey.split(',')), serviceSet: null, employeeId: null }), [shownKey]);
  useEffect(() => {
    const was = before.current;
    return () => {
      const target = keepShown.current;
      const visible = target === null || was.ticked === null || was.ticked.has(target);
      boardSettings.show(visible ? { ticked: was.ticked, serviceSet: target === null ? was.serviceSet : null, employeeId: target === null ? was.employeeId : null } : { ticked: new Set([target!]), serviceSet: null, employeeId: null });
    };
  }, []);

  /* ---- "Nejbližší volno" ---- */
  const look = useMutation({
    mutationFn: async () => {
      let start = addDaysToDateOnly(to, 1);
      if (start < today) start = today;
      for (let i = 0; i < LOOK_WINDOWS; i += 1) {
        const end = addDaysToDateOnly(start, LOOK_DAYS - 1);
        const found = freePlaces(await appointmentsApi.places(booking.calendarId, booking.id, activityId, start, end), booking, activityId)[0];
        if (found) return found;
        start = addDaysToDateOnly(end, 1);
      }
      return null;
    },
    onSuccess: (found) => {
      if (found) onGo(found.day);
    },
  });
  const forgetLook = look.reset;
  useEffect(() => forgetLook(), [from, activityId, forgetLook]);

  /* ---- writing it ---- */
  const [untold, setUntold] = useState<string | null>(null);
  const activityName = catalogue.activities.get(activityId)?.name ?? (activityId === booking.activityId ? booking.activityName : '');
  const change = useMutation({
    mutationFn: async ({ place, notify }: { place: FreePlace; notify: boolean }) => {
      const plainMove = activityId === booking.activityId && place.calendarId === booking.calendarId;
      const ifMatch = booking.concurrencyToken ?? null;
      const told = plainMove
        ? await appointmentsApi.reschedule(booking.calendarId, booking.id, place.startUtc, undefined, { notifyPatient: notify, ifMatch })
        : await appointmentsApi.changeActivity(booking.calendarId, booking.id, { activityId, startUtc: place.startUtc, calendarId: place.calendarId, notifyPatient: notify, ifMatch });
      return { told, plainMove };
    },
    onSuccess: async ({ told, plainMove }, { place, notify }) => {
      keepShown.current = place.calendarId;
      const why = notify && told && told.patientNotified === false ? notToldText(told.reason) : null;
      setChosen(null);
      onGo(place.day);
      for (const key of ['appointment', 'appointment-history', 'availability']) void queryClient.invalidateQueries({ queryKey: [key], refetchType: 'none' });
      await onChanged(
        why === null ? { text: `Rezervace změněna · ${notify ? GRID_TEXT.movedNotify : GRID_TEXT.movedSilent}`, tone: 'info' } : null,
        plainMove ? { kind: 'move', calendarId: booking.calendarId, appointmentId: booking.id, fromStartUtc: booking.startUtc, notifyPatient: notify } : null,
      );
      if (why === null) onClose();
      else setUntold(why);
    },
    onError: () => {
      /* Somebody was faster: what is free, and the booking itself, are read again before the desk tries once more. */
      reread();
      void answer.refetch();
    },
  });
  const clearError = change.reset;
  const choose = useCallback((place: FreePlace | null) => {
    clearError();
    setChosen(place);
  }, [clearError]);

  /* Esc leaves at once, a chosen place or not. Not while a dialog or a write is open. */
  const escape = useRef<() => void>(() => undefined);
  escape.current = () => {
    if (change.isPending || untold !== null) return;
    onLeave();
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('[role="dialog"]:not([inert])')) return;
      escape.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (untold !== null) {
    return (
      <Dialog open onClose={onClose} fullWidth maxWidth="xs">
        <DialogTitle>Rezervace změněna</DialogTitle>
        <DialogContent>
          <Alert severity="warning">{`Změna je uložená, ale ${untold}. Dejte mu prosím vědět jinak.`}</Alert>
        </DialogContent>
        <DialogActions>
          <Button variant="contained" autoFocus onClick={onClose} sx={{ minHeight: 44 }}>Rozumím</Button>
        </DialogActions>
      </Dialog>
    );
  }

  const full = !loading && !answer.isError && activityId !== '' && places.length === 0;
  const status = activityId === ''
    ? 'Vyberte činnost'
    : answer.isError
      ? errorText(answer.error, t)
      : loading
        ? 'Hledám volná místa…'
        : full
          ? (look.data === null ? 'V příštích 12 týdnech není volno' : look.isError ? errorText(look.error, t) : 'Tento týden není volno')
          : view === 'month'
            ? 'Vyberte den'
            : view === 'day'
              ? 'Vyberte nový čas'
              : 'Klikněte na volné místo';
  const nameOf = (id: string) => calendarById.get(id)?.name ?? '';
  const dayOf = pragueDateKey(booking.startUtc);
  const earlier = chosen ? neighbour(places, chosen, -1) : null;
  const later = chosen ? neighbour(places, chosen, 1) : null;
  const columns = days.map((d) => d.date);

  return (
    <>
      <div className="calendar-strip change-bar" role="group" aria-label="Změna rezervace" data-testid="change-bar">
        <span className="change-who">
          <strong>{who}</strong>
          <small>{longDate(dayOf, false).toLowerCase()} v {formatPragueTime(booking.startUtc)}, {booking.activityName}</small>
        </span>
        {services.length > 1 ? (
          <label className="filter-select change-select">
            <span className="change-label">Služba</span>
            <select value={serviceId} disabled={change.isPending} onChange={(event) => chooseService(event.target.value)}>
              {service === null ? <option value={serviceId}>Vyberte službu</option> : null}
              {services.map((g) => <option key={g.id} value={g.serviceId!}>{g.name}</option>)}
            </select>
            <Icon name="chevron-down" />
          </label>
        ) : null}
        <label className="filter-select change-select">
          <span className="change-label">Činnost</span>
          <select value={activityId} disabled={change.isPending} onChange={(event) => { setActivityId(event.target.value); choose(null); }}>
            {activityId === '' ? <option value="">Vyberte činnost</option> : null}
            {/* a činnost taken off the price list is still what this booking is for */}
            {activityId !== '' && !service?.activities.some((a) => a.id === activityId) ? <option value={activityId}>{activityName}</option> : null}
            {(service?.activities ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}, {catalogue.activities.get(a.id)?.durationMinutes} min</option>)}
          </select>
          <Icon name="chevron-down" />
        </label>
        <span className={`change-status${full || answer.isError ? ' is-empty' : ''}`} role="status">{status}</span>
        {full && look.data !== null ? (
          <button type="button" className="control change-look" disabled={look.isPending} onClick={() => look.mutate()}>{look.isPending ? 'Hledám…' : 'Nejbližší volno'}</button>
        ) : null}
        <button type="button" className="control change-cancel" disabled={change.isPending} onClick={onLeave}>{LEAVE_TEXT}</button>
      </div>

      {view === 'week' && boardEl
        ? createPortal(
            <div className="change-places" data-testid="change-places">
              {places.map((p) => {
                const col = columns.indexOf(p.day);
                if (col < 0) return null;
                const sub = split ? Math.max(0, split.indexOf(alias.get(p.calendarId) ?? p.calendarId)) : 0;
                const height = Math.max(4, (p.until - p.start) * geometry.pxPerMinute - 1);
                return (
                  <button
                    key={p.key}
                    type="button"
                    className={`change-place${p.original ? ' is-original' : ''}${p.key === chosen?.key ? ' is-chosen' : ''}`}
                    data-board-item="change-place"
                    aria-pressed={p.key === chosen?.key}
                    aria-label={`${longDate(p.day, false)} v ${formatMinutes(p.start)}, ${p.original ? 'původní čas' : 'volno'}${offering.size > 1 ? `, ${nameOf(p.calendarId)}` : ''}`}
                    disabled={change.isPending}
                    style={{ ...cardLeftWidth(col, 0, 1, sub, split?.length ?? 1), top: yOfMinute(geometry, p.start), height, '--full': `${(p.end - p.start) * geometry.pxPerMinute}px` } as CSSProperties}
                    onClick={() => choose(p)}
                  >
                    {height >= LABEL_FROM_PX ? <span>{formatMinutes(p.start)}{p.original ? ' původní' : ''}</span> : null}
                    <i aria-hidden="true">{spanLabel(p)}</i>
                  </button>
                );
              })}
            </div>,
            boardEl,
          )
        : null}

      {view === 'day' && dayEl
        ? createPortal(
            <ChangeDay
              days={days}
              day={selectedDate}
              places={places}
              chosen={chosen}
              loading={loading}
              names={offering.size > 1 ? new Map([...offering].map((id) => [id, nameOf(id)])) : null}
              onDay={(day) => onGo(day)}
              onChoose={choose}
            />,
            dayEl,
          )
        : null}

      {chosen ? (
        <ChangeDock
          was={{ startUtc: booking.startUtc, endUtc: booking.endUtc, activity: booking.activityName, calendar: nameOf(booking.calendarId) }}
          will={{ startUtc: chosen.startUtc, endUtc: chosen.endUtc, activity: activityName, calendar: nameOf(chosen.calendarId) }}
          mayTell={hasPatient}
          busy={change.isPending}
          error={change.error ? errorText(change.error, t) : null}
          onEarlier={earlier ? () => { choose(earlier); if (view === 'day') onGo(earlier.day); } : null}
          onLater={later ? () => { choose(later); if (view === 'day') onGo(later.day); } : null}
          onLeave={onLeave}
          onBack={() => choose(null)}
          onConfirm={(notify) => change.mutate({ place: chosen, notify })}
        />
      ) : null}
    </>
  );
}
