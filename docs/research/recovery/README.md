# Bộ tham số nền cho mô hình dự đoán phục hồi cơ

> Người đọc: nhóm phát triển và hội đồng chấm đồ án.
> Trạng thái: tham số `heuristic-v2` đã được nhóm duyệt ngày 11/12/2026. Chưa có số liệu hiệu chỉnh trên dữ liệu người dùng.

## 1. Mục đích

Chức năng 2 (Workout Routine) dự đoán khi nào một nhóm cơ hồi phục sau buổi tập. Phiên bản `heuristic-v1` dùng hằng số do nhóm tự chọn, không có nguồn (spec `ai-recovery-predict` Q1). Tài liệu này ghi lại:

1. bằng chứng khoa học cho từng tham số của bản nền `heuristic-v2`;
2. mức chứng cứ của từng tham số, để biết chỗ nào chắc, chỗ nào là ước lượng;
3. nhãn hiệu suất buổi sau, dùng để cá nhân hoá ở đợt sau.

Không thể có một bộ tham số đúng cho mọi người: nghiên cứu cho thấy biến thiên giữa các cá nhân rất lớn. Bản nền chỉ cần hợp lý ở mức nhóm, phần còn lại do dữ liệu của từng người điều chỉnh dần.

## 2. Tài liệu trong thư mục

| File | Nội dung |
|---|---|
| [01-literature-review.md](01-literature-review.md) | Báo cáo tổng hợp: kết luận, công thức đề xuất, bảng quyết định, giới hạn, 48 tài liệu tham khảo kèm mức đọc |
| [notes/recovery_time_by_muscle.md](notes/recovery_time_by_muscle.md) | Ghi chú nghiên cứu: thời gian hồi phục theo nhóm cơ, dạng đường cong |
| [notes/load_factors.md](notes/load_factors.md) | Ghi chú nghiên cứu: mức gần thất bại (RPE/RIR), số set, mức tạ, bài mới |
| [notes/profile_modifiers.md](notes/profile_modifiers.md) | Ghi chú nghiên cứu: kinh nghiệm tập, tuổi, giới tính |
| [notes/performance_measurement.md](notes/performance_measurement.md) | Ghi chú nghiên cứu: e1RM, thang RPE–RIR, độ dao động 1RM, ngưỡng sụt hiệu suất |
| [`shared/constants/recovery-provenance.json`](../../../shared/constants/recovery-provenance.json) | Nguồn gốc từng tham số: giá trị, tài liệu, vị trí trong tài liệu, mức chứng cứ |

Ghi chú nghiên cứu viết bằng tiếng Anh, giữ nguyên trích dẫn gốc. Báo cáo tổng hợp viết bằng tiếng Việt.

## 3. Phương pháp

- Tìm tài liệu theo bốn nhóm câu hỏi: thời gian hồi phục theo nhóm cơ; ảnh hưởng của tải; hệ số theo hồ sơ; cách đo hiệu suất buổi sau.
- Ưu tiên position stand (ACSM, NSCA), systematic review hoặc meta-analysis, rồi tới nghiên cứu bình duyệt có DOI hoặc PubMed.
- Chỉ dùng số liệu đọc được trong nguồn đã mở. Mỗi nguồn ghi mức đọc: toàn văn (TV), abstract (AB), qua nguồn thứ cấp (TC). Nguồn không mở được ghi "chưa kiểm chứng" (CKC) và không dùng số liệu.
- Mỗi tham số được gắn một mức chứng cứ:

| Mức | Nghĩa |
|---|---|
| A | Có số đo trực tiếp trong nguồn đã đọc, khớp với cách app dùng tham số |
| B | Suy ra hợp lý từ nguồn: đúng hướng tác động, hoặc độ lớn đọc chéo giữa các nghiên cứu |
| C | Lựa chọn thiết kế hoặc ước lượng chuyên gia, chưa có nguồn đo |

- Hệ số theo hồ sơ (tuổi, giới, kinh nghiệm) chỉ được khác 1,0 khi tài liệu cho **độ lớn định lượng**. Chỉ biết hướng tác động thì giữ 1,0.

## 4. Kết luận chính

- Thời gian hồi phục phụ thuộc trước hết vào **mức gần thất bại** và việc **cơ đã quen bài hay chưa**. Số set, tổng số kg và nhãn hồ sơ ảnh hưởng ít hơn.
- Chỉ 7/18 nhóm cơ có số liệu đo (đùi trước, ngực, tay trước, tay sau; đùi sau và mông suy ra). 11 nhóm còn lại giữ giá trị cũ, mức C.
- Ngực giảm từ 60 xuống 48 giờ. Các nhóm khác giữ nguyên.
- Đường cong phần trăm hồi phục chuyển từ đường thẳng sang **hàm mũ bão hoà**, vẫn đạt 100% đúng tại `recovered_at`.
- Tuổi, giới, kinh nghiệm giữ hệ số 1,0. Hồ sơ chỉ dùng ở ngưỡng nhãn hiệu suất (người mới tập hoặc từ 65 tuổi có độ dao động đo lớn hơn).
- Nhãn cá nhân hoá: e1RM hiệu chỉnh RIR so với trung vị vài buổi trước cùng bài; sụt ít hơn 5% là đã hồi phục, sụt từ 10% là chưa hồi phục.
- **Cá nhân hoá (đợt 2, duyệt 11/12/2026)**: mỗi user × nhóm cơ có hệ số `k` nhân vào số giờ hồi phục. Nhãn hiệu suất cho biết model nền dự đoán dài hay ngắn so với thực tế của người đó; `k = exp(tổng bằng chứng / (5 + n))` co về 1,0 khi ít dữ liệu. Hướng kết hợp mức chung với dữ liệu riêng theo Hecksteden 2017 (phân loại hồi phục cá nhân hoá sai ít hơn ngưỡng chung của nhóm). Không tìm được nghiên cứu đo độ chênh thời gian hồi phục giữa từng người, nên mọi hằng số (5 nhãn ảo, 20 nhãn, 180 ngày, tối thiểu 3 nhãn, chặn 0,67–1,5) là mức C. Chi tiết: provenance mục `personalization`, spec [`be-recovery-personalization.md`](../../features/be-recovery-personalization.md).

Công thức và bảng đầy đủ: [01-literature-review.md](01-literature-review.md) mục "Bảng quyết định"; đặc tả cài đặt: [`docs/features/ai-recovery-base-v2.md`](../../features/ai-recovery-base-v2.md).

## 5. Giới hạn

- Mẫu nghiên cứu nhỏ (thường 9–24 người), chủ yếu nam trẻ đã tập, bài squat, bench press, leg press và curl.
- Không có nghiên cứu nào đo riêng thời gian hồi phục của lưng xô, cơ thang, vai, cẳng tay, bụng, lưng dưới, đùi trong, bắp chân.
- Nhiều nguồn chỉ đọc được abstract. Công thức Epley và Brzycki chỉ đọc được qua nguồn thứ cấp.
- Chưa có nghiên cứu nào cho độ lớn chênh lệch thời gian hồi phục giữa từng người; các nghiên cứu chỉ ghi định tính "biến thiên giữa các cá nhân lớn". Giới hạn của hệ số cá nhân `k` vì thế là lựa chọn thiết kế.
- Mọi tham số mức C là lựa chọn thiết kế. Báo cáo đồ án phải trình bày bản nền là **heuristic có căn cứ**, không phải mô hình đã kiểm định.

## 6. Khi sửa tham số

1. Thêm nguồn và lập luận vào `01-literature-review.md` hoặc ghi chú tương ứng.
2. Sửa `shared/constants/recovery-provenance.json` (giá trị, tài liệu, mức chứng cứ).
3. Sửa hằng số trong `ai-services/app/recovery/params.py` hoặc `base_recovery_hours` bằng migration Alembic. Test của ai-services kiểm tra hằng số khớp provenance.
4. Đổi công thức hay hằng số thì PHẢI đổi `MODEL_VERSION`, vì phiên bản nằm trong khoá chính của `training.recovery_predictions`.
