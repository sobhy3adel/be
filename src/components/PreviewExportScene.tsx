import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  ListChecks,
  Lock,
  Maximize2,
  Presentation,
  RefreshCw,
  Search,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { tr } from '../i18n/translations';
import { SubscriberPermissions, SubscriberUsage } from '../types/admin';
import {
  ExamModel,
  ExamSettings,
  GradeId,
  PptSplitPart,
  PptThemeId,
  QUESTION_TYPE_LABELS,
  QUESTION_TYPE_ORDER,
  Question,
  QuestionType,
  UiLang,
  isPrepGrade,
} from '../types/exam';
import { buildExamModels, getCorrectAnswersArray } from '../utils/examEngine';
import { DocxExportKind, estimateDocxPageCount, exportToDocx } from '../utils/exportDocx';
import {
  PDF_STYLE_OPTIONS,
  PdfExportKind,
  RenderedPageMeta,
  exportToPdf,
  generatePaginatedA4Html,
} from '../utils/exportPdf';
import {
  PptChapterInput,
  PptxExportResult,
  estimateHubPptxSlideCount,
  estimateSinglePptxSlideCount,
  exportChaptersHubPptx,
  exportToPptx,
} from '../utils/exportPptx';
import { parseRichText } from '../utils/richText';
import { soundFx } from '../utils/soundFx';
import { CompareAnswerTable, CompareTableEditor } from './CompareAnswerVisual';
import { PdfPreviewModal } from './PdfPreviewModal';
import { PptSplitModal, getQuestionLessonKey } from './PptSplitModal';

const RichText: React.FC<{ text: string }> = ({ text }) => (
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

interface PreviewExportSceneProps {
  lang: UiLang;
  activeGrade?: GradeId;
  models: ExamModel[];
  pool: Question[];
  settings: ExamSettings;
  onUpdateSettings: (patch: Partial<ExamSettings>) => void;
  onUpdateBaseQuestions: (questions: Question[]) => void;
  onBack: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
  isDemo?: boolean;
  permissions?: SubscriberPermissions;
  usage?: SubscriberUsage;
  onVerifyExport?: (
    format: 'pdf' | 'docx' | 'pptx',
    countValue: number,
    editionMode?: 'exam' | 'revision',
    questionCount?: number,
    exportKind?: 'exam' | 'answer' | 'combined'
  ) => Promise<boolean>;
}

const PPT_STYLE_CARDS: {
  id: PptThemeId;
  label: string;
  desc: string;
  descAr: string;
  swatchBg: string;
  swatchAccent: string;
  swatchCard: string;
}[] = [
  {
    id: 'midnight-dark',
    label: 'Midnight Dark',
    desc: 'Obsidian dark slides + electric blue bar',
    descAr: 'خلفية داكنة فخمة مع شريط أزرق',
    swatchBg: '#070B14',
    swatchAccent: '#0070D1',
    swatchCard: '#131C31',
  },
  {
    id: 'academic-classic',
    label: 'Academic Paper',
    desc: 'Warm ivory slides + royal navy & gold header',
    descAr: 'شرائح كلاسيك أبيض عاجي مع كحلي ودهبي',
    swatchBg: '#FAF8F5',
    swatchAccent: '#1E3A8A',
    swatchCard: '#FFFFFF',
  },
  {
    id: 'emerald-science',
    label: 'Science Lab',
    desc: 'Deep forest teal frame + crisp white stage',
    descAr: 'إطار أخضر بترولي مع كارت أبيض ناصع',
    swatchBg: '#052E2B',
    swatchAccent: '#F59E0B',
    swatchCard: '#F8FAFC',
  },
];

type WorkspaceTab = 'questions' | 'answers' | 'live-pdf';

export const PreviewExportScene: React.FC<PreviewExportSceneProps> = ({
  lang,
  activeGrade,
  models,
  pool,
  settings,
  onUpdateSettings,
  onUpdateBaseQuestions,
  onBack,
  onNotify,
  isDemo = false,
  permissions,
  usage,
  onVerifyExport,
}) => {
  const isAr = lang === 'ar';
  const isPrep = isPrepGrade(activeGrade);
  const isRevision = settings.editionMode === 'revision';
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('questions');
  const [activeModelIdx, setActiveModelIdx] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Question | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualSearch, setManualSearch] = useState('');
  const [manualSelectedIds, setManualSelectedIds] = useState<Set<string>>(new Set());
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [readyPptx, setReadyPptx] = useState<PptxExportResult | null>(null);
  const [pptExportMode, setPptExportMode] = useState<'single' | 'split'>('single');
  const [pptSplitOpen, setPptSplitOpen] = useState(false);
  const [pptSplitSource, setPptSplitSource] = useState<'current' | 'pool'>('current');
  const [pptParts, setPptParts] = useState<PptSplitPart[]>([]);
  const [readyHubPptx, setReadyHubPptx] = useState<PptxExportResult | null>(null);

  // Live Embedded PDF Preview state
  const [livePdfKind, setLivePdfKind] = useState<PdfExportKind>('exam');
  const [livePdfPages, setLivePdfPages] = useState<RenderedPageMeta[]>([]);
  const [livePdfPageIdx, setLivePdfPageIdx] = useState(0);
  const [livePdfZoom, setLivePdfZoom] = useState(0.68);
  const [livePdfLoading, setLivePdfLoading] = useState(false);

  const safeModelIdx = Math.min(activeModelIdx, Math.max(0, models.length - 1));
  const currentModel = models[safeModelIdx] || { modelLabel: 'Standard Exam', questions: [] };
  const baseQuestions = models[0]?.questions || [];

  const totalPoints = currentModel.questions.reduce((s, q) => s + (q.points ?? 1), 0);

  // Compute live A4 pages whenever models/settings/livePdfKind change
  useEffect(() => {
    if (currentModel.questions.length === 0) {
      setLivePdfPages([]);
      return;
    }
    let cancelled = false;
    setLivePdfLoading(true);
    const timer = window.setTimeout(() => {
      generatePaginatedA4Html(models, settings, livePdfKind)
        .then((res) => {
          if (!cancelled) {
            setLivePdfPages(res);
            setLivePdfPageIdx((prev) => Math.min(prev, Math.max(0, res.length - 1)));
            setLivePdfLoading(false);
          }
        })
        .catch(() => {
          if (!cancelled) setLivePdfLoading(false);
        });
    }, 80);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [models, settings, livePdfKind, currentModel.questions.length]);

  const grouped = useMemo(() => {
    const qLower = searchQuery.trim().toLowerCase();
    const map = new Map<QuestionType, Question[]>();
    QUESTION_TYPE_ORDER.forEach((t) => map.set(t, []));
    currentModel.questions.forEach((q) => {
      if (
        qLower &&
        !q.question.toLowerCase().includes(qLower) &&
        !(q.answer || '').toLowerCase().includes(qLower)
      ) {
        return;
      }
      map.get(q.type)?.push(q);
    });
    return map;
  }, [currentModel.questions, searchQuery]);

  const handleMove = (qId: string, dir: -1 | 1) => {
    const idx = baseQuestions.findIndex((q) => q.id === qId);
    if (idx < 0) return;
    const sameTypeIndices = baseQuestions
      .map((q, i) => (q.type === baseQuestions[idx].type ? i : -1))
      .filter((i) => i >= 0);
    const posInType = sameTypeIndices.indexOf(idx);
    const swapPos = posInType + dir;
    if (swapPos < 0 || swapPos >= sameTypeIndices.length) return;
    const targetIdx = sameTypeIndices[swapPos];
    const copy = [...baseQuestions];
    [copy[idx], copy[targetIdx]] = [copy[targetIdx], copy[idx]];
    soundFx.playTap();
    onUpdateBaseQuestions(copy);
  };

  const handleSwap = (q: Question) => {
    const used = new Set(baseQuestions.map((x) => x.id));
    const candidates = pool.filter((p) => p.type === q.type && !used.has(p.id));
    if (candidates.length === 0) {
      onNotify(
        isAr
          ? `مفيش أسئلة تانية متاحة من نوع "${q.type}" في الدروس المختارة.`
          : `No unused "${q.type}" questions left in selected pool.`,
        true
      );
      return;
    }
    const replacement = candidates[Math.floor(Math.random() * candidates.length)];
    const next = baseQuestions.map((x) =>
      x.id === q.id ? { ...replacement, points: q.points ?? replacement.points ?? 1 } : x
    );
    soundFx.playSelect();
    onUpdateBaseQuestions(next);
    onNotify(isAr ? 'تم تبديل السؤال بسؤال جديد.' : 'Swapped question with a fresh item.');
  };

  const handleDelete = (qId: string) => {
    soundFx.playTap();
    onUpdateBaseQuestions(baseQuestions.filter((q) => q.id !== qId));
  };

  const handleSaveEdit = () => {
    if (!editDraft) return;
    const next = baseQuestions.map((q) => (q.id === editDraft.id ? editDraft : q));
    onUpdateBaseQuestions(next);
    setEditingId(null);
    setEditDraft(null);
    soundFx.playSuccess();
    onNotify(isAr ? 'تم حفظ تعديل السؤال والإجابة.' : 'Question and answer key saved.');
  };

  const handleUpdateAnswerDirect = (qId: string, patch: Partial<Question>) => {
    const next = baseQuestions.map((q) => (q.id === qId ? { ...q, ...patch } : q));
    onUpdateBaseQuestions(next);
  };

  const openManualPicker = () => {
    setManualSelectedIds(new Set(baseQuestions.map((q) => q.id)));
    setManualSearch('');
    setManualOpen(true);
  };

  const activeMaxQuestions: number | null = isDemo
    ? null
    : isRevision
    ? permissions?.revisionMaxQuestions ?? null
    : permissions?.examMaxQuestions ?? null;

  const applyManualPicker = () => {
    const picked = pool.filter((q) => manualSelectedIds.has(q.id));
    if (activeMaxQuestions !== null && picked.length > activeMaxQuestions) {
      onNotify(
        isAr
          ? `لقد تجاوزت الحد المسموح لعدد الأسئلة في ${isRevision ? 'المراجعة' : 'الامتحان'} (الحد الأقصى: ${activeMaxQuestions} سؤال، المختار: ${picked.length} سؤال).`
          : `You exceeded the allowed ${isRevision ? 'revision' : 'exam'} question limit (max ${activeMaxQuestions}, selected ${picked.length}).`,
        true
      );
      return;
    }
    onUpdateBaseQuestions(
      picked.map((q) => ({
        ...q,
        points: q.points ?? settings.defaultPointsByType[q.type] ?? 1,
      }))
    );
    setManualOpen(false);
    soundFx.playSuccess();
    onNotify(
      isAr
        ? `تم تحديث الملف بـ ${picked.length} سؤال.`
        : `Updated exam with ${picked.length} selected questions.`
    );
  };

  const pdfBlockedByPlan = Boolean(permissions && !permissions.allowPdf);
  const wordBlockedByPlan = isDemo || Boolean(permissions && !permissions.allowWord);
  const pptxBlockedByPlan = isDemo || Boolean(permissions && !permissions.allowPptx);
  const answerKeyBlockedByPlan = !isDemo && Boolean(permissions && permissions.allowAnswerKey === false);

  useEffect(() => {
    if (answerKeyBlockedByPlan) {
      if (workspaceTab === 'answers') setWorkspaceTab('questions');
      if (livePdfKind !== 'exam') {
        setLivePdfKind('exam');
        setLivePdfPageIdx(0);
      }
    }
  }, [answerKeyBlockedByPlan, workspaceTab, livePdfKind]);

  const runExport = async (key: string, fn: () => Promise<void>, label: string) => {
    if (isDemo && !key.startsWith('pdf_')) {
      onNotify(
        isAr
          ? 'تصدير Word و PowerPoint متاح في النسخة المفعّلة فقط.'
          : 'Word and PowerPoint exports require an activated license.',
        true
      );
      return;
    }
    const exportKind: PdfExportKind = key.startsWith('pdf_')
      ? (key.slice(4) as PdfExportKind)
      : 'exam';
    if (answerKeyBlockedByPlan && key.startsWith('pdf_') && exportKind !== 'exam') {
      onNotify(
        isAr
          ? 'نموذج الإجابة غير متاح في الباقة الاقتصادية (Eco). يمكنك تصدير ورقة الامتحان فقط.'
          : 'Answer Key export is not available on the Eco plan. You can export the Exam sheet only.',
        true
      );
      return;
    }
    if (currentModel.questions.length === 0) {
      onNotify(
        isAr ? 'ضيف سؤال واحد على الأقل قبل التصدير.' : 'Add at least one question before exporting.',
        true
      );
      return;
    }
    if (activeMaxQuestions !== null && currentModel.questions.length > activeMaxQuestions) {
      onNotify(
        isAr
          ? `لقد تجاوزت الحد المسموح لعدد الأسئلة في ${isRevision ? 'المراجعة' : 'الامتحان'} (الحد الأقصى: ${activeMaxQuestions} سؤال، الحالي: ${currentModel.questions.length} سؤال).`
          : `You exceeded the allowed ${isRevision ? 'revision' : 'exam'} question limit (max ${activeMaxQuestions}, current ${currentModel.questions.length}).`,
        true
      );
      return;
    }

    setBusyKey(key);
    try {
      if (onVerifyExport) {
        let fmt: 'pdf' | 'docx' | 'pptx' = 'pdf';
        let countValue = 1;
        if (key.startsWith('pdf_')) {
          fmt = 'pdf';
          const pages = await generatePaginatedA4Html(models, settings, exportKind);
          countValue = Math.max(1, pages.length);
        } else if (key.startsWith('docx_')) {
          fmt = 'docx';
          const kind = key.slice(5) as DocxExportKind;
          countValue = estimateDocxPageCount(models, settings, kind);
        } else if (key === 'pptx') {
          fmt = 'pptx';
          countValue = estimateSinglePptxSlideCount(models, settings.pptAnswerPlacement);
        }
        const allowed = await onVerifyExport(
          fmt,
          countValue,
          settings.editionMode,
          currentModel.questions.length,
          key.startsWith('pdf_') ? exportKind : 'exam'
        );
        if (!allowed) {
          return;
        }
      }

      await fn();
      soundFx.playSuccess();
      onNotify(isAr ? `تم تصدير ${label} بنجاح!` : `${label} exported successfully.`);
    } catch (err) {
      console.error(err);
      onNotify(isAr ? `حصلت مشكلة أثناء تصدير ${label}.` : `Failed to export ${label}.`, true);
    } finally {
      setBusyKey(null);
    }
  };

  const ensureDefaultParts = (srcMode: 'current' | 'pool') => {
    if (pptParts.length > 0) return;
    const srcQs = srcMode === 'pool' ? pool : baseQuestions;
    const lessonKeys = Array.from(new Set(srcQs.map(getQuestionLessonKey)));
    const splitIdx = Math.max(1, Math.ceil(lessonKeys.length / 2));
    const part1Keys = lessonKeys.slice(0, splitIdx);
    const part2Keys = lessonKeys.slice(splitIdx);
    const keySet1 = new Set(part1Keys);
    const keySet2 = new Set(part2Keys);
    const initial: PptSplitPart[] = [
      {
        id: `part_1_${Date.now()}`,
        name: isPrep ? 'Unit 1' : 'Chapter 1',
        lessonKeys: part1Keys,
        questionIds: srcQs.filter((q) => keySet1.has(getQuestionLessonKey(q))).map((q) => q.id),
      },
    ];
    if (part2Keys.length > 0) {
      initial.push({
        id: `part_2_${Date.now() + 1}`,
        name: isPrep ? 'Unit 2' : 'Chapter 2',
        lessonKeys: part2Keys,
        questionIds: srcQs.filter((q) => keySet2.has(getQuestionLessonKey(q))).map((q) => q.id),
      });
    }
    setPptParts(initial);
  };

  const splitSourceQuestions = pptSplitSource === 'pool' ? pool : baseQuestions;
  const splitSourceIdSet = useMemo(
    () => new Set(splitSourceQuestions.map((q) => q.id)),
    [splitSourceQuestions]
  );

  const nonEmptySplitParts = useMemo(
    () =>
      pptParts
        .map((part) => {
          const idSet = new Set(part.questionIds.filter((id) => splitSourceIdSet.has(id)));
          const qs = splitSourceQuestions.filter((q) => idSet.has(q.id));
          return { part, questions: qs };
        })
        .filter((item) => item.questions.length > 0),
    [pptParts, splitSourceQuestions, splitSourceIdSet]
  );

  const handleExportSplitPptx = async () => {
    if (isDemo) {
      onNotify(
        isAr
          ? 'تصدير PowerPoint متاح في النسخة المفعّلة فقط.'
          : 'PowerPoint export requires an activated license.',
        true
      );
      return;
    }
    if (nonEmptySplitParts.length === 0) {
      onNotify(
        isAr
          ? `وزّع أسئلة على ${isPrep ? 'يونت' : 'شابتر'} واحد على الأقل الأول.`
          : `Assign questions to at least one ${isPrep ? 'unit' : 'chapter'} first.`,
        true
      );
      return;
    }
    setBusyKey('pptx_split');
    try {
      if (readyHubPptx?.downloadUrl) {
        URL.revokeObjectURL(readyHubPptx.downloadUrl);
      }

      const chaptersInput: PptChapterInput[] = nonEmptySplitParts.map(({ part, questions }, idx) => {
        const lessons = Array.from(
          new Set(questions.map((q) => q.meta?.lesson).filter(Boolean))
        ) as string[];
        return {
          name: part.name?.trim() || `${isPrep ? 'Unit' : 'Chapter'} ${idx + 1}`,
          lessonsSummary:
            lessons.slice(0, 5).join(' · ') + (lessons.length > 5 ? ` (+${lessons.length - 5})` : ''),
          models: buildExamModels(questions, settings.modelsCount),
        };
      });

      const totalSplitQuestions = nonEmptySplitParts.reduce(
        (sum, item) => sum + item.questions.length,
        0
      );
      if (activeMaxQuestions !== null && totalSplitQuestions > activeMaxQuestions) {
        onNotify(
          isAr
            ? `لقد تجاوزت الحد المسموح لعدد الأسئلة في ${isRevision ? 'المراجعة' : 'الامتحان'} (الحد الأقصى: ${activeMaxQuestions} سؤال، الإجمالي: ${totalSplitQuestions} سؤال).`
            : `You exceeded the allowed ${isRevision ? 'revision' : 'exam'} question limit (max ${activeMaxQuestions}, total ${totalSplitQuestions}).`,
          true
        );
        return;
      }

      if (onVerifyExport) {
        const estSlides = estimateHubPptxSlideCount(chaptersInput, settings.pptAnswerPlacement);
        const allowed = await onVerifyExport(
          'pptx',
          estSlides,
          settings.editionMode,
          totalSplitQuestions
        );
        if (!allowed) return;
      }

      const res = await exportChaptersHubPptx(chaptersInput, settings);
      setReadyHubPptx(res);
      setPptSplitOpen(false);

      soundFx.playSuccess();
      onNotify(
        isAr
          ? `تم تصدير ملف PowerPoint واحد بفهرس تفاعلي لـ ${chaptersInput.length} ${isPrep ? 'يونت' : 'شابتر'}!`
          : `Exported 1 interactive PPTX with ${chaptersInput.length} ${isPrep ? 'units' : 'chapters'}!`
      );
    } catch (err) {
      console.error(err);
      onNotify(
        isAr ? 'حصلت مشكلة أثناء تجهيز ملف الفهرس التفاعلي.' : 'Failed to export interactive PowerPoint.',
        true
      );
    } finally {
      setBusyKey(null);
    }
  };

  const BackIcon = isAr ? ArrowRight : ArrowLeft;
  const activeLivePage = livePdfPages[livePdfPageIdx];

  return (
    <section className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-slate-200 dark:border-white/10">
        <div className="flex items-start gap-4">
          <div className="w-14 h-14 rounded-2xl bg-[#0070D1]/12 dark:bg-[#0070D1]/20 border border-[#0070D1]/30 flex items-center justify-center text-[#0070D1] dark:text-sky-400 shrink-0">
            <FileText className="w-7 h-7" />
          </div>
          <div>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
              {tr(lang, 'exportHeading')}
            </h1>
            <p className="mt-1.5 text-base text-slate-600 dark:text-slate-300 tabular-nums">
              <strong className="text-slate-900 dark:text-white">{currentModel.questions.length}</strong>{' '}
              {tr(lang, 'questionsWord')} ·{' '}
              {!isRevision && settings.showPoints && (
                <>
                  <strong className="text-emerald-600 dark:text-emerald-400">{totalPoints}</strong>{' '}
                  {tr(lang, 'marksWord')} ·{' '}
                </>
              )}
              <strong className="text-[#0070D1] dark:text-sky-400">{models.length}</strong> ·{' '}
              {tr(lang, 'exportReady')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Quick Exam / Revision Switch Pill */}
          <div className="flex items-center gap-1 p-1 rounded-2xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs">
            <button
              type="button"
              onClick={() => onUpdateSettings({ editionMode: 'exam' })}
              className={`px-3.5 py-2 rounded-xl font-bold transition cursor-pointer ${
                !isRevision ? 'bg-[#0070D1] text-white' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {isAr ? 'امتحان بالدرجات' : 'Exam Edition'}
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ editionMode: 'revision' })}
              className={`px-3.5 py-2 rounded-xl font-bold transition cursor-pointer ${
                isRevision ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {isAr ? 'مذكرة مراجعة' : 'Revision Edition'}
            </button>
          </div>

          <button
            type="button"
            onClick={openManualPicker}
            className="px-5 py-3 rounded-2xl bg-white dark:bg-white/5 border-2 border-slate-200 dark:border-white/10 hover:border-[#0070D1] text-sm font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2 transition cursor-pointer"
          >
            <ListChecks className="w-5 h-5 text-[#0070D1]" /> {tr(lang, 'manualPicker')}
          </button>
        </div>
      </div>

      {/* Main 2-Column Studio Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Workspace Tabs (Questions & Edit / Answer Key Editor / Live PDF Preview) */}
        <div className="xl:col-span-7 space-y-5">
          {/* Primary Workspace Mode Switcher */}
          <div className="p-1.5 rounded-2xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-white/10 grid grid-cols-3 gap-1.5 text-xs sm:text-sm">
            <button
              type="button"
              onClick={() => {
                soundFx.playTap();
                setWorkspaceTab('questions');
              }}
              className={`py-2.5 px-3 rounded-xl font-extrabold flex items-center justify-center gap-2 transition cursor-pointer ${
                workspaceTab === 'questions'
                  ? 'bg-[#0070D1] text-white shadow-md shadow-[#0070D1]/25'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
              }`}
            >
              <Edit3 className="w-4 h-4 shrink-0" />
              <span className="truncate">{tr(lang, 'questionsTab')}</span>
            </button>
            <button
              type="button"
              disabled={answerKeyBlockedByPlan}
              onClick={() => {
                if (answerKeyBlockedByPlan) return;
                soundFx.playTap();
                setWorkspaceTab('answers');
              }}
              title={
                answerKeyBlockedByPlan
                  ? isAr
                    ? 'نموذج الإجابة غير متاح في باقة Eco'
                    : 'Answer Key locked on Eco plan'
                  : undefined
              }
              className={`py-2.5 px-3 rounded-xl font-extrabold flex items-center justify-center gap-2 transition ${
                answerKeyBlockedByPlan
                  ? 'opacity-45 cursor-not-allowed text-slate-400'
                  : workspaceTab === 'answers'
                  ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/25 cursor-pointer'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer'
              }`}
            >
              {answerKeyBlockedByPlan ? (
                <Lock className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <FileCheck2 className="w-4 h-4 shrink-0" />
              )}
              <span className="truncate">{tr(lang, 'answerKeyTab')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                soundFx.playSelect();
                setWorkspaceTab('live-pdf');
              }}
              className={`py-2.5 px-3 rounded-xl font-extrabold flex items-center justify-center gap-2 transition cursor-pointer ${
                workspaceTab === 'live-pdf'
                  ? 'bg-slate-900 dark:bg-sky-500 text-white shadow-md'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
              }`}
            >
              <Eye className="w-4 h-4 shrink-0" />
              <span className="truncate">{tr(lang, 'livePdfTab')}</span>
            </button>
          </div>

          {/* Shared Filter / Model Toolbar (when in questions or answers tab) */}
          {workspaceTab !== 'live-pdf' && (
            <div className="p-4 rounded-2xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 flex-wrap">
                {models.length > 1 && (
                  <div dir="ltr" className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-white/5">
                    {models.map((m, idx) => (
                      <button
                        key={m.modelLabel}
                        type="button"
                        onClick={() => {
                          soundFx.playTap();
                          setActiveModelIdx(idx);
                        }}
                        className={`px-3.5 py-1.5 rounded-lg text-sm font-bold transition cursor-pointer ${
                          safeModelIdx === idx
                            ? 'bg-[#0070D1] text-white'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {m.modelLabel}
                      </button>
                    ))}
                  </div>
                )}

                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={tr(lang, 'filterQuestions')}
                    className="ps-9 pe-3 py-2 w-44 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="flex items-center gap-3 flex-wrap text-sm">
                <label className="flex items-center gap-2 text-slate-600 dark:text-slate-300 font-medium">
                  <span>
                    {tr(lang, 'fontLabel')} {settings.fontSize}pt
                  </span>
                  <input
                    type="range"
                    dir="ltr"
                    min={9}
                    max={14}
                    step={0.5}
                    value={settings.fontSize}
                    onChange={(e) => onUpdateSettings({ fontSize: Number(e.target.value) })}
                    className="studio-slider w-24 bg-slate-200 dark:bg-white/15"
                  />
                </label>

                {workspaceTab === 'questions' && !answerKeyBlockedByPlan && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ showAnswersInPreview: !settings.showAnswersInPreview })
                    }
                    className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    {settings.showAnswersInPreview ? (
                      <>
                        <EyeOff className="w-4 h-4" /> {tr(lang, 'hideAnswers')}
                      </>
                    ) : (
                      <>
                        <Eye className="w-4 h-4" /> {tr(lang, 'showAnswers')}
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* TAB 1: QUESTIONS & FULL EDITING */}
          {workspaceTab === 'questions' && (
            currentModel.questions.length === 0 ? (
              <div className="p-14 rounded-3xl border border-dashed border-slate-300 dark:border-white/15 text-center">
                <p className="text-lg font-bold text-slate-700 dark:text-slate-200">
                  {tr(lang, 'noItemsFound')}
                </p>
              </div>
            ) : (
              <div dir="ltr" className="space-y-6 text-left">
                {QUESTION_TYPE_ORDER.map((type) => {
                  const qs = grouped.get(type) || [];
                  if (qs.length === 0) return null;
                  return (
                    <div
                      key={type}
                      className="p-6 rounded-3xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-white/10 space-y-4"
                    >
                      <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/10 pb-3">
                        <h2 className="font-display text-xl font-extrabold text-[#0070D1] dark:text-sky-400">
                          {QUESTION_TYPE_LABELS[type]}
                        </h2>
                        <span className="text-sm font-mono font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                          {qs.length} {qs.length === 1 ? 'item' : 'items'}
                        </span>
                      </div>

                      <div className="divide-y divide-slate-100 dark:divide-white/5">
                        {qs.map((q, i) => {
                          const isEditing = editingId === q.id && editDraft;
                          const correctSet = new Set(getCorrectAnswersArray(q));

                          return (
                            <div key={q.id + '_' + i} className="py-4 first:pt-1 last:pb-1 space-y-3">
                              {isEditing && editDraft ? (
                                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-white/5 border-2 border-[#0070D1]/45 space-y-3">
                                  <div className="text-xs font-extrabold uppercase tracking-wider text-[#0070D1] dark:text-sky-400">
                                    Edit Question & Model Answer
                                  </div>
                                  <textarea
                                    rows={2}
                                    value={editDraft.question}
                                    onChange={(e) =>
                                      setEditDraft({ ...editDraft, question: e.target.value })
                                    }
                                    placeholder="Question text..."
                                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#060913] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white"
                                  />
                                  {editDraft.options && (
                                    <div className="space-y-1.5">
                                      <div className="text-[11px] font-bold text-slate-500">
                                        Options (click ✓ to mark correct answer):
                                      </div>
                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                        {editDraft.options.map((opt, oi) => {
                                          const draftCorrectSet = new Set(getCorrectAnswersArray(editDraft));
                                          const isOptRight =
                                            editDraft.type === 'Choose all'
                                              ? draftCorrectSet.has(opt)
                                              : opt === editDraft.answer;
                                          return (
                                            <div key={oi} className="flex items-center gap-1.5">
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  if (editDraft.type === 'Choose all') {
                                                    const nextSet = new Set(draftCorrectSet);
                                                    if (nextSet.has(opt)) nextSet.delete(opt);
                                                    else nextSet.add(opt);
                                                    const arr = Array.from(nextSet);
                                                    setEditDraft({
                                                      ...editDraft,
                                                      answers: arr,
                                                      answer: arr.join(' / '),
                                                    });
                                                  } else {
                                                    setEditDraft({ ...editDraft, answer: opt });
                                                  }
                                                }}
                                                title="Mark as correct answer"
                                                className={`p-2 rounded-lg border text-xs font-bold cursor-pointer shrink-0 ${
                                                  isOptRight
                                                    ? 'bg-emerald-600 border-emerald-600 text-white'
                                                    : 'bg-white dark:bg-[#060913] border-slate-200 dark:border-white/10 text-slate-400'
                                                }`}
                                              >
                                                <Check className="w-3.5 h-3.5" />
                                              </button>
                                              <input
                                                type="text"
                                                value={opt}
                                                onChange={(e) => {
                                                  const newVal = e.target.value;
                                                  const oldVal = opt;
                                                  const nextOpts = editDraft.options!.map((o, idx2) =>
                                                    idx2 === oi ? newVal : o
                                                  );
                                                  let nextAns = editDraft.answer;
                                                  let nextAnswers = editDraft.answers;
                                                  if (editDraft.type === 'Choose all' && nextAnswers) {
                                                    nextAnswers = nextAnswers.map((a) =>
                                                      a === oldVal ? newVal : a
                                                    );
                                                    nextAns = nextAnswers.join(' / ');
                                                  } else if (nextAns === oldVal) {
                                                    nextAns = newVal;
                                                  }
                                                  setEditDraft({
                                                    ...editDraft,
                                                    options: nextOpts,
                                                    answer: nextAns,
                                                    answers: nextAnswers,
                                                  });
                                                }}
                                                className="flex-1 px-3 py-1.5 rounded-lg bg-white dark:bg-[#060913] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white"
                                              />
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  )}
                                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                    <div className="sm:col-span-2">
                                      <label className="block text-[11px] font-bold text-emerald-600 dark:text-emerald-400 mb-1">
                                        Model Answer Key
                                      </label>
                                      {editDraft.type === 'Compare' ? (
                                        <CompareTableEditor
                                          value={editDraft.answer}
                                          question={editDraft.question}
                                          onChange={(val) =>
                                            setEditDraft({ ...editDraft, answer: val })
                                          }
                                          lang={lang}
                                          compact
                                        />
                                      ) : editDraft.type === 'Problems' ||
                                        editDraft.type === 'Practical experiment' ? (
                                        <textarea
                                          rows={3}
                                          value={editDraft.answer}
                                          onChange={(e) =>
                                            setEditDraft({ ...editDraft, answer: e.target.value })
                                          }
                                          placeholder="Model Answer"
                                          className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#060913] border border-emerald-500/40 text-xs font-semibold text-slate-900 dark:text-white"
                                        />
                                      ) : (
                                        <input
                                          type="text"
                                          value={editDraft.answer}
                                          onChange={(e) =>
                                            setEditDraft({ ...editDraft, answer: e.target.value })
                                          }
                                          placeholder="Model Answer"
                                          className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#060913] border border-emerald-500/40 text-xs font-semibold text-slate-900 dark:text-white"
                                        />
                                      )}
                                    </div>
                                    {!isRevision && settings.showPoints && (
                                      <div>
                                        <label className="block text-[11px] font-bold text-slate-500 mb-1">
                                          Marks
                                        </label>
                                        <input
                                          type="number"
                                          step={0.5}
                                          min={0.5}
                                          value={editDraft.points ?? 1}
                                          onChange={(e) =>
                                            setEditDraft({
                                              ...editDraft,
                                              points: Number(e.target.value) || 1,
                                            })
                                          }
                                          className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#060913] border border-slate-200 dark:border-white/10 text-xs font-mono text-slate-900 dark:text-white"
                                        />
                                      </div>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2 pt-1">
                                    <button
                                      type="button"
                                      onClick={handleSaveEdit}
                                      className="px-4 py-2 rounded-xl bg-[#0070D1] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                                    >
                                      <Check className="w-3.5 h-3.5" /> Save Changes
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingId(null);
                                        setEditDraft(null);
                                      }}
                                      className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-white/10 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  <div className="flex items-start justify-between gap-4">
                                    <div className="space-y-1.5 flex-1">
                                      <p
                                        className="font-bold text-slate-900 dark:text-white leading-relaxed"
                                        style={{ fontSize: `${Math.max(15, settings.fontSize + 3)}px` }}
                                      >
                                        <span className="font-mono text-[#0070D1] dark:text-sky-400 mr-2">
                                          {i + 1}.
                                        </span>
                                        <RichText text={q.question} />
                                        {q.type === '√ or X' ? ' (.....)' : ''}
                                      </p>

                                      <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 tabular-nums">
                                        {q.meta ? `${q.meta.unit} / ${q.meta.lesson}` : ''}
                                        {!isRevision && settings.showPoints
                                          ? `${q.meta ? ' · ' : ''}${q.points ?? 1} ${
                                              (q.points ?? 1) === 1 ? 'mark' : 'marks'
                                            }`
                                          : ''}
                                        {q.source === 'custom' ? ' · Custom' : ''}
                                      </p>
                                    </div>

                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => handleMove(q.id, -1)}
                                        title="Move up"
                                        className="p-2 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                                      >
                                        <ArrowUp className="w-4 h-4" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleMove(q.id, 1)}
                                        title="Move down"
                                        className="p-2 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                                      >
                                        <ArrowDown className="w-4 h-4" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleSwap(q)}
                                        title="Swap with another question"
                                        className="p-2 rounded-lg text-slate-400 hover:text-[#0070D1] hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                                      >
                                        <RefreshCw className="w-4 h-4" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          soundFx.playTap();
                                          setEditingId(q.id);
                                          setEditDraft({
                                            ...q,
                                            options: q.options ? [...q.options] : undefined,
                                            answers: q.answers ? [...q.answers] : undefined,
                                          });
                                        }}
                                        title="Edit question & answer"
                                        className="px-2.5 py-1.5 rounded-lg bg-[#0070D1]/10 text-[#0070D1] dark:text-sky-400 hover:bg-[#0070D1] hover:text-white text-xs font-bold flex items-center gap-1 transition cursor-pointer"
                                      >
                                        <Edit3 className="w-3.5 h-3.5" />
                                        <span>{isAr ? 'تعديل' : 'Edit'}</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDelete(q.id)}
                                        title="Remove question"
                                        className="p-2 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </div>
                                  </div>

                                  {q.image && (
                                    <img
                                      src={q.image}
                                      alt="Scientific diagram"
                                      className="max-h-44 rounded-xl border border-slate-200 dark:border-white/10 bg-white p-1.5"
                                    />
                                  )}

                                  {(q.type === 'choose' || q.type === 'Choose all') && q.options && (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pl-4 text-sm">
                                      {q.options.map((opt, oi) => {
                                        const letter = String.fromCharCode(65 + oi);
                                        const isCorrect =
                                          !answerKeyBlockedByPlan &&
                                          settings.showAnswersInPreview &&
                                          (q.type === 'Choose all'
                                            ? correctSet.has(opt)
                                            : opt === q.answer);
                                        return (
                                          <div
                                            key={oi}
                                            className={
                                              isCorrect
                                                ? 'font-bold text-emerald-600 dark:text-emerald-400'
                                                : 'text-slate-600 dark:text-slate-300'
                                            }
                                          >
                                            {q.type === 'Choose all' ? (isCorrect ? '☑ ' : '☐ ') : ''}
                                            <strong>{letter}.</strong> <RichText text={opt} />
                                            {isCorrect ? ' ✓' : ''}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}

                                  {!answerKeyBlockedByPlan && settings.showAnswersInPreview && (
                                    q.type === 'Compare' ? (
                                      <div className="pl-4">
                                        <div className="text-xs font-semibold text-slate-400 mb-1">
                                          Answer:
                                        </div>
                                        <CompareAnswerTable answer={q.answer} question={q.question} compact />
                                      </div>
                                    ) : (
                                      <div className="pl-4 text-sm text-slate-600 dark:text-slate-300 flex items-center gap-2 flex-wrap">
                                        <span className="text-slate-400">Answer:</span>
                                        <strong className="text-emerald-600 dark:text-emerald-400 whitespace-pre-line">
                                          <RichText text={q.answer} />
                                        </strong>
                                      </div>
                                    )
                                  )}
                                </>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}

          {/* TAB 2: DEDICATED MODEL ANSWER KEY EDITOR */}
          {workspaceTab === 'answers' && (
            <div dir="ltr" className="space-y-5 text-left">
              {QUESTION_TYPE_ORDER.map((type) => {
                const qs = grouped.get(type) || [];
                if (qs.length === 0) return null;
                return (
                  <div
                    key={type}
                    className="p-6 rounded-3xl bg-white dark:bg-[#0D1322] border border-emerald-500/25 space-y-4"
                  >
                    <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/10 pb-3">
                      <h2 className="font-display text-lg font-extrabold text-emerald-600 dark:text-emerald-400">
                        {QUESTION_TYPE_LABELS[type]} — Model Answer Key
                      </h2>
                      <span className="text-xs font-mono font-bold text-slate-400">
                        {qs.length} items
                      </span>
                    </div>

                    <div className="space-y-3">
                      {qs.map((q, i) => {
                        const corrSet = new Set(getCorrectAnswersArray(q));
                        return (
                          <div
                            key={q.id + '_ans_' + i}
                            className="p-4 rounded-2xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 space-y-2.5"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="text-sm font-bold text-slate-900 dark:text-white">
                                <span className="font-mono text-emerald-600 dark:text-emerald-400 mr-2">
                                  {i + 1}.
                                </span>
                                <RichText text={q.question} />
                              </div>
                              {!isRevision && settings.showPoints && (
                                <div className="flex items-center gap-1 shrink-0">
                                  <span className="text-[11px] font-bold text-slate-400">Marks:</span>
                                  <input
                                    type="number"
                                    step={0.5}
                                    min={0.5}
                                    value={q.points ?? 1}
                                    onChange={(e) =>
                                      handleUpdateAnswerDirect(q.id, {
                                        points: Number(e.target.value) || 1,
                                      })
                                    }
                                    className="w-16 px-2 py-1 rounded-lg bg-white dark:bg-[#060913] border border-slate-200 dark:border-white/10 text-xs font-mono text-center"
                                  />
                                </div>
                              )}
                            </div>

                            {/* Quick 1-click option selectors for MCQ / True-False */}
                            {q.type === '√ or X' && (
                              <div className="flex items-center gap-2">
                                {['√', 'X'].map((sym) => (
                                  <button
                                    key={sym}
                                    type="button"
                                    onClick={() => {
                                      soundFx.playSelect();
                                      handleUpdateAnswerDirect(q.id, { answer: sym });
                                    }}
                                    className={`px-4 py-1.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                                      q.answer === sym
                                        ? 'bg-emerald-600 border-emerald-600 text-white'
                                        : 'bg-white dark:bg-[#060913] border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    {sym === '√' ? '√ True' : 'X False'}
                                  </button>
                                ))}
                              </div>
                            )}

                            {(q.type === 'choose' || q.type === 'Choose all') && q.options && (
                              <div className="flex flex-wrap gap-1.5">
                                {q.options.map((opt, oi) => {
                                  const hit =
                                    q.type === 'Choose all' ? corrSet.has(opt) : q.answer === opt;
                                  return (
                                    <button
                                      key={oi}
                                      type="button"
                                      onClick={() => {
                                        soundFx.playSelect();
                                        if (q.type === 'Choose all') {
                                          const next = new Set(corrSet);
                                          if (next.has(opt)) next.delete(opt);
                                          else next.add(opt);
                                          const arr = Array.from(next);
                                          handleUpdateAnswerDirect(q.id, {
                                            answers: arr,
                                            answer: arr.join(' / '),
                                          });
                                        } else {
                                          handleUpdateAnswerDirect(q.id, { answer: opt });
                                        }
                                      }}
                                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition cursor-pointer ${
                                        hit
                                          ? 'bg-emerald-600 border-emerald-600 text-white'
                                          : 'bg-white dark:bg-[#060913] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-emerald-500'
                                      }`}
                                    >
                                      {q.type === 'Choose all' && <CheckSquare className="w-3.5 h-3.5" />}
                                      <span>
                                        {String.fromCharCode(65 + oi)}. {opt}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}

                            {q.type === 'Compare' ? (
                              <CompareTableEditor
                                value={q.answer}
                                question={q.question}
                                onChange={(val) => handleUpdateAnswerDirect(q.id, { answer: val })}
                                lang={lang}
                                compact
                              />
                            ) : (
                              <div className="flex items-start gap-2">
                                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 shrink-0 pt-1.5">
                                  Key:
                                </span>
                                {q.type === 'Problems' || q.type === 'Practical experiment' ? (
                                  <textarea
                                    rows={2}
                                    value={q.answer}
                                    onChange={(e) =>
                                      handleUpdateAnswerDirect(q.id, { answer: e.target.value })
                                    }
                                    className="flex-1 px-3 py-1.5 rounded-xl bg-white dark:bg-[#060913] border border-emerald-500/35 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                  />
                                ) : (
                                  <input
                                    type="text"
                                    value={q.answer}
                                    onChange={(e) =>
                                      handleUpdateAnswerDirect(q.id, { answer: e.target.value })
                                    }
                                    className="flex-1 px-3 py-1.5 rounded-xl bg-white dark:bg-[#060913] border border-emerald-500/35 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                  />
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 3: DIRECT EMBEDDED LIVE PDF PREVIEW */}
          {workspaceTab === 'live-pdf' && (
            <div className="rounded-3xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-white/10 overflow-hidden shadow-xl">
              {/* Live Preview Toolbar */}
              <div className="p-4 border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-white/5 text-xs">
                  {(
                    [
                      { id: 'exam', label: isAr ? 'الورقة' : 'Sheet' },
                      { id: 'answer', label: isAr ? 'الإجابات' : 'Answer Key' },
                      { id: 'combined', label: isAr ? 'الكل' : 'Combined' },
                    ] as const
                  )
                    .filter((t) => !answerKeyBlockedByPlan || t.id === 'exam')
                    .map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setLivePdfPageIdx(0);
                          setLivePdfKind(t.id);
                        }}
                        className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                          livePdfKind === t.id
                            ? 'bg-[#0070D1] text-white'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 font-mono font-bold tabular-nums">
                    {livePdfPages.length}{' '}
                    {isAr ? (livePdfPages.length === 1 ? 'صفحة' : 'صفحات') : 'pages'}
                    {settings.maxPages ? ` / ${settings.maxPages} max` : ''}
                  </span>

                  <button
                    type="button"
                    onClick={() => setLivePdfZoom((z) => Math.max(0.42, Number((z - 0.08).toFixed(2))))}
                    className="p-1.5 rounded-lg bg-slate-100 dark:bg-white/5 cursor-pointer"
                    aria-label="Zoom out"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <span className="font-mono w-10 text-center tabular-nums">
                    {Math.round(livePdfZoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setLivePdfZoom((z) => Math.min(1.05, Number((z + 0.08).toFixed(2))))}
                    className="p-1.5 rounded-lg bg-slate-100 dark:bg-white/5 cursor-pointer"
                    aria-label="Zoom in"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setPdfModalOpen(true)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-white/5 font-bold flex items-center gap-1 cursor-pointer"
                    title="Fullscreen A4"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* A4 Page Viewport (Strictly LTR) */}
              <div
                dir="ltr"
                className="bg-slate-200 dark:bg-[#050811] p-5 overflow-auto flex justify-center items-start min-h-[540px] max-h-[820px]"
              >
                {livePdfLoading ? (
                  <div className="self-center py-20 text-center space-y-2">
                    <div className="w-8 h-8 border-4 border-slate-300 dark:border-white/15 border-t-[#0070D1] rounded-full animate-spin mx-auto" />
                    <p className="text-xs text-slate-500">
                      {isAr ? 'بنجهز المعاينة...' : 'Rendering preview...'}
                    </p>
                  </div>
                ) : activeLivePage ? (
                  <div
                    style={{
                      width: `${Math.round(794 * livePdfZoom)}px`,
                      height: `${Math.round(1123 * livePdfZoom)}px`,
                    }}
                    className="shrink-0 shadow-2xl rounded-md overflow-hidden bg-white"
                  >
                    <div
                      style={{
                        width: '794px',
                        height: '1123px',
                        transform: `scale(${livePdfZoom})`,
                        transformOrigin: 'top left',
                      }}
                      dangerouslySetInnerHTML={{ __html: activeLivePage.pageHtml }}
                    />
                  </div>
                ) : (
                  <div className="self-center py-16 text-sm text-slate-500">
                    {tr(lang, 'noItemsFound')}
                  </div>
                )}
              </div>

              {/* Live Preview Footer Pagination + Direct Download */}
              <div className="px-5 py-3 border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={livePdfPageIdx <= 0}
                    onClick={() => setLivePdfPageIdx((p) => Math.max(0, p - 1))}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-white/5 font-bold flex items-center gap-1 disabled:opacity-35 cursor-pointer"
                  >
                    {isAr ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
                    {isAr ? 'السابق' : 'Prev'}
                  </button>
                  <span className="font-mono font-bold tabular-nums px-1">
                    {livePdfPages.length ? livePdfPageIdx + 1 : 0} / {livePdfPages.length}
                  </span>
                  <button
                    type="button"
                    disabled={livePdfPageIdx >= livePdfPages.length - 1}
                    onClick={() =>
                      setLivePdfPageIdx((p) => Math.min(livePdfPages.length - 1, p + 1))
                    }
                    className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-white/5 font-bold flex items-center gap-1 disabled:opacity-35 cursor-pointer"
                  >
                    {isAr ? 'التالي' : 'Next'}
                    {isAr ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  </button>
                </div>

                <button
                  type="button"
                  disabled={busyKey !== null || currentModel.questions.length === 0}
                  onClick={() =>
                    runExport(
                      `pdf_${livePdfKind}`,
                      () => exportToPdf(models, settings, livePdfKind),
                      'PDF'
                    )
                  }
                  className="px-4 py-2 rounded-xl bg-[#0070D1] hover:bg-[#0080EE] text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" />
                  {busyKey === `pdf_${livePdfKind}`
                    ? isAr
                      ? 'بيتحمل...'
                      : 'Exporting...'
                    : isAr
                    ? 'تحميل PDF ده'
                    : 'Download This PDF'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right: Unified Export Dock */}
        <aside className="xl:col-span-5 space-y-5 xl:sticky xl:top-24">
          {/* PDF Export Card */}
          <div className={`p-6 rounded-3xl bg-white dark:bg-[#0D1322] border-2 border-slate-200 dark:border-white/10 space-y-4 ${pdfBlockedByPlan ? 'opacity-65' : ''}`}>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-[#0070D1]/12 text-[#0070D1] flex items-center justify-center shrink-0">
                  <FileText className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                    {tr(lang, 'pdfCardTitle')}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tr(lang, 'pdfCardSub')}
                  </p>
                </div>
              </div>

              {pdfBlockedByPlan ? (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-500 shrink-0">
                  <Lock className="w-3.5 h-3.5" />
                  {isAr ? 'موقوف' : 'Disabled'}
                </span>
              ) : (
                <span className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-white/5 text-[11px] font-mono font-bold text-[#0070D1] dark:text-sky-400 tabular-nums">
                  {livePdfPages.length}p
                  {permissions?.pdfMaxPagesPerFile ? ` / ${permissions.pdfMaxPagesPerFile}p` : ''}
                  {permissions?.pdfMaxExports
                    ? ` · ${usage?.pdfExportsCount ?? 0}/${permissions.pdfMaxExports}`
                    : ''}
                </span>
              )}
            </div>

            {/* 4 Professional PDF Styles Grid */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-500 dark:text-slate-400">
                {tr(lang, 'pdfStyleLabel')}
              </label>
              <div className="grid grid-cols-2 gap-2">
                {PDF_STYLE_OPTIONS.map((st) => {
                  const active = (settings.pdfStyle || 'modern-blue') === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => {
                        soundFx.playSelect();
                        onUpdateSettings({ pdfStyle: st.id });
                      }}
                      className={`p-2.5 rounded-2xl border-2 text-start transition cursor-pointer ${
                        active
                          ? 'border-[#0070D1] bg-[#0070D1]/8 dark:bg-[#0070D1]/15'
                          : 'border-slate-200 dark:border-white/10 hover:border-[#0070D1]/50'
                      }`}
                    >
                      <div
                        className="h-9 rounded-lg p-1.5 mb-1.5 border flex flex-col justify-between"
                        style={{ backgroundColor: st.surface, borderColor: st.border }}
                      >
                        <div className="h-1.5 w-2/3 rounded-sm" style={{ backgroundColor: st.accent }} />
                        {st.id === 'two-column-pro' ? (
                          <div className="grid grid-cols-2 gap-1">
                            <div className="h-2 rounded-sm bg-slate-300" />
                            <div className="h-2 rounded-sm bg-slate-300" />
                          </div>
                        ) : (
                          <div className="h-2 w-full rounded-sm bg-slate-200" />
                        )}
                      </div>
                      <div className="text-xs font-extrabold text-slate-900 dark:text-white leading-tight">
                        {isAr ? st.nameAr : st.name}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-tight">
                        {isAr ? st.descAr : st.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Max Pages Cap Control */}
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-700 dark:text-slate-200">
                  {tr(lang, 'maxPagesLabel')}
                </span>
                <span className="text-[11px] font-bold text-[#0070D1] dark:text-sky-400 tabular-nums">
                  {settings.maxPages
                    ? isAr
                      ? `≤ ${settings.maxPages} ${settings.maxPages === 1 ? 'صفحة' : 'صفحات'}`
                      : `Max ${settings.maxPages}p`
                    : tr(lang, 'unlimitedPages')}
                </span>
              </div>
              <div className="grid grid-cols-7 gap-1">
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
                      className={`py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        active
                          ? 'bg-[#0070D1] text-white shadow-sm'
                          : 'bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:border-[#0070D1]'
                      }`}
                    >
                      {pg === null ? (isAr ? 'تلقائي' : 'Auto') : pg}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={currentModel.questions.length === 0}
                onClick={() => {
                  soundFx.playTap();
                  setWorkspaceTab('live-pdf');
                }}
                className="py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-xs font-bold text-slate-800 dark:text-white flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-40"
              >
                <Eye className="w-3.5 h-3.5 text-[#0070D1]" />
                {tr(lang, 'livePdfTab')}
              </button>
              <button
                type="button"
                disabled={currentModel.questions.length === 0}
                onClick={() => {
                  soundFx.playTap();
                  setPdfModalOpen(true);
                }}
                className="py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-xs font-bold text-slate-800 dark:text-white flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-40"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                {tr(lang, 'openA4Preview')}
              </button>
            </div>

            {answerKeyBlockedByPlan && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-teal-500/10 border border-teal-500/25 text-[11px] font-bold text-teal-700 dark:text-teal-300">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isAr
                    ? 'الباقة الاقتصادية (Eco): تصدير ورقة الامتحان فقط بدون نموذج الإجابة.'
                    : 'Eco Plan: Exam PDF sheet only (Answer Key disabled).'}
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  { kind: 'exam', label: tr(lang, 'examPdfBtn') },
                  { kind: 'answer', label: tr(lang, 'answerPdfBtn') },
                  { kind: 'combined', label: tr(lang, 'combinedPdfBtn') },
                ] as { kind: PdfExportKind; label: string }[]
              ).map((item) => {
                const lockedKind = answerKeyBlockedByPlan && item.kind !== 'exam';
                return (
                  <button
                    key={item.kind}
                    type="button"
                    disabled={
                      pdfBlockedByPlan ||
                      lockedKind ||
                      busyKey !== null ||
                      currentModel.questions.length === 0
                    }
                    onClick={() =>
                      runExport(
                        `pdf_${item.kind}`,
                        () => exportToPdf(models, settings, item.kind),
                        item.label
                      )
                    }
                    className={`py-3 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1 ${
                      lockedKind || pdfBlockedByPlan
                        ? 'bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-400 opacity-45 cursor-not-allowed'
                        : item.kind === 'exam'
                        ? 'bg-[#0070D1] hover:bg-[#0080EE] text-white cursor-pointer disabled:opacity-40'
                        : 'bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:border-[#0070D1] cursor-pointer disabled:opacity-40'
                    }`}
                  >
                    {lockedKind && <Lock className="w-3 h-3 shrink-0" />}
                    <span>
                      {busyKey === `pdf_${item.kind}`
                        ? isAr
                          ? 'بيجهز...'
                          : 'Rendering...'
                        : item.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Word DOCX Export Card */}
          <div className={`p-6 rounded-3xl bg-white dark:bg-[#0D1322] border-2 border-slate-200 dark:border-white/10 space-y-4 ${wordBlockedByPlan ? 'opacity-65' : ''}`}>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-sky-500/12 text-sky-500 flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                    {tr(lang, 'docxCardTitle')}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tr(lang, 'docxCardSub')}
                  </p>
                </div>
              </div>
              {wordBlockedByPlan ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-[11px] font-bold text-amber-600 dark:text-amber-300 shrink-0">
                  <Lock className="w-3 h-3" />
                  {isDemo
                    ? isAr
                      ? 'نسخة مفعّلة'
                      : 'Licensed'
                    : isAr
                    ? 'غير متاح في باقتك'
                    : 'Plan Locked'}
                </span>
              ) : (permissions?.wordMaxPagesPerFile || permissions?.wordMaxExports) ? (
                <span className="text-[11px] font-mono font-bold text-sky-500 tabular-nums shrink-0">
                  {permissions.wordMaxPagesPerFile ? `≤${permissions.wordMaxPagesPerFile}p` : ''}
                  {permissions.wordMaxExports
                    ? ` · ${usage?.wordExportsCount ?? 0}/${permissions.wordMaxExports}`
                    : ''}
                </span>
              ) : null}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  { kind: 'exam', label: tr(lang, 'examDocxBtn') },
                  { kind: 'answer', label: tr(lang, 'answerDocxBtn') },
                  { kind: 'combined', label: tr(lang, 'combinedDocxBtn') },
                ] as { kind: DocxExportKind; label: string }[]
              ).map((item) => (
                <button
                  key={item.kind}
                  type="button"
                  disabled={wordBlockedByPlan || busyKey !== null || currentModel.questions.length === 0}
                  onClick={() =>
                    runExport(
                      `docx_${item.kind}`,
                      () => exportToDocx(models, settings, item.kind),
                      item.label
                    )
                  }
                  className="py-3 px-3 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 hover:border-[#0070D1] text-xs font-bold text-slate-700 dark:text-slate-200 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {busyKey === `docx_${item.kind}`
                    ? isAr
                      ? 'بيجهز...'
                      : 'Building...'
                    : item.label}
                </button>
              ))}
            </div>
          </div>

          {/* PowerPoint PPTX Export Card */}
          <div className={`p-6 rounded-3xl bg-white dark:bg-[#0D1322] border-2 border-slate-200 dark:border-white/10 space-y-4 ${pptxBlockedByPlan ? 'opacity-65' : ''}`}>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-amber-500/12 text-amber-500 flex items-center justify-center shrink-0">
                  <Presentation className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                    {tr(lang, 'pptCardTitle')}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tr(lang, 'pptCardSub')}
                  </p>
                </div>
              </div>
              {pptxBlockedByPlan ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-[11px] font-bold text-amber-600 dark:text-amber-300 shrink-0">
                  <Lock className="w-3 h-3" />
                  {isDemo
                    ? isAr
                      ? 'نسخة مفعّلة'
                      : 'Licensed'
                    : isAr
                    ? 'غير متاح في باقتك'
                    : 'Plan Locked'}
                </span>
              ) : (permissions?.pptxMaxSlidesPerFile || permissions?.pptxMaxExports) ? (
                <span className="text-[11px] font-mono font-bold text-amber-500 tabular-nums shrink-0">
                  {permissions.pptxMaxSlidesPerFile ? `≤${permissions.pptxMaxSlidesPerFile}s` : ''}
                  {permissions.pptxMaxExports
                    ? ` · ${usage?.pptxExportsCount ?? 0}/${permissions.pptxMaxExports}`
                    : ''}
                </span>
              ) : null}
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-500 dark:text-slate-400">
                {tr(lang, 'chooseSlideStyle')}
              </label>
              <div className="grid grid-cols-3 gap-2.5">
                {PPT_STYLE_CARDS.map((t) => {
                  const active = settings.pptTheme === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        soundFx.playSelect();
                        onUpdateSettings({ pptTheme: t.id });
                      }}
                      className={`p-2.5 rounded-2xl border-2 text-start transition cursor-pointer ${
                        active
                          ? 'border-[#0070D1] bg-[#0070D1]/8 dark:bg-[#0070D1]/15'
                          : 'border-slate-200 dark:border-white/10 hover:border-[#0070D1]/50'
                      }`}
                    >
                      <div
                        className="h-12 rounded-lg p-1.5 border border-black/10 flex flex-col justify-between mb-2"
                        style={{ backgroundColor: t.swatchBg }}
                      >
                        <div
                          className="h-2 w-full rounded-sm"
                          style={{ backgroundColor: t.swatchAccent }}
                        />
                        <div className="grid grid-cols-2 gap-1">
                          <div className="h-3 rounded-sm" style={{ backgroundColor: t.swatchCard }} />
                          <div className="h-3 rounded-sm" style={{ backgroundColor: t.swatchCard }} />
                        </div>
                      </div>
                      <div className="text-xs font-extrabold text-slate-900 dark:text-white leading-tight">
                        {t.label}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-tight">
                        {isAr ? t.descAr : t.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <label className="block font-bold text-slate-500 dark:text-slate-400">
                {tr(lang, 'answerSlidesOrder')}
              </label>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-white/5">
                {(
                  [
                    { id: 'interleaved', label: tr(lang, 'afterEachQ') },
                    { id: 'end', label: tr(lang, 'allAtEnd') },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ pptAnswerPlacement: opt.id })}
                    className={`py-2 rounded-lg font-bold transition cursor-pointer ${
                      settings.pptAnswerPlacement === opt.id
                        ? 'bg-[#0070D1] text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-white/5">
                <button
                  type="button"
                  onClick={() => {
                    soundFx.playTap();
                    setPptExportMode('single');
                  }}
                  className={`py-2 px-2 rounded-lg font-bold transition cursor-pointer ${
                    pptExportMode === 'single'
                      ? 'bg-[#0070D1] text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tr(lang, 'pptSingleMode')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundFx.playSelect();
                    ensureDefaultParts(pptSplitSource);
                    setPptExportMode('split');
                  }}
                  className={`py-2 px-2 rounded-lg font-bold transition cursor-pointer ${
                    pptExportMode === 'split'
                      ? 'bg-amber-600 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {isPrep
                    ? isAr
                      ? 'مقسم بفهرس يونتات'
                      : 'Interactive Units Hub'
                    : tr(lang, 'pptSplitMode')}
                </button>
              </div>
            </div>

            {pptExportMode === 'single' ? (
              <>
                <button
                  type="button"
                  disabled={pptxBlockedByPlan || busyKey !== null || currentModel.questions.length === 0}
                  onClick={() =>
                    runExport(
                      'pptx',
                      async () => {
                        if (readyPptx?.downloadUrl) {
                          URL.revokeObjectURL(readyPptx.downloadUrl);
                        }
                        const res = await exportToPptx(models, settings);
                        setReadyPptx(res);
                      },
                      isAr ? 'البوربوينت' : 'PowerPoint Presentation'
                    )
                  }
                  className="w-full py-3.5 px-4 rounded-2xl bg-amber-600 hover:bg-amber-500 text-white text-sm font-extrabold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shadow-lg shadow-amber-600/20"
                >
                  {busyKey === 'pptx'
                    ? isAr
                      ? 'بنعمل الشرائح بالأنميشنز...'
                      : 'Generating Slides...'
                    : tr(lang, 'exportPptxBtn')}
                </button>

                {readyPptx && (
                  <a
                    href={readyPptx.downloadUrl}
                    download={readyPptx.fileName}
                    className="flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-emerald-500/12 border border-emerald-500/35 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition"
                  >
                    <span className="truncate">
                      {isAr
                        ? `جاهز (${readyPptx.slideCount} شريحة)`
                        : `Ready (${readyPptx.slideCount} slides)`}
                    </span>
                    <span dir="ltr" className="shrink-0 underline font-mono">
                      .pptx ↓
                    </span>
                  </a>
                )}
              </>
            ) : (
              <div className="space-y-3 pt-1">
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-700 dark:text-slate-200">
                      {isAr
                        ? `كروت الفهرس (${nonEmptySplitParts.length} ${isPrep ? 'يونت' : 'شابتر'})`
                        : `Hub Cards (${nonEmptySplitParts.length} ${isPrep ? 'units' : 'chapters'})`}
                    </span>
                    <button
                      type="button"
                      disabled={isDemo}
                      onClick={() => {
                        ensureDefaultParts(pptSplitSource);
                        setPptSplitOpen(true);
                      }}
                      className="text-[#0070D1] dark:text-sky-400 font-bold hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <FolderKanban className="w-3.5 h-3.5" />
                      {isPrep
                        ? isAr
                          ? 'تنظيم اليونتات'
                          : 'Configure Units'
                        : tr(lang, 'pptConfigureParts')}
                    </button>
                  </div>

                  <div dir="ltr" className="space-y-1.5 text-left">
                    {pptParts.map((part, idx) => {
                      const cnt = part.questionIds.filter((id) => splitSourceIdSet.has(id)).length;
                      return (
                        <div
                          key={part.id}
                          className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs"
                        >
                          <span className="font-bold text-slate-800 dark:text-white truncate">
                            {idx + 1}. {part.name || 'Untitled'}
                          </span>
                          <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                            {cnt} Qs →
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={pptxBlockedByPlan}
                    onClick={() => {
                      ensureDefaultParts(pptSplitSource);
                      setPptSplitOpen(true);
                    }}
                    className="py-3 px-3 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 hover:border-[#0070D1] text-xs font-bold text-slate-800 dark:text-white flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <FolderKanban className="w-4 h-4 text-[#0070D1]" />
                    {isPrep
                      ? isAr
                        ? 'تنظيم اليونتات'
                        : 'Configure Units'
                      : tr(lang, 'pptConfigureParts')}
                  </button>

                  <button
                    type="button"
                    disabled={pptxBlockedByPlan || busyKey !== null || nonEmptySplitParts.length === 0}
                    onClick={handleExportSplitPptx}
                    className="py-3 px-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shadow-lg shadow-amber-600/20"
                  >
                    <Presentation className="w-4 h-4" />
                    {busyKey === 'pptx_split'
                      ? isAr
                        ? 'بيجهز الفهرس...'
                        : 'Building Hub...'
                      : `${tr(lang, 'pptExportAllParts')} (${nonEmptySplitParts.length})`}
                  </button>
                </div>

                {readyHubPptx && (
                  <a
                    href={readyHubPptx.downloadUrl}
                    download={readyHubPptx.fileName}
                    className="flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-emerald-500/12 border border-emerald-500/35 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition"
                  >
                    <span className="truncate">
                      {isAr
                        ? `جاهز: ملف الفهرس (${readyHubPptx.slideCount} شريحة)`
                        : `Ready: Hub (${readyHubPptx.slideCount} slides)`}
                    </span>
                    <span dir="ltr" className="shrink-0 underline font-mono">
                      .pptx ↓
                    </span>
                  </a>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Back Footer */}
      <div className="pt-6 border-t border-slate-200 dark:border-white/10">
        <button
          type="button"
          onClick={() => {
            soundFx.playTap();
            onBack();
          }}
          className="px-6 py-3 rounded-2xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-base font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2 cursor-pointer"
        >
          <BackIcon className="w-5 h-5" /> {tr(lang, 'backToConfigure')}
        </button>
      </div>

      {/* Manual Picker Modal */}
      {manualOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setManualOpen(false)}
        >
          <div
            className="w-full max-w-3xl max-h-[88vh] rounded-3xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-white/10 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {tr(lang, 'manualPicker')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {manualSelectedIds.size}
                  {activeMaxQuestions !== null ? ` / ${activeMaxQuestions}` : ` / ${pool.length}`}{' '}
                  {tr(lang, 'selected')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManualOpen(false)}
                className="p-2 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 border-b border-slate-100 dark:border-white/5">
              <input
                type="text"
                value={manualSearch}
                onChange={(e) => setManualSearch(e.target.value)}
                placeholder={tr(lang, 'filterQuestions')}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <div dir="ltr" className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-white/5 px-6 text-left">
              {pool
                .filter((q) => {
                  const s = manualSearch.trim().toLowerCase();
                  if (!s) return true;
                  return (
                    q.question.toLowerCase().includes(s) ||
                    q.type.toLowerCase().includes(s) ||
                    (q.meta?.lesson || '').toLowerCase().includes(s)
                  );
                })
                .map((q) => {
                  const checked = manualSelectedIds.has(q.id);
                  return (
                    <label key={q.id} className="py-3 flex items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setManualSelectedIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(q.id)) next.delete(q.id);
                            else next.add(q.id);
                            return next;
                          });
                        }}
                        className="mt-1 accent-[#0070D1]"
                      />
                      <div className="space-y-0.5">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white">
                          <RichText text={q.question} />
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {QUESTION_TYPE_LABELS[q.type]}
                          {q.meta ? ` · ${q.meta.lesson}` : ''}
                        </div>
                      </div>
                    </label>
                  );
                })}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 dark:border-white/10 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setManualOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-white/10 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={applyManualPicker}
                className="px-5 py-2 rounded-xl bg-[#0070D1] hover:bg-[#0080EE] text-white text-xs font-bold cursor-pointer"
              >
                {isAr ? `تطبيق (${manualSelectedIds.size})` : `Apply (${manualSelectedIds.size})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* A4 PDF Preview Modal */}
      <PdfPreviewModal
        lang={lang}
        open={pdfModalOpen}
        onClose={() => setPdfModalOpen(false)}
        models={models}
        settings={settings}
        onUpdateSettings={onUpdateSettings}
        allowPdf={!pdfBlockedByPlan}
        allowAnswerKey={!answerKeyBlockedByPlan}
        onVerifyExport={onVerifyExport}
        onNotify={onNotify}
      />

      {/* PowerPoint Parts Splitter Modal */}
      <PptSplitModal
        lang={lang}
        isPrep={isPrep}
        open={pptSplitOpen}
        onClose={() => setPptSplitOpen(false)}
        sourceMode={pptSplitSource}
        onChangeSourceMode={setPptSplitSource}
        currentQuestions={baseQuestions}
        poolQuestions={pool}
        parts={pptParts}
        onChangeParts={setPptParts}
        onExportParts={handleExportSplitPptx}
        busy={busyKey === 'pptx_split'}
      />
    </section>
  );
};
