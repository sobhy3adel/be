import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BookOpen,
  CheckCircle2,
  Languages,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Settings,
  ShieldCheck,
  Smartphone,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { AdminOverviewData, PLAN_TIER_META, PlanTier, SubscriberRecord } from '../types/admin';
import { ALL_GRADES, GRADE_CONFIGS } from '../types/exam';
import { adminApi, AuthStatusMode, setAdminToken } from './adminApi';
import { ActivitiesView, SetupGuideView } from './components/ActivitiesAndSetupViews';
import { AdminAuthGate } from './components/AdminAuthGate';
import { BanksManager } from './components/BanksManager';
import { SubscribersManager } from './components/SubscribersManager';

type AdminTab = 'overview' | 'subscribers' | 'banks' | 'activities' | 'setup';

export default function AdminDashboardApp() {
  const [lang, setLang] = useState<'ar' | 'en'>('ar');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [authenticated, setAuthenticated] = useState(false);
  const [authMode, setAuthMode] = useState<AuthStatusMode>('claimed');
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [selectedTierFilter, setSelectedTierFilter] = useState<PlanTier | 'all'>('all');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [subscribers, setSubscribers] = useState<SubscriberRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  useEffect(() => {
    const html = document.documentElement;
    html.lang = lang;
    html.dir = lang === 'ar' ? 'rtl' : 'ltr';
    if (theme === 'dark') html.classList.add('dark');
    else html.classList.remove('dark');
  }, [lang, theme]);

  const showToast = useCallback((msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => {
      setToast((cur) => (cur?.msg === msg ? null : cur));
    }, 3600);
  }, []);

  const handleUnauthorized = useCallback(() => {
    setAdminToken(null);
    setAuthenticated(false);
    showToast(
      lang === 'ar' ? 'انتهت جلسة المشرف. سجل الدخول مرة أخرى.' : 'Session expired. Please sign in.',
      'error'
    );
  }, [lang, showToast]);

  const refreshData = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, subs] = await Promise.all([
        adminApi.getOverview(handleUnauthorized),
        adminApi.getSubscribers(handleUnauthorized),
      ]);
      setOverview(ov);
      setSubscribers(subs);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load dashboard data', 'error');
    } finally {
      setLoading(false);
    }
  }, [handleUnauthorized, showToast]);

  useEffect(() => {
    if (authenticated) {
      refreshData();
    }
  }, [authenticated, refreshData]);

  const handleLogout = () => {
    setAdminToken(null);
    setAuthenticated(false);
    setOverview(null);
    setSubscribers([]);
  };

  if (!authenticated) {
    return (
      <AdminAuthGate
        lang={lang}
        theme={theme}
        onToggleLang={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onAuthenticated={(mode) => {
          setAuthMode(mode);
          setAuthenticated(true);
        }}
      />
    );
  }

  const navItems: Array<{
    id: AdminTab;
    labelAr: string;
    labelEn: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'overview', labelAr: 'نظرة عامة', labelEn: 'Overview', icon: LayoutDashboard },
    { id: 'subscribers', labelAr: 'المشتركين والصلاحيات', labelEn: 'Subscribers & Limits', icon: Users },
    { id: 'banks', labelAr: 'بنوك الأسئلة', labelEn: 'Question Banks', icon: BookOpen },
    { id: 'activities', labelAr: 'سجل النشاط', labelEn: 'Activity Logs', icon: Activity },
    { id: 'setup', labelAr: 'الأمان وقاعدة البيانات', labelEn: 'Security & SQL', icon: Settings },
  ];

  const pageTitle = navItems.find((n) => n.id === activeTab);

  return (
    <div
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className="min-h-screen flex bg-[#F4F6FA] dark:bg-[#060913] text-slate-900 dark:text-slate-100"
    >
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 shrink-0 border-e border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#090E1C]">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-200 dark:border-slate-800/80">
          <div className="w-9 h-9 rounded-xl bg-[#0070D1] text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold truncate">
              {lang === 'ar' ? 'لوحة الإدارة' : 'Admin Studio'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {lang === 'ar' ? 'إدارة المنصة والبيانات' : 'Accounts & Data Control'}
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0070D1] text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{lang === 'ar' ? item.labelAr : item.labelEn}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800/80">
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>{lang === 'ar' ? 'تسجيل الخروج' : 'Sign Out'}</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex bg-black/60 backdrop-blur-xs">
          <div className="w-64 bg-white dark:bg-[#090E1C] h-full p-4 flex flex-col border-e border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between pb-4 mb-3 border-b border-slate-200 dark:border-slate-800">
              <span className="font-bold text-sm">
                {lang === 'ar' ? 'لوحة الإدارة' : 'Admin Studio'}
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1 flex-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold ${
                      active
                        ? 'bg-[#0070D1] text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{lang === 'ar' ? item.labelAr : item.labelEn}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-rose-500"
            >
              <LogOut className="w-4 h-4" />
              <span>{lang === 'ar' ? 'تسجيل الخروج' : 'Sign Out'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Single-Row Top Bar */}
        <header className="h-16 px-4 sm:px-6 border-b border-slate-200 dark:border-slate-800/90 bg-white/90 dark:bg-[#090E1C]/90 backdrop-blur flex items-center justify-between gap-3 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-slate-200 dark:border-slate-800 shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <h1 className="text-base sm:text-lg font-bold tracking-tight truncate">
              {lang === 'ar' ? pageTitle?.labelAr : pageTitle?.labelEn}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0 whitespace-nowrap">
            <button
              type="button"
              onClick={() => refreshData()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800/70 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">
                {lang === 'ar' ? 'تحديث البيانات' : 'Sync'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 cursor-pointer"
              title={lang === 'ar' ? 'English' : 'العربية'}
            >
              <Languages className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Body */}
        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-6">
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Top KPI Row */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] p-4 sm:p-5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {lang === 'ar' ? 'إجمالي المشتركين' : 'Total Subscribers'}
                  </div>
                  <div className="text-2xl font-bold font-mono tabular-nums mt-1.5">
                    {overview?.totalSubscribers ?? '—'}
                  </div>
                  <div className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
                    {overview?.activeSubscribers ?? 0}{' '}
                    {lang === 'ar' ? 'نشط' : 'active'} · {overview?.expiredSubscribers ?? 0}{' '}
                    {lang === 'ar' ? 'منتهي' : 'expired'} · {overview?.suspendedSubscribers ?? 0}{' '}
                    {lang === 'ar' ? 'موقوف' : 'suspended'}
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] p-4 sm:p-5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {lang === 'ar' ? 'إجمالي الأسئلة في البنوك' : 'Total Bank Questions'}
                  </div>
                  <div className="text-2xl font-bold font-mono tabular-nums mt-1.5">
                    {overview?.totalQuestions ?? '—'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    {lang === 'ar' ? 'موزعة على 7 مراحل (G4–G10)' : 'Across 7 Grades (G4–G10)'}
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] p-4 sm:p-5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {lang === 'ar' ? 'الأجهزة المربوطة' : 'Bound Devices'}
                  </div>
                  <div className="text-2xl font-bold font-mono tabular-nums mt-1.5">
                    {overview?.boundDevices ?? '—'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1">
                    <Smartphone className="w-3 h-3 text-[#0070D1]" />
                    <span>
                      {lang === 'ar' ? 'يمكن فك الربط في أي وقت' : 'Unbindable anytime'}
                    </span>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] p-4 sm:p-5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {lang === 'ar' ? 'ملفات مُصدّرة (مراقبة)' : 'Tracked Exports'}
                  </div>
                  <div className="text-2xl font-bold font-mono tabular-nums mt-1.5">
                    {overview?.totalExportsLogged ?? '—'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    {lang === 'ar' ? 'PDF · Word · PowerPoint' : 'PDF · Word · PowerPoint'}
                  </div>
                </div>
              </div>

              {/* Plan Tiers Breakdown */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
                {PLAN_TIER_META.map((tier) => (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => {
                      setSelectedTierFilter(tier.id);
                      setActiveTab('subscribers');
                    }}
                    className="text-start rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] hover:border-[#0070D1] p-4 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold">
                        {tier.nameEn}{' '}
                        <span className="font-normal text-slate-500 dark:text-slate-400">
                          ({lang === 'ar' ? tier.badgeAr : tier.badgeEn})
                        </span>
                      </span>
                      <span className="font-mono text-lg font-bold tabular-nums text-[#0070D1] dark:text-[#38BDF8]">
                        {overview?.tierCounts?.[tier.id] ?? 0}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
                      {lang === 'ar' ? tier.summaryAr : tier.summaryEn}
                    </div>
                  </button>
                ))}
              </div>

              {/* Grades Coverage Table + Quick Actions */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <h2 className="text-sm font-bold">
                      {lang === 'ar'
                        ? 'توزيع المشتركين والأسئلة حسب المرحلة'
                        : 'Grades Coverage & Subscribers'}
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('banks')}
                      className="text-xs font-semibold text-[#0070D1] hover:underline cursor-pointer"
                    >
                      {lang === 'ar' ? 'إدارة البنوك ←' : 'Manage Banks →'}
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-start border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#080D1A] text-slate-500 dark:text-slate-400">
                          <th className="py-2.5 px-4 font-semibold">{lang === 'ar' ? 'المرحلة' : 'Grade'}</th>
                          <th className="py-2.5 px-3 font-semibold">{lang === 'ar' ? 'المشتركون' : 'Subscribers'}</th>
                          <th className="py-2.5 px-3 font-semibold">{lang === 'ar' ? 'الشابترات / الدروس' : 'Chapters / Lessons'}</th>
                          <th className="py-2.5 px-4 font-semibold text-end">{lang === 'ar' ? 'عدد الأسئلة' : 'Questions'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {ALL_GRADES.map((g) => {
                          const summary = overview?.gradeSummaries.find((s) => s.grade === g);
                          const subCount = overview?.subscribersPerGrade?.[g] ?? 0;
                          return (
                            <tr key={g}>
                              <td className="py-2.5 px-4 font-semibold">
                                <span className="font-mono text-[#0070D1] dark:text-[#38BDF8] me-2">
                                  {GRADE_CONFIGS[g].shortLabel}
                                </span>
                                {lang === 'ar'
                                  ? GRADE_CONFIGS[g].labelAr
                                  : GRADE_CONFIGS[g].labelEn}
                              </td>
                              <td className="py-2.5 px-3 font-mono tabular-nums">{subCount}</td>
                              <td className="py-2.5 px-3 font-mono tabular-nums text-slate-500">
                                {summary?.conceptsCount ?? 0} · {summary?.lessonsCount ?? 0}
                              </td>
                              <td className="py-2.5 px-4 font-mono font-bold text-end tabular-nums">
                                {summary?.questionsCount ?? 0}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Recent Activities */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] p-5 flex flex-col">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-sm font-bold">
                      {lang === 'ar' ? 'أحدث النشاطات' : 'Recent Activity'}
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('activities')}
                      className="text-xs font-semibold text-[#0070D1] hover:underline cursor-pointer"
                    >
                      {lang === 'ar' ? 'عرض الكل' : 'View All'}
                    </button>
                  </div>
                  <div className="space-y-3 flex-1">
                    {(overview?.recentActivities || []).slice(0, 8).map((act, idx) => (
                      <div
                        key={`${act.createdAt}_${idx}`}
                        className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800/70 last:border-b-0 last:pb-0 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{act.userId}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {act.grade.toUpperCase()} · {act.activityType}
                          </div>
                        </div>
                        <span className="font-mono text-[10px] text-slate-400 shrink-0">
                          {act.createdAt ? act.createdAt.slice(5, 16).replace('T', ' ') : ''}
                        </span>
                      </div>
                    ))}
                    {(!overview?.recentActivities || overview.recentActivities.length === 0) && (
                      <div className="text-xs text-slate-500 py-6 text-center">
                        {lang === 'ar' ? 'لا توجد نشاطات مسجلة بعد.' : 'No recent logs.'}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'subscribers' && (
            <SubscribersManager
              lang={lang}
              subscribers={subscribers}
              loading={loading}
              initialTierFilter={selectedTierFilter}
              onRefresh={refreshData}
              onNotify={showToast}
              onUnauthorized={handleUnauthorized}
            />
          )}

          {activeTab === 'banks' && (
            <BanksManager
              lang={lang}
              gradeSummaries={overview?.gradeSummaries || []}
              onBankSaved={refreshData}
              onNotify={showToast}
              onUnauthorized={handleUnauthorized}
            />
          )}

          {activeTab === 'activities' && (
            <ActivitiesView lang={lang} onUnauthorized={handleUnauthorized} />
          )}

          {activeTab === 'setup' && (
            <SetupGuideView
              lang={lang}
              authMode={authMode}
              onNotify={showToast}
              onUnauthorized={handleUnauthorized}
            />
          )}
        </main>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 end-5 z-50 flex items-center gap-2.5 rounded-xl px-4 py-3 text-xs font-semibold text-white shadow-xl ${
            toast.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast.msg}</span>
        </div>
      )}
    </div>
  );
}
