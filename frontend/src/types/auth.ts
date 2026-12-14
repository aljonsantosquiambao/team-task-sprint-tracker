export type UserRole = "ADMIN" | "MEMBER";

// User account information
export interface User {
  id: string;
  full_name: string;
  position: string | null;
  office: string | null;
  division: string | null;
  default_approver_name: string | null;
  default_approver_position: string | null;
  email: string;
  role: UserRole;
  is_active: boolean;

  is_email_verified: boolean;
  email_verified_at: string | null;
  is_email_otp_enabled: boolean;
  password_changed_at: string | null;

  created_at: string;
}

// Login and registration
export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  full_name: string;
  email: string;
  password: string;
}

// Authentication token
export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: User;
}

// Successful login without OTP
export interface LoginSuccessResponse extends TokenResponse {
  otp_required: false;
}

// Login requiring OTP verification
export interface LoginOtpRequiredResponse {
  otp_required: true;
  challenge_id: string;
  expires_at: string;
  resend_after_seconds: number;
  message: string;
}

// Discriminated login response
export type LoginResponse =
  | LoginSuccessResponse
  | LoginOtpRequiredResponse;

// Login OTP verification
export interface VerifyLoginOtpRequest {
  challenge_id: string;
  otp: string;
}

// Login OTP resend
export interface ResendLoginOtpRequest {
  challenge_id: string;
  password: string;
}

// Shared OTP challenge response
export interface OtpChallengeResponse {
  challenge_id: string;
  expires_at: string;
  resend_after_seconds: number;
  message: string;
}

// Email verification OTP
export interface RequestEmailOtpRequest {
  current_password: string;
}

export interface VerifyEmailOtpRequest {
  challenge_id: string;
  otp: string;
  current_password: string;
}

// Password recovery using OTP
export interface RequestPasswordOtpRequest {
  email: string;
}

export type PasswordOtpChallengeResponse = OtpChallengeResponse;

export interface ResetPasswordWithOtpRequest {
  challenge_id: string;
  email: string;
  otp: string;
  new_password: string;
}

// Enable or disable email OTP authentication
export interface RequestOtpSettingsChange {
  enabled: boolean;
  current_password: string;
}

export interface ConfirmOtpSettingsChange {
  challenge_id: string;
  enabled: boolean;
  otp: string;
  current_password: string;
}

// Legacy email verification
export interface VerifyEmailRequest {
  token: string;
}

export interface ResendVerificationRequest {
  email: string;
}

// Password recovery using reset link
export interface ForgotPasswordRequest {
  email: string;
}

export interface ResetPasswordRequest {
  token: string;
  new_password: string;
}

// Authenticated password change
export interface ChangePasswordRequest {
  current_password: string;
  new_password: string;
}

// Generic authentication response
export interface AuthMessageResponse {
  success: boolean;
  message: string;
}