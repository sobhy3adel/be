import {
  ExamModel,
  QUESTION_TYPE_ORDER,
  Question,
  QuestionBank,
  QuestionType,
} from '../types/exam';

export function normalizeQuestionType(raw: string): QuestionType {
  const trimmed = String(raw || '').trim();
  const exact = QUESTION_TYPE_ORDER.find((t) => t.toLowerCase() === trimmed.toLowerCase());
  if (exact) return exact;
  const low = trimmed.toLowerCase();
  if (low.includes('choose all')) return 'Choose all';
  if (low === 'choose' || low.includes('mcq')) return 'choose';
  if (low.includes('√') || low.includes('true')) return '√ or X';
  if (low.includes('complete')) return 'Complete';
  if (low.includes('correct')) return 'Correct';
  if (low.includes('reason')) return 'Give Reason';
  if (low.includes('happen')) return 'What Happens';
  if (low.includes('term')) return 'Scientific Term';
  if (low.includes('meant by')) return 'What is meant by';
  if (low.includes('define')) return 'Define';
  if (low.includes('compare')) return 'Compare';
  if (low.includes('evidence')) return 'Give an evidence';
  if (low.includes('practical') || low.includes('experiment')) return 'Practical experiment';
  if (
    low.includes('problem') ||
    low.includes('calculate') ||
    low.includes('solve') ||
    raw.includes('مسائل') ||
    raw.includes('مسألة')
  ) {
    return 'Problems';
  }
  if (low.includes('look')) return 'Look and answer';
  return 'Answer The Following';
}

export function createZeroCounts(): Record<QuestionType, number> {
  return Object.fromEntries(QUESTION_TYPE_ORDER.map((t) => [t, 0])) as Record<
    QuestionType,
    number
  >;
}

export function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function getCorrectAnswersArray(q: Question): string[] {
  if (!q) return [];
  if (q.type === 'Choose all') {
    if (Array.isArray(q.answers) && q.answers.length > 0) return q.answers;
    if (typeof q.answer === 'string' && q.answer.length > 0) {
      return q.answer
        .split(' / ')
        .map((s) => s.trim())
        .filter(Boolean);
    }
    return [];
  }
  return [q.answer];
}

export function countQuestionsInUnit(bank: QuestionBank, unit: string): number {
  let count = 0;
  const concepts = bank[unit] || {};
  for (const c of Object.keys(concepts)) {
    const lessons = concepts[c] || {};
    for (const l of Object.keys(lessons)) {
      count += lessons[l].length;
    }
  }
  return count;
}

export function countQuestionsInConcept(
  bank: QuestionBank,
  unit: string,
  concept: string
): number {
  let count = 0;
  const lessons = bank[unit]?.[concept] || {};
  for (const l of Object.keys(lessons)) {
    count += lessons[l].length;
  }
  return count;
}

export function restrictBankToFirstLesson(bank: QuestionBank): QuestionBank {
  const firstUnit = Object.keys(bank || {})[0];
  if (!firstUnit) return {};
  const concepts = bank[firstUnit] || {};
  const firstConcept = Object.keys(concepts)[0];
  if (!firstConcept) return {};
  const lessons = concepts[firstConcept] || {};
  const firstLesson = Object.keys(lessons)[0];
  if (!firstLesson) return {};
  return {
    [firstUnit]: {
      [firstConcept]: {
        [firstLesson]: lessons[firstLesson] || [],
      },
    },
  };
}

export function collectFilteredQuestions(
  bank: QuestionBank,
  selectedUnits: Set<string>,
  selectedLessons: Map<string, Map<string, Set<string>>>,
  customQuestions: Question[],
  includeCustom: boolean
): Question[] {
  const list: Question[] = [];

  selectedUnits.forEach((unit) => {
    const conceptMap = selectedLessons.get(unit);
    if (!conceptMap) return;
    conceptMap.forEach((lessonSet, concept) => {
      lessonSet.forEach((lesson) => {
        const items = bank[unit]?.[concept]?.[lesson] || [];
        items.forEach((item) => {
          const normType = normalizeQuestionType(item.type);
          list.push({
            ...item,
            type: normType,
            meta: { unit, concept, lesson },
            source: 'bank',
          });
        });
      });
    });
  });

  if (includeCustom) {
    customQuestions.forEach((q) => {
      list.push({
        ...q,
        type: normalizeQuestionType(q.type),
        meta: {
          unit: q.unit || 'Custom Bank',
          concept: q.concept || 'Teacher Added',
          lesson: 'Custom',
        },
        source: 'custom',
      });
    });
  }

  return list;
}

export function computeAvailableByType(
  pool: Question[]
): Record<QuestionType, number> {
  const counts = createZeroCounts();
  pool.forEach((q) => {
    const t = normalizeQuestionType(q.type);
    if (t in counts) {
      if (t === 'Look and answer' && !q.image) return;
      counts[t]++;
    }
  });
  return counts;
}

export function generateExamQuestions(
  pool: Question[],
  countsByType: Record<QuestionType, number>,
  defaultPoints: Record<QuestionType, number>
): Question[] {
  const result: Question[] = [];
  const usedKeys = new Set<string>();

  QUESTION_TYPE_ORDER.forEach((type) => {
    const target = countsByType[type] || 0;
    if (target <= 0) return;
    let typePool = pool.filter((q) => q.type === type);
    if (type === 'Look and answer') {
      typePool = typePool.filter((q) => Boolean(q.image));
    }
    typePool = typePool.filter((q) => !usedKeys.has(q.id || q.question));
    const chosen = shuffleArray(typePool).slice(0, target);
    chosen.forEach((q) => {
      usedKeys.add(q.id || q.question);
      result.push({
        ...q,
        points: q.points ?? defaultPoints[type] ?? 1,
      });
    });
  });

  return result;
}

export function buildExamModels(
  baseQuestions: Question[],
  modelsCount: number
): ExamModel[] {
  const count = Math.max(1, Math.min(4, modelsCount));
  const letters = ['A', 'B', 'C', 'D'];
  const models: ExamModel[] = [];

  for (let m = 0; m < count; m++) {
    if (m === 0) {
      models.push({
        modelLabel: count === 1 ? 'Standard Exam' : `Model ${letters[m]}`,
        questions: baseQuestions.map((q) => ({ ...q })),
      });
    } else {
      const grouped = new Map<QuestionType, Question[]>();
      QUESTION_TYPE_ORDER.forEach((t) => grouped.set(t, []));
      baseQuestions.forEach((q) => {
        grouped.get(q.type)?.push(q);
      });

      const shuffledQuestions: Question[] = [];
      QUESTION_TYPE_ORDER.forEach((t) => {
        const group = shuffleArray(grouped.get(t) || []);
        group.forEach((q) => {
          if ((q.type === 'choose' || q.type === 'Choose all') && q.options && q.options.length > 1) {
            shuffledQuestions.push({
              ...q,
              options: shuffleArray(q.options),
            });
          } else {
            shuffledQuestions.push({ ...q });
          }
        });
      });

      models.push({
        modelLabel: `Model ${letters[m]}`,
        questions: shuffledQuestions,
      });
    }
  }

  return models;
}

export function computePresetCounts(
  preset: 'quick' | 'monthly' | 'midterm' | 'final',
  available: Record<QuestionType, number>
): Record<QuestionType, number> {
  const targetTotal =
    preset === 'quick' ? 10 : preset === 'monthly' ? 15 : preset === 'midterm' ? 25 : 40;

  const weights: Record<QuestionType, number> = {
    choose: 0.23,
    'Choose all': 0.06,
    '√ or X': 0.14,
    Complete: 0.12,
    Correct: 0.05,
    'Give Reason': 0.07,
    'What Happens': 0.06,
    'Scientific Term': 0.07,
    Define: 0.04,
    'What is meant by': 0.03,
    Compare: 0.03,
    'Give an evidence': 0.02,
    'Practical experiment': 0.02,
    'Answer The Following': 0.01,
    Problems: 0.03,
    'Look and answer': 0.02,
  };

  const result = createZeroCounts();

  let assigned = 0;
  QUESTION_TYPE_ORDER.forEach((type) => {
    const avail = available[type] || 0;
    if (avail === 0) return;
    const ideal = Math.round(targetTotal * weights[type]);
    const val = Math.min(avail, Math.max(avail > 0 && preset !== 'quick' ? 1 : 0, ideal));
    result[type] = val;
    assigned += val;
  });

  let guard = 0;
  while (assigned < targetTotal && guard < 100) {
    let added = false;
    for (const type of QUESTION_TYPE_ORDER) {
      if (assigned >= targetTotal) break;
      if (result[type] < (available[type] || 0)) {
        result[type]++;
        assigned++;
        added = true;
      }
    }
    if (!added) break;
    guard++;
  }

  while (assigned > targetTotal && guard < 200) {
    let removed = false;
    for (const type of [...QUESTION_TYPE_ORDER].reverse()) {
      if (assigned <= targetTotal) break;
      if (result[type] > 0) {
        result[type]--;
        assigned--;
        removed = true;
      }
    }
    if (!removed) break;
    guard++;
  }

  return result;
}
