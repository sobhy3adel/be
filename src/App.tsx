import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AiExamChatScene } from './components/AiExamChatScene';
import { AppIntro } from './components/AppIntro';
import { CountConfigScene } from './components/CountConfigScene';
import { CustomQuestionsScene } from './components/CustomQuestionsScene';
import { GradeSelectScene } from './components/GradeSelectScene';
import { HistoryScene } from './components/HistoryScene';
import { LoginScreen } from './components/LoginScreen';
import { PreviewExportScene } from './components/PreviewExportScene';
import { SelectionScenes } from './components/SelectionScenes';
import { TopNav } from './components/TopNav';
import { EMBEDDED_FALLBACK_BANK } from './data/fallbackBank';
import {
  clearRemoteHistory,
  getOrCreateDeviceId,
  loadCustomQuestions,
  loadExamHistory,
  loadRemoteQuestionBank,
  logUserActivity,
  saveCustomQuestions,
  saveHistoryEntry,
  setSubscriberSessionAuth,
} from './services/supabaseService';
import {
  DEFAULT_SUBSCRIBER_PERMISSIONS,
  SubscriberPermissions,
  SubscriberUsage,
} from './types/admin';
import {
  ALL_GRADES,
  AiChatMessage,
  AiExamDraft,
  DEFAULT_POINTS,
  ExamSettings,
  GRADE_CONFIGS,
  GradeId,
  HistoryEntry,
  Question,
  QuestionBank,
  QuestionType,
  SceneId,
  UiLang,
  UserSession,
} from './types/exam';
import {
  buildExamModels,
  collectFilteredQuestions,
  computeAvailableByType,
  computePresetCounts,
  createZeroCounts,
  generateExamQuestions,
  restrictBankToFirstLesson,
} from './utils/examEngine';
import { soundFx } from './utils/soundFx';

const INITIAL_COUNTS: Record<QuestionType, number> = {
  ...createZeroCounts(),
  choose: 3,
  'Choose all': 1,
  '√ or X': 2,
  Complete: 2,
  'Give Reason': 1,
  'What Happens': 1,
  'Scientific Term': 1,
  Define: 1,
  'Answer The Following': 1,
  'Look and answer': 1,
};

function isDefaultGradeTitle(title: string): boolean {
  const clean = (title || '').trim();
  if (!clean) return true;
  return ALL_GRADES.some(
    (g) =>
      clean === GRADE_CONFIGS[g].defaultTitle ||
      clean === GRADE_CONFIGS[g].defaultRevisionTitle
  );
}

interface SubscriberAuthResponse {
  valid: boolean;
  token?: string;
  suspended?: boolean;
  expired?: boolean;
  deviceLimitReached?: boolean;
  allowedGrades?: GradeId[];
  canonicalUsername?: string;
  permissions?: SubscriberPermissions;
  usage?: SubscriberUsage;
  boundDevices?: string[];
  message?: string;
}

async function callSubscriberEndpoint(
  endpoint: '/api/subscriber/login' | '/api/subscriber/permissions',
  username: string,
  licenseKey: string,
  deviceId: string
): Promise<SubscriberAuthResponse | null> {
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, licenseKey, deviceId }),
    });
    if (!resp.ok) return null;
    return (await resp.json()) as SubscriberAuthResponse;
  } catch {
    return null;
  }
}

async function logoutSubscriberDevice(
  username: string,
  licenseKey: string,
  deviceId: string
): Promise<void> {
  try {
    await fetch('/api/subscriber/logout-device', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, licenseKey, deviceId }),
    });
  } catch {
    // non-blocking
  }
}

const SCENE_ORDER: Record<SceneId, number> = {
  'ai-chat': 0,
  units: 1,
  concepts: 2,
  lessons: 3,
  counts: 4,
  preview: 5,
  custom: 6,
  history: 7,
};

export function App() {
  const prefersReduced = useReducedMotion();
  const [deviceId] = useState(() => getOrCreateDeviceId());
  const [showIntro, setShowIntro] = useState(true);
  const [user, setUser] = useState<UserSession | null>(null);
  const [lang, setLang] = useState<UiLang>(() =>
    localStorage.getItem('ppt_ui_lang') === 'en' ? 'en' : 'ar'
  );
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('ppt_theme');
    return saved ? saved === 'dark' : true;
  });
  const [muted, setMuted] = useState<boolean>(() => soundFx.isMuted());
  const [activeScene, setActiveScene] = useState<SceneId>('units');
  const [sceneDir, setSceneDir] = useState<number>(1);
  const [needsGradeSelect, setNeedsGradeSelect] = useState(false);
  const [loadingLoginGrade, setLoadingLoginGrade] = useState<GradeId | null>(null);
  const [switchingGrade, setSwitchingGrade] = useState(false);
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);

  const effectivePermissions: SubscriberPermissions = useMemo(
    () => user?.permissions || DEFAULT_SUBSCRIBER_PERMISSIONS,
    [user?.permissions]
  );

  const navigateScene = useCallback(
    (next: SceneId) => {
      if (user?.isDemo && (next === 'ai-chat' || next === 'custom' || next === 'history')) {
        setToast({
          text:
            lang === 'ar'
              ? 'هذه الميزة متاحة فقط بعد تفعيل الحساب.'
              : 'This feature is only available with an activated license.',
          isError: true,
        });
        return;
      }
      if (!user?.isDemo) {
        if (next === 'ai-chat' && !effectivePermissions.allowAiChat) {
          setToast({
            text:
              lang === 'ar'
                ? 'ميزة المساعد الذكي غير متاحة في باقتك الحالية.'
                : 'AI Exam Assistant is disabled for your account.',
            isError: true,
          });
          return;
        }
        if (next === 'custom' && !effectivePermissions.allowCustomQuestions) {
          setToast({
            text:
              lang === 'ar'
                ? 'ميزة إضافة أسئلة مخصصة غير متاحة في باقتك الحالية.'
                : 'Custom Questions are disabled for your account.',
            isError: true,
          });
          return;
        }
        if (next === 'history' && !effectivePermissions.allowHistory) {
          setToast({
            text:
              lang === 'ar'
                ? 'ميزة سجل الامتحانات غير متاحة في باقتك الحالية.'
                : 'Exam History is disabled for your account.',
            isError: true,
          });
          return;
        }
      }
      setActiveScene((prev) => {
        if (prev !== next) {
          setSceneDir(SCENE_ORDER[next] >= SCENE_ORDER[prev] ? 1 : -1);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
        return next;
      });
    },
    [user?.isDemo, effectivePermissions, lang]
  );

  const [bank, setBank] = useState<QuestionBank>(EMBEDDED_FALLBACK_BANK);
  const [selectedUnits, setSelectedUnits] = useState<Set<string>>(new Set());
  const [selectedConcepts, setSelectedConcepts] = useState<Map<string, Set<string>>>(new Map());
  const [selectedLessons, setSelectedLessons] = useState<
    Map<string, Map<string, Set<string>>>
  >(new Map());

  const [customQuestions, setCustomQuestions] = useState<Question[]>([]);
  const [includeCustom, setIncludeCustom] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [counts, setCounts] = useState<Record<QuestionType, number>>(INITIAL_COUNTS);
  const [baseQuestions, setBaseQuestions] = useState<Question[]>([]);
  const [aiMessages, setAiMessages] = useState<AiChatMessage[]>([]);
  const [aiDraft, setAiDraft] = useState<AiExamDraft | null>(null);

  const [settings, setSettings] = useState<ExamSettings>(() => ({
    editionMode: 'exam',
    title: 'Grade 4 Science Examination',
    subtitle: 'Comprehensive Evaluation',
    schoolName: '',
    teacherName: '',
    gradeLabel: 'Grade 4',
    duration: '45 Mins',
    dateLabel: new Date().toLocaleDateString(),
    showStudentHeader: true,
    showAnswersInPreview: true,
    showDuration: false,
    showPoints: false,
    showDate: false,
    watermarkText: '',
    watermarkImage: localStorage.getItem('ppt_watermark_img'),
    watermarkOpacity: Number(localStorage.getItem('ppt_watermark_opacity') || '0.12'),
    accentColor: '#0070D1',
    fontSize: 11.5,
    modelsCount: 1,
    logoData: localStorage.getItem('ppt_logo_data'),
    pptTheme: 'midnight-dark',
    pptAnswerPlacement: 'interleaved',
    pdfStyle: 'modern-blue',
    maxPages: null,
    defaultPointsByType: { ...DEFAULT_POINTS },
  }));

  const activeMaxQuestions: number | null = useMemo(() => {
    if (user?.isDemo) return null;
    return settings.editionMode === 'revision'
      ? effectivePermissions.revisionMaxQuestions
      : effectivePermissions.examMaxQuestions;
  }, [user?.isDemo, settings.editionMode, effectivePermissions]);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem('ppt_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem('ppt_ui_lang', lang);
  }, [lang]);

  // Interactive Teacher App Sound Effects (Clicks + Scroll ticks)
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const interactive = target.closest(
        'button:not(:disabled), a, select:not(:disabled), input[type="checkbox"], input[type="radio"], input[type="range"], [role="button"]'
      );
      if (interactive) {
        soundFx.playTap();
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) >= 4 || Math.abs(e.deltaX) >= 4) {
        soundFx.playScrollTick(e.deltaY >= 0 ? 1 : -1);
      }
    };

    let lastWindowY = window.scrollY;
    const onScroll = (e: Event) => {
      const target = e.target;
      if (target === document || target === window) {
        const dy = window.scrollY - lastWindowY;
        if (Math.abs(dy) >= 45) {
          lastWindowY = window.scrollY;
          soundFx.playScrollTick(dy > 0 ? 1 : -1);
        }
      } else if (target instanceof HTMLElement && target.scrollHeight > target.clientHeight + 20) {
        const prevTop = Number(target.dataset.sfxScrollTop || '0');
        const dy = target.scrollTop - prevTop;
        if (Math.abs(dy) >= 45) {
          target.dataset.sfxScrollTop = String(target.scrollTop);
          soundFx.playScrollTick(dy > 0 ? 1 : -1);
        }
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.repeat) return;
      const isTypingKey =
        e.key.length === 1 ||
        e.key === 'Backspace' ||
        e.key === 'Delete' ||
        e.key === 'Enter';
      if (!isTypingKey) return;
      soundFx.playKeyPress(e.key);
    };

    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('wheel', onWheel, { passive: true });
    document.addEventListener('scroll', onScroll, { passive: true, capture: true });
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('wheel', onWheel);
      document.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, []);

  const toggleLang = useCallback(() => {
    setLang((prev) => (prev === 'ar' ? 'en' : 'ar'));
  }, []);

  const notify = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  }, []);

  const bootstrapWorkspace = useCallback(async (session: UserSession) => {
    const grade: GradeId = session.isDemo ? 'g7' : session.activeGrade || 'g4';
    const normalizedSession: UserSession = session.isDemo
      ? { ...session, allowedGrades: ['g7'], activeGrade: 'g7' }
      : session;
    const gradeMeta = GRADE_CONFIGS[grade] || GRADE_CONFIGS.g4;
    setUser(normalizedSession);
    if (!normalizedSession.isDemo) {
      localStorage.setItem('ppt_active_grade', grade);
    }
    setSettings((prev) => ({
      ...prev,
      showAnswersInPreview:
        normalizedSession.permissions?.allowAnswerKey === false ? false : prev.showAnswersInPreview,
      modelsCount: normalizedSession.permissions?.maxModels
        ? Math.min(prev.modelsCount, normalizedSession.permissions.maxModels)
        : prev.modelsCount,
      gradeLabel: gradeMeta.labelEn,
      title: isDefaultGradeTitle(prev.title)
        ? prev.editionMode === 'revision'
          ? gradeMeta.defaultRevisionTitle
          : gradeMeta.defaultTitle
        : prev.title,
    }));

    const [bankRes, customRes, historyRes] = await Promise.all([
      loadRemoteQuestionBank(grade, Boolean(normalizedSession.isDemo)),
      normalizedSession.isDemo
        ? Promise.resolve([] as Question[])
        : loadCustomQuestions(normalizedSession.username, false, grade),
      normalizedSession.isDemo
        ? Promise.resolve([] as HistoryEntry[])
        : loadExamHistory(normalizedSession.username, false, grade),
    ]);
    setBank(normalizedSession.isDemo ? restrictBankToFirstLesson(bankRes.bank) : bankRes.bank);
    setCustomQuestions(customRes);
    setHistory(historyRes);

    if (!normalizedSession.isDemo) {
      await logUserActivity(
        normalizedSession.username,
        normalizedSession.deviceId,
        normalizedSession.licenseKey,
        'login',
        {
          source: bankRes.source,
          grade,
          allowedGrades: normalizedSession.allowedGrades,
        },
        grade
      );
    }
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('ppt_user');
      if (!raw) return;
      const saved = JSON.parse(raw) as Partial<UserSession>;
      if (saved.username && saved.licenseKey && saved.deviceId === deviceId) {
        if (saved.isDemo) {
          const session: UserSession = {
            username: saved.username,
            licenseKey: saved.licenseKey,
            deviceId,
            isDemo: true,
            allowedGrades: ['g7'],
            activeGrade: 'g7',
            lastLogin: saved.lastLogin || new Date().toISOString(),
          };
          bootstrapWorkspace(session);
        } else {
          callSubscriberEndpoint(
            '/api/subscriber/permissions',
            saved.username,
            saved.licenseKey,
            deviceId
          ).then(async (permRes) => {
            if (!permRes) return;
            if (!permRes.valid) {
              setSubscriberSessionAuth(null);
              if (permRes.suspended || permRes.expired || permRes.deviceLimitReached) {
                localStorage.removeItem('ppt_user');
                notify(
                  permRes.message ||
                    (lang === 'ar' ? 'انتهى أو تم إيقاف الاشتراك.' : 'Subscription inactive.'),
                  true
                );
              }
              return;
            }
            const canonicalUser = permRes.canonicalUsername || saved.username!;
            setSubscriberSessionAuth({
              token: permRes.token || null,
              username: canonicalUser,
              licenseKey: saved.licenseKey!,
              deviceId,
            });
            const allowed =
              permRes.allowedGrades && permRes.allowedGrades.length > 0
                ? permRes.allowedGrades
                : (['g4'] as GradeId[]);
            const pref = (saved.activeGrade || localStorage.getItem('ppt_active_grade')) as GradeId | null;
            const activeGrade: GradeId = pref && allowed.includes(pref) ? pref : allowed[0];
            const refreshed: UserSession = {
              username: canonicalUser,
              licenseKey: saved.licenseKey!,
              deviceId,
              isDemo: false,
              allowedGrades: allowed,
              activeGrade,
              lastLogin: saved.lastLogin || new Date().toISOString(),
              permissions: permRes.permissions || saved.permissions,
              usage: permRes.usage || saved.usage,
            };
            localStorage.setItem('ppt_user', JSON.stringify(refreshed));
            bootstrapWorkspace(refreshed);
          });
        }
      }
    } catch {
      // ignore
    }
  }, [deviceId, bootstrapWorkspace, lang, notify]);

  const handleLogin = async (username: string, licenseKey: string) => {
    const serverRes = await callSubscriberEndpoint(
      '/api/subscriber/login',
      username,
      licenseKey,
      deviceId
    );

    if (!serverRes) {
      return {
        ok: false,
        message:
          lang === 'ar'
            ? 'تعذر الاتصال بالسيرفر للتحقق من الاشتراك. تأكد من تشغيل السيرفر.'
            : 'Unable to reach verification server. Please check connection.',
      };
    }

    if (!serverRes.valid) {
      setSubscriberSessionAuth(null);
      return { ok: false, message: serverRes.message };
    }

    const canonicalUser = serverRes.canonicalUsername || username;
    setSubscriberSessionAuth({
      token: serverRes.token || null,
      username: canonicalUser,
      licenseKey,
      deviceId,
    });
    const allowedGrades =
      serverRes.allowedGrades && serverRes.allowedGrades.length > 0
        ? serverRes.allowedGrades
        : (['g4'] as GradeId[]);
    const pref = localStorage.getItem('ppt_active_grade') as GradeId | null;
    const activeGrade: GradeId = pref && allowedGrades.includes(pref) ? pref : allowedGrades[0];

    const session: UserSession = {
      username: canonicalUser,
      licenseKey,
      deviceId,
      isDemo: false,
      allowedGrades,
      activeGrade,
      lastLogin: new Date().toISOString(),
      permissions: serverRes.permissions || DEFAULT_SUBSCRIBER_PERMISSIONS,
      usage: serverRes.usage,
    };
    localStorage.setItem('ppt_user', JSON.stringify(session));
    setUser(session);
    setNeedsGradeSelect(true);
    setActiveScene('units');
    return { ok: true };
  };

  const handleDemoMode = async () => {
    const session: UserSession = {
      username: 'Demo Teacher',
      licenseKey: 'DEMO_MODE',
      deviceId,
      isDemo: true,
      allowedGrades: ['g7'],
      activeGrade: 'g7',
      lastLogin: new Date().toISOString(),
    };
    localStorage.setItem('ppt_user', JSON.stringify(session));
    setUser(session);
    setNeedsGradeSelect(true);
    setActiveScene('units');
  };

  const handlePickInitialGrade = async (chosenGrade: GradeId) => {
    if (!user || loadingLoginGrade) return;
    if (user.isDemo && chosenGrade !== 'g7') return;
    if (!user.isDemo && !user.allowedGrades.includes(chosenGrade)) return;

    setLoadingLoginGrade(chosenGrade);
    const nextMeta = GRADE_CONFIGS[chosenGrade] || GRADE_CONFIGS.g4;
    const sessionWithGrade: UserSession = { ...user, activeGrade: chosenGrade };
    localStorage.setItem('ppt_user', JSON.stringify(sessionWithGrade));
    if (!user.isDemo) {
      localStorage.setItem('ppt_active_grade', chosenGrade);
    }

    setSelectedUnits(new Set());
    setSelectedConcepts(new Map());
    setSelectedLessons(new Map());
    setBaseQuestions([]);
    setAiMessages([]);
    setAiDraft(null);
    setIncludeCustom(false);

    try {
      await bootstrapWorkspace(sessionWithGrade);
      setNeedsGradeSelect(false);
      setActiveScene('units');
      notify(
        lang === 'ar'
          ? `تم فتح ${nextMeta.labelAr} (${nextMeta.shortLabel})`
          : `Loaded ${nextMeta.labelEn} Science`
      );
    } finally {
      setLoadingLoginGrade(null);
    }
  };

  const handleSwitchGrade = async (nextGrade: GradeId) => {
    if (!user || user.isDemo || nextGrade === user.activeGrade) return;
    if (!user.allowedGrades.includes(nextGrade)) return;

    setSwitchingGrade(true);
    const nextMeta = GRADE_CONFIGS[nextGrade] || GRADE_CONFIGS.g4;
    const updatedSession: UserSession = { ...user, activeGrade: nextGrade };
    setUser(updatedSession);
    localStorage.setItem('ppt_user', JSON.stringify(updatedSession));
    localStorage.setItem('ppt_active_grade', nextGrade);

    setSelectedUnits(new Set());
    setSelectedConcepts(new Map());
    setSelectedLessons(new Map());
    setBaseQuestions([]);
    setAiMessages([]);
    setAiDraft(null);
    setIncludeCustom(false);

    if (
      activeScene === 'concepts' ||
      activeScene === 'lessons' ||
      activeScene === 'counts' ||
      activeScene === 'preview'
    ) {
      navigateScene('units');
    }

    setSettings((prev) => ({
      ...prev,
      gradeLabel: nextMeta.labelEn,
      title: isDefaultGradeTitle(prev.title)
        ? prev.editionMode === 'revision'
          ? nextMeta.defaultRevisionTitle
          : nextMeta.defaultTitle
        : prev.title,
    }));

    try {
      const [bankRes, customRes, historyRes] = await Promise.all([
        loadRemoteQuestionBank(nextGrade, Boolean(updatedSession.isDemo)),
        loadCustomQuestions(updatedSession.username, updatedSession.isDemo, nextGrade),
        loadExamHistory(updatedSession.username, updatedSession.isDemo, nextGrade),
      ]);
      setBank(bankRes.bank);
      setCustomQuestions(customRes);
      setHistory(historyRes);

      await logUserActivity(
        updatedSession.username,
        deviceId,
        updatedSession.licenseKey,
        'grade_switched',
        { grade: nextGrade, source: bankRes.source },
        nextGrade
      );

      notify(
        lang === 'ar'
          ? `تم التبديل إلى ${nextMeta.labelAr} (${nextMeta.shortLabel})`
          : `Switched to ${nextMeta.labelEn} Science`
      );
    } finally {
      setSwitchingGrade(false);
    }
  };

  const handleLogout = async () => {
    if (user && !user.isDemo) {
      await logUserActivity(
        user.username,
        deviceId,
        user.licenseKey,
        'logout',
        {},
        user.activeGrade
      );
      await logoutSubscriberDevice(user.username, user.licenseKey, deviceId);
    }
    setSubscriberSessionAuth(null);
    localStorage.removeItem('ppt_user');
    setUser(null);
    setNeedsGradeSelect(false);
    setLoadingLoginGrade(null);
    setSceneDir(-1);
    setActiveScene('units');
  };

  const verifyAndTrackExport = useCallback(
    async (
      format: 'pdf' | 'docx' | 'pptx',
      countValue: number,
      editionMode: 'exam' | 'revision' = settings.editionMode,
      questionCount: number = baseQuestions.length,
      exportKind: 'exam' | 'answer' | 'combined' = 'exam'
    ): Promise<boolean> => {
      if (!user || user.isDemo) return true;
      const p = user.permissions || DEFAULT_SUBSCRIBER_PERMISSIONS;
      const u = user.usage || {
        pdfExportsCount: 0,
        wordExportsCount: 0,
        pptxExportsCount: 0,
      };

      const activeQuestionCap =
        editionMode === 'revision' ? p.revisionMaxQuestions : p.examMaxQuestions;
      if (activeQuestionCap !== null && questionCount > activeQuestionCap) {
        const modeAr = editionMode === 'revision' ? 'المراجعة' : 'الامتحان';
        const modeEn = editionMode === 'revision' ? 'revision' : 'exam';
        notify(
          lang === 'ar'
            ? `لقد تجاوزت الحد المسموح لعدد الأسئلة في ${modeAr} (الحد الأقصى: ${activeQuestionCap} سؤال، الحالي: ${questionCount} سؤال).`
            : `You exceeded the allowed ${modeEn} question limit (max ${activeQuestionCap}, current ${questionCount}).`,
          true
        );
        return false;
      }

      if (format === 'pdf') {
        if (!p.allowPdf) {
          notify(
            lang === 'ar'
              ? 'تصدير PDF غير مسموح في باقتك الحالية.'
              : 'PDF export is disabled for your account.',
            true
          );
          return false;
        }
        if (exportKind !== 'exam' && p.allowAnswerKey === false) {
          notify(
            lang === 'ar'
              ? 'نموذج الإجابة غير متاح في باقة Eco الاقتصادية.'
              : 'Answer Key export is not included in the Eco plan.',
            true
          );
          return false;
        }
        if (p.pdfMaxPagesPerFile !== null && countValue > p.pdfMaxPagesPerFile) {
          notify(
            lang === 'ar'
              ? `لقد تجاوزت الحد المسموح لصفحات PDF (الحد الأقصى: ${p.pdfMaxPagesPerFile} صفحة، الملف الحالي: ${countValue} صفحة).`
              : `You exceeded the allowed PDF page limit (max ${p.pdfMaxPagesPerFile} pages, current ${countValue}).`,
            true
          );
          return false;
        }
        if (p.pdfMaxExports !== null && u.pdfExportsCount >= p.pdfMaxExports) {
          notify(
            lang === 'ar'
              ? `لقد تجاوزت الحد المسموح لعدد ملفات PDF (${p.pdfMaxExports} ملف).`
              : `You exceeded your allowed PDF exports quota (${p.pdfMaxExports}).`,
            true
          );
          return false;
        }
      } else if (format === 'docx') {
        if (!p.allowWord) {
          notify(
            lang === 'ar'
              ? 'تصدير Word غير مسموح في باقتك الحالية.'
              : 'Word export is disabled for your account.',
            true
          );
          return false;
        }
        if (p.wordMaxPagesPerFile !== null && countValue > p.wordMaxPagesPerFile) {
          notify(
            lang === 'ar'
              ? `لقد تجاوزت الحد المسموح لصفحات Word (الحد الأقصى: ${p.wordMaxPagesPerFile} صفحة، الملف الحالي: ${countValue} صفحة).`
              : `You exceeded the allowed Word page limit (max ${p.wordMaxPagesPerFile} pages, current ${countValue}).`,
            true
          );
          return false;
        }
        if (p.wordMaxExports !== null && u.wordExportsCount >= p.wordMaxExports) {
          notify(
            lang === 'ar'
              ? `لقد تجاوزت الحد المسموح لعدد ملفات Word (${p.wordMaxExports} ملف).`
              : `You exceeded your allowed Word exports quota (${p.wordMaxExports}).`,
            true
          );
          return false;
        }
      } else if (format === 'pptx') {
        if (!p.allowPptx) {
          notify(
            lang === 'ar'
              ? 'تصدير PowerPoint غير مسموح في باقتك الحالية.'
              : 'PowerPoint export is disabled for your account.',
            true
          );
          return false;
        }
        if (p.pptxMaxSlidesPerFile !== null && countValue > p.pptxMaxSlidesPerFile) {
          notify(
            lang === 'ar'
              ? `لقد تجاوزت الحد المسموح لشرائح PowerPoint (الحد الأقصى: ${p.pptxMaxSlidesPerFile} شريحة، العرض الحالي: ${countValue} شريحة).`
              : `You exceeded the allowed PowerPoint slide limit (max ${p.pptxMaxSlidesPerFile} slides, current ${countValue}).`,
            true
          );
          return false;
        }
        if (p.pptxMaxExports !== null && u.pptxExportsCount >= p.pptxMaxExports) {
          notify(
            lang === 'ar'
              ? `لقد تجاوزت الحد المسموح لعدد عروض PowerPoint (${p.pptxMaxExports} عرض).`
              : `You exceeded your allowed PowerPoint exports quota (${p.pptxMaxExports}).`,
            true
          );
          return false;
        }
      }

      try {
        const resp = await fetch('/api/subscriber/track-export', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: user.username,
            licenseKey: user.licenseKey,
            deviceId: user.deviceId,
            format,
            exportKind,
            countValue,
            editionMode,
            questionCount,
          }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          usage?: SubscriberUsage;
          messageAr?: string;
          messageEn?: string;
        };
        if (!resp.ok) {
          notify(
            (lang === 'ar' ? data.messageAr : data.messageEn) ||
              data.messageAr ||
              'لقد تجاوزت الحد المسموح.',
            true
          );
          return false;
        }
        if (data.usage) {
          setUser((prev) => {
            if (!prev) return prev;
            const nextUser = { ...prev, usage: data.usage };
            try {
              localStorage.setItem('ppt_user', JSON.stringify(nextUser));
            } catch {
              // ignore
            }
            return nextUser;
          });
        }
        return true;
      } catch {
        return true;
      }
    },
    [user, lang, notify, settings.editionMode, baseQuestions.length]
  );

  const handleUpdateSettings = (patch: Partial<ExamSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      if (effectivePermissions.allowAnswerKey === false) {
        next.showAnswersInPreview = false;
      }
      if ('modelsCount' in patch && effectivePermissions.maxModels) {
        next.modelsCount = Math.min(next.modelsCount, effectivePermissions.maxModels);
      }
      if ('logoData' in patch) {
        if (patch.logoData) localStorage.setItem('ppt_logo_data', patch.logoData);
        else localStorage.removeItem('ppt_logo_data');
      }
      if ('watermarkImage' in patch) {
        if (patch.watermarkImage) {
          try {
            localStorage.setItem('ppt_watermark_img', patch.watermarkImage);
          } catch {
            // ignore quota exceeded for huge images
          }
        } else {
          localStorage.removeItem('ppt_watermark_img');
        }
      }
      if ('watermarkOpacity' in patch && patch.watermarkOpacity !== undefined) {
        localStorage.setItem('ppt_watermark_opacity', String(patch.watermarkOpacity));
      }
      return next;
    });
  };

  const toggleUnit = (unit: string) => {
    setSelectedUnits((prev) => {
      const next = new Set(prev);
      if (next.has(unit)) {
        next.delete(unit);
        setSelectedConcepts((c) => {
          const nc = new Map(c);
          nc.delete(unit);
          return nc;
        });
        setSelectedLessons((l) => {
          const nl = new Map(l);
          nl.delete(unit);
          return nl;
        });
      } else {
        next.add(unit);
      }
      return next;
    });
  };

  const selectAllUnits = (select: boolean) => {
    if (!select) {
      setSelectedUnits(new Set());
      setSelectedConcepts(new Map());
      setSelectedLessons(new Map());
    } else {
      setSelectedUnits(new Set(Object.keys(bank)));
    }
  };

  const toggleConcept = (unit: string, concept: string) => {
    setSelectedConcepts((prev) => {
      const next = new Map(prev);
      const set = new Set(next.get(unit) || []);
      if (set.has(concept)) {
        set.delete(concept);
        setSelectedLessons((l) => {
          const nl = new Map(l);
          const uMap = new Map(nl.get(unit) || []);
          uMap.delete(concept);
          nl.set(unit, uMap);
          return nl;
        });
      } else {
        set.add(concept);
      }
      next.set(unit, set);
      return next;
    });
  };

  const selectAllConcepts = (select: boolean) => {
    if (!select) {
      setSelectedConcepts(new Map());
      setSelectedLessons(new Map());
    } else {
      const next = new Map<string, Set<string>>();
      selectedUnits.forEach((u) => {
        next.set(u, new Set(Object.keys(bank[u] || {})));
      });
      setSelectedConcepts(next);
    }
  };

  const toggleLesson = (unit: string, concept: string, lesson: string) => {
    setSelectedLessons((prev) => {
      const next = new Map(prev);
      const cMap = new Map(next.get(unit) || []);
      const lSet = new Set(cMap.get(concept) || []);
      if (lSet.has(lesson)) lSet.delete(lesson);
      else lSet.add(lesson);
      cMap.set(concept, lSet);
      next.set(unit, cMap);
      return next;
    });
  };

  const selectAllLessons = (select: boolean) => {
    if (!select) {
      setSelectedLessons(new Map());
    } else {
      const next = new Map<string, Map<string, Set<string>>>();
      selectedConcepts.forEach((cSet, unit) => {
        const cMap = new Map<string, Set<string>>();
        cSet.forEach((concept) => {
          cMap.set(concept, new Set(Object.keys(bank[unit]?.[concept] || {})));
        });
        next.set(unit, cMap);
      });
      setSelectedLessons(next);
    }
  };

  const pool = useMemo(
    () =>
      collectFilteredQuestions(
        bank,
        selectedUnits,
        selectedLessons,
        customQuestions,
        includeCustom
      ),
    [bank, selectedUnits, selectedLessons, customQuestions, includeCustom]
  );

  const availableByType = useMemo(() => computeAvailableByType(pool), [pool]);

  const examModels = useMemo(
    () => buildExamModels(baseQuestions, settings.modelsCount),
    [baseQuestions, settings.modelsCount]
  );

  const handleGenerate = async () => {
    const generated = generateExamQuestions(pool, counts, settings.defaultPointsByType);
    if (generated.length === 0) {
      notify(
        lang === 'ar'
          ? 'مفيش أسئلة مطابقة للاختيارات دي. زود الأعداد أو اختار دروس تانية.'
          : 'No questions matched your criteria. Adjust counts or lessons.',
        true
      );
      return;
    }
    if (activeMaxQuestions !== null && generated.length > activeMaxQuestions) {
      const modeAr = settings.editionMode === 'revision' ? 'المراجعة' : 'الامتحان';
      const modeEn = settings.editionMode === 'revision' ? 'revision' : 'exam';
      notify(
        lang === 'ar'
          ? `لقد تجاوزت الحد المسموح لعدد الأسئلة في ${modeAr} (الحد الأقصى: ${activeMaxQuestions} سؤال، المختار: ${generated.length} سؤال).`
          : `You exceeded the allowed ${modeEn} question limit (max ${activeMaxQuestions}, selected ${generated.length}).`,
        true
      );
      return;
    }
    setBaseQuestions(generated);
    navigateScene('preview');
    notify(
      lang === 'ar'
        ? `تم تجهيز ${generated.length} سؤال في ${settings.modelsCount} نموذج!`
        : `Generated ${generated.length} questions across ${settings.modelsCount} model(s).`
    );

    if (user && !user.isDemo) {
      const entry: HistoryEntry = {
        id: Date.now(),
        timestamp: new Date().toISOString(),
        date: new Date().toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }),
        totalQuestions: generated.length,
        models: settings.modelsCount,
        questionTypes: counts,
        units: Array.from(selectedUnits),
        data: {
          generatedQuestions: generated,
          selectedUnits: Array.from(selectedUnits),
          selectedConcepts: Object.fromEntries(
            Array.from(selectedConcepts.entries()).map(([k, v]) => [k, Array.from(v)])
          ),
          selectedLessons: Object.fromEntries(
            Array.from(selectedLessons.entries()).map(([u, cMap]) => [
              u,
              Object.fromEntries(
                Array.from(cMap.entries()).map(([c, lSet]) => [c, Array.from(lSet)])
              ),
            ])
          ),
          counts,
        },
      };
      const updated = await saveHistoryEntry(
        user.username,
        entry,
        history,
        user.isDemo,
        user.activeGrade
      );
      setHistory(updated);
      await logUserActivity(
        user.username,
        deviceId,
        user.licenseKey,
        'exam_generated',
        {
          totalQuestions: generated.length,
          models: settings.modelsCount,
          editionMode: settings.editionMode,
          grade: user.activeGrade,
        },
        user.activeGrade
      );
    }
  };

  const handleLoadHistory = (entry: HistoryEntry) => {
    const data = entry.data;
    setSelectedUnits(new Set(data.selectedUnits || []));
    setSelectedConcepts(
      new Map(Object.entries(data.selectedConcepts || {}).map(([k, v]) => [k, new Set(v)]))
    );
    setSelectedLessons(
      new Map(
        Object.entries(data.selectedLessons || {}).map(([u, cObj]) => [
          u,
          new Map(Object.entries(cObj).map(([c, lArr]) => [c, new Set(lArr)])),
        ])
      )
    );
    setBaseQuestions(data.generatedQuestions || []);
    setSettings((s) => ({ ...s, modelsCount: entry.models || 1 }));
    navigateScene('preview');
    notify(
      lang === 'ar' ? `تم فتح الملف من سجل ${entry.date}` : `Loaded exam from ${entry.date}`
    );
  };

  const handleApplyAiExam = async (draft: AiExamDraft) => {
    const modeCap =
      draft.editionMode === 'revision'
        ? effectivePermissions.revisionMaxQuestions
        : effectivePermissions.examMaxQuestions;
    if (!user?.isDemo && modeCap !== null && draft.questions.length > modeCap) {
      const modeAr = draft.editionMode === 'revision' ? 'المراجعة' : 'الامتحان';
      const modeEn = draft.editionMode === 'revision' ? 'revision' : 'exam';
      notify(
        lang === 'ar'
          ? `لقد تجاوزت الحد المسموح لعدد الأسئلة في ${modeAr} (الحد الأقصى: ${modeCap} سؤال، الحالي: ${draft.questions.length} سؤال).`
          : `You exceeded the allowed ${modeEn} question limit (max ${modeCap}, current ${draft.questions.length}).`,
        true
      );
      return;
    }
    setSelectedUnits(new Set(draft.selectedUnits || []));
    setSelectedConcepts(
      new Map(Object.entries(draft.selectedConcepts || {}).map(([k, v]) => [k, new Set(v)]))
    );
    setSelectedLessons(
      new Map(
        Object.entries(draft.selectedLessons || {}).map(([u, cObj]) => [
          u,
          new Map(Object.entries(cObj).map(([c, lArr]) => [c, new Set(lArr)])),
        ])
      )
    );
    setCounts(draft.counts);
    setBaseQuestions(draft.questions);
    handleUpdateSettings({
      title: draft.title,
      subtitle: draft.subtitle,
      editionMode: draft.editionMode,
      modelsCount: draft.modelsCount,
      duration: draft.duration,
    });
    navigateScene('preview');
    notify(
      lang === 'ar'
        ? `تم تجهيز ${draft.questions.length} سؤال في ${draft.modelsCount} نموذج للتصدير!`
        : `Loaded ${draft.questions.length} questions across ${draft.modelsCount} model(s).`
    );

    if (user) {
      const entry: HistoryEntry = {
        id: Date.now(),
        timestamp: new Date().toISOString(),
        date: new Date().toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }),
        totalQuestions: draft.questions.length,
        models: draft.modelsCount,
        questionTypes: draft.counts,
        units: draft.selectedUnits,
        data: {
          generatedQuestions: draft.questions,
          selectedUnits: draft.selectedUnits,
          selectedConcepts: draft.selectedConcepts,
          selectedLessons: draft.selectedLessons,
          counts: draft.counts,
        },
      };
      const updated = await saveHistoryEntry(
        user.username,
        entry,
        history,
        user.isDemo,
        user.activeGrade
      );
      setHistory(updated);
      await logUserActivity(
        user.username,
        deviceId,
        user.licenseKey,
        'ai_exam_generated',
        {
          totalQuestions: draft.questions.length,
          models: draft.modelsCount,
          editionMode: draft.editionMode,
          grade: user.activeGrade,
        },
        user.activeGrade
      );
    }
  };

  const hasConceptsSelected = Array.from(selectedConcepts.values()).some((s) => s.size > 0);
  const hasLessonsSelected = Array.from(selectedLessons.values()).some((cMap) =>
    Array.from(cMap.values()).some((lSet) => lSet.size > 0)
  );

  const canNavigateTo: Record<SceneId, boolean> = {
    'ai-chat': !user?.isDemo && effectivePermissions.allowAiChat,
    units: true,
    concepts: selectedUnits.size > 0,
    lessons: hasConceptsSelected,
    counts:
      hasLessonsSelected ||
      (!user?.isDemo && effectivePermissions.allowCustomQuestions && includeCustom),
    preview: baseQuestions.length > 0,
    custom: !user?.isDemo && effectivePermissions.allowCustomQuestions,
    history: !user?.isDemo && effectivePermissions.allowHistory,
  };

  const isAr = lang === 'ar';
  const morphVariants = {
    initial: (dir: number) =>
      prefersReduced
        ? { opacity: 0 }
        : {
            opacity: 0,
            scale: 0.972,
            x: (isAr ? -1 : 1) * dir * 38,
            y: 6,
          },
    animate: {
      opacity: 1,
      scale: 1,
      x: 0,
      y: 0,
    },
    exit: (dir: number) =>
      prefersReduced
        ? { opacity: 0 }
        : {
            opacity: 0,
            scale: 1.016,
            x: (isAr ? -1 : 1) * dir * -30,
            y: -4,
          },
  };

  if (!user) {
    return (
      <>
        <AnimatePresence>
          {showIntro && <AppIntro lang={lang} onFinish={() => setShowIntro(false)} />}
        </AnimatePresence>
        <LoginScreen
          lang={lang}
          onToggleLang={toggleLang}
          onLogin={handleLogin}
          onDemoMode={handleDemoMode}
        />
      </>
    );
  }

  if (needsGradeSelect) {
    return (
      <>
        <AnimatePresence>
          {showIntro && <AppIntro lang={lang} onFinish={() => setShowIntro(false)} />}
        </AnimatePresence>
        <GradeSelectScene
          lang={lang}
          user={user}
          loadingGrade={loadingLoginGrade}
          darkMode={darkMode}
          muted={muted}
          onSelectGrade={handlePickInitialGrade}
          onToggleLang={toggleLang}
          onToggleTheme={() => setDarkMode((d) => !d)}
          onToggleMute={() => setMuted(soundFx.toggleMute())}
          onLogout={handleLogout}
        />
      </>
    );
  }

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="min-h-screen bg-[#F4F6FA] dark:bg-[#060913] text-slate-900 dark:text-slate-100 relative overflow-x-hidden"
    >
      <AnimatePresence>
        {showIntro && <AppIntro lang={lang} onFinish={() => setShowIntro(false)} />}
      </AnimatePresence>

      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-0 left-1/2 -translate-x-1/2 w-[1100px] h-[420px] bg-[#0070D1]/10 dark:bg-[#0070D1]/15 blur-[130px] z-0"
      />

      <TopNav
        lang={lang}
        onToggleLang={toggleLang}
        activeScene={activeScene}
        onNavigate={navigateScene}
        canNavigateTo={canNavigateTo}
        user={user}
        onSwitchGrade={handleSwitchGrade}
        switchingGrade={switchingGrade}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((d) => !d)}
        muted={muted}
        onToggleMute={() => setMuted(soundFx.toggleMute())}
        onLogout={handleLogout}
      />

      {toast && (
        <div
          role="status"
          className={`fixed bottom-6 end-6 z-50 px-4 py-3 rounded-xl shadow-2xl border text-xs font-semibold backdrop-blur-xl transition ${
            toast.isError
              ? 'bg-red-600/95 border-red-400/30 text-white'
              : 'bg-slate-900/95 dark:bg-[#0D1322]/95 border-[#0070D1]/50 text-white'
          }`}
        >
          {toast.text}
        </div>
      )}

      <main className="relative z-10 max-w-[1360px] mx-auto px-4 sm:px-6 py-8">
        <AnimatePresence mode="wait" custom={sceneDir}>
          <motion.div
            key={`${user.activeGrade}_${activeScene}`}
            custom={sceneDir}
            variants={morphVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={{ type: 'spring', stiffness: 320, damping: 30, mass: 0.8 }}
          >
            {activeScene === 'ai-chat' && !user.isDemo && effectivePermissions.allowAiChat && (
              <AiExamChatScene
                lang={lang}
                activeGrade={user.activeGrade}
                username={user.username}
                isDemo={user.isDemo}
                permissions={effectivePermissions}
                onVerifyExport={verifyAndTrackExport}
                bank={bank}
                customQuestions={customQuestions}
                baseQuestions={baseQuestions}
                settings={settings}
                messages={aiMessages}
                onChangeMessages={setAiMessages}
                draft={aiDraft}
                onChangeDraft={setAiDraft}
                onApplyDraft={handleApplyAiExam}
                onUpdateSettings={handleUpdateSettings}
                onAddCustomQuestions={async (newQs) => {
                  const next = [...customQuestions, ...newQs];
                  setCustomQuestions(next);
                  setIncludeCustom(true);
                  await saveCustomQuestions(user.username, next, user.isDemo, user.activeGrade);
                }}
                onDeleteCustomQuestions={async (queries) => {
                  const lowerQs = queries.map((s) => s.trim().toLowerCase()).filter(Boolean);
                  const next = customQuestions.filter((cq) => {
                    const idMatch = lowerQs.includes(cq.id.toLowerCase());
                    const textMatch = lowerQs.some((qStr) =>
                      cq.question.toLowerCase().includes(qStr)
                    );
                    return !idMatch && !textMatch;
                  });
                  const removed = customQuestions.length - next.length;
                  if (removed > 0) {
                    setCustomQuestions(next);
                    await saveCustomQuestions(user.username, next, user.isDemo, user.activeGrade);
                  }
                  return removed;
                }}
                onNavigateScene={navigateScene}
                onNotify={notify}
                onBack={() => navigateScene('units')}
              />
            )}

            {activeScene === 'units' && (
              <SelectionScenes
                lang={lang}
                activeGrade={user.activeGrade}
                mode="units"
                bank={bank}
                selectedUnits={selectedUnits}
                selectedConcepts={selectedConcepts}
                selectedLessons={selectedLessons}
                onToggleUnit={toggleUnit}
                onSelectAllUnits={selectAllUnits}
                onToggleConcept={toggleConcept}
                onSelectAllConcepts={selectAllConcepts}
                onToggleLesson={toggleLesson}
                onSelectAllLessons={selectAllLessons}
                onBack={handleLogout}
                onNext={() => navigateScene('concepts')}
                onOpenAiChat={
                  user.isDemo || !effectivePermissions.allowAiChat
                    ? undefined
                    : () => navigateScene('ai-chat')
                }
                isDemo={Boolean(user.isDemo)}
              />
            )}

            {activeScene === 'concepts' && (
              <SelectionScenes
                lang={lang}
                activeGrade={user.activeGrade}
                mode="concepts"
                bank={bank}
                selectedUnits={selectedUnits}
                selectedConcepts={selectedConcepts}
                selectedLessons={selectedLessons}
                onToggleUnit={toggleUnit}
                onSelectAllUnits={selectAllUnits}
                onToggleConcept={toggleConcept}
                onSelectAllConcepts={selectAllConcepts}
                onToggleLesson={toggleLesson}
                onSelectAllLessons={selectAllLessons}
                onBack={() => navigateScene('units')}
                onNext={() => navigateScene('lessons')}
              />
            )}

            {activeScene === 'lessons' && (
              <SelectionScenes
                lang={lang}
                activeGrade={user.activeGrade}
                mode="lessons"
                bank={bank}
                selectedUnits={selectedUnits}
                selectedConcepts={selectedConcepts}
                selectedLessons={selectedLessons}
                onToggleUnit={toggleUnit}
                onSelectAllUnits={selectAllUnits}
                onToggleConcept={toggleConcept}
                onSelectAllConcepts={selectAllConcepts}
                onToggleLesson={toggleLesson}
                onSelectAllLessons={selectAllLessons}
                onBack={() => navigateScene('concepts')}
                onNext={() => navigateScene('counts')}
              />
            )}

            {activeScene === 'counts' && (
              <CountConfigScene
                lang={lang}
                counts={counts}
                available={availableByType}
                pool={pool}
                onChangeCount={(type, val) => {
                  setCounts((prev) => {
                    if (activeMaxQuestions === null) return { ...prev, [type]: val };
                    const otherTotal = Object.entries(prev).reduce(
                      (s, [k, v]) => (k === type ? s : s + (v || 0)),
                      0
                    );
                    const allowed = Math.max(0, activeMaxQuestions - otherTotal);
                    if (val > allowed) {
                      notify(
                        lang === 'ar'
                          ? `لقد تجاوزت الحد المسموح لعدد الأسئلة (${activeMaxQuestions} سؤال كحد أقصى).`
                          : `You reached the maximum allowed question limit (${activeMaxQuestions}).`,
                        true
                      );
                    }
                    return { ...prev, [type]: Math.min(val, allowed) };
                  });
                }}
                onApplyPreset={(preset) => {
                  const next = computePresetCounts(preset, availableByType);
                  if (activeMaxQuestions === null) {
                    setCounts(next);
                    return;
                  }
                  let remaining = activeMaxQuestions;
                  const capped = createZeroCounts();
                  for (const qt of Object.keys(next) as QuestionType[]) {
                    const take = Math.min(next[qt] || 0, Math.max(0, remaining));
                    capped[qt] = take;
                    remaining -= take;
                  }
                  setCounts(capped);
                }}
                onResetCounts={() => setCounts(createZeroCounts())}
                includeCustom={includeCustom}
                onToggleCustom={setIncludeCustom}
                customCount={customQuestions.length}
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
                onBack={() => navigateScene('lessons')}
                onGenerate={handleGenerate}
                isDemo={Boolean(user.isDemo)}
                maxAllowedModels={effectivePermissions.maxModels}
                allowCustomQuestions={effectivePermissions.allowCustomQuestions}
                maxQuestions={activeMaxQuestions}
              />
            )}

            {activeScene === 'preview' && (
              <PreviewExportScene
                lang={lang}
                activeGrade={user.activeGrade}
                models={examModels}
                pool={pool}
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
                onUpdateBaseQuestions={setBaseQuestions}
                onBack={() => navigateScene('counts')}
                onNotify={notify}
                isDemo={Boolean(user.isDemo)}
                permissions={effectivePermissions}
                usage={user.usage}
                onVerifyExport={verifyAndTrackExport}
              />
            )}

            {activeScene === 'custom' && !user.isDemo && effectivePermissions.allowCustomQuestions && (
              <CustomQuestionsScene
                lang={lang}
                questions={customQuestions}
                onSaveQuestion={async (q, idx) => {
                  const next =
                    idx !== null
                      ? customQuestions.map((item, i) => (i === idx ? q : item))
                      : [...customQuestions, q];
                  setCustomQuestions(next);
                  await saveCustomQuestions(user.username, next, user.isDemo, user.activeGrade);
                }}
                onDeleteQuestion={async (idx) => {
                  const next = customQuestions.filter((_, i) => i !== idx);
                  setCustomQuestions(next);
                  await saveCustomQuestions(user.username, next, user.isDemo, user.activeGrade);
                  notify(lang === 'ar' ? 'تم مسح السؤال.' : 'Custom question deleted.');
                }}
                onUseInExam={() => {
                  setIncludeCustom(true);
                  navigateScene('counts');
                }}
                onBack={() => navigateScene('units')}
              />
            )}

            {activeScene === 'history' && !user.isDemo && effectivePermissions.allowHistory && (
              <HistoryScene
                lang={lang}
                history={history}
                onLoadEntry={handleLoadHistory}
                onClearHistory={async () => {
                  await clearRemoteHistory(user.username, user.isDemo, user.activeGrade);
                  setHistory([]);
                  notify(lang === 'ar' ? 'تم مسح السجل.' : 'Exam history cleared.');
                }}
                onBack={() => navigateScene('units')}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}

export default App;
