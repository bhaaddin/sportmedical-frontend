/*
 * PLATNOST PROHLÍDEK - Přehled (route: /platnost)
 *
 * Where the reminders stand at a glance: the clients by what happened to them, whether the automatic sending runs at all,
 * what the next 30 days will send and when the list was last refreshed from the clinic's export.
 */
import { Alert, Box, Button, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { Upload } from '@mui/icons-material';
import { useQuery } from '@tanstack/react-query';
import { validityApi } from '../../api/validity';
import { validityV2Api } from '../../api/validityV2';
import type { ValidityOverviewV2 } from '../../api/validityV2';
import type { ValidityPlan } from '../../api/validity';
import { usePermission } from '../../auth/usePermission';
import { MetricCard, MUTED_SX, PageFrame, Shelf, TARGET_SX } from '../../ui/shelf';
import { NotDeployed } from './NotDeployed';
import { czDate, czDateTime, isNotDeployed, offsetText } from './validityModel';
import { ValidityTabs } from './ValidityTabs';

export const SETTINGS_PATH = '/nastaveni/platnost-prohlidek';

function PlanList({ plan }: { plan: ValidityPlan }) {
  const days = plan.days.filter((d) => d.count > 0);
  const peak = Math.max(1, ...days.map((d) => d.count));
  return (
    <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) minmax(0, 1.4fr)' }, alignItems: 'start' }}>
      <Box component="ul" aria-label="Podle kroku" sx={{ m: 0, p: 0, listStyle: 'none', display: 'grid', gap: 1 }}>
        {[...plan.byStep].sort((a, b) => a.offsetDays - b.offsetDays).map((step) => (
          <Box component="li" key={step.offsetDays} sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, minHeight: 32, alignItems: 'center' }}>
            <Typography>{offsetText(step.offsetDays)}</Typography>
            <Typography sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{step.count}</Typography>
          </Box>
        ))}
      </Box>
      <Box component="ul" aria-label="Podle dne" sx={{ m: 0, p: 0, listStyle: 'none', display: 'grid', gap: 0.75 }}>
        {days.map((day) => (
          <Box component="li" key={day.date} sx={{ display: 'grid', gridTemplateColumns: '96px minmax(0, 1fr) 36px', gap: 1.5, alignItems: 'center' }}>
            <Typography sx={{ ...MUTED_SX, fontSize: 13.5, fontVariantNumeric: 'tabular-nums' }}>{czDate(day.date)}</Typography>
            <Box aria-hidden sx={{ height: 8, borderRadius: 4, bgcolor: 'action.hover', overflow: 'hidden' }}>
              <Box sx={{ height: '100%', width: `${Math.max(4, (day.count / peak) * 100)}%`, bgcolor: 'primary.main', borderRadius: 4 }} />
            </Box>
            <Typography sx={{ fontWeight: 700, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{day.count}</Typography>
          </Box>
        ))}
      </Box>
    </Box>
  );
}

function SendingBanner({ overview, canSettings }: { overview: ValidityOverviewV2; canSettings: boolean }) {
  if (overview.enabled) return null;
  return (
    <Alert
      severity="warning"
      data-testid="sending-off"
      action={canSettings ? (
        <Button component={RouterLink} to={SETTINGS_PATH} color="inherit" size="small" sx={{ ...TARGET_SX, whiteSpace: 'nowrap' }}>Otevřít nastavení</Button>
      ) : undefined}
    >
      <Typography sx={{ fontWeight: 700 }}>Automatické odesílání je vypnuté</Typography>
      <Typography variant="body2">Nikomu se teď nic neposílá. Zapnete ho v nastavení, až budou texty připravené.</Typography>
    </Alert>
  );
}

export default function ValidityOverviewPage() {
  const canImport = usePermission('communication.manage');
  const overviewQuery = useQuery({ queryKey: ['validity', 'overview'], queryFn: validityV2Api.overview, retry: false });
  const planQuery = useQuery({ queryKey: ['validity', 'plan', 30], queryFn: () => validityApi.plan(30), retry: false, enabled: overviewQuery.isSuccess });
  const overview = overviewQuery.data;
  const plan = planQuery.data;
  const notDeployed = overviewQuery.isError && isNotDeployed(overviewQuery.error);
  const planned = plan?.byStep.reduce((sum, s) => sum + s.count, 0) ?? 0;

  return (
    <PageFrame
      title="Platnost prohlídek"
      purpose="Komu a kdy přijde e-mail, že se blíží konec platnosti prohlídky"
      primaryAction={canImport ? { label: 'Nahrát export', icon: <Upload />, to: '/platnost/import' } : undefined}
    >
      <ValidityTabs />
      {notDeployed ? <NotDeployed /> : (
        <>
          {overview !== undefined ? <SendingBanner overview={overview} canSettings={canImport} /> : null}

          <Shelf
            id="validity-state"
            title="Klienti"
            hint="Podle toho, co se s nimi děje"
            count={overview?.total}
            layout="row"
            minCardWidth={170}
            cardHeight={104}
            skeletons={8}
            stagger={false}
            loading={overviewQuery.isPending}
            error={overviewQuery.isError ? 'Přehled se nepodařilo načíst.' : false}
            onRetry={() => void overviewQuery.refetch()}
            empty={overview !== undefined && overview.total === 0}
            emptyState={{ text: 'Zatím tu nikdo není. Nahrajte export z Medistaru a připomínky se naplánují samy.', action: canImport ? { label: 'Nahrát export', to: '/platnost/import' } : undefined }}
          >
            {overview !== undefined ? (
              <>
                <MetricCard label="Čeká" value={overview.waiting} hint="Zatím nic neodesláno" to="/platnost/klienti?status=waiting" />
                <MetricCard label="Odesláno bez reakce" value={overview.sent} tone={overview.sent > 0 ? 'primary' : 'grey'} to="/platnost/klienti?status=sent" />
                <MetricCard label="Objednaní" value={overview.booked} tone="green" to="/platnost/klienti?status=booked" />
                <MetricCard label="Objednaní jinde" value={overview.bookedElsewhere} tone="green" to="/platnost/klienti?status=bookedElsewhere" />
                <MetricCard label="Absolvovali" value={overview.examined} tone="green" to="/platnost/klienti?status=examined" />
                <MetricCard label="Odhlášení" value={overview.unsubscribed} to="/platnost/klienti?status=unsubscribed" />
                <MetricCard label="Bez e-mailu" value={overview.noEmail} tone={overview.noEmail > 0 ? 'red' : 'grey'} hint="Nemáme kam psát" to="/platnost/klienti?status=noEmail" />
                <MetricCard label="K odeslání do 30 dní" value={overview.dueNext30Days} hint={`Za 30 dní odesláno: ${overview.sentLast30Days}`} />
              </>
            ) : null}
          </Shelf>

          <Shelf
            id="validity-plan"
            title="Plán na 30 dní"
            hint="Kdo by dostal e-mail. Nic se tím neodesílá."
            count={plan === undefined ? undefined : planned}
            layout="board"
            loading={planQuery.isPending && overviewQuery.isSuccess}
            error={planQuery.isError ? 'Plán se nepodařilo načíst.' : false}
            onRetry={() => void planQuery.refetch()}
            empty={plan !== undefined && planned === 0}
            emptyState={{ text: 'V příštích 30 dnech nikdo nedosáhne žádného kroku připomínek.' }}
          >
            {plan !== undefined ? <Box sx={{ p: 2 }}><PlanList plan={plan} /></Box> : null}
          </Shelf>

          <Shelf
            id="validity-import"
            title="Poslední import"
            layout="board"
            loading={overviewQuery.isPending}
            error={false}
            stagger={false}
          >
            {overview !== undefined ? (
              <Box sx={{ p: 2, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap' }}>
                <Typography>
                  {overview.lastImportAtUtc !== null ? czDateTime(overview.lastImportAtUtc) : 'Zatím nic nenahráno.'}
                </Typography>
                <Button component={RouterLink} to="/platnost/import" variant="outlined" sx={TARGET_SX}>Import a jeho historie</Button>
              </Box>
            ) : null}
          </Shelf>
        </>
      )}
    </PageFrame>
  );
}
