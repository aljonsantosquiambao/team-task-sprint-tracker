export type UserRole = "ADMIN" | "MEMBER";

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
  created_at: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  full_name: string;
  email: string;
  password: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
}
