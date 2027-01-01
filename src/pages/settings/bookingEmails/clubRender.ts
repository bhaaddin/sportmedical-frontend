/*
 * How the parts only a club's e-mail has look: the card with the club, its days and činnosti, the link for the players and the
 * three steps. The opening, texts, buttons and small cards are those of the appointment e-mails (bookingRender.ts).
 */
import { hexA } from '../validity/designer/colorMath';
import type { ButtonDefaults, RenderKit } from '../validity/designer/emailRender';
import { CLUB_ROWS } from './clubDesign';
import type { ClubKind } from './bookingKinds';

/** What the parts of the appointment e-mails lend to those of a club. */
export interface SharedParts {
  kit: RenderKit;
  pad: string;
  radius: number;
  accent: string;
  opening: () => string;
  intro: () => string;
  bring: () => string;
  cardPart: (k: string, button?: string) => string;
  mainButton: (key: string, icon: string) => string;
  bigButton: (k: string, label: string, href: string, over?: Partial<ButtonDefaults>) => string;
  text: (k: string, f: string) => string;
  block: (html: string, attrs: string) => string;
  label: (html: string, extra?: string) => string;
  heading: (k: string, size?: number, extra?: string) => string;
  rule: (k: string, style?: string) => string;
  chip: (k: string, slot: string, w?: number) => string;
  gap: string;
}

const ROWS = Array.from({ length: CLUB_ROWS }, (_, i) => i + 1);

export function clubBody(kind: ClubKind, { kit, pad, radius: R, accent, opening, intro, bring, cardPart, mainButton, bigButton, text, block, label, heading, rule, chip, gap }: SharedParts): string[] {
  const { S, F, D, B, H, sec, card, mu, line, onlyWith, link, state } = kit;
  const gone = kind === 'clubCancelled';
  const struck = (html: string): string => (gone ? `<span style="text-decoration:line-through">${html}</span>` : html);
  const row = (html: string, top: number, bottom: number): string => `<tr><td class="bc" style="padding:${top}px 30px ${bottom}px">${html}</td></tr>`;

  const club = (): string => {
    const s = S('term');
    const pair = (left: string, right: string, quiet: boolean): string => `<tr><td valign="top" style="padding:7px 12px 0 0;font:600 16px/1.45 ${B}">${left}</td><td valign="top" align="right" class="${quiet ? '' : 'tn'}" style="padding:7px 0 0;font:700 16px/1.45 ${B};white-space:nowrap${quiet ? '' : `;color:${accent}`}">${right}</td></tr>`;
    /* The first line stands for the whole list: without it there is none. */
    const list = (key: string, side: string, quiet: boolean, draw: (html: string) => string): string => ROWS.map((n) => {
      const one = pair(draw(D(`${key}.${n}`)), draw(D(`${key}.${n}.${side}`)), quiet);
      return n === 1 ? one : onlyWith(`${key}.${n}`, one);
    }).join('');
    const more = (key: string): string => onlyWith(key, `<tr><td colspan="2" ${mu('term')};padding:7px 0 0;font:400 15px/1.45 ${B}">${D(key)}</td></tr>`);
    const table = (rows: string): string => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>`;
    const days = onlyWith('den.1', `${row(rule('term'), 0, 0)}${row(`${label(text('term', 'days'))}${table(list('den', 'cas', false, struck) + more('den.dalsi'))}`, 20, 22)}`);
    const sum = text('term', 'sum') === '' ? '' : onlyWith('cinnost.2', onlyWith('objednavka.mista', `<tr><td class="hl" style="padding:12px 12px 0 0;font:700 16px/1.45 ${B}">${F('term', 'sum')}</td><td align="right" style="padding:12px 0 0;font:700 16px/1.45 ${B};white-space:nowrap">${D('objednavka.mista')}</td></tr>`));
    const acts = onlyWith('cinnost.1', `${row(rule('term', 'dashed'), 0, 0)}${row(`${label(text('term', 'acts'))}${table(list('cinnost', 'mista', true, (html) => html) + more('cinnost.dalsi') + sum)}`, 20, 22)}`);
    const number = text('term', 'no') === '' ? '' : onlyWith('objednavka.cislo', `${row(rule('term', 'dashed'), 0, 0)}${row(`<div ${mu('term')};font:400 14.5px/1.5 ${B}">${F('term', 'no')} <b style="white-space:nowrap">${D('objednavka.cislo')}</b></div>`, 14, 18)}`);
    const who = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${chip('term', 'club', 52)}<td valign="middle">${label(text('term', 'club'))}
      <div class="cn" style="font:700 27px/1.22 ${H};letter-spacing:-.6px;margin-top:4px;word-break:break-word">${D('klub.nazev')}</div>${onlyWith('objednavka.sluzba', `<div ${mu('term')};font:400 15px/1.5 ${B};margin-top:3px">${D('objednavka.sluzba')}</div>`)}</td></tr></table>`;
    return sec('term', `<div class="px" style="padding:0 ${pad} 6px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="c-term hl" bgcolor="${card('term')}" style="background-color:${s.card};border:1px solid ${line('term')};border-top:0;border-radius:0 0 ${R}px ${R}px;border-collapse:separate;box-shadow:0 16px 32px -14px ${hexA(state.colors.ink, 0.22)}">${row(who, 2, 22)}${days}${acts}${number}</table></div>`);
  };

  /* The one thing the club has to do: pass this on. The address is written out too, a button cannot be copied into a chat. */
  const players = (): string => {
    const k = 'players';
    const copy = `<div style="margin-top:18px">${block(text(k, 'copy'), `${mu(k)};font:400 14px/1.5 ${B};margin-bottom:6px`)}<div class="hl" style="border:2px dashed ${hexA(accent, 0.5)};border-radius:12px;padding:13px 16px;font:600 15.5px/1.5 ${B};word-break:break-all"><a class="tn" href="${link('odkaz.hraci')}" style="color:${accent};text-decoration:none">${D('odkaz.hraci')}</a></div></div>`;
    const go = text(k, 'btn') === '' ? '' : `<div style="margin-top:18px">${bigButton(k, F(k, 'btn'), link('odkaz.hraci'), { text: '#ffffff', bg: S(k).card ?? S(k).bg, maxW: 524, h: kind === 'clubBooked' ? 56 : 46, fs: kind === 'clubBooked' ? 16 : 14.5 })}</div>`;
    return onlyWith('odkaz.hraci', sec(k, `<div class="px" style="padding:30px ${pad} 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="c-${k}" bgcolor="${card(k)}" style="background-color:${S(k).card};border-radius:${R}px;border-collapse:separate"><tr><td class="bc" style="padding:26px 30px 28px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${S(k).icons.note ? `<td width="62" valign="top" style="padding-right:16px">${kit.ico(k, 'note', 46)}</td>` : ''}<td valign="middle">${heading(k, 22)}${block(text(k, 'text'), `${mu(k)};font:400 16px/1.6 ${B};margin-top:6px`)}</td></tr></table>${go}${copy}</td></tr></table></div>`));
  };

  const steps = (): string => {
    const k = 'steps';
    const step = (n: number): string => (text(k, `t${n}`) === '' ? '' : `<tr><td width="52" valign="top" style="padding:0 16px 20px 0"><div style="width:36px;height:36px;border-radius:50%;background-color:${accent};color:#ffffff;text-align:center;font:700 16px/36px ${B}">${n}</div></td>
      <td valign="top" style="padding:6px 0 20px"><div style="font:700 17px/1.4 ${B}">${F(k, `t${n}`)}</div>${block(text(k, `p${n}`), `${mu(k)};font:400 15.5px/1.55 ${B};margin-top:2px`)}</td></tr>`);
    return sec(k, `<div class="px" style="padding:38px ${pad} 0">${heading(k, 23, 'margin-bottom:18px')}<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${step(1)}${step(2)}${step(3)}</table></div>`);
  };

  const message = (): string => onlyWith('zprava', cardPart('message'));
  const agree = (): string => onlyWith('odkaz.formular', cardPart('agree', text('agree', 'btn') === '' ? '' : bigButton('agree', F('agree', 'btn'), link('odkaz.formular'), { text: '#ffffff', bg: S('agree').card ?? S('agree').bg, maxW: 440, h: 50, fs: 15.5 })));
  switch (kind) {
    case 'clubInvite': return [opening(), club(), intro(), mainButton('odkaz.formular', ''), message(), steps(), gap];
    case 'clubBooked': return [opening(), club(), intro(), agree(), players(), message(), cardPart('note'), bring(), gap];
    case 'clubMoved': return [opening(), club(), intro(), agree(), message(), players(), cardPart('note'), gap];
    default: return [opening(), club(), intro(), message(), cardPart('note'), gap];
  }
}
