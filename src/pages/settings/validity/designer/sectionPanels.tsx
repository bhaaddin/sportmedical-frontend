/*
 * The panel of one section of the e-mail (Rozložení, Barvy, Velikost písma, Ikonky, Obrázek a pozadí, Texty) and of the
 * one button the e-mail has. Every control edits a copy of the design through `edit` and nothing else.
 */
import { Box, Button, Checkbox, FormControlLabel, Typography } from '@mui/material';
import { TARGET_SX } from '../../../../ui/shelf';
import { mixHex } from './colorMath';
import { ColorField, FieldLabel, Group, Hint, IconPicker, RangeRow, RichField, Seg } from './controls';
import {
  BOOKED_ICON_SLOT, FIELD_LABEL, ICON_SLOT, ICON_STYLES, MULTILINE_FIELDS,
} from './designModel';
import type { ButtonOpts, IconStyle, MotifState, SectionState, ShadowId } from './designModel';
import type { AnyDesign, ButtonSlot, EmailSet } from './emailSet';
import { fxOf } from './emailRender';
import type { ButtonDefaults } from './emailRender';

export type Edit = (change: (kd: AnyDesign, motif: MotifState) => void) => void;

export interface PanelCtx {
  set: EmailSet;
  kind: string;
  kd: AnyDesign;
  motif: MotifState;
  edit: Edit;
  fontBase: Record<string, { head: number; body: number }>;
  btnDef: Record<string, ButtonDefaults>;
  /** Shows the preview in which this text can be seen. */
  showField: (secKey: string, field: string) => void;
  pickImage: (maxSide: number, type: 'image/jpeg' | 'image/png', onDone: (dataUrl: string) => void) => void;
}

const SHADOWS: ReadonlyArray<readonly [ShadowId, string]> = [['none', 'Bez efektu'], ['soft', 'Měkký stín'], ['glow', 'Záře'], ['lift', 'Vznášení'], ['3d', 'Plastické 3D']];
const SHADOW_HINT: Record<string, string> = {
  soft: 'Měkký stín pod tlačítkem – jemně ho nadzvedne.',
  glow: 'Světelná záře okolo – tlačítko „svítí“.',
  lift: 'Dlouhý rozmazaný stín – tlačítko se vznáší nad e-mailem.',
  '3d': 'Pevná hrana dole jako u skutečného tlačítka – funguje v každém e-mailovém programu.',
};

/** One text of a section as a rich field. */
function TextField({ ctx, secKey, field }: { ctx: PanelCtx; secKey: string; field: string }) {
  const { set, kind, kd, motif, edit } = ctx;
  const label = set.fieldLabel?.[`${kind}:${secKey}.${field}`] ?? set.fieldLabel?.[`${secKey}.${field}`] ?? set.fieldLabel?.[field] ?? FIELD_LABEL[field] ?? field;
  const value = motif.sections[secKey]?.fields[field] ?? '';
  return (
    <Box onFocusCapture={() => ctx.showField(secKey, field)}>
      <FieldLabel>{label}</FieldLabel>
      <RichField
        key={`${kind}-${kd.design}-${secKey}-${field}`}
        label={label}
        value={value}
        multiline={MULTILINE_FIELDS.has(field)}
        accent={motif.colors.accent}
        onChange={(html) => edit((_, m) => { const s = m.sections[secKey]; if (s) s.fields[field] = html; })}
      />
    </Box>
  );
}

/** The one button of the e-mail ("Vybrat termín" in the dates card, "Navigovat" in the footer share one set of settings). */
function ButtonPanel({ ctx, slot }: { ctx: PanelCtx; slot: ButtonSlot }) {
  const { section: secKey, title, textKey } = slot;
  const { motif, edit } = ctx;
  const cs = motif.sections[secKey];
  const def = ctx.btnDef[secKey];
  if (cs === undefined || def === undefined) return null;
  const b: ButtonOpts = cs.b ?? {};
  const v = <K extends keyof ButtonOpts>(key: K): NonNullable<ButtonOpts[K]> | undefined => (b[key] ?? (def as unknown as ButtonOpts)[key]) as NonNullable<ButtonOpts[K]> | undefined;
  const set = (patch: ButtonOpts) => edit((_, m) => { const s = m.sections[secKey]; if (s) s.b = { ...(s.b ?? {}), ...patch }; });
  const st = v('style');
  const wm = v('wmode') ?? 'auto';
  const color = v('color') ?? motif.colors.accent;
  const txtCol = b.text ?? (st === 'outline' || st === 'soft' ? color : st === 'gradient' ? '#ffffff' : def.text);
  const ef: ShadowId = v('shadow') ?? 'none';
  const fx = fxOf({ shadow: ef, fxOp: b.fxOp, fxBlur: b.fxBlur, fxY: b.fxY, fxSpread: b.fxSpread });
  const resetFx = { fxOp: null, fxBlur: null, fxY: null, fxSpread: null };
  const mx = def.maxW;
  const width = wm === 'full' ? mx : wm === 'px' ? Math.min(b.w ?? 280, mx) : 0;
  const widthText = (n: number) => (n === 0 ? 'podle textu' : n >= mx ? 'celá šířka' : `${n} px`);

  return (
    <Group title={title} className="grp-btn">
      {slot.optional ? (
        <FormControlLabel
          control={<Checkbox checked={cs.show !== false} onChange={(e) => edit((_, m) => { const s = m.sections[secKey]; if (s) s.show = e.target.checked; })} />}
          label="Zobrazit tlačítko"
          sx={{ minHeight: 44 }}
        />
      ) : null}
      <TextField ctx={ctx} secKey={secKey} field={textKey} />
      <FieldLabel>Styl</FieldLabel>
      <Seg label="Styl tlačítka" items={[['fill', 'Plné'], ['gradient', 'Přechod'], ['soft', 'Jemné'], ['outline', 'Obrys']]} value={st ?? 'fill'} onPick={(val) => set({ style: val })} />
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1 }}>
        <ColorField label="Barva tlačítka" value={color} onChange={(val) => set({ color: val })} />
        {st === 'gradient' ? <ColorField label="Druhá barva" value={v('color2') ?? motif.colors.ink} onChange={(val) => set({ color2: val })} /> : null}
        <ColorField label="Barva textu" value={txtCol} onChange={(val) => set({ text: val })} />
      </Box>
      <FieldLabel>Velikost</FieldLabel>
      <RangeRow label="Výška" value={v('h') ?? 56} min={32} max={84} onChange={(n) => set({ h: n })} />
      <RangeRow label="Písmo" value={v('fs') ?? 16} min={10} max={26} onChange={(n) => set({ fs: n })} />
      <RangeRow
        label="Šířka" value={width} min={0} max={mx} step={2} format={widthText}
        onChange={(n) => (n === 0 ? set({ wmode: 'auto' }) : n >= mx ? set({ wmode: 'full' }) : set({ wmode: 'px', w: Math.max(100, n) }))}
      />
      <Hint>Úplně vlevo = podle textu, úplně vpravo = na celou šířku.</Hint>
      {wm !== 'full' && !def.inline ? (
        <>
          <FieldLabel>Zarovnání</FieldLabel>
          <Seg label="Zarovnání tlačítka" items={[['left', '⟵ Vlevo'], ['center', 'Na střed'], ['right', 'Vpravo ⟶']]} value={(v('align') ?? 'left') as 'left' | 'center' | 'right'} onPick={(val) => set({ align: val })} />
        </>
      ) : null}
      <FieldLabel>Zaoblení rohů</FieldLabel>
      <RangeRow label="Rohy" value={v('r') ?? 0} min={0} max={42} onChange={(n) => set({ r: n })} />
      <FieldLabel>Písmo</FieldLabel>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        <Seg label="Tloušťka písma" items={[[400, 'Normální'], [600, 'Polotučné'], [800, 'Tučné']]} value={v('weight') ?? 600} onPick={(val) => set({ weight: val })} />
        <Seg label="Velká písmena" items={[[false, 'Aa'], [true, 'AA']]} value={!!v('upper')} onPick={(val) => set({ upper: val })} />
      </Box>
      <FieldLabel>Efekt</FieldLabel>
      <Seg label="Efekt tlačítka" items={SHADOWS} value={ef} onPick={(val) => set({ shadow: val, ...resetFx })} />
      {ef !== 'none' ? (
        <>
          {ef === '3d' ? (
            <>
              <RangeRow label="Výška hrany" value={fx.y} min={2} max={14} onChange={(n) => set({ fxY: n })} />
              <RangeRow label="Tmavost" value={fx.op} min={10} max={100} unit="%" onChange={(n) => set({ fxOp: n })} />
            </>
          ) : (
            <>
              <RangeRow label="Síla" value={fx.op} min={5} max={100} unit="%" onChange={(n) => set({ fxOp: n })} />
              <RangeRow label="Velikost" value={fx.blur} min={0} max={70} onChange={(n) => set({ fxBlur: n })} />
              <RangeRow label={ef === 'glow' ? 'Lem' : 'Rozšíření'} value={fx.spread} min={-20} max={24} onChange={(n) => set({ fxSpread: n })} />
              <RangeRow label="Posun dolů" value={fx.y} min={-10} max={44} onChange={(n) => set({ fxY: n })} />
            </>
          )}
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 0.5 }}>
            <Button variant="outlined" onClick={() => set(resetFx)} sx={TARGET_SX}>↺ Původní efekt</Button>
            <ColorField label="Barva efektu" value={b.scolor ?? (ef === '3d' ? mixHex(color, '#000000', 0.38) : color)} onChange={(val) => set({ scolor: val })} />
            {b.scolor ? <Button variant="outlined" onClick={() => set({ scolor: null })} sx={TARGET_SX}>Podle tlačítka</Button> : null}
          </Box>
          <Hint>{SHADOW_HINT[ef] ?? ''}</Hint>
        </>
      ) : null}
      <FieldLabel>Ikonka před textem</FieldLabel>
      <IconPicker label="Ikonka tlačítka" value={v('icon') ?? ''} color={txtCol} onPick={(name) => set({ icon: name })} />
      <Hint>Měkký stín, záři a vznášení ukáže Apple Mail, iPhone a Outlook.com; Gmail je vynechá a tlačítko zůstane čisté. Plastické 3D zobrazí každý program.</Hint>
    </Group>
  );
}

/** Everything one section of the e-mail can be set to. */
export function SectionBody({ ctx, secKey }: { ctx: PanelCtx; secKey: string }) {
  const { set, kind, kd, motif, edit } = ctx;
  const def = set.motifs(kind)[kd.design]?.sections.find((s) => s.key === secKey);
  const cs = motif.sections[secKey];
  if (def === undefined || cs === undefined) return null;
  const layouts = set.layouts[secKey];
  const buttons = set.buttons(secKey, kind);
  const buttonTexts = new Set(buttons.filter((b) => b.section === secKey).map((b) => b.textKey));
  const FL = layouts?.[cs.layout ?? 1];
  const mut = (change: (s: SectionState) => void) => edit((_, m) => { const s = m.sections[secKey]; if (s) change(s); });
  const base = ctx.fontBase[secKey] ?? { head: 30, body: 16 };
  const iconColor = cs.iconColor ?? motif.iconColor ?? motif.colors.accent;
  const slots = Object.entries(cs.icons).filter(([slot]) => FL === undefined || FL.icons.includes(slot));
  const m = cs.media ?? 'photo';
  const slotLabel = (slot: string) => (secKey === 'booked' && BOOKED_ICON_SLOT[slot] ? BOOKED_ICON_SLOT[slot] : (set.iconLabel?.[slot] ?? ICON_SLOT[slot] ?? 'Ikonka'));
  const texts = Object.keys(cs.fields).filter((fk) => (FL === undefined || FL.fields.includes(fk)) && !buttonTexts.has(fk));
  const hasPortrait = cs.portrait !== undefined && (FL === undefined || FL.portrait === true);
  const portraitChoice = cs.portrait === 'mono' || cs.portrait === 'none' ? cs.portrait : '__up';

  return (
    <>
      {layouts && FL ? (
        <Group title="Rozložení">
          <Seg label="Rozložení" items={Object.entries(layouts).map(([n, l]) => [Number(n), l.name] as const)} value={cs.layout ?? 1} onPick={(val) => mut((s) => { s.layout = val; })} />
          {secKey === 'footer' ? <Hint>Mapa se vyrobí z adresy ordinace, hodiny se berou z Údajů ordinace.</Hint> : null}
        </Group>
      ) : null}

      <Group title="Barvy">
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <ColorField label="Pozadí" value={cs.bg} onChange={(val) => mut((s) => { s.bg = val; })} />
          <ColorField label="Text" value={cs.fg} onChange={(val) => mut((s) => { s.fg = val; })} />
          <ColorField label="Tlumený text" value={cs.muted ?? motif.colors.muted} onChange={(val) => mut((s) => { s.muted = val; })} />
          {cs.card !== undefined ? <ColorField label="Karta" value={cs.card} onChange={(val) => mut((s) => { s.card = val; })} /> : null}
          {cs.btn !== undefined ? <ColorField label="Tlačítko" value={cs.btn} onChange={(val) => mut((s) => { s.btn = val; })} /> : null}
          {FL?.band && cs.band !== undefined ? <ColorField label="Pás / panel" value={cs.band} onChange={(val) => mut((s) => { s.band = val; })} /> : null}
        </Box>
        <Typography sx={{ fontSize: 11.5, fontWeight: 700, letterSpacing: 1, textTransform: 'uppercase', color: 'text.secondary', mt: 1.5, mb: 0.5 }}>V tmavém režimu</Typography>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <ColorField label="Pozadí" value={cs.dbg} onChange={(val) => mut((s) => { s.dbg = val; })} />
          <ColorField label="Text" value={cs.dfg} onChange={(val) => mut((s) => { s.dfg = val; })} />
          {cs.dcard !== undefined ? <ColorField label="Karta" value={cs.dcard} onChange={(val) => mut((s) => { s.dcard = val; })} /> : null}
        </Box>
      </Group>

      <Group title="Velikost písma">
        <RangeRow label="Nadpis" value={cs.headPx ?? base.head} min={Math.round(base.head * 0.55)} max={Math.round(base.head * 1.6)} onChange={(n) => mut((s) => { s.headPx = n; })} onReset={() => mut((s) => { s.headPx = null; })} />
        <RangeRow label="Text" value={cs.bodyPx ?? base.body} min={11} max={26} onChange={(n) => mut((s) => { s.bodyPx = n; })} onReset={() => mut((s) => { s.bodyPx = null; })} />
        <Hint>Tažením se mění celý nadpis a celý text této části. Jednotlivá slova zvětšíte nebo zmenšíte přímo v textu.</Hint>
      </Group>

      {slots.length > 0 ? (
        <Group title="Ikonky">
          <Seg label="Styl ikonek" items={[['', 'Jako obecné'], ...(Object.entries(ICON_STYLES) as Array<[IconStyle, string]>)]} value={cs.iconStyle ?? ''} onPick={(val) => mut((s) => { s.iconStyle = val === '' ? null : val; })} />
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1 }}>
            <ColorField label="Barva ikonek" value={iconColor} onChange={(val) => mut((s) => { s.iconColor = val; })} />
            {cs.iconColor ? <Button variant="outlined" onClick={() => mut((s) => { s.iconColor = null; })} sx={TARGET_SX}>Jako obecné</Button> : null}
          </Box>
          {slots.map(([slot, current]) => (
            <Box key={slot}>
              <FieldLabel>{slotLabel(slot)}</FieldLabel>
              <IconPicker label={slotLabel(slot)} value={current} color={iconColor} onPick={(name) => mut((s) => { s.icons[slot] = name; })} />
            </Box>
          ))}
        </Group>
      ) : null}

      {def.photo || hasPortrait ? (
        <Group title="Obrázek a pozadí">
          {def.photo ? (
            <>
              <FieldLabel>Co bude v této části</FieldLabel>
              <Seg label="Obsah části" items={[['photo', 'Obrázek'], ['color', 'Barva'], ['gradient', 'Přechod barev']]} value={m} onPick={(val) => mut((s) => { s.media = val; })} />
              {m === 'photo' ? (
                <>
                  <FieldLabel>Obrázek – z galerie nebo vlastní</FieldLabel>
                  <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', alignItems: 'center' }}>
                    {set.photos.map(([src, alt]) => (
                      <Box
                        key={src}
                        component="button"
                        type="button"
                        title={alt}
                        aria-label={alt}
                        aria-pressed={motif.photo === src}
                        onClick={() => edit((_, mm) => { mm.photo = src; })}
                        sx={{ p: 0, border: 2, borderColor: motif.photo === src ? 'primary.main' : 'transparent', borderRadius: 1.5, overflow: 'hidden', cursor: 'pointer', background: 'none', minWidth: 44, minHeight: 44 }}
                      >
                        <Box component="img" src={src} alt="" sx={{ display: 'block', width: 74, height: 48, objectFit: 'cover' }} />
                      </Box>
                    ))}
                    <Button variant="outlined" onClick={() => ctx.pickImage(1360, 'image/jpeg', (url) => edit((_, mm) => { mm.photo = url; }))} sx={TARGET_SX}>+ Nahrát vlastní</Button>
                  </Box>
                </>
              ) : null}
              {m === 'color' ? (
                <Box sx={{ mt: 1 }}><ColorField label="Barva pozadí" value={cs.mcolor ?? motif.colors.accent} onChange={(val) => mut((s) => { s.mcolor = val; })} /></Box>
              ) : null}
              {m === 'gradient' ? (
                <>
                  <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1 }}>
                    <ColorField label="Barva 1" value={cs.g1 ?? motif.colors.accent} onChange={(val) => mut((s) => { s.g1 = val; })} />
                    <ColorField label="Barva 2" value={cs.g2 ?? motif.colors.ink} onChange={(val) => mut((s) => { s.g2 = val; })} />
                    <Button variant="outlined" title="Vyměnit barvy" aria-label="Vyměnit barvy" onClick={() => mut((s) => { const a = s.g1 ?? motif.colors.accent; s.g1 = s.g2 ?? motif.colors.ink; s.g2 = a; })} sx={TARGET_SX}>⇄</Button>
                  </Box>
                  <FieldLabel>Směr přechodu</FieldLabel>
                  <Seg label="Směr přechodu" items={[['h', '→ Vodorovně'], ['v', '↓ Svisle'], ['d', '↘ Šikmo']]} value={cs.gdir ?? 'd'} onPick={(val) => mut((s) => { s.gdir = val; })} />
                </>
              ) : null}
            </>
          ) : null}
          {hasPortrait ? (
            <>
              <FieldLabel>{FL ? 'Fotka osoby' : 'Fotka u podpisu'}</FieldLabel>
              <Seg
                label="Fotka osoby"
                items={[['mono', 'Monogram'], ['__up', 'Nahrát fotku'], ['none', 'Bez fotky']]}
                value={portraitChoice}
                onPick={(val) => { if (val === '__up') ctx.pickImage(256, 'image/jpeg', (url) => mut((s) => { s.portrait = url; })); else mut((s) => { s.portrait = val; }); }}
              />
              <Hint>Kulatá fotka lékaře nebo recepce působí osobně a prémiově.</Hint>
            </>
          ) : null}
        </Group>
      ) : null}

      {texts.length > 0 ? (
        <Group title="Texty">
          <Hint>Tučné písmo, barva, velikost a bubliny s údaji – přímo v každém textu.</Hint>
          {texts.map((fk) => <TextField key={fk} ctx={ctx} secKey={secKey} field={fk} />)}
        </Group>
      ) : null}

      {buttons.map((slot) => <ButtonPanel key={slot.section} ctx={ctx} slot={slot} />)}
    </>
  );
}
