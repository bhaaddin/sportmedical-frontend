/*
 * The e-mail designer: a set of e-mails (`EmailSet`), each with a look, colours, icons, texts and buttons, and next to it
 * the e-mail drawn exactly as it will be sent. The validity reminders and the e-mails about an appointment are edited in
 * this one screen. The state lives in the page (`doc`), this component only edits copies.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, FormControlLabel, Stack, Switch, ToggleButton, ToggleButtonGroup, Typography, useTheme,
} from '@mui/material';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { usePermission } from '../../../../auth/usePermission';
import type { PublicClinic } from '../../../../api/clinicSettings';
import { errorText } from '../../../../components/booking/errorText';
import { useIsDesktop } from '../../../../layout/useDevice';
import { MUTED_SX, TARGET_SX } from '../../../../ui/shelf';
import { ClinicDataDialog } from '../ClinicDataDialog';
import { LogoPickerDialog } from '../../../../components/brand/LogoPickerDialog';
import { CLINIC_FIELDS, MISSING_STYLE, missingClinicFields, missingText, splitMissing } from '../clinicGaps';
import type { ClinicField } from '../clinicGaps';
import { createBrowserImages, readImageFile } from './browserImages';
import { clinicInfoOf } from './clinicInfo';
import type { ClinicExtra, Gender } from './clinicInfo';
import { ColorField, Disclosure, FieldLabel, Group, Hint, PlaceholderContext, RangeRow, RichField, Seg, Swatch } from './controls';
import { ICON_STYLES, LOGO_H, motifOf } from './designModel';
import type { IconStyle, MotifState } from './designModel';
import type { AnyDesign, AnyDoc, EmailSet } from './emailSet';
import { ICON_DATA } from './iconData';
import { ensureMap, mapStateFor } from './realMap';
import type { MapState } from './realMap';
import { mapOutcomeText } from '../refreshMap';
import { SectionBody } from './sectionPanels';
import type { Edit, PanelCtx } from './sectionPanels';

export interface EmailDesignerProps {
  set: EmailSet;
  doc: AnyDoc;
  onDoc: (doc: AnyDoc) => void;
  /** The e-mail that is open first. */
  initialKind?: string;
  clinic: PublicClinic | undefined;
  /** The town and parking text of Údaje ordinace. */
  extra?: ClinicExtra;
  errors: Record<string, string>;
  onToast: (text: string) => void;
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
    ? `Adresa ordinace není nastavená. V náhledu je jen ukázka mapy; odeslaný e-mail bude bez mapy, adresy a tlačítka Navigovat. Ostatní (hodiny, parkování, kontakty) zůstává.${mayFill ? '' : ' Adresu doplní majitel nebo správce v Údajích ordinace.'}`
    : mapOutcomeText(state).text;
  return (
    <Alert severity="warning" sx={{ mt: 1 }} data-testid="map-notice">
      <Typography variant="body2">{text}</Typography>
      {retry !== null || fix !== null ? <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1 }}>{retry}{fix}</Box> : null}
    </Alert>
  );
}

export function EmailDesigner({ set, doc, onDoc, initialKind, clinic, extra, errors, onToast }: EmailDesignerProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const desktop = useIsDesktop();
  const mayFill = usePermission('settings.clinic.manage');
  const info = useMemo(() => clinicInfoOf(clinic, extra), [clinic, extra]);

  const [kind, setKind] = useState(initialKind !== undefined && set.kinds.includes(initialKind) ? initialKind : set.kinds[0]!);
  const [mobile, setMobile] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [gender, setGender] = useState<Gender>('M');
  const [cases, setCases] = useState<Record<string, number>>({});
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

  const kd = doc[kind]!;
  const motif: MotifState = motifOf(kd);
  const looks = set.motifs(kind);
  const look = looks[kd.design]!;
  const options = set.cases(kind);
  const now = options.some(([value]) => value === cases[kind]) ? cases[kind]! : set.defaultCase(kind);

  const outline = theme.palette.primary.main;
  const result = useMemo(() => {
    void tick; // a finished picture asks for a new drawing
    return set.draw(kind, kd, { gender, which: now, info, images, dark: darkMode, outline });
  }, [set, kind, kd, gender, now, info, images, darkMode, outline, tick]);

  // The preview is replaced a moment after the last change, so typing is never held up by drawing the e-mail.
  useEffect(() => {
    const id = window.setTimeout(() => setHtml(result.html), 120);
    return () => window.clearTimeout(id);
  }, [result.html]);

  const mark = (docNode: Document | null | undefined, key: string) => docNode?.querySelectorAll<HTMLElement>('[data-sec]').forEach((n) => n.classList.toggle('sel', set.ownerOf(n.dataset.sec ?? '', kind) === key));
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
      const key = set.ownerOf(node.dataset.sec ?? '', kind);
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
    const k = next[kind]!;
    change(k, motifOf(k));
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
  /** Logo, its size and the name beside it are one choice, for all e-mails of the set or for this one. */
  const setLogoOpts = (opts: Partial<Pick<AnyDesign, 'logo' | 'logoH' | 'logoName'>>, everywhere = set.logoPerKind !== true) => {
    const next = structuredClone(doc);
    for (const k of everywhere ? set.kinds : [kind]) Object.assign(next[k]!, opts);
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
      {set.logoPerKind === true ? (
        <>
          <Hint>Logo platí pro tento e-mail, protože úvod má v každém jinou barvu. Knihovnu log spravujete v Údajích ordinace.</Hint>
          <Button variant="outlined" onClick={() => { setLogoOpts({ logo: kd.logo, logoH: kd.logoH ?? LOGO_H, logoName: kd.logoName ?? 'hide' }, true); onToast('Logo je teď stejné ve všech čtyřech e-mailech.'); }} sx={{ ...TARGET_SX, mt: 1 }}>Použít logo ve všech čtyřech e-mailech</Button>
        </>
      ) : <Hint>Logo platí pro všechny motivy i všechny čtyři e-maily. Knihovnu log spravujete v Údajích ordinace.</Hint>}
      <LogoPickerDialog open={logoPicker} onClose={() => setLogoPicker(false)} onPick={(url) => setLogo(url)} />
    </Group>
  );

  const showCase = (which: number | undefined) => {
    if (which !== undefined && which !== now && options.some(([value]) => value === which)) setCases((c) => ({ ...c, [kind]: which }));
  };
  const ctx: PanelCtx = { set, kind, kd, motif, edit, fontBase: result.fontBase, btnDef: result.btnDef, pickImage, showField: (secKey, field) => showCase(set.caseOfField?.(secKey, field, kind)) };

  const test = useMutation({
    mutationFn: () => set.testSend(kind, { gender, which: now, info, images }),
    onSuccess: (r) => onToast(`Zkušební e-mail odeslán na ${r.sentTo}.`),
  });

  /* Only what the e-mail shows counts; the footer's hours block uses the opening hours without a chip. */
  const shownSections = Object.fromEntries(Object.entries(motif.sections).filter(([, sec]) => sec.show !== false));
  const usesHours = motif.sections.footer !== undefined && motif.sections.footer.show !== false;
  /* The header writes the clinic's name itself when there is no logo, or when the name stands beside or below it. */
  const headerNames = motif.sections.header?.show !== false && (!kd.logo || (kd.logoName ?? 'hide') !== 'hide');
  const missing = missingClinicFields(JSON.stringify(shownSections) + motif.subject + Object.values(motif.subjects ?? {}).join(' ') + (usesHours ? '{{klinika.hodiny}}' : '') + (headerNames ? '{{klinika.nazev}}' : ''), clinic, info);
  const fillClinic = () => { if (mayFill) setFilling(missing); };

  const sectionKeys = look.sections.filter((s) => set.ownerOf(s.key, kind) === s.key);
  const motifCards = Object.entries(looks);
  /** Opening a part that is not always sent shows the preview in which it is. */
  const openSection = (key: string) => {
    setOpen(key);
    showCase(set.caseOf?.(key, kind));
  };

  const controls = (
    <Box sx={{ minWidth: 0 }}>
      <Typography sx={{ fontWeight: 700, mt: 0.5 }}>Všeobecné nastavení</Typography>
      <Typography variant="body2" sx={MUTED_SX}>{`Platí pro celý e-mail „${set.about[kind]}“.`}</Typography>

      <Disclosure id="g-motiv" open={open === 'g-motiv'} onToggle={() => setOpen(open === 'g-motiv' ? '' : 'g-motiv')} head={<><Swatch color={motif.colors.accent} />{`Motiv – ${look.name}`}</>}>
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
        {set.copyLook !== undefined ? (
          <Button variant="outlined" onClick={() => { onDoc(set.copyLook!.run(doc, kind)); onToast(set.copyLook!.done); }} sx={{ ...TARGET_SX, mt: 1.5 }}>
            {set.copyLook.label}
          </Button>
        ) : null}
      </Disclosure>

      <Disclosure id="g-subject" open={open === 'g-subject'} onToggle={() => setOpen(open === 'g-subject' ? '' : 'g-subject')} head="Předmět a náhled v e-mailové schránce">
        <Group title="Předmět e-mailu">
          {(set.subjects?.(kind) ?? [{ key: null, label: 'Předmět e-mailu', which: undefined }]).map(({ key, label, which }) => (
            <Box key={`${kind}-${kd.design}-subject-${key ?? ''}`} onFocusCapture={() => showCase(which)} sx={which === undefined ? undefined : { mb: 1 }}>
              {which === undefined ? null : <FieldLabel>{label}</FieldLabel>}
              <RichField
                label={label}
                value={key === null ? motif.subject : (motif.subjects?.[key] ?? '')}
                accent={motif.colors.accent}
                onChange={(v) => edit((_, m) => { if (key === null) m.subject = v; else m.subjects = { ...m.subjects, [key]: v }; })}
              />
            </Box>
          ))}
          {set.subjectExtra?.(kind, kd, result.subject, (change) => edit((k) => change(k)))}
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
          <Hint>{`Profesionální sada Phosphor (${Object.keys(ICON_DATA).length} ikonek), vyrobená jako ostrá PNG – zobrazí ji každý e-mailový program.`}</Hint>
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
            onToggle={() => (open === s.key ? setOpen('') : openSection(s.key))}
            head={<><Swatch color={cs.bg} />{s.label}</>}
            extra={set.locked?.(s.key, kind) === true ? <Typography sx={{ ...MUTED_SX, fontSize: 12.5, pr: 1.5, flex: 'none' }}>vždy zobrazeno</Typography> : (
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
      {set.patient === false ? null : <Seg label="Pacient" items={[['M', 'Pán Novák'], ['F', 'Paní Nováková']]} value={gender} onPick={setGender} />}
      {options.length > 1 ? <Seg label={set.caseLabel} items={options} value={now} onPick={(o) => setCases((d) => ({ ...d, [kind]: o }))} /> : null}
    </Box>
  );

  const initials = info.name.split(/\s+/).map((w) => w[0] ?? '').join('').slice(0, 2).toUpperCase() || '?';
  const avatar = images.monogram(initials, motif.colors.accent, '#ffffff', look.fonts.mono);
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
    <PlaceholderContext value={set.placeholders}>
    <Stack spacing={2}>
      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>
        <ToggleButtonGroup exclusive value={kind} onChange={(_, v: string | null) => { if (v !== null) setKind(v); }} aria-label="Který e-mail" sx={{ flexWrap: 'wrap' }}>
          {set.kinds.map((k) => (
            <ToggleButton key={k} value={k} sx={{ minHeight: 44, px: 2, textTransform: 'none', fontWeight: 650 }}>
              {set.tab[k]}
              {errors[`template.${k}`] !== undefined ? <Box component="span" sx={{ color: 'error.main', ml: 0.75 }}>!</Box> : null}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <Button variant="outlined" onClick={() => setResetting(true)} sx={{ ...TARGET_SX, ml: 'auto' }}>Vrátit původní</Button>
      </Box>
      <Typography variant="body2" sx={MUTED_SX}>{set.about[kind]}. Mezi e-maily můžete přepínat – každý má vlastní texty.</Typography>
      {errors[`template.${kind}`] !== undefined ? <Alert severity="warning">{errors[`template.${kind}`]}</Alert> : null}

      <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: desktop ? 'minmax(380px, 460px) minmax(0, 1fr)' : 'minmax(0, 1fr)', alignItems: 'start' }}>
        {controls}
        {preview}
      </Box>

      <input ref={fileInput} type="file" accept="image/*" hidden onChange={onFile} data-testid="designer-file" />

      {resetting ? (
        <Dialog open onClose={() => setResetting(false)} aria-labelledby="designer-reset-title" fullWidth maxWidth="xs">
          <DialogTitle id="designer-reset-title">{`Vrátit původní vzhled e-mailu „${set.tab[kind]}“?`}</DialogTitle>
          <DialogContent><DialogContentText>Všechny vaše úpravy tohoto e-mailu se zahodí a vrátí se výchozí motivy a texty. Ostatní e-maily zůstanou.</DialogContentText></DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={() => setResetting(false)} sx={TARGET_SX}>Ponechat</Button>
            <Button variant="contained" onClick={() => { onDoc({ ...doc, [kind]: { ...set.fresh(kind, kd.logo), logoH: kd.logoH, logoName: kd.logoName } }); setResetting(false); }} sx={TARGET_SX}>Vrátit původní</Button>
          </DialogActions>
        </Dialog>
      ) : null}

      {filling !== null ? (
        <ClinicDataDialog fields={filling} onClose={() => setFilling(null)} onSaved={(message) => { setFilling(null); onToast(message ?? 'Údaje ordinace uloženy.'); }} />
      ) : null}
    </Stack>
    </PlaceholderContext>
  );
}
