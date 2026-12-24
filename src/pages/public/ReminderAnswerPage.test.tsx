import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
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
    ['Termín už mám objednaný', 'booked', 'Další připomínky vám už posílat nebudeme.'],
    ['Prohlídku jsem už absolvoval/a', 'examined', 'Novou připomínku vám pošleme'],
    ['Nepřeji si další připomínky', 'unsubscribe', 'Na tento e-mail vám další připomínky posílat nebudeme.'],
  ])('"%s" sends one answer after the click and confirms it', async (label, code, text) => {
    read.mockResolvedValue(REMINDER);
    answer.mockResolvedValue('x');
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: label }));
    await waitFor(() => expect(answer).toHaveBeenCalledWith('tok', code));
    expect(await screen.findByTestId('reminder-confirmation')).toHaveTextContent(text);
    expect(screen.queryByRole('button', { name: label })).toBeNull();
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
