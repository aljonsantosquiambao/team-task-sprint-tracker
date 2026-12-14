
"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import axios from "axios";

import { authService } from "@/services/authService";
import { SESSION_INVALIDATED_EVENT } from "@/lib/api";

import type {
  LoginOtpRequiredResponse,
  LoginRequest,
  LoginResponse,
  RegisterRequest,
  TokenResponse,
  User,
} from "@/types/auth";

const ACCESS_TOKEN_KEY = "access_token";

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;

  pendingLoginOtp: LoginOtpRequiredResponse | null;
  isOtpRequired: boolean;

  login: (
    credentials: LoginRequest
  ) => Promise<LoginResponse>;

  verifyLoginOtp: (otp: string) => Promise<void>;

  resendLoginOtp: (
    password: string
  ) => Promise<LoginOtpRequiredResponse>;

  cancelLoginOtp: () => void;

  register: (
    userData: RegisterRequest
  ) => Promise<LoginResponse>;

  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(
  undefined
);

export function AuthProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [user, setUser] = useState<User | null>(null);

  const [isLoading, setIsLoading] = useState(true);

  const [pendingLoginOtp, setPendingLoginOtp] =
    useState<LoginOtpRequiredResponse | null>(null);

  // Prevent outdated authentication requests
  // from restoring cancelled sessions.
  const authOperationRef = useRef(0);

  // Prevent duplicate session-expiration redirects.
  const redirectingRef = useRef(false);

  // Clear React authentication state without
  // modifying a token belonging to another session.
  const clearAuthState = useCallback(() => {
    authOperationRef.current += 1;

    setUser(null);
    setPendingLoginOtp(null);
    setIsLoading(false);
  }, []);

  // Clear the current authentication session.
  const logout = useCallback(() => {
    authService.logout();
    clearAuthState();
  }, [clearAuthState]);

  // Cancel pending login OTP authentication.
  const cancelLoginOtp = useCallback(() => {
    logout();
  }, [logout]);

  // Redirect after an authenticated session
  // has been rejected by the backend.
  const redirectToExpiredSession = useCallback(() => {
    if (
      typeof window === "undefined" ||
      redirectingRef.current
    ) {
      return;
    }

    redirectingRef.current = true;

    window.location.replace(
      "/?sessionExpired=true"
    );
  }, []);

  // Complete authentication after receiving a JWT.
  const completeAuthentication = useCallback(
    async (
      tokenResponse: TokenResponse,
      operationId: number
    ) => {
      if (authOperationRef.current !== operationId) {
        throw new Error("Authentication was cancelled.");
      }

      if (!tokenResponse.access_token) {
        throw new Error("Authentication token is missing.");
      }

      const token = tokenResponse.access_token;

      localStorage.setItem(
        ACCESS_TOKEN_KEY,
        token
      );

      try {
        const currentUser =
          await authService.getCurrentUser();

        if (
          authOperationRef.current !== operationId ||
          localStorage.getItem(ACCESS_TOKEN_KEY) !== token
        ) {
          throw new Error("Authentication was cancelled.");
        }

        redirectingRef.current = false;

        setUser(currentUser);
        setPendingLoginOtp(null);
        setIsLoading(false);
      } catch (error) {
        if (
          authOperationRef.current === operationId &&
          localStorage.getItem(ACCESS_TOKEN_KEY) === token
        ) {
          logout();
        }

        throw error;
      }
    },
    [logout]
  );

  // Refresh authenticated user information.
  const refreshUser = useCallback(async () => {
    const token = localStorage.getItem(
      ACCESS_TOKEN_KEY
    );

    const operationId = authOperationRef.current;

    if (!token) {
      clearAuthState();
      return;
    }

    const currentUser =
      await authService.getCurrentUser();

    if (
      authOperationRef.current === operationId &&
      localStorage.getItem(ACCESS_TOKEN_KEY) === token
    ) {
      setUser(currentUser);
    }
  }, [clearAuthState]);

  // Authenticate using email and password.
  const login = async (
    credentials: LoginRequest
  ): Promise<LoginResponse> => {
    const operationId = ++authOperationRef.current;

    redirectingRef.current = false;

    authService.logout();

    setUser(null);
    setPendingLoginOtp(null);
    setIsLoading(false);

    const response =
      await authService.login(credentials);

    if (authOperationRef.current !== operationId) {
      throw new Error("Authentication was cancelled.");
    }

    if (response.otp_required === true) {
      setPendingLoginOtp(response);

      return response;
    }

    await completeAuthentication(
      response,
      operationId
    );

    return response;
  };

  // Verify the pending login OTP.
  const verifyLoginOtp = async (
    otp: string
  ): Promise<void> => {
    if (!pendingLoginOtp) {
      throw new Error(
        "No pending OTP authentication request."
      );
    }

    if (
      Date.now() >=
      new Date(pendingLoginOtp.expires_at).getTime()
    ) {
      throw new Error(
        "Verification code has expired. Please sign in again."
      );
    }

    const operationId = ++authOperationRef.current;

    const tokenResponse =
      await authService.verifyLoginOtp({
        challenge_id: pendingLoginOtp.challenge_id,
        otp,
      });

    if (authOperationRef.current !== operationId) {
      throw new Error("Authentication was cancelled.");
    }

    await completeAuthentication(
      tokenResponse,
      operationId
    );
  };

  // Request a replacement login OTP.
  const resendLoginOtp = async (
    password: string
  ): Promise<LoginOtpRequiredResponse> => {
    if (!pendingLoginOtp) {
      throw new Error(
        "No pending OTP authentication request."
      );
    }

    if (
      Date.now() >=
      new Date(pendingLoginOtp.expires_at).getTime()
    ) {
      throw new Error(
        "Verification code has expired. Please sign in again."
      );
    }

    const operationId = ++authOperationRef.current;

    const response =
      await authService.resendLoginOtp({
        challenge_id: pendingLoginOtp.challenge_id,
        password,
      });

    if (authOperationRef.current !== operationId) {
      throw new Error("Authentication was cancelled.");
    }

    setPendingLoginOtp(response);

    return response;
  };

  // Register a new account and initiate login.
  const register = async (
    userData: RegisterRequest
  ): Promise<LoginResponse> => {
    const operationId = ++authOperationRef.current;

    await authService.register(userData);

    if (authOperationRef.current !== operationId) {
      throw new Error("Registration was cancelled.");
    }

    return login({
      email: userData.email,
      password: userData.password,
    });
  };

  // Synchronize same-tab and cross-tab sessions.
  useEffect(() => {
    let cancelled = false;

    const loadUser = async (
      token: string,
      operationId: number
    ) => {
      try {
        const currentUser =
          await authService.getCurrentUser();

        if (
          !cancelled &&
          authOperationRef.current === operationId &&
          localStorage.getItem(ACCESS_TOKEN_KEY) === token
        ) {
          setUser(currentUser);
          setPendingLoginOtp(null);
        }
      } catch (error) {
        if (
          cancelled ||
          authOperationRef.current !== operationId ||
          localStorage.getItem(ACCESS_TOKEN_KEY) !== token
        ) {
          return;
        }

        if (
          axios.isAxiosError(error) &&
          error.response?.status === 401
        ) {
          logout();
          redirectToExpiredSession();
        }

        // Preserve the stored token during temporary
        // network failures and server errors.
        // Do not authenticate the user without
        // successfully validating the session.
      } finally {
        if (
          !cancelled &&
          authOperationRef.current === operationId
        ) {
          setIsLoading(false);
        }
      }
    };

    // Same-tab invalidation from Axios.
    const handleSessionInvalidated = () => {
      // A newer token must not be removed by
      // an invalidation event from an older session.
      if (localStorage.getItem(ACCESS_TOKEN_KEY)) {
        return;
      }

      clearAuthState();
      redirectToExpiredSession();
    };

    // Synchronize authentication changes made
    // by another tab on the same origin.
    const handleStorageChange = (
      event: StorageEvent
    ) => {
      if (
        event.storageArea !== window.localStorage ||
        (
          event.key !== ACCESS_TOKEN_KEY &&
          event.key !== null
        )
      ) {
        return;
      }

      const currentToken = localStorage.getItem(
        ACCESS_TOKEN_KEY
      );

      // Ignore delayed storage events.
      if (
        event.key === ACCESS_TOKEN_KEY &&
        event.newValue !== currentToken
      ) {
        return;
      }

      if (!currentToken) {
        clearAuthState();

        // Reload protected pages to remove
        // cached account-specific interface state.
        if (window.location.pathname !== "/") {
          window.location.replace("/");
        }

        return;
      }

      // Another tab has established a new session.
      // Reload to avoid retaining the previous
      // account's cached data or page state.
      authOperationRef.current += 1;

      setUser(null);
      setPendingLoginOtp(null);
      setIsLoading(true);

      window.location.reload();
    };

    window.addEventListener(
      SESSION_INVALIDATED_EVENT,
      handleSessionInvalidated
    );

    window.addEventListener(
      "storage",
      handleStorageChange
    );


    // Restore an existing session on application load.
    const operationId = authOperationRef.current;

    queueMicrotask(() => {
      if (
        cancelled ||
        authOperationRef.current !== operationId
      ) {
        return;
      }

      const token = localStorage.getItem(
        ACCESS_TOKEN_KEY
      );

      if (token) {
        void loadUser(token, operationId);
      } else {
        setIsLoading(false);
      }
    });

    // Remove listeners when the provider unmounts.
    return () => {
      cancelled = true;

      window.removeEventListener(
        SESSION_INVALIDATED_EVENT,
        handleSessionInvalidated
      );

      window.removeEventListener(
        "storage",
        handleStorageChange
      );
    };
  }, [
    clearAuthState,
    logout,
    redirectToExpiredSession,
  ]);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: !!user,

        pendingLoginOtp,
        isOtpRequired: pendingLoginOtp !== null,

        login,
        verifyLoginOtp,
        resendLoginOtp,
        cancelLoginOtp,

        register,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error(
      "useAuth must be used within an AuthProvider"
    );
  }

  return context;
}