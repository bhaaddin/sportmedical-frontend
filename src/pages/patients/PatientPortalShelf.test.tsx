/* "Portál pacienta" on the patient card: sending the access, and the representatives of a child. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import PatientPortalShelf from './PatientPortalShelf';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../api/client', () => ({ default: { get, post }, client: { get, post } }));
vi.mock('../../components/patients/PatientPicker', () => ({
  default: ({ onChange, excludeId }: { onChange: (p: { id: string }) => void; excludeId: string }) => <button type="button" data-exclude={excludeId} onClick={() => onChange({ id: 'parent-1' })}>pick</button>,
}));

const access = { email: 'zz@example.invalid', hasAccount: false, hasPassword: false, lastLoginUtc: null, accessSentAtUtc: null };
const guardian = { id: 'l1', guardianPatientId: 'parent-1', guardianName: 'ZZ Rodič', relationship: 'parent', state: 'active', confirmedAtUtc: '2026-12-01T10:00:00Z', revokedAtUtc: null };
const serve = (guardians: object) => get.mockImplementation((url: string) => Promise.resolve({ data: url.endsWith('/portal-access') ? access : guardians }));
const refused = (status: number, message: string) => Object.assign(new Error('x'), { response: { status, data: { message } } });
const show = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><PatientPortalShelf patientId="p1" /></MemoryRouter></QueryClientProvider>,
);

beforeEach(() => {
  [get, post].forEach((m) => m.mockReset());
  localStorage.setItem('permissions', JSON.stringify(['patients.view', 'patients.edit']));
  serve({ items: [], accessUntil: null, canAdd: false });
});

describe('Portál pacienta', () => {
  it('sends the access by one button, once', async () => {
    post.mockResolvedValue({ data: null });
    show();
    expect(await screen.findByText('Pacient zatím do portálu přístup nemá.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Poslat přístup e-mailem' }));
    expect(await screen.findByRole('button', { name: 'Přístup odeslán' })).toBeDisabled();
    expect(post).toHaveBeenCalledExactlyOnceWith('/api/v1/patients/p1/portal-access/email');
    expect(screen.getByRole('button', { name: 'Zkopírovat osobní odkaz' })).toBeInTheDocument();
    expect(screen.queryByText('Zákonní zástupci')).not.toBeInTheDocument();
  });

  it('says why the server did not send it', async () => {
    post.mockRejectedValue(refused(422, 'Nejdříve doplňte údaje ordinace.'));
    show();
    await userEvent.click(await screen.findByRole('button', { name: 'Poslat přístup e-mailem' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Nejdříve doplňte údaje ordinace.');
  });

  it('is not there for somebody who may not edit patients', async () => {
    localStorage.setItem('permissions', JSON.stringify(['patients.view']));
    const { container } = show();
    expect(container).toBeEmptyDOMElement();
    expect(get).not.toHaveBeenCalled();
  });
});

describe('the representatives of a child', () => {
  it('confirms one from the register, never the child itself', async () => {
    serve({ items: [], accessUntil: '2033-05-01', canAdd: true });
    post.mockRejectedValueOnce(refused(422, 'Tento zákonný zástupce už přístup má.')).mockResolvedValue({ data: null });
    show();
    await userEvent.click(await screen.findByRole('button', { name: 'Přidat zástupce' }));
    expect(screen.getByRole('button', { name: 'Potvrdit přístup' })).toBeDisabled();
    expect(screen.getByText('pick')).toHaveAttribute('data-exclude', 'p1');
    await userEvent.click(screen.getByText('pick'));
    await userEvent.click(screen.getByRole('button', { name: 'Potvrdit přístup' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('už přístup má');
    await userEvent.click(screen.getByRole('button', { name: 'Potvrdit přístup' }));
    await waitFor(() => expect(screen.queryByText('pick')).not.toBeInTheDocument());
    expect(post).toHaveBeenLastCalledWith('/api/v1/patients/p1/portal-guardians', { guardianPatientId: 'parent-1', relationship: 'parent' });
  });

  it('ends the access only after a confirmation, and an ended one stays in the list', async () => {
    serve({ items: [guardian, { ...guardian, id: 'l2', guardianName: 'ZZ Dřívější', state: 'revoked', revokedAtUtc: '2026-12-02T10:00:00Z' }], accessUntil: '2033-05-01', canAdd: true });
    post.mockResolvedValue({ data: null });
    show();
    const list = await screen.findByRole('list', { name: 'Zákonní zástupci v portálu' });
    expect(within(list).getByText('Rodič · přístup do 1. 5. 2033')).toBeInTheDocument();
    expect(within(list).getByText('Rodič · přístup ukončen 2. 12. 2026')).toBeInTheDocument();
    await userEvent.click(within(list).getByRole('button', { name: 'Ukončit přístup: ZZ Rodič' }));
    expect(post).not.toHaveBeenCalled();
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Ukončit přístup' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/api/v1/patients/p1/portal-guardians/l1/revoke'));
  });
});
