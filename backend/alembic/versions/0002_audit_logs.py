"""audit_logs: nhật ký thao tác quản trị và quyền audit_log:read

Revision ID: 0002_audit_logs
Revises: 0001_baseline
Create Date: 2026-11-30

Thay đổi đầu tiên sau baseline (doc 05 §8.1), phục vụ website quản trị (doc 04 §4.10, nhóm chốt 30/11/2026):
- bảng `auth.audit_logs` (append-only) ghi ai làm gì trên tài nguyên nào;
- quyền `audit_log:read`, gán cho role `admin` (đúng quy ước admin có mọi quyền trong seeds/01_rbac.sql).

Chạy được cả trên DB dựng mới bằng `init.sh` (chưa có `alembic_version`: upgrade chạy 0001 rỗng rồi 0002)
lẫn DB dùng chung đã `alembic stamp 0001_baseline`. Mỗi phần tử của danh sách là MỘT lệnh SQL, vì asyncpg
không chạy nhiều lệnh trong một lần execute.
"""

from alembic import op

revision = "0002_audit_logs"
down_revision = "0001_baseline"
branch_labels = None
depends_on = None

TABLE_DDL = r"""
CREATE TABLE auth.audit_logs (
    id              bigint          GENERATED ALWAYS AS IDENTITY,
    actor_user_id   uuid,
    action          varchar(64)     NOT NULL,
    resource_type   varchar(40)     NOT NULL,
    resource_id     varchar(64),
    changes         jsonb           NOT NULL DEFAULT '{}'::jsonb,
    ip_address      inet,
    request_id      varchar(64),
    created_at      timestamptz     NOT NULL DEFAULT now(),
    CONSTRAINT pk_audit_logs PRIMARY KEY (id),
    CONSTRAINT fk_audit_logs_actor_user FOREIGN KEY (actor_user_id)
        REFERENCES auth.users (id) ON DELETE SET NULL,
    CONSTRAINT ck_audit_logs_action CHECK (action ~ '^[a-z][a-z_]*(\.[a-z][a-z_]*)+$'),
    CONSTRAINT ck_audit_logs_resource_type CHECK (resource_type ~ '^[a-z][a-z_]*$'),
    CONSTRAINT ck_audit_logs_changes CHECK (jsonb_typeof(changes) = 'object')
)
"""

INDEXES = [
    "CREATE INDEX ix_audit_logs_actor_user_time ON auth.audit_logs (actor_user_id, created_at DESC)",
    "CREATE INDEX ix_audit_logs_resource_time ON auth.audit_logs (resource_type, resource_id, created_at DESC)",
    "CREATE INDEX ix_audit_logs_action_time ON auth.audit_logs (action, created_at DESC)",
    "CREATE INDEX brin_audit_logs_created_at ON auth.audit_logs USING brin (created_at)",
]

TABLE_COMMENT = (
    "Nhật ký thao tác quản trị (khoá/mở khoá user, gán role, sửa danh mục, retry job...). Append-only; "
    "người làm bị xoá thì giữ log (SET NULL). Không chứa mật khẩu hay token."
)
COLUMN_COMMENTS = {
    "id": "Khoá chính.",
    "actor_user_id": "Người thực hiện (FK → auth.users); NULL nếu tài khoản đã bị xoá cứng.",
    "action": "Mã hành động dạng <tài nguyên>.<hành động>, chữ thường (vd: user.lock, user.roles_update, "
              "exercise.publish).",
    "resource_type": "Loại tài nguyên bị tác động, chữ thường snake_case (vd: user, exercise, equipment, video_job).",
    "resource_id": "ID tài nguyên dạng chuỗi (UUID hoặc số); NULL nếu hành động không gắn một tài nguyên.",
    "changes": 'Thay đổi dạng object JSON, thường là {"before": {...}, "after": {...}}; chỉ các field nghiệp vụ, '
               "không có bí mật.",
    "ip_address": "IP client của người thực hiện.",
    "request_id": "X-Request-ID của request, để đối chiếu với log ứng dụng.",
    "created_at": "Thời điểm ghi nhật ký.",
}

GRANTS = r"""
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sw_app_rw') THEN
        GRANT SELECT, INSERT ON auth.audit_logs TO sw_app_rw;
        GRANT USAGE, SELECT ON SEQUENCE auth.audit_logs_id_seq TO sw_app_rw;
    END IF;
END
$$
"""

PERMISSION = """
INSERT INTO auth.permissions (resource, action, description)
VALUES ('audit_log', 'read', 'Xem nhật ký thao tác quản trị')
ON CONFLICT DO NOTHING
"""

ADMIN_GRANT = """
INSERT INTO auth.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM auth.roles r
JOIN auth.permissions p ON p.resource = 'audit_log' AND p.action = 'read'
WHERE r.code = 'admin'
ON CONFLICT DO NOTHING
"""


def _quote(text: str) -> str:
    return "'" + text.replace("'", "''") + "'"


def upgrade() -> None:
    op.execute(TABLE_DDL)
    for statement in INDEXES:
        op.execute(statement)
    op.execute(f"COMMENT ON TABLE auth.audit_logs IS {_quote(TABLE_COMMENT)}")
    for column, comment in COLUMN_COMMENTS.items():
        op.execute(f"COMMENT ON COLUMN auth.audit_logs.{column} IS {_quote(comment)}")
    op.execute(GRANTS)
    op.execute(PERMISSION)
    op.execute(ADMIN_GRANT)


def downgrade() -> None:
    op.execute(
        "DELETE FROM auth.role_permissions WHERE permission_id IN "
        "(SELECT id FROM auth.permissions WHERE resource = 'audit_log' AND action = 'read')"
    )
    op.execute("DELETE FROM auth.permissions WHERE resource = 'audit_log' AND action = 'read'")
    op.execute("DROP TABLE IF EXISTS auth.audit_logs")
