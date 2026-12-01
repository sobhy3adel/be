import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Calculator,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Edit3,
  FileText,
  FlaskConical,
  GitCompare,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  Lightbulb,
  ListChecks,
  Microscope,
  PenLine,
  Rocket,
  Sliders,
  Sparkles,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { tr } from '../i18n/translations';
import {
  EditionMode,
  ExamSettings,
  QUESTION_TYPE_LABELS,
  QUESTION_TYPE_ORDER,
  Question,
  QuestionType,
  UiLang,
} from '../types/exam';
import { parseRichText } from '../utils/richText';
import { soundFx } from '../utils/soundFx';
import { InteractiveCountSlider } from './InteractiveCountSlider';

const SampleRichText: React.FC<{ text: string }> = ({ text }) => (
  <>
    {parseRichText(text).map((seg, i) => {
      let node: React.ReactNode = seg.text;
      if (seg.underline) {
        node = (
          <u className="underline decoration-2 underline-offset-4 decoration-[#0070D1] dark:decoration-sky-400">
            {node}
          </u>
        );
      }
      if (seg.bold) node = <strong>{node}</strong>;
      if (seg.italic) node = <em>{node}</em>;
      return <React.Fragment key={i}>{node}</React.Fragment>;
    })}
  </>
);

type ConfigStage = 'models' | 'mode' | 'per-type' | 'header';

interface CountConfigSceneProps {
  lang: UiLang;
  counts: Record<QuestionType, number>;
  available: Record<QuestionType, number>;
  pool: Question[];
  onChangeCount: (type: QuestionType, val: number) => void;
  onApplyPreset: (preset: 'quick' | 'monthly' | 'midterm' | 'final') => void;
  onResetCounts: () => void;
  includeCustom: boolean;
  onToggleCustom: (val: boolean) => void;
  customCount: number;
  settings: ExamSettings;
  onUpdateSettings: (patch: Partial<ExamSettings>) => void;
  onBack: () => void;
  onGenerate: () => void;
  isDemo?: boolean;
  maxAllowedModels?: number;
  allowCustomQuestions?: boolean;
  maxQuestions?: number | null;
}

const TYPE_ICONS: Record<QuestionType, React.ComponentType<{ className?: string }>> = {
  choose: ListChecks,
  'Choose all': CheckCircle2,
  '√ or X': Check,
  Complete: Edit3,
  Correct: PenLine,
  'Give Reason': HelpCircle,
  'What Happens': Zap,
  'Scientific Term': FlaskConical,
  Define: BookOpen,
  'What is meant by': BookOpen,
  Compare: GitCompare,
  'Give an evidence': Lightbulb,
  'Practical experiment': Microscope,
  'Answer The Following': FileText,
  Problems: Calculator,
  'Look and answer': ImageIcon,
};

const TYPE_DESCRIPTIONS: Record<UiLang, Record<QuestionType, string>> = {
  ar: {
    choose: 'اختيار واحد من 4 إجابات.',
    'Choose all': 'اختيار كل الإجابات الصح.',
    '√ or X': 'صح ولا غلط (√ / X).',
    Complete: 'أكمل بالكلمة المناسبة.',
    Correct: 'صوّب ما تحته خط.',
    'Give Reason': 'علل / اذكر السبب.',
    'What Happens': 'ماذا يحدث لو...',
    'Scientific Term': 'اكتب المصطلح العلمي.',
    Define: 'عرّف المفهوم العلمي.',
    'What is meant by': 'ما المقصود بـ...',
    Compare: 'قارن بين مفهومين أو أكثر.',
    'Give an evidence': 'اذكر الدليل العلمي.',
    'Practical experiment': 'تجربة عملية وملاحظة واستنتاج.',
    'Answer The Following': 'أجب عن الأسئلة.',
    Problems: 'مسائل علمية وحسابية وتطبيقات بالقوانين.',
    'Look and answer': 'سؤال بصورة توضيحية.',
  },
  en: {
    choose: 'Single correct choice (A–D).',
    'Choose all': 'Select all correct options.',
    '√ or X': 'True or False statement.',
    Complete: 'Fill in the blank.',
    Correct: 'Correct the underlined word.',
    'Give Reason': 'Short explanation question.',
    'What Happens': 'Cause & effect question.',
    'Scientific Term': 'Write the scientific term.',
    Define: 'Define the concept.',
    'What is meant by': 'Explain what is meant by the term.',
    Compare: 'Compare two or more concepts.',
    'Give an evidence': 'Provide scientific evidence.',
    'Practical experiment': 'Practical experiment & observation.',
    'Answer The Following': 'Short written answer.',
    Problems: 'Numerical & formula-based calculation problems.',
    'Look and answer': 'Diagram-based question.',
  },
};

export const CountConfigScene: React.FC<CountConfigSceneProps> = ({
  lang,
  counts,
  available,
  pool,
  onChangeCount,
  onApplyPreset,
  includeCustom,
  onToggleCustom,
  customCount,
  settings,
  onUpdateSettings,
  onBack,
  onGenerate,
  isDemo = false,
  maxAllowedModels = 4,
  allowCustomQuestions = true,
  maxQuestions = null,
}) => {
  const isAr = lang === 'ar';
  const isRevision = settings.editionMode === 'revision';
  const [stage, setStage] = useState<ConfigStage>('models');
  const [selectedPresetName, setSelectedPresetName] = useState<string>('Custom Setup');
  const [typeStepIdx, setTypeStepIdx] = useState<number>(0);

  const availableTypes = useMemo(
    () => QUESTION_TYPE_ORDER.filter((t) => (available[t] || 0) > 0),
    [available]
  );

  const safeTypeIdx = Math.min(typeStepIdx, Math.max(0, availableTypes.length - 1));
  const currentType = availableTypes[safeTypeIdx] || 'choose';

  const totalSelected = QUESTION_TYPE_ORDER.reduce((sum, t) => sum + (counts[t] || 0), 0);
  const totalAvailable = QUESTION_TYPE_ORDER.reduce((sum, t) => sum + (available[t] || 0), 0);
  const estimatedMarks = QUESTION_TYPE_ORDER.reduce(
    (sum, t) => sum + (counts[t] || 0) * (settings.defaultPointsByType[t] ?? 1),
    0
  );

  const sampleQuestion = useMemo(
    () => pool.find((q) => q.type === currentType),
    [pool, currentType]
  );

  const handleLogoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      onUpdateSettings({ logoData: reader.result as string });
    };
    reader.readAsDataURL(file);
  };

  const handleWatermarkFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      onUpdateSettings({ watermarkImage: reader.result as string });
    };
    reader.readAsDataURL(file);
  };

  const handleSetEdition = (editionMode: EditionMode) => {
    soundFx.playSelect();
    onUpdateSettings({ editionMode });
  };

  const handleChoosePreset = (
    preset: 'quick' | 'monthly' | 'midterm' | 'final',
    label: string
  ) => {
    soundFx.playSelect();
    onApplyPreset(preset);
    setSelectedPresetName(label);
    setStageDir(1);
    setStage('header');
  };

  const handleStartCustomPerType = () => {
    soundFx.playSelect();
    setSelectedPresetName('Custom Setup');
    setTypeStepIdx(0);
    setStageDir(1);
    setStage('per-type');
  };

  const wizardSteps: { id: ConfigStage; label: string }[] = [
    { id: 'models', label: tr(lang, 'stepModels') },
    { id: 'mode', label: tr(lang, 'stepStyle') },
    ...(selectedPresetName === 'Custom Setup'
      ? [{ id: 'per-type' as ConfigStage, label: tr(lang, 'stepTypes') }]
      : []),
    {
      id: 'header',
      label:
        selectedPresetName === 'Custom Setup'
          ? `4. ${tr(lang, 'stepHeader')}`
          : `3. ${tr(lang, 'stepHeader')}`,
    },
  ];

  const currentMax = available[currentType] || 0;
  const currentVal = Math.min(counts[currentType] || 0, currentMax);

  const gradeDisplay = (settings.gradeLabel || 'Grade 4').trim();
  const defaultExamTitle = `${gradeDisplay} Science Examination`;
  const defaultRevisionTitle = `${gradeDisplay} Science — Revision Sheet`;

  const previewTitle = (() => {
    const raw = (settings.title || '').trim();
    if (isRevision && (!raw || /Science Examination$/i.test(raw))) {
      return defaultRevisionTitle;
    }
    return raw || defaultExamTitle;
  })();

  const BackIcon = isAr ? ArrowRight : ArrowLeft;
  const NextIcon = isAr ? ArrowLeft : ArrowRight;

  const wizardStepOrder: Record<ConfigStage, number> = {
    models: 0,
    mode: 1,
    'per-type': 2,
    header: 3,
  };
  const [stageDir, setStageDir] = useState(1);
  const goToStage = (next: ConfigStage) => {
    setStageDir(wizardStepOrder[next] >= wizardStepOrder[stage] ? 1 : -1);
    setStage(next);
  };

  return (
    <section className="space-y-8">
      {/* Top Sub-step Stepper Bar with Morph Pill */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-white/10">
        <div className="flex flex-wrap items-center gap-2">
          {wizardSteps.map((s) => {
            const active = stage === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  soundFx.playTap();
                  goToStage(s.id);
                }}
                className={`relative px-4 py-2 rounded-xl text-sm font-bold transition cursor-pointer ${
                  active
                    ? 'text-white'
                    : 'bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:border-[#0070D1]/50'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="configStageMorphPill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-[#0070D1] shadow-md shadow-[#0070D1]/25"
                  />
                )}
                <span className="relative z-10">{s.label}</span>
              </button>
            );
          })}
        </div>

        <div className="text-sm font-semibold text-slate-600 dark:text-slate-300 tabular-nums flex flex-wrap items-center gap-2">
          <span>
            {tr(lang, 'poolLabel')}{' '}
            <strong className="text-slate-900 dark:text-white">{totalAvailable}</strong>{' '}
            {tr(lang, 'questionsWord')} · {tr(lang, 'selectedLabel')}{' '}
            <strong
              className={
                maxQuestions !== null && totalSelected > maxQuestions
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-[#0070D1] dark:text-sky-400'
              }
            >
              {totalSelected}
              {maxQuestions !== null ? ` / ${maxQuestions}` : ''}
            </strong>
          </span>
          {maxQuestions !== null && (
            <span className="px-2.5 py-0.5 rounded-lg bg-[#0070D1]/10 border border-[#0070D1]/25 text-xs font-bold text-[#0070D1] dark:text-sky-300">
              {isAr ? `حد الباقة: ${maxQuestions} سؤال` : `Plan cap: ${maxQuestions} Qs`}
            </span>
          )}
        </div>
      </div>

      <AnimatePresence mode="wait" custom={stageDir}>
        <motion.div
          key={stage}
          custom={stageDir}
          initial={{ opacity: 0, scale: 0.975, x: (isAr ? -1 : 1) * stageDir * 28 }}
          animate={{ opacity: 1, scale: 1, x: 0 }}
          exit={{ opacity: 0, scale: 1.012, x: (isAr ? -1 : 1) * stageDir * -24 }}
          transition={{ type: 'spring', stiffness: 330, damping: 30, mass: 0.8 }}
        >

      {/* ===================================================================== */}
      {/* STAGE 1: INTERACTIVE MODEL COUNT SELECTOR                             */}
      {/* ===================================================================== */}
      {stage === 'models' && (
        <div className="space-y-8">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <div className="w-16 h-16 rounded-2xl bg-[#0070D1]/12 dark:bg-[#0070D1]/20 border border-[#0070D1]/30 flex items-center justify-center text-[#0070D1] dark:text-sky-400 mx-auto mb-4">
              <Layers className="w-8 h-8" />
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              {tr(lang, 'modelsQuestion')}
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-300">
              {tr(lang, 'modelsSub')}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              {
                n: 1,
                title: tr(lang, 'model1Title'),
                badge: tr(lang, 'model1Badge'),
                desc: tr(lang, 'model1Desc'),
                sheets: ['A'],
              },
              {
                n: 2,
                title: tr(lang, 'model2Title'),
                badge: tr(lang, 'model2Badge'),
                desc: tr(lang, 'model2Desc'),
                sheets: ['A', 'B'],
              },
              {
                n: 3,
                title: tr(lang, 'model3Title'),
                badge: tr(lang, 'model3Badge'),
                desc: tr(lang, 'model3Desc'),
                sheets: ['A', 'B', 'C'],
              },
              {
                n: 4,
                title: tr(lang, 'model4Title'),
                badge: tr(lang, 'model4Badge'),
                desc: tr(lang, 'model4Desc'),
                sheets: ['A', 'B', 'C', 'D'],
              },
            ].map((opt) => {
              const selected = settings.modelsCount === opt.n;
              const disabledByPlan = opt.n > maxAllowedModels;
              return (
                <button
                  key={opt.n}
                  type="button"
                  disabled={disabledByPlan}
                  onClick={() => {
                    if (disabledByPlan) return;
                    soundFx.playSelect();
                    onUpdateSettings({ modelsCount: opt.n });
                  }}
                  className={`studio-card text-start p-6 rounded-3xl border-2 flex flex-col justify-between min-h-[240px] ${
                    disabledByPlan
                      ? 'opacity-45 cursor-not-allowed bg-slate-100 dark:bg-white/5 border-slate-200 dark:border-white/10'
                      : selected
                      ? 'cursor-pointer bg-[#0070D1]/10 dark:bg-[#0070D1]/15 border-[#0070D1] shadow-[0_14px_36px_rgba(0,112,209,0.24)]'
                      : 'cursor-pointer bg-white dark:bg-[#0D1322] border-slate-200 dark:border-white/10 hover:border-[#0070D1]/60'
                  }`}
                >
                  <div className="flex items-start justify-between w-full">
                    <div dir="ltr" className="flex items-center -space-x-2.5">
                      {opt.sheets.map((letter) => (
                        <div
                          key={letter}
                          className={`w-11 h-14 rounded-xl border-2 flex items-center justify-center font-display text-lg font-extrabold shadow-sm transition ${
                            selected
                              ? 'bg-[#0070D1] border-white dark:border-[#0D1322] text-white'
                              : 'bg-slate-100 dark:bg-white/10 border-white dark:border-[#0D1322] text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {letter}
                        </div>
                      ))}
                    </div>

                    <span
                      className={`w-8 h-8 rounded-full flex items-center justify-center border-2 transition ${
                        selected
                          ? 'bg-[#0070D1] border-[#0070D1] text-white'
                          : 'border-slate-300 dark:border-white/25 text-transparent'
                      }`}
                    >
                      <Check className="w-5 h-5 stroke-[2.5]" />
                    </span>
                  </div>

                  <div className="mt-6 space-y-1.5">
                    <div className="text-xs font-bold uppercase tracking-wider text-[#0070D1] dark:text-sky-400">
                      {disabledByPlan
                        ? isAr
                          ? 'غير متاح في باقتك'
                          : 'Plan Limit'
                        : opt.badge}
                    </div>
                    <h2 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
                      {opt.title}
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      {opt.desc}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Custom Questions Optional Switch (hidden in Demo Mode or if disabled by admin) */}
          {!isDemo && allowCustomQuestions && (
            <div className="max-w-xl mx-auto p-5 rounded-2xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-white/10 flex items-center justify-between gap-4">
              <div>
                <div className="text-base font-bold text-slate-900 dark:text-white">
                  {tr(lang, 'includeCustomTitle')}
                </div>
                <div className="text-sm text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                  {customCount} {tr(lang, 'includeCustomSub')}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={includeCustom}
                onClick={() => {
                  soundFx.playSelect();
                  onToggleCustom(!includeCustom);
                }}
                className={`w-14 h-8 rounded-full p-1 transition cursor-pointer shrink-0 ${
                  includeCustom ? 'bg-[#0070D1]' : 'bg-slate-300 dark:bg-white/15'
                }`}
              >
                <div
                  className={`w-6 h-6 rounded-full bg-white transition-transform shadow ${
                    includeCustom
                      ? isAr
                        ? '-translate-x-6'
                        : 'translate-x-6'
                      : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          )}

          {/* Nav */}
          <div className="pt-6 border-t border-slate-200 dark:border-white/10 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => {
                soundFx.playTap();
                onBack();
              }}
              className="px-6 py-3 rounded-2xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-base font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2 cursor-pointer"
            >
              <BackIcon className="w-5 h-5" /> {tr(lang, 'back')}
            </button>

            <button
              type="button"
              onClick={() => {
                soundFx.playSelect();
                goToStage('mode');
              }}
              className="px-8 py-3.5 rounded-2xl bg-[#0070D1] hover:bg-[#0080EE] text-white text-base font-bold transition shadow-[0_8px_28px_rgba(0,112,209,0.35)] flex items-center gap-2.5 cursor-pointer"
            >
              {tr(lang, 'continueToStyle')}
              <NextIcon className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* STAGE 2: EDITION MODE (EXAM vs REVISION) + PRESETS / CUSTOM BUILDER   */}
      {/* ===================================================================== */}
      {stage === 'mode' && (
        <div className="space-y-8">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <div className="w-16 h-16 rounded-2xl bg-[#0070D1]/12 dark:bg-[#0070D1]/20 border border-[#0070D1]/30 flex items-center justify-center text-[#0070D1] dark:text-sky-400 mx-auto mb-4">
              <ClipboardList className="w-8 h-8" />
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              {tr(lang, 'styleHeading')}
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-300">{tr(lang, 'styleSub')}</p>
          </div>

          {/* Edition Mode Selector: Exam Edition vs Revision Edition */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-4xl mx-auto">
            {(
              [
                {
                  id: 'exam' as EditionMode,
                  title: tr(lang, 'editionExamTitle'),
                  desc: tr(lang, 'editionExamDesc'),
                  Icon: ClipboardCheck,
                  tag: isAr ? 'بالدرجات والوقت' : 'Graded Test',
                },
                {
                  id: 'revision' as EditionMode,
                  title: tr(lang, 'editionRevisionTitle'),
                  desc: tr(lang, 'editionRevisionDesc'),
                  Icon: Sparkles,
                  tag: isAr ? 'بدون درجات' : 'Revision Mode',
                },
              ] as const
            ).map((ed) => {
              const active = settings.editionMode === ed.id;
              const Icon = ed.Icon;
              return (
                <button
                  key={ed.id}
                  type="button"
                  onClick={() => handleSetEdition(ed.id)}
                  className={`studio-card text-start p-5 sm:p-6 rounded-3xl border-2 flex items-start gap-4 cursor-pointer ${
                    active
                      ? ed.id === 'revision'
                        ? 'bg-emerald-500/10 border-emerald-500 shadow-[0_12px_32px_rgba(16,185,129,0.2)]'
                        : 'bg-[#0070D1]/10 border-[#0070D1] shadow-[0_12px_32px_rgba(0,112,209,0.2)]'
                      : 'bg-white dark:bg-[#0D1322] border-slate-200 dark:border-white/10 hover:border-[#0070D1]/50'
                  }`}
                >
                  <div
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                      active
                        ? ed.id === 'revision'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[#0070D1] text-white'
                        : 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="w-6 h-6" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
                        {ed.title}
                      </h2>
                      <span
                        className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${
                          active
                            ? ed.id === 'revision'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-[#0070D1] text-white'
                            : 'bg-slate-100 dark:bg-white/10 text-slate-500'
                        }`}
                      >
                        {ed.tag}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
                      {ed.desc}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {(
              [
                {
                  id: 'quick',
                  targetCount: 10,
                  title: tr(lang, 'quickQuizTitle'),
                  countLabel: `10 ${tr(lang, 'questionsWord')}`,
                  desc: tr(lang, 'quickQuizDesc'),
                  Icon: Zap,
                  accent: 'text-sky-500 bg-sky-500/10',
                },
                {
                  id: 'monthly',
                  targetCount: 15,
                  title: tr(lang, 'monthlyTitle'),
                  countLabel: `15 ${tr(lang, 'questionsWord')}`,
                  desc: tr(lang, 'monthlyDesc'),
                  Icon: ClipboardList,
                  accent: 'text-emerald-500 bg-emerald-500/10',
                },
                {
                  id: 'midterm',
                  targetCount: 25,
                  title: tr(lang, 'midtermTitle'),
                  countLabel: `25 ${tr(lang, 'questionsWord')}`,
                  desc: tr(lang, 'midtermDesc'),
                  Icon: Award,
                  accent: 'text-amber-500 bg-amber-500/10',
                },
                {
                  id: 'final',
                  targetCount: 40,
                  title: tr(lang, 'finalTitle'),
                  countLabel: `40 ${tr(lang, 'questionsWord')}`,
                  desc: tr(lang, 'finalDesc'),
                  Icon: Rocket,
                  accent: 'text-violet-500 bg-violet-500/10',
                },
              ] as const
            ).map((preset) => {
              const Icon = preset.Icon;
              const blockedByCap = maxQuestions !== null && preset.targetCount > maxQuestions;
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={blockedByCap}
                  onClick={() => {
                    if (blockedByCap) return;
                    handleChoosePreset(preset.id, preset.title);
                  }}
                  className={`studio-card text-start p-6 sm:p-7 rounded-3xl border-2 flex flex-col justify-between min-h-[210px] ${
                    blockedByCap
                      ? 'opacity-45 cursor-not-allowed bg-slate-100 dark:bg-white/5 border-slate-200 dark:border-white/10'
                      : 'cursor-pointer bg-white dark:bg-[#0D1322] border-slate-200 dark:border-white/10 hover:border-[#0070D1]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className={`w-14 h-14 rounded-2xl flex items-center justify-center ${preset.accent}`}
                    >
                      <Icon className="w-7 h-7" />
                    </div>
                    <span className="px-3 py-1 rounded-lg bg-slate-100 dark:bg-white/10 text-xs font-mono font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                      {blockedByCap
                        ? isAr
                          ? `يتجاوز الحد (${maxQuestions})`
                          : `Cap: ${maxQuestions}`
                        : preset.countLabel}
                    </span>
                  </div>

                  <div className="mt-6 space-y-1.5">
                    <h2 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
                      {preset.title}
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400">{preset.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Dedicated Custom Control Hero Option */}
          <button
            type="button"
            disabled={availableTypes.length === 0}
            onClick={handleStartCustomPerType}
            className="studio-card w-full text-start p-7 sm:p-8 rounded-3xl bg-gradient-to-r from-[#0070D1]/12 via-sky-500/8 to-transparent dark:from-[#0070D1]/20 dark:via-[#0D1322] dark:to-[#0D1322] border-2 border-[#0070D1]/70 hover:border-[#0070D1] shadow-[0_12px_36px_rgba(0,112,209,0.16)] flex flex-col md:flex-row md:items-center justify-between gap-6 cursor-pointer disabled:opacity-40"
          >
            <div className="flex items-start gap-5">
              <div className="w-16 h-16 rounded-2xl bg-[#0070D1] text-white flex items-center justify-center shrink-0 shadow-lg shadow-[#0070D1]/30">
                <Sliders className="w-8 h-8" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
                  {tr(lang, 'customHeroTitle')}
                </h2>
                <p className="text-base text-slate-600 dark:text-slate-300 max-w-2xl">
                  {tr(lang, 'customHeroDesc')} ({availableTypes.length})
                </p>
              </div>
            </div>

            <span className="px-7 py-3.5 rounded-2xl bg-[#0070D1] text-white text-base font-bold flex items-center gap-2 shrink-0 self-start md:self-center">
              {tr(lang, 'startCustomBtn')}
              <NextIcon className="w-5 h-5" />
            </span>
          </button>

          <div className="pt-6 border-t border-slate-200 dark:border-white/10 flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                soundFx.playTap();
                goToStage('models');
              }}
              className="px-6 py-3 rounded-2xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-base font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2 cursor-pointer"
            >
              <BackIcon className="w-5 h-5" /> {tr(lang, 'backToModels')}
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* STAGE 3: INTERACTIVE PER-TYPE QUESTION BUILDER (AVAILABLE TYPES ONLY) */}
      {/* ===================================================================== */}
      {stage === 'per-type' && (
        <div className="space-y-7">
          {availableTypes.length === 0 ? (
            <div className="p-12 rounded-3xl border border-dashed border-slate-300 dark:border-white/15 text-center space-y-4">
              <p className="text-xl font-bold text-slate-800 dark:text-white">
                {tr(lang, 'noItemsFound')}
              </p>
              <button
                type="button"
                onClick={onBack}
                className="px-6 py-3 rounded-xl bg-[#0070D1] text-white font-bold cursor-pointer"
              >
                {tr(lang, 'back')}
              </button>
            </div>
          ) : (
            <>
              {/* Type Step Pills */}
              <div className="flex flex-wrap items-center gap-2">
                {availableTypes.map((t, idx) => {
                  const isCurr = idx === safeTypeIdx;
                  const countVal = Math.min(counts[t] || 0, available[t] || 0);
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        soundFx.playTap();
                        setTypeStepIdx(idx);
                      }}
                      className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition cursor-pointer ${
                        isCurr
                          ? 'bg-[#0070D1] text-white shadow-md shadow-[#0070D1]/25'
                          : countVal > 0
                          ? 'bg-emerald-500/12 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                          : 'bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <span dir="ltr">
                        {idx + 1}. {t}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-black/15 dark:bg-white/10 font-mono text-xs tabular-nums">
                        {countVal}
                      </span>
                    </button>
                  );
                })}
              </div>

              {(() => {
                const TypeIcon = TYPE_ICONS[currentType] || ListChecks;
                return (
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={currentType}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch"
                    >
                      {/* Control Canvas */}
                      <div className="lg:col-span-7 p-7 sm:p-9 rounded-3xl bg-white dark:bg-[#0D1322] border-2 border-slate-200 dark:border-white/10 shadow-xl flex flex-col justify-between space-y-8">
                        <div className="flex items-start gap-4">
                          <div className="w-16 h-16 rounded-2xl bg-[#0070D1] text-white flex items-center justify-center shrink-0 shadow-lg shadow-[#0070D1]/30">
                            <TypeIcon className="w-8 h-8" />
                          </div>
                          <div>
                            <div className="text-xs font-bold uppercase tracking-wider text-[#0070D1] dark:text-sky-400">
                              {tr(lang, 'typeLabelOf')} {safeTypeIdx + 1} {tr(lang, 'ofWord')}{' '}
                              {availableTypes.length}
                            </div>
                            <h1
                              dir="ltr"
                              className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white mt-0.5 text-left"
                            >
                              {QUESTION_TYPE_LABELS[currentType]}
                            </h1>
                            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                              {TYPE_DESCRIPTIONS[lang][currentType]}
                            </p>
                          </div>
                        </div>

                        {/* Animated Kinetic Count Slider */}
                        <InteractiveCountSlider
                          lang={lang}
                          value={currentVal}
                          max={
                            maxQuestions !== null
                              ? Math.min(
                                  currentMax,
                                  Math.max(currentVal, currentVal + (maxQuestions - totalSelected))
                                )
                              : currentMax
                          }
                          onChange={(nextVal) => onChangeCount(currentType, nextVal)}
                        />
                      </div>

                      {/* Sample Preview (Strictly LTR for English Science Content) */}
                      <div className="lg:col-span-5 p-7 rounded-3xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-white/10 flex flex-col justify-between space-y-5">
                        <div className="space-y-4">
                          <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                            {tr(lang, 'sampleFromLessons')}
                          </div>
                          {sampleQuestion ? (
                            <div
                              dir="ltr"
                              className="p-5 rounded-2xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 space-y-3 text-left"
                            >
                              <p className="text-base font-bold text-slate-900 dark:text-white leading-relaxed">
                                1. <SampleRichText text={sampleQuestion.question} />
                              </p>
                              {sampleQuestion.image && (
                                <img
                                  src={sampleQuestion.image}
                                  alt="Sample diagram"
                                  className="max-h-36 rounded-xl border border-slate-200 dark:border-white/10 bg-white p-1.5"
                                />
                              )}
                              {sampleQuestion.options && sampleQuestion.options.length > 0 && (
                                <div className="grid grid-cols-1 gap-2 pt-1">
                                  {sampleQuestion.options.slice(0, 4).map((opt, oi) => (
                                    <div
                                      key={oi}
                                      className="px-3 py-2 rounded-lg bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-sm text-slate-700 dark:text-slate-200"
                                    >
                                      <strong className="mr-1.5 text-[#0070D1]">
                                        {String.fromCharCode(65 + oi)}.
                                      </strong>
                                      <SampleRichText text={opt} />
                                    </div>
                                  ))}
                                </div>
                              )}
                              <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 pt-1">
                                Answer: <SampleRichText text={sampleQuestion.answer} />
                              </div>
                            </div>
                          ) : (
                            <div className="p-6 rounded-2xl bg-slate-50 dark:bg-white/5 text-sm text-slate-500">
                              {currentType}
                            </div>
                          )}
                        </div>

                        <div className="p-4 rounded-2xl bg-[#0070D1]/8 dark:bg-[#0070D1]/15 border border-[#0070D1]/25 flex items-center justify-between text-sm">
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            {tr(lang, 'totalSoFar')}
                          </span>
                          <span
                            className={`font-mono text-2xl font-extrabold tabular-nums ${
                              maxQuestions !== null && totalSelected >= maxQuestions
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-[#0070D1] dark:text-sky-400'
                            }`}
                          >
                            {totalSelected}
                            {maxQuestions !== null ? ` / ${maxQuestions}` : ''}
                          </span>
                        </div>
                      </div>
                    </motion.div>
                  </AnimatePresence>
                );
              })()}

              {/* Type Wizard Navigation */}
              <div className="pt-6 border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-4">
                <button
                  type="button"
                  onClick={() => {
                    soundFx.playTap();
                    if (safeTypeIdx === 0) goToStage('mode');
                    else setTypeStepIdx(safeTypeIdx - 1);
                  }}
                  className="px-6 py-3 rounded-2xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-base font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2 cursor-pointer"
                >
                  <BackIcon className="w-5 h-5" />
                  {safeTypeIdx === 0 ? tr(lang, 'backToStyle') : tr(lang, 'prevType')}
                </button>

                <div className="flex flex-wrap items-center gap-3">
                  {safeTypeIdx < availableTypes.length - 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        soundFx.playTap();
                        goToStage('header');
                      }}
                      className="px-5 py-3 rounded-2xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-sm font-bold text-slate-700 dark:text-slate-200 hover:border-[#0070D1] cursor-pointer"
                    >
                      {tr(lang, 'skipToHeader')}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      soundFx.playSelect();
                      if (safeTypeIdx < availableTypes.length - 1) {
                        setTypeStepIdx(safeTypeIdx + 1);
                      } else {
                        goToStage('header');
                      }
                    }}
                    className="px-8 py-3.5 rounded-2xl bg-[#0070D1] hover:bg-[#0080EE] text-white text-base font-bold transition shadow-[0_8px_28px_rgba(0,112,209,0.35)] flex items-center gap-2.5 cursor-pointer"
                  >
                    {safeTypeIdx < availableTypes.length - 1 ? (
                      <>
                        {tr(lang, 'nextType')} {availableTypes[safeTypeIdx + 1]}
                        <NextIcon className="w-5 h-5" />
                      </>
                    ) : (
                      <>
                        {tr(lang, 'continueToHeader')}
                        <NextIcon className="w-5 h-5" />
                      </>
                    )}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* STAGE 4: PAPER HEADER, EDITION SWITCH & IMAGE WATERMARK               */}
      {/* ===================================================================== */}
      {stage === 'header' && (
        <div className="space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-[#0070D1] dark:text-sky-400 mb-1">
                {selectedPresetName} · {isRevision ? tr(lang, 'editionRevisionTitle') : tr(lang, 'editionExamTitle')}
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                {tr(lang, 'headerHeading')}
              </h1>
              <p className="mt-1 text-base text-slate-600 dark:text-slate-300">
                {tr(lang, 'headerSub')}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-white/10 flex items-center gap-5 text-sm tabular-nums shrink-0">
              <div>
                <span className="text-slate-500 dark:text-slate-400">
                  {tr(lang, 'questionsWord')}:{' '}
                </span>
                <strong className="font-mono text-lg text-[#0070D1] dark:text-sky-400">
                  {totalSelected}
                </strong>
              </div>
              {!isRevision && settings.showPoints && (
                <div>
                  <span className="text-slate-500 dark:text-slate-400">
                    {tr(lang, 'marksWord')}:{' '}
                  </span>
                  <strong className="font-mono text-lg text-emerald-600 dark:text-emerald-400">
                    {estimatedMarks}
                  </strong>
                </div>
              )}
              <div>
                <span className="text-slate-500 dark:text-slate-400">Models: </span>
                <strong className="font-mono text-lg text-slate-900 dark:text-white">
                  {settings.modelsCount}
                </strong>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Form Controls */}
            <div className="lg:col-span-7 p-6 sm:p-8 rounded-3xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-white/10 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-[#0070D1]" />
                  {tr(lang, 'docDetails')}
                </h2>

                {/* Quick Edition Switch */}
                <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-white/5 text-xs">
                  <button
                    type="button"
                    onClick={() => handleSetEdition('exam')}
                    className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                      !isRevision ? 'bg-[#0070D1] text-white' : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {isAr ? 'امتحان بالدرجات' : 'Exam'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetEdition('revision')}
                    className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                      isRevision ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {isAr ? 'مراجعة بدون درجات' : 'Revision Edition'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                    {tr(lang, 'examTitleField')}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={settings.title}
                    onChange={(e) => onUpdateSettings({ title: e.target.value })}
                    placeholder={defaultExamTitle}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-sm font-medium text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                    {tr(lang, 'subtitleField')}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={settings.subtitle}
                    onChange={(e) => onUpdateSettings({ subtitle: e.target.value })}
                    placeholder="First Term / Unit 1"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-sm font-medium text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                    {tr(lang, 'schoolField')}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={settings.schoolName}
                    onChange={(e) => onUpdateSettings({ schoolName: e.target.value })}
                    placeholder="Optional school / academy"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-sm font-medium text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                    {tr(lang, 'teacherField')}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={settings.teacherName}
                    onChange={(e) => onUpdateSettings({ teacherName: e.target.value })}
                    placeholder="Mr. / Ms. ..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-sm font-medium text-slate-900 dark:text-white"
                  />
                </div>
                {!isRevision && settings.showDuration && (
                  <div>
                    <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                      {tr(lang, 'durationField')}
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={settings.duration}
                      onChange={(e) => onUpdateSettings({ duration: e.target.value })}
                      placeholder="45 Mins"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-sm font-medium text-slate-900 dark:text-white"
                    />
                  </div>
                )}
                {settings.showDate && (
                  <div>
                    <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                      {tr(lang, 'dateField')}
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={settings.dateLabel}
                      onChange={(e) => onUpdateSettings({ dateLabel: e.target.value })}
                      placeholder={new Date().toLocaleDateString()}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-sm font-medium text-slate-900 dark:text-white"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                    {tr(lang, 'watermarkTextField')}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={settings.watermarkText}
                    onChange={(e) => onUpdateSettings({ watermarkText: e.target.value })}
                    placeholder="Optional text watermark"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-sm font-medium text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 space-y-3">
                <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  {tr(lang, 'optionalFieldsTitle')}
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
                  {!isRevision && (
                    <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.showStudentHeader}
                        onChange={(e) => onUpdateSettings({ showStudentHeader: e.target.checked })}
                        className="w-4 h-4 accent-[#0070D1]"
                      />
                      {tr(lang, 'showStudentBox')}
                    </label>
                  )}
                  {!isRevision && (
                    <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(settings.showDuration)}
                        onChange={(e) => onUpdateSettings({ showDuration: e.target.checked })}
                        className="w-4 h-4 accent-[#0070D1]"
                      />
                      {tr(lang, 'showDurationToggle')}
                    </label>
                  )}
                  {!isRevision && (
                    <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(settings.showPoints)}
                        onChange={(e) => onUpdateSettings({ showPoints: e.target.checked })}
                        className="w-4 h-4 accent-[#0070D1]"
                      />
                      {tr(lang, 'showPointsToggle')}
                    </label>
                  )}
                  <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(settings.showDate)}
                      onChange={(e) => onUpdateSettings({ showDate: e.target.checked })}
                      className="w-4 h-4 accent-[#0070D1]"
                    />
                    {tr(lang, 'showDateToggle')}
                  </label>
                </div>
              </div>

              {/* Image Watermark Upload + Opacity Control */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {tr(lang, 'watermarkImageField')}
                  </span>
                  <div className="flex items-center gap-2">
                    <label className="px-4 py-2 rounded-xl bg-white dark:bg-white/10 border border-slate-200 dark:border-white/15 text-xs font-bold text-[#0070D1] dark:text-sky-400 cursor-pointer flex items-center gap-2 hover:border-[#0070D1]">
                      <Upload className="w-4 h-4" />
                      {tr(lang, 'uploadImageBtn')}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleWatermarkFile}
                        className="hidden"
                      />
                    </label>
                    {settings.watermarkImage && (
                      <div className="flex items-center gap-1.5">
                        <img
                          src={settings.watermarkImage}
                          alt="Watermark"
                          className="h-9 w-9 object-contain rounded-lg bg-white p-0.5 border border-slate-200"
                        />
                        <button
                          type="button"
                          onClick={() => onUpdateSettings({ watermarkImage: null })}
                          className="p-1.5 rounded-full text-slate-400 hover:text-red-500 cursor-pointer"
                          title={isAr ? 'حذف العلامة المائية' : 'Remove watermark'}
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {settings.watermarkImage && (
                  <div className="flex items-center gap-3 text-xs">
                    <span className="font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                      {tr(lang, 'watermarkOpacityLabel')} (
                      {Math.round((settings.watermarkOpacity ?? 0.12) * 100)}%)
                    </span>
                    <input
                      type="range"
                      dir="ltr"
                      min={0.04}
                      max={0.35}
                      step={0.02}
                      value={settings.watermarkOpacity ?? 0.12}
                      onChange={(e) =>
                        onUpdateSettings({ watermarkOpacity: Number(e.target.value) })
                      }
                      className="studio-slider flex-1 bg-slate-200 dark:bg-white/15"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div>
                  <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-2">
                    {tr(lang, 'accentColorField')}
                  </label>
                  <div className="flex items-center gap-2.5">
                    {['#0070D1', '#0F172A', '#059669', '#7C3AED', '#DC2626'].map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => onUpdateSettings({ accentColor: c })}
                        className={`w-8 h-8 rounded-full border-2 cursor-pointer transition ${
                          settings.accentColor === c
                            ? 'border-white ring-2 ring-[#0070D1] scale-110'
                            : 'border-transparent'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-2">
                    {tr(lang, 'schoolLogoField')}
                  </label>
                  <div className="flex items-center gap-2.5">
                    <label className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer flex items-center gap-2 hover:border-[#0070D1]">
                      <Upload className="w-4 h-4" />
                      {tr(lang, 'uploadLogoBtn')}
                      <input type="file" accept="image/*" onChange={handleLogoFile} className="hidden" />
                    </label>
                    {settings.logoData && (
                      <div className="flex items-center gap-1.5">
                        <img
                          src={settings.logoData}
                          alt="Logo"
                          className="h-9 w-9 object-contain rounded-lg bg-white p-0.5 border border-slate-200"
                        />
                        <button
                          type="button"
                          onClick={() => onUpdateSettings({ logoData: null })}
                          className="p-1.5 rounded-full text-slate-400 hover:text-red-500 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Max Exam Pages Cap */}
              <div className="pt-2 border-t border-slate-100 dark:border-white/10 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-600 dark:text-slate-300">
                    {tr(lang, 'maxPagesLabel')}
                  </span>
                  <span className="text-[11px] font-semibold text-[#0070D1] dark:text-sky-400">
                    {settings.maxPages
                      ? isAr
                        ? `الحد الأقصى ${settings.maxPages} ${settings.maxPages === 1 ? 'صفحة' : 'صفحات'}`
                        : `Max ${settings.maxPages} ${settings.maxPages === 1 ? 'page' : 'pages'}`
                      : tr(lang, 'unlimitedPages')}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[null, 1, 2, 3, 4, 5, 6].map((pg) => {
                    const active = (settings.maxPages ?? null) === pg;
                    return (
                      <button
                        key={String(pg)}
                        type="button"
                        onClick={() => {
                          soundFx.playSelect();
                          onUpdateSettings({ maxPages: pg });
                        }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                          active
                            ? 'bg-[#0070D1] border-[#0070D1] text-white shadow-sm'
                            : 'bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:border-[#0070D1]'
                        }`}
                      >
                        {pg === null ? tr(lang, 'unlimitedPages') : pg}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Live Header Paper Preview (Strictly LTR English Exam Paper Format) */}
            <div className="lg:col-span-5 p-6 rounded-3xl bg-white text-slate-900 border border-slate-200 shadow-xl space-y-4">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                {tr(lang, 'liveHeaderPreview')}
              </div>
              <div
                dir="ltr"
                className="relative overflow-hidden p-5 rounded-2xl border border-slate-200 bg-[#FAFBFD] space-y-4 text-left"
                style={{ borderTop: `5px solid ${settings.accentColor}` }}
              >
                {/* Live Background Watermark Preview */}
                {settings.watermarkImage && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-0">
                    <img
                      src={settings.watermarkImage}
                      alt="Watermark Preview"
                      className="max-h-36 max-w-[70%] object-contain"
                      style={{ opacity: settings.watermarkOpacity ?? 0.12 }}
                    />
                  </div>
                )}

                <div className="relative z-10 flex items-start justify-between gap-3">
                  <div className="space-y-1 flex-1 text-center">
                    {settings.schoolName && (
                      <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        {settings.schoolName}
                      </div>
                    )}
                    <div
                      className="text-xl font-extrabold"
                      style={{ color: settings.accentColor }}
                    >
                      {previewTitle}
                    </div>
                    {settings.subtitle && (
                      <div className="text-sm text-slate-600">{settings.subtitle}</div>
                    )}
                  </div>
                  {settings.logoData && (
                    <img
                      src={settings.logoData}
                      alt="School logo preview"
                      className="w-12 h-12 object-contain shrink-0"
                    />
                  )}
                </div>

                {isRevision ? (
                  <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-xs border border-slate-300 rounded-lg p-3 bg-white/90">
                    <span>
                      <strong>Subject:</strong> {gradeDisplay} Science
                    </span>
                    {settings.teacherName && (
                      <span>
                        <strong>Teacher:</strong> {settings.teacherName}
                      </span>
                    )}
                    {settings.showDate && (
                      <span>
                        <strong>Date:</strong> {settings.dateLabel || new Date().toLocaleDateString()}
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 font-bold">
                      Revision Sheet
                    </span>
                  </div>
                ) : (
                  settings.showStudentHeader && (
                    <div className="relative z-10 grid grid-cols-2 gap-2 text-xs border border-slate-300 rounded-lg p-3 bg-white/90">
                      <div>
                        <strong>Student Name:</strong> ______________
                      </div>
                      <div>
                        <strong>Teacher:</strong> {settings.teacherName || '____________'}
                      </div>
                      {settings.showDuration && (
                        <div>
                          <strong>Duration:</strong> {settings.duration || '45 Mins'}
                        </div>
                      )}
                      {settings.showPoints && (
                        <div>
                          <strong>Marks:</strong> {estimatedMarks} Marks
                        </div>
                      )}
                      {settings.showDate && (
                        <div>
                          <strong>Date:</strong> {settings.dateLabel || new Date().toLocaleDateString()}
                        </div>
                      )}
                    </div>
                  )
                )}
              </div>

              <div dir="ltr" className="flex items-center justify-between text-xs text-slate-500 pt-1">
                <span>Models:</span>
                <span className="font-bold text-slate-800">
                  {settings.modelsCount === 1
                    ? isRevision
                      ? 'Revision Edition'
                      : 'Standard Exam'
                    : Array.from(
                        { length: settings.modelsCount },
                        (_, i) => `Model ${String.fromCharCode(65 + i)}`
                      ).join(', ')}
                </span>
              </div>
            </div>
          </div>

          {/* Over-limit guard banner if user switched from Revision to Exam */}
          {maxQuestions !== null && totalSelected > maxQuestions && (
            <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs sm:text-sm font-bold text-rose-700 dark:text-rose-300">
              {isAr
                ? `لقد تجاوزت الحد المسموح لعدد الأسئلة في ${isRevision ? 'المراجعة' : 'الامتحان'} (${totalSelected} / ${maxQuestions} سؤال). قلّل عدد الأسئلة أو غيّر الوضع قبل الإنشاء.`
                : `Selected questions (${totalSelected}) exceed your plan limit (${maxQuestions}) for ${isRevision ? 'revision' : 'exam'} mode.`}
            </div>
          )}

          {/* Nav Footer */}
          <div className="pt-6 border-t border-slate-200 dark:border-white/10 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => {
                soundFx.playTap();
                if (selectedPresetName === 'Custom Setup') goToStage('per-type');
                else goToStage('mode');
              }}
              className="px-6 py-3 rounded-2xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-base font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2 cursor-pointer"
            >
              <BackIcon className="w-5 h-5" />
              {tr(lang, 'back')}
            </button>

            <button
              type="button"
              disabled={
                totalSelected === 0 || (maxQuestions !== null && totalSelected > maxQuestions)
              }
              onClick={() => {
                soundFx.playSuccess();
                onGenerate();
              }}
              className="px-8 py-4 rounded-2xl bg-[#0070D1] hover:bg-[#0080EE] text-white text-base font-extrabold transition shadow-[0_8px_28px_rgba(0,112,209,0.4)] flex items-center gap-2.5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {tr(lang, 'generateAndExport')}
            </button>
          </div>
        </div>
      )}
        </motion.div>
      </AnimatePresence>
    </section>
  );
};
