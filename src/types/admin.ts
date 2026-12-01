import { GradeId } from './exam';

export type PlanTier = 'eco' | 'basic' | 'plus' | 'ultra' | 'custom';

export interface SubscriberPermissions {
  planTier: PlanTier;
  isSuspended: boolean;
  allowPdf: boolean;
  allowAnswerKey: boolean;
  allowWord: boolean;
  allowPptx: boolean;
  allowAiChat: boolean;
  allowCustomQuestions: boolean;
  allowHistory: boolean;
  maxModels: number; // 1..4
  maxDevices: number | null; // 1, 2, 3... or null for unlimited
  examMaxQuestions: number | null;
  revisionMaxQuestions: number | null;
  pdfMaxPagesPerFile: number | null;
  wordMaxPagesPerFile: number | null;
  pptxMaxSlidesPerFile: number | null;
  pdfMaxExports: number | null;
  wordMaxExports: number | null;
  pptxMaxExports: number | null;
}

export interface SubscriberUsage {
  pdfExportsCount: number;
  wordExportsCount: number;
  pptxExportsCount: number;
  lastExportAt?: string | null;
}

export const PLAN_TIER_PRESETS: Record<
  Exclude<PlanTier, 'custom'>,
  Omit<SubscriberPermissions, 'isSuspended'>
> = {
  eco: {
    planTier: 'eco',
    allowPdf: true,
    allowAnswerKey: false,
    allowWord: false,
    allowPptx: false,
    allowAiChat: false,
    allowCustomQuestions: false,
    allowHistory: false,
    maxModels: 1,
    maxDevices: 1,
    examMaxQuestions: 20,
    revisionMaxQuestions: 20,
    pdfMaxPagesPerFile: null,
    wordMaxPagesPerFile: null,
    pptxMaxSlidesPerFile: null,
    pdfMaxExports: null,
    wordMaxExports: null,
    pptxMaxExports: null,
  },
  basic: {
    planTier: 'basic',
    allowPdf: true,
    allowAnswerKey: true,
    allowWord: false,
    allowPptx: false,
    allowAiChat: false,
    allowCustomQuestions: false,
    allowHistory: false,
    maxModels: 2,
    maxDevices: 1,
    examMaxQuestions: 25,
    revisionMaxQuestions: 25,
    pdfMaxPagesPerFile: null,
    wordMaxPagesPerFile: null,
    pptxMaxSlidesPerFile: null,
    pdfMaxExports: null,
    wordMaxExports: null,
    pptxMaxExports: null,
  },
  plus: {
    planTier: 'plus',
    allowPdf: true,
    allowAnswerKey: true,
    allowWord: true,
    allowPptx: false,
    allowAiChat: false,
    allowCustomQuestions: false,
    allowHistory: true,
    maxModels: 4,
    maxDevices: 1,
    examMaxQuestions: 40,
    revisionMaxQuestions: 80,
    pdfMaxPagesPerFile: null,
    wordMaxPagesPerFile: null,
    pptxMaxSlidesPerFile: null,
    pdfMaxExports: null,
    wordMaxExports: null,
    pptxMaxExports: null,
  },
  ultra: {
    planTier: 'ultra',
    allowPdf: true,
    allowAnswerKey: true,
    allowWord: true,
    allowPptx: true,
    allowAiChat: true,
    allowCustomQuestions: true,
    allowHistory: true,
    maxModels: 4,
    maxDevices: 1,
    examMaxQuestions: 80,
    revisionMaxQuestions: 300,
    pdfMaxPagesPerFile: null,
    wordMaxPagesPerFile: null,
    pptxMaxSlidesPerFile: null,
    pdfMaxExports: null,
    wordMaxExports: null,
    pptxMaxExports: null,
  },
};

export interface PlanTierMeta {
  id: PlanTier;
  nameAr: string;
  nameEn: string;
  badgeAr: string;
  badgeEn: string;
  priceEgp?: number;
  summaryAr: string;
  summaryEn: string;
  highlightsAr: string[];
  highlightsEn: string[];
}

export const PLAN_TIER_META: PlanTierMeta[] = [
  {
    id: 'eco',
    nameAr: 'Eco',
    nameEn: 'Eco',
    badgeAr: 'الاقتصادية',
    badgeEn: 'Economy',
    priceEgp: 50,
    summaryAr: 'امتحان PDF فقط (بدون نموذج إجابة) · حتى 20 سؤال · نموذج واحد',
    summaryEn: 'PDF Only (No Answer Key) · Max 20 Qs · 1 Model',
    highlightsAr: [
      'تصدير PDF فقط (بدون نموذج إجابة)',
      'حد أقصى 20 سؤال · نموذج واحد فقط (A)',
      'تعديل الأسئلة متاح (بدون إضافة)',
      'بدون Word / PPTX / شات / سجل',
    ],
    highlightsEn: [
      'PDF only (No Answer Key)',
      'Max 20 Qs · 1 model only',
      'Edit questions allowed',
      'No Word, PPTX, AI Chat, or History',
    ],
  },
  {
    id: 'basic',
    nameAr: 'Basic',
    nameEn: 'Basic',
    badgeAr: 'الأساسي',
    badgeEn: 'Starter',
    priceEgp: 100,
    summaryAr: 'امتحان PDF + نموذج إجابة · حتى نموذجين · تعديل الأسئلة فقط',
    summaryEn: 'PDF + Answer Key · Up to 2 Models · Question Editing Only',
    highlightsAr: [
      'PDF + نموذج إجابة فقط',
      'حد أقصى 25 سؤال / امتحان · نموذجين (A و B)',
      'تعديل الأسئلة متاح (بدون إضافة)',
      'بدون Word / PPTX / شات / سجل',
    ],
    highlightsEn: [
      'PDF + Answer Key only',
      'Max 25 Qs / exam · Up to 2 models (A & B)',
      'Edit questions allowed',
      'No Word, PPTX, AI Chat, or History',
    ],
  },
  {
    id: 'plus',
    nameAr: 'Plus',
    nameEn: 'Plus',
    badgeAr: 'بلس',
    badgeEn: 'Standard',
    priceEgp: 200,
    summaryAr: 'PDF + Word · سجل الامتحانات · بدون بوربوينت أو إضافة أسئلة أو شات',
    summaryEn: 'PDF & Word · History · No PowerPoint, Custom Qs, or AI Chat',
    highlightsAr: [
      'PDF + Word (بدون PowerPoint)',
      '40 سؤال للامتحان · 80 للمراجعة',
      'سجل الامتحانات + تعديل الأسئلة متاح',
      'بدون إضافة أسئلة خاصة أو شات AI',
    ],
    highlightsEn: [
      'PDF & Word (No PowerPoint)',
      '40 Qs Exam · 80 Qs Revision',
      'History + Edit Questions allowed',
      'No Custom Qs or AI Chat',
    ],
  },
  {
    id: 'ultra',
    nameAr: 'Ultra',
    nameEn: 'Ultra',
    badgeAr: 'ألترا',
    badgeEn: 'Pro',
    priceEgp: 300,
    summaryAr: 'كل الميزات مفتوحة بما فيها شات AI · حتى 80 امتحان / 300 مراجعة',
    summaryEn: 'All Features + AI Chat · Up to 80 Exam / 300 Revision Qs',
    highlightsAr: [
      'كل الصلاحيات + شات الذكاء الاصطناعي',
      '80 سؤال للامتحان · 300 للمراجعة',
      'شامل PDF و Word و PowerPoint',
      'سجل + إضافة وتعديل الأسئلة',
    ],
    highlightsEn: [
      'All features + AI Chat',
      '80 Qs Exam · 300 Qs Revision',
      'PDF, Word & PowerPoint',
      'History + Custom & Edit Questions',
    ],
  },
  {
    id: 'custom',
    nameAr: 'Custom',
    nameEn: 'Custom',
    badgeAr: 'مخصص',
    badgeEn: 'Custom',
    summaryAr: 'تحكم يدوي كامل في كل الصلاحيات والحدود لكل مشترك',
    summaryEn: 'Full manual control over every toggle and limit',
    highlightsAr: [
      'تخصيص كل صلاحية على حدة',
      'تحديد عدد الأسئلة بحرية أو بدون حد',
      'تحديد حد الصفحات والشرائح',
      'تحديد عدد الأجهزة وإجمالي التصدير',
    ],
    highlightsEn: [
      'Toggle any feature individually',
      'Custom Exam & Revision question caps',
      'Custom page & slide limits',
      'Custom device limit & export quotas',
    ],
  },
];

export const DEFAULT_SUBSCRIBER_PERMISSIONS: SubscriberPermissions = {
  planTier: 'custom',
  isSuspended: false,
  allowPdf: true,
  allowAnswerKey: true,
  allowWord: true,
  allowPptx: true,
  allowAiChat: true,
  allowCustomQuestions: true,
  allowHistory: true,
  maxModels: 4,
  maxDevices: 1,
  examMaxQuestions: null,
  revisionMaxQuestions: null,
  pdfMaxPagesPerFile: null,
  wordMaxPagesPerFile: null,
  pptxMaxSlidesPerFile: null,
  pdfMaxExports: null,
  wordMaxExports: null,
  pptxMaxExports: null,
};

export interface SubscriberRecord {
  username: string;
  licenseKey: string;
  subscribedGrades: GradeId[];
  expiresAt: string | null;
  deviceId: string | null;
  boundDevices?: string[];
  lastUsed: string | null;
  createdAt: string | null;
  notes: string;
  source: 'unified' | 'legacy' | 'both';
  permissions: SubscriberPermissions;
  usage: SubscriberUsage;
}

export interface BankGradeSummary {
  grade: GradeId;
  unitsCount: number;
  conceptsCount: number;
  lessonsCount: number;
  questionsCount: number;
  lastUpdated: string | null;
  source: 'unified' | 'legacy' | 'empty';
}

export interface AdminActivityItem {
  grade: GradeId;
  userId: string;
  activityType: string;
  details: Record<string, unknown>;
  deviceId: string | null;
  licenseKey: string | null;
  createdAt: string;
}

export interface AdminOverviewData {
  totalSubscribers: number;
  activeSubscribers: number;
  expiredSubscribers: number;
  suspendedSubscribers: number;
  boundDevices: number;
  totalQuestions: number;
  totalExportsLogged: number;
  tierCounts: Record<PlanTier, number>;
  gradeSummaries: BankGradeSummary[];
  recentActivities: AdminActivityItem[];
  subscribersPerGrade: Record<GradeId, number>;
}
