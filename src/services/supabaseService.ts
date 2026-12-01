import {
  GRADE_CONFIGS,
  GradeId,
  HistoryEntry,
  Question,
  QuestionBank,
} from '../types/exam';
import { EMBEDDED_FALLBACK_BANK, EMBEDDED_FALLBACK_METADATA } from '../data/fallbackBank';
import { normalizeQuestionType } from '../utils/examEngine';

interface InMemorySessionAuth {
  token: string | null;
  username?: string;
  licenseKey?: string;
  deviceId?: string;
}

// Held strictly in JS memory — never persisted in localStorage/sessionStorage
let sessionAuth: InMemorySessionAuth = { token: null };

export function setSubscriberSessionAuth(auth: InMemorySessionAuth | null): void {
  if (!auth) {
    sessionAuth = { token: null };
    return;
  }
  sessionAuth = {
    token: auth.token || null,
    username: auth.username,
    licenseKey: auth.licenseKey,
    deviceId: auth.deviceId,
  };
}

export function getSubscriberToken(): string | null {
  return sessionAuth.token;
}

async function refreshSubscriberToken(): Promise<string | null> {
  if (!sessionAuth.username || !sessionAuth.licenseKey || !sessionAuth.deviceId) {
    return null;
  }
  try {
    const resp = await fetch('/api/subscriber/permissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: sessionAuth.username,
        licenseKey: sessionAuth.licenseKey,
        deviceId: sessionAuth.deviceId,
      }),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as { valid?: boolean; token?: string };
    if (data?.valid && data.token) {
      sessionAuth.token = data.token;
      return data.token;
    }
    return null;
  } catch {
    return null;
  }
}

async function postSubscriberApi(
  url: string,
  body: Record<string, unknown>,
  requireToken = true
): Promise<Response> {
  let token = sessionAuth.token;
  if (requireToken && !token) {
    token = await refreshSubscriberToken();
  }
  const makeHeaders = (t: string | null): Record<string, string> => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (t) h.Authorization = `Bearer ${t}`;
    return h;
  };
  let resp = await fetch(url, {
    method: 'POST',
    headers: makeHeaders(token),
    body: JSON.stringify(body),
  });
  if (resp.status === 401 && requireToken) {
    const fresh = await refreshSubscriberToken();
    if (fresh) {
      resp = await fetch(url, {
        method: 'POST',
        headers: makeHeaders(fresh),
        body: JSON.stringify(body),
      });
    }
  }
  return resp;
}

export function getOrCreateDeviceId(): string {
  let id = localStorage.getItem('ppt_device_id');
  if (!id) {
    id = 'ppt_' + Math.random().toString(36).substring(2, 11);
    localStorage.setItem('ppt_device_id', id);
  }
  return id;
}

function normalizeBankTypes(rawBank: QuestionBank): QuestionBank {
  const out: QuestionBank = {};
  for (const unit of Object.keys(rawBank || {})) {
    out[unit] = {};
    const concepts = rawBank[unit] || {};
    for (const concept of Object.keys(concepts)) {
      out[unit][concept] = {};
      const lessons = concepts[concept] || {};
      for (const lesson of Object.keys(lessons)) {
        const arr = Array.isArray(lessons[lesson]) ? lessons[lesson] : [];
        out[unit][concept][lesson] = arr.map((q) => ({
          ...q,
          type: normalizeQuestionType(q.type),
        }));
      }
    }
  }
  return out;
}

export async function logUserActivity(
  username: string | null,
  deviceId: string,
  licenseKey: string | null,
  activityType: string,
  details: Record<string, unknown> = {},
  grade: GradeId = 'g4'
): Promise<void> {
  if (!username || !licenseKey || licenseKey === 'DEMO_MODE' || licenseKey === 'PPT_EMBEDDED_FALLBACK') {
    return;
  }
  try {
    await postSubscriberApi('/api/subscriber/activity', {
      activityType,
      details,
      deviceId,
      grade,
    });
  } catch {
    // Non-blocking
  }
}

export async function loadRemoteQuestionBank(
  grade: GradeId = 'g4',
  isDemo = false
): Promise<{
  bank: QuestionBank;
  subtitle: string;
  lastUpdated: string;
  source: 'supabase' | 'embedded';
}> {
  try {
    const resp = await postSubscriberApi(
      '/api/subscriber/bank',
      { grade, isDemo },
      !isDemo
    );
    if (resp.ok) {
      const data = (await resp.json()) as {
        bank?: QuestionBank;
        subtitle?: string;
        lastUpdated?: string;
        source?: 'supabase' | 'embedded';
      };
      if (data?.bank && Object.keys(data.bank).length > 0) {
        return {
          bank: normalizeBankTypes(data.bank),
          subtitle: data.subtitle || `${GRADE_CONFIGS[grade].labelEn} Science`,
          lastUpdated: data.lastUpdated || EMBEDDED_FALLBACK_METADATA.lastUpdated,
          source: data.source === 'supabase' ? 'supabase' : 'embedded',
        };
      }
    }
  } catch {
    // Fall back gracefully
  }

  if (grade === 'g4') {
    return {
      bank: EMBEDDED_FALLBACK_BANK,
      subtitle: EMBEDDED_FALLBACK_METADATA.subtitle,
      lastUpdated: EMBEDDED_FALLBACK_METADATA.lastUpdated,
      source: 'embedded',
    };
  }
  return {
    bank: {},
    subtitle: `${GRADE_CONFIGS[grade].labelEn} Science`,
    lastUpdated: new Date().toLocaleDateString(),
    source: 'embedded',
  };
}

function getScopedCustomKey(grade: GradeId): string {
  return `ppt_custom_questions_${grade}`;
}

function readLocalCustomQuestions(grade: GradeId): Question[] {
  try {
    const scoped = localStorage.getItem(getScopedCustomKey(grade));
    if (scoped) return JSON.parse(scoped);
    if (grade === 'g4') {
      const legacy = localStorage.getItem('ppt_custom_questions');
      if (legacy) return JSON.parse(legacy);
    }
    return [];
  } catch {
    return [];
  }
}

function writeLocalCustomQuestions(grade: GradeId, questions: Question[]) {
  const json = JSON.stringify(questions);
  localStorage.setItem(getScopedCustomKey(grade), json);
  if (grade === 'g4') {
    localStorage.setItem('ppt_custom_questions', json);
  }
}

export async function loadCustomQuestions(
  _username: string,
  isDemo = false,
  grade: GradeId = 'g4'
): Promise<Question[]> {
  if (isDemo) {
    return readLocalCustomQuestions(grade);
  }
  try {
    const resp = await postSubscriberApi('/api/subscriber/custom-questions/load', { grade });
    if (!resp.ok) throw new Error('Failed');
    const data = (await resp.json()) as { questions?: Question[] };
    const list = Array.isArray(data.questions) ? data.questions : [];
    const normalized = list.map((q) => ({
      ...q,
      type: normalizeQuestionType(q.type),
      id: q.id || `custom_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
    }));
    writeLocalCustomQuestions(grade, normalized);
    return normalized;
  } catch {
    return readLocalCustomQuestions(grade);
  }
}

export async function saveCustomQuestions(
  _username: string,
  questions: Question[],
  isDemo = false,
  grade: GradeId = 'g4'
): Promise<boolean> {
  writeLocalCustomQuestions(grade, questions);
  if (isDemo) return true;
  try {
    const resp = await postSubscriberApi('/api/subscriber/custom-questions/save', {
      grade,
      questions,
    });
    if (!resp.ok) return false;
    const data = (await resp.json().catch(() => ({}))) as { ok?: boolean };
    return Boolean(data.ok);
  } catch {
    return false;
  }
}

function getScopedHistoryKey(grade: GradeId): string {
  return `ppt_exam_history_${grade}`;
}

function readLocalHistory(grade: GradeId): HistoryEntry[] {
  try {
    const scoped = localStorage.getItem(getScopedHistoryKey(grade));
    if (scoped) return JSON.parse(scoped);
    if (grade === 'g4') {
      const legacy = localStorage.getItem('ppt_exam_history');
      if (legacy) return JSON.parse(legacy);
    }
    return [];
  } catch {
    return [];
  }
}

function writeLocalHistory(grade: GradeId, entries: HistoryEntry[]) {
  const json = JSON.stringify(entries);
  localStorage.setItem(getScopedHistoryKey(grade), json);
  if (grade === 'g4') {
    localStorage.setItem('ppt_exam_history', json);
  }
}

export async function loadExamHistory(
  _username: string,
  isDemo = false,
  grade: GradeId = 'g4'
): Promise<HistoryEntry[]> {
  if (isDemo) {
    return readLocalHistory(grade);
  }
  try {
    const resp = await postSubscriberApi('/api/subscriber/history/load', { grade });
    if (!resp.ok) throw new Error('Failed');
    const data = (await resp.json()) as { entries?: HistoryEntry[] };
    const entries = Array.isArray(data.entries)
      ? data.entries.filter((e): e is HistoryEntry => Boolean(e && typeof e === 'object' && 'id' in e))
      : [];
    writeLocalHistory(grade, entries);
    return entries;
  } catch {
    return readLocalHistory(grade);
  }
}

export async function saveHistoryEntry(
  _username: string,
  entry: HistoryEntry,
  currentHistory: HistoryEntry[],
  isDemo = false,
  grade: GradeId = 'g4'
): Promise<HistoryEntry[]> {
  const updated = [entry, ...currentHistory].slice(0, 15);
  writeLocalHistory(grade, updated);
  if (!isDemo) {
    try {
      await postSubscriberApi('/api/subscriber/history/add', { grade, entry });
    } catch {
      // Fallback already saved locally
    }
  }
  return updated;
}

export async function clearRemoteHistory(
  _username: string,
  isDemo = false,
  grade: GradeId = 'g4'
): Promise<void> {
  localStorage.removeItem(getScopedHistoryKey(grade));
  if (grade === 'g4') localStorage.removeItem('ppt_exam_history');
  if (isDemo) return;
  try {
    await postSubscriberApi('/api/subscriber/history/clear', { grade });
  } catch {
    // ignore
  }
}
