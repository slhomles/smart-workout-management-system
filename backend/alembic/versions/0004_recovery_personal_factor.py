"""recovery_personal_factor: hệ số phục hồi cá nhân học từ nhãn hiệu suất buổi sau

Revision ID: 0004_recovery_personal_factor
Revises: 0003_recovery_base_v2
Create Date: 2026-12-11

Phía DB của cá nhân hoá dự đoán phục hồi (spec docs/features/be-recovery-personalization.md, tham số ở
shared/constants/recovery-provenance.json mục `personalization`, nhóm duyệt 11/12/2026):
- cột `training.recovery_predictions.personal_factor`: hệ số đã gửi AI khi dự đoán (NULL = dự đoán cũ, coi như 1,0);
- view `training.v_recovery_muscle_evidence`: mỗi nhãn hiệu suất thành một bằng chứng theo nhóm cơ primary;
- view `training.v_recovery_personal_factors`: hệ số k cho từng user × nhóm cơ, co về 1,0 khi ít dữ liệu.

Mỗi phần tử là MỘT lệnh SQL vì asyncpg không chạy nhiều lệnh trong một lần execute.
"""

from alembic import op

revision = "0004_recovery_personal_factor"
down_revision = "0003_recovery_base_v2"
branch_labels = None
depends_on = None

ADD_COLUMN = "ALTER TABLE training.recovery_predictions ADD COLUMN personal_factor numeric(3,2)"
ADD_CHECK = (
    "ALTER TABLE training.recovery_predictions ADD CONSTRAINT ck_recovery_predictions_personal_factor "
    "CHECK (personal_factor IS NULL OR personal_factor BETWEEN 0.5 AND 2.0)"
)
COLUMN_COMMENT = (
    "COMMENT ON COLUMN training.recovery_predictions.personal_factor IS 'Hệ số phục hồi cá nhân (0,5–2,0) đã gửi "
    "AI khi dự đoán, lấy từ training.v_recovery_personal_factors; AI nhân số giờ hồi phục với hệ số này. NULL: dự "
    "đoán trước khi có cá nhân hoá, coi như 1,0. Dùng để quy dự đoán về model nền khi tính bằng chứng.'"
)

# Hằng số theo provenance `personalization`: chặn 0,67–1,5; nhãn not_recovered nhân 1,2.
EVIDENCE_VIEW = """
CREATE VIEW training.v_recovery_muscle_evidence AS
WITH labelled AS (
    SELECT o.user_id, o.exercise_id, o.session_id, o.trained_at, o.recovery_label, em.muscle_group_id
    FROM training.v_recovery_performance_observations o
    JOIN catalog.exercise_muscles em ON em.exercise_id = o.exercise_id AND em.role = 'primary'
    WHERE o.recovery_label IN ('recovered', 'not_recovered')
),
compared AS (
    SELECT
        l.*,
        p.prediction_session_id,
        p.predicted_trained_at,
        p.predicted_hours / coalesce(p.personal_factor, 1) AS base_hours,
        extract(epoch FROM (l.trained_at - p.predicted_trained_at)) / 3600.0 AS elapsed_hours
    FROM labelled l
    JOIN LATERAL (
        SELECT max(ml.ended_at) AS last_trained_at
        FROM training.v_session_muscle_load ml
        WHERE ml.user_id = l.user_id AND ml.muscle_group_id = l.muscle_group_id AND ml.ended_at < l.trained_at
    ) last ON true
    JOIN LATERAL (
        SELECT rp.session_id AS prediction_session_id,
               coalesce(s.ended_at, s.started_at) AS predicted_trained_at,
               extract(epoch FROM (rp.recovered_at - coalesce(s.ended_at, s.started_at))) / 3600.0 AS predicted_hours,
               rp.personal_factor
        FROM training.recovery_predictions rp
        JOIN training.workout_sessions s ON s.id = rp.session_id AND s.deleted_at IS NULL
        WHERE s.user_id = l.user_id
          AND rp.muscle_group_id = l.muscle_group_id
          AND coalesce(s.ended_at, s.started_at) = last.last_trained_at
        ORDER BY rp.predicted_at DESC
        LIMIT 1
    ) p ON true
    WHERE p.predicted_hours > 0
),
scored AS (
    SELECT
        c.*,
        c.elapsed_hours / c.base_hours AS ratio,
        CASE
            WHEN c.recovery_label = 'recovered' AND c.elapsed_hours < c.base_hours
                THEN ln(least(1.5, greatest(0.67, c.elapsed_hours / c.base_hours)))
            WHEN c.recovery_label = 'not_recovered' AND c.elapsed_hours >= c.base_hours
                THEN ln(least(1.5, greatest(0.67, 1.2 * c.elapsed_hours / c.base_hours)))
            ELSE 0
        END AS evidence_log
    FROM compared c
)
SELECT
    user_id,
    muscle_group_id,
    session_id,
    trained_at,
    min(prediction_session_id::text)::uuid                 AS prediction_session_id,
    min(predicted_trained_at)                              AS predicted_trained_at,
    round(min(base_hours)::numeric, 2)                     AS base_hours,
    round(min(elapsed_hours)::numeric, 2)                  AS elapsed_hours,
    round(avg(ratio)::numeric, 4)                          AS ratio,
    round(avg(evidence_log)::numeric, 4)                   AS evidence_log,
    count(*)::integer                                      AS exercise_count
FROM scored
GROUP BY user_id, muscle_group_id, session_id, trained_at
"""
EVIDENCE_VIEW_COMMENT = (
    "COMMENT ON VIEW training.v_recovery_muscle_evidence IS 'Bằng chứng cá nhân hoá phục hồi: mỗi dòng là một "
    "user × nhóm cơ primary × buổi có nhãn recovered/not_recovered (v_recovery_performance_observations), so với dự "
    "đoán của buổi gần nhất trước đó có tập nhóm cơ (buổi đó không có dự đoán thì bỏ qua). base_hours = giờ dự đoán / "
    "personal_factor đã dùng; ratio = elapsed_hours / base_hours. evidence_log: recovered và ratio < 1 → ln(ratio); "
    "not_recovered và ratio >= 1 → ln(1,2 × ratio); chặn trong [0,67; 1,5]; còn lại 0. Nhiều bài cùng nhóm cơ trong "
    "một buổi thì lấy trung bình. Căn cứ: shared/constants/recovery-provenance.json mục personalization. Luôn lọc theo "
    "user_id khi truy vấn.'"
)

FACTORS_VIEW = """
CREATE VIEW training.v_recovery_personal_factors AS
WITH recent AS (
    SELECT e.user_id, e.muscle_group_id, e.trained_at, e.evidence_log,
           row_number() OVER (PARTITION BY e.user_id, e.muscle_group_id ORDER BY e.trained_at DESC) AS rn
    FROM training.v_recovery_muscle_evidence e
    WHERE e.trained_at >= now() - interval '180 days'
)
SELECT
    user_id,
    muscle_group_id,
    count(*)::integer                       AS evidence_count,
    round(sum(evidence_log), 4)             AS evidence_sum,
    CASE WHEN count(*) >= 3
         THEN round(least(1.5, greatest(0.67, exp(sum(evidence_log) / (5 + count(*))))), 2)
         ELSE 1.00
    END::numeric(3,2)                       AS personal_factor,
    max(trained_at)                         AS last_evidence_at
FROM recent
WHERE rn <= 20
GROUP BY user_id, muscle_group_id
"""
FACTORS_VIEW_COMMENT = (
    "COMMENT ON VIEW training.v_recovery_personal_factors IS 'Hệ số phục hồi cá nhân k của từng user × nhóm cơ: tối "
    "đa 20 bằng chứng gần nhất trong 180 ngày (v_recovery_muscle_evidence), k = exp(tổng evidence_log / (5 + n)) khi "
    "n >= 3, ngược lại 1,00; chặn [0,67; 1,5]. Không có dòng nghĩa là k = 1,00. Backend gửi k cho AI service, AI nhân "
    "số giờ hồi phục với k. Căn cứ: shared/constants/recovery-provenance.json mục personalization. Luôn lọc theo "
    "user_id khi truy vấn.'"
)

GRANTS = """
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sw_app_rw') THEN
        GRANT SELECT ON training.v_recovery_muscle_evidence, training.v_recovery_personal_factors TO sw_app_rw;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sw_readonly') THEN
        GRANT SELECT ON training.v_recovery_muscle_evidence, training.v_recovery_personal_factors TO sw_readonly;
    END IF;
END
$$
"""


def upgrade() -> None:
    op.execute(ADD_COLUMN)
    op.execute(ADD_CHECK)
    op.execute(COLUMN_COMMENT)
    op.execute(EVIDENCE_VIEW)
    op.execute(EVIDENCE_VIEW_COMMENT)
    op.execute(FACTORS_VIEW)
    op.execute(FACTORS_VIEW_COMMENT)
    op.execute(GRANTS)


def downgrade() -> None:
    op.execute("DROP VIEW IF EXISTS training.v_recovery_personal_factors")
    op.execute("DROP VIEW IF EXISTS training.v_recovery_muscle_evidence")
    op.execute("ALTER TABLE training.recovery_predictions DROP COLUMN IF EXISTS personal_factor")
