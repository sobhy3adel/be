import {
  AdminActivityItem,
  AdminOverviewData,
  SubscriberPermissions,
  SubscriberRecord,
} from '../types/admin';
import { GradeId, QuestionBank } from '../types/exam';

// Kept strictly in JS runtime memory (never written to localStorage/sessionStorage)
let adminTokenMemory: string | null = null;

export function setAdminToken(token: string | null) {
  adminTokenMemory = token;
}

export function getAdminToken(): string | null {
  return adminTokenMemory;
}

export type AuthStatusMode = 'env' | 'claimed' | 'needs_setup';

async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  onUnauthorized?: () => void
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string>) || {}),
  };
  if (adminTokenMemory) {
    headers.Authorization = `Bearer ${adminTokenMemory}`;
  }

  const res = await fetch(path, { ...init, headers });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = {};
  }

  if (res.status === 401 && adminTokenMemory) {
    adminTokenMemory = null;
    onUnauthorized?.();
  }

  if (!res.ok) {
    const errMsg =
      typeof json.error === 'string'
        ? json.error
        : `Request failed (${res.status})`;
    throw new Error(errMsg);
  }

  return json as T;
}

export const adminApi = {
  async getAuthStatus(): Promise<{ mode: AuthStatusMode }> {
    return apiRequest('/api/admin/auth/status');
  },

  async bootstrapPasscode(passcode: string): Promise<{ token: string; expiresAt: number }> {
    const data = await apiRequest<{ ok: boolean; token: string; expiresAt: number }>(
      '/api/admin/auth/bootstrap',
      {
        method: 'POST',
        body: JSON.stringify({ passcode }),
      }
    );
    adminTokenMemory = data.token;
    return data;
  },

  async login(passcode: string): Promise<{ token: string; expiresAt: number }> {
    const data = await apiRequest<{ ok: boolean; token: string; expiresAt: number }>(
      '/api/admin/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ passcode }),
      }
    );
    adminTokenMemory = data.token;
    return data;
  },

  async changePasscode(newPasscode: string, onUnauth?: () => void): Promise<void> {
    await apiRequest(
      '/api/admin/auth/change-passcode',
      {
        method: 'POST',
        body: JSON.stringify({ newPasscode }),
      },
      onUnauth
    );
  },

  async getOverview(onUnauth?: () => void): Promise<AdminOverviewData> {
    return apiRequest<AdminOverviewData>('/api/admin/overview', {}, onUnauth);
  },

  async getSubscribers(onUnauth?: () => void): Promise<SubscriberRecord[]> {
    const res = await apiRequest<{ subscribers: SubscriberRecord[] }>(
      '/api/admin/subscribers',
      {},
      onUnauth
    );
    return res.subscribers || [];
  },

  async createSubscriber(
    payload: {
      username: string;
      licenseKey: string;
      subscribedGrades: GradeId[];
      expiresAt: string | null;
      notes: string;
      permissions: SubscriberPermissions;
    },
    onUnauth?: () => void
  ): Promise<void> {
    await apiRequest(
      '/api/admin/subscribers',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      onUnauth
    );
  },

  async updateSubscriber(
    oldLicenseKey: string,
    payload: {
      oldUsername: string;
      username?: string;
      newLicenseKey?: string;
      subscribedGrades?: GradeId[];
      expiresAt?: string | null;
      resetDevice?: boolean;
      removeDeviceId?: string;
      notes?: string;
      permissions?: SubscriberPermissions;
    },
    onUnauth?: () => void
  ): Promise<void> {
    await apiRequest(
      `/api/admin/subscribers/${encodeURIComponent(oldLicenseKey)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
      onUnauth
    );
  },

  async bulkUpdateTier(
    tier: 'eco' | 'basic' | 'plus' | 'ultra',
    onUnauth?: () => void
  ): Promise<{ ok: boolean; updatedCount: number }> {
    return apiRequest(
      '/api/admin/subscribers/bulk-tier',
      {
        method: 'POST',
        body: JSON.stringify({ tier }),
      },
      onUnauth
    );
  },

  async resetUsage(licenseKey: string, username: string, onUnauth?: () => void): Promise<void> {
    await apiRequest(
      `/api/admin/subscribers/${encodeURIComponent(licenseKey)}/reset-usage`,
      {
        method: 'POST',
        body: JSON.stringify({ username }),
      },
      onUnauth
    );
  },

  async deleteSubscriber(licenseKey: string, username: string, onUnauth?: () => void): Promise<void> {
    await apiRequest(
      `/api/admin/subscribers/${encodeURIComponent(licenseKey)}?username=${encodeURIComponent(username)}`,
      {
        method: 'DELETE',
      },
      onUnauth
    );
  },

  async getBank(
    grade: GradeId,
    onUnauth?: () => void
  ): Promise<{
    grade: GradeId;
    bank: QuestionBank;
    subtitle: string;
    lastUpdated: string | null;
    source: 'unified' | 'legacy' | 'empty';
  }> {
    return apiRequest(`/api/admin/banks/${encodeURIComponent(grade)}`, {}, onUnauth);
  },

  async saveBank(
    grade: GradeId,
    bank: QuestionBank,
    subtitle: string,
    onUnauth?: () => void
  ): Promise<{
    ok: boolean;
    grade: GradeId;
    lastUpdated: string;
    unitsCount: number;
    conceptsCount: number;
    lessonsCount: number;
    questionsCount: number;
  }> {
    return apiRequest(
      `/api/admin/banks/${encodeURIComponent(grade)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ bank, subtitle }),
      },
      onUnauth
    );
  },

  async getActivities(
    grade: GradeId | 'all',
    username: string,
    onUnauth?: () => void
  ): Promise<AdminActivityItem[]> {
    const res = await apiRequest<{ activities: AdminActivityItem[] }>(
      `/api/admin/activities?grade=${encodeURIComponent(grade)}&username=${encodeURIComponent(username)}`,
      {},
      onUnauth
    );
    return res.activities || [];
  },
};
