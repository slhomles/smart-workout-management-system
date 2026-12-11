/**
 * Danh sách chấm form từng rep ở màn tổng kết cho bài đếm rep (spec fe-ai-trainer-ux-v3 §2.7, AIUX-13).
 * Gán lỗi theo `DetectedIssue.rep_no`; hàm thuần để UI chỉ việc hiển thị icon + nhãn chữ.
 */
import type { DetectedIssue } from '@/types/ai-trainer';
import type { RepEvent } from '@/types/pose';

export type RepFormRow = {
  repNo: number;
  hasIssue: boolean;
  label: string;
};

/** Tạo danh sách trạng thái từng rep theo `issues` (`issue.rep_no === rep.rep_no`). */
export function repFormRows(repEvents: readonly RepEvent[], issues: readonly DetectedIssue[]): RepFormRow[] {
  const issueRepNos = new Set<number>();
  for (const issue of issues) {
    if (issue.rep_no !== null) issueRepNos.add(issue.rep_no);
  }
  return repEvents.map((rep) => {
    const hasIssue = issueRepNos.has(rep.rep_no);
    return {
      repNo: rep.rep_no,
      hasIssue,
      label: hasIssue ? `Rep ${rep.rep_no}: có lỗi` : `Rep ${rep.rep_no}: đạt`,
    };
  });
}
