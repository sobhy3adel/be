import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Edit3,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { tr } from '../i18n/translations';
import {
  QUESTION_TYPE_LABELS,
  QUESTION_TYPE_ORDER,
  Question,
  QuestionType,
  UiLang,
} from '../types/exam';
import { soundFx } from '../utils/soundFx';
import { CompareAnswerTable, CompareTableEditor } from './CompareAnswerVisual';

interface CustomQuestionsSceneProps {
  lang: UiLang;
  questions: Question[];
  onSaveQuestion: (q: Question, editIndex: number | null) => Promise<void>;
  onDeleteQuestion: (idx: number) => Promise<void>;
  onUseInExam: () => void;
  onBack: () => void;
}

export const CustomQuestionsScene: React.FC<CustomQuestionsSceneProps> = ({
  lang,
  questions,
  onSaveQuestion,
  onDeleteQuestion,
  onUseInExam,
  onBack,
}) => {
  const isAr = lang === 'ar';
  const [type, setType] = useState<QuestionType>('choose');
  const [unit, setUnit] = useState('');
  const [concept, setConcept] = useState('');
  const [text, setText] = useState('');
  const [answer, setAnswer] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [correctSingleIdx, setCorrectSingleIdx] = useState<number>(0);
  const [correctMultiIdxs, setCorrectMultiIdxs] = useState<number[]>([0]);
  const [image, setImage] = useState('');
  const [editIndex, setEditIndex] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('All');
  const [feedback, setFeedback] = useState<string | null>(null);

  const resetForm = () => {
    setType('choose');
    setUnit('');
    setConcept('');
    setText('');
    setAnswer('');
    setOptions(['', '']);
    setCorrectSingleIdx(0);
    setCorrectMultiIdxs([0]);
    setImage('');
    setEditIndex(null);
  };

  const handleLoadEdit = (q: Question, idx: number) => {
    soundFx.playTap();
    setType(q.type);
    setUnit(q.unit || '');
    setConcept(q.concept || '');
    setText(q.question);
    setAnswer(q.answer);
    setImage(q.image || '');
    if (q.options && q.options.length > 0) {
      setOptions(q.options);
      if (q.type === 'Choose all') {
        const set = new Set(q.answers || q.answer.split(' / ').map((s) => s.trim()));
        setCorrectMultiIdxs(
          q.options.map((o, i) => (set.has(o) ? i : -1)).filter((i) => i >= 0)
        );
      } else {
        const idxMatch = q.options.findIndex((o) => o === q.answer);
        setCorrectSingleIdx(idxMatch >= 0 ? idxMatch : 0);
      }
    } else {
      setOptions(['', '']);
    }
    setEditIndex(idx);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) {
      setFeedback(isAr ? 'اكتب نص السؤال الأول.' : 'Question text is required.');
      return;
    }

    let finalAnswer = answer.trim();
    let finalAnswers: string[] | undefined;
    let finalOptions: string[] | undefined;

    if (type === 'choose' || type === 'Choose all') {
      const cleaned = options.map((o) => o.trim()).filter(Boolean);
      if (cleaned.length < 2) {
        setFeedback(isAr ? 'لازم تكتب اختيارين على الأقل.' : 'Please provide at least 2 options.');
        return;
      }
      finalOptions = cleaned;
      if (type === 'choose') {
        finalAnswer = cleaned[correctSingleIdx] || cleaned[0];
      } else {
        const picked = correctMultiIdxs.map((i) => cleaned[i]).filter(Boolean);
        if (picked.length === 0) {
          setFeedback(isAr ? 'علم على إجابة صح واحدة على الأقل.' : 'Select at least one correct option.');
          return;
        }
        finalAnswers = picked;
        finalAnswer = picked.join(' / ');
      }
    } else if (type === '√ or X') {
      if (finalAnswer !== '√' && finalAnswer !== 'X') finalAnswer = '√';
    } else {
      if (!finalAnswer) {
        setFeedback(isAr ? 'اكتب الإجابة النموذجية.' : 'Correct answer is required.');
        return;
      }
    }

    const qObj: Question = {
      id:
        editIndex !== null
          ? questions[editIndex].id
          : `custom_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
      type,
      difficulty: 'Easy',
      unit: unit.trim() || undefined,
      concept: concept.trim() || undefined,
      question: text.trim(),
      answer: finalAnswer,
      answers: finalAnswers,
      options: finalOptions,
      image: type === 'Look and answer' && image.trim() ? image.trim() : undefined,
      createdAt:
        editIndex !== null ? questions[editIndex].createdAt : new Date().toISOString(),
      lastModified: new Date().toISOString(),
    };

    await onSaveQuestion(qObj, editIndex);
    soundFx.playSuccess();
    setFeedback(
      editIndex !== null
        ? isAr
          ? 'تم تعديل السؤال.'
          : 'Question updated.'
        : isAr
        ? 'تم إضافة السؤال.'
        : 'Question added.'
    );
    resetForm();
    window.setTimeout(() => setFeedback(null), 2500);
  };

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    return questions
      .map((q, idx) => ({ q, idx }))
      .filter(({ q }) => {
        if (typeFilter !== 'All' && q.type !== typeFilter) return false;
        if (
          s &&
          !q.question.toLowerCase().includes(s) &&
          !(q.unit || '').toLowerCase().includes(s)
        ) {
          return false;
        }
        return true;
      });
  }, [questions, search, typeFilter]);

  return (
    <section className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-white/10">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {tr(lang, 'myQsHeading')}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {tr(lang, 'myQsSub')}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 p-6 rounded-2xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-white/10 space-y-4"
        >
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            {editIndex !== null
              ? isAr
                ? 'تعديل السؤال'
                : 'Edit Question'
              : isAr
              ? 'إضافة سؤال جديد'
              : 'Add New Question'}
          </h2>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              {isAr ? 'نوع السؤال' : 'Question Type'}
            </label>
            <select
              dir="ltr"
              value={type}
              onChange={(e) => setType(e.target.value as QuestionType)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-900 dark:text-white"
            >
              {QUESTION_TYPE_ORDER.map((t) => (
                <option key={t} value={t} className="bg-white dark:bg-[#0D1322]">
                  {QUESTION_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              dir="ltr"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder={isAr ? 'اسم الوحدة (اختياري)' : 'Unit (optional)'}
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white"
            />
            <input
              type="text"
              dir="ltr"
              value={concept}
              onChange={(e) => setConcept(e.target.value)}
              placeholder={isAr ? 'اسم الشابتر (اختياري)' : 'Chapter (optional)'}
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              {isAr ? 'نص السؤال (بالإنجليزي LTR)' : 'Question Text'}
            </label>
            <textarea
              dir="ltr"
              rows={3}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Enter question statement in English..."
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white text-left"
            />
          </div>

          {(type === 'choose' || type === 'Choose all') && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {isAr
                    ? `الاختيارات (${type === 'Choose all' ? 'علم على كل الصح' : 'اختار إجابة صح'})`
                    : `Options (${type === 'Choose all' ? 'check all correct' : 'pick 1 correct'})`}
                </span>
                <button
                  type="button"
                  onClick={() => setOptions((o) => [...o, ''])}
                  className="text-xs font-semibold text-[#0070D1] dark:text-sky-400 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> {isAr ? 'زود اختيار' : 'Add Option'}
                </button>
              </div>
              {options.map((opt, idx) => (
                <div key={idx} dir="ltr" className="flex items-center gap-2">
                  <input
                    type={type === 'Choose all' ? 'checkbox' : 'radio'}
                    checked={
                      type === 'Choose all'
                        ? correctMultiIdxs.includes(idx)
                        : correctSingleIdx === idx
                    }
                    onChange={() => {
                      if (type === 'Choose all') {
                        setCorrectMultiIdxs((prev) =>
                          prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
                        );
                      } else {
                        setCorrectSingleIdx(idx);
                      }
                    }}
                    className="accent-[#0070D1]"
                  />
                  <input
                    type="text"
                    value={opt}
                    onChange={(e) =>
                      setOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                    }
                    placeholder={`Option ${String.fromCharCode(65 + idx)}`}
                    className="flex-1 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white"
                  />
                  {options.length > 2 && (
                    <button
                      type="button"
                      onClick={() => setOptions((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-red-500 px-1 cursor-pointer"
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {type === '√ or X' && (
            <div className="flex items-center gap-3">
              {(['√', 'X'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setAnswer(v)}
                  className={`flex-1 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                    (answer || '√') === v
                      ? 'bg-[#0070D1]/15 border-[#0070D1] text-[#0070D1] dark:text-sky-300'
                      : 'bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {v === '√' ? 'True (√)' : 'False (X)'}
                </button>
              ))}
            </div>
          )}

          {type === 'Compare' && (
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {isAr ? 'جدول الإجابة النموذجية (المقارنة)' : 'Comparison Model Answer Table'}
              </label>
              <CompareTableEditor
                value={answer}
                question={text}
                onChange={setAnswer}
                lang={lang}
              />
            </div>
          )}

          {type !== 'choose' && type !== 'Choose all' && type !== '√ or X' && type !== 'Compare' && (
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {isAr ? 'الإجابة النموذجية' : 'Model Answer'}
              </label>
              {type === 'Problems' || type === 'Practical experiment' ? (
                <textarea
                  rows={3}
                  dir="ltr"
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  placeholder="Given / Formula / Steps / Final answer..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white"
                />
              ) : (
                <input
                  type="text"
                  dir="ltr"
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  placeholder="Enter model answer..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white"
                />
              )}
            </div>
          )}

          {type === 'Look and answer' && (
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                {isAr ? 'صورة الرسم التوضيحي (رابط أو رفع)' : 'Diagram Image (URL or Upload)'}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  dir="ltr"
                  value={image}
                  onChange={(e) => setImage(e.target.value)}
                  placeholder="https://... or upload"
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white"
                />
                <label className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs font-semibold cursor-pointer">
                  {isAr ? 'ملف' : 'File'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const r = new FileReader();
                      r.onload = () => setImage(String(r.result));
                      r.readAsDataURL(f);
                    }}
                  />
                </label>
              </div>
              {image && (
                <img
                  src={image}
                  alt="Preview"
                  className="max-h-28 rounded-lg border border-slate-200 bg-white p-1"
                />
              )}
            </div>
          )}

          {feedback && (
            <div className="text-xs font-medium text-[#0070D1] dark:text-sky-400">{feedback}</div>
          )}

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              className="flex-1 py-2.5 px-4 rounded-xl bg-[#0070D1] hover:bg-[#0080EE] text-white text-xs font-semibold cursor-pointer"
            >
              {editIndex !== null
                ? isAr
                  ? 'حفظ التعديل'
                  : 'Update Question'
                : isAr
                ? 'حفظ السؤال'
                : 'Save Question'}
            </button>
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-white/5 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              {isAr ? 'مسح' : 'Clear'}
            </button>
          </div>
        </form>

        {/* Questions List */}
        <div className="lg:col-span-7 p-6 rounded-2xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-white/10 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white tabular-nums">
              {isAr ? `الأسئلة المحفوظة (${questions.length})` : `Saved Questions (${questions.length})`}
            </h2>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={tr(lang, 'searchPlaceholder')}
                  className="ps-8 pe-3 py-1.5 w-44 rounded-lg bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white"
              >
                <option value="All" className="bg-white dark:bg-[#0D1322]">
                  {isAr ? 'كل الأنواع' : 'All Types'}
                </option>
                {QUESTION_TYPE_ORDER.map((t) => (
                  <option key={t} value={t} className="bg-white dark:bg-[#0D1322]">
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="p-10 rounded-xl border border-dashed border-slate-200 dark:border-white/10 text-center text-xs text-slate-500 dark:text-slate-400">
              {isAr
                ? 'مفيش أسئلة مضافة لسه. ضيف سؤالك الأول من النموذج.'
                : 'No custom questions yet. Add your first question using the form.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/5 max-h-[540px] overflow-y-auto pe-1">
              {filtered.map(({ q, idx }) => (
                <div
                  key={q.id}
                  dir="ltr"
                  className="py-3.5 flex items-start justify-between gap-4 hover:bg-slate-50 dark:hover:bg-white/[0.02] px-2 rounded-lg transition text-left"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-900 dark:text-white">
                      {q.question}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {QUESTION_TYPE_LABELS[q.type]}
                      {q.unit ? ` · ${q.unit}` : ''}
                      {q.type !== 'Compare' && (
                        <>
                          {' · Answer: '}
                          <strong className="text-emerald-600 dark:text-emerald-400 whitespace-pre-line">
                            {q.answer}
                          </strong>
                        </>
                      )}
                    </p>
                    {q.type === 'Compare' && (
                      <CompareAnswerTable answer={q.answer} question={q.question} compact />
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleLoadEdit(q, idx)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-[#0070D1] hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                      aria-label="Edit"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteQuestion(idx)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                      aria-label="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="pt-6 border-t border-slate-200 dark:border-white/10 flex items-center justify-between">
        <button
          type="button"
          onClick={() => {
            soundFx.playTap();
            onBack();
          }}
          className="px-4 py-2.5 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-sm font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-2 cursor-pointer"
        >
          {isAr ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
          {tr(lang, 'back')}
        </button>

        <button
          type="button"
          onClick={() => {
            soundFx.playSuccess();
            onUseInExam();
          }}
          className="px-5 py-2.5 rounded-xl bg-[#0070D1] hover:bg-[#0080EE] text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
        >
          <Check className="w-4 h-4" />{' '}
          {isAr ? 'تفعيل واستخدام في الامتحان' : 'Enable & Use in Exam'}
        </button>
      </div>
    </section>
  );
};
