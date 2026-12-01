import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckSquare,
  FileText,
  FlaskConical,
  Layers,
  Library,
  MessageSquareText,
  Microscope,
  Search,
  Square,
} from 'lucide-react';
import { tr } from '../i18n/translations';
import { GradeId, QuestionBank, UiLang, isPrepGrade } from '../types/exam';
import { countQuestionsInConcept, countQuestionsInUnit } from '../utils/examEngine';
import { soundFx } from '../utils/soundFx';

interface SelectionSceneProps {
  lang: UiLang;
  activeGrade?: GradeId;
  mode: 'units' | 'concepts' | 'lessons';
  bank: QuestionBank;
  selectedUnits: Set<string>;
  selectedConcepts: Map<string, Set<string>>;
  selectedLessons: Map<string, Map<string, Set<string>>>;
  onToggleUnit: (unit: string) => void;
  onSelectAllUnits: (select: boolean) => void;
  onToggleConcept: (unit: string, concept: string) => void;
  onSelectAllConcepts: (select: boolean) => void;
  onToggleLesson: (unit: string, concept: string, lesson: string) => void;
  onSelectAllLessons: (select: boolean) => void;
  onBack: () => void;
  onNext: () => void;
  onOpenAiChat?: () => void;
  isDemo?: boolean;
}

const UNIT_ICONS = [Library, BookOpen, FlaskConical, Microscope];
const CONCEPT_ICONS = [Layers, FlaskConical, BookOpen, Microscope];
const LESSON_ICONS = [FileText, BookOpen, FlaskConical, Layers];

export const SelectionScenes: React.FC<SelectionSceneProps> = ({
  lang,
  activeGrade,
  mode,
  bank,
  selectedUnits,
  selectedConcepts,
  selectedLessons,
  onToggleUnit,
  onSelectAllUnits,
  onToggleConcept,
  onSelectAllConcepts,
  onToggleLesson,
  onSelectAllLessons,
  onBack,
  onNext,
  onOpenAiChat,
  isDemo = false,
}) => {
  const [query, setQuery] = useState('');
  const isAr = lang === 'ar';
  const isPrep = isPrepGrade(activeGrade);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (mode === 'units') {
      return Object.keys(bank)
        .filter((u) => !q || u.toLowerCase().includes(q))
        .map((unit, idx) => {
          const conceptCount = Object.keys(bank[unit] || {}).length;
          const totalQ = countQuestionsInUnit(bank, unit);
          const IconComp = UNIT_ICONS[idx % UNIT_ICONS.length];
          return {
            key: unit,
            title: unit,
            sub: isAr
              ? `${conceptCount} ${isPrep ? 'يونت' : 'شابتر'} · ${totalQ} سؤال`
              : `${conceptCount} ${
                  isPrep
                    ? conceptCount === 1
                      ? 'unit'
                      : 'units'
                    : conceptCount === 1
                    ? 'chapter'
                    : 'chapters'
                } · ${totalQ} questions`,
            selected: selectedUnits.has(unit),
            IconComp,
            onClick: () => {
              soundFx.playSelect();
              onToggleUnit(unit);
            },
          };
        });
    }

    if (mode === 'concepts') {
      const list: {
        key: string;
        title: string;
        sub: string;
        selected: boolean;
        IconComp: React.ComponentType<{ className?: string }>;
        onClick: () => void;
      }[] = [];
      let idx = 0;
      selectedUnits.forEach((unit) => {
        Object.keys(bank[unit] || {}).forEach((concept) => {
          if (q && !concept.toLowerCase().includes(q) && !unit.toLowerCase().includes(q)) return;
          const totalQ = countQuestionsInConcept(bank, unit, concept);
          const lessonCount = Object.keys(bank[unit]?.[concept] || {}).length;
          const selected = selectedConcepts.get(unit)?.has(concept) || false;
          const IconComp = CONCEPT_ICONS[idx % CONCEPT_ICONS.length];
          idx++;
          list.push({
            key: `${unit}::${concept}`,
            title: concept,
            sub: isAr
              ? `${unit} · ${lessonCount} درس · ${totalQ} سؤال`
              : `${unit} · ${lessonCount} ${lessonCount === 1 ? 'lesson' : 'lessons'} · ${totalQ} questions`,
            selected,
            IconComp,
            onClick: () => {
              soundFx.playSelect();
              onToggleConcept(unit, concept);
            },
          });
        });
      });
      return list;
    }

    const list: {
      key: string;
      title: string;
      sub: string;
      selected: boolean;
      IconComp: React.ComponentType<{ className?: string }>;
      onClick: () => void;
    }[] = [];
    let idx = 0;
    selectedConcepts.forEach((conceptsSet, unit) => {
      conceptsSet.forEach((concept) => {
        const lessons = bank[unit]?.[concept] || {};
        Object.keys(lessons).forEach((lesson) => {
          if (
            q &&
            !lesson.toLowerCase().includes(q) &&
            !concept.toLowerCase().includes(q) &&
            !unit.toLowerCase().includes(q)
          ) {
            return;
          }
          const totalQ = lessons[lesson]?.length || 0;
          const selected = selectedLessons.get(unit)?.get(concept)?.has(lesson) || false;
          const IconComp = LESSON_ICONS[idx % LESSON_ICONS.length];
          idx++;
          list.push({
            key: `${unit}::${concept}::${lesson}`,
            title: lesson,
            sub: isAr
              ? `${unit} / ${concept} · ${totalQ} سؤال`
              : `${unit} / ${concept} · ${totalQ} questions`,
            selected,
            IconComp,
            onClick: () => {
              soundFx.playSelect();
              onToggleLesson(unit, concept, lesson);
            },
          });
        });
      });
    });
    return list;
  }, [
    mode,
    bank,
    query,
    isAr,
    isPrep,
    selectedUnits,
    selectedConcepts,
    selectedLessons,
    onToggleUnit,
    onToggleConcept,
    onToggleLesson,
  ]);

  const selectedCount = items.filter((i) => i.selected).length;
  const allSelected = items.length > 0 && selectedCount === items.length;

  const heading =
    mode === 'units'
      ? tr(lang, 'sourcesHeading')
      : mode === 'concepts'
      ? isPrep
        ? isAr
          ? '02. اليونتات'
          : '02. Units'
        : tr(lang, 'chaptersHeading')
      : tr(lang, 'lessonsHeading');

  const subtitle =
    mode === 'units'
      ? tr(lang, 'sourcesSub')
      : mode === 'concepts'
      ? isPrep
        ? isAr
          ? 'اختار اليونتات.'
          : 'Pick units.'
        : tr(lang, 'chaptersSub')
      : tr(lang, 'lessonsSub');

  const HeaderIcon = mode === 'units' ? Library : mode === 'concepts' ? Layers : BookOpen;

  const handleToggleAll = () => {
    soundFx.playTap();
    if (mode === 'units') onSelectAllUnits(!allSelected);
    else if (mode === 'concepts') onSelectAllConcepts(!allSelected);
    else onSelectAllLessons(!allSelected);
  };

  return (
    <section className="space-y-8">
      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 pb-6 border-b border-slate-200 dark:border-white/10">
        <div className="flex items-start gap-4">
          <div className="w-14 h-14 rounded-2xl bg-[#0070D1]/12 dark:bg-[#0070D1]/20 border border-[#0070D1]/30 flex items-center justify-center text-[#0070D1] dark:text-sky-400 shrink-0">
            <HeaderIcon className="w-7 h-7" />
          </div>
          <div>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
              {heading}
            </h1>
            <p className="mt-1.5 text-base text-slate-600 dark:text-slate-300">{subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-5 h-5 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr(lang, 'searchPlaceholder')}
              className="ps-11 pe-4 py-2.5 w-60 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-base text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0070D1]"
            />
          </div>

          <button
            type="button"
            onClick={handleToggleAll}
            className="px-4 py-2.5 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-sm font-bold text-slate-700 dark:text-slate-200 hover:border-[#0070D1] transition flex items-center gap-2 cursor-pointer"
          >
            {allSelected ? (
              <CheckSquare className="w-5 h-5 text-[#0070D1]" />
            ) : (
              <Square className="w-5 h-5" />
            )}
            {allSelected ? tr(lang, 'clearAll') : tr(lang, 'selectAll')}
          </button>
        </div>
      </div>

      {/* AI Chat Quick Entry Banner on Units screen (disabled in Demo Mode) */}
      {mode === 'units' && isDemo && (
        <div className="p-4 sm:p-5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-4">
          <div className="text-sm font-semibold text-amber-800 dark:text-amber-300">
            {isAr
              ? 'النسخة التجريبية (Demo): متاح فيها الدرس الأول من أولى إعدادي (Prep 1) مع معاينة وتصدير PDF فقط.'
              : 'Demo Mode: Includes Lesson 1 of Prep 1 with live preview & PDF export only.'}
          </div>
        </div>
      )}

      {mode === 'units' && !isDemo && onOpenAiChat && (
        <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#0D1322] border border-[#0070D1]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#0070D1]/12 dark:bg-[#0070D1]/20 border border-[#0070D1]/30 flex items-center justify-center text-[#0070D1] dark:text-sky-400 shrink-0">
              <MessageSquareText className="w-6 h-6" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {isAr
                  ? 'عايز تجهز الامتحان بالذكاء الاصطناعي في ثواني؟'
                  : 'Want to build your exam with the AI Assistant?'}
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                {isAr
                  ? isPrep
                    ? 'اكتب للمساعد اسم اليونت أو الموضوع وعدد الأسئلة، وهيتابع معاك ويطلعلك الامتحان النهائي جاهز للتصدير.'
                    : 'اكتب للمساعد اسم الشابتر أو الموضوع وعدد الأسئلة، وهيتابع معاك ويطلعلك الامتحان النهائي جاهز للتصدير.'
                  : isPrep
                  ? 'Tell the assistant which unit or topic you want, answer any quick follow-up, and get the final exam ready to export.'
                  : 'Tell the assistant which chapter or topic you want, answer any quick follow-up, and get the final exam ready to export.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              soundFx.playSelect();
              onOpenAiChat();
            }}
            className="px-5 py-3 rounded-xl bg-[#0070D1] hover:bg-[#0080EE] text-white text-sm font-bold whitespace-nowrap shrink-0 flex items-center justify-center gap-2 transition shadow-[0_6px_20px_rgba(0,112,209,0.28)] cursor-pointer"
          >
            <MessageSquareText className="w-4 h-4" />
            {isAr ? 'افتح المساعد الذكي' : 'Open AI Assistant'}
          </button>
        </div>
      )}

      {/* Summary Bar */}
      <div className="flex items-center justify-between text-sm font-medium text-slate-600 dark:text-slate-400 tabular-nums">
        <span>
          {tr(lang, 'showing')} <strong className="text-slate-900 dark:text-white">{items.length}</strong> ·{' '}
          <strong className="text-[#0070D1] dark:text-sky-400 text-base">{selectedCount}</strong>{' '}
          {tr(lang, 'selected')}
        </span>
      </div>

      {/* Large Interactive Cards Grid */}
      {items.length === 0 ? (
        <div className="p-14 rounded-3xl border border-dashed border-slate-300 dark:border-white/15 text-center">
          <p className="text-lg font-bold text-slate-700 dark:text-slate-200">
            {tr(lang, 'noItemsFound')}
          </p>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {tr(lang, 'noItemsHint')}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {items.map((item) => {
            const Icon = item.IconComp;
            return (
              <button
                key={item.key}
                type="button"
                onClick={item.onClick}
                className={`studio-card text-start p-6 sm:p-7 rounded-3xl border-2 transition flex flex-col justify-between min-h-[176px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0070D1] ${
                  item.selected
                    ? 'bg-[#0070D1]/10 dark:bg-[#0070D1]/15 border-[#0070D1] shadow-[0_12px_32px_rgba(0,112,209,0.22)]'
                    : 'bg-white dark:bg-[#0D1322] border-slate-200 dark:border-white/10 hover:border-[#0070D1]/60'
                }`}
              >
                <div className="flex items-start justify-between gap-4 w-full">
                  <div
                    className={`w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 transition ${
                      item.selected
                        ? 'bg-[#0070D1] text-white shadow-lg shadow-[#0070D1]/30'
                        : 'bg-slate-100 dark:bg-white/10 text-[#0070D1] dark:text-sky-400'
                    }`}
                  >
                    <Icon className="w-7 h-7" />
                  </div>

                  <span
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border-2 transition ${
                      item.selected
                        ? 'bg-[#0070D1] border-[#0070D1] text-white'
                        : 'border-slate-300 dark:border-white/25 text-transparent'
                    }`}
                  >
                    <Check className="w-5 h-5 stroke-[2.5]" />
                  </span>
                </div>

                {/* English Science Curriculum Names stay crisp LTR */}
                <div dir="ltr" className="mt-5 space-y-1.5 text-left w-full">
                  <h3 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white leading-snug">
                    {item.title}
                  </h3>
                  <p className="text-sm sm:text-base font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                    {item.sub}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Footer Nav */}
      <div className="pt-6 border-t border-slate-200 dark:border-white/10 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => {
            soundFx.playTap();
            onBack();
          }}
          className="px-6 py-3 rounded-2xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-base font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 transition flex items-center gap-2.5 cursor-pointer"
        >
          {isAr ? <ArrowRight className="w-5 h-5" /> : <ArrowLeft className="w-5 h-5" />}
          {tr(lang, 'back')}
        </button>

        <button
          type="button"
          disabled={selectedCount === 0}
          onClick={() => {
            soundFx.playSelect();
            onNext();
          }}
          className="px-8 py-3.5 rounded-2xl bg-[#0070D1] hover:bg-[#0080EE] text-white text-base font-bold transition shadow-[0_8px_28px_rgba(0,112,209,0.35)] flex items-center gap-2.5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          {tr(lang, 'continue')}
          {isAr ? <ArrowLeft className="w-5 h-5" /> : <ArrowRight className="w-5 h-5" />}
        </button>
      </div>
    </section>
  );
};
