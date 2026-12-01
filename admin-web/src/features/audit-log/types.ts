/** Kiểu dữ liệu cho feature nhật ký thao tác quản trị, khớp AuditLogOut ở backend. */

export type AuditActor = {
  id: string;
  email: string;
  display_name: string | null;
};

export type AuditUserOption = {
  id: string;
  email: string;
  display_name: string | null;
};

export type AuditLog = {
  id: number;
  actor: AuditActor | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  changes: Record<string, unknown>;
  ip_address: string | null;
  request_id: string | null;
  created_at: string;
};

export type AuditLogFilters = {
  actor_user_id?: string;
  action?: string;
  resource_type?: string;
  from?: string;
  to?: string;
};

export type AuditLogListParams = {
  limit: number;
  cursor?: string;
  actor_user_id?: string;
  action?: string;
  resource_type?: string;
  from?: string;
  to?: string;
};

export type ParsedAuditFilters = {
  filters: AuditLogFilters;
  isDateRangeValid: boolean;
};

export type AuditChangeRow = {
  field: string;
  before: unknown;
  after: unknown;
};
