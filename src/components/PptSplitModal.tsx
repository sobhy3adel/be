import React, { useMemo, useState } from 'react';
import {
  Check,
  FolderKanban,
  Layers,
  ListChecks,
  Plus,
  Presentation,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { tr } from '../i18n/translations';
import { PptSplitPart, QUESTION_TYPE_LABELS, Question, UiLang } from '../types/exam';
import { parseRichText } from '../utils/richText';
import { soundFx } from '../utils/soundFx';

interface LessonGroup {
  key: string;
  unit: string;
  concept: string;
  lesson: string;
  questions: Question[];
}

export function getQuestionLessonKey(q: Question): string {
  const unit = q.meta?.unit || q.unit || 'General';
  const concept = q.meta?.concept || q.concept || 'Topic';
  const lesson = q.meta?.lesson || 'Questions';
  return `${unit}|||${concept}|||${lesson}`;
}

interface PptSplitModalProps {
  lang: UiLang;
  isPrep?: boolean;
  open: boolean;
  onClose: () => void;
  sourceMode: 'current' | 'pool';
  onChangeSourceMode: (mode: 'current' | 'pool') => void;
  currentQuestions: Question[];
  poolQuestions: Question[];
  parts: PptSplitPart[];
  onChangeParts: (parts: PptSplitPart[]) => void;
  onExportParts: () => void;
  busy: boolean;
}

const PlainRichText: React.FC<{ text: string }> = ({ text }) => (
  <>
    {parseRichText(text).map((seg, i) =>
      seg.underline ? (
        <u key={i} className="underline decoration-2 underline-offset-2">
          {seg.text}
        </u>
      ) : (
        <React.Fragment key={i}>{seg.text}</React.Fragment>
      )
    )}
  </>
);

export const PptSplitModal: React.FC<PptSplitModalProps> = ({
  lang,
  isPrep = false,
  open,
  onClose,
  sourceMode,
  onChangeSourceMode,
  currentQuestions,
  poolQuestions,
  parts,
  onChangeParts,
  onExportParts,
  busy,
}) => {
  const isAr = lang === 'ar';
  const [activePartId, setActivePartId] = useState<string>(() => parts[0]?.id || '');
  const [assignTab, setAssignTab] = useState<'lessons' | 'questions'>('lessons');
  const [filterText, setFilterText] = useState('');

  const sourceQuestions = sourceMode === 'pool' ? poolQuestions : currentQuestions;

  const lessonGroups = useMemo<LessonGroup[]>(() => {
    const map = new Map<string, LessonGroup>();
    sourceQuestions.forEach((q) => {
      const key = getQuestionLessonKey(q);
      const [unit, concept, lesson] = key.split('|||');
      const existing = map.get(key);
      if (existing) {
        existing.questions.push(q);
      } else {
        map.set(key, { key, unit, concept, lesson, questions: [q] });
      }
    });
    return Array.from(map.values());
  }, [sourceQuestions]);

  const sourceIdSet = useMemo(() => new Set(sourceQuestions.map((q) => q.id)), [sourceQuestions]);

  const activePart = useMemo(
    () => parts.find((p) => p.id === activePartId) || parts[0],
    [parts, activePartId]
  );

  if (!open) return null;

  const getPartQuestionCount = (part: PptSplitPart) =>
    part.questionIds.filter((id) => sourceIdSet.has(id)).length;

  const nonEmptyCount = parts.filter((p) => getPartQuestionCount(p) > 0).length;

  const handleAddPart = () => {
    soundFx.playSelect();
    const newId = `part_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const nextPart: PptSplitPart = {
      id: newId,
      name: `${isPrep ? 'Unit' : 'Chapter'} ${parts.length + 1}`,
      lessonKeys: [],
      questionIds: [],
    };
    onChangeParts([...parts, nextPart]);
    setActivePartId(newId);
  };

  const handleDeletePart = (id: string) => {
    if (parts.length <= 1) return;
    soundFx.playTap();
    const next = parts.filter((p) => p.id !== id);
    onChangeParts(next);
    if (activePart?.id === id) {
      setActivePartId(next[0]?.id || '');
    }
  };

  const handleRenamePart = (id: string, name: string) => {
    onChangeParts(parts.map((p) => (p.id === id ? { ...p, name } : p)));
  };

  const handleToggleLessonInActive = (group: LessonGroup) => {
    if (!activePart) return;
    soundFx.playSelect();
    const groupQIds = group.questions.map((q) => q.id);
    const groupIdSet = new Set(groupQIds);
    const activeIds = new Set(activePart.questionIds);
    const allPresent = groupQIds.every((id) => activeIds.has(id));

    if (allPresent) {
      const nextIds = activePart.questionIds.filter((id) => !groupIdSet.has(id));
      const nextLessons = activePart.lessonKeys.filter((k) => k !== group.key);
      onChangeParts(
        parts.map((p) =>
          p.id === activePart.id ? { ...p, lessonKeys: nextLessons, questionIds: nextIds } : p
        )
      );
    } else {
      groupQIds.forEach((id) => activeIds.add(id));
      const nextLessons = Array.from(new Set([...activePart.lessonKeys, group.key]));
      onChangeParts(
        parts.map((p) =>
          p.id === activePart.id
            ? { ...p, lessonKeys: nextLessons, questionIds: Array.from(activeIds) }
            : p
        )
      );
    }
  };

  const handleToggleSingleQuestion = (q: Question) => {
    if (!activePart) return;
    soundFx.playTap();
    const set = new Set(activePart.questionIds);
    if (set.has(q.id)) set.delete(q.id);
    else set.add(q.id);
    onChangeParts(
      parts.map((p) => (p.id === activePart.id ? { ...p, questionIds: Array.from(set) } : p))
    );
  };

  const handleAssignRemaining = () => {
    if (!activePart) return;
    soundFx.playSelect();
    const usedIds = new Set<string>();
    parts.forEach((p) => {
      if (p.id !== activePart.id) {
        p.questionIds.forEach((id) => usedIds.add(id));
      }
    });
    const remaining = sourceQuestions.filter((q) => !usedIds.has(q.id));
    const remIds = Array.from(new Set([...activePart.questionIds, ...remaining.map((q) => q.id)]));
    const remLessons = Array.from(
      new Set([...activePart.lessonKeys, ...remaining.map(getQuestionLessonKey)])
    );
    onChangeParts(
      parts.map((p) =>
        p.id === activePart.id ? { ...p, lessonKeys: remLessons, questionIds: remIds } : p
      )
    );
  };

  const handleAutoByChapters = () => {
    soundFx.playSelect();
    const byChapter = new Map<string, { label: string; keys: Set<string>; qIds: string[] }>();
    sourceQuestions.forEach((q) => {
      const unit = q.meta?.unit || q.unit || 'General';
      const concept = q.meta?.concept || q.concept || (isPrep ? 'Unit' : 'Chapter');
      const cKey = `${unit}|||${concept}`;
      const existing = byChapter.get(cKey);
      const lKey = getQuestionLessonKey(q);
      if (existing) {
        existing.keys.add(lKey);
        existing.qIds.push(q.id);
      } else {
        byChapter.set(cKey, {
          label: concept,
          keys: new Set([lKey]),
          qIds: [q.id],
        });
      }
    });

    const generated: PptSplitPart[] = Array.from(byChapter.values()).map((grp, idx) => ({
      id: `auto_ch_${idx}_${Date.now()}`,
      name: grp.label,
      lessonKeys: Array.from(grp.keys),
      questionIds: grp.qIds,
    }));
    if (generated.length > 0) {
      onChangeParts(generated);
      setActivePartId(generated[0].id);
    }
  };

  const handleAutoByLessons = () => {
    soundFx.playSelect();
    const generated: PptSplitPart[] = lessonGroups.map((grp, idx) => ({
      id: `auto_ls_${idx}_${Date.now()}`,
      name: grp.lesson,
      lessonKeys: [grp.key],
      questionIds: grp.questions.map((q) => q.id),
    }));
    if (generated.length > 0) {
      onChangeParts(generated);
      setActivePartId(generated[0].id);
    }
  };

  const filteredGroups = useMemo(() => {
    const f = filterText.trim().toLowerCase();
    if (!f) return lessonGroups;
    return lessonGroups.filter(
      (g) =>
        g.lesson.toLowerCase().includes(f) ||
        g.concept.toLowerCase().includes(f) ||
        g.unit.toLowerCase().includes(f)
    );
  }, [lessonGroups, filterText]);

  const filteredQuestions = useMemo(() => {
    const f = filterText.trim().toLowerCase();
    if (!f) return sourceQuestions;
    return sourceQuestions.filter(
      (q) =>
        q.question.toLowerCase().includes(f) ||
        (q.meta?.lesson || '').toLowerCase().includes(f) ||
        q.type.toLowerCase().includes(f)
    );
  }, [sourceQuestions, filterText]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[90vh] rounded-3xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-white/15 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
              <FolderKanban className="w-6 h-6" />
            </div>
            <div>
              <h2 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
                {isPrep
                  ? isAr
                    ? 'فهرس اليونتات التفاعلي'
                    : 'Interactive Units Hub'
                  : isAr
                  ? 'فهرس الشباتر التفاعلي'
                  : 'Interactive Chapters Hub'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isPrep
                  ? isAr
                    ? 'قسّم الأسئلة ليونتات جوه ملف PowerPoint واحد بفهرس تفاعلي.'
                    : 'Group lessons into units inside one interactive PPTX file.'
                  : isAr
                  ? 'قسّم الأسئلة لشباتر جوه ملف PowerPoint واحد بفهرس تفاعلي.'
                  : 'Group lessons into chapters inside one interactive PPTX file.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Source Selector + Auto Presets */}
        <div className="px-6 py-3.5 bg-slate-50 dark:bg-white/[0.03] border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
          {/* Source Toggle */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs">
            <button
              type="button"
              onClick={() => onChangeSourceMode('current')}
              className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                sourceMode === 'current'
                  ? 'bg-[#0070D1] text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {tr(lang, 'pptSourceCurrent')} ({currentQuestions.length})
            </button>
            <button
              type="button"
              onClick={() => onChangeSourceMode('pool')}
              className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                sourceMode === 'pool'
                  ? 'bg-[#0070D1] text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {tr(lang, 'pptSourcePool')} ({poolQuestions.length})
            </button>
          </div>

          {/* Quick Smart Split Buttons */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={handleAutoByChapters}
              className="px-3 py-1.5 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 hover:border-[#0070D1] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#0070D1]" />
              {isPrep ? (isAr ? 'حسب اليونت' : 'Auto Units') : tr(lang, 'pptAutoChapters')}
            </button>
            <button
              type="button"
              onClick={handleAutoByLessons}
              className="px-3 py-1.5 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 hover:border-[#0070D1] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 text-amber-500" />
              {tr(lang, 'pptAutoLessons')}
            </button>
            <button
              type="button"
              onClick={handleAddPart}
              className="px-3.5 py-1.5 rounded-xl bg-[#0070D1] hover:bg-[#0080EE] text-white font-bold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {isPrep
                ? isAr
                  ? 'إضافة يونت'
                  : 'Add Unit'
                : isAr
                ? 'إضافة شابتر'
                : 'Add Chapter'}
            </button>
          </div>
        </div>

        {/* Main 2-Pane Split Workspace */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
          {/* Left Pane: Parts List */}
          <div className="md:col-span-5 border-b md:border-b-0 md:border-e border-slate-200 dark:border-white/10 overflow-y-auto p-4 space-y-2.5">
            {parts.map((part, idx) => {
              const isSelected = activePart?.id === part.id;
              const qCount = getPartQuestionCount(part);
              return (
                <div
                  key={part.id}
                  onClick={() => {
                    soundFx.playTap();
                    setActivePartId(part.id);
                  }}
                  className={`p-3.5 rounded-2xl border-2 transition cursor-pointer space-y-2 ${
                    isSelected
                      ? 'border-[#0070D1] bg-[#0070D1]/8 dark:bg-[#0070D1]/15'
                      : 'border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] hover:border-[#0070D1]/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono font-bold text-[#0070D1] dark:text-sky-400">
                      #{idx + 1} · {qCount} {tr(lang, 'questionsWord')}
                    </span>
                    {parts.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeletePart(part.id);
                        }}
                        className="p-1 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                        title={isAr ? 'حذف الجزء' : 'Delete part'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <input
                    type="text"
                    dir="ltr"
                    value={part.name}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => handleRenamePart(part.id, e.target.value)}
                    placeholder={`${isPrep ? 'Unit' : 'Chapter'} ${idx + 1}`}
                    className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-[#060913] border border-slate-200 dark:border-white/15 text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0070D1]"
                  />
                </div>
              );
            })}

            <button
              type="button"
              onClick={handleAddPart}
              className="w-full py-2.5 rounded-2xl border-2 border-dashed border-slate-300 dark:border-white/15 hover:border-[#0070D1] text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-[#0070D1] flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <Plus className="w-4 h-4" />
              {isPrep ? (isAr ? '+ يونت جديد' : '+ Add Unit') : tr(lang, 'pptAddPart')}
            </button>
          </div>

          {/* Right Pane: Assign Lessons or Individual Questions to Active Part */}
          <div className="md:col-span-7 flex flex-col min-h-0 overflow-hidden">
            {activePart && (
              <>
                <div className="p-4 border-b border-slate-100 dark:border-white/10 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                      {isAr ? `محتوى ${isPrep ? 'اليونت' : 'الشابتر'}:` : 'Content for:'}{' '}
                      <span dir="ltr" className="text-[#0070D1] dark:text-sky-400">
                        {activePart.name || 'Untitled'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-white/5 text-xs">
                      <button
                        type="button"
                        onClick={() => setAssignTab('lessons')}
                        className={`px-3 py-1 rounded-lg font-bold transition cursor-pointer ${
                          assignTab === 'lessons'
                            ? 'bg-[#0070D1] text-white'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {isAr ? 'حسب الدروس / الأسابيع' : 'By Lessons / Weeks'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setAssignTab('questions')}
                        className={`px-3 py-1 rounded-lg font-bold transition cursor-pointer ${
                          assignTab === 'questions'
                            ? 'bg-[#0070D1] text-white'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {isAr ? 'سؤال بسؤال' : 'Individual Questions'}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={filterText}
                      onChange={(e) => setFilterText(e.target.value)}
                      placeholder={isAr ? 'ابحث باسم الدرس أو السؤال...' : 'Filter lessons or questions...'}
                      className="flex-1 min-w-[180px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={handleAssignRemaining}
                      className="px-3 py-1.5 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold cursor-pointer hover:bg-emerald-500/20"
                    >
                      {isAr ? 'ضم الأسئلة المتبقية هنا' : 'Add Unassigned Here'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeParts(
                          parts.map((p) =>
                            p.id === activePart.id ? { ...p, lessonKeys: [], questionIds: [] } : p
                          )
                        )
                      }
                      className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-white/5 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      {isAr
                        ? `تفريغ ${isPrep ? 'اليونت' : 'الشابتر'}`
                        : isPrep
                        ? 'Clear Unit'
                        : 'Clear Chapter'}
                    </button>
                  </div>
                </div>

                <div dir="ltr" className="flex-1 overflow-y-auto p-4 space-y-2 text-left">
                  {assignTab === 'lessons' ? (
                    filteredGroups.length === 0 ? (
                      <div className="p-8 text-center text-sm text-slate-500">
                        {tr(lang, 'noItemsFound')}
                      </div>
                    ) : (
                      filteredGroups.map((grp) => {
                        const activeIds = new Set(activePart.questionIds);
                        const selectedInGroup = grp.questions.filter((q) =>
                          activeIds.has(q.id)
                        ).length;
                        const allChecked =
                          grp.questions.length > 0 && selectedInGroup === grp.questions.length;
                        const otherParts = parts
                          .filter(
                            (p) =>
                              p.id !== activePart.id &&
                              grp.questions.some((q) => p.questionIds.includes(q.id))
                          )
                          .map((p) => p.name);

                        return (
                          <button
                            key={grp.key}
                            type="button"
                            onClick={() => handleToggleLessonInActive(grp)}
                            className={`w-full p-3.5 rounded-2xl border-2 text-left flex items-center justify-between gap-3 transition cursor-pointer ${
                              allChecked
                                ? 'border-[#0070D1] bg-[#0070D1]/8 dark:bg-[#0070D1]/15'
                                : selectedInGroup > 0
                                ? 'border-sky-400/60 bg-sky-500/5'
                                : 'border-slate-200 dark:border-white/10 hover:border-[#0070D1]/50'
                            }`}
                          >
                            <div className="space-y-0.5 min-w-0">
                              <div className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                                {grp.lesson}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                {grp.unit} · {grp.concept} ·{' '}
                                <strong className="text-slate-700 dark:text-slate-200 tabular-nums">
                                  {grp.questions.length} Qs
                                </strong>
                                {otherParts.length > 0 && (
                                  <span className="text-amber-600 dark:text-amber-400">
                                    {' '}
                                    · In: {otherParts.join(', ')}
                                  </span>
                                )}
                              </div>
                            </div>

                            <span
                              className={`w-7 h-7 rounded-full flex items-center justify-center border-2 shrink-0 ${
                                allChecked
                                  ? 'bg-[#0070D1] border-[#0070D1] text-white'
                                  : 'border-slate-300 dark:border-white/25 text-transparent'
                              }`}
                            >
                              <Check className="w-4 h-4 stroke-[2.5]" />
                            </span>
                          </button>
                        );
                      })
                    )
                  ) : (
                    filteredQuestions.map((q) => {
                      const checked = activePart.questionIds.includes(q.id);
                      return (
                        <label
                          key={q.id}
                          className={`p-3 rounded-xl border flex items-start gap-3 cursor-pointer transition ${
                            checked
                              ? 'border-[#0070D1] bg-[#0070D1]/8 dark:bg-[#0070D1]/12'
                              : 'border-slate-200 dark:border-white/10'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleSingleQuestion(q)}
                            className="mt-1 accent-[#0070D1]"
                          />
                          <div className="space-y-0.5 min-w-0">
                            <div className="text-xs font-bold text-slate-900 dark:text-white">
                              <PlainRichText text={q.question} />
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {QUESTION_TYPE_LABELS[q.type]}
                              {q.meta ? ` · ${q.meta.lesson}` : ''}
                            </div>
                          </div>
                        </label>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-2">
            <ListChecks className="w-4 h-4 text-[#0070D1]" />
            <span>
              {isAr
                ? `${nonEmptyCount} ${isPrep ? 'يونت' : 'شابتر'} هتتجمع في ملف بوربوينت واحد بسلايد فهرس تفاعلي`
                : `${nonEmptyCount} ${isPrep ? 'unit(s)' : 'chapter(s)'} will be combined into 1 PPTX with an interactive menu slide`}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-white/10 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              {isAr ? 'حفظ وإغلاق' : 'Save & Close'}
            </button>
            <button
              type="button"
              disabled={busy || nonEmptyCount === 0}
              onClick={onExportParts}
              className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs sm:text-sm font-extrabold flex items-center gap-2 cursor-pointer disabled:opacity-40 shadow-lg shadow-amber-600/25"
            >
              <Presentation className="w-4 h-4" />
              {busy
                ? isAr
                  ? 'جاري تجهيز الملف التفاعلي...'
                  : 'Building Interactive Deck...'
                : isAr
                ? `تصدير ملف واحد بالفهرس (${nonEmptyCount} ${isPrep ? 'يونت' : 'شابتر'})`
                : `Export 1 Interactive PPTX (${nonEmptyCount} ${isPrep ? 'Units' : 'Chapters'})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
