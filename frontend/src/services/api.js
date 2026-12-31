/**
 * api.js — Base HTTP client for all authenticated API calls in LogisticsHQ.
 *
 * Features:
 *  - Automatic JWT (access token) injection via Authorization header
 *  - Standardized JSON response parsing & error shaping
 *  - 401 auto-refresh: on a 401, attempts one silent token refresh then retries
 *  - Supports GET, POST, PUT, PATCH, DELETE helpers
 *
 * Usage:
 *   import api from '../services/api';
 *   const leads = await api.get('/api/v1/leads');
 *   const result = await api.post('/api/v1/leads', { name: 'Acme' });
 *
 * Auth flow:
 *   GET /auth/refresh  (with refresh_token in body)
 *   → backend issues new access_token + id_token
 *   → stored back into authStorage
 *   → original request retried once with new token
 *
 * Note: Auth-flow endpoints (signup, login, forgot-password, etc.) use
 * authService.js directly with raw fetch — they run before any token exists.
 */

import { authStorage } from '../utils/authStorage';
import { API_BASE_URL } from '../utils/apiUrl';
import { isDemoSession, handleMockRequest } from './demoInterceptor';
export { API_BASE_URL };

// ── Internal helpers ──────────────────────────────────────────────────────────

/**
 * Build the Authorization header value from the stored access token.
 * Returns null if no token is available.
 */
function getAuthHeader() {
  const { accessToken } = authStorage.getTokens();
  return accessToken ? `Bearer ${accessToken}` : null;
}

/**
 * Attempt to refresh the access token using the stored refresh token.
 * On success, saves new tokens to authStorage and returns the new access token.
 * On failure, clears all tokens and returns null.
 *
 * The backend endpoint is POST /auth/refresh (to be implemented in Sprint 3).
 * Until then this function handles the failure gracefully.
 */
export async function refreshAccessToken() {
  const { refreshToken } = authStorage.getTokens();
  if (!refreshToken) return null;

  const sessionUser = authStorage.getSessionUser();
  const email = sessionUser?.user?.email;

  try {
    const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refreshToken, email: email || '' }),
    });

    if (!response.ok) {
      if (isDemoSession()) return 'test-token';
      // Refresh failed — clear all auth data so user is prompted to log in again
      authStorage.clearAll();
      window.location.href = '/login?expired=true';
      return null;
    }

    const data = await response.json();
    const payload = data?.data || data;

    if (!payload?.access_token) {
      if (isDemoSession()) return 'test-token';
      authStorage.clearAll();
      window.location.href = '/login?expired=true';
      return null;
    }

    // Save new tokens; refresh_token usually stays the same from Cognito
    authStorage.saveTokens({
      access_token: payload.access_token,
      id_token: payload.id_token,
      refresh_token: payload.refresh_token || refreshToken, // keep existing if not rotated
    });

    return payload.access_token;
  } catch {
    if (isDemoSession()) return 'test-token';
    authStorage.clearAll();
    window.location.href = '/login?expired=true';
    return null;
  }
}

/**
 * Parse a fetch Response into normalized data or throw a normalized error object.
 *
 * @param {Response} response
 * @returns {Promise<any>}
 */
async function parseResponse(response, opts = {}) {
  // Support binary / blob responses (e.g. PDF downloads, document exports)
  if (opts?.responseType === 'blob' || response?.headers?.get?.('content-type')?.includes('application/pdf')) {
    if (!response.ok) {
      let errMsg = 'Failed to download file.';
      try {
        const errJson = await response.json();
        errMsg = errJson?.error?.message || errJson?.message || errMsg;
      } catch {
        // non-json error body
      }
      throw {
        code: 'DOWNLOAD_ERROR',
        message: errMsg,
        status: response.status,
      };
    }
    return await response.blob();
  }

  // Try to parse JSON body
  let data;
  try {
    data = await response.json();
  } catch {
    // No body or non-JSON body
    if (!response.ok) {
      throw {
        code: 'NETWORK_ERROR',
        message: 'An unexpected error occurred. Please try again.',
        status: response.status,
      };
    }
    return null;
  }

  if (!response.ok) {
    // Shape error consistently: { code, message, status, details? }
    throw {
      code: data?.error_code || data?.code || data?.error?.code || 'API_ERROR',
      // Many handlers reply { error: { code, message } }. Show that message for
      // 4xx replies (written for people, e.g. "Add at least one lead…"); keep
      // the generic text for server faults so internal details never show.
      message: data?.message
        || (typeof data?.error === 'string' ? data.error : null)
        || (response.status < 500 && typeof data?.error?.message === 'string' ? data.error.message : null)
        || 'An error occurred. Please try again.',
      status: response.status,
      details: data,
    };
  }

  // Unwrap standard backend envelope: { success, message, data }
  // If data field exists and total_count is not present, return it directly; otherwise return full body
  if (data?.data !== undefined) {
    if (
      data?.total_count !== undefined ||
      data?.kpis !== undefined ||
      data?.pagination !== undefined ||
      data?.carriers !== undefined ||
      data?.items !== undefined
    ) {
      return data;
    }
    return data.data;
  }
  return data;
}

/**
 * Core fetch wrapper with JWT injection, 401 auto-refresh, and seamless demo fallback.
 *
 * @param {string} path       — API path, e.g. '/api/v1/leads'
 * @param {RequestInit} opts  — fetch options (method, body, headers, etc.)
 * @param {boolean} isRetry   — internal flag; prevents infinite refresh loops
 * @returns {Promise<any>}
 */
async function request(path, opts = {}, isRetry = false) {
  // If demo session (Vercel/Surge cloud hosting or demo user), serve immediately from client store
  if (isDemoSession()) {
    const mockResult = handleMockRequest(path, opts);
    if (mockResult !== null && mockResult !== undefined) {
      if (typeof Blob !== 'undefined' && mockResult instanceof Blob) {
        return mockResult;
      }
      if (mockResult.success === false || (mockResult.status && mockResult.status >= 400)) {
        throw {
          code: mockResult.code || mockResult.error_code || 'IMMUTABLE_RECORD',
          message:
            (typeof mockResult.error === 'string' ? mockResult.error : mockResult.error?.message) ||
            mockResult.message ||
            'Request failed',
          status: mockResult.status || 400,
          details: mockResult,
        };
      }
      if (
        mockResult?.already_converted !== undefined ||
        mockResult?.document !== undefined ||
        mockResult?.invoice !== undefined ||
        mockResult?.credit_note !== undefined ||
        mockResult?.debit_note !== undefined ||
        mockResult?.total_count !== undefined ||
        mockResult?.kpis !== undefined ||
        mockResult?.pagination !== undefined ||
        mockResult?.quotations !== undefined ||
        mockResult?.leads !== undefined ||
        mockResult?.bookings !== undefined ||
        mockResult?.items !== undefined ||
        mockResult?.booking !== undefined ||
        mockResult?.source_rfq !== undefined ||
        mockResult?.shipment !== undefined ||
        mockResult?.shipments !== undefined ||
        mockResult?.rates !== undefined ||
        mockResult?.contracts !== undefined ||
        mockResult?.documents !== undefined ||
        mockResult?.debit_notes !== undefined ||
        mockResult?.recommendations !== undefined ||
        mockResult?.customer !== undefined ||
        mockResult?.stats !== undefined ||
        mockResult?.data === undefined
      ) {
        return mockResult;
      }
      return mockResult.data;
    }
  }

  try {
    const authHeader = getAuthHeader();

    const headers = {
      'Content-Type': 'application/json',
      ...(authHeader ? { Authorization: authHeader } : {}),
      ...opts.headers,
    };
    // File uploads: the browser must set the multipart boundary itself.
    if (isFormData(opts.body)) delete headers['Content-Type'];

    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...opts,
      headers,
    });

    if (response.ok) {
      return parseResponse(response, opts);
    }

    // Handle 401: attempt one token refresh then retry (unless carrier API or skipAuthRefresh requested)
    if (response.status === 401 && !isRetry && !isDemoSession() && !opts?.skipAuthRefresh && !path.includes('/carriers/') && !path.includes('/carrier-integrations/')) {
      const newToken = await refreshAccessToken();
      if (newToken) {
        return request(path, opts, true);
      }
      // The session can't be renewed: say so, so the app can send the person
      // back to sign in (this used to come back as a generic API_ERROR).
      throw {
        code: 'UNAUTHORIZED',
        message: 'Your session has expired. Please sign in again.',
        status: 401,
      };
    }

    // If demo session and mock is available:
    if (isDemoSession()) {
      const mockResult = handleMockRequest(path, opts);
      if (mockResult) {
        if (
          mockResult?.total_count !== undefined ||
          mockResult?.kpis !== undefined ||
          mockResult?.pagination !== undefined ||
          mockResult?.quotations !== undefined ||
          mockResult?.leads !== undefined ||
          mockResult?.bookings !== undefined ||
          mockResult?.items !== undefined ||
          mockResult?.booking !== undefined ||
          mockResult?.source_rfq !== undefined ||
          mockResult?.shipment !== undefined ||
          mockResult?.shipments !== undefined ||
          mockResult?.rates !== undefined ||
          mockResult?.contracts !== undefined ||
          mockResult?.documents !== undefined ||
          mockResult?.debit_notes !== undefined ||
          mockResult?.recommendations !== undefined ||
          mockResult?.customer !== undefined ||
          mockResult?.stats !== undefined ||
          mockResult?.data === undefined
        ) {
          return mockResult;
        }
        return mockResult.data;
      }
    }

    return parseResponse(response, opts);
  } catch (err) {
    if (err?.status || err?.code) {
      throw err;
    }
    // Network failure (server unreachable or running standalone on Vercel):
    if (isDemoSession()) {
      const mockResult = handleMockRequest(path, opts);
    if (mockResult) {
      if (
        mockResult?.total_count !== undefined ||
        mockResult?.kpis !== undefined ||
        mockResult?.pagination !== undefined ||
        mockResult?.quotations !== undefined ||
        mockResult?.leads !== undefined ||
        mockResult?.bookings !== undefined ||
        mockResult?.items !== undefined ||
        mockResult?.booking !== undefined ||
        mockResult?.source_rfq !== undefined ||
        mockResult?.shipment !== undefined ||
        mockResult?.shipments !== undefined ||
        mockResult?.rates !== undefined ||
        mockResult?.contracts !== undefined ||
        mockResult?.documents !== undefined ||
        mockResult?.debit_notes !== undefined ||
        mockResult?.recommendations !== undefined ||
        mockResult?.customer !== undefined ||
        mockResult?.stats !== undefined ||
        mockResult?.data === undefined
      ) {
        return mockResult;
      }
      return mockResult.data;
    }
  }
  throw err;
}
}

// ── Public HTTP method helpers ────────────────────────────────────────────────

const isFormData = (body) => typeof FormData !== 'undefined' && body instanceof FormData;

// JSON bodies are encoded; FormData (file uploads) is sent as-is.
function encodeBody(body) {
  if (body == null) return undefined;
  return isFormData(body) ? body : JSON.stringify(body);
}

// Adds { params } to the URL as a query string; empty values are left out.
export function withQuery(path, params) {
  if (!params) return path;
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') q.append(k, String(v));
  const qs = q.toString();
  return qs ? `${path}${path.includes('?') ? '&' : '?'}${qs}` : path;
}

const api = {
  /**
   * GET request.
   * @param {string} path
   * @param {RequestInit} [opts]
   */
  get: (path, { params, ...opts } = {}) =>
    request(withQuery(path, params), { ...opts, method: 'GET' }),

  /**
   * POST request.
   * @param {string} path
   * @param {any} [body]
   * @param {RequestInit} [opts]
   */
  post: (path, body, opts = {}) =>
    request(path, { ...opts, method: 'POST', body: encodeBody(body) }),

  /**
   * PUT request.
   * @param {string} path
   * @param {any} [body]
   * @param {RequestInit} [opts]
   */
  put: (path, body, opts = {}) =>
    request(path, { ...opts, method: 'PUT', body: encodeBody(body) }),

  /**
   * PATCH request.
   * @param {string} path
   * @param {any} [body]
   * @param {RequestInit} [opts]
   */
  patch: (path, body, opts = {}) =>
    request(path, { ...opts, method: 'PATCH', body: encodeBody(body) }),

  /**
   * DELETE request.
   * @param {string} path
   * @param {RequestInit} [opts]
   */
  delete: (path, opts = {}) =>
    request(path, { ...opts, method: 'DELETE' }),
};

export default api;
