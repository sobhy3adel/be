import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import {
  ExamModel,
  ExamSettings,
  PdfStyleId,
  QUESTION_TYPE_LABELS,
  QUESTION_TYPE_ORDER,
  Question,
  QuestionType,
} from '../types/exam';
import { getCorrectAnswersArray } from './examEngine';
import { parseCompareAnswerTable } from './compareTable';
import { escapeAndFormatHtml } from './richText';

export type PdfExportKind = 'exam' | 'answer' | 'combined';

export interface PdfStyleOption {
  id: PdfStyleId;
  name: string;
  nameAr: string;
  desc: string;
  descAr: string;
  accent: string;
  surface: string;
  border: string;
}

export const PDF_STYLE_OPTIONS: PdfStyleOption[] = [
  {
    id: 'modern-blue',
    name: 'Modern Studio',
    nameAr: 'عصري احترافي',
    desc: 'Accent banner + clean section pills',
    descAr: 'هيدر عصري وأقسام واضحة',
    accent: '#0070D1',
    surface: '#F8FAFC',
    border: '#CBD5E1',
  },
  {
    id: 'classic-academic',
    name: 'Classic Exam',
    nameAr: 'كلاسيكي رسمي',
    desc: 'Double page frame + serif formal header',
    descAr: 'إطار رسمي مزدوج للامتحانات',
    accent: '#1E3A8A',
    surface: '#FAF8F5',
    border: '#1E3A8A',
  },
  {
    id: 'editorial-minimal',
    name: 'Print Minimal',
    nameAr: 'طباعة اقتصادية',
    desc: 'High-contrast ink-friendly clean lines',
    descAr: 'أبيض وأسود حاد للطباعة',
    accent: '#0F172A',
    surface: '#FFFFFF',
    border: '#0F172A',
  },
  {
    id: 'two-column-pro',
    name: '2-Column Booklet',
    nameAr: 'عمودين منسّق',
    desc: 'Side-by-side 2-column question booklet',
    descAr: 'نظام عمودين لتوفير الصفحات',
    accent: '#0F766E',
    surface: '#F0FDFA',
    border: '#0F766E',
  },
];

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getGradeFilePrefix(gradeLabel?: string): string {
  const g = (gradeLabel || 'Grade 4').trim();
  const safe = g.replace(/\s+/g, '');
  return safe ? `${safe}_Science` : 'Grade4_Science';
}

function getEffectiveTitle(settings: ExamSettings, isAnswer: boolean): string {
  const isRev = settings.editionMode === 'revision';
  const gradeDisplay = (settings.gradeLabel || 'Grade 4').trim();
  const defaultExam = `${gradeDisplay} Science Examination`;
  const defaultRev = `${gradeDisplay} Science — Revision Sheet`;
  const rawTitle = (settings.title || '').trim();
  const isDefaultExamTitle = !rawTitle || /Science Examination$/i.test(rawTitle);
  const base =
    isRev && isDefaultExamTitle
      ? defaultRev
      : rawTitle || (isRev ? defaultRev : defaultExam);

  if (!isAnswer) return base;
  return isRev ? `${base} — Revision Answers` : `${base} — Model Answer Key`;
}

function getStylePalette(style: PdfStyleId, settings: ExamSettings, isAnswer: boolean) {
  const userAccent = settings.accentColor || '#0070D1';
  if (style === 'classic-academic') {
    return {
      accent: isAnswer ? '#B45309' : userAccent === '#0070D1' ? '#1E3A8A' : userAccent,
      font: "'Georgia', 'Times New Roman', serif",
      frameBorder: true,
      minimalInk: false,
      twoCol: false,
    };
  }
  if (style === 'editorial-minimal') {
    return {
      accent: isAnswer ? '#92400E' : '#0F172A',
      font: "'Plus Jakarta Sans', Arial, sans-serif",
      frameBorder: false,
      minimalInk: true,
      twoCol: false,
    };
  }
  if (style === 'two-column-pro') {
    return {
      accent: isAnswer ? '#B45309' : userAccent === '#0070D1' ? '#0F766E' : userAccent,
      font: "'Plus Jakarta Sans', Arial, sans-serif",
      frameBorder: false,
      minimalInk: false,
      twoCol: true,
    };
  }
  return {
    accent: isAnswer ? '#D97706' : userAccent,
    font: "'Plus Jakarta Sans', Arial, sans-serif",
    frameBorder: false,
    minimalInk: false,
    twoCol: false,
  };
}

function buildModelHeaderHtml(
  model: ExamModel,
  settings: ExamSettings,
  kind: 'exam' | 'answer',
  totalPoints: number,
  compact: number
): string {
  const isAnswer = kind === 'answer';
  const isRevision = settings.editionMode === 'revision';
  const showMarks = !isRevision && Boolean(settings.showPoints);
  const showDuration = !isRevision && Boolean(settings.showDuration);
  const showDate = Boolean(settings.showDate);
  const style: PdfStyleId = settings.pdfStyle || 'modern-blue';
  const pal = getStylePalette(style, settings, isAnswer);
  const docTitle = getEffectiveTitle(settings, isAnswer);
  const badgeLabel =
    isRevision && model.modelLabel === 'Standard Exam' ? 'Revision Edition' : model.modelLabel;

  const mb = compact >= 2 ? '8px' : compact === 1 ? '10px' : '14px';
  const pb = compact >= 2 ? '7px' : '11px';

  let topBanner = '';
  if (style === 'classic-academic') {
    topBanner = `
      <div style="border-bottom: 3px double ${pal.accent}; padding-bottom: ${pb}; margin-bottom: ${mb}; display: flex; justify-content: space-between; align-items: center; gap: 14px;">
        ${
          settings.logoData
            ? `<img src="${settings.logoData}" style="max-height: ${compact >= 2 ? 42 : 54}px; max-width: 82px; object-fit: contain;" />`
            : `<div style="width: 48px; text-align: center; font-size: 9pt; font-weight: 800; color: ${pal.accent}; border: 1.5px solid ${pal.accent}; padding: 4px; border-radius: 4px;">${escapeHtml(settings.gradeLabel || 'G4')}</div>`
        }
        <div style="flex: 1; text-align: center;">
          ${
            settings.schoolName
              ? `<div style="font-size: 9.5pt; font-weight: 700; color: #334155; letter-spacing: 0.08em; text-transform: uppercase; margin-bottom: 2px;">${escapeHtml(settings.schoolName)}</div>`
              : ''
          }
          <div style="font-size: ${compact >= 2 ? 14 : 16.5}pt; font-weight: 800; color: ${pal.accent}; line-height: 1.2;">${escapeHtml(docTitle)}</div>
          ${
            settings.subtitle
              ? `<div style="font-size: 10pt; font-style: italic; color: #475569; margin-top: 2px;">${escapeHtml(settings.subtitle)}</div>`
              : ''
          }
        </div>
        <div style="border: 1.5px solid ${pal.accent}; color: ${pal.accent}; padding: 5px 12px; font-weight: 800; font-size: 9.5pt; white-space: nowrap;">
          ${escapeHtml(badgeLabel)}
        </div>
      </div>
    `;
  } else if (style === 'editorial-minimal') {
    topBanner = `
      <div style="border-left: 5px solid ${pal.accent}; border-bottom: 1.5px solid #0F172A; padding: 2px 0 ${pb} 12px; margin-bottom: ${mb}; display: flex; justify-content: space-between; align-items: flex-end; gap: 14px;">
        <div style="flex: 1;">
          ${
            settings.schoolName
              ? `<div style="font-size: 9pt; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: 0.06em;">${escapeHtml(settings.schoolName)}</div>`
              : ''
          }
          <div style="font-size: ${compact >= 2 ? 14 : 16.5}pt; font-weight: 800; color: #0F172A; line-height: 1.15;">${escapeHtml(docTitle)}</div>
          ${
            settings.subtitle
              ? `<div style="font-size: 9.5pt; font-weight: 500; color: #475569; margin-top: 2px;">${escapeHtml(settings.subtitle)}</div>`
              : ''
          }
        </div>
        <div style="display: flex; align-items: center; gap: 10px;">
          <span style="border: 1.5px solid #0F172A; color: #0F172A; padding: 4px 10px; font-weight: 800; font-size: 9.5pt; text-transform: uppercase;">${escapeHtml(badgeLabel)}</span>
          ${
            settings.logoData
              ? `<img src="${settings.logoData}" style="max-height: ${compact >= 2 ? 40 : 50}px; max-width: 80px; object-fit: contain;" />`
              : ''
          }
        </div>
      </div>
    `;
  } else if (style === 'two-column-pro') {
    topBanner = `
      <div style="background: ${pal.accent}; color: #ffffff; border-radius: 8px; padding: ${compact >= 2 ? '8px 14px' : '11px 16px'}; margin-bottom: ${mb}; display: flex; justify-content: space-between; align-items: center; gap: 14px;">
        <div style="flex: 1;">
          ${
            settings.schoolName
              ? `<div style="font-size: 8.5pt; font-weight: 700; opacity: 0.85; text-transform: uppercase; letter-spacing: 0.06em;">${escapeHtml(settings.schoolName)}</div>`
              : ''
          }
          <div style="font-size: ${compact >= 2 ? 13.5 : 15.5}pt; font-weight: 800; line-height: 1.2;">${escapeHtml(docTitle)}</div>
          ${
            settings.subtitle
              ? `<div style="font-size: 9.5pt; opacity: 0.9; margin-top: 2px;">${escapeHtml(settings.subtitle)}</div>`
              : ''
          }
        </div>
        <div style="display: flex; align-items: center; gap: 10px;">
          <div style="background: rgba(255,255,255,0.2); border: 1px solid rgba(255,255,255,0.45); color: #ffffff; padding: 5px 12px; border-radius: 6px; font-weight: 800; font-size: 9.5pt;">
            ${escapeHtml(badgeLabel)}
          </div>
          ${
            settings.logoData
              ? `<img src="${settings.logoData}" style="max-height: ${compact >= 2 ? 38 : 48}px; max-width: 78px; object-fit: contain; background: #fff; padding: 2px; border-radius: 5px;" />`
              : ''
          }
        </div>
      </div>
    `;
  } else {
    topBanner = `
      <div style="border-bottom: 2.5px solid ${pal.accent}; padding-bottom: ${pb}; margin-bottom: ${mb}; display: flex; justify-content: space-between; align-items: center; gap: 16px;">
        <div style="flex: 1;">
          ${
            settings.schoolName
              ? `<div style="font-size: 9.5pt; font-weight: 700; color: #475569; letter-spacing: 0.04em; text-transform: uppercase; margin-bottom: 2px;">${escapeHtml(settings.schoolName)}</div>`
              : ''
          }
          <div style="font-size: ${compact >= 2 ? 14 : 16}pt; font-weight: 800; color: ${pal.accent}; line-height: 1.2;">${escapeHtml(docTitle)}</div>
          ${
            settings.subtitle
              ? `<div style="font-size: 10pt; font-weight: 600; color: #334155; margin-top: 2px;">${escapeHtml(settings.subtitle)}</div>`
              : ''
          }
        </div>
        <div style="text-align: right; display: flex; align-items: center; gap: 12px;">
          <div style="background: ${pal.accent}; color: #ffffff; padding: 6px 14px; border-radius: 8px; font-weight: 800; font-size: 10pt;">
            ${escapeHtml(badgeLabel)}
          </div>
          ${
            settings.logoData
              ? `<img src="${settings.logoData}" style="max-height: ${compact >= 2 ? 42 : 52}px; max-width: 88px; object-fit: contain;" />`
              : ''
          }
        </div>
      </div>
    `;
  }

  const infoCellPad = compact >= 2 ? '5px 8px' : '6px 10px';
  const infoFont = compact >= 2 ? '8.5pt' : '9.5pt';

  const studentCells: string[] = [
    `<strong>Student Name:</strong> __________________________`,
    `<strong>Grade:</strong> ${escapeHtml(settings.gradeLabel || 'Grade 4')}`,
    `<strong>Teacher:</strong> ${escapeHtml(settings.teacherName || '________________')}`,
  ];
  if (showDuration) {
    studentCells.push(`<strong>Duration:</strong> ${escapeHtml(settings.duration || '45 Mins')}`);
  }
  if (showDate) {
    studentCells.push(`<strong>Date:</strong> ${escapeHtml(settings.dateLabel || new Date().toLocaleDateString())}`);
  }
  if (showMarks) {
    studentCells.push(`<strong>Marks:</strong> ${totalPoints} Marks`);
  }

  const studentRows: string[] = [];
  for (let i = 0; i < studentCells.length; i += 3) {
    const rowSlice = studentCells.slice(i, i + 3);
    const colW = rowSlice.length === 1 ? '100%' : rowSlice.length === 2 ? '50%' : undefined;
    studentRows.push(
      `<tr>${rowSlice
        .map((cell, ci) => {
          const w = colW || (i === 0 && rowSlice.length === 3 ? (ci === 0 ? '46%' : '27%') : '33.3%');
          return `<td style="border: 1px solid ${pal.minimalInk ? '#334155' : '#CBD5E1'}; padding: ${infoCellPad}; width: ${w}; line-height: 1.35;">${cell}</td>`;
        })
        .join('')}</tr>`
    );
  }

  const studentBoxHtml = isRevision
    ? `
      <div style="display: flex; justify-content: space-between; flex-wrap: wrap; gap: 10px; font-size: ${infoFont}; line-height: 1.35; color: #334155; background: ${pal.minimalInk ? '#FFFFFF' : '#F8FAFC'}; border: 1px solid ${pal.minimalInk ? '#0F172A' : '#CBD5E1'}; border-radius: ${pal.minimalInk ? '0px' : '6px'}; padding: ${infoCellPad}; margin-bottom: ${mb};">
        <span><strong>Subject:</strong> ${escapeHtml(settings.gradeLabel || 'Grade 4')} Science</span>
        ${settings.teacherName ? `<span><strong>Teacher:</strong> ${escapeHtml(settings.teacherName)}</span>` : ''}
        <span><strong>Items:</strong> ${model.questions.length} Revision Questions</span>
        ${showDate ? `<span><strong>Date:</strong> ${escapeHtml(settings.dateLabel || new Date().toLocaleDateString())}</span>` : ''}
      </div>
    `
    : settings.showStudentHeader && !isAnswer
    ? `
      <table style="width: 100%; border-collapse: collapse; margin-bottom: ${mb}; font-size: ${infoFont}; color: #1E293B;">
        ${studentRows.join('')}
      </table>
    `
    : `
      <div style="display: flex; justify-content: space-between; flex-wrap: wrap; gap: 10px; font-size: ${infoFont}; line-height: 1.35; color: #475569; background: ${pal.minimalInk ? '#FFFFFF' : '#F8FAFC'}; border: 1px solid ${pal.minimalInk ? '#334155' : '#E2E8F0'}; border-radius: 6px; padding: ${infoCellPad}; margin-bottom: ${mb};">
        <span><strong>Grade:</strong> ${escapeHtml(settings.gradeLabel || 'Grade 4')}</span>
        <span><strong>Questions:</strong> ${model.questions.length}</span>
        ${showDuration ? `<span><strong>Duration:</strong> ${escapeHtml(settings.duration || '45 Mins')}</span>` : ''}
        ${showMarks ? `<span><strong>Total Marks:</strong> ${totalPoints}</span>` : ''}
        ${showDate ? `<span><strong>Date:</strong> ${escapeHtml(settings.dateLabel || new Date().toLocaleDateString())}</span>` : ''}
      </div>
    `;

  return topBanner + studentBoxHtml;
}

function getEffectiveFontSize(baseFs: number, compact: number): number {
  const b = baseFs || 11.5;
  if (compact === 0) return b;
  if (compact === 1) return Math.min(b, 10);
  if (compact === 2) return Math.min(b, 8.8);
  return Math.min(b, 7.8);
}

function buildSectionHeadingHtml(
  qNumber: number,
  type: QuestionType,
  count: number,
  sectionPoints: number,
  settings: ExamSettings,
  isAnswer: boolean,
  compact: number
): string {
  const style: PdfStyleId = settings.pdfStyle || 'modern-blue';
  const pal = getStylePalette(style, settings, isAnswer);
  const label = QUESTION_TYPE_LABELS[type] || type;
  const isRevision = settings.editionMode === 'revision';
  const showMarks = !isRevision && Boolean(settings.showPoints);
  const fs = getEffectiveFontSize(settings.fontSize, compact);
  const margin = compact >= 2 ? '8px 0 6px' : compact === 1 ? '11px 0 7px' : '14px 0 9px';

  if (style === 'classic-academic') {
    return `
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; border-bottom: 1.5px solid ${pal.accent}; padding-bottom: 7px; line-height: 1.35; margin: ${margin};">
        <div style="font-size: ${fs + 1.2}pt; font-weight: 800; color: ${pal.accent}; text-transform: uppercase; letter-spacing: 0.02em; line-height: 1.3;">
          Question (${qNumber}): ${escapeHtml(label)} ${isAnswer ? '— Answers' : ''}
        </div>
        <div style="font-size: ${Math.max(7.5, fs - 2)}pt; font-weight: 700; color: #475569; white-space: nowrap; line-height: 1.3;">
          ${count} ${count === 1 ? 'item' : 'items'}${showMarks ? ` · ${sectionPoints} marks` : ''}
        </div>
      </div>
    `;
  }

  if (style === 'editorial-minimal') {
    return `
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; border-top: 1.5px solid #0F172A; border-bottom: 1px solid #CBD5E1; padding: 7px 0; line-height: 1.35; margin: ${margin};">
        <div style="display: flex; align-items: center; gap: 8px; font-size: ${fs + 1}pt; font-weight: 800; color: #0F172A; line-height: 1.3;">
          <span style="display: inline-flex; align-items: center; justify-content: center; background: #0F172A; color: #fff; padding: 3px 8px; font-size: ${Math.max(7.5, fs - 1)}pt; line-height: 1.2;">Q${qNumber}</span>
          <span>${escapeHtml(label)} ${isAnswer ? '— Answers' : ''}</span>
        </div>
        <div style="font-size: ${Math.max(7.5, fs - 2)}pt; font-weight: 700; color: #334155; white-space: nowrap; line-height: 1.3;">
          ${count} ${count === 1 ? 'item' : 'items'}${showMarks ? ` · ${sectionPoints}m` : ''}
        </div>
      </div>
    `;
  }

  if (style === 'two-column-pro') {
    return `
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; background: #F1F5F9; border-left: 4px solid ${pal.accent}; padding: 6px 10px; border-radius: 0 5px 5px 0; line-height: 1.35; margin: ${margin};">
        <div style="font-size: ${fs + 0.8}pt; font-weight: 800; color: ${pal.accent}; line-height: 1.3;">
          Q${qNumber}: ${escapeHtml(label)} ${isAnswer ? '— Answers' : ''}
        </div>
        <div style="font-size: ${Math.max(7.5, fs - 2)}pt; font-weight: 700; color: #475569; white-space: nowrap; line-height: 1.3;">
          ${count} ${count === 1 ? 'item' : 'items'}${showMarks ? ` · ${sectionPoints}m` : ''}
        </div>
      </div>
    `;
  }

  return `
    <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; border-bottom: 1.5px solid ${pal.accent}; padding-bottom: 9px; line-height: 1.35; margin: ${margin};">
      <div style="display: flex; align-items: center; gap: 8px; font-size: ${fs + 1.2}pt; font-weight: 800; color: ${pal.accent}; line-height: 1.3;">
        <span style="display: inline-flex; align-items: center; justify-content: center; background: ${pal.accent}; color: #fff; padding: 3px 9px; border-radius: 5px; font-size: ${Math.max(7.5, fs - 1)}pt; line-height: 1.2;">Q${qNumber}</span>
        <span>${escapeHtml(label)} ${isAnswer ? '— Answers' : ''}</span>
      </div>
      <div style="font-size: ${Math.max(7.5, fs - 2)}pt; font-weight: 600; color: #64748B; white-space: nowrap; line-height: 1.3;">
        ${count} ${count === 1 ? 'item' : 'items'}${showMarks ? ` · ${sectionPoints} marks` : ''}
      </div>
    </div>
  `;
}

function buildQuestionBlockHtml(
  q: Question,
  index: number,
  settings: ExamSettings,
  isAnswer: boolean,
  compact: number,
  isTwoColCell = false
): string {
  const fs = getEffectiveFontSize(settings.fontSize, compact);
  const style: PdfStyleId = settings.pdfStyle || 'modern-blue';
  const pal = getStylePalette(style, settings, isAnswer);
  const isRevision = settings.editionMode === 'revision';
  const showMarks = !isRevision && settings.showPoints && Boolean(q.points);

  const lh = compact >= 3 ? '1.18' : compact === 2 ? '1.25' : compact === 1 ? '1.33' : '1.44';
  const mb = compact >= 3 ? '3px' : compact === 2 ? '5px' : compact === 1 ? '7px' : '9px';
  const pb = compact >= 3 ? '2px' : compact === 2 ? '3px' : '5px';
  const imgMaxH = compact >= 3 ? 68 : compact === 2 ? 88 : compact === 1 ? 112 : 144;

  let qText = q.question || '';
  if (q.type === '√ or X' && !isAnswer) qText += '   (     )';
  if (q.type === 'Choose all' && !/[Cc]hoose all/i.test(qText)) {
    qText += ' (Choose all)';
  }

  const ptsBadge = showMarks
    ? `<span style="font-size: ${Math.max(7, fs - 2.5)}pt; font-weight: 700; color: #64748B; margin-left: 6px;">[${q.points}m]</span>`
    : '';

  let bodyHtml = `<div style="font-size: ${fs}pt; font-weight: 600; color: #0F172A; line-height: ${lh};">
    <span style="font-weight: 800; color: ${pal.accent};">${index + 1}.</span> ${escapeAndFormatHtml(qText)}${ptsBadge}
  </div>`;

  if (q.image) {
    bodyHtml += `
      <div style="margin: ${compact >= 2 ? 4 : 7}px 0; text-align: center;">
        <img src="${q.image}" style="max-width: ${isTwoColCell ? '95%' : '82%'}; max-height: ${imgMaxH}px; object-fit: contain; border: 1px solid #E2E8F0; border-radius: 5px; padding: 3px; background: #ffffff;" />
      </div>
    `;
  }

  if ((q.type === 'choose' || q.type === 'Choose all') && q.options && q.options.length > 0) {
    const correctSet = new Set(getCorrectAnswersArray(q));
    const useSingleCol = isTwoColCell && q.options.some((o) => o.length > 26);
    const optFont = Math.max(7, fs - 0.6);
    bodyHtml += `<div style="display: grid; grid-template-columns: ${useSingleCol ? '1fr' : '1fr 1fr'}; gap: ${compact >= 2 ? '2px 10px' : '4px 14px'}; margin-top: ${compact >= 2 ? 3 : 5}px; padding-left: 12px; font-size: ${optFont}pt; line-height: ${lh};">`;
    q.options.forEach((opt, oi) => {
      const letter = String.fromCharCode(65 + oi);
      const isCorrect =
        isAnswer && (q.type === 'Choose all' ? correctSet.has(opt) : opt === q.answer);
      const prefix = q.type === 'Choose all' ? (isCorrect ? '☑ ' : '☐ ') : '';
      bodyHtml += `
        <div style="color: ${isCorrect ? '#15803D' : '#334155'}; font-weight: ${isCorrect ? '700' : '500'};">
          ${prefix}<strong>${letter}.</strong> ${escapeAndFormatHtml(opt)}${isCorrect ? ' ✓' : ''}
        </div>
      `;
    });
    bodyHtml += `</div>`;
  }

  if (
    !isAnswer &&
    q.type !== 'choose' &&
    q.type !== 'Choose all' &&
    q.type !== '√ or X' &&
    q.type !== 'Complete' &&
    q.type !== 'Correct'
  ) {
    const lines =
      q.type === 'Problems'
        ? compact >= 3
          ? 1
          : compact === 2
          ? 2
          : 3
        : compact >= 2
        ? 1
        : q.type === 'Answer The Following' ||
          q.type === 'Give Reason' ||
          q.type === 'Compare' ||
          q.type === 'Practical experiment'
        ? 2
        : 1;
    const lineH = compact >= 3 ? 10 : compact === 2 ? 13 : 17;
    for (let l = 0; l < lines; l++) {
      bodyHtml += `<div style="border-bottom: 1px dashed #94A3B8; height: ${lineH}px; margin-left: 12px;"></div>`;
    }
  }

  if (isAnswer) {
    let ansText = q.answer || 'N/A';
    if (q.type === 'choose' && q.options) {
      const idx = q.options.findIndex((o) => o === ansText);
      if (idx >= 0) ansText = `${String.fromCharCode(65 + idx)}. ${ansText}`;
    }
    const ansBg = pal.minimalInk ? '#F8FAFC' : '#ECFDF5';
    const ansBorder = pal.minimalInk ? '#94A3B8' : '#A7F3D0';
    const ansColor = pal.minimalInk ? '#0F172A' : '#065F46';

    if (q.type === 'Compare') {
      const tbl = parseCompareAnswerTable(ansText, q.question);
      const cellPad = compact >= 2 ? '3px 6px' : '5px 8px';
      const tblFont = Math.max(6.8, fs - 0.8);
      const thBg = pal.minimalInk ? '#E2E8F0' : '#D1FAE5';
      const tblBorder = pal.minimalInk ? '#64748B' : '#6EE7B7';
      bodyHtml += `
        <div style="margin: ${compact >= 2 ? '4px' : '6px'} 0 2px 12px;">
          <table style="width: 100%; border-collapse: collapse; font-size: ${tblFont}pt; line-height: ${lh}; border: 1px solid ${tblBorder}; background: #ffffff;">
            <thead>
              <tr style="background: ${thBg};">
                ${tbl.headers
                  .map(
                    (h) =>
                      `<th style="border: 1px solid ${tblBorder}; padding: ${cellPad}; text-align: left; font-weight: 800; color: ${ansColor};">${escapeAndFormatHtml(h)}</th>`
                  )
                  .join('')}
              </tr>
            </thead>
            <tbody>
              ${tbl.rows
                .map(
                  (row, rIdx) => `
                <tr style="background: ${rIdx % 2 === 1 ? '#F8FAFC' : '#FFFFFF'};">
                  ${row
                    .map(
                      (cell, cIdx) =>
                        `<td style="border: 1px solid ${tblBorder}; padding: ${cellPad}; color: #0F172A; font-weight: ${
                          cIdx === 0 && tbl.headers.length >= 3 ? '700' : '500'
                        }; vertical-align: top;">${escapeAndFormatHtml(cell)}</td>`
                    )
                    .join('')}
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    } else {
      bodyHtml += `
        <div style="margin: ${compact >= 2 ? '3px' : '5px'} 0 2px 12px; padding: ${compact >= 2 ? '3px 7px' : '5px 9px'}; background: ${ansBg}; border: 1px solid ${ansBorder}; border-radius: 5px; font-size: ${Math.max(7.2, fs - 0.5)}pt; color: ${ansColor}; line-height: ${lh};">
          <strong>Answer:</strong> ${escapeAndFormatHtml(ansText)}
        </div>
      `;
    }
  }

  return `<div style="margin-bottom: ${isTwoColCell ? '2px' : mb}; padding-bottom: ${isTwoColCell ? '2px' : pb};">${bodyHtml}</div>`;
}

export interface RenderedPageMeta {
  pageHtml: string;
  label: string;
}

function buildSequenceBlocks(
  model: ExamModel,
  settings: ExamSettings,
  docKind: 'exam' | 'answer',
  compact: number
): string[] {
  const isAnswer = docKind === 'answer';
  const style: PdfStyleId = settings.pdfStyle || 'modern-blue';
  const isTwoCol = style === 'two-column-pro';
  const totalPoints = model.questions.reduce((sum, q) => sum + (q.points ?? 1), 0);

  const grouped = new Map<QuestionType, Question[]>();
  QUESTION_TYPE_ORDER.forEach((t) => grouped.set(t, []));
  model.questions.forEach((q) => grouped.get(q.type)?.push(q));

  const blocks: string[] = [];
  blocks.push(buildModelHeaderHtml(model, settings, docKind, totalPoints, compact));

  let qSectionNum = 1;
  for (const type of QUESTION_TYPE_ORDER) {
    const qs = grouped.get(type) || [];
    if (qs.length === 0) continue;

    const secPoints = qs.reduce((s, q) => s + (q.points ?? 1), 0);
    const secHeading = buildSectionHeadingHtml(
      qSectionNum++,
      type,
      qs.length,
      secPoints,
      settings,
      isAnswer,
      compact
    );

    if (isTwoCol) {
      // Pair questions side-by-side inside deterministic 2-column grid rows (keeps each question intact)
      for (let i = 0; i < qs.length; i += 2) {
        const left = buildQuestionBlockHtml(qs[i], i, settings, isAnswer, compact, true);
        const right = qs[i + 1]
          ? buildQuestionBlockHtml(qs[i + 1], i + 1, settings, isAnswer, compact, true)
          : '';
        const pairHtml = `
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: ${compact >= 2 ? '6px 14px' : '10px 18px'}; align-items: start; margin-bottom: ${compact >= 2 ? '4px' : '7px'};">
            <div style="padding-right: 6px; border-right: 1px solid #E2E8F0;">${left}</div>
            <div>${right}</div>
          </div>
        `;
        if (i === 0) {
          blocks.push(secHeading + pairHtml);
        } else {
          blocks.push(pairHtml);
        }
      }
    } else {
      const firstQ = buildQuestionBlockHtml(qs[0], 0, settings, isAnswer, compact, false);
      blocks.push(secHeading + firstQ);
      for (let i = 1; i < qs.length; i++) {
        blocks.push(buildQuestionBlockHtml(qs[i], i, settings, isAnswer, compact, false));
      }
    }
  }

  return blocks;
}

export async function generatePaginatedA4Html(
  models: ExamModel[],
  settings: ExamSettings,
  kind: PdfExportKind
): Promise<RenderedPageMeta[]> {
  const BASE_CONTENT_WIDTH_PX = 706;
  const MAX_CONTENT_HEIGHT_PX = 975;
  const maxPages =
    typeof settings.maxPages === 'number' && settings.maxPages >= 1
      ? Math.floor(settings.maxPages)
      : null;

  const style: PdfStyleId = settings.pdfStyle || 'modern-blue';
  const pal = getStylePalette(style, settings, kind === 'answer');

  const stager = document.createElement('div');
  stager.dir = 'ltr';
  stager.style.position = 'fixed';
  stager.style.left = '-99999px';
  stager.style.top = '0';
  stager.style.width = `${BASE_CONTENT_WIDTH_PX}px`;
  stager.style.textAlign = 'left';
  stager.style.fontFamily = pal.font;
  stager.style.visibility = 'hidden';
  document.body.appendChild(stager);

  const measureBlock = async (html: string, widthPx: number): Promise<number> => {
    stager.style.width = `${widthPx}px`;
    stager.innerHTML = html;
    const imgs = Array.from(stager.querySelectorAll('img'));
    await Promise.all(
      imgs.map(
        (img) =>
          new Promise<void>((res) => {
            if (img.complete) res();
            else {
              img.onload = () => res();
              img.onerror = () => res();
            }
          })
      )
    );
    return stager.getBoundingClientRect().height;
  };

  const paginateBlocks = async (
    blocks: string[],
    widthPx: number,
    maxPageH: number
  ): Promise<{ chunks: string[]; totalH: number }> => {
    const chunks: string[] = [];
    let curHtml = '';
    let curH = 0;
    let totalH = 0;

    for (const blk of blocks) {
      const h = await measureBlock(blk, widthPx);
      totalH += h;
      if (curH + h > maxPageH && curHtml !== '') {
        chunks.push(curHtml);
        curHtml = blk;
        curH = h;
      } else {
        curHtml += blk;
        curH += h;
      }
    }
    if (curHtml.trim() !== '') {
      chunks.push(curHtml);
    }
    return { chunks, totalH };
  };

  const rawPages: { html: string; label: string; docKind: 'exam' | 'answer' }[] = [];

  try {
    for (const model of models) {
      const seqKinds: ('exam' | 'answer')[] =
        kind === 'combined' ? ['exam', 'answer'] : [kind === 'answer' ? 'answer' : 'exam'];

      for (const docKind of seqKinds) {
        const labelStr =
          settings.editionMode === 'revision' && model.modelLabel === 'Standard Exam'
            ? 'Revision Sheet'
            : model.modelLabel;

        let chosenChunks: string[] = [];
        let appliedScale = 1;

        // Pass 1 & 2: Try progressive compaction (0 = user font, 1..3 = progressively compact)
        for (let compact = 0; compact <= 3; compact++) {
          const blocks = buildSequenceBlocks(model, settings, docKind, compact);
          const { chunks } = await paginateBlocks(blocks, BASE_CONTENT_WIDTH_PX, MAX_CONTENT_HEIGHT_PX);
          chosenChunks = chunks;
          if (!maxPages || chunks.length <= maxPages) {
            break;
          }
        }

        // Pass 3: Hard guarantee when maxPages is set and even compact=3 still exceeds maxPages
        if (maxPages && chosenChunks.length > maxPages) {
          const compactBlocks = buildSequenceBlocks(model, settings, docKind, 3);
          const baseMeas = await paginateBlocks(
            compactBlocks,
            BASE_CONTENT_WIDTH_PX,
            MAX_CONTENT_HEIGHT_PX
          );
          let scale = Math.min(
            0.94,
            Math.max(0.28, ((maxPages * MAX_CONTENT_HEIGHT_PX) / Math.max(1, baseMeas.totalH)) * 0.94)
          );

          for (let attempt = 0; attempt < 6; attempt++) {
            const virtualW = Math.round(BASE_CONTENT_WIDTH_PX / scale);
            const virtualH = Math.floor((MAX_CONTENT_HEIGHT_PX - 10) / scale);
            const packed = await paginateBlocks(compactBlocks, virtualW, virtualH);
            if (packed.chunks.length <= maxPages) {
              chosenChunks = packed.chunks;
              appliedScale = scale;
              break;
            }
            scale = Math.max(0.22, scale * 0.86);
            chosenChunks = packed.chunks;
            appliedScale = scale;
          }

          // Absolute final safety net: never emit more than maxPages items
          if (chosenChunks.length > maxPages) {
            const merged: string[] = [];
            const perBucket = Math.ceil(chosenChunks.length / maxPages);
            for (let b = 0; b < maxPages; b++) {
              const slice = chosenChunks.slice(b * perBucket, (b + 1) * perBucket).join('');
              if (slice) merged.push(slice);
            }
            // Adjust scale down slightly to fit the merged bucket vertically
            appliedScale = Math.max(0.22, appliedScale * 0.78);
            chosenChunks = merged;
          }
        }

        for (const chunkHtml of chosenChunks) {
          const wrappedHtml =
            appliedScale < 0.999
              ? `<div style="width: ${Math.round(BASE_CONTENT_WIDTH_PX / appliedScale)}px; transform: scale(${appliedScale.toFixed(4)}); transform-origin: top left;">${chunkHtml}</div>`
              : chunkHtml;
          rawPages.push({
            html: wrappedHtml,
            label: `${labelStr}${docKind === 'answer' ? ' · Key' : ''}`,
            docKind,
          });
        }
      }
    }
  } finally {
    document.body.removeChild(stager);
  }

  const imgOpacity = Math.max(0.03, Math.min(0.45, settings.watermarkOpacity ?? 0.12));
  const totalCount = rawPages.length;

  return rawPages.map((p, idx) => {
    const pagePal = getStylePalette(style, settings, p.docKind === 'answer');
    const imageWatermarkHtml = settings.watermarkImage
      ? `<div style="position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; z-index: 0;">
          <img src="${settings.watermarkImage}" style="max-width: 460px; max-height: 460px; object-fit: contain; opacity: ${imgOpacity};" />
         </div>`
      : '';

    const textWatermarkHtml = settings.watermarkText?.trim()
      ? `<div style="position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; z-index: 0;">
          <div style="transform: rotate(-32deg); font-size: 52pt; font-weight: 800; color: rgba(15, 23, 42, 0.05); letter-spacing: 0.08em; white-space: nowrap;">
            ${escapeHtml(settings.watermarkText.trim())}
          </div>
         </div>`
      : '';

    const frameHtml = pagePal.frameBorder
      ? `<div style="position: absolute; inset: 18px; border: 2px solid ${pagePal.accent}; pointer-events: none; z-index: 0;"></div>
         <div style="position: absolute; inset: 22px; border: 0.75px solid ${pagePal.accent}; pointer-events: none; z-index: 0;"></div>`
      : '';

    const footerTitle = getEffectiveTitle(settings, p.docKind === 'answer');
    const footer = `
      <div style="position: absolute; left: 44px; right: 44px; bottom: 26px; border-top: 1px solid ${pagePal.minimalInk ? '#94A3B8' : '#E2E8F0'}; padding-top: 5px; display: flex; justify-content: space-between; font-size: 8.5pt; color: #64748B; z-index: 2; background: #ffffff;">
        <span>${escapeHtml(footerTitle)} · ${escapeHtml(p.label)}</span>
        <span>Page ${idx + 1} of ${totalCount}</span>
      </div>
    `;

    const pageHtml = `
      <div dir="ltr" style="width: 794px; height: 1123px; background: #ffffff; color: #0F172A; padding: 44px 44px 58px 44px; box-sizing: border-box; position: relative; text-align: left; font-family: ${pagePal.font}; overflow: hidden;">
        ${frameHtml}${imageWatermarkHtml}${textWatermarkHtml}
        <div style="position: relative; z-index: 1; height: 1000px; overflow: hidden;">${p.html}</div>
        ${footer}
      </div>
    `;

    return { pageHtml, label: p.label };
  });
}

export async function renderPdfCanvases(
  models: ExamModel[],
  settings: ExamSettings,
  kind: PdfExportKind
): Promise<HTMLCanvasElement[]> {
  const pages = await generatePaginatedA4Html(models, settings, kind);
  const canvases: HTMLCanvasElement[] = [];

  const host = document.createElement('div');
  host.dir = 'ltr';
  host.style.position = 'fixed';
  host.style.left = '-99999px';
  host.style.top = '0';
  document.body.appendChild(host);

  const metricFixStyle = document.createElement('style');
  metricFixStyle.textContent =
    'body > div > img[width="1"][height="1"], img[src^="data:image/gif;base64,R0lGODlhAQAB"] { display: inline !important; }';
  document.head.appendChild(metricFixStyle);

  try {
    if (document.fonts?.ready) {
      await document.fonts.ready;
    }
    for (let i = 0; i < pages.length; i++) {
      host.innerHTML = pages[i].pageHtml;
      const pageEl = host.firstElementChild as HTMLElement;

      const imgs = Array.from(pageEl.querySelectorAll('img'));
      await Promise.all(
        imgs.map(
          (img) =>
            new Promise<void>((res) => {
              if (img.complete) res();
              else {
                img.onload = () => res();
                img.onerror = () => res();
              }
            })
        )
      );

      const canvas = await html2canvas(pageEl, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff',
        logging: false,
        onclone: (clonedDoc) => {
          const cloneFix = clonedDoc.createElement('style');
          cloneFix.textContent =
            'body > div > img[width="1"][height="1"], img[src^="data:image/gif;base64,R0lGODlhAQAB"] { display: inline !important; }';
          clonedDoc.head.appendChild(cloneFix);
        },
      });
      canvases.push(canvas);
    }
  } finally {
    if (metricFixStyle.parentNode) metricFixStyle.parentNode.removeChild(metricFixStyle);
    document.body.removeChild(host);
  }

  return canvases;
}

export async function exportToPdf(
  models: ExamModel[],
  settings: ExamSettings,
  kind: PdfExportKind
): Promise<void> {
  const canvases = await renderPdfCanvases(models, settings, kind);
  if (canvases.length === 0) return;

  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();

  canvases.forEach((canvas, idx) => {
    if (idx > 0) pdf.addPage();
    const imgData = canvas.toDataURL('image/jpeg', 0.94);
    pdf.addImage(imgData, 'JPEG', 0, 0, pageW, pageH, undefined, 'FAST');
  });

  const dateTag = new Date().toISOString().split('T')[0];
  const prefix = settings.editionMode === 'revision' ? 'Revision' : 'Exam';
  const suffix =
    kind === 'exam' ? prefix : kind === 'answer' ? 'Answer_Key' : `${prefix}_And_Answers`;
  pdf.save(`${getGradeFilePrefix(settings.gradeLabel)}_${suffix}_${dateTag}.pdf`);
}
