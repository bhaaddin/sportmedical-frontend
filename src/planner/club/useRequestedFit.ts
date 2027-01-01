/*
 * How many of the places a club asks for fit into the days it chose. The server says how much open time those days have;
 * the same calculator the planner uses turns it into places. Null while it is not known.
 */
import { useQuery } from '@tanstack/react-query';
import { calendarsApi } from '../../api/calendars';
import { clubBlocksApi, fetchBlockableActivities } from '../../api/clubBlocks';
import type { ClubOrderView } from '../../api/clubOrders';
import { computeCoverage } from '../../components/clubs/order/coverage';
import { coverageActivity } from '../../components/clubs/order/editSession';

export function useRequestedFit(order: ClubOrderView): number | null {
  const activities = useQuery({ queryKey: ['club-block-activities'], queryFn: fetchBlockableActivities, staleTime: 5 * 60 * 1000 });
  const calendars = useQuery({ queryKey: ['calendars'], queryFn: calendarsApi.list, staleTime: 5 * 60 * 1000 });
  const calendarIds = (calendars.data ?? []).filter((c) => c.isActive && c.clinicServiceId === order.serviceId).map((c) => c.id);
  const seats = order.activitySeats.map((a) => ({ activityId: a.activityId, seats: a.seats }));
  const input = { activitySeats: seats, calendarIds, ranges: order.requestedRanges.map(({ fromDate, toDate, dailyFrom, dailyTo }) => ({ fromDate, toDate, dailyFrom, dailyTo })) };
  const calculation = useQuery({
    queryKey: ['club-block-calculation', 'requested', input],
    queryFn: () => clubBlocksApi.calculate({ ...input, activityIds: seats.map((a) => a.activityId), playerCount: order.totalSeats }),
    enabled: seats.length > 0 && calendarIds.length > 0 && order.requestedRanges.length > 0,
    retry: false,
  });
  const analysis = calculation.data?.analysis;
  if (analysis == null || activities.data === undefined) return null;
  const windows = analysis.byRange.map((r, i) => ({ minutes: r.availableMinutes, activityIds: order.requestedRanges[i]?.activityIds ?? null }));
  return computeCoverage(order.activitySeats.map((a) => coverageActivity(a, activities.data)), analysis.availableMinutes, windows).coveredSeats;
}
