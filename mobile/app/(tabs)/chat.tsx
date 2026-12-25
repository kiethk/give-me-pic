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
        title="Ask AI is coming next"
        description="Ask questions across your lecture photos and slides with instant streaming answers and source highlights."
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
