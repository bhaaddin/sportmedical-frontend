/* The session an order opens in the planner with: what saving it will do, and whether there is anything to save. */
import { describe, expect, it } from 'vitest';
import type { ClubOrderView } from '../../../api/clubOrders';
import { editSessionFor } from './editSession';

const order = (over: Partial<ClubOrderView> = {}): ClubOrderView => ({
  id: 'o1', clubId: 'c1', clubName: 'FK', serviceId: 's1', serviceName: 'Služba', status: 'Confirmed', paymentMethod: 'ClubInvoice', note: '',
  activitySeats: [{ activityId: 'a1', activityName: 'Základní', durationMinutes: 30, seats: 20, registered: 0, unitPriceCzk: null }],
  requestedRanges: [], blocks: [], ...over,
}) as ClubOrderView;
const counts = (seats: number) => [{ activityId: 'a1', name: 'Základní', seats, minutesPerSeat: 30, parallelCapacity: 1 }];

describe('editSessionFor', () => {
  it('new counts are something to save even when no term moves', () => {
    expect(editSessionFor(order(), [], '2026-12-01').editOrder).toMatchObject({ mode: 'edit', dirty: false });
    expect(editSessionFor(order(), [], '2026-12-01', counts(20)).editOrder?.dirty).toBe(false);
    expect(editSessionFor(order(), [], '2026-12-01', counts(15)).editOrder).toMatchObject({ mode: 'edit', dirty: true });
  });

  it('a request is planned, and its plan confirmed: the days the club would like are only the hint', () => {
    const request = order({ status: 'Requested', requestedRanges: [{ fromDate: '2026-12-07', toDate: '2026-12-09', dailyFrom: null, dailyTo: null }] });
    const { editOrder } = editSessionFor(request, [], '2026-12-01');
    expect(editOrder).toMatchObject({ mode: 'process', dirty: false, blocks: [], firstDate: '2026-12-07' });
    expect(editOrder?.requested).toHaveLength(1);
  });
});
