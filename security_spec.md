# NOMUS Security Specification (Phase 0: Payload-First Security TDD)

## 1. Data Invariants
1. **No PII in Public Collections**: `/tracks/{trackId}` and `/tracks/{trackId}/chunks/{chunkId}` never store email addresses, phone numbers, or private user fields.
2. **Identity Integrity**: Every created `Track`, `TrackChunk`, `UserLike`, and `UserPlaylist` must bind its `uploaderUid` or `userId` strictly to `request.auth.uid`, and require `request.auth.token.email_verified == true`.
3. **Master Gate on Subcollections**: A `TrackChunk` cannot be created unless `/tracks/{trackId}` already exists and `get(/databases/$(database)/documents/tracks/$(trackId)).data.uploaderUid == request.auth.uid`.
4. **Immutable Ownership & Timestamps**: `uploaderUid`, `userId`, and `createdAt` cannot be modified after creation. `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
5. **Action-Based Tiered Updates**:
   - Tier 1 (Uploader or Admin): Can publish (`isPublic`, `chunkCount`, `updatedAt`) or edit metadata (`title`, `artist`, `album`, `genre`, `coverUrl`, `updatedAt`).
   - Tier 2 (Any Verified User): Can increment `playCount` by exactly `+1` (`affectedKeys().hasOnly(['playCount', 'updatedAt'])`).
6. **Strict Schema & Size Guards**: Every string has explicit `.size()` bounds; every ID matches `^[a-zA-Z0-9_\-]+$`; `UserPlaylist.trackIds` is bounded to `<= 100` entries with type validation.
7. **Secure List Queries**: Every `allow list` explicitly evaluates `resource.data` (`resource.data.isPublic == true` for public tracks/chunks; `resource.data.userId == request.auth.uid` for private likes/playlists) without `get()`/`exists()` inside list rules.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Identity Spoofing on Track Create**: `{ uploaderUid: "victim_uid", ... }` signed in as `attacker_uid`.
2. **Ghost/Shadow Field Injection**: Valid `Track` create plus extra `{ isFeaturedAdmin: true }`.
3. **Unverified Email Write**: Valid `Track` create where `request.auth.token.email_verified == false`.
4. **Spoofed Client Timestamp**: `Track` create with `createdAt: Timestamp(2020-01-01)` instead of `request.time`.
5. **Orphaned Chunk Write**: `TrackChunk` create under `/tracks/nonexistent_id/chunks/chunk_0`.
6. **Foreign Chunk Injection**: `attacker_uid` writing a chunk under `victim_uid`'s existing track.
7. **PlayCount Inflation Attack**: Tier 2 update setting `playCount: existing.playCount + 9999`.
8. **Value Poisoning on Update**: Owner updating `title` to a 500-character string or non-string boolean.
9. **Immutable Field Tampering**: Owner attempting to change `uploaderUid` or `createdAt` during update.
10. **Path ID Poisoning**: Creating `/tracks/invalid$id!with*badchars` or a 200-char ID.
11. **Cross-User Private Library Read**: `attacker_uid` attempting `get` or `list` on `/users/victim_uid/likes` or `/users/victim_uid/playlists`.
12. **Unbounded Playlist Array / Type Poisoning**: `UserPlaylist` with `trackIds.size() > 100` or `trackIds: [12345]`.
13. **Chat Host Impersonation**: Non-host user attempting to create a `/chat_public` or `/chat_private` message with `isHost: true` or forged `senderUid`.
14. **Cross-User Private DM Snooping**: `attacker_uid` attempting `get`, `list`, or `create` on `/chat_private/victim_uid` or `/chat_private/victim_uid/messages/*`.
15. **Orphaned Private Chat Message**: Creating `/chat_private/{threadUid}/messages/{messageId}` without first creating the parent `/chat_private/{threadUid}` document (blocked by Pillar 1 Master Gate).
16. **Unauthorized Feedback Host Reply**: Non-host listener attempting to write `hostReply` on create or update `/feedback/{feedbackId}`.
