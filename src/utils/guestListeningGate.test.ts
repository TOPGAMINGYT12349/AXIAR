import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GUEST_LISTEN_LIMIT_SEC,
  formatGuestRemaining,
  getGuestListenState,
} from './guestListeningGate';

test('getGuestListenState enforces 5-minute (300s) limit for guests and unlimited for signed-in users', () => {
  assert.equal(GUEST_LISTEN_LIMIT_SEC, 300);

  const guestStart = getGuestListenState(false, 0);
  assert.equal(guestStart.limitReached, false);
  assert.equal(guestStart.remainingSec, 300);
  assert.equal(guestStart.isUnlimited, false);

  const guestMid = getGuestListenState(false, 185);
  assert.equal(guestMid.limitReached, false);
  assert.equal(guestMid.remainingSec, 115);
  assert.equal(formatGuestRemaining(guestMid.remainingSec), '1:55');

  const guestEnd = getGuestListenState(false, 300);
  assert.equal(guestEnd.limitReached, true);
  assert.equal(guestEnd.remainingSec, 0);
  assert.equal(formatGuestRemaining(guestEnd.remainingSec), '0:00');

  const signedIn = getGuestListenState(true, 999);
  assert.equal(signedIn.limitReached, false);
  assert.equal(signedIn.isUnlimited, true);
});
