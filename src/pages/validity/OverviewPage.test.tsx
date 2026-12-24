import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import OverviewPage from './OverviewPage';
import { mock, OVERVIEW, PLAN } from './testSupport';
import { setViewport, VIEWPORTS } from '../../test/viewport';

vi.mock('../../api/client', async () => (await import('./testSupport')).mockedClientModule());

const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={['/platnost']}><OverviewPage /></MemoryRouter>
  </QueryClientProvider>,
);

beforeEach(() => {
  [mock.get, mock.post, mock.put].forEach((m) => m.mockReset());
  localStorage.clear();
  localStorage.setItem('permissions', JSON.stringify(['patients.view', 'communication.manage']));
  setViewport(VIEWPORTS.desktop);
});

describe('Platnost prohlídek - Přehled', () => {
  it('shows the seven figures as links to the filtered list, and the plan', async () => {
    mock.serve({ get: { '/api/v1/validity/overview': OVERVIEW, '/api/v1/validity/plan': PLAN } });
    renderPage();
    expect(await screen.findByRole('link', { name: /^Čeká: 5/ })).toHaveAttribute('href', '/platnost/klienti?status=waiting');
    expect(screen.getByRole('link', { name: /^Odesláno bez reakce: 3/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Objednaní: 2/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Absolvovali: 1/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Odhlášení: 1/ })).toBeInTheDocument();
    expect(screen.getByText('K odeslání do 30 dní')).toBeInTheDocument();
    expect(screen.getByText('Bez e-mailu')).toBeInTheDocument();
    expect(await screen.findByText('30 dní před koncem platnosti')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Podle dne' }).querySelectorAll('li')).toHaveLength(2);
  });

  it('says clearly that automatic sending is off and offers the settings', async () => {
    mock.serve({ get: { '/api/v1/validity/overview': OVERVIEW, '/api/v1/validity/plan': PLAN } });
    renderPage();
    expect(await screen.findByText('Automatické odesílání je vypnuté')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Otevřít nastavení' })).toHaveAttribute('href', '/nastaveni/platnost-prohlidek');
  });

  it('draws no warning when sending is on', async () => {
    mock.serve({ get: { '/api/v1/validity/overview': { ...OVERVIEW, enabled: true }, '/api/v1/validity/plan': PLAN } });
    renderPage();
    await screen.findByRole('link', { name: /^Čeká: 5/ });
    expect(screen.queryByText('Automatické odesílání je vypnuté')).toBeNull();
  });

  it('offers the next action for an empty clinic', async () => {
    mock.serve({ get: { '/api/v1/validity/overview': { ...OVERVIEW, total: 0 }, '/api/v1/validity/plan': { days: [], byStep: [] } } });
    renderPage();
    expect(await screen.findByText(/Zatím tu nikdo není/)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Nahrát export' }).length).toBeGreaterThan(0);
  });

  it('is one calm state, not a crash, when the server does not know the module (404)', async () => {
    mock.serve({ get: {} });
    renderPage();
    expect(await screen.findByText('Modul ještě není na serveru zapnutý')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps working on a phone', async () => {
    setViewport(VIEWPORTS.phone);
    mock.serve({ get: { '/api/v1/validity/overview': OVERVIEW, '/api/v1/validity/plan': PLAN } });
    renderPage();
    expect(await screen.findByRole('link', { name: /^Čeká: 5/ })).toBeInTheDocument();
  });
});
