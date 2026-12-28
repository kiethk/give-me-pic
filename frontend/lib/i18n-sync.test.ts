import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  LANDING_LOCALE_STORAGE_KEY,
  LOCALE_STORAGE_KEY,
  LOCALE_SYNC_EVENT,
  decideServerLanguageSync,
  readStoredWebLocale,
  shouldApplySyncResponse,
} from './i18n-sync.ts';

describe('i18n-sync constants', () => {
  it('exports expected shared storage keys and sync event name', () => {
    assert.equal(LOCALE_SYNC_EVENT, 'givemepic-locale-sync');
    assert.equal(LOCALE_STORAGE_KEY, 'givemepic_locale');
    assert.equal(LANDING_LOCALE_STORAGE_KEY, 'givemepic_landing_locale');
  });
});

describe('readStoredWebLocale', () => {
  it('prefers givemepic_locale over givemepic_landing_locale and navigatorTag', () => {
    assert.equal(readStoredWebLocale('en', 'vi', 'vi-VN'), 'en');
    assert.equal(readStoredWebLocale('vi-VN', 'en', 'en-US'), 'vi');
  });

  it('falls back to givemepic_landing_locale when givemepic_locale is missing or invalid', () => {
    assert.equal(readStoredWebLocale(null, 'vi', 'en-US'), 'vi');
    assert.equal(readStoredWebLocale('', 'vi', 'en-US'), 'vi');
    assert.equal(readStoredWebLocale('invalid', 'vi', 'en-US'), 'vi');
    assert.equal(readStoredWebLocale('fr', 'en-GB', 'vi-VN'), 'en');
  });

  it('falls back to navigatorTag when both storage keys are missing or invalid', () => {
    assert.equal(readStoredWebLocale(null, null, 'vi-VN'), 'vi');
    assert.equal(readStoredWebLocale('xx', 'yy', 'vi'), 'vi');
    assert.equal(readStoredWebLocale(undefined, undefined, 'en-US'), 'en');
  });

  it('defaults to en when all inputs are missing or unsupported', () => {
    assert.equal(readStoredWebLocale(null, null, null), 'en');
    assert.equal(readStoredWebLocale(null, null, 'fr-FR'), 'en');
    assert.equal(readStoredWebLocale('bad', 'nope', 'de-DE'), 'en');
  });
});

describe('decideServerLanguageSync', () => {
  it('returns null nextLocale and resets sync state when serverUserId is null (logout)', () => {
    assert.deepEqual(
      decideServerLanguageSync({
        serverPreferred: 'vi',
        serverUserId: null,
        lastSyncedUserId: 'user-1',
        hasPendingSyncFailure: true,
        inFlightSyncCount: 1,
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
        serverPreferred: null,
        serverUserId: null,
        lastSyncedUserId: null,
        hasPendingSyncFailure: false,
        inFlightSyncCount: 0,
        currentLocale: 'en',
      }),
      {
        nextLocale: null,
        shouldPersist: false,
        shouldResetSyncState: false,
      },
    );
  });

  it('keeps local locale when serverPreferred is null or invalid', () => {
    assert.deepEqual(
      decideServerLanguageSync({
        serverPreferred: null,
        serverUserId: 'user-1',
        lastSyncedUserId: null,
        hasPendingSyncFailure: false,
        inFlightSyncCount: 0,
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
        inFlightSyncCount: 0,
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
        serverPreferred: 'vi',
        serverUserId: 'user-1',
        lastSyncedUserId: null,
        hasPendingSyncFailure: false,
        inFlightSyncCount: 0,
        currentLocale: 'en',
      }),
      {
        nextLocale: 'vi',
        shouldPersist: true,
        shouldResetSyncState: true,
      },
    );

    assert.deepEqual(
      decideServerLanguageSync({
        serverPreferred: 'en-US',
        serverUserId: 'user-1',
        lastSyncedUserId: 'user-1',
        hasPendingSyncFailure: false,
        inFlightSyncCount: 0,
        currentLocale: 'vi',
      }),
      {
        nextLocale: 'en',
        shouldPersist: true,
        shouldResetSyncState: false,
      },
    );
  });

  it('does not persist when normalized serverPreferred matches currentLocale', () => {
    assert.deepEqual(
      decideServerLanguageSync({
        serverPreferred: 'vi-VN',
        serverUserId: 'user-1',
        lastSyncedUserId: 'user-1',
        hasPendingSyncFailure: false,
        inFlightSyncCount: 0,
        currentLocale: 'vi',
      }),
      {
        nextLocale: null,
        shouldPersist: false,
        shouldResetSyncState: false,
      },
    );
  });

  it('blocks same-user snap-back while a language sync request is in flight', () => {
    assert.deepEqual(
      decideServerLanguageSync({
        serverPreferred: 'en',
        serverUserId: 'user-1',
        lastSyncedUserId: 'user-1',
        hasPendingSyncFailure: false,
        inFlightSyncCount: 1,
        currentLocale: 'vi',
      }),
      {
        nextLocale: null,
        shouldPersist: false,
        shouldResetSyncState: false,
      },
    );
  });

  it('blocks same-user snap-back when hasPendingSyncFailure is true', () => {
    assert.deepEqual(
      decideServerLanguageSync({
        serverPreferred: 'en',
        serverUserId: 'user-1',
        lastSyncedUserId: 'user-1',
        hasPendingSyncFailure: true,
        inFlightSyncCount: 0,
        currentLocale: 'vi',
      }),
      {
        nextLocale: null,
        shouldPersist: false,
        shouldResetSyncState: false,
      },
    );
  });

  it('resets sync state and applies new user serverPreferred when user switches', () => {
    assert.deepEqual(
      decideServerLanguageSync({
        serverPreferred: 'en',
        serverUserId: 'user-2',
        lastSyncedUserId: 'user-1',
        hasPendingSyncFailure: true,
        inFlightSyncCount: 1,
        currentLocale: 'vi',
      }),
      {
        nextLocale: 'en',
        shouldPersist: true,
        shouldResetSyncState: true,
      },
    );
  });
});

describe('shouldApplySyncResponse', () => {
  it('accepts only when both requestId and requestUserId match current state', () => {
    assert.equal(
      shouldApplySyncResponse({
        requestId: 3,
        latestRequestId: 3,
        requestUserId: 'user-1',
        currentUserId: 'user-1',
      }),
      true,
    );
  });

  it('rejects stale requestId responses', () => {
    assert.equal(
      shouldApplySyncResponse({
        requestId: 2,
        latestRequestId: 3,
        requestUserId: 'user-1',
        currentUserId: 'user-1',
      }),
      false,
    );
  });

  it('rejects responses for a previous or logged-out user', () => {
    assert.equal(
      shouldApplySyncResponse({
        requestId: 3,
        latestRequestId: 3,
        requestUserId: 'user-1',
        currentUserId: 'user-2',
      }),
      false,
    );
    assert.equal(
      shouldApplySyncResponse({
        requestId: 3,
        latestRequestId: 3,
        requestUserId: 'user-1',
        currentUserId: null,
      }),
      false,
    );
  });
});
