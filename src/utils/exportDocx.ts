import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HorizontalPositionAlign,
  HorizontalPositionRelativeFrom,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  SectionType,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  UnderlineType,
  VerticalPositionAlign,
  VerticalPositionRelativeFrom,
  WidthType,
} from 'docx';
import {
  ExamModel,
  ExamSettings,
  QUESTION_TYPE_LABELS,
  QUESTION_TYPE_ORDER,
  Question,
  QuestionType,
} from '../types/exam';
import { getCorrectAnswersArray } from './examEngine';
import { parseCompareAnswerTable } from './compareTable';
import { fitDimensions, rasterizeImageToPng } from './imageHelpers';
import { parseRichText } from './richText';

export type DocxExportKind = 'exam' | 'answer' | 'combined';

export function estimateDocxPageCount(
  models: ExamModel[],
  settings: ExamSettings,
  kind: DocxExportKind
): number {
  const isRev = settings.editionMode === 'revision';
  let totalPages = 0;
  for (const model of models) {
    const seq = kind === 'combined' ? [false, true] : [kind === 'answer'];
    for (const isAns of seq) {
      let units = 3.5; // Title + info table
      const groupedTypes = new Set<QuestionType>();
      for (const q of model.questions) {
        if (!groupedTypes.has(q.type)) {
          groupedTypes.add(q.type);
          units += 1.4;
        }
        const qLen = (q.question || '').length;
        let qCost = 1.15 + Math.floor(qLen / 95) * 0.55;
        if (q.image) qCost += 3.8;
        if ((q.type === 'choose' || q.type === 'Choose all') && q.options?.length) {
          qCost += Math.ceil(q.options.length / 2) * 0.85;
        } else if (!isAns && !isRev && q.type !== '√ or X' && q.type !== 'Complete' && q.type !== 'Correct') {
          qCost += q.type === 'Problems' ? 1.5 : 0.9;
        }
        if (isAns) {
          if (q.type === 'Compare') {
            const tbl = parseCompareAnswerTable(q.answer || '', q.question);
            qCost += 0.8 + tbl.rows.length * 0.65;
          } else {
            qCost += 0.95 + Math.floor((q.answer || '').length / 90) * 0.45;
          }
        }
        units += qCost;
      }
      totalPages += Math.max(1, Math.ceil(units / 24));
    }
  }
  return Math.max(1, totalPages);
}

function cleanHex(color: string, fallback = '0070D1'): string {
  const stripped = (color || '').replace('#', '').trim();
  return /^[0-9A-Fa-f]{6}$/.test(stripped) ? stripped.toUpperCase() : fallback;
}

function buildDocxRuns(
  rawText: string,
  style: { size: number; bold?: boolean; italics?: boolean; color?: string }
): TextRun[] {
  return parseRichText(rawText).map(
    (seg) =>
      new TextRun({
        text: seg.text,
        size: style.size,
        bold: style.bold || seg.bold,
        italics: style.italics || seg.italic,
        color: style.color,
        underline: seg.underline ? { type: UnderlineType.SINGLE } : undefined,
      })
  );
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
  const raw = (settings.title || '').trim();
  const isDefault = !raw || /Science Examination$/i.test(raw);
  const base = isRev && isDefault ? defaultRev : raw || (isRev ? defaultRev : defaultExam);
  if (!isAnswer) return base;
  return isRev ? `${base} — Revision Answers` : `${base} — Answer Key`;
}

function buildInfoTable(
  model: ExamModel,
  settings: ExamSettings,
  isAnswer: boolean,
  totalPoints: number
): Table {
  const isRevision = settings.editionMode === 'revision';
  const showMarks = !isRevision && Boolean(settings.showPoints);
  const showDuration = !isRevision && Boolean(settings.showDuration);
  const showDate = Boolean(settings.showDate);
  const borderStyle = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: 'CBD5E1',
  };
  const borders = {
    top: borderStyle,
    bottom: borderStyle,
    left: borderStyle,
    right: borderStyle,
  };

  const makeCell = (label: string, val: string, widthPct?: number) =>
    new TableCell({
      borders,
      ...(widthPct ? { width: { size: widthPct, type: WidthType.PERCENTAGE } } : {}),
      children: [
        new Paragraph({
          children: [
            new TextRun({ text: label, bold: true, size: 19 }),
            new TextRun({ text: val, size: 19 }),
          ],
        }),
      ],
    });

  if (isRevision) {
    const revItems: { label: string; val: string }[] = [
      { label: 'Subject: ', val: `${settings.gradeLabel || 'Grade 4'} Science` },
      { label: 'Teacher: ', val: settings.teacherName || '__________________' },
      { label: 'Questions: ', val: `${model.questions.length} Items` },
    ];
    if (showDate) {
      revItems.push({ label: 'Date: ', val: settings.dateLabel || new Date().toLocaleDateString() });
    }
    const w = Math.floor(100 / revItems.length);
    return new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: revItems.map((c) => makeCell(c.label, c.val, w)),
        }),
      ],
    });
  }

  if (isAnswer) {
    const ansItems: { label: string; val: string }[] = [
      { label: 'Variant: ', val: model.modelLabel },
      { label: 'Questions: ', val: `${model.questions.length}` },
    ];
    if (showMarks) {
      ansItems.push({ label: 'Total Marks: ', val: `${totalPoints}` });
    }
    if (showDate) {
      ansItems.push({ label: 'Date: ', val: settings.dateLabel || new Date().toLocaleDateString() });
    }
    const w = Math.floor(100 / ansItems.length);
    return new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [new TableRow({ children: ansItems.map((c) => makeCell(c.label, c.val, w)) })],
    });
  }

  const examItems: { label: string; val: string }[] = [
    { label: 'Student Name: ', val: '___________________________' },
    { label: 'Grade: ', val: settings.gradeLabel || 'Grade 4' },
    { label: 'Teacher: ', val: settings.teacherName || '__________________' },
  ];
  if (showDuration) {
    examItems.push({ label: 'Duration: ', val: settings.duration || '45 Mins' });
  }
  if (showDate) {
    examItems.push({ label: 'Date: ', val: settings.dateLabel || new Date().toLocaleDateString() });
  }
  if (showMarks) {
    examItems.push({ label: 'Marks: ', val: `${totalPoints} Marks` });
  }

  const rows: TableRow[] = [];
  for (let i = 0; i < examItems.length; i += 3) {
    const slice = examItems.slice(i, i + 3);
    const colCount = slice.length;
    rows.push(
      new TableRow({
        children: slice.map((c, ci) => {
          const w =
            colCount === 1
              ? 100
              : colCount === 2
              ? ci === 0 && i === 0
                ? 60
                : 50
              : i === 0
              ? ci === 0
                ? 46
                : 27
              : 33;
          return makeCell(c.label, c.val, w);
        }),
      })
    );
  }

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows,
  });
}

function buildOptionsGrid(q: Question, isAnswer: boolean): Table {
  const options = q.options || [];
  const correctSet = new Set(getCorrectAnswersArray(q));
  const noBorder = {
    top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  };

  const rows: TableRow[] = [];
  for (let i = 0; i < options.length; i += 2) {
    const cells: TableCell[] = [];
    for (let c = 0; c < 2; c++) {
      const idx = i + c;
      if (idx < options.length) {
        const opt = options[idx];
        const letter = String.fromCharCode(65 + idx);
        const isCorrect =
          isAnswer && (q.type === 'Choose all' ? correctSet.has(opt) : opt === q.answer);
        const prefix = q.type === 'Choose all' ? (isCorrect ? '☑ ' : '☐ ') : '';
        cells.push(
          new TableCell({
            borders: noBorder,
            width: { size: 50, type: WidthType.PERCENTAGE },
            children: [
              new Paragraph({
                indent: { left: 260 },
                spacing: { before: 30, after: 30 },
                children: [
                  new TextRun({
                    text: `${prefix}${letter}. `,
                    bold: true,
                    size: 20,
                    color: isCorrect ? '15803D' : '334155',
                  }),
                  ...buildDocxRuns(`${opt}${isCorrect ? ' ✓' : ''}`, {
                    bold: isCorrect,
                    size: 20,
                    color: isCorrect ? '15803D' : '1E293B',
                  }),
                ],
              }),
            ],
          })
        );
      } else {
        cells.push(
          new TableCell({
            borders: noBorder,
            width: { size: 50, type: WidthType.PERCENTAGE },
            children: [new Paragraph({ text: '' })],
          })
        );
      }
    }
    rows.push(new TableRow({ children: cells }));
  }

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows,
  });
}

function buildCompareAnswerTable(q: Question): Table {
  const tbl = parseCompareAnswerTable(q.answer || '', q.question);
  const colWidthPct = Math.floor(100 / Math.max(1, tbl.headers.length));
  const tblBorder = {
    style: BorderStyle.SINGLE,
    size: 6,
    color: '6EE7B7',
  };
  const borders = {
    top: tblBorder,
    bottom: tblBorder,
    left: tblBorder,
    right: tblBorder,
  };
  const cellMargins = { top: 80, bottom: 80, left: 120, right: 120 };

  const headerRow = new TableRow({
    tableHeader: true,
    children: tbl.headers.map(
      (h) =>
        new TableCell({
          borders,
          margins: cellMargins,
          width: { size: colWidthPct, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'D1FAE5' },
          children: [
            new Paragraph({
              spacing: { before: 20, after: 20 },
              children: buildDocxRuns(h, { bold: true, size: 19, color: '065F46' }),
            }),
          ],
        })
    ),
  });

  const bodyRows = tbl.rows.map(
    (row, rIdx) =>
      new TableRow({
        children: row.map(
          (cell, cIdx) =>
            new TableCell({
              borders,
              margins: cellMargins,
              width: { size: colWidthPct, type: WidthType.PERCENTAGE },
              shading:
                rIdx % 2 === 1
                  ? { type: ShadingType.CLEAR, color: 'auto', fill: 'F8FAFC' }
                  : undefined,
              children: [
                new Paragraph({
                  spacing: { before: 20, after: 20 },
                  children: buildDocxRuns(cell, {
                    bold: cIdx === 0 && tbl.headers.length >= 3,
                    size: 19,
                    color: '0F172A',
                  }),
                }),
              ],
            })
        ),
      })
  );

  return new Table({
    width: { size: 96, type: WidthType.PERCENTAGE },
    indent: { size: 260, type: WidthType.DXA },
    rows: [headerRow, ...bodyRows],
  });
}

export async function exportToDocx(
  models: ExamModel[],
  settings: ExamSettings,
  kind: DocxExportKind
): Promise<void> {
  const accentHex = cleanHex(settings.accentColor, '0070D1');
  const answerHex = 'D97706';
  const isRevision = settings.editionMode === 'revision';
  const showMarks = !isRevision && settings.showPoints;

  const logoRaster = settings.logoData ? await rasterizeImageToPng(settings.logoData) : null;
  const watermarkRaster = settings.watermarkImage
    ? await rasterizeImageToPng(settings.watermarkImage, settings.watermarkOpacity ?? 0.14)
    : null;

  const imageCache = new Map<string, Awaited<ReturnType<typeof rasterizeImageToPng>>>();
  for (const model of models) {
    for (const q of model.questions) {
      if (q.image && !imageCache.has(q.image)) {
        imageCache.set(q.image, await rasterizeImageToPng(q.image));
      }
    }
  }

  const buildModelChildren = async (
    model: ExamModel,
    isAnswer: boolean
  ): Promise<(Paragraph | Table)[]> => {
    const blocks: (Paragraph | Table)[] = [];
    const activeHex = isAnswer ? answerHex : accentHex;
    const totalPoints = model.questions.reduce((s, q) => s + (q.points ?? 1), 0);

    if (logoRaster) {
      const dims = fitDimensions(logoRaster.width, logoRaster.height, 90, 56);
      blocks.push(
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          spacing: { after: 60 },
          children: [
            new ImageRun({
              type: 'png',
              data: logoRaster.uint8Array,
              transformation: dims,
            }),
          ],
        })
      );
    }

    if (settings.schoolName) {
      blocks.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 40 },
          children: [
            new TextRun({
              text: settings.schoolName.toUpperCase(),
              bold: true,
              size: 20,
              color: '475569',
            }),
          ],
        })
      );
    }

    const effectiveLabel =
      isRevision && model.modelLabel === 'Standard Exam' ? 'Revision Edition' : model.modelLabel;

    blocks.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 60 },
        children: [
          new TextRun({
            text: `${getEffectiveTitle(settings, isAnswer)} (${effectiveLabel})`,
            bold: true,
            size: 32,
            color: activeHex,
          }),
        ],
      })
    );

    if (settings.subtitle) {
      blocks.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 140 },
          children: [
            new TextRun({
              text: settings.subtitle,
              size: 22,
              color: '334155',
            }),
          ],
        })
      );
    }

    if (isRevision || settings.showStudentHeader || isAnswer) {
      blocks.push(buildInfoTable(model, settings, isAnswer, totalPoints));
      blocks.push(new Paragraph({ text: '', spacing: { after: 160 } }));
    }

    const grouped = new Map<QuestionType, Question[]>();
    QUESTION_TYPE_ORDER.forEach((t) => grouped.set(t, []));
    model.questions.forEach((q) => grouped.get(q.type)?.push(q));

    let secNum = 1;
    for (const type of QUESTION_TYPE_ORDER) {
      const qs = grouped.get(type) || [];
      if (qs.length === 0) continue;

      const secPoints = qs.reduce((s, q) => s + (q.points ?? 1), 0);
      blocks.push(
        new Paragraph({
          spacing: { before: 240, after: 120 },
          border: {
            bottom: { style: BorderStyle.SINGLE, size: 10, color: activeHex },
          },
          children: [
            new TextRun({
              text: `Q${secNum++}: ${QUESTION_TYPE_LABELS[type] || type}`,
              bold: true,
              size: 26,
              color: activeHex,
            }),
            new TextRun({
              text: showMarks
                ? `   (${qs.length} items · ${secPoints} marks)`
                : `   (${qs.length} items)`,
              size: 19,
              color: '64748B',
            }),
          ],
        })
      );

      for (let i = 0; i < qs.length; i++) {
        const q = qs[i];
        let qText = q.question || '';
        if (q.type === '√ or X' && !isAnswer) qText += '   (       )';
        if (q.type === 'Choose all' && !/[Cc]hoose all/i.test(qText)) {
          qText += ' (Choose all that apply)';
        }

        const qRuns: TextRun[] = [
          new TextRun({ text: `${i + 1}. `, bold: true, size: 22, color: activeHex }),
          ...buildDocxRuns(qText, { bold: true, size: 22, color: '0F172A' }),
        ];
        if (showMarks && q.points) {
          qRuns.push(
            new TextRun({
              text: `  [${q.points} ${q.points === 1 ? 'mark' : 'marks'}]`,
              size: 18,
              color: '64748B',
            })
          );
        }

        blocks.push(
          new Paragraph({
            spacing: { before: 120, after: 60 },
            keepNext: true,
            children: qRuns,
          })
        );

        if (q.image) {
          const raster = imageCache.get(q.image);
          if (raster) {
            const dims = fitDimensions(raster.width, raster.height, 260, 150);
            blocks.push(
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 60, after: 80 },
                children: [
                  new ImageRun({
                    type: 'png',
                    data: raster.uint8Array,
                    transformation: dims,
                  }),
                ],
              })
            );
          }
        }

        if ((q.type === 'choose' || q.type === 'Choose all') && q.options && q.options.length > 0) {
          blocks.push(buildOptionsGrid(q, isAnswer));
        }

        if (
          !isAnswer &&
          q.type !== 'choose' &&
          q.type !== 'Choose all' &&
          q.type !== '√ or X' &&
          q.type !== 'Complete' &&
          q.type !== 'Correct'
        ) {
          const lineCount =
            q.type === 'Problems'
              ? 3
              : q.type === 'Answer The Following' ||
                q.type === 'Give Reason' ||
                q.type === 'Compare' ||
                q.type === 'Practical experiment'
              ? 2
              : 1;
          for (let l = 0; l < lineCount; l++) {
            blocks.push(
              new Paragraph({
                indent: { left: 260 },
                spacing: { before: 100, after: 60 },
                children: [
                  new TextRun({
                    text: '___________________________________________________________________________',
                    color: '94A3B8',
                    size: 18,
                  }),
                ],
              })
            );
          }
        }

        if (isAnswer) {
          if (q.type === 'Compare') {
            blocks.push(buildCompareAnswerTable(q));
            blocks.push(new Paragraph({ spacing: { before: 0, after: 80 }, children: [] }));
          } else {
            let ansText = q.answer || 'No answer provided';
            if (q.type === 'choose' && q.options) {
              const idx = q.options.findIndex((o) => o === ansText);
              if (idx >= 0) ansText = `${String.fromCharCode(65 + idx)}. ${ansText}`;
            }
            const lines = ansText.split(/\r?\n/).filter((line) => line.trim().length > 0);
            if (lines.length <= 1) {
              blocks.push(
                new Paragraph({
                  indent: { left: 260 },
                  spacing: { before: 40, after: 100 },
                  children: [
                    new TextRun({ text: 'Answer: ', bold: true, size: 20, color: 'D97706' }),
                    ...buildDocxRuns(ansText, { bold: true, size: 20, color: '15803D' }),
                  ],
                })
              );
            } else {
              lines.forEach((line, li) => {
                blocks.push(
                  new Paragraph({
                    indent: { left: 260 },
                    spacing: { before: li === 0 ? 40 : 15, after: li === lines.length - 1 ? 100 : 15 },
                    children:
                      li === 0
                        ? [
                            new TextRun({ text: 'Answer: ', bold: true, size: 20, color: 'D97706' }),
                            ...buildDocxRuns(line, { bold: true, size: 20, color: '15803D' }),
                          ]
                        : buildDocxRuns(line, { bold: true, size: 20, color: '15803D' }),
                  })
                );
              });
            }
          }
        }
      }
    }

    return blocks;
  };

  const docSections: {
    properties: Record<string, unknown>;
    headers: { default: Header };
    footers: { default: Footer };
    children: (Paragraph | Table)[];
  }[] = [];

  const pushSection = async (model: ExamModel, isAnswer: boolean, first: boolean) => {
    const children = await buildModelChildren(model, isAnswer);
    const headerChildren: Paragraph[] = [
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        children: [
          new TextRun({
            text: `${getEffectiveTitle(settings, isAnswer)} · ${model.modelLabel}`,
            size: 16,
            color: '64748B',
          }),
        ],
      }),
    ];

    if (watermarkRaster) {
      const wmDims = fitDimensions(watermarkRaster.width, watermarkRaster.height, 360, 360);
      headerChildren.push(
        new Paragraph({
          children: [
            new ImageRun({
              type: 'png',
              data: watermarkRaster.uint8Array,
              transformation: wmDims,
              floating: {
                horizontalPosition: {
                  relative: HorizontalPositionRelativeFrom.PAGE,
                  align: HorizontalPositionAlign.CENTER,
                },
                verticalPosition: {
                  relative: VerticalPositionRelativeFrom.PAGE,
                  align: VerticalPositionAlign.CENTER,
                },
                behindDocument: true,
              },
            }),
          ],
        })
      );
    }

    docSections.push({
      properties: {
        type: first ? undefined : SectionType.NEXT_PAGE,
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 860, bottom: 860, left: 1000, right: 1000 },
        },
      },
      headers: {
        default: new Header({
          children: headerChildren,
        }),
      },
      footers: {
        default: new Footer({
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                new TextRun({ text: 'Page ', size: 16, color: '64748B' }),
                new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '64748B' }),
                new TextRun({ text: ' of ', size: 16, color: '64748B' }),
                new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: '64748B' }),
              ],
            }),
          ],
        }),
      },
      children,
    });
  };

  let isFirst = true;
  for (const model of models) {
    if (kind === 'exam' || kind === 'combined') {
      await pushSection(model, false, isFirst);
      isFirst = false;
    }
    if (kind === 'answer' || kind === 'combined') {
      await pushSection(model, true, isFirst);
      isFirst = false;
    }
  }

  const doc = new Document({ sections: docSections });
  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateTag = new Date().toISOString().split('T')[0];
  const prefix = isRevision ? 'Revision' : 'Exam';
  const suffix =
    kind === 'exam' ? prefix : kind === 'answer' ? 'Answer_Key' : `${prefix}_And_Answers`;
  a.href = url;
  a.download = `${getGradeFilePrefix(settings.gradeLabel)}_${suffix}_${dateTag}.docx`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    if (a.parentNode) a.parentNode.removeChild(a);
    URL.revokeObjectURL(url);
  }, 60000);
}
