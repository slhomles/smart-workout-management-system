// Tổng hợp Tempo trung bình + bảng chi tiết từng rep (hạ/đáy/nâng/đỉnh, góc khớp, biên độ ROM).
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { radius, spacing, useTheme } from '@/styles/theme';
import type { RepEvent, TempoSummary } from '@/types/pose';

import { formatAngleRange, formatPercent, formatPhaseSeconds, formatTempoTuple } from './video-job-format';

type Props = {
  tempo: TempoSummary | null;
  repEvents: RepEvent[];
};

const ICON_SIZE = 16;

function TempoOverview({ tempo }: { tempo: TempoSummary }) {
  const theme = useTheme();
  const avgTuple = formatTempoTuple(
    tempo.avg_eccentric_ms,
    tempo.avg_pause_bottom_ms,
    tempo.avg_concentric_ms,
    tempo.avg_pause_top_ms,
  );
  return (
    <View style={[styles.overview, { backgroundColor: theme.surfaceMuted }]}>
      <View style={styles.overviewItem}>
        <AppText variant="label" color={theme.textMuted}>
          TEMPO TRUNG BÌNH (HẠ–ĐÁY–NÂNG–ĐỈNH)
        </AppText>
        <AppText variant="itemTitle">{avgTuple}</AppText>
      </View>
      <View style={styles.overviewRow}>
        <View style={styles.overviewItem}>
          <AppText variant="label" color={theme.textMuted}>
            THỜI GIAN CHỊU TẢI
          </AppText>
          <AppText variant="body">{formatPhaseSeconds(tempo.time_under_tension_ms)}</AppText>
        </View>
        <View style={styles.overviewItem}>
          <AppText variant="label" color={theme.textMuted}>
            ĐỦ BIÊN ĐỘ ROM
          </AppText>
          <AppText variant="body">{formatPercent(tempo.full_rom_pct)}</AppText>
        </View>
      </View>
    </View>
  );
}

function RomBadge({ isFullRom }: { isFullRom: boolean }) {
  const theme = useTheme();
  const color = isFullRom ? theme.accentSuccess : theme.accentOrange;
  return (
    <View style={styles.romBadge}>
      <Ionicons
        name={isFullRom ? 'checkmark-circle-outline' : 'alert-circle-outline'}
        size={ICON_SIZE}
        color={color}
        accessible={false}
        importantForAccessibility="no"
      />
      <AppText variant="meta" color={color}>
        {isFullRom ? 'Đủ' : 'Thiếu'}
      </AppText>
    </View>
  );
}

function RepRow({ rep }: { rep: RepEvent }) {
  const theme = useTheme();
  const tuple = formatTempoTuple(rep.eccentric_ms, rep.pause_bottom_ms, rep.concentric_ms, rep.pause_top_ms);
  return (
    <View style={[styles.tableRow, { borderTopColor: theme.divider }]}>
      <AppText variant="meta" style={styles.colRep}>
        {`#${rep.rep_no}`}
      </AppText>
      <AppText variant="meta" style={styles.colTempo}>
        {tuple}
      </AppText>
      <AppText variant="meta" color={theme.textMuted} style={styles.colAngle}>
        {formatAngleRange(rep.min_joint_angle_deg, rep.max_joint_angle_deg)}
      </AppText>
      <View style={styles.colRom}>
        <RomBadge isFullRom={rep.is_full_rom} />
      </View>
    </View>
  );
}

export function TempoSummarySection({ tempo, repEvents }: Props) {
  const theme = useTheme();
  if (tempo === null && repEvents.length === 0) return null;
  return (
    <View style={styles.section}>
      <AppText variant="itemTitle" accessibilityRole="header">
        Tempo & từng rep
      </AppText>
      {tempo !== null && <TempoOverview tempo={tempo} />}
      {repEvents.length > 0 && (
        <View style={[styles.table, { borderColor: theme.divider }]}>
          <View style={styles.tableHeader}>
            <AppText variant="label" color={theme.textMuted} style={styles.colRep}>
              REP
            </AppText>
            <AppText variant="label" color={theme.textMuted} style={styles.colTempo}>
              TEMPO
            </AppText>
            <AppText variant="label" color={theme.textMuted} style={styles.colAngle}>
              GÓC
            </AppText>
            <AppText variant="label" color={theme.textMuted} style={styles.colRom}>
              ROM
            </AppText>
          </View>
          {repEvents.map((rep) => (
            <RepRow key={rep.rep_no} rep={rep} />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  overview: { borderRadius: radius.icon, padding: spacing.md, gap: spacing.sm },
  overviewRow: { flexDirection: 'row', gap: spacing.lg },
  overviewItem: { flex: 1, gap: spacing.xs },
  table: { borderRadius: radius.icon, borderWidth: 1, overflow: 'hidden' },
  tableHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  colRep: { width: 34 },
  colTempo: { flex: 1.5 },
  colAngle: { flex: 1 },
  colRom: { width: 64, alignItems: 'flex-end' },
  romBadge: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});
