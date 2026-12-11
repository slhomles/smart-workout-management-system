"""recovery_base_v2: giờ nền ngực, đường cong hồi phục mũ, nhãn hiệu suất buổi sau

Revision ID: 0003_recovery_base_v2
Revises: 0002_audit_logs
Create Date: 2026-12-11

Phía DB của bộ tham số nền phục hồi cơ (spec docs/features/be-recovery-base-v2.md, căn cứ
docs/research/recovery/ và shared/constants/recovery-provenance.json, nhóm duyệt 11/12/2026):
- `base_recovery_hours` của ngực 60 → 48 giờ; comment cột ghi nghĩa mới của giờ nền;
- hàm `training.fn_recovery_pct`: % hồi phục theo hàm mũ bão hoà thay cho đường thẳng;
- `training.v_muscle_recovery_status` dùng hàm trên (giữ nguyên cột và kiểu);
- view mới `training.v_recovery_performance_observations`: nhãn hiệu suất buổi sau để cá nhân hoá.

File baseline trong `views/` giữ nguyên (doc 05 §8.1). Mỗi phần tử là MỘT lệnh SQL vì asyncpg không chạy
nhiều lệnh trong một lần execute.
"""

from alembic import op

revision = "0003_recovery_base_v2"
down_revision = "0002_audit_logs"
branch_labels = None
depends_on = None

CHEST_HOURS_NEW = 48
CHEST_HOURS_OLD = 60

BASE_HOURS_COMMENT_NEW = (
    "Số giờ tới khi hồi phục hoàn toàn sau buổi gần thất bại (RPE 9,5–10), khoảng 4 set, 6–10 rep mỗi set, "
    "người đã quen bài; model phục hồi nhân thêm hệ số theo RPE, số set, set dài, bài mới. Nguồn từng giá trị: "
    "shared/constants/recovery-provenance.json."
)
BASE_HOURS_COMMENT_OLD = "Thời gian phục hồi tham chiếu (giờ) khi chưa đủ dữ liệu cá nhân hoá cho AI."

# k = 3: đường cong đạt khoảng 95% hàm mũ thô tại recovered_at, rồi chuẩn hoá để chạm đúng 100%.
RECOVERY_PCT_FUNCTION = """
CREATE FUNCTION training.fn_recovery_pct(p_trained_at timestamptz, p_recovered_at timestamptz, p_at timestamptz)
RETURNS numeric
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT CASE
        WHEN p_recovered_at IS NULL OR p_at >= p_recovered_at THEN 100
        WHEN p_at <= p_trained_at THEN 0
        ELSE least(100, round(100 * (1 - exp(-3.0 * extract(epoch FROM (p_at - p_trained_at))
                                             / extract(epoch FROM (p_recovered_at - p_trained_at))))
                              / (1 - exp(-3.0))))
    END
$$
"""
RECOVERY_PCT_COMMENT = (
    "COMMENT ON FUNCTION training.fn_recovery_pct(timestamptz, timestamptz, timestamptz) IS "
    "'% hồi phục (0–100, số nguyên) tại thời điểm p_at theo hàm mũ bão hoà: "
    "100 × (1 − e^(−3x)) / (1 − e^(−3)), x = thời gian đã nghỉ / tổng thời gian cần nghỉ. "
    "recovered_at NULL hoặc đã qua thì 100; p_at trước trained_at thì 0. "
    "Căn cứ: shared/constants/recovery-provenance.json mục recovery_curve.'"
)

_STATUS_VIEW_TEMPLATE = """
CREATE OR REPLACE VIEW training.v_muscle_recovery_status AS
WITH latest AS (
    SELECT DISTINCT ON (s.user_id, rp.muscle_group_id)
        s.user_id,
        rp.muscle_group_id,
        rp.session_id,
        coalesce(s.ended_at, s.started_at) AS trained_at,
        rp.fatigue_score,
        rp.recovered_at,
        rp.model_version
    FROM training.recovery_predictions rp
    JOIN training.workout_sessions s ON s.id = rp.session_id AND s.deleted_at IS NULL
    ORDER BY s.user_id, rp.muscle_group_id, coalesce(s.ended_at, s.started_at) DESC, rp.predicted_at DESC
),
calc AS (
    SELECT
        u.id                    AS user_id,
        mg.id                   AS muscle_group_id,
        mg.code                 AS muscle_code,
        mg.name                 AS muscle_name,
        mg.heatmap_region_key,
        l.session_id            AS last_session_id,
        l.trained_at            AS last_trained_at,
        l.fatigue_score,
        l.recovered_at,
        l.model_version,
        {recovery_pct}          AS recovery_pct
    FROM auth.users u
    CROSS JOIN catalog.muscle_groups mg
    LEFT JOIN latest l ON l.user_id = u.id AND l.muscle_group_id = mg.id
    WHERE u.deleted_at IS NULL
      AND mg.heatmap_region_key IS NOT NULL
)
SELECT
    st.*,
    round((greatest(0, extract(epoch FROM (st.recovered_at - now())) / 3600.0))::numeric, 1) AS remaining_hours,
    CASE
        WHEN st.recovery_pct >= 100 THEN 'ready'
        WHEN st.recovery_pct >= 50  THEN 'recovering'
        ELSE 'fatigued'
    END AS recovery_status
FROM calc st
"""
_PCT_EXPONENTIAL = "training.fn_recovery_pct(l.trained_at, l.recovered_at, now())"
# Đúng biểu thức tuyến tính của baseline views/02_training.sql, để downgrade khôi phục y nguyên.
_PCT_LINEAR = """CASE
            WHEN l.recovered_at IS NULL OR now() >= l.recovered_at THEN 100
            ELSE greatest(0, round((100 * extract(epoch FROM (now() - l.trained_at))
                                   / nullif(extract(epoch FROM (l.recovered_at - l.trained_at)), 0))::numeric))
        END"""
STATUS_VIEW_COMMENT_NEW = (
    "COMMENT ON VIEW training.v_muscle_recovery_status IS 'Heatmap phục hồi: với mỗi user × nhóm cơ, lấy dự đoán "
    "mới nhất, tính % hồi phục (đường cong mũ, training.fn_recovery_pct) và số giờ còn lại tại thời điểm truy vấn. "
    "recovery_status: fatigued (đỏ) / recovering (vàng) / ready (xanh). Luôn lọc theo user_id khi truy vấn.'"
)
STATUS_VIEW_COMMENT_OLD = (
    "COMMENT ON VIEW training.v_muscle_recovery_status IS 'Heatmap phục hồi: với mỗi user × nhóm cơ, lấy dự đoán "
    "mới nhất, tính % hồi phục và số giờ còn lại tại thời điểm truy vấn. recovery_status: fatigued (đỏ) / "
    "recovering (vàng) / ready (xanh). Luôn lọc theo user_id khi truy vấn.'"
)

OBSERVATIONS_VIEW = """
CREATE VIEW training.v_recovery_performance_observations AS
WITH eligible_sets AS (
    SELECT
        s.user_id,
        se.exercise_id,
        s.id AS session_id,
        coalesce(s.ended_at, s.started_at) AS trained_at,
        CASE WHEN es.reps = 1 AND es.rpe = 10 THEN es.weight_kg
             ELSE es.weight_kg * (1 + (es.reps + 10 - es.rpe) / 30.0)
        END AS e1rm_kg
    FROM training.exercise_sets es
    JOIN training.session_exercises se ON se.id = es.session_exercise_id
    JOIN training.workout_sessions s ON s.id = se.session_id
    WHERE s.deleted_at IS NULL
      AND s.status = 'completed'
      AND es.completed_at IS NOT NULL
      AND es.set_type IN ('working', 'failure')
      AND es.reps >= 1
      AND es.weight_kg > 0
      AND es.rpe >= 7
      AND es.reps + (10 - es.rpe) <= 10
),
session_best AS (
    SELECT user_id, exercise_id, session_id, trained_at, max(e1rm_kg) AS e1rm_kg
    FROM eligible_sets
    GROUP BY user_id, exercise_id, session_id, trained_at
),
observed AS (
    SELECT
        b.*,
        prev.prev_session_id,
        prev.prev_trained_at,
        ref.ref_e1rm_kg,
        ref.ref_session_count
    FROM session_best b
    JOIN LATERAL (
        SELECT p.session_id AS prev_session_id, p.trained_at AS prev_trained_at
        FROM session_best p
        WHERE p.user_id = b.user_id AND p.exercise_id = b.exercise_id AND p.trained_at < b.trained_at
        ORDER BY p.trained_at DESC
        LIMIT 1
    ) prev ON true
    CROSS JOIN LATERAL (
        SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY r.e1rm_kg) AS ref_e1rm_kg,
               count(*)::integer AS ref_session_count
        FROM (
            SELECT p.e1rm_kg
            FROM session_best p
            WHERE p.user_id = b.user_id AND p.exercise_id = b.exercise_id
              AND p.trained_at < b.trained_at AND p.trained_at >= b.trained_at - interval '28 days'
            ORDER BY p.trained_at DESC
            LIMIT 5
        ) r
    ) ref
),
labelled AS (
    SELECT
        o.*,
        CASE WHEN o.ref_session_count >= 3
             THEN round((100 * (o.e1rm_kg / o.ref_e1rm_kg::numeric - 1))::numeric, 1)
        END AS change_pct,
        CASE WHEN dl.rank = 1 OR age(o.trained_at::date, bp.date_of_birth) >= interval '65 years'
             THEN -8.0 ELSE -5.0
        END::numeric(4,1) AS recovered_threshold_pct
    FROM observed o
    LEFT JOIN body.user_body_profiles bp ON bp.user_id = o.user_id
    LEFT JOIN catalog.difficulty_levels dl ON dl.id = bp.experience_level_id
)
SELECT
    l.user_id,
    l.exercise_id,
    l.session_id,
    l.trained_at,
    l.prev_session_id,
    l.prev_trained_at,
    round((extract(epoch FROM (l.trained_at - l.prev_trained_at)) / 3600.0)::numeric, 1) AS hours_since_prev,
    round(l.e1rm_kg, 1) AS e1rm_kg,
    round(l.ref_e1rm_kg::numeric, 1) AS ref_e1rm_kg,
    l.ref_session_count,
    l.change_pct,
    l.recovered_threshold_pct,
    CASE
        WHEN l.change_pct IS NULL THEN NULL
        WHEN l.change_pct >= l.recovered_threshold_pct THEN 'recovered'
        WHEN l.change_pct <= -10 THEN 'not_recovered'
        ELSE 'uncertain'
    END AS recovery_label,
    pred.predicted_recovery_pct,
    pred.model_version AS prediction_model_version
FROM labelled l
LEFT JOIN LATERAL (
    SELECT training.fn_recovery_pct(lp.trained_at, lp.recovered_at, l.trained_at) AS predicted_recovery_pct,
           lp.model_version
    FROM catalog.exercise_muscles em
    JOIN LATERAL (
        SELECT coalesce(s2.ended_at, s2.started_at) AS trained_at, rp.recovered_at, rp.model_version
        FROM training.recovery_predictions rp
        JOIN training.workout_sessions s2 ON s2.id = rp.session_id AND s2.deleted_at IS NULL
        WHERE s2.user_id = l.user_id
          AND rp.muscle_group_id = em.muscle_group_id
          AND coalesce(s2.ended_at, s2.started_at) < l.trained_at
        ORDER BY coalesce(s2.ended_at, s2.started_at) DESC, rp.predicted_at DESC
        LIMIT 1
    ) lp ON true
    WHERE em.exercise_id = l.exercise_id AND em.role = 'primary'
    ORDER BY 1
    LIMIT 1
) pred ON true
"""
OBSERVATIONS_VIEW_COMMENT = (
    "COMMENT ON VIEW training.v_recovery_performance_observations IS 'Nhãn hiệu suất buổi sau để cá nhân hoá "
    "model phục hồi: mỗi dòng là một buổi (completed) của user × bài tập đã có buổi trước. e1RM hiệu chỉnh RIR "
    "= kg × (1 + (reps + 10 − RPE)/30), chỉ set working/failure, RPE ≥ 7, reps + RIR ≤ 10; so với trung vị tối đa "
    "5 buổi trong 28 ngày trước (cần ≥ 3 buổi). recovery_label: recovered (change_pct ≥ recovered_threshold_pct: "
    "−5%, hoặc −8% cho người mới/từ 65 tuổi), not_recovered (≤ −10%), uncertain. predicted_recovery_pct: % hồi "
    "phục dự đoán thấp nhất trong các nhóm cơ primary tại thời điểm buổi này. Căn cứ: "
    "shared/constants/recovery-provenance.json mục performance_label. Luôn lọc theo user_id khi truy vấn.'"
)

GRANTS = """
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sw_app_rw') THEN
        GRANT SELECT ON training.v_recovery_performance_observations TO sw_app_rw;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sw_readonly') THEN
        GRANT SELECT ON training.v_recovery_performance_observations TO sw_readonly;
    END IF;
END
$$
"""


def _quote(text: str) -> str:
    return "'" + text.replace("'", "''") + "'"


def _set_chest_hours(hours: int, comment: str) -> None:
    op.execute(f"UPDATE catalog.muscle_groups SET base_recovery_hours = {hours} WHERE code = 'chest'")
    op.execute(f"COMMENT ON COLUMN catalog.muscle_groups.base_recovery_hours IS {_quote(comment)}")


def upgrade() -> None:
    _set_chest_hours(CHEST_HOURS_NEW, BASE_HOURS_COMMENT_NEW)
    op.execute(RECOVERY_PCT_FUNCTION)
    op.execute(RECOVERY_PCT_COMMENT)
    op.execute(_STATUS_VIEW_TEMPLATE.format(recovery_pct=_PCT_EXPONENTIAL))
    op.execute(STATUS_VIEW_COMMENT_NEW)
    op.execute(OBSERVATIONS_VIEW)
    op.execute(OBSERVATIONS_VIEW_COMMENT)
    op.execute(GRANTS)


def downgrade() -> None:
    op.execute("DROP VIEW IF EXISTS training.v_recovery_performance_observations")
    op.execute(_STATUS_VIEW_TEMPLATE.format(recovery_pct=_PCT_LINEAR))
    op.execute(STATUS_VIEW_COMMENT_OLD)
    op.execute("DROP FUNCTION IF EXISTS training.fn_recovery_pct(timestamptz, timestamptz, timestamptz)")
    _set_chest_hours(CHEST_HOURS_OLD, BASE_HOURS_COMMENT_OLD)
