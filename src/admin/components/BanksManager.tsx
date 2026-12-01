import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Edit3,
  FileCode2,
  FolderPlus,
  Image as ImageIcon,
  Plus,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { BankGradeSummary } from '../../types/admin';
import {
  ALL_GRADES,
  Difficulty,
  GRADE_CONFIGS,
  GradeId,
  isPrepGrade,
  QUESTION_TYPE_LABELS,
  QUESTION_TYPE_ORDER,
  Question,
  QuestionBank,
  QuestionType,
} from '../../types/exam';
import { adminApi } from '../adminApi';
import { CompareAnswerTable, CompareTableEditor } from '../../components/CompareAnswerVisual';

interface BanksManagerProps {
  lang: 'ar' | 'en';
  gradeSummaries: BankGradeSummary[];
  onBankSaved: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onUnauthorized: () => void;
}

type RawBankItem = Omit<Question, 'meta' | 'source'>;

function deepCloneBank(b: QuestionBank): QuestionBank {
  return JSON.parse(JSON.stringify(b || {})) as QuestionBank;
}

function mergeBankTrees(target: QuestionBank, incoming: QuestionBank): QuestionBank {
  const next = deepCloneBank(target);
  for (const unit of Object.keys(incoming || {})) {
    if (!next[unit]) next[unit] = {};
    const concepts = incoming[unit] || {};
    for (const concept of Object.keys(concepts)) {
      if (!next[unit][concept]) next[unit][concept] = {};
      const lessons = concepts[concept] || {};
      for (const lesson of Object.keys(lessons)) {
        const list = Array.isArray(lessons[lesson]) ? lessons[lesson] : [];
        const existing = next[unit][concept][lesson] || [];
        const byId = new Map<string, RawBankItem>();
        existing.forEach((q) => byId.set(String(q.id), q));
        list.forEach((q) => {
          const id = String(q.id || `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
          byId.set(id, { ...q, id });
        });
        next[unit][concept][lesson] = Array.from(byId.values());
      }
    }
  }
  return next;
}

const ALL_QUESTION_TYPES_SAMPLE_TEMPLATE = {
  subtitle: 'Science Bank — Complete 16 Question Types Template',
  questionBank: {
    'Unit 1: Matter & Energy': {
      'Concept 1: Exploring Science': {
        'Lesson 1: All Question Types Template': [
          {
            id: 'tpl_choose_1',
            type: 'choose',
            difficulty: 'Easy',
            question: 'All of the following are forms of energy, except ......',
            options: ['light', 'sound', 'air', 'heat'],
            answer: 'air',
          },
          {
            id: 'tpl_choose_all_2',
            type: 'Choose all',
            difficulty: 'Medium',
            question: 'Which of the following are states of matter? (Choose all correct answers)',
            options: ['Solid', 'Sound', 'Liquid', 'Gas', 'Light'],
            answers: ['Solid', 'Liquid', 'Gas'],
            answer: 'Solid / Liquid / Gas',
          },
          {
            id: 'tpl_tf_3',
            type: '√ or X',
            difficulty: 'Easy',
            question: 'Matter has mass and takes up space.',
            answer: '√',
          },
          {
            id: 'tpl_complete_4',
            type: 'Complete',
            difficulty: 'Easy',
            question: 'The unit used to measure mass is ...... while length is measured in ......',
            answer: 'gram (or kilogram) / centimeter (or meter)',
          },
          {
            id: 'tpl_correct_5',
            type: 'Correct',
            difficulty: 'Medium',
            question: 'Sound energy is a form of <u>matter</u>.',
            answer: 'energy',
          },
          {
            id: 'tpl_give_reason_6',
            type: 'Give Reason',
            difficulty: 'Medium',
            question: 'Air is considered a matter.',
            answer: 'Because air has mass and volume (takes up space).',
          },
          {
            id: 'tpl_what_happens_7',
            type: 'What Happens',
            difficulty: 'Medium',
            question: 'Water is heated to 100°C.',
            answer: 'It boils and changes from liquid state into water vapor (gas).',
          },
          {
            id: 'tpl_sci_term_8',
            type: 'Scientific Term',
            difficulty: 'Easy',
            question: 'Anything that has mass and occupies space.',
            answer: 'Matter',
          },
          {
            id: 'tpl_define_9',
            type: 'Define',
            difficulty: 'Easy',
            question: 'Density',
            answer: 'It is the mass of a unit volume of a substance (Mass / Volume).',
          },
          {
            id: 'tpl_what_meant_10',
            type: 'What is meant by',
            difficulty: 'Hard',
            question: 'The density of water is 1 g/cm³.',
            answer: 'This means that the mass of 1 cm³ of pure water equals 1 gram.',
          },
          {
            id: 'tpl_compare_11',
            type: 'Compare',
            difficulty: 'Medium',
            question: 'Compare between Solid matter and Gas matter (in terms of shape and volume).',
            answer: '| Point of Comparison | Solid Matter | Gas Matter |\n| Shape | Definite shape | Indefinite shape |\n| Volume | Definite volume | Indefinite volume |',
          },
          {
            id: 'tpl_evidence_12',
            type: 'Give an evidence',
            difficulty: 'Medium',
            question: 'Air has mass.',
            answer: 'An inflated balloon weighs more on a sensitive balance than an empty balloon.',
          },
          {
            id: 'tpl_experiment_13',
            type: 'Practical experiment',
            difficulty: 'Hard',
            question: 'Explain how to measure the volume of an irregular solid stone using a graduated cylinder.',
            answer: 'Record initial water volume (V1), submerge the stone, record new volume (V2). Stone volume = V2 - V1.',
          },
          {
            id: 'tpl_answer_following_14',
            type: 'Answer The Following',
            difficulty: 'Medium',
            question: 'Mention two adaptations that help desert animals survive high temperatures.',
            answer: '1. Nocturnal activity at night. 2. Living in cool underground burrows during the day.',
          },
          {
            id: 'tpl_problems_15',
            type: 'Problems',
            difficulty: 'Hard',
            question: 'Calculate the density of an iron block whose mass is 156 g and volume is 20 cm³.',
            answer: 'Given: Mass (m) = 156 g, Volume (V) = 20 cm³\nFormula: Density (D) = m / V\nSolution: D = 156 / 20 = 7.8 g/cm³',
          },
          {
            id: 'tpl_look_answer_16',
            type: 'Look and answer',
            difficulty: 'Medium',
            question: 'Observe the opposite figure of the graduated cylinder and identify what it measures.',
            image: 'https://example.com/graduated-cylinder.png',
            answer: 'It measures the volume of liquids and irregular solids.',
          },
        ],
      },
    },
  },
};

export const BanksManager: React.FC<BanksManagerProps> = ({
  lang,
  gradeSummaries,
  onBankSaved,
  onNotify,
  onUnauthorized,
}) => {
  const [selectedGrade, setSelectedGrade] = useState<GradeId>('g4');
  const isPrep = isPrepGrade(selectedGrade);
  const [bank, setBank] = useState<QuestionBank>({});
  const [subtitle, setSubtitle] = useState('');
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  // Navigation filters
  const [selectedUnit, setSelectedUnit] = useState<string>('');
  const [selectedConcept, setSelectedConcept] = useState<string>('');
  const [selectedLesson, setSelectedLesson] = useState<string>('');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');

  // Modals
  const [nodeModalOpen, setNodeModalOpen] = useState(false);
  const [newUnitName, setNewUnitName] = useState('');
  const [newConceptName, setNewConceptName] = useState('');
  const [newLessonName, setNewLessonName] = useState('');

  const [qModalOpen, setQModalOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [qType, setQType] = useState<QuestionType>('choose');
  const [qDifficulty, setQDifficulty] = useState<Difficulty>('Easy');
  const [qText, setQText] = useState('');
  const [qOptionsText, setQOptionsText] = useState('');
  const [qAnswer, setQAnswer] = useState('');
  const [qImage, setQImage] = useState('');

  const [pendingImportBank, setPendingImportBank] = useState<{
    bank: QuestionBank;
    subtitle?: string;
    totalCount: number;
  } | null>(null);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [templateCopied, setTemplateCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadGradeBank = async (grade: GradeId) => {
    setLoading(true);
    try {
      const res = await adminApi.getBank(grade, onUnauthorized);
      setBank(res.bank || {});
      setSubtitle(res.subtitle || `${GRADE_CONFIGS[grade].labelEn} Science`);
      setLastUpdated(res.lastUpdated);
      setDirty(false);

      const units = Object.keys(res.bank || {});
      const u = units[0] || '';
      const concepts = u ? Object.keys(res.bank[u] || {}) : [];
      const c = concepts[0] || '';
      const lessons = u && c ? Object.keys(res.bank[u][c] || {}) : [];
      const l = lessons[0] || '';
      setSelectedUnit(u);
      setSelectedConcept(c);
      setSelectedLesson(l);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load bank', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadGradeBank(selectedGrade);
  }, [selectedGrade]);

  const units = useMemo(() => Object.keys(bank || {}), [bank]);
  const concepts = useMemo(
    () => (selectedUnit && bank[selectedUnit] ? Object.keys(bank[selectedUnit]) : []),
    [bank, selectedUnit]
  );
  const lessons = useMemo(
    () =>
      selectedUnit && selectedConcept && bank[selectedUnit]?.[selectedConcept]
        ? Object.keys(bank[selectedUnit][selectedConcept])
        : [],
    [bank, selectedUnit, selectedConcept]
  );

  const handleUnitChange = (u: string) => {
    setSelectedUnit(u);
    const cs = u && bank[u] ? Object.keys(bank[u]) : [];
    const c = cs[0] || '';
    setSelectedConcept(c);
    const ls = u && c && bank[u]?.[c] ? Object.keys(bank[u][c]) : [];
    setSelectedLesson(ls[0] || '');
  };

  const handleConceptChange = (c: string) => {
    setSelectedConcept(c);
    const ls = selectedUnit && c && bank[selectedUnit]?.[c] ? Object.keys(bank[selectedUnit][c]) : [];
    setSelectedLesson(ls[0] || '');
  };

  const lessonQuestions: RawBankItem[] = useMemo(() => {
    if (!selectedUnit || !selectedConcept || !selectedLesson) return [];
    const arr = bank[selectedUnit]?.[selectedConcept]?.[selectedLesson];
    return Array.isArray(arr) ? arr : [];
  }, [bank, selectedUnit, selectedConcept, selectedLesson]);

  const filteredQuestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lessonQuestions
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => {
        if (typeFilter !== 'all' && item.type !== typeFilter) return false;
        if (!q) return true;
        return (
          String(item.question || '').toLowerCase().includes(q) ||
          String(item.answer || '').toLowerCase().includes(q) ||
          String(item.type || '').toLowerCase().includes(q)
        );
      });
  }, [lessonQuestions, search, typeFilter]);

  const totalGradeQuestions = useMemo(() => {
    let total = 0;
    for (const u of Object.keys(bank || {})) {
      for (const c of Object.keys(bank[u] || {})) {
        for (const l of Object.keys(bank[u][c] || {})) {
          const arr = bank[u][c][l];
          if (Array.isArray(arr)) total += arr.length;
        }
      }
    }
    return total;
  }, [bank]);

  const handleSaveToCloud = async () => {
    setSaving(true);
    try {
      const res = await adminApi.saveBank(selectedGrade, bank, subtitle, onUnauthorized);
      setLastUpdated(res.lastUpdated);
      setDirty(false);
      onNotify(
        lang === 'ar'
          ? `تم حفظ ونشر بنك ${GRADE_CONFIGS[selectedGrade].shortLabel} (${res.questionsCount} سؤال) بنجاح.`
          : `Saved ${GRADE_CONFIGS[selectedGrade].shortLabel} bank (${res.questionsCount} questions).`,
        'success'
      );
      await onBankSaved();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save bank', 'error');
    } finally {
      setSaving(false);
    }
  };

  const openAddNodeModal = () => {
    setNewUnitName(selectedUnit || 'ElMoasser');
    setNewConceptName(selectedConcept || (isPrep ? 'Unit 1' : 'Chapter 1'));
    setNewLessonName('');
    setNodeModalOpen(true);
  };

  const handleAddHierarchyNode = (e: React.FormEvent) => {
    e.preventDefault();
    const u = newUnitName.trim();
    const c = newConceptName.trim();
    const l = newLessonName.trim();
    if (!u || !c || !l) return;

    const next = deepCloneBank(bank);
    if (!next[u]) next[u] = {};
    if (!next[u][c]) next[u][c] = {};
    if (!next[u][c][l]) next[u][c][l] = [];

    setBank(next);
    setSelectedUnit(u);
    setSelectedConcept(c);
    setSelectedLesson(l);
    setDirty(true);
    setNodeModalOpen(false);
  };

  const openAddQuestion = () => {
    if (!selectedUnit || !selectedConcept || !selectedLesson) {
      openAddNodeModal();
      return;
    }
    setEditingIndex(null);
    setQType('choose');
    setQDifficulty('Easy');
    setQText('');
    setQOptionsText('Option A\nOption B\nOption C\nOption D');
    setQAnswer('');
    setQImage('');
    setQModalOpen(true);
  };

  const openEditQuestion = (item: RawBankItem, idx: number) => {
    setEditingIndex(idx);
    setQType((item.type as QuestionType) || 'choose');
    setQDifficulty((item.difficulty as Difficulty) || 'Easy');
    setQText(item.question || '');
    setQOptionsText(Array.isArray(item.options) ? item.options.join('\n') : '');
    setQAnswer(
      item.type === 'Choose all' && Array.isArray(item.answers) && item.answers.length > 0
        ? item.answers.join(', ')
        : item.answer || ''
    );
    setQImage(item.image || '');
    setQModalOpen(true);
  };

  const handleSaveQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUnit || !selectedConcept || !selectedLesson) return;
    const cleanQ = qText.trim();
    const cleanA = qAnswer.trim();
    if (!cleanQ || !cleanA) {
      onNotify(
        lang === 'ar' ? 'نص السؤال والإجابة مطلوبان.' : 'Question and answer are required.',
        'error'
      );
      return;
    }

    const opts =
      qType === 'choose' || qType === 'Choose all'
        ? qOptionsText
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;

    const item: RawBankItem = {
      id:
        editingIndex !== null && lessonQuestions[editingIndex]?.id
          ? lessonQuestions[editingIndex].id
          : `${selectedGrade}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: qType,
      difficulty: qDifficulty,
      question: cleanQ,
      answer: qType === '√ or X' ? (cleanA.includes('X') ? 'X' : '√') : cleanA,
      ...(opts ? { options: opts } : {}),
      ...(qType === 'Choose all'
        ? {
            answers: cleanA
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
          }
        : {}),
      ...(qImage.trim() ? { image: qImage.trim() } : {}),
    };

    const next = deepCloneBank(bank);
    const arr = [...(next[selectedUnit]?.[selectedConcept]?.[selectedLesson] || [])];
    if (editingIndex !== null) {
      arr[editingIndex] = item;
    } else {
      arr.unshift(item);
    }
    next[selectedUnit][selectedConcept][selectedLesson] = arr;
    setBank(next);
    setDirty(true);
    setQModalOpen(false);
  };

  const handleDeleteQuestion = (idx: number) => {
    if (!selectedUnit || !selectedConcept || !selectedLesson) return;
    const next = deepCloneBank(bank);
    const arr = [...(next[selectedUnit]?.[selectedConcept]?.[selectedLesson] || [])];
    arr.splice(idx, 1);
    next[selectedUnit][selectedConcept][selectedLesson] = arr;
    setBank(next);
    setDirty(true);
  };

  const handleExportJson = () => {
    const blob = new Blob(
      [JSON.stringify({ grade: selectedGrade, subtitle, questionBank: bank }, null, 2)],
      { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedGrade}_question_bank_backup.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const rawQb = (
        parsed && typeof parsed === 'object' && 'questionBank' in parsed
          ? parsed.questionBank
          : parsed
      ) as QuestionBank;

      if (!rawQb || typeof rawQb !== 'object' || Array.isArray(rawQb)) {
        throw new Error('Invalid JSON structure');
      }

      let count = 0;
      for (const u of Object.keys(rawQb)) {
        for (const c of Object.keys(rawQb[u] || {})) {
          for (const l of Object.keys(rawQb[u][c] || {})) {
            if (Array.isArray(rawQb[u][c][l])) count += rawQb[u][c][l].length;
          }
        }
      }

      setPendingImportBank({
        bank: rawQb,
        subtitle: typeof parsed.subtitle === 'string' ? parsed.subtitle : undefined,
        totalCount: count,
      });
    } catch {
      onNotify(
        lang === 'ar'
          ? 'ملف JSON غير صالح. تأكد من تنسيق بنك الأسئلة.'
          : 'Invalid JSON file format.',
        'error'
      );
    }
  };

  const applyPendingImport = (mode: 'merge' | 'replace') => {
    if (!pendingImportBank) return;
    const nextBank =
      mode === 'merge' ? mergeBankTrees(bank, pendingImportBank.bank) : pendingImportBank.bank;
    setBank(nextBank);
    if (pendingImportBank.subtitle) setSubtitle(pendingImportBank.subtitle);
    const unitsList = Object.keys(nextBank);
    const u = unitsList[0] || '';
    const cs = u ? Object.keys(nextBank[u] || {}) : [];
    const c = cs[0] || '';
    const ls = u && c ? Object.keys(nextBank[u][c] || {}) : [];
    setSelectedUnit(u);
    setSelectedConcept(c);
    setSelectedLesson(ls[0] || '');
    setDirty(true);
    setPendingImportBank(null);
    onNotify(
      lang === 'ar'
        ? 'تم تحميل الأسئلة. اضغط "حفظ ونشر للبنك" لاعتمادها على السيرفر.'
        : 'Imported into editor. Click Save & Publish to apply.',
      'success'
    );
  };

  const handleImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setQImage(reader.result);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-5">
      {/* Grade Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 bg-white dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 rounded-xl p-1">
          {ALL_GRADES.map((g) => {
            const summary = gradeSummaries.find((s) => s.grade === g);
            return (
              <button
                key={g}
                type="button"
                onClick={() => setSelectedGrade(g)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  selectedGrade === g
                    ? 'bg-[#0070D1] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                {GRADE_CONFIGS[g].shortLabel}
                {summary ? (
                  <span className="font-mono opacity-80 ms-1">({summary.questionsCount})</span>
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => setTemplateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#0070D1]/35 bg-[#0070D1]/8 text-[#0070D1] dark:text-[#38BDF8] hover:bg-[#0070D1]/15 px-3 py-2 text-xs font-semibold cursor-pointer"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            {lang === 'ar' ? 'نموذج JSON (16 نوع)' : 'JSON Template (16 Types)'}
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] hover:bg-slate-50 dark:hover:bg-slate-800/70 px-3 py-2 text-xs font-semibold cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            {lang === 'ar' ? 'استيراد JSON' : 'Import JSON'}
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] hover:bg-slate-50 dark:hover:bg-slate-800/70 px-3 py-2 text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {lang === 'ar' ? 'نسخة احتياطية' : 'Export JSON'}
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={handleSaveToCloud}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white transition-colors cursor-pointer ${
              dirty
                ? 'bg-emerald-600 hover:bg-emerald-700 shadow-sm'
                : 'bg-[#0070D1] hover:bg-[#005EB0]'
            } disabled:opacity-60`}
          >
            <Save className="w-3.5 h-3.5" />
            {saving
              ? lang === 'ar'
                ? 'جاري النشر...'
                : 'Saving...'
              : dirty
              ? lang === 'ar'
                ? 'حفظ ونشر التعديلات *'
                : 'Save & Publish *'
              : lang === 'ar'
              ? 'حفظ ونشر للبنك'
              : 'Save & Publish'}
          </button>
        </div>
      </div>

      {/* Hierarchy & Subtitle Panel */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <div className="font-mono tabular-nums">
            {GRADE_CONFIGS[selectedGrade].labelAr} · {totalGradeQuestions}{' '}
            {lang === 'ar' ? 'سؤال إجمالاً' : 'total questions'}
            {lastUpdated
              ? ` · ${lang === 'ar' ? 'آخر تحديث:' : 'Updated:'} ${lastUpdated.slice(0, 10)}`
              : ''}
          </div>
          <button
            type="button"
            onClick={openAddNodeModal}
            className="inline-flex items-center gap-1.5 text-[#0070D1] hover:underline font-semibold cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            {isPrep
              ? lang === 'ar'
                ? '+ إضافة مصدر / يونت / درس'
                : '+ Add Source / Unit / Lesson'
              : lang === 'ar'
              ? '+ إضافة وحدة / فصل / درس'
              : '+ Add Unit / Chapter / Lesson'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              {lang === 'ar' ? 'المصدر / الوحدة (Unit)' : 'Source / Unit'}
            </label>
            <select
              value={selectedUnit}
              onChange={(e) => handleUnitChange(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060913] px-3 py-2 text-xs outline-none focus:border-[#0070D1]"
            >
              {units.length === 0 && <option value="">—</option>}
              {units.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              {isPrep
                ? lang === 'ar'
                  ? 'اليونت / المحور (Unit)'
                  : 'Unit / Concept'
                : lang === 'ar'
                ? 'الشابتر / المحور (Concept)'
                : 'Chapter / Concept'}
            </label>
            <select
              value={selectedConcept}
              onChange={(e) => handleConceptChange(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060913] px-3 py-2 text-xs outline-none focus:border-[#0070D1]"
            >
              {concepts.length === 0 && <option value="">—</option>}
              {concepts.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              {lang === 'ar' ? 'الدرس (Lesson)' : 'Lesson'}
            </label>
            <select
              value={selectedLesson}
              onChange={(e) => setSelectedLesson(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060913] px-3 py-2 text-xs outline-none focus:border-[#0070D1]"
            >
              {lessons.length === 0 && <option value="">—</option>}
              {lessons.map((l) => (
                <option key={l} value={l}>
                  {l} ({bank[selectedUnit]?.[selectedConcept]?.[l]?.length || 0})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              {lang === 'ar' ? 'عنوان المرحلة (Subtitle)' : 'Grade Subtitle'}
            </label>
            <input
              type="text"
              value={subtitle}
              onChange={(e) => {
                setSubtitle(e.target.value);
                setDirty(true);
              }}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060913] px-3 py-2 text-xs outline-none focus:border-[#0070D1]"
            />
          </div>
        </div>
      </div>

      {/* Questions Table Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={lang === 'ar' ? 'بحث داخل أسئلة الدرس...' : 'Search lesson questions...'}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] ps-9 pe-3 py-2 text-xs outline-none focus:border-[#0070D1]"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] px-3 py-2 text-xs outline-none focus:border-[#0070D1]"
          >
            <option value="all">{lang === 'ar' ? 'كل أنواع الأسئلة' : 'All Question Types'}</option>
            {QUESTION_TYPE_ORDER.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={openAddQuestion}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0070D1] hover:bg-[#005EB0] text-white px-4 py-2 text-xs font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {lang === 'ar' ? 'إضافة سؤال للدرس' : 'Add Question'}
        </button>
      </div>

      {/* Questions List */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-start border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#080D1A] text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 font-semibold w-12">#</th>
                <th className="py-3 px-3 font-semibold w-36">{lang === 'ar' ? 'النوع' : 'Type'}</th>
                <th className="py-3 px-3 font-semibold">{lang === 'ar' ? 'السؤال والإجابة' : 'Question & Answer'}</th>
                <th className="py-3 px-4 font-semibold text-end w-24">{lang === 'ar' ? 'تعديل' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {loading ? (
                <tr>
                  <td colSpan={4} className="py-12 text-center text-slate-500">
                    {lang === 'ar' ? 'جاري تحميل بنك الأسئلة...' : 'Loading question bank...'}
                  </td>
                </tr>
              ) : filteredQuestions.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-12 text-center text-slate-500">
                    {lang === 'ar'
                      ? 'لا توجد أسئلة في هذا الدرس حالياً.'
                      : 'No questions in this lesson yet.'}
                  </td>
                </tr>
              ) : (
                filteredQuestions.map(({ item, idx }) => (
                  <tr key={`${item.id}_${idx}`} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                    <td className="py-3 px-4 font-mono text-slate-400 tabular-nums align-top">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-3 align-top">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        {item.type}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {item.difficulty || 'Easy'}
                        {item.image ? ' · img' : ''}
                      </div>
                    </td>
                    <td className="py-3 px-3 align-top space-y-1">
                      <div className="text-slate-900 dark:text-slate-100 font-medium" dir="ltr">
                        {item.question}
                      </div>
                      {Array.isArray(item.options) && item.options.length > 0 && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400" dir="ltr">
                          {item.options.join('  |  ')}
                        </div>
                      )}
                      {item.type === 'Compare' ? (
                        <CompareAnswerTable
                          answer={item.answer}
                          question={item.question}
                          compact
                        />
                      ) : (
                        <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold whitespace-pre-line" dir="ltr">
                          Ans: {item.answer}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 align-top">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openEditQuestion(item, idx)}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-[#0070D1]/10 hover:text-[#0070D1] cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteQuestion(idx)}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Unit/Concept/Lesson Modal */}
      {nodeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <form
            onSubmit={handleAddHierarchyNode}
            className="max-w-md w-full rounded-2xl bg-white dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">
                {isPrep
                  ? lang === 'ar'
                    ? 'إضافة مصدر / يونت / درس جديد'
                    : 'Add Source / Unit / Lesson'
                  : lang === 'ar'
                  ? 'إضافة وحدة / شابتر / درس جديد'
                  : 'Add Bank Section / Lesson'}
              </h3>
              <button
                type="button"
                onClick={() => setNodeModalOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                {lang === 'ar' ? 'الوحدة / المصدر' : 'Unit / Source'}
              </label>
              <input
                type="text"
                value={newUnitName}
                onChange={(e) => setNewUnitName(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060913] px-3 py-2 text-xs outline-none focus:border-[#0070D1]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                {isPrep
                  ? lang === 'ar'
                    ? 'اليونت / المحور'
                    : 'Unit / Concept'
                  : lang === 'ar'
                  ? 'الشابتر / المحور'
                  : 'Chapter / Concept'}
              </label>
              <input
                type="text"
                value={newConceptName}
                onChange={(e) => setNewConceptName(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060913] px-3 py-2 text-xs outline-none focus:border-[#0070D1]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                {lang === 'ar' ? 'اسم الدرس الجديد' : 'Lesson Name'}
              </label>
              <input
                type="text"
                value={newLessonName}
                onChange={(e) => setNewLessonName(e.target.value)}
                placeholder="e.g. Lesson 1"
                required
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060913] px-3 py-2 text-xs outline-none focus:border-[#0070D1]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNodeModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#0070D1] text-white text-xs font-semibold cursor-pointer"
              >
                {lang === 'ar' ? 'إنشاء' : 'Create'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Question Modal */}
      {qModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSaveQuestion}
            className="max-w-xl w-full max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">
                {editingIndex !== null
                  ? lang === 'ar'
                    ? 'تعديل السؤال'
                    : 'Edit Question'
                  : lang === 'ar'
                  ? 'إضافة سؤال جديد'
                  : 'Add New Question'}
              </h3>
              <button
                type="button"
                onClick={() => setQModalOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {lang === 'ar' ? 'نوع السؤال' : 'Question Type'}
                </label>
                <select
                  value={qType}
                  onChange={(e) => setQType(e.target.value as QuestionType)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060913] px-3 py-2 text-xs outline-none focus:border-[#0070D1]"
                >
                  {QUESTION_TYPE_ORDER.map((t) => (
                    <option key={t} value={t}>
                      {t} — {QUESTION_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {lang === 'ar' ? 'مستوى الصعوبة' : 'Difficulty'}
                </label>
                <select
                  value={qDifficulty}
                  onChange={(e) => setQDifficulty(e.target.value as Difficulty)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060913] px-3 py-2 text-xs outline-none focus:border-[#0070D1]"
                >
                  <option value="Easy">Easy</option>
                  <option value="Medium">Medium</option>
                  <option value="Hard">Hard</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">
                {lang === 'ar' ? 'نص السؤال' : 'Question Text'}
              </label>
              <textarea
                rows={3}
                dir="ltr"
                value={qText}
                onChange={(e) => setQText(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060913] px-3 py-2 text-xs outline-none focus:border-[#0070D1]"
              />
            </div>

            {(qType === 'choose' || qType === 'Choose all') && (
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {lang === 'ar' ? 'الاختيارات (كل اختيار في سطر)' : 'Options (one per line)'}
                </label>
                <textarea
                  rows={4}
                  dir="ltr"
                  value={qOptionsText}
                  onChange={(e) => setQOptionsText(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060913] px-3 py-2 text-xs outline-none focus:border-[#0070D1]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold mb-1">
                {lang === 'ar' ? 'الإجابة النموذجية' : 'Model Answer'}
              </label>
              {qType === '√ or X' ? (
                <div className="flex gap-2">
                  {['√', 'X'].map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => setQAnswer(sym)}
                      className={`px-5 py-2 rounded-xl border text-sm font-bold cursor-pointer ${
                        qAnswer === sym
                          ? 'border-[#0070D1] bg-[#0070D1]/15 text-[#0070D1]'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {sym}
                    </button>
                  ))}
                </div>
              ) : qType === 'Compare' ? (
                <CompareTableEditor
                  value={qAnswer}
                  question={qText}
                  onChange={setQAnswer}
                  lang={lang}
                />
              ) : (
                <textarea
                  rows={qType === 'Problems' || qType === 'Practical experiment' ? 3 : 2}
                  dir="ltr"
                  value={qAnswer}
                  onChange={(e) => setQAnswer(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060913] px-3 py-2 text-xs outline-none focus:border-[#0070D1]"
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">
                {lang === 'ar' ? 'صورة مرفقة (اختياري - رابط أو رفع ملف)' : 'Image (Optional URL or upload)'}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  dir="ltr"
                  value={qImage}
                  onChange={(e) => setQImage(e.target.value)}
                  placeholder="https://... or upload image"
                  className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060913] px-3 py-2 text-xs outline-none focus:border-[#0070D1]"
                />
                <label className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer">
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'رفع' : 'Upload'}</span>
                  <input type="file" accept="image/*" onChange={handleImageFile} className="hidden" />
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setQModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#0070D1] text-white text-xs font-semibold cursor-pointer"
              >
                {lang === 'ar' ? 'حفظ السؤال' : 'Save Question'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Import Merge vs Replace Modal */}
      {pendingImportBank && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="max-w-md w-full rounded-2xl bg-white dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl">
            <h3 className="font-bold text-sm">
              {lang === 'ar' ? 'طريقة استيراد ملف الأسئلة' : 'Choose JSON Import Mode'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {lang === 'ar'
                ? `تمت قراءة ${pendingImportBank.totalCount} سؤال من الملف. هل تريد دمجها مع البنك الحالي أم استبدال بنك ${GRADE_CONFIGS[selectedGrade].shortLabel} بالكامل؟`
                : `Found ${pendingImportBank.totalCount} questions. Merge into existing ${GRADE_CONFIGS[selectedGrade].shortLabel} bank or replace it completely?`}
            </p>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingImportBank(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => applyPendingImport('merge')}
                className="px-3.5 py-2 rounded-xl bg-[#0070D1] text-white text-xs font-semibold cursor-pointer"
              >
                {lang === 'ar' ? 'دمج مع الموجود' : 'Merge'}
              </button>
              <button
                type="button"
                onClick={() => applyPendingImport('replace')}
                className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
              >
                {lang === 'ar' ? 'استبدال بالكامل' : 'Replace Bank'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* JSON Template Preview & Download Modal */}
      {templateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
          <div className="max-w-3xl w-full max-h-[90vh] rounded-2xl bg-white dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-sm">
                  {lang === 'ar'
                    ? 'نموذج JSON القياسي لجميع أنواع الأسئلة الـ 16'
                    : 'Standard JSON Template — All 16 Question Types'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {lang === 'ar'
                    ? 'استخدم هذا الهيكل بالضبط عند إضافة أسئلة جديدة، خاصة <u>الكلمة</u> في التصويب، و √ أو X في الصح والغلط، وجدول | في سؤال Compare، ونوع Problems للمسائل.'
                    : 'Use this exact schema for custom banks (<u>word</u> for Correct underline, √ / X for True/False, | table | for Compare, and Problems for calculations).'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTemplateOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-auto p-4 bg-[#060913]">
              <pre dir="ltr" className="text-[11px] font-mono text-slate-200 leading-relaxed whitespace-pre-wrap">
                {JSON.stringify(ALL_QUESTION_TYPES_SAMPLE_TEMPLATE, null, 2)}
              </pre>
            </div>

            <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard
                    ?.writeText(JSON.stringify(ALL_QUESTION_TYPES_SAMPLE_TEMPLATE, null, 2))
                    .catch(() => undefined);
                  setTemplateCopied(true);
                  setTimeout(() => setTemplateCopied(false), 1800);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold cursor-pointer"
              >
                {templateCopied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{templateCopied ? (lang === 'ar' ? 'تم النسخ' : 'Copied') : lang === 'ar' ? 'نسخ JSON' : 'Copy JSON'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const blob = new Blob(
                    [JSON.stringify(ALL_QUESTION_TYPES_SAMPLE_TEMPLATE, null, 2)],
                    { type: 'application/json' }
                  );
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'question_bank_16_types_template.json';
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0070D1] hover:bg-[#005EB0] text-white px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'تحميل ملف النموذج .json' : 'Download Template .json'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
