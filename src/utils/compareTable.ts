export interface CompareTableData {
  headers: string[];
  rows: string[][];
}

function splitPreservingContent(text: string, sep: RegExp): string[] {
  return text
    .split(sep)
    .map((s) => s.trim())
    .filter(Boolean);
}

function isMarkdownSeparatorRow(cells: string[]): boolean {
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c.trim()));
}

function extractTwoSubjectsFromQuestion(question?: string): [string, string] | null {
  const q = String(question || '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!q) return null;

  // English: "Compare (between) A and B (in terms of ...)"
  const enMatch = q.match(
    /compare\s+(?:between\s+)?(.+?)\s+(?:and|vs\.?|versus)\s+(.+?)(?:\s*(?:\(|in terms of|regarding|from|[\.\?\:]|$))/i
  );
  if (enMatch) {
    const a = enMatch[1].trim().replace(/^the\s+/i, '');
    const b = enMatch[2].trim().replace(/^the\s+/i, '').replace(/[\.\?\:]+$/, '');
    if (a && b && a.length <= 45 && b.length <= 45) {
      return [capitalizeFirst(a), capitalizeFirst(b)];
    }
  }

  // Arabic: "قارن بين أ و ب"
  const arMatch = q.match(/قارن\s+بين\s+(.+?)\s+و\s+(.+?)(?:\s*(?:\(|من حيث|[\.\؟\:]|$))/i);
  if (arMatch) {
    const a = arMatch[1].trim();
    const b = arMatch[2].trim().replace(/[\.\؟\:]+$/, '');
    if (a && b && a.length <= 45 && b.length <= 45) {
      return [a, b];
    }
  }

  return null;
}

function capitalizeFirst(s: string): string {
  if (!s) return s;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function splitSideBodyIntoPoints(body: string): string[] {
  const clean = body.trim().replace(/\.+$/, '');
  if (!clean) return ['—'];
  // Only split into multiple rows if clearly separated by semicolon or newline
  if (clean.includes('\n')) {
    return splitPreservingContent(clean, /\n+/);
  }
  if (clean.includes(';')) {
    return splitPreservingContent(clean, /\s*;\s*/);
  }
  return [clean];
}

function normalizeMatrix(headers: string[], rows: string[][]): CompareTableData {
  const cleanHeaders = headers.map((h, i) => h.trim() || `Column ${i + 1}`);
  const colCount = Math.max(
    cleanHeaders.length,
    ...rows.map((r) => r.length),
    1
  );
  while (cleanHeaders.length < colCount) {
    cleanHeaders.push(`Column ${cleanHeaders.length + 1}`);
  }
  const cleanRows = rows
    .filter((r) => r.some((cell) => cell.trim() !== ''))
    .map((r) => {
      const padded = r.map((c) => c.trim());
      while (padded.length < colCount) padded.push('—');
      return padded.slice(0, colCount);
    });

  return {
    headers: cleanHeaders.slice(0, colCount),
    rows: cleanRows.length > 0 ? cleanRows : [new Array(colCount).fill('—')],
  };
}

/**
 * Smart backward-compatible parser that converts any Compare answer string
 * (Markdown pipe tables, "Item A: ... Item B: ...", semicolon clauses, or plain text)
 * into structured table headers + rows for UI, PDF, Word, and PowerPoint.
 */
export function parseCompareAnswerTable(
  rawAnswer: string,
  questionText?: string
): CompareTableData {
  const raw = String(rawAnswer || '').trim();
  if (!raw) {
    const subs = extractTwoSubjectsFromQuestion(questionText);
    return {
      headers: subs ? ['Point of Comparison', subs[0], subs[1]] : ['Concept A', 'Concept B'],
      rows: [subs ? ['Comparison', '—', '—'] : ['—', '—']],
    };
  }

  // 1. Pipe / Markdown table lines
  const rawLines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const pipeLines = rawLines.filter((l) => l.includes('|'));
  if (pipeLines.length >= 2) {
    const parsedRows: string[][] = [];
    for (const line of pipeLines) {
      let stripped = line;
      if (stripped.startsWith('|')) stripped = stripped.slice(1);
      if (stripped.endsWith('|')) stripped = stripped.slice(0, -1);
      const cells = stripped.split('|').map((c) => c.trim());
      if (cells.length === 0 || isMarkdownSeparatorRow(cells)) continue;
      parsedRows.push(cells);
    }
    if (parsedRows.length >= 2) {
      return normalizeMatrix(parsedRows[0], parsedRows.slice(1));
    }
    if (parsedRows.length === 1 && parsedRows[0].length >= 2) {
      // Single line like "Solid: x | Gas: y"
      const pairMatches = parsedRows[0].map((cell) => {
        const m = cell.match(/^([^:]{1,42}):\s*(.+)$/);
        return m ? { label: m[1].trim(), body: m[2].trim() } : null;
      });
      if (pairMatches.every(Boolean)) {
        const items = pairMatches as { label: string; body: string }[];
        return normalizeMatrix(
          items.map((x) => x.label),
          [items.map((x) => x.body)]
        );
      }
      const subs = extractTwoSubjectsFromQuestion(questionText);
      if (subs && parsedRows[0].length === 2) {
        return normalizeMatrix(subs, [parsedRows[0]]);
      }
      return normalizeMatrix(
        parsedRows[0].map((_, i) => `Item ${i + 1}`),
        [parsedRows[0]]
      );
    }
  }

  // 2. Multi-entry "Label: Detail" pattern (e.g., "Solid: Definite shape. Gas: Indefinite shape.")
  const candidateSegments = raw
    .split(/\n+|;\s*|(?<=[\.\!])\s+(?=[^\s:]{1,40}:)|(?:\s+\/\s+(?=[^\s:]{1,40}:))/)
    .map((s) => s.replace(/^[•\-\*]\s*/, '').trim())
    .filter(Boolean);

  if (candidateSegments.length >= 2) {
    const labeled = candidateSegments.map((seg) => {
      const m = seg.match(/^([^:]{1,45}):\s*(.+)$/);
      return m ? { label: m[1].trim(), body: m[2].trim() } : null;
    });

    if (labeled.every(Boolean)) {
      const entries = labeled as { label: string; body: string }[];
      if (entries.length >= 2 && entries.length <= 4) {
        const pointLists = entries.map((e) => splitSideBodyIntoPoints(e.body));
        const maxPoints = Math.max(...pointLists.map((p) => p.length));
        if (maxPoints > 1 && pointLists.every((p) => p.length === maxPoints)) {
          const rows: string[][] = [];
          for (let r = 0; r < maxPoints; r++) {
            rows.push(pointLists.map((list) => list[r]));
          }
          return normalizeMatrix(
            entries.map((e) => e.label),
            rows
          );
        }
        return normalizeMatrix(
          entries.map((e) => e.label),
          [entries.map((e) => e.body)]
        );
      }
      return normalizeMatrix(
        ['Point / Concept', 'Comparison Detail'],
        entries.map((e) => [e.label, e.body])
      );
    }
  }

  // 3. Two-clause comparison matching subjects extracted from question
  const subjects = extractTwoSubjectsFromQuestion(questionText);
  const clauseSplits = raw
    .split(/\n+|;\s*|(?:\s+while\s+)|(?:\s+whereas\s+)|(?:\s+بينما\s+)/i)
    .map((s) => s.trim().replace(/^[,;\s]+|[,;\s]+$/g, ''))
    .filter(Boolean);

  if (subjects && clauseSplits.length === 2) {
    return normalizeMatrix([subjects[0], subjects[1]], [[clauseSplits[0], clauseSplits[1]]]);
  }

  if (clauseSplits.length >= 2) {
    return normalizeMatrix(
      ['#', 'Comparison Point'],
      clauseSplits.map((c, idx) => [`Point ${idx + 1}`, c])
    );
  }

  // 4. Fallback: clean single-table box
  if (subjects) {
    return normalizeMatrix(
      ['Comparison Summary (' + subjects[0] + ' vs. ' + subjects[1] + ')'],
      [[raw]]
    );
  }

  return normalizeMatrix(['Comparison Answer'], [[raw]]);
}

export function serializeCompareTable(data: CompareTableData): string {
  const norm = normalizeMatrix(data.headers, data.rows);
  const cleanCell = (c: string) => c.replace(/\|/g, '/').replace(/\r?\n+/g, ' ').trim() || '—';
  const headerLine = `| ${norm.headers.map(cleanCell).join(' | ')} |`;
  const bodyLines = norm.rows.map((r) => `| ${r.map(cleanCell).join(' | ')} |`);
  return [headerLine, ...bodyLines].join('\n');
}

export function createDefaultCompareTable(questionText?: string): CompareTableData {
  const subs = extractTwoSubjectsFromQuestion(questionText);
  return {
    headers: ['Point of Comparison', subs?.[0] || 'Concept A', subs?.[1] || 'Concept B'],
    rows: [
      ['Feature 1', '', ''],
      ['Feature 2', '', ''],
    ],
  };
}
