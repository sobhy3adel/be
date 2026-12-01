import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  FileOutput,
  Loader2,
  MessageSquareText,
  RotateCcw,
  Send,
  Sparkles,
  Square,
} from 'lucide-react';
import {
  AiChatApiResponse,
  AiChatMessage,
  AiExamDraft,
  DEFAULT_POINTS,
  Difficulty,
  ExamSettings,
  GRADE_CONFIGS,
  GradeId,
  isPrepGrade,
  PdfStyleId,
  PptThemeId,
  QUESTION_TYPE_LABELS,
  QUESTION_TYPE_ORDER,
  Question,
  QuestionBank,
  QuestionType,
  SceneId,
  UiLang,
} from '../types/exam';
import { SubscriberPermissions } from '../types/admin';
import { buildExamModels, createZeroCounts, normalizeQuestionType } from '../utils/examEngine';
import { estimateDocxPageCount, exportToDocx } from '../utils/exportDocx';
import { exportToPdf, generatePaginatedA4Html } from '../utils/exportPdf';
import { estimateSinglePptxSlideCount, exportToPptx } from '../utils/exportPptx';
import { parseRichText } from '../utils/richText';
import { soundFx } from '../utils/soundFx';
import { extractArabicTeacherFromUsername } from '../utils/teacherName';
import { getSubscriberToken } from '../services/supabaseService';
import { CompareAnswerTable } from './CompareAnswerVisual';

interface AiExamChatSceneProps {
  lang: UiLang;
  activeGrade: GradeId;
  username?: string;
  isDemo?: boolean;
  permissions?: SubscriberPermissions;
  onVerifyExport?: (
    format: 'pdf' | 'docx' | 'pptx',
    countValue: number,
    editionMode?: 'exam' | 'revision',
    questionCount?: number,
    exportKind?: 'exam' | 'answer' | 'combined'
  ) => Promise<boolean>;
  bank: QuestionBank;
  customQuestions: Question[];
  baseQuestions: Question[];
  settings: ExamSettings;
  messages: AiChatMessage[];
  onChangeMessages: React.Dispatch<React.SetStateAction<AiChatMessage[]>>;
  draft: AiExamDraft | null;
  onChangeDraft: (draft: AiExamDraft | null) => void;
  onApplyDraft: (draft: AiExamDraft) => void;
  onUpdateSettings: (patch: Partial<ExamSettings>) => void;
  onAddCustomQuestions: (newQs: Question[]) => Promise<void>;
  onDeleteCustomQuestions: (queries: string[]) => Promise<number>;
  onNavigateScene: (scene: SceneId) => void;
  onNotify: (text: string, isError?: boolean) => void;
  onBack: () => void;
}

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

function createWelcomeMessage(
  lang: UiLang,
  bank: QuestionBank,
  activeGrade: GradeId,
  username?: string,
  isDemo?: boolean
): AiChatMessage {
  const isPrep = isPrepGrade(activeGrade);
  const units = Object.keys(bank);
  const firstUnit = units[0] || 'ElMoasser';
  const concepts = Object.keys(bank[firstUnit] || {});
  const c1 = concepts[0] || (isPrep ? 'Unit 1' : 'Chapter 1');
  const c4 = concepts[3] || concepts[1] || c1;
  const teacherInfo = extractArabicTeacherFromUsername(username, isDemo);
  const gradeMeta = GRADE_CONFIGS[activeGrade] || GRADE_CONFIGS.g4;

  if (lang === 'ar') {
    return {
      id: 'welcome',
      role: 'assistant',
      content: `أهلاً بيك ${teacherInfo.greetingPhraseAr}! أنا شغال معاك دلوقتي على بنك أسئلة ${gradeMeta.labelAr} (${gradeMeta.labelEn}) وكمان فاهم كل أجزاء البرنامج.\nتقدر تطلب مني أي امتحان عن ${isPrep ? 'يونت' : 'شابتر'} أو موضوع معين وهطلعلك الأسئلة الحقيقية بدقة 100%، وكمان لو واجهتك أي مشكلة في التصدير أو الإعدادات ابعتلي هنا وهحلهالك فوراً.`,
      quickReplies: [
        `عايز امتحان 10 أسئلة من ${c1} (اختياري وصح وغلط وعلل)`,
        `اعمل لي كويز 8 أسئلة من بنك ${gradeMeta.labelAr}`,
        `عايز امتحان 12 سؤال من ${c4} نموذجين A و B`,
        'إزاي أقلل عدد صفحات الـ PDF وأضيف لوجو أو علامة مائية؟',
      ],
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
  }

  return {
    id: 'welcome',
    role: 'assistant',
    content: `Welcome! I am connected directly to your ${gradeMeta.labelEn} Question Bank and know every feature of the app. Ask me for any exam by ${isPrep ? 'unit' : 'chapter'} or topic, or ask for help solving any issue in the program.`,
    quickReplies: [
      `10-question exam from ${c1} (MCQ, True/False, Give Reason)`,
      `8-question ${gradeMeta.labelEn} quiz from the bank`,
      `12-question exam from ${c4} (2 models A & B)`,
      'How do I limit PDF pages and add a school logo or watermark?',
    ],
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
}

function buildDraftFromVerifiedQuestions(
  result: AiChatApiResponse,
  defaultPoints: Record<QuestionType, number>,
  activeGrade: GradeId
): AiExamDraft | null {
  const verified = Array.isArray(result.verifiedQuestions) ? result.verifiedQuestions : [];
  if (verified.length === 0) return null;

  const selectedUnitsSet = new Set<string>();
  const selectedConceptsMap = new Map<string, Set<string>>();
  const selectedLessonsMap = new Map<string, Map<string, Set<string>>>();

  const counts = createZeroCounts();

  const hydratedQuestions: Question[] = verified.map((q) => {
    const normType = normalizeQuestionType(q.type);
    const unit = q.meta?.unit || q.unit || 'ElMoasser';
    const concept =
      q.meta?.concept || q.concept || (isPrepGrade(activeGrade) ? 'Unit 1' : 'Chapter 1');
    const lesson = q.meta?.lesson || 'Lesson 1';

    selectedUnitsSet.add(unit);
    if (!selectedConceptsMap.has(unit)) selectedConceptsMap.set(unit, new Set());
    selectedConceptsMap.get(unit)!.add(concept);
    if (!selectedLessonsMap.has(unit)) selectedLessonsMap.set(unit, new Map());
    const cMap = selectedLessonsMap.get(unit)!;
    if (!cMap.has(concept)) cMap.set(concept, new Set());
    cMap.get(concept)!.add(lesson);

    counts[normType] = (counts[normType] || 0) + 1;

    return {
      ...q,
      type: normType,
      points: q.points ?? defaultPoints[normType] ?? 1,
    };
  });

  const selectedConceptsObj: Record<string, string[]> = {};
  selectedConceptsMap.forEach((set, u) => {
    selectedConceptsObj[u] = Array.from(set);
  });

  const selectedLessonsObj: Record<string, Record<string, string[]>> = {};
  selectedLessonsMap.forEach((cMap, u) => {
    selectedLessonsObj[u] = {};
    cMap.forEach((lSet, c) => {
      selectedLessonsObj[u][c] = Array.from(lSet);
    });
  });

  const spec = result.examSpec;
  const gradeMeta = GRADE_CONFIGS[activeGrade] || GRADE_CONFIGS.g4;
  return {
    title: spec?.title || gradeMeta.defaultTitle,
    subtitle: spec?.subtitle || 'Selected from Verified Question Bank',
    editionMode: spec?.editionMode === 'revision' ? 'revision' : 'exam',
    modelsCount: Math.max(1, Math.min(4, Math.round(Number(spec?.modelsCount) || 1))),
    duration: spec?.duration || '45 Mins',
    selectedUnits: Array.from(selectedUnitsSet),
    selectedConcepts: selectedConceptsObj,
    selectedLessons: selectedLessonsObj,
    counts,
    questions: hydratedQuestions,
  };
}

function normalizeAiQuestionType(raw: string): QuestionType {
  const lower = String(raw || '').toLowerCase();
  if (lower.includes('صوّب') || lower.includes('صوب')) return 'Correct';
  if (lower.includes('ما المقصود')) return 'What is meant by';
  if (lower.includes('قارن')) return 'Compare';
  if (lower.includes('دليل')) return 'Give an evidence';
  if (lower.includes('تجربة')) return 'Practical experiment';
  if (lower.includes('choose all')) return 'Choose all';
  if (lower.includes('اختيار')) return 'choose';
  if (lower.includes('صح') || lower.includes('غلط')) return '√ or X';
  if (lower.includes('أكمل') || lower.includes('اكمل')) return 'Complete';
  if (lower.includes('علل')) return 'Give Reason';
  if (lower.includes('ماذا يحدث')) return 'What Happens';
  if (lower.includes('مصطلح')) return 'Scientific Term';
  if (lower.includes('عرف')) return 'Define';
  if (
    lower.includes('مسأل') ||
    lower.includes('مسائل') ||
    lower.includes('problem') ||
    lower.includes('احسب')
  ) {
    return 'Problems';
  }
  if (lower.includes('صورة')) return 'Look and answer';
  return normalizeQuestionType(raw);
}

export const AiExamChatScene: React.FC<AiExamChatSceneProps> = ({
  lang,
  activeGrade,
  username,
  isDemo,
  permissions,
  onVerifyExport,
  bank,
  customQuestions,
  baseQuestions,
  settings,
  messages,
  onChangeMessages,
  draft,
  onChangeDraft,
  onApplyDraft,
  onUpdateSettings,
  onAddCustomQuestions,
  onDeleteCustomQuestions,
  onNavigateScene,
  onNotify,
  onBack,
}) => {
  const isAr = lang === 'ar';
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showAnswers, setShowAnswers] = useState(true);
  const [aiProgress, setAiProgress] = useState<{
    startedAt: number;
    elapsedMs: number;
    activeStep: 'bank' | 'analyze' | 'select' | 'verify' | 'execute';
    statusLabel: string;
    totalQuestions?: number;
    lessonsCount?: number;
    pickedSoFar?: number;
    doneSteps: Set<'bank' | 'analyze' | 'select' | 'verify' | 'execute'>;
  } | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const stoppedByUserRef = useRef(false);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const teacherInfo = useMemo(
    () => extractArabicTeacherFromUsername(username, isDemo),
    [username, isDemo]
  );

  useEffect(() => {
    if (messages.length === 0) {
      onChangeMessages([createWelcomeMessage(lang, bank, activeGrade, username, isDemo)]);
    }
  }, [messages.length, lang, bank, activeGrade, username, isDemo, onChangeMessages]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading, errorMsg, aiProgress?.activeStep, aiProgress?.pickedSoFar]);

  useEffect(() => {
    if (!loading) return;
    const id = window.setInterval(() => {
      setAiProgress((prev) =>
        prev ? { ...prev, elapsedMs: Date.now() - prev.startedAt } : prev
      );
    }, 100);
    return () => window.clearInterval(id);
  }, [loading]);

  const curriculumUnitsList = useMemo(() => {
    return Object.keys(bank).map((unit) => ({
      unit,
      concepts: Object.keys(bank[unit] || {}).map((concept) => {
        const lessons = Object.keys(bank[unit][concept] || {});
        const total = lessons.reduce(
          (acc, l) => acc + (bank[unit][concept][l]?.length || 0),
          0
        );
        return { concept, lessons, total };
      }),
    }));
  }, [bank]);

  const handleStopGeneration = () => {
    if (!loading) return;
    soundFx.playTap();
    stoppedByUserRef.current = true;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setLoading(false);
    setAiProgress(null);
    setErrorMsg(
      isAr
        ? 'تم إيقاف الرد بناءً على طلبك. يمكنك تعديل رسالتك أو الضغط على «إعادة الإرسال».'
        : 'Response generation stopped. You can edit your message or click Retry.'
    );
  };

  const submitConversation = async (conversationMessages: AiChatMessage[]) => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    stoppedByUserRef.current = false;

    setErrorMsg(null);
    setLoading(true);
    const startedAt = Date.now();
    setAiProgress({
      startedAt,
      elapsedMs: 0,
      activeStep: 'bank',
      statusLabel: isAr
        ? 'جاري فحص وفهرسة بنك الأسئلة...'
        : 'Indexing grade question bank...',
      doneSteps: new Set(),
    });

    try {
      const apiMessages = conversationMessages
        .filter((m) => m.id !== 'welcome')
        .map((m) => ({ role: m.role, content: m.content }));

      const currentDraftSummary = draft
        ? `Title: ${draft.title}, Mode: ${draft.editionMode}, Models: ${draft.modelsCount}, Total Questions: ${draft.questions.length}, IDs: ${draft.questions.map((q) => q.id).join(', ')}`
        : baseQuestions.length > 0
        ? `Workspace Exam Ready: ${baseQuestions.length} questions loaded`
        : undefined;

      const currentSettingsSummary = [
        `Title="${settings.title}"`,
        `Mode=${settings.editionMode}`,
        `Models=${settings.modelsCount}`,
        `Duration="${settings.duration}"`,
        `ShowDuration=${settings.showDuration}`,
        `ShowMarks=${settings.showPoints}`,
        `ShowDate=${settings.showDate}`,
        `School="${settings.schoolName || ''}"`,
        `Teacher="${settings.teacherName || ''}"`,
        `PdfStyle=${settings.pdfStyle}`,
        `MaxPages=${settings.maxPages ?? 'auto'}`,
        `PptTheme=${settings.pptTheme}`,
        `PptAnswers=${settings.pptAnswerPlacement}`,
        `Watermark="${settings.watermarkText || ''}"`,
      ].join(', ');

      const stripImages = (q: Question) =>
        q.image && q.image.startsWith('data:') ? { ...q, image: undefined } : q;
      const lightCustomQuestions = customQuestions.map(stripImages);

      const buildFallbackBankPayload = () => {
        const lightFallbackBank: QuestionBank = {};
        Object.keys(bank).forEach((u) => {
          lightFallbackBank[u] = {};
          Object.keys(bank[u] || {}).forEach((c) => {
            lightFallbackBank[u][c] = {};
            Object.keys(bank[u][c] || {}).forEach((l) => {
              lightFallbackBank[u][c][l] = (bank[u][c][l] || []).map(stripImages);
            });
          });
        });
        return lightFallbackBank;
      };

      const executeStreamRequest = async (includeFallback: boolean): Promise<AiChatApiResponse & { telemetry?: { elapsedMs?: number; totalQuestionsIndexed?: number; lessonsIndexed?: number } }> => {
        const bodyObj: Record<string, unknown> = {
          messages: apiMessages,
          lang,
          grade: activeGrade,
          username,
          isDemo,
          teacherArabicName: teacherInfo.greetingPhraseAr,
          customQuestions: lightCustomQuestions,
          currentDraftSummary,
          currentSettingsSummary,
          stream: true,
        };
        if (includeFallback) {
          bodyObj.fallbackBank = buildFallbackBankPayload();
        }
        const payloadJson = JSON.stringify(bodyObj);

        const authToken = getSubscriberToken();
        const chatHeaders: Record<string, string> = {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        };

        let resp: Response;
        try {
          resp = await fetch('/api/ai-exam-chat', {
            method: 'POST',
            headers: chatHeaders,
            body: payloadJson,
            signal: controller.signal,
          });
        } catch (fetchErr) {
          if (controller.signal.aborted) throw fetchErr;
          await new Promise((r) => setTimeout(r, 700));
          resp = await fetch('/api/ai-exam-chat', {
            method: 'POST',
            headers: chatHeaders,
            body: payloadJson,
            signal: controller.signal,
          });
        }

        const ctype = resp.headers.get('content-type') || '';
        if (!ctype.includes('text/event-stream') || !resp.body) {
          const json = await resp.json().catch(() => ({}));
          if (!resp.ok) {
            if (json?.code === 'NEED_FALLBACK_BANK' && !includeFallback) {
              return executeStreamRequest(true);
            }
            throw new Error(
              json?.error ||
                (resp.status === 429
                  ? isAr
                    ? 'تم الوصول للحد المؤقت للـ API. اضغط «إعادة الإرسال» بعد لحظات.'
                    : 'API rate limit reached. Click Retry in a moment.'
                  : isAr
                  ? 'حدث خطأ أثناء التواصل مع المساعد. اضغط «إعادة الإرسال».'
                  : 'Request failed. Please click Retry.')
            );
          }
          return json as AiChatApiResponse;
        }

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let finalResult: (AiChatApiResponse & { telemetry?: { elapsedMs?: number; totalQuestionsIndexed?: number; lessonsIndexed?: number } }) | null = null;

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const events = buffer.split('\n\n');
          buffer = events.pop() || '';

          for (const rawEv of events) {
            const line = rawEv
              .split('\n')
              .find((l) => l.startsWith('data:'));
            if (!line) continue;
            const jsonStr = line.slice(5).trim();
            if (!jsonStr) continue;
            let evt: {
              type: string;
              step?: string;
              status?: string;
              code?: string;
              error?: string;
              labelAr?: string;
              labelEn?: string;
              totalQuestions?: number;
              lessonsCount?: number;
              pickedSoFar?: number;
              data?: AiChatApiResponse & { telemetry?: { elapsedMs?: number; totalQuestionsIndexed?: number; lessonsIndexed?: number } };
            };
            try {
              evt = JSON.parse(jsonStr);
            } catch {
              continue;
            }

            if (evt.type === 'error') {
              if (evt.code === 'NEED_FALLBACK_BANK' && !includeFallback) {
                return executeStreamRequest(true);
              }
              throw new Error(evt.error || 'AI error');
            }

            if (evt.type === 'stage') {
              setAiProgress((prev) => {
                const nextDone = new Set(prev?.doneSteps || []);
                let active = prev?.activeStep || 'bank';
                if (evt.step === 'bank') {
                  if (evt.status === 'done') {
                    nextDone.add('bank');
                    active = 'analyze';
                  } else {
                    active = 'bank';
                  }
                } else if (evt.step === 'analyze') {
                  nextDone.add('bank');
                  if (evt.status === 'done') {
                    nextDone.add('analyze');
                    active = 'select';
                  } else {
                    active = 'analyze';
                  }
                } else if (evt.step === 'select' || evt.step === 'actions') {
                  nextDone.add('bank');
                  nextDone.add('analyze');
                  active = 'select';
                } else if (evt.step === 'verify') {
                  nextDone.add('bank');
                  nextDone.add('analyze');
                  nextDone.add('select');
                  active = 'verify';
                }
                return {
                  startedAt,
                  elapsedMs: Date.now() - startedAt,
                  activeStep: active,
                  statusLabel:
                    (isAr ? evt.labelAr : evt.labelEn) ||
                    prev?.statusLabel ||
                    (isAr ? 'جاري التحليل...' : 'Analyzing...'),
                  totalQuestions: evt.totalQuestions ?? prev?.totalQuestions,
                  lessonsCount: evt.lessonsCount ?? prev?.lessonsCount,
                  pickedSoFar: evt.pickedSoFar ?? prev?.pickedSoFar,
                  doneSteps: nextDone,
                };
              });
            }

            if (evt.type === 'result' && evt.data) {
              finalResult = evt.data;
            }
          }
        }

        if (!finalResult) {
          throw new Error(
            isAr
              ? 'انقطع الاتصال قبل اكتمال الرد. اضغط «إعادة الإرسال».'
              : 'Stream ended before receiving full response. Please retry.'
          );
        }
        return finalResult;
      };

      const result = await executeStreamRequest(false);

      setAiProgress((prev) => {
        const nextDone = new Set(prev?.doneSteps || []);
        nextDone.add('bank');
        nextDone.add('analyze');
        nextDone.add('select');
        nextDone.add('verify');
        return {
          startedAt,
          elapsedMs: Date.now() - startedAt,
          activeStep: 'execute',
          statusLabel: isAr
            ? 'تنفيذ الإجراءات وتجهيز مساحة العمل...'
            : 'Applying actions & preparing workspace...',
          totalQuestions: prev?.totalQuestions ?? result.telemetry?.totalQuestionsIndexed,
          lessonsCount: prev?.lessonsCount ?? result.telemetry?.lessonsIndexed,
          pickedSoFar: result.verifiedQuestions?.length || prev?.pickedSoFar,
          doneSteps: nextDone,
        };
      });
      const customImgById = new Map(
        customQuestions.filter((q) => q.image).map((q) => [q.id, q.image])
      );
      if (Array.isArray(result.verifiedQuestions)) {
        result.verifiedQuestions = result.verifiedQuestions.map((q) =>
          !q.image && customImgById.has(q.id) ? { ...q, image: customImgById.get(q.id) } : q
        );
      }

      const actionBadges: string[] = [];
      let effectiveSettings: ExamSettings = {
        ...settings,
        defaultPointsByType: { ...(settings.defaultPointsByType || DEFAULT_POINTS) },
      };

      const actions = result.actions;

      // 1. Add Custom Questions permission
      if (actions?.addCustomQuestions && actions.addCustomQuestions.length > 0) {
        if (permissions && !permissions.allowCustomQuestions) {
          onNotify(
            isAr
              ? 'إضافة أسئلة خاصة غير متاحة في باقتك الحالية.'
              : 'Custom questions feature is disabled in your plan.',
            true
          );
        } else {
        const now = Date.now();
        const created: Question[] = actions.addCustomQuestions
          .filter((cq) => cq && cq.question && cq.answer)
          .map((cq, idx) => {
            const qType = normalizeAiQuestionType(String(cq.type));
            const diff: Difficulty =
              cq.difficulty === 'Hard' || cq.difficulty === 'Medium' ? cq.difficulty : 'Easy';
            const cleanAnswer =
              qType === '√ or X'
                ? /x|false|خطأ|غلط/i.test(String(cq.answer))
                  ? 'X'
                  : '√'
                : String(cq.answer).trim();
            return {
              id: `custom_ai_${now}_${idx}`,
              type: qType,
              difficulty: diff,
              question: String(cq.question).trim(),
              options:
                qType === 'choose' || qType === 'Choose all'
                  ? (cq.options || []).map((o) => String(o).trim()).filter(Boolean)
                  : undefined,
              answers:
                qType === 'Choose all'
                  ? (cq.answers || [cleanAnswer]).map((a) => String(a).trim()).filter(Boolean)
                  : undefined,
              answer: cleanAnswer,
              unit: cq.unit || 'Custom Bank',
              concept: cq.concept || 'Teacher Added',
              source: 'custom',
              createdAt: new Date().toISOString(),
            };
          });
        if (created.length > 0) {
          await onAddCustomQuestions(created);
          actionBadges.push(
            isAr
              ? `تمت إضافة ${created.length} سؤال إلى «أسئلتي»`
              : `Added ${created.length} question(s) to My Qs`
          );
          onNotify(
            isAr
              ? `تمت إضافة ${created.length} سؤال إلى بنك أسئلتك المخصص.`
              : `Added ${created.length} custom question(s).`
          );
        }
        }
      }

      // 2. Delete Custom Questions permission
      if (actions?.deleteCustomQuestionQueries && actions.deleteCustomQuestionQueries.length > 0) {
        const removed = await onDeleteCustomQuestions(actions.deleteCustomQuestionQueries);
        if (removed > 0) {
          actionBadges.push(
            isAr ? `تم حذف ${removed} سؤال من «أسئلتي»` : `Removed ${removed} custom question(s)`
          );
          onNotify(isAr ? `تم حذف ${removed} سؤال.` : `Removed ${removed} question(s).`);
        }
      }

      // 3. Update Settings permission
      if (actions?.settingsPatch) {
        const sp = actions.settingsPatch;
        const patch: Partial<ExamSettings> = {};
        if (typeof sp.title === 'string' && sp.title.trim()) patch.title = sp.title.trim();
        if (typeof sp.subtitle === 'string' && sp.subtitle.trim()) patch.subtitle = sp.subtitle.trim();
        if (typeof sp.schoolName === 'string') patch.schoolName = sp.schoolName.trim();
        if (typeof sp.teacherName === 'string') patch.teacherName = sp.teacherName.trim();
        if (typeof sp.gradeLabel === 'string' && sp.gradeLabel.trim())
          patch.gradeLabel = sp.gradeLabel.trim();
        if (typeof sp.duration === 'string' && sp.duration.trim()) patch.duration = sp.duration.trim();
        if (typeof sp.dateLabel === 'string' && sp.dateLabel.trim())
          patch.dateLabel = sp.dateLabel.trim();
        if (sp.editionMode === 'exam' || sp.editionMode === 'revision')
          patch.editionMode = sp.editionMode;
        if (typeof sp.modelsCount === 'number' && sp.modelsCount >= 1 && sp.modelsCount <= 4) {
          const cap = permissions?.maxModels ?? 4;
          patch.modelsCount = Math.min(cap, Math.round(sp.modelsCount));
        }
        if (typeof sp.showStudentHeader === 'boolean')
          patch.showStudentHeader = sp.showStudentHeader;
        if (typeof sp.showAnswersInPreview === 'boolean')
          patch.showAnswersInPreview = sp.showAnswersInPreview;
        if (typeof sp.showPoints === 'boolean') patch.showPoints = sp.showPoints;
        if (typeof sp.showDuration === 'boolean') patch.showDuration = sp.showDuration;
        if (typeof sp.showDate === 'boolean') patch.showDate = sp.showDate;
        if (typeof sp.watermarkText === 'string') patch.watermarkText = sp.watermarkText;
        if (typeof sp.accentColor === 'string' && /^#[0-9a-f]{6}$/i.test(sp.accentColor.trim()))
          patch.accentColor = sp.accentColor.trim();
        if (typeof sp.fontSize === 'number' && sp.fontSize >= 9 && sp.fontSize <= 18)
          patch.fontSize = sp.fontSize;
        if (
          sp.pdfStyle &&
          ['modern-blue', 'classic-academic', 'editorial-minimal', 'two-column-pro'].includes(
            sp.pdfStyle
          )
        ) {
          patch.pdfStyle = sp.pdfStyle as PdfStyleId;
        }
        if (sp.maxPages !== undefined) {
          patch.maxPages =
            sp.maxPages === 0 || sp.maxPages === null
              ? null
              : Math.max(1, Math.min(4, Math.round(Number(sp.maxPages))));
        }
        if (
          sp.pptTheme &&
          ['midnight-dark', 'academic-classic', 'emerald-science'].includes(sp.pptTheme)
        ) {
          patch.pptTheme = sp.pptTheme as PptThemeId;
        }
        if (sp.pptAnswerPlacement === 'interleaved' || sp.pptAnswerPlacement === 'end') {
          patch.pptAnswerPlacement = sp.pptAnswerPlacement;
        }
        if (Array.isArray(sp.pointsOverrides) && sp.pointsOverrides.length > 0) {
          const nextPts = { ...effectiveSettings.defaultPointsByType };
          sp.pointsOverrides.forEach((po) => {
            const qt = normalizeAiQuestionType(String(po.type));
            if (Number.isFinite(po.points) && po.points >= 0) {
              nextPts[qt] = Number(po.points);
            }
          });
          patch.defaultPointsByType = nextPts;
        }
        if (Object.keys(patch).length > 0) {
          effectiveSettings = { ...effectiveSettings, ...patch };
          onUpdateSettings(patch);
          actionBadges.push(isAr ? 'تم تحديث إعدادات الامتحان' : 'Updated exam settings');
        }
      }

      // 4. Build/Update Exam Draft if verified questions returned
      let workingDraft = draft;
      if (result.readyToBuild) {
        const nextDraft = buildDraftFromVerifiedQuestions(
          result,
          effectiveSettings.defaultPointsByType || DEFAULT_POINTS,
          activeGrade
        );
        if (nextDraft) {
          const targetEdition =
            actions?.settingsPatch?.editionMode || nextDraft.editionMode;
          const cap =
            targetEdition === 'revision'
              ? permissions?.revisionMaxQuestions ?? null
              : permissions?.examMaxQuestions ?? null;
          let cappedQuestions = nextDraft.questions;
          const cappedCounts = { ...nextDraft.counts };
          if (cap !== null && cappedQuestions.length > cap) {
            cappedQuestions = cappedQuestions.slice(0, cap);
            Object.keys(cappedCounts).forEach((k) => {
              cappedCounts[k as QuestionType] = 0;
            });
            cappedQuestions.forEach((q) => {
              cappedCounts[q.type] = (cappedCounts[q.type] || 0) + 1;
            });
            onNotify(
              isAr
                ? `تم ضبط عدد الأسئلة إلى الحد الأقصى المسموح في باقتك (${cap} سؤال).`
                : `Exam trimmed to your plan limit (${cap} questions max).`,
              true
            );
          }
          workingDraft = {
            ...nextDraft,
            title: actions?.settingsPatch?.title?.trim() || nextDraft.title,
            subtitle: actions?.settingsPatch?.subtitle?.trim() || nextDraft.subtitle,
            editionMode: targetEdition,
            modelsCount: Math.min(
              permissions?.maxModels ?? 4,
              actions?.settingsPatch?.modelsCount || nextDraft.modelsCount
            ),
            duration: actions?.settingsPatch?.duration?.trim() || nextDraft.duration,
            questions: cappedQuestions,
            counts: cappedCounts,
          };
          onChangeDraft(workingDraft);
          soundFx.playSuccess();
          actionBadges.push(
            isAr
              ? `تم تجهيز ${workingDraft.questions.length} سؤال`
              : `Prepared ${workingDraft.questions.length} questions`
          );
        }
      } else if (workingDraft && actions?.settingsPatch) {
        const sp = actions.settingsPatch;
        const syncedDraft: AiExamDraft = {
          ...workingDraft,
          title: sp.title?.trim() || workingDraft.title,
          subtitle: sp.subtitle?.trim() || workingDraft.subtitle,
          editionMode: sp.editionMode || workingDraft.editionMode,
          modelsCount:
            typeof sp.modelsCount === 'number'
              ? Math.max(1, Math.min(4, Math.round(sp.modelsCount)))
              : workingDraft.modelsCount,
          duration: sp.duration?.trim() || workingDraft.duration,
          questions: workingDraft.questions.map((q) => ({
            ...q,
            points: effectiveSettings.defaultPointsByType[q.type] ?? q.points ?? 1,
          })),
        };
        workingDraft = syncedDraft;
        onChangeDraft(syncedDraft);
      }

      // 5. Direct Export permission (PDF / Word / PPTX / Interactive HTML Presentation)
      if (actions?.exportFile) {
        const qsForExport = workingDraft?.questions?.length
          ? workingDraft.questions
          : baseQuestions;
        if (qsForExport.length > 0) {
          const exportSettings: ExamSettings = {
            ...effectiveSettings,
            title: workingDraft?.title || effectiveSettings.title,
            subtitle: workingDraft?.subtitle || effectiveSettings.subtitle,
            editionMode: workingDraft?.editionMode || effectiveSettings.editionMode,
            modelsCount: Math.min(
              permissions?.maxModels ?? 4,
              workingDraft?.modelsCount || effectiveSettings.modelsCount
            ),
            duration: workingDraft?.duration || effectiveSettings.duration,
          };
          const exportModels = buildExamModels(qsForExport, exportSettings.modelsCount);
          const fmt = actions.exportFile.format;
          const rawKind = actions.exportFile.kind || 'both';
          const answerKeyBlocked = !isDemo && Boolean(permissions && permissions.allowAnswerKey === false);
          let mappedKind: 'exam' | 'answer' | 'combined' =
            rawKind === 'both' ? 'combined' : rawKind;

          let allowed = true;
          if (answerKeyBlocked && fmt === 'pdf') {
            if (mappedKind === 'answer') {
              allowed = false;
              onNotify(
                isAr
                  ? 'نموذج الإجابة غير متاح في الباقة الاقتصادية (Eco).'
                  : 'Answer Key export is disabled on the Eco plan.',
                true
              );
            } else if (mappedKind === 'combined') {
              mappedKind = 'exam';
            }
          }

          if (allowed && onVerifyExport) {
            if (fmt === 'pdf') {
              const pages = await generatePaginatedA4Html(exportModels, exportSettings, mappedKind);
              allowed = await onVerifyExport(
                'pdf',
                Math.max(1, pages.length),
                exportSettings.editionMode,
                qsForExport.length,
                mappedKind
              );
            } else if (fmt === 'docx') {
              const estPages = estimateDocxPageCount(exportModels, exportSettings, mappedKind);
              allowed = await onVerifyExport(
                'docx',
                estPages,
                exportSettings.editionMode,
                qsForExport.length,
                'exam'
              );
            } else if (fmt === 'pptx' || fmt === 'html_presentation') {
              const estSlides = estimateSinglePptxSlideCount(
                exportModels,
                exportSettings.pptAnswerPlacement
              );
              allowed = await onVerifyExport(
                'pptx',
                estSlides,
                exportSettings.editionMode,
                qsForExport.length,
                'exam'
              );
            }
          }

          if (!allowed) {
            actionBadges.push(
              isAr ? 'تم إيقاف التصدير (الحد المسموح)' : 'Export blocked by plan limit'
            );
          } else {
            if (fmt === 'pdf') {
              await exportToPdf(exportModels, exportSettings, mappedKind);
              actionBadges.push(isAr ? 'تم تحميل ملف PDF' : 'Exported PDF file');
              onNotify(isAr ? 'تم إنشاء وتحميل ملف PDF بنجاح!' : 'PDF exported successfully!');
            } else if (fmt === 'docx') {
              await exportToDocx(exportModels, exportSettings, mappedKind);
              actionBadges.push(isAr ? 'تم تحميل ملف Word' : 'Exported Word file');
              onNotify(isAr ? 'تم إنشاء وتحميل ملف Word بنجاح!' : 'Word file exported successfully!');
            } else if (fmt === 'pptx' || fmt === 'html_presentation') {
              await exportToPptx(exportModels, exportSettings, {
                partLabel: fmt === 'html_presentation' ? 'Interactive' : undefined,
              });
              const lbl = fmt === 'html_presentation' ? 'Interactive Presentation' : 'PowerPoint';
              actionBadges.push(isAr ? `تم تحميل ${lbl}` : `Exported ${lbl}`);
              onNotify(
                isAr ? `تم إنشاء وتحميل ملف ${lbl} بنجاح!` : `${lbl} exported successfully!`
              );
            }
            soundFx.playSuccess();
          }
        }
      }

      const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
      const indexedQs = result.telemetry?.totalQuestionsIndexed;
      const indexedLessons = result.telemetry?.lessonsIndexed;
      const executionSteps: string[] = [];
      if (indexedQs) {
        executionSteps.push(
          isAr
            ? `فحص ${indexedQs} سؤال (${indexedLessons || ''} درس)`
            : `Scanned ${indexedQs} Qs (${indexedLessons || ''} lessons)`
        );
      }
      if (result.verifiedQuestions && result.verifiedQuestions.length > 0) {
        executionSteps.push(
          isAr
            ? `اختيار والتحقق من ${result.verifiedQuestions.length} سؤال`
            : `Verified ${result.verifiedQuestions.length} bank questions`
        );
      }
      executionSteps.push(isAr ? `اكتمل في ${elapsedSec} ث` : `Done in ${elapsedSec}s`);

      const assistantMsg: AiChatMessage = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content: result.reply,
        quickReplies: Array.isArray(result.quickReplies) ? result.quickReplies.slice(0, 4) : [],
        actionBadges: actionBadges.length > 0 ? actionBadges : undefined,
        executionSteps,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      onChangeMessages((prev) => [...prev, assistantMsg]);

      // 6. Navigate Scene permission (after appending reply so chat stays updated)
      if (actions?.navigateTo) {
        if (actions.navigateTo === 'preview' && workingDraft) {
          onApplyDraft(workingDraft);
        } else if (actions.navigateTo !== 'ai-chat') {
          onNavigateScene(actions.navigateTo);
        }
      }
    } catch (err: unknown) {
      const isAborted =
        stoppedByUserRef.current ||
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error && err.name === 'AbortError');
      if (isAborted) {
        setErrorMsg(
          isAr
            ? 'تم إيقاف الرد بناءً على طلبك. يمكنك تعديل رسالتك أو الضغط على «إعادة الإرسال».'
            : 'Response generation stopped. You can edit your message or click Retry.'
        );
      } else {
        const rawMsg = err instanceof Error ? err.message : '';
        const isNetErr = /failed to fetch|networkerror|load failed/i.test(rawMsg);
        const msg = isNetErr
          ? isAr
            ? 'تعذر الوصول إلى خادم الذكاء الاصطناعي حالياً. تأكد من اتصالك بالإنترنت واضغط «إعادة الإرسال».'
            : 'Could not reach the AI server right now. Check your connection and click Retry.'
          : rawMsg || (isAr ? 'تعذر الاتصال بالمساعد الذكي.' : 'Could not reach AI Assistant.');
        setErrorMsg(msg);
      }
    } finally {
      abortControllerRef.current = null;
      setLoading(false);
      setAiProgress(null);
    }
  };

  const sendMessage = async (textOverride?: string) => {
    const trimmed = (textOverride ?? input).trim();
    if (!trimmed || loading) return;

    soundFx.playTap();
    if (!textOverride) setInput('');

    const userMsg: AiChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const nextMessages = [...messages, userMsg];
    onChangeMessages(nextMessages);
    await submitConversation(nextMessages);
  };

  const retryLastMessage = async () => {
    if (loading || messages.length === 0) return;
    soundFx.playTap();
    await submitConversation(messages);
  };

  const handleResetChat = () => {
    soundFx.playTap();
    setErrorMsg(null);
    onChangeDraft(null);
    onChangeMessages([createWelcomeMessage(lang, bank, activeGrade, username, isDemo)]);
  };

  const totalDraftPoints = useMemo(() => {
    if (!draft) return 0;
    return draft.questions.reduce((acc, q) => acc + (q.points ?? 1), 0);
  }, [draft]);

  return (
    <section className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-white/10">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#0070D1]/12 dark:bg-[#0070D1]/20 border border-[#0070D1]/30 flex items-center justify-center text-[#0070D1] dark:text-sky-400 shrink-0">
            <MessageSquareText className="w-6 h-6" />
          </div>
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
              {isAr ? 'المساعد الذكي لإعداد الامتحانات' : 'AI Exam Assistant'}
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              {isAr
                ? 'يحلل بنك الأسئلة الكامل ويختار الأسئلة الحقيقية المطابقة لطلبك بدقة.'
                : 'Analyzes your full question bank and selects verified matching questions.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleResetChat}
          className="px-4 py-2 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#0070D1] transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          {isAr ? 'محادثة جديدة' : 'New Chat'}
        </button>
      </div>

      {/* Main Split Workspace: Chat Left + Live Exam Result Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Chat Column */}
        <div className="lg:col-span-7 flex flex-col rounded-2xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-white/10 overflow-hidden h-[660px]">
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-5 space-y-5">
            {messages.map((msg, idx) => {
              const isUser = msg.role === 'user';
              const isLatestAssistant = !isUser && idx === messages.length - 1;
              const isLatestUser =
                isUser &&
                !messages.slice(idx + 1).some((later) => later.role === 'user');
              return (
                <div key={msg.id} className="space-y-3">
                  <div className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} gap-1.5`}>
                    <div
                      className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        isUser
                          ? 'bg-[#0070D1] text-white'
                          : 'bg-slate-100 dark:bg-white/[0.06] text-slate-800 dark:text-slate-100 border border-slate-200/80 dark:border-white/10'
                      }`}
                    >
                      <div className="whitespace-pre-wrap">{msg.content}</div>
                      {!isUser && msg.executionSteps && msg.executionSteps.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {msg.executionSteps.map((stepTxt, sIdx) => (
                            <span
                              key={sIdx}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/80 dark:bg-white/5 border border-slate-200/80 dark:border-white/10 text-[10px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums"
                            >
                              <Cpu className="w-2.5 h-2.5 text-[#0070D1] dark:text-sky-400" />
                              <span>{stepTxt}</span>
                            </span>
                          ))}
                        </div>
                      )}
                      {!isUser && msg.actionBadges && msg.actionBadges.length > 0 && (
                        <div className="mt-2.5 pt-2 border-t border-slate-200/70 dark:border-white/10 space-y-1">
                          {msg.actionBadges.map((b, bIdx) => (
                            <div
                              key={bIdx}
                              className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>{b}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      <div
                        className={`mt-1.5 text-[11px] tabular-nums ${
                          isUser ? 'text-sky-100/80' : 'text-slate-400'
                        }`}
                      >
                        {msg.timestamp}
                      </div>
                    </div>
                    {isLatestUser && (
                      <button
                        type="button"
                        onClick={retryLastMessage}
                        disabled={loading}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/5 hover:bg-[#0070D1]/10 hover:text-[#0070D1] dark:hover:text-sky-400 text-[11px] font-bold text-slate-500 dark:text-slate-400 transition cursor-pointer disabled:opacity-40"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{isAr ? 'إعادة الإرسال' : 'Resend'}</span>
                      </button>
                    )}
                  </div>

                  {isLatestAssistant &&
                    !loading &&
                    msg.quickReplies &&
                    msg.quickReplies.length > 0 && (
                      <div className="flex flex-wrap gap-2 ps-1">
                        {msg.quickReplies.map((qr, qIdx) => (
                          <button
                            key={qIdx}
                            type="button"
                            onClick={() => sendMessage(qr)}
                            className="px-3.5 py-2 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/15 hover:border-[#0070D1] hover:text-[#0070D1] dark:hover:text-sky-400 text-xs font-semibold text-slate-700 dark:text-slate-200 transition text-start cursor-pointer"
                          >
                            {qr}
                          </button>
                        ))}
                      </div>
                    )}
                </div>
              );
            })}

            {loading && aiProgress && (
              <div className="flex justify-start">
                <div className="w-full max-w-[92%] rounded-2xl p-4 bg-gradient-to-br from-sky-50/90 to-slate-50 dark:from-[#0070D1]/12 dark:to-white/[0.04] border border-[#0070D1]/30 space-y-3 shadow-sm">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#0070D1] dark:text-sky-300">
                      <Sparkles className="w-4 h-4 animate-pulse shrink-0" />
                      <span>{aiProgress.statusLabel}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-white/90 dark:bg-[#060913]/80 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 tabular-nums">
                        {(aiProgress.elapsedMs / 1000).toFixed(1)}s
                      </span>
                      <button
                        type="button"
                        onClick={handleStopGeneration}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold transition cursor-pointer"
                      >
                        <Square className="w-2.5 h-2.5 fill-current" />
                        <span>{isAr ? 'إيقاف' : 'Stop'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {(
                      [
                        {
                          id: 'bank',
                          ar: aiProgress.totalQuestions
                            ? `فحص البنك (${aiProgress.totalQuestions} سؤال)`
                            : 'فحص وفهرسة بنك الأسئلة',
                          en: aiProgress.totalQuestions
                            ? `Bank indexed (${aiProgress.totalQuestions} Qs)`
                            : 'Indexing question bank',
                        },
                        {
                          id: 'analyze',
                          ar: 'تحليل طلب المعلم والموضوع',
                          en: 'Analyzing prompt & topics',
                        },
                        {
                          id: 'select',
                          ar: aiProgress.pickedSoFar
                            ? `انتقاء الأسئلة (${aiProgress.pickedSoFar}...)`
                            : 'انتقاء الأسئلة والإجراءات',
                          en: aiProgress.pickedSoFar
                            ? `Picking questions (${aiProgress.pickedSoFar}...)`
                            : 'Selecting questions & actions',
                        },
                        {
                          id: 'verify',
                          ar: 'التحقق من الأكواد وتنفيذ الأمر',
                          en: 'Verifying IDs & executing',
                        },
                      ] as const
                    ).map((st) => {
                      const isDone = aiProgress.doneSteps.has(st.id);
                      const isActive =
                        !isDone &&
                        (aiProgress.activeStep === st.id ||
                          (st.id === 'verify' && aiProgress.activeStep === 'execute'));
                      return (
                        <div
                          key={st.id}
                          className={`flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold border transition-colors ${
                            isDone
                              ? 'border-emerald-500/30 bg-emerald-500/8 text-emerald-700 dark:text-emerald-300'
                              : isActive
                              ? 'border-[#0070D1]/40 bg-white dark:bg-[#0D1322] text-slate-800 dark:text-white shadow-2xs'
                              : 'border-transparent bg-white/40 dark:bg-white/[0.02] text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          {isDone ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          ) : isActive ? (
                            <Loader2 className="w-3.5 h-3.5 text-[#0070D1] dark:text-sky-400 animate-spin shrink-0" />
                          ) : (
                            <span className="w-2 h-2 rounded-full bg-slate-300 dark:bg-slate-600 ms-0.5 shrink-0" />
                          )}
                          <span className="truncate">{isAr ? st.ar : st.en}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="mx-4 my-2 p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs font-medium text-red-600 dark:text-red-400 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={retryLastMessage}
                disabled={loading}
                className="px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 transition self-start sm:self-auto"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isAr ? 'إعادة الإرسال' : 'Retry'}</span>
              </button>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="p-4 border-t border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] flex items-end gap-3"
          >
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              placeholder={
                isAr
                  ? `اكتب عايز امتحان عن ${isPrepGrade(activeGrade) ? 'يونت' : 'شابتر'} ايه أو موضوع ايه وعدد ونوع الأسئلة...`
                  : `Ask for an exam on any ${isPrepGrade(activeGrade) ? 'unit' : 'chapter'} or science topic...`
              }
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#060913] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0070D1] resize-none"
            />
            {loading ? (
              <button
                type="button"
                onClick={handleStopGeneration}
                className="px-4 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition shadow-sm"
              >
                <Square className="w-4 h-4 fill-current" />
                <span>{isAr ? 'إيقاف' : 'Stop'}</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="px-4 py-3 rounded-xl bg-[#0070D1] hover:bg-[#0080EE] text-white text-sm font-bold flex items-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-40 cursor-pointer transition"
              >
                <Send className="w-4 h-4" />
                <span>{isAr ? 'إرسال' : 'Send'}</span>
              </button>
            )}
          </form>
        </div>

        {/* Live Final Results Panel */}
        <div className="lg:col-span-5 flex flex-col rounded-2xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-white/10 overflow-hidden h-[660px]">
          {!draft ? (
            <div className="p-6 flex-1 overflow-y-auto space-y-5">
              <div className="flex items-center gap-3">
                <BookOpen className="w-5 h-5 text-[#0070D1] dark:text-sky-400 shrink-0" />
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {isAr ? 'محتوى بنك الأسئلة المحمّل' : 'Loaded Question Bank'}
                </h2>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {isAr
                  ? `اضغط على أي ${isPrepGrade(activeGrade) ? 'يونت' : 'شابتر'} عشان تطلب منه امتحان، أو اكتب موضوع علمي محدد في الشات (مثل الضوء، الصوت، الطاقة، التربة، التقييم الأسبوعي).`
                  : `Click any ${isPrepGrade(activeGrade) ? 'unit' : 'chapter'} below or describe a specific science topic in the chat.`}
              </p>

              <div className="space-y-4">
                {curriculumUnitsList.map((u) => (
                  <div
                    key={u.unit}
                    dir="ltr"
                    className="p-4 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/10 space-y-2.5 text-left"
                  >
                    <div className="font-display text-sm font-bold text-slate-900 dark:text-white">
                      {u.unit}
                    </div>
                    <div className="space-y-1.5">
                      {u.concepts.map((c) => (
                        <button
                          key={c.concept}
                          type="button"
                          onClick={() =>
                            sendMessage(
                              isAr
                                ? `عايز امتحان على ${u.unit} - ${c.concept}`
                                : `I want an exam on ${u.unit} - ${c.concept}`
                            )
                          }
                          className="w-full text-left px-3 py-2 rounded-lg bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-white/10 hover:border-[#0070D1] text-xs font-semibold text-slate-700 dark:text-slate-200 transition cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span>{c.concept}</span>
                            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                              {c.total} Qs
                            </span>
                          </div>
                          <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                            {c.lessons.join(' · ')}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <>
              {/* Final Exam Summary Header */}
              <div className="p-5 border-b border-slate-200 dark:border-white/10 space-y-3 bg-slate-50/70 dark:bg-white/[0.02]">
                <div className="flex items-start justify-between gap-3">
                  <div dir="ltr" className="min-w-0 text-left">
                    <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        {isAr ? 'تم اختيار الأسئلة من البنك بنجاح' : 'Verified Bank Questions Ready'}
                      </span>
                    </div>
                    <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white mt-1 truncate">
                      {draft.title}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {draft.subtitle}
                    </p>
                  </div>

                  {!(!isDemo && permissions?.allowAnswerKey === false) && (
                    <button
                      type="button"
                      onClick={() => {
                        soundFx.playTap();
                        setShowAnswers((s) => !s);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {showAnswers ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                      {showAnswers
                        ? isAr
                          ? 'إخفاء الإجابات'
                          : 'Hide Answers'
                        : isAr
                        ? 'إظهار الإجابات'
                        : 'Show Answers'}
                    </button>
                  )}
                </div>

                {/* Clean Unboxed Metadata */}
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                  <span>
                    {draft.editionMode === 'revision'
                      ? isAr
                        ? 'ورقة مراجعة'
                        : 'Revision Sheet'
                      : isAr
                      ? 'امتحان رسمي'
                      : 'Exam Paper'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {draft.questions.length} {isAr ? 'سؤال' : 'Questions'}
                  </span>
                  {draft.editionMode === 'exam' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {totalDraftPoints} {isAr ? 'درجة' : 'Marks'}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>
                    {draft.modelsCount} {isAr ? 'نموذج' : draft.modelsCount === 1 ? 'Model' : 'Models'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{draft.duration}</span>
                </div>
              </div>

              {/* Scrollable Final Questions Preview */}
              <div dir="ltr" className="flex-1 overflow-y-auto p-5 space-y-4 text-left">
                {draft.questions.map((q, idx) => (
                  <div
                    key={q.id}
                    className="pb-4 border-b border-slate-100 dark:border-white/5 last:border-b-0 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <span>
                        Q{idx + 1} · {QUESTION_TYPE_LABELS[q.type]}
                        {q.meta?.concept ? ` · ${q.meta.concept} (${q.meta.lesson})` : ''}
                      </span>
                      {draft.editionMode === 'exam' && (
                        <span className="tabular-nums shrink-0">{q.points ?? 1} pt</span>
                      )}
                    </div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white leading-snug">
                      <RichText text={q.question} />
                    </p>
                    {q.image && (
                      <img
                        src={q.image}
                        alt="Question diagram"
                        className="max-h-28 rounded-lg border border-slate-200 bg-white p-1 mt-1"
                      />
                    )}
                    {q.options && q.options.length > 0 && (
                      <div className="grid grid-cols-2 gap-1.5 pt-1">
                        {q.options.map((opt, oIdx) => (
                          <div
                            key={oIdx}
                            className="text-xs text-slate-600 dark:text-slate-300 px-2.5 py-1 rounded-md bg-slate-50 dark:bg-white/[0.04]"
                          >
                            {String.fromCharCode(65 + oIdx)}) {opt}
                          </div>
                        ))}
                      </div>
                    )}
                    {showAnswers && !(!isDemo && permissions?.allowAnswerKey === false) && (
                      q.type === 'Compare' ? (
                        <div className="pt-1">
                          <CompareAnswerTable answer={q.answer} question={q.question} compact />
                        </div>
                      ) : (
                        <div className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold pt-1 whitespace-pre-line">
                          Answer: {q.answer}
                        </div>
                      )
                    )}
                  </div>
                ))}
              </div>

              {/* Action Footer */}
              <div className="p-4 border-t border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] space-y-2.5">
                <button
                  type="button"
                  onClick={() => {
                    soundFx.playSuccess();
                    onApplyDraft(draft);
                  }}
                  className="w-full py-3 px-4 rounded-xl bg-[#0070D1] hover:bg-[#0080EE] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-[0_6px_20px_rgba(0,112,209,0.3)] cursor-pointer transition"
                >
                  <FileOutput className="w-4 h-4" />
                  <span>
                    {isAr
                      ? 'اعتماد وفتح في التصدير (PDF · Word · PPTX)'
                      : 'Open Final Exam in Export Studio'}
                  </span>
                </button>
                <div className="flex flex-wrap gap-1.5">
                  {(isAr
                    ? ['خليهم نموذجين A و B', 'زود سؤالين علل من البنك', 'حولها لمراجعة بدون درجات']
                    : ['Make it 2 models (A & B)', 'Add 2 Give Reason from bank', 'Switch to Revision mode']
                  ).map((refine) => (
                    <button
                      key={refine}
                      type="button"
                      disabled={loading}
                      onClick={() => sendMessage(refine)}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 hover:border-[#0070D1] text-[11px] font-medium text-slate-600 dark:text-slate-300 cursor-pointer transition disabled:opacity-40"
                    >
                      {refine}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Bottom Back Button */}
      <div className="pt-4 border-t border-slate-200 dark:border-white/10 flex items-center justify-between">
        <button
          type="button"
          onClick={() => {
            soundFx.playTap();
            onBack();
          }}
          className="px-5 py-2.5 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-sm font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2 cursor-pointer"
        >
          {isAr ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
          {isAr ? 'الاختيار اليدوي من المصادر' : 'Manual Source Selection'}
        </button>
      </div>
    </section>
  );
};
