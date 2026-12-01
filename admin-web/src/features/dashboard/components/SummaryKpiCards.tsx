/** Hàng 4 thẻ số liệu KPI tổng quan hệ thống (Statistic + StatusTag, tabular-nums, định dạng VN). */
import { ExclamationCircleOutlined } from '@ant-design/icons';
import { Card, Col, Flex, Row, Statistic, Typography, theme } from 'antd';
import { STATUS_META, StatusTag } from '@/components/common';
import type { UserStatus } from '@/types/auth';
import type {
  JobStatus,
  SystemAiUsage,
  SystemSummaryResponse,
  SystemUsers,
  SystemWorkouts,
} from '../types';
import { formatVnNumber, formatVolumeKg, getTotalAiUsage } from '../utils';

export type SummaryKpiCardsProps = {
  summary: SystemSummaryResponse;
};

const USER_STATUS_ORDER: readonly UserStatus[] = [
  'active',
  'pending_verification',
  'locked',
  'disabled',
];

const JOB_STATUS_ORDER: readonly JobStatus[] = [
  'queued',
  'processing',
  'completed',
  'failed',
  'cancelled',
];

const TABULAR_NUMS_STYLE = { fontVariantNumeric: 'tabular-nums' } as const;

function formatStatisticValue(value: string | number): string {
  return formatVnNumber(Number(value));
}

function UsersKpiCard({ users }: { users: SystemUsers }) {
  const { token } = theme.useToken();

  return (
    <Card style={{ height: '100%' }}>
      <Statistic
        title="Người dùng"
        value={users.total}
        formatter={formatStatisticValue}
        styles={{ content: TABULAR_NUMS_STYLE }}
      />
      <Typography.Text
        type="secondary"
        style={{ display: 'block', marginTop: token.marginXS, marginBottom: token.marginSM }}
      >
        +{formatVnNumber(users.new_total)} mới trong kỳ · Ảnh chụp hiện tại
      </Typography.Text>
      <Flex wrap="wrap" gap={token.marginXXS}>
        {USER_STATUS_ORDER.map((status) => (
          <StatusTag
            key={status}
            status={status}
            label={`${STATUS_META[status].label}: ${formatVnNumber(users.by_status[status])}`}
          />
        ))}
      </Flex>
    </Card>
  );
}

function WorkoutsKpiCard({ workouts }: { workouts: SystemWorkouts }) {
  const { token } = theme.useToken();

  return (
    <Card style={{ height: '100%' }}>
      <Statistic
        title="Buổi tập hoàn thành"
        value={workouts.completed_sessions_total}
        formatter={formatStatisticValue}
        styles={{ content: TABULAR_NUMS_STYLE }}
      />
      <Typography.Text
        type="secondary"
        style={{ display: 'block', marginTop: token.marginXS, ...TABULAR_NUMS_STYLE }}
      >
        Tổng khối lượng: {formatVolumeKg(workouts.total_volume_kg)}
      </Typography.Text>
    </Card>
  );
}

function AiUsageKpiCard({ aiUsage }: { aiUsage: SystemAiUsage }) {
  const { token } = theme.useToken();
  const totalAiUsage = getTotalAiUsage(aiUsage);

  return (
    <Card style={{ height: '100%' }}>
      <Statistic
        title="Lượt dùng AI"
        value={totalAiUsage}
        formatter={formatStatisticValue}
        styles={{ content: TABULAR_NUMS_STYLE }}
      />
      <Typography.Text
        type="secondary"
        style={{ display: 'block', marginTop: token.marginXS, ...TABULAR_NUMS_STYLE }}
      >
        Phân tích tư thế: {formatVnNumber(aiUsage.pose_analyses_total)} · Quét thiết bị:{' '}
        {formatVnNumber(aiUsage.equipment_scans_total)} · Job video:{' '}
        {formatVnNumber(aiUsage.video_jobs_total)}
      </Typography.Text>
    </Card>
  );
}

function FailedVideoJobsKpiCard({ aiUsage }: { aiUsage: SystemAiUsage }) {
  const { token } = theme.useToken();
  const failedCount = aiUsage.video_jobs_by_status.failed;
  const hasFailedJobs = failedCount > 0;
  const contentStyle = hasFailedJobs
    ? { ...TABULAR_NUMS_STYLE, color: token.colorError }
    : TABULAR_NUMS_STYLE;

  return (
    <Card style={{ height: '100%' }}>
      <Statistic
        title="Job video lỗi"
        value={failedCount}
        formatter={formatStatisticValue}
        prefix={hasFailedJobs ? <ExclamationCircleOutlined aria-hidden="true" /> : undefined}
        styles={{ content: contentStyle }}
      />
      <Typography.Text
        type={hasFailedJobs ? 'danger' : 'secondary'}
        style={{ display: 'block', marginTop: token.marginXS, marginBottom: token.marginSM }}
      >
        {hasFailedJobs ? 'Có job video thất bại cần kiểm tra' : 'Không có job video lỗi trong kỳ'}
      </Typography.Text>
      <Flex wrap="wrap" gap={token.marginXXS}>
        {JOB_STATUS_ORDER.map((status) => (
          <StatusTag
            key={status}
            status={status}
            label={`${STATUS_META[status].label}: ${formatVnNumber(aiUsage.video_jobs_by_status[status])}`}
          />
        ))}
      </Flex>
    </Card>
  );
}

export function SummaryKpiCards({ summary }: SummaryKpiCardsProps) {
  const { token } = theme.useToken();

  return (
    <section aria-label="Chỉ số tổng quan hệ thống">
      <Row gutter={[token.marginMD, token.marginMD]}>
        <Col xs={24} sm={12} xl={6}>
          <UsersKpiCard users={summary.users} />
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <WorkoutsKpiCard workouts={summary.workouts} />
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <AiUsageKpiCard aiUsage={summary.ai_usage} />
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <FailedVideoJobsKpiCard aiUsage={summary.ai_usage} />
        </Col>
      </Row>
    </section>
  );
}
