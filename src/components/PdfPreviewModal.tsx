import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, X, ZoomIn, ZoomOut } from 'lucide-react';
import { tr } from '../i18n/translations';
import { ExamModel, ExamSettings, PdfStyleId, UiLang } from '../types/exam';
import {
  PDF_STYLE_OPTIONS,
  PdfExportKind,
  RenderedPageMeta,
  exportToPdf,
  generatePaginatedA4Html,
} from '../utils/exportPdf';

interface PdfPreviewModalProps {
  lang?: UiLang;
  open: boolean;
  onClose: () => void;
  models: ExamModel[];
  settings: ExamSettings;
  onUpdateSettings: (patch: Partial<ExamSettings>) => void;
  allowPdf?: boolean;
  allowAnswerKey?: boolean;
  onVerifyExport?: (
    format: 'pdf' | 'docx' | 'pptx',
    countValue: number,
    editionMode?: 'exam' | 'revision',
    questionCount?: number,
    exportKind?: 'exam' | 'answer' | 'combined'
  ) => Promise<boolean>;
  onNotify?: (msg: string, isError?: boolean) => void;
}

export const PdfPreviewModal: React.FC<PdfPreviewModalProps> = ({
  lang = 'ar',
  open,
  onClose,
  models,
  settings,
  onUpdateSettings,
  allowPdf = true,
  allowAnswerKey = true,
  onVerifyExport,
  onNotify,
}) => {
  const [kind, setKind] = useState<PdfExportKind>('exam');
  const [pages, setPages] = useState<RenderedPageMeta[]>([]);
  const [pageIdx, setPageIdx] = useState(0);
  const [zoom, setZoom] = useState(0.76);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  const isAr = lang === 'ar';
  const isRevision = settings.editionMode === 'revision';

  useEffect(() => {
    if (!allowAnswerKey && kind !== 'exam') {
      setKind('exam');
      setPageIdx(0);
    }
  }, [allowAnswerKey, kind]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    generatePaginatedA4Html(models, settings, kind)
      .then((res) => {
        if (!cancelled) {
          setPages(res);
          setPageIdx((prev) => Math.min(prev, Math.max(0, res.length - 1)));
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, kind, models, settings]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setPageIdx((p) => Math.min(pages.length - 1, p + 1));
      if (e.key === 'ArrowLeft') setPageIdx((p) => Math.max(0, p - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, pages.length, onClose]);

  if (!open) return null;

  const handleDownload = async () => {
    if (!allowPdf) {
      onNotify?.(
        isAr
          ? 'تصدير PDF غير مفعل في باقتك الحالية.'
          : 'PDF export is disabled on your current plan.',
        true
      );
      return;
    }
    setExporting(true);
    try {
      if (!allowAnswerKey && kind !== 'exam') {
        onNotify?.(
          isAr
            ? 'نموذج الإجابة غير متاح في الباقة الاقتصادية (Eco).'
            : 'Answer Key export is not available on the Eco plan.',
          true
        );
        return;
      }
      if (onVerifyExport) {
        const rendered = pages.length > 0 ? pages : await generatePaginatedA4Html(models, settings, kind);
        const qCount = models[0]?.questions.length || 0;
        const allowed = await onVerifyExport(
          'pdf',
          Math.max(1, rendered.length),
          settings.editionMode,
          qCount,
          kind
        );
        if (!allowed) return;
      }
      await exportToPdf(models, settings, kind);
      onNotify?.(isAr ? 'تم تصدير ملف PDF بنجاح!' : 'PDF exported successfully.');
    } finally {
      setExporting(false);
    }
  };

  const currentPage = pages[pageIdx];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        className="w-full max-w-6xl max-h-[94vh] rounded-3xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-white/10 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-wrap">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {isAr ? 'معاينة PDF المباشرة (A4)' : 'Live A4 PDF Preview'}
            </h2>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-white/5">
              {(
                [
                  {
                    id: 'exam',
                    label: isAr
                      ? isRevision
                        ? 'المراجعة'
                        : 'الامتحان'
                      : isRevision
                      ? 'Revision'
                      : 'Exam',
                  },
                  { id: 'answer', label: isAr ? 'نموذج الإجابة' : 'Answer Key' },
                  { id: 'combined', label: isAr ? 'شامل' : 'Combined' },
                ] as const
              )
                .filter((tab) => allowAnswerKey || tab.id === 'exam')
                .map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setPageIdx(0);
                      setKind(tab.id);
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      kind === tab.id
                        ? 'bg-[#0070D1] text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Quick PDF Style Picker */}
            <select
              value={settings.pdfStyle}
              onChange={(e) => onUpdateSettings({ pdfStyle: e.target.value as PdfStyleId })}
              className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs font-bold text-slate-800 dark:text-white"
            >
              {PDF_STYLE_OPTIONS.map((st) => (
                <option key={st.id} value={st.id}>
                  {isAr ? st.nameAr : st.name}
                </option>
              ))}
            </select>

            {/* Quick Max Pages Picker */}
            <select
              value={settings.maxPages ?? ''}
              onChange={(e) =>
                onUpdateSettings({ maxPages: e.target.value ? Number(e.target.value) : null })
              }
              className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs font-bold text-slate-800 dark:text-white"
            >
              <option value="">
                {tr(lang, 'maxPagesLabel')}: {tr(lang, 'unlimitedPages')}
              </option>
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {isAr ? `حد أقصى ${n} صفحة` : `Max ${n} page${n > 1 ? 's' : ''}`}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={exporting || loading}
              onClick={handleDownload}
              className="px-4 py-2 rounded-xl bg-[#0070D1] hover:bg-[#0080EE] text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              {exporting
                ? isAr
                  ? 'بيتحمل...'
                  : 'Saving...'
                : isAr
                ? 'تحميل PDF'
                : 'Download PDF'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="p-2 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 hover:bg-red-500 hover:text-white transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Instant Scaled A4 Viewport (strictly LTR) */}
        <div
          dir="ltr"
          className="flex-1 overflow-auto bg-slate-200 dark:bg-[#050811] p-6 flex justify-center items-start min-h-[380px]"
        >
          {loading ? (
            <div className="self-center text-center space-y-3">
              <div className="w-9 h-9 border-4 border-slate-300 dark:border-white/15 border-t-[#0070D1] rounded-full animate-spin mx-auto" />
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {isAr ? 'بنجهز صفحات الـ A4...' : 'Rendering A4 layout...'}
              </p>
            </div>
          ) : currentPage ? (
            <div
              style={{
                width: `${Math.round(794 * zoom)}px`,
                height: `${Math.round(1123 * zoom)}px`,
              }}
              className="shrink-0 shadow-2xl rounded-md overflow-hidden bg-white"
            >
              <div
                style={{
                  width: '794px',
                  height: '1123px',
                  transform: `scale(${zoom})`,
                  transformOrigin: 'top left',
                }}
                dangerouslySetInnerHTML={{ __html: currentPage.pageHtml }}
              />
            </div>
          ) : null}
        </div>

        {/* Footer Controls */}
        <div className="px-6 py-3 border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pageIdx <= 0 || loading}
              onClick={() => setPageIdx((p) => Math.max(0, p - 1))}
              className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1 disabled:opacity-35 cursor-pointer"
            >
              {isAr ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
              {isAr ? 'السابق' : 'Prev'}
            </button>
            <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums px-2">
              {isAr
                ? `صفحة ${pages.length ? pageIdx + 1 : 0} من ${pages.length}`
                : `Page ${pages.length ? pageIdx + 1 : 0} of ${pages.length}`}
            </span>
            <button
              type="button"
              disabled={pageIdx >= pages.length - 1 || loading}
              onClick={() => setPageIdx((p) => Math.min(pages.length - 1, p + 1))}
              className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1 disabled:opacity-35 cursor-pointer"
            >
              {isAr ? 'التالي' : 'Next'}
              {isAr ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.1).toFixed(2))))}
              className="p-1.5 rounded-lg bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-200 cursor-pointer"
              aria-label="Zoom out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="font-mono tabular-nums w-12 text-center text-slate-700 dark:text-slate-200">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.3, Number((z + 0.1).toFixed(2))))}
              className="p-1.5 rounded-lg bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-200 cursor-pointer"
              aria-label="Zoom in"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
