import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../i18n';

const { sendConfirmationAgain, updateContacts, getById, get, cancel, may } = vi.hoisted(() => ({ sendConfirmationAgain: vi.fn(), updateContacts: vi.fn(), getById: vi.fn(), get: vi.fn(), cancel: vi.fn(), may: { value: true } }));
vi.mock('../../../api/patients', () => ({ patientsApi: { getById } }));
vi.mock('../../../api/activities', () => ({ activitiesApi: { list: vi.fn().mockResolvedValue({ activities: [] }) } }));
vi.mock('../../../api/appointments', () => ({ appointmentsApi: { get, cancel, sendConfirmationAgain } }));
vi.mock('../../../api/patientIdentity', () => ({ patientIdentityApi: { updateContacts } }));
vi.mock('../../../auth/usePermission', () => ({ usePermission: () => may.value }));
const { default: BookingWindow } = await import('./BookingWindow');

const row = { id: 'a1', calendarId: 'c1', patientId: 'p1', activityId: 'act', activityName: 'Komplexní prohlídka', startUtc: '2026-12-08T08:00:00Z', endUtc: '2026-12-08T09:00:00Z', status: 0, isRunningLate: false, checkedInUtc: null, paperwork: { ready: false, missing: ['registration_incomplete', 'consent_missing'] } };
const handlers = { onClose: vi.fn(), onOpenDetail: vi.fn(), onChange: vi.fn(), onCancelled: vi.fn() };

function mount(over: Record<string, unknown> = {}, fields: string[] = ['activity', 'price', 'paperwork']) {
  const card = { kind: 'booking', appointment: { ...row, ...over }, calendar: { id: 'c1', name: 'Ordinace' }, activityName: 'Komplexní prohlídka' } as never;
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BookingWindow card={card} fields={fields} {...handlers} />
    </QueryClientProvider>,
  );
  return screen.getByRole('dialog', { name: 'Detail rezervace' });
}
const fact = (box: HTMLElement, label: string) => within(box).getByText(label, { selector: 'dt' }).nextElementSibling as HTMLElement;

beforeEach(() => {
  vi.clearAllMocks();
  may.value = true;
  getById.mockResolvedValue({ firstName: 'Jan', lastName: 'Zkušební', fullName: 'Jan Zkušební', phone: '+420 600 000 000', email: 'zkouska@example.invalid' });
  get.mockResolvedValue({ id: 'a1' });
  cancel.mockResolvedValue(undefined);
});

describe('the window of a booking', () => {
  it('says what, when, whose and what is missing; the contacts are there even when the setting leaves them out', async () => {
    const box = mount();
    await waitFor(() => expect(fact(box, 'E-mail')).toHaveTextContent('zkouska@example.invalid'));
    expect(within(box).getByRole('link', { name: 'zkouska@example.invalid' })).toHaveAttribute('href', 'mailto:zkouska@example.invalid');
    expect(within(box).getByRole('link', { name: '+420 600 000 000' })).toHaveAttribute('href', 'tel:+420600000000');
    expect(fact(box, 'Čas vyšetření')).toHaveTextContent('09:00 – 10:00');
    expect(fact(box, 'Délka')).toHaveTextContent('60 minut');
    expect(fact(box, 'Pacient')).toHaveTextContent('Jan Zkušební');
    expect(fact(box, 'Cena')).toHaveTextContent('bez ceny');
    expect(box).toHaveTextContent('Chybí podklady: nedokončená registrace, souhlasy');
  });

  it('a patient without an e-mail reads "nevyplněno"', async () => {
    getById.mockResolvedValue({ firstName: 'Jan', lastName: 'Zkušební', phone: null, email: null });
    const box = mount();
    await waitFor(() => expect(fact(box, 'E-mail')).toHaveTextContent('nevyplněno'));
    expect(fact(box, 'Telefon')).toHaveTextContent('nevyplněno');
  });

  it('an athlete from a club’s link has their e-mail there and may get the confirmation again', async () => {
    sendConfirmationAgain.mockResolvedValue({ patientNotified: true });
    const box = mount({
      patientId: '00000000-0000-0000-0000-000000000000', unregisteredName: 'Anna Nováková', unregisteredEmail: 'anna@example.invalid',
      startUtc: '2099-12-08T08:00:00Z', endUtc: '2099-12-08T09:00:00Z',
    });
    expect(fact(box, 'E-mail')).toHaveTextContent('anna@example.invalid');
    expect(getById).not.toHaveBeenCalled();
    fireEvent.click(within(box).getByRole('button', { name: /Poslat potvrzení znovu/ }));
    await waitFor(() => expect(sendConfirmationAgain).toHaveBeenCalledWith('c1', 'a1'));
  });

  it('a patient that could not be read is not said to have no e-mail', async () => {
    getById.mockRejectedValue(new Error('403'));
    const box = mount();
    await waitFor(() => expect(within(box).queryByLabelText('Načítám údaje pacienta')).toBeNull());
    expect(box).not.toHaveTextContent('nevyplněno');
  });

  it('"Změnit rezervaci", "Celý detail" and "Doplnit" lead where they say', () => {
    const box = mount();
    fireEvent.click(within(box).getByRole('button', { name: 'Změnit rezervaci' }));
    expect(handlers.onChange).toHaveBeenCalledTimes(1);
    fireEvent.click(within(box).getByRole('button', { name: 'Celý detail' }));
    fireEvent.click(within(box).getByRole('button', { name: 'Doplnit' }));
    expect(handlers.onOpenDetail).toHaveBeenCalledTimes(2);
  });

  it('the second click of a double click opens the detail, whatever it lands on', () => {
    const box = mount();
    fireEvent.click(within(box).getByRole('button', { name: 'Zrušit rezervaci' }), { detail: 2 });
    expect(handlers.onOpenDetail).toHaveBeenCalledTimes(1);
    expect(within(box).queryByRole('textbox', { name: 'Důvod' })).toBeNull();
  });

  it('cancelling asks for the reason here and writes only with one', async () => {
    const box = mount();
    fireEvent.click(within(box).getByRole('button', { name: 'Zrušit rezervaci' }));
    const yes = within(box).getByRole('button', { name: 'Zrušit rezervaci' });
    expect(yes).toBeDisabled();
    fireEvent.change(within(box).getByRole('textbox', { name: 'Důvod' }), { target: { value: 'nemoc' } });
    fireEvent.click(yes);
    await waitFor(() => expect(handlers.onCancelled).toHaveBeenCalledWith({ id: 'a1' }));
    expect(cancel).toHaveBeenCalledWith('c1', 'a1', 'nemoc', false);
  });

  it('a refused cancelling stays open and says why; "Ponechat" goes back', async () => {
    cancel.mockRejectedValue(new Error('x'));
    const box = mount();
    fireEvent.click(within(box).getByRole('button', { name: 'Zrušit rezervaci' }));
    fireEvent.change(within(box).getByRole('textbox', { name: 'Důvod' }), { target: { value: 'nemoc' } });
    fireEvent.click(within(box).getByRole('button', { name: 'Zrušit rezervaci' }));
    expect(await within(box).findByRole('alert')).toBeInTheDocument();
    expect(handlers.onCancelled).not.toHaveBeenCalled();
    fireEvent.click(within(box).getByRole('button', { name: 'Ponechat' }));
    expect(within(box).getByRole('button', { name: 'Změnit rezervaci' })).toBeInTheDocument();
  });

  it('a cancelled booking, or a desk that may not cancel, is not offered it', () => {
    const box = mount({ status: 4 });
    expect(within(box).queryByRole('button', { name: 'Zrušit rezervaci' })).toBeNull();
  });

  it('a wrong e-mail is corrected right here, and the window then shows the new one', async () => {
    updateContacts.mockResolvedValue({ changed: true });
    const box = mount();
    fireEvent.click(await within(box).findByRole('button', { name: 'Upravit e-mail a telefon' }));
    expect(within(box).queryByRole('button', { name: 'Zrušit rezervaci' })).toBeNull();
    fireEvent.change(within(box).getByRole('textbox', { name: 'E-mail' }), { target: { value: 'nova@example.test' } });
    fireEvent.click(within(box).getByRole('button', { name: 'Překlep' }));
    getById.mockResolvedValue({ firstName: 'Jan', lastName: 'Zkušební', phone: '+420 600 000 000', email: 'nova@example.test' });
    fireEvent.click(within(box).getByRole('button', { name: 'Uložit změnu' }));
    await waitFor(() => expect(fact(box, 'E-mail')).toHaveTextContent('nova@example.test'));
    expect(updateContacts).toHaveBeenCalledWith('p1', { email: 'nova@example.test' }, 'Překlep');
    expect(within(box).getByRole('button', { name: 'Zrušit rezervaci' })).toBeInTheDocument();
  });

  const AHEAD = { startUtc: '2099-12-08T08:00:00Z', endUtc: '2099-12-08T09:00:00Z' };

  it('after the correction the confirmation is offered to the new address; one click sends it', async () => {
    updateContacts.mockResolvedValue({ changed: true });
    sendConfirmationAgain.mockResolvedValue({ patientNotified: true, reason: null });
    const box = mount(AHEAD);
    fireEvent.click(await within(box).findByRole('button', { name: 'Upravit e-mail a telefon' }));
    fireEvent.change(within(box).getByRole('textbox', { name: 'E-mail' }), { target: { value: 'nova@example.test' } });
    fireEvent.click(within(box).getByRole('button', { name: 'Překlep' }));
    getById.mockResolvedValue({ firstName: 'Jan', lastName: 'Zkušební', phone: '+420 600 000 000', email: 'nova@example.test' });
    fireEvent.click(within(box).getByRole('button', { name: 'Uložit změnu' }));

    expect(await within(box).findByText('E-mail je uložený. Poslat na něj potvrzení této rezervace?')).toBeInTheDocument();
    expect(sendConfirmationAgain).not.toHaveBeenCalled();
    fireEvent.click(within(box).getByRole('button', { name: 'Poslat potvrzení znovu' }));
    expect(await within(box).findByText('Potvrzení odchází na nova@example.test.')).toBeInTheDocument();
    expect(sendConfirmationAgain).toHaveBeenCalledExactlyOnceWith('c1', 'a1');
  });

  it('the confirmation can be sent again without any correction; what was not sent says why', async () => {
    sendConfirmationAgain.mockResolvedValue({ patientNotified: false, reason: 'wrong_email' });
    const box = mount(AHEAD);
    fireEvent.click(await within(box).findByRole('button', { name: 'Poslat potvrzení znovu' }));
    expect(await within(box).findByText('E-mail pacienta není ve správném formátu. Nejdříve ho prosím opravte.')).toBeInTheDocument();
    expect(within(box).getByRole('button', { name: 'Poslat potvrzení znovu' })).toBeEnabled();
  });

  it.each([['past', {}], ['cancelled', { ...AHEAD, status: 4 }]])('a %s booking has no confirmation to send', async (_, over) => {
    const box = mount(over);
    await waitFor(() => expect(fact(box, 'E-mail')).toHaveTextContent('zkouska@example.invalid'));
    expect(within(box).queryByRole('button', { name: 'Poslat potvrzení znovu' })).toBeNull();
  });

  it('a booking without a patient on file has no contacts to correct', async () => {
    const box = mount({ patientId: '', unregisteredPhone: '+420600000000' });
    expect(fact(box, 'Telefon')).toHaveTextContent('+420600000000');
    expect(within(box).queryByRole('button', { name: 'Upravit e-mail a telefon' })).toBeNull();
  });

  it('without the permission nothing is corrected', async () => {
    may.value = false;
    const box = mount();
    await waitFor(() => expect(fact(box, 'E-mail')).toHaveTextContent('zkouska@example.invalid'));
    expect(within(box).queryByRole('button', { name: 'Upravit e-mail a telefon' })).toBeNull();
  });

  it('without the permission there is no cancelling', () => {
    may.value = false;
    expect(within(mount()).queryByRole('button', { name: 'Zrušit rezervaci' })).toBeNull();
  });
});
