/*
 * The settings catalogue, checked against the router.
 *
 * The complaint this work answers was twenty icons in a sidebar. The obvious
 * way to get that wrong is to tidy them into categories and quietly offer a
 * screen that does nothing - which is the same complaint again with better
 * spacing, and harder to spot because it now looks deliberate.
 *
 * So every destination is held against `App.tsx`, and anything that cannot
 * work has to say so rather than simply be listed.
 */
import { describe, it, expect } from 'vitest';
import appRaw from '../../App.tsx?raw';
import staffRaw from '../../StaffApp.tsx?raw';
import {
  SETTINGS_SECTIONS,
  visibleSections,
  allDestinations,
  settingsItemAt,
  searchSections,
  searchSettingsItems,
  normalizeText,
  groupPath,
  sectionById,
  itemCountLabel,
  canSeeAdmin,
  legacyGroupPath,
  areaAt,
  areaPath,
} from './catalogue';

/* Vite hands us the file's text; `node:fs` would need Node types this project
   does not carry, and the point is the routes, not the reading. */
/* The staff route table and the sidebar's menu live in StaffApp.tsx (the staff portal is a chunk of its own). */
const appSource = (appRaw as string) + (staffRaw as string);
const routes = new Set(
  [...appSource.matchAll(/path="(\/[a-z0-9/:-]*)"/g)].map((m) => m[1]),
);

describe('every settings destination', () => {
  it.each(allDestinations())('%s is a route the application has', (to) => {
    expect(routes.has(to)).toBe(true);
  });

  it('is listed exactly once across the whole catalogue', () => {
    const all = allDestinations();
    expect(new Set(all).size).toBe(all.length);
  });

  it('has a unique id, so the open/closed memory cannot collide', () => {
    const ids = SETTINGS_SECTIONS.flatMap((s) => s.items.map((i) => `${s.id}/${i.id}`));
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(SETTINGS_SECTIONS.map((s) => s.id)).size).toBe(SETTINGS_SECTIONS.length);
  });

  /* The description is what saves the click. An item without one is an icon
     with a word next to it, which is what we are getting rid of. */
  it('says what is inside, in more than a couple of words', () => {
    for (const section of SETTINGS_SECTIONS) {
      expect(section.description.length).toBeGreaterThan(10);
      for (const item of section.items) {
        expect(item.description.length).toBeGreaterThan(15);
      }
    }
  });
});

/*
 * The router refuses a settings screen by the same permission the menu hides
 * it by. Two lists that must agree, held against each other for EVERY row: a
 * row the menu hides behind a route with no guard still opens by typing its
 * address, and a route guarded by one permission behind a row offered for
 * another is a link to NotFound.
 */
describe('a settings route', () => {
  const guards = new Map(
    [...appSource.matchAll(/path="(\/[a-z0-9/:-]*)" element=\{<RequirePermission of="([a-z._]+)">/g)]
      .map((m) => [m[1], m[2]] as const),
  );
  const items = SETTINGS_SECTIONS.flatMap((s) => s.items);

  it('is found in App.tsx at all', () => {
    /* Guards the regex, so the check below cannot pass by matching nothing. */
    expect(guards.get('/staff-management')).toBe('users.manage');
    expect(items.filter((i) => guards.has(i.to)).length).toBeGreaterThan(5);
  });

  it.each(items.map((i) => [i.to, i.requires ?? 'nothing']))(
    '%s asks for %s, as the menu does',
    (to, requires) => {
      expect(guards.get(to) ?? 'nothing').toBe(requires);
    },
  );
});

/*
 * ── What changed on 22. 9. 2026 ──
 *
 * These read `visibleSections(true)` and `visibleSections(false)` — a ROLE.
 * The owner sets permissions per employee, in three states, and a role check
 * could see none of it: an administrator whose `settings.clinic.manage` was
 * revoked still saw every screen, and a member of staff who was granted
 * `questionnaires.manage` saw none. The menu now takes the effective list the
 * server sends, so these say what somebody HOLDS.
 */
const EVERYTHING = [
  'patients.view',
  'patients.register',
  'patients.edit',
  'patients.sensitive_identity.view',
  'settings.clinic.manage',
  'users.manage',
  'roles.manage',
  'bookings.create',
  'bookings.edit',
  'bookings.cancel',
  'questionnaires.manage',
  'communication.manage',
];

/** What a receptionist gets by default from the server's Staff role. */
const RECEPTIONIST = [
  'patients.view',
  'patients.register',
  'patients.edit',
  'bookings.create',
  'bookings.edit',
  'bookings.cancel',
];

describe('what each person sees', () => {
  it('shows somebody who holds everything every row', () => {
    const admin = visibleSections(EVERYTHING);
    const count = admin.reduce((n, s) => n + s.items.length, 0);
    expect(count).toBe(allDestinations().length);
  });

  it('hides the rows a receptionist has no permission for', () => {
    const ids = visibleSections(RECEPTIONIST).flatMap((s) => s.items.map((i) => i.id));
    expect(ids).not.toContain('tym');
    expect(ids).not.toContain('audit');
    expect(ids).not.toContain('kalendare');
  });

  /* A receptionist still has something to open - an empty settings screen
     would be worse than the sidebar she had before. */
  it('leaves a receptionist rows she can actually use', () => {
    const plain = visibleSections(RECEPTIONIST);
    const ids = plain.flatMap((s) => s.items.map((i) => i.id));
    expect(ids).toContain('blokovany-cas');
    expect(ids).toContain('cenik');
    expect(plain.length).toBeGreaterThan(1);
  });

  it('drops a section entirely once nothing in it is hers', () => {
    /* The Administrace is all behind users.manage / settings.clinic.manage; Můj účet keeps the security screen, which is everybody's own. */
    const ids = visibleSections(RECEPTIONIST).map((s) => s.id);
    expect(ids).not.toContain('administrace');
    expect(ids).toContain('ucet');
  });

  /*
   * The point of the whole change: ONE permission, granted to one person,
   * and the row appears. A role check could not express this, and the
   * administration has been writing it to the database all along.
   */
  it('shows one extra row to somebody granted one extra permission', () => {
    const before = visibleSections(RECEPTIONIST).flatMap((s) => s.items.map((i) => i.id));
    const after = visibleSections([...RECEPTIONIST, 'questionnaires.manage'])
      .flatMap((s) => s.items.map((i) => i.id));

    expect(before).not.toContain('zdravotni-dotaznik');
    expect(after).toContain('zdravotni-dotaznik');
    expect(after.length).toBe(before.length + 1);
  });

  /* And the reverse: taking one away from an administrator takes the row. */
  it('hides a row from somebody who had the permission revoked', () => {
    const without = EVERYTHING.filter((p) => p !== 'settings.clinic.manage');
    const ids = visibleSections(without).flatMap((s) => s.items.map((i) => i.id));

    expect(ids).not.toContain('kalendare');
    expect(ids).not.toContain('sluzby');

    // Their other permissions are untouched.
    expect(ids).toContain('tym');
    expect(ids).toContain('zdravotni-dotaznik');
  });

  it('shows nothing but the open rows to somebody with no permissions at all', () => {
    const ids = visibleSections([]).flatMap((s) => s.items.map((i) => i.id));

    // Empty is the safe direction to be wrong in: a session that predates
    // this, or one that never stored a list, hides everything guarded.
    expect(ids).toContain('cenik');
    expect(ids).not.toContain('tym');
  });

  /*
   * Every guarded row names a permission the SERVER defines. A name that is
   * not on the server's list is a row nobody can ever see.
   */
  it('names only permissions the server has', () => {
    for (const section of visibleSections(EVERYTHING)) {
      for (const item of section.items) {
        if (item.requires !== undefined) {
          expect(EVERYTHING).toContain(item.requires);
        }
      }
    }
  });
});

/*
 * The way back out.
 *
 * On 13. 9. 2026 all fourteen destinations here were opened and not one had a
 * back control, a breadcrumb, or anything else - the gear in a collapsed icon
 * sidebar was the only route out of any of them. It is drawn once by the
 * layout now, off this lookup.
 *
 * The first test below walks the same list the lookup walks, so it cannot
 * fail for a row someone adds - it guards the matching, not the catalogue. A
 * row pointing at a route that does not exist is caught further up, by the
 * test that holds every destination against App.tsx.
 */
describe('finding the way back', () => {
  it('recognises every destination in the catalogue', () => {
    for (const section of SETTINGS_SECTIONS) {
      for (const item of section.items) {
        const found = settingsItemAt(item.to);
        expect(found, `no way back from ${item.to}`).not.toBeNull();
        expect(found?.item.id).toBe(item.id);
        expect(found?.section.id).toBe(section.id);
      }
    }
  });

  /* A detail view under a settings screen is still that screen. */
  it('recognises a sub-path as the screen it sits under', () => {
    expect(settingsItemAt('/working-hours/period-3')?.item.id).toBe('pracovni-doba');
  });

  /*
   * The opposite failure, and the easier one to ship: a breadcrumb on every
   * screen in the application. Settings itself is not a settings sub-screen.
   */
  it('says nothing about screens that are not settings', () => {
    for (const path of ['/settings', '/settings/provoz', '/planovani', '/patients', '/dnes', '/']) {
      expect(settingsItemAt(path), `${path} should have no crumb`).toBeNull();
    }
  });

  /* `/calendar` is one letter short of `/calendars`, the settings one. A
     prefix match instead of a segment match would confuse them. */
  it('does not mistake a shorter neighbouring route for a settings one', () => {
    expect(settingsItemAt('/calendar')).toBeNull();
    expect(settingsItemAt('/cenikovy-prehled')).toBeNull();
  });
});

/*
 * Money under one heading.
 *
 * The price list has moved twice, and both moves were mine guessing at a model
 * the owner had not been asked for. First "Ordinace", on the reasoning that
 * what a practice charges is a fact about the practice. Then beside "Činnosti",
 * because an činnost takes its price from it - which is true, and still not
 * how he thinks about it.
 *
 * His is simpler and he said it in one line: platby are their own heading, and
 * the price list and the payers both sit under it. This test exists because I
 * wrote the previous arrangement into a test too, and confidently.
 */
describe('the payments section', () => {
  const platby = () => SETTINGS_SECTIONS.find((s) => s.id === 'sluzby-a-ceny');

  /*
   * The payers (Kluby) left this section on 3. 10. 2026: on the design board
   * "Kluby a týmy" is a screen of the working day - hromadné objednávky and the
   * athletes' registration links - so it sits in the sidebar, and the overlap
   * test below would rightly refuse it here.
   */
  it('holds the price list, and not the payers', () => {
    const ids = platby()?.items.map((i) => i.id) ?? [];
    expect(ids).toContain('cenik');
    expect(ids).not.toContain('platci');
    expect(SETTINGS_SECTIONS.flatMap((s) => s.items).map((i) => i.to)).not.toContain('/clubs');
  });

  /* Not left behind in the section it used to be in. */
  it('is the only section the price list is in', () => {
    const sections = SETTINGS_SECTIONS.filter((s) => s.items.some((i) => i.id === 'cenik'));
    expect(sections.map((s) => s.id)).toEqual(['sluzby-a-ceny']);
  });

  /*
   * A receptionist takes payments and needs to see what things cost, so the
   * price list may not be admin-only - which would empty the section off her
   * screen.
   */
  it('is open to a receptionist, not just an administrator', () => {
    const hers = visibleSections(RECEPTIONIST).find((s) => s.id === 'sluzby-a-ceny');
    expect(hers?.items.map((i) => i.id)).toContain('cenik');
  });

  /*
   * One name for the price list too. It has been "Ceník služeb", then "Ceník
   * činností", and the screen's own heading is "Ceník" - three names for one
   * thing, and "činností" was wrong besides: the list holds položky, and a
   * činnost is the other half of the pair.
   */
  it('calls the price list what its own screen calls itself', () => {
    const row = platby()?.items.find((i) => i.id === 'cenik');
    expect(row?.label).toBe('Ceník');
    expect(row?.label).not.toMatch(/činnost|služ/i);
  });

});

/*
 * One place per screen.
 *
 * The sidebar is the work of the day; Nastavení is configuration. A screen in
 * both is the shape this project keeps turning up, and this time I put it
 * there myself - "Plátci" went into Nastavení and stayed in the sidebar too,
 * so the owner saw it twice on one screenshot. "Můj rozvrh" had been doubled
 * the same way for longer.
 *
 * The rule is checked against App.tsx's own text rather than a list kept
 * beside it, because a list kept beside it is a third place to forget.
 */
describe('the sidebar and the settings do not overlap', () => {
  /* Every `{ text: …, icon: …, path: '/…' }` in the sidebar's menu groups. */
  const sidebarPaths = [...appSource.matchAll(/\{ text: '[^']+', icon: <\w+ \/>, path: '([^']+)'/g)]
    .map((m) => m[1]);

  it('finds the sidebar in App.tsx at all', () => {
    /* Guards the regex: if it silently matched nothing, the test below would
       pass for the wrong reason and go on passing forever. */
    expect(sidebarPaths.length).toBeGreaterThan(5);
    expect(sidebarPaths).toContain('/patients');
  });

  it('offers no settings screen from the sidebar as well', () => {
    const destinations = allDestinations();
    /* Both sides asserted to exist first. An empty catalogue overlaps nothing
       either, and this is the test somebody would be handed as the proof. */
    expect(destinations.length).toBeGreaterThan(5);
    expect(destinations).toContain('/nastaveni/cenik');

    const both = destinations.filter((to) => sidebarPaths.includes(to));
    expect(both, `v liště i v nastavení: ${both.join(', ')}`).toEqual([]);
  });

  /* Nastavení itself is the one entry that belongs in the sidebar and is not
     a row inside Nastavení. */
  it('keeps the way into the settings in the sidebar', () => {
    expect(sidebarPaths).toContain('/nastaveni');
    expect(allDestinations()).not.toContain('/nastaveni');
    expect(allDestinations()).not.toContain('/administrace');
  });
});

/*
 * The smart search.
 *
 * Matko, 3. 10. 2026: "add a smart search that understands what I want." A
 * receptionist types "oběd", not "Otevírací doba"; "heslo", not
 * "Zabezpečení"; and on a Czech keyboard in a hurry she types "obed". So every
 * row carries the words somebody would TYPE, the match ignores case and
 * diacritics, and a row whose label says it outranks one that only a keyword
 * or a description says it.
 */
describe('the smart search', () => {
  const ids = (query: string) =>
    searchSections(SETTINGS_SECTIONS, query).flatMap((s) => s.items.map((i) => i.id));
  const first = (query: string) => searchSettingsItems(SETTINGS_SECTIONS, query)[0]?.item.id;

  it('gives every row words somebody would type', () => {
    for (const section of SETTINGS_SECTIONS) {
      for (const item of section.items) {
        expect(item.keywords.length, `${item.id} has no keywords`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('strips case and diacritics the same way on both sides', () => {
    expect(normalizeText('Otevírací  DOBA')).toBe('oteviraci doba');
    expect(normalizeText('Zaměstnanci')).toBe('zamestnanci');
  });

  it.each([
    ['oběd', 'pracovni-doba'],
    ['obed', 'pracovni-doba'],
    ['OBĚD', 'pracovni-doba'],
    ['polední', 'pracovni-doba'],
    ['heslo', 'dvoufazove'],
    ['2fa', 'dvoufazove'],
    ['ico', 'firma-a-faktury'],
    ['IČO', 'firma-a-faktury'],
    ['sleva', 'slevy'],
    ['procenta', 'slevy'],
    ['mrizka', 'vzhled-kalendare'],
    ['barvy', 'vzhled-kalendare'],
    ['anamneza', 'zdravotni-dotaznik'],
    ['sms', 'zpravy'],
    ['svatek', 'svatky'],
    ['opravneni', 'tym'],
    ['gdpr', 'souhlasy'],
    ['kc', 'cenik'],
  ])('"%s" finds %s, diacritics or not', (query, id) => {
    expect(ids(query)).toContain(id);
  });

  it('ranks a label hit above a keyword hit', () => {
    /* "ceník" is Ceník's own label; it is also a keyword elsewhere. */
    expect(first('cenik')).toBe('cenik');
    /* "dovolená" is in the label of Svátky a dovolené and a keyword of Nepřítomnost. */
    expect(first('dovolena')).toBe('svatky');
    expect(ids('dovolena')).toContain('nepritomnosti');
    /* "dokumenty" is Dokumenty's label and a keyword of Pravidla dokumentů. */
    expect(ids('dokumenty')[0]).toBe('dokumenty-sablony');
    expect(ids('dokumenty')).toContain('pravidla-dokumentu');
  });

  it('narrows with every word rather than widening', () => {
    expect(ids('obed pauza')).toContain('pracovni-doba');
    expect(ids('obed heslo')).toEqual([]);
  });

  it('keeps every row when nothing is typed', () => {
    expect(searchSections(SETTINGS_SECTIONS, '')).toBe(SETTINGS_SECTIONS);
    expect(searchSettingsItems(SETTINGS_SECTIONS, '  ').length).toBe(allDestinations().length);
  });

  it('searches only what this person may open', () => {
    const hers = visibleSections(RECEPTIONIST);
    expect(searchSettingsItems(hers, 'heslo').map((h) => h.item.id)).toEqual(['dvoufazove']);
    expect(searchSettingsItems(hers, 'opravneni')).toEqual([]);
  });
});

/*
 * Three levels: hub, group, item. The groups and their order are the Etapa 2
 * brief's, and every old destination is still reachable from one of them.
 */
describe('the groups', () => {
  it('are the four daily headings, then the account row and the Administrace', () => {
    expect(SETTINGS_SECTIONS.map((s) => s.label)).toEqual([
      'Provoz', 'Služby a ceny', 'Komunikace a dokumenty', 'Kluby', 'Můj účet', 'Administrace',
    ]);
  });

  it('no longer have a page of their own: a group leads to the page of its area', () => {
    expect(groupPath('provoz')).toBe('/nastaveni');
    expect(groupPath('administrace')).toBe('/administrace');
    expect(sectionById('administrace')?.label).toBe('Administrace');
    expect(sectionById('nope')).toBeNull();
    expect(sectionById(undefined)).toBeNull();
  });

  it('keep every destination the application had before the regrouping', () => {
    const reachable = new Set([...allDestinations(), ...SETTINGS_SECTIONS.flatMap((s) => s.items.flatMap((i) => i.aliases ?? []))]);
    for (const old of [
      '/working-hours', '/blokovany-cas', '/svatky', '/nepritomnosti', '/exceptions', '/nastaveni/vzhled-kalendare',
      '/calendars', '/admin', '/nastaveni/sluzby', '/activities', '/nastaveni/cenik', '/nastaveni/skupinove-slevy', '/vyhrazeni',
      '/nastaveni/sablony-emailu', '/nastaveni/pripominky', '/hodnoceni-pacientu', '/dotaznik-nastaveni',
      '/nastaveni/souhlasy', '/dokumenty-sablony', '/pravidla-dokumentu', '/nastaveni/udaje-pacienta',
      '/staff-management', '/nastaveni/zabezpeceni', '/audit-log', '/system-health',
    ]) {
      expect(reachable.has(old), `${old} is no longer in the catalogue`).toBe(true);
    }
  });

  it('send the older tiers-only discounts address to the new discounts item', () => {
    expect(settingsItemAt('/nastaveni/skupinove-slevy')?.item.id).toBe('slevy');
    expect(allDestinations()).toContain('/nastaveni/slevy');
  });

  it('give the new screens the routes the other agents build to', () => {
    const to = Object.fromEntries(SETTINGS_SECTIONS.flatMap((s) => s.items.map((i) => [i.id, i.to])));
    expect(to).toMatchObject({
      slevy: '/nastaveni/slevy',
      'barvy-sluzeb': '/nastaveni/barvy-sluzeb',
      'rychla-registrace': '/nastaveni/rychla-registrace',
      'firma-a-faktury': '/nastaveni/firma-a-faktury',
      'media-a-texty': '/nastaveni/media-a-texty',
      'uloziste-medii': '/nastaveni/uloziste-medii',
      'nastaveni-klubu': '/nastaveni/kluby',
      'blokace-klubu': '/vyhrazeni',
      integrace: '/nastaveni/integrace',
      'historie-zmen': '/nastaveni/historie-zmen',
    });
  });

  it('counts items in Czech', () => {
    expect(itemCountLabel(1)).toBe('1 položka');
    expect(itemCountLabel(3)).toBe('3 položky');
    expect(itemCountLabel(7)).toBe('7 položek');
  });

  it('finds an item by a current value the caller knows', () => {
    const hit = searchSettingsItems(SETTINGS_SECTIONS, '15 %', { slevy: 'od 10 osob 15 %' });
    expect(hit.map((h) => h.item.id)).toContain('slevy');
  });

  /* Tým / Zaměstnanci / Zabezpečení "looked the same": three rows, two of them one screen. */
  it('never offers two rows for one screen', () => {
    const all = allDestinations();
    expect(new Set(all).size).toBe(all.length);
    expect(SETTINGS_SECTIONS.flatMap((s) => s.items).filter((i) => i.to === '/staff-management')).toHaveLength(1);
  });
});

/*
 * Two areas, one list (Matko, 1. 11. 2026): Nastavení for the daily work, Administrace for the rest. The area and the
 * `common` flag are fields of the catalogue's items.
 */
describe('the two areas', () => {
  const items = SETTINGS_SECTIONS.flatMap((s) => s.items);

  it('give every item one area, the area of its section', () => {
    for (const section of SETTINGS_SECTIONS) {
      for (const item of section.items) expect(item.area, item.id).toBe(section.area);
    }
  });

  it('put exactly the decided screens in the Administrace', () => {
    expect(items.filter((i) => i.area === 'admin').map((i) => i.id).sort()).toEqual([
      'audit', 'bezpecnostni-pravidla', 'fronta-emailu', 'firma-a-faktury', 'historie-zmen', 'integrace', 'media-a-texty',
      'souhlasy', 'tym', 'uloziste-medii', 'verejny-web', 'zabezpeceni-zalohy', 'zdravi',
    ].sort());
  });

  it('flag exactly the decided screens as the most used', () => {
    expect(items.filter((i) => i.common === true).map((i) => i.id).sort()).toEqual([
      'blokovany-cas', 'cenik', 'dokumenty-sablony', 'kalendare', 'nastaveni-klubu', 'nepritomnosti', 'pracovni-doba',
      'sluzby', 'svatky', 'zdravotni-dotaznik', 'zpravy',
    ].sort());
    expect(items.filter((i) => i.area === 'admin' && i.common === true)).toEqual([]);
  });

  it('keep the rest of the daily screens for the closed list', () => {
    const rest = items.filter((i) => i.area === 'daily' && i.common !== true && i.id !== 'dvoufazove').map((i) => i.id).sort();
    expect(rest).toEqual([
      'barvy-sluzeb', 'blokace-klubu', 'cinnosti', 'dochazka', 'emaily-kluby', 'emaily-portal', 'emaily-rezervace', 'hodnoceni-pacientu', 'odkaz-registrace', 'platnost-prohlidek', 'pravidla-dokumentu',
      'rychla-registrace', 'slevy', 'udaje-pacienta', 'vyjimky', 'vzhled-kalendare', 'zmeny-rezervaci',
    ].sort());
  });

  it('give everybody the account row, named "Můj účet a zabezpečení"', () => {
    const own = visibleSections([]).flatMap((s) => s.items).find((i) => i.id === 'dvoufazove');
    expect(own?.label).toBe('Můj účet a zabezpečení');
    expect(own?.requires).toBeUndefined();
  });

  it('shows the Administrace only to somebody holding users.manage or settings.clinic.manage', () => {
    expect(canSeeAdmin([])).toBe(false);
    expect(canSeeAdmin(RECEPTIONIST)).toBe(false);
    expect(canSeeAdmin(['questionnaires.manage', 'communication.manage', 'roles.manage'])).toBe(false);
    expect(canSeeAdmin(['users.manage'])).toBe(true);
    expect(canSeeAdmin(new Set(['settings.clinic.manage']))).toBe(true);

    for (const held of [[], RECEPTIONIST, ['questionnaires.manage', 'communication.manage']]) {
      expect(visibleSections(held).some((s) => s.area === 'admin')).toBe(false);
      expect(searchSettingsItems(visibleSections(held), 'audit').map((h) => h.item.area)).not.toContain('admin');
      expect(visibleSections(held, 'admin')).toEqual([]);
    }
    expect(visibleSections(['users.manage'], 'admin').flatMap((s) => s.items.map((i) => i.id))).toEqual(['tym']);
  });

  it('can narrow to one area', () => {
    expect(visibleSections(EVERYTHING, 'daily').every((s) => s.area === 'daily')).toBe(true);
    expect(visibleSections(EVERYTHING, 'admin').every((s) => s.area === 'admin')).toBe(true);
  });

  it('keep every older address alive', () => {
    expect(legacyGroupPath('provoz')).toBe('/nastaveni');
    expect(legacyGroupPath('komunikace')).toBe('/nastaveni');
    expect(legacyGroupPath('dokumenty')).toBe('/nastaveni');
    expect(legacyGroupPath('system')).toBe('/administrace');
    expect(legacyGroupPath('vzhled-webu')).toBe('/administrace');
    expect(legacyGroupPath('neznama')).toBe('/nastaveni');
    expect(legacyGroupPath(undefined)).toBe('/nastaveni');
    expect(areaAt('/administrace')).toBe('admin');
    expect(areaAt('/staff-management/anything')).toBe('admin');
    expect(areaAt('/admin')).toBe('admin');
    expect(areaAt('/working-hours')).toBe('daily');
    expect(areaAt('/nastaveni')).toBe('daily');
    expect(areaAt('/settings/system')).toBe('daily');
    expect(areaAt('/patients')).toBeNull();
    expect(areaPath('admin')).toBe('/administrace');
  });

  it('finds the security rules by what a person would type', () => {
    const all = visibleSections(EVERYTHING);
    expect(searchSettingsItems(all, 'potvrdit heslem')[0]?.item.id).toBe('bezpecnostni-pravidla');
    expect(searchSettingsItems(all, 'nečinnost')[0]?.item.id).toBe('bezpecnostni-pravidla');
  });
});
