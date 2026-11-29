/**
 * Trạng thái form xếp lịch (spec fe-workout §2.2 "Xếp lịch"): ô ngày điền sẵn hôm nay theo giờ máy, kiểm ngày
 * trước khi gọi API, và gửi lại cùng ngày kèm `acknowledge_recovery_warning` khi người dùng chấp nhận cảnh báo.
 */
import { useState } from 'react';

import { useCreateSchedule } from '@/hooks/workout/useCreateSchedule';
import { formatDate, parseDateVi } from '@/utils/format';

import { scheduleErrors } from './schedule-errors';
import { todayKey } from './workout-format';

export const INVALID_DATE_MESSAGE = 'Ngày tập phải có dạng dd/mm/yyyy';

export function useScheduleForm(planDayId: string) {
  const [dateText, setDateText] = useState(() => formatDate(todayKey(new Date())));
  const [dateError, setDateError] = useState<string | null>(null);
  // Ngày đã gửi lần đầu: "Vẫn xếp lịch" gửi lại đúng ngày này dù ô đã bị sửa.
  const [sentDate, setSentDate] = useState<string | null>(null);
  const schedule = useCreateSchedule();
  const errors = scheduleErrors(schedule.error);

  const submit = () => {
    const scheduledDate = parseDateVi(dateText);
    setDateError(scheduledDate ? null : INVALID_DATE_MESSAGE);
    if (!scheduledDate) {
      schedule.clearError();
      return;
    }
    setSentDate(scheduledDate);
    // Lần đầu KHÔNG gửi key `acknowledge_recovery_warning` để server kiểm phục hồi (spec §2.2).
    schedule.submit({ scheduled_date: scheduledDate, plan_day_id: planDayId });
  };

  const confirmWarning = () => {
    if (sentDate === null) return;
    schedule.submit({ scheduled_date: sentDate, plan_day_id: planDayId, acknowledge_recovery_warning: true });
  };

  return {
    dateText,
    setDateText,
    fieldError: dateError ?? errors.field,
    formError: errors.form,
    warnings: errors.warnings,
    isPending: schedule.isPending,
    submit,
    confirmWarning,
    dismissWarning: schedule.clearError,
  };
}
