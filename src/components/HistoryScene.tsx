import React from 'react';
import { ArrowLeft, ArrowRight, FolderOpen, Trash2 } from 'lucide-react';
import { tr } from '../i18n/translations';
import { HistoryEntry, UiLang } from '../types/exam';
import { soundFx } from '../utils/soundFx';

interface HistorySceneProps {
  lang: UiLang;
  history: HistoryEntry[];
  onLoadEntry: (entry: HistoryEntry) => void;
  onClearHistory: () => Promise<void>;
  onBack: () => void;
}

export const HistoryScene: React.FC<HistorySceneProps> = ({
  lang,
  history,
  onLoadEntry,
  onClearHistory,
  onBack,
}) => {
  const isAr = lang === 'ar';

  return (
    <section className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-white/10">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {tr(lang, 'historyHeading')}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {tr(lang, 'historySub')}
          </p>
        </div>

        {history.length > 0 && (
          <button
            type="button"
            onClick={() => {
              soundFx.playTap();
              onClearHistory();
            }}
            className="px-4 py-2 rounded-xl bg-red-500/10 border border-red-500/20 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-500 hover:text-white transition flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> {tr(lang, 'clearHistoryBtn')}
          </button>
        )}
      </div>

      {history.length === 0 ? (
        <div className="p-12 rounded-2xl border border-dashed border-slate-300 dark:border-white/15 text-center">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            {tr(lang, 'noHistoryTitle')}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {tr(lang, 'noHistoryDesc')}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {history.map((entry) => (
            <button
              key={entry.id}
              type="button"
              onClick={() => {
                soundFx.playSelect();
                onLoadEntry(entry);
              }}
              className="studio-card text-start p-5 rounded-2xl bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-white/10 hover:border-[#0070D1] transition flex items-start justify-between gap-4 cursor-pointer"
            >
              <div className="space-y-1.5 min-w-0">
                <div dir="ltr" className="text-xs font-mono text-[#0070D1] dark:text-sky-400 font-semibold w-fit">
                  {entry.date}
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                  {isAr
                    ? `${entry.totalQuestions} سؤال · ${entry.models} ${entry.models === 1 ? 'نموذج' : 'نماذج'}`
                    : `${entry.totalQuestions} Questions · ${entry.models} ${entry.models === 1 ? 'Model' : 'Models'}`}
                </div>
                <div dir="ltr" className="text-xs text-slate-500 dark:text-slate-400 truncate text-left">
                  {entry.units?.join(', ') || 'Mixed Units'}
                </div>
              </div>
              <FolderOpen className="w-5 h-5 text-slate-400 shrink-0 mt-1" />
            </button>
          ))}
        </div>
      )}

      <div className="pt-6 border-t border-slate-200 dark:border-white/10">
        <button
          type="button"
          onClick={() => {
            soundFx.playTap();
            onBack();
          }}
          className="px-4 py-2.5 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-sm font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-2 cursor-pointer"
        >
          {isAr ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
          {tr(lang, 'backToSources')}
        </button>
      </div>
    </section>
  );
};
