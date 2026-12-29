import { Box, CircularProgress, Stack, Typography } from "@mui/material";
import type { DayAppointment } from "../../../api/bookingContracts";
import { formatPragueTime } from "../../../utils/time";
import { useAppointmentFacts } from "./useAppointmentFacts";

/**
 * The card the calendar shows when the mouse rests on a booked slot (plan 5.2).
 *
 * It reads only what the owner asked to see, in the order they asked, from the
 * clinic-wide `hoverFields` setting. The patient's name and telephone are the
 * point of it — the desk can call back without opening the appointment — so the
 * patient is fetched (cached) the moment the card opens, never before.
 *
 * Fields the grid row cannot answer for (an insurer, a written note) are left
 * out rather than shown blank; the fuller answer is one click away in the
 * appointment itself.
 */
export function AppointmentHoverCard({
  appointment,
  calendarName,
  fields,
}: {
  appointment: DayAppointment;
  calendarName?: string;
  fields: string[];
}) {
  const { rows, loading } = useAppointmentFacts(appointment, calendarName, fields);

  return (
    <Box sx={{ p: 0.5, minWidth: 180, maxWidth: 280 }}>
      <Typography sx={{ fontWeight: 700, fontSize: 12, mb: 0.5 }}>
        {formatPragueTime(appointment.startUtc)}–{formatPragueTime(appointment.endUtc)}
      </Typography>
      {loading ? (
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, py: 0.5 }}>
          <CircularProgress size={12} />
          <Typography sx={{ fontSize: 12 }}>Načítám…</Typography>
        </Box>
      ) : rows.length === 0 ? (
        <Typography sx={{ fontSize: 12, opacity: 0.8 }}>Bez údajů</Typography>
      ) : (
        <Stack spacing={0.25}>
          {rows.map((r) => (
            <Box key={r.key} sx={{ display: "flex", gap: 1, fontSize: 12 }}>
              <Typography component="span" sx={{ fontSize: 12, opacity: 0.7, minWidth: 74 }}>
                {r.label}
              </Typography>
              <Box component="span" sx={{ minWidth: 0 }}>
                <Typography component="span" sx={{ fontSize: 12, fontWeight: 600 }}>
                  {r.val}
                </Typography>
                {r.note ? (
                  <Typography
                    component="span"
                    data-testid="price-caption"
                    sx={{ display: "block", fontSize: 11, opacity: 0.7 }}
                  >
                    {r.note}
                  </Typography>
                ) : null}
              </Box>
            </Box>
          ))}
        </Stack>
      )}
    </Box>
  );
}
