/*
 * The detail of one club order: summary, requested terms against the confirmed windows, činnosti with
 * registered/seats and price per line, the price quote, payment, the club person - and the
 * actions that the status allows. Right drawer on a tablet, full screen on a phone; `docked` (the orders page from
 * 1024 px) draws the same head, body and actions as a panel beside the list that fills the height it is given and
 * scrolls its body itself, so the page stays one screen.
 *
 * The order's history is NOT in this panel: the "Historie" button in the head opens it on a page of its own
 * (`/clubs/objednavky/:orderId/historie`, pages/clubs/orders/ClubOrderHistoryPage.tsx).
 *
 * It owns the dialogs it opens (process / edit through ClubOrderDialog, confirm cancel), so the orders page
 * and the club overview open it the same way.
 */
import { useState } from 'react';
import { invalidateClubWorld } from '../clubWorld';
import {
  Alert, Box, Button, Drawer,
  IconButton, LinearProgress, Link, Skeleton, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography,
} from '@mui/material';
import { Close, History } from '@mui/icons-material';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { fetchBlockableActivities } from '../../../api/clubBlocks';
import type { ClubBlockView } from '../../../api/clubBlocks';
import { clubOrdersApi, ORDER_STATUS_LABEL, PAYMENT_METHOD_LABEL } from '../../../api/clubOrders';
import type { ClubOrderView } from '../../../api/clubOrders';
import { useIsPhone } from '../../../layout/useDevice';
import { clubCalendarPath } from '../../shell/plannerRoutes';
import { formatCzk } from '../../../pages/clubs/clubOrders';
import { SectionLabel, SoftCard, StatusChip } from '../../ui';
import { todayInPrague } from '../blockLogic';
import { ClubOrderDialog } from '../order/ClubOrderDialog';
import { editSessionFor } from '../order/editSession';
import type { CoverageActivity } from '../order/coverage';
import { CancelOrderDialog } from './CancelOrderDialog';
import { ChangePlayersDialog } from './ChangePlayersDialog';
import { WindowPills } from './WindowPills';
import { UncoveredNotice } from './UncoveredNotice';
import { RemoveWindowDialog } from './RemoveWindowDialog';
import { orderWindows, termsWord } from './orderWindows';
import { ClubLinksBlock } from './ClubLinksBlock';
import { WriteToClubDialog } from './WriteToClubDialog';
import { ClubInvoiceDialog } from './ClubInvoiceDialog';
import { getOneOrderSettings } from '../../../api/clubOneOrder';
import { isOneOrder, ONE_ORDER_SETTINGS_KEY, OneOrderBlock, useCombinedOrder } from './OneOrderBlock';
import { OneOrderInvoiceDialog } from './OneOrderInvoiceDialog';
import { hasGroup, OrderGroupBlock } from './OrderGroupBlock';
import { orderCode } from '../order/orderFormat';
import { nextStepOf, rangeText, registeredLine, seatPercent, STATUS_TONE } from './orderLogic';
import { usePermission } from '../../../auth/usePermission';
import { RelatedCard } from '../../../ui/shelf/RelatedShelf';
import { Shelf } from '../../../ui/shelf/Shelf';
import { clubOrderRelatedGroups } from '../../../ui/shelf/related';
import { lineValueCzk, priceText } from './orderMoney';
import { formatPlayersTotal } from '../panel/seats';

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <SoftCard sx={{ p: 2 }}>
      <SectionLabel>{title}</SectionLabel>
      {children}
    </SoftCard>
  );
}

export function ClubOrderDetailPanel({ orderId: initialId, initialOrder, onClose, onChanged, docked = false }: {
  orderId: string;
  /** The row the list already holds: shown at once while the full order loads. */
  initialOrder?: ClubOrderView;
  onClose: () => void;
  onChanged?: () => void;
  /** A panel beside the list instead of a drawer over it; the parent gives it a height (a flex item of a fitted page). */
  docked?: boolean;
}) {
  const phone = useIsPhone();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const mayBill = usePermission('billing.manage');
  const [dialog, setDialog] = useState<'process' | 'edit' | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [writeOpen, setWriteOpen] = useState(false);
  const [playersOpen, setPlayersOpen] = useState<'add' | 'remove' | null>(null);
  const [removing, setRemoving] = useState<ClubBlockView | null>(null);
  /* Etapa 5: a row of the group opens that order in the same drawer. */
  const [orderId, setOrderId] = useState(initialId);
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [oneInvoiceOpen, setOneInvoiceOpen] = useState(false);
  const activitiesQuery = useQuery({ queryKey: ['club-block-activities'], queryFn: fetchBlockableActivities, staleTime: 5 * 60 * 1000 });

  const query = useQuery({
    queryKey: ['club-order', orderId],
    queryFn: () => clubOrdersApi.get(orderId),
    placeholderData: orderId === initialId ? initialOrder : undefined,
  });
  const order = query.data;
  const rootId = order?.parentOrderId ?? null;
  const rootQuery = useQuery({
    queryKey: ['club-order', rootId],
    queryFn: () => clubOrdersApi.get(rootId ?? ''),
    enabled: rootId !== null,
  });
  /* Which orders of the group an invoice covers, and which still wait for one (the same read the invoice dialog opens on). */
  const invoiceBillable = order !== undefined && order.paymentMethod !== 'PerPerson'
    && (order.status === 'Requested' || order.status === 'Confirmed' || order.status === 'Completed');
  const invoiceDraftQuery = useQuery({
    queryKey: ['club-order-invoice-draft', orderId],
    queryFn: () => clubOrdersApi.invoiceDraft(orderId),
    enabled: invoiceBillable,
    retry: false,
  });
  const invoiceDraft = invoiceDraftQuery.data;

  /* One order per club: the combined view, only when the server has the settings route (404 = the feature is hidden). */
  const oneSettings = useQuery({ queryKey: ONE_ORDER_SETTINGS_KEY, queryFn: getOneOrderSettings, retry: false, staleTime: 60_000 });
  const combinedQuery = useCombinedOrder(orderId, oneSettings.data != null && order !== undefined && order.status !== 'Invited');
  const combined = isOneOrder(combinedQuery.data) ? combinedQuery.data : null;

  const refresh = () => {
    void invalidateClubWorld(queryClient);
    void queryClient.invalidateQueries({ queryKey: ['club-order-combined'] });
    onChanged?.();
  };

  /* "Upravit termíny": the club's calendar in pick mode, prefilled with every window of this order (and, from "Přidat hráče / rozšířit", the new numbers). */
  const editTerms = (o: ClubOrderView, activities?: CoverageActivity[]) => {
    setPlayersOpen(null);
    navigate(clubCalendarPath(o.clubId), { state: { pickOrder: { start: editSessionFor(o, activitiesQuery.data ?? [], todayInPrague(), activities) } } });
  };

  const body = () => {
    if (order === undefined) {
      return query.isError ? (
        <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => void query.refetch()}>Zkusit znovu</Button>}>
          Objednávku se nepodařilo načíst.
        </Alert>
      ) : (
        <Stack spacing={1.5}>{[0, 1, 2].map((i) => <Skeleton key={i} variant="rounded" height={90} />)}</Stack>
      );
    }
    const windows = orderWindows(order);
    const today = todayInPrague();
    /* Etapa 12: unit price × seats per činnost, "bez ceny" when the server has no price; the rows' sum under them. */
    const lineValues = order.activitySeats.map((a) => lineValueCzk(a.seats, a.unitPriceCzk));
    const nextStep = nextStepOf(order);
    const related = clubOrderRelatedGroups({
      order,
      invoiceNumber: invoiceDraft?.alreadyInvoiced.find((x) => x.orderId === order.id)?.invoiceNumber ?? null,
      mayBill,
    });
    const linesTotal = lineValues.some((v) => v === null) ? null : lineValues.reduce<number>((sum, v) => sum + (v ?? 0), 0);
    return (
      <Stack spacing={2} data-testid="order-detail" data-status={order.status}>
        {order.status === 'Cancelled' ? (
          <Alert severity="info" data-testid="order-readonly">Zrušená objednávka — jen ke čtení. Co se s ní dělo, najdete v Historii.</Alert>
        ) : null}
        {/* R10: what the desk does next with this order, in one sentence (nothing when nothing waits on the desk). */}
        {nextStep !== null ? (
          <Alert severity="info" icon={false} data-testid="order-next-step" sx={{ fontWeight: 600 }}>{`Co dál: ${nextStep}`}</Alert>
        ) : null}
        {combined !== null ? (
          <OneOrderBlock
            combined={combined}
            currentId={order.id}
            mayBill={mayBill}
            perPerson={order.paymentMethod === 'PerPerson'}
            onOpen={setOrderId}
            onAddDay={() => navigate(clubCalendarPath(order.clubId), { state: { pickOrder: { clubId: order.clubId } } })}
            onInvoice={() => setOneInvoiceOpen(true)}
            onChanged={refresh}
          />
        ) : null}
        <Block title={combined !== null ? 'Tento den' : 'Souhrn'}>
          <Stack direction="row" sx={{ gap: 3, flexWrap: 'wrap', mb: 1.5 }}>
            <Box><Typography sx={{ fontSize: 22, fontWeight: 700 }}>{order.totalSeats}</Typography><Typography variant="caption" color="text.secondary">míst</Typography></Box>
            <Box><Typography sx={{ fontSize: 22, fontWeight: 700 }}>{order.registered}</Typography><Typography variant="caption" color="text.secondary">zapsáno</Typography></Box>
            <Box><Typography sx={{ fontSize: 22, fontWeight: 700 }}>{Math.max(0, order.totalSeats - order.registered)}</Typography><Typography variant="caption" color="text.secondary">chybí</Typography></Box>
          </Stack>
          <LinearProgress variant="determinate" value={seatPercent(order.registered, order.totalSeats)} aria-label="Obsazenost míst" />
          <Typography variant="body2" data-testid="order-seats-breakdown" sx={{ fontWeight: 600, mt: 1 }}>
            {registeredLine(order)}{order.activitySeats.length > 0 ? ` (${formatPlayersTotal(order.activitySeats)})` : ''}
          </Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary', mt: 1 }}>
            {order.serviceName !== '' ? order.serviceName : 'Služba zatím nevybrána'}
            {order.createdBy === 'Club' ? ' · vyplnil klub' : ' · založil personál'}
          </Typography>
          {order.note !== '' ? <Typography variant="body2" sx={{ mt: 1 }}>{order.note}</Typography> : null}
          {order.status === 'Requested' || order.status === 'Confirmed' ? (
            <Stack direction={phone ? 'column' : 'row'} data-testid="order-edit-buttons" sx={{ gap: 1, mt: 2, flexWrap: 'wrap' }}>
              <Button variant="contained" onClick={() => setPlayersOpen('add')} data-testid="change-players" sx={{ minHeight: 48, flex: '1 1 150px' }}>Přidat hráče / rozšířit</Button>
              <Button variant="outlined" onClick={() => setPlayersOpen('remove')} data-testid="remove-players" sx={{ minHeight: 48, flex: '1 1 150px' }}>Odebrat hráče</Button>
              {order.status === 'Confirmed' ? (
                <Button variant="contained" color="secondary" onClick={() => editTerms(order)} disabled={activitiesQuery.isLoading} data-testid="edit-terms" sx={{ minHeight: 48, flex: '1 1 150px' }}>Upravit termíny</Button>
              ) : null}
            </Stack>
          ) : null}
        </Block>

        {/* S-4: what the order is connected to - its club, its invoice, its players - as chips with a peek. */}
        <Shelf id="order-related" title="Související" layout="grid" minCardWidth={150} stagger={false}>
          {related.map((g) => <RelatedCard key={g.id} group={g} />)}
        </Shelf>

        {hasGroup(order) && combined === null ? (
          <OrderGroupBlock order={order} root={rootQuery.data} onOpen={setOrderId} />
        ) : null}

        {order.invoiceId !== null || invoiceDraft !== undefined ? (
          <Block title="Faktura">
            <Stack spacing={0.75} data-testid="order-invoices">
              {order.invoiceId !== null ? (
                <Stack direction="row" data-testid="order-invoice" sx={{ alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                  <Typography variant="body2">Tato objednávka je na faktuře:</Typography>
                  <Typography variant="body2" sx={{ fontWeight: 700 }} data-testid="order-invoice-number">
                    {invoiceDraft?.alreadyInvoiced.find((x) => x.orderId === order.id)?.invoiceNumber || 'vystavena'}
                  </Typography>
                  <Button size="small" onClick={() => navigate('/billing', { state: { invoiceId: order.invoiceId } })} sx={{ minHeight: 36 }}>Otevřít</Button>
                </Stack>
              ) : (
                <Typography variant="body2" color="text.secondary" data-testid="order-invoice-pending">Tato objednávka zatím není vyfakturovaná.</Typography>
              )}
              {invoiceDraft !== undefined && hasGroup(order) ? (
                <>
                  {invoiceDraft.alreadyInvoiced.map((x) => (
                    <Typography key={x.orderId} variant="body2" color="text.secondary" data-testid="group-invoice-row">
                      {orderCode(x.orderId)} · faktura {x.invoiceNumber !== '' ? x.invoiceNumber : 'vystavena'}
                    </Typography>
                  ))}
                  {[...new Set(invoiceDraft.lines.map((l) => l.orderId))].map((id) => (
                    <Typography key={id} variant="body2" color="warning.main" data-testid="group-invoice-pending">
                      {orderCode(id)} · čeká na {invoiceDraft.supplementary ? 'dodatečnou ' : ''}fakturu
                    </Typography>
                  ))}
                </>
              ) : null}
            </Stack>
          </Block>
        ) : null}

        <Block title="Termíny objednávky">
          {windows.length > 0 ? (
            <>
              <WindowPills
                order={order}
                today={today}
                testId="confirmed-windows"
                {...(order.status === 'Confirmed'
                  ? { onRemove: setRemoving, removeBlockedReason: windows.length <= 1 ? 'Poslední termín nelze odebrat — zrušte celou objednávku.' : null }
                  : {})}
              />
              {order.status === 'Confirmed' ? (
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>
                  {`${windows.length} ${termsWord(windows.length)} v kalendáři. Křížek odebere jen ten termín; objednávka zůstane jedna.`}
                </Typography>
              ) : null}
            </>
          ) : order.requestedRanges.length === 0 ? (
            <Typography variant="body2" color="text.secondary">{order.status === 'Confirmed' ? 'Objednávka nemá žádný termín.' : 'Termíny ještě nejsou naplánované.'}</Typography>
          ) : (
            <>
              <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>{order.createdBy === 'Club' ? 'Klub by uvítal (jen informace, nic neblokuje)' : 'Požadované termíny'}</Typography>
              <Stack component="ul" sx={{ m: 0, pl: 2.5 }} data-testid="requested-ranges">
                {order.requestedRanges.map((r, i) => <li key={i}><Typography variant="body2">{rangeText(r, order)}</Typography></li>)}
              </Stack>
            </>
          )}
          <UncoveredNotice order={order} />
          {order.agreementAwaited === true || order.termsAgreedAtUtc ? (
            <Typography variant="body2" sx={{ mt: 1, fontWeight: 600, color: order.termsAgreedAtUtc ? 'success.main' : 'warning.main' }} data-testid="order-agreement">
              {order.termsAgreedAtUtc ? `Klub termíny odsouhlasil ${new Date(order.termsAgreedAtUtc).toLocaleDateString('cs-CZ', { timeZone: 'Europe/Prague' })}.` : 'Čeká se, až klub termíny odsouhlasí.'}
            </Typography>
          ) : null}
        </Block>

        <Block title="Činnosti">
          {order.activitySeats.length === 0 ? (
            <Typography variant="body2" color="text.secondary">Zatím bez činností.</Typography>
          ) : (
            <Box sx={{ overflowX: 'auto' }}>
              <Table size="small" aria-label="Činnosti objednávky">
                <TableHead>
                  <TableRow>
                    <TableCell>Činnost</TableCell>
                    <TableCell align="right">Míst</TableCell>
                    <TableCell align="right">Zapsáno</TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>Cena / místo</TableCell>
                    <TableCell align="right">Cena</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {order.activitySeats.map((a, i) => (
                    <TableRow key={a.activityId} data-testid="order-activity-row">
                      <TableCell sx={{ fontWeight: 600 }}>{a.activityName}</TableCell>
                      <TableCell align="right">{a.seats}</TableCell>
                      <TableCell align="right">{a.registered}</TableCell>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }} data-testid="order-activity-unit">{priceText(a.unitPriceCzk)}</TableCell>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }} data-testid="order-activity-total">{priceText(lineValues[i])}</TableCell>
                    </TableRow>
                  ))}
                  <TableRow data-testid="order-activities-sum">
                    <TableCell sx={{ fontWeight: 700 }}>Celkem</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>{order.activitySeats.reduce((n, a) => n + a.seats, 0)}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>{order.activitySeats.reduce((n, a) => n + a.registered, 0)}</TableCell>
                    <TableCell />
                    <TableCell align="right" sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{priceText(linesTotal)}</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </Box>
          )}
        </Block>

        <Block title="Cena a platba">
          {order.priceQuote === null ? (
            <Typography variant="body2" color="text.secondary" data-testid="price-quote-none">Cena zatím nebyla vypočtena — bez ceny.</Typography>
          ) : (
            <Stack spacing={0.5} data-testid="price-quote">
              <Stack direction="row" sx={{ justifyContent: 'space-between' }}><Typography variant="body2">Ceníková cena</Typography><Typography variant="body2">{formatCzk(order.priceQuote.listTotalCzk)}</Typography></Stack>
              {order.priceQuote.discounts.map((d, i) => (
                <Stack key={i} direction="row" sx={{ justifyContent: 'space-between' }}>
                  <Typography variant="body2" color="text.secondary">{d.label}{d.percent > 0 ? ` (${d.percent} %)` : ''}</Typography>
                  <Typography variant="body2" color="text.secondary">−{formatCzk(Math.abs(d.amountCzk))}</Typography>
                </Stack>
              ))}
              <Stack direction="row" sx={{ justifyContent: 'space-between', pt: 0.5 }}>
                <Typography sx={{ fontWeight: 700 }}>Celkem</Typography>
                <Typography sx={{ fontWeight: 700 }}>{formatCzk(order.priceQuote.totalCzk)}</Typography>
              </Stack>
            </Stack>
          )}
          <Typography variant="body2" sx={{ mt: 1.5 }}>
            Platba: <strong>{order.paymentMethod === null ? 'zatím neurčena' : PAYMENT_METHOD_LABEL[order.paymentMethod]}</strong>
          </Typography>
        </Block>

        <Block title="Kontakt na klub">
          {order.contact === null ? (
            <Typography variant="body2" color="text.secondary">Klub zatím kontakt neuvedl.</Typography>
          ) : (
            <Stack spacing={0.25}>
              <Typography sx={{ fontWeight: 600 }}>{order.contact.name}</Typography>
              {order.contact.phone !== '' ? <Link href={`tel:${order.contact.phone.replace(/\s+/g, '')}`}>{order.contact.phone}</Link> : null}
              {order.contact.email !== '' ? <Link href={`mailto:${order.contact.email}`}>{order.contact.email}</Link> : null}
            </Stack>
          )}
        </Block>

        <Block title="Odkazy pro klub">
          <ClubLinksBlock order={order} />
        </Block>
      </Stack>
    );
  };

  const addAddendum = (o: ClubOrderView) =>
    navigate(clubCalendarPath(o.clubId), {
      state: { pickOrder: { clubId: o.clubId, parent: { orderId: o.groupId, clubId: o.clubId, clubName: o.clubName, paymentMethod: o.paymentMethod } } },
    });

  const actions = () => {
    if (order === undefined) return null;
    const btn = { sx: { minHeight: 44 } } as const;
    const takesAddendum = order.status === 'Requested' || order.status === 'Confirmed' || order.status === 'Completed';
    const perPerson = order.paymentMethod === 'PerPerson';
    const addendumButton = takesAddendum ? (
      <Button key="addendum" variant="contained" onClick={() => addAddendum(order)} data-testid="add-addendum" {...btn}>Přidat další službu / další hráče</Button>
    ) : null;
    const invoiceButton = takesAddendum && combined === null ? (
      <Box key="invoice" sx={{ display: 'contents' }}>
        <Button
          variant="outlined"
          disabled={perPerson}
          aria-describedby={perPerson ? 'invoice-per-person-hint' : undefined}
          onClick={() => setInvoiceOpen(true)}
          data-testid="club-invoice"
          {...btn}
        >
          {invoiceDraft !== undefined
            ? (invoiceDraft.lines.length === 0 ? 'Faktura klubu' : invoiceDraft.supplementary ? 'Vystavit dodatečnou fakturu' : 'Vystavit jednu fakturu klubu')
            : (order.invoiceId !== null ? 'Faktura klubu' : 'Vystavit jednu fakturu klubu')}
        </Button>
        {perPerson ? (
          <Typography id="invoice-per-person-hint" variant="caption" color="text.secondary" sx={{ alignSelf: 'center' }} data-testid="invoice-per-person-hint">
            Skupina platí po osobách — jedna faktura klubu se nevystavuje.
          </Typography>
        ) : null}
      </Box>
    ) : null;
    const writeButton = (
      <Button key="write" variant="outlined" onClick={() => setWriteOpen(true)} data-testid="write-to-club" {...btn}>Napsat klubu</Button>
    );
    switch (order.status) {
      case 'Invited':
        return (
          <Button variant="outlined" color="error" onClick={() => setCancelOpen(true)} {...btn}>Zrušit</Button>
        );
      case 'Requested':
        return (
          <>
            {addendumButton}
            <Button variant="outlined" onClick={() => setDialog('process')} {...btn}>{order.createdBy === 'Club' ? 'Naplánovat termíny' : 'Zpracovat'}</Button>
            {writeButton}
            <Button variant="outlined" onClick={() => setDialog('edit')} {...btn}>Upravit</Button>
            {invoiceButton}
            <Button variant="outlined" color="error" onClick={() => setCancelOpen(true)} {...btn}>Zrušit</Button>
          </>
        );
      case 'Confirmed':
        return (
          <>
            {addendumButton}
            <Button variant="outlined" onClick={() => setDialog('edit')} {...btn}>Upravit</Button>
            {writeButton}
            {invoiceButton}
            <Button variant="outlined" color="error" onClick={() => setCancelOpen(true)} {...btn}>Zrušit objednávku</Button>
          </>
        );
      case 'Completed':
        return (
          <>
            {addendumButton}
            {writeButton}
            {invoiceButton}
          </>
        );
      case 'Cancelled':
        /* R21: a cancelled order is read-only - no edit, no message, no invoice; its history is one button away. */
        return null;
      default:
        return null;
    }
  };

  const footer = actions();

  const head = (
    <Stack direction="row" sx={{ alignItems: 'center', gap: 1.5, px: 2.5, py: 1.75, borderBottom: '1px solid', borderColor: 'divider', flexShrink: 0 }}>
      {order?.clubColorHex ? <Box aria-hidden sx={{ width: 12, height: 12, borderRadius: '50%', bgcolor: order.clubColorHex }} /> : null}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography component="h2" sx={{ fontSize: 18, fontWeight: 700, overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
          {combined !== null ? `${combined.clubName || order?.clubName || 'Klub'} – objednávka ${combined.reference}` : (order?.clubName ?? 'Objednávka klubu')}
        </Typography>
        {order !== undefined ? <StatusChip tone={STATUS_TONE[order.status]} size="sm">{ORDER_STATUS_LABEL[order.status]}</StatusChip> : null}
      </Box>
      {order !== undefined ? (
        <Button
          variant="outlined"
          startIcon={<History />}
          onClick={() => navigate(`/clubs/objednavky/${order.id}/historie`)}
          data-testid="order-history-button"
          sx={{ minHeight: 44, whiteSpace: 'nowrap' }}
        >
          {order.history.length > 0 ? `Historie (${order.history.length})` : 'Historie'}
        </Button>
      ) : null}
      <IconButton aria-label="Zavřít detail" onClick={onClose} sx={{ width: 44, height: 44 }}><Close /></IconButton>
    </Stack>
  );
  const scrollBody = <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', p: 2.5 }}>{body()}</Box>;
  const foot = footer !== null ? (
    <Stack direction={phone ? 'column' : 'row'} sx={{ gap: 1, p: 2, borderTop: '1px solid', borderColor: 'divider', flexWrap: 'wrap', flexShrink: 0 }} data-testid="order-actions">
      {footer}
    </Stack>
  ) : null;

  return (
    <>
      {docked ? (
        <SoftCard
          component="aside"
          aria-label="Detail objednávky"
          data-testid="order-drawer"
          data-layout="docked"
          sx={{ p: 0, height: '100%', minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
        >
          {head}
          {scrollBody}
          {foot}
        </SoftCard>
      ) : (
        <Drawer
          anchor="right"
          open
          onClose={onClose}
          slotProps={{ paper: { sx: { width: phone ? '100%' : 560, maxWidth: '100%' }, 'data-testid': 'order-drawer', 'data-layout': phone ? 'phone' : 'side' } as object }}
        >
          {head}
          {scrollBody}
          {foot}
        </Drawer>
      )}

      {cancelOpen && order !== undefined ? (
        <CancelOrderDialog order={order} onClose={() => setCancelOpen(false)} onCancelled={() => { setCancelOpen(false); refresh(); }} />
      ) : null}

      {playersOpen !== null && order !== undefined ? (
        <ChangePlayersDialog
          order={order}
          intent={playersOpen}
          onClose={() => setPlayersOpen(null)}
          onSaved={() => { setPlayersOpen(null); refresh(); }}
          onEditTerms={order.status === 'Confirmed' ? (activities) => editTerms(order, activities) : undefined}
        />
      ) : null}

      {writeOpen && order !== undefined ? (
        <WriteToClubDialog order={order} onClose={() => setWriteOpen(false)} onSent={() => { setWriteOpen(false); refresh(); }} />
      ) : null}

      {removing !== null && order !== undefined ? (
        <RemoveWindowDialog order={order} block={removing} onClose={() => setRemoving(null)} onRemoved={() => { setRemoving(null); refresh(); }} />
      ) : null}

      {oneInvoiceOpen && combined !== null ? <OneOrderInvoiceDialog combined={combined} onClose={() => setOneInvoiceOpen(false)} onChanged={refresh} /> : null}
      {invoiceOpen ? <ClubInvoiceDialog orderId={orderId} onClose={() => setInvoiceOpen(false)} onChanged={onChanged} /> : null}

      {order !== undefined ? (
        <ClubOrderDialog
          open={dialog !== null}
          onClose={() => setDialog(null)}
          order={dialog === 'edit' ? order : undefined}
          processOrder={dialog === 'process' ? order : undefined}
          onEditTerms={(session) => {
            setDialog(null);
            navigate(order !== undefined ? clubCalendarPath(order.clubId) : '/planovani', { state: { pickOrder: { start: session } } });
          }}
          onSaved={() => { setDialog(null); refresh(); }}
        />
      ) : null}
    </>
  );
}

export default ClubOrderDetailPanel;
