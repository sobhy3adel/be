import React, { useMemo, useState } from 'react';
import { Columns, Plus, Rows, Table2, Trash2 } from 'lucide-react';
import {
  CompareTableData,
  createDefaultCompareTable,
  parseCompareAnswerTable,
  serializeCompareTable,
} from '../utils/compareTable';
import { parseRichText } from '../utils/richText';

const CellRichText: React.FC<{ text: string }> = ({ text }) => (
  <>
    {parseRichText(text).map((seg, i) => {
      let node: React.ReactNode = seg.text;
      if (seg.underline) {
        node = (
          <u className="underline decoration-2 underline-offset-2 decoration-[#0070D1] dark:decoration-sky-400">
            {node}
          </u>
        );
      }
      if (seg.bold) node = <strong>{node}</strong>;
      if (seg.italic) node = <em>{node}</em>;
      return <React.Fragment key={i}>{node}</React.Fragment>;
    })}
  </>
);

interface CompareAnswerTableProps {
  answer: string;
  question?: string;
  compact?: boolean;
}

export const CompareAnswerTable: React.FC<CompareAnswerTableProps> = ({
  answer,
  question,
  compact = false,
}) => {
  const table = useMemo(() => parseCompareAnswerTable(answer, question), [answer, question]);

  return (
    <div
      dir="ltr"
      className={`overflow-x-auto rounded-xl border border-emerald-500/30 bg-white dark:bg-[#060913] ${
        compact ? 'mt-1' : 'mt-1.5'
      }`}
    >
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="bg-emerald-500/12 dark:bg-emerald-500/15 border-b border-emerald-500/25">
            {table.headers.map((h, hi) => (
              <th
                key={hi}
                className={`${
                  compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-2 text-xs'
                } font-extrabold text-emerald-800 dark:text-emerald-300 border-r last:border-r-0 border-emerald-500/20`}
              >
                <CellRichText text={h} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, ri) => (
            <tr
              key={ri}
              className="border-b last:border-b-0 border-slate-200/80 dark:border-white/10 odd:bg-white even:bg-slate-50/70 dark:odd:bg-[#060913] dark:even:bg-white/[0.02]"
            >
              {row.map((cell, ci) => (
                <td
                  key={ci}
                  className={`${
                    compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-2 text-xs'
                  } text-slate-700 dark:text-slate-200 border-r last:border-r-0 border-slate-200/80 dark:border-white/10 align-top ${
                    ci === 0 && table.headers.length >= 3 ? 'font-semibold text-slate-900 dark:text-white' : ''
                  }`}
                >
                  <CellRichText text={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

interface CompareTableEditorProps {
  value: string;
  question?: string;
  onChange: (nextSerialized: string) => void;
  lang?: 'ar' | 'en';
  compact?: boolean;
}

export const CompareTableEditor: React.FC<CompareTableEditorProps> = ({
  value,
  question,
  onChange,
  lang = 'ar',
  compact = false,
}) => {
  const [rawMode, setRawMode] = useState(false);

  const tableData: CompareTableData = useMemo(() => {
    if (!value || !value.trim()) {
      return createDefaultCompareTable(question);
    }
    return parseCompareAnswerTable(value, question);
  }, [value, question]);

  const commit = (next: CompareTableData) => {
    onChange(serializeCompareTable(next));
  };

  const handleHeaderChange = (colIdx: number, val: string) => {
    const nextHeaders = tableData.headers.map((h, i) => (i === colIdx ? val : h));
    commit({ headers: nextHeaders, rows: tableData.rows });
  };

  const handleCellChange = (rowIdx: number, colIdx: number, val: string) => {
    const nextRows = tableData.rows.map((r, ri) =>
      ri === rowIdx ? r.map((c, ci) => (ci === colIdx ? val : c)) : r
    );
    commit({ headers: tableData.headers, rows: nextRows });
  };

  const handleAddRow = () => {
    const emptyRow = new Array(tableData.headers.length).fill('');
    commit({ headers: tableData.headers, rows: [...tableData.rows, emptyRow] });
  };

  const handleRemoveRow = (rowIdx: number) => {
    if (tableData.rows.length <= 1) return;
    commit({
      headers: tableData.headers,
      rows: tableData.rows.filter((_, ri) => ri !== rowIdx),
    });
  };

  const handleAddColumn = () => {
    if (tableData.headers.length >= 5) return;
    commit({
      headers: [...tableData.headers, `Column ${tableData.headers.length + 1}`],
      rows: tableData.rows.map((r) => [...r, '']),
    });
  };

  const handleRemoveColumn = (colIdx: number) => {
    if (tableData.headers.length <= 2) return;
    commit({
      headers: tableData.headers.filter((_, ci) => ci !== colIdx),
      rows: tableData.rows.map((r) => r.filter((_, ci) => ci !== colIdx)),
    });
  };

  const handleResetTemplate = () => {
    commit(createDefaultCompareTable(question));
  };

  return (
    <div className="space-y-2 rounded-xl border border-emerald-500/30 bg-emerald-500/[0.04] p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
          <Table2 className="w-3.5 h-3.5" />
          <span>{lang === 'ar' ? 'جدول إجابة المقارنة (Compare Table)' : 'Compare Answer Table'}</span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {!rawMode && (
            <>
              <button
                type="button"
                onClick={handleAddRow}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#060913] border border-slate-200 dark:border-white/10 hover:border-emerald-500 text-[10.5px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <Rows className="w-3 h-3 text-emerald-600" />
                <span>{lang === 'ar' ? '+ صف' : '+ Row'}</span>
              </button>
              {tableData.headers.length < 5 && (
                <button
                  type="button"
                  onClick={handleAddColumn}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#060913] border border-slate-200 dark:border-white/10 hover:border-emerald-500 text-[10.5px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <Columns className="w-3 h-3 text-[#0070D1]" />
                  <span>{lang === 'ar' ? '+ عمود' : '+ Col'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleResetTemplate}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#060913] border border-slate-200 dark:border-white/10 hover:border-amber-500 text-[10.5px] font-semibold text-slate-500 dark:text-slate-300 cursor-pointer"
                title={lang === 'ar' ? 'إعادة ضبط أعمدة الجدول' : 'Reset table template'}
              >
                <Plus className="w-3 h-3 rotate-45 hidden" />
                <span>{lang === 'ar' ? 'قالب افتراضي' : 'Template'}</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setRawMode((v) => !v)}
            className="px-2 py-1 rounded-lg bg-white dark:bg-[#060913] border border-slate-200 dark:border-white/10 text-[10.5px] font-semibold text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            {rawMode
              ? lang === 'ar'
                ? 'وضع الجدول'
                : 'Table View'
              : lang === 'ar'
              ? 'نص خام |'
              : 'Raw Pipe'}
          </button>
        </div>
      </div>

      {rawMode ? (
        <textarea
          dir="ltr"
          rows={compact ? 3 : 4}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={'| Point of Comparison | Concept A | Concept B |\n| Shape | Definite | Indefinite |'}
          className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#060913] border border-slate-200 dark:border-white/10 font-mono text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
        />
      ) : (
        <div dir="ltr" className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#060913]">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="bg-emerald-500/10 border-b border-emerald-500/20">
                {tableData.headers.map((h, ci) => (
                  <th key={ci} className="p-1.5 border-r last:border-r-0 border-slate-200 dark:border-white/10 min-w-[110px]">
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        value={h}
                        onChange={(e) => handleHeaderChange(ci, e.target.value)}
                        placeholder={`Header ${ci + 1}`}
                        className="w-full px-2 py-1 rounded bg-white dark:bg-[#0B1120] border border-emerald-500/30 text-[11px] font-bold text-emerald-800 dark:text-emerald-300 focus:outline-none focus:border-emerald-500"
                      />
                      {tableData.headers.length > 2 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveColumn(ci)}
                          title="Remove column"
                          className="p-0.5 text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </th>
                ))}
                <th className="w-8 p-1 text-center text-[10px] text-slate-400">#</th>
              </tr>
            </thead>
            <tbody>
              {tableData.rows.map((row, ri) => (
                <tr
                  key={ri}
                  className="border-b last:border-b-0 border-slate-100 dark:border-white/10"
                >
                  {row.map((cell, ci) => (
                    <td
                      key={ci}
                      className="p-1.5 border-r last:border-r-0 border-slate-100 dark:border-white/10"
                    >
                      <input
                        type="text"
                        value={cell}
                        onChange={(e) => handleCellChange(ri, ci, e.target.value)}
                        placeholder={ci === 0 && tableData.headers.length >= 3 ? 'Point...' : 'Value...'}
                        className="w-full px-2 py-1 rounded bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 text-[11px] text-slate-900 dark:text-white focus:outline-none focus:border-[#0070D1]"
                      />
                    </td>
                  ))}
                  <td className="p-1 text-center">
                    <button
                      type="button"
                      disabled={tableData.rows.length <= 1}
                      onClick={() => handleRemoveRow(ri)}
                      title="Remove row"
                      className="p-1 text-slate-400 hover:text-rose-500 disabled:opacity-25 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
