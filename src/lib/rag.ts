import type { CitationSource } from "@/types/study";

export interface StudyChunk {
  id: string;
  source: string;
  text: string;
  index: number;
}

const STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "into", "your", "about",
  "are", "was", "were", "have", "has", "not", "but", "all", "any", "can", "what",
  "how", "why", "when", "where", "which", "who", "give", "tell", "explain", "list",
  "summarize", "notes", "material", "topic",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

function splitIntoWindows(
  text: string,
  chunkSize: number,
  overlap: number
): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= chunkSize) return [clean];

  const windows: string[] = [];
  let cursor = 0;
  while (cursor < clean.length) {
    let end = Math.min(clean.length, cursor + chunkSize);
    if (end < clean.length) {
      const nl = clean.lastIndexOf("\n", end);
      const sp = clean.lastIndexOf(" ", end);
      if (nl > cursor + chunkSize * 0.55) end = nl;
      else if (sp > cursor + chunkSize * 0.55) end = sp;
    }
    const slice = clean.slice(cursor, end).trim();
    if (slice) windows.push(slice);
    if (end >= clean.length) break;
    cursor = Math.max(cursor + 1, end - overlap);
  }
  return windows;
}

/**
 * Splits pasted or multi-file extracted study notes into overlapping chunks,
 * preserving filename markers emitted by `extractTextFromFiles`.
 */
export function chunkStudyMaterial(
  rawText: string,
  chunkSize = 1400,
  overlap = 160
): StudyChunk[] {
  const headerRegex = /^(?:===\s*(?:FILE:\s*)?(.+?)\s*===|---\s+(.+?)\s+---)\s*$/gm;
  const matches = Array.from(rawText.matchAll(headerRegex));
  const sections: Array<{ source: string; body: string }> = [];

  if (matches.length === 0) {
    sections.push({ source: "Study Notes", body: rawText });
  } else {
    if ((matches[0].index ?? 0) > 0) {
      const prefix = rawText.slice(0, matches[0].index).trim();
      if (prefix) sections.push({ source: "Study Notes", body: prefix });
    }
    for (let i = 0; i < matches.length; i += 1) {
      const m = matches[i];
      const source = (m[1] ?? m[2] ?? "Document").trim() || "Document";
      const start = (m.index ?? 0) + m[0].length;
      const end =
        i + 1 < matches.length ? matches[i + 1].index ?? rawText.length : rawText.length;
      const body = rawText.slice(start, end).trim();
      if (body) sections.push({ source, body });
    }
  }

  const chunks: StudyChunk[] = [];
  let idx = 0;
  for (const sec of sections) {
    for (const part of splitIntoWindows(sec.body, chunkSize, overlap)) {
      chunks.push({
        id: `chunk-${idx}`,
        source: sec.source,
        text: part,
        index: idx,
      });
      idx += 1;
    }
  }
  return chunks;
}

export interface RetrievalResult {
  contextText: string;
  sources: CitationSource[];
  totalChunks: number;
  usedChunks: number;
}

/**
 * Retrieves top-ranked chunks using BM25/TF-IDF for targeted Q&A, or diverse
 * round-robin sampling across files for broad Flashcards / Quiz generation.
 */
export function retrieveStudyChunks(
  rawMaterial: string,
  query: string,
  maxOutputChars = 20_000,
  topK = 8
): RetrievalResult {
  const chunks = chunkStudyMaterial(rawMaterial);
  if (chunks.length === 0) {
    return { contextText: "", sources: [], totalChunks: 0, usedChunks: 0 };
  }

  // Fast path: if total text already fits comfortably, keep all chunks with citations.
  if (rawMaterial.length <= maxOutputChars && !query.trim()) {
    const uniqueSources = Array.from(new Set(chunks.map((c) => c.source)));
    return {
      contextText: rawMaterial.slice(0, maxOutputChars),
      sources: uniqueSources.slice(0, 6).map((source) => ({
        source,
        snippet:
          chunks.find((c) => c.source === source)?.text.slice(0, 140) ?? "",
        score: 1,
      })),
      totalChunks: chunks.length,
      usedChunks: chunks.length,
    };
  }

  const qTokens = Array.from(new Set(tokenize(query)));
  let selected: Array<{ chunk: StudyChunk; score: number }> = [];

  if (qTokens.length === 0) {
    // Round-robin across files so quiz/flashcards cover the entire folder.
    const bySource = new Map<string, StudyChunk[]>();
    for (const c of chunks) {
      const list = bySource.get(c.source) ?? [];
      list.push(c);
      bySource.set(c.source, list);
    }
    const groups = Array.from(bySource.values());
    let round = 0;
    while (selected.length < topK) {
      let added = false;
      for (const g of groups) {
        if (round < g.length && selected.length < topK) {
          selected.push({ chunk: g[round], score: 1 });
          added = true;
        }
      }
      if (!added) break;
      round += 1;
    }
  } else {
    const docFreq = new Map<string, number>();
    const parsedDocs = chunks.map((chunk) => {
      const toks = tokenize(`${chunk.source} ${chunk.text}`);
      const tf = new Map<string, number>();
      for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);
      for (const t of tf.keys()) docFreq.set(t, (docFreq.get(t) ?? 0) + 1);
      return { chunk, tf, len: Math.max(1, toks.length) };
    });
    const avgLen =
      parsedDocs.reduce((acc, d) => acc + d.len, 0) / Math.max(1, parsedDocs.length);
    const k1 = 1.2;
    const b = 0.75;

    const scored = parsedDocs.map(({ chunk, tf, len }) => {
      let score = 0;
      for (const q of qTokens) {
        const freq = tf.get(q) ?? 0;
        if (freq > 0) {
          const df = docFreq.get(q) ?? 0;
          const idf = Math.log(1 + (parsedDocs.length - df + 0.5) / (df + 0.5));
          const num = freq * (k1 + 1);
          const den = freq + k1 * (1 - b + b * (len / avgLen));
          score += idf * (num / den);
        } else if (q.length >= 4 && chunk.text.toLowerCase().includes(q)) {
          score += 0.35;
        }
      }
      return { chunk, score: Math.round(score * 100) / 100 };
    });

    selected = scored
      .sort((a, b2) => b2.score - a.score)
      .slice(0, topK);

    // If query had zero overlap (e.g. generic summary prompt), diversify across files.
    if (selected.every((s) => s.score === 0)) {
      return retrieveStudyChunks(rawMaterial, "", maxOutputChars, topK);
    }
  }

  let usedChars = 0;
  const parts: string[] = [];
  const sources: CitationSource[] = [];
  const seenSourceSnippet = new Set<string>();

  for (const item of selected) {
    const block = `[Source: ${item.chunk.source}]\n${item.chunk.text}`;
    if (usedChars + block.length + 2 > maxOutputChars && parts.length > 0) break;
    parts.push(block);
    usedChars += block.length + 2;
    const key = `${item.chunk.source}:${item.chunk.index}`;
    if (!seenSourceSnippet.has(key)) {
      seenSourceSnippet.add(key);
      sources.push({
        source: item.chunk.source,
        snippet: item.chunk.text.slice(0, 150).replace(/\s+/g, " ").trim(),
        score: item.score,
      });
    }
  }

  return {
    contextText: parts.join("\n\n").slice(0, maxOutputChars),
    sources,
    totalChunks: chunks.length,
    usedChunks: parts.length,
  };
}
