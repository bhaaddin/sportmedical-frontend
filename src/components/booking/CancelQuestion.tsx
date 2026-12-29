import { Alert, Box, Button, Checkbox, FormControlLabel, Stack, TextField, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { TONE_CSS } from "../ui";

interface CancelQuestionProps {
  /** The button's words where the screen calls it a "rezervace". */
  confirmLabel?: string;
  reason: string;
  onReason: (reason: string) => void;
  /** The reason goes into the patient's e-mail too. */
  tellReason: boolean;
  onTellReason: (tell: boolean) => void;
  error: string | null;
  busy: boolean;
  onCancel: () => void;
  onKeep: () => void;
}

/** Cancelling a booking asks first and takes a reason (4.5) - the same question in the detail and in the calendar's window. */
export function CancelQuestion({ confirmLabel, reason, onReason, tellReason, onTellReason, error, busy, onCancel, onKeep }: CancelQuestionProps) {
  const { t } = useTranslation();
  return (
    <Box sx={{ border: "1px solid", borderColor: TONE_CSS.red.line, bgcolor: TONE_CSS.red.bg, borderRadius: 2.5, p: 2 }}>
      <Typography variant="body2" sx={{ mb: 1, color: TONE_CSS.red.fg }}>
        {t("booking.detail.cancelIsFinal")}
      </Typography>
      <TextField
        fullWidth
        size="small"
        autoFocus
        label={t("booking.detail.reason")}
        value={reason}
        onChange={(e) => onReason(e.target.value)}
      />
      <FormControlLabel
        control={<Checkbox checked={tellReason} onChange={(e) => onTellReason(e.target.checked)} />}
        label={t("booking.detail.tellReason")}
        sx={{ minHeight: 44, mt: 0.5 }}
      />
      {error ? (
        <Alert severity="error" sx={{ mt: 1 }}>
          {error}
        </Alert>
      ) : null}
      <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
        <Button size="small" color="error" variant="contained" disabled={reason.trim().length === 0 || busy} onClick={onCancel}>
          {confirmLabel ?? t("booking.detail.cancelConfirm")}
        </Button>
        <Button size="small" variant="outlined" onClick={onKeep}>
          {t("booking.detail.keep")}
        </Button>
      </Stack>
    </Box>
  );
}
