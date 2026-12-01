import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, Layers, Minus, Plus, SlidersHorizontal } from 'lucide-react';
import { UiLang } from '../types/exam';
import { soundFx } from '../utils/soundFx';

interface InteractiveCountSliderProps {
  lang: UiLang;
  value: number;
  max: number;
  onChange: (nextValue: number) => void;
}

export const InteractiveCountSlider: React.FC<InteractiveCountSliderProps> = ({
  lang,
  value,
  max,
  onChange,
}) => {
  const isAr = lang === 'ar';
  const containerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const lastSoundTimeRef = useRef<number>(0);
  const lastWheelTimeRef = useRef<number>(0);
  const prevValueRef = useRef<number>(value);
  const [isDragging, setIsDragging] = useState(false);
  const [isHovering, setIsHovering] = useState(false);

  const safeMax = Math.max(0, max);
  const clamped = Math.max(0, Math.min(value, safeMax));
  const direction = clamped >= prevValueRef.current ? 1 : -1;
  if (prevValueRef.current !== clamped) {
    prevValueRef.current = clamped;
  }

  const percent = safeMax > 0 ? (clamped / safeMax) * 100 : 0;

  const commitValue = useCallback(
    (nextVal: number, playTick = true) => {
      const clampedNext = Math.max(0, Math.min(safeMax, Math.round(nextVal)));
      if (clampedNext === clamped) return;
      if (playTick) {
        const now = performance.now();
        if (now - lastSoundTimeRef.current > 45) {
          lastSoundTimeRef.current = now;
          if (clampedNext > clamped) soundFx.playSelect();
          else soundFx.playTap();
        }
      }
      onChange(clampedNext);
    },
    [clamped, safeMax, onChange]
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (safeMax <= 0) return;
      if (Math.abs(e.deltaY) < 2 && Math.abs(e.deltaX) < 2) return;
      e.preventDefault();
      const now = performance.now();
      if (now - lastWheelTimeRef.current < 38) return;
      lastWheelTimeRef.current = now;
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (delta < 0) {
        commitValue(clamped + 1);
      } else if (delta > 0) {
        commitValue(clamped - 1);
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [clamped, safeMax, commitValue]);

  const valueFromClientX = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el || safeMax === 0) return 0;
      const rect = el.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      return Math.round(ratio * safeMax);
    },
    [safeMax]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (safeMax === 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    commitValue(valueFromClientX(e.clientX));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || safeMax === 0) return;
    commitValue(valueFromClientX(e.clientX));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setIsDragging(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (safeMax === 0) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      commitValue(clamped + 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      commitValue(clamped - 1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      commitValue(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      commitValue(safeMax);
    }
  };

  const ticks = useMemo(() => {
    if (safeMax <= 0) return [0];
    if (safeMax <= 14) {
      return Array.from({ length: safeMax + 1 }, (_, i) => i);
    }
    const raw = [
      0,
      Math.round(safeMax * 0.25),
      Math.round(safeMax * 0.5),
      Math.round(safeMax * 0.75),
      safeMax,
    ];
    return Array.from(new Set(raw));
  }, [safeMax]);

  const quickNumbers = useMemo(() => {
    const candidates = [0, 1, 2, 3, 4, 5, 8, 10, 12, 15];
    const filtered = candidates.filter((n) => n <= safeMax);
    if (safeMax > 0 && !filtered.includes(safeMax)) {
      filtered.push(safeMax);
    }
    return filtered;
  }, [safeMax]);

  const slotCount = Math.min(safeMax, 24);

  const statusMeta = useMemo(() => {
    if (clamped === 0) {
      return {
        label: isAr ? 'متخطى (0 سؤال)' : 'Skipped (0 selected)',
        color: 'text-slate-500 dark:text-slate-400',
        ringStroke: '#94A3B8',
      };
    }
    if (clamped === safeMax && safeMax > 0) {
      return {
        label: isAr ? 'كل الأسئلة المتاحة' : 'Full Pool Active',
        color: 'text-emerald-600 dark:text-emerald-400',
        ringStroke: '#10B981',
      };
    }
    return {
      label: isAr ? `تغطية ${Math.round(percent)}% من النوع ده` : `${Math.round(percent)}% of section pool`,
      color: 'text-[#0070D1] dark:text-sky-400',
      ringStroke: '#0070D1',
    };
  }, [clamped, safeMax, percent, isAr]);

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (percent / 100) * circumference;

  return (
    <div
      ref={containerRef}
      title={isAr ? 'استخدم عجلة الماوس لزيادة أو تقليل العدد' : 'Scroll mouse wheel to adjust count'}
      className="p-6 sm:p-7 rounded-2xl bg-slate-50 dark:bg-white/[0.035] border border-slate-200 dark:border-white/10 space-y-6 select-none"
    >
      {/* Top Meta Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
        <div className="flex items-center gap-2 font-bold text-slate-700 dark:text-slate-200">
          <SlidersHorizontal className="w-4 h-4 text-[#0070D1] dark:text-sky-400" />
          <span>{isAr ? 'اسحب الشريط أو استخدم سكرول الماوس' : 'Drag track or scroll mouse wheel'}</span>
        </div>
        <div className={`flex items-center gap-1.5 font-bold tabular-nums ${statusMeta.color}`}>
          {clamped === safeMax && safeMax > 0 ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <Layers className="w-4 h-4 shrink-0" />
          )}
          <span>{statusMeta.label}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono text-slate-500 dark:text-slate-400">
            {safeMax} {isAr ? 'متاح' : 'max'}
          </span>
        </div>
      </div>

      {/* Tactile Stepper + Animated Numeric Ring Gauge */}
      <div dir="ltr" className="flex items-center justify-center gap-5 sm:gap-8">
        <motion.button
          type="button"
          whileTap={{ scale: 0.9 }}
          whileHover={{ scale: 1.05 }}
          transition={{ duration: 0.14 }}
          disabled={clamped <= 0}
          onClick={() => commitValue(clamped - 1)}
          className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white dark:bg-white/10 border-2 border-slate-200 dark:border-white/15 hover:border-[#0070D1] text-slate-800 dark:text-white flex items-center justify-center shadow-sm disabled:opacity-35 cursor-pointer transition-colors"
          aria-label="Decrease question count"
        >
          <Minus className="w-6 h-6 sm:w-7 sm:h-7" />
        </motion.button>

        {/* Animated Circular Radial Gauge + Rolling Counter */}
        <div className="relative w-28 h-28 sm:w-32 sm:h-32 flex items-center justify-center shrink-0">
          <svg
            className="w-full h-full -rotate-90 drop-shadow-[0_4px_14px_rgba(0,112,209,0.2)]"
            viewBox="0 0 104 104"
          >
            <circle
              cx="52"
              cy="52"
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeWidth="7"
              className="text-slate-200 dark:text-white/10"
            />
            <motion.circle
              cx="52"
              cy="52"
              r={radius}
              fill="none"
              stroke={statusMeta.ringStroke}
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={circumference}
              animate={{ strokeDashoffset: dashOffset }}
              transition={{ type: 'spring', stiffness: 260, damping: 28 }}
            />
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center overflow-hidden">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={clamped}
                initial={{ opacity: 0, y: direction > 0 ? 16 : -16, scale: 0.8 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: direction > 0 ? -16 : 16, scale: 0.8 }}
                transition={{ type: 'spring', stiffness: 460, damping: 28 }}
                className="font-mono text-4xl sm:text-5xl font-extrabold text-slate-900 dark:text-white tabular-nums leading-none"
              >
                {clamped}
              </motion.span>
            </AnimatePresence>
            <span className="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
              / {safeMax}
            </span>
          </div>
        </div>

        <motion.button
          type="button"
          whileTap={{ scale: 0.9 }}
          whileHover={{ scale: 1.05 }}
          transition={{ duration: 0.14 }}
          disabled={clamped >= safeMax}
          onClick={() => commitValue(clamped + 1)}
          className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-[#0070D1] hover:bg-[#0080EE] text-white flex items-center justify-center shadow-lg shadow-[#0070D1]/35 disabled:opacity-35 cursor-pointer transition-colors"
          aria-label="Increase question count"
        >
          <Plus className="w-6 h-6 sm:w-7 sm:h-7" />
        </motion.button>
      </div>

      {/* Kinetic Custom Pointer-Capture Scrubbing Track */}
      <div dir="ltr" className="pt-9 pb-1 px-2">
        <div
          ref={trackRef}
          role="slider"
          tabIndex={0}
          aria-label={isAr ? 'عدد الأسئلة' : 'Number of questions'}
          aria-valuemin={0}
          aria-valuemax={safeMax}
          aria-valuenow={clamped}
          onKeyDown={handleKeyDown}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onMouseEnter={() => setIsHovering(true)}
          onMouseLeave={() => setIsHovering(false)}
          className="relative h-8 flex items-center cursor-pointer touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0070D1] rounded-full"
        >
          {/* Floating Live Tooltip Bubble */}
          <motion.div
            animate={{
              left: `${percent}%`,
              scale: isDragging ? 1.14 : isHovering ? 1.06 : 1,
              y: isDragging ? -6 : 0,
            }}
            transition={{ type: 'spring', stiffness: 450, damping: 32 }}
            style={{ transform: 'translateX(-50%)' }}
            className={`pointer-events-none absolute -top-9 px-2.5 py-1 rounded-lg font-mono text-xs font-extrabold tabular-nums shadow-lg border whitespace-nowrap ${
              isDragging
                ? 'bg-[#0070D1] text-white border-sky-300 shadow-[#0070D1]/40'
                : 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-700 dark:border-slate-200'
            }`}
          >
            {clamped} {isAr ? 'سؤال' : 'Q'}
            <span
              className={`absolute left-1/2 -translate-x-1/2 -bottom-1 w-2 h-2 rotate-45 ${
                isDragging ? 'bg-[#0070D1]' : 'bg-slate-900 dark:bg-white'
              }`}
            />
          </motion.div>

          {/* Base Track */}
          <div className="relative w-full h-3.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden shadow-inner">
            {/* Animated Energy Fill */}
            <motion.div
              animate={{ width: `${percent}%` }}
              transition={
                isDragging
                  ? { duration: 0.04, ease: 'linear' }
                  : { type: 'spring', stiffness: 360, damping: 30 }
              }
              className="h-full rounded-full bg-gradient-to-r from-[#0070D1] via-[#0EA5E9] to-[#38BDF8] relative overflow-hidden"
            >
              <div className="studio-slider-shimmer absolute inset-0 opacity-60" />
            </motion.div>
          </div>

          {/* Clickable Milestone Dots on Track */}
          {ticks.map((t) => {
            const tickPct = safeMax > 0 ? (t / safeMax) * 100 : 0;
            const passed = t <= clamped;
            return (
              <span
                key={`dot-${t}`}
                style={{ left: `${tickPct}%`, transform: 'translate(-50%, -50%)' }}
                className={`pointer-events-none absolute top-1/2 w-1.5 h-1.5 rounded-full transition-colors ${
                  passed ? 'bg-white/90' : 'bg-slate-400/70 dark:bg-white/30'
                }`}
              />
            );
          })}

          {/* Draggable Thumb Handle + Halo */}
          <motion.div
            animate={{
              left: `${percent}%`,
              scale: isDragging ? 1.24 : isHovering ? 1.12 : 1,
            }}
            transition={
              isDragging
                ? { duration: 0.04, ease: 'linear' }
                : { type: 'spring', stiffness: 450, damping: 28 }
            }
            style={{ transform: 'translate(-50%, -50%)' }}
            className="pointer-events-none absolute top-1/2 w-7 h-7 rounded-full bg-white border-[3.5px] border-[#0070D1] shadow-[0_4px_18px_rgba(0,112,209,0.55)] flex items-center justify-center"
          >
            <span
              className={`w-2 h-2 rounded-full transition-colors ${
                isDragging ? 'bg-[#0EA5E9]' : 'bg-[#0070D1]'
              }`}
            />
            {isDragging && (
              <span className="absolute -inset-2.5 rounded-full bg-[#0070D1]/25 animate-ping" />
            )}
          </motion.div>
        </div>

        {/* Clickable Ruler Labels */}
        <div className="relative h-6 mt-1.5">
          {ticks.map((t) => {
            const tickPct = safeMax > 0 ? (t / safeMax) * 100 : 0;
            const isCurrent = t === clamped;
            return (
              <button
                key={`lbl-${t}`}
                type="button"
                onClick={() => commitValue(t)}
                style={{ left: `${tickPct}%`, transform: 'translateX(-50%)' }}
                className={`absolute top-0 px-1.5 py-0.5 rounded text-[11px] font-mono font-bold tabular-nums cursor-pointer transition-colors ${
                  isCurrent
                    ? 'text-[#0070D1] dark:text-sky-400 bg-[#0070D1]/10'
                    : 'text-slate-400 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                {t}
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive Slot Bars Visualizer (click any slot to jump!) */}
      {slotCount > 1 && (
        <div dir="ltr" className="space-y-1.5">
          <div className="flex items-center gap-1 h-4">
            {Array.from({ length: slotCount }, (_, idx) => {
              const mappedVal =
                safeMax <= slotCount
                  ? idx + 1
                  : Math.round(((idx + 1) / slotCount) * safeMax);
              const active = clamped >= mappedVal;
              return (
                <motion.button
                  key={idx}
                  type="button"
                  whileHover={{ scaleY: 1.35 }}
                  whileTap={{ scaleY: 0.85 }}
                  transition={{ duration: 0.12 }}
                  onClick={() =>
                    commitValue(clamped === 1 && mappedVal === 1 ? 0 : mappedVal)
                  }
                  title={`${mappedVal}`}
                  className={`flex-1 h-2.5 rounded-sm cursor-pointer transition-colors ${
                    active
                      ? clamped === safeMax
                        ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.45)]'
                        : 'bg-[#0070D1] shadow-[0_0_8px_rgba(0,112,209,0.4)]'
                      : 'bg-slate-200 dark:bg-white/10 hover:bg-[#0070D1]/40'
                  }`}
                />
              );
            })}
          </div>
        </div>
      )}

      {/* Quick Number Jump Buttons */}
      <div dir="ltr" className="flex flex-wrap items-center gap-2 pt-1">
        {quickNumbers.map((num) => {
          const active = clamped === num;
          return (
            <motion.button
              key={num}
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={{ duration: 0.12 }}
              onClick={() => commitValue(num)}
              className={`px-3.5 py-1.5 rounded-xl font-mono text-xs sm:text-sm font-bold transition-colors cursor-pointer tabular-nums ${
                active
                  ? 'bg-[#0070D1] text-white shadow-md shadow-[#0070D1]/25'
                  : 'bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:border-[#0070D1]'
              }`}
            >
              {num === safeMax && safeMax > 0 ? `Max (${num})` : num}
            </motion.button>
          );
        })}
      </div>
    </div>
  );
};
