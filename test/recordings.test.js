import test from 'node:test';
import assert from 'node:assert/strict';
import { renderRecordings } from '../src/render.js';
import { strings } from '../src/strings.js';

const ID = '11111111-1111-1111-1111-111111111111';

function attempt(overrides = {}) {
  return {
    id: 1,
    userId: ID,
    email: 'one@example.com',
    startedAt: '2026-12-16T20:47:00Z',
    durationMs: 5400,
    closeReason: 'client_stop',
    forwardedChunks: 40,
    peak: 0,
    geminiMsgs: 1,
    transcripts: 0,
    clientClass: 'micSilenced',
    clientSilenced: null,
    failed: true,
    ...overrides,
  };
}

function data(attempts, overrides = {}) {
  return {
    generatedAt: '2026-12-17T09:00:00Z',
    windowDays: 90,
    truncated: false,
    summary: { attempts: attempts.length, recordings: attempts.length, failedRecordings: 1, failedByClass: { micSilenced: 1 } },
    attempts,
    ...overrides,
  };
}

test('ברירת המחדל מציגה רק כשלים, והקישור עובר להצג הכול', () => {
  const html = renderRecordings(data([attempt(), attempt({ id: 2, failed: false, transcripts: 4, clientClass: 'ok', closeReason: 'ok_reason' })]), strings);
  assert.ok(html.includes('client_stop'));
  assert.ok(!html.includes('ok_reason'));
  assert.ok(html.includes('href="#/recordings/all"'));
});

test('הצג הכול מציג גם הקלטות תקינות', () => {
  const html = renderRecordings(data([attempt(), attempt({ id: 2, failed: false, closeReason: 'ok_reason' })]), strings, false);
  assert.ok(html.includes('ok_reason'));
  assert.ok(html.includes('href="#/recordings"'));
});

test('שעה בשעון ישראל, 24 שעות, ומשך בשניות', () => {
  const html = renderRecordings(data([attempt()]), strings);
  assert.ok(html.includes('16/12/2026 22:47'));
  assert.ok(html.includes('5.4 שנ׳'));
});

test('בודק בלי משתמש מוצג כלא מזוהה, ובלי מייל כ"ללא מייל"', () => {
  const html = renderRecordings(data([attempt({ userId: null, email: null }), attempt({ id: 2, email: null })]), strings);
  assert.ok(html.includes(strings.testerAnonymous));
  assert.ok(html.includes(strings.noEmail));
});

test('אבחון בעברית, וסיכום לפי סוג', () => {
  const html = renderRecordings(data([attempt({ clientSilenced: true })]), strings);
  assert.ok(html.includes('מיקרופון חסום'));
  assert.ok(html.includes(strings.silencedBySystem));
  assert.ok(html.includes(strings.recordingsByClass));
});

test('ערכים מהשרת עוברים בריחה', () => {
  const html = renderRecordings(data([attempt({ closeReason: '<img src=x>', clientClass: '<b>x</b>' })]), strings);
  assert.ok(!html.includes('<img'));
  assert.ok(!html.includes('<b>x</b>'));
});

test('אין כשלים: הודעה ולא טבלה ריקה, ותקרה מסומנת', () => {
  const html = renderRecordings(data([], { truncated: true, summary: { attempts: 0, recordings: 0, failedRecordings: 0, failedByClass: {} } }), strings);
  assert.ok(html.includes(strings.recordingsNoFailures));
  assert.ok(html.includes(strings.recordingsTruncated));
  assert.ok(!html.includes('<table'));
});
