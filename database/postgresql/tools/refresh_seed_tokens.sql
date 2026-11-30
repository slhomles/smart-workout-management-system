-- =====================================================================
-- Smart Workout AI — Làm mới mốc thời gian refresh token của persona test
--   psql -v ON_ERROR_STOP=1 -U smart_workout -d smart_workout_db -f tools/refresh_seed_tokens.sql
--
-- seeds/90_test_users.sql đặt issued_at / expires_at / revoked_at của token mẫu theo now() LÚC SEED
-- (vd power-web hết hạn 4 ngày sau). DB dựng mới (CI) không sao, nhưng DB dùng chung trên VM được seed
-- một lần nên sau vài ngày các token "đang hoạt động" hết hạn và test auth trượt (token_expired).
--
-- Script dời CẢ BA mốc của 16 token seed lên cùng một khoảng = now() - thời điểm seed, nên trạng thái
-- tương đối giữ nguyên: token đang hoạt động lại còn hạn như lúc seed, dung-exp vẫn hết hạn, token đã
-- thu hồi vẫn thu hồi. Chỉ chạm các dòng có token_hash của token seed; chạy lại nhiều lần đều an toàn.
-- Thời điểm seed suy ra từ token admin-1 (issued_days = 0.1 trong seeds/90_test_users.sql).
-- =====================================================================
BEGIN;

WITH seed_keys(key) AS (
    VALUES ('demo-1'), ('demo-2'), ('demo-old'), ('power-ios'), ('power-web'), ('power-old'),
           ('dung-1'), ('dung-exp'), ('khoa-1'), ('locked-1'), ('locked-2'), ('disabled-1'),
           ('vy-1'), ('admin-1'), ('editor-1'), ('trainer-1')
),
seed_hashes AS (
    SELECT encode(sha256(convert_to('seed-refresh-' || key, 'UTF8')), 'hex') AS token_hash FROM seed_keys
),
shift AS (
    SELECT now() - (rt.issued_at + interval '0.1 day') AS delta
    FROM auth.refresh_tokens rt
    WHERE rt.token_hash = encode(sha256(convert_to('seed-refresh-admin-1', 'UTF8')), 'hex')
)
UPDATE auth.refresh_tokens rt
SET issued_at  = rt.issued_at + shift.delta,
    expires_at = rt.expires_at + shift.delta,
    revoked_at = rt.revoked_at + shift.delta
FROM shift
WHERE rt.token_hash IN (SELECT token_hash FROM seed_hashes);

SELECT count(*) AS seed_tokens_active
FROM auth.refresh_tokens
WHERE token_hash IN (
    SELECT encode(sha256(convert_to('seed-refresh-' || key, 'UTF8')), 'hex')
    FROM (VALUES ('power-ios'), ('power-web'), ('demo-2'), ('admin-1'), ('editor-1')) AS k(key))
  AND revoked_at IS NULL AND expires_at > now();

COMMIT;
