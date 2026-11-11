export interface EditorRecommendation {
  id: string;
  clauseIndex: number;
  pasal: string;
  status: 'FATAL' | 'BERESIKO';
  originalText: string;
  explanation: string;
  regulation: string;
  suggestedRevision: string;
  state: 'pending' | 'applied' | 'dismissed';
}

/**
 * Normalizes text for resilient matching across different line break styles,
 * multiple spaces, smart quotes, and casing.
 */
export function normalizeForMatch(text: string): string {
  return (text || '')
    .toLowerCase()
    .replace(/[\u2018\u2019\u201A\u201B']/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F"]/g, '"')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface NormalizedWithIndex {
  normalized: string;
  /** rawIndex[i] is the raw offset of the character that produced normalized[i]. */
  rawIndex: number[];
}

/**
 * Mirrors normalizeForMatch while remembering where every normalized character
 * came from, so a normalized match can be mapped back to raw offsets.
 */
function normalizeWithIndexMap(text: string): NormalizedWithIndex {
  const chars: string[] = [];
  const rawIndex: number[] = [];
  let i = 0;

  while (i < text.length) {
    const ch = text[i];
    const code = ch.charCodeAt(0);

    if (code === 0x2018 || code === 0x2019 || code === 0x201a || code === 0x201b || ch === "'") {
      chars.push("'");
      rawIndex.push(i);
      i += 1;
      continue;
    }
    if (code === 0x201c || code === 0x201d || code === 0x201e || code === 0x201f || ch === '"') {
      chars.push('"');
      rawIndex.push(i);
      i += 1;
      continue;
    }

    // \s also covers the non-breaking space that normalizeForMatch turns into
    // a regular space, so both are handled by the same whitespace run.
    if (/\s/.test(ch)) {
      let j = i;
      while (j < text.length && /\s/.test(text[j])) j += 1;
      if (chars.length > 0 && chars[chars.length - 1] !== ' ') {
        chars.push(' ');
        rawIndex.push(i);
      }
      i = j;
      continue;
    }

    // A few code points lowercase into multiple characters; map them all to
    // the same source offset.
    for (const lower of ch.toLowerCase()) {
      chars.push(lower);
      rawIndex.push(i);
    }
    i += 1;
  }

  let start = 0;
  let end = chars.length;
  while (start < end && chars[start] === ' ') start += 1;
  while (end > start && chars[end - 1] === ' ') end -= 1;

  return {
    normalized: chars.slice(start, end).join(''),
    rawIndex: rawIndex.slice(start, end),
  };
}

/**
 * Generates an initial legally compliant replacement clause from the audit's
 * original text and compliance recommendation notes.
 */
export function generateInitialRevision(
  originalText: string,
  recommendationNote: string,
  status: 'FATAL' | 'BERESIKO'
): string {
  const orig = (originalText || '').trim();
  const rec = (recommendationNote || '').trim();

  if (!rec) {
    return orig;
  }

  // If recommendation is already formulated as a full replacement clause
  if (/^(setiap|para pihak|pasal|dalam hal|apabila|ketentuan)\b/i.test(rec) && rec.length > 50) {
    return rec;
  }

  // Clean conversational prefixes from audit advisory note
  const cleanNote = rec
    .replace(/^(sebaiknya|disarankan untuk|perlu|harus|wajib|klausul ini harus|klausul ini sebaiknya)\s+/i, '')
    .replace(/^(ditambahkan|diubah menjadi|menambahkan|memuat)\s+/i, '')
    .replace(/\.$/, '');

  if (status === 'FATAL') {
    return `${orig}\n\nKetentuan Kepatuhan Wajib: Para Pihak wajib mematuhi seluruh peraturan perundang-undangan yang berlaku, termasuk namun tidak terbatas pada ${cleanNote}.`;
  }

  return `${orig}\n\nKetentuan Tambahan: Pelaksanaan ketentuan ini tunduk pada kesepakatan tertulis Para Pihak dengan memperhatikan ${cleanNote}.`;
}

interface TextMapEntry {
  node: Text;
  charIndex: number; // offset in cumulative string
  length: number;
}

/**
 * Highlights a target clause in the document canvas root.
 * Safely handles ranges that span multiple text nodes or block elements by
 * wrapping text-node slices in individual <mark class="ed-rec-highlight"> tags.
 */
export function highlightClauseInDom(
  root: HTMLElement,
  recId: string,
  targetText: string,
  severity: 'FATAL' | 'BERESIKO'
): boolean {
  if (!root || !targetText) return false;

  // Avoid duplicate highlights for the same recId
  if (root.querySelector(`[data-rec-id="${recId}"]`)) {
    return true;
  }

  const normTarget = normalizeForMatch(targetText);
  if (!normTarget || normTarget.length < 5) return false;

  // Build cumulative text map
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      const tag = parent.tagName.toLowerCase();
      if (['script', 'style', 'button'].includes(tag) || parent.closest('.ed-page-break')) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const entries: TextMapEntry[] = [];
  let fullText = '';

  let currNode = walker.nextNode();
  while (currNode) {
    const textNode = currNode as Text;
    const len = textNode.data.length;
    entries.push({
      node: textNode,
      charIndex: fullText.length,
      length: len,
    });
    fullText += textNode.data;
    currNode = walker.nextNode();
  }

  const { normalized: normFull, rawIndex } = normalizeWithIndexMap(fullText);

  // 1. Direct normalized substring match
  let matchIdx = normFull.indexOf(normTarget);
  let matchLen = normTarget.length;

  // 2. Fallback: match first 70 characters if full text differs by trailing whitespace/punctuation
  if (matchIdx === -1 && normTarget.length > 70) {
    const headSample = normTarget.slice(0, 70);
    matchIdx = normFull.indexOf(headSample);
    if (matchIdx !== -1) {
      // The head matched but the tail differs; still cover the clause's expected
      // length instead of stopping after the 70-character sample.
      matchLen = Math.min(normTarget.length, normFull.length - matchIdx);
    }
  }

  if (matchIdx === -1) {
    return false;
  }

  // Map the normalized match back to raw offsets through rawIndex. Deriving the
  // range from first/last word occurrences would snap the start to the first
  // "PASAL" in the document and swallow every clause up to the last word.
  const rawStart = rawIndex[matchIdx];
  const lastRawIdx = rawIndex[matchIdx + matchLen - 1];
  if (rawStart === undefined || lastRawIdx === undefined) {
    return false;
  }
  let rawEnd = Math.min(lastRawIdx + 1, fullText.length);
  rawEnd = Math.min(Math.max(rawEnd, rawStart + 1), fullText.length);

  // Find all text node entries overlapping [rawStart, rawEnd)
  const overlapping = entries.filter(
    (e) => e.charIndex + e.length > rawStart && e.charIndex < rawEnd
  );

  if (overlapping.length === 0) return false;

  const severityClass = severity === 'FATAL' ? 'ed-rec-highlight--fatal' : 'ed-rec-highlight--beresiko';

  // Wrap overlapping slices
  overlapping.forEach((entry) => {
    const textNode = entry.node;
    const nodeStart = entry.charIndex;

    const sliceStart = Math.max(0, rawStart - nodeStart);
    const sliceEnd = Math.min(entry.length, rawEnd - nodeStart);

    if (sliceStart >= sliceEnd) return;

    let targetNode = textNode;
    if (sliceStart > 0) {
      targetNode = targetNode.splitText(sliceStart);
    }
    if (sliceEnd - sliceStart < targetNode.data.length) {
      targetNode.splitText(sliceEnd - sliceStart);
    }

    const mark = document.createElement('mark');
    mark.className = `ed-rec-highlight ${severityClass}`;
    mark.setAttribute('data-rec-id', recId);
    mark.setAttribute('data-severity', severity.toLowerCase());

    const parent = targetNode.parentNode;
    if (parent) {
      parent.insertBefore(mark, targetNode);
      mark.appendChild(targetNode);
    }
  });

  return true;
}

/**
 * Removes all <mark> elements for a given recId without modifying document text.
 */
export function unwrapRecommendationMark(root: HTMLElement, recId: string): void {
  if (!root) return;
  const marks = root.querySelectorAll<HTMLElement>(`[data-rec-id="${recId}"]`);
  marks.forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
    parent.normalize();
  });
}

/**
 * Replaces the marked text in the document with the revised text.
 * If asTrackedChange is true, creates <del> and <ins> elements.
 */
export function replaceRecommendationMark(
  root: HTMLElement,
  recId: string,
  replacementText: string,
  asTrackedChange: boolean,
  author: string,
  colorIndex?: number
): boolean {
  if (!root) return false;
  const marks = Array.from(root.querySelectorAll<HTMLElement>(`[data-rec-id="${recId}"]`));
  if (marks.length === 0) return false;

  const firstMark = marks[0];
  const originalText = marks.map((m) => m.textContent || '').join('');
  const nowIso = new Date().toISOString();
  const changeId = `chg-${Date.now()}`;

  const parent = firstMark.parentNode;
  if (!parent) return false;

  if (asTrackedChange) {
    const delEl = document.createElement('del');
    delEl.className = 'ed-suggest-del';
    delEl.setAttribute('data-change-id', changeId);
    delEl.setAttribute('data-author', author || 'Legal Advisor');
    delEl.setAttribute('data-time', nowIso);
    delEl.textContent = originalText;

    const insEl = document.createElement('ins');
    insEl.className = 'ed-suggest-ins';
    insEl.setAttribute('data-change-id', changeId);
    insEl.setAttribute('data-author', author || 'Legal Advisor');
    if (colorIndex !== undefined) {
      insEl.setAttribute('data-color-idx', String(colorIndex));
    }
    insEl.setAttribute('data-time', nowIso);
    insEl.textContent = replacementText;

    parent.insertBefore(delEl, firstMark);
    parent.insertBefore(insEl, firstMark);
  } else {
    const replacementNode = document.createTextNode(replacementText);
    parent.insertBefore(replacementNode, firstMark);
  }

  // Remove all original marks
  marks.forEach((m) => {
    m.remove();
  });

  parent.normalize();
  return true;
}

