import type { SubscriberPermissions, SubscriberUsage } from './admin';

export type UiLang = 'ar' | 'en';

export type GradeId = 'g4' | 'g5' | 'g6' | 'g7' | 'g8' | 'g9' | 'g10';

export interface GradeMeta {
  id: GradeId;
  shortLabel: string;
  labelEn: string;
  labelAr: string;
  defaultTitle: string;
  defaultRevisionTitle: string;
  filePrefix: string;
}

export const ALL_GRADES: GradeId[] = ['g4', 'g5', 'g6', 'g7', 'g8', 'g9', 'g10'];

export const GRADE_CONFIGS: Record<GradeId, GradeMeta> = {
  g4: {
    id: 'g4',
    shortLabel: 'G4',
    labelEn: 'Grade 4',
    labelAr: 'رابعة ابتدائي',
    defaultTitle: 'Grade 4 Science Examination',
    defaultRevisionTitle: 'Grade 4 Science — Revision Sheet',
    filePrefix: 'Grade4_Science',
  },
  g5: {
    id: 'g5',
    shortLabel: 'G5',
    labelEn: 'Grade 5',
    labelAr: 'خامسة ابتدائي',
    defaultTitle: 'Grade 5 Science Examination',
    defaultRevisionTitle: 'Grade 5 Science — Revision Sheet',
    filePrefix: 'Grade5_Science',
  },
  g6: {
    id: 'g6',
    shortLabel: 'G6',
    labelEn: 'Grade 6',
    labelAr: 'سادسة ابتدائي',
    defaultTitle: 'Grade 6 Science Examination',
    defaultRevisionTitle: 'Grade 6 Science — Revision Sheet',
    filePrefix: 'Grade6_Science',
  },
  g7: {
    id: 'g7',
    shortLabel: 'G7',
    labelEn: 'Prep 1',
    labelAr: 'أولى إعدادي',
    defaultTitle: 'Prep 1 Science Examination',
    defaultRevisionTitle: 'Prep 1 Science — Revision Sheet',
    filePrefix: 'Prep1_Science',
  },
  g8: {
    id: 'g8',
    shortLabel: 'G8',
    labelEn: 'Prep 2',
    labelAr: 'تانية إعدادي',
    defaultTitle: 'Prep 2 Science Examination',
    defaultRevisionTitle: 'Prep 2 Science — Revision Sheet',
    filePrefix: 'Prep2_Science',
  },
  g9: {
    id: 'g9',
    shortLabel: 'G9',
    labelEn: 'Prep 3',
    labelAr: 'تالتة إعدادي',
    defaultTitle: 'Prep 3 Science Examination',
    defaultRevisionTitle: 'Prep 3 Science — Revision Sheet',
    filePrefix: 'Prep3_Science',
  },
  g10: {
    id: 'g10',
    shortLabel: 'G10',
    labelEn: 'Sec 1',
    labelAr: 'أولى ثانوي',
    defaultTitle: 'Sec 1 Integrated Sciences Examination',
    defaultRevisionTitle: 'Sec 1 Integrated Sciences — Revision Sheet',
    filePrefix: 'Sec1_Science',
  },
};

export function isPrepGrade(grade?: GradeId | string | null): boolean {
  return grade === 'g7' || grade === 'g8' || grade === 'g9';
}

export type QuestionType =
  | 'choose'
  | 'Choose all'
  | '√ or X'
  | 'Complete'
  | 'Correct'
  | 'Give Reason'
  | 'What Happens'
  | 'Scientific Term'
  | 'Define'
  | 'What is meant by'
  | 'Compare'
  | 'Give an evidence'
  | 'Practical experiment'
  | 'Answer The Following'
  | 'Problems'
  | 'Look and answer';

export type Difficulty = 'Easy' | 'Medium' | 'Hard';

export type SceneId =
  | 'ai-chat'
  | 'units'
  | 'concepts'
  | 'lessons'
  | 'counts'
  | 'preview'
  | 'custom'
  | 'history';

export type EditionMode = 'exam' | 'revision';

export interface QuestionMeta {
  unit: string;
  concept: string;
  lesson: string;
}

export interface Question {
  id: string;
  type: QuestionType;
  difficulty?: Difficulty;
  question: string;
  answer: string;
  answers?: string[];
  options?: string[];
  image?: string;
  unit?: string;
  concept?: string;
  meta?: QuestionMeta;
  source?: 'bank' | 'custom';
  points?: number;
  createdAt?: string;
  lastModified?: string;
}

export type QuestionBank = Record<
  string,
  Record<string, Record<string, Omit<Question, 'meta' | 'source'>[]>>
>;

export type PptThemeId = 'midnight-dark' | 'academic-classic' | 'emerald-science';

export type PdfStyleId = 'modern-blue' | 'classic-academic' | 'editorial-minimal' | 'two-column-pro';

export interface ExamSettings {
  editionMode: EditionMode;
  title: string;
  subtitle: string;
  schoolName: string;
  teacherName: string;
  gradeLabel: string;
  duration: string;
  dateLabel: string;
  showStudentHeader: boolean;
  showAnswersInPreview: boolean;
  showDuration: boolean;
  showPoints: boolean;
  showDate: boolean;
  watermarkText: string;
  watermarkImage: string | null;
  watermarkOpacity: number;
  accentColor: string;
  fontSize: number;
  modelsCount: number;
  logoData: string | null;
  pptTheme: PptThemeId;
  pptAnswerPlacement: 'interleaved' | 'end';
  pdfStyle: PdfStyleId;
  maxPages: number | null;
  defaultPointsByType: Record<QuestionType, number>;
}

export interface ExamModel {
  modelLabel: string; // 'Standard Exam', 'Model A', 'Revision Sheet', etc.
  questions: Question[];
}

export interface PptSplitPart {
  id: string;
  name: string;
  lessonKeys: string[]; // format: `${unit}|||${concept}|||${lesson}`
  questionIds: string[]; // optional explicit override or fine-tuned IDs
}

export interface HistoryEntry {
  id: number;
  timestamp: string;
  date: string;
  totalQuestions: number;
  models: number;
  questionTypes: Partial<Record<QuestionType, number>>;
  units: string[];
  data: {
    generatedQuestions: Question[];
    selectedUnits: string[];
    selectedConcepts: Record<string, string[]>;
    selectedLessons: Record<string, Record<string, string[]>>;
    counts: Partial<Record<QuestionType, number>>;
  };
}

export interface UserSession {
  username: string;
  licenseKey: string;
  deviceId: string;
  isDemo?: boolean;
  allowedGrades: GradeId[];
  activeGrade: GradeId;
  lastLogin: string;
  permissions?: SubscriberPermissions;
  usage?: SubscriberUsage;
}

export const PPT_LOGO_URL =
  'https://yvwgbcmavsjfhnpaztwv.supabase.co/storage/v1/object/public/Storage/56464645564.png';

export const QUESTION_TYPE_ORDER: QuestionType[] = [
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

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  choose: 'Choose the Correct Answer',
  'Choose all': 'Choose All Correct Answers',
  '√ or X': 'True or False (√ / X)',
  Complete: 'Complete the Sentence',
  Correct: 'Correct the Underlined Word',
  'Give Reason': 'Give Reason',
  'What Happens': 'What Happens If',
  'Scientific Term': 'Write the Scientific Term',
  Define: 'Define',
  'What is meant by': 'What Is Meant By',
  Compare: 'Compare Between',
  'Give an evidence': 'Give an Evidence',
  'Practical experiment': 'Practical Experiment',
  'Answer The Following': 'Answer the Following',
  Problems: 'Solve the Following Problems',
  'Look and answer': 'Look and Answer',
};

export const DEFAULT_POINTS: Record<QuestionType, number> = {
  choose: 1,
  'Choose all': 2,
  '√ or X': 1,
  Complete: 1,
  Correct: 1,
  'Give Reason': 2,
  'What Happens': 2,
  'Scientific Term': 1,
  Define: 2,
  'What is meant by': 2,
  Compare: 2,
  'Give an evidence': 2,
  'Practical experiment': 3,
  'Answer The Following': 2,
  Problems: 3,
  'Look and answer': 2,
};

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  quickReplies?: string[];
  actionBadges?: string[];
  executionSteps?: string[];
  timestamp: string;
}

export interface AiExamSpec {
  title: string;
  subtitle: string;
  editionMode: EditionMode;
  modelsCount: number;
  duration: string;
  matchedUnits: string[];
  matchedConcepts: { unit: string; concept: string }[];
  matchedLessons: { unit: string; concept: string; lesson: string }[];
  selectedBankQuestionIds?: string[];
  countsByType: { type: QuestionType; count: number }[];
  supplementalQuestions?: {
    type: QuestionType;
    difficulty?: Difficulty;
    question: string;
    options?: string[];
    answer: string;
    answers?: string[];
    unit?: string;
    concept?: string;
    lesson?: string;
  }[];
}

export interface AiChatApiResponse {
  reply: string;
  readyToBuild: boolean;
  quickReplies: string[];
  examSpec?: AiExamSpec;
  verifiedQuestions?: Question[];
  actions?: AiAppActions;
}

export interface AiCustomQuestionInput {
  type: QuestionType | string;
  difficulty?: Difficulty | string;
  question: string;
  options?: string[];
  answer: string;
  answers?: string[];
  unit?: string;
  concept?: string;
}

export interface AiSettingsPatch {
  title?: string;
  subtitle?: string;
  schoolName?: string;
  teacherName?: string;
  gradeLabel?: string;
  duration?: string;
  dateLabel?: string;
  editionMode?: EditionMode;
  modelsCount?: number;
  showStudentHeader?: boolean;
  showAnswersInPreview?: boolean;
  showDuration?: boolean;
  showPoints?: boolean;
  showDate?: boolean;
  watermarkText?: string;
  accentColor?: string;
  fontSize?: number;
  pdfStyle?: PdfStyleId;
  maxPages?: number | null;
  pptTheme?: PptThemeId;
  pptAnswerPlacement?: 'interleaved' | 'end';
  pointsOverrides?: { type: QuestionType | string; points: number }[];
}

export interface AiAppActions {
  addCustomQuestions?: AiCustomQuestionInput[];
  deleteCustomQuestionQueries?: string[];
  settingsPatch?: AiSettingsPatch;
  exportFile?: {
    format: 'pdf' | 'docx' | 'pptx' | 'html_presentation';
    kind?: 'exam' | 'answer' | 'both';
  };
  navigateTo?: SceneId;
}

export interface AiExamDraft {
  title: string;
  subtitle: string;
  editionMode: EditionMode;
  modelsCount: number;
  duration: string;
  selectedUnits: string[];
  selectedConcepts: Record<string, string[]>;
  selectedLessons: Record<string, Record<string, string[]>>;
  counts: Record<QuestionType, number>;
  questions: Question[];
}
