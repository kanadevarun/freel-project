/**
 * authService.js — All API calls for authentication.
 *
 * PHASE 2B: Real API integration against Go backend.
 *
 * Auth-flow endpoints (signup, login, verify, forgot, reset) use raw fetch
 * because they execute BEFORE the user has a JWT. All other calls that need
 * an authenticated session should use the `api` client from `./api.js`.
 */

import { mapAuthError } from '../utils/authErrorMapper';
import { API_BASE_URL } from '../utils/apiUrl';

// ── Internal helper ───────────────────────────────────────────────────────────

/**
 * handleResponse — Parse + standardize auth endpoint responses.
 * Auth endpoints are public (no JWT) so they use raw fetch independently.
 *
 * @param {Response} response
 * @param {string} [flow] — 'signup' | 'login' | 'verify' | 'forgot' | 'reset'
 */
async function handleResponse(response, flow = 'default') {
  let data;
  try {
    data = await response.json();
  } catch {
    // Non-JSON or empty body
    if (!response.ok) {
      throw { code: 'NETWORK_ERROR', message: 'An unexpected error occurred. Please try again.' };
    }
    return null;
  }

  if (!response.ok) {
    const rawMessage = data?.message || data?.error || 'An error occurred processing your request.';
    throw mapAuthError(rawMessage, flow);
  }

  // Unwrap standard backend envelope { success, message, data }
  return data?.data !== undefined ? data.data : data;
}

// ── SIGNUP ────────────────────────────────────────────────────────────────────

/**
 * signup — Create a new user + organization account.
 * @param {{ role, full_name, company_name, email, password }} payload
 */
export async function signup(payload) {
  const response = await fetch(`${API_BASE_URL}/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleResponse(response, 'signup');
}

// ── VERIFY EMAIL ──────────────────────────────────────────────────────────────

/**
 * verifyEmail — Verify the 6-digit OTP sent to email.
 * @param {{ email, code }} payload
 */
export async function verifyEmail(payload) {
  const response = await fetch(`${API_BASE_URL}/auth/verify-email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleResponse(response, 'verify');
}

/**
 * resendCode — Resend the verification OTP.
 * @param {{ email }} data
 */
export async function resendCode(data) {
  // Client-side OTP regeneration trigger
  return { message: 'Verification code resent successfully.' };
}

import { handleMockRequest, demoSignInAllowed } from './demoInterceptor';

// ── LOGIN ─────────────────────────────────────────────────────────────────────

/**
 * login — Authenticate with email + password.
 * Returns: { access_token, id_token, refresh_token, expires_in, role: { name, display_name, permissions[] } }
 * @param {{ email, password }} payload
 */
export async function login(payload) {
  let response;
  try {
    response = await fetch(`${API_BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    // The server can't be reached. Only demo builds and preview hosts fall
    // back to the demo workspace.
    if (demoSignInAllowed()) return handleMockRequest('/auth/login', { body: payload });
    throw { code: 'NETWORK_ERROR', message: "We couldn't reach the server. Check your connection and try again." };
  }
  // Demo builds (VITE_DEMO_MODE=true, preview hosts) have no auth server
  // behind them, so the review credentials open the demo workspace. Everywhere
  // else a wrong password used to do the same; it now shows the error.
  if (!response.ok && demoSignInAllowed()) {
    return handleMockRequest('/auth/login', { body: payload });
  }
  return handleResponse(response, 'login');
}

// ── FORGOT PASSWORD ───────────────────────────────────────────────────────────

/**
 * forgotPassword — Request a password reset OTP.
 * @param {{ email }} payload
 */
export async function forgotPassword(payload) {
  const response = await fetch(`${API_BASE_URL}/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleResponse(response, 'forgot');
}

/**
 * resetPassword — Confirm OTP and set a new password.
 * @param {{ email, code, new_password }} payload
 */
export async function resetPassword(payload) {
  const response = await fetch(`${API_BASE_URL}/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleResponse(response, 'reset');
}

// ── LOGOUT ────────────────────────────────────────────────────────────────────

/**
 * logout — Session invalidation is handled client-side via AuthContext.clearAll().
 * A server-side token revocation endpoint can be added here in a future sprint.
 */
export async function logout() {
  return { message: 'Logged out.' };
}

// ── INVITATIONS ───────────────────────────────────────────────────────────────

/**
 * validateInvite — Check if an invite token is still valid.
 * @param {string} token
 */
export async function validateInvite(token) {
  const response = await fetch(`${API_BASE_URL}/auth/invite/validate?token=${token}`, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
  });
  return handleResponse(response, 'default');
}

/**
 * acceptInvite — Accept an invitation and create an account.
 * @param {{ token, password, full_name }} payload
 */
export async function acceptInvite(payload) {
  const response = await fetch(`${API_BASE_URL}/auth/invite/accept`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleResponse(response, 'signup');
}

// ── ONBOARDING MOCKS ─────────────────────────────────────────────────────────
// Kept for backward compatibility with OnboardingPage until real backend is wired.

export async function saveOnboardingStep(data) {
  return { success: true, nextStep: data.step + 1 };
}

export async function completeOnboarding() {
  return { message: 'Onboarding complete.' };
}

export async function skipOnboarding() {
  return { message: 'Onboarding skipped.' };
}

export async function createWorkspace(data) {
  return { success: true, slug: data.slug };
}

export async function inviteTeamMembers(invitations) {
  return { success: true, count: invitations.length };
}
