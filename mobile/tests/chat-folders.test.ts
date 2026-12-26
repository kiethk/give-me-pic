import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ALL_SUBJECTS_FOLDER_KEY,
  MAX_VISIBLE_FOLDER_SESSIONS,
  buildChatFolders,
  findRecoveredSession,
  formatCompactAge,
  resolveActiveFolderKey,
} from '../src/lib/chat-folders.ts';
import type { ChatSession, Subject } from '../src/types/api.ts';

function makeSubject(overrides: Partial<Subject> & { id: string; name: string }): Subject {
  return {
    id: overrides.id,
    name: overrides.name,
    description: overrides.description ?? null,
    colorHex: overrides.colorHex ?? '#0050cb',
    semester: overrides.semester ?? null,
    archived: overrides.archived ?? false,
    createdAt: overrides.createdAt ?? '2026-12-01T00:00:00Z',
    updatedAt: overrides.updatedAt ?? '2026-12-01T00:00:00Z',
  };
}

function makeSession(
  overrides: Partial<ChatSession> & { sessionId: string },
): ChatSession {
  return {
    sessionId: overrides.sessionId,
    subjectId: 'subjectId' in overrides ? (overrides.subjectId ?? null) : null,
    title: 'title' in overrides ? (overrides.title ?? null) : null,
    createdAt: overrides.createdAt ?? '2026-12-20T10:00:00Z',
    updatedAt: overrides.updatedAt ?? '2026-12-20T10:00:00Z',
  };
}

describe('buildChatFolders', () => {
  it('exposes expected constants', () => {
    assert.equal(ALL_SUBJECTS_FOLDER_KEY, '__all__');
    assert.equal(MAX_VISIBLE_FOLDER_SESSIONS, 5);
  });

  it('groups sessions under active subjects newest-first and puts null/archived-subject sessions under All subjects', () => {
    const subjects: Subject[] = [
      makeSubject({ id: 'subj-math', name: 'Calculus' }),
      makeSubject({ id: 'subj-phys', name: 'Physics' }),
      makeSubject({ id: 'subj-arch', name: 'Old History', archived: true }),
    ];

    const sessions: ChatSession[] = [
      makeSession({
        sessionId: 's-math-old',
        subjectId: 'subj-math',
        updatedAt: '2026-12-20T09:00:00Z',
      }),
      makeSession({
        sessionId: 's-math-new',
        subjectId: 'subj-math',
        updatedAt: '2026-12-21T12:00:00Z',
      }),
      makeSession({
        sessionId: 's-null',
        subjectId: null,
        updatedAt: '2026-12-21T08:00:00Z',
      }),
      makeSession({
        sessionId: 's-archived',
        subjectId: 'subj-arch',
        updatedAt: '2026-12-22T08:00:00Z',
      }),
      makeSession({
        sessionId: 's-unknown',
        subjectId: 'subj-deleted',
        updatedAt: '2026-12-19T08:00:00Z',
      }),
    ];

    const folders = buildChatFolders(subjects, sessions);

    assert.equal(folders.length, 3);
    assert.deepEqual(
      folders.map((f) => ({
        key: f.key,
        subjectId: f.subjectId,
        name: f.name,
        isAllSubjects: f.isAllSubjects,
      })),
      [
        {
          key: 'subj-math',
          subjectId: 'subj-math',
          name: 'Calculus',
          isAllSubjects: false,
        },
        {
          key: 'subj-phys',
          subjectId: 'subj-phys',
          name: 'Physics',
          isAllSubjects: false,
        },
        {
          key: ALL_SUBJECTS_FOLDER_KEY,
          subjectId: null,
          name: 'All subjects',
          isAllSubjects: true,
        },
      ],
    );

    assert.deepEqual(
      folders[0]?.items.map((s) => s.sessionId),
      ['s-math-new', 's-math-old'],
    );
    assert.deepEqual(folders[1]?.items, []);
    assert.deepEqual(
      folders[2]?.items.map((s) => s.sessionId),
      ['s-archived', 's-null', 's-unknown'],
    );
  });
});

describe('resolveActiveFolderKey', () => {
  const subjects: Subject[] = [
    makeSubject({ id: 'subj-1', name: 'Biology' }),
    makeSubject({ id: 'subj-2', name: 'Chemistry' }),
    makeSubject({ id: 'subj-arch', name: 'Archived', archived: true }),
  ];

  const sessions: ChatSession[] = [
    makeSession({ sessionId: 'sess-1', subjectId: 'subj-1' }),
    makeSession({ sessionId: 'sess-null', subjectId: null }),
    makeSession({ sessionId: 'sess-arch', subjectId: 'subj-arch' }),
  ];

  it('prioritizes currentSessionId folder over selectedSubjectId', () => {
    assert.equal(
      resolveActiveFolderKey(subjects, sessions, 'sess-1', 'subj-2'),
      'subj-1',
    );
    assert.equal(
      resolveActiveFolderKey(subjects, sessions, 'sess-null', 'subj-2'),
      ALL_SUBJECTS_FOLDER_KEY,
    );
    assert.equal(
      resolveActiveFolderKey(subjects, sessions, 'sess-arch', 'subj-2'),
      ALL_SUBJECTS_FOLDER_KEY,
    );
  });

  it('falls back to selectedSubjectId when currentSessionId is null or not found', () => {
    assert.equal(
      resolveActiveFolderKey(subjects, sessions, null, 'subj-2'),
      'subj-2',
    );
    assert.equal(
      resolveActiveFolderKey(subjects, sessions, 'missing-session', 'subj-2'),
      'subj-2',
    );
  });

  it('falls back to ALL_SUBJECTS_FOLDER_KEY when neither session nor active subject matches', () => {
    assert.equal(
      resolveActiveFolderKey(subjects, sessions, null, null),
      ALL_SUBJECTS_FOLDER_KEY,
    );
    assert.equal(
      resolveActiveFolderKey(subjects, sessions, null, 'subj-arch'),
      ALL_SUBJECTS_FOLDER_KEY,
    );
    assert.equal(
      resolveActiveFolderKey(subjects, sessions, null, 'non-existent'),
      ALL_SUBJECTS_FOLDER_KEY,
    );
  });
});

describe('findRecoveredSession', () => {
  it('skips all knownSessionIds (even created 1s earlier in the same subject) and returns newest unseen matching session regardless of client clock skew', () => {
    const knownSessionIds = new Set(['known-1', 'known-2']);
    const sessions: ChatSession[] = [
      makeSession({
        sessionId: 'known-1',
        subjectId: 'subj-1',
        createdAt: '2020-01-01T00:00:01Z',
        updatedAt: '2020-01-01T00:00:01Z',
      }),
      makeSession({
        sessionId: 'known-2',
        subjectId: 'subj-1',
        createdAt: '2099-01-01T00:00:00Z',
        updatedAt: '2099-01-01T00:00:00Z',
      }),
      makeSession({
        sessionId: 'unseen-other-newer',
        subjectId: 'subj-2',
        createdAt: '2020-01-01T00:00:10Z',
        updatedAt: '2020-01-01T00:00:10Z',
      }),
      makeSession({
        sessionId: 'unseen-match-older',
        subjectId: 'subj-1',
        createdAt: '2020-01-01T00:00:02Z',
        updatedAt: '2020-01-01T00:00:02Z',
      }),
      makeSession({
        sessionId: 'unseen-match-newer',
        subjectId: 'subj-1',
        createdAt: '2020-01-01T00:00:05Z',
        updatedAt: '2020-01-01T00:00:05Z',
      }),
    ];

    const recovered = findRecoveredSession(sessions, knownSessionIds, 'subj-1');
    assert.equal(recovered?.sessionId, 'unseen-match-newer');

    const fallback = findRecoveredSession(sessions, knownSessionIds, 'subj-missing');
    assert.equal(fallback?.sessionId, 'unseen-other-newer');

    const none = findRecoveredSession(
      sessions.slice(0, 2),
      knownSessionIds,
      'subj-1',
    );
    assert.equal(none, null);
  });
});

describe('formatCompactAge', () => {
  const nowMs = Date.parse('2026-12-25T12:00:00Z');
  const sec = 1000;
  const min = 60 * sec;
  const hr = 60 * min;
  const day = 24 * hr;

  it('formats now, 5m, 2h, 3d, 2w, 2mo, 1y', () => {
    assert.equal(formatCompactAge(new Date(nowMs).toISOString(), nowMs), 'now');
    assert.equal(formatCompactAge(new Date(nowMs - 45 * sec).toISOString(), nowMs), 'now');
    assert.equal(formatCompactAge(new Date(nowMs - 5 * min).toISOString(), nowMs), '5m');
    assert.equal(formatCompactAge(new Date(nowMs - 2 * hr).toISOString(), nowMs), '2h');
    assert.equal(formatCompactAge(new Date(nowMs - 3 * day).toISOString(), nowMs), '3d');
    assert.equal(formatCompactAge(new Date(nowMs - 14 * day).toISOString(), nowMs), '2w');
    assert.equal(formatCompactAge(new Date(nowMs - 60 * day).toISOString(), nowMs), '2mo');
    assert.equal(formatCompactAge(new Date(nowMs - 365 * day).toISOString(), nowMs), '1y');
  });
});
