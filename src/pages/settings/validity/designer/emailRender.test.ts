import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clinicExtraOf, clinicInfoOf, hoursRows, mapsUrlOf, sampleData } from './clinicInfo';
import { DATA_URL, buildAllTemplates, buildTemplate, contentHash, replaceDataUrls, resetUploadCache } from './emailBuild';
import type { BuildImages } from './emailBuild';
import { KIND_IDS, MOTIF_IDS, SECTION_LAYOUTS, copyLookToAll, freshDoc, freshKind, parseKind, serializeKind, subjectOf } from './designModel';
import type { DesignDoc, KindDesign, KindId } from './designModel';
import { renderEmail } from './emailRender';
import type { RenderInput } from './emailRender';
import { iconSvg } from './browserImages';

const PNG = (tag: string) => `data:image/png;base64,${btoa(tag)}`;
const images: BuildImages = {
  icon: (name, color, style) => PNG(`icon:${name}:${color}:${style}`),
  monogram: (text) => PNG(`mono:${text}`),
  map: (accent, dark, w, h) => `data:image/jpeg;base64,${btoa(`map:${accent}:${dark}:${w}x${h}`)}`,
  settled: () => Promise.resolve(),
};
const clinic = clinicInfoOf({ name: 'Ordinace Test', phone: '+420 111 222 333', email: 'recepce@test.example', address: 'Ulice 1, Praha 4 – Michle', bookingEnabled: true, openingHours: 'Po–Pá 7:00–18:00; So 8:00–12:00' }, { city: 'Praha 4 – Michle', parking: 'Garáže' });

const input = (kind: KindId, design: KindDesign, over: Partial<RenderInput> = {}): RenderInput => ({
  kind, design, mode: 'template', data: {}, clinicName: clinic.name, hours: clinic.hours, mapsUrl: mapsUrlOf(clinic.address), origin: 'https://app.test',
  images, planOffsets: [-30, -7, 14], nowOffset: -30, ...over,
});

describe('the saved e-mail keeps every client detail as {{key}}', () => {
  it.each(KIND_IDS.flatMap((kind) => MOTIF_IDS.map((motif) => [kind, motif] as const)))('%s / %s', (kind, motif) => {
    const design = freshKind(kind);
    design.design = motif;
    const { html, subject } = renderEmail(input(kind, design));
    expect(html).toContain('{{klient.osloveni}}');
    expect(html).toContain('{{odkaz.objednat}}');
    expect(html).toContain('{{odkaz.odhlasit}}');
    expect(html).toContain('{{odkaz.odpoved}}?odpoved=');
    expect(html).toContain('tel:{{klinika.telefon}}');
    expect(html).toContain('mailto:{{klinika.email}}');
    expect(html).toContain('{{klinika.nazev}}');
    expect(html).toContain('https://www.google.com/maps/search/?api=1&amp;query=Ulice%201');
    // nothing of the sample client or of the clinic is baked into the text
    for (const sample of ['Nováku', 'Novák', '24. 1. 2027', 'recepce@test.example', '+420 111 222 333']) expect(html).not.toContain(sample);
    expect(html).not.toMatch(/href="#"/);
    expect(subject).not.toMatch(/<|>/);
    expect(html).toContain('https://app.test/email/fonts/');
  });

  it('shows the details the clinic has not filled in red in the preview, and never in the saved e-mail', () => {
    const empty = clinicInfoOf({ name: '', phone: '', email: '', address: '', bookingEnabled: true }, { city: '', parking: '' });
    for (const kind of KIND_IDS) {
      for (const motif of MOTIF_IDS) {
        const design = freshKind(kind);
        design.design = motif;
        const live = renderEmail(input(kind, design, { mode: 'preview', data: sampleData('M', -30, empty), hours: [['[Otevírací doba není nastavená]', '']], address: '' })).html;
        const body = live.slice(live.indexOf('<table'));
        const inText = body.replace(/<span data-missing=""[^>]*>[^<]*<\/span>/g, '').replace(/<[^>]*>/g, '');
        expect(body).toMatch(/<span data-missing=""[^>]*>\[Otevírací doba není nastavená\]/);
        expect(inText).not.toContain('není nastaven');
        expect(renderEmail(input(kind, design, { address: '' })).html).not.toContain('data-missing');
      }
    }
  });

  it('draws every layout of the three variable sections', () => {
    for (const [section, layouts] of Object.entries(SECTION_LAYOUTS)) {
      for (const n of Object.keys(layouts).map(Number)) {
        for (const motif of MOTIF_IDS) {
          const design = freshKind('before');
          design.design = motif;
          const s = design.designs[motif].sections[section];
          expect(s).toBeDefined();
          if (s) s.layout = n;
          const { html } = renderEmail(input('before', design));
          expect(html).toContain('{{odkaz.odhlasit}}');
        }
      }
    }
  });

  it('the photos come from the web and the opening hours are baked from the clinic', () => {
    const design = freshKind('before');
    const { html } = renderEmail(input('before', design));
    expect(html).toContain('https://app.test/email/motiv1.jpg');
    expect(html).toContain('Po–Pá');
    expect(html).toContain('18:00');
    expect(html).toContain('So');
  });

  it('answer links follow their texts: "Termín už mám" books, in the "after" and "check" mails the first answer is "had it"', () => {
    const before = renderEmail(input('before', freshKind('before'))).html;
    expect(before.indexOf('odpoved=booked')).toBeLessThan(before.indexOf('odpoved=examined'));
    const check = renderEmail(input('check', freshKind('check'))).html;
    expect(check.indexOf('odpoved=examined')).toBeLessThan(check.indexOf('odpoved=booked'));
    expect(check).toContain('Proběhla už');
    expect(check).toContain('Prohlídku mám za sebou');
    expect(check).toContain('Termín mám teprve objednaný');
  });
});

describe('the plan timeline', () => {
  const withPs = (kind: KindId): KindDesign => {
    const design = freshKind(kind);
    const s = design.designs.motiv1.sections.booked;
    if (s) s.layout = 3;
    return design;
  };

  it('is one placeholder in the saved e-mail and one fragment per reminder', () => {
    const r = renderEmail(input('before', withPs('before')));
    expect(r.html).toContain('{{plan.casova_osa}}');
    expect(r.html).not.toContain('tento e-mail');
    for (const offset of [-30, -7, 14]) {
      const cells = r.planCells(offset);
      expect(cells.match(/<td /g)).toHaveLength(3);
      expect(cells).toContain('tento e-mail');
      expect(cells.match(/tento e-mail/g)).toHaveLength(1);
    }
    expect(r.planCells(-7)).toContain('odesláno');
    expect(r.planCells(-30)).toContain('připravujeme');
  });

  it('is drawn in place in the preview', () => {
    const r = renderEmail(input('before', withPs('before'), { mode: 'preview', data: sampleData('M', -7, clinic) }));
    expect(r.html).not.toContain('{{plan.casova_osa}}');
    expect(r.html).toContain('7 dní před');
    expect(r.html).toContain('tento e-mail');
  });

  it('is left out of the check e-mail', () => {
    expect(renderEmail(input('check', withPs('check'))).html).not.toContain('{{plan.casova_osa}}');
  });
});

describe('the preview', () => {
  it('fills the sample client and the clinic in, with the gender words', () => {
    const woman = renderEmail(input('before', freshKind('before'), { mode: 'preview', data: sampleData('F', -30, clinic) })).html;
    expect(woman).toContain('Dobrý den, paní Nováková');
    expect(woman).toContain('mohla');
    expect(woman).toContain('Ordinace Test');
    expect(woman).toContain('href="tel:+420111222333"');
    const man = renderEmail(input('before', freshKind('before'), { mode: 'preview', data: sampleData('M', -30, clinic) })).html;
    expect(man).toContain('pane Nováku');
    expect(man).toContain('mohl');
    expect(man).not.toContain('{{klient.');
  });

  it('is clickable and outlined only when asked', () => {
    const plain = renderEmail(input('before', freshKind('before'), { mode: 'preview', data: sampleData('M', -30, clinic) })).html;
    expect(plain).not.toContain('data-sec');
    const live = renderEmail(input('before', freshKind('before'), { mode: 'preview', data: sampleData('M', -30, clinic), outline: '#123456' })).html;
    expect(live).toContain('data-sec="intro"');
    expect(live).toContain('#123456');
  });

  it('a hidden section is not drawn', () => {
    const design = freshKind('before');
    const s = design.designs.motiv1.sections.contact;
    if (s) s.show = false;
    const r = renderEmail(input('before', design));
    expect(r.html).not.toContain('tel:{{klinika.telefon}}');
    expect(r.html).toContain('{{odkaz.odhlasit}}');
  });
});

describe('the build of what is saved', () => {
  beforeEach(() => resetUploadCache());

  it('leaves no data: picture behind and uploads each picture once', async () => {
    const upload = vi.fn((dataUrl: string) => Promise.resolve(`https://api.test/assets/${contentHash(dataUrl).replace(/\W/g, '')}.png`));
    const doc = freshDoc();
    doc.before.logo = PNG('my-logo');
    const sections = doc.before.designs.motiv1.sections;
    if (sections.end) sections.end.portrait = PNG('face');
    const built = await buildAllTemplates({ doc, clinic, stepOffsets: [-30, -7, 14], origin: 'https://app.test', images, upload });
    expect(built.map((b) => b.kind)).toEqual(['before', 'on', 'after', 'check']);
    for (const t of built) {
      expect(t.html).not.toMatch(DATA_URL);
      expect(t.designJson).not.toMatch(DATA_URL);
      expect(t.html).toContain('{{odkaz.odhlasit}}');
      expect(t.subject.length).toBeGreaterThan(5);
      expect(t.subject).not.toMatch(/<|&nbsp;/);
      expect(t.bodyHtml).toContain('<p>');
    }
    const before = built[0];
    expect(before?.html).toContain('https://api.test/assets/');
    expect(before?.designJson).toContain('https://api.test/assets/');
    expect(before?.designJson).not.toContain('data:');
    const calls = upload.mock.calls.map((c) => c[0]);
    expect(new Set(calls).size).toBe(calls.length);
    expect(calls.some((c) => c.startsWith('data:image/jpeg'))).toBe(true);
    const again = upload.mock.calls.length;
    await buildTemplate('before', { doc, clinic, stepOffsets: [-30, -7, 14], origin: 'https://app.test', images, upload });
    expect(upload.mock.calls.length).toBe(again);
  });

  it('draws the plan for every reminder of the steps, but not for the check', async () => {
    const upload = vi.fn((dataUrl: string) => Promise.resolve(`https://api.test/${contentHash(dataUrl).replace(/\W/g, '')}.png`));
    const doc = freshDoc();
    for (const kind of KIND_IDS) {
      const s = doc[kind].designs.motiv1.sections.booked;
      if (s) s.layout = 3;
    }
    const ctx = { doc, clinic, stepOffsets: [14, -30, -7, -30], origin: 'https://app.test', images, upload };
    const before = await buildTemplate('before', ctx);
    expect(before.plan?.map((p) => p.offsetDays)).toEqual([-30, -7, 14]);
    expect(before.plan?.every((p) => p.html.includes('tento e-mail'))).toBe(true);
    expect(before.html).toContain('{{plan.casova_osa}}');
    expect((await buildTemplate('check', ctx)).plan).toEqual([]);
    // when the days of the steps change, the plan follows
    const changed = await buildTemplate('before', { ...ctx, stepOffsets: [-14, 3] });
    expect(changed.plan?.map((p) => p.offsetDays)).toEqual([-14, 3]);
  });

  it('replaces data URLs in several texts with a limited number of parallel uploads', async () => {
    let running = 0;
    let peak = 0;
    const upload = async (u: string): Promise<string> => { running += 1; peak = Math.max(peak, running); await Promise.resolve(); running -= 1; return `https://x.test/${u.length}`; };
    const urls = Array.from({ length: 20 }, (_, i) => PNG(`pic-${i}-${'x'.repeat(i)}`));
    const [a] = await replaceDataUrls([urls.map((u) => `<img src="${u}">`).join('')], upload, 4);
    expect(a).not.toContain('data:');
    expect(peak).toBeLessThanOrEqual(4);
  });
});

describe('the design state', () => {
  it('survives a save and a load, and a missing part is filled from the fresh design', () => {
    const design = freshKind('after');
    design.design = 'motiv3';
    expect(parseKind('after', serializeKind(design))).toEqual(design);
    const old = JSON.parse(serializeKind(design)) as Record<string, unknown>;
    delete (old.designs as Record<string, unknown>).motiv4;
    expect(parseKind('after', JSON.stringify(old)).designs.motiv4.sections.hero).toBeDefined();
    expect(parseKind('after', 'not json').design).toBe('motiv1');
    expect(parseKind('after', null).designs.motiv1.subject).toContain('Platnost Vaší prohlídky skončila');
  });

  it('"Použít stejný vzhled pro všechny" copies the look and keeps every kind its own texts', () => {
    const doc: DesignDoc = freshDoc();
    doc.before.design = 'motiv2';
    doc.before.designs.motiv2.colors.accent = '#112233';
    const out = copyLookToAll(doc, 'before');
    for (const kind of KIND_IDS) {
      expect(out[kind].design).toBe('motiv2');
      expect(out[kind].designs.motiv2.colors.accent).toBe('#112233');
      expect(out[kind].designs.motiv2.subject).toBe(freshKind(kind).designs.motiv2.subject);
    }
    expect(out.check.designs.motiv2.sections.booked?.fields.title).toBe('Proběhla už prohlídka?');
  });

  it('the four kinds have their own subject and the check asks the question', () => {
    const subjects = KIND_IDS.map((k) => freshKind(k).designs.motiv1.subject);
    expect(new Set(subjects).size).toBe(4);
    const booked = freshKind('check').designs.motiv1.sections.booked?.fields;
    expect(booked?.a1).toBe('Prohlídku mám za sebou');
    expect(booked?.a2).toBe('Termín mám teprve objednaný');
    expect(booked?.a3).toBe('Nepřeji si další připomínky');
  });
});

describe('clinic details', () => {
  it('turns the opening hours text into rows, and keeps text it cannot split as one row', () => {
    expect(hoursRows('Po–Pá 7:00–18:00; So 8–12; Ne zavřeno')).toEqual([['Po–Pá', '7:00–18:00'], ['So', '8–12'], ['Ne', 'zavřeno']]);
    expect(hoursRows('Dle domluvy')).toEqual([['Dle domluvy', '']]);
    expect(hoursRows('')).toEqual([]);
  });

  it('builds the map link from the address, and city and parking come from Údaje ordinace', () => {
    expect(mapsUrlOf('Ulice 1, Praha')).toBe('https://www.google.com/maps/search/?api=1&query=Ulice%201%2C%20Praha');
    expect(clinic.city).toBe('Praha 4 – Michle');
    expect(clinicInfoOf(undefined).city).toBe('');
    expect(clinicExtraOf({ 'pub.contactCity': ' Brno ', 'pub.parkingInfo': 'Tramvaj 4' })).toEqual({ city: 'Brno', entrance: '', parking: 'Tramvaj 4' });
  });

  it('draws icons as SVG for every style', () => {
    for (const style of ['duo', 'soft', 'solid', 'line'] as const) expect(iconSvg('phone', '#112233', style)).toContain('<svg');
    expect(iconSvg('does-not-exist', '#112233', 'duo')).toBeNull();
  });
});

describe('without a clinic address', () => {
  it.each([1, 2, 3, 4])('footer layout %i leaves out the map, the address and the Navigovat button', (layout) => {
    const design = freshKind('before');
    const footer = design.designs[design.design].sections.footer;
    if (footer === undefined) throw new Error('no footer');
    footer.layout = layout;
    const withAddr = renderEmail(input('before', design, { address: clinic.address })).html;
    const without = renderEmail(input('before', design, { address: '' })).html;
    const MAP = btoa('map:').slice(0, 5); // the stub map picture
    expect(withAddr).toContain(MAP);
    expect(without).not.toContain(MAP);
    expect(without).not.toContain('google.com/maps');
    expect(without).not.toContain('Navigovat');
    expect(without).not.toContain('{{klinika.adresa}}');
    expect(without).toContain('Po–Pá');
    expect(without).toContain('{{odkaz.odhlasit}}');
    /* The live preview shows the layout as it will be, with the sample map. */
    const live = renderEmail(input('before', design, { mode: 'preview', address: '', data: sampleData('M', -30, clinic) })).html;
    expect(live).toContain(MAP);
    expect(live).toContain('Navigovat');
  });
});

describe('the end of validity in the subject', () => {
  const DATE = '{{prohlidka.platnost_do}}';
  it('is written before the end and on the day, and can be switched off', () => {
    const before = freshKind('before');
    expect(subjectOf('before', before)).toBe(`Platnost do ${DATE} · Blíží se čas pravidelné sportovní prohlídky`);
    expect(subjectOf('on', freshKind('on'))).toBe(`Dnes končí platnost Vaší sportovní prohlídky (${DATE})`);
    before.subjectDate = false;
    expect(subjectOf('before', before)).toBe('Blíží se čas pravidelné sportovní prohlídky');
    expect(subjectOf('before', parseKind('before', serializeKind(before)))).toBe('Blíží se čas pravidelné sportovní prohlídky');
  });

  it('is never in the other two e-mails, never twice, and never makes an empty subject look filled', () => {
    expect(subjectOf('after', freshKind('after'))).not.toContain(DATE);
    expect(subjectOf('check', freshKind('check'))).not.toContain(DATE);
    const own = freshKind('before');
    own.designs.motiv1.subject = `Končí ${DATE}`;
    expect(subjectOf('before', own)).toBe(`Končí ${DATE}`);
    own.designs.motiv1.subject = '';
    expect(subjectOf('before', own)).toBe('');
  });

  it('the preview shows the date itself', () => {
    const { subject } = renderEmail(input('before', freshKind('before'), { mode: 'preview', data: { 'prohlidka.platnost_do': '24. 1. 2027' } }));
    expect(subject).toBe('Platnost do 24. 1. 2027 · Blíží se čas pravidelné sportovní prohlídky');
  });
});
