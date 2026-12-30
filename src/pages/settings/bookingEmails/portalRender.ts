/* The one part only the e-mails about the portal have: the card that says whose access it is and how long the link works. */
import { hexA } from '../validity/designer/colorMath';
import type { PortalKind } from './bookingKinds';
import type { SharedParts } from './clubRender';

export function portalBody(kind: PortalKind, { kit, pad, radius: R, opening, intro, bring, cardPart, mainButton, text, label, chip, rule, gap }: SharedParts): string[] {
  const { S, F, D, B, H, sec, card, mu, line, onlyWith, state } = kit;
  const row = (html: string, top: number, bottom: number): string => `<tr><td class="bc" style="padding:${top}px 30px ${bottom}px">${html}</td></tr>`;
  const line_ = (slot: string, over: string, html: string): string => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${chip('term', slot, 48)}<td valign="middle">${label(over)}${html}</td></tr></table>`;

  /* The name is always here: an e-mail with a key in it says whose it is. */
  const who = (): string => {
    const name = line_('person', text('term', 'who'), `<div class="cn" style="font:700 25px/1.25 ${H};letter-spacing:-.6px;margin-top:4px;word-break:break-word">${D('klient.cele_jmeno')}</div>`);
    const until = onlyWith('odkaz.platnost', `${row(rule('term'), 0, 0)}${row(line_('time', text('term', 'valid'), `<div style="font:700 19px/1.35 ${B};margin-top:3px">${D('odkaz.platnost')}</div>${text('term', 'once') === '' ? '' : `<div ${mu('term')};font:400 15px/1.5 ${B};margin-top:2px">${F('term', 'once')}</div>`}`), 18, 22)}`);
    return sec('term', `<div class="px" style="padding:0 ${pad} 6px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="c-term hl" bgcolor="${card('term')}" style="background-color:${S('term').card};border:1px solid ${line('term')};border-top:0;border-radius:0 0 ${R}px ${R}px;border-collapse:separate;box-shadow:0 16px 32px -14px ${hexA(state.colors.ink, 0.22)}">${row(name, 2, 20)}${kind === 'portalEmail' ? '' : until}</table></div>`);
  };

  switch (kind) {
    case 'portalAccess': return [opening(), who(), intro(), mainButton('odkaz.heslo', ''), bring(), cardPart('note'), gap];
    case 'portalPassword': return [opening(), who(), intro(), mainButton('odkaz.heslo', ''), cardPart('note'), gap];
    default: return [opening(), who(), intro(), cardPart('note'), gap];
  }
}
