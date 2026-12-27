import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  Layers,
  Pencil,
  Plus,
} from 'lucide-react-native';
import { useI18n } from '../context/I18nContext';
import type { TranslateFn } from '../lib/i18n';
import {
  MAX_VISIBLE_FOLDER_SESSIONS,
  buildChatFolders,
  resolveActiveFolderKey,
} from '../lib/chat-folders';

function formatLocalizedCompactAge(iso: string, t: TranslateFn, nowMs?: number): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';

  const now = nowMs ?? Date.now();
  const diffSec = Math.max(0, Math.floor((now - ts) / 1000));
  if (diffSec < 60) return t('chat.ageNow');

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return t('chat.ageMinutes', { count: diffMin });

  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return t('chat.ageHours', { count: diffHr });

  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return t('chat.ageDays', { count: diffDay });

  if (diffDay < 30) {
    return t('chat.ageWeeks', { count: Math.floor(diffDay / 7) });
  }

  if (diffDay < 365) {
    return t('chat.ageMonths', { count: Math.floor(diffDay / 30) });
  }

  return t('chat.ageYears', { count: Math.floor(diffDay / 365) });
}
import { colors, fontFamilies, radii, spacing } from '../theme/tokens';
import type { ChatSession, Subject } from '../types/api';
import { BottomSheet, Button, Input } from './ui';

export interface ChatHistorySheetProps {
  visible: boolean;
  subjects: Subject[];
  sessions: ChatSession[];
  currentSessionId: string | null;
  selectedSubjectId: string | null;
  onClose: () => void;
  onStartNewChat: (subjectId: string | null) => void;
  onSelectSession: (session: ChatSession) => void;
  onRenameSession: (sessionId: string, newTitle: string) => Promise<void>;
}

export function ChatHistorySheet({
  visible,
  subjects,
  sessions,
  currentSessionId,
  selectedSubjectId,
  onClose,
  onStartNewChat,
  onSelectSession,
  onRenameSession,
}: ChatHistorySheetProps) {
  const { t } = useI18n();
  const folders = useMemo(
    () => buildChatFolders(subjects, sessions),
    [subjects, sessions],
  );

  const activeFolderKey = useMemo(
    () =>
      resolveActiveFolderKey(
        subjects,
        sessions,
        currentSessionId,
        selectedSubjectId,
      ),
    [subjects, sessions, currentSessionId, selectedSubjectId],
  );

  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>(
    {},
  );
  const [showAllByFolder, setShowAllByFolder] = useState<Record<string, boolean>>(
    {},
  );
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [savingRename, setSavingRename] = useState(false);

  const userToggledRef = useRef(false);
  const wasVisibleRef = useRef(false);

  useEffect(() => {
    if (visible && !wasVisibleRef.current) {
      userToggledRef.current = false;
      setExpandedFolders({ [activeFolderKey]: true });
      setShowAllByFolder({});
      setEditingSessionId(null);
      setEditingTitle('');
      setRenameError(null);
      setSavingRename(false);
    } else if (!visible && wasVisibleRef.current) {
      setEditingSessionId(null);
      setEditingTitle('');
      setRenameError(null);
      setSavingRename(false);
    }
    wasVisibleRef.current = visible;
  }, [visible, activeFolderKey]);

  useEffect(() => {
    if (visible && !userToggledRef.current) {
      setExpandedFolders({ [activeFolderKey]: true });
    }
  }, [visible, activeFolderKey]);

  const handleToggleFolder = (folderKey: string) => {
    userToggledRef.current = true;
    setExpandedFolders((prev) => ({
      ...prev,
      [folderKey]: !prev[folderKey],
    }));
  };

  const handleToggleShowAll = (folderKey: string) => {
    setShowAllByFolder((prev) => ({
      ...prev,
      [folderKey]: !prev[folderKey],
    }));
  };

  const handleStartRename = (session: ChatSession) => {
    if (savingRename) return;
    setEditingSessionId(session.sessionId);
    setEditingTitle(session.title ?? '');
    setRenameError(null);
  };

  const handleCancelRename = () => {
    if (savingRename) return;
    setEditingSessionId(null);
    setEditingTitle('');
    setRenameError(null);
  };

  const handleSaveRename = async (sessionId: string) => {
    const trimmed = editingTitle.trim();
    if (!trimmed) {
      setRenameError(t('chat.renameRequired'));
      return;
    }

    setSavingRename(true);
    setRenameError(null);
    try {
      await onRenameSession(sessionId, trimmed);
      setEditingSessionId(null);
      setEditingTitle('');
      setRenameError(null);
    } catch (err) {
      setRenameError(
        err instanceof Error && err.message
          ? err.message
          : t('chat.renameFailed'),
      );
    } finally {
      setSavingRename(false);
    }
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={savingRename ? () => {} : onClose}
      title={t('chat.conversationsTitle')}
      scrollable
    >
      <View style={styles.container}>
        <View style={styles.topRow}>
          <Text style={styles.sectionLabel}>{t('subjects.title')}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('chat.newChat')}
            onPress={() => {
              onStartNewChat(null);
              onClose();
            }}
            style={({ pressed }) => [
              styles.newChatPill,
              pressed && styles.newChatPillPressed,
            ]}
          >
            <Plus size={14} color={colors.surface} strokeWidth={2.25} />
            <Text style={styles.newChatPillText}>{t('chat.newChat')}</Text>
          </Pressable>
        </View>

        <View style={styles.tree}>
          {folders.map((folder) => {
            const folderLabel = folder.isAllSubjects ? t('chat.scopeAll') : folder.name;
            const isExpanded = Boolean(expandedFolders[folder.key]);
            const isActiveFolder = folder.key === activeFolderKey;
            const showAll = Boolean(showAllByFolder[folder.key]);
            const hasMore = folder.items.length > MAX_VISIBLE_FOLDER_SESSIONS;
            const visibleItems = showAll
              ? folder.items
              : folder.items.slice(0, MAX_VISIBLE_FOLDER_SESSIONS);

            return (
              <View key={folder.key} style={styles.folderBlock}>
                <View
                  style={[
                    styles.folderHeaderRow,
                    isActiveFolder && styles.folderHeaderRowActive,
                  ]}
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('chat.folderAria', { name: folderLabel })}
                    accessibilityState={{ expanded: isExpanded }}
                    onPress={() => handleToggleFolder(folder.key)}
                    style={({ pressed }) => [
                      styles.folderToggleBtn,
                      pressed && styles.rowPressed,
                    ]}
                  >
                    {isExpanded ? (
                      <ChevronDown
                        size={15}
                        color={colors.inkMuted}
                        strokeWidth={1.75}
                      />
                    ) : (
                      <ChevronRight
                        size={15}
                        color={colors.inkMuted}
                        strokeWidth={1.75}
                      />
                    )}
                    {folder.isAllSubjects ? (
                      <Layers
                        size={16}
                        color={isActiveFolder ? colors.primary : colors.inkSecondary}
                        strokeWidth={1.75}
                      />
                    ) : isExpanded ? (
                      <FolderOpen
                        size={16}
                        color={isActiveFolder ? colors.primary : colors.inkSecondary}
                        strokeWidth={1.75}
                      />
                    ) : (
                      <Folder
                        size={16}
                        color={isActiveFolder ? colors.primary : colors.inkSecondary}
                        strokeWidth={1.75}
                      />
                    )}
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.folderName,
                        isActiveFolder && styles.folderNameActive,
                      ]}
                    >
                      {folderLabel}
                    </Text>
                    <Text style={styles.folderCount}>{folder.items.length}</Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('chat.newChatInFolderAria', {
                      name: folderLabel,
                    })}
                    hitSlop={6}
                    onPress={() => {
                      onStartNewChat(folder.subjectId);
                      onClose();
                    }}
                    style={({ pressed }) => [
                      styles.folderAddBtn,
                      pressed && styles.iconBtnPressed,
                    ]}
                  >
                    <Plus size={15} color={colors.inkSecondary} strokeWidth={1.85} />
                  </Pressable>
                </View>

                {isExpanded ? (
                  <View style={styles.sessionList}>
                    {folder.items.length === 0 ? (
                      <Text style={styles.emptyFolderText}>
                        {t('chat.historyEmpty')}
                      </Text>
                    ) : (
                      visibleItems.map((session) => {
                        const isCurrent = session.sessionId === currentSessionId;
                        const isEditing = editingSessionId === session.sessionId;
                        const ageLabel = formatLocalizedCompactAge(
                          session.updatedAt || session.createdAt,
                          t,
                        );

                        if (isEditing) {
                          return (
                            <View key={session.sessionId} style={styles.renameCard}>
                              <Input
                                value={editingTitle}
                                onChangeText={(text) => {
                                  setEditingTitle(text);
                                  if (renameError) setRenameError(null);
                                }}
                                placeholder={t('chat.renamePlaceholder')}
                                autoFocus
                                editable={!savingRename}
                                returnKeyType="done"
                                onSubmitEditing={() => {
                                  void handleSaveRename(session.sessionId);
                                }}
                                accessibilityLabel={t('chat.renamePlaceholder')}
                              />
                              {renameError ? (
                                <View style={styles.renameErrorBanner}>
                                  <Text style={styles.renameErrorText}>
                                    {renameError}
                                  </Text>
                                </View>
                              ) : null}
                              <View style={styles.renameActions}>
                                <Button
                                  label={t('common.cancel')}
                                  variant="outline"
                                  size="sm"
                                  disabled={savingRename}
                                  onPress={handleCancelRename}
                                />
                                <Button
                                  label={t('common.save')}
                                  variant="primary"
                                  size="sm"
                                  loading={savingRename}
                                  disabled={savingRename || !editingTitle.trim()}
                                  onPress={() => {
                                    void handleSaveRename(session.sessionId);
                                  }}
                                />
                              </View>
                            </View>
                          );
                        }

                        return (
                          <View
                            key={session.sessionId}
                            style={[
                              styles.sessionRow,
                              isCurrent && styles.sessionRowActive,
                            ]}
                          >
                            <Pressable
                              accessibilityRole="button"
                              accessibilityState={{ selected: isCurrent }}
                              onPress={() => {
                                onSelectSession(session);
                                onClose();
                              }}
                              style={({ pressed }) => [
                                styles.sessionSelectBtn,
                                pressed && styles.rowPressed,
                              ]}
                            >
                              <Text
                                numberOfLines={1}
                                style={[
                                  styles.sessionTitle,
                                  isCurrent && styles.sessionTitleActive,
                                ]}
                              >
                                {session.title?.trim() || t('chat.newConversation')}
                              </Text>
                              {ageLabel ? (
                                <Text style={styles.sessionAge}>{ageLabel}</Text>
                              ) : null}
                            </Pressable>

                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={t('chat.renameConversationTitle')}
                              hitSlop={6}
                              onPress={() => handleStartRename(session)}
                              style={({ pressed }) => [
                                styles.renameIconBtn,
                                pressed && styles.iconBtnPressed,
                              ]}
                            >
                              <Pencil
                                size={14}
                                color={colors.inkMuted}
                                strokeWidth={1.75}
                              />
                            </Pressable>
                          </View>
                        );
                      })
                    )}

                    {hasMore ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => handleToggleShowAll(folder.key)}
                        style={({ pressed }) => [
                          styles.showMoreBtn,
                          pressed && styles.rowPressed,
                        ]}
                      >
                        <Text style={styles.showMoreText}>
                          {showAll
                            ? t('chat.showLess')
                            : t('chat.showMoreCount', {
                                count: folder.items.length - MAX_VISIBLE_FOLDER_SESSIONS,
                              })}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
    paddingBottom: spacing.sm,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  sectionLabel: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: colors.inkMuted,
  },
  newChatPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.full,
  },
  newChatPillPressed: {
    backgroundColor: colors.primaryHover,
  },
  newChatPillText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    lineHeight: 16,
    color: colors.surface,
  },
  tree: {
    gap: spacing.sm,
  },
  folderBlock: {
    gap: 6,
  },
  folderHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  folderHeaderRowActive: {
    borderColor: colors.primarySoft,
    backgroundColor: colors.surfaceSubtle,
  },
  folderToggleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 11,
    paddingLeft: 12,
    paddingRight: 8,
    minHeight: 44,
  },
  folderName: {
    flex: 1,
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    lineHeight: 19,
    color: colors.ink,
  },
  folderNameActive: {
    color: colors.primary,
  },
  folderCount: {
    fontFamily: fontFamilies.mono,
    fontSize: 12,
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
    color: colors.inkMuted,
  },
  folderAddBtn: {
    width: 40,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderLeftWidth: 1,
    borderLeftColor: colors.border,
  },
  sessionList: {
    paddingLeft: 18,
    marginLeft: 10,
    borderLeftWidth: 1,
    borderLeftColor: colors.border,
    gap: 6,
  },
  emptyFolderText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.inkMuted,
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  sessionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  sessionRowActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  sessionSelectBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 8,
    minHeight: 42,
  },
  sessionTitle: {
    flex: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.ink,
  },
  sessionTitleActive: {
    fontFamily: fontFamilies.semibold,
    color: colors.primary,
  },
  sessionAge: {
    flexShrink: 0,
    fontFamily: fontFamilies.mono,
    fontSize: 11,
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
    color: colors.inkMuted,
  },
  renameIconBtn: {
    width: 38,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderLeftWidth: 1,
    borderLeftColor: colors.border,
  },
  renameCard: {
    padding: 10,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.surfaceSubtle,
    gap: spacing.sm,
  },
  renameErrorBanner: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radii.sm,
    backgroundColor: colors.dangerSoft,
  },
  renameErrorText: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.dangerInk,
  },
  renameActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.sm,
  },
  showMoreBtn: {
    alignSelf: 'flex-start',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: radii.md,
  },
  showMoreText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.primary,
  },
  rowPressed: {
    backgroundColor: colors.surfaceHover,
  },
  iconBtnPressed: {
    backgroundColor: colors.surfaceHover,
  },
});
