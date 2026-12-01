import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Globe, KeyRound, Layers, Play, ShieldCheck, User } from 'lucide-react';
import { tr } from '../i18n/translations';
import { PPT_LOGO_URL, UiLang } from '../types/exam';
import { soundFx } from '../utils/soundFx';
import { PlanComparisonModal } from './PlanComparisonTable';

interface LoginScreenProps {
  lang: UiLang;
  onToggleLang: () => void;
  onLogin: (username: string, licenseKey: string) => Promise<{ ok: boolean; message?: string }>;
  onDemoMode: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  lang,
  onToggleLang,
  onLogin,
  onDemoMode,
}) => {
  const prefersReduced = useReducedMotion();
  const [username, setUsername] = useState('');
  const [licenseKey, setLicenseKey] = useState('');
  const [loading, setLoading] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const [showPlansModal, setShowPlansModal] = useState(false);
  const [status, setStatus] = useState<{ type: 'info' | 'error' | 'success'; text: string } | null>(
    null
  );

  const isAr = lang === 'ar';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !licenseKey.trim()) {
      setStatus({
        type: 'error',
        text: isAr ? 'اكتب اسم المستخدم ومفتاح التفعيل.' : 'Enter username and license key.',
      });
      return;
    }
    soundFx.playTap();
    setLoading(true);
    setStatus({
      type: 'info',
      text: isAr ? 'جاري التحقق...' : 'Verifying...',
    });
    const res = await onLogin(username.trim(), licenseKey.trim());
    setLoading(false);
    if (res.ok) {
      soundFx.playSuccess();
      setStatus({
        type: 'success',
        text: isAr ? 'تم الدخول بنجاح' : 'Signed in',
      });
    } else {
      setStatus({
        type: 'error',
        text: res.message || (isAr ? 'بيانات الدخول غير صحيحة.' : 'Invalid credentials.'),
      });
    }
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="min-h-screen w-full relative overflow-hidden bg-[#F4F6FA] dark:bg-[#060913] flex items-center justify-center p-5"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[780px] h-[440px] rounded-full bg-[#0070D1]/15 dark:bg-[#0070D1]/20 blur-[120px]"
      />

      {/* Language Switcher */}
      <button
        type="button"
        onClick={() => {
          soundFx.playTap();
          onToggleLang();
        }}
        className="fixed top-5 end-5 z-20 px-3.5 py-2 rounded-xl bg-white/90 dark:bg-[#0D1322]/90 border border-slate-200 dark:border-white/15 shadow-lg text-xs font-bold text-slate-800 dark:text-white flex items-center gap-2 hover:border-[#0070D1] transition cursor-pointer"
      >
        <Globe className="w-4 h-4 text-[#0070D1] dark:text-sky-400" />
        <span>{tr(lang, 'langSwitch')}</span>
      </button>

      {/* Focused Centered Sign-In Card */}
      <motion.div
        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 18 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 300, damping: 28 }}
        className="relative z-10 w-full max-w-md p-7 sm:p-9 rounded-3xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-white/10 shadow-2xl"
      >
        <div className="flex items-center gap-3.5 mb-6">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-white/10 border border-slate-200 dark:border-white/15 flex items-center justify-center overflow-hidden shrink-0">
            {!logoFailed ? (
              <img
                src={PPT_LOGO_URL}
                alt="PPT Logo"
                draggable={false}
                onError={() => setLogoFailed(true)}
                className="w-full h-full object-contain p-1.5 select-none"
              />
            ) : (
              <span className="font-display text-base font-extrabold text-[#0070D1]">PPT</span>
            )}
          </div>
          <div>
            <h1 className="font-display text-xl font-extrabold text-slate-900 dark:text-white leading-tight">
              {tr(lang, 'loginHeading')}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tr(lang, 'brandSub')}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              {tr(lang, 'usernameLabel')}
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                dir="ltr"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={tr(lang, 'usernamePlaceholder')}
                className="w-full ps-10 pe-4 py-3 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0070D1] focus:border-transparent text-sm transition"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              {tr(lang, 'licenseLabel')}
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                dir="ltr"
                value={licenseKey}
                onChange={(e) => setLicenseKey(e.target.value)}
                placeholder={tr(lang, 'licensePlaceholder')}
                className="w-full ps-10 pe-4 py-3 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0070D1] focus:border-transparent text-sm font-mono transition"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 px-5 rounded-xl bg-[#0070D1] hover:bg-[#0080EE] text-white font-semibold text-sm transition shadow-[0_8px_24px_rgba(0,112,209,0.32)] flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            {loading ? tr(lang, 'verifyingBtn') : tr(lang, 'signInBtn')}
          </button>
        </form>

        {status && (
          <div
            className={`mt-4 px-3.5 py-2.5 rounded-xl text-xs font-medium border ${
              status.type === 'error'
                ? 'bg-red-500/10 border-red-500/25 text-red-600 dark:text-red-400'
                : status.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-600 dark:text-emerald-400'
                : 'bg-sky-500/10 border-sky-500/25 text-sky-600 dark:text-sky-400'
            }`}
          >
            {status.text}
          </div>
        )}

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
          <span className="text-xs text-slate-400">{isAr ? 'أو' : 'or'}</span>
          <div className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
        </div>

        <button
          type="button"
          onClick={() => {
            soundFx.playSelect();
            onDemoMode();
          }}
          className="w-full py-3 px-5 rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 font-semibold text-sm transition flex items-center justify-center gap-2 cursor-pointer"
        >
          <Play className="w-4 h-4 text-[#0070D1] dark:text-sky-400" />
          {tr(lang, 'demoBtn')}
        </button>

        <button
          type="button"
          onClick={() => {
            soundFx.playTap();
            setShowPlansModal(true);
          }}
          className="mt-2.5 w-full py-2.5 px-4 rounded-xl border border-slate-200 dark:border-white/10 hover:border-[#0070D1] text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#0070D1] dark:hover:text-sky-400 transition flex items-center justify-center gap-2 cursor-pointer"
        >
          <Layers className="w-3.5 h-3.5" />
          <span>
            {isAr
              ? 'الفرق بين الباقات (Eco · Basic · Plus · Ultra)'
              : 'Compare Plans (Eco · Basic · Plus · Ultra)'}
          </span>
        </button>

        <div className="mt-5 pt-4 border-t border-slate-200 dark:border-white/10 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <a
            href="https://www.facebook.com/pptco"
            target="_blank"
            rel="noreferrer"
            className="text-[#0070D1] dark:text-sky-400 hover:underline font-semibold"
          >
            {tr(lang, 'contactPpt')}
          </a>
          <span>{tr(lang, 'madeBy')}</span>
        </div>
      </motion.div>

      <PlanComparisonModal
        open={showPlansModal}
        onClose={() => setShowPlansModal(false)}
        lang={lang}
      />
    </div>
  );
};
