import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLocalExtractiveAnswer,
  chunkCsvIntoPassages,
  chunkTextIntoPassages,
  NOT_FOUND_IN_DOC_MESSAGE,
  retrieveRelevantChunks,
  sanitizeCitationsFromChunks,
} from './rag-logic';

test('chunkTextIntoPassages preserves page markers, section headings, and paragraph numbers', () => {
  const raw = `[Page 1]
# Payout Terms
Weekly payouts are processed every Tuesday to the registered bank account.

# Deductions
Penalties apply only after a documented policy violation.

[Page 2]
# Appeal Window
Delivery partners may submit an appeal within 7 calendar days of any deactivation notice.`;

  const { chunks, pageCount } = chunkTextIntoPassages(raw);
  assert.equal(pageCount, 2);
  assert.equal(chunks.length, 3);
  assert.equal(chunks[0].page, 1);
  assert.equal(chunks[0].section, 'Payout Terms');
  assert.equal(chunks[2].page, 2);
  assert.equal(chunks[2].section, 'Appeal Window');
});

test('retrieveRelevantChunks finds the exact passage and refuses unrelated questions', () => {
  const raw = `[Page 1]
# Payout Terms
Weekly payouts are processed every Tuesday to the registered bank account.

[Page 2]
# Appeal Window
Delivery partners may submit an appeal within 7 calendar days of deactivation.`;
  const { chunks } = chunkTextIntoPassages(raw);

  const hits = retrieveRelevantChunks(chunks, 'How many days for an appeal after deactivation?');
  assert.ok(hits.length > 0);
  assert.equal(hits[0].chunk.page, 2);
  assert.match(hits[0].chunk.text, /7 calendar days/);

  const unrelated = retrieveRelevantChunks(chunks, 'Who won the cricket world cup?');
  const answer = buildLocalExtractiveAnswer(unrelated, 'Who won the cricket world cup?');
  assert.equal(answer.foundInDocument, false);
  assert.equal(answer.answer, NOT_FOUND_IN_DOC_MESSAGE);
  assert.equal(answer.citations.length, 0);
});

test('sanitizeCitationsFromChunks drops fabricated chunk IDs', () => {
  const { chunks } = chunkTextIntoPassages('Sample paragraph about safety helmet policy.');
  const citations = sanitizeCitationsFromChunks(
    [
      { chunkId: 'fake-999', quote: 'Invented quote' },
      { chunkId: chunks[0].chunkId, quote: 'Sample paragraph' },
    ],
    chunks
  );
  assert.equal(citations.length, 1);
  assert.equal(citations[0].chunkId, chunks[0].chunkId);
});

test('chunkCsvIntoPassages preserves headers across row groups', () => {
  const csv = 'date,amount,status\n2026-12-01,500,paid\n2026-12-02,120,deducted';
  const { chunks, pageCount } = chunkCsvIntoPassages(csv);
  assert.equal(pageCount, 1);
  assert.match(chunks[0].text, /Columns: date,amount,status/);
});
