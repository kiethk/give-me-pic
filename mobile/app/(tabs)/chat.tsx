import React from 'react';
import { StyleSheet, View } from 'react-native';
import { MessageSquare } from 'lucide-react-native';
import { EmptyState } from '../../src/components/ui';
import { colors, spacing } from '../../src/theme/tokens';

export default function ChatStubScreen() {
  return (
    <View style={styles.container}>
      <EmptyState
        icon={<MessageSquare size={22} color={colors.primary} strokeWidth={1.75} />}
        title="Ask AI arrives in Phase D2"
        description="Ask questions across your lecture photos and PDFs with streaming answers, KaTeX math, and verifiable spatial citations."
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
