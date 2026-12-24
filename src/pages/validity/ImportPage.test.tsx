import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import ImportPage from './ImportPage';
import { IMPORT_TRIAL, mock } from './testSupport';
import { setViewport, VIEWPORTS } from '../../test/viewport';

vi.mock('../../api/client', async () => (await import('./testSupport')).mockedClientModule());

const U = '/api/v1/validity';
const HISTORY = { items: [{ id: 'i1', atUtc: '2026-12-20T09:30:00Z', actor: 'ZZ recepce', rows: 40, created: 30, updated: 5, unchanged: 5, duplicatesInFile: 0, skippedNoEmail: 0 }] };

const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={['/platnost/import']}><ImportPage /></MemoryRouter>
  </QueryClientProvider>,
);

const pick = (file: File) => fireEvent.change(screen.getByTestId('file-input'), { target: { files: [file] } });
const xlsx = () => new File(['x'], 'zz-export.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

beforeEach(() => {
  [mock.get, mock.post, mock.put].forEach((m) => m.mockReset());
  localStorage.clear();
  localStorage.setItem('permissions', JSON.stringify(['patients.view', 'communication.manage']));
  setViewport(VIEWPORTS.desktop);
  mock.serve({
    get: { [`${U}/imports`]: HISTORY },
    post: { [`${U}/import`]: (() => IMPORT_TRIAL) },
  });
});

describe('Platnost prohlídek - Import', () => {
  it('explains the columns and that birth and insurance numbers are not stored, and lists earlier imports', async () => {
    renderPage();
    expect(screen.getByText(/Rodné číslo ani číslo pojištěnce se neukládají/)).toBeInTheDocument();
    expect(await screen.findByText('ZZ recepce')).toBeInTheDocument();
  });

  it('runs a dry run first, shows every figure and the error rows, and writes nothing yet', async () => {
    renderPage();
    pick(xlsx());
    const result = await screen.findByTestId('import-result');
    expect(screen.getByTestId('import-not-saved')).toHaveTextContent('nejsou uložení');
    expect(mock.post).toHaveBeenCalledTimes(1);
    expect(mock.post.mock.calls[0]?.[2]).toMatchObject({ params: { dryRun: true } });
    for (const [label, value] of [['Nových', '6'], ['Změněných', '2'], ['Beze změny', '1'], ['Duplicit v souboru', '1'], ['Bez e-mailu', '0'], ['Odhlášených přeskočeno', '0']]) {
      expect(within(result).getByText(label).parentElement).toHaveTextContent(value!);
    }
    const errors = screen.getByTestId('import-errors');
    expect(errors).toHaveTextContent('Řádek 7: Chybí datum prohlídky');
  });

  it('"Potvrdit import" repeats the file for real and then offers another file', async () => {
    renderPage();
    pick(xlsx());
    await screen.findByTestId('import-result');
    mock.post.mockClear();
    mock.post.mockResolvedValue({ data: { ...IMPORT_TRIAL, dryRun: false, batchId: 'b1' } });
    await userEvent.click(screen.getByRole('button', { name: 'Potvrdit import' }));
    await waitFor(() => expect(mock.post).toHaveBeenCalledTimes(1));
    expect(mock.post.mock.calls[0]?.[2]).toMatchObject({ params: { dryRun: false } });
    expect(await screen.findByText('Import hotový')).toBeInTheDocument();
    expect(screen.getByTestId('import-saved')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Zobrazit klienty' })).toHaveAttribute('href', '/platnost/klienti');
    expect(screen.getByRole('button', { name: 'Nahrát další soubor' })).toBeInTheDocument();
  });

  it('"Zrušit" throws the trial away without importing', async () => {
    renderPage();
    pick(xlsx());
    await screen.findByTestId('import-result');
    mock.post.mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'Zrušit' }));
    expect(screen.queryByTestId('import-result')).toBeNull();
    expect(mock.post).not.toHaveBeenCalled();
  });

  it('refuses a file that is not .xlsx before sending anything', async () => {
    renderPage();
    pick(new File(['x'], 'zz.csv'));
    expect(await screen.findByText('Vyberte soubor Excelu (.xlsx).')).toBeInTheDocument();
    expect(mock.post).not.toHaveBeenCalled();
  });

  it('shows the server\'s refusal and stays usable', async () => {
    mock.post.mockRejectedValue(new Error('boom'));
    renderPage();
    pick(xlsx());
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Vybrat soubor' })).toBeEnabled();
  });

  it('is one calm state when the server does not know the module', async () => {
    mock.serve({ get: {} });
    renderPage();
    expect(await screen.findByText('Modul ještě není na serveru zapnutý')).toBeInTheDocument();
  });

  it('works on a phone', async () => {
    setViewport(VIEWPORTS.phone);
    renderPage();
    expect(await screen.findByRole('button', { name: 'Vybrat soubor' })).toBeInTheDocument();
    expect(await screen.findByText(/40 řádků/)).toBeInTheDocument();
  });
});
