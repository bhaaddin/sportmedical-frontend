import { useState } from "react";
import { Box, Button, Stack, Typography } from "@mui/material";
import ContentCopy from "@mui/icons-material/ContentCopy";
import AccountCircle from "@mui/icons-material/AccountCircle";
import MailOutlined from "@mui/icons-material/MailOutlined";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { issuePortalLink, portalAccessKey, sendPortalAccess, serverSentence } from "../../../api/patientPortal";
import { usePermission } from "../../../auth/usePermission";
import { SoftCard } from "../../ui";

/**
 * From the appointment detail (or the patient page): sends the patient their
 * access by e-mail, or issues the personal portal link so the desk can copy it.
 * The e-mail carries a one-time page where the patient chooses a password; the
 * personal link stops working when a new one is issued.
 *
 * Drawn the board's way: an outlined button, and once issued a soft card with
 * the address in monospace and "Kopírovat" beside it. `label` lets the card
 * call it what fits the sentence around it.
 */
export function PortalLinkButton({
  patientId,
  label = "Zkopírovat osobní odkaz",
  fullWidth = false,
}: {
  patientId: string;
  label?: string;
  fullWidth?: boolean;
}) {
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const mayEdit = usePermission("patients.edit");
  const queryClient = useQueryClient();

  const send = useMutation({
    mutationFn: () => sendPortalAccess(patientId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalAccessKey(patientId) }),
  });

  const issue = useMutation({
    mutationFn: async () => {
      const token = await issuePortalLink(patientId);
      return `${window.location.origin}/portal/${token}`;
    },
    onSuccess: (full) => setLink(full),
  });

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked; the address is on screen to copy by hand */
    }
  };

  const byEmail = !mayEdit ? null : (
    <Box>
      <Button
        size="small"
        variant="contained"
        fullWidth={fullWidth}
        startIcon={<MailOutlined fontSize="small" />}
        disabled={send.isPending || send.isSuccess}
        onClick={() => send.mutate()}
        sx={{ minHeight: 44 }}
      >
        {send.isPending ? "Odesílám…" : send.isSuccess ? "Přístup odeslán" : "Poslat přístup e-mailem"}
      </Button>
      <Typography role={send.isError ? "alert" : "status"} variant="caption" sx={{ color: send.isError ? "error.main" : "text.secondary", display: "block", mt: 0.5 }}>
        {send.isError ? serverSentence(send.error, "Přístup se nepodařilo odeslat. Zkuste to prosím znovu.")
          : send.isSuccess ? "Pacientovi přijde e-mail s odkazem, kde si nastaví heslo." : ""}
      </Typography>
    </Box>
  );

  if (link) {
    return (
      <Stack spacing={1}>
      {byEmail}
      <SoftCard tone="soft" sx={{ p: 1.5 }}>
        <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.75 }}>
          Osobní odkaz do portálu (pošlete pacientovi):
        </Typography>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={1}
          sx={{ alignItems: { sm: "center" } }}
        >
          <Box
            sx={{
              flex: 1,
              fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
              fontSize: 12.5,
              wordBreak: "break-all",
              bgcolor: "background.paper",
              border: "1px solid",
              borderColor: "divider",
              borderRadius: 2,
              px: 1.25,
              py: 0.75,
            }}
          >
            {link}
          </Box>
          <Button
            size="small"
            variant="contained"
            startIcon={<ContentCopy fontSize="small" />}
            onClick={copy}
          >
            {copied ? "Zkopírováno" : "Kopírovat"}
          </Button>
        </Stack>
        <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mt: 1 }}>
          Jen pro tohoto pacienta. Nový odkaz ten předchozí zneplatní.
        </Typography>
      </SoftCard>
      </Stack>
    );
  }

  return (
    <Stack spacing={1} sx={{ alignItems: fullWidth ? "stretch" : "flex-start" }}>
      {byEmail}
      <Button
        size="small"
        variant="outlined"
        sx={{ minHeight: 44 }}
        fullWidth={fullWidth}
        startIcon={<AccountCircle fontSize="small" />}
        disabled={issue.isPending}
        onClick={() => issue.mutate()}
      >
        {issue.isPending ? "Generuji…" : label}
      </Button>
      {issue.isError ? (
        <Typography variant="caption" sx={{ color: "error.main", display: "block", mt: 0.5 }}>
          Odkaz se nepodařilo vygenerovat. Zkuste to prosím znovu.
        </Typography>
      ) : null}
    </Stack>
  );
}

export default PortalLinkButton;
