/*
 * PLATNOST PROHLÍDEK - Klienti (route: /platnost/klienti)
 *
 * Everyone the reminders are for: filter by what happened to them, search by name, e-mail or phone (the server searches),
 * open one to see the history and to mark "objednán" / "absolvoval" / "odhlásit" by hand.
 */
import { useEffect, useState } from 'react';
import { Box, Button, InputAdornment, TextField, Typography } from '@mui/material';
import { Search } from '@mui/icons-material';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useMediaQuery } from '@mui/material';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { CLIENT_STATUSES_V2, validityV2Api } from '../../api/validityV2';
import type { ClientFilterV2 as ClientFilter, ClientRowV2 as ClientRow } from '../../api/validityV2';
import { usePermission } from '../../auth/usePermission';
import { FilterChips, StatusChip } from '../../components/ui';
import type { DataColumn } from '../../components/ui/ResponsiveDataList';
import ResponsiveDataList from '../../components/ui/ResponsiveDataList';
import { FIT_FILL_SX } from '../../components/ui/fit';
import { useDevice } from '../../layout/useDevice';
import { MUTED_SX, PageFrame, Shelf, TARGET_SX } from '../../ui/shelf';
import { ClientDetailPanel, shownStatus } from './ClientDetailPanel';
import { NotDeployed } from './NotDeployed';
import { czDate, FILTER_LABEL, isNotDeployed, offsetShort, statusLabel, STATUS_TONE } from './validityModel';
import { ValidityTabs } from './ValidityTabs';

const PAGE_SIZE = 50;
const DETAIL_WIDTH = 'clamp(400px, 34%, 560px)';

const asFilter = (value: string | null): ClientFilter =>
  (CLIENT_STATUSES_V2 as readonly string[]).includes(value ?? '') ? (value as ClientFilter) : 'all';

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

export default function ValidityClientsPage() {
  const device = useDevice();
  const phone = device === 'phone';
  const wide = useMediaQuery('(min-width: 1024px)');
  const canImport = usePermission('communication.manage');
  const [params, setParams] = useSearchParams();
  const status = asFilter(params.get('status'));
  const [text, setText] = useState('');
  const q = useDebounced(text.trim(), 300);
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const docked = !phone && wide;

  const setStatus = (next: ClientFilter) => {
    setPage(1);
    setParams(next === 'all' ? {} : { status: next }, { replace: true });
  };
  useEffect(() => { setPage(1); }, [q]);

  const overview = useQuery({ queryKey: ['validity', 'overview'], queryFn: validityV2Api.overview, retry: false });
  const list = useQuery({
    queryKey: ['validity', 'clients', status, q, page],
    queryFn: () => validityV2Api.clients({ status, q, page, pageSize: PAGE_SIZE }),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const notDeployed = (list.isError && isNotDeployed(list.error)) || (overview.isError && isNotDeployed(overview.error));
  const rows = list.data?.items ?? [];
  const total = list.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const o = overview.data;
  const count = (key: ClientFilter): number | undefined => (o === undefined ? undefined : key === 'all' ? o.total : o[key]);
  const filtered = status !== 'all' || q !== '';

  const options = (['all', ...CLIENT_STATUSES_V2] as ClientFilter[]).map((key) => ({ key, label: FILTER_LABEL[key], count: count(key) }));

  const emailAndName = (c: ClientRow) => (
    <Box sx={{ minWidth: 0 }}>
      <Typography sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{c.fullName}</Typography>
      <Typography sx={{ ...MUTED_SX, fontSize: 13, overflowWrap: 'anywhere' }}>{c.email ?? 'Bez e-mailu'}</Typography>
    </Box>
  );
  const chip = (c: ClientRow) => {
    const s = shownStatus(c);
    return <StatusChip tone={STATUS_TONE[s] ?? 'grey'}>{statusLabel(s)}</StatusChip>;
  };
  const next = (c: ClientRow) => (c.nextStep !== null ? `${czDate(c.nextStep.date)} · ${offsetShort(c.nextStep.offsetDays)}` : '—');

  const columns: DataColumn<ClientRow>[] = [
    { key: 'name', header: 'Klient', cell: emailAndName, tablet: true },
    ...(docked && openId !== null ? [] : [{ key: 'last', header: 'Poslední prohlídka', cell: (c: ClientRow) => czDate(c.lastExamDate) }]),
    { key: 'due', header: 'Platí do', cell: (c) => czDate(c.dueDate), tablet: true },
    { key: 'status', header: 'Stav', cell: chip, tablet: true },
    { key: 'next', header: 'Další e-mail', cell: next },
  ];

  const pager = total > PAGE_SIZE ? (
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, p: 1.5 }}>
      <Button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} sx={TARGET_SX}>Předchozí</Button>
      <Typography sx={{ ...MUTED_SX, fontSize: 14 }} aria-live="polite">{`${(page - 1) * PAGE_SIZE + 1}–${Math.min(total, page * PAGE_SIZE)} z ${total}`}</Typography>
      <Button disabled={page >= pages} onClick={() => setPage((p) => p + 1)} sx={TARGET_SX}>Další</Button>
    </Box>
  ) : undefined;

  const nothing = (
    <Box data-testid="clients-empty" sx={{ display: 'grid', gap: 1.5, justifyItems: 'center', textAlign: 'center', py: 4 }}>
      <Typography sx={{ fontWeight: 600 }}>
        {filtered ? 'Tomuto hledání nikdo neodpovídá.' : 'Zatím tu nikdo není.'}
      </Typography>
      {filtered ? (
        <Button variant="outlined" onClick={() => { setText(''); setStatus('all'); }} sx={TARGET_SX}>Zrušit filtr</Button>
      ) : canImport ? (
        <Button variant="outlined" component={RouterLink} to="/platnost/import" sx={TARGET_SX}>Nahrát export z Medistaru</Button>
      ) : null}
    </Box>
  );

  const controls = (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 3, rowGap: 1.5, mb: 1.5, flexShrink: 0 }}>
      <Box sx={phone ? { width: '100%', overflowX: 'auto', mx: -2, px: 2, pb: 0.5, '& [role="group"]': { flexWrap: 'nowrap' }, '& button': { flexShrink: 0, minHeight: 44 } } : device === 'tablet' ? { '& button': { minHeight: 44 } } : undefined}>
        <FilterChips ariaLabel="Stav klienta" options={options} value={status} onChange={setStatus} />
      </Box>
      <TextField
        size="small"
        type="search"
        label="Hledat jméno, e-mail, telefon"
        value={text}
        onChange={(e) => setText(e.target.value)}
        sx={{ width: { xs: '100%', md: 300 }, '& .MuiInputBase-root': { minHeight: { xs: 44, lg: 40 } } }}
        slotProps={{ input: { startAdornment: <InputAdornment position="start"><Search fontSize="small" /></InputAdornment> } }}
      />
    </Box>
  );

  return (
    <PageFrame fit title="Klienti" purpose="Kdo dostává připomínky a co se s ním děje">
      <ValidityTabs />
      {notDeployed ? <NotDeployed /> : (
        <Shelf
          id="validity-clients"
          title="Seznam"
          count={list.isError || list.isPending ? undefined : total}
          layout="free"
          grow
          loading={list.isPending}
          error={list.isError ? 'Klienty se nepodařilo načíst.' : false}
          onRetry={() => void list.refetch()}
        >
          {controls}
          <Box
            data-testid="validity-clients"
            data-docked={docked && openId !== null ? 'true' : 'false'}
            sx={{ display: 'flex', minWidth: 0, ...(phone ? { flexDirection: 'column' } : { ...FIT_FILL_SX, flexDirection: docked ? 'row' : 'column', gap: 2 }) }}
          >
            <Box sx={{ minWidth: 0, ...(phone ? {} : { ...FIT_FILL_SX, display: 'flex', flexDirection: 'column' }) }}>
              <ResponsiveDataList
                fill={!phone}
                ariaLabel="Klienti"
                rows={rows}
                rowKey={(c) => c.id}
                columns={columns}
                empty={nothing}
                onRowClick={(c) => setOpenId(c.id)}
                footer={pager}
                renderCard={(c) => (
                  <Box sx={{ display: 'grid', gap: 0.5 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, alignItems: 'flex-start' }}>
                      {emailAndName(c)}
                      {chip(c)}
                    </Box>
                    <Typography sx={{ ...MUTED_SX, fontSize: 13 }}>{`Platí do ${czDate(c.dueDate)} · další e-mail ${next(c)}`}</Typography>
                  </Box>
                )}
              />
            </Box>
            {docked && openId !== null ? (
              <Box sx={{ flex: `0 0 ${DETAIL_WIDTH}`, minWidth: 0, minHeight: 0 }}>
                <ClientDetailPanel key={openId} docked clientId={openId} onClose={() => setOpenId(null)} />
              </Box>
            ) : null}
          </Box>
        </Shelf>
      )}
      {!docked && openId !== null ? <ClientDetailPanel clientId={openId} docked={false} onClose={() => setOpenId(null)} /> : null}
    </PageFrame>
  );
}
