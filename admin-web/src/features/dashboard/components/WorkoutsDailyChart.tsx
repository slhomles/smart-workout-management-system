/** Biểu đồ đường Recharts số buổi tập hoàn thành theo ngày UTC (admin-web-standards.md §10.6). */
import { Card, Empty, Typography, theme } from 'antd';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { SystemSummaryResponse, WorkoutChartPoint } from '../types';
import {
  buildWorkoutChartSummary,
  formatVnNumber,
  formatVolumeKg,
  hasWorkoutData,
  toWorkoutChartData,
} from '../utils';

export type WorkoutsDailyChartProps = {
  summary: SystemSummaryResponse;
  isReducedMotion: boolean;
};

type WorkoutTooltipProps = {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: WorkoutChartPoint }>;
};

const CHART_HEIGHT = 300;
const INITIAL_CHART_DIMENSION = { width: 640, height: CHART_HEIGHT };
const CHART_MARGIN = { top: 12, right: 20, left: 12, bottom: 24 };
const EMPTY_DESCRIPTION = 'Chưa có dữ liệu trong khoảng ngày đã chọn. Hãy chọn khoảng ngày khác.';
const TITLE_ID = 'workouts-daily-chart-title';

function WorkoutTooltip({ active, payload }: WorkoutTooltipProps) {
  const { token } = theme.useToken();
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;

  return (
    <div
      style={{
        backgroundColor: token.colorBgElevated,
        border: `1px solid ${token.colorBorderSecondary}`,
        borderRadius: token.borderRadius,
        padding: token.paddingSM,
        color: token.colorText,
      }}
    >
      <Typography.Text strong style={{ display: 'block', marginBottom: token.marginXXS }}>
        Ngày {point.fullDateLabel} (UTC)
      </Typography.Text>
      <Typography.Text style={{ display: 'block', fontVariantNumeric: 'tabular-nums' }}>
        Buổi tập hoàn thành: {formatVnNumber(point.completed_sessions)}
      </Typography.Text>
      <Typography.Text
        type="secondary"
        style={{ display: 'block', fontVariantNumeric: 'tabular-nums' }}
      >
        Tổng khối lượng: {formatVolumeKg(point.total_volume_kg)}
      </Typography.Text>
    </div>
  );
}

export function WorkoutsDailyChart({ summary, isReducedMotion }: WorkoutsDailyChartProps) {
  const { token } = theme.useToken();
  const hasData = hasWorkoutData(summary.daily);
  const chartData = hasData ? toWorkoutChartData(summary.daily) : [];
  const summaryText = hasData ? buildWorkoutChartSummary(summary) : null;

  return (
    <section aria-labelledby={TITLE_ID}>
      <Card>
        <Typography.Title id={TITLE_ID} level={2} style={{ marginTop: 0, marginBottom: token.marginSM }}>
          Buổi tập hoàn thành theo ngày
        </Typography.Title>
        {!hasData ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={EMPTY_DESCRIPTION} />
        ) : (
          <>
            <Typography.Paragraph type="secondary" style={{ marginBottom: token.marginMD }}>
              {summaryText}
            </Typography.Paragraph>
            <ResponsiveContainer
              width="100%"
              height={CHART_HEIGHT}
              initialDimension={INITIAL_CHART_DIMENSION}
            >
              <LineChart data={chartData} margin={CHART_MARGIN}>
                <CartesianGrid strokeDasharray="3 3" stroke={token.colorBorderSecondary} />
                <XAxis
                  dataKey="dateLabel"
                  stroke={token.colorTextSecondary}
                  label={{
                    value: 'Ngày (UTC)',
                    position: 'insideBottom',
                    offset: -14,
                    fill: token.colorTextSecondary,
                  }}
                />
                <YAxis
                  allowDecimals={false}
                  stroke={token.colorTextSecondary}
                  label={{
                    value: 'Buổi tập',
                    angle: -90,
                    position: 'insideLeft',
                    fill: token.colorTextSecondary,
                  }}
                />
                <Tooltip content={<WorkoutTooltip />} />
                <Legend verticalAlign="top" height={32} />
                <Line
                  type="monotone"
                  dataKey="completed_sessions"
                  name="Buổi tập hoàn thành"
                  stroke={token.colorPrimary}
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  activeDot={{ r: 5 }}
                  isAnimationActive={!isReducedMotion}
                />
              </LineChart>
            </ResponsiveContainer>
          </>
        )}
      </Card>
    </section>
  );
}
