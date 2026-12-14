import api from "@/lib/api";
import type {
  AuthMessageResponse,
  ChangePasswordRequest,
  ConfirmOtpSettingsChange,
  ForgotPasswordRequest,
  LoginOtpRequiredResponse,
  LoginRequest,
  LoginResponse,
  OtpChallengeResponse,
  PasswordOtpChallengeResponse,
  RegisterRequest,
  RequestEmailOtpRequest,
  RequestOtpSettingsChange,
  RequestPasswordOtpRequest,
  ResendLoginOtpRequest,
  ResendVerificationRequest,
  ResetPasswordRequest,
  ResetPasswordWithOtpRequest,
  TokenResponse,
  User,
  VerifyEmailOtpRequest,
  VerifyEmailRequest,
  VerifyLoginOtpRequest,
} from "@/types/auth";

export const authService = {
  // Login with email and password
  async login(
    credentials: LoginRequest
  ): Promise<LoginResponse> {
    const response = await api.post<LoginResponse>(
      "/auth/login",
      credentials
    );

    return response.data;
  },

  // Verify login OTP
  async verifyLoginOtp(
    payload: VerifyLoginOtpRequest
  ): Promise<TokenResponse> {
    const response = await api.post<TokenResponse>(
      "/auth/login/verify-otp",
      payload
    );

    return response.data;
  },

  // Resend login OTP
  async resendLoginOtp(
    payload: ResendLoginOtpRequest
  ): Promise<LoginOtpRequiredResponse> {
    const response = await api.post<LoginOtpRequiredResponse>(
      "/auth/login/resend-otp",
      payload
    );

    return response.data;
  },

  // Register a new user
  async register(
    userData: RegisterRequest
  ): Promise<User> {
    const response = await api.post<User>(
      "/auth/register",
      userData
    );

    return response.data;
  },

  // Retrieve authenticated user
  async getCurrentUser(): Promise<User> {
    const response = await api.get<User>("/auth/me");

    return response.data;
  },

  // Request email verification OTP
  async requestEmailOtp(
    payload: RequestEmailOtpRequest
  ): Promise<OtpChallengeResponse> {
    const response = await api.post<OtpChallengeResponse>(
      "/auth/email/request-otp",
      payload
    );

    return response.data;
  },

  // Confirm email verification OTP
  async verifyEmailOtp(
    payload: VerifyEmailOtpRequest
  ): Promise<AuthMessageResponse> {
    const response = await api.post<AuthMessageResponse>(
      "/auth/email/verify-otp",
      payload
    );

    return response.data;
  },

  // Legacy email verification
  // Retained temporarily for existing frontend components
  async verifyEmail(
    payload: VerifyEmailRequest
  ): Promise<AuthMessageResponse> {
    const response = await api.post<AuthMessageResponse>(
      "/auth/verify-email",
      payload
    );

    return response.data;
  },

  // Legacy resend verification
  // Retained temporarily for existing frontend components
  async resendVerification(
    payload: ResendVerificationRequest
  ): Promise<AuthMessageResponse> {
    const response = await api.post<AuthMessageResponse>(
      "/auth/resend-verification",
      payload
    );

    return response.data;
  },

  // Request password recovery OTP
  async requestPasswordOtp(
    payload: RequestPasswordOtpRequest
  ): Promise<PasswordOtpChallengeResponse> {
    const response = await api.post<PasswordOtpChallengeResponse>(
      "/auth/password/request-otp",
      payload
    );

    return response.data;
  },

  // Reset password using OTP
  async resetPasswordWithOtp(
    payload: ResetPasswordWithOtpRequest
  ): Promise<AuthMessageResponse> {
    const response = await api.post<AuthMessageResponse>(
      "/auth/password/reset-with-otp",
      payload
    );

    return response.data;
  },

  // Request password reset link
  async forgotPassword(
    payload: ForgotPasswordRequest
  ): Promise<AuthMessageResponse> {
    const response = await api.post<AuthMessageResponse>(
      "/auth/forgot-password",
      payload
    );

    return response.data;
  },

  // Reset password using email link
  async resetPassword(
    payload: ResetPasswordRequest
  ): Promise<AuthMessageResponse> {
    const response = await api.post<AuthMessageResponse>(
      "/auth/reset-password",
      payload
    );

    return response.data;
  },

  // Change password for authenticated user
  async changePassword(
    payload: ChangePasswordRequest
  ): Promise<AuthMessageResponse> {
    const response = await api.post<AuthMessageResponse>(
      "/auth/change-password",
      payload
    );

    return response.data;
  },

  // Request enable or disable OTP authentication
  async requestOtpSettingsChange(
    payload: RequestOtpSettingsChange
  ): Promise<OtpChallengeResponse> {
    const response = await api.post<OtpChallengeResponse>(
      "/auth/otp/settings/request",
      payload
    );

    return response.data;
  },

  // Confirm enable or disable OTP authentication
  async confirmOtpSettingsChange(
    payload: ConfirmOtpSettingsChange
  ): Promise<AuthMessageResponse> {
    const response = await api.post<AuthMessageResponse>(
      "/auth/otp/settings/confirm",
      payload
    );

    return response.data;
  },

  // Remove local authentication token
  logout(): void {
    if (typeof window !== "undefined") {
      localStorage.removeItem("access_token");
    }
  },
};