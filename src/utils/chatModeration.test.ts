import test from 'node:test';
import assert from 'node:assert/strict';
import { moderateChatMessage } from './chatModeration';

test('moderateChatMessage replaces English and Hindi profanity with #$##', () => {
  const res1 = moderateChatMessage('what the fuck is this shit');
  assert.equal(res1.flagged, true);
  assert.equal(res1.matchedCount, 2);
  assert.equal(res1.cleanText, 'what the #$## is this #$##');
  assert.ok(res1.warningMessage);

  const res2 = moderateChatMessage('arre bhai chutiya aur bhosdike mat bol');
  assert.equal(res2.flagged, true);
  assert.equal(res2.matchedCount, 2);
  assert.equal(res2.cleanText, 'arre bhai #$## aur #$## mat bol');
});

test('moderateChatMessage leaves normal music chat untouched', () => {
  const res = moderateChatMessage('Bro play Kesariya by Arijit Singh! Classic track, awesome bass.');
  assert.equal(res.flagged, false);
  assert.equal(res.matchedCount, 0);
  assert.equal(res.cleanText, 'Bro play Kesariya by Arijit Singh! Classic track, awesome bass.');
  assert.equal(res.warningMessage, null);
});
