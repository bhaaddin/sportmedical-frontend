import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EmailTextField } from './EmailTextField';
import { checkPublicEmail } from '../../api/publicContactCheck';
import type { EmailInspection } from '../../api/patientRegistry';

/*
 * The owner, 29. 12. 2026, about `…@gmail.om`: "ma to byt tak ze so zlym emailom to neze prejst".
 */

vi.mock('../../api/publicContactCheck', () => ({ checkPublicEmail: vi.fn() }));
const asked = vi.mocked(checkPublicEmail);

const good: EmailInspection = { parses: true, canonical: 'jan@gmail.com', displayValue: 'jan@gmail.com', rejectionCode: null };
const typo: EmailInspection = {
  parses: false, canonical: '', displayValue: '',
  rejectionCode: 'patients.contact_address.email.domain.typo', suggestedValue: 'jan@gmail.com',
};
const noMail: EmailInspection = {
  parses: false, canonical: '', displayValue: '', rejectionCode: 'patients.contact_address.email.domain.takes_no_mail',
};

function Harness({ onRefusedChange }: { onRefusedChange?: (refused: boolean) => void }) {
  const [value, setValue] = useState('');
  return <EmailTextField label="E-mail" helperText="Nápověda" value={value} onChange={setValue} onRefusedChange={onRefusedChange} />;
}

const box = () => screen.getByLabelText('E-mail');

beforeEach(() => {
  asked.mockReset();
});

describe('the e-mail field', () => {
  it('refuses a slip in the domain and corrects it on one press', async () => {
    asked.mockImplementation((value) => Promise.resolve(value === 'jan@gmail.com' ? good : typo));
    const refused = vi.fn();
    render(<Harness onRefusedChange={refused} />);

    await userEvent.type(box(), 'jan@gmail.om');
    expect(asked).not.toHaveBeenCalled();
    await userEvent.tab();

    expect(await screen.findByText(/Za zavináčem má být gmail\.com\./)).toBeInTheDocument();
    expect(box()).toHaveAttribute('aria-invalid', 'true');
    expect(refused).toHaveBeenLastCalledWith(true);

    await userEvent.click(screen.getByRole('button', { name: 'Opravit na jan@gmail.com' }));

    expect(box()).toHaveValue('jan@gmail.com');
    await waitFor(() => expect(refused).toHaveBeenLastCalledWith(false));
    expect(screen.getByText('Nápověda')).toBeInTheDocument();
  });

  it('says that nothing can be delivered, and stops saying it once the address changes', async () => {
    asked.mockResolvedValue(noMail);
    render(<Harness />);

    await userEvent.type(box(), 'jan@neexistuje.cz');
    await userEvent.tab();
    expect(await screen.findByText(/Na zadaný e-mail nelze doručit zprávy/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Opravit/ })).toBeNull();

    await userEvent.type(box(), 'x');
    expect(screen.queryByText(/Na zadaný e-mail nelze doručit zprávy/)).toBeNull();
  });

  it('blames nobody when the server cannot be asked', async () => {
    asked.mockRejectedValue(new Error('offline'));
    const refused = vi.fn();
    render(<Harness onRefusedChange={refused} />);

    await userEvent.type(box(), 'jan@gmail.com');
    await userEvent.tab();

    await waitFor(() => expect(asked).toHaveBeenCalledOnce());
    expect(box()).toHaveAttribute('aria-invalid', 'false');
    expect(refused).not.toHaveBeenCalledWith(true);
  });
});
