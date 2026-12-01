import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { PPT_LOGO_URL, UiLang } from '../types/exam';

interface AppIntroProps {
  lang: UiLang;
  onFinish: () => void;
}

export const AppIntro: React.FC<AppIntroProps> = ({ lang, onFinish }) => {
  const prefersReduced = useReducedMotion();
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    const duration = prefersReduced ? 450 : 1550;
    const timer = window.setTimeout(onFinish, duration);
    return () => window.clearTimeout(timer);
  }, [onFinish, prefersReduced]);

  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{
        opacity: 0,
        scale: prefersReduced ? 1 : 1.06,
        filter: prefersReduced ? 'none' : 'blur(10px)',
      }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      onClick={onFinish}
      className="fixed inset-0 z-50 bg-[#060913] flex flex-col items-center justify-center p-6 cursor-pointer select-none overflow-hidden"
    >
      {/* Ambient radial light */}
      <motion.div
        aria-hidden="true"
        initial={{ opacity: 0, scale: 0.6 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
        className="pointer-events-none absolute w-[460px] h-[460px] rounded-full bg-[#0070D1]/25 blur-[110px]"
      />

      <div className="relative flex flex-col items-center">
        {/* Expanding ring */}
        {!prefersReduced && (
          <motion.div
            aria-hidden="true"
            initial={{ scale: 0.7, opacity: 0.8 }}
            animate={{ scale: 1.55, opacity: 0 }}
            transition={{ duration: 1.15, ease: [0.16, 1, 0.3, 1] }}
            className="absolute inset-0 rounded-[28px] border border-sky-400/50"
          />
        )}

        {/* Logo Card */}
        <motion.div
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.72, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 260, damping: 22 }}
          className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-[26px] bg-white/10 backdrop-blur-xl border border-white/20 shadow-[0_20px_60px_rgba(0,112,209,0.4)] flex items-center justify-center overflow-hidden"
        >
          {!logoFailed ? (
            <img
              src={PPT_LOGO_URL}
              alt="PPT Logo"
              draggable={false}
              onError={() => setLogoFailed(true)}
              className="w-full h-full object-contain p-3"
            />
          ) : (
            <span className="font-display text-3xl font-extrabold text-sky-400">PPT</span>
          )}
        </motion.div>

        {/* Minimal Wordmark */}
        <motion.div
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: prefersReduced ? 0 : 0.25, duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="mt-5 text-center space-y-1"
        >
          <div className="font-display text-xl sm:text-2xl font-extrabold tracking-wide text-white">
            EXAM GENERATOR
          </div>
          <div className="text-xs font-semibold tracking-widest uppercase text-sky-400/90">
            {lang === 'ar' ? 'العلوم والساينس · المراحل 4 إلى 10' : 'Grades 4 – 10 Science'}
          </div>
        </motion.div>

        {/* Sleek loading bar */}
        <div className="mt-6 w-32 h-1 rounded-full bg-white/10 overflow-hidden">
          <motion.div
            initial={{ x: '-100%' }}
            animate={{ x: '0%' }}
            transition={{ duration: prefersReduced ? 0.35 : 1.3, ease: [0.22, 1, 0.36, 1] }}
            className="h-full w-full rounded-full bg-gradient-to-r from-[#0070D1] to-sky-400"
          />
        </div>
      </div>
    </motion.div>
  );
};
