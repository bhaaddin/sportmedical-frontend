/*
 * PLATNOST PROHLÍDEK - Import (route: /platnost/import)
 *
 * The clinic's Medistar export in, in two steps: first a trial run that only SHOWS what the file would do, then
 * "Potvrdit import". The file is read on the server; birth and insurance numbers are never stored or shown.
 */
import { useRef, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import type { DragEvent } from 'react';
import { Alert, Box, Button, Typography } from '@mui/material';
import { UploadFile } from '@mui/icons-material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { validityApi } from '../../api/validity';
import type { ImportHistoryItem, ImportResult } from '../../api/validity';
import { errorText } from '../../components/booking/errorText';
import ResponsiveDataList from '../../components/ui/ResponsiveDataList';
import { MUTED_SX, PageFrame, Shelf, TARGET_SX } from '../../ui/shelf';
import { NotDeployed } from './NotDeployed';
import { czDateTime, isNotDeployed, rowsWord } from './validityModel';
import { ValidityTabs } from './ValidityTabs';
import { useUnsavedGuard } from '../../hooks/useUnsavedGuard';

const MAX_BYTES = 10 * 1024 * 1024;
const SHOWN_ERRORS = 20;

export const columnsHelp = 'Používáme sloupce Jméno, Kontakt (e-mail) a Založení pacienta, volitelně Datum narození, Pohlaví, telefon, Domovská ordinace a Druh vyšetření. Rodné číslo ani číslo pojištěnce se neukládají.';

function Stat({ label, value, tone }: { label: string; value: number; tone?: 'red' }) {
  return (
    <Box sx={(t) => ({ border: '1px solid', borderColor: 'divider', borderRadius: 1.5, p: 1.5, bgcolor: t.palette.action.hover })}>
      <Typography sx={{ ...MUTED_SX, fontSize: 12, fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase' }}>{label}</Typography>
      <Typography sx={{ fontSize: 24, fontWeight: 750, fontVariantNumeric: 'tabular-nums', color: tone === 'red' && value > 0 ? 'error.main' : 'text.primary' }}>{value}</Typography>
    </Box>
  );
}

function ResultView({ result }: { result: ImportResult }) {
  return (
    <Box sx={{ display: 'grid', gap: 2 }}>
      <Typography sx={MUTED_SX}>{`V souboru ${rowsWord(result.rows)}.`}</Typography>
      <Box data-testid="import-result" sx={{ display: 'grid', gap: 1.25, gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(3, minmax(0, 1fr))', xl: 'repeat(6, minmax(0, 1fr))' } }}>
        <Stat label="Nových" value={result.created} />
        <Stat label="Změněných" value={result.updated} />
        <Stat label="Beze změny" value={result.unchanged} />
        <Stat label="Duplicit v souboru" value={result.duplicatesInFile} />
        <Stat label="Bez e-mailu" value={result.skippedNoEmail} />
        <Stat label="Odhlášených přeskočeno" value={result.skippedUnsubscribed} />
      </Box>
      {result.errors.length > 0 ? (
        <Alert severity="warning" data-testid="import-errors">
          <Typography sx={{ fontWeight: 700, mb: 0.5 }}>{`Řádky s chybou: ${result.errors.length}`}</Typography>
          <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
            {result.errors.slice(0, SHOWN_ERRORS).map((e) => <li key={`${e.row}-${e.reason}`}>{`Řádek ${e.row}: ${e.reason}`}</li>)}
          </Box>
          {result.errors.length > SHOWN_ERRORS ? <Typography variant="body2" sx={{ mt: 0.5 }}>{`… a dalších ${result.errors.length - SHOWN_ERRORS}`}</Typography> : null}
        </Alert>
      ) : null}
    </Box>
  );
}

export default function ValidityImportPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [trial, setTrial] = useState<ImportResult | null>(null);
  const [done, setDone] = useState<ImportResult | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [over, setOver] = useState(false);

  const history = useQuery({ queryKey: ['validity', 'imports'], queryFn: validityApi.imports, retry: false });
  const notDeployed = history.isError && isNotDeployed(history.error);

  const dry = useMutation({
    mutationFn: (f: File) => validityApi.importFile(f, true),
    onSuccess: setTrial,
  });
  const confirm = useMutation({
    mutationFn: (f: File) => validityApi.importFile(f, false),
    onSuccess: (result) => {
      setDone(result);
      setTrial(null);
      setFile(null);
      void queryClient.invalidateQueries({ queryKey: ['validity'] });
    },
  });

  // A checked file that was not confirmed yet is nothing saved: leaving would silently throw it away.
  useUnsavedGuard(trial !== null && !confirm.isPending);

  const choose = (picked: File | undefined) => {
    setProblem(null);
    setDone(null);
    setTrial(null);
    if (picked === undefined) return;
    if (!/\.xlsx$/i.test(picked.name)) { setProblem('Vyberte soubor Excelu (.xlsx).'); return; }
    if (picked.size > MAX_BYTES) { setProblem('Soubor je větší než 10 MB.'); return; }
    setFile(picked);
    dry.mutate(picked);
  };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setOver(false); choose(e.dataTransfer.files[0]); };
  const reset = () => { setFile(null); setTrial(null); setDone(null); setProblem(null); dry.reset(); confirm.reset(); };

  const failure = dry.error ?? confirm.error;
  const busy = dry.isPending || confirm.isPending;
  const changes = trial !== null ? trial.created + trial.updated : 0;

  return (
    <PageFrame title="Import" purpose="Nahrajte export z Medistaru. Nejdřív uvidíte, co by se stalo.">
      <ValidityTabs />
      {notDeployed ? <NotDeployed /> : (
        <>
          <Shelf id="validity-upload" title="Soubor" layout="board" stagger={false}>
            <Box sx={{ p: 2, display: 'grid', gap: 2 }}>
              <Box
                data-testid="drop-zone"
                onDragOver={(e) => { e.preventDefault(); setOver(true); }}
                onDragLeave={() => setOver(false)}
                onDrop={onDrop}
                sx={(th) => ({
                  border: '2px dashed', borderColor: over ? 'primary.main' : 'divider', borderRadius: 2, p: { xs: 2.5, md: 4 },
                  display: 'grid', justifyItems: 'center', gap: 1.25, textAlign: 'center', bgcolor: over ? th.palette.action.hover : 'transparent',
                })}
              >
                <UploadFile sx={{ fontSize: 40, color: 'text.secondary' }} aria-hidden />
                <Typography sx={{ fontWeight: 650 }}>{file !== null ? file.name : 'Přetáhněte sem soubor Excelu'}</Typography>
                <input
                  ref={inputRef}
                  data-testid="file-input"
                  type="file"
                  hidden
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ''; }}
                />
                <Button variant="contained" onClick={() => inputRef.current?.click()} disabled={busy} sx={TARGET_SX}>Vybrat soubor</Button>
              </Box>
              <Typography sx={{ ...MUTED_SX, fontSize: 13.5 }}>{columnsHelp}</Typography>
              {problem !== null ? <Alert severity="warning">{problem}</Alert> : null}
              {failure != null ? <Alert severity="error">{errorText(failure, t)}</Alert> : null}
              {dry.isPending ? <Typography sx={MUTED_SX} role="status">Kontroluji soubor…</Typography> : null}
            </Box>
          </Shelf>

          {trial !== null ? (
            <Shelf
              id="validity-trial"
              title="Co by se stalo"
              hint="Zatím se nic neuložilo – potvrďte import"
              layout="board"
              stagger={false}
            >
              <Box sx={{ p: 2, display: 'grid', gap: 2 }}>
                <Alert severity="warning" data-testid="import-not-saved">
                  Toto je jen kontrola souboru – klienti ještě <strong>nejsou uložení</strong>. Uloží se až po kliknutí na „Potvrdit import“.
                </Alert>
                <ResultView result={trial} />
                {changes === 0 ? <Typography sx={MUTED_SX}>V souboru není nic nového ani změněného.</Typography> : null}
                <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                  <Button
                    variant="contained"
                    size="large"
                    disabled={confirm.isPending || file === null}
                    onClick={() => file !== null && confirm.mutate(file)}
                    sx={{ ...TARGET_SX, minHeight: 52, px: 4, fontSize: 16 }}
                  >
                    {confirm.isPending ? 'Importuji…' : 'Potvrdit import'}
                  </Button>
                  <Button onClick={reset} disabled={confirm.isPending} sx={TARGET_SX}>Zrušit</Button>
                </Box>
              </Box>
            </Shelf>
          ) : null}

          {done !== null ? (
            <Shelf id="validity-done" title="Import hotový" layout="board" stagger={false}
              controls={<Button onClick={reset} sx={TARGET_SX}>Nahrát další soubor</Button>}>
              <Box sx={{ p: 2, display: 'grid', gap: 2 }}>
                <Alert severity="success" data-testid="import-saved">Klienti jsou uložení.</Alert>
                <ResultView result={done} />
                <Box><Button component={RouterLink} to="/platnost/klienti" variant="contained" sx={TARGET_SX}>Zobrazit klienty</Button></Box>
              </Box>
            </Shelf>
          ) : null}

          <Shelf
            id="validity-imports"
            title="Dřívější importy"
            layout="free"
            count={history.data?.length}
            loading={history.isPending}
            error={history.isError ? 'Historii se nepodařilo načíst.' : false}
            onRetry={() => void history.refetch()}
            empty={history.data !== undefined && history.data.length === 0}
            emptyState={{ text: 'Zatím jste nic nenahrávali.' }}
          >
            <ResponsiveDataList<ImportHistoryItem>
              ariaLabel="Dřívější importy"
              rows={history.data ?? []}
              rowKey={(i) => i.id}
              columns={[
                { key: 'at', header: 'Kdy', cell: (i) => czDateTime(i.atUtc), tablet: true },
                { key: 'by', header: 'Kdo', cell: (i) => i.actor ?? '—' },
                { key: 'rows', header: 'Řádků', cell: (i) => i.rows, align: 'right', tablet: true },
                { key: 'new', header: 'Nových', cell: (i) => i.created, align: 'right', tablet: true },
                { key: 'upd', header: 'Změněných', cell: (i) => i.updated, align: 'right' },
                { key: 'same', header: 'Beze změny', cell: (i) => i.unchanged, align: 'right' },
              ]}
              renderCard={(i) => (
                <Box>
                  <Typography sx={{ fontWeight: 600 }}>{czDateTime(i.atUtc)}</Typography>
                  <Typography sx={{ ...MUTED_SX, fontSize: 13 }}>{`${rowsWord(i.rows)} · ${i.created} nových · ${i.updated} změněných`}</Typography>
                </Box>
              )}
            />
          </Shelf>
        </>
      )}
    </PageFrame>
  );
}
