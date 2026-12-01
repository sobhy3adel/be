import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import {
  AdminActivityItem,
  AdminOverviewData,
  BankGradeSummary,
  DEFAULT_SUBSCRIBER_PERMISSIONS,
  PLAN_TIER_PRESETS,
  PlanTier,
  SubscriberPermissions,
  SubscriberRecord,
  SubscriberUsage,
} from '../types/admin';
import { ALL_GRADES, GRADE_CONFIGS, GradeId, QuestionBank } from '../types/exam';

interface AdminRouteConfig {
  supabaseUrl: string;
  supabaseKey: string;
  rootDir: string;
  onBankUpdated: (grade: GradeId) => void;
}

interface StoredSubscriberMeta {
  permissions: SubscriberPermissions;
  usage: SubscriberUsage;
  notes?: string;
  boundDevices?: string[];
}

interface PermissionsStoreFile {
  records: Record<string, StoredSubscriberMeta>;
}

interface AdminAuthFile {
  salt: string;
  hash: string;
  updatedAt: string;
}

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const SESSION_SECRET =
  (process.env.ADMIN_SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');

function normalizeGrade(raw: unknown): GradeId {
  const clean = String(raw || 'g4').trim().toLowerCase() as GradeId;
  return ALL_GRADES.includes(clean) ? clean : 'g4';
}

function parseGrades(raw: unknown): GradeId[] {
  let list: string[] = [];
  if (Array.isArray(raw)) {
    list = raw.map((x) => String(x || '').trim().toLowerCase());
  } else if (typeof raw === 'string') {
    list = raw
      .replace(/[{}[\]"']/g, '')
      .split(',')
      .map((x) => x.trim().toLowerCase());
  }
  const set = new Set(list);
  return ALL_GRADES.filter((g) => set.has(g));
}

function parseOptionalLimit(val: unknown): number | null {
  if (val === null || val === undefined || val === '' || val === 0) return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.floor(n);
}

function parseMaxDevices(val: unknown, fallback: number | null = 1): number | null {
  if (val === undefined) return fallback;
  if (val === null || val === '' || val === 0 || val === 'unlimited') return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.max(1, Math.floor(n));
}

function normalizeDeviceList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const clean = String(item || '').trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

function normalizePlanTier(val: unknown): PlanTier {
  const clean = String(val || '').trim().toLowerCase();
  if (
    clean === 'eco' ||
    clean === 'basic' ||
    clean === 'plus' ||
    clean === 'ultra' ||
    clean === 'custom'
  ) {
    return clean;
  }
  return 'custom';
}

function normalizePermissions(
  raw?: Partial<SubscriberPermissions> | null,
  fallbackPlanTier?: unknown
): SubscriberPermissions {
  const rawObj = raw && typeof raw === 'object' ? raw : {};
  const planTier = normalizePlanTier(rawObj.planTier ?? fallbackPlanTier);
  const presetBase =
    planTier !== 'custom' ? PLAN_TIER_PRESETS[planTier] : DEFAULT_SUBSCRIBER_PERMISSIONS;
  const preservedMaxDevices = parseMaxDevices(
    rawObj.maxDevices,
    presetBase.maxDevices ?? 1
  );
  const src: Partial<SubscriberPermissions> =
    planTier !== 'custom'
      ? {
          ...presetBase,
          isSuspended: Boolean(rawObj.isSuspended),
          maxDevices: preservedMaxDevices,
          planTier,
        }
      : {
          ...presetBase,
          ...rawObj,
          maxDevices: preservedMaxDevices,
          planTier,
        };
  const maxModelsNum = Number(src.maxModels ?? DEFAULT_SUBSCRIBER_PERMISSIONS.maxModels);
  return {
    planTier,
    isSuspended: Boolean(src.isSuspended),
    allowPdf: src.allowPdf !== false,
    allowAnswerKey: src.allowAnswerKey !== false,
    allowWord: src.allowWord !== false,
    allowPptx: src.allowPptx !== false,
    allowAiChat: src.allowAiChat !== false,
    allowCustomQuestions: src.allowCustomQuestions !== false,
    allowHistory: src.allowHistory !== false,
    maxModels:
      Number.isFinite(maxModelsNum) && maxModelsNum >= 1 && maxModelsNum <= 4
        ? Math.round(maxModelsNum)
        : 4,
    maxDevices: preservedMaxDevices,
    examMaxQuestions: parseOptionalLimit(src.examMaxQuestions),
    revisionMaxQuestions: parseOptionalLimit(src.revisionMaxQuestions),
    pdfMaxPagesPerFile: parseOptionalLimit(src.pdfMaxPagesPerFile),
    wordMaxPagesPerFile: parseOptionalLimit(src.wordMaxPagesPerFile),
    pptxMaxSlidesPerFile: parseOptionalLimit(src.pptxMaxSlidesPerFile),
    pdfMaxExports: parseOptionalLimit(src.pdfMaxExports),
    wordMaxExports: parseOptionalLimit(src.wordMaxExports),
    pptxMaxExports: parseOptionalLimit(src.pptxMaxExports),
  };
}

function normalizeUsage(raw?: Partial<SubscriberUsage> | null): SubscriberUsage {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    pdfExportsCount: Math.max(0, Number(src.pdfExportsCount) || 0),
    wordExportsCount: Math.max(0, Number(src.wordExportsCount) || 0),
    pptxExportsCount: Math.max(0, Number(src.pptxExportsCount) || 0),
    lastExportAt: src.lastExportAt ? String(src.lastExportAt) : null,
  };
}

function makeSubKey(username: string, licenseKey: string): string {
  return `${username.trim().toLowerCase()}::${licenseKey.trim()}`;
}

function hashPasscode(passcode: string): AdminAuthFile {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return { salt, hash, updatedAt: new Date().toISOString() };
}

function verifyPasscodeHash(passcode: string, stored: AdminAuthFile): boolean {
  try {
    const derived = crypto.scryptSync(passcode, stored.salt, 64);
    const expected = Buffer.from(stored.hash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function timingSafeTextEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signAdminToken(): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + TOKEN_TTL_MS;
  const payload = Buffer.from(
    JSON.stringify({ role: 'admin', exp: expiresAt, nonce: crypto.randomBytes(8).toString('hex') }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt };
}

function verifyAdminToken(token: string): boolean {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return false;
    const [payload, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return false;
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return parsed.role === 'admin' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

export interface SubscriberTokenClaims {
  role: 'subscriber';
  username: string;
  licenseKey: string;
  deviceId: string;
  allowAiChat: boolean;
  subscribedGrades: GradeId[];
  exp: number;
}

export function signSubscriberToken(params: {
  username: string;
  licenseKey: string;
  deviceId: string;
  allowAiChat: boolean;
  subscribedGrades: GradeId[];
}): string {
  const expiresAt = Date.now() + TOKEN_TTL_MS;
  const payload = Buffer.from(
    JSON.stringify({
      role: 'subscriber',
      username: params.username,
      licenseKey: params.licenseKey,
      deviceId: params.deviceId,
      allowAiChat: params.allowAiChat,
      subscribedGrades: params.subscribedGrades,
      exp: expiresAt,
      nonce: crypto.randomBytes(8).toString('hex'),
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySubscriberToken(token: string): SubscriberTokenClaims | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
    const parsed = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    ) as Partial<SubscriberTokenClaims>;
    if (
      parsed.role !== 'subscriber' ||
      !parsed.username ||
      !parsed.licenseKey ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return {
      role: 'subscriber',
      username: String(parsed.username),
      licenseKey: String(parsed.licenseKey),
      deviceId: String(parsed.deviceId || ''),
      allowAiChat: Boolean(parsed.allowAiChat),
      subscribedGrades: Array.isArray(parsed.subscribedGrades)
        ? (parsed.subscribedGrades as GradeId[])
        : ['g4'],
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

function restrictBankToFirstLessonServer(bank: QuestionBank): QuestionBank {
  const units = Object.keys(bank || {});
  if (units.length === 0) return {};
  const firstUnit = units[0];
  const concepts = Object.keys(bank[firstUnit] || {});
  if (concepts.length === 0) return {};
  const firstConcept = concepts[0];
  const lessons = Object.keys(bank[firstUnit][firstConcept] || {});
  if (lessons.length === 0) return {};
  const firstLesson = lessons[0];
  return {
    [firstUnit]: {
      [firstConcept]: {
        [firstLesson]: bank[firstUnit][firstConcept][firstLesson] || [],
      },
    },
  };
}

function countBankStats(bank: QuestionBank) {
  let unitsCount = 0;
  let conceptsCount = 0;
  let lessonsCount = 0;
  let questionsCount = 0;
  for (const unit of Object.keys(bank || {})) {
    unitsCount++;
    const concepts = bank[unit] || {};
    for (const concept of Object.keys(concepts)) {
      conceptsCount++;
      const lessons = concepts[concept] || {};
      for (const lesson of Object.keys(lessons)) {
        lessonsCount++;
        const qs = lessons[lesson];
        if (Array.isArray(qs)) questionsCount += qs.length;
      }
    }
  }
  return { unitsCount, conceptsCount, lessonsCount, questionsCount };
}

export function createAdminAndSubscriberRouter(cfg: AdminRouteConfig) {
  const router = express.Router();
  const dataDir = path.resolve(cfg.rootDir, '.admin-data');
  const authFilePath = path.join(dataDir, 'admin-auth.json');
  const permFilePath = path.join(dataDir, 'permissions.json');

  const ensureDataDir = () => {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
  };

  const readStoredAuth = (): AdminAuthFile | null => {
    try {
      if (!fs.existsSync(authFilePath)) return null;
      const raw = JSON.parse(fs.readFileSync(authFilePath, 'utf8')) as AdminAuthFile;
      if (raw?.salt && raw?.hash) return raw;
      return null;
    } catch {
      return null;
    }
  };

  const writeStoredAuth = (authData: AdminAuthFile) => {
    ensureDataDir();
    fs.writeFileSync(authFilePath, JSON.stringify(authData, null, 2), 'utf8');
  };

  const readPermissionsStore = (): PermissionsStoreFile => {
    try {
      if (!fs.existsSync(permFilePath)) return { records: {} };
      const parsed = JSON.parse(fs.readFileSync(permFilePath, 'utf8')) as PermissionsStoreFile;
      return parsed && typeof parsed.records === 'object' ? parsed : { records: {} };
    } catch {
      return { records: {} };
    }
  };

  const writePermissionsStore = (store: PermissionsStoreFile) => {
    ensureDataDir();
    fs.writeFileSync(permFilePath, JSON.stringify(store, null, 2), 'utf8');
  };

  const cleanSupabaseUrl = String(cfg.supabaseUrl || '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .replace(/\/rest\/v1.*$/i, '')
    .replace(/\/+$/, '');
  const cleanSupabaseKey = String(cfg.supabaseKey || '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .trim();

  const isSupabaseConfigured = () => Boolean(cleanSupabaseUrl && cleanSupabaseKey);

  const sbHeaders = (extra: Record<string, string> = {}) => {
    const isNewSecretKey = cleanSupabaseKey.startsWith('sb_secret_');
    return {
      apikey: cleanSupabaseKey,
      ...(isNewSecretKey ? {} : { Authorization: `Bearer ${cleanSupabaseKey}` }),
      'Content-Type': 'application/json',
      ...extra,
    };
  };

  const sbFetch = async (urlPath: string, init: RequestInit = {}) => {
    if (!isSupabaseConfigured()) {
      return new Response(
        JSON.stringify({
          error: 'Supabase environment variables (SUPABASE_URL, SUPABASE_KEY) are not configured.',
        }),
        {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }
    return fetch(`${cleanSupabaseUrl}${urlPath}`, {
      ...init,
      headers: {
        ...sbHeaders(),
        ...((init.headers as Record<string, string>) || {}),
      },
    });
  };

  const getSubscriberMeta = (
    username: string,
    licenseKey: string,
    dbRow?: Record<string, unknown>
  ): StoredSubscriberMeta => {
    const store = readPermissionsStore();
    const key = makeSubKey(username, licenseKey);
    const stored = store.records[key];
    const dbPerm =
      dbRow && dbRow.permissions && typeof dbRow.permissions === 'object'
        ? (dbRow.permissions as Partial<SubscriberPermissions> & {
            _usage?: Partial<SubscriberUsage>;
            _boundDevices?: string[];
          })
        : null;
    const dbSuspended = dbRow && typeof dbRow.is_suspended === 'boolean' ? dbRow.is_suspended : undefined;

    const mergedPermissions = normalizePermissions(
      {
        ...(dbPerm || {}),
        ...(stored?.permissions || {}),
        ...(dbSuspended !== undefined && stored?.permissions?.isSuspended === undefined
          ? { isSuspended: dbSuspended }
          : {}),
      },
      dbRow?.plan_tier
    );

    const mergedUsage = normalizeUsage(stored?.usage || dbPerm?._usage);
    const notes =
      stored?.notes !== undefined
        ? stored.notes
        : dbRow && typeof dbRow.notes === 'string'
        ? dbRow.notes
        : '';

    let boundDevices: string[] | undefined;
    if (stored && Array.isArray(stored.boundDevices)) {
      boundDevices = normalizeDeviceList(stored.boundDevices);
    } else if (dbPerm && Array.isArray(dbPerm._boundDevices)) {
      boundDevices = normalizeDeviceList(dbPerm._boundDevices);
    } else if (dbRow && Array.isArray(dbRow.bound_devices)) {
      boundDevices = normalizeDeviceList(dbRow.bound_devices);
    }

    return { permissions: mergedPermissions, usage: mergedUsage, notes, boundDevices };
  };

  const saveSubscriberMeta = async (
    username: string,
    licenseKey: string,
    meta: StoredSubscriberMeta
  ) => {
    const normalizedPerms = normalizePermissions(meta.permissions);
    const normalizedUsage = normalizeUsage(meta.usage);
    const store = readPermissionsStore();
    const existing = store.records[makeSubKey(username, licenseKey)];
    const finalDevices =
      meta.boundDevices !== undefined
        ? normalizeDeviceList(meta.boundDevices)
        : existing?.boundDevices !== undefined
        ? normalizeDeviceList(existing.boundDevices)
        : undefined;

    const recordToSave: StoredSubscriberMeta = {
      permissions: normalizedPerms,
      usage: normalizedUsage,
      notes: meta.notes || '',
      ...(finalDevices !== undefined ? { boundDevices: finalDevices } : {}),
    };

    store.records[makeSubKey(username, licenseKey)] = recordToSave;
    writePermissionsStore(store);

    const permissionsPayload = {
      ...normalizedPerms,
      _usage: normalizedUsage,
      ...(finalDevices !== undefined ? { _boundDevices: finalDevices } : {}),
    };

    // Best-effort sync to unified `teachers` table if optional columns exist
    const patchUrl = `/rest/v1/teachers?license_key=eq.${encodeURIComponent(licenseKey)}&username=eq.${encodeURIComponent(username)}`;
    const primaryBody: Record<string, unknown> = {
      plan_tier: normalizedPerms.planTier,
      permissions: permissionsPayload,
      is_suspended: Boolean(normalizedPerms.isSuspended),
      notes: meta.notes || '',
    };
    if (finalDevices !== undefined) {
      primaryBody.device_id = finalDevices[0] || null;
    }

    try {
      const resp = await sbFetch(patchUrl, {
        method: 'PATCH',
        headers: sbHeaders({ Prefer: 'return=minimal' }),
        body: JSON.stringify(primaryBody),
      });
      if (!resp.ok) {
        // Fallback if plan_tier column wasn't added yet
        const fallbackBody: Record<string, unknown> = {
          permissions: permissionsPayload,
          is_suspended: Boolean(normalizedPerms.isSuspended),
          notes: meta.notes || '',
        };
        if (finalDevices !== undefined) {
          fallbackBody.device_id = finalDevices[0] || null;
        }
        await sbFetch(patchUrl, {
          method: 'PATCH',
          headers: sbHeaders({ Prefer: 'return=minimal' }),
          body: JSON.stringify(fallbackBody),
        }).catch(() => undefined);
      }
    } catch {
      // Optional columns not yet present in Supabase — local store already persisted safely
    }
  };

  interface SubscriberLoadDetailed {
    subscribers: SubscriberRecord[];
    anyQuerySucceeded: boolean;
    firstHttpStatus: number | null;
    firstErrorDetail: string;
    firstException: string;
  }

  const loadAllSubscribersDetailed = async (): Promise<SubscriberLoadDetailed> => {
    const byKey = new Map<
      string,
      {
        username: string;
        licenseKey: string;
        grades: Set<GradeId>;
        expiresAt: string | null;
        deviceId: string | null;
        lastUsed: string | null;
        createdAt: string | null;
        hasUnified: boolean;
        hasLegacy: boolean;
        unifiedRow?: Record<string, unknown>;
      }
    >();

    let anyQuerySucceeded = false;
    let firstHttpStatus: number | null = null;
    let firstErrorDetail = '';
    let firstException = '';

    const recordHttpFailure = async (label: string, resp: globalThis.Response) => {
      const txt = await resp.text().catch(() => '');
      const snippet = txt.replace(/\s+/g, ' ').trim().slice(0, 180);
      // Prioritize 401/403/5xx over 404 (e.g. optional table missing)
      if (
        firstHttpStatus === null ||
        ((firstHttpStatus === 404 || firstHttpStatus === 400) &&
          (resp.status === 401 || resp.status === 403 || resp.status >= 500))
      ) {
        firstHttpStatus = resp.status;
        firstErrorDetail = snippet;
      }
      console.warn(`[Supabase] ${label} HTTP ${resp.status}${snippet ? `: ${snippet}` : ''}`);
    };

    // 1. Unified `teachers`
    try {
      let resp = await sbFetch('/rest/v1/teachers?select=*&order=created_at.desc');
      if (resp.status === 400) {
        resp = await sbFetch('/rest/v1/teachers?select=*');
      }
      if (resp.ok) {
        anyQuerySucceeded = true;
        const rows = (await resp.json()) as Record<string, unknown>[];
        if (Array.isArray(rows)) {
          for (const row of rows) {
            const username = String(row.username || '').trim();
            const licenseKey = String(row.license_key || '').trim();
            if (!username || !licenseKey) continue;
            const mapKey = makeSubKey(username, licenseKey);
            const grades = parseGrades(row.subscribed_grades);
            byKey.set(mapKey, {
              username,
              licenseKey,
              grades: new Set(grades.length > 0 ? grades : ['g4']),
              expiresAt: row.expires_at ? String(row.expires_at) : null,
              deviceId: row.device_id ? String(row.device_id) : null,
              lastUsed: row.last_used ? String(row.last_used) : null,
              createdAt: row.created_at ? String(row.created_at) : null,
              hasUnified: true,
              hasLegacy: false,
              unifiedRow: row,
            });
          }
        }
      } else {
        await recordHttpFailure('teachers', resp);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err || 'Network error');
      if (!firstException) firstException = msg;
      console.warn('[Supabase] teachers query exception:', msg);
    }

    // 2. Legacy `g4license..g10license`
    await Promise.all(
      ALL_GRADES.map(async (grade) => {
        try {
          const resp = await sbFetch(`/rest/v1/${grade}license?select=*`);
          if (!resp.ok) {
            await recordHttpFailure(`${grade}license`, resp);
            return;
          }
          anyQuerySucceeded = true;
          const rows = (await resp.json()) as Record<string, unknown>[];
          if (!Array.isArray(rows)) return;
          for (const row of rows) {
            const username = String(row[`${grade}username`] || '').trim();
            const licenseKey = String(row[`${grade}license_key`] || '').trim();
            if (!username || !licenseKey) continue;
            const mapKey = makeSubKey(username, licenseKey);
            const existing = byKey.get(mapKey);
            const expiresAt = row[`${grade}expires_at`] ? String(row[`${grade}expires_at`]) : null;
            const deviceId = row[`${grade}device_id`] ? String(row[`${grade}device_id`]) : null;
            const lastUsed = row[`${grade}last_used`] ? String(row[`${grade}last_used`]) : null;
            const createdAt =
              (row[`${grade}created_at`] || row.created_at)
                ? String(row[`${grade}created_at`] || row.created_at)
                : null;

            if (existing) {
              existing.grades.add(grade);
              existing.hasLegacy = true;
              if (!existing.expiresAt && expiresAt) existing.expiresAt = expiresAt;
              if (!existing.deviceId && deviceId) existing.deviceId = deviceId;
              if (!existing.lastUsed && lastUsed) existing.lastUsed = lastUsed;
            } else {
              byKey.set(mapKey, {
                username,
                licenseKey,
                grades: new Set([grade]),
                expiresAt,
                deviceId,
                lastUsed,
                createdAt,
                hasUnified: false,
                hasLegacy: true,
              });
            }
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err || 'Network error');
          if (!firstException) firstException = msg;
        }
      })
    );

    const out: SubscriberRecord[] = [];
    for (const entry of byKey.values()) {
      const meta = getSubscriberMeta(entry.username, entry.licenseKey, entry.unifiedRow);
      const boundDevices =
        meta.boundDevices !== undefined
          ? meta.boundDevices
          : entry.deviceId
          ? [entry.deviceId]
          : [];
      out.push({
        username: entry.username,
        licenseKey: entry.licenseKey,
        subscribedGrades: ALL_GRADES.filter((g) => entry.grades.has(g)),
        expiresAt: entry.expiresAt,
        deviceId: boundDevices[0] || null,
        boundDevices,
        lastUsed: entry.lastUsed,
        createdAt: entry.createdAt,
        notes: meta.notes || '',
        source: entry.hasUnified && entry.hasLegacy ? 'both' : entry.hasUnified ? 'unified' : 'legacy',
        permissions: meta.permissions,
        usage: meta.usage,
      });
    }

    const sorted = out.sort((a, b) => {
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return tb - ta || a.username.localeCompare(b.username);
    });

    return {
      subscribers: sorted,
      anyQuerySucceeded,
      firstHttpStatus,
      firstErrorDetail,
      firstException,
    };
  };

  const loadAllSubscribers = async (): Promise<SubscriberRecord[]> => {
    const res = await loadAllSubscribersDetailed();
    return res.subscribers;
  };

  const fetchGradeBankRaw = async (grade: GradeId): Promise<{
    bank: QuestionBank;
    subtitle: string;
    lastUpdated: string | null;
    source: 'unified' | 'legacy' | 'empty';
  }> => {
    try {
      const uResp = await sbFetch(
        `/rest/v1/question_banks?grade=eq.${encodeURIComponent(grade)}&select=data,last_updated&limit=1`
      );
      if (uResp.ok) {
        const rows = (await uResp.json()) as Record<string, unknown>[];
        if (Array.isArray(rows) && rows.length > 0) {
          const parsed =
            typeof rows[0].data === 'string' ? JSON.parse(rows[0].data) : rows[0].data;
          if (parsed && typeof parsed === 'object' && 'questionBank' in parsed) {
            return {
              bank: (parsed as { questionBank: QuestionBank }).questionBank || {},
              subtitle:
                String((parsed as { subtitle?: string }).subtitle || '') ||
                `${GRADE_CONFIGS[grade].labelEn} Science`,
              lastUpdated: rows[0].last_updated ? String(rows[0].last_updated) : null,
              source: 'unified',
            };
          }
        }
      }
    } catch {
      // fall through
    }

    try {
      const resp = await sbFetch(
        `/rest/v1/${grade}question_bank?select=${grade}data,${grade}last_updated&order=${grade}last_updated.desc&limit=1`
      );
      if (resp.ok) {
        const rows = (await resp.json()) as Record<string, unknown>[];
        if (Array.isArray(rows) && rows.length > 0) {
          const rawData = rows[0][`${grade}data`];
          const parsed = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
          if (parsed && typeof parsed === 'object' && 'questionBank' in parsed) {
            return {
              bank: (parsed as { questionBank: QuestionBank }).questionBank || {},
              subtitle:
                String((parsed as { subtitle?: string }).subtitle || '') ||
                `${GRADE_CONFIGS[grade].labelEn} Science`,
              lastUpdated: rows[0][`${grade}last_updated`]
                ? String(rows[0][`${grade}last_updated`])
                : null,
              source: 'legacy',
            };
          }
        }
      }
    } catch {
      // empty
    }

    return {
      bank: {},
      subtitle: `${GRADE_CONFIGS[grade].labelEn} Science`,
      lastUpdated: null,
      source: 'empty',
    };
  };

  // Same-origin / CSRF header check on Admin routes
  const checkAdminOrigin = (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin) {
      try {
        const originHost = new URL(origin).host;
        const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '');
        if (reqHost && originHost !== reqHost) {
          return res.status(403).json({ error: 'Cross-origin admin request denied.' });
        }
      } catch {
        return res.status(403).json({ error: 'Invalid origin.' });
      }
    }
    return next();
  };

  const requireAdmin = (req: Request, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token || !verifyAdminToken(token)) {
      return res.status(401).json({ error: 'Admin authentication required.' });
    }
    return next();
  };

  // ===========================================================================
  // ADMIN AUTH ROUTES
  // ===========================================================================
  router.use('/admin', checkAdminOrigin);

  router.get('/admin/auth/status', (_req, res) => {
    const envPass = (process.env.ADMIN_PASSCODE || '').trim();
    const stored = readStoredAuth();
    return res.json({
      mode: envPass ? 'env' : stored ? 'claimed' : 'needs_setup',
    });
  });

  router.post('/admin/auth/bootstrap', (req, res) => {
    const envPass = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPass || readStoredAuth()) {
      return res.status(409).json({ error: 'Admin passcode is already configured.' });
    }
    const passcode = String(req.body?.passcode || '').trim();
    if (passcode.length < 4) {
      return res.status(400).json({ error: 'Passcode must be at least 4 characters.' });
    }
    writeStoredAuth(hashPasscode(passcode));
    const session = signAdminToken();
    return res.json({ ok: true, token: session.token, expiresAt: session.expiresAt });
  });

  router.post('/admin/auth/login', (req, res) => {
    const passcode = String(req.body?.passcode || '').trim();
    if (!passcode) {
      return res.status(400).json({ error: 'Passcode is required.' });
    }
    const envPass = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPass) {
      if (!timingSafeTextEqual(passcode, envPass)) {
        return res.status(401).json({ error: 'Invalid admin passcode.' });
      }
      const session = signAdminToken();
      return res.json({ ok: true, token: session.token, expiresAt: session.expiresAt });
    }
    const stored = readStoredAuth();
    if (!stored) {
      return res.status(409).json({ error: 'Admin passcode has not been set up yet.' });
    }
    if (!verifyPasscodeHash(passcode, stored)) {
      return res.status(401).json({ error: 'Invalid admin passcode.' });
    }
    const session = signAdminToken();
    return res.json({ ok: true, token: session.token, expiresAt: session.expiresAt });
  });

  router.post('/admin/auth/change-passcode', requireAdmin, (req, res) => {
    const envPass = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPass) {
      return res.status(400).json({
        error: 'Passcode is managed via ADMIN_PASSCODE environment secret.',
      });
    }
    const nextPass = String(req.body?.newPasscode || '').trim();
    if (nextPass.length < 4) {
      return res.status(400).json({ error: 'New passcode must be at least 4 characters.' });
    }
    writeStoredAuth(hashPasscode(nextPass));
    return res.json({ ok: true });
  });

  // ===========================================================================
  // PROTECTED ADMIN DATA & MANAGEMENT ROUTES
  // ===========================================================================
  router.get('/admin/overview', requireAdmin, async (_req, res) => {
    try {
      const subscribers = await loadAllSubscribers();
      const now = Date.now();

      let activeSubscribers = 0;
      let expiredSubscribers = 0;
      let suspendedSubscribers = 0;
      let boundDevices = 0;
      let totalExportsLogged = 0;
      const tierCounts: Record<PlanTier, number> = {
        eco: 0,
        basic: 0,
        plus: 0,
        ultra: 0,
        custom: 0,
      };
      const subscribersPerGrade: Record<GradeId, number> = {
        g4: 0,
        g5: 0,
        g6: 0,
        g7: 0,
        g8: 0,
        g9: 0,
        g10: 0,
      };

      for (const sub of subscribers) {
        const isExpired = Boolean(sub.expiresAt && new Date(sub.expiresAt).getTime() < now);
        if (sub.permissions.isSuspended) suspendedSubscribers++;
        else if (isExpired) expiredSubscribers++;
        else activeSubscribers++;
        const devCount = sub.boundDevices?.length ?? (sub.deviceId ? 1 : 0);
        boundDevices += devCount;
        totalExportsLogged +=
          sub.usage.pdfExportsCount + sub.usage.wordExportsCount + sub.usage.pptxExportsCount;
        const tier = sub.permissions.planTier || 'custom';
        tierCounts[tier] = (tierCounts[tier] || 0) + 1;
        for (const g of sub.subscribedGrades) {
          subscribersPerGrade[g] = (subscribersPerGrade[g] || 0) + 1;
        }
      }

      const gradeSummaries: BankGradeSummary[] = await Promise.all(
        ALL_GRADES.map(async (grade) => {
          const b = await fetchGradeBankRaw(grade);
          const stats = countBankStats(b.bank);
          return {
            grade,
            ...stats,
            lastUpdated: b.lastUpdated,
            source: b.source,
          };
        })
      );

      const totalQuestions = gradeSummaries.reduce((sum, g) => sum + g.questionsCount, 0);

      // Recent activities across grades
      const actLists = await Promise.all(
        ALL_GRADES.map(async (grade) => {
          try {
            const resp = await sbFetch(
              `/rest/v1/${grade}user_activities?select=*&order=${grade}created_at.desc&limit=10`
            );
            if (!resp.ok) return [] as AdminActivityItem[];
            const rows = (await resp.json()) as Record<string, unknown>[];
            return (Array.isArray(rows) ? rows : []).map((row) => ({
              grade,
              userId: String(row[`${grade}user_id`] || ''),
              activityType: String(row[`${grade}activity_type`] || ''),
              details:
                row[`${grade}activity_details`] && typeof row[`${grade}activity_details`] === 'object'
                  ? (row[`${grade}activity_details`] as Record<string, unknown>)
                  : {},
              deviceId: row[`${grade}device_id`] ? String(row[`${grade}device_id`]) : null,
              licenseKey: row[`${grade}license_key`] ? String(row[`${grade}license_key`]) : null,
              createdAt: String(row[`${grade}created_at`] || ''),
            }));
          } catch {
            return [] as AdminActivityItem[];
          }
        })
      );

      const recentActivities = actLists
        .flat()
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 25);

      const payload: AdminOverviewData = {
        totalSubscribers: subscribers.length,
        activeSubscribers,
        expiredSubscribers,
        suspendedSubscribers,
        boundDevices,
        totalQuestions,
        totalExportsLogged,
        tierCounts,
        gradeSummaries,
        recentActivities,
        subscribersPerGrade,
      };

      return res.json(payload);
    } catch (err) {
      console.error('[Admin Overview Error]', err);
      return res.status(500).json({ error: 'Failed to load overview.' });
    }
  });

  router.get('/admin/subscribers', requireAdmin, async (_req, res) => {
    try {
      const subscribers = await loadAllSubscribers();
      return res.json({ subscribers });
    } catch (err) {
      console.error('[Admin Subscribers Error]', err);
      return res.status(500).json({ error: 'Failed to load subscribers.' });
    }
  });

  router.post('/admin/subscribers', requireAdmin, async (req, res) => {
    try {
      const username = String(req.body?.username || '').trim();
      const licenseKey = String(req.body?.licenseKey || '').trim();
      const subscribedGrades = parseGrades(req.body?.subscribedGrades);
      const expiresAt = req.body?.expiresAt ? String(req.body.expiresAt).trim() : null;
      const notes = String(req.body?.notes || '').trim();
      const permissions = normalizePermissions(req.body?.permissions);

      if (!username || !licenseKey) {
        return res.status(400).json({ error: 'Username and license key are required.' });
      }
      if (subscribedGrades.length === 0) {
        return res.status(400).json({ error: 'Select at least one grade (g4–g10).' });
      }

      const nowIso = new Date().toISOString();

      // 1. Insert/Upsert into unified `teachers` table
      const tResp = await sbFetch('/rest/v1/teachers?on_conflict=username,license_key', {
        method: 'POST',
        headers: sbHeaders({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
        body: JSON.stringify({
          username,
          license_key: licenseKey,
          subscribed_grades: subscribedGrades,
          expires_at: expiresAt,
          created_at: nowIso,
        }),
      });

      if (!tResp.ok) {
        const errTxt = await tResp.text().catch(() => '');
        // Try plain POST if on_conflict header wasn't accepted
        await sbFetch('/rest/v1/teachers', {
          method: 'POST',
          headers: sbHeaders({ Prefer: 'return=minimal' }),
          body: JSON.stringify({
            username,
            license_key: licenseKey,
            subscribed_grades: subscribedGrades,
            expires_at: expiresAt,
            created_at: nowIso,
          }),
        }).catch(() => console.warn('[Teachers Insert]', errTxt));
      }

      // 2. Sync legacy per-grade `${grade}license` tables
      await Promise.all(
        subscribedGrades.map(async (grade) => {
          try {
            const check = await sbFetch(
              `/rest/v1/${grade}license?${grade}license_key=eq.${encodeURIComponent(licenseKey)}&select=*`
            );
            const existing = check.ok ? ((await check.json()) as unknown[]) : [];
            if (Array.isArray(existing) && existing.length > 0) {
              await sbFetch(
                `/rest/v1/${grade}license?${grade}license_key=eq.${encodeURIComponent(licenseKey)}`,
                {
                  method: 'PATCH',
                  headers: sbHeaders({ Prefer: 'return=minimal' }),
                  body: JSON.stringify({
                    [`${grade}username`]: username,
                    [`${grade}expires_at`]: expiresAt,
                  }),
                }
              );
            } else {
              await sbFetch(`/rest/v1/${grade}license`, {
                method: 'POST',
                headers: sbHeaders({ Prefer: 'return=minimal' }),
                body: JSON.stringify({
                  [`${grade}username`]: username,
                  [`${grade}license_key`]: licenseKey,
                  [`${grade}expires_at`]: expiresAt,
                }),
              });
            }
          } catch {
            // non-blocking
          }
        })
      );

      // 3. Save permissions & metadata
      await saveSubscriberMeta(username, licenseKey, {
        permissions,
        usage: { pdfExportsCount: 0, wordExportsCount: 0, pptxExportsCount: 0, lastExportAt: null },
        notes,
        boundDevices: [],
      });

      return res.json({ ok: true });
    } catch (err) {
      console.error('[Create Subscriber Error]', err);
      return res.status(500).json({ error: 'Failed to create subscriber.' });
    }
  });

  router.post('/admin/subscribers/bulk-tier', requireAdmin, async (req, res) => {
    try {
      const targetTier = normalizePlanTier(req.body?.tier);
      if (targetTier === 'custom') {
        return res.status(400).json({ error: 'Specify a preset tier (eco, basic, plus, ultra).' });
      }
      const all = await loadAllSubscribers();
      let updatedCount = 0;
      for (const sub of all) {
        const nextPerms: SubscriberPermissions = {
          ...PLAN_TIER_PRESETS[targetTier],
          isSuspended: sub.permissions.isSuspended,
          maxDevices: sub.permissions.maxDevices ?? 1,
        };
        await saveSubscriberMeta(sub.username, sub.licenseKey, {
          permissions: nextPerms,
          usage: sub.usage,
          notes: sub.notes,
          boundDevices: sub.boundDevices,
        });
        updatedCount++;
      }
      return res.json({ ok: true, tier: targetTier, updatedCount });
    } catch (err) {
      console.error('[Bulk Tier Update Error]', err);
      return res.status(500).json({ error: 'Failed to update subscribers tier.' });
    }
  });

  router.patch('/admin/subscribers/:licenseKey', requireAdmin, async (req, res) => {
    try {
      const oldLicenseKey = decodeURIComponent(req.params.licenseKey || '').trim();
      const oldUsername = String(req.body?.oldUsername || req.body?.username || '').trim();
      const newUsername = String(req.body?.username || oldUsername).trim();
      const newLicenseKey = String(req.body?.newLicenseKey || oldLicenseKey).trim();
      const subscribedGrades = parseGrades(req.body?.subscribedGrades);
      const expiresAt =
        req.body?.expiresAt === null || req.body?.expiresAt === ''
          ? null
          : req.body?.expiresAt !== undefined
          ? String(req.body.expiresAt)
          : undefined;
      const resetDevice = Boolean(req.body?.resetDevice);
      const removeDeviceId =
        typeof req.body?.removeDeviceId === 'string' ? req.body.removeDeviceId.trim() : '';
      const permissions = req.body?.permissions
        ? normalizePermissions(req.body.permissions)
        : undefined;
      const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : undefined;

      if (!oldLicenseKey || !oldUsername) {
        return res.status(400).json({ error: 'Target licenseKey and username are required.' });
      }

      const oldMeta = getSubscriberMeta(oldUsername, oldLicenseKey);
      let nextBoundDevices = oldMeta.boundDevices;
      if (resetDevice) {
        nextBoundDevices = [];
      } else if (removeDeviceId) {
        const curList = oldMeta.boundDevices || [];
        nextBoundDevices = curList.filter((d) => d !== removeDeviceId);
      }

      const patchPayload: Record<string, unknown> = {
        username: newUsername,
        license_key: newLicenseKey,
      };
      if (subscribedGrades.length > 0) patchPayload.subscribed_grades = subscribedGrades;
      if (expiresAt !== undefined) patchPayload.expires_at = expiresAt;
      if (resetDevice || removeDeviceId) {
        patchPayload.device_id = nextBoundDevices && nextBoundDevices.length > 0 ? nextBoundDevices[0] : null;
      }

      await sbFetch(
        `/rest/v1/teachers?license_key=eq.${encodeURIComponent(oldLicenseKey)}&username=eq.${encodeURIComponent(oldUsername)}`,
        {
          method: 'PATCH',
          headers: sbHeaders({ Prefer: 'return=minimal' }),
          body: JSON.stringify(patchPayload),
        }
      ).catch(() => undefined);

      // Sync legacy per-grade license tables
      const nextPrimaryDevice =
        nextBoundDevices && nextBoundDevices.length > 0 ? nextBoundDevices[0] : null;
      if (subscribedGrades.length > 0) {
        const gradeSet = new Set(subscribedGrades);
        await Promise.all(
          ALL_GRADES.map(async (grade) => {
            try {
              const check = await sbFetch(
                `/rest/v1/${grade}license?${grade}license_key=eq.${encodeURIComponent(oldLicenseKey)}&select=*`
              );
              const existing = check.ok ? ((await check.json()) as Record<string, unknown>[]) : [];
              const hasRow = Array.isArray(existing) && existing.length > 0;

              if (gradeSet.has(grade)) {
                const body: Record<string, unknown> = {
                  [`${grade}username`]: newUsername,
                  [`${grade}license_key`]: newLicenseKey,
                };
                if (expiresAt !== undefined) body[`${grade}expires_at`] = expiresAt;
                if (resetDevice || removeDeviceId) body[`${grade}device_id`] = nextPrimaryDevice;

                if (hasRow) {
                  await sbFetch(
                    `/rest/v1/${grade}license?${grade}license_key=eq.${encodeURIComponent(oldLicenseKey)}`,
                    {
                      method: 'PATCH',
                      headers: sbHeaders({ Prefer: 'return=minimal' }),
                      body: JSON.stringify(body),
                    }
                  );
                } else {
                  await sbFetch(`/rest/v1/${grade}license`, {
                    method: 'POST',
                    headers: sbHeaders({ Prefer: 'return=minimal' }),
                    body: JSON.stringify(body),
                  });
                }
              } else if (hasRow) {
                await sbFetch(
                  `/rest/v1/${grade}license?${grade}license_key=eq.${encodeURIComponent(oldLicenseKey)}`,
                  { method: 'DELETE', headers: sbHeaders() }
                );
              }
            } catch {
              // ignore non-existent grade table
            }
          })
        );
      } else if (resetDevice || removeDeviceId || expiresAt !== undefined) {
        await Promise.all(
          ALL_GRADES.map(async (grade) => {
            try {
              const body: Record<string, unknown> = {};
              if (expiresAt !== undefined) body[`${grade}expires_at`] = expiresAt;
              if (resetDevice || removeDeviceId) body[`${grade}device_id`] = nextPrimaryDevice;
              await sbFetch(
                `/rest/v1/${grade}license?${grade}license_key=eq.${encodeURIComponent(oldLicenseKey)}`,
                {
                  method: 'PATCH',
                  headers: sbHeaders({ Prefer: 'return=minimal' }),
                  body: JSON.stringify(body),
                }
              );
            } catch {
              // ignore
            }
          })
        );
      }

      // Migrate & update permissions store
      const store = readPermissionsStore();
      const oldKey = makeSubKey(oldUsername, oldLicenseKey);
      const newKey = makeSubKey(newUsername, newLicenseKey);
      if (oldKey !== newKey) delete store.records[oldKey];
      writePermissionsStore(store);

      await saveSubscriberMeta(newUsername, newLicenseKey, {
        permissions: permissions || oldMeta.permissions,
        usage: oldMeta.usage,
        notes: notes !== undefined ? notes : oldMeta.notes,
        boundDevices: nextBoundDevices,
      });

      return res.json({ ok: true, boundDevices: nextBoundDevices });
    } catch (err) {
      console.error('[Update Subscriber Error]', err);
      return res.status(500).json({ error: 'Failed to update subscriber.' });
    }
  });

  router.post('/admin/subscribers/:licenseKey/reset-usage', requireAdmin, async (req, res) => {
    try {
      const licenseKey = decodeURIComponent(req.params.licenseKey || '').trim();
      const username = String(req.body?.username || '').trim();
      if (!licenseKey || !username) {
        return res.status(400).json({ error: 'Username and license key are required.' });
      }
      const cur = getSubscriberMeta(username, licenseKey);
      await saveSubscriberMeta(username, licenseKey, {
        ...cur,
        usage: { pdfExportsCount: 0, wordExportsCount: 0, pptxExportsCount: 0, lastExportAt: null },
      });
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ error: 'Failed to reset usage.' });
    }
  });

  router.delete('/admin/subscribers/:licenseKey', requireAdmin, async (req, res) => {
    try {
      const licenseKey = decodeURIComponent(req.params.licenseKey || '').trim();
      const username = String(req.query.username || req.body?.username || '').trim();
      if (!licenseKey) {
        return res.status(400).json({ error: 'License key is required.' });
      }

      const userFilter = username ? `&username=eq.${encodeURIComponent(username)}` : '';
      await sbFetch(
        `/rest/v1/teachers?license_key=eq.${encodeURIComponent(licenseKey)}${userFilter}`,
        { method: 'DELETE', headers: sbHeaders() }
      ).catch(() => undefined);

      await Promise.all(
        ALL_GRADES.map((grade) =>
          sbFetch(
            `/rest/v1/${grade}license?${grade}license_key=eq.${encodeURIComponent(licenseKey)}`,
            { method: 'DELETE', headers: sbHeaders() }
          ).catch(() => undefined)
        )
      );

      if (username) {
        const store = readPermissionsStore();
        delete store.records[makeSubKey(username, licenseKey)];
        writePermissionsStore(store);
      }

      return res.json({ ok: true });
    } catch (err) {
      console.error('[Delete Subscriber Error]', err);
      return res.status(500).json({ error: 'Failed to delete subscriber.' });
    }
  });

  // ===========================================================================
  // ADMIN QUESTION BANK MANAGEMENT ROUTES
  // ===========================================================================
  router.get('/admin/banks/:grade', requireAdmin, async (req, res) => {
    try {
      const grade = normalizeGrade(req.params.grade);
      const data = await fetchGradeBankRaw(grade);
      return res.json({ grade, ...data });
    } catch (err) {
      console.error('[Admin Load Bank Error]', err);
      return res.status(500).json({ error: 'Failed to load question bank.' });
    }
  });

  router.put('/admin/banks/:grade', requireAdmin, async (req, res) => {
    try {
      const grade = normalizeGrade(req.params.grade);
      const incomingBank = req.body?.bank;
      const subtitle =
        String(req.body?.subtitle || '').trim() || `${GRADE_CONFIGS[grade].labelEn} Science`;

      if (!incomingBank || typeof incomingBank !== 'object' || Array.isArray(incomingBank)) {
        return res.status(400).json({ error: 'Valid questionBank object is required.' });
      }

      const nowIso = new Date().toISOString();
      const payload = {
        questionBank: incomingBank,
        subtitle,
      };

      // 1. Upsert into unified `question_banks`
      const uResp = await sbFetch('/rest/v1/question_banks?on_conflict=grade', {
        method: 'POST',
        headers: sbHeaders({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
        body: JSON.stringify({
          grade,
          grade_name: `${GRADE_CONFIGS[grade].labelEn} Science`,
          grade_name_ar: GRADE_CONFIGS[grade].labelAr,
          data: payload,
          last_updated: nowIso,
        }),
      });

      if (!uResp.ok) {
        await sbFetch(`/rest/v1/question_banks?grade=eq.${encodeURIComponent(grade)}`, {
          method: 'PATCH',
          headers: sbHeaders({ Prefer: 'return=minimal' }),
          body: JSON.stringify({ data: payload, last_updated: nowIso }),
        }).catch(() => undefined);
      }

      // 2. Sync legacy `${grade}question_bank`
      try {
        const chk = await sbFetch(
          `/rest/v1/${grade}question_bank?select=${grade}last_updated&limit=1`
        );
        const existing = chk.ok ? ((await chk.json()) as unknown[]) : [];
        if (Array.isArray(existing) && existing.length > 0) {
          await sbFetch(`/rest/v1/${grade}question_bank`, {
            method: 'PATCH',
            headers: sbHeaders({ Prefer: 'return=minimal' }),
            body: JSON.stringify({
              [`${grade}data`]: payload,
              [`${grade}last_updated`]: nowIso,
            }),
          });
        } else {
          await sbFetch(`/rest/v1/${grade}question_bank`, {
            method: 'POST',
            headers: sbHeaders({ Prefer: 'return=minimal' }),
            body: JSON.stringify({
              [`${grade}data`]: payload,
              [`${grade}last_updated`]: nowIso,
            }),
          });
        }
      } catch {
        // non-blocking
      }

      cfg.onBankUpdated(grade);
      return res.json({ ok: true, grade, lastUpdated: nowIso, ...countBankStats(incomingBank) });
    } catch (err) {
      console.error('[Admin Save Bank Error]', err);
      return res.status(500).json({ error: 'Failed to save question bank.' });
    }
  });

  // ===========================================================================
  // ADMIN ACTIVITIES LOGS
  // ===========================================================================
  router.get('/admin/activities', requireAdmin, async (req, res) => {
    try {
      const gradeParam = String(req.query.grade || 'all').toLowerCase();
      const targetGrades =
        gradeParam === 'all' ? ALL_GRADES : [normalizeGrade(gradeParam)];
      const userFilter = String(req.query.username || '').trim().toLowerCase();

      const lists = await Promise.all(
        targetGrades.map(async (grade) => {
          try {
            const resp = await sbFetch(
              `/rest/v1/${grade}user_activities?select=*&order=${grade}created_at.desc&limit=40`
            );
            if (!resp.ok) return [] as AdminActivityItem[];
            const rows = (await resp.json()) as Record<string, unknown>[];
            return (Array.isArray(rows) ? rows : []).map((row) => ({
              grade,
              userId: String(row[`${grade}user_id`] || ''),
              activityType: String(row[`${grade}activity_type`] || ''),
              details:
                row[`${grade}activity_details`] && typeof row[`${grade}activity_details`] === 'object'
                  ? (row[`${grade}activity_details`] as Record<string, unknown>)
                  : {},
              deviceId: row[`${grade}device_id`] ? String(row[`${grade}device_id`]) : null,
              licenseKey: row[`${grade}license_key`] ? String(row[`${grade}license_key`]) : null,
              createdAt: String(row[`${grade}created_at`] || ''),
            }));
          } catch {
            return [] as AdminActivityItem[];
          }
        })
      );

      let merged = lists
        .flat()
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      if (userFilter) {
        merged = merged.filter((item) => item.userId.toLowerCase().includes(userFilter));
      }

      return res.json({ activities: merged.slice(0, 120) });
    } catch {
      return res.status(500).json({ error: 'Failed to fetch activities.' });
    }
  });

  // ===========================================================================
  // SUBSCRIBER PERMISSIONS, MULTI-DEVICE SESSION & QUOTA ENFORCEMENT
  // ===========================================================================
  const syncSubscriberDevicesToDb = async (
    sub: SubscriberRecord,
    boundDevices: string[]
  ) => {
    const primaryDev = boundDevices[0] || null;
    const nowIso = new Date().toISOString();
    await saveSubscriberMeta(sub.username, sub.licenseKey, {
      permissions: sub.permissions,
      usage: sub.usage,
      notes: sub.notes,
      boundDevices,
    });
    await sbFetch(
      `/rest/v1/teachers?license_key=eq.${encodeURIComponent(sub.licenseKey)}&username=eq.${encodeURIComponent(sub.username)}`,
      {
        method: 'PATCH',
        headers: sbHeaders({ Prefer: 'return=minimal' }),
        body: JSON.stringify({ device_id: primaryDev, last_used: nowIso }),
      }
    ).catch(() => undefined);

    await Promise.all(
      sub.subscribedGrades.map((grade) =>
        sbFetch(
          `/rest/v1/${grade}license?${grade}license_key=eq.${encodeURIComponent(sub.licenseKey)}`,
          {
            method: 'PATCH',
            headers: sbHeaders({ Prefer: 'return=minimal' }),
            body: JSON.stringify({
              [`${grade}device_id`]: primaryDev,
              [`${grade}last_used`]: nowIso,
            }),
          }
        ).catch(() => undefined)
      )
    );
  };

  const resolveActiveSubscriber = async (username: string, licenseKey: string, deviceId: string) => {
    const cleanUser = username.trim();
    const cleanKey = licenseKey.trim();
    if (!cleanUser || !cleanKey) {
      return { valid: false, message: 'اسم المستخدم ومفتاح التفعيل مطلوبان.' };
    }
    if (!isSupabaseConfigured()) {
      return {
        valid: false,
        message: 'إعدادات قاعدة البيانات غير مضبوطة على السيرفر (SUPABASE_URL / SUPABASE_KEY).',
      };
    }

    const loaded = await loadAllSubscribersDetailed();
    if (!loaded.anyQuerySucceeded) {
      if (cleanSupabaseKey.startsWith('sb_publishable_')) {
        return {
          valid: false,
          message:
            'تم وضع مفتاح Publishable في SUPABASE_KEY بدلاً من Secret Key. ضع مفتاح sb_secret_... في Settings > Secrets ثم أعد المحاولة.',
        };
      }
      if (loaded.firstHttpStatus === 401 || loaded.firstHttpStatus === 403) {
        return {
          valid: false,
          message: `تعذّر المصادقة مع Supabase (كود ${loaded.firstHttpStatus}). تأكد من نسخ مفتاح Secret Key بالكامل في SUPABASE_KEY بدون مسافات أو علامات تنصيص.`,
        };
      }
      if (loaded.firstHttpStatus === 404 || loaded.firstException) {
        return {
          valid: false,
          message: `تعذّر الوصول لجداول Supabase (${loaded.firstHttpStatus || 'خطأ شبكة'}). تأكد أن SUPABASE_URL هو رابط المشروع مثل https://xxxx.supabase.co.`,
        };
      }
      return {
        valid: false,
        message: `تعذّر الاتصال بقاعدة البيانات حالياً (كود ${loaded.firstHttpStatus || 'غير معروف'}). راجع Settings > Secrets.`,
      };
    }

    const detectKeyRole = (key: string): 'sb_secret' | 'sb_publishable' | 'jwt_service_role' | 'jwt_anon' | 'other' => {
      if (key.startsWith('sb_secret_')) return 'sb_secret';
      if (key.startsWith('sb_publishable_')) return 'sb_publishable';
      if (key.startsWith('eyJ') && key.split('.').length === 3) {
        try {
          const payload = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8')) as {
            role?: string;
          };
          if (payload?.role === 'service_role') return 'jwt_service_role';
          if (payload?.role === 'anon') return 'jwt_anon';
        } catch {
          // ignore malformed jwt
        }
      }
      return 'other';
    };

    const all = loaded.subscribers;
    if (all.length === 0) {
      const role = detectKeyRole(cleanSupabaseKey);
      if (role === 'jwt_anon' || role === 'sb_publishable') {
        return {
          valid: false,
          message:
            'تم وضع مفتاح anon/publishable في SUPABASE_KEY فحظر RLS قراءة المشتركين. ضع مفتاح Secret key (يبدأ بـ sb_secret_...) في Settings > Secrets.',
        };
      }
      return {
        valid: false,
        message:
          'تم الاتصال بـ Supabase بنجاح لكن قاعدة البيانات أرجعت 0 مشتركين. تأكد من جدول teachers وجداول التراخيص.',
      };
    }

    const exactMatches = all.filter((s) => s.licenseKey.trim() === cleanKey);
    const keyMatches =
      exactMatches.length > 0
        ? exactMatches
        : all.filter((s) => s.licenseKey.trim().toLowerCase() === cleanKey.toLowerCase());
    if (keyMatches.length === 0) {
      const role = detectKeyRole(cleanSupabaseKey);
      if (role === 'jwt_anon' || role === 'sb_publishable') {
        return {
          valid: false,
          message:
            'مفتاح التفعيل غير موجود — تنبيه: SUPABASE_KEY المضبوط هو مفتاح anon/publishable، ولو فعّلت RLS على جدول teachers لن يُقرأ إلا بمفتاح sb_secret_...',
        };
      }
      return { valid: false, message: 'مفتاح التفعيل غير صحيح.' };
    }
    const match = keyMatches.find((s) => s.username.trim().toLowerCase() === cleanUser.toLowerCase());
    if (!match) {
      return { valid: false, message: 'مفتاح التفعيل غير مرتبط باسم المستخدم هذا.' };
    }
    if (match.permissions.isSuspended) {
      return {
        valid: false,
        suspended: true,
        message: 'تم إيقاف هذا الاشتراك مؤقتاً من قِبل الإدارة.',
      };
    }
    if (match.expiresAt && new Date() > new Date(match.expiresAt)) {
      return {
        valid: false,
        expired: true,
        message: 'انتهت مدة هذا الاشتراك. تواصل مع الإدارة للتجديد.',
      };
    }

    const bound = normalizeDeviceList(match.boundDevices || (match.deviceId ? [match.deviceId] : []));
    const maxDev = match.permissions.maxDevices;
    const isKnownDevice = deviceId ? bound.includes(deviceId) : true;
    if (deviceId && !isKnownDevice && maxDev !== null && bound.length >= maxDev) {
      return {
        valid: false,
        deviceLimitReached: true,
        message: `تم الوصول للحد الأقصى للأجهزة المسموح بها لهذا الحساب (${bound.length}/${maxDev}). تواصل مع الإدارة لفك ربط جهاز أو زيادة الحد.`,
      };
    }
    return { valid: true, subscriber: match, boundDevices: bound, isKnownDevice };
  };

  router.post('/subscriber/login', async (req, res) => {
    try {
      const username = String(req.body?.username || '').trim();
      const licenseKey = String(req.body?.licenseKey || '').trim();
      const deviceId = String(req.body?.deviceId || '').trim();

      const resolved = await resolveActiveSubscriber(username, licenseKey, deviceId);
      if (!resolved.valid || !resolved.subscriber) {
        return res.json({
          valid: false,
          suspended: Boolean(resolved.suspended),
          expired: Boolean(resolved.expired),
          deviceLimitReached: Boolean(resolved.deviceLimitReached),
          message: resolved.message || 'Unauthorized',
        });
      }

      const nextBound = [...(resolved.boundDevices || [])];
      if (deviceId && !nextBound.includes(deviceId)) {
        nextBound.push(deviceId);
        await syncSubscriberDevicesToDb(resolved.subscriber, nextBound);
      }

      const token = signSubscriberToken({
        username: resolved.subscriber.username,
        licenseKey: resolved.subscriber.licenseKey,
        deviceId,
        allowAiChat: resolved.subscriber.permissions.allowAiChat,
        subscribedGrades: resolved.subscriber.subscribedGrades,
      });

      return res.json({
        valid: true,
        token,
        allowedGrades: resolved.subscriber.subscribedGrades,
        canonicalUsername: resolved.subscriber.username,
        expiresAt: resolved.subscriber.expiresAt,
        permissions: resolved.subscriber.permissions,
        usage: resolved.subscriber.usage,
        boundDevices: nextBound,
      });
    } catch {
      return res.status(500).json({ valid: false, message: 'Failed to sign in subscriber.' });
    }
  });

  router.post('/subscriber/logout-device', async (req, res) => {
    try {
      const username = String(req.body?.username || '').trim();
      const licenseKey = String(req.body?.licenseKey || '').trim();
      const deviceId = String(req.body?.deviceId || '').trim();
      if (!username || !licenseKey || !deviceId) {
        return res.json({ ok: true });
      }
      const all = await loadAllSubscribers();
      const match = all.find(
        (s) => s.licenseKey === licenseKey && s.username.toLowerCase() === username.toLowerCase()
      );
      if (match) {
        const cur = normalizeDeviceList(match.boundDevices || (match.deviceId ? [match.deviceId] : []));
        const filtered = cur.filter((d) => d !== deviceId);
        if (filtered.length !== cur.length) {
          await syncSubscriberDevicesToDb(match, filtered);
        }
      }
      return res.json({ ok: true });
    } catch {
      return res.json({ ok: false });
    }
  });

  router.post('/subscriber/permissions', async (req, res) => {
    try {
      const username = String(req.body?.username || '').trim();
      const licenseKey = String(req.body?.licenseKey || '').trim();
      const deviceId = String(req.body?.deviceId || '').trim();

      const resolved = await resolveActiveSubscriber(username, licenseKey, deviceId);
      if (!resolved.valid || !resolved.subscriber) {
        return res.json({
          valid: false,
          suspended: Boolean(resolved.suspended),
          expired: Boolean(resolved.expired),
          deviceLimitReached: Boolean(resolved.deviceLimitReached),
          message: resolved.message || 'Unauthorized',
        });
      }

      const nextBound = [...(resolved.boundDevices || [])];
      if (deviceId && !nextBound.includes(deviceId)) {
        nextBound.push(deviceId);
        await syncSubscriberDevicesToDb(resolved.subscriber, nextBound);
      }

      const token = signSubscriberToken({
        username: resolved.subscriber.username,
        licenseKey: resolved.subscriber.licenseKey,
        deviceId,
        allowAiChat: resolved.subscriber.permissions.allowAiChat,
        subscribedGrades: resolved.subscriber.subscribedGrades,
      });

      return res.json({
        valid: true,
        token,
        allowedGrades: resolved.subscriber.subscribedGrades,
        canonicalUsername: resolved.subscriber.username,
        expiresAt: resolved.subscriber.expiresAt,
        permissions: resolved.subscriber.permissions,
        usage: resolved.subscriber.usage,
        boundDevices: nextBound,
      });
    } catch {
      return res.status(500).json({ valid: false, message: 'Failed to verify subscriber.' });
    }
  });

  router.post('/subscriber/track-export', async (req, res) => {
    try {
      const username = String(req.body?.username || '').trim();
      const licenseKey = String(req.body?.licenseKey || '').trim();
      const deviceId = String(req.body?.deviceId || '').trim();
      const format = String(req.body?.format || '').trim().toLowerCase();
      const exportKind = String(req.body?.exportKind || 'exam').trim().toLowerCase();
      const countValue = Number(req.body?.countValue) || 1;
      const editionMode = req.body?.editionMode === 'revision' ? 'revision' : 'exam';
      const questionCount = Number(req.body?.questionCount) || 0;

      if (!['pdf', 'docx', 'pptx'].includes(format)) {
        return res.status(400).json({ error: 'Invalid export format.' });
      }

      const resolved = await resolveActiveSubscriber(username, licenseKey, deviceId);
      if (!resolved.valid || !resolved.subscriber) {
        return res.status(403).json({
          errorCode: 'SUBSCRIPTION_BLOCKED',
          messageAr: resolved.message || 'الاشتراك غير نشط.',
          messageEn: resolved.message || 'Subscription inactive.',
        });
      }

      const sub = resolved.subscriber;
      const p = sub.permissions;
      const u = { ...sub.usage };

      const activeQuestionLimit =
        editionMode === 'revision' ? p.revisionMaxQuestions : p.examMaxQuestions;
      if (activeQuestionLimit !== null && questionCount > activeQuestionLimit) {
        const modeAr = editionMode === 'revision' ? 'المراجعة' : 'الامتحان';
        const modeEn = editionMode === 'revision' ? 'revision' : 'exam';
        return res.status(403).json({
          errorCode: 'LIMIT_EXCEEDED',
          messageAr: `لقد تجاوزت الحد المسموح لعدد الأسئلة في ${modeAr} (الحد الأقصى لباقتك: ${activeQuestionLimit} سؤال، الحالي: ${questionCount} سؤال).`,
          messageEn: `You exceeded the allowed ${modeEn} question limit (${activeQuestionLimit} max, ${questionCount} selected).`,
        });
      }

      if (format === 'pdf') {
        if (!p.allowPdf) {
          return res.status(403).json({
            errorCode: 'PERMISSION_DENIED',
            messageAr: 'تصدير PDF غير مسموح في باقتك الحالية.',
            messageEn: 'PDF export is disabled for your account.',
          });
        }
        if (exportKind !== 'exam' && !p.allowAnswerKey) {
          return res.status(403).json({
            errorCode: 'PERMISSION_DENIED',
            messageAr: 'نموذج الإجابة غير متاح في باقة Eco الاقتصادية.',
            messageEn: 'Answer Key export is not included in the Eco plan.',
          });
        }
        if (p.pdfMaxPagesPerFile !== null && countValue > p.pdfMaxPagesPerFile) {
          return res.status(403).json({
            errorCode: 'LIMIT_EXCEEDED',
            messageAr: `لقد تجاوزت الحد المسموح لصفحات PDF (الحد الأقصى: ${p.pdfMaxPagesPerFile} صفحة، الملف الحالي: ${countValue} صفحة).`,
            messageEn: `You exceeded the allowed PDF page limit (max ${p.pdfMaxPagesPerFile} pages, current ${countValue}).`,
          });
        }
        if (p.pdfMaxExports !== null && u.pdfExportsCount >= p.pdfMaxExports) {
          return res.status(403).json({
            errorCode: 'LIMIT_EXCEEDED',
            messageAr: `لقد تجاوزت الحد المسموح لعدد ملفات PDF (${p.pdfMaxExports} ملف).`,
            messageEn: `You exceeded the allowed PDF exports quota (${p.pdfMaxExports} files).`,
          });
        }
        u.pdfExportsCount += 1;
      } else if (format === 'docx') {
        if (!p.allowWord) {
          return res.status(403).json({
            errorCode: 'PERMISSION_DENIED',
            messageAr: 'تصدير Word غير مسموح في باقتك الحالية.',
            messageEn: 'Word export is disabled for your account.',
          });
        }
        if (p.wordMaxPagesPerFile !== null && countValue > p.wordMaxPagesPerFile) {
          return res.status(403).json({
            errorCode: 'LIMIT_EXCEEDED',
            messageAr: `لقد تجاوزت الحد المسموح لصفحات Word (الحد الأقصى: ${p.wordMaxPagesPerFile} صفحة، الملف الحالي: ${countValue} صفحة).`,
            messageEn: `You exceeded the allowed Word page limit (max ${p.wordMaxPagesPerFile} pages, current ${countValue}).`,
          });
        }
        if (p.wordMaxExports !== null && u.wordExportsCount >= p.wordMaxExports) {
          return res.status(403).json({
            errorCode: 'LIMIT_EXCEEDED',
            messageAr: `لقد تجاوزت الحد المسموح لعدد ملفات Word (${p.wordMaxExports} ملف).`,
            messageEn: `You exceeded the allowed Word exports quota (${p.wordMaxExports} files).`,
          });
        }
        u.wordExportsCount += 1;
      } else if (format === 'pptx') {
        if (!p.allowPptx) {
          return res.status(403).json({
            errorCode: 'PERMISSION_DENIED',
            messageAr: 'تصدير PowerPoint غير مسموح في باقتك الحالية.',
            messageEn: 'PowerPoint export is disabled for your account.',
          });
        }
        if (p.pptxMaxSlidesPerFile !== null && countValue > p.pptxMaxSlidesPerFile) {
          return res.status(403).json({
            errorCode: 'LIMIT_EXCEEDED',
            messageAr: `لقد تجاوزت الحد المسموح لشرائح PowerPoint (الحد الأقصى: ${p.pptxMaxSlidesPerFile} شريحة، العرض الحالي: ${countValue} شريحة).`,
            messageEn: `You exceeded the allowed PowerPoint slide limit (max ${p.pptxMaxSlidesPerFile} slides, current ${countValue}).`,
          });
        }
        if (p.pptxMaxExports !== null && u.pptxExportsCount >= p.pptxMaxExports) {
          return res.status(403).json({
            errorCode: 'LIMIT_EXCEEDED',
            messageAr: `لقد تجاوزت الحد المسموح لعدد عروض PowerPoint (${p.pptxMaxExports} عرض).`,
            messageEn: `You exceeded the allowed PowerPoint exports quota (${p.pptxMaxExports} decks).`,
          });
        }
        u.pptxExportsCount += 1;
      }

      u.lastExportAt = new Date().toISOString();
      await saveSubscriberMeta(sub.username, sub.licenseKey, {
        permissions: p,
        usage: u,
        notes: sub.notes,
      });

      return res.json({ ok: true, usage: u });
    } catch {
      return res.status(500).json({ error: 'Failed to track export.' });
    }
  });

  // Helper to verify subscriber Bearer token (and confirm active subscription in DB)
  const authenticateSubscriberRequest = async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!bearer) {
      res.status(401).json({ error: 'Subscriber authorization token required.' });
      return null;
    }
    const claims = verifySubscriberToken(bearer);
    if (!claims) {
      res.status(401).json({ error: 'Invalid or expired subscriber session token.' });
      return null;
    }
    const resolved = await resolveActiveSubscriber(
      claims.username,
      claims.licenseKey,
      claims.deviceId
    );
    if (!resolved.valid || !resolved.subscriber) {
      res.status(403).json({ error: resolved.message || 'Subscription inactive.' });
      return null;
    }
    return resolved.subscriber;
  };

  // Load Question Bank (Demo receives G7 Lesson 1 only; active subscribers receive subscribed grade banks)
  router.post('/subscriber/bank', async (req, res) => {
    try {
      const isDemo = Boolean(req.body?.isDemo);
      if (isDemo) {
        const raw = await fetchGradeBankRaw('g7');
        const restricted = restrictBankToFirstLessonServer(raw.bank);
        return res.json({
          bank: restricted,
          subtitle: raw.subtitle,
          lastUpdated: raw.lastUpdated || new Date().toLocaleDateString(),
          source: raw.source === 'empty' ? 'embedded' : 'supabase',
        });
      }

      const sub = await authenticateSubscriberRequest(req, res);
      if (!sub) return;

      const grade = normalizeGrade(req.body?.grade);
      if (!sub.subscribedGrades.includes(grade)) {
        return res.status(403).json({ error: 'Grade not included in subscription.' });
      }

      const raw = await fetchGradeBankRaw(grade);
      return res.json({
        bank: raw.bank,
        subtitle: raw.subtitle,
        lastUpdated: raw.lastUpdated || new Date().toLocaleDateString(),
        source: raw.source === 'empty' ? 'embedded' : 'supabase',
      });
    } catch {
      return res.status(500).json({ error: 'Failed to load question bank.' });
    }
  });

  router.post('/subscriber/activity', async (req, res) => {
    try {
      const sub = await authenticateSubscriberRequest(req, res);
      if (!sub) return;

      const grade = normalizeGrade(req.body?.grade);
      const activityType = String(req.body?.activityType || '').trim().slice(0, 80);
      const deviceId = String(req.body?.deviceId || '').trim().slice(0, 120);
      const details =
        req.body?.details && typeof req.body.details === 'object' ? req.body.details : {};
      if (!activityType) {
        return res.json({ ok: true });
      }

      await sbFetch(`/rest/v1/${grade}user_activities`, {
        method: 'POST',
        headers: sbHeaders({ Prefer: 'return=minimal' }),
        body: JSON.stringify({
          [`${grade}user_id`]: sub.username,
          [`${grade}activity_type`]: activityType,
          [`${grade}activity_details`]: details,
          [`${grade}device_id`]: deviceId || sub.deviceId || 'web',
          [`${grade}license_key`]: sub.licenseKey,
          [`${grade}ip_address`]: String(req.headers['x-forwarded-for'] || req.ip || 'server').slice(0, 80),
          [`${grade}user_agent`]: String(req.headers['user-agent'] || '').slice(0, 250),
          [`${grade}created_at`]: new Date().toISOString(),
        }),
      }).catch(() => undefined);

      return res.json({ ok: true });
    } catch {
      return res.json({ ok: false });
    }
  });

  router.post('/subscriber/custom-questions/load', async (req, res) => {
    try {
      const sub = await authenticateSubscriberRequest(req, res);
      if (!sub) return;
      const grade = normalizeGrade(req.body?.grade);
      if (!sub.subscribedGrades.includes(grade)) {
        return res.status(403).json({ error: 'Grade not included in subscription.' });
      }

      const resp = await sbFetch(
        `/rest/v1/${grade}custom_questions?${grade}user_id=eq.${encodeURIComponent(sub.username)}&select=*`
      );
      if (!resp.ok) {
        return res.status(502).json({ error: 'Failed to load custom questions.' });
      }
      const data = (await resp.json()) as Record<string, unknown>[];
      let questions: unknown[] = [];
      if (Array.isArray(data) && data.length > 0) {
        const col = data[0][`${grade}questions`];
        questions = Array.isArray(col) ? col : [];
      } else {
        await sbFetch(`/rest/v1/${grade}custom_questions`, {
          method: 'POST',
          headers: sbHeaders(),
          body: JSON.stringify({ [`${grade}user_id`]: sub.username, [`${grade}questions`]: [] }),
        }).catch(() => undefined);
      }
      return res.json({ questions });
    } catch {
      return res.status(500).json({ error: 'Failed to load custom questions.' });
    }
  });

  router.post('/subscriber/custom-questions/save', async (req, res) => {
    try {
      const sub = await authenticateSubscriberRequest(req, res);
      if (!sub) return;
      if (!sub.permissions.allowCustomQuestions) {
        return res.status(403).json({ error: 'Custom questions are disabled for your plan.' });
      }
      const grade = normalizeGrade(req.body?.grade);
      if (!sub.subscribedGrades.includes(grade)) {
        return res.status(403).json({ error: 'Grade not included in subscription.' });
      }
      const questions = Array.isArray(req.body?.questions) ? req.body.questions : null;
      if (!questions) {
        return res.status(400).json({ error: 'Questions array is required.' });
      }

      const resp = await sbFetch(
        `/rest/v1/${grade}custom_questions?${grade}user_id=eq.${encodeURIComponent(sub.username)}`,
        {
          method: 'PATCH',
          headers: sbHeaders({ Prefer: 'return=representation' }),
          body: JSON.stringify({
            [`${grade}questions`]: questions,
            [`${grade}updated_at`]: new Date().toISOString(),
          }),
        }
      );
      if (resp.ok) {
        const updated = (await resp.json().catch(() => [])) as unknown[];
        if (Array.isArray(updated) && updated.length === 0) {
          const ins = await sbFetch(`/rest/v1/${grade}custom_questions`, {
            method: 'POST',
            headers: sbHeaders(),
            body: JSON.stringify({
              [`${grade}user_id`]: sub.username,
              [`${grade}questions`]: questions,
              [`${grade}updated_at`]: new Date().toISOString(),
            }),
          });
          return res.json({ ok: ins.ok });
        }
        return res.json({ ok: true });
      }
      return res.status(502).json({ error: 'Failed to save custom questions.' });
    } catch {
      return res.status(500).json({ error: 'Failed to save custom questions.' });
    }
  });

  router.post('/subscriber/history/load', async (req, res) => {
    try {
      const sub = await authenticateSubscriberRequest(req, res);
      if (!sub) return;
      const grade = normalizeGrade(req.body?.grade);
      if (!sub.subscribedGrades.includes(grade)) {
        return res.status(403).json({ error: 'Grade not included in subscription.' });
      }

      const resp = await sbFetch(
        `/rest/v1/${grade}exam_history?${grade}user_id=eq.${encodeURIComponent(sub.username)}&order=${grade}created_at.desc&limit=15`
      );
      if (!resp.ok) {
        return res.status(502).json({ error: 'Failed to load exam history.' });
      }
      const data = (await resp.json()) as Record<string, unknown>[];
      const entries = (Array.isArray(data) ? data : [])
        .map((row) => row[`${grade}history`])
        .filter((e) => Boolean(e && typeof e === 'object' && 'id' in (e as object)));
      return res.json({ entries });
    } catch {
      return res.status(500).json({ error: 'Failed to load exam history.' });
    }
  });

  router.post('/subscriber/history/add', async (req, res) => {
    try {
      const sub = await authenticateSubscriberRequest(req, res);
      if (!sub) return;
      if (!sub.permissions.allowHistory) {
        return res.status(403).json({ error: 'History archive is disabled for your plan.' });
      }
      const grade = normalizeGrade(req.body?.grade);
      if (!sub.subscribedGrades.includes(grade)) {
        return res.status(403).json({ error: 'Grade not included in subscription.' });
      }
      const entry = req.body?.entry;
      if (!entry || typeof entry !== 'object') {
        return res.status(400).json({ error: 'Valid history entry is required.' });
      }

      const resp = await sbFetch(`/rest/v1/${grade}exam_history`, {
        method: 'POST',
        headers: sbHeaders(),
        body: JSON.stringify({
          [`${grade}user_id`]: sub.username,
          [`${grade}history`]: entry,
          [`${grade}created_at`]: new Date().toISOString(),
        }),
      });
      return res.json({ ok: resp.ok });
    } catch {
      return res.status(500).json({ error: 'Failed to save history entry.' });
    }
  });

  router.post('/subscriber/history/clear', async (req, res) => {
    try {
      const sub = await authenticateSubscriberRequest(req, res);
      if (!sub) return;
      const grade = normalizeGrade(req.body?.grade);
      if (!sub.subscribedGrades.includes(grade)) {
        return res.status(403).json({ error: 'Grade not included in subscription.' });
      }

      const resp = await sbFetch(
        `/rest/v1/${grade}exam_history?${grade}user_id=eq.${encodeURIComponent(sub.username)}`,
        { method: 'DELETE' }
      );
      return res.json({ ok: resp.ok });
    } catch {
      return res.status(500).json({ error: 'Failed to clear exam history.' });
    }
  });

  return router;
}
