import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Globe,
  GraduationCap,
  Loader2,
  LogOut,
  Moon,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { tr } from '../i18n/translations';
import { GRADE_CONFIGS, GradeId, PPT_LOGO_URL, UiLang, UserSession } from '../types/exam';
import { soundFx } from '../utils/soundFx';

interface GradeSelectSceneProps {
  lang: UiLang;
  user: UserSession;
  loadingGrade: GradeId | null;
  darkMode: boolean;
  muted: boolean;
  onSelectGrade: (grade: GradeId) => void;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onToggleMute: () => void;
  onLogout: () => void;
}

export const GradeSelectScene: React.FC<GradeSelectSceneProps> = ({
  lang,
  user,
  loadingGrade,
  darkMode,
  muted,
  onSelectGrade,
  onToggleLang,
  onToggleTheme,
  onToggleMute,
  onLogout,
}) => {
  const [logoFailed, setLogoFailed] = useState(false);
  const isAr = lang === 'ar';
  const allowedGrades = user.allowedGrades?.length ? user.allowedGrades : (['g4'] as GradeId[]);
  const ArrowIcon = isAr ? ArrowLeft : ArrowRight;

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="min-h-screen bg-[#F4F6FA] dark:bg-[#060913] text-slate-900 dark:text-slate-100 relative overflow-x-hidden flex flex-col"
    >
      {/* Ambient Radial Aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-0 left-1/2 -translate-x-1/2 w-[1000px] h-[420px] bg-[#0070D1]/12 dark:bg-[#0070D1]/18 blur-[130px] z-0"
      />

      {/* Minimal Header */}
      <header className="relative z-10 w-full border-b border-slate-200 dark:border-white/10 bg-white/80 dark:bg-[#060913]/80 backdrop-blur-xl">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-white/10 border border-slate-200 dark:border-white/15 flex items-center justify-center overflow-hidden shadow-sm">
              {!logoFailed ? (
                <img
                  src={PPT_LOGO_URL}
                  alt="PPT Logo"
                  draggable={false}
                  onError={() => setLogoFailed(true)}
                  className="w-full h-full object-contain p-1 select-none"
                />
              ) : (
                <span className="font-display text-xs font-extrabold text-[#0070D1]">PPT</span>
              )}
            </span>
            <div>
              <div className="font-display text-base sm:text-lg font-extrabold tracking-tight">
                {tr(lang, 'brandName')}
              </div>
              <div className="text-[11px] font-semibold text-[#0070D1] dark:text-sky-400">
                {tr(lang, 'brandSub')}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => {
                soundFx.playTap();
                onToggleLang();
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-white/10 hover:border-[#0070D1] border border-transparent text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-[#0070D1] dark:text-sky-400" />
              <span>{tr(lang, 'langSwitch')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundFx.playTap();
                onToggleMute();
              }}
              aria-label={muted ? 'Unmute UI sounds' : 'Mute UI sounds'}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => {
                soundFx.playTap();
                onToggleTheme();
              }}
              aria-label="Toggle theme"
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => {
                soundFx.playTap();
                onLogout();
              }}
              className="px-3 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isAr ? 'خروج' : 'Sign out'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 sm:px-6 py-10">
        <div className="w-full max-w-[1040px] space-y-8">
          <div className="text-center max-w-2xl mx-auto space-y-3">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#0070D1]/10 dark:bg-[#0070D1]/20 border border-[#0070D1]/25 text-xs font-bold text-[#0070D1] dark:text-sky-300">
              <GraduationCap className="w-4 h-4" />
              <span>
                {isAr
                  ? `أهلاً بيك يا ${user.username}`
                  : `Welcome, ${user.username}`}
              </span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              {isAr ? 'اختر المرحلة الدراسية للبدء' : 'Choose Your Grade Level'}
            </h1>

            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300">
              {user.isDemo
                ? isAr
                  ? 'النسخة التجريبية متاحة على الدرس الأول من أولى إعدادي (Prep 1) — اضغط للدخول.'
                  : 'Demo Mode unlocks the first lesson of Prep 1 — click below to start.'
                : allowedGrades.length > 1
                ? isAr
                  ? `متاح في اشتراكك ${allowedGrades.length} مراحل — اختر المرحلة اللي عايز تجهز لها الامتحان دلوقتي.`
                  : `${allowedGrades.length} grades are active on your account — select a grade to load its question bank.`
                : isAr
                ? 'اضغط على مرحلتك المشترك فيها للدخول وتحميل بنك الأسئلة.'
                : 'Select your subscribed grade below to load its question bank.'}
            </p>
          </div>

          <div
            className={`grid gap-5 ${
              allowedGrades.length === 1
                ? 'grid-cols-1 max-w-md mx-auto'
                : allowedGrades.length === 2
                ? 'grid-cols-1 sm:grid-cols-2 max-w-2xl mx-auto'
                : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
            }`}
          >
            {allowedGrades.map((gradeId, idx) => {
              const meta = GRADE_CONFIGS[gradeId];
              const isBusy = loadingGrade === gradeId;
              const disabled = loadingGrade !== null;

              return (
                <motion.button
                  key={gradeId}
                  type="button"
                  disabled={disabled}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.04, duration: 0.25 }}
                  whileHover={!disabled ? { y: -4 } : undefined}
                  whileTap={!disabled ? { scale: 0.985 } : undefined}
                  onClick={() => {
                    soundFx.playSelect();
                    onSelectGrade(gradeId);
                  }}
                  className={`group text-start p-7 rounded-3xl border-2 transition-all flex flex-col justify-between min-h-[190px] cursor-pointer disabled:cursor-wait ${
                    isBusy
                      ? 'bg-[#0070D1]/12 border-[#0070D1] shadow-xl shadow-[#0070D1]/20'
                      : 'bg-white dark:bg-[#0D1322] border-slate-200 dark:border-white/10 hover:border-[#0070D1] hover:shadow-xl hover:shadow-[#0070D1]/12'
                  }`}
                >
                  <div className="flex items-start justify-between w-full gap-3">
                    <div className="w-13 h-13 rounded-2xl bg-[#0070D1]/12 dark:bg-[#0070D1]/20 text-[#0070D1] dark:text-sky-400 flex items-center justify-center font-display text-lg font-extrabold border border-[#0070D1]/25 group-hover:bg-[#0070D1] group-hover:text-white transition">
                      {meta.shortLabel}
                    </div>
                    <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-white/5 flex items-center justify-center text-slate-400 group-hover:bg-[#0070D1]/15 group-hover:text-[#0070D1] dark:group-hover:text-sky-400 transition">
                      {isBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[#0070D1]" />
                      ) : (
                        <ArrowIcon className="w-4 h-4" />
                      )}
                    </div>
                  </div>

                  <div className="mt-6 space-y-1">
                    <div className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
                      {isAr ? meta.labelAr : meta.labelEn}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                      <BookOpen className="w-3.5 h-3.5 text-[#0070D1] dark:text-sky-400" />
                      <span>
                        {isBusy
                          ? isAr
                            ? 'جاري تحميل بنك الأسئلة...'
                            : 'Loading question bank...'
                          : isAr
                          ? `${meta.labelEn} Science`
                          : meta.labelAr}
                      </span>
                    </div>
                  </div>
                </motion.button>
              );
            })}
          </div>
        </div>
      </main>
    </div>
  );
};
