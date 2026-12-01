import JSZip from 'jszip';
import PptxGenJS from 'pptxgenjs';
import {
  ExamModel,
  ExamSettings,
  PptThemeId,
  QUESTION_TYPE_LABELS,
  QUESTION_TYPE_ORDER,
  Question,
  QuestionType,
} from '../types/exam';
import { getCorrectAnswersArray } from './examEngine';
import { parseCompareAnswerTable } from './compareTable';
import { rasterizeImageToPng } from './imageHelpers';
import { parseRichText, stripRichTags } from './richText';

export interface PptxExportResult {
  fileName: string;
  downloadUrl: string;
  slideCount: number;
  blob: Blob;
  partLabel?: string;
}

export interface PptxExportOptions {
  partLabel?: string;
  skipDownload?: boolean;
}

export interface PptChapterInput {
  name: string;
  lessonsSummary?: string;
  models: ExamModel[];
}

interface ThemeTokens {
  id: PptThemeId;
  bg: string;
  headerBg: string;
  card: string;
  cardBorder: string;
  accent: string;
  secondaryAccent: string;
  text: string;
  cardText: string;
  muted: string;
  successBg: string;
  successBorder: string;
  successText: string;
  headingFont: string;
  bodyFont: string;
  coverBg: string;
}

const PPT_THEMES: Record<PptThemeId, ThemeTokens> = {
  'midnight-dark': {
    id: 'midnight-dark',
    bg: '070B14',
    coverBg: '050811',
    headerBg: '0F172A',
    card: '131C31',
    cardBorder: '263554',
    accent: '0070D1',
    secondaryAccent: '38BDF8',
    text: 'F8FAFC',
    cardText: 'F8FAFC',
    muted: '94A3B8',
    successBg: '064E3B',
    successBorder: '10B981',
    successText: '6EE7B7',
    headingFont: 'Calibri',
    bodyFont: 'Calibri',
  },
  'academic-classic': {
    id: 'academic-classic',
    bg: 'FAF8F5',
    coverBg: '1E3A8A',
    headerBg: '1E3A8A',
    card: 'FFFFFF',
    cardBorder: 'CBD5E1',
    accent: '1E3A8A',
    secondaryAccent: 'D97706',
    text: '0F172A',
    cardText: '0F172A',
    muted: '475569',
    successBg: 'ECFDF5',
    successBorder: '15803D',
    successText: '14532D',
    headingFont: 'Georgia',
    bodyFont: 'Calibri',
  },
  'emerald-science': {
    id: 'emerald-science',
    bg: '052E2B',
    coverBg: '042220',
    headerBg: '0F766E',
    card: 'FFFFFF',
    cardBorder: '99F6E4',
    accent: 'F59E0B',
    secondaryAccent: '5EEAD4',
    text: 'FFFFFF',
    cardText: '0F172A',
    muted: 'A7F3D0',
    successBg: 'D1FAE5',
    successBorder: '059669',
    successText: '064E3B',
    headingFont: 'Trebuchet MS',
    bodyFont: 'Verdana',
  },
};

function computeQuestionFontSize(text: string): number {
  const len = stripRichTags(text || '').length;
  if (len > 220) return 18;
  if (len > 140) return 21;
  if (len > 85) return 24;
  return 27;
}

function buildPptxRuns(
  rawText: string,
  base: PptxGenJS.TextPropsOptions
): PptxGenJS.TextProps[] {
  return parseRichText(rawText).map((seg) => ({
    text: seg.text,
    options: {
      ...base,
      bold: Boolean(base.bold || seg.bold),
      italic: Boolean(base.italic || seg.italic),
      ...(seg.underline ? { underline: { style: 'sng' } } : {}),
    },
  }));
}

interface AnimEntry {
  spid: string;
  step: number;
  effect: 'fly' | 'fade';
}

function buildSlideTimingXml(slideXml: string): string {
  if (slideXml.includes('<p:timing')) return slideXml;

  const entries: AnimEntry[] = [];
  const tagRegex = /<p:cNvPr\b([^>]*?)>/g;
  let match: RegExpExecArray | null;
  while ((match = tagRegex.exec(slideXml)) !== null) {
    const attrs = match[1];
    const idMatch = /\bid="(\d+)"/.exec(attrs);
    const nameMatch = /\bname="pptanim_(\d+)_(fly|fade)"/.exec(attrs);
    if (idMatch && nameMatch) {
      entries.push({
        spid: idMatch[1],
        step: Number(nameMatch[1]),
        effect: nameMatch[2] as 'fly' | 'fade',
      });
    }
  }

  if (entries.length === 0) return slideXml;

  const stepMap = new Map<number, AnimEntry[]>();
  for (const item of entries) {
    const arr = stepMap.get(item.step) || [];
    arr.push(item);
    stepMap.set(item.step, arr);
  }
  const sortedSteps = Array.from(stepMap.keys()).sort((a, b) => a - b);

  let ctnId = 5;
  const nextId = () => String(ctnId++);

  const animNodes: string[] = [];
  const bldItems: string[] = [];
  const seenSpids = new Set<string>();

  sortedSteps.forEach((stepNum, groupIdx) => {
    const delayMs = groupIdx * 160;
    const groupEntries = stepMap.get(stepNum) || [];

    for (const item of groupEntries) {
      if (!seenSpids.has(item.spid)) {
        seenSpids.add(item.spid);
        bldItems.push(`<p:bldP spid="${item.spid}" grpId="0"/>`);
      }

      const presetID = item.effect === 'fly' ? '42' : '10';
      const presetSubtype = item.effect === 'fly' ? '4' : '0';
      const mainCtn = nextId();
      const setCtn = nextId();
      const fadeCtn = nextId();

      const flyAnimXml =
        item.effect === 'fly'
          ? `<p:anim calcmode="lin" valueType="num">` +
            `<p:cBhvr>` +
            `<p:cTn id="${nextId()}" dur="460" decel="50000" fill="hold"/>` +
            `<p:tgtEl><p:spTgt spid="${item.spid}"/></p:tgtEl>` +
            `<p:attrNameLst><p:attrName>ppt_y</p:attrName></p:attrNameLst>` +
            `</p:cBhvr>` +
            `<p:tavLst>` +
            `<p:tav tm="0"><p:val><p:strVal val="#ppt_y+0.075"/></p:val></p:tav>` +
            `<p:tav tm="100000"><p:val><p:strVal val="#ppt_y"/></p:val></p:tav>` +
            `</p:tavLst>` +
            `</p:anim>`
          : '';

      animNodes.push(
        `<p:par>` +
          `<p:cTn id="${mainCtn}" presetID="${presetID}" presetClass="entr" presetSubtype="${presetSubtype}" fill="hold" grpId="0" nodeType="withEffect">` +
          `<p:stCondLst><p:cond delay="${delayMs}"/></p:stCondLst>` +
          `<p:childTnLst>` +
          `<p:set>` +
          `<p:cBhvr>` +
          `<p:cTn id="${setCtn}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>` +
          `<p:tgtEl><p:spTgt spid="${item.spid}"/></p:tgtEl>` +
          `<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst>` +
          `</p:cBhvr>` +
          `<p:to><p:strVal val="visible"/></p:to>` +
          `</p:set>` +
          `<p:animEffect transition="in" filter="fade">` +
          `<p:cBhvr>` +
          `<p:cTn id="${fadeCtn}" dur="460" fill="hold"/>` +
          `<p:tgtEl><p:spTgt spid="${item.spid}"/></p:tgtEl>` +
          `</p:cBhvr>` +
          `</p:animEffect>` +
          flyAnimXml +
          `</p:childTnLst>` +
          `</p:cTn>` +
          `</p:par>`
      );
    }
  });

  const timingXml =
    `<p:timing>` +
    `<p:tnLst>` +
    `<p:par>` +
    `<p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot">` +
    `<p:childTnLst>` +
    `<p:seq concurrent="1" nextAc="seek">` +
    `<p:cTn id="2" dur="indefinite" nodeType="mainSeq">` +
    `<p:childTnLst>` +
    `<p:par>` +
    `<p:cTn id="3" fill="hold">` +
    `<p:stCondLst><p:cond delay="indefinite"/></p:stCondLst>` +
    `<p:childTnLst>` +
    `<p:par>` +
    `<p:cTn id="4" fill="hold">` +
    `<p:stCondLst><p:cond delay="0"/></p:stCondLst>` +
    `<p:childTnLst>${animNodes.join('')}</p:childTnLst>` +
    `</p:cTn>` +
    `</p:par>` +
    `</p:childTnLst>` +
    `</p:cTn>` +
    `</p:par>` +
    `</p:childTnLst>` +
    `</p:cTn>` +
    `<p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>` +
    `<p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst>` +
    `</p:seq>` +
    `</p:childTnLst>` +
    `</p:cTn>` +
    `</p:par>` +
    `</p:tnLst>` +
    `<p:bldLst>${bldItems.join('')}</p:bldLst>` +
    `</p:timing>`;

  return slideXml.replace('</p:sld>', `${timingXml}</p:sld>`);
}

async function applySlideAnimationsToPptxBlob(rawBlob: Blob): Promise<Blob> {
  const zip = await JSZip.loadAsync(rawBlob);
  const slidePaths = Object.keys(zip.files).filter((path) =>
    /^ppt\/slides\/slide\d+\.xml$/i.test(path)
  );

  await Promise.all(
    slidePaths.map(async (path) => {
      const file = zip.file(path);
      if (!file) return;
      const xml = await file.async('string');
      const animatedXml = buildSlideTimingXml(xml);
      zip.file(path, animatedXml);
    })
  );

  const outArrayBuffer = await zip.generateAsync({
    type: 'arraybuffer',
    compression: 'DEFLATE',
  });
  return new Blob([outArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  });
}

export function triggerReliableDownload(blob: Blob, fileName: string): string {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.style.display = 'none';
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    if (link.parentNode) link.parentNode.removeChild(link);
  }, 500);
  return url;
}

function sanitizeFileSegment(name: string): string {
  return name
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 48);
}

function getGradeFilePrefix(gradeLabel?: string): string {
  const g = (gradeLabel || 'Grade 4').trim();
  const safe = g.replace(/\s+/g, '');
  return safe ? `${safe}_Science` : 'Grade4_Science';
}

export async function bundlePptxPartsAsZip(
  parts: PptxExportResult[],
  isRevision: boolean,
  gradeLabel?: string
): Promise<{ fileName: string; downloadUrl: string }> {
  const zip = new JSZip();
  parts.forEach((p) => {
    zip.file(p.fileName, p.blob);
  });
  const ab = await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
  const zipBlob = new Blob([ab], { type: 'application/zip' });
  const dateTag = new Date().toISOString().split('T')[0];
  const fileName = `${getGradeFilePrefix(gradeLabel)}_${isRevision ? 'Revision' : 'Exam'}_Parts_${dateTag}.zip`;
  const downloadUrl = triggerReliableDownload(zipBlob, fileName);
  return { fileName, downloadUrl };
}

function groupQuestionsByType(questions: Question[]): Map<QuestionType, Question[]> {
  const grouped = new Map<QuestionType, Question[]>();
  QUESTION_TYPE_ORDER.forEach((t) => grouped.set(t, []));
  questions.forEach((q) => grouped.get(q.type)?.push(q));
  return grouped;
}

function countChapterSlides(
  chapter: PptChapterInput,
  placement: ExamSettings['pptAnswerPlacement']
): number {
  let total = 1; // Chapter Intro Slide
  for (const model of chapter.models) {
    if (model.questions.length === 0) continue;
    const grouped = groupQuestionsByType(model.questions);
    for (const type of QUESTION_TYPE_ORDER) {
      const qs = grouped.get(type) || [];
      if (qs.length === 0) continue;
      total += 1; // Section divider
      total += placement === 'interleaved' ? qs.length * 2 : qs.length;
    }
    if (placement === 'end') {
      total += 1 + model.questions.length; // Answer key divider + answer slides
    }
  }
  return total;
}

export function estimateSinglePptxSlideCount(
  models: ExamModel[],
  placement: ExamSettings['pptAnswerPlacement']
): number {
  let total = 0;
  for (const model of models) {
    if (model.questions.length === 0) continue;
    total += 1; // Cover slide
    const grouped = groupQuestionsByType(model.questions);
    for (const type of QUESTION_TYPE_ORDER) {
      const qs = grouped.get(type) || [];
      if (qs.length === 0) continue;
      total += 1; // Section divider
      total += placement === 'interleaved' ? qs.length * 2 : qs.length;
    }
    if (placement === 'end') {
      total += 1 + model.questions.length;
    }
  }
  return total;
}

export function estimateHubPptxSlideCount(
  chapters: PptChapterInput[],
  placement: ExamSettings['pptAnswerPlacement']
): number {
  const validChapters = chapters.filter((ch) => ch.models.some((m) => m.questions.length > 0));
  if (validChapters.length === 0) return 0;
  const hubPageSize = validChapters.length <= 8 ? 8 : 6;
  const hubSlidesCount = Math.ceil(validChapters.length / hubPageSize);
  let total = 1 + hubSlidesCount; // Main Cover + Hub Menu slides
  for (const ch of validChapters) {
    total += countChapterSlides(ch, placement);
  }
  return total;
}

export async function exportToPptx(
  models: ExamModel[],
  settings: ExamSettings,
  options: PptxExportOptions = {}
): Promise<PptxExportResult> {
  return buildPresentationCore({
    settings,
    singleModels: models,
    options,
  });
}

export async function exportChaptersHubPptx(
  chapters: PptChapterInput[],
  settings: ExamSettings,
  options: PptxExportOptions = {}
): Promise<PptxExportResult> {
  return buildPresentationCore({
    settings,
    chapters,
    options,
  });
}

async function buildPresentationCore({
  settings,
  singleModels,
  chapters,
  options = {},
}: {
  settings: ExamSettings;
  singleModels?: ExamModel[];
  chapters?: PptChapterInput[];
  options?: PptxExportOptions;
}): Promise<PptxExportResult> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  const theme = PPT_THEMES[settings.pptTheme || 'midnight-dark'] || PPT_THEMES['midnight-dark'];
  const isRevision = settings.editionMode === 'revision';
  const showMarks = !isRevision && settings.showPoints;
  const partLabel = options.partLabel?.trim() || '';

  const logoRaster = settings.logoData ? await rasterizeImageToPng(settings.logoData) : null;
  const watermarkRaster = settings.watermarkImage
    ? await rasterizeImageToPng(settings.watermarkImage, Math.min(0.25, settings.watermarkOpacity ?? 0.12))
    : null;

  const validChapters = (chapters || []).filter((ch) =>
    ch.models.some((m) => m.questions.length > 0)
  );
  const isChapterHubMode = validChapters.length > 0;
  const allImageQuestions: Question[] = isChapterHubMode
    ? validChapters.flatMap((ch) => ch.models.flatMap((m) => m.questions))
    : (singleModels || []).flatMap((m) => m.questions);

  const imageCache = new Map<string, string>();
  for (const q of allImageQuestions) {
    if (q.image && !imageCache.has(q.image)) {
      const raster = await rasterizeImageToPng(q.image);
      if (raster) imageCache.set(q.image, raster.dataUrl);
    }
  }

  const gradeDisplay = (settings.gradeLabel || 'Grade 4').trim();
  const effectiveTitle = (() => {
    const raw = (settings.title || '').trim();
    if (isRevision && (!raw || /Science Examination$/i.test(raw))) {
      return `${gradeDisplay} Science — Revision Sheet`;
    }
    return raw || `${gradeDisplay} Science Examination`;
  })();

  let slideCount = 0;

  const decorateSlideChrome = (
    slide: PptxGenJS.Slide,
    q: Question,
    qNum: number,
    revealAnswer: boolean
  ) => {
    const typeSubtitle = `${QUESTION_TYPE_LABELS[q.type] || q.type}${
      showMarks && q.points ? `  ·  ${q.points} Marks` : isRevision ? '  ·  Revision Practice' : ''
    }`;

    if (theme.id === 'midnight-dark') {
      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0,
        w: 0.14,
        h: 7.5,
        fill: { color: theme.accent },
      });
      slide.addShape(pptx.ShapeType.rect, {
        x: 0.14,
        y: 0,
        w: 13.193,
        h: 0.78,
        fill: { color: theme.headerBg },
      });
      slide.addShape(pptx.ShapeType.rect, {
        x: 0.14,
        y: 0.78,
        w: 13.193,
        h: 0.03,
        fill: { color: theme.accent },
      });
      slide.addText(typeSubtitle, {
        x: 0.5,
        y: 0.15,
        w: 8.8,
        h: 0.48,
        fontSize: 13,
        bold: true,
        color: theme.secondaryAccent,
        fontFace: theme.headingFont,
        valign: 'middle',
      });
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 10.55,
        y: 0.18,
        w: 2.35,
        h: 0.42,
        fill: { color: revealAnswer ? theme.successBorder : theme.accent },
        rectRadius: 0.08,
      });
      slide.addText(
        revealAnswer ? 'ANSWER KEY' : isRevision ? `REVISION #${qNum}` : `QUESTION ${qNum}`,
        {
          x: 10.55,
          y: 0.18,
          w: 2.35,
          h: 0.42,
          fontSize: 12,
          bold: true,
          color: 'FFFFFF',
          align: 'center',
          valign: 'middle',
          fontFace: theme.headingFont,
        }
      );
    } else if (theme.id === 'academic-classic') {
      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0,
        w: 13.333,
        h: 0.85,
        fill: { color: theme.headerBg },
      });
      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0.85,
        w: 13.333,
        h: 0.06,
        fill: { color: theme.secondaryAccent },
      });
      slide.addText(typeSubtitle, {
        x: 0.55,
        y: 0.16,
        w: 8.6,
        h: 0.52,
        fontSize: 14,
        bold: true,
        color: 'FFFFFF',
        fontFace: theme.headingFont,
        valign: 'middle',
      });
      slide.addShape(pptx.ShapeType.rect, {
        x: 10.45,
        y: 0.18,
        w: 2.4,
        h: 0.48,
        fill: { color: revealAnswer ? theme.successBorder : theme.secondaryAccent },
      });
      slide.addText(
        revealAnswer ? 'MODEL ANSWER' : isRevision ? `REV #${qNum}` : `ITEM #${qNum}`,
        {
          x: 10.45,
          y: 0.18,
          w: 2.4,
          h: 0.48,
          fontSize: 12,
          bold: true,
          color: 'FFFFFF',
          align: 'center',
          valign: 'middle',
          fontFace: theme.bodyFont,
        }
      );
    } else {
      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0,
        w: 13.333,
        h: 0.82,
        fill: { color: theme.headerBg },
      });
      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0.82,
        w: 13.333,
        h: 0.05,
        fill: { color: theme.accent },
      });
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 0.38,
        y: 1.02,
        w: 12.57,
        h: 5.88,
        fill: { color: 'F8FAFC' },
        line: { color: theme.cardBorder, width: 1.5 },
        rectRadius: 0.14,
      });
      slide.addText(typeSubtitle, {
        x: 0.5,
        y: 0.15,
        w: 8.6,
        h: 0.5,
        fontSize: 14,
        bold: true,
        color: 'FFFFFF',
        fontFace: theme.headingFont,
        valign: 'middle',
      });
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 10.45,
        y: 0.17,
        w: 2.45,
        h: 0.46,
        fill: { color: revealAnswer ? '10B981' : theme.accent },
        rectRadius: 0.22,
      });
      slide.addText(
        revealAnswer ? 'SOLUTION' : isRevision ? `REV ${qNum}` : `Q ${qNum}`,
        {
          x: 10.45,
          y: 0.17,
          w: 2.45,
          h: 0.46,
          fontSize: 13,
          bold: true,
          color: '042220',
          align: 'center',
          valign: 'middle',
          fontFace: theme.headingFont,
        }
      );
    }

    if (watermarkRaster) {
      slide.addImage({
        data: watermarkRaster.dataUrl,
        x: 4.9,
        y: 2.0,
        w: 3.5,
        h: 3.5,
        sizing: { type: 'contain', w: 3.5, h: 3.5 },
      });
    }
  };

  const addHubBackButton = (
    slide: PptxGenJS.Slide,
    hubSlideNum: number,
    placement: 'footer' | 'corner',
    darkSurface: boolean
  ) => {
    const x = placement === 'footer' ? 0.5 : 10.25;
    const y = placement === 'footer' ? 7.0 : 0.42;
    const w = placement === 'footer' ? 2.05 : 2.55;
    const h = placement === 'footer' ? 0.36 : 0.48;
    const bgColor = darkSurface ? '1E293B' : theme.card;
    const txtColor = darkSurface ? 'FFFFFF' : theme.accent;
    const borderColor = darkSurface ? theme.secondaryAccent : theme.accent;

    slide.addShape(pptx.ShapeType.roundRect, {
      x,
      y,
      w,
      h,
      fill: { color: bgColor },
      line: { color: borderColor, width: 1.2 },
      rectRadius: 0.14,
      hyperlink: { slide: hubSlideNum, tooltip: 'Back to Interactive Chapters Menu' },
    });
    slide.addText('⌂  Chapters Menu', {
      x,
      y,
      w,
      h,
      fontSize: placement === 'footer' ? 10.5 : 12,
      bold: true,
      color: txtColor,
      align: 'center',
      valign: 'middle',
      fontFace: theme.bodyFont,
    });
    slide.addShape(pptx.ShapeType.roundRect, {
      x,
      y,
      w,
      h,
      fill: { color: 'FFFFFF', transparency: 100 },
      rectRadius: 0.14,
      hyperlink: { slide: hubSlideNum, tooltip: 'Back to Interactive Chapters Menu' },
    });
  };

  const addQuestionSlide = (
    q: Question,
    qNum: number,
    modelLabel: string,
    revealAnswer: boolean,
    chapterContext?: { name: string; hubSlideNum: number }
  ) => {
    slideCount++;
    const slide = pptx.addSlide();
    slide.background = { color: theme.bg };
    const animateSlide = !revealAnswer;
    const animObj = (tag: string): { objectName?: string } =>
      animateSlide ? { objectName: tag } : {};

    decorateSlideChrome(slide, q, qNum, revealAnswer);

    const isScienceStage = theme.id === 'emerald-science';
    const contentX = isScienceStage ? 0.65 : 0.5;
    const hasImage = Boolean(q.image && imageCache.has(q.image));
    const maxW = isScienceStage ? 12.0 : 12.33;
    const leftWidth = hasImage ? (isScienceStage ? 7.15 : 7.45) : maxW;
    const questionTextColor = isScienceStage ? '0F172A' : theme.text;
    const metaTextColor = isScienceStage ? '475569' : theme.muted;

    let displayQ = `${qNum}. ${q.question}`;
    if (q.type === '√ or X' && !revealAnswer) displayQ += '  ( ..... )';
    if (q.type === 'Choose all' && !/[Cc]hoose all/i.test(displayQ)) {
      displayQ += ' (Choose all that apply)';
    }

    const qFontSize = computeQuestionFontSize(displayQ);
    slide.addText(
      buildPptxRuns(displayQ, {
        fontSize: qFontSize,
        bold: true,
        color: questionTextColor,
        fontFace: theme.headingFont,
      }),
      {
        ...animObj('pptanim_0_fly'),
        x: contentX,
        y: isScienceStage ? 1.2 : 1.05,
        w: leftWidth,
        h: 1.8,
        valign: 'top',
        wrap: true,
      }
    );

    if (q.meta) {
      slide.addText(`${q.meta.unit}  /  ${q.meta.concept}  /  ${q.meta.lesson}`, {
        ...animObj('pptanim_1_fade'),
        x: contentX,
        y: isScienceStage ? 2.95 : 2.88,
        w: leftWidth,
        h: 0.3,
        fontSize: 11,
        color: metaTextColor,
        fontFace: theme.bodyFont,
      });
    }

    if (hasImage && q.image) {
      const imgBoxX = isScienceStage ? 8.1 : 8.2;
      const imgBoxW = isScienceStage ? 4.55 : 4.6;
      slide.addShape(pptx.ShapeType.roundRect, {
        ...animObj('pptanim_1_fade'),
        x: imgBoxX,
        y: isScienceStage ? 1.2 : 1.08,
        w: imgBoxW,
        h: 3.3,
        fill: { color: 'FFFFFF' },
        line: { color: theme.cardBorder, width: 1.5 },
        rectRadius: 0.12,
      });
      slide.addImage({
        ...animObj('pptanim_1_fade'),
        data: imageCache.get(q.image)!,
        x: imgBoxX + 0.15,
        y: (isScienceStage ? 1.2 : 1.08) + 0.15,
        w: imgBoxW - 0.3,
        h: 3.0,
        sizing: { type: 'contain', w: imgBoxW - 0.3, h: 3.0 },
      });
    }

    if ((q.type === 'choose' || q.type === 'Choose all') && q.options && q.options.length > 0) {
      const correctSet = new Set(getCorrectAnswersArray(q));
      const startY = isScienceStage ? 3.35 : 3.32;
      const colW = hasImage ? 3.45 : (maxW - 0.3) / 2;
      const gapX = 0.3;
      const cardH = q.options.length > 4 ? 0.86 : 1.32;
      const gapY = 0.2;

      q.options.slice(0, 6).forEach((opt, oi) => {
        const col = oi % 2;
        const row = Math.floor(oi / 2);
        const x = contentX + col * (colW + gapX);
        const y = startY + row * (cardH + gapY);
        const letter = String.fromCharCode(65 + oi);
        const isCorrect =
          revealAnswer && (q.type === 'Choose all' ? correctSet.has(opt) : opt === q.answer);
        const animTag = `pptanim_${2 + oi}_fly`;

        slide.addShape(pptx.ShapeType.roundRect, {
          ...animObj(animTag),
          x,
          y,
          w: colW,
          h: cardH,
          fill: { color: isCorrect ? theme.successBg : theme.card },
          line: {
            color: isCorrect ? theme.successBorder : theme.cardBorder,
            width: isCorrect ? 2.5 : 1.2,
          },
          rectRadius: theme.id === 'academic-classic' ? 0.04 : 0.1,
        });

        if (theme.id === 'academic-classic') {
          slide.addShape(pptx.ShapeType.rect, {
            ...animObj(animTag),
            x,
            y,
            w: 0.08,
            h: cardH,
            fill: { color: isCorrect ? theme.successBorder : theme.accent },
          });
        }

        const prefix = q.type === 'Choose all' ? (isCorrect ? '☑ ' : '☐ ') : '';
        const optLen = stripRichTags(opt).length;
        slide.addText(
          buildPptxRuns(`${prefix}${letter}.  ${opt}${isCorrect ? '  ✓' : ''}`, {
            fontSize: optLen > 48 ? 14 : 16,
            bold: isCorrect,
            color: isCorrect ? theme.successText : theme.cardText,
            fontFace: theme.bodyFont,
          }),
          {
            ...animObj(animTag),
            x: x + 0.2,
            y: y + 0.08,
            w: colW - 0.38,
            h: cardH - 0.16,
            valign: 'middle',
            wrap: true,
          }
        );
      });
    } else if (revealAnswer && q.type === 'Compare') {
      const tbl = parseCompareAnswerTable(q.answer || '', q.question);
      const boxY = hasImage ? 4.5 : 3.35;
      const tblFontSize = tbl.rows.length >= 4 ? 13 : tbl.rows.length === 3 ? 14 : 15;
      const bodyEvenBg = theme.id === 'midnight-dark' ? '0F172A' : 'FFFFFF';
      const bodyOddBg = theme.id === 'midnight-dark' ? '16213A' : theme.successBg;
      const bodyFg = theme.id === 'midnight-dark' ? 'F1F5F9' : '0F172A';

      const tableRows: PptxGenJS.TableRow[] = [
        tbl.headers.map((h) => ({
          text: stripRichTags(h),
          options: {
            fill: { color: theme.successBorder },
            color: 'FFFFFF',
            bold: true,
            fontSize: tblFontSize,
            fontFace: theme.headingFont,
            align: 'left' as const,
            valign: 'middle' as const,
            margin: [6, 10, 6, 10] as [number, number, number, number],
          },
        })),
        ...tbl.rows.map((row, rIdx) =>
          row.map((cell, cIdx) => ({
            text: stripRichTags(cell),
            options: {
              fill: { color: rIdx % 2 === 0 ? bodyEvenBg : bodyOddBg },
              color: bodyFg,
              bold: cIdx === 0 && tbl.headers.length >= 3,
              fontSize: tblFontSize,
              fontFace: theme.bodyFont,
              align: 'left' as const,
              valign: 'middle' as const,
              margin: [6, 10, 6, 10] as [number, number, number, number],
            },
          }))
        ),
      ];

      slide.addTable(tableRows, {
        x: contentX,
        y: boxY,
        w: maxW,
        rowH: tbl.rows.length >= 4 ? 0.5 : 0.62,
        border: { type: 'solid', pt: 1.2, color: theme.successBorder },
        autoPage: false,
      });
    } else if (revealAnswer) {
      const boxY = hasImage ? 4.65 : 3.5;
      const boxH = hasImage ? 2.0 : 2.8;
      slide.addShape(pptx.ShapeType.roundRect, {
        x: contentX,
        y: boxY,
        w: maxW,
        h: boxH,
        fill: { color: theme.successBg },
        line: { color: theme.successBorder, width: 2.2 },
        rectRadius: 0.12,
      });
      const ansCleanLen = stripRichTags(q.answer || '').length;
      slide.addText(
        buildPptxRuns(`Model Answer:\n${q.answer || 'No answer provided'}`, {
          fontSize: ansCleanLen > 140 ? 18 : 22,
          bold: true,
          color: theme.successText,
          fontFace: theme.bodyFont,
        }),
        {
          x: contentX + 0.3,
          y: boxY + 0.2,
          w: maxW - 0.6,
          h: boxH - 0.4,
          valign: 'middle',
          wrap: true,
        }
      );
    } else if (q.type === '√ or X') {
      const btnW = (maxW - 0.4) / 2;
      slide.addShape(pptx.ShapeType.roundRect, {
        ...animObj('pptanim_2_fly'),
        x: contentX,
        y: 3.6,
        w: btnW,
        h: 1.5,
        fill: { color: theme.card },
        line: { color: theme.cardBorder, width: 1.5 },
        rectRadius: 0.12,
      });
      slide.addText('✓   True ( √ )', {
        ...animObj('pptanim_2_fly'),
        x: contentX,
        y: 3.6,
        w: btnW,
        h: 1.5,
        fontSize: 24,
        bold: true,
        color: theme.cardText,
        align: 'center',
        valign: 'middle',
        fontFace: theme.bodyFont,
      });
      slide.addShape(pptx.ShapeType.roundRect, {
        ...animObj('pptanim_3_fly'),
        x: contentX + btnW + 0.4,
        y: 3.6,
        w: btnW,
        h: 1.5,
        fill: { color: theme.card },
        line: { color: theme.cardBorder, width: 1.5 },
        rectRadius: 0.12,
      });
      slide.addText('✗   False ( X )', {
        ...animObj('pptanim_3_fly'),
        x: contentX + btnW + 0.4,
        y: 3.6,
        w: btnW,
        h: 1.5,
        fontSize: 24,
        bold: true,
        color: theme.cardText,
        align: 'center',
        valign: 'middle',
        fontFace: theme.bodyFont,
      });
    } else {
      const boxY = hasImage ? 4.65 : 3.65;
      const boxW = hasImage ? leftWidth : maxW;
      slide.addShape(pptx.ShapeType.roundRect, {
        ...animObj('pptanim_2_fly'),
        x: contentX,
        y: boxY,
        w: boxW,
        h: 1.8,
        fill: { color: theme.card },
        line: { color: theme.cardBorder, width: 1.2, dashType: 'dash' },
        rectRadius: 0.12,
      });
      slide.addText('Discuss / Write your scientific answer...', {
        ...animObj('pptanim_2_fly'),
        x: contentX + 0.25,
        y: boxY,
        w: boxW - 0.5,
        h: 1.8,
        fontSize: 16,
        italic: true,
        color: theme.id === 'midnight-dark' ? theme.muted : '64748B',
        align: 'center',
        valign: 'middle',
        fontFace: theme.bodyFont,
      });
    }

    const footerLabel = chapterContext
      ? `${effectiveTitle}  ·  ${chapterContext.name}  ·  ${modelLabel}  ·  Slide ${slideCount}`
      : `${effectiveTitle}${partLabel ? `  ·  ${partLabel}` : ''}  ·  ${modelLabel}  ·  Slide ${slideCount}`;

    if (chapterContext) {
      addHubBackButton(
        slide,
        chapterContext.hubSlideNum,
        'footer',
        theme.id === 'midnight-dark' || theme.id === 'emerald-science'
      );
      slide.addText(footerLabel, {
        x: 2.7,
        y: 7.03,
        w: 10.13,
        h: 0.3,
        fontSize: 10,
        color: theme.muted,
        align: 'right',
        fontFace: theme.bodyFont,
      });
    } else {
      slide.addText(footerLabel, {
        x: 0.5,
        y: 7.05,
        w: 12.33,
        h: 0.3,
        fontSize: 10,
        color: theme.muted,
        align: 'right',
        fontFace: theme.bodyFont,
      });
    }
  };

  const renderCoverSlide = ({
    subtitleText,
    statsText,
    hubJumpSlide,
  }: {
    subtitleText: string;
    statsText: string;
    hubJumpSlide?: number;
  }) => {
    slideCount++;
    const cover = pptx.addSlide();
    cover.background = { color: theme.coverBg };

    if (theme.id === 'midnight-dark') {
      cover.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0,
        w: 0.28,
        h: 7.5,
        fill: { color: theme.accent },
      });
      cover.addShape(pptx.ShapeType.rect, {
        x: 0.28,
        y: 0,
        w: 13.05,
        h: 0.12,
        fill: { color: theme.secondaryAccent },
      });
    } else if (theme.id === 'academic-classic') {
      cover.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 6.45,
        w: 13.333,
        h: 1.05,
        fill: { color: theme.secondaryAccent },
      });
      cover.addShape(pptx.ShapeType.rect, {
        x: 0.65,
        y: 0.65,
        w: 12.03,
        h: 0.05,
        fill: { color: theme.secondaryAccent },
      });
    } else {
      cover.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0,
        w: 13.333,
        h: 0.22,
        fill: { color: theme.accent },
      });
      cover.addShape(pptx.ShapeType.rect, {
        x: 9.8,
        y: 0.22,
        w: 3.533,
        h: 7.28,
        fill: { color: theme.headerBg },
      });
    }

    if (logoRaster) {
      cover.addImage({
        objectName: 'pptanim_0_fade',
        data: logoRaster.dataUrl,
        x: 10.9,
        y: 0.55,
        w: 1.8,
        h: 1.15,
        sizing: { type: 'contain', w: 1.8, h: 1.15 },
      });
    }

    if (settings.schoolName) {
      cover.addText(settings.schoolName.toUpperCase(), {
        objectName: 'pptanim_0_fly',
        x: 0.9,
        y: 1.1,
        w: 8.6,
        h: 0.45,
        fontSize: 15,
        bold: true,
        color: theme.id === 'academic-classic' ? 'FDE68A' : theme.secondaryAccent,
        fontFace: theme.headingFont,
      });
    }

    cover.addText(effectiveTitle, {
      objectName: 'pptanim_1_fly',
      x: 0.9,
      y: 1.72,
      w: 8.8,
      h: 1.35,
      fontSize: 40,
      bold: true,
      color: 'FFFFFF',
      fontFace: theme.headingFont,
    });

    cover.addText(subtitleText, {
      objectName: 'pptanim_2_fade',
      x: 0.9,
      y: 3.18,
      w: 8.8,
      h: 0.6,
      fontSize: 20,
      color: theme.id === 'academic-classic' ? 'DBEAFE' : theme.muted,
      fontFace: theme.bodyFont,
    });

    cover.addShape(pptx.ShapeType.roundRect, {
      objectName: 'pptanim_3_fly',
      x: 0.9,
      y: 4.1,
      w: 8.5,
      h: 1.0,
      fill: { color: theme.id === 'midnight-dark' ? theme.card : 'FFFFFF' },
      line: { color: theme.accent, width: 1.5 },
      rectRadius: 0.12,
    });
    cover.addText(statsText, {
      objectName: 'pptanim_3_fly',
      x: 1.05,
      y: 4.1,
      w: 8.2,
      h: 1.0,
      fontSize: 16,
      bold: true,
      color: theme.id === 'midnight-dark' ? 'FFFFFF' : '0F172A',
      align: 'center',
      valign: 'middle',
      fontFace: theme.bodyFont,
    });

    if (hubJumpSlide) {
      cover.addShape(pptx.ShapeType.roundRect, {
        objectName: 'pptanim_4_fly',
        x: 0.9,
        y: 5.38,
        w: 4.9,
        h: 0.66,
        fill: { color: theme.id === 'academic-classic' ? theme.secondaryAccent : theme.accent },
        rectRadius: 0.14,
        hyperlink: { slide: hubJumpSlide, tooltip: 'Open Interactive Chapters Menu' },
      });
      cover.addText('Open Interactive Chapters Menu   →', {
        objectName: 'pptanim_4_fly',
        x: 0.9,
        y: 5.38,
        w: 4.9,
        h: 0.66,
        fontSize: 15,
        bold: true,
        color: theme.id === 'emerald-science' ? '042220' : 'FFFFFF',
        align: 'center',
        valign: 'middle',
        fontFace: theme.headingFont,
      });
      cover.addShape(pptx.ShapeType.roundRect, {
        x: 0.9,
        y: 5.38,
        w: 4.9,
        h: 0.66,
        fill: { color: 'FFFFFF', transparency: 100 },
        rectRadius: 0.14,
        hyperlink: { slide: hubJumpSlide, tooltip: 'Open Interactive Chapters Menu' },
      });
    }
  };

  const renderModelQuestionSlides = (
    model: ExamModel,
    coverLabel: string,
    chapterContext?: { name: string; hubSlideNum: number }
  ) => {
    const grouped = groupQuestionsByType(model.questions);
    const orderedWithNumbers: { q: Question; num: number }[] = [];
    let globalIdx = 1;
    QUESTION_TYPE_ORDER.forEach((t) => {
      const qs = grouped.get(t) || [];
      qs.forEach((q) => orderedWithNumbers.push({ q, num: globalIdx++ }));
    });

    const addSectionDivider = (type: QuestionType, countInSec: number) => {
      slideCount++;
      const secSlide = pptx.addSlide();
      secSlide.background = {
        color: theme.id === 'academic-classic' ? theme.headerBg : theme.accent,
      };
      if (theme.id === 'academic-classic') {
        secSlide.addShape(pptx.ShapeType.rect, {
          x: 0,
          y: 3.15,
          w: 13.333,
          h: 0.06,
          fill: { color: theme.secondaryAccent },
        });
      }
      if (chapterContext) {
        addHubBackButton(secSlide, chapterContext.hubSlideNum, 'corner', true);
        secSlide.addText(chapterContext.name.toUpperCase(), {
          objectName: 'pptanim_0_fade',
          x: 0.8,
          y: 1.75,
          w: 11.7,
          h: 0.45,
          fontSize: 15,
          bold: true,
          color: theme.id === 'emerald-science' ? '042220' : 'E2E8F0',
          align: 'center',
          fontFace: theme.headingFont,
        });
      }
      secSlide.addText(QUESTION_TYPE_LABELS[type] || type, {
        objectName: 'pptanim_0_fly',
        x: 0.8,
        y: 2.35,
        w: 11.7,
        h: 1.2,
        fontSize: 38,
        bold: true,
        color: theme.id === 'emerald-science' ? '042220' : 'FFFFFF',
        align: 'center',
        fontFace: theme.headingFont,
      });
      secSlide.addText(`${countInSec} Questions  ·  ${coverLabel}`, {
        objectName: 'pptanim_1_fade',
        x: 0.8,
        y: 3.7,
        w: 11.7,
        h: 0.6,
        fontSize: 20,
        color: theme.id === 'emerald-science' ? '064E3B' : 'E2E8F0',
        align: 'center',
        fontFace: theme.bodyFont,
      });
    };

    if (settings.pptAnswerPlacement === 'interleaved') {
      for (const type of QUESTION_TYPE_ORDER) {
        const qs = grouped.get(type) || [];
        if (qs.length === 0) continue;
        addSectionDivider(type, qs.length);
        for (const item of orderedWithNumbers.filter((x) => x.q.type === type)) {
          addQuestionSlide(item.q, item.num, coverLabel, false, chapterContext);
          addQuestionSlide(item.q, item.num, coverLabel, true, chapterContext);
        }
      }
    } else {
      for (const type of QUESTION_TYPE_ORDER) {
        const qs = grouped.get(type) || [];
        if (qs.length === 0) continue;
        addSectionDivider(type, qs.length);
        for (const item of orderedWithNumbers.filter((x) => x.q.type === type)) {
          addQuestionSlide(item.q, item.num, coverLabel, false, chapterContext);
        }
      }

      slideCount++;
      const ansDiv = pptx.addSlide();
      ansDiv.background = { color: theme.successBorder };
      if (chapterContext) {
        addHubBackButton(ansDiv, chapterContext.hubSlideNum, 'corner', true);
      }
      ansDiv.addText(
        chapterContext
          ? `${chapterContext.name} — Answer Key`
          : `${coverLabel} — Answer Key`,
        {
          objectName: 'pptanim_0_fly',
          x: 0.8,
          y: 2.55,
          w: 11.7,
          h: 1.2,
          fontSize: 38,
          bold: true,
          color: 'FFFFFF',
          align: 'center',
          fontFace: theme.headingFont,
        }
      );
      ansDiv.addText(
        isRevision ? 'Revision Solutions Reference' : 'Model Answers & Marking Reference',
        {
          objectName: 'pptanim_1_fade',
          x: 0.8,
          y: 3.85,
          w: 11.7,
          h: 0.6,
          fontSize: 20,
          color: 'F8FAFC',
          align: 'center',
          fontFace: theme.bodyFont,
        }
      );

      for (const item of orderedWithNumbers) {
        addQuestionSlide(item.q, item.num, coverLabel, true, chapterContext);
      }
    }
  };

  if (isChapterHubMode) {
    const hubPageSize = validChapters.length <= 8 ? 8 : 6;
    const hubSlidesCount = Math.ceil(validChapters.length / hubPageSize);
    const firstHubSlideNum = 2;

    let cursorSlide = 1 + hubSlidesCount + 1;
    const chapterStartSlides = validChapters.map((ch) => {
      const start = cursorSlide;
      cursorSlide += countChapterSlides(ch, settings.pptAnswerPlacement);
      return start;
    });

    const totalQuestionsInDeck = validChapters.reduce(
      (sum, ch) => sum + (ch.models[0]?.questions.length || 0),
      0
    );

    // Slide 1: Cover Slide with direct CTA to Chapter Hub
    renderCoverSlide({
      subtitleText: `${
        settings.subtitle || (isRevision ? 'Interactive Revision Deck' : 'Interactive Multi-Chapter Deck')
      }  ·  ${validChapters.length} Chapters`,
      statsText: `${validChapters.length} Interactive Chapters   |   ${totalQuestionsInDeck} Questions   |   ${
        settings.gradeLabel || 'Grade 4'
      } Science   |   ${settings.dateLabel || new Date().toLocaleDateString()}`,
      hubJumpSlide: firstHubSlideNum,
    });

    // Slide 2..N: Interactive Chapter Menu Slides
    for (let pageIdx = 0; pageIdx < hubSlidesCount; pageIdx++) {
      slideCount++;
      const hubSlide = pptx.addSlide();
      hubSlide.background = { color: theme.bg };

      // Header chrome
      hubSlide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0,
        w: 13.333,
        h: 0.92,
        fill: { color: theme.headerBg },
      });
      hubSlide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0.92,
        w: 13.333,
        h: 0.05,
        fill: { color: theme.accent },
      });
      hubSlide.addText(
        hubSlidesCount > 1
          ? `INTERACTIVE CHAPTERS MENU  (${pageIdx + 1}/${hubSlidesCount})`
          : 'INTERACTIVE CHAPTERS MENU',
        {
          objectName: 'pptanim_0_fly',
          x: 0.55,
          y: 0.16,
          w: 8.5,
          h: 0.6,
          fontSize: 20,
          bold: true,
          color: 'FFFFFF',
          fontFace: theme.headingFont,
          valign: 'middle',
        }
      );
      hubSlide.addShape(pptx.ShapeType.roundRect, {
        x: 9.65,
        y: 0.22,
        w: 3.15,
        h: 0.48,
        fill: { color: theme.accent },
        rectRadius: 0.16,
      });
      hubSlide.addText(
        `${validChapters.length} CHAPTERS  ·  ${totalQuestionsInDeck} Qs`,
        {
          x: 9.65,
          y: 0.22,
          w: 3.15,
          h: 0.48,
          fontSize: 12,
          bold: true,
          color: theme.id === 'emerald-science' ? '042220' : 'FFFFFF',
          align: 'center',
          valign: 'middle',
          fontFace: theme.headingFont,
        }
      );

      hubSlide.addText(
        'Click any chapter card in Slide Show mode to jump directly to its questions:',
        {
          objectName: 'pptanim_0_fade',
          x: 0.55,
          y: 1.04,
          w: 12.2,
          h: 0.34,
          fontSize: 12.5,
          color: theme.muted,
          fontFace: theme.bodyFont,
        }
      );

      const sliceStart = pageIdx * hubPageSize;
      const pageItems = validChapters.slice(sliceStart, sliceStart + hubPageSize);
      const cols =
        pageItems.length <= 2
          ? pageItems.length
          : pageItems.length <= 4
          ? 2
          : pageItems.length <= 6
          ? 3
          : 4;
      const rows = Math.ceil(pageItems.length / cols);
      const areaX = 0.55;
      const areaY = 1.48;
      const areaW = 12.23;
      const areaH = hubSlidesCount > 1 ? 5.22 : 5.52;
      const gapX = 0.28;
      const gapY = 0.28;
      const cardW = (areaW - gapX * (cols - 1)) / cols;
      const cardH = (areaH - gapY * (rows - 1)) / rows;
      const cardBg = theme.id === 'emerald-science' ? 'FFFFFF' : theme.card;
      const cardText = theme.id === 'emerald-science' ? '0F172A' : theme.cardText;
      const cardMuted = theme.id === 'midnight-dark' ? '94A3B8' : '475569';

      pageItems.forEach((ch, localIdx) => {
        const globalIdx = sliceStart + localIdx;
        const targetSlide = chapterStartSlides[globalIdx];
        const col = localIdx % cols;
        const row = Math.floor(localIdx / cols);
        const cx = areaX + col * (cardW + gapX);
        const cy = areaY + row * (cardH + gapY);
        const qCount = ch.models[0]?.questions.length || 0;
        const typeCount = new Set((ch.models[0]?.questions || []).map((q) => q.type)).size;
        const animTag = `pptanim_${1 + (localIdx % 6)}_fly`;

        // Card container
        hubSlide.addShape(pptx.ShapeType.roundRect, {
          objectName: animTag,
          x: cx,
          y: cy,
          w: cardW,
          h: cardH,
          fill: { color: cardBg },
          line: { color: theme.accent, width: 1.8 },
          rectRadius: 0.14,
          hyperlink: { slide: targetSlide, tooltip: `Open ${ch.name}` },
        });

        // Top accent bar inside card
        hubSlide.addShape(pptx.ShapeType.rect, {
          objectName: animTag,
          x: cx,
          y: cy,
          w: cardW,
          h: 0.1,
          fill: { color: theme.accent },
        });

        // Chapter number badge
        hubSlide.addShape(pptx.ShapeType.roundRect, {
          objectName: animTag,
          x: cx + 0.24,
          y: cy + 0.24,
          w: 1.55,
          h: 0.34,
          fill: { color: theme.id === 'midnight-dark' ? '1E293B' : 'EFF6FF' },
          line: { color: theme.accent, width: 1 },
          rectRadius: 0.12,
        });
        hubSlide.addText(`CHAPTER ${String(globalIdx + 1).padStart(2, '0')}`, {
          objectName: animTag,
          x: cx + 0.24,
          y: cy + 0.24,
          w: 1.55,
          h: 0.34,
          fontSize: 10.5,
          bold: true,
          color: theme.id === 'midnight-dark' ? theme.secondaryAccent : theme.accent,
          align: 'center',
          valign: 'middle',
          fontFace: theme.headingFont,
        });

        // Chapter title
        const titleFontSize = cols === 4 ? 17 : rows === 1 ? 24 : 20;
        hubSlide.addText(ch.name || `Chapter ${globalIdx + 1}`, {
          objectName: animTag,
          x: cx + 0.24,
          y: cy + 0.68,
          w: cardW - 0.48,
          h: rows === 1 ? 1.15 : 0.72,
          fontSize: titleFontSize,
          bold: true,
          color: cardText,
          valign: 'top',
          wrap: true,
          fontFace: theme.headingFont,
        });

        // Included lessons summary
        const lessonsText = (ch.lessonsSummary || '').trim() || `${typeCount} question sections`;
        hubSlide.addText(lessonsText, {
          objectName: animTag,
          x: cx + 0.24,
          y: cy + (rows === 1 ? 1.95 : 1.44),
          w: cardW - 0.48,
          h: Math.max(0.45, cardH - (rows === 1 ? 2.85 : 2.18)),
          fontSize: cols === 4 ? 10.5 : 12,
          color: cardMuted,
          valign: 'top',
          wrap: true,
          fontFace: theme.bodyFont,
        });

        // Bottom stats + CTA button
        const footerY = cy + cardH - 0.62;
        hubSlide.addText(`${qCount} ${qCount === 1 ? 'Question' : 'Questions'}`, {
          objectName: animTag,
          x: cx + 0.24,
          y: footerY,
          w: Math.max(1.2, cardW - 1.85),
          h: 0.4,
          fontSize: cols === 4 ? 11 : 12.5,
          bold: true,
          color: cardMuted,
          valign: 'middle',
          fontFace: theme.bodyFont,
        });

        const btnW = cols === 4 ? 1.15 : 1.35;
        hubSlide.addShape(pptx.ShapeType.roundRect, {
          objectName: animTag,
          x: cx + cardW - btnW - 0.22,
          y: footerY,
          w: btnW,
          h: 0.4,
          fill: { color: theme.accent },
          rectRadius: 0.12,
        });
        hubSlide.addText('Open →', {
          objectName: animTag,
          x: cx + cardW - btnW - 0.22,
          y: footerY,
          w: btnW,
          h: 0.4,
          fontSize: cols === 4 ? 10.5 : 11.5,
          bold: true,
          color: theme.id === 'emerald-science' ? '042220' : 'FFFFFF',
          align: 'center',
          valign: 'middle',
          fontFace: theme.headingFont,
        });

        // Full-card invisible clickable hotspot (no text underlines, 100% hit area)
        hubSlide.addShape(pptx.ShapeType.roundRect, {
          x: cx,
          y: cy,
          w: cardW,
          h: cardH,
          fill: { color: 'FFFFFF', transparency: 100 },
          rectRadius: 0.14,
          hyperlink: { slide: targetSlide, tooltip: `Jump to ${ch.name}` },
        });
      });

      // Pagination links between Hub slides when > 8 chapters
      if (hubSlidesCount > 1) {
        if (pageIdx > 0) {
          const prevHub = firstHubSlideNum + pageIdx - 1;
          hubSlide.addShape(pptx.ShapeType.roundRect, {
            x: 0.55,
            y: 6.9,
            w: 2.3,
            h: 0.4,
            fill: { color: theme.card },
            line: { color: theme.accent, width: 1.2 },
            rectRadius: 0.12,
            hyperlink: { slide: prevHub },
          });
          hubSlide.addText('← Previous Chapters', {
            x: 0.55,
            y: 6.9,
            w: 2.3,
            h: 0.4,
            fontSize: 11,
            bold: true,
            color: theme.id === 'emerald-science' ? '0F172A' : theme.cardText,
            align: 'center',
            valign: 'middle',
            fontFace: theme.bodyFont,
          });
          hubSlide.addShape(pptx.ShapeType.roundRect, {
            x: 0.55,
            y: 6.9,
            w: 2.3,
            h: 0.4,
            fill: { color: 'FFFFFF', transparency: 100 },
            rectRadius: 0.12,
            hyperlink: { slide: prevHub },
          });
        }
        if (pageIdx < hubSlidesCount - 1) {
          const nextHub = firstHubSlideNum + pageIdx + 1;
          hubSlide.addShape(pptx.ShapeType.roundRect, {
            x: 10.48,
            y: 6.9,
            w: 2.3,
            h: 0.4,
            fill: { color: theme.accent },
            rectRadius: 0.12,
            hyperlink: { slide: nextHub },
          });
          hubSlide.addText('More Chapters →', {
            x: 10.48,
            y: 6.9,
            w: 2.3,
            h: 0.4,
            fontSize: 11,
            bold: true,
            color: theme.id === 'emerald-science' ? '042220' : 'FFFFFF',
            align: 'center',
            valign: 'middle',
            fontFace: theme.bodyFont,
          });
          hubSlide.addShape(pptx.ShapeType.roundRect, {
            x: 10.48,
            y: 6.9,
            w: 2.3,
            h: 0.4,
            fill: { color: 'FFFFFF', transparency: 100 },
            rectRadius: 0.12,
            hyperlink: { slide: nextHub },
          });
        }
      }
    }

    // Chapter Content Slides
    validChapters.forEach((ch, chIdx) => {
      // Chapter Hero / Landing Slide (target of Hub Card click)
      slideCount++;
      const chIntro = pptx.addSlide();
      chIntro.background = { color: theme.coverBg };

      if (theme.id === 'midnight-dark') {
        chIntro.addShape(pptx.ShapeType.rect, {
          x: 0,
          y: 0,
          w: 0.28,
          h: 7.5,
          fill: { color: theme.accent },
        });
      } else if (theme.id === 'academic-classic') {
        chIntro.addShape(pptx.ShapeType.rect, {
          x: 0,
          y: 6.55,
          w: 13.333,
          h: 0.95,
          fill: { color: theme.secondaryAccent },
        });
      } else {
        chIntro.addShape(pptx.ShapeType.rect, {
          x: 0,
          y: 0,
          w: 13.333,
          h: 0.22,
          fill: { color: theme.accent },
        });
      }

      addHubBackButton(chIntro, firstHubSlideNum, 'corner', true);

      chIntro.addText(
        `CHAPTER ${String(chIdx + 1).padStart(2, '0')} OF ${String(validChapters.length).padStart(2, '0')}`,
        {
          objectName: 'pptanim_0_fly',
          x: 0.9,
          y: 1.45,
          w: 9.0,
          h: 0.45,
          fontSize: 16,
          bold: true,
          color: theme.id === 'academic-classic' ? 'FDE68A' : theme.secondaryAccent,
          fontFace: theme.headingFont,
        }
      );

      chIntro.addText(ch.name, {
        objectName: 'pptanim_1_fly',
        x: 0.9,
        y: 2.05,
        w: 11.4,
        h: 1.35,
        fontSize: 42,
        bold: true,
        color: 'FFFFFF',
        fontFace: theme.headingFont,
      });

      if (ch.lessonsSummary) {
        chIntro.addText(ch.lessonsSummary, {
          objectName: 'pptanim_2_fade',
          x: 0.9,
          y: 3.5,
          w: 11.2,
          h: 0.9,
          fontSize: 18,
          color: theme.id === 'academic-classic' ? 'DBEAFE' : theme.muted,
          wrap: true,
          fontFace: theme.bodyFont,
        });
      }

      const chQs = ch.models[0]?.questions || [];
      const chSections = new Set(chQs.map((q) => q.type)).size;
      chIntro.addShape(pptx.ShapeType.roundRect, {
        objectName: 'pptanim_3_fly',
        x: 0.9,
        y: 4.75,
        w: 8.6,
        h: 0.95,
        fill: { color: theme.id === 'midnight-dark' ? theme.card : 'FFFFFF' },
        line: { color: theme.accent, width: 1.5 },
        rectRadius: 0.12,
      });
      chIntro.addText(
        `${chQs.length} Questions   |   ${chSections} Question Sections   |   ${
          ch.models.length > 1 ? `${ch.models.length} Models` : isRevision ? 'Revision Deck' : 'Exam Deck'
        }`,
        {
          objectName: 'pptanim_3_fly',
          x: 1.05,
          y: 4.75,
          w: 8.3,
          h: 0.95,
          fontSize: 16,
          bold: true,
          color: theme.id === 'midnight-dark' ? 'FFFFFF' : '0F172A',
          align: 'center',
          valign: 'middle',
          fontFace: theme.bodyFont,
        }
      );

      for (const model of ch.models) {
        if (model.questions.length === 0) continue;
        const coverLabel =
          isRevision && model.modelLabel === 'Standard Exam'
            ? 'Revision Edition'
            : model.modelLabel;
        renderModelQuestionSlides(model, coverLabel, {
          name: ch.name,
          hubSlideNum: firstHubSlideNum,
        });
      }
    });
  } else {
    const models = singleModels || [];
    for (const model of models) {
      const coverLabel =
        isRevision && model.modelLabel === 'Standard Exam'
          ? 'Revision Edition'
          : model.modelLabel;
      const totalMarks = model.questions.reduce((s, q) => s + (q.points ?? 1), 0);
      const statParts: string[] = [
        isRevision ? `${model.questions.length} Revision Questions` : `${model.questions.length} Questions`,
        `${settings.gradeLabel || 'Grade 4'} Science`,
      ];
      if (!isRevision && showMarks) statParts.push(`${totalMarks} Total Marks`);
      if (!isRevision && settings.showDuration) statParts.push(settings.duration || '45 Mins');
      if (settings.showDate) statParts.push(settings.dateLabel || new Date().toLocaleDateString());
      renderCoverSlide({
        subtitleText: `${partLabel ? `${partLabel}  ·  ` : ''}${
          settings.subtitle || (isRevision ? 'Interactive Revision Deck' : 'Comprehensive Evaluation')
        }  ·  ${coverLabel}`,
        statsText: statParts.join('   |   '),
      });
      renderModelQuestionSlides(model, coverLabel);
    }
  }

  const rawBlob = (await pptx.write({ outputType: 'blob' })) as Blob;
  if (!rawBlob || rawBlob.size === 0) {
    throw new Error('Generated PowerPoint presentation was empty.');
  }

  const animatedBlob = await applySlideAnimationsToPptxBlob(rawBlob);
  if (!animatedBlob || animatedBlob.size === 0) {
    throw new Error('Failed to finalize animated PowerPoint archive.');
  }

  const dateTag = new Date().toISOString().split('T')[0];
  const prefix = isChapterHubMode
    ? isRevision
      ? 'Interactive_Chapters_Revision'
      : 'Interactive_Chapters_Deck'
    : isRevision
    ? 'Revision_Deck'
    : 'Exam_Presentation';
  const partSeg = partLabel ? `${sanitizeFileSegment(partLabel)}_` : '';
  const fileName = `${partSeg}${getGradeFilePrefix(settings.gradeLabel)}_${prefix}_${dateTag}.pptx`;
  const downloadUrl = options.skipDownload
    ? URL.createObjectURL(animatedBlob)
    : triggerReliableDownload(animatedBlob, fileName);

  return { fileName, downloadUrl, slideCount, blob: animatedBlob, partLabel: partLabel || undefined };
}
