import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Sparkles } from 'lucide-react-native';
import { EmptyState } from '../../src/components/ui';
import { colors, spacing } from '../../src/theme/tokens';

export default function StudioStubScreen() {
  return (
    <View style={styles.container}>
      <EmptyState
        icon={<Sparkles size={22} color={colors.primary} strokeWidth={1.75} />}
        title="Study Studio is coming next"
        description="Turn your processed lecture photos and documents into Study Guides, 3D Flashcards, and Quizzes."
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvas,
    padding: spacing.md,
    justifyContent: 'center',
  },
});
