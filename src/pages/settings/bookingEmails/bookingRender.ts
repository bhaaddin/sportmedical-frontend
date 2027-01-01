/*
 * How the parts of the appointment e-mails look; what only a club's e-mail has is in clubRender.ts, the portal's in portalRender.ts. Only the parts: colours, icons, buttons, dark mode, contact, map
 * and the page around them come from the shared renderer (validity/designer/emailRender.ts), so every setting of the
 * editor works here exactly as in the validity reminders. Tables and inline styles only - it is an e-mail.
 */
import { hexA, lum, mixHex } from '../validity/designer/colorMath';
import { motifOf, plainText } from '../validity/designer/designModel';
import type { ButtonDefaults, CustomEmail, RenderResult } from '../validity/designer/emailRender';
import { esc, renderEmail } from '../validity/designer/emailRender';
import type { ImageSource } from '../validity/designer/emailRender';
import { mapsUrlOf } from '../validity/designer/clinicInfo';
import type { ClinicInfo } from '../validity/designer/clinicInfo';
import { missingText } from '../validity/clinicGaps';
import { BOOKING_MOTIFS, CHANGES, bookingSubject, isDrawnPicture, savedSubject } from './bookingDesign';
import type { BookingDesign } from './bookingDesign';
import { isClubKind, isPortalKind } from './bookingKinds';
import type { BookingKind } from './bookingKinds';
import { clubBody } from './clubRender';
import { portalBody } from './portalRender';

/** In a narrow window the title is smaller, and on a phone the opening is as tall as its picture at that width: the text never lies over the drawing. */
const MOBILE_CSS = '@media (max-width:660px){.bt{font-size:34px!important;letter-spacing:-1.4px!important;max-width:248px!important}}@media (max-width:520px){.bh{height:250px!important}.bp{padding-top:20px!important}.bt{font-size:30px!important;letter-spacing:-1.2px!important;padding-top:22px!important;max-width:214px!important}.bk{font-size:18px!important}.bd{font-size:13px!important;margin-top:8px!important}.bn{font-size:40px!important;letter-spacing:-2px!important}.bc{padding-left:18px!important;padding-right:18px!important}.bg{font-size:9px!important;letter-spacing:.6px!important;padding:6px 8px!important}.bq{white-space:normal!important;text-align:center!important;letter-spacing:.2px!important}.bq img{display:none!important}.bs{font-size:14px!important}.cn{font-size:22px!important}.cl{font-size:17px!important;margin-top:8px!important;max-width:200px!important}.lf{width:112px!important}}@media (max-width:380px){.bt{font-size:26px!important;letter-spacing:-1px!important}}';
const HEIGHT = 386;
const R = 18;

function bodyOf(kind: BookingKind): CustomEmail['body'] {
  return (kit) => {
    const { S, F, D, B, H, sec, card, mu, line, onlyWith, link, state, dark, smallIco } = kit;
    const accent = state.colors.accent;
    const pad = '48px';
    /* The accent is deep; on a dark page the same text needs a lighter one. */
    const light = mixHex(state.iconColor ?? accent, '#ffffff', 0.55);
    dark.push(`.tn{color:${light}!important}`);
    for (const k of ['contact', 'footer']) dark.push(`.s-${k} [style*="color:${accent}"]{color:${light}!important}`);
    const text = (k: string, f: string): string => (plainText(F(k, f)) === '' ? '' : F(k, f));
    const block = (html: string, attrs: string): string => (html === '' ? '' : `<div ${attrs}">${html}</div>`);
    const label = (html: string, extra = ''): string => block(html, `class="tn" style="font:700 11px/1.4 ${B};letter-spacing:1.4px;text-transform:uppercase;color:${accent};${extra}`);
    const rule = (k: string, style = 'solid'): string => `<div class="hl" style="border-top:1px ${style} ${line(k)};font-size:0;line-height:0">&nbsp;</div>`;
    const heading = (k: string, size = 26, extra = ''): string => block(text(k, 'title'), `style="font:700 ${size}px/1.22 ${H};letter-spacing:-.7px;${extra}`);
    const para = (k: string, f = 'text', extra = ''): string => block(text(k, f), `${mu(k)};font:400 16px/1.65 ${B};${extra}`);
    const chip = (k: string, slot: string, w = 40): string => (S(k).icons[slot] ? `<td width="${w + 14}" valign="middle" style="padding-right:14px">${kit.ico(k, slot, w)}</td>` : '');

    const bigButton = (k: string, label_: string, href: string, over: Partial<ButtonDefaults> = {}): string => kit.btnHtml(k, {
      style: 'fill', color: S(k).btn ?? accent, text: S(k).fg, bg: S(k).bg, h: 56, fs: 16, r: 12, weight: 700, upper: false, wmode: 'full', w: 320, align: 'left', maxW: 584, shadow: 'none', icon: '', ...over,
    }, label_, href);

    /* A changed booking says its title and text for what really changed: the server keeps the one that is true. */
    const byChange = (field: string, draw: (field: string) => string): string => (kind === 'moved' ? CHANGES.map((c) => onlyWith(c.key, draw(field + c.field))).join('') : draw(field));

    /* The two halves of a moved appointment: what was, and what is now. */
    const before = (): string => mixHex(S('term').card ?? '#ffffff', state.colors.ink, 0.04);
    const after = (): string => mixHex(S('term').card ?? '#ffffff', accent, 0.12);
    const stripHalf = (cls: string, bg: string, corners: string): string => `<td class="${cls}" width="50%" height="30" bgcolor="${bg}" style="height:30px;background-color:${bg};border-radius:${corners};font-size:0;line-height:0">&nbsp;</td>`;

    /* ── opening: the picture (or colour, or gradient), the logo, the badge and the title ── */
    const opening = (): string => {
      const s = S('header');
      const m = kit.media('header');
      const own = m.photo && !isDrawnPicture(state.photo);
      const badge = text('header', 'badge') === '' ? '' : `<span class="bg${isClubKind(kind) ? ' bq' : ''} f-header" style="display:inline-block;border:1px solid ${hexA(s.fg, 0.45)};border-radius:20px;padding:7px 14px;font:700 11px/1.3 ${B};letter-spacing:1.2px;text-transform:uppercase;color:${s.fg};white-space:nowrap">${smallIco('header', 'badge', s.fg, 14)}${F('header', 'badge')}</span>`;
      // The white strip is the top of the card with the appointment: the card looks as if it lay over the picture.
      const strip = kind === 'remind' ? '&nbsp;'
        : kind === 'moved' ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${onlyWith('zmena.termin', `<tr>${stripHalf('bo', before(), `${R}px 0 0 0`)}${stripHalf('bw', after(), `0 ${R}px 0 0`)}</tr>`)}${onlyWith('zmena.jen_cinnost', `<tr>${stripHalf('bw', after(), `${R}px ${R}px 0 0`).replace('width="50%"', 'width="100%"')}</tr>`)}</table>`
          : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td class="c-term" height="30" bgcolor="${card('term')}" style="height:30px;background-color:${S('term').card};border-radius:${R}px ${R}px 0 0;font-size:0;line-height:0">&nbsp;</td></tr></table>`;
      const inner = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="bh" height="${HEIGHT}" style="height:${HEIGHT}px"><tr><td valign="top" style="padding:0">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td class="px bp" valign="middle" style="padding:34px 0 0 ${pad}">${kit.logo}</td><td class="px bp" valign="middle" align="right" style="padding:34px ${pad} 0 0">${badge}</td></tr></table>
        <div class="px" style="padding:0 ${pad}">${byChange('title', (f) => block(F('header', f), `class="bt f-header" style="font:700 ${kind === 'remind' ? 50 : 54}px/1.06 ${H};letter-spacing:-2.4px;color:${s.fg};padding-top:${kind === 'cancelled' ? 34 : 44}px;max-width:${kind === 'cancelled' ? 360 : 390}px`))}${block(text('header', 'date'), isClubKind(kind) ? `class="cl f-header" style="font:700 24px/1.25 ${H};letter-spacing:-.4px;color:${s.fg};margin-top:14px;max-width:390px;word-break:break-word` : `class="bd f-header" style="font:700 18px/1.4 ${B};color:${s.fg};margin-top:14px`)}</div>
        </td></tr><tr><td class="px" valign="bottom" style="padding:0 ${pad}">${strip}</td></tr></table>`;
      // Over a photo of one's own the title needs a quiet ground; the drawn pictures leave room for it themselves.
      const veil = own ? `linear-gradient(90deg,${hexA(s.bg, 0.94)} 0%,${hexA(s.bg, 0.7)} 45%,${hexA(s.bg, 0)} 88%),` : '';
      return sec('header', m.photo
        ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td class="bh" background="${kit.photo}" bgcolor="${s.bg}" valign="top" style="background-color:${s.bg};background-image:${veil}url('${kit.photo}');background-size:cover;background-position:right center;background-repeat:no-repeat;height:${HEIGHT}px">${kit.vmlBg(kit.photo, HEIGHT, s.bg, inner)}</td></tr></table>`
        : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td class="bh" bgcolor="${m.base}" valign="top" style="${m.css};height:${HEIGHT}px">${kit.vmlFill(m.fill, HEIGHT, inner)}</td></tr></table>`);
    };

    /* ── the appointment: the booked service and the patient's name are always here ── */
    const service = (icon = true): string => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${icon ? chip('term', 'service') : ''}<td valign="middle">${label(text('term', 'l1'))}
      <div class="bs2" style="font:700 18px/1.4 ${B};margin-top:4px">${D('termin.nazev')}</div>${onlyWith('termin.skupina', `<div ${mu('term')};font:400 14px/1.5 ${B};margin-top:2px">${D('termin.skupina')}</div>`)}</td></tr></table>`;
    /* Another activity: what was booked, crossed out, and what is booked now; the group only when that changed too. */
    const changedService = (): string => {
      const group = (key: string): string => onlyWith('zmena.sluzba', onlyWith(key, `<div ${mu('term')};font:400 14px/1.5 ${B};margin-top:2px">${D(key)}</div>`));
      const icon = chip('term', 'service');
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        <tr>${icon === '' ? '' : '<td width="54" style="font-size:0;line-height:0">&nbsp;</td>'}<td valign="middle" style="padding-bottom:16px">${block(text('term', 'so'), `${mu('term')};font:700 11px/1.4 ${B};letter-spacing:1.4px;text-transform:uppercase`)}<div ${mu('term')};font:400 16px/1.4 ${B};margin-top:4px">${struck(D('termin.puvodni_nazev'))}</div>${group('termin.puvodni_skupina')}</td></tr>
        <tr>${icon}<td valign="middle">${label(text('term', 'sn'))}<div class="bs2" style="font:700 18px/1.4 ${B};margin-top:4px">${D('termin.nazev')}</div>${group('termin.skupina')}</td></tr>
        ${onlyWith('zmena.jina_delka', `<tr>${icon === '' ? '' : '<td width="54" style="font-size:0;line-height:0">&nbsp;</td>'}<td valign="middle" class="bs" style="padding-top:12px;font:600 15px/1.5 ${B}">${smallIco('term', 'time', accent, 18)}${text('term', 'len') === '' ? '' : `${F('term', 'len')}: `}<span ${mu('term')};font-weight:400">${struck(D('termin.puvodni_delka'))}</span> <span style="white-space:nowrap">&rarr; ${D('termin.delka')}</span></td></tr>`)}</table>`;
    };
    /** Whose order the place belongs to; only an athlete from a club's link has it. */
    const club = (): string => `${label(text('term', 'club'))}<div class="bs" style="font:700 17px/1.4 ${B};margin-top:3px">${D('klub.nazev')}</div>`;
    const person = (length: boolean): string => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td valign="middle" class="bs" style="font:600 16px/1.5 ${B}">${smallIco('term', 'person', accent, 18)}${D('klient.cele_jmeno')}</td>${length ? `<td valign="middle" align="right" class="bs" style="font:600 16px/1.5 ${B};white-space:nowrap">${smallIco('term', 'time', accent, 18)}${D('termin.delka')}</td>` : ''}</tr></table>`;
    const struck = (html: string): string => `<span style="text-decoration:line-through">${html}</span>`;
    const appointment = (): string => {
      const s = S('term');
      if (kind === 'remind') return sec('term', `<div class="px" style="padding:28px ${pad} 0">${service()}${onlyWith('klub.nazev', `<div style="padding-top:16px">${club()}</div>`)}<div style="height:16px;font-size:0;line-height:0">&nbsp;</div>${person(true)}<div style="padding-top:26px">${rule('term')}</div></div>`);
      const cell = 'class="bc" style="padding:';
      const rows: string[] = [];
      const whole = kind === 'created' || kind === 'paperwork';
      if (whole) {
        rows.push(`<tr><td class="bc" valign="middle" style="padding:2px 0 24px 30px">${label(D('termin.den'))}<div class="bs3" style="font:700 22px/1.35 ${B};letter-spacing:-.3px;margin-top:4px">${D('termin.datum_slovy')}</div></td>
          <td class="bc" valign="middle" align="right" style="padding:2px 30px 24px 0"><span class="tn bn" style="font:700 62px/1 ${H};letter-spacing:-3.5px;color:${accent};white-space:nowrap">${D('termin.zacatek')}</span></td></tr>`);
      }
      if (kind === 'moved') {
        dark.push(`.bo{background-color:${mixHex(s.dcard ?? s.dbg, '#ffffff', 0.04)}!important}.bw{background-color:${mixHex(s.dcard ?? s.dbg, state.iconColor ?? accent, 0.32)}!important}`);
        /* A leaf of a calendar with the exact day. It is text in a table, not a picture: the server fills it in and it shows with pictures off. */
        const leaf = (now: boolean, key: (k: string) => string): string => {
          const quiet = mixHex(state.colors.ink, '#ffffff', 0.4);
          const head = now ? accent : quiet;
          return `<table role="presentation" class="lf" align="center" width="132" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="width:132px;margin:14px auto 0;background-color:#ffffff;border:${now ? `2px solid ${accent}` : `1px solid ${mixHex(state.colors.ink, '#ffffff', 0.75)}`};border-radius:14px;border-collapse:separate${now ? `;box-shadow:0 10px 24px ${hexA(state.colors.ink, 0.2)}` : ''}">
            <tr><td align="center" bgcolor="${head}" style="background-color:${head};border-radius:${now ? 11 : 12}px ${now ? 11 : 12}px 0 0;padding:9px 4px;font:700 12px/1.1 ${B};letter-spacing:1.4px;text-transform:uppercase;color:${lum(head) > 0.62 ? state.colors.ink : '#ffffff'}">${D(key('mesic'))}</td></tr>
            <tr><td align="center" style="padding:12px 4px 0;font:700 58px/1 ${H};letter-spacing:-3px;color:${now ? state.colors.ink : quiet}">${now ? D(key('den_cislo')) : struck(D(key('den_cislo')))}</td></tr>
            <tr><td align="center" style="padding:3px 4px 12px;font:600 14px/1.3 ${B};color:${now ? accent : quiet}">${D(key('den'))}</td></tr></table>`;
        };
        const half = (cls: string, bg: string, top: string, day: string, time: string): string => `<td class="${cls}" width="50%" valign="top" align="center" bgcolor="${bg}" style="background-color:${bg};padding:4px 10px 24px">${top}${day}<div style="margin-top:14px">${time}</div></td>`;
        const newTime = `<span class="tn" style="font:700 34px/1 ${H};letter-spacing:-1.4px;color:${accent};white-space:nowrap">${D('termin.zacatek')}</span>`;
        rows.push(onlyWith('zmena.termin', `<tr>${half('bo', before(), block(text('term', 'old'), `${mu('term')};font:700 11px/1.4 ${B};letter-spacing:1.4px;text-transform:uppercase`), leaf(false, (k) => `termin.puvodni_${k}`), `<span ${mu('term')};font:400 34px/1 ${H};letter-spacing:-1.4px;white-space:nowrap">${struck(D('termin.puvodni_zacatek'))}</span>`)}
          ${half('bw', after(), label(text('term', 'neu')), leaf(true, (k) => `termin.${k}`), newTime)}</tr>`));
        /* Only the activity changed: one leaf, and beside it that the time stays. */
        rows.push(onlyWith('zmena.jen_cinnost', `<tr><td colspan="2" class="bw bc" bgcolor="${after()}" style="background-color:${after()};padding:0 30px 24px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td valign="middle">${leaf(true, (k) => `termin.${k}`)}</td>
          <td valign="middle" style="padding:14px 0 0 22px">${label(text('term', 'stay'))}<div class="bs2" style="font:700 18px/1.4 ${B};margin:4px 0 8px">${D('termin.datum_slovy')}</div>${newTime}</td></tr></table></td></tr>`));
      }
      if (kind === 'cancelled') {
        rows.push(`<tr><td colspan="2" ${cell}4px 30px 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${chip('term', 'cancel', 48)}<td valign="middle">${label(text('term', 'old'))}
          <div class="bk" style="font:700 23px/1.35 ${H};letter-spacing:-.5px;margin-top:4px">${struck(`${D('termin.datum_slovy')} · ${D('termin.zacatek')}`)}</div><div class="bs" style="font:600 16px/1.5 ${B};margin-top:4px">${D('klient.cele_jmeno')}</div></td></tr></table></td></tr>`);
      }
      rows.push(`<tr><td colspan="2" ${cell}0 30px">${kind === 'moved' ? '' : rule('term')}</td></tr><tr><td colspan="2" ${cell}22px 30px ${kind === 'cancelled' ? 28 : 20}px">${kind === 'moved' ? `${onlyWith('zmena.jen_termin', service())}${onlyWith('zmena.cinnost', changedService())}` : service()}</td></tr>`);
      rows.push(onlyWith('klub.nazev', `<tr><td colspan="2" ${cell}0 30px ${kind === 'cancelled' ? 28 : 20}px">${club()}</td></tr>`));
      if (kind !== 'cancelled') rows.push(`<tr><td colspan="2" ${cell}0 30px">${rule('term', 'dashed')}</td></tr><tr><td colspan="2" ${cell}16px 30px 22px">${person(whole)}</td></tr>`);
      return sec('term', `<div class="px" style="padding:0 ${pad} 6px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="c-term hl" bgcolor="${card('term')}" style="background-color:${s.card};border:1px solid ${line('term')};border-top:0;border-radius:0 0 ${R}px ${R}px;border-collapse:separate;box-shadow:0 16px 32px -14px ${hexA(state.colors.ink, 0.22)}">${rows.join('')}</table></div>`);
    };

    /* ── the parts under it ── */
    const intro = (): string => sec('intro', `<div class="px" style="padding:40px ${pad} 0">${heading('intro', 24)}${byChange('text', (f) => para('intro', f, 'margin-top:12px'))}</div>`);
    const mainButton = (key: string, icon: string): string => {
      const html = bigButton('button', F('button', 'text'), link(key), { icon });
      return onlyWith(key, sec('button', `<div class="px" style="padding:28px ${pad} ${kit.btnReach('button')}px;text-align:${S('button').b?.align ?? 'left'}">${html}</div>`));
    };
    /** A quiet coloured card with an icon, a heading and a text (and a button). */
    const cardPart = (k: string, button = ''): string => sec(k, `<div class="px" style="padding:30px ${pad} 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="c-${k}" bgcolor="${card(k)}" style="background-color:${S(k).card};border-radius:${R}px;border-collapse:separate"><tr><td class="bc" style="padding:24px 28px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${S(k).icons.note ? `<td width="56" valign="top" style="padding-right:14px">${kit.ico(k, 'note', 42)}</td>` : ''}<td valign="middle">${heading(k, 19)}${block(text(k, 'text'), `${mu(k)};font:400 15.5px/1.6 ${B};margin-top:5px`)}${button === '' ? '' : `<div style="margin-top:16px">${button}</div>`}</td></tr></table></td></tr></table></div>`);
    const small: Partial<ButtonDefaults> = { h: 46, fs: 14.5, wmode: 'auto' };
    const finish = (): string => onlyWith('odkaz.dokonceni', cardPart('finish', bigButton('finish', F('finish', 'btn'), link('odkaz.dokonceni'), { ...small, text: '#ffffff', bg: S('finish').card ?? S('finish').bg, maxW: 440 })));
    const bring = (): string => {
      const items = ['b1', 'b2', 'b3', 'b4', 'b5'].map((f) => text('bring', f)).filter((v) => v !== '');
      const rows = items.map((v, i) => `<tr>${S('bring').icons.item ? `<td width="42" valign="top" class="hl" style="padding:13px 12px 13px 0;${i > 0 ? `border-top:1px solid ${line('bring')}` : ''}">${kit.ico('bring', 'item', 28)}</td>` : ''}<td valign="middle" class="hl" style="padding:15px 0;font:400 16px/1.5 ${B};${i > 0 ? `border-top:1px solid ${line('bring')}` : ''}">${v}</td></tr>`).join('');
      return sec('bring', `<div class="px" style="padding:34px ${pad} 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="c-bring" bgcolor="${card('bring')}" style="background-color:${S('bring').card};border-radius:${R}px;border-collapse:separate"><tr><td class="bc" style="padding:26px 30px 16px">${heading('bring', 23, 'margin-bottom:8px')}<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table></td></tr></table></div>`);
    };
    const same = (): string => {
      // Without an address the line about the place would be an empty one.
      const place = (html: string): string => (/klinika\.adresa/.test(state.sections.same?.fields.v2 ?? '') ? onlyWith('klinika.adresa', html) : html);
      const row = (slot: string, l: string, v: string, first: boolean): string => (text('same', l) === '' && text('same', v) === '' ? '' : `<tr>${S('same').icons[slot] ? `<td width="56" valign="middle" class="hl" style="padding:14px 0;${first ? '' : `border-top:1px solid ${line('same')}`}">${kit.ico('same', slot, 40)}</td>` : ''}<td valign="middle" class="hl" style="padding:14px 0;${first ? '' : `border-top:1px solid ${line('same')}`}"><div style="font:600 16px/1.4 ${B}">${F('same', l)}</div><div ${mu('same')};font:400 15px/1.5 ${B};margin-top:2px">${F('same', v)}</div></td></tr>`);
      const all = (rows: string): string => sec('same', `<div class="px" style="padding:36px ${pad} 0">${heading('same', 23, 'margin-bottom:8px')}<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table></div>`);
      const whole = all(`${row('i1', 'l1', 'v1', true)}${place(row('i2', 'l2', 'v2', false))}`);
      // Another activity may take another time: then the length is not among what stays, and without a place nothing is.
      return /termin\.delka/.test(state.sections.same?.fields.v1 ?? '')
        ? `${onlyWith('zmena.stejna_delka', whole)}${onlyWith('zmena.jina_delka', place(all(row('i2', 'l2', 'v2', true))))}`
        : whole;
    };
    const arrive = (): string => sec('arrive', `<div class="px" style="padding:22px ${pad}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${chip('arrive', 'i1', 48)}<td valign="middle">${label(text('arrive', 'l1'))}<div style="font:700 24px/1.3 ${H};letter-spacing:-.5px;margin-top:3px">${F('arrive', 'v1')}</div>${block(text('arrive', 'hint'), `${mu('arrive')};font:400 14.5px/1.5 ${B};margin-top:2px`)}</td></tr></table></div>`);
    const plan = (): string => {
      const k = 'plan';
      const dot = state.iconColor ?? accent;
      const stop = (time: string, n: number, last: boolean): string => `<tr><td width="74" valign="top" class="tn" style="font:700 17px/1.4 ${B};color:${accent};white-space:nowrap">${D(time)}</td>
        <td width="30" valign="top" align="center" style="padding-top:6px;${last ? '' : `background-image:linear-gradient(${hexA(dot, 0.45)},${hexA(dot, 0.45)});background-size:2px 100%;background-position:center 10px;background-repeat:no-repeat`}"><div style="width:12px;height:12px;border-radius:50%;background-color:${dot};margin:0 auto;font-size:0;line-height:0">&nbsp;</div></td>
        <td valign="top" style="padding:0 0 ${last ? 0 : 22}px 14px"><div style="font:700 16px/1.45 ${B}">${F(k, `t${n}`)}</div>${block(text(k, `p${n}`), `${mu(k)};font:400 15px/1.55 ${B};margin-top:2px`)}</td></tr>`;
      return sec(k, `<div class="px" style="padding:38px ${pad} 0">${heading(k, 23, 'margin-bottom:18px')}<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${stop('termin.prichod', 1, false)}${stop('termin.zacatek', 2, false)}${stop('termin.konec', 3, true)}</table></div>`);
    };
    const manage = (): string => {
      const html = bigButton('manage', F('manage', 'btn'), link('odkaz.sprava'), { ...small, style: 'outline', align: 'center', text: accent });
      // An outlined or soft button is written in the accent: on a dark page it needs the lighter one.
      if (['outline', 'soft'].includes(S('manage').b?.style ?? 'outline')) dark.push(`.bt-manage{color:${light}!important}.b-manage{border-color:${light}!important}`);
      return onlyWith('odkaz.sprava', sec('manage', `<div class="px" style="padding:36px ${pad} 0;text-align:center">${rule('manage')}<div style="height:28px;font-size:0;line-height:0">&nbsp;</div>${heading('manage', 20)}${para('manage', 'text', 'margin-top:8px')}<div style="padding-top:16px;text-align:${S('manage').b?.align ?? 'center'}">${html}</div></div>`));
    };
    /* What is still missing; the server keeps only the lines that are true for this patient. */
    const missing = (): string => {
      const k = 'missing';
      const item = (key: string, slot: string, n: number): string => onlyWith(key, `<tr>${S(k).icons[slot] ? `<td width="60" valign="top" class="hl" style="padding:18px 0;border-top:1px solid ${line(k)}">${kit.ico(k, slot, 44)}</td>` : ''}<td valign="middle" class="hl" style="padding:18px 0;border-top:1px solid ${line(k)}">${block(text(k, `t${n}`), `style="font:700 17px/1.4 ${B}`)}${block(text(k, `p${n}`), `${mu(k)};font:400 15px/1.55 ${B};margin-top:3px`)}</td></tr>`);
      const rows = `${item('chybi.registrace', 'registration', 1)}${item('chybi.dotaznik', 'questionnaire', 2)}${item('chybi.vypis', 'report', 3)}${item('chybi.vypis_znovu', 'report', 4)}`;
      return sec(k, `<div class="px" style="padding:30px ${pad} 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="c-${k}" bgcolor="${card(k)}" style="background-color:${S(k).card};border-radius:${R}px;border-collapse:separate"><tr><td class="bc" style="padding:26px 30px 10px">${heading(k, 23, 'margin-bottom:16px')}<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table></td></tr></table></div>`);
    };
    const again = (): string => sec('again', `<div class="px" style="padding:36px ${pad} 0">${heading('again', 26)}${para('again', 'text', 'margin-top:12px')}</div>`);
    const end = (): string => sec('end', `<div class="px" style="padding:32px ${pad} 0">${rule('end')}<div style="height:24px;font-size:0;line-height:0">&nbsp;</div>${block(text('end', 'text'), `style="font:400 16px/1.6 ${B}`)}${block(text('end', 'sign'), `style="font:700 16px/1.6 ${B}`)}</div>`);
    const gap = `<tr><td style="height:44px;font-size:0;line-height:0">&nbsp;</td></tr>`;

    const shared = { kit, pad, radius: R, accent, opening, intro, bring, cardPart, mainButton, bigButton, text, block, label, heading, rule, chip, gap };
    if (isClubKind(kind)) return clubBody(kind, shared);
    if (isPortalKind(kind)) return portalBody(kind, shared);
    switch (kind) {
      case 'created': return [opening(), appointment(), intro(), mainButton('odkaz.kalendar', 'calendar-dots'), finish(), bring(), manage(), gap];
      case 'moved': return [opening(), appointment(), intro(), cardPart('note'), mainButton('odkaz.kalendar', 'calendar-dots'), finish(), same(), manage(), gap];
      case 'remind': return [opening(), arrive(), appointment(), intro(), bring(), plan(), manage(), gap];
      case 'paperwork': return [opening(), appointment(), intro(), missing(), mainButton('odkaz.podklady', ''), cardPart('note'), gap];
      default: return [opening(), appointment(), intro(), onlyWith('duvod', cardPart('reason')), onlyWith('odkaz.objednat', again()), mainButton('odkaz.objednat', ''), end(), gap];
    }
  };
}

export interface BookingRender {
  kind: BookingKind;
  design: BookingDesign;
  mode: 'preview' | 'template';
  /** The preview's patient (`bookingSample`); the saved e-mail ignores it. */
  data: Record<string, string>;
  clinic: ClinicInfo;
  origin: string;
  images: ImageSource;
  dark?: boolean;
  outline?: string;
}

/** One appointment e-mail, drawn by the shared renderer. */
export function renderBooking({ kind, design, mode, data, clinic, origin, images, dark, outline }: BookingRender): RenderResult {
  const motif = BOOKING_MOTIFS[kind][design.design];
  if (motif === undefined) throw new Error(`The e-mail "${kind}" has no look "${design.design}".`);
  motifOf(design);
  const live = CHANGES.find(({ key }) => (data[key] ?? '') !== '');
  const subject = mode === 'template' ? savedSubject(kind, design) : bookingSubject(design, live?.field);
  return renderEmail({
    kind: 'before', design, custom: { motif, subject, ...(mode === 'template' && kind === 'moved' ? { title: savedSubject(kind, design, esc) } : {}), body: bodyOf(kind), mobileCss: MOBILE_CSS },
    mode, data, clinicName: clinic.name,
    hours: clinic.hours.length > 0 || mode === 'template' ? clinic.hours : [[missingText('hours'), '']],
    mapsUrl: mapsUrlOf(clinic.address), address: clinic.address, origin, images, planOffsets: [], nowOffset: 0,
    ...(dark === undefined ? {} : { dark }), ...(outline === undefined ? {} : { outline }),
  });
}

