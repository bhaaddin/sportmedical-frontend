/* /rezervace/:token/podklady - what a player still owes before the visit, behind the link of their own booking. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { VisitPaperwork } from '../../api/visitPaperwork';
import { VIEWPORTS, setViewport } from '../../test/viewport';

const api = vi.hoisted(() => ({ readVisitPaperwork: vi.fn(), loadVisitQuestionnaire: vi.fn(), sendVisitReport: vi.fn(), openVisitRegistration: vi.fn(), submitVisitQuestionnaire: vi.fn() }));
vi.mock('../../api/visitPaperwork', async (importOriginal) => ({ ...(await importOriginal<object>()), ...api }));
vi.mock('../../api/clinicSettings', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  readPublicClinic: vi.fn().mockResolvedValue({ name: 'Ukázková ordinace', email: '', phone: '200 000 000', address: '', bookingEnabled: true }),
}));
const { VisitPaperworkError } = await import('../../api/visitPaperwork');
const { default: VisitPapers } = await import('./VisitPapers');

const papers = (over: Partial<VisitPaperwork> = {}): VisitPaperwork => ({
  booking: {
    appointmentId: 'a1', serviceName: 'Sportovní lékařské prohlídky', activityName: 'Komplexní sportovní prohlídka', startUtc: '2027-01-26T08:00:00Z', endUtc: '2027-01-26T09:00:00Z',
    isCancelled: false, calendarId: 'c', activityId: 'a', canChangeUntilUtc: null, clubName: 'FK Ukázka',
  } as never,
  registration: 'onCard', questionnaire: 'missing', report: 'missing', reportValidityMonths: 12, reportReturned: false, atTheDesk: ['Souhlasy'], ...over,
});
const open = () => render(
  <MemoryRouter initialEntries={['/rezervace/tok/podklady']}>
    <Routes><Route path="/rezervace/:token/podklady" element={<VisitPapers />} /></Routes>
  </MemoryRouter>,
);

beforeEach(() => {
  setViewport(VIEWPORTS.phone);
  for (const f of Object.values(api)) f.mockReset();
  api.readVisitPaperwork.mockResolvedValue(papers());
});

describe('the papers before a visit', () => {
  it('asks somebody in the card index only for the documents, and never says they are known', async () => {
    open();
    expect(await screen.findByTestId('papers-when')).toHaveTextContent('Úterý 26. ledna v 9:00');
    expect(screen.queryByTestId('paper-registration')).toBeNull();
    expect(screen.getByRole('button', { name: 'Vyplnit dotazník' })).toBeEnabled();
    expect(screen.getByTestId('paper-report')).toHaveTextContent('Nesmí být starší než 12 měsíců.');
    expect(document.body.textContent).not.toMatch(/známe|kartoté/i);
  });

  it('a questionnaire or a výpis that is too old is asked for again, it never passes for done', async () => {
    api.readVisitPaperwork.mockResolvedValue(papers({ questionnaire: 'expired', report: 'expired' }));
    open();
    expect(await screen.findByRole('heading', { name: 'Co ještě chybí k prohlídce' })).toBeInTheDocument();
    expect(screen.getByTestId('paper-report')).toHaveTextContent('Potřebujeme nový');
    expect(screen.getByRole('button', { name: 'Vyplnit dotazník' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Nahrát výpis' })).toBeEnabled();
  });

  it('a new player registers first, the questionnaire is part of it', async () => {
    api.readVisitPaperwork.mockResolvedValue(papers({ registration: 'missing' }));
    open();
    expect(await screen.findByRole('button', { name: 'Vyplnit registraci' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Vyplnit dotazník' })).toBeNull();
  });

  it('sends the chosen file and then shows that the desk is checking it', async () => {
    api.sendVisitReport.mockResolvedValue(undefined);
    open();
    await screen.findByTestId('papers-when');
    api.readVisitPaperwork.mockResolvedValue(papers({ questionnaire: 'done', report: 'toCheck' }));
    const file = new File(['x'], 'vypis.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByTestId('report-file'), { target: { files: [file] } });
    await waitFor(() => expect(screen.getByTestId('paper-report')).toHaveAttribute('data-state', 'toCheck'));
    expect(api.sendVisitReport).toHaveBeenCalledWith('tok', file);
    expect(screen.getByRole('heading', { name: 'Děkujeme, máme vše' })).toBeInTheDocument();
  });

  it('a file that is too big never leaves the phone; a refusal is said at the výpis', async () => {
    open();
    await screen.findByTestId('papers-when');
    const big = new File(['x'], 'velky.pdf', { type: 'application/pdf' });
    Object.defineProperty(big, 'size', { value: 26 * 1024 * 1024 });
    fireEvent.change(screen.getByTestId('report-file'), { target: { files: [big] } });
    expect(await screen.findByText('Soubor je větší než povolených 25 MB.')).toBeInTheDocument();
    expect(api.sendVisitReport).not.toHaveBeenCalled();
    api.sendVisitReport.mockRejectedValue(new VisitPaperworkError('Tento soubor neumíme otevřít.'));
    fireEvent.change(screen.getByTestId('report-file'), { target: { files: [new File(['x'], 'a.pdf', { type: 'application/pdf' })] } });
    expect(await screen.findByText('Tento soubor neumíme otevřít.')).toBeInTheDocument();
  });

  it('a výpis the desk sent back asks for a new one', async () => {
    api.readVisitPaperwork.mockResolvedValue(papers({ questionnaire: 'done', reportReturned: true }));
    open();
    expect(await screen.findByTestId('paper-report')).toHaveTextContent('Poslaný výpis nešel použít, pošlete prosím nový.');
  });

  it('a dead link gives the phone, a failed connection another try', async () => {
    api.readVisitPaperwork.mockRejectedValueOnce(new VisitPaperworkError('Tento odkaz už neplatí.', true));
    const { unmount } = open();
    expect(await screen.findByText('Tento odkaz už neplatí.')).toBeInTheDocument();
    expect(await screen.findByText(/Ozvěte se nám na 200 000 000/)).toBeInTheDocument();
    unmount();
    api.readVisitPaperwork.mockRejectedValueOnce(new VisitPaperworkError('Nepodařilo se spojit se serverem.'));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Zkusit znovu' }));
    expect(await screen.findByTestId('papers-when')).toBeInTheDocument();
  });
});
