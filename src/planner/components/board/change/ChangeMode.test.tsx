/*
 * "Změnit rezervaci" on the real board with the calendar API mocked: what is asked for, what is written and that nothing is
 * written before the dock's button. The rules of the places are in changeModel.test.ts; the free times themselves are the server's.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { Activity, Appointment, Calendar, DayAppointment, PreviewDay } from '../../../../api/bookingContracts';
import { addDaysToDateOnly } from '../../../../utils/time';
import { DemoDataSource } from '../../../data/DemoDataSource';
import { DialogLayer } from '../../DialogLayer';
import { Toast } from '../../Toast';
import { PlannerGate } from '../../PlannerGate';
import { PlannerProviders } from '../../PlannerProviders';
import { PlannerStage } from '../../PlannerStage';
import { WeekBoardPanel } from '../../WeekBoardPanel';
import { BoardConfigProvider } from '../boardConfig';
import { boardSettings } from '../boardSettings';

vi.mock('../../../../api/calendars', () => ({ calendarsApi: { list: vi.fn() } }));
vi.mock('../../../../api/clinicServices', () => ({ clinicServicesApi: { list: vi.fn() } }));
vi.mock('../../../../api/workingHours', () => ({ workingHoursApi: { preview: vi.fn() } }));
vi.mock('../../../../api/appointments', () => ({
  appointmentsApi: { get: vi.fn(), places: vi.fn(), range: vi.fn(), blocks: vi.fn(), reschedule: vi.fn(), changeActivity: vi.fn() },
}));
vi.mock('../../../../api/activities', () => ({ activitiesApi: { list: vi.fn() } }));
vi.mock('../../../../api/patients', () => ({ patientsApi: { getById: vi.fn() } }));
vi.mock('../../../../api/client', () => ({ default: { get: vi.fn().mockRejectedValue(new Error('offline')) }, client: {} }));
vi.mock('../../../../api/displaySettings', async (importActual) => {
  const actual = await importActual<typeof import('../../../../api/displaySettings')>();
  return { ...actual, useCalendarDisplay: vi.fn(() => ({ settings: actual.CALENDAR_DISPLAY_OFFLINE, loaded: true })) };
});
vi.mock('../../../../components/booking/NewAppointmentDialog', () => ({ NewAppointmentDialog: () => <div role="dialog" data-testid="new-appointment" /> }));
vi.mock('../../../../components/booking/AppointmentDetail', () => ({
  AppointmentDetail: (props: { onChangeBooking?: (a: unknown) => void }) => (
    <div role="dialog" data-testid="appointment-detail">
      <button type="button" onClick={() => props.onChangeBooking?.(booking)}>Změnit rezervaci</button>
    </div>
  ),
}));

import { calendarsApi } from '../../../../api/calendars';
import { clinicServicesApi } from '../../../../api/clinicServices';
import { workingHoursApi } from '../../../../api/workingHours';
import { appointmentsApi } from '../../../../api/appointments';
import { activitiesApi } from '../../../../api/activities';
import { patientsApi } from '../../../../api/patients';

const TODAY = '2026-12-09'; // Wednesday, CET
const booking = {
  id: 'b1', calendarId: 'c1', patientId: 'p1', activityId: 'a1', activityName: 'Kontrola', status: 0,
  startUtc: '2026-12-10T08:00:00Z', endUtc: '2026-12-10T08:30:00Z', concurrencyToken: 'pg-xmin-v1.7',
} as unknown as Appointment;
const row = { ...booking, patientName: 'Jan Novák', isRunningLate: false, checkedInUtc: null, paperwork: null, partnerName: null, clubDiscountPercent: null, paymentState: 'none', invoiceId: null } as unknown as DayAppointment;

const calendar = (id: string, name: string, clinicServiceId: string): Calendar => ({
  id, name, clinicServiceId, color: '#999999', location: '', displayStepMinutes: 30, isActive: true, sortOrder: 0,
  publicMinimumNoticeMinutes: null, publicHorizonDays: null, publicHoldMinutes: null, publicCancellationHours: null,
});
const activity = (id: string, name: string, clinicServiceId: string, durationMinutes: number) =>
  ({ id, name, clinicServiceId, durationMinutes, slug: id, color: '#336699', publicNote: '', isPubliclyBookable: true, sortOrder: 0, isActive: true }) as unknown as Activity;
const slot = (day: string, from: string, to: string) => ({ startUtc: `${day}T${from}:00Z`, endUtc: `${day}T${to}:00Z` });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-09T08:15:00Z'));
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.localStorage.setItem('permissions', JSON.stringify(['bookings.create', 'bookings.edit']));
  boardSettings.reset();
  vi.mocked(calendarsApi.list).mockResolvedValue([calendar('c1', 'Ordinace', 's1'), calendar('c2', 'Fyzio', 's2')]);
  vi.mocked(clinicServicesApi.list).mockResolvedValue([
    { id: 's1', name: 'Prohlídky', description: '', sortOrder: 0, isActive: true, activities: 2, calendars: 1, colorHex: null },
    { id: 's2', name: 'Fyzioterapie', description: '', sortOrder: 1, isActive: true, activities: 1, calendars: 1, colorHex: null },
  ]);
  vi.mocked(activitiesApi.list).mockResolvedValue({ activities: [activity('a1', 'Kontrola', 's1', 30), activity('a2', 'Velká prohlídka', 's1', 60), activity('a3', 'Konzultace', 's2', 45)], warnings: [] });
  vi.mocked(workingHoursApi.preview).mockImplementation(async (id, from, to) => {
    const rows: PreviewDay[] = [];
    for (let d = from; d <= to; d = addDaysToDateOnly(d, 1)) {
      rows.push({
        date: d, isOpen: true, closedBecause: null, startTime: '08:00:00', endTime: '16:00:00', breakStart: null, breakEnd: null,
        workerUserId: 'u1', workerDisplayName: 'Anna Černá', isChangedByOverride: false, offeredActivityIds: id === 'c1' ? ['a1', 'a2'] : ['a3'],
      });
    }
    return rows;
  });
  vi.mocked(appointmentsApi.get).mockReset().mockResolvedValue(booking);
  vi.mocked(appointmentsApi.range).mockResolvedValue([row]);
  vi.mocked(appointmentsApi.blocks).mockResolvedValue([]);
  vi.mocked(appointmentsApi.reschedule).mockReset().mockResolvedValue(null);
  vi.mocked(appointmentsApi.changeActivity).mockReset().mockResolvedValue(null);
  vi.mocked(patientsApi.getById).mockResolvedValue({ id: 'p1', fullName: 'Jan Novák' } as never);
  vi.mocked(appointmentsApi.places).mockReset().mockImplementation(async (_c, _id, activityId) =>
    activityId === 'a3'
      ? [{ calendarId: 'c2', slots: [slot('2026-12-11', '10:00', '10:45')] }]
      : [{ calendarId: 'c1', slots: [slot('2026-12-10', '08:00', activityId === 'a2' ? '09:00' : '08:30'), slot('2026-12-11', '09:00', activityId === 'a2' ? '10:00' : '09:30')] }]);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const handed = { changeAppointment: { id: 'b1', calendarId: 'c1', startUtc: booking.startUtc } };
function mount(state: unknown = handed, layout: 'desktop' | 'phone' = 'desktop') {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/planovani', state }]}>
      <BoardConfigProvider value={{ realCalendar: true, mode: 'standard', excludeClubId: null, nowMinute: 10 * 60 }}>
        <PlannerProviders source={new DemoDataSource({ today: TODAY })} today={TODAY} initialDate={TODAY}>
          <PlannerStage scale={1} layout={layout}>
            <PlannerGate>
              <WeekBoardPanel />
              <DialogLayer />
              <Toast />
            </PlannerGate>
          </PlannerStage>
        </PlannerProviders>
      </BoardConfigProvider>
    </MemoryRouter>,
  );
}
const dock = () => within(screen.getByTestId('change-dock'));
/* the panel is drawn anew once the booking is read: wait for its cards */
const open = async (card: string) => fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${card}: `) }));
const pick = async (card: string, option: RegExp) => {
  await open(card);
  fireEvent.click(await screen.findByRole('menuitem', { name: option }));
};
const place = (name: RegExp) => screen.findByRole('button', { name });
const confirm = () => fireEvent.click(within(screen.getByTestId('change-dock')).getByRole('button', { name: 'Změnit rezervaci' }));

describe('Změnit rezervaci v kalendáři', () => {
  it('opens from the booking’s detail, says whose it is and lights the free places of the same činnost', async () => {
    mount(null);
    fireEvent.click(await screen.findByTestId('board-booking-b1'));
    fireEvent.click(await screen.findByRole('button', { name: 'Změnit rezervaci' }));
    /* the whole panel is there from the start, with what holds now */
    expect(await screen.findByRole('button', { name: 'Služba: Prohlídky' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Činnost: Kontrola' })).toHaveTextContent('30 min');
    expect(screen.getByTestId('change-time')).toHaveTextContent('09:00–09:30');
    expect(dock().getByRole('button', { name: 'Změnit rezervaci' })).toBeDisabled();
    await waitFor(() => expect(screen.getByTestId('change-dock')).toHaveTextContent('Změnit rezervaci: Jan Novák'));
    /* its own time is not offered: nothing would change */
    expect(await place(/^Pátek 11\. prosince v 10:00, volno/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /původní čas/ })).toBeNull();
    expect(appointmentsApi.places).toHaveBeenCalledWith('c1', 'b1', 'a1', '2026-12-07', '2026-12-13');
  });

  it('a new time alone is the plain move, with the version it was read at', async () => {
    mount();
    fireEvent.click(await place(/^Pátek 11/));
    expect(appointmentsApi.reschedule).not.toHaveBeenCalled();
    expect(within(screen.getByTestId('change-dock')).getByRole('button', { name: 'Změnit rezervaci' })).toHaveFocus();
    expect(screen.getByTestId('change-time')).toHaveTextContent('čt 09:00–09:30');
    expect(screen.getByTestId('change-time')).toHaveTextContent('10:00–10:30');
    expect(screen.getByTestId('change-time')).toHaveTextContent('pátek 11. prosince');
    confirm();
    await waitFor(() => expect(appointmentsApi.reschedule).toHaveBeenCalledWith('c1', 'b1', '2026-12-11T09:00:00Z', undefined, { notifyPatient: true, ifMatch: 'pg-xmin-v1.7' }));
    expect(appointmentsApi.changeActivity).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByTestId('change-dock')).toBeNull());
  });

  it('an athlete from a club’s link can be told as well; a slot with nobody’s e-mail offers nobody to tell', async () => {
    const nobody = { ...booking, patientId: '00000000-0000-0000-0000-000000000000', unregisteredName: 'Anna Nováková' };
    vi.mocked(appointmentsApi.get).mockResolvedValue({ ...nobody, unregisteredEmail: 'anna@example.invalid' });
    const { unmount } = mount();
    await place(/^Pátek 11/);
    expect(screen.getByTestId('change-dock')).toHaveTextContent('Změnit rezervaci: Anna Nováková');
    expect(screen.getByLabelText('Upozornit klienta na změnu')).toBeChecked();
    unmount();
    vi.mocked(appointmentsApi.get).mockResolvedValue(nobody);
    mount();
    await place(/^Pátek 11/);
    expect(screen.queryByLabelText('Upozornit klienta na změnu')).toBeNull();
  });

  it('another činnost names the original time first and sends exactly that place', async () => {
    mount();
    await pick('Činnost', /^Velká prohlídka/);
    expect(screen.getByRole('button', { name: 'Činnost: Velká prohlídka, bylo Kontrola' })).toHaveTextContent('60 min');
    fireEvent.click(await place(/^Čtvrtek 10\. prosince v 09:00, původní čas/));
    fireEvent.click(screen.getByLabelText('Upozornit klienta na změnu'));
    confirm();
    await waitFor(() => expect(appointmentsApi.changeActivity).toHaveBeenCalledWith('c1', 'b1', { activityId: 'a2', startUtc: '2026-12-10T08:00:00Z', calendarId: 'c1', notifyPatient: false, ifMatch: 'pg-xmin-v1.7' }));
  });

  it('another služba takes its only činnost and switches the board to its calendar', async () => {
    mount();
    await pick('Služba', /^Fyzioterapie/);
    fireEvent.click(await place(/^Pátek 11\. prosince v 11:00/));
    expect(screen.getByRole('button', { name: 'Služba: Fyzioterapie, bylo Prohlídky' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Činnost: Konzultace, bylo Kontrola' })).toBeInTheDocument();
    expect(boardSettings.getState().ticked).toEqual(new Set(['c2']));
    confirm();
    await waitFor(() => expect(appointmentsApi.changeActivity).toHaveBeenCalledWith('c1', 'b1', expect.objectContaining({ activityId: 'a3', calendarId: 'c2', startUtc: '2026-12-11T10:00:00Z' })));
  });

  it('another služba with more činnosti asks for one before any time can be picked', async () => {
    vi.mocked(appointmentsApi.get).mockResolvedValue({ ...booking, calendarId: 'c2', activityId: 'a3', activityName: 'Konzultace' } as Appointment);
    mount({ changeAppointment: { id: 'b1', calendarId: 'c2', startUtc: booking.startUtc } });
    await pick('Služba', /^Prohlídky/);
    expect(screen.getByRole('button', { name: 'Činnost: Vyberte činnost' })).toBeInTheDocument();
    expect(screen.getByTestId('change-time')).toHaveTextContent('nejdřív vyberte činnost');
    expect(dock().getByRole('button', { name: 'Změnit rezervaci' })).toBeDisabled();
    await pick('Činnost', /^Kontrola/);
    expect(await place(/^Pátek 11\. prosince v 10:00/)).toBeInTheDocument();
  });

  it('Esc leaves at once, a chosen place or not: nothing is written, the filters are back and the board says so', async () => {
    boardSettings.show({ ticked: new Set(['c1', 'c2']), serviceSet: null, employeeId: null });
    mount();
    fireEvent.click(await place(/^Pátek 11/));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('change-dock')).toBeNull();
    expect(screen.getByTestId('board-notice')).toHaveTextContent('Rezervace zůstala beze změny');
    expect(boardSettings.getState().ticked).toEqual(new Set(['c1', 'c2']));
    expect(appointmentsApi.reschedule).not.toHaveBeenCalled();
  });

  it('"Neměnit, nechat jak je" leaves before a time is picked and after it', async () => {
    mount();
    fireEvent.click(await place(/^Pátek 11/));
    fireEvent.click(dock().getByRole('button', { name: /Neměnit, nechat jak je/ }));
    expect(screen.queryByTestId('change-dock')).toBeNull();
    fireEvent.click(await screen.findByTestId('board-booking-b1'));
    fireEvent.click(await screen.findByRole('button', { name: 'Změnit rezervaci' }));
    fireEvent.click(await screen.findByRole('button', { name: /Neměnit, nechat jak je/ }));
    expect(screen.queryByTestId('change-dock')).toBeNull();
    expect(appointmentsApi.reschedule).not.toHaveBeenCalled();
    expect(appointmentsApi.changeActivity).not.toHaveBeenCalled();
  });

  it('Esc leaves also while the booking is read and when it could not be', async () => {
    vi.mocked(appointmentsApi.get).mockReturnValue(new Promise(() => undefined));
    mount();
    expect(await screen.findByText('Načítám rezervaci…')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('change-dock')).toBeNull();
    expect(screen.getByTestId('board-notice')).toHaveTextContent('Rezervace zůstala beze změny');
  });

  it('Esc known only by its place on the keyboard (a remote desktop) leaves too', async () => {
    mount();
    await place(/^Pátek 11/);
    fireEvent.keyDown(window, { key: 'Unidentified', code: 'Escape' });
    expect(screen.queryByTestId('change-dock')).toBeNull();
  });

  it('Esc leaves whatever a browser extension keeps on the page or does with the key', async () => {
    const foreign = document.createElement('div');
    foreign.setAttribute('role', 'dialog');
    document.body.append(foreign);
    const swallow = (event: Event) => { event.preventDefault(); event.stopPropagation(); };
    document.addEventListener('keydown', swallow, true);
    try {
      mount();
      await place(/^Pátek 11/);
      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(screen.queryByTestId('change-dock')).toBeNull();
    } finally {
      document.removeEventListener('keydown', swallow, true);
      foreign.remove();
    }
  });

  it('Esc in an open list closes the list, not the change', async () => {
    mount();
    await open('Činnost');
    fireEvent.keyDown(await screen.findByRole('menu', { name: 'Činnost' }), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(screen.getByTestId('change-dock')).toBeInTheDocument();
  });

  it('the arrows step to the neighbouring free time and keep the keyboard', async () => {
    mount();
    await pick('Činnost', /^Velká prohlídka/);
    fireEvent.click(await place(/^Čtvrtek 10\. prosince v 09:00/));
    expect(screen.getByRole('button', { name: 'Dřívější volný čas' })).toBeDisabled();
    const later = screen.getByRole('button', { name: 'Pozdější volný čas' });
    later.focus();
    fireEvent.click(later);
    expect(screen.getByTestId('change-time')).toHaveTextContent('pátek 11. prosince');
    expect(dock().getByRole('button', { name: 'Změnit rezervaci' })).not.toHaveFocus();
  });

  it('a full week offers the nearest free place and goes there', async () => {
    vi.mocked(appointmentsApi.places).mockImplementation(async (_c, _id, _a, from) => (from <= '2026-12-14' && from > '2026-12-07' ? [{ calendarId: 'c1', slots: [slot('2026-12-22', '09:00', '09:30')] }] : from === '2026-12-21' ? [{ calendarId: 'c1', slots: [slot('2026-12-22', '09:00', '09:30')] }] : []));
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Nejbližší volno' }));
    expect(await place(/^Úterý 22\. prosince v 10:00/)).toBeInTheDocument();
  });

  it('a place somebody took meanwhile keeps the booking and says so', async () => {
    const { BookingApiError } = await import('../../../../api/apiError');
    vi.mocked(appointmentsApi.reschedule).mockRejectedValue(Object.assign(Object.create(BookingApiError.prototype), { serverMessage: 'Tento čas už není volný.' }));
    mount();
    fireEvent.click(await place(/^Pátek 11/));
    confirm();
    expect(await screen.findByText('Tento čas už není volný.')).toBeInTheDocument();
    expect(screen.getByTestId('change-dock')).toBeInTheDocument();
  });

  it('says when the patient could not be told', async () => {
    vi.mocked(appointmentsApi.reschedule).mockResolvedValue({ patientNotified: false, reason: 'no-contact' } as never);
    mount();
    fireEvent.click(await place(/^Pátek 11/));
    confirm();
    expect(await screen.findByText(/Změna je uložená, ale/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Rozumím' }));
    await waitFor(() => expect(screen.queryByTestId('change-dock')).toBeNull());
  });

  it('a phone gets one day with tiles', async () => {
    mount(handed, 'phone');
    const day = await screen.findByTestId('change-day');
    fireEvent.click(await within(day).findByRole('button', { name: /^Pátek 11\. prosince, 1 volný čas/ }));
    fireEvent.click(await within(day).findByRole('button', { name: '10:00' }));
    expect(screen.getByTestId('change-time')).toHaveTextContent('10:00–10:30');
    expect(screen.queryByTestId('change-places')).toBeNull();
  });
});
