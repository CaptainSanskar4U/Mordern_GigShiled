import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assignSpecialistAgent,
  buildDeterministicAgentReply,
  buildDeterministicCaseAnalysis,
  buildPlainIncidentExplanation,
  buildYoutubeSearchRecommendations,
  calculateIntakeCompleteness,
  extractFactsFromText,
  extractVerifiedYoutubeVideos,
  isVerifiedYoutubeVideoUrl,
  runDeterministicIntakeTurn,
} from './ai-agent-logic';

test('assignSpecialistAgent maps each category to a dedicated specialist', () => {
  assert.match(assignSpecialistAgent('false_complaint').name, /Dispute/i);
  assert.match(assignSpecialistAgent('id_suspended').name, /Reinstatement/i);
  assert.match(assignSpecialistAgent('payment_withheld').name, /Payout/i);
  assert.match(assignSpecialistAgent('assault_threat').name, /Safety/i);
  assert.match(assignSpecialistAgent('other').name, /Strategy/i);
});

test('extractFactsFromText captures platform, date, time, order ID, and impact', () => {
  const facts = extractFactsFromText(
    'Yesterday at 09:10 AM on Swiggy my ID was blocked over order #4821 and ₹1,200 was deducted from my payout.'
  );
  assert.equal(facts.platform?.toLowerCase(), 'swiggy');
  assert.equal(facts.incidentDate?.toLowerCase(), 'yesterday');
  assert.equal(facts.incidentTime?.toLowerCase(), '09:10 am');
  assert.equal(facts.orderOrTripId, '4821');
  assert.ok(facts.impact);
  assert.ok(calculateIntakeCompleteness(facts) >= 75);
});

test('runDeterministicIntakeTurn guides follow-up questions and moves to evidence collection', () => {
  const turn1 = runDeterministicIntakeTurn('A customer wrongly accused me of not delivering.', undefined, 1);
  assert.equal(turn1.readyForEvidence, false);
  assert.match(turn1.assistantReply, /platform|app/i);

  const turn2 = runDeterministicIntakeTurn(
    'It was on Swiggy yesterday at 09:10 AM in Pune, order #9912, and my ID is blocked from working.',
    turn1.extracted,
    2
  );
  assert.equal(turn2.readyForEvidence, true);
  assert.match(turn2.assistantReply, /evidence/i);
});

test('buildDeterministicCaseAnalysis reviews every uploaded evidence file and builds Do/Avoid/Plan', () => {
  const agent = assignSpecialistAgent('id_suspended');
  const analysis = buildDeterministicCaseAnalysis({
    caseCode: 'GS-2026-1001',
    title: 'ID suspended — test',
    category: 'id_suspended',
    summary: 'ID blocked after false complaint.',
    platform: 'Swiggy',
    incidentDate: '2026-12-24',
    urgentDanger: false,
    agent,
    evidence: [
      {
        id: 'ev-1',
        fileName: 'notice.png',
        mimeType: 'image/png',
        sizeBytes: 12000,
        evidenceCategory: 'screenshot',
        notes: 'Suspension screen',
      },
      {
        id: 'ev-2',
        fileName: 'payout.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 42000,
        evidenceCategory: 'document',
      },
    ],
  });

  assert.equal(analysis.evidenceReview.length, 2);
  assert.equal(analysis.evidenceReview[0].strength, 'strong');
  assert.ok(analysis.plainSummary.toLowerCase().includes('in simple terms'));
  assert.ok(analysis.youtubeVideos && analysis.youtubeVideos.length >= 3);
  assert.ok(analysis.doList.length >= 3);
  assert.ok(analysis.doList.every((d) => d.action && d.why));
  assert.ok(analysis.avoidList.length >= 3);
  assert.ok(analysis.avoidList.every((a) => a.action && a.why));
  assert.equal(analysis.actionPlan.length, 6);
  assert.ok(analysis.risks.length >= 1);
});

test('buildDeterministicAgentReply gives step-specific and evidence-aware guidance', () => {
  const agent = assignSpecialistAgent('payment_withheld');
  const analysis = buildDeterministicCaseAnalysis({
    caseCode: 'GS-2026-2002',
    title: 'Payout issue',
    category: 'payment_withheld',
    summary: 'Weekly payout reduced without reason.',
    urgentDanger: false,
    agent,
    evidence: [],
  });
  const reply1 = buildDeterministicAgentReply({
    message: 'What should I do next?',
    agent,
    caseCode: 'GS-2026-2002',
    evidenceCount: 0,
    analysis,
  });
  assert.match(reply1.reply, /Step 1/i);

  const reply2 = buildDeterministicAgentReply({
    message: 'I uploaded a new screenshot of my payout slip.',
    agent,
    caseCode: 'GS-2026-2002',
    evidenceCount: 1,
    analysis,
  });
  assert.equal(reply2.suggestReanalyze, true);
});

test('buildPlainIncidentExplanation produces friendly simple-terms summary', () => {
  const text = buildPlainIncidentExplanation({
    category: 'payment_withheld',
    summary: 'Weekly incentive missing.',
    platform: 'Zomato',
    incidentDate: '2026-12-20',
    orderOrTripId: 'Z-901',
    impact: '₹1,400 deducted',
    evidenceCount: 2,
  });
  assert.match(text, /in simple terms/i);
  assert.match(text, /Zomato/);
  assert.match(text, /2 supporting files/);
});

test('extractVerifiedYoutubeVideos keeps only real YouTube video URLs and falls back honestly', () => {
  assert.equal(isVerifiedYoutubeVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), true);
  assert.equal(isVerifiedYoutubeVideoUrl('https://youtu.be/dQw4w9WgXcQ'), true);
  assert.equal(isVerifiedYoutubeVideoUrl('https://evil.example.com/watch?v=dQw4w9WgXcQ'), false);
  assert.equal(isVerifiedYoutubeVideoUrl('https://www.youtube.com/watch?v=bad'), false);
  assert.equal(isVerifiedYoutubeVideoUrl('javascript:alert(1)'), false);

  const fallback = buildYoutubeSearchRecommendations({
    category: 'id_suspended',
    platform: 'Swiggy',
  });
  assert.ok(fallback.every((v) => v.url.startsWith('https://www.youtube.com/results?search_query=')));
  assert.ok(fallback.every((v) => v.isDirectVideo === false));

  const mixed = extractVerifiedYoutubeVideos(
    [
      { url: 'https://example.com/not-youtube', title: 'Ignored' },
      { url: 'https://www.youtube.com/watch?v=badid', title: 'Bad ID' },
      { url: 'https://youtu.be/abcDEF12345', title: 'Real Guide - YouTube', reason: 'Matches ID appeals' },
    ],
    fallback
  );
  assert.equal(mixed[0].isDirectVideo, true);
  assert.equal(mixed[0].url, 'https://www.youtube.com/watch?v=abcDEF12345');
  assert.equal(mixed[0].title, 'Real Guide');
  assert.equal(mixed[1].isDirectVideo, false);
  assert.ok(mixed.length === 4);
});
