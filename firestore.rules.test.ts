import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const rules = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));

test('firestore.rules enforces global default-deny and rules_version 2', () => {
  assert.match(rules, /rules_version = '2';/);
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('firestore.rules covers every collection declared in firebase-blueprint.json', () => {
  assert.ok(blueprint.firestore['/tracks/{trackId}']);
  assert.ok(blueprint.firestore['/tracks/{trackId}/chunks/{chunkId}']);
  assert.ok(blueprint.firestore['/users/{userId}/likes/{trackId}']);
  assert.ok(blueprint.firestore['/users/{userId}/playlists/{playlistId}']);
  assert.ok(blueprint.firestore['/chat_public/{messageId}']);
  assert.ok(blueprint.firestore['/chat_private/{threadUid}']);
  assert.ok(blueprint.firestore['/chat_private/{threadUid}/messages/{messageId}']);
  assert.ok(blueprint.firestore['/feedback/{feedbackId}']);

  assert.match(rules, /match \/tracks\/\{trackId\}/);
  assert.match(rules, /match \/chunks\/\{chunkId\}/);
  assert.match(rules, /match \/users\/\{userId\}\/likes\/\{trackId\}/);
  assert.match(rules, /match \/users\/\{userId\}\/playlists\/\{playlistId\}/);
  assert.match(rules, /match \/chat_public\/\{messageId\}/);
  assert.match(rules, /match \/chat_private\/\{threadUid\}/);
  assert.match(rules, /match \/messages\/\{messageId\}/);
  assert.match(rules, /match \/feedback\/\{feedbackId\}/);
});

test('Dirty Dozen guards: identity, verified email, temporal integrity, and strict key gates', () => {
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  assert.match(rules, /incoming\(\)\.uploaderUid == request\.auth\.uid/);
  assert.match(rules, /incoming\(\)\.senderUid == request\.auth\.uid/);
  assert.match(rules, /incoming\(\)\.authorUid == request\.auth\.uid/);
  assert.match(rules, /incoming\(\)\.isHost == isHost\(\)/);
  assert.match(rules, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rules, /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rules, /incoming\(\)\.uploaderUid == existing\(\)\.uploaderUid/);
  assert.match(rules, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
  assert.match(rules, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(/);
});

test('Dirty Dozen guards: Host-only upload/delete, Master Gate on chunks & private chat, playCount +1 cap, and bounded playlist arrays', () => {
  assert.match(rules, /function isHost\(\)/);
  assert.match(rules, /allow create: if isHost\(\)/);
  assert.match(rules, /allow delete: if isHost\(\)/);
  assert.match(rules, /exists\(\/databases\/\$\(database\)\/documents\/tracks\/\$\(trackId\)\)/);
  assert.match(rules, /exists\(\/databases\/\$\(database\)\/documents\/chat_private\/\$\(threadUid\)\)/);
  assert.match(rules, /incoming\(\)\.playCount == existing\(\)\.playCount \+ 1/);
  assert.match(rules, /data\.trackIds\.size\(\) <= 100/);
  assert.match(rules, /allow list: if resource\.data\.isPublic == true;/);
  assert.match(rules, /allow list: if isSignedIn\(\) && request\.auth\.uid == userId && resource\.data\.userId == request\.auth\.uid;/);
});
