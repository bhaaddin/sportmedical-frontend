/*
 * The owner, 29. 12. 2026: nobody is booked with a wrong e-mail, nor without one. It is put right where the patient was picked.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const getProfile = vi.fn();
const checkPublicEmail = vi.fn();
const updateContacts = vi.fn();
let may = true;
vi.mock('../../../api/patients', () => ({ patientsApi: { getProfile } }));
vi.mock('../../../api/publicContactCheck', () => ({ checkPublicEmail: (value: string) => checkPublicEmail(value) }));
vi.mock('../../../api/patientIdentity', () => ({ patientIdentityApi: { updateContacts } }));
vi.mock('../../../auth/usePermission', () => ({ usePermission: () => may }));

const { PatientFilled } = await import('./PatientFilled');

const HIT = { id: 'p1', firstName: 'Jan', lastName: 'Novák', fullName: 'Jan Novák', dateOfBirth: '1990-01-01' };
const GOOD = { parses: true, canonical: '', displayValue: '', rejectionCode: null };
const WRONG = { ...GOOD, parses: false, rejectionCode: 'patients.contact_address.email.domain.typo', suggestedValue: 'jan@gmail.com' };

function show() {
  const onEmailReady = vi.fn();
  const onChange = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PatientFilled hit={HIT} onChange={onChange} onEmailReady={onEmailReady} />
    </QueryClientProvider>,
  );
  return { onEmailReady, onChange };
}

beforeEach(() => {
  may = true;
  getProfile.mockReset().mockResolvedValue({ phone: '+420777123456', email: 'jan@gmail.om' });
  checkPublicEmail.mockReset().mockImplementation((value: string) => Promise.resolve(value.endsWith('.om') ? WRONG : GOOD));
  updateContacts.mockReset().mockResolvedValue(undefined);
});

describe('the e-mail of the picked patient', () => {
  it('a good one asks for nothing', async () => {
    getProfile.mockResolvedValue({ email: 'jan@gmail.com' });
    const { onEmailReady } = show();
    await waitFor(() => expect(checkPublicEmail).toHaveBeenCalledWith('jan@gmail.com'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(onEmailReady).toHaveBeenLastCalledWith(true);
  });

  it('a wrong one stops the booking until it is corrected here', async () => {
    const { onEmailReady } = show();
    expect(await screen.findByText(/opravte e-mail pacienta/)).toBeInTheDocument();
    expect(onEmailReady).toHaveBeenLastCalledWith(false);

    await userEvent.click(await screen.findByRole('button', { name: 'Opravit na jan@gmail.com' }));
    getProfile.mockResolvedValue({ phone: '+420777123456', email: 'jan@gmail.com' });
    await userEvent.click(screen.getByRole('button', { name: 'Uložit změnu' }));

    await waitFor(() => expect(updateContacts).toHaveBeenCalledWith('p1', { email: 'jan@gmail.com' }, 'Překlep'));
    await waitFor(() => expect(onEmailReady).toHaveBeenLastCalledWith(true));
    expect(screen.queryByTestId('contact-edit')).not.toBeInTheDocument();
  });

  it('a missing one stops the booking until it is filled in here', async () => {
    getProfile.mockResolvedValue({ phone: '+420777123456', email: null });
    const { onEmailReady } = show();
    expect(await screen.findByText(/Pacient nemá zadaný e-mail/)).toBeInTheDocument();
    expect(onEmailReady).toHaveBeenLastCalledWith(false);

    await userEvent.type(screen.getByLabelText('E-mail'), 'jan@gmail.com');
    getProfile.mockResolvedValue({ phone: '+420777123456', email: 'jan@gmail.com' });
    await userEvent.click(screen.getByRole('button', { name: 'Uložit změnu' }));

    await waitFor(() => expect(updateContacts).toHaveBeenCalledWith('p1', { email: 'jan@gmail.com' }, 'Nový kontakt'));
    await waitFor(() => expect(onEmailReady).toHaveBeenLastCalledWith(true));
  });

  it('"Zpět" leaves the patient', async () => {
    const { onChange } = show();
    await userEvent.click(await screen.findByRole('button', { name: 'Zpět' }));
    expect(onChange).toHaveBeenCalled();
  });

  it('who may not edit patients is told whom to ask', async () => {
    may = false;
    const { onEmailReady } = show();
    expect(await screen.findByText(/požádejte správce/)).toBeInTheDocument();
    expect(screen.queryByTestId('contact-edit')).not.toBeInTheDocument();
    expect(onEmailReady).toHaveBeenLastCalledWith(false);
  });
});
