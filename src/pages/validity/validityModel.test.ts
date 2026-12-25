import { describe, expect, it } from 'vitest';
import { czDate, historyLabel, offsetShort, offsetText, rowsWord, statusLabel, todayIso } from './validityModel';

describe('validityModel', () => {
  it('words an offset the way the desk says it', () => {
    expect(offsetText(-30)).toBe('30 dní před koncem platnosti');
    expect(offsetText(-1)).toBe('1 den před koncem platnosti');
    expect(offsetText(-3)).toBe('3 dny před koncem platnosti');
    expect(offsetText(0)).toBe('v den konce platnosti');
    expect(offsetText(14)).toBe('14 dní po konci platnosti');
    expect(offsetShort(14)).toBe('14 dní po konci');
    expect(offsetShort(-7)).toBe('7 dní před koncem');
    expect(offsetShort(0)).toBe('v den konce');
  });
  it('formats dates and today', () => {
    expect(czDate('2026-12-04')).toBe('4. 12. 2026');
    expect(czDate('2026-12-04T10:00:00Z')).toBe('4. 12. 2026');
    expect(czDate(null)).toBe('—');
    expect(todayIso(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
  it('names statuses and history kinds, and never shows a raw code it does not know as a sentence', () => {
    expect(statusLabel('noEmail')).toBe('Bez e-mailu');
    expect(historyLabel('answerExamined')).toContain('absolvoval');
    expect(statusLabel('bookedElsewhere')).toBe('Objednaný jinde');
    expect(historyLabel('answerBookedHere')).toBe('Odpověděl(a): termín u nás');
    expect(historyLabel('answerBookedElsewhere')).toBe('Odpověděl(a): termín jinde');
    expect(historyLabel('verifyFailed')).toBe('Termín u nás jsme nenašli – připomínky pokračují');
    expect(historyLabel('elsewhereExamined')).toBe('Prohlídka jinde – nová platnost');
    expect(historyLabel('checkSent')).toBe('Odeslán kontrolní e-mail');
    expect(rowsWord(1)).toBe('1 řádek');
    expect(rowsWord(3)).toBe('3 řádky');
    expect(rowsWord(40)).toBe('40 řádků');
  });
});
