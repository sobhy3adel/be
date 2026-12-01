export interface RichTextSegment {
  text: string;
  underline?: boolean;
  bold?: boolean;
  italic?: boolean;
}

/**
 * Parses inline HTML formatting tags found in curriculum question banks
 * (especially <u>...</u> for underlined words to correct) into safe structured segments.
 */
export function parseRichText(raw: string): RichTextSegment[] {
  const input = String(raw || '')
    .replace(/&lt;(\/?(?:u|b|i|strong|em|br\s*\/?))&gt;/gi, '<$1>')
    .replace(/<br\s*\/?>/gi, '\n');

  const segments: RichTextSegment[] = [];
  const tokenRegex = /<(u|b|strong|i|em|3)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  const stripLeftoverTags = (s: string) =>
    s.replace(/<\/?(?:u|b|i|strong|em|span|font|3)(?:\s[^>]*)?>/gi, '');

  while ((match = tokenRegex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      const plain = stripLeftoverTags(input.slice(lastIndex, match.index));
      if (plain) segments.push({ text: plain });
    }

    const tag = match[1].toLowerCase();
    const inner = stripLeftoverTags(match[2]);
    if (inner) {
      segments.push({
        text: inner,
        underline: tag === 'u' || tag === '3',
        bold: tag === 'b' || tag === 'strong',
        italic: tag === 'i' || tag === 'em',
      });
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < input.length) {
    const tail = stripLeftoverTags(input.slice(lastIndex));
    if (tail) segments.push({ text: tail });
  }

  if (segments.length === 0 && input) {
    segments.push({ text: stripLeftoverTags(input) });
  }

  return segments;
}

export function stripRichTags(raw: string): string {
  return parseRichText(raw)
    .map((s) => s.text)
    .join('');
}

export function escapeAndFormatHtml(raw: string): string {
  const escape = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  return parseRichText(raw)
    .map((seg) => {
      let out = escape(seg.text).replace(/\n/g, '<br/>');
      if (seg.underline) {
        out = `<u style="text-decoration: underline; text-underline-offset: 3px; text-decoration-thickness: 1.5px;">${out}</u>`;
      }
      if (seg.bold) out = `<strong>${out}</strong>`;
      if (seg.italic) out = `<em>${out}</em>`;
      return out;
    })
    .join('');
}
