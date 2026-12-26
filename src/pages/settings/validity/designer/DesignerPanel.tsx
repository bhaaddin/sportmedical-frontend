/*
 * The e-mail designer (Nastavení → Platnost prohlídek): four e-mails (Před koncem / V den konce / Po konci / Kontrola), each
 * with a motif, colours, icons, texts and two buttons, and next to it the e-mail drawn exactly as it will be sent. A lazy
 * chunk: the page loads it with a dynamic import. The state lives in the page (`doc`), this component only edits copies.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, FormControlLabel, Stack, Switch, ToggleButton, ToggleButtonGroup, Typography, useTheme,
} from '@mui/material';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { usePermission } from '../../../../auth/usePermission';
import { validityApi } from '../../../../api/validity';
import type { PublicClinic } from '../../../../api/clinicSettings';
import { errorText } from '../../../../components/booking/errorText';
import { useIsDesktop } from '../../../../layout/useDevice';
import { MUTED_SX, TARGET_SX } from '../../../../ui/shelf';
import { ClinicDataDialog } from '../ClinicDataDialog';
import { LogoPickerDialog } from '../../../../components/brand/LogoPickerDialog';
import { CLINIC_FIELDS, MISSING_STYLE, missingClinicFields, missingText, splitMissing } from '../clinicGaps';
import type { ClinicField } from '../clinicGaps';
import { createBrowserImages, readImageFile } from './browserImages';
import { clinicInfoOf, mapsUrlOf, sampleData } from './clinicInfo';
import type { ClinicExtra, Gender } from './clinicInfo';
import { ColorField, Disclosure, Group, Hint, RangeRow, RichField, Seg, Swatch } from './controls';
import {
  ICON_STYLES, KIND_ABOUT, KIND_DAYS, KIND_IDS, KIND_TAB, MOTIFS, SUBJECT_DATE, copyLookToAll, freshKind, subjectHasOwnDate,
} from './designModel';
import type { DesignDoc, IconStyle, KindDesign, KindId, MotifId, MotifState } from './designModel';
import { LOGO_H } from './designModel';
import { buildTemplate, planOffsetsOf } from './emailBuild';
import { ensureMap, mapStateFor } from './realMap';
import type { MapState } from './realMap';
import { mapOutcomeText } from '../refreshMap';
import { renderEmail } from './emailRender';
import { SectionBody } from './sectionPanels';
import type { Edit, PanelCtx } from './sectionPanels';

export interface DesignerPanelProps {
  doc: DesignDoc;
  onDoc: (doc: DesignDoc) => void;
  clinic: PublicClinic | undefined;
  /** The town and parking text of Údaje ordinace. */
  extra?: ClinicExtra;
  /** The days of all reminders (steps): the preview's days and the plan timeline come from them. */
  stepOffsets: number[];
  errors: Record<string, string>;
  onToast: (text: string) => void;
}

const dayLabel = (o: number): string => (o === 0 ? 'v den konce' : o < 0 ? `${-o} dní před` : `${o} dní po`);
const ownerOf = (key: string): string => (key === 'button' ? 'dates' : key);
const kindOfOffset = (o: number): KindId => (o < 0 ? 'before' : o === 0 ? 'on' : 'after');

/** The days a kind's preview can pretend to be at: the reminders of that kind, else typical ones. */
function dayOptions(kind: KindId, offsets: readonly number[]): number[] {
  if (kind === 'check') return KIND_DAYS.check;
  const own = planOffsetsOf(offsets).filter((o) => kindOfOffset(o) === kind);
  return own.length > 0 ? own : KIND_DAYS[kind];
}

/** What the e-mail's map is, and why it is not the real one when it is not. */
/** One line of text with the details the clinic has not filled in shown in red. */
function WithMissing({ text }: { text: string }) {
  return <>{splitMissing(text).map((p, i) => (p.missing ? <span key={i} data-missing="" style={MISSING_STYLE}>{p.text}</span> : p.text))}</>;
}

function MapNotice({ state, mayFill, onRetry, onFix }: { state: MapState; mayFill: boolean; onRetry: () => void; onFix: () => void }) {
  if (state.state === 'ok') return null;
  if (state.state === 'loading') {
    return <Alert severity="info" sx={{ mt: 1 }} data-testid="map-notice">{`Kreslím skutečnou mapu z OpenStreetMap pro adresu „${state.address}“…`}</Alert>;
  }
  const fix = mayFill
    ? <Button size="small" variant="outlined" color="inherit" onClick={onFix} sx={TARGET_SX}>{state.state === 'noAddress' ? 'Doplnit adresu' : 'Upravit adresu'}</Button>
    : null;
  const retry = state.state === 'noAddress' ? null : <Button size="small" variant="outlined" color="inherit" onClick={onRetry} sx={TARGET_SX}>Zkusit znovu</Button>;
  const text = state.state === 'noAddress'
    ? `Adresa ordinace není nastavená – e-mail proto nezobrazí mapu, adresu ani tlačítko Navigovat. Ostatní (hodiny, parkování, kontakty) zůstává.${mayFill ? '' : ' Adresu doplní majitel nebo správce v Údajích ordinace.'}`
    : mapOutcomeText(state).text;
  return (
    <Alert severity="warning" sx={{ mt: 1 }} data-testid="map-notice">
      <Typography variant="body2">{text}</Typography>
      {retry !== null || fix !== null ? <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1 }}>{retry}{fix}</Box> : null}
    </Alert>
  );
}

export default function DesignerPanel({ doc, onDoc, clinic, extra, stepOffsets, errors, onToast }: DesignerPanelProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const desktop = useIsDesktop();
  const mayFill = usePermission('settings.clinic.manage');
  const info = useMemo(() => clinicInfoOf(clinic, extra), [clinic, extra]);

  const [kind, setKind] = useState<KindId>('before');
  const [mobile, setMobile] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [gender, setGender] = useState<Gender>('M');
  const [days, setDays] = useState<Partial<Record<KindId, number>>>({});
  const [open, setOpen] = useState('g-motiv');
  const [tick, setTick] = useState(0);
  const [resetting, setResetting] = useState(false);
  const [filling, setFilling] = useState<ClinicField[] | null>(null);
  const [html, setHtml] = useState('');
  const frame = useRef<HTMLIFrameElement | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const pending = useRef<{ maxSide: number; type: 'image/jpeg' | 'image/png'; done: (url: string) => void } | null>(null);

  // A picture that finishes drawing asks for a new drawing of the e-mail (several at once make one).
  const [images] = useState(() => createBrowserImages(() => setTick((n) => n + 1)));
  /* The real map of the clinic's address: made once per address, the preview is drawn again when it is ready. */
  useEffect(() => {
    let gone = false;
    void ensureMap(info.address).then(() => { if (!gone) setTick((n) => n + 1); });
    return () => { gone = true; };
  }, [info.address]);
  const mapState = mapStateFor(info.address);
  const retryMap = () => { void ensureMap(info.address, true).then(() => setTick((n) => n + 1)); setTick((n) => n + 1); };

  const kd = doc[kind];
  const motif: MotifState = kd.designs[kd.design];
  const options = dayOptions(kind, stepOffsets);
  const now = days[kind] !== undefined && options.includes(days[kind] as number) ? (days[kind] as number) : (options.includes(-30) ? -30 : (options[Math.floor((options.length - 1) / 2)] ?? 0));

  const offsetsKey = planOffsetsOf(stepOffsets).join(',');
  const outline = theme.palette.primary.main;
  const result = useMemo(() => {
    void tick; // a finished picture asks for a new drawing
    const planOffsets = offsetsKey === '' ? [-30, -7, 14] : offsetsKey.split(',').map(Number);
    return renderEmail({
      kind, design: kd, mode: 'preview', data: sampleData(gender, now, info), clinicName: info.name, hours: info.hours.length > 0 ? info.hours : [[missingText('hours'), '']], mapsUrl: mapsUrlOf(info.address), address: info.address,
      origin: window.location.origin, images, planOffsets, nowOffset: now, dark: darkMode, outline,
    });
  }, [kind, kd, gender, now, info, images, offsetsKey, darkMode, outline, tick]);

  // The preview is replaced a moment after the last change, so typing is never held up by drawing the e-mail.
  useEffect(() => {
    const id = window.setTimeout(() => setHtml(result.html), 120);
    return () => window.clearTimeout(id);
  }, [result.html]);

  const mark = (docNode: Document | null | undefined, key: string) => docNode?.querySelectorAll<HTMLElement>('[data-sec]').forEach((n) => n.classList.toggle('sel', ownerOf(n.dataset.sec ?? '') === key));
  useEffect(() => { mark(frame.current?.contentDocument, open); }, [open, html]);

  const onFrameLoad = () => {
    const f = frame.current;
    const docNode = f?.contentDocument;
    if (f === null || docNode === null || docNode === undefined) return;
    mark(docNode, open);
    docNode.addEventListener('click', (e) => {
      e.preventDefault();
      const node = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-sec]');
      if (node === null || node === undefined) return;
      const key = ownerOf(node.dataset.sec ?? '');
      setOpen(key);
      mark(docNode, key);
      window.setTimeout(() => document.querySelector(`[data-section="${key}"]`)?.scrollIntoView({ block: 'start' }), 0);
    });
    const fit = () => { f.style.height = `${Math.max(600, docNode.documentElement.scrollHeight + 10)}px`; };
    fit();
    docNode.querySelectorAll('img').forEach((i) => i.addEventListener('load', fit));
    void docNode.fonts?.ready.then(fit);
  };

  const edit: Edit = (change) => {
    const next = structuredClone(doc);
    const k = next[kind];
    change(k, k.designs[k.design]);
    onDoc(next);
  };
  const pickImage: PanelCtx['pickImage'] = (maxSide, type, done) => {
    pending.current = { maxSide, type, done };
    fileInput.current?.click();
  };
  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const job = pending.current;
    e.target.value = '';
    if (file === undefined || job === null) return;
    readImageFile(file, job.maxSide, job.type).then(job.done).catch(() => onToast('Obrázek se nepodařilo načíst.'));
  };
  const [logoPicker, setLogoPicker] = useState(false);
  const setLogo = (logo: string | null) => setLogoOpts({ logo });
  /** Logo, its size and the name beside it are one choice for all four e-mails. */
  const setLogoOpts = (opts: Partial<Pick<KindDesign, 'logo' | 'logoH' | 'logoName'>>) => {
    const next = structuredClone(doc);
    for (const k of KIND_IDS) Object.assign(next[k], opts);
    onDoc(next);
  };
  const logoGroup = (
    <Group title="Logo">
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
        <Button variant="outlined" onClick={() => setLogoPicker(true)} sx={TARGET_SX}>Vybrat z knihovny</Button>
        <Button variant="text" onClick={() => pickImage(400, 'image/png', (url) => setLogo(url))} sx={TARGET_SX}>{kd.logo ? 'Nahrát jiné' : 'Nahrát logo'}</Button>
        {kd.logo ? <Button onClick={() => setLogo(null)} sx={TARGET_SX}>Odstranit</Button> : null}
      </Box>
      {kd.logo ? (
        <>
          <RangeRow label="Velikost" value={kd.logoH ?? LOGO_H} min={20} max={120} onChange={(n) => setLogoOpts({ logoH: n })} onReset={() => setLogoOpts({ logoH: LOGO_H })} resetLabel="Původní velikost" />
          <Seg label="Název ordinace" items={[['hide', 'Jen logo'], ['beside', 'Název vedle'], ['below', 'Název pod']] as const} value={kd.logoName ?? 'hide'} onPick={(v) => setLogoOpts({ logoName: v })} />
          <Hint>Název ordinace se bere z Údajů ordinace. Když ho logo už obsahuje, nechte „Jen logo“.</Hint>
        </>
      ) : <Hint>Bez loga se ukáže název ordinace (z Údajů ordinace) písmem motivu.</Hint>}
      <Hint>Logo platí pro všechny motivy i všechny čtyři e-maily. Knihovnu log spravujete v Údajích ordinace.</Hint>
      <LogoPickerDialog open={logoPicker} onClose={() => setLogoPicker(false)} onPick={(url) => setLogo(url)} />
    </Group>
  );

  const ctx: PanelCtx = { kind, kd, motif, edit, fontBase: result.fontBase, btnDef: result.btnDef, pickImage };

  const test = useMutation({
    mutationFn: async () => {
      const ready = await buildTemplate(kind, {
        doc, clinic: info, stepOffsets, origin: window.location.origin, images, upload: validityApi.uploadAsset,
      });
      return validityApi.testSend(
        { id: null, offsetDays: now, enabled: true, subject: ready.subject, bodyHtml: ready.bodyHtml },
        undefined, undefined,
        { kind, subject: ready.subject, html: ready.html ?? '', plan: ready.plan ?? [] },
      );
    },
    onSuccess: (r) => onToast(`Zkušební e-mail odeslán na ${r.sentTo}.`),
  });

  /* Only what the e-mail shows counts; the footer's hours block uses the opening hours without a chip. */
  const shownSections = Object.fromEntries(Object.entries(motif.sections).filter(([, sec]) => sec.show !== false));
  const usesHours = motif.sections.footer !== undefined && motif.sections.footer.show !== false;
  /* The header writes the clinic's name itself when there is no logo, or when the name stands beside or below it. */
  const headerNames = motif.sections.header?.show !== false && (!kd.logo || (kd.logoName ?? 'hide') !== 'hide');
  const missing = missingClinicFields(JSON.stringify(shownSections) + motif.subject + (usesHours ? '{{klinika.hodiny}}' : '') + (headerNames ? '{{klinika.nazev}}' : ''), clinic, info);
  const fillClinic = () => { if (mayFill) setFilling(missing); };

  const sectionKeys = MOTIFS[kd.design].sections.filter((s) => s.key !== 'button');
  const motifCards = (Object.entries(MOTIFS) as Array<[MotifId, (typeof MOTIFS)[MotifId]]>);

  const controls = (
    <Box sx={{ minWidth: 0 }}>
      <Typography sx={{ fontWeight: 700, mt: 0.5 }}>Všeobecné nastavení</Typography>
      <Typography variant="body2" sx={MUTED_SX}>{`Platí pro celý e-mail „${KIND_ABOUT[kind]}“.`}</Typography>

      <Disclosure id="g-motiv" open={open === 'g-motiv'} onToggle={() => setOpen(open === 'g-motiv' ? '' : 'g-motiv')} head={<><Swatch color={motif.colors.accent} />{`Motiv – ${MOTIFS[kd.design].name}`}</>}>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(4, 1fr)' }, gap: 1 }}>
          {motifCards.map(([id, ds]) => (
            <Box
              key={id}
              component="button"
              type="button"
              aria-pressed={kd.design === id}
              onClick={() => edit((k) => { k.design = id; })}
              sx={{ textAlign: 'left', p: 0, border: 2, borderColor: kd.design === id ? 'primary.main' : 'divider', borderRadius: 2, overflow: 'hidden', cursor: 'pointer', bgcolor: 'background.paper', color: 'text.primary', minHeight: 44 }}
            >
              <Box sx={{ height: 58, display: 'flex', alignItems: 'flex-end', p: '6px 8px', color: '#ffffff', fontSize: 17, lineHeight: 1, textShadow: '0 1px 6px rgba(0,0,0,.6)' }} style={{ backgroundImage: `linear-gradient(0deg,${ds.colors.ink}cc,transparent),url(${ds.photo})`, backgroundSize: 'cover', backgroundPosition: 'center', fontFamily: ds.fonts.head }}>Aa</Box>
              <Typography component="b" sx={{ display: 'block', px: 1, pt: 0.75, fontSize: 13 }}>{ds.name}</Typography>
              <Typography component="span" sx={{ display: 'block', px: 1, pb: 1, fontSize: 11, color: 'text.secondary' }}>{ds.tag}</Typography>
            </Box>
          ))}
        </Box>
        <Hint>Další motivy se sem doplní samy, jakmile je přidáme do systému.</Hint>
        <Button variant="outlined" onClick={() => { onDoc(copyLookToAll(doc, kind)); onToast('Vzhled je teď stejný ve všech čtyřech e-mailech. Texty zůstaly každému vlastní.'); }} sx={{ ...TARGET_SX, mt: 1.5 }}>
          Použít stejný vzhled pro všechny
        </Button>
      </Disclosure>

      <Disclosure id="g-subject" open={open === 'g-subject'} onToggle={() => setOpen(open === 'g-subject' ? '' : 'g-subject')} head="Předmět a náhled v e-mailové schránce">
        <Group title="Předmět e-mailu">
          <RichField key={`${kind}-${kd.design}-subject`} label="Předmět e-mailu" value={motif.subject} accent={motif.colors.accent} onChange={(v) => edit((_, m) => { m.subject = v; })} />
          {SUBJECT_DATE[kind] !== undefined ? (
            <Box sx={{ mt: 1.5 }}>
              <Typography variant="body2" sx={{ mb: 0.75 }}>Datum konce platnosti v předmětu</Typography>
              <Seg label="Datum konce platnosti v předmětu" items={[['on', 'S datem'], ['off', 'Bez data']] as const} value={kd.subjectDate === false ? 'off' : 'on'} onPick={(v) => edit((k) => { k.subjectDate = v === 'on'; })} />
              <Hint>{subjectHasOwnDate(kd) ? 'Datum už máte přímo v textu předmětu, podruhé se nepřidá.' : `Pacient uvidí: ${result.subject}`}</Hint>
            </Box>
          ) : null}
        </Group>
        <Group title="Text náhledu v schránce">
          <Hint>Šedý řádek, který pacient vidí v seznamu e-mailů hned za předmětem.</Hint>
          <Box sx={{ mt: 0.75 }}>
            <RichField key={`${kind}-${kd.design}-pre`} label="Text náhledu v schránce" value={motif.preheader} accent={motif.colors.accent} onChange={(v) => edit((_, m) => { m.preheader = v; })} />
          </Box>
        </Group>
      </Disclosure>

      <Disclosure id="g-brand" open={open === 'g-brand'} onToggle={() => setOpen(open === 'g-brand' ? '' : 'g-brand')} head={<><Swatch color={motif.colors.paper} />Barvy a ikonky celého e-mailu</>}>
        <Group title="Základní barvy">
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            <ColorField label="Okolí" value={motif.colors.page} onChange={(v) => edit((_, m) => { m.colors.page = v; })} />
            <ColorField label="Papír" value={motif.colors.paper} onChange={(v) => edit((_, m) => { m.colors.paper = v; })} />
            <ColorField label="Text" value={motif.colors.ink} onChange={(v) => edit((_, m) => { m.colors.ink = v; })} />
            <ColorField label="Zvýraznění" value={motif.colors.accent} onChange={(v) => edit((_, m) => { m.colors.accent = v; })} />
            <ColorField label="Tlumený text" value={motif.colors.muted} onChange={(v) => edit((_, m) => { m.colors.muted = v; })} />
          </Box>
          <Hint>Každá část si níže může nastavit vlastní barvy – tyto jsou pro ni výchozí.</Hint>
        </Group>
        <Group title="Ikonky – výchozí styl">
          <Seg label="Výchozí styl ikonek" items={Object.entries(ICON_STYLES) as Array<[IconStyle, string]>} value={motif.iconStyle} onPick={(v) => edit((_, m) => { m.iconStyle = v; })} />
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1 }}>
            <ColorField label="Barva ikonek" value={motif.iconColor ?? motif.colors.accent} onChange={(v) => edit((_, m) => { m.iconColor = v; })} />
            {motif.iconColor ? <Button variant="outlined" onClick={() => edit((_, m) => { m.iconColor = null; })} sx={TARGET_SX}>Jako zvýraznění</Button> : null}
          </Box>
          <Hint>Profesionální sada Phosphor (42 ikonek), vyrobená jako ostrá PNG – zobrazí ji každý e-mailový program.</Hint>
        </Group>
      </Disclosure>

      <Typography sx={{ fontWeight: 700, mt: 3 }}>Části e-mailu</Typography>
      <Typography variant="body2" sx={MUTED_SX}>Každá část má pohromadě rozložení, barvy, písmo, ikonky, obrázky i texty. Klepněte na část i v náhledu.</Typography>
      {sectionKeys.map((s) => {
        const cs = motif.sections[s.key];
        if (cs === undefined) return null;
        const shown = cs.show !== false;
        return (
          <Disclosure
            key={s.key}
            id={s.key}
            open={open === s.key}
            onToggle={() => setOpen(open === s.key ? '' : s.key)}
            head={<><Swatch color={cs.bg} />{s.label}</>}
            extra={(
              <FormControlLabel
                sx={{ m: 0, pr: 1, minHeight: 48, flex: 'none' }}
                label={<Typography sx={{ fontSize: 12.5 }}>zobrazit</Typography>}
                control={<Switch size="small" checked={shown} onChange={(e) => edit((_, m) => { const sec = m.sections[s.key]; if (sec) sec.show = e.target.checked; })} slotProps={{ input: { 'aria-label': `Zobrazit část ${s.label}` } }} />}
              />
            )}
          >
            {s.key === 'header' ? logoGroup : null}
            {s.key === 'footer' && mapState.state === 'ok' ? (
              <Hint>{`Mapa: skutečná mapa z OpenStreetMap pro „${mapState.label}“. Když se změní adresa ordinace, vyrobí se nová sama.`}</Hint>
            ) : null}
            <SectionBody ctx={ctx} secKey={s.key} />
          </Disclosure>
        );
      })}
    </Box>
  );

  const previewTools = (
    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center', mb: 1 }}>
      <Seg label="Zařízení" items={[[false, 'Počítač'], [true, 'Telefon']]} value={mobile} onPick={setMobile} />
      <Seg label="Režim" items={[[false, 'Světlý režim'], [true, 'Tmavý režim']]} value={darkMode} onPick={setDarkMode} />
      <Seg label="Pacient" items={[['M', 'Pán Novák'], ['F', 'Paní Nováková']]} value={gender} onPick={setGender} />
      {options.length > 1 ? <Seg label="Kolik dní" items={options.map((o) => [o, dayLabel(o)] as const)} value={now} onPick={(o) => setDays((d) => ({ ...d, [kind]: o }))} /> : null}
    </Box>
  );

  const initials = info.name.split(/\s+/).map((w) => w[0] ?? '').join('').slice(0, 2).toUpperCase() || '?';
  const avatar = images.monogram(initials, motif.colors.accent, '#ffffff', MOTIFS[kd.design].fonts.mono);
  const preview = (
    <Box sx={{ minWidth: 0, ...(desktop ? { position: 'sticky', top: 0, alignSelf: 'start' } : {}) }}>
      {previewTools}
      <Box
        data-testid="inbox-line"
        title="Takto e-mail vypadá v seznamu e-mailů (např. Gmail)"
        sx={{ display: 'flex', gap: 1.5, alignItems: 'center', borderRadius: 2, px: 1.5, py: 1, mb: 1, fontSize: 13, ...(darkMode ? { bgcolor: '#1f1f1f', color: '#e3e3e3' } : { bgcolor: '#ffffff', color: '#202124', border: 1, borderColor: 'divider' }) }}
      >
        <Box sx={{ width: 36, height: 36, borderRadius: '50%', flex: 'none', backgroundSize: 'cover' }} style={{ backgroundImage: `url(${avatar})` }} />
        <Box sx={{ overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', flex: 1, minWidth: 0 }}>
          <b><WithMissing text={info.name === '' ? missingText('name') : info.name} /></b><br /><b><WithMissing text={result.subject} /></b> <Box component="span" sx={{ opacity: 0.65 }}>– <WithMissing text={result.preheader} /></Box>
        </Box>
        <Box component="span" sx={{ opacity: 0.6 }}>9:41</Box>
      </Box>
      <Box sx={{ overflow: 'auto', height: desktop ? 'calc(100dvh - 330px)' : '70dvh', minHeight: 420, borderRadius: 2, bgcolor: 'action.hover', display: 'flex', justifyContent: 'center' }}>
        <iframe
          ref={frame}
          title="Náhled e-mailu"
          sandbox="allow-same-origin"
          srcDoc={html}
          onLoad={onFrameLoad}
          style={{ border: 0, background: '#e9e9e7', width: '100%', maxWidth: mobile ? 390 : 760, minHeight: 600, flex: 'none' }}
        />
      </Box>
      <Typography variant="caption" sx={{ ...MUTED_SX, display: 'block', mt: 0.5 }}>Klepněte na část e-mailu v náhledu – otevře se její nastavení.</Typography>
      {missing.length > 0 ? (
        <Alert severity="error" sx={{ mt: 1 }} data-testid="clinic-data-missing">
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>V e-mailu chybí:</Typography>
          <Stack spacing={0.5}>
            {CLINIC_FIELDS.filter((f) => missing.includes(f.field)).map((f) => (mayFill ? (
              <Button key={f.field} size="small" color="error" onClick={fillClinic} sx={{ ...TARGET_SX, justifyContent: 'flex-start', textAlign: 'left' }}>{`${f.missing} – doplnit`}</Button>
            ) : (
              <Typography key={f.field} variant="body2">{f.missing}</Typography>
            )))}
            {!mayFill ? <Typography variant="body2" sx={{ mt: 0.5 }}>Doplnit je může majitel nebo správce v Údajích ordinace.</Typography> : null}
          </Stack>
        </Alert>
      ) : null}
      {usesHours ? <MapNotice state={mapState} mayFill={mayFill} onRetry={retryMap} onFix={() => setFilling(['address'])} /> : null}
      {test.error != null ? <Alert severity="error" sx={{ mt: 1 }}>{errorText(test.error, t)}</Alert> : null}
      <Button variant="outlined" disabled={test.isPending} onClick={() => test.mutate()} sx={{ ...TARGET_SX, mt: 1.5 }}>
        {test.isPending ? 'Připravuji a odesílám…' : 'Poslat zkušební e-mail'}
      </Button>
    </Box>
  );

  return (
    <Stack spacing={2}>
      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>
        <ToggleButtonGroup exclusive value={kind} onChange={(_, v: KindId | null) => { if (v !== null) setKind(v); }} aria-label="Který e-mail" sx={{ flexWrap: 'wrap' }}>
          {KIND_IDS.map((k) => (
            <ToggleButton key={k} value={k} sx={{ minHeight: 44, px: 2, textTransform: 'none', fontWeight: 650 }}>
              {KIND_TAB[k]}
              {errors[`template.${k}`] !== undefined ? <Box component="span" sx={{ color: 'error.main', ml: 0.75 }}>!</Box> : null}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <Button variant="outlined" onClick={() => setResetting(true)} sx={{ ...TARGET_SX, ml: 'auto' }}>Vrátit původní</Button>
      </Box>
      <Typography variant="body2" sx={MUTED_SX}>{KIND_ABOUT[kind]}. Mezi e-maily můžete přepínat – každý má vlastní texty.</Typography>
      {errors[`template.${kind}`] !== undefined ? <Alert severity="warning">{errors[`template.${kind}`]}</Alert> : null}

      <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: desktop ? 'minmax(380px, 460px) minmax(0, 1fr)' : 'minmax(0, 1fr)', alignItems: 'start' }}>
        {controls}
        {preview}
      </Box>

      <input ref={fileInput} type="file" accept="image/*" hidden onChange={onFile} data-testid="designer-file" />

      {resetting ? (
        <Dialog open onClose={() => setResetting(false)} aria-labelledby="designer-reset-title" fullWidth maxWidth="xs">
          <DialogTitle id="designer-reset-title">{`Vrátit původní vzhled e-mailu „${KIND_TAB[kind]}“?`}</DialogTitle>
          <DialogContent><DialogContentText>Všechny vaše úpravy tohoto e-mailu se zahodí a vrátí se výchozí motivy a texty. Ostatní e-maily zůstanou.</DialogContentText></DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={() => setResetting(false)} sx={TARGET_SX}>Ponechat</Button>
            <Button variant="contained" onClick={() => { onDoc({ ...doc, [kind]: { ...freshKind(kind, doc[kind].logo), logoH: doc[kind].logoH, logoName: doc[kind].logoName } }); setResetting(false); }} sx={TARGET_SX}>Vrátit původní</Button>
          </DialogActions>
        </Dialog>
      ) : null}

      {filling !== null ? (
        <ClinicDataDialog fields={filling} onClose={() => setFilling(null)} onSaved={(message) => { setFilling(null); onToast(message ?? 'Údaje ordinace uloženy.'); }} />
      ) : null}
    </Stack>
  );
}
