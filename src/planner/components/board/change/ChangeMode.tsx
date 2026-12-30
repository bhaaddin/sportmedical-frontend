/*
 * "Změnit rezervaci" - a booking changed straight in the calendar (the owner, 28. 12. 2026: "najlepšie bude, ak ma to hodí do
 * kalendára a rovno to tam zmením").
 *
 *   - ONE panel under the calendar (`ChangeDock`) says whose booking it is and holds Služba, Činnost and Den a čas, each as
 *     "bylo -> bude" (služba first, never a flat list); another služba switches the board to the calendar that runs it;
 *   - the free places of that činnost light up on the board (Týden) or stand as tiles (Den, and the phone); the week arrows
 *     go on working, "Nejbližší volno" jumps over full weeks. The day and the time are chosen here and nowhere else;
 *   - a click on a place writes nothing: the panel shows it and its button does the change;
 *   - Esc and "Neměnit, nechat jak je" leave the booking and the board's filters as they were.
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
import { addDaysToDateOnly } from '../../../../utils/time';
import type { IsoDate } from '../../../model';
import type { PlannerView } from '../../../state/plannerState';
import { useStage } from '../../PlannerStage';
import type { BoardCalendarData } from '../boardCalendar';
import { calendarIconName } from '../calendarIcon';
import { cardLeftWidth, type BoardGeometry } from '../boardGeometry';
import { boardSettings } from '../boardSettings';
import { yOfMinute } from '../spanBox';
import type { MoveUndo } from '../undoState';
import type { BoardNotice } from '../useBoardMove';
import { ChangeDay } from './ChangeDay';
import { ChangeDock, DockWaiting, type DockOption } from './ChangeDock';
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

/** A remote desktop may hand the key over with its position only, without its name. */
const isEscape = (event: KeyboardEvent): boolean => event.key === 'Escape' || event.code === 'Escape';

/**
 * A window of THIS app over the panel: its Esc is its own. Asked of our own layers only - a browser extension may keep a
 * `role="dialog"` of its own on the page all day, and the panel then never closed (the owner's desk, 29. 12. 2026).
 */
const windowOver = (): boolean =>
  document.querySelector('.MuiModal-root:not(.MuiModal-hidden)') !== null
  || [...document.querySelectorAll('.sm-planner [role="dialog"]:not([inert])')].some((d) => typeof d.checkVisibility !== 'function' || d.checkVisibility());

export default function ChangeMode(props: ChangeModeProps) {
  const { request, onLeave } = props;
  const { t } = useTranslation();
  const { stageEl } = useStage();
  /* Esc leaves at once - also while the booking is still read or could not be. Not while a window is open over it or a write runs.
     Heard first (capture) and whatever anybody else on the page did with the key: an extension must not be able to keep it. */
  const held = useRef(false);
  const leave = useRef(onLeave);
  leave.current = onLeave;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!isEscape(event) || held.current || windowOver()) return;
      leave.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  const booking = useQuery({
    queryKey: ['appointment', request.calendarId, request.appointmentId],
    queryFn: () => appointmentsApi.get(request.calendarId, request.appointmentId),
  });
  if (booking.data) return <ChangeBody {...props} booking={booking.data} held={held} reread={() => void booking.refetch()} />;
  return <DockWaiting stageEl={stageEl} text={booking.isError ? errorText(booking.error, t) : 'Načítám rezervaci…'} onLeave={onLeave} />;
}

function ChangeBody({
  calendar, days, view, selectedDate, today, geometry, split, boardEl, dayEl, onGo, onChanged, onClose, onLeave, booking, reread, held,
}: ChangeModeProps & { booking: Appointment; reread: () => void; held: { current: boolean } }) {
  const { t } = useTranslation();
  const { stageEl, layout } = useStage();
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

  const holds = change.isPending || untold !== null;
  useEffect(() => {
    held.current = holds;
    return () => { held.current = false; };
  }, [held, holds]);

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
    ? 'nejdřív vyberte činnost'
    : answer.isError
      ? errorText(answer.error, t)
      : loading
        ? 'hledám volné časy…'
        : full
          ? (look.data === null ? 'v příštích 12 týdnech není volno' : look.isError ? errorText(look.error, t) : 'tento týden není volno')
          : view === 'month'
            ? 'nejdřív vyberte den v kalendáři'
            : 'nový čas vyberte v kalendáři';
  const nameOf = (id: string) => calendarById.get(id)?.name ?? '';
  const earlier = chosen ? neighbour(places, chosen, -1) : null;
  const later = chosen ? neighbour(places, chosen, 1) : null;
  const columns = days.map((d) => d.date);
  /* ---- the panel's two choices ---- */
  const serviceOption = (g: (typeof services)[number]): DockOption => ({ id: g.serviceId!, name: g.name, icon: calendarIconName(g.calendarName, g.name) });
  const activityOption = (id: string, name: string): DockOption => ({ id, name, minutes: catalogue.activities.get(id)?.durationMinutes });
  const wasService = services.find((g) => g.serviceId === current?.serviceId);
  /* a činnost taken off the price list is still what this booking is for */
  const offered = (service?.activities ?? []).map((a) => activityOption(a.id, a.name));
  const wasActivity: DockOption = { ...activityOption(booking.activityId, booking.activityName), minutes: Math.round((Date.parse(booking.endUtc) - Date.parse(booking.startUtc)) / 60_000) };

  return (
    <>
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

      <ChangeDock
        stageEl={stageEl}
        layout={layout}
        who={who}
        service={services.length > 1 ? {
          was: wasService ? serviceOption(wasService) : { id: '', name: 'Bez služby', icon: 'calendar' },
          will: service ? serviceOption(service) : null,
          options: services.map(serviceOption),
          onPick: chooseService,
        } : null}
        activity={{
          was: wasActivity,
          will: activityId === '' ? null : activityId === booking.activityId ? wasActivity : activityOption(activityId, activityName),
          options: activityId === '' || offered.some((a) => a.id === activityId) ? offered : [wasActivity, ...offered],
          onPick: (id) => { setActivityId(id); choose(null); },
        }}
        time={{
          was: booking,
          will: chosen,
          calendarName: chosen && chosen.calendarId !== booking.calendarId ? nameOf(chosen.calendarId) : null,
          status,
          statusTone: full || answer.isError ? 'warning' : 'info',
          onLook: full && look.data !== null ? () => look.mutate() : null,
          looking: look.isPending,
          onEarlier: earlier ? () => { choose(earlier); if (view === 'day') onGo(earlier.day); } : null,
          onLater: later ? () => { choose(later); if (view === 'day') onGo(later.day); } : null,
        }}
        mayTell={hasPatient || !!booking.unregisteredEmail}
        busy={change.isPending}
        error={change.error ? errorText(change.error, t) : null}
        onLeave={onLeave}
        onConfirm={(notify) => { if (chosen) change.mutate({ place: chosen, notify }); }}
      />
    </>
  );
}
