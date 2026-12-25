import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import ClientsPage from './ClientsPage';
import { DETAIL, mock, OVERVIEW, ROW, ROW2 } from './testSupport';
import { todayIso } from './validityModel';
import { setViewport, VIEWPORTS } from '../../test/viewport';

vi.mock('../../api/client', async () => (await import('./testSupport')).mockedClientModule());

const U = '/api/v1/validity';
const renderPage = (url = '/platnost/klienti') => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={[url]}><ClientsPage /></MemoryRouter>
  </QueryClientProvider>,
);

const serve = (detail: unknown = DETAIL, items: unknown[] = [ROW, ROW2], total = items.length) => mock.serve({
  get: { [`${U}/overview`]: OVERVIEW, [`${U}/clients`]: { items, total }, [`${U}/clients/c1`]: detail, [`${U}/clients/c2`]: { ...detail as object, ...ROW2, history: [] } },
  post: { [`${U}/clients/c1/status`]: ROW, [`${U}/clients/c2/status`]: ROW2 },
});

beforeEach(() => {
  [mock.get, mock.post, mock.put].forEach((m) => m.mockReset());
  localStorage.clear();
  localStorage.setItem('permissions', JSON.stringify(['patients.view', 'communication.manage']));
  setViewport(VIEWPORTS.desktop);
});

const lastClientsParams = () => {
  const calls = mock.get.mock.calls.filter((c) => c[0] === `${U}/clients`);
  return (calls[calls.length - 1]?.[1] as { params: Record<string, unknown> }).params;
};

describe('Platnost prohlídek - Klienti', () => {
  it('v2: filters and badges "Objednaný jinde" and shows the deadlines and new history kinds in the detail', async () => {
    const elsewhere = { ...ROW, id: 'c3', fullName: 'ZZ test Jinde', status: 'bookedElsewhere', elsewhereDate: '2027-01-15', resumeOn: '2027-01-24', verifyUntil: '2027-01-08' };
    mock.serve({
      get: {
        [`${U}/overview`]: OVERVIEW,
        [`${U}/clients`]: { items: [elsewhere], total: 1 },
        [`${U}/clients/c3`]: { ...elsewhere, history: [
          { atUtc: '2026-12-26T08:00:00Z', kind: 'answerBookedElsewhere', text: '', actor: null },
          { atUtc: '2026-12-27T08:00:00Z', kind: 'verifyFailed', text: '', actor: null },
          { atUtc: '2026-12-28T08:00:00Z', kind: 'checkSent', text: '', actor: null },
        ] },
      },
    });
    renderPage();
    expect(await screen.findByText('Objednaný jinde')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Objednaní jinde/ })).toHaveTextContent('1');
    await userEvent.click(screen.getByText('ZZ test Jinde'));
    expect(await screen.findByText('Termín u nás ověříme do 8. 1. 2027')).toBeInTheDocument();
    expect(screen.getByText('Prohlídka jinde 15. 1. 2027')).toBeInTheDocument();
    expect(screen.getByText('Připomínky obnovíme 24. 1. 2027')).toBeInTheDocument();
    const history = screen.getByTestId('client-history');
    expect(within(history).getByText('Odpověděl(a): termín jinde')).toBeInTheDocument();
    expect(within(history).getByText('Termín u nás jsme nenašli – připomínky pokračují')).toBeInTheDocument();
    expect(within(history).getByText('Odeslán kontrolní e-mail')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Objednaní jinde/ }));
    await waitFor(() => expect(lastClientsParams()).toMatchObject({ status: 'bookedElsewhere' }));
  });

  it('lists the clients with a status chip and the filter counts', async () => {
    serve();
    renderPage();
    expect(await screen.findByText('ZZ test Klient')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Bez reakce/ })).toHaveTextContent('3');
    expect(screen.getByRole('button', { name: /Všichni/ })).toHaveTextContent('12');
    expect(screen.getByText('Odhlášen')).toBeInTheDocument();
    expect(screen.getByText('Čeká', { selector: 'span' })).toBeInTheDocument();
  });

  it('asks the server for the chosen status', async () => {
    serve();
    renderPage();
    await screen.findByText('ZZ test Klient');
    await userEvent.click(screen.getByRole('button', { name: /^Objednaní(?! jinde)/ }));
    await waitFor(() => expect(lastClientsParams()).toMatchObject({ status: 'booked', page: 1 }));
  });

  it('starts from the status in the address (the overview cards link here)', async () => {
    serve();
    renderPage('/platnost/klienti?status=noEmail');
    await waitFor(() => expect(lastClientsParams()).toMatchObject({ status: 'noEmail' }));
  });

  it('searches on the server after the typing stops, not on every key', async () => {
    serve();
    renderPage();
    await screen.findByText('ZZ test Klient');
    const before = mock.get.mock.calls.filter((c) => c[0] === `${U}/clients`).length;
    fireEvent.change(screen.getByLabelText('Hledat jméno, e-mail, telefon'), { target: { value: 'zz' } });
    fireEvent.change(screen.getByLabelText('Hledat jméno, e-mail, telefon'), { target: { value: 'zz t' } });
    await waitFor(() => expect(lastClientsParams()).toMatchObject({ q: 'zz t' }));
    expect(mock.get.mock.calls.filter((c) => c[0] === `${U}/clients`).length - before).toBe(1);
  });

  it('pages through a long list', async () => {
    serve(DETAIL, [ROW], 120);
    renderPage();
    await screen.findByText('1–50 z 120');
    await userEvent.click(screen.getByRole('button', { name: 'Další' }));
    await waitFor(() => expect(lastClientsParams()).toMatchObject({ page: 2 }));
  });

  it('opens the detail beside the list with the history, and marks "Objednán" in one click', async () => {
    serve();
    renderPage();
    await userEvent.click(await screen.findByText('ZZ test Klient'));
    const panel = await screen.findByTestId('client-panel');
    expect(panel).toHaveAttribute('data-layout', 'docked');
    expect(await within(panel).findByText('Načten z importu')).toBeInTheDocument();
    expect(within(panel).getByText('Odeslána připomínka')).toBeInTheDocument();
    await userEvent.click(within(panel).getByRole('button', { name: 'Objednán' }));
    await waitFor(() => expect(mock.post).toHaveBeenCalledWith(`${U}/clients/c1/status`, { status: 'booked' }));
  });

  it('"Absolvoval prohlídku" asks for a date that starts at today', async () => {
    serve();
    renderPage();
    await userEvent.click(await screen.findByText('ZZ test Klient'));
    await userEvent.click(await screen.findByRole('button', { name: 'Absolvoval prohlídku' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Datum prohlídky')).toHaveValue(todayIso());
    fireEvent.change(within(dialog).getByLabelText('Datum prohlídky'), { target: { value: '2026-12-01' } });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Uložit' }));
    await waitFor(() => expect(mock.post).toHaveBeenCalledWith(`${U}/clients/c1/status`, { status: 'examined', examDate: '2026-12-01' }));
  });

  it('asks before unsubscribing, and does nothing when the person says Zrušit', async () => {
    serve();
    renderPage();
    await userEvent.click(await screen.findByText('ZZ test Klient'));
    await userEvent.click(await screen.findByRole('button', { name: 'Odhlásit z připomínek' }));
    let dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Zrušit' }));
    expect(mock.post).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await userEvent.click(screen.getByRole('button', { name: 'Odhlásit z připomínek' }));
    dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Odhlásit' }));
    await waitFor(() => expect(mock.post).toHaveBeenCalledWith(`${U}/clients/c1/status`, { status: 'unsubscribed' }));
  });

  it('turns the reminders back on for somebody who unsubscribed only after an explicit yes', async () => {
    serve();
    renderPage();
    await userEvent.click(await screen.findByText('ZZ test Druhý'));
    await userEvent.click(await screen.findByRole('button', { name: 'Znovu zapnout' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Zapnout' }));
    await waitFor(() => expect(mock.post).toHaveBeenCalledWith(`${U}/clients/c2/status`, { status: 'active', confirmUnsubscribed: true }));
    expect(screen.queryByRole('button', { name: 'Odhlásit z připomínek' })).toBeNull();
  });

  it('opens the detail as an overlay on a tablet', async () => {
    setViewport(VIEWPORTS.tablet);
    serve();
    renderPage();
    await userEvent.click(await screen.findByText('ZZ test Klient'));
    expect(await screen.findByTestId('client-panel')).toHaveAttribute('data-layout', 'side');
  });

  it('draws cards on a phone and opens the detail full screen', async () => {
    setViewport(VIEWPORTS.phone);
    serve();
    renderPage();
    await userEvent.click(await screen.findByText('ZZ test Klient'));
    expect(await screen.findByTestId('client-panel')).toHaveAttribute('data-layout', 'phone');
  });

  it('names the next step when the filter finds nobody, and clears it', async () => {
    mock.serve({ get: { [`${U}/overview`]: OVERVIEW, [`${U}/clients`]: { items: [], total: 0 } } });
    renderPage('/platnost/klienti?status=booked');
    expect(await screen.findByText('Tomuto hledání nikdo neodpovídá.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Zrušit filtr' }));
    await waitFor(() => expect(lastClientsParams()).toMatchObject({ status: 'all' }));
  });

  it('is one calm state when the server does not know the module', async () => {
    mock.serve({ get: {} });
    renderPage();
    expect(await screen.findByText('Modul ještě není na serveru zapnutý')).toBeInTheDocument();
  });
});
