import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { createSubject, updateSubject } from '../lib/subjects-api';
import { colors, fontFamilies, radii, spacing } from '../theme/tokens';
import type { Subject } from '../types/api';
import { BottomSheet, Button, Input } from './ui';

export interface SubjectFormModalProps {
  visible: boolean;
  subject?: Subject | null;
  onClose: () => void;
  onSaved: (subject: Subject) => void;
}

export function SubjectFormModal({
  visible,
  subject,
  onClose,
  onSaved,
}: SubjectFormModalProps) {
  const isEditing = Boolean(subject);
  const [name, setName] = useState('');
  const [semester, setSemester] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setName(subject?.name ?? '');
    setSemester(subject?.semester ?? '');
    setDescription(subject?.description ?? '');
    setError(null);
  }, [subject, visible]);

  const handleSubmit = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Subject name is required.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const payload = {
        name: trimmedName,
        semester: semester.trim() || undefined,
        description: description.trim() || undefined,
      };
      const saved = subject
        ? await updateSubject(subject.id, {
            ...payload,
            colorHex: subject.colorHex,
            archived: subject.archived,
          })
        : await createSubject(payload);
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save subject.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={isEditing ? 'Edit subject' : 'New subject'}
      subtitle="Organize lecture notes, slides, and AI chats by course."
      scrollable
    >
      <View style={styles.form}>
        {error ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <Input
          label="Subject name"
          placeholder="e.g. Linear Algebra"
          value={name}
          onChangeText={setName}
          maxLength={150}
          autoFocus={!isEditing}
        />

        <Input
          label="Semester (optional)"
          placeholder="e.g. Fall 2026"
          value={semester}
          onChangeText={setSemester}
          maxLength={50}
        />

        <Input
          label="Description (optional)"
          placeholder="Course code, instructor, or exam notes"
          value={description}
          onChangeText={setDescription}
          maxLength={500}
          multiline
          numberOfLines={3}
          style={styles.multilineInput}
        />

        <View style={styles.actions}>
          <Button
            label="Cancel"
            variant="outline"
            onPress={onClose}
            disabled={saving}
            style={styles.actionBtn}
          />
          <Button
            label={isEditing ? 'Save changes' : 'Create subject'}
            loading={saving}
            onPress={handleSubmit}
            style={styles.actionBtn}
          />
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: spacing.md,
  },
  errorBanner: {
    backgroundColor: colors.dangerSoft,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    color: colors.dangerInk,
  },
  multilineInput: {
    minHeight: 84,
    textAlignVertical: 'top',
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingTop: spacing.xs,
  },
  actionBtn: {
    flex: 1,
  },
});
