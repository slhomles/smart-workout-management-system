/** Biểu đồ cột Recharts lượt dùng AI theo ngày UTC (3 chuỗi phân biệt mù màu, §10.6). */
import { Card, Empty, Typography, theme } from 'antd';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AiUsageChartPoint, SystemSummaryResponse } from '../types';
import {
  buildAiUsageChartSummary,
  formatVnNumber,
  hasAiData,
  toAiUsageChartData,
} from '../utils';

export type AiUsageDailyChartProps = {
  summary: SystemSummaryResponse;
  isReducedMotion: boolean;
};

type AiUsageTooltipProps = {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: AiUsageChartPoint }>;
};

const CHART_HEIGHT = 300;
const INITIAL_CHART_DIMENSION = { width: 640, height: CHART_HEIGHT };
const CHART_MARGIN = { top: 12, right: 20, left: 12, bottom: 24 };
const EMPTY_DESCRIPTION = 'Chưa có dữ liệu trong khoảng ngày đã chọn. Hãy chọn khoảng ngày khác.';
const TITLE_ID = 'ai-usage-daily-chart-title';

function AiUsageTooltip({ active, payload }: AiUsageTooltipProps) {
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
        Phân tích tư thế: {formatVnNumber(point.pose_analyses)}
      </Typography.Text>
      <Typography.Text style={{ display: 'block', fontVariantNumeric: 'tabular-nums' }}>
        Quét thiết bị: {formatVnNumber(point.equipment_scans)}
      </Typography.Text>
      <Typography.Text style={{ display: 'block', fontVariantNumeric: 'tabular-nums' }}>
        Job video: {formatVnNumber(point.video_jobs)}
      </Typography.Text>
    </div>
  );
}

export function AiUsageDailyChart({ summary, isReducedMotion }: AiUsageDailyChartProps) {
  const { token } = theme.useToken();
  const hasData = hasAiData(summary.daily);
  const chartData = hasData ? toAiUsageChartData(summary.daily) : [];
  const summaryText = hasData ? buildAiUsageChartSummary(summary) : null;

  return (
    <section aria-labelledby={TITLE_ID}>
      <Card>
        <Typography.Title id={TITLE_ID} level={2} style={{ marginTop: 0, marginBottom: token.marginSM }}>
          Lượt dùng AI theo ngày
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
              <BarChart data={chartData} margin={CHART_MARGIN}>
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
                    value: 'Lượt',
                    angle: -90,
                    position: 'insideLeft',
                    fill: token.colorTextSecondary,
                  }}
                />
                <Tooltip content={<AiUsageTooltip />} />
                <Legend verticalAlign="top" height={32} />
                <Bar
                  dataKey="pose_analyses"
                  name="Phân tích tư thế"
                  fill={token.colorPrimary}
                  isAnimationActive={!isReducedMotion}
                />
                <Bar
                  dataKey="equipment_scans"
                  name="Quét thiết bị"
                  fill={token.colorWarning}
                  isAnimationActive={!isReducedMotion}
                />
                <Bar
                  dataKey="video_jobs"
                  name="Job video"
                  fill={token.purple6}
                  isAnimationActive={!isReducedMotion}
                />
              </BarChart>
            </ResponsiveContainer>
          </>
        )}
      </Card>
    </section>
  );
}
