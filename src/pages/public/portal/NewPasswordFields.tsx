/* Two boxes for a new password, and the one rule for it on every page of the portal. */

import { TextField } from '@mui/material';

/** The server refuses a shorter one; said here before it does. */
export const MIN_PASSWORD = 12;

/** What is wrong with the two boxes, or null. */
export function passwordComplaint(password: string, again: string): string | null {
  if (password.length < MIN_PASSWORD) return `Heslo musí mít alespoň ${MIN_PASSWORD} znaků.`;
  return password === again ? null : 'Hesla se neshodují.';
}

export default function NewPasswordFields({ password, again, onPassword, onAgain, autoFocus = false }: {
  password: string; again: string; onPassword: (value: string) => void; onAgain: (value: string) => void; autoFocus?: boolean;
}) {
  return (
    <>
      <TextField
        label="Nové heslo"
        type="password"
        autoComplete="new-password"
        value={password}
        onChange={(event) => onPassword(event.target.value)}
        helperText={`Alespoň ${MIN_PASSWORD} znaků.`}
        autoFocus={autoFocus}
        fullWidth
      />
      <TextField
        label="Nové heslo znovu"
        type="password"
        autoComplete="new-password"
        value={again}
        onChange={(event) => onAgain(event.target.value)}
        fullWidth
      />
    </>
  );
}
