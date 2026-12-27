import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  decideInitialHydration,
  decideServerLanguageSync,
  shouldApplySyncResponse,
} from '../src/lib/i18n-sync.ts';

describe('decideInitialHydration', () => {
  it('falls back to device locale without persisting when storage is empty or corrupt', () => {
    assert.deepEqual(decideInitialHydration(null, 'vi-VN'), {
      locale: 'vi',
      shouldPersist: false,
    });
    assert.deepEqual(decideInitialHydration(undefined, 'en-US'), {
      locale: 'en',
      shouldPersist: false,
    });
    assert.deepEqual(decideInitialHydration('', 'vi'), {
      locale: 'vi',
      shouldPersist: false,
    });
    assert.deepEqual(decideInitialHydration('fr', 'vi-VN'), {
      locale: 'vi',
      shouldPersist: false,
    });
    assert.deepEqual(decideInitialHydration('fr', 'fr-FR'), {
      locale: 'en',
      shouldPersist: false,
    });
    assert.deepEqual(decideInitialHydration('garbage!!', null), {
      locale: 'en',
      shouldPersist: false,
    });
  });

  it('uses valid stored locale without persisting on mount', () => {
    assert.deepEqual(decideInitialHydration('vi', 'en-US'), {
      locale: 'vi',
      shouldPersist: false,
    });
    assert.deepEqual(decideInitialHydration(' VI ', 'en-US'), {
      locale: 'vi',
      shouldPersist: false,
    });
    assert.deepEqual(decideInitialHydration('en-GB', 'vi-VN'), {
      locale: 'en',
      shouldPersist: false,
    });
  });
});

describe('decideServerLanguageSync', () => {
  it('preserves local locale when serverPreferred is null or corrupt', () => {
    assert.deepEqual(
      decideServerLanguageSync({
        serverPreferred: null,
        serverUserId: 'user-1',
        lastSyncedUserId: null,
        hasPendingSyncFailure: false,
        currentLocale: 'vi',
      }),
      {
        nextLocale: null,
        shouldPersist: false,
        shouldResetSyncState: true,
      },
    );

    assert.deepEqual(
      decideServerLanguageSync({
        serverPreferred: 'fr',
        serverUserId: 'user-1',
        lastSyncedUserId: 'user-1',
        hasPendingSyncFailure: false,
        currentLocale: 'vi',
      }),
      {
        nextLocale: null,
        shouldPersist: false,
        shouldResetSyncState: false,
      },
    );
  });

  it('overrides local locale and persists when serverPreferred is valid and differs', () => {
    assert.deepEqual(
      decideServerLanguageSync({
        serverPreferred: 'en',
        serverUserId: 'user-1',
        lastSyncedUserId: 'user-1',
        hasPendingSyncFailure: false,
        currentLocale: 'vi',
      }),
      {
        nextLocale: 'en',
        shouldPersist: true,
        shouldResetSyncState: false,
      },
    );

    assert.deepEqual(
      decideServerLanguageSync({
        serverPreferred: ' VI ',
        serverUserId: 'user-1',
        lastSyncedUserId: null,
        hasPendingSyncFailure: false,
        currentLocale: 'en',
      }),
      {
        nextLocale: 'vi',
        shouldPersist: true,
        shouldResetSyncState: true,
      },
    );
  });

  it('does not redundantly update when same user already matches serverPreferred', () => {
    assert.deepEqual(
      decideServerLanguageSync({
        serverPreferred: 'vi',
        serverUserId: 'user-1',
        lastSyncedUserId: 'user-1',
        hasPendingSyncFailure: false,
        currentLocale: 'vi',
      }),
      {
        nextLocale: null,
        shouldPersist: false,
        shouldResetSyncState: false,
      },
    );
  });

  it('does not snap back on same-user refreshProfile when hasPendingSyncFailure is true', () => {
    assert.deepEqual(
      decideServerLanguageSync({
        serverPreferred: 'en',
        serverUserId: 'user-1',
        lastSyncedUserId: 'user-1',
        hasPendingSyncFailure: true,
        currentLocale: 'vi',
      }),
      {
        nextLocale: null,
        shouldPersist: false,
        shouldResetSyncState: false,
      },
    );
  });

  it('resets sync state and applies serverPreferred when a different user logs in', () => {
    assert.deepEqual(
      decideServerLanguageSync({
        serverPreferred: 'en',
        serverUserId: 'user-2',
        lastSyncedUserId: 'user-1',
        hasPendingSyncFailure: true,
        currentLocale: 'vi',
      }),
      {
        nextLocale: 'en',
        shouldPersist: true,
        shouldResetSyncState: true,
      },
    );
  });

  it('resets sync state without changing locale when user logs out', () => {
    assert.deepEqual(
      decideServerLanguageSync({
        serverPreferred: null,
        serverUserId: null,
        lastSyncedUserId: 'user-1',
        hasPendingSyncFailure: true,
        currentLocale: 'vi',
      }),
      {
        nextLocale: null,
        shouldPersist: false,
        shouldResetSyncState: true,
      },
    );
  });
});

describe('shouldApplySyncResponse', () => {
  it('accepts only the latest request matching the current user', () => {
    assert.equal(
      shouldApplySyncResponse({
        requestId: 3,
        latestRequestId: 3,
        requestUserId: 'userA',
        currentUserId: 'userA',
      }),
      true,
    );
  });

  it('drops stale request IDs', () => {
    assert.equal(
      shouldApplySyncResponse({
        requestId: 1,
        latestRequestId: 3,
        requestUserId: 'userA',
        currentUserId: 'userA',
      }),
      false,
    );
  });

  it('drops responses belonging to a previous or logged-out user', () => {
    assert.equal(
      shouldApplySyncResponse({
        requestId: 3,
        latestRequestId: 3,
        requestUserId: 'userA',
        currentUserId: 'userB',
      }),
      false,
    );
    assert.equal(
      shouldApplySyncResponse({
        requestId: 3,
        latestRequestId: 3,
        requestUserId: 'userA',
        currentUserId: null,
      }),
      false,
    );
  });
});
