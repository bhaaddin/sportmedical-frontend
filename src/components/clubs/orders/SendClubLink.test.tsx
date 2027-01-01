/* "Odeslat klubu e-mailem": the address from the club's card, what is sent, and the warning when the club has none. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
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

  it('leads whoever may change it to the look of this very e-mail', () => {
    const first = show({}, true);
    expect(screen.queryByRole('link', { name: 'Upravit šablonu' })).toBeNull();
    first.unmount();
    localStorage.setItem('permissions', JSON.stringify(['communication.manage']));
    show({}, true).unmount();
    show({ status: 'Confirmed' }, true);
    expect(screen.getByRole('link', { name: 'Upravit šablonu' })).toHaveAttribute('href', '/nastaveni/emaily-kluby?email=club-block-booked');
    localStorage.removeItem('permissions');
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

  it('shows the very e-mail the server would send, with the message being typed', async () => {
    post.mockImplementation((url: string, body: { message?: string }) => Promise.resolve({
      data: url.endsWith('/link-preview') ? { subject: 'Objednávka pro klub FK Slaný', bodyHtml: `<html><head></head><body><a href="https://x.test">${body.message ?? 'bez vzkazu'}</a></body></html>` } : raw(),
    }));
    show({}, true);
    expect(screen.queryByTitle('Náhled e-mailu pro klub')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Zobrazit náhled' }));
    const frame = await screen.findByTitle('Náhled e-mailu pro klub');
    expect(screen.getByTestId('club-email-preview')).toHaveTextContent('Předmět: Objednávka pro klub FK Slaný');
    expect(frame.getAttribute('srcdoc')).toContain('bez vzkazu');
    expect(frame.getAttribute('srcdoc')).toContain('<base target="_blank">');
    expect(frame).toHaveAttribute('sandbox', '');
    await userEvent.type(screen.getByLabelText('Vzkaz do e-mailu (nepovinné)'), 'Těšíme se.');
    await waitFor(() => expect(screen.getByTitle('Náhled e-mailu pro klub').getAttribute('srcdoc')).toContain('Těšíme se.'));
    expect(post).not.toHaveBeenCalledWith('/api/v1/club-orders/o-1/send-link', expect.anything());
    await userEvent.click(screen.getByRole('button', { name: 'Skrýt náhled' }));
    expect(screen.queryByTitle('Náhled e-mailu pro klub')).toBeNull();
  });

  it('opens the preview light, whatever the computer is set to, and shows the dark look on request', async () => {
    post.mockResolvedValue({ data: { subject: 'S', bodyHtml: '<html><head><style>@media (prefers-color-scheme:dark){.pg{color:red}}</style></head><body></body></html>', missingDetails: [] } });
    show({}, true);
    await userEvent.click(screen.getByRole('button', { name: 'Zobrazit náhled' }));
    const html = () => screen.getByTitle('Náhled e-mailu pro klub').getAttribute('srcdoc');
    await screen.findByTitle('Náhled e-mailu pro klub');
    expect(html()).toContain('@media not all{.pg');
    await userEvent.click(screen.getByRole('button', { name: 'Tmavý' }));
    expect(html()).toContain('@media all{.pg');
  });

  it('cannot be sent while the e-mail lacks a clinic detail, and lists what to fill in', async () => {
    localStorage.setItem('permissions', JSON.stringify(['settings.clinic.manage']));
    post.mockResolvedValue({ data: { subject: 'S', bodyHtml: '<html></html>', missingDetails: ['klinika.adresa', 'klinika.hodiny'] } });
    show({}, true);
    const list = await screen.findByTestId('clinic-data-missing');
    expect(list).toHaveTextContent('Dokud údaje nebudou vyplněné, e-mail se neodešle.');
    expect(within(list).getAllByRole('button').map((b) => b.textContent)).toEqual(['Adresa ordinace není nastavená – doplnit', 'Otevírací doba není nastavená – doplnit']);
    expect(screen.getByRole('button', SEND)).toBeDisabled();
    localStorage.removeItem('permissions');
  });

  it.each([['Requested', {}], ['Cancelled', {}], ['Invited', { linksStale: true }]])('has nothing to send for %s %o', (status, more) => {
    show({ status, ...more });
    expect(screen.queryByTestId('send-club-link')).toBeNull();
  });
});
