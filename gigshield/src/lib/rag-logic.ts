export interface DocumentChunk {
  chunkId: string;
  page: number;
  section: string;
  paragraph: number;
  text: string;
  embedding?: number[];
}

export interface DocumentCitation {
  chunkId: string;
  page: number;
  section: string;
  paragraph: number;
  quote: string;
}

export interface DocumentAnswerResult {
  answer: string;
  foundInDocument: boolean;
  citations: DocumentCitation[];
  provider: 'gemini' | 'local-rag';
}

const STOP_WORDS = new Set([
  'the', 'is', 'in', 'at', 'of', 'on', 'and', 'or', 'to', 'for', 'a', 'an', 'as',
  'by', 'be', 'it', 'that', 'this', 'with', 'from', 'are', 'was', 'were', 'has',
  'have', 'had', 'not', 'but', 'what', 'when', 'where', 'which', 'who', 'whom',
  'how', 'why', 'can', 'could', 'would', 'should', 'does', 'do', 'did', 'will',
  'about', 'into', 'than', 'then', 'there', 'their', 'they', 'them', 'your', 'you',
  'our', 'out', 'all', 'any', 'been', 'also', 'more', 'most', 'only', 'very',
  'document', 'file', 'page', 'section', 'according', 'tell', 'me', 'please', 'say',
]);

export function tokenizeForSearch(input: string): string[] {
  return input
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

export function chunkTextIntoPassages(
  rawText: string,
  options?: { defaultSection?: string; maxChunkChars?: number }
): { chunks: DocumentChunk[]; pageCount: number } {
  const maxChars = options?.maxChunkChars ?? 850;
  const cleaned = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!cleaned) return { chunks: [], pageCount: 0 };

  // Split by explicit form-feed or "[Page N]" markers if present
  const pageSegments = cleaned.split(/\f|(?=\n?\[Page\s+\d+\])/i).filter((s) => s.trim().length > 0);
  const chunks: DocumentChunk[] = [];
  let maxPage = 1;
  let currentSection = options?.defaultSection || 'Document body';
  let chunkCounter = 1;

  for (let pIdx = 0; pIdx < pageSegments.length; pIdx += 1) {
    let seg = pageSegments[pIdx].trim();
    let pageNum = pIdx + 1;
    const markerMatch = seg.match(/^\[Page\s+(\d+)\]\s*/i);
    if (markerMatch) {
      pageNum = Number(markerMatch[1]) || pageNum;
      seg = seg.slice(markerMatch[0].length).trim();
    }
    if (pageNum > maxPage) maxPage = pageNum;

    const blocks = seg.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
    let paragraphInPage = 0;

    for (const rawBlock of blocks) {
      let block = rawBlock;
      const lines = block.split('\n');
      const firstLine = lines[0]?.trim() || '';
      const headingMatch = firstLine.match(/^(?:#{1,4}\s+|Section\s+\d+[:.)]?\s*)(.+)$/i);
      if (headingMatch && firstLine.length <= 120) {
        currentSection = headingMatch[1].replace(/^#+\s*/, '').trim().slice(0, 80) || currentSection;
        block = lines.slice(1).join('\n').trim();
        if (!block) continue;
      }

      // Split overly long blocks into sentence-safe chunks
      if (block.length <= maxChars) {
        paragraphInPage += 1;
        chunks.push({
          chunkId: `c-${chunkCounter++}`,
          page: pageNum,
          section: currentSection,
          paragraph: paragraphInPage,
          text: block,
        });
      } else {
        const sentences = block.split(/(?<=[.!?।])\s+/);
        let buffer = '';
        for (const s of sentences) {
          if (buffer && buffer.length + s.length + 1 > maxChars) {
            paragraphInPage += 1;
            chunks.push({
              chunkId: `c-${chunkCounter++}`,
              page: pageNum,
              section: currentSection,
              paragraph: paragraphInPage,
              text: buffer.trim(),
            });
            buffer = s;
          } else {
            buffer = buffer ? `${buffer} ${s}` : s;
          }
        }
        if (buffer.trim()) {
          paragraphInPage += 1;
          chunks.push({
            chunkId: `c-${chunkCounter++}`,
            page: pageNum,
            section: currentSection,
            paragraph: paragraphInPage,
            text: buffer.trim(),
          });
        }
      }
    }
  }

  return { chunks, pageCount: maxPage };
}

export function chunkCsvIntoPassages(csvText: string): { chunks: DocumentChunk[]; pageCount: number } {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { chunks: [], pageCount: 0 };

  const header = lines[0];
  const dataLines = lines.slice(1);
  if (dataLines.length === 0) {
    return {
      chunks: [{ chunkId: 'c-1', page: 1, section: 'CSV Header', paragraph: 1, text: header }],
      pageCount: 1,
    };
  }

  const rowsPerChunk = 12;
  const chunks: DocumentChunk[] = [];
  for (let i = 0; i < dataLines.length; i += rowsPerChunk) {
    const slice = dataLines.slice(i, i + rowsPerChunk);
    const startRow = i + 1;
    const endRow = i + slice.length;
    chunks.push({
      chunkId: `c-${chunks.length + 1}`,
      page: 1,
      section: `Rows ${startRow}–${endRow}`,
      paragraph: chunks.length + 1,
      text: `Columns: ${header}\n${slice.join('\n')}`,
    });
  }
  return { chunks, pageCount: 1 };
}

export interface ScoredChunk {
  chunk: DocumentChunk;
  score: number;
}

export function retrieveRelevantChunks(
  chunks: DocumentChunk[],
  question: string,
  topK = 5
): ScoredChunk[] {
  if (chunks.length === 0) return [];
  const qTokens = tokenizeForSearch(question);
  if (qTokens.length === 0) {
    // Broad summary request — return first few passages
    return chunks.slice(0, Math.min(topK, chunks.length)).map((chunk) => ({ chunk, score: 0.2 }));
  }

  const docCount = chunks.length;
  const df = new Map<string, number>();
  const tokenizedChunks = chunks.map((chunk) => {
    const tokens = tokenizeForSearch(`${chunk.section} ${chunk.text}`);
    const unique = new Set(tokens);
    for (const t of unique) {
      df.set(t, (df.get(t) || 0) + 1);
    }
    return { chunk, tokens };
  });

  const avgLen = tokenizedChunks.reduce((sum, item) => sum + item.tokens.length, 0) / Math.max(1, docCount);
  const k1 = 1.4;
  const b = 0.7;

  const scored: ScoredChunk[] = tokenizedChunks.map(({ chunk, tokens }) => {
    if (tokens.length === 0) return { chunk, score: 0 };
    const tf = new Map<string, number>();
    for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);

    let score = 0;
    const lowerText = `${chunk.section} ${chunk.text}`.toLowerCase();
    for (const qTerm of new Set(qTokens)) {
      const freq = tf.get(qTerm) || 0;
      if (freq > 0) {
        const docFreq = df.get(qTerm) || 1;
        const idf = Math.log(1 + (docCount - docFreq + 0.5) / (docFreq + 0.5));
        const denom = freq + k1 * (1 - b + (b * tokens.length) / Math.max(1, avgLen));
        score += idf * ((freq * (k1 + 1)) / denom);
      } else if (lowerText.includes(qTerm)) {
        // Light substring boost for inflections/IDs
        score += 0.35;
      }
    }
    return { chunk, score };
  });

  return scored
    .filter((s) => s.score > 0.1)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

export function sanitizeCitationsFromChunks(
  rawCitations: Array<{ chunkId?: string; quote?: string }>,
  allowedChunks: DocumentChunk[]
): DocumentCitation[] {
  const byId = new Map(allowedChunks.map((c) => [c.chunkId, c]));
  const seen = new Set<string>();
  const out: DocumentCitation[] = [];

  for (const item of rawCitations) {
    const id = String(item?.chunkId || '').trim();
    const matched = byId.get(id);
    if (!matched || seen.has(id)) continue;
    seen.add(id);
    out.push({
      chunkId: matched.chunkId,
      page: matched.page,
      section: matched.section,
      paragraph: matched.paragraph,
      quote: (item.quote?.trim() || matched.text.slice(0, 220)).slice(0, 280),
    });
  }
  return out;
}

export const NOT_FOUND_IN_DOC_MESSAGE =
  'This information is not available in the uploaded document. Try rephrasing with words that appear in the file, or upload the page containing that detail.';

export function buildLocalExtractiveAnswer(
  scored: ScoredChunk[],
  question: string
): DocumentAnswerResult {
  const qTokens = tokenizeForSearch(question);
  if (scored.length === 0 || (qTokens.length > 0 && scored[0].score < 0.35)) {
    return {
      answer: NOT_FOUND_IN_DOC_MESSAGE,
      foundInDocument: false,
      citations: [],
      provider: 'local-rag',
    };
  }

  const top = scored.slice(0, 3);
  const answerLines = top.map((s) => s.chunk.text.slice(0, 340).trim());
  const citations: DocumentCitation[] = top.map((s) => ({
    chunkId: s.chunk.chunkId,
    page: s.chunk.page,
    section: s.chunk.section,
    paragraph: s.chunk.paragraph,
    quote: s.chunk.text.slice(0, 220).trim(),
  }));

  return {
    answer: `Based strictly on the uploaded document:\n\n${answerLines.join('\n\n')}`,
    foundInDocument: true,
    citations,
    provider: 'local-rag',
  };
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

/**
 * Combines BM25 lexical scoring (exact clause IDs / rupee figures) with
 * semantic cosine similarity (cross-lingual HI/MR & synonym matches).
 */
export function retrieveHybridChunks(
  chunks: DocumentChunk[],
  question: string,
  queryEmbedding?: number[],
  topK = 6
): ScoredChunk[] {
  if (chunks.length === 0) return [];
  const lexical = retrieveRelevantChunks(chunks, question, chunks.length);
  const maxLex = lexical.reduce((m, s) => Math.max(m, s.score), 0);
  const lexById = new Map(lexical.map((s) => [s.chunk.chunkId, maxLex > 0 ? s.score / maxLex : 0]));

  const hasVectors = Boolean(queryEmbedding?.length) && chunks.some((c) => Boolean(c.embedding?.length));
  if (!hasVectors) {
    return lexical.slice(0, topK);
  }

  const combined: ScoredChunk[] = chunks.map((chunk) => {
    const lexNorm = lexById.get(chunk.chunkId) || 0;
    const semRaw = chunk.embedding?.length ? cosineSimilarity(queryEmbedding!, chunk.embedding) : 0;
    // Clamp cosine similarity gently into [0, 1] and blend 40% lexical + 60% semantic
    const semNorm = Math.max(0, semRaw);
    const blended = lexNorm * 0.4 + semNorm * 0.6;
    return { chunk, score: Math.round(blended * 10000) / 10000 };
  });

  return combined
    .filter((s) => s.score >= 0.22)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

