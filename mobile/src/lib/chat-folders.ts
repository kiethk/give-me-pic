import type { ChatSession, Subject } from '../types/api.ts';

export const ALL_SUBJECTS_FOLDER_KEY = '__all__';
export const MAX_VISIBLE_FOLDER_SESSIONS = 5;

export interface ChatFolderGroup {
  key: string;
  subjectId: string | null;
  name: string;
  isAllSubjects: boolean;
  items: ChatSession[];
}

function parseTimestamp(iso: string | null | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function compareSessionsByFieldDesc(
  a: ChatSession,
  b: ChatSession,
  primary: 'updatedAt' | 'createdAt',
): number {
  const aIso =
    primary === 'updatedAt'
      ? a.updatedAt || a.createdAt
      : a.createdAt || a.updatedAt;
  const bIso =
    primary === 'updatedAt'
      ? b.updatedAt || b.createdAt
      : b.createdAt || b.updatedAt;
  return parseTimestamp(bIso) - parseTimestamp(aIso);
}

export function buildChatFolders(
  subjects: Subject[],
  sessions: ChatSession[],
): ChatFolderGroup[] {
  const activeSubjects = subjects.filter((subject) => !subject.archived);
  const activeSubjectIds = new Set(activeSubjects.map((subject) => subject.id));

  const sortedSessions = [...sessions].sort((a, b) =>
    compareSessionsByFieldDesc(a, b, 'updatedAt'),
  );

  const buckets = new Map<string, ChatSession[]>();
  for (const subject of activeSubjects) {
    buckets.set(subject.id, []);
  }
  const allSubjectsItems: ChatSession[] = [];

  for (const session of sortedSessions) {
    if (session.subjectId && activeSubjectIds.has(session.subjectId)) {
      buckets.get(session.subjectId)?.push(session);
    } else {
      allSubjectsItems.push(session);
    }
  }

  const folders: ChatFolderGroup[] = activeSubjects.map((subject) => ({
    key: subject.id,
    subjectId: subject.id,
    name: subject.name,
    isAllSubjects: false,
    items: buckets.get(subject.id) ?? [],
  }));

  folders.push({
    key: ALL_SUBJECTS_FOLDER_KEY,
    subjectId: null,
    name: 'All subjects',
    isAllSubjects: true,
    items: allSubjectsItems,
  });

  return folders;
}

export function resolveActiveFolderKey(
  subjects: Subject[],
  sessions: ChatSession[],
  currentSessionId: string | null,
  selectedSubjectId: string | null,
): string {
  const activeSubjectIds = new Set(
    subjects.filter((subject) => !subject.archived).map((subject) => subject.id),
  );

  if (currentSessionId) {
    const current = sessions.find((s) => s.sessionId === currentSessionId);
    if (current) {
      if (current.subjectId && activeSubjectIds.has(current.subjectId)) {
        return current.subjectId;
      }
      return ALL_SUBJECTS_FOLDER_KEY;
    }
  }

  if (selectedSubjectId && activeSubjectIds.has(selectedSubjectId)) {
    return selectedSubjectId;
  }

  return ALL_SUBJECTS_FOLDER_KEY;
}

export function formatCompactAge(iso: string, nowMs?: number): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';

  const now = nowMs ?? Date.now();
  const diffSec = Math.max(0, Math.floor((now - ts) / 1000));
  if (diffSec < 60) return 'now';

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;

  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;

  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d`;

  if (diffDay < 30) {
    const diffWeek = Math.floor(diffDay / 7);
    return `${diffWeek}w`;
  }

  if (diffDay < 365) {
    const diffMonth = Math.floor(diffDay / 30);
    return `${diffMonth}mo`;
  }

  const diffYear = Math.floor(diffDay / 365);
  return `${diffYear}y`;
}

export function findRecoveredSession(
  sessions: ChatSession[],
  knownSessionIds: ReadonlySet<string>,
  subjectId: string | null,
): ChatSession | null {
  const unseen = sessions
    .filter((session) => !knownSessionIds.has(session.sessionId))
    .sort((a, b) => compareSessionsByFieldDesc(a, b, 'createdAt'));

  if (unseen.length === 0) return null;

  const targetSubjectId = subjectId ?? null;
  const matching = unseen.find(
    (session) => (session.subjectId ?? null) === targetSubjectId,
  );
  return matching ?? unseen[0] ?? null;
}
