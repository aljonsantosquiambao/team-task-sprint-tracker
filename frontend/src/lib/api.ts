
import axios from "axios";

export const SESSION_INVALIDATED_EVENT =
  "taskflow:session-invalidated";

const ACCESS_TOKEN_KEY = "access_token";

const PUBLIC_AUTH_ENDPOINTS = new Set([
  "/auth/login",
  "/auth/login/verify-otp",
  "/auth/login/resend-otp",
  "/auth/register",
  "/auth/forgot-password",
  "/auth/reset-password",
  "/auth/password/request-otp",
  "/auth/password/reset-with-otp",
  "/auth/verify-email",
  "/auth/resend-verification",
]);

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL,
  headers: {
    "Content-Type": "application/json",
  },
  timeout: 15000,
});

/**
 * Identify public authentication endpoints.
 *
 * Failed login credentials and incorrect login OTPs
 * must not trigger automatic session invalidation.
 */
function isPublicAuthEndpoint(url?: string): boolean {
  if (!url) {
    return false;
  }

  const path = url
    .split(/[?#]/)[0]
    .replace(/\/+$/, "");

  return Array.from(PUBLIC_AUTH_ENDPOINTS).some(
    (endpoint) =>
      path === endpoint || path.endsWith(endpoint)
  );
}

/**
 * Automatically attach the JWT access token.
 *
 * Public authentication requests do not require
 * an existing access token.
 */
api.interceptors.request.use(
  (config) => {
    if (typeof window === "undefined") {
      return config;
    }

    if (isPublicAuthEndpoint(config.url)) {
      config.headers.delete("Authorization");
      return config;
    }

    const token = localStorage.getItem(
      ACCESS_TOKEN_KEY
    );

    if (token) {
      config.headers.set(
        "Authorization",
        `Bearer ${token}`
      );
    }

    return config;
  },
  (error) => Promise.reject(error)
);

/**
 * Handle invalid or expired authenticated sessions.
 */
api.interceptors.response.use(
  (response) => response,

  (error: unknown) => {
    if (
      typeof window === "undefined" ||
      !axios.isAxiosError(error) ||
      error.response?.status !== 401
    ) {
      return Promise.reject(error);
    }

    const requestConfig = error.config;

    if (
      !requestConfig ||
      isPublicAuthEndpoint(requestConfig.url)
    ) {
      return Promise.reject(error);
    }

    const authorization =
      requestConfig.headers.get("Authorization");

    if (
      typeof authorization !== "string" ||
      !authorization.startsWith("Bearer ")
    ) {
      return Promise.reject(error);
    }

    const requestToken = authorization.slice(7);

    const currentToken = localStorage.getItem(
      ACCESS_TOKEN_KEY
    );

    /**
     * Ignore delayed responses belonging to an
     * older authentication session.
     *
     * Also prevents duplicate invalidation when
     * multiple requests return HTTP 401.
     */
    if (
      !currentToken ||
      requestToken !== currentToken
    ) {
      return Promise.reject(error);
    }

    // Remove only the rejected authentication token.
    localStorage.removeItem(ACCESS_TOKEN_KEY);

    /**
     * Notify AuthContext without introducing a
     * circular dependency between Axios and React.
     */
    window.dispatchEvent(
      new Event(SESSION_INVALIDATED_EVENT)
    );

    return Promise.reject(error);
  }
);

export default api;