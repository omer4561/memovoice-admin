import test from 'node:test';
import assert from 'node:assert/strict';
import { changedFields, clearDraft, readDraft, renderEdit, storeDraft, validAge } from '../src/edit.js';
import { strings } from '../src/strings.js';

const ID = '11111111-1111-1111-1111-111111111111';
const notes = { first_name: 'דנה', last_name: null, phone: null, age: 24, occupation: null, source: null, join_reason: null, extra: null, call_status: 'none', next_step: null, note: 'ישן', claude_note: 'של Claude', written_by: null, updated_at: '2026-10-15T10:00:00Z' };

function memoryStorage() {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
}

test('only changed fields are sent; empty becomes null and age a number', () => {
  const values = { call_status: 'done', next_step: '', note: 'ישן', first_name: 'דנה', last_name: ' לוי ', phone: '', age: '25', occupation: '', source: '', join_reason: '', extra: '' };
  assert.deepEqual(changedFields(notes, values), { call_status: 'done', last_name: 'לוי', age: 25 });
  assert.deepEqual(changedFields(notes, { ...values, call_status: 'none', last_name: '', age: '24' }), {});
  assert.deepEqual(changedFields(notes, { ...values, call_status: 'none', last_name: '', age: '', note: '' }), { age: null, note: null });
});

test('a card that does not exist yet compares against empty values', () => {
  assert.deepEqual(changedFields(null, { call_status: 'none', note: 'חדש' }), { note: 'חדש' });
});

test('the Claude note is never sent from the form', () => {
  assert.deepEqual(changedFields(notes, { claude_note: 'ניסיון' }), {});
});

test('age is checked before saving', () => {
  assert.ok(validAge(''));
  assert.ok(validAge('34'));
  assert.ok(!validAge('3'));
  assert.ok(!validAge('abc'));
  assert.ok(!validAge('34.5'));
});

test('the form keeps the Claude note read-only, warns about contact details, and locks while saving', () => {
  const html = renderEdit({ userId: ID, email: 'a@example.com', notes }, strings);
  assert.ok(html.includes('id="edit-form"'));
  assert.ok(!html.includes('name="claude_note"'));
  assert.ok(html.includes('של Claude'));
  assert.ok(html.includes(strings.editClaudeHint));
  const saving = renderEdit({ userId: ID, email: 'a@example.com', notes }, strings, { saving: true });
  assert.ok(saving.includes('disabled aria-busy="true"'));
  assert.ok(saving.includes(strings.editSaving));
});

test('a draft wins over the saved values and the restore message is shown', () => {
  const html = renderEdit({ userId: ID, email: 'a@example.com', notes }, strings, { draft: { note: 'טיוטה', call_status: 'scheduled' }, notice: strings.editDraftRestored });
  assert.ok(html.includes('>טיוטה</textarea>'));
  assert.ok(html.includes('value="scheduled" selected'));
  assert.ok(html.includes(strings.editDraftRestored));
});

test('errors are shown as an alert, and hostile values are escaped', () => {
  const bad = '<script>x</script>';
  const html = renderEdit({ userId: ID, email: bad, notes: { ...notes, note: bad, first_name: bad } }, strings, { error: strings.editFailed });
  assert.ok(html.includes('role="alert"'));
  assert.ok(html.includes(strings.editFailed));
  assert.ok(!html.includes('<script>'));
});

test('the draft is kept per tester in session storage and cleared after saving', () => {
  const storage = memoryStorage();
  assert.equal(readDraft(storage), null);
  storeDraft(storage, ID, { note: 'שמור' });
  assert.deepEqual(readDraft(storage), { userId: ID, values: { note: 'שמור' } });
  clearDraft(storage);
  assert.equal(readDraft(storage), null);
  storage.setItem('memovoice-admin-draft', 'not json');
  assert.equal(readDraft(storage), null);
});
