import { AxiosError } from 'axios';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EmailInspection } from '../../api/patientRegistry';

const { put, post } = vi.hoisted(() => ({ put: vi.fn(), post: vi.fn() }));
vi.mock('../../api/client', () => ({ default: { put, post } }));
vi.mock('../../auth/usePermission', () => ({ usePermission: () => true }));
vi.mock('../../api/publicContactCheck', () => ({ checkPublicEmail: vi.fn() }));
const { checkPublicEmail } = await import('../../api/publicContactCheck');
const { ContactEdit, ContactEditButton } = await import('./ContactEdit');
const asked = vi.mocked(checkPublicEmail);

const verdict = (value: string): EmailInspection => value.endsWith('@gmail.om')
  ? { parses: false, canonical: '', displayValue: '', rejectionCode: 'patients.contact_address.email.domain.typo', suggestedValue: value.replace('.om', '.com') }
  : { parses: true, canonical: value, displayValue: value, rejectionCode: null };
const refused = (status: number, data: unknown) =>
  new AxiosError('x', undefined, undefined, undefined, { status, data, statusText: '', headers: {}, config: {} as never });

const onSaved = vi.fn();
const onCancel = vi.fn();
const open = (email = 'jan@gmail.om', phone = '+420 773 539 001') => render(
  <QueryClientProvider client={new QueryClient()}>
    <ContactEdit patientId="p1" email={email} phone={phone} onSaved={onSaved} onCancel={onCancel} />
  </QueryClientProvider>,
);
const save = () => screen.getByRole('button', { name: 'Uložit změnu' });
const email = () => screen.getByRole('textbox', { name: 'E-mail' });

beforeEach(() => {
  vi.clearAllMocks();
  asked.mockImplementation((value) => Promise.resolve(verdict(value)));
  put.mockResolvedValue({ data: { changed: true } });
});

describe('correcting the contacts of a patient', () => {
  it('says at once that the stored e-mail is wrong; one click corrects it and only the e-mail is sent, with the reason', async () => {
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Opravit na jan@gmail.com' }));
    expect(save()).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Překlep' }));
    await userEvent.click(save());

    await waitFor(() => expect(onSaved).toHaveBeenCalledExactlyOnceWith('jan@gmail.com'));
    expect(put).toHaveBeenCalledExactlyOnceWith('/api/v1/patients/p1/contacts', { email: 'jan@gmail.com', phone: null, changeReason: 'Překlep' });
  });

  it('a new wrong e-mail cannot be saved', async () => {
    open('jan@seznam.cz');
    await userEvent.clear(email());
    await userEvent.type(email(), 'jan@gmail.om');
    await userEvent.click(screen.getByRole('button', { name: 'Překlep' }));

    expect(await screen.findByText(/Za zavináčem má být gmail.com/)).toBeInTheDocument();
    expect(save()).toBeDisabled();
    expect(put).not.toHaveBeenCalled();
  });

  it('the telephone can be corrected while the wrong e-mail stays', async () => {
    open();
    await screen.findByRole('button', { name: 'Opravit na jan@gmail.com' });
    const phone = screen.getByRole('textbox', { name: 'Telefon' });
    await userEvent.clear(phone);
    await userEvent.type(phone, '608111222');
    await userEvent.type(screen.getByRole('textbox', { name: /Důvod změny/ }), 'Volal pacient');
    await userEvent.click(save());

    await waitFor(() => expect(put).toHaveBeenCalledWith('/api/v1/patients/p1/contacts', { email: null, phone: '+420608111222', changeReason: 'Volal pacient' }));
  });

  it('an emptied box removes the contact and says so first', async () => {
    open('jan@seznam.cz');
    await userEvent.clear(email());
    expect(screen.getByRole('alert')).toHaveTextContent('E-mail se z karty pacienta odstraní.');
    await userEvent.click(screen.getByRole('button', { name: 'Nový kontakt' }));
    await userEvent.click(save());

    await waitFor(() => expect(put).toHaveBeenCalledWith('/api/v1/patients/p1/contacts', { email: '', phone: null, changeReason: 'Nový kontakt' }));
  });

  it('what the server refuses stands at its own box and the form stays open', async () => {
    put.mockRejectedValue(refused(400, { code: 'x', message: 'obecná věta', errors: { email: ['Na tento e-mail nejde nic doručit.'] } }));
    open('jan@seznam.cz');
    await userEvent.clear(email());
    await userEvent.type(email(), 'jan@neni.cz');
    await userEvent.click(screen.getByRole('button', { name: 'Překlep' }));
    await userEvent.click(save());

    expect(await screen.findByText('Na tento e-mail nejde nic doručit.')).toBeInTheDocument();
    expect(screen.queryByText('obecná věta')).toBeNull();
    expect(email()).toHaveValue('jan@neni.cz');
    expect(onSaved).not.toHaveBeenCalled();
  });

  it.each([
    [refused(403, {}), 'K úpravě pacienta nemáte oprávnění.'],
    [refused(409, {}), 'Pacienta právě upravil někdo jiný. Zkuste to prosím znovu.'],
    [new AxiosError('x'), 'Server neodpovídá. Zkuste to prosím znovu.'],
  ])('any other refusal is one sentence', async (error, sentence) => {
    put.mockRejectedValue(error);
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Opravit na jan@gmail.com' }));
    await userEvent.click(screen.getByRole('button', { name: 'Překlep' }));
    await userEvent.click(save());

    expect(await screen.findByRole('alert')).toHaveTextContent(sentence);
  });
});

describe('the button on the patient\'s card', () => {
  const booking = (id: string, over: object = {}) => ({ id, calendarId: 'c1', patientId: 'p1', activityName: 'Prohlídka', status: 0, startUtc: '2099-01-06T07:00:00Z', ...over }) as never;
  const correct = async (bookings: never[] | null) => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ContactEditButton patientId="p1" email="jan@gmail.om" phone="" bookings={bookings} onSaved={onSaved} />
      </QueryClientProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Upravit e-mail a telefon' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Opravit na jan@gmail.com' }));
    await userEvent.click(screen.getByRole('button', { name: 'Překlep' }));
    await userEvent.click(save());
  };

  it('after a new e-mail it offers the confirmations of this patient\'s bookings to come, and only those', async () => {
    post.mockResolvedValue({ data: { data: { patientNotified: true, reason: null } } });
    await correct([booking('a1'), booking('a2', { patientId: 'p2' }), booking('a3', { startUtc: '2020-01-06T07:00:00Z' }), booking('a4', { status: 4 })]);

    expect(await screen.findByText('Poslat potvrzení rezervace na jan@gmail.com?')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Poslat potvrzení znovu' }));
    expect(await screen.findByText('Potvrzení odchází na jan@gmail.com.')).toBeInTheDocument();
    expect(post).toHaveBeenCalledExactlyOnceWith('/api/calendars/c1/appointments/a1/confirmation');
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it.each([[[], /žádnou rezervaci nemá/], [null, /nepodařilo načíst/]])('without a booking to offer it says so', async (bookings, sentence) => {
    await correct(bookings as never[] | null);
    expect(await screen.findByText(sentence)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Poslat potvrzení znovu' })).toBeNull();
  });
});
