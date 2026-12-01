/** Kiểu xác thực snake_case khớp backend/app/schemas/auth.py và backend/app/models/enums.py. */

export type DevicePlatform = 'ios' | 'android' | 'web';

export type UserStatus = 'pending_verification' | 'active' | 'locked' | 'disabled';

export type UnitSystem = 'metric' | 'imperial';

export type DeviceInfo = {
  device_id?: string | null;
  platform: DevicePlatform;
  device_name?: string | null;
  os_version?: string | null;
  app_version?: string | null;
  push_token?: string | null;
};

export type LoginRequest = {
  email: string;
  password: string;
  device: DeviceInfo;
};

export type AuthUser = {
  id: string;
  email: string;
  display_name: string | null;
  roles: string[];
};

export type TokenPairResponse = {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  device_id: string;
};

export type LoginResponse = TokenPairResponse & {
  user: AuthUser;
};

export type RefreshRequest = {
  refresh_token: string;
};

export type LogoutRequest = {
  refresh_token: string;
};

export type LogoutResponse = {
  is_revoked: boolean;
};

export type MeResponse = {
  id: string;
  email: string;
  status: UserStatus;
  email_verified_at: string | null;
  display_name: string | null;
  full_name: string | null;
  avatar_media_id: string | null;
  locale: string | null;
  timezone: string | null;
  unit_system: UnitSystem | null;
  roles: string[];
  permissions: string[];
};
