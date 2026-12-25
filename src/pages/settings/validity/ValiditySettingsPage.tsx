/* ══════════════════════════════════════════════════════════════
   PLATNOST PROHLÍDEK - nastavení  (route: /nastaveni/platnost-prohlidek)

   Everything about the reminder e-mails in one place and one save bar: whether they go out at all, when, how long an
   examination is valid, when the reminders go, the three e-mail texts (before / on the day / after) with their one look,
   and where "Objednat se" leads. A reminder only says WHEN; the text it sends is the one of its kind.
   Nothing here is a developer's text: the wording is written like in Word, with chips for the client's details.
   ══════════════════════════════════════════════════════════════ */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, FormControl, FormControlLabel, IconButton, MenuItem,
  Radio, RadioGroup, Snackbar, Stack, Switch, TextField, Typography,
} from '@mui/material';
import { Add, DeleteOutlined } from '@mui/icons-material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { validityApi } from '../../../api/validity';
import type { TemplateKind, ValiditySettings, ValidityStep, ValidityTemplate } from '../../../api/validity';
import { errorText } from '../../../components/booking/errorText';
import { MUTED_SX, TARGET_SX } from '../../../ui/shelf';
import { isNotDeployed, NOT_DEPLOYED_TEXT, NOT_DEPLOYED_TITLE, offsetText } from '../../validity/validityModel';
import { SettingsBoard } from '../SettingsBoard';
import { SettingsScreen } from '../SettingsFrame';
import { EmailDesigner, placeholdersOf } from './EmailDesigner';
import {
  amountOf, bookingChoice, directionOf, KIND_LABEL, kindOf, MAX_OFFSET, MAX_STEPS, MIN_STEPS, newStep, normalised, offsetFrom, sameJson, sortedSteps,
  timingOf, validate, withTemplateTexts,
} from './validityModel';
import type { Direction } from './validityModel';
import { ValidityTabs } from '../../validity/ValidityTabs';

const SETTINGS_KEY = ['validity', 'settings'] as const;
const STEPS_KEY = ['validity', 'steps'] as const;
const TEMPLATES_KEY = ['validity', 'templates'] as const;

type Row = ValidityStep & { key: string };

const asNumber = (text: string): number => (text.trim() === '' ? Number.NaN : Number(text));
const shown = (n: number): string | number => (Number.isNaN(n) ? '' : n);
const stripKey = ({ key: _key, ...step }: Row): ValidityStep => step;

function NumberField({ label, value, onChange, error, suffix, width = 160, min, max }: {
  label: string; value: number; onChange: (n: number) => void; error?: string; suffix?: string; width?: number; min?: number; max?: number;
}) {
  return (
    <TextField
      type="number"
      label={label}
      value={shown(value)}
      onChange={(e) => onChange(asNumber(e.target.value))}
      error={error !== undefined}
      helperText={error}
      sx={{ width: { xs: '100%', sm: width } }}
      slotProps={{
        htmlInput: { min, max, inputMode: 'numeric' },
        input: suffix !== undefined ? { endAdornment: <Typography sx={MUTED_SX}>{suffix}</Typography> } : undefined,
      }}
    />
  );
}

export default function ValiditySettingsPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const settingsQuery = useQuery({ queryKey: SETTINGS_KEY, queryFn: validityApi.settings, retry: false });
  const stepsQuery = useQuery({ queryKey: STEPS_KEY, queryFn: validityApi.steps, retry: false });
  const templatesQuery = useQuery({ queryKey: TEMPLATES_KEY, queryFn: validityApi.templates, retry: false });

  const [settings, setSettings] = useState<ValiditySettings | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [templates, setTemplates] = useState<ValidityTemplate[] | null>(null);
  const [confirmOn, setConfirmOn] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const counter = useRef(0);

  const toRows = (items: ValidityStep[]): Row[] => sortedSteps(items).map((s) => ({ ...s, key: s.id ?? `new-${(counter.current += 1)}` }));

  const loadedSettings = settingsQuery.data;
  const loadedSteps = stepsQuery.data;
  useEffect(() => { if (loadedSettings !== undefined && settings === null) setSettings(loadedSettings); }, [loadedSettings, settings]);
  useEffect(() => { if (loadedSteps !== undefined && rows === null) setRows(toRows(loadedSteps.items)); }, [loadedSteps, rows]);
  const loadedTemplates = templatesQuery.data;
  useEffect(() => { if (loadedTemplates !== undefined && templates === null) setTemplates(loadedTemplates.items); }, [loadedTemplates, templates]);

  const placeholders = useMemo(() => placeholdersOf(loadedTemplates?.placeholders ?? []), [loadedTemplates]);
  const problems = useMemo(
    () => (settings !== null && rows !== null && templates !== null ? validate(settings, rows, templates) : { fields: {}, any: false }),
    [settings, rows, templates],
  );
  const dirty = settings !== null && rows !== null && templates !== null && loadedSettings !== undefined && loadedSteps !== undefined && loadedTemplates !== undefined
    && (!sameJson(normalised(settings), normalised(loadedSettings))
      || !sameJson(timingOf(rows.map(stripKey)), timingOf(loadedSteps.items))
      || !sameJson(templates, loadedTemplates.items));

  const save = useMutation({
    mutationFn: async () => {
      // Texts and steps first: if they are refused, sending must not have been switched on with the old ones.
      const savedTemplates = await validityApi.saveTemplates(templates!);
      queryClient.setQueryData(TEMPLATES_KEY, savedTemplates);
      setTemplates(savedTemplates.items);
      const savedSteps = await validityApi.saveSteps(withTemplateTexts(rows!.map(stripKey), savedTemplates.items));
      queryClient.setQueryData(STEPS_KEY, savedSteps);
      setRows(toRows(savedSteps.items));
      const savedSettings = await validityApi.saveSettings(normalised(settings!));
      queryClient.setQueryData(SETTINGS_KEY, savedSettings);
      setSettings(savedSettings);
    },
    onSuccess: () => { setTried(false); setToast('Nastavení uloženo.'); void queryClient.invalidateQueries({ queryKey: ['validity', 'overview'] }); },
  });

  const onSave = () => {
    setTried(true);
    if (problems.any) return;
    save.mutate();
  };
  const onDiscard = () => {
    if (loadedSettings !== undefined) setSettings(loadedSettings);
    if (loadedSteps !== undefined) setRows(toRows(loadedSteps.items));
    if (loadedTemplates !== undefined) setTemplates(loadedTemplates.items);
    setTried(false);
    save.reset();
  };

  const queries = [settingsQuery, stepsQuery, templatesQuery];
  const notDeployed = queries.some((q) => q.isError && isNotDeployed(q.error));
  const failed = queries.some((q) => q.isError) && !notDeployed;
  const waiting = !notDeployed && !failed && (settings === null || rows === null || templates === null);
  const err = (key: string): string | undefined => (tried ? problems.fields[key] : undefined);

  const patch = (change: Partial<ValiditySettings>) => setSettings((s) => (s === null ? s : { ...s, ...change }));
  const patchLook = (change: Partial<ValiditySettings['look']>) => setSettings((s) => (s === null ? s : { ...s, look: { ...s.look, ...change } }));
  /** Steps are always shown in time order: the most days before the anniversary first, the latest after it last. */
  const sortRows = () => setRows((r) => (r === null ? r : sortedSteps(r)));
  const patchRow = (key: string, change: Partial<ValidityStep>) => setRows((r) => (r === null ? r : r.map((x) => (x.key === key ? { ...x, ...change } : x))));
  const patchTemplate = (kind: TemplateKind, change: Partial<Pick<ValidityTemplate, 'subject' | 'bodyHtml'>>) =>
    setTemplates((list) => (list === null ? list : list.map((x) => (x.kind === kind ? { ...x, ...change } : x))));

  const body = settings !== null && rows !== null && templates !== null ? (
    <Stack spacing={3}>
      {tried && problems.any ? <Alert severity="warning">Než půjde uložit, opravte označená místa.</Alert> : null}
      {save.error != null ? <Alert severity="error">{errorText(save.error, t)}</Alert> : null}

      <SettingsBoard id="validity-sending" title="Odesílání" hint="Kdy a kolik e-mailů odejde">
        <Stack spacing={2.5}>
          <Box>
            <FormControlLabel
              control={(
                <Switch
                  checked={settings.enabled}
                  onChange={(e) => (e.target.checked ? setConfirmOn(true) : patch({ enabled: false }))}
                />
              )}
              label="Automatické odesílání"
              sx={{ minHeight: 44 }}
            />
            <Typography variant="body2" sx={MUTED_SX}>
              {settings.enabled ? 'Zapnuto: e-maily odcházejí klientům podle plánu.' : 'Vypnuto: nikomu se nic neposílá, dokud to nezapnete.'}
            </Typography>
          </Box>
          <TextField
            type="email"
            label="Zkušební e-mail"
            placeholder="Když necháte prázdné, použije se e-mail ordinace"
            value={settings.testEmail ?? ''}
            onChange={(e) => patch({ testEmail: e.target.value })}
            error={err('testEmail') !== undefined}
            helperText={err('testEmail') ?? 'Sem odejde „Poslat zkušební e-mail“ z části E-maily.'}
            sx={{ maxWidth: 480 }}
          />
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} useFlexGap sx={{ flexWrap: 'wrap' }}>
            <NumberField label="Odesílat od" suffix="h" value={settings.sendFromHour} onChange={(n) => patch({ sendFromHour: n })} error={err('sendFromHour')} min={0} max={23} />
            <NumberField label="Odesílat do" suffix="h" value={settings.sendToHour} onChange={(n) => patch({ sendToHour: n })} error={err('sendToHour')} min={0} max={23} />
            <NumberField label="Nejvíc e-mailů za den" value={settings.dailyLimit} onChange={(n) => patch({ dailyLimit: n })} error={err('dailyLimit')} min={1} max={1000} width={220} />
          </Stack>
        </Stack>
      </SettingsBoard>

      <SettingsBoard id="validity-months" title="Platnost" hint="Jak dlouho platí prohlídka, než se má opakovat">
        <Stack spacing={2}>
          <NumberField label="Výchozí platnost" suffix="měsíců" value={settings.defaultValidityMonths} onChange={(n) => patch({ defaultValidityMonths: n })} error={err('defaultValidityMonths')} min={1} max={60} width={220} />
          <Box>
            <Typography sx={{ fontWeight: 700, mb: 0.5 }}>Druhy prohlídek s vlastní platností</Typography>
            <Typography variant="body2" sx={{ ...MUTED_SX, mb: 1.5 }}>Druh, který tu není, platí výchozí dobu.</Typography>
            <Stack spacing={1.5}>
              {settings.examTypes.map((row, i) => (
                <Stack key={i} direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ alignItems: { sm: 'flex-start' } }}>
                  <TextField
                    label="Druh prohlídky"
                    value={row.name}
                    onChange={(e) => patch({ examTypes: settings.examTypes.map((r, j) => (j === i ? { ...r, name: e.target.value } : r)) })}
                    error={err(`examType.${i}.name`) !== undefined}
                    helperText={err(`examType.${i}.name`)}
                    sx={{ flex: 1, minWidth: 0 }}
                  />
                  <NumberField
                    label="Platnost" suffix="měs." value={row.validityMonths} width={170} min={1} max={60}
                    onChange={(n) => patch({ examTypes: settings.examTypes.map((r, j) => (j === i ? { ...r, validityMonths: n } : r)) })}
                    error={err(`examType.${i}.months`)}
                  />
                  <IconButton aria-label={`Odebrat druh ${row.name || i + 1}`} onClick={() => patch({ examTypes: settings.examTypes.filter((_, j) => j !== i) })} sx={{ width: 44, height: 44, mt: { sm: 0.5 } }}>
                    <DeleteOutlined />
                  </IconButton>
                </Stack>
              ))}
              <Box>
                <Button startIcon={<Add />} onClick={() => patch({ examTypes: [...settings.examTypes, { name: '', validityMonths: settings.defaultValidityMonths }] })} sx={TARGET_SX}>Přidat druh prohlídky</Button>
              </Box>
            </Stack>
          </Box>
        </Stack>
      </SettingsBoard>

      <SettingsBoard
        id="validity-steps"
        title="Připomínky"
        hint="Kolik e-mailů a kdy. Text každé připomínky je ten z části E-maily podle toho, zda jde před koncem platnosti, v den, nebo po něm."
        count={rows.length}
        controls={(
          <Button startIcon={<Add />} variant="outlined" disabled={rows.length >= MAX_STEPS} onClick={() => setRows(sortedSteps([...rows, { ...newStep(rows.map((r) => r.offsetDays)), key: `new-${(counter.current += 1)}` }]))} sx={TARGET_SX}>
            Přidat připomínku
          </Button>
        )}
      >
        <Stack spacing={1.5}>
          {err('steps') !== undefined ? <Alert severity="warning">{err('steps')}</Alert> : null}
          {rows.map((row) => {
            const direction = directionOf(row.offsetDays);
            return (
              <Box
                key={row.key}
                data-testid="step-row"
                sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, p: 1.5, display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1.3fr) 110px 210px auto auto' }, alignItems: 'center' }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 650 }}>{offsetText(row.offsetDays)}</Typography>
                  <Typography noWrap sx={{ ...MUTED_SX, fontSize: 13.5 }}>{`Pošle e-mail: ${KIND_LABEL[kindOf(row.offsetDays)]}`}</Typography>
                </Box>
                <DaysField
                  amount={amountOf(row.offsetDays)}
                  disabled={direction === 'on'}
                  onAmount={(n) => patchRow(row.key, { offsetDays: offsetFrom(direction, n) })}
                  onDone={sortRows}
                />
                <FormControl size="small">
                  <TextField
                    select
                    size="small"
                    label="Kdy"
                    value={direction}
                    onChange={(e) => { patchRow(row.key, { offsetDays: offsetFrom(e.target.value as Direction, amountOf(row.offsetDays) || 7) }); sortRows(); }}
                    sx={{ '& .MuiInputBase-root': { minHeight: 44 } }}
                  >
                    <MenuItem value="before" sx={{ minHeight: 44 }}>před koncem platnosti</MenuItem>
                    <MenuItem value="on" sx={{ minHeight: 44 }}>v den konce platnosti</MenuItem>
                    <MenuItem value="after" sx={{ minHeight: 44 }}>po konci platnosti</MenuItem>
                  </TextField>
                </FormControl>
                <FormControlLabel
                  control={<Switch checked={row.enabled} onChange={(e) => patchRow(row.key, { enabled: e.target.checked })} />}
                  label="Zapnuto"
                  sx={{ minHeight: 44, m: 0 }}
                />
                <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
                  <IconButton
                    aria-label={`Odebrat připomínku ${offsetText(row.offsetDays)}`}
                    disabled={rows.length <= MIN_STEPS}
                    onClick={() => setRows(rows.filter((r) => r.key !== row.key))}
                    sx={{ width: 44, height: 44 }}
                  >
                    <DeleteOutlined />
                  </IconButton>
                </Stack>
              </Box>
            );
          })}
        </Stack>
      </SettingsBoard>

      <SettingsBoard id="validity-look" title="E-maily" hint="Tři texty – před koncem platnosti, v den konce a po konci – a jeden vzhled. Náhled ukazuje přesně ten vybraný.">
        <EmailDesigner
          templates={templates}
          onTemplate={patchTemplate}
          placeholders={placeholders}
          look={settings.look}
          originalLook={loadedSettings?.look ?? settings.look}
          onLook={patchLook}
          offsets={rows.filter((r) => r.enabled).map((r) => r.offsetDays)}
          errors={tried ? problems.fields : {}}
          onToast={setToast}
        />
      </SettingsBoard>

      <SettingsBoard id="validity-booking" title="Objednání" hint="Kam vede tlačítko „Objednat se“">
        <Stack spacing={1.5}>
          <RadioGroup
            aria-label="Odkaz tlačítka Objednat se"
            value={bookingChoice(settings.bookingUrl)}
            onChange={(e) => patch({ bookingUrl: e.target.value === 'own' ? null : (settings.bookingUrl ?? '') })}
          >
            <FormControlLabel value="own" control={<Radio />} label="Naše online objednávání" sx={{ minHeight: 44 }} />
            <FormControlLabel value="custom" control={<Radio />} label="Vlastní adresa" sx={{ minHeight: 44 }} />
          </RadioGroup>
          {settings.bookingUrl !== null ? (
            <TextField
              label="Adresa objednávání"
              placeholder="https://…"
              value={settings.bookingUrl}
              onChange={(e) => patch({ bookingUrl: e.target.value })}
              error={err('bookingUrl') !== undefined}
              helperText={err('bookingUrl')}
              sx={{ maxWidth: 560 }}
            />
          ) : null}
          <Typography variant="body2" sx={MUTED_SX}>Později se tlačítko propojí přímo s naším rezervačním systémem.</Typography>
        </Stack>
      </SettingsBoard>
    </Stack>
  ) : null;

  return (
    <SettingsScreen
      title="Platnost prohlídek"
      subtitle="Připomínky e-mailem, když se blíží konec platnosti prohlídky"
      aside={false}
      loading={waiting}
      error={failed ? 'Nastavení se nepodařilo načíst.' : undefined}
      onRetry={() => { queries.forEach((q) => { void q.refetch(); }); }}
      save={notDeployed ? undefined : { dirty, saving: save.isPending, onSave, onDiscard }}
    >
      <ValidityTabs />
      {notDeployed ? (
        <Alert severity="info" data-testid="validity-not-deployed"><b>{NOT_DEPLOYED_TITLE}.</b> {NOT_DEPLOYED_TEXT}</Alert>
      ) : body}

      {confirmOn ? (
        <Dialog open onClose={() => setConfirmOn(false)} aria-labelledby="validity-on-title" fullWidth maxWidth="xs">
          <DialogTitle id="validity-on-title">Zapnout automatické odesílání?</DialogTitle>
          <DialogContent>
            <DialogContentText>Po uložení začnou klientům odcházet skutečné e-maily podle plánu. Nejdřív si můžete poslat zkušební e-mail z části E-maily.</DialogContentText>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={() => setConfirmOn(false)} sx={TARGET_SX}>Ještě ne</Button>
            <Button variant="contained" onClick={() => { patch({ enabled: true }); setConfirmOn(false); }} sx={TARGET_SX}>Zapnout</Button>
          </DialogActions>
        </Dialog>
      ) : null}


      <Snackbar
        open={toast !== null}
        autoHideDuration={4000}
        onClose={() => setToast(null)}
        message={toast ?? ''}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      />
    </SettingsScreen>
  );
}

/**
 * The number of days of one step. Typed freely (an empty field while typing is fine); only a whole number 1-180 is
 * taken over. Leaving the field puts back the last valid number and re-sorts the steps into time order.
 */
function DaysField({ amount, disabled, onAmount, onDone }: { amount: number; disabled: boolean; onAmount: (n: number) => void; onDone: () => void }) {
  const [text, setText] = useState<string | null>(null);
  const shownText = disabled ? '' : (text ?? String(amount));
  return (
    <TextField
      type="number"
      size="small"
      label="Dní"
      value={shownText}
      disabled={disabled}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value.trim() !== '' && Number.isInteger(n) && n >= 1 && n <= MAX_OFFSET) onAmount(n);
      }}
      onBlur={() => { setText(null); onDone(); }}
      slotProps={{ htmlInput: { min: 1, max: MAX_OFFSET, 'aria-label': 'Počet dní' } }}
      sx={{ '& .MuiInputBase-root': { minHeight: 44 } }}
    />
  );
}
