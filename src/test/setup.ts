/* Adds the DOM matchers (toBeInTheDocument, toHaveTextContent, ...) to
   vitest's expect. Without this they exist but throw at the call site. */
import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { configure } from '@testing-library/react';

/*
 * How long findBy / waitFor keep looking. Testing Library's default is 1 s,
 * which a debounced price (ClubOrderForm), a hover peek or the planner's lunch
 * band meets alone but misses inside the full suite on a busy machine - the
 * tests then failed for a reason that is not the one they check. A passing
 * wait returns the moment its condition holds, so a longer limit costs only a
 * failing test's time; it never slows a green run.
 */
configure({ asyncUtilTimeout: 10_000 });

/*
 * No test asks a server about an address or a number. The e-mail field asks on the way out, and
 * with the dev server running on this computer that question reached the real API: a test then
 * passed or failed by who happened to have it running. A test about the answer mocks this itself.
 */
vi.mock('../api/publicContactCheck', () => ({
  checkPublicEmail: () => Promise.reject(new Error('no server in tests')),
  checkPublicPhone: () => Promise.reject(new Error('no server in tests')),
  publicPhoneRegions: () => Promise.reject(new Error('no server in tests')),
}));

/* The notification bells keep the last list for a few seconds; a test must never start from the previous test's. */
afterEach(() => (globalThis as { __smResetPublicClinic?: () => void }).__smResetPublicClinic?.());
afterEach(() => (globalThis as { __smResetNotificationFeed?: () => void }).__smResetNotificationFeed?.());

/*
 * Czech, the way the application actually renders.
 *
 * Without this `t('booking.activities.new')` returns the key, so a component
 * test of any screen that translates asserts against `booking.activities.new`
 * rather than "Nová činnost". That is a weaker test wearing the shape of a
 * strong one - it passes whether the wording is right, wrong, or missing
 * entirely, which is the thing this repository keeps deleting.
 *
 * Found on 13. 9. 2026, the first time a `t()`-using screen was given a
 * component test: every query for a real label found nothing.
 *
 * Initialised here rather than by importing `src/i18n/index.ts`, so the
 * language every test runs in is stated where tests are set up. Czech, fixed,
 * every time.
 */
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import cs from '../i18n/locales/cs.json';

void i18n.use(initReactI18next).init({
  resources: { cs: { translation: cs } },
  lng: 'cs',
  fallbackLng: 'cs',
  interpolation: { escapeValue: false },
});
