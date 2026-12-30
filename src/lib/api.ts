import type {
  DashboardStats,
  ModelMetricsResponse,
  ScanHistoryItem,
  ScanResultResponse,
  UserProfile,
} from '../types';

// In-memory only session token fallback for iframe environments that may restrict cookies.
// Never persisted in localStorage or sessionStorage.
let memoryBearerToken: string | null = null;

export function setMemoryToken(token: string | null): void {
  memoryBearerToken = token;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'SafeGuardAI',
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(memoryBearerToken ? { Authorization: `Bearer ${memoryBearerToken}` } : {}),
    ...((options.headers as Record<string, string> | undefined) ?? {}),
  };

  const response = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const contentType = response.headers.get('content-type') ?? '';
  const data = contentType.includes('application/json') ? await response.json() : null;

  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : `Request failed (${response.status})`;
    throw new ApiError(message, response.status);
  }

  return data as T;
}

export const api = {
  // Auth
  async register(payload: { name: string; email: string; password: string }) {
    const res = await request<{ user: UserProfile; token?: string; message: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res.token) setMemoryToken(res.token);
    return res;
  },

  async login(payload: { email: string; password: string }) {
    const res = await request<{ user: UserProfile; token?: string; message: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res.token) setMemoryToken(res.token);
    return res;
  },

  async logout() {
    try {
      await request<{ message: string }>('/api/auth/logout', { method: 'POST' });
    } finally {
      setMemoryToken(null);
    }
  },

  async me() {
    return request<{ user: UserProfile }>('/api/auth/me');
  },

  async updateProfile(payload: { name: string; bio: string }) {
    return request<{ user: UserProfile; message: string }>('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async changePassword(payload: { currentPassword: string; newPassword: string }) {
    const res = await request<{ message: string; token?: string }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res.token) setMemoryToken(res.token);
    return res;
  },

  // Scanners
  async scanScam(text: string) {
    return request<ScanResultResponse>('/api/scan/scam', {
      method: 'POST',
      body: JSON.stringify({ text }),
    });
  },

  async scanCyberbullying(text: string) {
    return request<ScanResultResponse>('/api/scan/cyberbullying', {
      method: 'POST',
      body: JSON.stringify({ text }),
    });
  },

  async scanUrl(url: string) {
    return request<ScanResultResponse>('/api/scan/url', {
      method: 'POST',
      body: JSON.stringify({ url }),
    });
  },

  async scanQr(imageDataUrl: string, fileName: string) {
    return request<ScanResultResponse>('/api/scan/qr', {
      method: 'POST',
      body: JSON.stringify({ imageDataUrl, fileName }),
    });
  },

  async scanImageText(text: string, analysisMode: 'scam' | 'cyberbullying' | 'both') {
    return request<ScanResultResponse>('/api/scan/image-text', {
      method: 'POST',
      body: JSON.stringify({ text, analysisMode }),
    });
  },

  // Dashboard & History
  async getDashboardStats() {
    return request<DashboardStats>('/api/dashboard/stats');
  },

  async getHistory(filters: { type?: string; risk?: string; q?: string } = {}) {
    const params = new URLSearchParams();
    if (filters.type && filters.type !== 'all') params.set('type', filters.type);
    if (filters.risk && filters.risk !== 'all') params.set('risk', filters.risk);
    if (filters.q) params.set('q', filters.q);
    const qs = params.toString();
    return request<{ scans: ScanHistoryItem[] }>(`/api/history${qs ? `?${qs}` : ''}`);
  },

  async getScanDetail(id: number) {
    return request<{ scan: ScanHistoryItem }>(`/api/history/${id}`);
  },

  async deleteScan(id: number) {
    return request<{ message: string }>(`/api/history/${id}`, { method: 'DELETE' });
  },

  async clearHistory() {
    return request<{ message: string; deletedCount: number }>('/api/history', { method: 'DELETE' });
  },

  // Model metrics
  async getModelMetrics() {
    return request<ModelMetricsResponse>('/api/models/metrics');
  },
};
