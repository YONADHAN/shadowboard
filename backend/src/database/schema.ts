import type { IngestionStatus, OtpPurpose, PolicyStatus, SessionRevocationReason, UserRole } from '../config/constants.js';

export const TABLES = {
  USERS: 'users',
  EMAIL_VERIFICATIONS: 'email_verifications',
  OTP_CHALLENGES: 'otp_challenges',
  REFRESH_SESSIONS: 'refresh_sessions',
  POLICIES: 'policies',
  POLICY_VERSIONS: 'policy_versions',
  SCHEMA_MIGRATIONS: 'schema_migrations',
} as const;

export type SqliteBoolean = 0 | 1;

export interface UserRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  is_email_verified: SqliteBoolean;
  is_active: SqliteBoolean;
  created_at: number;
  updated_at: number;
}

export interface EmailVerificationRow {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: number;
  verified_at: number | null;
  invalidated_at: number | null;
  created_at: number;
}

export interface OtpChallengeRow {
  id: string;
  user_id: string;
  purpose: OtpPurpose;
  otp_hash: string;
  expires_at: number;
  attempts: number;
  consumed_at: number | null;
  invalidated_at: number | null;
  created_at: number;
}

export interface RefreshSessionRow {
  id: string;
  user_id: string;
  token_hash: string;
  family_id: string;
  expires_at: number;
  revoked_at: number | null;
  revoked_reason: SessionRevocationReason | null;
  replaced_by_session_id: string | null;
  created_at: number;
  last_used_at: number | null;
}

export interface PolicyRow {
  id: string;
  title: string;
  description: string | null;
  category: string;
  status: PolicyStatus;
  current_version_id: string | null;
  created_by: string;
  created_at: number;
  updated_at: number;
}

export interface PolicyVersionRow {
  id: string;
  policy_id: string;
  version_number: number;
  original_filename: string | null;
  storage_path: string | null;
  file_hash: string | null;
  ingestion_status: IngestionStatus;
  created_at: number;
}
