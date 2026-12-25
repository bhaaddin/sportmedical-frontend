import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ReminderAnswerPage from './ReminderAnswerPage';
import { ReminderLinkUnknownError } from '../../api/validityPublic';
import { setViewport, VIEWPORTS } from '../../test/viewport';

const read = vi.hoisted(() => vi.fn());
const answer = vi.hoisted(() => vi.fn());
const track = vi.hoisted(() => vi.fn());
vi.mock('../../api/validityPublic', async (orig) => ({ ...(await orig<typeof import('../../api/validityPublic')>()), readReminder: read, answerReminder: answer, trackBooking: track }));
vi.mock('../../api/clinicSettings', () => ({ readPublicClinic: () => Promise.resolve(null) }));

const REMINDER = { firstName: 'ZZ', clinicName: 'ZZ test klinika', clinicPhone: '+420 111 222 333', status: 'active', bookingUrl: 'https://example.invalid/objednat' };

const renderPage = (entry = '/pripominka/tok') => render(
  <MemoryRouter initialEntries={[entry]}>
    <Routes><Route path="/pripominka/:token" element={<ReminderAnswerPage />} /></Routes>
  </MemoryRouter>,
);

beforeEach(() => {
  read.mockReset(); answer.mockReset(); track.mockReset();
  setViewport(VIEWPORTS.phone);
});

describe('Připomínka - public answer page', () => {
  it('greets by first name and offers the booking button plus three answers, none of them sent yet', async () => {
    read.mockResolvedValue(REMINDER);
    renderPage();
    expect(await screen.findByText('Dobrý den, ZZ')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Objednat se na prohlídku' })).toHaveAttribute('href', 'https://example.invalid/objednat');
    for (const name of ['Termín už mám objednaný', 'Prohlídku jsem už absolvoval/a', 'Nepřeji si další připomínky']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
    expect(answer).not.toHaveBeenCalled();
  });

  it.each([
    ['Nepřeji si další připomínky', 'unsubscribe', 'Na tento e-mail vám další připomínky posílat nebudeme.'],
  ])('"%s" sends one answer after the click and confirms it', async (label, code, text) => {
    read.mockResolvedValue(REMINDER);
    answer.mockResolvedValue('x');
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: label }));
    await waitFor(() => expect(answer).toHaveBeenCalledWith('tok', code, {}));
    expect(await screen.findByTestId('reminder-confirmation')).toHaveTextContent(text);
    expect(screen.queryByRole('button', { name: label })).toBeNull();
  });

  it('"Termín už mám" asks where: u vás -> one confirm sends { where: here }', async () => {
    read.mockResolvedValue(REMINDER);
    answer.mockResolvedValue('booked');
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Termín už mám objednaný' }));
    expect(answer).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Kde máte termín?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Potvrdit' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'U vás' }));
    expect(screen.queryByLabelText('Kdy?')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Potvrdit' }));
    await waitFor(() => expect(answer).toHaveBeenCalledWith('tok', 'booked', { where: 'here' }));
    expect(await screen.findByTestId('reminder-confirmation')).toHaveTextContent('Termín si ověříme v našem kalendáři – další připomínky vám neposíláme.');
  });

  it('Jinde with a date confirms "Ozveme se až před koncem platnosti nové prohlídky"', async () => {
    read.mockResolvedValue(REMINDER);
    answer.mockResolvedValue('bookedElsewhere');
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Termín už mám objednaný' }));
    await userEvent.click(screen.getByRole('button', { name: 'Jinde' }));
    expect(screen.getByText(/Pokud víte datum/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Kdy?'), { target: { value: '2027-01-15' } });
    await userEvent.click(screen.getByRole('button', { name: 'Potvrdit' }));
    await waitFor(() => expect(answer).toHaveBeenCalledWith('tok', 'booked', { where: 'elsewhere', date: '2027-01-15' }));
    expect(await screen.findByTestId('reminder-confirmation')).toHaveTextContent('Ozveme se až před koncem platnosti nové prohlídky.');
  });

  it('Jinde without a date is allowed and says the reminders pause for a while', async () => {
    read.mockResolvedValue(REMINDER);
    answer.mockResolvedValue('bookedElsewhere');
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Termín už mám objednaný' }));
    await userEvent.click(screen.getByRole('button', { name: 'Jinde' }));
    await userEvent.click(screen.getByRole('button', { name: 'Potvrdit' }));
    await waitFor(() => expect(answer).toHaveBeenCalledWith('tok', 'booked', { where: 'elsewhere' }));
    expect(await screen.findByTestId('reminder-confirmation')).toHaveTextContent('Připomínky na čas pozastavíme a pak se jednou zeptáme, jestli prohlídka proběhla.');
  });

  it('"Prohlídku jsem absolvoval/a" asks when (default today, not in the future, at most a year back)', async () => {
    read.mockResolvedValue(REMINDER);
    answer.mockResolvedValue('examined');
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Prohlídku jsem už absolvoval/a' }));
    const field = screen.getByLabelText('Kdy?') as HTMLInputElement;
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    expect(field.value).toBe(today);
    expect(field.max).toBe(today);
    expect(field.min).not.toBe('');
    fireEvent.change(field, { target: { value: '2999-01-01' } });
    expect(screen.getByRole('button', { name: 'Potvrdit' })).toBeDisabled();
    fireEvent.change(field, { target: { value: today } });
    await userEvent.click(screen.getByRole('button', { name: 'Potvrdit' }));
    await waitFor(() => expect(answer).toHaveBeenCalledWith('tok', 'examined', { date: today }));
    expect(await screen.findByTestId('reminder-confirmation')).toHaveTextContent('Novou připomínku vám pošleme');
  });

  it('uses the gender for the word form', async () => {
    read.mockResolvedValue({ ...REMINDER, gender: 'F' });
    renderPage();
    expect(await screen.findByRole('button', { name: 'Prohlídku jsem už absolvovala' })).toBeInTheDocument();
  });

  it.each([
    ['booked', 'Kde máte termín?'],
    ['examined', 'Kdy prohlídka byla?'],
  ])('?odpoved=%s preselects the step but sends nothing on load', async (code, heading) => {
    read.mockResolvedValue(REMINDER);
    renderPage(`/pripominka/tok?odpoved=${code}`);
    expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument();
    expect(answer).not.toHaveBeenCalled();
  });

  it('?odpoved=unsubscribe focuses the unsubscribe button and sends nothing until it is clicked', async () => {
    read.mockResolvedValue(REMINDER);
    answer.mockResolvedValue('unsubscribed');
    renderPage('/pripominka/tok?odpoved=unsubscribe');
    const button = await screen.findByRole('button', { name: 'Nepřeji si další připomínky' });
    await waitFor(() => expect(button).toHaveFocus());
    expect(answer).not.toHaveBeenCalled();
    await userEvent.click(button);
    await waitFor(() => expect(answer).toHaveBeenCalledWith('tok', 'unsubscribe', {}));
  });

  it('a link opened again after an answer shows the confirmation, not the questions', async () => {
    read.mockResolvedValue({ ...REMINDER, status: 'bookedElsewhere' });
    renderPage('/pripominka/tok?odpoved=booked');
    expect(await screen.findByTestId('reminder-confirmation')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Kde máte termín?' })).toBeNull();
  });

  it('after an unsubscribe there is no booking button left to push', async () => {
    read.mockResolvedValue({ ...REMINDER, status: 'unsubscribed' });
    renderPage();
    expect(await screen.findByTestId('reminder-confirmation')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Objednat se na prohlídku' })).toBeNull();
  });

  it('keeps the person on the page with a plain sentence when sending fails', async () => {
    read.mockResolvedValue(REMINDER);
    answer.mockRejectedValue(new Error('x'));
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Nepřeji si další připomínky' }));
    expect(await screen.findByText(/Odpověď se nepodařilo odeslat/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nepřeji si další připomínky' })).toBeEnabled();
  });

  it('an unknown link is a friendly dead end that points to the clinic contact', async () => {
    read.mockRejectedValue(new ReminderLinkUnknownError('x'));
    renderPage();
    expect(await screen.findByTestId('reminder-unknown')).toHaveTextContent(/ozvěte se nám/);
    expect(screen.queryByRole('button', { name: 'Nepřeji si další připomínky' })).toBeNull();
  });

  it('draws on a desktop too', async () => {
    setViewport(VIEWPORTS.desktop);
    read.mockResolvedValue(REMINDER);
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Blíží se platnost vaší prohlídky' })).toBeInTheDocument();
  });

  it('counts the booking click and then opens the booking address', async () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    read.mockResolvedValue(REMINDER);
    track.mockResolvedValue('https://example.invalid/objednat');
    renderPage();
    await userEvent.click(await screen.findByRole('link', { name: 'Objednat se na prohlídku' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://example.invalid/objednat'));
    expect(track).toHaveBeenCalledWith('tok');
    expect(answer).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('arriving from the e-mail booking button (?book=1) waits for a click before counting or forwarding', async () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    read.mockResolvedValue(REMINDER);
    track.mockResolvedValue('https://example.invalid/objednat');
    renderPage('/pripominka/tok?book=1');
    const button = await screen.findByRole('link', { name: 'Pokračovat k objednání' });
    expect(track).not.toHaveBeenCalled();
    await userEvent.click(button);
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://example.invalid/objednat'));
    vi.unstubAllGlobals();
  });

  it('never links to a booking address that is not https', async () => {
    read.mockResolvedValue({ ...REMINDER, bookingUrl: 'javascript:alert(1)' });
    renderPage();
    expect(await screen.findByText('Dobrý den, ZZ')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Objednat se na prohlídku' })).toBeNull();
  });
});
