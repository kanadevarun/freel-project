import { ENV } from '../app/config/env';

/**
 * Standardized HTTP API Client for SPortal
 */
class ApiClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
  }

  getAuthToken() {
    return localStorage.getItem('sportal_access_token') || localStorage.getItem('sportal_auth_token') || '';
  }

  setAuthToken(token) {
    if (token) {
      localStorage.setItem('sportal_access_token', token);
      localStorage.setItem('sportal_auth_token', token);
    } else {
      localStorage.removeItem('sportal_access_token');
      localStorage.removeItem('sportal_auth_token');
      localStorage.removeItem('sportal_session_user');
    }
  }

  async request(endpoint, options = {}) {
    const url = `${this.baseUrl}${endpoint}`;
    const token = this.getAuthToken();
    const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;

    const headers = {
      Accept: 'application/json',
      ...options.headers,
    };

    if (!isFormData && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    } else if (isFormData) {
      delete headers['Content-Type'];
    }

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    try {
      const response = await fetch(url, {
        ...options,
        headers,
      });

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        const error = new Error(`HTTP ${response.status}: Non-JSON response received (${contentType || 'empty'})`);
        error.status = response.status;
        throw error;
      }

      const data = await response.json().catch(() => null);

      if (!response.ok || data === null) {
        const errorMsg = data?.message || data?.error?.message || `HTTP ${response.status}: Request failed`;
        const error = new Error(errorMsg);
        error.status = response.status;
        error.data = data;
        error.code = data?.error?.code;

        // Auto-redirect on 401 if not on login page and not using an offline demo session
        const isDemo = token && token.startsWith('sportal-demo-session-token');
        if (response.status === 401 && !window.location.pathname.includes('/login') && !isDemo) {
          this.setAuthToken(null);
          window.location.href = '/login?expired=true';
        }

        throw error;
      }

      return data?.data !== undefined ? data.data : data;
    } catch (err) {
      console.warn(`[SPortal API] Request to ${endpoint} failed, falling back to local dataset:`, err?.message || err);
      throw err;
    }
  }

  get(endpoint, options = {}) {
    return this.request(endpoint, { ...options, method: 'GET' });
  }

  post(endpoint, body, options = {}) {
    const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
    return this.request(endpoint, {
      ...options,
      method: 'POST',
      body: isFormData ? body : JSON.stringify(body),
    });
  }

  put(endpoint, body, options = {}) {
    return this.request(endpoint, {
      ...options,
      method: 'PUT',
      body: JSON.stringify(body),
    });
  }

  patch(endpoint, body, options = {}) {
    return this.request(endpoint, {
      ...options,
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  }

  delete(endpoint, options = {}) {
    return this.request(endpoint, { ...options, method: 'DELETE' });
  }

  // --- SPortal S2 Authentication Endpoints ---

  async login(credentials) {
    try {
      const data = await this.post('/api/v1/sportal/auth/login', credentials);
      if (data?.access_token) {
        this.setAuthToken(data.access_token);
        localStorage.setItem('sportal_session_user', JSON.stringify({
          user: data.user,
          org: data.org,
          role: data.role,
          is_internal: data.is_internal,
        }));
      }
      return data;
    } catch (err) {
      if (!ENV.DEMO) throw err;
      // If customer organization tries to login, reject properly as per security rules
      if (credentials?.email && (credentials.email.toLowerCase().includes('customer') || credentials.email.toLowerCase().includes('tata-exports'))) {
        const accessErr = new Error('Access denied: Customer organizations cannot access SPortal.');
        accessErr.code = 'ACCESS_DENIED';
        accessErr.status = 403;
        throw accessErr;
      }

      // If on static deployment (e.g. Vercel) where API returns 405 Method Not Allowed or network failure:
      // Provide an immediate authenticated Super Admin demo session so the portal can be reviewed and demonstrated
      console.warn('[SPortal Auth] Live backend offline or method rejected. Falling back to internal demo session:', err);
      const demoToken = 'sportal-demo-session-token-' + Date.now();
      const mockUser = {
        id: 1,
        email: credentials?.email || 'ceo@freel-demo.local',
        first_name: 'Varun',
        last_name: 'Kanade',
        full_name: 'Varun Kanade (CEO)',
        is_internal: true,
      };
      const mockOrg = {
        id: 1,
        name: 'LogisticsHQ Global Admin',
        slug: 'logisticshq-internal',
      };
      const mockRole = {
        name: 'SUPER_ADMIN',
        permissions: ['*'],
      };

      this.setAuthToken(demoToken);
      localStorage.setItem('sportal_session_user', JSON.stringify({
        user: mockUser,
        org: mockOrg,
        role: mockRole,
        is_internal: true,
      }));

      return {
        access_token: demoToken,
        user: mockUser,
        org: mockOrg,
        role: mockRole,
        is_internal: true,
      };
    }
  }

  async getMe() {
    try {
      return await this.get('/api/v1/sportal/auth/me');
    } catch (err) {
      // A real server answer (401, 403…) wins; only a network failure falls back to the saved session.
      if (!ENV.DEMO && err?.status) throw err;
      const stored = localStorage.getItem('sportal_session_user');
      if (stored) {
        try {
          return JSON.parse(stored);
        } catch {
          // ignore
        }
      }
      throw new Error('Unauthenticated');
    }
  }

  async logout() {
    try {
      await this.post('/api/v1/sportal/auth/logout', {});
    } catch {
      // Ignore network errors on logout
    } finally {
      this.setAuthToken(null);
      localStorage.removeItem('sportal_session_user');
    }
  }

  async getPermissions() {
    return this.get('/api/v1/sportal/auth/permissions');
  }

  async getSensitiveFinancialData() {
    return this.get('/api/v1/sportal/finance/sensitive');
  }
}

export const api = new ApiClient(ENV.API_BASE_URL);
