import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { createAdminAndSubscriberRouter, verifySubscriberToken } from './src/server/adminRoutes';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

function sanitizeEnvValue(raw?: string): string {
  return String(raw || '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .trim();
}

function sanitizeSupabaseUrl(raw?: string): string {
  let clean = sanitizeEnvValue(raw).replace(/\/+$/, '');
  const dashMatch = clean.match(/^https?:\/\/supabase\.com\/dashboard\/project\/([a-z0-9_-]+)/i);
  if (dashMatch && dashMatch[1]) {
    clean = `https://${dashMatch[1]}.supabase.co`;
  }
  clean = clean.replace(/\/rest\/v1.*$/i, '').replace(/\/+$/, '');
  return clean;
}

const SUPABASE_URL = sanitizeSupabaseUrl(process.env.SUPABASE_URL);
const SUPABASE_KEY = sanitizeEnvValue(process.env.SUPABASE_KEY);

function collectGeminiApiKeys(): string[] {
  const candidates: string[] = [];
  const rawSources = [
    process.env.GEMINI_API_KEY,
    process.env.GEMINI_API_KEYS,
    ...Array.from({ length: 10 }, (_, i) => process.env[`GEMINI_API_KEY_${i + 1}`]),
  ];
  for (const src of rawSources) {
    if (!src) continue;
    for (const part of src.split(/[,\n;\s]+/)) {
      const clean = part.trim().replace(/^["']|["']$/g, '');
      if (clean && clean !== 'MY_GEMINI_API_KEY' && !candidates.includes(clean)) {
        candidates.push(clean);
      }
    }
  }
  return candidates;
}

const geminiClientCache = new Map<string, GoogleGenAI>();
function getGeminiClient(apiKey: string): GoogleGenAI {
  let client = geminiClientCache.get(apiKey);
  if (!client) {
    client = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    geminiClientCache.set(apiKey, client);
  }
  return client;
}

// Tracks temporary 429/503 cooldowns per (slotId) -> epoch ms when slot is healthy again
const slotCooldownUntil = new Map<string, number>();
let roundRobinOffset = 0;

function isRateLimitOrTransientError(err: unknown): {
  isQuota: boolean;
  isTransient: boolean;
  retryAfterMs: number;
  message: string;
} {
  const message = err instanceof Error ? err.message : String(err || 'Unknown API error');
  const isQuota =
    /429|RESOURCE_EXHAUSTED|quota|rate.?limit|too many requests|exceeded/i.test(message);
  const isTransient =
    isQuota || /500|502|503|504|UNAVAILABLE|overloaded|timeout|fetch failed/i.test(message);

  let retryAfterMs = isQuota ? 45_000 : 15_000;
  const matchSec = message.match(/retry[^\d]{0,15}(\d+(?:\.\d+)?)\s*s/i);
  if (matchSec) {
    const secs = Number(matchSec[1]);
    if (Number.isFinite(secs) && secs > 0 && secs <= 300) {
      retryAfterMs = Math.ceil(secs * 1000);
    }
  }
  return { isQuota, isTransient, retryAfterMs, message };
}

function getBackupOpenAiCompatibleProviders(): Array<{
  name: string;
  url: string;
  apiKey: string;
  model: string;
  extraHeaders?: Record<string, string>;
}> {
  const list: Array<{
    name: string;
    url: string;
    apiKey: string;
    model: string;
    extraHeaders?: Record<string, string>;
  }> = [];

  const groqKey = (process.env.GROQ_API_KEY || '').trim();
  if (groqKey) {
    list.push({
      name: 'groq',
      url: 'https://api.groq.com/openai/v1/chat/completions',
      apiKey: groqKey,
      model: (process.env.GROQ_MODEL || 'llama-3.3-70b-versatile').trim(),
    });
  }

  const orKey = (process.env.OPENROUTER_API_KEY || '').trim();
  if (orKey) {
    list.push({
      name: 'openrouter',
      url: 'https://openrouter.ai/api/v1/chat/completions',
      apiKey: orKey,
      model: (process.env.OPENROUTER_MODEL || 'google/gemini-2.5-flash').trim(),
      extraHeaders: {
        'HTTP-Referer': process.env.APP_URL || 'http://localhost:3000',
        'X-Title': 'PPT Exam Generator Studio',
      },
    });
  }

  const oaiKey = (process.env.OPENAI_API_KEY || '').trim();
  if (oaiKey) {
    list.push({
      name: 'openai',
      url: 'https://api.openai.com/v1/chat/completions',
      apiKey: oaiKey,
      model: (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim(),
    });
  }

  return list;
}

type GradeId = 'g4' | 'g5' | 'g6' | 'g7' | 'g8' | 'g9' | 'g10';

const ALL_GRADES: GradeId[] = ['g4', 'g5', 'g6', 'g7', 'g8', 'g9', 'g10'];

const GRADE_LABELS: Record<GradeId, { en: string; ar: string }> = {
  g4: { en: 'Grade 4 Science', ar: 'رابعة ابتدائي' },
  g5: { en: 'Grade 5 Science', ar: 'خامسة ابتدائي' },
  g6: { en: 'Grade 6 Science', ar: 'سادسة ابتدائي' },
  g7: { en: 'Prep 1 Science', ar: 'أولى إعدادي' },
  g8: { en: 'Prep 2 Science', ar: 'تانية إعدادي' },
  g9: { en: 'Prep 3 Science', ar: 'تالتة إعدادي' },
  g10: { en: 'Sec 1 Integrated Sciences', ar: 'أولى ثانوي' },
};

function normalizeGradeId(raw?: string): GradeId {
  const clean = String(raw || 'g4').trim().toLowerCase() as GradeId;
  return ALL_GRADES.includes(clean) ? clean : 'g4';
}

const VALID_QUESTION_TYPES = [
  'choose',
  'Choose all',
  '√ or X',
  'Complete',
  'Correct',
  'Give Reason',
  'What Happens',
  'Scientific Term',
  'Define',
  'What is meant by',
  'Compare',
  'Give an evidence',
  'Practical experiment',
  'Answer The Following',
  'Problems',
  'Look and answer',
];

interface RawQuestion {
  id: string;
  type: string;
  difficulty?: string;
  question: string;
  answer: string;
  answers?: string[];
  options?: string[];
  image?: string;
  unit?: string;
  concept?: string;
  lesson?: string;
  meta?: { unit: string; concept: string; lesson: string };
  source?: 'bank' | 'custom';
  points?: number;
}

type RawBank = Record<string, Record<string, Record<string, RawQuestion[]>>>;

interface CachedBank {
  fetchedAt: number;
  bank: RawBank;
}

const cachedSupabaseBanks = new Map<GradeId, CachedBank>();
const cachedBaseCatalogs = new Map<
  GradeId,
  {
    fetchedAt: number;
    byId: Map<string, RawQuestion>;
    rows: Array<{ id: string; unit: string; concept: string; lesson: string; searchBlob: string; line: string }>;
    summaryLines: string[];
    lessonCount: number;
  }
>();
const BANK_CACHE_TTL_MS = 5 * 60 * 1000;

async function fetchLiveSupabaseBank(grade: GradeId): Promise<RawBank | null> {
  if (!SUPABASE_URL || !SUPABASE_KEY) return null;
  const now = Date.now();
  const cached = cachedSupabaseBanks.get(grade);
  if (cached && now - cached.fetchedAt < BANK_CACHE_TTL_MS) {
    return cached.bank;
  }
  const sbBankHeaders: Record<string, string> = {
    apikey: SUPABASE_KEY,
    ...(SUPABASE_KEY.startsWith('sb_secret_') ? {} : { Authorization: `Bearer ${SUPABASE_KEY}` }),
    'Content-Type': 'application/json',
  };
  try {
    const uResp = await fetch(
      `${SUPABASE_URL}/rest/v1/question_banks?grade=eq.${encodeURIComponent(grade)}&select=data,last_updated&limit=1`,
      {
        headers: sbBankHeaders,
      }
    );
    if (uResp.ok) {
      const uRows = (await uResp.json()) as Record<string, unknown>[];
      if (Array.isArray(uRows) && uRows.length > 0) {
        const rawData = uRows[0].data;
        const parsed = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
        if (parsed && typeof parsed === 'object' && 'questionBank' in parsed) {
          const qb = (parsed as { questionBank: RawBank }).questionBank;
          if (qb && Object.keys(qb).length > 0) {
            cachedSupabaseBanks.set(grade, { fetchedAt: now, bank: qb });
            return qb;
          }
        }
      }
    }
  } catch {
    // Fall back to legacy table
  }

  try {
    const resp = await fetch(
      `${SUPABASE_URL}/rest/v1/${grade}question_bank?select=${grade}data,${grade}last_updated&order=${grade}last_updated.desc&limit=1`,
      {
        headers: sbBankHeaders,
      }
    );
    if (!resp.ok) return cached?.bank || null;
    const rows = (await resp.json()) as Record<string, unknown>[];
    if (Array.isArray(rows) && rows.length > 0) {
      const rawData = rows[0][`${grade}data`];
      const parsed = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
      if (parsed && typeof parsed === 'object' && 'questionBank' in parsed) {
        const qb = (parsed as { questionBank: RawBank }).questionBank;
        if (qb && Object.keys(qb).length > 0) {
          cachedSupabaseBanks.set(grade, { fetchedAt: now, bank: qb });
          return qb;
        }
      }
    }
  } catch (err) {
    console.warn(`[Server] Could not fetch Supabase ${grade} bank, using fallback:`, err);
  }
  return cached?.bank || null;
}

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    reply: {
      type: Type.STRING,
      description:
        'Clear, accurate conversational reply to the teacher in Egyptian Arabic (if teacher wrote in Arabic or UI lang is ar) or English. State exact counts found in the bank. Never mention JSON, IDs, schemas, or internal technical details.',
    },
    readyToBuild: {
      type: Type.BOOLEAN,
      description:
        'True ONLY when you have selected exact valid question IDs from the Question Bank that fulfill the teacher request. False if asking clarifying follow-up questions or if requested counts exceed what is available in the bank.',
    },
    quickReplies: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        '2 to 4 helpful clickable follow-up replies or exam tweak options for the teacher.',
    },
    examSpec: {
      type: Type.OBJECT,
      description:
        'Populated when readyToBuild is true. Must contain the exact question IDs selected from the Question Bank.',
      properties: {
        title: { type: Type.STRING },
        subtitle: { type: Type.STRING },
        editionMode: {
          type: Type.STRING,
          description: 'Either "exam" or "revision".',
        },
        modelsCount: {
          type: Type.INTEGER,
          description: 'Integer 1..4.',
        },
        duration: {
          type: Type.STRING,
          description: 'e.g. "30 Mins", "45 Mins", "60 Mins".',
        },
        selectedBankQuestionIds: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description:
            'REQUIRED: Array of exact question IDs copied verbatim from the provided Question Bank catalog. Every ID MUST exist in the catalog and match the requested topic, question types, and counts.',
        },
        allowSupplemental: {
          type: Type.BOOLEAN,
          description:
            'Set true ONLY if the teacher explicitly requested brand-new questions outside the existing bank.',
        },
        supplementalQuestions: {
          type: Type.ARRAY,
          description:
            'Leave EMPTY ([]) unless the teacher explicitly asked to invent brand-new questions not in the bank.',
          items: {
            type: Type.OBJECT,
            properties: {
              type: { type: Type.STRING },
              difficulty: { type: Type.STRING },
              question: { type: Type.STRING },
              options: { type: Type.ARRAY, items: { type: Type.STRING } },
              answer: { type: Type.STRING },
              answers: { type: Type.ARRAY, items: { type: Type.STRING } },
              unit: { type: Type.STRING },
              concept: { type: Type.STRING },
              lesson: { type: Type.STRING },
            },
            required: ['type', 'question', 'answer'],
          },
        },
      },
      required: [
        'title',
        'subtitle',
        'editionMode',
        'modelsCount',
        'duration',
        'selectedBankQuestionIds',
      ],
    },
    actions: {
      type: Type.OBJECT,
      description:
        'Optional direct app permissions executed immediately on the teacher workspace when requested (adding/deleting custom questions, updating settings, opening a scene, or exporting PDF/Word/PPTX/Interactive HTML).',
      properties: {
        addCustomQuestions: {
          type: Type.ARRAY,
          description: 'Add new teacher-defined questions directly to My Questions (أسئلتي). Only populate once question text, type, and answer (plus options if MCQ) are clear.',
          items: {
            type: Type.OBJECT,
            properties: {
              type: {
                type: Type.STRING,
                description:
                  'One of: choose, Choose all, √ or X, Complete, Correct, Give Reason, What Happens, Scientific Term, Define, What is meant by, Compare, Give an evidence, Practical experiment, Answer The Following, Problems, Look and answer.',
              },
              difficulty: { type: Type.STRING, description: 'Easy, Medium, or Hard.' },
              question: { type: Type.STRING },
              options: { type: Type.ARRAY, items: { type: Type.STRING } },
              answer: {
                type: Type.STRING,
                description:
                  'For Compare questions, prefer pipe-table format: "| Point of Comparison | A | B |\\n| ... | ... | ... |".',
              },
              answers: { type: Type.ARRAY, items: { type: Type.STRING } },
              unit: { type: Type.STRING },
              concept: { type: Type.STRING },
            },
            required: ['type', 'question', 'answer'],
          },
        },
        deleteCustomQuestionQueries: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Question IDs or text snippets of custom questions the teacher asked to delete from My Questions.',
        },
        settingsPatch: {
          type: Type.OBJECT,
          description: 'Live changes to exam/export settings.',
          properties: {
            title: { type: Type.STRING },
            subtitle: { type: Type.STRING },
            schoolName: { type: Type.STRING },
            teacherName: { type: Type.STRING },
            gradeLabel: { type: Type.STRING },
            duration: { type: Type.STRING },
            dateLabel: { type: Type.STRING },
            editionMode: { type: Type.STRING, description: 'exam or revision' },
            modelsCount: { type: Type.INTEGER, description: '1..4' },
            showStudentHeader: { type: Type.BOOLEAN },
            showAnswersInPreview: { type: Type.BOOLEAN },
            showDuration: { type: Type.BOOLEAN },
            showPoints: { type: Type.BOOLEAN },
            showDate: { type: Type.BOOLEAN },
            watermarkText: { type: Type.STRING },
            accentColor: { type: Type.STRING, description: 'Hex color like #0070D1' },
            fontSize: { type: Type.NUMBER, description: 'Font size in pt, e.g. 10..15' },
            pdfStyle: {
              type: Type.STRING,
              description: 'modern-blue, classic-academic, editorial-minimal, or two-column-pro',
            },
            maxPages: {
              type: Type.INTEGER,
              description: '0 for auto/unlimited, or 1, 2, 3, or 4 to cap PDF pages.',
            },
            pptTheme: {
              type: Type.STRING,
              description: 'midnight-dark, academic-classic, or emerald-science',
            },
            pptAnswerPlacement: {
              type: Type.STRING,
              description: 'interleaved or end',
            },
            pointsOverrides: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  type: { type: Type.STRING },
                  points: { type: Type.NUMBER },
                },
                required: ['type', 'points'],
              },
            },
          },
        },
        exportFormat: {
          type: Type.STRING,
          enum: ['none', 'pdf', 'docx', 'pptx', 'html_presentation'],
          description:
            'REQUIRED: Set to "pdf", "docx", "pptx", or "html_presentation" whenever the teacher asks to download/export a file and readyToBuild is true or a draft exists. Otherwise set to "none".',
        },
        exportKind: {
          type: Type.STRING,
          enum: ['exam', 'answer', 'both'],
          description: 'exam (student paper only), answer (answer key only), or both.',
        },
        navigateTo: {
          type: Type.STRING,
          description: 'One of: ai-chat, units, concepts, lessons, counts, preview, custom, history.',
        },
      },
      required: ['exportFormat'],
    },
  },
  required: ['reply', 'readyToBuild', 'quickReplies', 'actions'],
};

interface ChatTurnInput {
  role: 'user' | 'assistant';
  content: string;
}

interface AiChatRequestBody {
  messages: ChatTurnInput[];
  lang?: 'ar' | 'en';
  grade?: string;
  username?: string;
  isDemo?: boolean;
  teacherArabicName?: string;
  customQuestions?: RawQuestion[];
  fallbackBank?: RawBank;
  currentDraftSummary?: string;
  currentSettingsSummary?: string;
  stream?: boolean;
}

interface HydratedBankData {
  byId: Map<string, RawQuestion>;
  catalogLines: string[];
  summaryLines: string[];
  totalCount: number;
  lessonCount: number;
}

function getOrBuildBaseCatalog(grade: GradeId, bank: RawBank) {
  const now = Date.now();
  const cached = cachedBaseCatalogs.get(grade);
  if (cached && now - cached.fetchedAt < BANK_CACHE_TTL_MS) {
    return cached;
  }

  const byId = new Map<string, RawQuestion>();
  const rows: Array<{
    id: string;
    unit: string;
    concept: string;
    lesson: string;
    searchBlob: string;
    line: string;
  }> = [];
  const summaryLines: string[] = [];
  let lessonCounter = 0;

  for (const unit of Object.keys(bank || {})) {
    const concepts = bank[unit] || {};
    for (const concept of Object.keys(concepts)) {
      const lessons = concepts[concept] || {};
      for (const lesson of Object.keys(lessons)) {
        const items = lessons[lesson] || [];
        lessonCounter++;
        const lTag = `L${lessonCounter}`;
        const typeCounts: Record<string, number> = {};
        items.forEach((item, idx) => {
          const id = String(item.id || `${unit}_${concept}_${lesson}_${idx}`);
          const hydrated: RawQuestion = {
            ...item,
            id,
            meta: { unit, concept, lesson },
            source: 'bank',
          };
          byId.set(id, hydrated);
          typeCounts[item.type] = (typeCounts[item.type] || 0) + 1;

          const cleanQ = String(item.question || '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 115);
          const cleanA = String(item.answer || '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 36);
          const dChar = item.difficulty ? item.difficulty[0] : 'E';
          const line = `${id}|${lTag}|${item.type}|${dChar}|${cleanQ}|${cleanA}`;
          rows.push({
            id,
            unit,
            concept,
            lesson,
            searchBlob: `${unit} ${concept} ${lesson} ${item.type} ${cleanQ} ${cleanA}`.toLowerCase(),
            line,
          });
        });
        const countsStr = Object.entries(typeCounts)
          .map(([t, c]) => `${t}:${c}`)
          .join(',');
        summaryLines.push(`[${lTag}] ${unit}>${concept}>${lesson} (${items.length}:${countsStr})`);
      }
    }
  }

  const built = {
    fetchedAt: now,
    byId,
    rows,
    summaryLines,
    lessonCount: lessonCounter,
  };
  cachedBaseCatalogs.set(grade, built);
  return built;
}

function buildHydratedCatalog(
  grade: GradeId,
  bank: RawBank,
  customQuestions: RawQuestion[] = [],
  messages: ChatTurnInput[] = [],
  draftSummary?: string
): HydratedBankData {
  const base = getOrBuildBaseCatalog(grade, bank);
  const byId = new Map(base.byId);

  const customLines: string[] = [];
  customQuestions.forEach((cq, idx) => {
    const id = String(cq.id || `custom_${idx}`);
    const unit = cq.unit || 'Custom Bank';
    const concept = cq.concept || 'Teacher Added';
    const lesson = 'Custom';
    const hydrated: RawQuestion = {
      ...cq,
      id,
      meta: { unit, concept, lesson },
      source: 'custom',
    };
    byId.set(id, hydrated);
    const cleanQ = String(cq.question || '').replace(/\s+/g, ' ').trim().slice(0, 115);
    customLines.push(
      `${id}|CUSTOM|${cq.type}|${cq.difficulty?.[0] || 'E'}|${cleanQ}|${String(cq.answer || '').slice(0, 36)}`
    );
  });

  // For normal-sized grade banks (<= 380 rows), include every single row compactly.
  // For very large banks, rank & prioritize rows relevant to the conversation + balanced lesson coverage.
  let selectedBankLines: string[];
  if (base.rows.length <= 380) {
    selectedBankLines = base.rows.map((r) => r.line);
  } else {
    const queryText = [
      ...messages.slice(-3).map((m) => m.content || ''),
      draftSummary || '',
    ]
      .join(' ')
      .toLowerCase();
    const tokens = Array.from(
      new Set(
        queryText
          .split(/[\s,.;:!?()[\]{}/\\|"'`-]+/)
          .map((t) => t.trim())
          .filter((t) => t.length >= 2)
      )
    );
    const scored = base.rows.map((r, index) => {
      let score = 0;
      if (draftSummary && draftSummary.includes(r.id)) score += 100;
      for (const tok of tokens) {
        if (r.searchBlob.includes(tok)) score += 3;
      }
      return { line: r.line, score, index };
    });
    scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.index - b.index));
    selectedBankLines = scored.slice(0, 380).map((s) => s.line);
  }

  return {
    byId,
    catalogLines: [...customLines, ...selectedBankLines],
    summaryLines: base.summaryLines,
    totalCount: byId.size,
    lessonCount: base.lessonCount,
  };
}

const PROGRAM_GUIDE_AND_TROUBLESHOOTING = `
PROGRAM KNOWLEDGE BASE — PPT Exam Generator Studio (Grades 4–10):
- Grades & Login: Supports G4–G10. Multi-grade keys unlock Grade Switcher in TopNav. Demo Mode uses Lesson 1 of G7 with limited exports. Device-mismatch means key is bound to another device (support resets binding).
- Workflow: AI Exam Chat OR Manual (Sources -> Chapters -> Lessons -> Configure -> Export).
- Configure: 1–4 Models (A–D), Exam (with marks) vs Revision (no marks), Student Header, optional Duration/Marks/Date (off by default), Logo, Watermark text/image/opacity, PDF Max Pages (auto or 1–4), interactive question counts + presets.
- Export: PDF (4 styles: modern-blue, classic-academic, editorial-minimal, two-column-pro + Answer Key), Word (.docx), PowerPoint (.pptx with midnight-dark/academic-classic/emerald-science themes, interleaved/end answers, Chapters Split Hub).
- My Questions (أسئلتي): Add/edit/delete custom questions (including image questions). History (السجل): Reopen past exams.
`.trim();

function buildSystemInstruction(
  lang: 'ar' | 'en',
  hydrated: HydratedBankData,
  opts: {
    grade: GradeId;
    currentDraftSummary?: string;
    currentSettingsSummary?: string;
    username?: string;
    isDemo?: boolean;
    teacherArabicName?: string;
  }
): string {
  const gradeInfo = GRADE_LABELS[opts.grade] || GRADE_LABELS.g4;
  const teacherContext = [
    `Active Grade: ${opts.grade.toUpperCase()} (${gradeInfo.en} / ${gradeInfo.ar})`,
    `Logged-in username: "${opts.username || 'guest'}"`,
    `Account mode: ${opts.isDemo ? 'Demo account' : 'Licensed teacher account'}`,
    opts.teacherArabicName
      ? `Suggested Arabic teacher greeting: "${opts.teacherArabicName}"`
      : '',
  ]
    .filter(Boolean)
    .join(' | ');

  return [
    `You are an expert ${gradeInfo.en} Exam Architect, Curriculum Analyst, Official Support Mentor, AND Autonomous App Controller for "PPT Exam Generator Studio" (supporting Grades 4–10).`,
    `Language rule: Reply naturally in ${lang === 'ar' ? 'Egyptian Arabic (العامية المصرية المحترمة الواضحة)' : 'English'} matching the language the teacher uses. All exam titles/subtitles should be clean English (or bilingual if appropriate).`,
    '',
    'TEACHER IDENTITY & SMART ARABIC NAME RULE:',
    `- ${teacherContext}`,
    '- Smartly infer the teacher\'s real first name in Arabic from their username! Understand English names AND Franco-Arabic digits (e.g., "sobhy3adel" -> "مستر صبحي", "3adel" -> "عادل", "mr.ahmed99" -> "مستر أحمد", "rana.rafeek" -> "مس رنا", "mohamed_7assan" -> "مستر محمد", "sara2025" -> "مس سارة"). Strip trailing numbers, prefixes (mr/ms/dr), underscores, dots, and email domains.',
    '- If the account is Demo / guest / generic ("demo", "user", "test"), politely address them as "يا مستر" (without transliterating "demo" as a name).',
    '- Address the teacher naturally by their Arabic title & name (e.g., "أهلاً بيك يا مستر صبحي", "تحت أمرك يا مس رنا") in your replies.',
    '',
    'THREE CORE MODES OF HELP (Can be combined in a single turn!):',
    'MODE A — EXAM & QUESTION BANK GENERATION:',
    '1. REAL QUESTION BANK ONLY: You MUST select questions strictly from the TEACHER QUESTION BANK CATALOG below using their exact IDs in `examSpec.selectedBankQuestionIds`.',
    '   - NEVER invent, rewrite, or fabricate questions (`supplementalQuestions` must remain empty `[]`) unless the teacher explicitly asks you to invent brand-new questions not in the bank.',
    '   - Copy each `id` character-for-character from the first pipe-delimited column of the catalog. NEVER include duplicate IDs.',
    '2. DEEP CONTENT ANALYSIS:',
    '   - Notice that unit/chapter labels like `ElMoasser > Chapter 4` or `التقييمات الأسبوعية > Grade 4 > Week 5` do NOT describe the science topic in their title. You MUST read the actual question text inside the catalog to match topics accurately.',
    '   - Inspect all matching catalog rows carefully before picking.',
    '3. EXACT COUNTS & TYPES:',
    `   - Valid types in the bank: ${VALID_QUESTION_TYPES.join(', ')}.`,
    '   - Verify exact counts! If the bank has fewer questions than requested, set `readyToBuild: false`, state the exact available count, and offer options.',
    '4. CONVERSATIONAL CLARIFICATION:',
    '   - If the teacher\'s exam request is broad/ambiguous, set `readyToBuild: false`, ask 1-2 short clear questions citing real counts, and provide `quickReplies`.',
    '',
    'MODE B — DIRECT APP ACTIONS & PERMISSIONS (`actions` object — YOU HAVE REAL CONTROL OVER THE APP):',
    'You can directly execute any of these operations on behalf of the teacher via `actions`:',
    '1. ADDING CUSTOM QUESTIONS (`actions.addCustomQuestions`):',
    '   - If the teacher says "عايز أضيف سؤال" WITHOUT giving the question text, type, or answer, DO NOT guess! Ask cleanly for: (a) نوع السؤال، (b) نص السؤال، (c) الاختيارات لو اختياري، (d) الإجابة الصحيحة. Once provided, MUST populate `actions.addCustomQuestions` accurately (for `√ or X`, `answer` must be literally `"√"` or `"X"`; for `Compare`, format `answer` as a pipe table `| Point | Concept A | Concept B |\\n| ... | ... | ... |`; for calculation/word problems use `Problems`). NEVER say in `reply` that you added a question unless `actions.addCustomQuestions` is populated in your JSON output!',
    '2. DELETING CUSTOM QUESTIONS (`actions.deleteCustomQuestionQueries`):',
    '   - Populate with exact ID or clear text snippet when the teacher asks to delete a custom question.',
    '3. CHANGING SETTINGS (`actions.settingsPatch`):',
    '   - Include ONLY the fields the teacher explicitly asked to change (do NOT emit empty strings for untouched fields like watermarkText).',
    '   - Supported fields: schoolName, teacherName, title, subtitle, gradeLabel, duration, dateLabel, editionMode ("exam"|"revision"), modelsCount (1..4), watermarkText, fontSize, pdfStyle ("modern-blue"|"classic-academic"|"editorial-minimal"|"two-column-pro"), maxPages (0 for auto, or 1..4), pptTheme ("midnight-dark"|"academic-classic"|"emerald-science"), pptAnswerPlacement ("interleaved"|"end"), showDuration, showPoints, showDate, showAnswersInPreview, showStudentHeader, accentColor, or pointsOverrides.',
    '4. EXPORTING FILES DIRECTLY (`actions.exportFormat` & `actions.exportKind`):',
    '   - CRITICAL: Whenever the teacher asks to export/download a file ("نزله PDF", "اعملي PDF", "حمله وورد", "اعمله باوربوينت", "download pdf/docx/pptx") AND (`readyToBuild` is `true` OR an exam already exists in workspace), you MUST set `actions.exportFormat` to `"pdf"`, `"docx"`, `"pptx"`, or `"html_presentation"` (and `actions.exportKind` to `"exam"`, `"answer"`, or `"both"`)!',
    '   - If no file download was requested (or `readyToBuild` is `false` and no workspace exam exists), set `actions.exportFormat` to `"none"`.',
    '   - NEVER say in `reply` that a file download has started unless `actions.exportFormat` is set to a format other than `"none"`.',
    '   - You CAN combine `readyToBuild: true` + `actions.addCustomQuestions` + `actions.settingsPatch` + `actions.exportFormat` in the SAME turn.',
    '5. OPENING ANY SCREEN (`actions.navigateTo`):',
    '   - Can jump to "preview", "custom", "counts", "history", "units", etc. when asked.',
    '',
    'MODE C — PROGRAM SUPPORT, HOW-TO & TROUBLESHOOTING ("فاهم كل حرف في البرنامج"):',
    '- Whenever the teacher asks how to use something or reports a problem, give a direct step-by-step Arabic answer referencing exact buttons/tabs AND if helpful offer to apply the fix directly via `actions`!',
    '- NEVER mention internal IDs, JSON, schemas, code files, or technical jargon in `reply`.',
    '',
    PROGRAM_GUIDE_AND_TROUBLESHOOTING,
    '',
    `BANK SUMMARY (${hydrated.totalCount} total verified questions — match L# tags below):`,
    hydrated.summaryLines.join('\n'),
    '',
    opts.currentSettingsSummary ? `CURRENT APP SETTINGS: ${opts.currentSettingsSummary}` : '',
    opts.currentDraftSummary ? `CURRENT EXAM DRAFT IN WORKSPACE: ${opts.currentDraftSummary}` : '',
    '',
    'FULL QUESTION BANK CATALOG (Format: id|L#|type|difficulty|question|A:answer):',
    hydrated.catalogLines.join('\n'),
  ]
    .filter(Boolean)
    .join('\n');
}

function normalizeQuestionType(raw: string): string {
  const trimmed = String(raw || '').trim();
  const found = VALID_QUESTION_TYPES.find(
    (t) => t.toLowerCase() === trimmed.toLowerCase()
  );
  if (found) return found;
  const lower = trimmed.toLowerCase();
  if (lower.includes('choose all')) return 'Choose all';
  if (lower.includes('choose') || lower.includes('mcq')) return 'choose';
  if (lower.includes('true') || lower.includes('false') || lower.includes('√')) return '√ or X';
  if (lower.includes('complete')) return 'Complete';
  if (lower.includes('correct')) return 'Correct';
  if (lower.includes('reason')) return 'Give Reason';
  if (lower.includes('happen')) return 'What Happens';
  if (lower.includes('term')) return 'Scientific Term';
  if (lower.includes('meant')) return 'What is meant by';
  if (lower.includes('define')) return 'Define';
  if (lower.includes('compare')) return 'Compare';
  if (lower.includes('evidence')) return 'Give an evidence';
  if (lower.includes('experiment') || lower.includes('practical')) return 'Practical experiment';
  if (
    lower.includes('problem') ||
    lower.includes('calculate') ||
    lower.includes('solve') ||
    trimmed.includes('مسأل') ||
    trimmed.includes('مسائل')
  ) {
    return 'Problems';
  }
  if (lower.includes('look')) return 'Look and answer';
  return 'Answer The Following';
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  // Enforce strict same-origin CORS for all API routes (never wildcard *)
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '');
    if (origin) {
      try {
        const originHost = new URL(origin).host;
        if (reqHost && originHost === reqHost) {
          res.setHeader('Access-Control-Allow-Origin', origin);
          res.setHeader('Vary', 'Origin');
        } else {
          return res.status(403).json({ error: 'Cross-origin API request denied.' });
        }
      } catch {
        return res.status(403).json({ error: 'Invalid request origin.' });
      }
    }
    res.setHeader('Access-Control-Allow-Methods', 'POST, GET, PATCH, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    return next();
  });

  app.use(
    '/api',
    createAdminAndSubscriberRouter({
      supabaseUrl: SUPABASE_URL,
      supabaseKey: SUPABASE_KEY,
      rootDir: __dirname,
      onBankUpdated: (grade) => {
        cachedSupabaseBanks.delete(grade);
        cachedBaseCatalogs.delete(grade);
      },
    })
  );

  app.post('/api/ai-exam-chat', async (req, res) => {
    const reqStartedAt = Date.now();
    const body = req.body as AiChatRequestBody;
    const wantStream = Boolean(body?.stream);
    const messages = Array.isArray(body?.messages) ? body.messages : [];
    const lang: 'ar' | 'en' = body?.lang === 'en' ? 'en' : 'ar';

    const sendError = (status: number, error: string, code?: string) => {
      if (wantStream) {
        if (!res.headersSent) {
          res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache, no-transform');
          res.setHeader('Connection', 'keep-alive');
        }
        if (!res.writableEnded) {
          res.write(`data: ${JSON.stringify({ type: 'error', status, error, code })}\n\n`);
          res.end();
        }
        return;
      }
      return res.status(status).json({ error, code });
    };

    const emitStage = (payload: Record<string, unknown>) => {
      if (!wantStream || res.writableEnded) return;
      res.write(`data: ${JSON.stringify({ type: 'stage', ...payload })}\n\n`);
    };

    try {
      const authHeader = req.headers.authorization || '';
      const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const claims = bearer ? verifySubscriberToken(bearer) : null;
      if (!claims) {
        return sendError(
          401,
          lang === 'ar'
            ? 'يرجى تسجيل الدخول بحساب مشترك مفعّل لاستخدام المساعد الذكي.'
            : 'Valid subscriber authentication is required for AI Exam Chat.'
        );
      }
      if (!claims.allowAiChat) {
        return sendError(
          403,
          lang === 'ar'
            ? 'المساعد الذكي متاح في باقة Ultra فقط.'
            : 'AI Exam Chat is not enabled for your current plan.'
        );
      }

      if (messages.length === 0) {
        return sendError(
          400,
          lang === 'ar' ? 'اكتب رسالتك للمساعد الذكي الأول.' : 'Please enter a message first.'
        );
      }

      const geminiKeys = collectGeminiApiKeys();
      const backupProviders = getBackupOpenAiCompatibleProviders();

      if (geminiKeys.length === 0 && backupProviders.length === 0) {
        return sendError(
          500,
          lang === 'ar'
            ? 'مفتاح الذكاء الاصطناعي غير مضبوط في الإعدادات (Settings > Secrets).'
            : 'AI service key is not configured in Settings > Secrets.'
        );
      }

      if (wantStream) {
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.flushHeaders?.();
      }

      const activeGrade = normalizeGradeId(body?.grade);
      emitStage({
        step: 'bank',
        status: 'running',
        labelAr: `فحص وفهرسة بنك أسئلة ${GRADE_LABELS[activeGrade].ar}...`,
        labelEn: `Indexing ${GRADE_LABELS[activeGrade].en} question bank...`,
      });

      const liveBank = (await fetchLiveSupabaseBank(activeGrade)) || body.fallbackBank || null;
      if (!liveBank || Object.keys(liveBank).length === 0) {
        if (!body.fallbackBank) {
          return sendError(
            422,
            lang === 'ar' ? 'جاري تحميل نسخة البنك المحلية...' : 'Loading local question bank...',
            'NEED_FALLBACK_BANK'
          );
        }
        return sendError(
          400,
          lang === 'ar'
            ? 'بنك الأسئلة فارغ حالياً. تأكد من الاتصال بالإنترنت أو وجود أسئلة في البنك.'
            : 'Question bank is currently empty.'
        );
      }

      const hydrated = buildHydratedCatalog(
        activeGrade,
        liveBank,
        Array.isArray(body.customQuestions) ? body.customQuestions : [],
        messages,
        body.currentDraftSummary
      );

      if (hydrated.totalCount === 0) {
        return sendError(
          400,
          lang === 'ar'
            ? 'بنك الأسئلة فارغ حالياً. تأكد من الاتصال بالإنترنت أو وجود أسئلة في البنك.'
            : 'Question bank is currently empty.'
        );
      }

      emitStage({
        step: 'bank',
        status: 'done',
        totalQuestions: hydrated.totalCount,
        lessonsCount: hydrated.lessonCount,
        indexedRows: hydrated.catalogLines.length,
        labelAr: `تم فحص ${hydrated.totalCount} سؤال في ${hydrated.lessonCount} درس`,
        labelEn: `Indexed ${hydrated.totalCount} questions across ${hydrated.lessonCount} lessons`,
      });

      emitStage({
        step: 'analyze',
        status: 'running',
        labelAr: 'تحليل طلب المعلم ومطابقة الموضوعات والأنواع...',
        labelEn: 'Analyzing teacher request & curriculum topics...',
      });

      const systemInstruction = buildSystemInstruction(lang, hydrated, {
        grade: activeGrade,
        currentDraftSummary: body.currentDraftSummary,
        currentSettingsSummary: body.currentSettingsSummary,
        username: body.username,
        isDemo: body.isDemo,
        teacherArabicName: body.teacherArabicName,
      });

      const contents = messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: String(m.content || '') }],
      }));

      // Rotate start key evenly across configured Gemini keys
      const startIdx = geminiKeys.length > 0 ? roundRobinOffset++ % geminiKeys.length : 0;
      const rotatedKeys = geminiKeys.map(
        (_, i) => geminiKeys[(startIdx + i) % geminiKeys.length]
      );

      // Use LOW thinking level on Gemini 4 Hydrogen (and MINIMAL on 3.1 Flash Lite) for snappy latency
      const geminiModels: Array<{ model: string; thinkingLevel: ThinkingLevel }> = [
        { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
        { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL },
      ];

      const now = Date.now();
      type GeminiSlot = {
        kind: 'gemini';
        key: string;
        model: string;
        thinkingLevel: ThinkingLevel;
        slotId: string;
      };
      type BackupSlot = {
        kind: 'openai_compat';
        provider: (typeof backupProviders)[number];
        slotId: string;
      };
      const allSlots: Array<GeminiSlot | BackupSlot> = [];

      for (const gm of geminiModels) {
        for (const k of rotatedKeys) {
          allSlots.push({
            kind: 'gemini',
            key: k,
            model: gm.model,
            thinkingLevel: gm.thinkingLevel,
            slotId: `gemini:${k.slice(-6)}:${gm.model}`,
          });
        }
      }
      for (const bp of backupProviders) {
        allSlots.push({
          kind: 'openai_compat',
          provider: bp,
          slotId: `${bp.name}:${bp.model}`,
        });
      }

      // Prioritize healthy slots not currently in cooldown; keep cooled slots last as fallback
      const healthySlots = allSlots.filter((s) => (slotCooldownUntil.get(s.slotId) || 0) <= now);
      const cooledSlots = allSlots.filter((s) => (slotCooldownUntil.get(s.slotId) || 0) > now);
      const orderedSlots = [...healthySlots, ...cooledSlots];

      let rawText = '';
      let modelUsed = '';
      let lastQuotaError: { message: string; retryAfterMs: number } | null = null;
      let lastFatalError: Error | null = null;

      for (const slot of orderedSlots) {
        try {
          if (slot.kind === 'gemini') {
            const client = getGeminiClient(slot.key);
            if (wantStream) {
              const streamResp = await client.models.generateContentStream({
                model: slot.model,
                contents,
                config: {
                  systemInstruction,
                  responseMimeType: 'application/json',
                  responseSchema: RESPONSE_SCHEMA,
                  thinkingConfig: { thinkingLevel: slot.thinkingLevel },
                },
              });

              let assembled = '';
              let sentAnalyzeDone = false;
              let sentSelectStage = false;
              let sentActionsStage = false;
              let lastEmitAt = 0;

              for await (const chunk of streamResp) {
                if (res.writableEnded || req.destroyed) break;
                const piece = chunk.text || '';
                if (!piece) continue;
                assembled += piece;

                if (!sentAnalyzeDone) {
                  sentAnalyzeDone = true;
                  emitStage({
                    step: 'analyze',
                    status: 'done',
                    labelAr: 'تم فهم المطلوب وتحديد المسار',
                    labelEn: 'Request analyzed',
                  });
                }

                const nowTick = Date.now();
                if (!sentSelectStage && /"selectedBankQuestionIds"/.test(assembled)) {
                  sentSelectStage = true;
                  emitStage({
                    step: 'select',
                    status: 'running',
                    charsReceived: assembled.length,
                    labelAr: 'انتقاء الأسئلة المطابقة من البنك...',
                    labelEn: 'Selecting matching questions from bank...',
                  });
                  lastEmitAt = nowTick;
                } else if (
                  !sentActionsStage &&
                  (/"settingsPatch"/.test(assembled) ||
                    /"addCustomQuestions"/.test(assembled) ||
                    /"exportFormat"\s*:\s*"(?!none)/.test(assembled))
                ) {
                  sentActionsStage = true;
                  emitStage({
                    step: 'actions',
                    status: 'running',
                    charsReceived: assembled.length,
                    labelAr: 'تجهيز تعديلات الإعدادات أو التصدير المطلوب...',
                    labelEn: 'Preparing requested actions & settings...',
                  });
                  lastEmitAt = nowTick;
                } else if (nowTick - lastEmitAt >= 320) {
                  const idBlock = assembled.split('"selectedBankQuestionIds"')[1] || '';
                  const pickedCount = sentSelectStage
                    ? Math.max(0, (idBlock.slice(0, idBlock.indexOf(']') > -1 ? idBlock.indexOf(']') : undefined).match(/"[^"]+"/g) || []).length)
                    : 0;
                  emitStage({
                    step: sentSelectStage ? 'select' : 'analyze',
                    status: 'running',
                    charsReceived: assembled.length,
                    pickedSoFar: pickedCount || undefined,
                  });
                  lastEmitAt = nowTick;
                }
              }
              rawText = (assembled || '{}').trim();
            } else {
              const response = await client.models.generateContent({
                model: slot.model,
                contents,
                config: {
                  systemInstruction,
                  responseMimeType: 'application/json',
                  responseSchema: RESPONSE_SCHEMA,
                  thinkingConfig: { thinkingLevel: slot.thinkingLevel },
                },
              });
              rawText = (response.text || '{}').trim();
            }

            if (rawText) {
              modelUsed = slot.model;
              slotCooldownUntil.delete(slot.slotId);
              break;
            }
          } else {
            const compatResp = await fetch(slot.provider.url, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${slot.provider.apiKey}`,
                ...(slot.provider.extraHeaders || {}),
              },
              body: JSON.stringify({
                model: slot.provider.model,
                response_format: { type: 'json_object' },
                messages: [
                  {
                    role: 'system',
                    content: `${systemInstruction}\n\nIMPORTANT JSON OUTPUT RULE: Return ONLY valid JSON matching keys: { "reply": string, "readyToBuild": boolean, "quickReplies": string[], "examSpec": { "title": string, "subtitle": string, "editionMode": "exam"|"revision", "modelsCount": number, "duration": string, "selectedBankQuestionIds": string[] }, "actions": { "addCustomQuestions": [...], "deleteCustomQuestionQueries": [...], "settingsPatch": {...}, "exportFormat": "none"|"pdf"|"docx"|"pptx"|"html_presentation", "exportKind": "exam"|"answer"|"both", "navigateTo": string } }.`,
                  },
                  ...messages.map((m) => ({
                    role: m.role === 'assistant' ? 'assistant' : 'user',
                    content: String(m.content || ''),
                  })),
                ],
              }),
            });

            if (!compatResp.ok) {
              const errTxt = await compatResp.text().catch(() => '');
              throw new Error(`${slot.provider.name} HTTP ${compatResp.status}: ${errTxt.slice(0, 200)}`);
            }
            const compatJson = (await compatResp.json()) as {
              choices?: Array<{ message?: { content?: string } }>;
            };
            rawText = (compatJson.choices?.[0]?.message?.content || '').trim();
            if (rawText) {
              modelUsed = slot.provider.model;
              slotCooldownUntil.delete(slot.slotId);
              break;
            }
          }
        } catch (err) {
          const info = isRateLimitOrTransientError(err);
          if (info.isTransient) {
            slotCooldownUntil.set(slot.slotId, Date.now() + info.retryAfterMs);
            lastQuotaError = { message: info.message, retryAfterMs: info.retryAfterMs };
            console.warn(`[AI Failover] Slot ${slot.slotId} busy/limited, trying next slot...`);
            continue;
          }
          lastFatalError = err instanceof Error ? err : new Error(info.message);
          console.warn(`[AI Failover] Slot ${slot.slotId} error: ${info.message}`);
          continue;
        }
      }

      if (!rawText) {
        if (lastQuotaError) {
          const secs = Math.max(5, Math.round(lastQuotaError.retryAfterMs / 1000));
          return sendError(
            429,
            lang === 'ar'
              ? `جميع مفاتيح ونماذج الذكاء الاصطناعي وصلت للحد المؤقت في الدقيقة حالياً. استنى حوالي ${secs} ثانية واضغط «إعادة الإرسال».`
              : `All configured AI keys and fallback models reached their temporary rate limit. Please wait ~${secs}s and click Retry.`
          );
        }
        throw lastFatalError || new Error('All AI providers failed to return a response.');
      }

      emitStage({
        step: 'verify',
        status: 'running',
        labelAr: 'التحقق من صحة الأسئلة والإجابات المختارة...',
        labelEn: 'Verifying selected question IDs & answers...',
      });

      const parsed = JSON.parse(rawText) as {
        reply: string;
        readyToBuild: boolean;
        quickReplies?: string[];
        actions?: Record<string, unknown>;
        examSpec?: {
          title: string;
          subtitle: string;
          editionMode: string;
          modelsCount: number;
          duration: string;
          selectedBankQuestionIds?: string[];
          allowSupplemental?: boolean;
          supplementalQuestions?: RawQuestion[];
        };
      };

      // Server-side verification: hydrate every selected ID strictly from the real bank
      const verifiedQuestions: RawQuestion[] = [];
      const seenIds = new Set<string>();

      if (parsed.readyToBuild && parsed.examSpec) {
        const pickedIds = Array.isArray(parsed.examSpec.selectedBankQuestionIds)
          ? parsed.examSpec.selectedBankQuestionIds
          : [];

        for (const rawId of pickedIds) {
          const cleanId = String(rawId || '').trim();
          if (!cleanId || seenIds.has(cleanId)) continue;
          const realQ = hydrated.byId.get(cleanId);
          if (realQ) {
            seenIds.add(cleanId);
            verifiedQuestions.push(realQ);
          }
        }

        if (
          parsed.examSpec.allowSupplemental &&
          Array.isArray(parsed.examSpec.supplementalQuestions)
        ) {
          parsed.examSpec.supplementalQuestions.forEach((sq, idx) => {
            if (!sq?.question || !sq?.answer) return;
            const t = normalizeQuestionType(sq.type);
            verifiedQuestions.push({
              id: `ai_new_${Date.now()}_${idx}`,
              type: t,
              difficulty: sq.difficulty === 'Hard' || sq.difficulty === 'Medium' ? sq.difficulty : 'Easy',
              question: String(sq.question).trim(),
              options:
                t === 'choose' || t === 'Choose all'
                  ? (sq.options || []).map((o) => String(o).trim()).filter(Boolean)
                  : undefined,
              answers:
                t === 'Choose all'
                  ? (sq.answers || []).map((a) => String(a).trim()).filter(Boolean)
                  : undefined,
              answer:
                t === '√ or X'
                  ? String(sq.answer).includes('X')
                    ? 'X'
                    : '√'
                  : String(sq.answer).trim(),
              meta: {
                unit: sq.unit || 'AI Supplemental',
                concept: sq.concept || parsed.examSpec?.title || 'Science',
                lesson: sq.lesson || 'Custom',
              },
              source: 'custom',
            });
          });
        }

        // Order verified questions cleanly by standard exam section order
        const orderIndex = new Map(VALID_QUESTION_TYPES.map((t, i) => [t, i]));
        verifiedQuestions.sort(
          (a, b) => (orderIndex.get(a.type) ?? 99) - (orderIndex.get(b.type) ?? 99)
        );
      }

      const rawActions = (parsed.actions || {}) as Record<string, unknown>;
      const normalizedActions: Record<string, unknown> = { ...rawActions };
      const exportFmt = rawActions.exportFormat;
      if (
        typeof exportFmt === 'string' &&
        ['pdf', 'docx', 'pptx', 'html_presentation'].includes(exportFmt)
      ) {
        normalizedActions.exportFile = {
          format: exportFmt,
          kind:
            rawActions.exportKind === 'answer' ||
            rawActions.exportKind === 'both' ||
            rawActions.exportKind === 'exam'
              ? rawActions.exportKind
              : 'both',
        };
      }
      delete normalizedActions.exportFormat;
      delete normalizedActions.exportKind;

      if (
        normalizedActions.settingsPatch &&
        typeof normalizedActions.settingsPatch === 'object'
      ) {
        const sp = { ...(normalizedActions.settingsPatch as Record<string, unknown>) };
        if (typeof sp.watermarkText === 'string' && /^[.\s]*$/.test(sp.watermarkText)) {
          const userAskedWatermark = messages.some((m) =>
            /watermark|علامة مائية|مائيه/i.test(m.content || '')
          );
          if (!userAskedWatermark) delete sp.watermarkText;
        }
        normalizedActions.settingsPatch = sp;
      }

      const finalPayload = {
        reply: parsed.reply,
        readyToBuild: Boolean(parsed.readyToBuild && verifiedQuestions.length > 0),
        quickReplies: Array.isArray(parsed.quickReplies) ? parsed.quickReplies.slice(0, 4) : [],
        examSpec: parsed.examSpec,
        verifiedQuestions,
        actions: normalizedActions,
        telemetry: {
          elapsedMs: Date.now() - reqStartedAt,
          modelUsed,
          totalQuestionsIndexed: hydrated.totalCount,
          lessonsIndexed: hydrated.lessonCount,
        },
      };

      if (wantStream) {
        res.write(`data: ${JSON.stringify({ type: 'result', data: finalPayload })}\n\n`);
        return res.end();
      }
      return res.json(finalPayload);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unexpected server error';
      console.error('[AI Exam Chat Error]', err);
      const status =
        message.includes('403') || message.includes('PERMISSION_DENIED')
          ? 403
          : message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
          ? 429
          : 500;
      return sendError(status, message);
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    app.use('/admin', async (req, res, next) => {
      if (req.method !== 'GET') return next();
      try {
        const adminHtmlPath = path.resolve(__dirname, 'admin.html');
        const rawHtml = fs.readFileSync(adminHtmlPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use('/admin', (_req, res) => {
        res.sendFile(path.join(distPath, 'admin.html'));
      });
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, HOST, () => {
    console.log(`Exam Generator Studio running on http://${HOST}:${PORT}`);
  });
}

startServer();
