/** Trang Tổng quan thống kê hệ thống (docs/features/admin-dashboard.md §2.2–§2.3). */
import { Alert, Button, Card, Col, Flex, Row, Skeleton, theme } from 'antd';
import { useSearchParams } from 'react-router';
import { ErrorState, PageHeader } from '@/components/common';
import { ForbiddenPage } from '@/features/auth/pages/ForbiddenPage';
import { getErrorCode, getErrorDetails, getErrorMessage } from '@/services/api/errors';
import { AiUsageDailyChart } from '../components/AiUsageDailyChart';
import { DateRangeToolbar, type DateRangeUpdate } from '../components/DateRangeToolbar';
import { SummaryKpiCards } from '../components/SummaryKpiCards';
import { WorkoutsDailyChart } from '../components/WorkoutsDailyChart';
import { usePrefersReducedMotion, useSystemSummary } from '../hooks';
import type { DateRangeValidationResult, SystemSummaryResponse } from '../types';
import { parseDateRangeParams } from '../utils';

const KPI_SKELETON_KEYS = ['users', 'workouts', 'ai', 'failed-jobs'] as const;
const CHART_SKELETON_KEYS = ['workouts-chart', 'ai-chart'] as const;

type ValidationAlertProps = {
  message: string;
  onReset: () => void;
};

type DashboardBodyProps = {
  validation: DateRangeValidationResult;
  isPending: boolean;
  isError: boolean;
  error: unknown;
  data: SystemSummaryResponse | undefined;
  isReducedMotion: boolean;
  onResetRange: () => void;
  onRetry: () => void;
};

function getValidationErrorMessage(error: unknown): string {
  const details = getErrorDetails(error);
  if (details.length > 0) {
    return details.map((item) => item.message).join('; ');
  }
  return getErrorMessage(error);
}

function InvalidRangeAlert({ message, onReset }: ValidationAlertProps) {
  return (
    <Alert
      type="error"
      showIcon
      role="alert"
      title="Khoảng ngày không hợp lệ"
      description={message}
      action={
        <Button size="small" onClick={onReset}>
          Đặt lại 30 ngày gần nhất
        </Button>
      }
    />
  );
}

function DashboardSkeleton() {
  const { token } = theme.useToken();

  return (
    <div aria-busy="true" aria-label="Đang tải dữ liệu tổng quan">
      <Row gutter={[token.marginMD, token.marginMD]}>
        {KPI_SKELETON_KEYS.map((key) => (
          <Col key={key} xs={24} sm={12} xl={6}>
            <Card>
              <Skeleton active paragraph={{ rows: 2 }} />
            </Card>
          </Col>
        ))}
      </Row>
      <Flex vertical gap={token.marginMD} style={{ marginTop: token.marginMD }}>
        {CHART_SKELETON_KEYS.map((key) => (
          <Card key={key}>
            <Skeleton active paragraph={{ rows: 6 }} />
          </Card>
        ))}
      </Flex>
    </div>
  );
}

function DashboardBody({
  validation,
  isPending,
  isError,
  error,
  data,
  isReducedMotion,
  onResetRange,
  onRetry,
}: DashboardBodyProps) {
  const { token } = theme.useToken();

  if (!validation.isValid) {
    return <InvalidRangeAlert message={validation.error} onReset={onResetRange} />;
  }

  if (isError) {
    if (getErrorCode(error) === 'validation_error') {
      return <InvalidRangeAlert message={getValidationErrorMessage(error)} onReset={onResetRange} />;
    }
    return <ErrorState error={error} onRetry={onRetry} />;
  }

  if (isPending || !data) {
    return <DashboardSkeleton />;
  }

  return (
    <>
      <SummaryKpiCards summary={data} />
      <Flex vertical gap={token.marginMD} style={{ marginTop: token.marginMD }}>
        <WorkoutsDailyChart summary={data} isReducedMotion={isReducedMotion} />
        <AiUsageDailyChart summary={data} isReducedMotion={isReducedMotion} />
      </Flex>
    </>
  );
}

export function DashboardPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawFrom = searchParams.get('from');
  const rawTo = searchParams.get('to');
  const validation = parseDateRangeParams(rawFrom, rawTo);
  const isReducedMotion = usePrefersReducedMotion();

  const { data, error, isError, isPending, isFetching, refetch } = useSystemSummary(
    validation.params,
    { enabled: validation.isValid },
  );

  const handleRangeChange = (next: DateRangeUpdate) => {
    const nextParams = new URLSearchParams(searchParams);
    if (next.from) {
      nextParams.set('from', next.from);
    } else {
      nextParams.delete('from');
    }
    if (next.to) {
      nextParams.set('to', next.to);
    } else {
      nextParams.delete('to');
    }
    setSearchParams(nextParams);
  };

  const handleResetRange = () => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('from');
    nextParams.delete('to');
    setSearchParams(nextParams);
  };

  const handleRefresh = () => {
    void refetch();
  };

  if (validation.isValid && isError && getErrorCode(error) === 'permission_denied') {
    return <ForbiddenPage />;
  }

  return (
    <div>
      <PageHeader title="Tổng quan" />
      <DateRangeToolbar
        from={rawFrom ?? undefined}
        to={rawTo ?? undefined}
        generatedAt={data?.generated_at}
        isRefreshing={isFetching}
        onRangeChange={handleRangeChange}
        onRefresh={handleRefresh}
      />
      <DashboardBody
        validation={validation}
        isPending={isPending}
        isError={isError}
        error={error}
        data={data}
        isReducedMotion={isReducedMotion}
        onResetRange={handleResetRange}
        onRetry={handleRefresh}
      />
    </div>
  );
}
