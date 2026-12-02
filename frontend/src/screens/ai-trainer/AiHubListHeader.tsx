// Phần đầu danh sách màn `/ai-trainer` (spec fe-ai-trainer-hub §2.5): banner web, SearchBar và hàng chip lọc.
import { Ionicons } from '@expo/vector-icons';
import { Platform, StyleSheet, View } from 'react-native';

import { AppText, Chip, SearchBar } from '@/components/common';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';

import type { AiHubFilter } from './hub-logic';

type Props = {
  query: string;
  filter: AiHubFilter;
  onQueryChange: (text: string) => void;
  onFilterChange: (filter: AiHubFilter) => void;
};

const WEB_NOTICE_TEXT =
  'Camera AI realtime chỉ hỗ trợ trên ứng dụng điện thoại. Trên web bạn vẫn xem được hướng dẫn bài và dùng Phân tích video trong buổi tập.';

const FILTER_OPTIONS: readonly { value: AiHubFilter; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'reps', label: 'Đếm rep' },
  { value: 'isometric', label: 'Giữ tĩnh' },
  { value: 'side', label: 'Quay ngang' },
  { value: 'front', label: 'Chính diện' },
];

function WebNoticeBanner() {
  const theme = useTheme();
  return (
    <View
      testID="ai-hub-web-notice"
      style={[styles.banner, { backgroundColor: theme.surfaceMuted, borderColor: theme.divider }]}
    >
      <View accessible={false} importantForAccessibility="no">
        <Ionicons name="information-circle-outline" size={sizes.tabIcon} color={theme.primary} />
      </View>
      <AppText variant="meta" color={theme.text} style={styles.bannerText}>
        {WEB_NOTICE_TEXT}
      </AppText>
    </View>
  );
}

export function AiHubListHeader({ query, filter, onQueryChange, onFilterChange }: Props) {
  const isWeb = Platform.OS === 'web';
  return (
    <View style={styles.header}>
      {isWeb && <WebNoticeBanner />}
      <SearchBar
        value={query}
        onChangeText={onQueryChange}
        placeholder="Tìm bài tập hỗ trợ AI..."
        onCancel={query !== '' ? () => onQueryChange('') : undefined}
      />
      <View style={styles.chips}>
        {FILTER_OPTIONS.map((option) => (
          <Chip
            key={option.value}
            label={option.label}
            selected={filter === option.value}
            onPress={() => onFilterChange(option.value)}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.md, paddingBottom: spacing.md },
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.icon,
    borderWidth: StyleSheet.hairlineWidth,
  },
  bannerText: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
