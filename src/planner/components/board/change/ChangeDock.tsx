/*
 * The one panel of "Změnit rezervaci": three cards - Služba, Činnost, Den a čas - each saying what it was and what it will be,
 * whether the patient hears about it, the way out that changes nothing and the one button that writes.
 *
 * Služba and Činnost are chosen from the card itself; the day and the time ONLY in the calendar (the owner, 29. 12. 2026: "už
 * nechcem vytvárať nejaké ďalšie okná"), so that card shows what was clicked and only steps to the neighbouring free time.
 *
 * It is drawn at real size over the page (the planner's stage is scaled), so it lives in a portal - and it covers nothing: it
 * publishes the room it takes (`--change-dock`) and the planner above it gets that much shorter (change.css).
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, Box, Button, ButtonBase, Checkbox, FormControlLabel, IconButton, Menu, MenuItem, Paper, Portal, Stack, Typography } from '@mui/material';
import { GRID_TEXT } from '../../../../components/booking/grid/gridText';
import { longDate } from '../../../../components/booking/grid/periodTitle';
import { rememberNotify, rememberedNotify } from '../../../../components/booking/grid/moveDrag';
import { formatPragueTime, parseDateOnly, pragueDateKey } from '../../../../utils/time';
import { Icon, type IconName } from '../../Icons';
import type { PlannerLayout } from '../../PlannerStage';

const monthName = (day: string): string => parseDateOnly(day).toLocaleDateString('cs-CZ', { month: 'long' });
const span = (t: DockTime): string => `${formatPragueTime(t.startUtc)}–${formatPragueTime(t.endUtc)}`;

export const LEAVE_TEXT = '✕ Neměnit, nechat jak je';

export interface DockTime {
  startUtc: string;
  endUtc: string;
}

export interface DockOption {
  id: string;
  name: string;
  /** The služba's icon; a činnost has the same sheet of paper for all. */
  icon?: IconName;
  minutes?: number;
}

export interface DockChoice {
  was: DockOption;
  /** `null`: not chosen yet. */
  will: DockOption | null;
  options: readonly DockOption[];
  onPick: (id: string) => void;
}

const ICON = { width: 24, height: 24, fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const CLIP = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const;

const Picture = ({ option }: { option: DockOption }) => (option.icon ? <Icon name={option.icon} /> : (
  <svg viewBox="0 0 24 24"><path d="M9 4h6v3H9zM7 5H5v16h14V5h-2M8 12h8M8 16h5" /></svg>
));

type Tone = 'now' | 'old' | 'new';

/** A calendar leaf: the month and the day, and the same shape for a služba and a činnost. */
function Leaf({ top, tone, children }: { top: string; tone: Tone; children: ReactNode }) {
  const lit = tone === 'new';
  return (
    <Box aria-hidden="true" sx={{ width: 54, flexShrink: 0, borderRadius: '9px', overflow: 'hidden', textAlign: 'center', border: '1px solid', borderColor: lit ? 'primary.main' : 'divider', opacity: tone === 'old' ? 0.6 : 1 }}>
      <Box sx={{ ...CLIP, fontSize: 11, lineHeight: '18px', px: '2px', fontWeight: lit ? 700 : 400, bgcolor: lit ? 'primary.main' : 'action.selected', color: lit ? 'primary.contrastText' : 'text.primary' }}>{top}</Box>
      <Box sx={{ height: 34, display: 'grid', placeItems: 'center', fontSize: 22, fontWeight: 700, lineHeight: 1, textDecoration: tone === 'old' ? 'line-through' : 'none', '& svg': ICON }}>{children}</Box>
    </Box>
  );
}

const Arrow = () => <Box component="span" aria-hidden="true" sx={{ color: 'text.secondary', mx: -0.5, flexShrink: 0 }}>→</Box>;

/** The frame of one card with its name sitting on it. */
const frame = (changed: boolean, asks: boolean) => ({
  position: 'relative', width: '100%', minWidth: 0, minHeight: { xs: 70, md: 78 }, px: 1.5, pt: 1.25, pb: 1, display: 'flex', alignItems: 'center', justifyContent: 'flex-start', gap: 1.25, textAlign: 'left', font: 'inherit',
  border: '1px solid', borderColor: asks ? 'warning.main' : changed ? 'primary.main' : 'divider', borderRadius: '12px', bgcolor: 'action.hover',
}) as const;
const Name = ({ children }: { children: ReactNode }) => (
  <Box component="span" sx={{ position: 'absolute', top: -9, left: 11, px: 0.75, fontSize: 12, fontWeight: 700, lineHeight: '17px', borderRadius: '4px', bgcolor: 'background.paper', color: 'text.primary' }}>{children}</Box>
);

function Words({ was, will, more }: { was: string | null; will: string; more?: ReactNode }) {
  return (
    <Box sx={{ minWidth: 0, flex: 1, lineHeight: 1.3 }}>
      {was !== null ? <Typography component="s" sx={{ ...CLIP, display: 'block', fontSize: 12.5, lineHeight: 1.35, color: 'text.secondary' }}>{was}</Typography> : null}
      <Typography component="span" sx={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere', fontSize: 15, fontWeight: 700, lineHeight: 1.25, fontVariantNumeric: 'tabular-nums', color: was !== null ? 'primary.main' : 'text.primary' }}>{will}</Typography>
      {more}
    </Box>
  );
}

const hint = { fontSize: 12, lineHeight: 1.35, color: 'text.secondary' } as const;

function ChoiceCard({ name, ask, choice, layout, disabled }: { name: string; ask: string; choice: DockChoice; layout: PlannerLayout; disabled: boolean }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const { was, will, options, onPick } = choice;
  const changed = will !== null && will.id !== was.id;
  const top = (o: DockOption, word: string) => (o.minutes ? `${o.minutes} min` : word);
  return (
    <>
      <ButtonBase
        aria-label={`${name}: ${will?.name ?? ask}${changed ? `, bylo ${was.name}` : ''}`}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        title={will?.name}
        disabled={disabled}
        onClick={(event) => setAnchor(event.currentTarget)}
        sx={{ ...frame(changed, will === null), '&:hover, &:focus-visible': { borderColor: 'primary.main', bgcolor: 'action.selected' }, '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 } }}
      >
        <Name>{name}</Name>
        {layout === 'phone' ? null : (
          <>
            {!changed || layout === 'desktop' ? <Leaf top={top(was, changed ? 'bylo' : 'teď')} tone={will === null || changed ? 'old' : 'now'}><Picture option={was} /></Leaf> : null}
            {changed ? <>{layout === 'desktop' ? <Arrow /> : null}<Leaf top={top(will, 'bude')} tone="new"><Picture option={will} /></Leaf></> : null}
          </>
        )}
        <Words was={will === null || changed ? was.name : null} will={will?.name ?? ask} more={!changed && will !== null && layout !== 'phone' ? <Typography component="span" sx={hint}>klikněte a změňte</Typography> : null} />
        <Box component="span" aria-hidden="true" sx={{ flexShrink: 0, display: 'flex', color: 'text.secondary', '& svg': { ...ICON, width: 18, height: 18 } }}><Icon name="chevron-down" /></Box>
      </ButtonBase>
      <Menu
        anchorEl={anchor}
        open={anchor !== null}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'left' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        slotProps={{ list: { 'aria-label': name }, paper: { sx: { width: anchor ? Math.max(anchor.offsetWidth, 280) : undefined, maxWidth: 'calc(100vw - 16px)', maxHeight: '60dvh' } } }}
      >
        {options.map((o) => (
          <MenuItem key={o.id} selected={o.id === will?.id} onClick={() => { setAnchor(null); if (o.id !== will?.id) onPick(o.id); }} sx={{ minHeight: 46, gap: 1.25, whiteSpace: 'normal', '& svg': { ...ICON, width: 22, height: 22, flexShrink: 0 } }}>
            <Picture option={o} />
            <Box component="span" sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{o.name}</Box>
            <Box component="span" sx={{ flexShrink: 0, fontSize: 13, color: 'text.secondary' }}>{[o.minutes ? `${o.minutes} min` : '', o.id === was.id ? 'teď' : ''].filter(Boolean).join(', ')}</Box>
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}

function TimeCard({ was, will, calendarName, status, statusTone, onLook, looking, onEarlier, onLater, busy, layout }: {
  was: DockTime;
  will: DockTime | null;
  calendarName: string | null;
  status: string;
  statusTone: 'info' | 'warning';
  onLook: (() => void) | null;
  looking: boolean;
  onEarlier: (() => void) | null;
  onLater: (() => void) | null;
  busy: boolean;
  layout: PlannerLayout;
}) {
  const dayWas = pragueDateKey(was.startUtc);
  const dayWill = will ? pragueDateKey(will.startUtc) : null;
  const step = { width: 44, height: 44, flexShrink: 0, border: '1px solid', borderColor: 'divider', borderRadius: '10px', '& svg': { ...ICON, width: 20, height: 20 } } as const;
  const both = layout === 'desktop';
  return (
    <Box role="group" aria-label="Den a čas" data-testid="change-time" sx={frame(will !== null, false)}>
      <Name>Den a čas</Name>
      {will === null || both ? <Leaf top={monthName(dayWas)} tone={will ? 'old' : 'now'}>{Number(dayWas.slice(8))}</Leaf> : null}
      {dayWill ? <>{both ? <Arrow /> : null}<Leaf top={monthName(dayWill)} tone="new">{Number(dayWill.slice(8))}</Leaf></> : null}
      <Box role="status" sx={{ minWidth: 0, flex: 1 }}>
        <Words
          was={will ? `${parseDateOnly(dayWas).toLocaleDateString('cs-CZ', { weekday: 'short' })} ${span(was)}` : null}
          will={span(will ?? was)}
          more={will && dayWill
            ? <Typography component="span" sx={{ ...hint, ...CLIP, display: 'block' }}>{longDate(dayWill, false).toLowerCase()}{calendarName ? `, ${calendarName}` : ''}</Typography>
            : <Typography component="span" sx={{ ...hint, display: 'block', fontSize: 13, fontWeight: 600, color: statusTone === 'warning' ? 'warning.main' : 'primary.main' }}>{status}</Typography>}
        />
      </Box>
      {onLook ? <Button variant="outlined" onClick={onLook} disabled={looking} sx={{ minHeight: 44, flexShrink: 0, whiteSpace: 'nowrap', px: 1.25 }}>{looking ? 'Hledám…' : 'Nejbližší volno'}</Button> : null}
      {will ? (
        <Stack direction="row" spacing={0.75}>
          <IconButton aria-label="Dřívější volný čas" title="Dřívější volný čas" disabled={busy || onEarlier === null} onClick={() => onEarlier?.()} sx={step}><Icon name="chevron-left" /></IconButton>
          <IconButton aria-label="Pozdější volný čas" title="Pozdější volný čas" disabled={busy || onLater === null} onClick={() => onLater?.()} sx={step}><Icon name="chevron-right" /></IconButton>
        </Stack>
      ) : null}
    </Box>
  );
}

/** Whose booking it is: a short name beside the buttons, nothing else to read. */
const Title = ({ who, phone }: { who: string; phone: boolean }) => (
  <Typography component="h2" sx={{ gridArea: 'head', minWidth: 0, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere', fontSize: phone ? 15 : 16, fontWeight: 700, lineHeight: 1.3 }}>{phone ? who : `Změnit rezervaci: ${who}`}</Typography>
);

/** The panel's frame. It also tells the planner above how much room is left (`--change-dock`). */
export function DockFrame({ stageEl, children }: { stageEl: HTMLElement | null; children: ReactNode }) {
  const [paper, setPaper] = useState<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const planner = stageEl?.closest<HTMLElement>('.sm-planner');
    const room = planner?.parentElement;
    if (!paper || !planner || !room) return undefined;
    /* the desktop stage has a margin of its own under the board */
    const gap = planner.dataset.layout === 'desktop' ? -10 : 6;
    const measure = () => planner.style.setProperty('--change-dock', `${Math.max(0, Math.ceil(room.getBoundingClientRect().bottom - paper.getBoundingClientRect().top + gap))}px`);
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(paper);
    observer?.observe(room);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      planner.style.removeProperty('--change-dock');
    };
  }, [paper, stageEl]);
  return (
    <Portal>
      <Paper
        ref={setPaper}
        role="region"
        aria-label="Změna rezervace"
        data-testid="change-dock"
        elevation={12}
        sx={{
          position: 'fixed', left: '50%', bottom: { xs: 6, md: 10 }, transform: 'translateX(-50%)', zIndex: (th) => th.zIndex.modal - 1,
          width: { xs: 'calc(100vw - 12px)', lg: 'min(1500px, calc(100vw - 64px))' }, maxHeight: '70dvh', overflowY: 'auto', p: { xs: 1.25, md: 1.5 },
          borderRadius: '14px', border: '1px solid', borderColor: 'primary.main',
        }}
      >
        {children}
      </Paper>
    </Portal>
  );
}

/** While the booking is read (or cannot be): what is going on and the way out. */
export function DockWaiting({ stageEl, text, onLeave }: { stageEl: HTMLElement | null; text: string; onLeave: () => void }) {
  return (
    <DockFrame stageEl={stageEl}>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <Typography role="status">{text}</Typography>
        <Button variant="outlined" color="inherit" onClick={onLeave} sx={{ minHeight: 44, whiteSpace: 'nowrap', flexShrink: 0 }}>{LEAVE_TEXT}</Button>
      </Stack>
    </DockFrame>
  );
}

export function ChangeDock({
  stageEl, layout, who, service, activity, time, mayTell, busy, error, onLeave, onConfirm,
}: {
  stageEl: HTMLElement | null;
  layout: PlannerLayout;
  who: string;
  /** `null`: the clinic has one služba only, there is nothing to choose. */
  service: DockChoice | null;
  activity: DockChoice;
  time: {
    was: DockTime;
    will: DockTime | null;
    /** The calendar it moves to, when that is another one. */
    calendarName: string | null;
    status: string;
    statusTone: 'info' | 'warning';
    onLook: (() => void) | null;
    looking: boolean;
    onEarlier: (() => void) | null;
    onLater: (() => void) | null;
  };
  /** A time booked for nobody has nobody to tell. */
  mayTell: boolean;
  busy: boolean;
  error: string | null;
  onLeave: () => void;
  onConfirm: (notify: boolean) => void;
}) {
  const [notify, setNotify] = useState(rememberedNotify);
  const confirm = useRef<HTMLButtonElement | null>(null);
  const phone = layout === 'phone';
  /* A place picked on the board: Enter confirms it. The arrows of the panel keep the keyboard where it is. */
  const picked = time.will?.startUtc ?? null;
  useEffect(() => {
    if (picked !== null && !document.activeElement?.closest('[data-testid="change-dock"]')) confirm.current?.focus({ preventScroll: true });
  }, [picked]);
  const wide = service ? '1fr 1fr 1.2fr' : '1fr 1.2fr';
  return (
    <DockFrame stageEl={stageEl}>
      {error ? <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert> : null}
      <Box sx={{
        display: 'grid', columnGap: 2, rowGap: phone ? 1.25 : 1.5, alignItems: 'center',
        gridTemplateColumns: 'minmax(0, 1fr) auto auto',
        gridTemplateAreas: phone ? '"head tell tell" "cards cards cards" "acts acts acts"' : '"head tell acts" "cards cards cards"',
      }}>
        <Title who={who} phone={phone} />
        <Box sx={{ gridArea: 'cards', display: 'grid', gap: phone ? '14px 8px' : 1.75, gridTemplateColumns: phone ? (service ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)') : wide.replaceAll(/([\d.]+fr)/g, 'minmax(0, $1)'), '& > :last-child': phone ? { gridColumn: '1 / -1' } : {} }}>
          {service ? <ChoiceCard name="Služba" ask="Vyberte službu" choice={service} layout={layout} disabled={busy} /> : null}
          <ChoiceCard name="Činnost" ask="Vyberte činnost" choice={activity} layout={layout} disabled={busy} />
          <TimeCard {...time} busy={busy} layout={layout} />
        </Box>
        {mayTell ? (
          <FormControlLabel
            control={<Checkbox checked={notify} disabled={busy} onChange={(event) => setNotify(event.target.checked)} />}
            label={GRID_TEXT.moveNotify}
            sx={{ gridArea: 'tell', minHeight: 44, my: phone ? -0.75 : 0, mr: 0, '& .MuiFormControlLabel-label': { fontSize: phone ? 13 : 14 } }}
          />
        ) : null}
        <Stack direction="row" spacing={1} sx={{ gridArea: 'acts' }}>
          <Button variant="outlined" color="inherit" onClick={onLeave} disabled={busy} sx={{ minHeight: 44, flex: '1 1 auto', px: phone ? 1 : 2, whiteSpace: 'nowrap' }}>{LEAVE_TEXT}</Button>
          <Button
            ref={confirm}
            variant="contained"
            disabled={busy || time.will === null}
            onClick={() => {
              if (mayTell) rememberNotify(notify);
              onConfirm(notify && mayTell);
            }}
            sx={{ minHeight: 44, flex: '1 1 auto', px: phone ? 1 : 2, whiteSpace: 'nowrap' }}
          >
            Změnit rezervaci
          </Button>
        </Stack>
      </Box>
    </DockFrame>
  );
}
