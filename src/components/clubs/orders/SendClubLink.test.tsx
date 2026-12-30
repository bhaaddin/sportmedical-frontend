/* "Odeslat klubu e-mailem": the address from the club's card, what is sent, and the warning when the club has none. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { toOrder } from '../../../api/clubOrders';
import { SendClubLink } from './SendClubLink';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../../api/client', () => {
  const client = { get, post, put: vi.fn(), delete: vi.fn() };
  return { default: client, client };
});
vi.mock('../../../api/publicContactCheck', () => ({ checkPublicEmail: () => Promise.resolve({ parses: true }) }));

const raw = (over: Record<string, unknown> = {}) => ({ id: 'o-1', clubId: 'c-1', clubName: 'FK Slaný', status: 'Invited', activitySeats: [], blocks: [], clubEmails: ['klub@example.cz'], ...over });
const show = (over: Record<string, unknown> = {}, startOpen = false) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><SendClubLink order={toOrder(raw(over))} startOpen={startOpen} /></QueryClientProvider>,
);
const field = () => screen.getByLabelText('E-mail klubu');
const SEND = { name: 'Odeslat e-mail' };

beforeEach(() => {
  [get, post].forEach((m) => m.mockReset());
  post.mockImplementation((_url: string, body: { email: string }) => Promise.resolve({ data: raw({ clubEmails: [body.email] }) }));
});

describe('Odeslat klubu e-mailem', () => {
  it('offers the address from the club card and sends the form with the message', async () => {
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Odeslat klubu e-mailem' }));
    expect(field()).toHaveValue('klub@example.cz');
    expect(screen.getByTestId('send-club-link')).toHaveTextContent('Klub FK Slaný dostane e-mail s tlačítkem „Vyplnit objednávku“.');
    expect(screen.queryByRole('checkbox')).toBeNull();
    await userEvent.type(screen.getByLabelText('Vzkaz do e-mailu (nepovinné)'), 'Těšíme se.');
    await userEvent.click(screen.getByRole('button', SEND));
    expect(await screen.findByTestId('club-link-sent')).toHaveTextContent('E-mail pro klub FK Slaný odchází na klub@example.cz.');
    expect(post).toHaveBeenCalledWith('/api/v1/club-orders/o-1/send-link', { email: 'klub@example.cz', message: 'Těšíme se.' });
  });

  it('warns about a club without an e-mail and keeps the one that is filled in', async () => {
    show({ clubEmails: [] }, true);
    expect(screen.getByTestId('club-without-email')).toHaveTextContent('Klub nemá zadaný žádný e-mail.');
    expect(screen.getByRole('button', SEND)).toBeDisabled();
    await userEvent.type(field(), 'novy@example.cz');
    await userEvent.click(screen.getByRole('button', SEND));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/api/v1/club-orders/o-1/send-link', { email: 'novy@example.cz', remember: true }));
    expect(await screen.findByTestId('club-link-sent')).toBeInTheDocument();
    expect(screen.queryByTestId('club-without-email')).toBeNull();
  });

  it('says that a confirmed order sends the link for the players', async () => {
    show({ status: 'Confirmed' }, true);
    expect(screen.getByTestId('send-club-link')).toHaveTextContent('s odkazem, který přepošle hráčům a rodičům');
  });

  it('shows why the server refused', async () => {
    post.mockRejectedValue(new Error('Tento e-mail odešel na stejnou adresu před chvílí.'));
    show({}, true);
    await userEvent.click(screen.getByRole('button', SEND));
    expect(await screen.findByTestId('club-link-failure')).toBeInTheDocument();
    expect(screen.queryByTestId('club-link-sent')).toBeNull();
  });

  it('asks for the addresses of an order that came from a list', async () => {
    get.mockResolvedValue({ data: raw({ clubEmails: [] }) });
    show({ clubEmails: undefined });
    expect(await screen.findByTestId('club-without-email')).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith('/api/v1/club-orders/o-1');
  });

  it.each([['Requested', {}], ['Cancelled', {}], ['Invited', { linksStale: true }]])('has nothing to send for %s %o', (status, more) => {
    show({ status, ...more });
    expect(screen.queryByTestId('send-club-link')).toBeNull();
  });
});
