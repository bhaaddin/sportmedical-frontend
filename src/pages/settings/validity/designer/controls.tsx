/*
 * The small building blocks of the designer's panel: a group with a heading, a choice of one, a colour, a slider, an
 * icon picker, a disclosure and the rich-text field (bold / italic / underline / size / colour and "chips" for the
 * client's details). All at least 44 px high, all from the application's theme, no motion of their own.
 */
import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Box, Button, ButtonBase, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import type { SxProps, Theme } from '@mui/material';
import { ExpandMore } from '@mui/icons-material';
import { MUTED_SX, TARGET_SX } from '../../../../ui/shelf';
import { PLACEHOLDERS } from './designModel';
import { ICON_DATA } from './iconData';

export function Group({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <Box className={className} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, p: 1.5, mt: 1.5 }}>
      <Typography sx={{ fontSize: 11.5, fontWeight: 700, letterSpacing: 1.2, textTransform: 'uppercase', color: 'primary.main', mb: 0.75 }}>{title}</Typography>
      {children}
    </Box>
  );
}

export const Hint = ({ children }: { children: ReactNode }) => (
  <Typography variant="caption" sx={{ ...MUTED_SX, display: 'block', mt: 0.5 }}>{children}</Typography>
);

export const FieldLabel = ({ children }: { children: ReactNode }) => (
  <Typography sx={{ fontSize: 12.5, fontWeight: 650, color: 'text.secondary', mt: 1.5, mb: 0.5 }}>{children}</Typography>
);

export function Seg<T extends string | number | boolean>({ items, value, onPick, label }: { items: ReadonlyArray<readonly [T, string]>; value: T; onPick: (v: T) => void; label: string }) {
  return (
    <ToggleButtonGroup
      exclusive
      size="small"
      value={value}
      aria-label={label}
      onChange={(_, v: T | null) => { if (v !== null) onPick(v); }}
      sx={{ flexWrap: 'wrap', gap: 0.5, '& .MuiToggleButtonGroup-grouped': { border: 1, borderColor: 'divider', borderRadius: '8px !important', m: 0 } }}
    >
      {items.map(([v, text]) => (
        <ToggleButton key={String(v)} value={v} sx={{ minHeight: 44, px: 1.5, textTransform: 'none', fontWeight: 600 }}>{text}</ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (hex: string) => void }) {
  return (
    <Box
      component="label"
      sx={{ display: 'inline-flex', alignItems: 'center', gap: 1, border: 1, borderColor: 'divider', borderRadius: 2, pl: 0.75, pr: 1.25, minHeight: 44, cursor: 'pointer', fontSize: 13 }}
    >
      <Box component="input" type="color" value={value} onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)} sx={{ width: 32, height: 32, p: 0, border: 0, background: 'none', cursor: 'pointer' }} />
      {label}
    </Box>
  );
}

export function RangeRow({ label, value, min, max, step = 1, unit = 'px', onChange, onReset, resetLabel = 'Původní hodnota', format }: {
  label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (n: number) => void; onReset?: () => void; resetLabel?: string; format?: (n: number) => string;
}) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 44 }}>
      <Typography sx={{ width: { xs: 74, sm: 96 }, flex: 'none', fontSize: 12.5, color: 'text.secondary' }}>{label}</Typography>
      <Box
        component="input"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(Number(e.target.value))}
        sx={{ flex: 1, minWidth: 0, height: 44, accentColor: (t: Theme) => t.palette.primary.main, cursor: 'pointer' }}
      />
      <Typography sx={{ minWidth: 64, textAlign: 'right', fontWeight: 700, fontSize: 13 }}>{format ? format(value) : `${value} ${unit}`}</Typography>
      {onReset ? <Button size="small" onClick={onReset} aria-label={resetLabel} title={resetLabel} sx={{ ...TARGET_SX, minWidth: 44, px: 1 }}>↺</Button> : null}
    </Box>
  );
}

/** One Phosphor icon as an inline picture (the preview of the picker; the e-mail gets a PNG). */
export function IconGlyph({ name, color, size = 26 }: { name: string; color: string; size?: number }) {
  const entry = ICON_DATA[name];
  if (entry === undefined) return null;
  return <svg width={size} height={size} viewBox="0 0 256 256" aria-hidden="true" fill={color} dangerouslySetInnerHTML={{ __html: entry[1] }} />;
}

export function IconPicker({ value, color, onPick, label }: { value: string; color: string; onPick: (name: string) => void; label: string }) {
  const [open, setOpen] = useState(false);
  const chip: SxProps<Theme> = { width: 44, height: 44, borderRadius: 1.5, border: 1, borderColor: 'divider', display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: 'action.hover', p: 0 };
  return (
    <Box>
      <ButtonBase
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`${label}: ${value ? (ICON_DATA[value]?.[0] ?? value) : 'bez ikonky'} – změnit`}
        sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minHeight: 44, borderRadius: 1.5, pr: 1 }}
      >
        <Box sx={chip}>{value ? <IconGlyph name={value} color={color} /> : '✕'}</Box>
        <Typography sx={{ fontSize: 13 }}>{value ? `${ICON_DATA[value]?.[0] ?? value} – změnit` : 'Bez ikonky – vybrat'}</Typography>
      </ButtonBase>
      {open ? (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 1 }}>
          <ButtonBase title="Bez ikonky" aria-label="Bez ikonky" aria-pressed={value === ''} onClick={() => { onPick(''); setOpen(false); }} sx={{ ...chip, outline: value === '' ? 3 : 0, outlineStyle: 'solid', outlineColor: 'primary.main' }}>✕</ButtonBase>
          {Object.entries(ICON_DATA).map(([name, [text]]) => (
            <ButtonBase
              key={name}
              title={text}
              aria-label={text}
              aria-pressed={value === name}
              onClick={() => { onPick(name); setOpen(false); }}
              sx={{ ...chip, bgcolor: 'background.paper', outline: value === name ? 3 : 0, outlineStyle: 'solid', outlineColor: 'primary.main' }}
            >
              <IconGlyph name={name} color={color} />
            </ButtonBase>
          ))}
        </Box>
      ) : null}
    </Box>
  );
}

/** A section of the panel that opens and closes. No animation: it just is open or not. */
export function Disclosure({ id, open, onToggle, head, extra, children }: { id: string; open: boolean; onToggle: () => void; head: ReactNode; extra?: ReactNode; children: ReactNode }) {
  return (
    <Box data-section={id} sx={{ border: 1, borderColor: open ? 'primary.main' : 'divider', borderRadius: 2, my: 1, bgcolor: 'background.paper' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', minHeight: 48 }}>
        <ButtonBase
          onClick={onToggle}
          aria-expanded={open}
          sx={{ flex: 1, minWidth: 0, minHeight: 48, display: 'flex', gap: 1.25, alignItems: 'center', justifyContent: 'flex-start', textAlign: 'left', px: 1.5, fontWeight: 650, fontSize: 14.5, borderRadius: 2 }}
        >
          {head}
          <ExpandMore sx={{ ml: 'auto', flex: 'none', transform: open ? 'rotate(180deg)' : 'none' }} />
        </ButtonBase>
        {extra}
      </Box>
      {open ? <Box sx={{ px: 1.5, pb: 1.5 }}>{children}</Box> : null}
    </Box>
  );
}

export const Swatch = ({ color }: { color: string }) => (
  <Box component="span" sx={{ width: 18, height: 18, borderRadius: 0.75, border: 1, borderColor: 'divider', flex: 'none', display: 'inline-block' }} style={{ background: color }} />
);

/* ── the rich-text field ── */

function Tool({ title, onRun, sx, children }: { title: string; onRun: () => void; sx?: SxProps<Theme>; children: ReactNode }) {
  return (
    <Button size="small" title={title} aria-label={title} onMouseDown={(e) => { e.preventDefault(); onRun(); }} sx={{ minWidth: 44, minHeight: 44, p: 0, fontWeight: 700, color: 'text.primary', ...sx }}>
      {children}
    </Button>
  );
}

/** The client's details the texts of the edited e-mails can carry (the reminders' unless the designer says otherwise). */
export const PlaceholderContext = createContext<ReadonlyArray<readonly [string, string]>>(PLACEHOLDERS);

type Labels = Record<string, string>;
const chipHtml = (key: string, labels: Labels): string => `<span class="chip" contenteditable="false" data-ph="${key}">${labels[key] ?? key}</span>`;
const toEditor = (html: string, labels: Labels): string => String(html).replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m: string, k: string) => chipHtml(k, labels));
const fromEditor = (node: HTMLElement): string => {
  const copy = node.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('.chip').forEach((chip) => chip.replaceWith(`{{${(chip as HTMLElement).dataset.ph ?? ''}}}`));
  return copy.innerHTML.replace(/&nbsp;/g, ' ');
};

/**
 * Text written like in Word: bold, italic, underline, size and colour on the selection, and "chips" that stand for the
 * client's details (they are saved as `{{key}}`). `accent` is the motif's accent colour for the quick colour button.
 */
export function RichField({ value, onChange, multiline = false, accent, label }: { value: string; onChange: (html: string) => void; multiline?: boolean; accent: string; label: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [focused, setFocused] = useState(false);
  const mine = useRef<string | null>(null);
  const placeholders = useContext(PlaceholderContext);
  const labels = useMemo<Labels>(() => Object.fromEntries(placeholders), [placeholders]);

  // The editor owns its content while it is being typed in; a changed value from outside (another kind, a reset) is drawn in.
  useLayoutEffect(() => {
    const node = ref.current;
    if (node === null) return;
    if (mine.current === value) return;
    node.innerHTML = toEditor(value, labels);
    mine.current = value;
  }, [value, labels]);

  const push = () => {
    const node = ref.current;
    if (node === null) return;
    const html = fromEditor(node);
    mine.current = html;
    onChange(html);
  };
  const cmd = (name: string, arg?: string) => {
    ref.current?.focus();
    document.execCommand('styleWithCSS', false, 'true');
    document.execCommand(name, false, arg);
    push();
  };

  return (
    <Box
      onFocus={() => setFocused(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false); }}
      sx={{ border: 1, borderColor: focused ? 'primary.main' : 'divider', borderRadius: 2, bgcolor: 'background.paper' }}
    >
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', borderBottom: 1, borderColor: 'divider', p: 0.25 }}>
        <Tool title="Tučné" onRun={() => cmd('bold')}>B</Tool>
        <Tool title="Kurzíva" onRun={() => cmd('italic')} sx={{ fontStyle: 'italic' }}>I</Tool>
        <Tool title="Podtržené" onRun={() => cmd('underline')} sx={{ textDecoration: 'underline' }}>U</Tool>
        <Tool title="Menší písmo" onRun={() => cmd('fontSize', '2')}>a</Tool>
        <Tool title="Běžné písmo" onRun={() => cmd('fontSize', '3')}>A</Tool>
        <Tool title="Větší písmo" onRun={() => cmd('fontSize', '5')} sx={{ fontSize: 18 }}>A</Tool>
        <Tool title="Barva zvýraznění motivu" onRun={() => cmd('foreColor', accent)} sx={{ color: accent, fontSize: 18 }}>●</Tool>
        <Box
          component="input"
          type="color"
          title="Vlastní barva textu"
          aria-label="Vlastní barva textu"
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => cmd('foreColor', e.target.value)}
          sx={{ width: 40, height: 40, p: 0, border: 0, background: 'none', cursor: 'pointer' }}
        />
        <Tool title="Zrušit formátování" onRun={() => cmd('removeFormat')}>⌫</Tool>
      </Box>
      <Box
        ref={ref}
        role="textbox"
        aria-multiline={multiline}
        aria-label={label}
        contentEditable
        suppressContentEditableWarning
        onInput={push}
        onKeyDown={(e) => { if (!multiline && e.key === 'Enter') e.preventDefault(); }}
        sx={(t) => ({
          minHeight: multiline ? 84 : 44, px: 1.25, py: 1.1, outline: 'none', fontSize: 14, lineHeight: 1.5,
          '& .chip': { display: 'inline-block', bgcolor: 'primary.main', color: 'primary.contrastText', borderRadius: '10px', px: '7px', fontSize: 12, fontWeight: 700, mx: '1px', userSelect: 'all' },
          '&:focus': { bgcolor: t.palette.action.hover },
        })}
      />
      {focused ? (
        <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', p: 0.75, borderTop: 1, borderColor: 'divider' }}>
          {placeholders.map(([key, text]) => (
            <Button
              key={key}
              size="small"
              variant="outlined"
              onMouseDown={(e) => { e.preventDefault(); ref.current?.focus(); document.execCommand('insertHTML', false, `${chipHtml(key, labels)}&nbsp;`); push(); }}
              sx={{ minHeight: 44, borderRadius: 4, textTransform: 'none', fontSize: 12 }}
            >
              {`+ ${text}`}
            </Button>
          ))}
        </Box>
      ) : null}
    </Box>
  );
}
