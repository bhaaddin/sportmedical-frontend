/* ══════════════════════════════════════════════════════════════
   PORTAL NAV: Přehled · Termíny · Výsledky · Dokumenty · Můj účet

   A sub-bar under the site header. On a phone the items scroll inside their own
   row (every target ≥ 44 px). A parent also switches here between themselves and
   the children the clinic confirmed; on a phone that is a row of its own.
   ══════════════════════════════════════════════════════════════ */

import { Box } from '@mui/material';
import { BRAND } from '../../../components/public/brand';
import { useIsPhone } from '../../../layout/useDevice';
import { WIDE_GUTTER } from '../../../web/tokens';

export type PortalView = 'prehled' | 'terminy' | 'vysledky' | 'dokumenty' | 'ucet';

const TABS: { view: PortalView; label: string; short?: string }[] = [
  { view: 'prehled', label: 'Přehled' },
  { view: 'terminy', label: 'Termíny' },
  { view: 'vysledky', label: 'Výsledky' },
  { view: 'dokumenty', label: 'Dokumenty' },
  { view: 'ucet', label: 'Můj účet', short: 'Účet' },
];

export const portalViewOf = (value: string | null): PortalView => TABS.find((tab) => tab.view === value)?.view ?? 'prehled';

/** `id` is null for the person who signed in. */
export interface PortalPerson { id: string | null; name: string }

const initials = (name: string): string => name.split(/\s+/).filter(Boolean).map((part) => part[0]).slice(0, 2).join('').toUpperCase();

function PersonChip({ person, active, onOpen }: { person: PortalPerson; active: boolean; onOpen: () => void }) {
  return (
    <Box
      component="button"
      type="button"
      aria-pressed={active}
      title={person.name}
      onClick={onOpen}
      sx={{
        display: 'inline-flex', alignItems: 'center', gap: 1, minHeight: 44, pl: '6px', pr: 1.75, borderRadius: 999, cursor: 'pointer', whiteSpace: 'nowrap',
        fontFamily: 'inherit', fontSize: 14, fontWeight: active ? 700 : 500, color: BRAND.text,
        border: `1px solid ${active ? BRAND.accent : BRAND.line}`, bgcolor: active ? '#FFF6EB' : BRAND.paper,
        '&:focus-visible': { outline: `3px solid ${BRAND.accent}`, outlineOffset: 2 },
      }}
    >
      <Box component="span" aria-hidden="true" sx={{ width: 30, height: 30, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 700, bgcolor: active ? BRAND.ink : '#DDD6CB', color: active ? '#FFFFFF' : BRAND.text }}>
        {initials(person.name)}
      </Box>
      {person.name.split(/\s+/)[0]}
    </Box>
  );
}

export default function PortalNav({ view, go, people, person, onPerson }: {
  view: PortalView;
  go: (view: PortalView) => void;
  /** The signed-in patient first, then their children. */
  people: PortalPerson[];
  person: string | null;
  onPerson: (id: string | null) => void;
}) {
  const phone = useIsPhone();
  const switcher = people.length > 1 && (
    <Box role="group" aria-label="Čí údaje se zobrazují" sx={{ display: 'flex', gap: 1, flex: '0 1 auto', minWidth: 0, py: phone ? 1.25 : 0.5, px: '3px', overflowX: 'auto', scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}>
      {people.map((one) => <PersonChip key={one.id ?? 'self'} person={one} active={one.id === person} onOpen={() => onPerson(one.id)} />)}
    </Box>
  );
  return (
    <Box sx={{ flex: '0 0 auto', bgcolor: BRAND.paper, borderBottom: `1px solid ${BRAND.line}` }}>
      <Box sx={{ ...WIDE_GUTTER, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
        <Box
          component="nav"
          aria-label="Portál"
          sx={{ display: 'flex', flex: '0 1 auto', overflowX: 'auto', ml: phone ? '-10px' : '-14px', scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}
        >
          {TABS.map((tab) => {
            const active = tab.view === view;
            return (
              <Box
                key={tab.view}
                component="button"
                type="button"
                onClick={() => go(tab.view)}
                aria-current={active ? 'page' : undefined}
                sx={{
                  minHeight: 50, px: phone ? 1.25 : 1.75, border: 0, bgcolor: 'transparent', cursor: 'pointer', fontFamily: 'inherit', fontSize: phone ? 14 : 15,
                  fontWeight: active ? 700 : 500, color: active ? BRAND.text : '#5C6067', whiteSpace: 'nowrap',
                  borderBottom: `3px solid ${active ? BRAND.accent : 'transparent'}`,
                  '&:hover': { color: BRAND.text },
                }}
              >
                {phone ? tab.short ?? tab.label : tab.label}
              </Box>
            );
          })}
        </Box>
        {!phone && (switcher || (
          <Box component="span" sx={{ display: { xs: 'none', md: 'block' }, fontSize: 15, color: '#5C6067', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {people[0]?.name}
          </Box>
        ))}
      </Box>
      {phone && switcher && <Box sx={{ ...WIDE_GUTTER, borderTop: `1px solid ${BRAND.line}` }}>{switcher}</Box>}
    </Box>
  );
}
