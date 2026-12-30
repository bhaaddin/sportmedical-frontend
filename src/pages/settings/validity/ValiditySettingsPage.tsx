/* ══════════════════════════════════════════════════════════════
   PLATNOST PROHLÍDEK - nastavení  (route: /nastaveni/platnost-prohlidek)

   Everything about the reminder e-mails in one place and one save bar: whether they go out at all, when, how long an
   examination is valid, when the reminders go, what happens after a client answers, the four designed e-mails (before /
   on the day / after / the check after a pause) and where "Objednat se" leads. A reminder only says WHEN; the e-mail it
   sends is the one of its kind. Nothing here is a developer's text: the wording is written like in Word, with chips.
   ══════════════════════════════════════════════════════════════ */
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, FormControl, FormControlLabel, IconButton, MenuItem,
  Radio, RadioGroup, Snackbar, Stack, Switch, TextField, Typography,
} from '@mui/material';
import { Add, ArrowBack, DeleteOutlined } from '@mui/icons-material';
import { Link as RouterLink } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { readPublicClinic, readSettings } from '../../../api/clinicSettings';
import { validityApi } from '../../../api/validity';
import type { FollowUp, ValiditySettings, ValidityStep, ValidityTemplate } from '../../../api/validity';
import { errorText } from '../../../components/booking/errorText';
import { MUTED_SX, TARGET_SX } from '../../../ui/shelf';
import { isNotDeployed, NOT_DEPLOYED_TEXT, NOT_DEPLOYED_TITLE, offsetText } from '../../validity/validityModel';
import { SettingsBoard } from '../SettingsBoard';
import { SettingsScreen } from '../SettingsFrame';
import { CLINIC_EXTRA_KEYS, clinicExtraOf } from './designer/clinicInfo';
import { docFromTemplates, fallbackBody, KIND_IDS, serializeKind, subjectOf } from './designer/designModel';
import type { DesignDoc } from './designer/designModel';
import {
  amountOf, bookingChoice, directionOf, followUpOf, KIND_LABEL, kindOf, MAX_OFFSET, MAX_STEPS, MIN_STEPS, newStep, normalised, offsetFrom, sameJson, sortedSteps,
  timingOf, validate, withTemplateTexts,
} from './validityModel';
import type { Direction } from './validityModel';
import { CLINIC_FIELDS, clinicFieldsOfSaved, missingOf } from './clinicGaps';
import { useRefreshedEmails } from './useRefreshedEmails';
import { ValidityTabs } from '../../validity/ValidityTabs';

const SETTINGS_KEY = ['validity', 'settings'] as const;
const STEPS_KEY = ['validity', 'steps'] as const;
const TEMPLATES_KEY = ['validity', 'templates'] as const;
const CLINIC_KEY = ['public-clinic'] as const;
const CLINIC_EXTRA_KEY = ['validity', 'clinic-extra'] as const;
const readClinicExtra = () => readSettings([CLINIC_EXTRA_KEYS.city, CLINIC_EXTRA_KEYS.parking]).then(clinicExtraOf, () => clinicExtraOf(undefined));

/** The designer is a heavy screen of its own: it is fetched only when this page is opened. */
const DesignerPanel = lazy(() => import('./designer/DesignerPanel'));

type Row = ValidityStep & { key: string };

const asNumber = (text: string): number => (text.trim() === '' ? Number.NaN : Number(text));
const shown = (n: number): string | number => (Number.isNaN(n) ? '' : n);
const stripKey = ({ key: _key, ...step }: Row): ValidityStep => step;

const docJson = (doc: DesignDoc): string => KIND_IDS.map((k) => serializeKind(doc[k])).join('\n');
/** The texts of the four designs, for the checks and for the steps' own copy of their kind's text. */
const textsOf = (doc: DesignDoc): ValidityTemplate[] =>
  KIND_IDS.map((kind) => ({ kind, subject: subjectOf(kind, doc[kind]), bodyHtml: fallbackBody(doc[kind]), designJson: null, html: null, plan: null }));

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
  const [doc, setDoc] = useState<DesignDoc | null>(null);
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
  const loadedDoc = useMemo(() => (loadedTemplates === undefined ? null : docFromTemplates(loadedTemplates.items)), [loadedTemplates]);
  useEffect(() => { if (loadedDoc !== null && doc === null) setDoc(loadedDoc); }, [loadedDoc, doc]);
  const clinicQuery = useQuery({ queryKey: CLINIC_KEY, queryFn: readPublicClinic, retry: false, staleTime: 60_000 });
  // The town and the parking text are Údaje ordinace the public endpoint does not carry; a person without the right to read them gets them empty.
  const extraQuery = useQuery({ queryKey: CLINIC_EXTRA_KEY, queryFn: readClinicExtra, retry: false, staleTime: 60_000 });

  const stepOffsets = useMemo(() => (rows ?? []).map((r) => r.offsetDays), [rows]);

  const clinicCard = clinicQuery.data;
  /* The server sends no reminder until the clinic has a name (reason "clinic-name-missing"). */
  const nameless = clinicCard !== undefined && clinicCard.name.trim() === '';
  /* Nor while a saved e-mail shows any other detail that is empty (reason "clinic-details-missing"). */
  const waitsFor = useMemo(() => {
    if (extraQuery.data === undefined) return '';
    const needed = clinicFieldsOfSaved((loadedTemplates?.items ?? []).map((it) => `${it.subject} ${(it.html ?? '') !== '' ? it.html : it.bodyHtml}`).join(' '));
    const missing = missingOf(needed, clinicCard, extraQuery.data);
    return CLINIC_FIELDS.filter((f) => missing.includes(f.field)).map((f) => f.label).join(', ');
  }, [loadedTemplates, clinicCard, extraQuery.data]);
  useRefreshedEmails(loadedTemplates?.items.some((it) => (it.html ?? '') !== ''), clinicCard, (message) => {
    void queryClient.invalidateQueries({ queryKey: TEMPLATES_KEY });
    if (message !== null) setToast(message);
  });
  const problems = useMemo(
    () => (settings !== null && rows !== null && doc !== null ? validate(settings, rows, textsOf(doc)) : { fields: {}, any: false }),
    [settings, rows, doc],
  );
  // The designed e-mails are saved with their rendered html; until every kind has one the server still sends the old text.
  const notDesigned = loadedTemplates !== undefined && KIND_IDS.some((kind) => (loadedTemplates.items.find((t) => t.kind === kind)?.html ?? '') === '');
  const designChanged = doc !== null && loadedDoc !== null && docJson(doc) !== docJson(loadedDoc);
  const timingChanged = rows !== null && loadedSteps !== undefined && !sameJson(timingOf(rows.map(stripKey)), timingOf(loadedSteps.items));
  const dirty = settings !== null && rows !== null && doc !== null && loadedSettings !== undefined && loadedSteps !== undefined && loadedTemplates !== undefined
    && (!sameJson(normalised(settings), normalised(loadedSettings)) || timingChanged || designChanged || notDesigned);

  const save = useMutation({
    mutationFn: async () => {
      // Texts and steps first: if they are refused, sending must not have been switched on with the old ones.
      // The e-mails are drawn again whenever their design or the days of the reminders changed (the plan timeline has one
      // cell for every reminder); the pictures they carry are uploaded and replaced by https addresses on the way.
      let savedTemplates = loadedTemplates!;
      if (designChanged || timingChanged || notDesigned) {
        const [{ buildAllTemplates }, { createBrowserImages }, { clinicInfoOf }] = await Promise.all([import('./designer/emailBuild'), import('./designer/browserImages'), import('./designer/clinicInfo')]);
        const clinic = clinicInfoOf(await readPublicClinic(), await readClinicExtra());
        const built = await buildAllTemplates({
          doc: doc!, clinic, stepOffsets: rows!.map((r) => r.offsetDays), origin: window.location.origin, images: createBrowserImages(() => undefined), upload: validityApi.uploadAsset,
        });
        const answer = await validityApi.saveTemplates(built);
        savedTemplates = { ...answer, items: answer.items.map((it) => { const b = built.find((x) => x.kind === it.kind); return { ...it, designJson: it.designJson ?? b?.designJson ?? null, html: it.html ?? b?.html ?? null, plan: it.plan ?? b?.plan ?? null }; }) };
        queryClient.setQueryData(TEMPLATES_KEY, savedTemplates);
        setDoc(docFromTemplates(savedTemplates.items));
      }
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
    if (loadedDoc !== null) setDoc(loadedDoc);
    setTried(false);
    save.reset();
  };

  const queries = [settingsQuery, stepsQuery, templatesQuery];
  const notDeployed = queries.some((q) => q.isError && isNotDeployed(q.error));
  const failed = queries.some((q) => q.isError) && !notDeployed;
  const waiting = !notDeployed && !failed && (settings === null || rows === null || doc === null);
  const err = (key: string): string | undefined => (tried ? problems.fields[key] : undefined);

  const patch = (change: Partial<ValiditySettings>) => setSettings((s) => (s === null ? s : { ...s, ...change }));
  const patchFollow = (change: Partial<FollowUp>) => setSettings((s) => (s === null ? s : { ...s, followUp: { ...followUpOf(s), ...change } }));
  /** Steps are always shown in time order: the most days before the anniversary first, the latest after it last. */
  const sortRows = () => setRows((r) => (r === null ? r : sortedSteps(r)));
  const patchRow = (key: string, change: Partial<ValidityStep>) => setRows((r) => (r === null ? r : r.map((x) => (x.key === key ? { ...x, ...change } : x))));

  const body = settings !== null && rows !== null && doc !== null ? (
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
              {settings.enabled ? (nameless ? 'Zapnuto, ale odesílání čeká na název ordinace.' : waitsFor !== '' ? `Zapnuto, ale připomínky čekají na údaje ordinace: ${waitsFor}.` : 'Zapnuto: e-maily odcházejí klientům podle plánu.') : 'Vypnuto: nikomu se nic neposílá, dokud to nezapnete.'}
            </Typography>
            {nameless ? (
              <Alert severity="error" sx={{ mt: 1 }} data-testid="validity-no-name">
                Název ordinace není nastavený. Dokud ho nevyplníte v Údajích ordinace, klientům se žádný e-mail neodešle. Ve zkušebním e-mailu bude „Zkušební název ordinace“.
              </Alert>
            ) : null}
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
        hint="Kolik e-mailů a kdy. E-mail každé připomínky je ten z části E-maily podle toho, zda jde před koncem platnosti, v den, nebo po něm."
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

      <SettingsBoard id="validity-followup" title="Když pacient odpoví" hint="Co se stane, když v e-mailu klepne na „Termín už mám“ nebo „Prohlídku mám za sebou“">
        <FollowUpBlock value={followUpOf(settings)} onChange={patchFollow} err={err} />
      </SettingsBoard>

      <SettingsBoard id="validity-look" title="E-maily" hint="Čtyři e-maily – před koncem platnosti, v den konce, po konci a kontrola po pauze. Náhled ukazuje přesně ten, který odejde.">
        <Suspense fallback={<Typography sx={MUTED_SX}>Načítám editor e-mailů…</Typography>}>
          <DesignerPanel
            doc={doc}
            onDoc={setDoc}
            clinic={clinicQuery.data}
            extra={extraQuery.data}
            stepOffsets={stepOffsets}
            errors={tried ? problems.fields : {}}
            onToast={setToast}
          />
        </Suspense>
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
      <Button component={RouterLink} to="/nastaveni/zpravy" startIcon={<ArrowBack />} sx={{ ...TARGET_SX, alignSelf: 'flex-start', mb: 1.5 }}>Komunikace: všechny e-maily</Button>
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

const dayWord = (n: number): string => (n === 1 ? 'den' : n >= 2 && n <= 4 ? 'dny' : 'dní');

/** A number typed inside a sentence. */
function InlineDays({ label, value, min, max, onChange, error }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void; error?: string }) {
  return (
    <TextField
      type="number"
      size="small"
      value={shown(value)}
      onChange={(e) => onChange(asNumber(e.target.value))}
      error={error !== undefined}
      title={error}
      slotProps={{ htmlInput: { min, max, inputMode: 'numeric', 'aria-label': label } }}
      sx={{ width: 92, mx: 0.75, '& .MuiInputBase-root': { minHeight: 44 } }}
    />
  );
}

/** What happens after a client answers: three deadlines, each as one clear sentence with its number inside. */
function FollowUpBlock({ value, onChange, err }: { value: FollowUp; onChange: (change: Partial<FollowUp>) => void; err: (key: string) => string | undefined }) {
  const line = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', rowGap: 0.5, minHeight: 44 } as const;
  return (
    <Stack spacing={1.25} data-testid="follow-up">
      <Box sx={line}>
        <Typography component="span"><b>Termín u vás:</b> když ho do</Typography>
        <InlineDays label="Dní na ověření termínu u vás" value={value.verifyHereDays} min={1} max={90} onChange={(n) => onChange({ verifyHereDays: n })} error={err('followUp.verifyHereDays')} />
        <Typography component="span">{`${dayWord(value.verifyHereDays)} nenajdeme v našem kalendáři, připomínky pokračují.`}</Typography>
      </Box>
      <Box sx={line}>
        <Typography component="span"><b>Termín jinde bez data:</b> připomínky pozastavíme na</Typography>
        <InlineDays label="Dní pauzy při termínu jinde bez data" value={value.pauseElsewhereDays} min={1} max={180} onChange={(n) => onChange({ pauseElsewhereDays: n })} error={err('followUp.pauseElsewhereDays')} />
        <Typography component="span">{`${dayWord(value.pauseElsewhereDays)}, pak pošleme jeden kontrolní e-mail (vzor Kontrola).`}</Typography>
      </Box>
      <Box sx={line}>
        <Typography component="span"><b>Termín jinde s datem:</b></Typography>
        <InlineDays label="Dní po termínu jinde" value={value.elsewhereGraceDays} min={0} max={30} onChange={(n) => onChange({ elsewhereGraceDays: n })} error={err('followUp.elsewhereGraceDays')} />
        <Typography component="span">{`${dayWord(value.elsewhereGraceDays)} po termínu bereme prohlídku jako absolvovanou – nová platnost od toho dne.`}</Typography>
      </Box>
      {(['verifyHereDays', 'pauseElsewhereDays', 'elsewhereGraceDays'] as const).map((k) => (err(`followUp.${k}`) !== undefined ? <Alert key={k} severity="warning">{err(`followUp.${k}`)}</Alert> : null))}
    </Stack>
  );
}
