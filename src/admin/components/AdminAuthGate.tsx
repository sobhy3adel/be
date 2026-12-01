import React, { useEffect, useState } from 'react';
import { ShieldCheck, KeyRound, Eye, EyeOff, Lock, Moon, Sun, Languages } from 'lucide-react';
import { adminApi, AuthStatusMode } from '../adminApi';

interface AdminAuthGateProps {
  lang: 'ar' | 'en';
  theme: 'dark' | 'light';
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onAuthenticated: (mode: AuthStatusMode) => void;
}

export const AdminAuthGate: React.FC<AdminAuthGateProps> = ({
  lang,
  theme,
  onToggleLang,
  onToggleTheme,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<AuthStatusMode | null>(null);
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    adminApi
      .getAuthStatus()
      .then((res) => {
        if (active) setMode(res.mode);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to connect to server.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const clean = passcode.trim();
    if (!clean) {
      setError(lang === 'ar' ? 'اكتب كلمة المرور أولاً.' : 'Please enter the admin passcode.');
      return;
    }

    if (mode === 'needs_setup') {
      if (clean.length < 4) {
        setError(
          lang === 'ar'
            ? 'كلمة المرور يجب أن تكون 4 أحرف أو أكثر.'
            : 'Passcode must be at least 4 characters.'
        );
        return;
      }
      if (clean !== confirmPasscode.trim()) {
        setError(
          lang === 'ar' ? 'كلمتا المرور غير متطابقتين.' : 'Passcodes do not match.'
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'needs_setup') {
        await adminApi.bootstrapPasscode(clean);
        onAuthenticated('claimed');
      } else {
        await adminApi.login(clean);
        onAuthenticated(mode || 'claimed');
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : lang === 'ar'
          ? 'بيانات الدخول غير صحيحة.'
          : 'Invalid admin passcode.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const isSetup = mode === 'needs_setup';

  return (
    <div
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className="min-h-screen flex flex-col justify-between bg-[#F4F6FA] dark:bg-[#060913] text-slate-900 dark:text-slate-100 p-4 sm:p-6"
    >
      {/* Minimal Header */}
      <div className="max-w-md w-full mx-auto flex items-center justify-between pt-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#0070D1] text-white flex items-center justify-center shadow-sm">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight">
              {lang === 'ar' ? 'مركز الإدارة والتحكم' : 'Admin Control Studio'}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {lang === 'ar' ? 'تطبيق إدارة مستقل' : 'Standalone Management Console'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleLang}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] hover:bg-slate-50 dark:hover:bg-slate-800/70 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
            title={lang === 'ar' ? 'Switch to English' : 'التبديل للعربية'}
          >
            <Languages className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] hover:bg-slate-50 dark:hover:bg-slate-800/70 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Auth Card */}
      <div className="max-w-md w-full mx-auto my-auto py-8">
        <div className="rounded-2xl bg-white dark:bg-[#0B1120] border border-slate-200/90 dark:border-slate-800/90 shadow-xl shadow-slate-900/5 dark:shadow-black/40 p-6 sm:p-8">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-11 h-11 rounded-xl bg-[#0070D1]/10 text-[#0070D1] dark:text-[#38BDF8] flex items-center justify-center shrink-0">
              {isSetup ? <KeyRound className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">
                {loading
                  ? lang === 'ar'
                    ? 'جاري التحقق...'
                    : 'Checking Security...'
                  : isSetup
                  ? lang === 'ar'
                    ? 'تعيين كلمة مرور الإدارة لأول مرة'
                    : 'First-Time Admin Passcode Setup'
                  : lang === 'ar'
                  ? 'تسجيل دخول المشرف'
                  : 'Admin Sign In'}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isSetup
                  ? lang === 'ar'
                    ? 'قم بتعيين كلمة مرور خاصة لحماية لوحة التحكم في المشتركين وبنوك الأسئلة.'
                    : 'Create a private passcode to lock subscriber & question bank management.'
                  : lang === 'ar'
                  ? 'أدخل كلمة مرور الإدارة لفتح لوحة التحكم الكاملة.'
                  : 'Enter your admin passcode to unlock full management tools.'}
              </p>
            </div>
          </div>

          {error && (
            <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-400">
              {error}
            </div>
          )}

          {!loading && mode && (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {isSetup
                    ? lang === 'ar'
                      ? 'كلمة المرور الجديدة'
                      : 'New Admin Passcode'
                    : lang === 'ar'
                    ? 'كلمة مرور الإدارة'
                    : 'Admin Passcode'}
                </label>
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder={lang === 'ar' ? 'اكتب كلمة المرور...' : 'Enter passcode...'}
                    autoFocus
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#060913] px-3.5 py-2.5 text-sm outline-none focus:border-[#0070D1] focus:ring-2 focus:ring-[#0070D1]/20 transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute inset-y-0 end-2 flex items-center px-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    tabIndex={-1}
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {isSetup && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {lang === 'ar' ? 'تأكيد كلمة المرور' : 'Confirm Passcode'}
                  </label>
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={confirmPasscode}
                    onChange={(e) => setConfirmPasscode(e.target.value)}
                    placeholder={lang === 'ar' ? 'أعد كتابة كلمة المرور...' : 'Repeat passcode...'}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#060913] px-3.5 py-2.5 text-sm outline-none focus:border-[#0070D1] focus:ring-2 focus:ring-[#0070D1]/20 transition-all"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-[#0070D1] hover:bg-[#005EB0] disabled:opacity-60 text-white font-semibold text-sm py-2.5 px-4 transition-colors shadow-sm shadow-[#0070D1]/25 cursor-pointer"
              >
                {submitting
                  ? lang === 'ar'
                    ? 'جاري الفتح...'
                    : 'Verifying...'
                  : isSetup
                  ? lang === 'ar'
                    ? 'حفظ كلمة المرور والدخول'
                    : 'Save Passcode & Enter'
                  : lang === 'ar'
                  ? 'دخول إلى لوحة الإدارة'
                  : 'Unlock Admin Studio'}
              </button>

              {mode === 'env' && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
                  {lang === 'ar'
                    ? 'يتم التحقق عبر متغير البيئة ADMIN_PASSCODE على الخادم.'
                    : 'Verified against server ADMIN_PASSCODE secret.'}
                </p>
              )}
            </form>
          )}
        </div>
      </div>

      <div className="max-w-md w-full mx-auto text-center text-[11px] text-slate-400 dark:text-slate-500 pb-2">
        {lang === 'ar'
          ? 'معزول بالكامل عن تطبيق المشتركين · الجلسة محمية برمز مؤقت'
          : 'Isolated from Subscriber Exam App · Signed in-memory session'}
      </div>
    </div>
  );
};
