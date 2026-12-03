import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { fonts, radius, spacing, useTheme, type Palette } from '@/styles/theme';

import { AppText } from './AppText';

const WEEKDAY_LABELS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export type WeekDay = { date: Date; isToday?: boolean; isDone?: boolean };

/** Thứ Hai của tuần chứa `date` (tuần Việt Nam bắt đầu từ Thứ Hai). */
export function startOfWeek(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const offset = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - offset);
  return d;
}

/** 7 ngày từ Thứ Hai; `doneDates` là chuỗi YYYY-MM-DD theo giờ địa phương. */
export function buildWeek(today: Date, doneDates: string[] = []): WeekDay[] {
  const start = startOfWeek(today);
  const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(start);
    date.setDate(start.getDate() + i);
    return { date, isToday: key(date) === key(today), isDone: doneDates.includes(key(date)) };
  });
}

function dayAccessibilityLabel(day: WeekDay, index: number): string {
  const doneSuffix = day.isDone ? ', đã tập' : '';
  const todaySuffix = day.isToday ? ', hôm nay' : '';
  return `${WEEKDAY_LABELS[index]} ngày ${day.date.getDate()}${doneSuffix}${todaySuffix}`;
}

function circleThemeStyle(day: WeekDay, theme: Palette) {
  if (day.isDone) {
    return day.isToday
      ? { backgroundColor: theme.primary, borderWidth: 2, borderColor: theme.text }
      : { backgroundColor: theme.primary };
  }
  if (day.isToday) {
    return { backgroundColor: theme.primarySoft, borderColor: theme.primary, borderWidth: 2 };
  }
  return { backgroundColor: theme.surfaceMuted, borderColor: theme.border, borderWidth: 1 };
}

type DayCellProps = { day: WeekDay; index: number; showLabels: boolean; theme: Palette };

function DayCell({ day, index, showLabels, theme }: DayCellProps) {
  return (
    <View style={styles.col}>
      {showLabels ? (
        <AppText variant="label" color={day.isToday ? theme.primary : theme.textMuted}>
          {WEEKDAY_LABELS[index]}
        </AppText>
      ) : null}
      <View
        testID={`week-strip-day-${index}`}
        style={[styles.circle, circleThemeStyle(day, theme)]}
        accessibilityLabel={dayAccessibilityLabel(day, index)}
      >
        {day.isDone ? (
          <Ionicons name="checkmark" size={16} color={theme.onPrimary} accessible={false} importantForAccessibility="no" />
        ) : (
          <AppText
            variant="meta"
            color={day.isToday ? theme.primary : theme.text}
            style={day.isToday ? styles.todayNumber : undefined}
          >
            {day.date.getDate()}
          </AppText>
        )}
      </View>
    </View>
  );
}

type Props = { days: WeekDay[]; showLabels?: boolean };

/** Dải 7 ngày gọn sắc nét (`03-skulpt-overview.jpg`): ô tròn 32×32, ngày đã tập tô `primary` kèm tick, hôm nay có viền nhấn. */
export function WeekStrip({ days, showLabels = true }: Props) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      {days.map((day, index) => (
        <DayCell key={day.date.toISOString()} day={day} index={index} showLabels={showLabels} theme={theme} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  col: { alignItems: 'center', gap: spacing.xs },
  circle: { width: 32, height: 32, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  todayNumber: { fontFamily: fonts.bold },
});
