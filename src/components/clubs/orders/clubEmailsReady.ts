/*
 * A club gets the designed e-mails from the first one on (designClubEmails.ts). Asked before the desk's e-mail is previewed or sent,
 * and once in the background after sign-in (StaffApp.tsx), because a confirmation, a change and a cancellation go out by themselves.
 * It never fails: without the permission or the server the e-mail goes out as it would have.
 */
import { parsePermissions, permissionsSnapshot } from '../../../auth/localSession';

const MANAGE = 'communication.manage';
/** One after another; true once every e-mail to a club has a design, and then nothing is asked again. */
let done: Promise<boolean> = Promise.resolve(false);

export async function clubEmailsReady(onlyComplete = false): Promise<void> {
  if (!parsePermissions(permissionsSnapshot()).includes(MANAGE)) return;
  done = done.then((ready) => ready || import('../../../pages/settings/bookingEmails/designClubEmails').then((m) => m.designClubEmails(onlyComplete)).catch(() => false));
  await done;
}

export const resetClubEmailsForTests = (): void => { done = Promise.resolve(false); };
