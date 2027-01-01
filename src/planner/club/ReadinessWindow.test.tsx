import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReadinessPlayer } from '../../api/clubReadiness';
import { setViewport, VIEWPORTS } from '../../test/viewport';

/* The window with the players of a club's order: who is missing what, writing to them, and the check of an uploaded výpis. */
vi.mock('../../api/clubReadiness', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  clubReadinessApi: { get: vi.fn(), request: vi.fn(), reviewReport: vi.fn() },
}));
vi.mock('../../api/clubBlocks', async (importOriginal) => ({ ...(await importOriginal<object>()), fetchBlockableActivities: vi.fn().mockResolvedValue([]) }));

import { clubReadinessApi } from '../../api/clubReadiness';
import { ReadinessWindow } from './ReadinessWindow';

const FUTURE = '2099-01-27T09:00:00Z';
const player = (name: string, over: Partial<ReadinessPlayer> = {}): ReadinessPlayer => ({
  appointmentId: name, startUtc: FUTURE, endUtc: FUTURE, patientId: 'x', name, hasEmail: true, upcoming: true, registration: 'onCard', questionnaire: 'done', report: 'done',
  reportReturned: false, waitingReports: [], atTheDesk: [], ready: true, requestedAtUtc: null, ...over,
});
const players = [
  player('Adam Hotový'),
  player('Petr Nahrál', { report: 'toCheck', ready: false, waitingReports: [{ documentId: 'd1', uploadedAt: '2026-12-30T10:00:00Z', contentType: 'application/pdf' }] }),
  player('Tomáš Nový', { patientId: null, registration: 'missing', questionnaire: 'missing', report: 'missing', ready: false }),
  player('Jan Bezmailu', { questionnaire: 'missing', ready: false, hasEmail: false }),
];
const group = { id: 'g1', orders: [], firstDate: '2099-01-26', lastDate: '2099-01-28' } as never;

function open(permissions = ['bookings.edit']) {
  window.localStorage.setItem('permissions', JSON.stringify(permissions));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><ReadinessWindow group={group} clubName="FK Ukázka" startAt="a1" onClose={() => undefined} /></QueryClientProvider>);
}
const row = async (name: string) => (await screen.findAllByTestId('readiness-player')).find((r) => r.textContent?.includes(name))!;

beforeEach(() => {
  setViewport(VIEWPORTS.desktop);
  vi.mocked(clubReadinessApi.get).mockResolvedValue({ orderId: 'g1', activities: [{ activityId: 'a1', name: 'Komplexní', seats: 8, reportValidityMonths: 12, players }] });
  vi.mocked(clubReadinessApi.request).mockReset().mockResolvedValue([{ appointmentId: 'Tomáš Nový', outcome: 'Queued' }]);
  vi.mocked(clubReadinessApi.reviewReport).mockReset().mockResolvedValue(null);
});

describe('the window with the players', () => {
  it('lists everybody, those who owe something first, with the words of what is missing', async () => {
    open();
    const rows = await screen.findAllByTestId('readiness-player');
    expect(rows.map((r) => r.querySelector('.rd-who b')?.textContent)).toEqual(['Jan Bezmailu', 'Tomáš Nový', 'Petr Nahrál', 'Adam Hotový']);
    expect(rows[1]).toHaveTextContent('Nový hráč');
    expect(rows[3]).toHaveTextContent('v kartotéce');
    expect(screen.getByText('Přihlášeno 4 z 8')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ke kontrole 1' }));
    expect(screen.getAllByTestId('readiness-player')).toHaveLength(1);
  });

  it('writes to one player, and "to everybody" means only those who can be written to', async () => {
    open();
    fireEvent.click(await row('Tomáš'));
    fireEvent.click(within(screen.getByTestId('readiness-detail')).getByRole('button', { name: 'Poslat, co chybí' }));
    await waitFor(() => expect(clubReadinessApi.request).toHaveBeenLastCalledWith('g1', ['Tomáš Nový']));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Poslat všem, co jim chybí' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Poslat všem, co jim chybí' }));
    await waitFor(() => expect(clubReadinessApi.request).toHaveBeenCalledTimes(2));
    expect(clubReadinessApi.request).toHaveBeenLastCalledWith('g1', ['Tomáš Nový']);
  });

  it('a player without an e-mail is to be phoned', async () => {
    open();
    fireEvent.click(await row('Jan'));
    expect(screen.getByTestId('readiness-detail')).toHaveTextContent('kontaktujte ho prosím telefonicky');
  });

  it('an uploaded výpis is confirmed only with the day it was issued, or goes back', async () => {
    open();
    fireEvent.click(await row('Petr'));
    const confirm = screen.getByRole('button', { name: 'Potvrdit výpis' });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Datum vystavení'), { target: { value: '2026-12-01' } });
    expect(screen.getByText(/V den prohlídky už výpis neplatí/)).toBeInTheDocument();
    fireEvent.click(confirm);
    await waitFor(() => expect(clubReadinessApi.reviewReport).toHaveBeenCalledWith('g1', 'Petr Nahrál', true, '2026-12-01'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Vrátit hráči' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Vrátit hráči' }));
    await waitFor(() => expect(clubReadinessApi.reviewReport).toHaveBeenLastCalledWith('g1', 'Petr Nahrál', false, null));
  });

  it('a výpis that went back without its e-mail says so at the player', async () => {
    vi.mocked(clubReadinessApi.reviewReport).mockImplementation(async () => {
      vi.mocked(clubReadinessApi.get).mockResolvedValue({ orderId: 'g1', activities: [{ activityId: 'a1', name: 'Komplexní', seats: 8, reportValidityMonths: 12, players: players.map((p) => (p.name === 'Petr Nahrál' ? { ...p, report: 'missing' as const, reportReturned: true, waitingReports: [] } : p)) }] });
      return 'JustSent';
    });
    open();
    fireEvent.click(await row('Petr'));
    fireEvent.click(screen.getByRole('button', { name: 'Vrátit hráči' }));
    expect(await screen.findByText(/Výpis je vrácený, ale e-mail hráči neodešel/)).toBeInTheDocument();
  });

  it('without the rights there is nothing to send or to confirm, and the window says who can', async () => {
    open([]);
    fireEvent.click(await row('Petr'));
    expect(screen.queryByRole('button', { name: 'Potvrdit výpis' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Poslat všem, co jim chybí' })).toBeNull();
    expect(screen.getByTestId('readiness-detail')).toHaveTextContent('Výpis potvrdí kolega, který smí upravovat rezervace.');
  });

  it('on a phone it opens with the list; a player opens over it and "Zpět na seznam" returns', async () => {
    setViewport(VIEWPORTS.phone);
    open();
    await row('Petr');
    expect(screen.queryByTestId('readiness-detail')).toBeNull();
    fireEvent.click(await row('Petr'));
    expect(screen.getByTestId('readiness-detail')).toHaveTextContent('Petr Nahrál');
    fireEvent.click(screen.getByRole('button', { name: 'Zpět na seznam' }));
    expect(screen.queryByTestId('readiness-detail')).toBeNull();
  });
});
