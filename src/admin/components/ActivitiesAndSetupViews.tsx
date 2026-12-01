import React, { useEffect, useState } from 'react';
import { Check, Copy, Database, KeyRound, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { AdminActivityItem } from '../../types/admin';
import { ALL_GRADES, GRADE_CONFIGS, GradeId } from '../../types/exam';
import { adminApi, AuthStatusMode } from '../adminApi';

interface ActivitiesViewProps {
  lang: 'ar' | 'en';
  onUnauthorized: () => void;
}

export const ActivitiesView: React.FC<ActivitiesViewProps> = ({ lang, onUnauthorized }) => {
  const [gradeFilter, setGradeFilter] = useState<GradeId | 'all'>('all');
  const [userSearch, setUserSearch] = useState('');
  const [items, setItems] = useState<AdminActivityItem[]>([]);
  const [loading, setLoading] = useState(false);

  const loadActivities = async () => {
    setLoading(true);
    try {
      const list = await adminApi.getActivities(gradeFilter, userSearch.trim(), onUnauthorized);
      setItems(list);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadActivities();
  }, [gradeFilter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value as GradeId | 'all')}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] px-3 py-2 text-xs outline-none focus:border-[#0070D1]"
          >
            <option value="all">{lang === 'ar' ? 'كل المراحل (G4–G10)' : 'All Grades'}</option>
            {ALL_GRADES.map((g) => (
              <option key={g} value={g}>
                {GRADE_CONFIGS[g].shortLabel} —{' '}
                {lang === 'ar' ? GRADE_CONFIGS[g].labelAr : GRADE_CONFIGS[g].labelEn}
              </option>
            ))}
          </select>

          <div className="relative w-64">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') loadActivities();
              }}
              placeholder={lang === 'ar' ? 'تصفية باسم المستخدم...' : 'Filter by username...'}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] ps-9 pe-3 py-2 text-xs outline-none focus:border-[#0070D1]"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={loadActivities}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] px-3.5 py-2 text-xs font-semibold cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {lang === 'ar' ? 'تحديث السجل' : 'Refresh Logs'}
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-start border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#080D1A] text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 font-semibold">{lang === 'ar' ? 'التوقيت' : 'Timestamp'}</th>
                <th className="py-3 px-3 font-semibold">{lang === 'ar' ? 'المشترك' : 'User'}</th>
                <th className="py-3 px-3 font-semibold">{lang === 'ar' ? 'المرحلة' : 'Grade'}</th>
                <th className="py-3 px-3 font-semibold">{lang === 'ar' ? 'النشاط' : 'Activity'}</th>
                <th className="py-3 px-4 font-semibold">{lang === 'ar' ? 'التفاصيل' : 'Details'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    {loading
                      ? lang === 'ar'
                        ? 'جاري تحميل النشاطات...'
                        : 'Loading activities...'
                      : lang === 'ar'
                      ? 'لا توجد نشاطات مسجلة حالياً.'
                      : 'No logged activities found.'}
                  </td>
                </tr>
              ) : (
                items.map((act, i) => (
                  <tr key={`${act.createdAt}_${act.userId}_${i}`}>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {act.createdAt ? act.createdAt.replace('T', ' ').slice(0, 19) : '—'}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-800 dark:text-slate-200">
                      {act.userId || '—'}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-bold text-[#0070D1] dark:text-[#38BDF8]">
                      {act.grade.toUpperCase()}
                    </td>
                    <td className="py-2.5 px-3 font-semibold">{act.activityType}</td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 max-w-md truncate">
                      {Object.keys(act.details || {}).length > 0
                        ? JSON.stringify(act.details)
                        : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

interface SetupGuideViewProps {
  lang: 'ar' | 'en';
  authMode: AuthStatusMode;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onUnauthorized: () => void;
}

const SUPABASE_PERMISSIONS_SQL = `-- أضف أعمدة الباقة والصلاحيات والإيقاف والملاحظات لجدول المدرسين الموحد في Supabase
ALTER TABLE public.teachers
  ADD COLUMN IF NOT EXISTS plan_tier TEXT NOT NULL DEFAULT 'custom'
    CHECK (plan_tier IN ('eco', 'basic', 'plus', 'ultra', 'custom')),
  ADD COLUMN IF NOT EXISTS permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS notes TEXT DEFAULT '';`;

export const SetupGuideView: React.FC<SetupGuideViewProps> = ({
  lang,
  authMode,
  onNotify,
  onUnauthorized,
}) => {
  const [newPass, setNewPass] = useState('');
  const [savingPass, setSavingPass] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const handleUpdatePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPass.trim().length < 4) {
      onNotify(
        lang === 'ar'
          ? 'كلمة المرور يجب أن لا تقل عن 4 أحرف.'
          : 'Passcode must be at least 4 characters.',
        'error'
      );
      return;
    }
    setSavingPass(true);
    try {
      await adminApi.changePasscode(newPass.trim(), onUnauthorized);
      setNewPass('');
      onNotify(
        lang === 'ar' ? 'تم تحديث كلمة مرور لوحة الإدارة.' : 'Admin passcode updated.',
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update passcode', 'error');
    } finally {
      setSavingPass(false);
    }
  };

  const handleCopySql = () => {
    navigator.clipboard?.writeText(SUPABASE_PERMISSIONS_SQL).catch(() => undefined);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 1800);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* Passcode Management */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#0070D1]/10 text-[#0070D1] dark:text-[#38BDF8] flex items-center justify-center">
            <KeyRound className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold">
              {lang === 'ar' ? 'حماية وكلمة مرور لوحة الإدارة' : 'Admin Passcode Security'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {authMode === 'env'
                ? lang === 'ar'
                  ? 'مُدارة حالياً عبر متغير ADMIN_PASSCODE في ملف .env'
                  : 'Managed via ADMIN_PASSCODE in environment secrets'
                : lang === 'ar'
                ? 'يمكنك تغيير كلمة مرور الدخول في أي وقت'
                : 'Change your admin sign-in passcode anytime'}
            </p>
          </div>
        </div>

        {authMode !== 'env' ? (
          <form onSubmit={handleUpdatePasscode} className="space-y-3">
            <input
              type="password"
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
              placeholder={
                lang === 'ar' ? 'اكتب كلمة المرور الجديدة...' : 'Enter new passcode...'
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060913] px-3.5 py-2 text-xs outline-none focus:border-[#0070D1]"
            />
            <button
              type="submit"
              disabled={savingPass}
              className="px-4 py-2 rounded-xl bg-[#0070D1] hover:bg-[#005EB0] text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
            >
              {savingPass
                ? lang === 'ar'
                  ? 'جاري الحفظ...'
                  : 'Saving...'
                : lang === 'ar'
                ? 'تحديث كلمة المرور'
                : 'Update Passcode'}
            </button>
          </form>
        ) : (
          <div className="rounded-xl bg-slate-50 dark:bg-[#060913] border border-slate-200 dark:border-slate-800 p-3 text-xs text-slate-600 dark:text-slate-300">
            {lang === 'ar'
              ? 'لتغيير كلمة المرور، عدّل قيمة ADMIN_PASSCODE داخل ملف البيئة (.env أو Settings > Secrets).'
              : 'Update ADMIN_PASSCODE inside .env or Settings > Secrets to change the passcode.'}
          </div>
        )}

        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300">
          <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
          <div className="leading-relaxed">
            {lang === 'ar'
              ? 'هذا التطبيق يعمل على مسار منفصل (/admin) ومفصول تماماً عن كود برنامج الامتحانات الخاص بالمشتركين، وجميع عمليات التعديل محمية بتوقيع جلسة مؤقت.'
              : 'This dashboard runs on a completely isolated (/admin) bundle separate from the subscriber exam app.'}
          </div>
        </div>
      </div>

      {/* Supabase SQL Helper */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Database className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold">
                {lang === 'ar'
                  ? 'ترقية جدول المدرسين في Supabase (اختياري موصى به)'
                  : 'Supabase Teachers Schema Upgrade'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'ar'
                  ? 'لتخزين الصلاحيات والإيقاف مباشرة داخل سحابة Supabase أيضاً'
                  : 'Store subscriber permissions and suspension status directly in Supabase'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopySql}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold cursor-pointer"
          >
            {copiedSql ? (
              <Check className="w-3.5 h-3.5 text-emerald-500" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {lang === 'ar' ? 'نسخ SQL' : 'Copy SQL'}
          </button>
        </div>

        <pre
          dir="ltr"
          className="rounded-xl bg-[#060913] text-slate-200 p-4 text-[11px] font-mono overflow-x-auto leading-relaxed border border-slate-800"
        >
          {SUPABASE_PERMISSIONS_SQL}
        </pre>

        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
          {lang === 'ar'
            ? 'ملحوظة: الصلاحيات وحدود الصفحات تعمل الآن تلقائياً عبر تخزين الخادم المحلي، وتشغيل أمر SQL بالأعلى يزامنها أيضاً داخل جدول public.teachers في Supabase.'
            : 'Permissions and limits already work immediately via server storage; running this SQL mirrors them inside Supabase public.teachers too.'}
        </p>
      </div>
    </div>
  );
};
