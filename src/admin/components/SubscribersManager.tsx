import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  KeyRound,
  Leaf,
  PauseCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  Shield,
  ShieldAlert,
  Sliders,
  Smartphone,
  Sparkles,
  Table2,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import { PlanComparisonTable } from '../../components/PlanComparisonTable';
import {
  DEFAULT_SUBSCRIBER_PERMISSIONS,
  PLAN_TIER_META,
  PLAN_TIER_PRESETS,
  PlanTier,
  SubscriberPermissions,
  SubscriberRecord,
} from '../../types/admin';
import { ALL_GRADES, GRADE_CONFIGS, GradeId } from '../../types/exam';
import { adminApi } from '../adminApi';

interface SubscribersManagerProps {
  lang: 'ar' | 'en';
  subscribers: SubscriberRecord[];
  loading: boolean;
  initialTierFilter?: PlanTier | 'all';
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onUnauthorized: () => void;
}

type FilterTab = 'all' | 'active' | 'expired' | 'suspended' | 'bound';

const TIER_ICONS: Record<PlanTier, React.ComponentType<{ className?: string }>> = {
  eco: Leaf,
  basic: Shield,
  plus: Sparkles,
  ultra: Crown,
  custom: Sliders,
};

const TIER_BADGE_STYLES: Record<PlanTier, string> = {
  eco:
    'border-teal-500/35 bg-teal-500/10 text-teal-700 dark:text-teal-300',
  basic:
    'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
  plus:
    'border-violet-500/35 bg-violet-500/10 text-violet-700 dark:text-violet-300',
  ultra:
    'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  custom:
    'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300',
};

const TIER_CARD_ACTIVE: Record<PlanTier, string> = {
  eco: 'border-teal-500 bg-teal-500/8 shadow-sm shadow-teal-500/15',
  basic: 'border-sky-500 bg-sky-500/8 shadow-sm shadow-sky-500/15',
  plus: 'border-violet-500 bg-violet-500/8 shadow-sm shadow-violet-500/15',
  ultra: 'border-emerald-500 bg-emerald-500/8 shadow-sm shadow-emerald-500/15',
  custom: 'border-amber-500 bg-amber-500/8 shadow-sm shadow-amber-500/15',
};

function generateLicenseCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seg = (len: number) =>
    Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `SCI-${seg(4)}-${seg(4)}-${seg(4)}`;
}

function toDateInputValue(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(23, 59, 59, 0);
  return d.toISOString();
}

export const SubscribersManager: React.FC<SubscribersManagerProps> = ({
  lang,
  subscribers,
  loading,
  initialTierFilter = 'all',
  onRefresh,
  onNotify,
  onUnauthorized,
}) => {
  const [search, setSearch] = useState('');
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [tierFilter, setTierFilter] = useState<PlanTier | 'all'>(initialTierFilter);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<SubscriberRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [switchingTierKey, setSwitchingTierKey] = useState<string | null>(null);
  const [bulkUpgrading, setBulkUpgrading] = useState(false);
  const [deviceActionBusy, setDeviceActionBusy] = useState<string | null>(null);
  const [showPlanCompare, setShowPlanCompare] = useState(false);

  // Drawer / Modal state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingTarget, setEditingTarget] = useState<SubscriberRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [resettingUsage, setResettingUsage] = useState(false);
  const [autoSwitchedCustom, setAutoSwitchedCustom] = useState(false);

  // Form state
  const [username, setUsername] = useState('');
  const [licenseKey, setLicenseKey] = useState('');
  const [subscribedGrades, setSubscribedGrades] = useState<GradeId[]>(['g4']);
  const [expiresDate, setExpiresDate] = useState('');
  const [notes, setNotes] = useState('');
  const [permissions, setPermissions] = useState<SubscriberPermissions>({
    ...PLAN_TIER_PRESETS.basic,
    isSuspended: false,
  });

  useEffect(() => {
    setTierFilter(initialTierFilter);
  }, [initialTierFilter]);

  const nowMs = Date.now();

  const getStatus = (sub: SubscriberRecord): 'suspended' | 'expired' | 'active' => {
    if (sub.permissions.isSuspended) return 'suspended';
    if (sub.expiresAt && new Date(sub.expiresAt).getTime() < nowMs) return 'expired';
    return 'active';
  };

  const getBoundList = (sub: SubscriberRecord): string[] => {
    if (Array.isArray(sub.boundDevices) && sub.boundDevices.length > 0) return sub.boundDevices;
    return sub.deviceId ? [sub.deviceId] : [];
  };

  const tierCounts = useMemo(() => {
    const map: Record<PlanTier, number> = { eco: 0, basic: 0, plus: 0, ultra: 0, custom: 0 };
    for (const s of subscribers) {
      const t = s.permissions.planTier || 'custom';
      map[t] = (map[t] || 0) + 1;
    }
    return map;
  }, [subscribers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subscribers.filter((sub) => {
      const tier = sub.permissions.planTier || 'custom';
      if (tierFilter !== 'all' && tier !== tierFilter) return false;

      const st = getStatus(sub);
      const boundCount = getBoundList(sub).length;
      if (filterTab === 'active' && st !== 'active') return false;
      if (filterTab === 'expired' && st !== 'expired') return false;
      if (filterTab === 'suspended' && st !== 'suspended') return false;
      if (filterTab === 'bound' && boundCount === 0) return false;
      if (!q) return true;
      return (
        sub.username.toLowerCase().includes(q) ||
        sub.licenseKey.toLowerCase().includes(q) ||
        sub.notes.toLowerCase().includes(q) ||
        tier.includes(q) ||
        sub.subscribedGrades.some((g) => g.includes(q))
      );
    });
  }, [subscribers, search, filterTab, tierFilter, nowMs]);

  const counts = useMemo(() => {
    let active = 0;
    let expired = 0;
    let suspended = 0;
    let bound = 0;
    for (const s of subscribers) {
      if (tierFilter !== 'all' && (s.permissions.planTier || 'custom') !== tierFilter) continue;
      const st = getStatus(s);
      if (st === 'active') active++;
      else if (st === 'expired') expired++;
      else suspended++;
      if (getBoundList(s).length > 0) bound++;
    }
    const baseTotal = tierFilter === 'all' ? subscribers.length : active + expired + suspended;
    return { all: baseTotal, active, expired, suspended, bound };
  }, [subscribers, tierFilter, nowMs]);

  const openCreateModal = (presetTier: PlanTier = tierFilter === 'all' ? 'basic' : tierFilter) => {
    setEditingTarget(null);
    setUsername('');
    setLicenseKey(generateLicenseCode());
    setSubscribedGrades(['g4']);
    setExpiresDate(toDateInputValue(addDaysIso(30)));
    setNotes('');
    setAutoSwitchedCustom(false);
    if (presetTier !== 'custom') {
      setPermissions({ ...PLAN_TIER_PRESETS[presetTier], isSuspended: false });
    } else {
      setPermissions({ ...DEFAULT_SUBSCRIBER_PERMISSIONS, planTier: 'custom', isSuspended: false });
    }
    setDrawerOpen(true);
  };

  const openEditModal = (sub: SubscriberRecord) => {
    setEditingTarget(sub);
    setUsername(sub.username);
    setLicenseKey(sub.licenseKey);
    setSubscribedGrades(sub.subscribedGrades.length ? [...sub.subscribedGrades] : ['g4']);
    setExpiresDate(toDateInputValue(sub.expiresAt));
    setNotes(sub.notes || '');
    setAutoSwitchedCustom(false);
    setPermissions({ ...sub.permissions });
    setDrawerOpen(true);
  };

  const selectDrawerTier = (tier: PlanTier) => {
    setAutoSwitchedCustom(false);
    if (tier === 'custom') {
      setPermissions((prev) => ({ ...prev, planTier: 'custom' }));
      return;
    }
    setPermissions((prev) => ({
      ...PLAN_TIER_PRESETS[tier],
      maxDevices: prev.maxDevices === undefined ? PLAN_TIER_PRESETS[tier].maxDevices : prev.maxDevices,
      isSuspended: prev.isSuspended,
    }));
  };

  const updateCustomField = (patch: Partial<SubscriberPermissions>) => {
    setPermissions((prev) => {
      const switchedFromPreset = prev.planTier !== 'custom';
      if (switchedFromPreset) {
        setAutoSwitchedCustom(true);
      }
      return {
        ...prev,
        ...patch,
        planTier: 'custom',
      };
    });
  };

  const toggleGrade = (g: GradeId) => {
    setSubscribedGrades((prev) =>
      prev.includes(g) ? prev.filter((item) => item !== g) : [...prev, g]
    );
  };

  const applyDurationPreset = (days: number | null) => {
    if (days === null) {
      setExpiresDate('');
      return;
    }
    const base =
      expiresDate && new Date(expiresDate).getTime() > Date.now()
        ? new Date(expiresDate)
        : new Date();
    base.setDate(base.getDate() + days);
    setExpiresDate(base.toISOString().slice(0, 10));
  };

  const setNumLimit = (field: keyof SubscriberPermissions, raw: string) => {
    const trimmed = raw.trim();
    const val = trimmed === '' ? null : Math.max(1, Math.floor(Number(trimmed) || 0));
    updateCustomField({
      [field]: val && val > 0 ? val : null,
    } as Partial<SubscriberPermissions>);
  };

  const handleSaveSubscriber = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUser = username.trim();
    const cleanKey = licenseKey.trim();
    if (!cleanUser || !cleanKey) {
      onNotify(
        lang === 'ar'
          ? 'اسم المستخدم ومفتاح الترخيص مطلوبان.'
          : 'Username and license key are required.',
        'error'
      );
      return;
    }
    if (subscribedGrades.length === 0) {
      onNotify(
        lang === 'ar' ? 'اختر مرحلة دراسية واحدة على الأقل.' : 'Select at least one grade.',
        'error'
      );
      return;
    }

    const expiresAtIso = expiresDate ? `${expiresDate}T23:59:59.000Z` : null;

    setSaving(true);
    try {
      if (editingTarget) {
        await adminApi.updateSubscriber(
          editingTarget.licenseKey,
          {
            oldUsername: editingTarget.username,
            username: cleanUser,
            newLicenseKey: cleanKey,
            subscribedGrades,
            expiresAt: expiresAtIso,
            notes,
            permissions,
          },
          onUnauthorized
        );
        onNotify(
          lang === 'ar' ? `تم تحديث بيانات ${cleanUser} بنجاح.` : `Updated ${cleanUser}.`,
          'success'
        );
      } else {
        await adminApi.createSubscriber(
          {
            username: cleanUser,
            licenseKey: cleanKey,
            subscribedGrades,
            expiresAt: expiresAtIso,
            notes,
            permissions,
          },
          onUnauthorized
        );
        onNotify(
          lang === 'ar' ? `تمت إضافة المشترك ${cleanUser} بنجاح.` : `Added subscriber ${cleanUser}.`,
          'success'
        );
      }
      setDrawerOpen(false);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickTierChange = async (sub: SubscriberRecord, nextTier: PlanTier) => {
    const rowKey = `${sub.username}::${sub.licenseKey}`;
    if (nextTier === 'custom') {
      openEditModal({
        ...sub,
        permissions: { ...sub.permissions, planTier: 'custom' },
      });
      return;
    }
    setSwitchingTierKey(rowKey);
    try {
      const nextPerms: SubscriberPermissions = {
        ...PLAN_TIER_PRESETS[nextTier],
        maxDevices: sub.permissions.maxDevices ?? PLAN_TIER_PRESETS[nextTier].maxDevices,
        isSuspended: sub.permissions.isSuspended,
      };
      await adminApi.updateSubscriber(
        sub.licenseKey,
        {
          oldUsername: sub.username,
          permissions: nextPerms,
        },
        onUnauthorized
      );
      onNotify(
        lang === 'ar'
          ? `تم تحويل ${sub.username} إلى باقة ${nextTier.toUpperCase()}.`
          : `Switched ${sub.username} to ${nextTier.toUpperCase()} tier.`,
        'success'
      );
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to change tier', 'error');
    } finally {
      setSwitchingTierKey(null);
    }
  };

  const handleBulkUpgradeUltra = async () => {
    setBulkUpgrading(true);
    try {
      const res = await adminApi.bulkUpdateTier('ultra', onUnauthorized);
      onNotify(
        lang === 'ar'
          ? `تمت ترقية جميع المشتركين (${res.updatedCount}) إلى باقة Ultra بنجاح.`
          : `Migrated all ${res.updatedCount} subscribers to Ultra tier.`,
        'success'
      );
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Bulk upgrade failed', 'error');
    } finally {
      setBulkUpgrading(false);
    }
  };

  const handleUnbindDevice = async (sub: SubscriberRecord, specificDeviceId?: string) => {
    setDeviceActionBusy(specificDeviceId || '__all__');
    try {
      await adminApi.updateSubscriber(
        sub.licenseKey,
        specificDeviceId
          ? { oldUsername: sub.username, removeDeviceId: specificDeviceId }
          : { oldUsername: sub.username, resetDevice: true },
        onUnauthorized
      );
      if (editingTarget && editingTarget.licenseKey === sub.licenseKey) {
        const cur = getBoundList(editingTarget);
        const nextBound = specificDeviceId ? cur.filter((d) => d !== specificDeviceId) : [];
        setEditingTarget({
          ...editingTarget,
          deviceId: nextBound[0] || null,
          boundDevices: nextBound,
        });
      }
      onNotify(
        specificDeviceId
          ? lang === 'ar'
            ? `تم فك ارتباط الجهاز ${specificDeviceId} من حساب ${sub.username}.`
            : `Removed device ${specificDeviceId} from ${sub.username}.`
          : lang === 'ar'
          ? `تم فك ارتباط جميع الأجهزة للمشترك ${sub.username}.`
          : `All devices unbound for ${sub.username}.`,
        'success'
      );
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to unbind device', 'error');
    } finally {
      setDeviceActionBusy(null);
    }
  };

  const handleQuickSuspend = async (sub: SubscriberRecord) => {
    const nextSuspended = !sub.permissions.isSuspended;
    try {
      await adminApi.updateSubscriber(
        sub.licenseKey,
        {
          oldUsername: sub.username,
          permissions: { ...sub.permissions, isSuspended: nextSuspended },
        },
        onUnauthorized
      );
      onNotify(
        nextSuspended
          ? lang === 'ar'
            ? `تم إيقاف حساب ${sub.username} مؤقتاً.`
            : `Suspended ${sub.username}.`
          : lang === 'ar'
          ? `تم إعادة تفعيل حساب ${sub.username}.`
          : `Reactivated ${sub.username}.`,
        'success'
      );
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const handleResetUsage = async () => {
    if (!editingTarget) return;
    setResettingUsage(true);
    try {
      await adminApi.resetUsage(editingTarget.licenseKey, editingTarget.username, onUnauthorized);
      onNotify(
        lang === 'ar' ? 'تم تصفير عداد التصدير للمشترك.' : 'Usage counters reset.',
        'success'
      );
      setEditingTarget({
        ...editingTarget,
        usage: { pdfExportsCount: 0, wordExportsCount: 0, pptxExportsCount: 0, lastExportAt: null },
      });
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to reset usage', 'error');
    } finally {
      setResettingUsage(false);
    }
  };

  const handleDeleteSubscriber = async () => {
    if (!confirmDeleteTarget) return;
    setDeleting(true);
    try {
      await adminApi.deleteSubscriber(
        confirmDeleteTarget.licenseKey,
        confirmDeleteTarget.username,
        onUnauthorized
      );
      onNotify(
        lang === 'ar'
          ? `تم حذف المشترك ${confirmDeleteTarget.username}.`
          : `Deleted ${confirmDeleteTarget.username}.`,
        'success'
      );
      setConfirmDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const copyKey = (key: string) => {
    navigator.clipboard?.writeText(key).catch(() => undefined);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const formatQuota = (used: number, max: number | null) =>
    `${used}/${max === null ? '∞' : max}`;

  const activeTierMeta = PLAN_TIER_META.find((t) => t.id === permissions.planTier);

  return (
    <div className="space-y-5">
      {/* Interactive Plan Tiers Filter Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
        {PLAN_TIER_META.map((tier) => {
          const Icon = TIER_ICONS[tier.id];
          const isSelected = tierFilter === tier.id;
          return (
            <button
              key={tier.id}
              type="button"
              onClick={() => setTierFilter((cur) => (cur === tier.id ? 'all' : tier.id))}
              className={`text-start rounded-2xl border p-4 transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${
                isSelected
                  ? TIER_CARD_ACTIVE[tier.id]
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <div className="flex items-center gap-2">
                  <span
                    className={`w-8 h-8 rounded-xl border flex items-center justify-center ${
                      TIER_BADGE_STYLES[tier.id]
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <div>
                    <div className="text-sm font-bold flex items-center gap-1.5">
                      <span>{lang === 'ar' ? tier.nameAr : tier.nameEn}</span>
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {lang === 'ar' ? tier.badgeAr : tier.badgeEn}
                      </span>
                    </div>
                    {typeof tier.priceEgp === 'number' && (
                      <div className="text-[10px] font-bold text-[#0070D1] dark:text-sky-400">
                        {lang === 'ar'
                          ? `${tier.priceEgp} جنيه / ترم (مرحلة واحدة)`
                          : `${tier.priceEgp} EGP / term (1 grade)`}
                      </div>
                    )}
                  </div>
                </div>

                <span className="font-mono text-lg font-bold tabular-nums">
                  {tierCounts[tier.id]}
                </span>
              </div>

              <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                {lang === 'ar' ? tier.summaryAr : tier.summaryEn}
              </div>
            </button>
          );
        })}
      </div>

      {/* Collapsible Basic / Plus / Ultra Comparison Table */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowPlanCompare((v) => !v)}
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              showPlanCompare
                ? 'border-[#0070D1] bg-[#0070D1]/10 text-[#0070D1] dark:text-[#38BDF8]'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] text-slate-700 dark:text-slate-200 hover:border-[#0070D1]'
            }`}
          >
            <Table2 className="w-4 h-4" />
            <span>
              {lang === 'ar'
                ? showPlanCompare
                  ? 'إخفاء جدول مقارنة الباقات (Eco · Basic · Plus · Ultra)'
                  : 'عرض جدول مقارنة الباقات (Eco · Basic · Plus · Ultra)'
                : showPlanCompare
                ? 'Hide Plans Comparison (Eco · Basic · Plus · Ultra)'
                : 'Compare Plans (Eco · Basic · Plus · Ultra)'}
            </span>
          </button>
        </div>

        {showPlanCompare && <PlanComparisonTable lang={lang} showPrices />}
      </div>

      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {tierFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setTierFilter('all')}
              className="inline-flex items-center gap-1 rounded-xl border border-[#0070D1]/40 bg-[#0070D1]/10 text-[#0070D1] dark:text-[#38BDF8] px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              <span>
                {lang === 'ar'
                  ? `عرض باقة: ${tierFilter.toUpperCase()}`
                  : `Tier: ${tierFilter.toUpperCase()}`}
              </span>
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          <div className="flex flex-wrap items-center gap-1.5 bg-white dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 rounded-xl p-1">
            {(
              [
                { id: 'all', ar: 'الكل', en: 'All', count: counts.all },
                { id: 'active', ar: 'نشط', en: 'Active', count: counts.active },
                { id: 'expired', ar: 'منتهي', en: 'Expired', count: counts.expired },
                { id: 'suspended', ar: 'موقوف', en: 'Suspended', count: counts.suspended },
                { id: 'bound', ar: 'مربوط بجهاز', en: 'Bound Device', count: counts.bound },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilterTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  filterTab === t.id
                    ? 'bg-[#0070D1] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                {lang === 'ar' ? t.ar : t.en}{' '}
                <span className="font-mono opacity-80">({t.count})</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                lang === 'ar'
                  ? 'بحث بالاسم أو الكود أو الباقة...'
                  : 'Search username, key, or tier...'
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] ps-9 pe-3 py-2 text-xs outline-none focus:border-[#0070D1]"
            />
          </div>

          <button
            type="button"
            onClick={() => onRefresh()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] hover:bg-slate-50 dark:hover:bg-slate-800/70 px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {lang === 'ar' ? 'تحديث' : 'Refresh'}
          </button>

          <button
            type="button"
            onClick={handleBulkUpgradeUltra}
            disabled={bulkUpgrading || subscribers.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Crown className="w-3.5 h-3.5" />
            {bulkUpgrading
              ? lang === 'ar'
                ? 'جاري الترقية...'
                : 'Upgrading...'
              : lang === 'ar'
              ? 'ترقية الكل إلى Ultra'
              : 'Set All Ultra'}
          </button>

          <button
            type="button"
            onClick={() => openCreateModal()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0070D1] hover:bg-[#005EB0] text-white px-4 py-2 text-xs font-semibold transition-colors shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {lang === 'ar' ? 'إضافة مشترك' : 'Add Subscriber'}
          </button>
        </div>
      </div>

      {/* Subscribers Data Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-start border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#080D1A] text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 font-semibold text-start">
                  {lang === 'ar' ? 'المشترك' : 'Subscriber'}
                </th>
                <th className="py-3 px-3 font-semibold text-start">
                  {lang === 'ar' ? 'الباقة (القسم)' : 'Plan Tier'}
                </th>
                <th className="py-3 px-3 font-semibold text-start">
                  {lang === 'ar' ? 'مفتاح الاشتراك' : 'License Key'}
                </th>
                <th className="py-3 px-3 font-semibold text-start">
                  {lang === 'ar' ? 'المراحل' : 'Grades'}
                </th>
                <th className="py-3 px-3 font-semibold text-start">
                  {lang === 'ar' ? 'الحالة والانتهاء' : 'Status & Expiry'}
                </th>
                <th className="py-3 px-3 font-semibold text-start">
                  {lang === 'ar' ? 'الجهاز' : 'Device'}
                </th>
                <th className="py-3 px-3 font-semibold text-start">
                  {lang === 'ar' ? 'الحدود والاستهلاك' : 'Limits & Usage'}
                </th>
                <th className="py-3 px-4 font-semibold text-end">
                  {lang === 'ar' ? 'إجراءات' : 'Actions'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="py-12 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    {loading
                      ? lang === 'ar'
                        ? 'جاري تحميل المشتركين...'
                        : 'Loading subscribers...'
                      : lang === 'ar'
                      ? 'لا يوجد مشتركون مطابقون للبحث أو الباقة المختارة.'
                      : 'No matching subscribers found.'}
                  </td>
                </tr>
              ) : (
                filtered.map((sub) => {
                  const status = getStatus(sub);
                  const p = sub.permissions;
                  const rowTier: PlanTier = p.planTier || 'custom';
                  const rowKey = `${sub.username}::${sub.licenseKey}`;
                  const isSwitching = switchingTierKey === rowKey;
                  const boundList = getBoundList(sub);
                  const maxDevLabel = p.maxDevices === null || p.maxDevices === undefined ? '∞' : p.maxDevices;
                  const disabledFeatures = [
                    !p.allowPdf && 'PDF',
                    !p.allowAnswerKey && (lang === 'ar' ? 'نموذج الإجابة' : 'Answer Key'),
                    !p.allowWord && 'Word',
                    !p.allowPptx && 'PPTX',
                    !p.allowAiChat && 'AI',
                    !p.allowCustomQuestions && (lang === 'ar' ? 'إضافة أسئلة' : 'Custom Qs'),
                    !p.allowHistory && (lang === 'ar' ? 'السجل' : 'History'),
                  ].filter(Boolean) as string[];

                  return (
                    <tr
                      key={rowKey}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="py-3 px-4 align-top">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          {sub.username}
                        </div>
                        {sub.notes && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 max-w-[160px] truncate">
                            {sub.notes}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 align-top">
                        <select
                          aria-label="Change Plan Tier"
                          disabled={isSwitching}
                          value={rowTier}
                          onChange={(e) => handleQuickTierChange(sub, e.target.value as PlanTier)}
                          className={`rounded-lg border px-2 py-1 text-[11px] font-bold outline-none cursor-pointer transition-colors ${
                            TIER_BADGE_STYLES[rowTier]
                          } ${isSwitching ? 'opacity-50' : ''}`}
                        >
                          <option value="eco">Eco</option>
                          <option value="basic">Basic</option>
                          <option value="plus">Plus</option>
                          <option value="ultra">Ultra</option>
                          <option value="custom">Custom</option>
                        </select>
                      </td>

                      <td className="py-3 px-3 align-top">
                        <div className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                          <span>{sub.licenseKey}</span>
                          <button
                            type="button"
                            onClick={() => copyKey(sub.licenseKey)}
                            className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-400 hover:text-[#0070D1] cursor-pointer"
                            title={lang === 'ar' ? 'نسخ المفتاح' : 'Copy key'}
                          >
                            {copiedKey === sub.licenseKey ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top">
                        <div className="font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                          {sub.subscribedGrades.map((g) => g.toUpperCase()).join(' · ')}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                          {sub.subscribedGrades.length}{' '}
                          {lang === 'ar' ? 'مراحل' : 'grades'} · {p.maxModels}{' '}
                          {lang === 'ar' ? 'نماذج' : 'models'}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              status === 'active'
                                ? 'bg-emerald-500'
                                : status === 'suspended'
                                ? 'bg-amber-500'
                                : 'bg-rose-500'
                            }`}
                          />
                          <span
                            className={
                              status === 'active'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : status === 'suspended'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }
                          >
                            {status === 'active'
                              ? lang === 'ar'
                                ? 'نشط'
                                : 'Active'
                              : status === 'suspended'
                              ? lang === 'ar'
                                ? 'موقوف'
                                : 'Suspended'
                              : lang === 'ar'
                              ? 'منتهي'
                              : 'Expired'}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {sub.expiresAt
                            ? sub.expiresAt.slice(0, 10)
                            : lang === 'ar'
                            ? 'اشتراك مفتوح'
                            : 'No expiry'}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top">
                        <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold text-slate-800 dark:text-slate-200 tabular-nums">
                          <Smartphone
                            className={`w-3.5 h-3.5 shrink-0 ${
                              boundList.length > 0 ? 'text-[#0070D1]' : 'text-slate-400'
                            }`}
                          />
                          <span>
                            {boundList.length}/{maxDevLabel}
                          </span>
                          <span className="font-sans font-normal text-slate-500 dark:text-slate-400">
                            {lang === 'ar' ? 'أجهزة' : 'dev'}
                          </span>
                        </div>
                        {boundList.length > 0 && (
                          <div className="font-mono text-[10px] text-slate-400 truncate max-w-[110px] mt-0.5">
                            {boundList[0]}
                            {boundList.length > 1 ? ` +${boundList.length - 1}` : ''}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 align-top">
                        <div className="font-mono text-[11px] text-slate-800 dark:text-slate-200 tabular-nums">
                          {lang === 'ar' ? 'امتحان:' : 'Exam:'}{' '}
                          {p.examMaxQuestions ?? '∞'} · {lang === 'ar' ? 'مراجعة:' : 'Rev:'}{' '}
                          {p.revisionMaxQuestions ?? '∞'}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                          PDF {formatQuota(sub.usage.pdfExportsCount, p.pdfMaxExports)} · Word{' '}
                          {formatQuota(sub.usage.wordExportsCount, p.wordMaxExports)} · PPT{' '}
                          {formatQuota(sub.usage.pptxExportsCount, p.pptxMaxExports)}
                        </div>
                        {disabledFeatures.length > 0 && (
                          <div className="text-[11px] text-rose-500 dark:text-rose-400 mt-0.5">
                            {lang === 'ar' ? 'مغلق:' : 'Off:'} {disabledFeatures.join(' · ')}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 align-top">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(sub)}
                            className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-[#0070D1]/10 hover:text-[#0070D1] transition-colors cursor-pointer"
                            title={
                              lang === 'ar'
                                ? 'تعديل الباقة والصلاحيات'
                                : 'Edit tier & permissions'
                            }
                          >
                            <Settings2 className="w-4 h-4" />
                          </button>

                          {boundList.length > 0 && (
                            <button
                              type="button"
                              onClick={() => handleUnbindDevice(sub)}
                              className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-amber-500/10 hover:text-amber-500 transition-colors cursor-pointer"
                              title={lang === 'ar' ? 'فك ربط كل الأجهزة' : 'Unbind all devices'}
                            >
                              <Unlink className="w-4 h-4" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleQuickSuspend(sub)}
                            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                              p.isSuspended
                                ? 'text-emerald-600 hover:bg-emerald-500/10'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-amber-500/10 hover:text-amber-500'
                            }`}
                            title={
                              p.isSuspended
                                ? lang === 'ar'
                                  ? 'تفعيل الحساب'
                                  : 'Activate account'
                                : lang === 'ar'
                                ? 'إيقاف الحساب مؤقتاً'
                                : 'Suspend account'
                            }
                          >
                            <PauseCircle className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setConfirmDeleteTarget(sub)}
                            className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-rose-500/10 hover:text-rose-500 transition-colors cursor-pointer"
                            title={lang === 'ar' ? 'حذف المشترك' : 'Delete subscriber'}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {confirmDeleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="max-w-sm w-full rounded-2xl bg-white dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 p-6 shadow-2xl">
            <div className="flex items-center gap-3 mb-3 text-rose-600 dark:text-rose-400">
              <ShieldAlert className="w-6 h-6 shrink-0" />
              <h3 className="font-bold text-base">
                {lang === 'ar' ? 'تأكيد حذف المشترك' : 'Confirm Delete Subscriber'}
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mb-5">
              {lang === 'ar'
                ? `هل أنت متأكد من حذف المشترك "${confirmDeleteTarget.username}" (${confirmDeleteTarget.licenseKey}) نهائياً من قاعدة البيانات؟`
                : `Are you sure you want to permanently remove "${confirmDeleteTarget.username}" (${confirmDeleteTarget.licenseKey})?`}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteSubscriber}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
              >
                {deleting
                  ? lang === 'ar'
                    ? 'جاري الحذف...'
                    : 'Deleting...'
                  : lang === 'ar'
                  ? 'نعم، احذف المشترك'
                  : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Subscriber & Plan Tier Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-2xl bg-white dark:bg-[#0B1120] h-full overflow-y-auto border-s border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col">
            <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold">
                  {editingTarget
                    ? lang === 'ar'
                      ? `تعديل باقة وصلاحيات: ${editingTarget.username}`
                      : `Edit Subscriber: ${editingTarget.username}`
                    : lang === 'ar'
                    ? 'إضافة مشترك جديد'
                    : 'Add New Subscriber'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {lang === 'ar'
                    ? 'اختر الباقة (Eco / Basic / Plus / Ultra) وحدد عدد الأجهزة المسموحة، أو خصص عبر Custom.'
                    : 'Choose a tier (Eco / Basic / Plus / Ultra), configure max devices, or customize via Custom.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSubscriber} className="p-6 space-y-6 flex-1">
              {/* 1. Account Identity */}
              <section className="space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {lang === 'ar' ? '1. بيانات الحساب والمراحل' : '1. Account & Subscribed Grades'}
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      {lang === 'ar' ? 'اسم المستخدم' : 'Username'}
                    </label>
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="e.g. mr.ahmed"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060913] px-3 py-2 text-xs outline-none focus:border-[#0070D1]"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      {lang === 'ar' ? 'مفتاح الترخيص (License Key)' : 'License Key'}
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={licenseKey}
                        onChange={(e) => setLicenseKey(e.target.value)}
                        className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060913] px-3 py-2 text-xs font-mono outline-none focus:border-[#0070D1]"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setLicenseKey(generateLicenseCode())}
                        className="px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold shrink-0 cursor-pointer"
                        title={lang === 'ar' ? 'توليد مفتاح جديد' : 'Generate random key'}
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Grades Checkboxes */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-semibold">
                      {lang === 'ar' ? 'المراحل المفتوحة للمشترك' : 'Subscribed Grades'}
                    </span>
                    <div className="flex items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setSubscribedGrades([...ALL_GRADES])}
                        className="text-[#0070D1] hover:underline cursor-pointer"
                      >
                        {lang === 'ar' ? 'تحديد الكل' : 'Select All'}
                      </button>
                      <span className="text-slate-400">·</span>
                      <button
                        type="button"
                        onClick={() => setSubscribedGrades(['g4'])}
                        className="text-slate-500 hover:underline cursor-pointer"
                      >
                        {lang === 'ar' ? 'G4 فقط' : 'G4 Only'}
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {ALL_GRADES.map((g) => {
                      const checked = subscribedGrades.includes(g);
                      return (
                        <button
                          key={g}
                          type="button"
                          onClick={() => toggleGrade(g)}
                          className={`px-2.5 py-2 rounded-xl border text-start transition-colors cursor-pointer ${
                            checked
                              ? 'border-[#0070D1] bg-[#0070D1]/10 text-[#0070D1] dark:text-[#38BDF8]'
                              : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <div className="font-mono text-xs font-bold">{GRADE_CONFIGS[g].shortLabel}</div>
                          <div className="text-[11px] truncate">
                            {lang === 'ar' ? GRADE_CONFIGS[g].labelAr : GRADE_CONFIGS[g].labelEn}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Expiry Duration */}
                <div>
                  <label className="block text-xs font-semibold mb-1.5">
                    {lang === 'ar' ? 'مدة وتاريخ انتهاء الاشتراك' : 'Subscription Expiration'}
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5 mb-2">
                    {[
                      { labelAr: '+7 أيام', labelEn: '+7 Days', days: 7 },
                      { labelAr: '+شهر', labelEn: '+1 Month', days: 30 },
                      { labelAr: '+3 شهور', labelEn: '+3 Months', days: 90 },
                      { labelAr: '+6 شهور', labelEn: '+6 Months', days: 180 },
                      { labelAr: '+سنة', labelEn: '+1 Year', days: 365 },
                      { labelAr: 'مفتوح', labelEn: 'Lifetime', days: null },
                    ].map((preset) => (
                      <button
                        key={preset.labelEn}
                        type="button"
                        onClick={() => applyDurationPreset(preset.days)}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#0070D1] text-[11px] font-semibold transition-colors cursor-pointer"
                      >
                        {lang === 'ar' ? preset.labelAr : preset.labelEn}
                      </button>
                    ))}
                  </div>
                  <input
                    type="date"
                    value={expiresDate}
                    onChange={(e) => setExpiresDate(e.target.value)}
                    className="w-full sm:w-64 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060913] px-3 py-2 text-xs font-mono outline-none focus:border-[#0070D1]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">
                    {lang === 'ar' ? 'ملاحظات إدارية (اختياري)' : 'Admin Notes (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={
                      lang === 'ar' ? 'مثال: باقة سنوية - مدرسة النور' : 'e.g. Annual VIP plan'
                    }
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060913] px-3 py-2 text-xs outline-none focus:border-[#0070D1]"
                  />
                </div>
              </section>

              <hr className="border-slate-200 dark:border-slate-800" />

              {/* 2. Interactive Plan Tier Selector */}
              <section className="space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {lang === 'ar' ? '2. اختيار الباقة (قسم المشترك)' : '2. Plan Tier Selection'}
                  </h3>
                  {autoSwitchedCustom && (
                    <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                      {lang === 'ar'
                        ? 'تم التحويل تلقائياً إلى Custom بعد تخصيص الصلاحيات'
                        : 'Switched to Custom after manual edits'}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {PLAN_TIER_META.map((tier) => {
                    const Icon = TIER_ICONS[tier.id];
                    const active = permissions.planTier === tier.id;
                    return (
                      <button
                        key={tier.id}
                        type="button"
                        onClick={() => selectDrawerTier(tier.id)}
                        className={`text-start rounded-2xl border p-3.5 transition-all cursor-pointer space-y-2 ${
                          active
                            ? TIER_CARD_ACTIVE[tier.id]
                            : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-7 h-7 rounded-lg border flex items-center justify-center ${
                                TIER_BADGE_STYLES[tier.id]
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5" />
                            </span>
                            <span className="font-bold text-xs">
                              {tier.nameEn}{' '}
                              <span className="font-medium text-slate-500 dark:text-slate-400">
                                ({lang === 'ar' ? tier.badgeAr : tier.badgeEn})
                              </span>
                            </span>
                          </div>
                          {active && <Check className="w-4 h-4 text-[#0070D1]" />}
                        </div>
                        <ul className="space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                          {(lang === 'ar' ? tier.highlightsAr : tier.highlightsEn).map((line) => (
                            <li key={line}>• {line}</li>
                          ))}
                        </ul>
                      </button>
                    );
                  })}
                </div>

                {activeTierMeta && permissions.planTier !== 'custom' && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#060913] px-3.5 py-2.5 text-[11px] text-slate-600 dark:text-slate-300">
                    {lang === 'ar'
                      ? 'الباقة المختارة مُطبّقة الآن. أي تعديل يدوي في الخيارات بالأسفل سيحول الباقة تلقائياً إلى Custom.'
                      : 'Preset applied. Modifying any toggle or cap below will automatically switch this account to Custom.'}
                  </div>
                )}
              </section>

              <hr className="border-slate-200 dark:border-slate-800" />

              {/* 3. Feature Permissions & Question Caps */}
              <section className="space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {lang === 'ar'
                    ? '3. تفاصيل الصلاحيات وعدد الأسئلة والملفات'
                    : '3. Feature Permissions & Question / Export Limits'}
                </h3>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {(
                    [
                      { key: 'allowPdf', ar: 'تصدير PDF', en: 'Allow PDF' },
                      {
                        key: 'allowAnswerKey',
                        ar: 'نموذج الإجابة (Answer Key)',
                        en: 'Allow Answer Key',
                      },
                      { key: 'allowWord', ar: 'تصدير Word', en: 'Allow Word' },
                      { key: 'allowPptx', ar: 'تصدير PowerPoint', en: 'Allow PowerPoint' },
                      { key: 'allowAiChat', ar: 'شات الذكاء الاصطناعي', en: 'Allow AI Chat' },
                      {
                        key: 'allowCustomQuestions',
                        ar: 'إضافة أسئلة خاصة',
                        en: 'Allow My Questions',
                      },
                      { key: 'allowHistory', ar: 'السجل (History)', en: 'Allow History' },
                    ] as const
                  ).map((item) => {
                    const enabled = Boolean(permissions[item.key]);
                    return (
                      <label
                        key={item.key}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold cursor-pointer transition-colors ${
                          enabled
                            ? 'border-emerald-500/40 bg-emerald-500/5 text-slate-800 dark:text-slate-100'
                            : 'border-slate-200 dark:border-slate-800 text-slate-400'
                        }`}
                      >
                        <span>{lang === 'ar' ? item.ar : item.en}</span>
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={(e) =>
                            updateCustomField({
                              [item.key]: e.target.checked,
                            } as Partial<SubscriberPermissions>)
                          }
                          className="accent-[#0070D1] w-4 h-4"
                        />
                      </label>
                    );
                  })}
                </div>

                {/* Allowed Concurrent Devices & Currently Bound Devices (Preserves Tier!) */}
                <div className="rounded-2xl border border-[#0070D1]/25 bg-[#0070D1]/[0.04] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Smartphone className="w-4 h-4 text-[#0070D1]" />
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        {lang === 'ar'
                          ? 'الأجهزة المسموحة والأجهزة المربوطة حالياً'
                          : 'Allowed Devices & Bound Sessions'}
                      </span>
                    </div>
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {lang === 'ar' ? 'يعمل مع أي باقة' : 'Applies to any tier'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {[1, 2, 3, 5, null].map((presetVal) => {
                      const isActive =
                        (permissions.maxDevices === undefined ? 1 : permissions.maxDevices) ===
                        presetVal;
                      return (
                        <button
                          key={String(presetVal)}
                          type="button"
                          onClick={() =>
                            setPermissions((prev) => ({ ...prev, maxDevices: presetVal }))
                          }
                          className={`px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-[#0070D1] border-[#0070D1] text-white'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-700 dark:text-slate-200 hover:border-[#0070D1]'
                          }`}
                        >
                          {presetVal === null
                            ? lang === 'ar'
                              ? 'غير محدود (∞)'
                              : 'Unlimited (∞)'
                            : lang === 'ar'
                            ? `${presetVal} ${presetVal === 1 ? 'جهاز' : 'أجهزة'}`
                            : `${presetVal} ${presetVal === 1 ? 'device' : 'devices'}`}
                        </button>
                      );
                    })}

                    <div className="flex items-center gap-1.5 ms-auto">
                      <span className="text-[11px] text-slate-500">
                        {lang === 'ar' ? 'عدد مخصص:' : 'Custom:'}
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={999}
                        value={permissions.maxDevices ?? ''}
                        placeholder="∞"
                        onChange={(e) => {
                          const v = e.target.value.trim();
                          const parsed =
                            v === '' ? null : Math.max(1, Math.floor(Number(v) || 1));
                          setPermissions((prev) => ({ ...prev, maxDevices: parsed }));
                        }}
                        className="w-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-2.5 py-1 text-xs font-mono text-center outline-none focus:border-[#0070D1]"
                      />
                    </div>
                  </div>

                  {editingTarget && (
                    <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-slate-600 dark:text-slate-300">
                          {lang === 'ar'
                            ? `الأجهزة المربوطة حالياً (${getBoundList(editingTarget).length}/${
                                permissions.maxDevices ?? '∞'
                              })`
                            : `Bound Devices (${getBoundList(editingTarget).length}/${
                                permissions.maxDevices ?? '∞'
                              })`}
                        </span>
                        {getBoundList(editingTarget).length > 0 && (
                          <button
                            type="button"
                            disabled={deviceActionBusy !== null}
                            onClick={() => handleUnbindDevice(editingTarget)}
                            className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold hover:underline cursor-pointer disabled:opacity-50"
                          >
                            <Unlink className="w-3 h-3" />
                            <span>{lang === 'ar' ? 'فك كل الأجهزة' : 'Unbind All'}</span>
                          </button>
                        )}
                      </div>

                      {getBoundList(editingTarget).length === 0 ? (
                        <div className="text-[11px] text-slate-400">
                          {lang === 'ar'
                            ? 'لا توجد أجهزة مربوطة بهذا الحساب حتى الآن.'
                            : 'No devices currently bound.'}
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {getBoundList(editingTarget).map((devId) => (
                            <div
                              key={devId}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-[11px] font-mono"
                            >
                              <span className="max-w-[170px] truncate">{devId}</span>
                              <button
                                type="button"
                                disabled={deviceActionBusy === devId}
                                onClick={() => handleUnbindDevice(editingTarget, devId)}
                                title={lang === 'ar' ? 'إزالة هذا الجهاز' : 'Remove device'}
                                className="text-rose-500 hover:text-rose-600 cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Exam & Revision Question Count Limits */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-slate-50/70 dark:bg-[#060913] border border-slate-200 dark:border-slate-800">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      {lang === 'ar'
                        ? 'أقصى عدد أسئلة في الامتحان (PDF / Word / PPTX)'
                        : 'Max Questions / Exam (All Formats)'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={permissions.examMaxQuestions ?? ''}
                      onChange={(e) => setNumLimit('examMaxQuestions', e.target.value)}
                      placeholder={lang === 'ar' ? 'غير محدود' : 'Unlimited'}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-xs font-mono outline-none focus:border-[#0070D1]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      {lang === 'ar'
                        ? 'أقصى عدد أسئلة في المراجعة (PDF / Word / PPTX)'
                        : 'Max Questions / Revision (All Formats)'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={permissions.revisionMaxQuestions ?? ''}
                      onChange={(e) => setNumLimit('revisionMaxQuestions', e.target.value)}
                      placeholder={lang === 'ar' ? 'غير محدود' : 'Unlimited'}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-xs font-mono outline-none focus:border-[#0070D1]"
                    />
                  </div>
                </div>

                <label className="flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/5 px-3.5 py-2.5 text-xs font-semibold cursor-pointer">
                  <span className="text-amber-700 dark:text-amber-300">
                    {lang === 'ar'
                      ? 'إيقاف الحساب مؤقتاً (يمنع المشترك من الدخول فوراً)'
                      : 'Suspend Account Temporarily'}
                  </span>
                  <input
                    type="checkbox"
                    checked={permissions.isSuspended}
                    onChange={(e) =>
                      setPermissions((prev) => ({ ...prev, isSuspended: e.target.checked }))
                    }
                    className="accent-amber-600 w-4 h-4"
                  />
                </label>
              </section>

              <hr className="border-slate-200 dark:border-slate-800" />

              {/* 4. Page / Slide / Export Quotas */}
              <section className="space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {lang === 'ar'
                    ? '4. حدود الصفحات والشرائح وإجمالي التصدير (فارغ = غير محدود)'
                    : '4. Page, Slide & Export Quotas (Empty = Unlimited)'}
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {lang === 'ar' ? 'أقصى صفحات للـ PDF' : 'PDF Max Pages / File'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={permissions.pdfMaxPagesPerFile ?? ''}
                      onChange={(e) => setNumLimit('pdfMaxPagesPerFile', e.target.value)}
                      placeholder={lang === 'ar' ? 'غير محدود' : 'Unlimited'}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060913] px-3 py-2 text-xs font-mono outline-none focus:border-[#0070D1]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {lang === 'ar' ? 'أقصى صفحات للـ Word' : 'Word Max Pages / File'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={permissions.wordMaxPagesPerFile ?? ''}
                      onChange={(e) => setNumLimit('wordMaxPagesPerFile', e.target.value)}
                      placeholder={lang === 'ar' ? 'غير محدود' : 'Unlimited'}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060913] px-3 py-2 text-xs font-mono outline-none focus:border-[#0070D1]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {lang === 'ar' ? 'أقصى شرائح للـ PowerPoint' : 'PPTX Max Slides / Deck'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={permissions.pptxMaxSlidesPerFile ?? ''}
                      onChange={(e) => setNumLimit('pptxMaxSlidesPerFile', e.target.value)}
                      placeholder={lang === 'ar' ? 'غير محدود' : 'Unlimited'}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060913] px-3 py-2 text-xs font-mono outline-none focus:border-[#0070D1]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {lang === 'ar' ? 'إجمالي مرات تصدير PDF' : 'PDF Total Export Quota'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={permissions.pdfMaxExports ?? ''}
                      onChange={(e) => setNumLimit('pdfMaxExports', e.target.value)}
                      placeholder={lang === 'ar' ? 'غير محدود' : 'Unlimited'}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060913] px-3 py-2 text-xs font-mono outline-none focus:border-[#0070D1]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {lang === 'ar' ? 'إجمالي مرات تصدير Word' : 'Word Total Export Quota'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={permissions.wordMaxExports ?? ''}
                      onChange={(e) => setNumLimit('wordMaxExports', e.target.value)}
                      placeholder={lang === 'ar' ? 'غير محدود' : 'Unlimited'}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060913] px-3 py-2 text-xs font-mono outline-none focus:border-[#0070D1]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {lang === 'ar' ? 'إجمالي مرات تصدير PPTX' : 'PPTX Total Export Quota'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={permissions.pptxMaxExports ?? ''}
                      onChange={(e) => setNumLimit('pptxMaxExports', e.target.value)}
                      placeholder={lang === 'ar' ? 'غير محدود' : 'Unlimited'}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060913] px-3 py-2 text-xs font-mono outline-none focus:border-[#0070D1]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {lang === 'ar' ? 'أقصى عدد نماذج امتحان (A-D)' : 'Max Exam Models (1–4)'}
                    </label>
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => updateCustomField({ maxModels: n })}
                          className={`w-9 h-8 rounded-lg font-mono text-xs font-bold border transition-colors cursor-pointer ${
                            permissions.maxModels === n
                              ? 'bg-[#0070D1] border-[#0070D1] text-white'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>

                  {editingTarget && (
                    <div className="flex items-center gap-3">
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {lang === 'ar' ? 'المُستهلك:' : 'Used:'} PDF{' '}
                        {editingTarget.usage.pdfExportsCount} · Word{' '}
                        {editingTarget.usage.wordExportsCount} · PPT{' '}
                        {editingTarget.usage.pptxExportsCount}
                      </div>
                      <button
                        type="button"
                        disabled={resettingUsage}
                        onClick={handleResetUsage}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        {lang === 'ar' ? 'تصفير العداد' : 'Reset Usage'}
                      </button>
                    </div>
                  )}
                </div>
              </section>

              <div className="sticky bottom-0 flex items-center justify-end gap-2.5 pt-4 pb-2 bg-white dark:bg-[#0B1120] border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                >
                  {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-[#0070D1] hover:bg-[#005EB0] text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {saving
                    ? lang === 'ar'
                      ? 'جاري الحفظ...'
                      : 'Saving...'
                    : editingTarget
                    ? lang === 'ar'
                      ? 'حفظ التعديلات'
                      : 'Save Changes'
                    : lang === 'ar'
                    ? 'إضافة المشترك'
                    : 'Create Subscriber'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
