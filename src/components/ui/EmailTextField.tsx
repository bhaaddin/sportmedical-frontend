import { useEffect, useRef, useState } from 'react';
import { Box, Button, TextField, type TextFieldProps } from '@mui/material';
import { checkPublicEmail } from '../../api/publicContactCheck';
import type { EmailInspection } from '../../api/patientRegistry';
import { emailComplaint, worthInspectingEmail } from '../../services/patientRegistration/emailInspection';

/**
 * Why the server would not take an address, with the correction on a button when it knows one.
 * Phrasing content only: it stands inside a helper text, which is a paragraph.
 */
export function EmailComplaint({ inspection, onFix }: { inspection: EmailInspection; onFix: (corrected: string) => void }) {
  const suggested = inspection.suggestedValue ?? null;
  return (
    <>
      {emailComplaint(inspection)}
      {suggested !== null && (
        <Box component="span" sx={{ display: 'block' }}>
          <Button
            size="small"
            onClick={() => onFix(suggested)}
            sx={{ minHeight: 44, ml: -1, px: 1, textTransform: 'none', textAlign: 'left', overflowWrap: 'anywhere' }}
          >
            Opravit na {suggested}
          </Button>
        </Box>
      )}
    </>
  );
}

type Props = Omit<TextFieldProps, 'value' | 'onChange' | 'type'> & {
  value: string;
  onChange: (next: string) => void;
  /** True while what is in the box is an address the server refuses. */
  onRefusedChange?: (refused: boolean) => void;
  /** Ask about the address the box opens with: it is on file already and may be the wrong one. */
  askOnOpen?: boolean;
};

/**
 * An e-mail box that asks the server, on the way out, whether anything can be delivered there.
 *
 * The owner, 29. 12. 2026, about `…@gmail.om`: "ma to byt tak ze so zlym emailom to neze prejst".
 * The rule is the server's alone, and the server refuses again on save; an unreachable server says
 * nothing here. The anonymous route is used everywhere, so one box serves staff and public forms.
 */
export function EmailTextField({ value, onChange, onRefusedChange, onBlur, error, helperText, askOnOpen = false, ...rest }: Props) {
  const [answer, setAnswer] = useState<{ asked: string; inspection: EmailInspection } | null>(null);
  const latest = useRef('');

  const ask = async (typed: string) => {
    latest.current = typed;
    if (!worthInspectingEmail(typed)) return;
    try {
      const inspection = await checkPublicEmail(typed);
      if (latest.current === typed) setAnswer({ asked: typed, inspection });
    } catch {
      /* The save goes to the same server and will say it there. */
    }
  };

  const opening = useRef(askOnOpen ? value : '');
  useEffect(() => {
    if (opening.current !== '') void ask(opening.current);
  }, []);

  /* A verdict counts only for the value it was given. */
  const inspection = answer !== null && answer.asked === value ? answer.inspection : null;
  const refused = inspection !== null && !inspection.parses;

  const report = useRef(onRefusedChange);
  useEffect(() => {
    report.current = onRefusedChange;
  });
  useEffect(() => {
    report.current?.(refused);
    return () => report.current?.(false);
  }, [refused]);

  return (
    <TextField
      {...(rest as TextFieldProps)}
      type="email"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onBlur={(event) => {
        onBlur?.(event);
        void ask(value);
      }}
      error={error === true || refused}
      helperText={
        refused ? (
          <EmailComplaint
            inspection={inspection}
            onFix={(corrected) => {
              onChange(corrected);
              void ask(corrected);
            }}
          />
        ) : helperText
      }
    />
  );
}
