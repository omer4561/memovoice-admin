// עריכת כרטיס הבודק (#/tester/<id>/edit). השמירה עוברת ל-admin-overview, פעולת notes_save, ושם adminNotes.ts הוא
// הכותב היחיד. נשלחים רק השדות ששונו, כדי שטופס שנפתח לפני ש-Claude עדכן לא ידרוס את מה שהוא כתב. כל ערך
// מהשרת ומהטיוטה עובר דרך esc. ההערה של Claude מוצגת לקריאה בלבד.
import { call } from './api.js?v=7';
import { esc } from './format.js';

/** השדות שבעל המוצר עורך, בסדר הטופס. claude_note לא כאן בכוונה. */
export const EDIT_FIELDS = ['call_status', 'next_step', 'note', 'first_name', 'last_name', 'phone', 'age', 'occupation', 'source', 'join_reason', 'extra'];
const TEXTAREA = new Set(['note', 'join_reason', 'extra']);
const WIDE = new Set(['note', 'join_reason', 'extra', 'next_step']);
const MAX = { first_name: 80, last_name: 80, phone: 40, occupation: 200, source: 200, join_reason: 1000, extra: 2000, next_step: 500, note: 4000 };
const DRAFT_KEY = 'memovoice-admin-draft';

export function saveNotes(token, userId, fields) {
  return call(token, { action: 'notes_save', userId, fields });
}

const original = (notes, key) => {
  const v = notes?.[key];
  if (key === 'call_status') return v ?? 'none';
  return v === null || v === undefined ? '' : String(v);
};

/** השדות ששונו מול הכרטיס כמו שנטען. ריק נשלח כ-null, וגיל כמספר. */
export function changedFields(notes, values) {
  const out = {};
  for (const key of EDIT_FIELDS) {
    if (!(key in values)) continue;
    const next = key === 'call_status' ? values[key] : String(values[key] ?? '').trim();
    if (next === original(notes, key).trim()) continue;
    if (key === 'call_status') out[key] = next;
    else if (next === '') out[key] = null;
    else if (key === 'age') out[key] = Number(next);
    else out[key] = next;
  }
  return out;
}

export function validAge(value) {
  const v = String(value ?? '').trim();
  if (v === '') return true;
  const n = Number(v);
  return Number.isInteger(n) && n >= 5 && n <= 120;
}

/** טיוטה ב-sessionStorage, לפי מזהה הבודק. נשמרת כשהכניסה פגה באמצע שמירה, ונמחקת אחרי שמירה מוצלחת. */
export function storeDraft(storage, userId, values) {
  try {
    storage.setItem(DRAFT_KEY, JSON.stringify({ userId, values }));
  } catch {
    // אחסון מלא או חסום: אין מה לעשות, המשתמש יראה שוב את הטופס.
  }
}

export function readDraft(storage) {
  try {
    const raw = storage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    return d && typeof d.userId === 'string' && d.values && typeof d.values === 'object' ? d : null;
  } catch {
    return null;
  }
}

export function clearDraft(storage) {
  try {
    storage.removeItem(DRAFT_KEY);
  } catch {
    // ראו storeDraft.
  }
}

function input(key, label, value, s, hint = '') {
  const id = `e-${key}`;
  const control = TEXTAREA.has(key)
    ? `<textarea id="${id}" name="${key}" maxlength="${MAX[key]}" dir="auto">${esc(value)}</textarea>`
    : `<input id="${id}" name="${key}" value="${esc(value)}" ${key === 'age' ? 'inputmode="numeric" maxlength="3"' : `maxlength="${MAX[key]}"`}${key === 'phone' ? ' inputmode="tel" dir="ltr"' : key === 'age' ? '' : ' dir="auto"'}>`;
  return `<div class="fld${WIDE.has(key) ? ' wide' : ''}"><label for="${id}">${esc(label)}</label>${control}${hint ? `<small>${esc(hint)}</small>` : ''}</div>`;
}

/**
 * הטופס. tester היא שורת הבודק מהסקירה (notes, email). state: { draft, error, notice, saving }.
 * טיוטה גוברת על הערכים מהשרת, כדי שמה שהוקלד לפני שהכניסה פגה לא ילך לאיבוד.
 */
export function renderEdit(tester, s, state = {}) {
  const notes = tester.notes ?? {};
  const values = (key) => (state.draft && key in state.draft ? state.draft[key] : original(notes, key));
  const name = [notes.first_name, notes.last_name].filter(Boolean).join(' ') || tester.email || s.noEmail;
  const options = ['none', 'scheduled', 'done', 'no_answer']
    .map((k) => `<option value="${k}"${values('call_status') === k ? ' selected' : ''}>${esc(s.callStatus[k])}</option>`)
    .join('');
  const message = state.error
    ? `<p class="form-error" role="alert">${esc(state.error)}</p>`
    : state.notice
      ? `<p class="toast" role="status">${esc(state.notice)}</p>`
      : '';
  const claude = notes.claude_note
    ? `<div class="note note-claude"><p class="claude">${esc(s.editClaudeNoteTitle)}</p><p dir="auto">${esc(notes.claude_note)}</p><p class="small soft">${esc(s.editClaudeNoteHint)}</p></div>`
    : '';
  return `<a class="back" href="#/tester/${esc(tester.userId)}">${esc(s.editBack)}</a>
<section class="paper"><h2><bdi>${esc(s.editTitle(name))}</bdi></h2>${message}
<p class="small soft">${esc(s.editClaudeHint)}</p>
<form class="edit" id="edit-form" data-user="${esc(tester.userId)}" novalidate>
<div class="fld"><label for="e-call_status">${esc(s.editCallStatus)}</label><select id="e-call_status" name="call_status">${options}</select></div>
${input('next_step', s.editNextStep, values('next_step'), s)}
${input('note', s.editNote, values('note'), s, s.editNoteHint)}
${input('first_name', s.fieldFirstName, values('first_name'), s)}
${input('last_name', s.fieldLastName, values('last_name'), s)}
${input('phone', s.fieldPhone, values('phone'), s)}
${input('age', s.fieldAge, values('age'), s)}
${input('occupation', s.fieldOccupation, values('occupation'), s)}
${input('source', s.fieldSource, values('source'), s)}
${input('join_reason', s.fieldJoinReason, values('join_reason'), s)}
${input('extra', s.fieldExtra, values('extra'), s, s.editExtraHint)}
<div class="actions wide"><button type="submit" class="primary"${state.saving ? ' disabled aria-busy="true"' : ''}>${esc(state.saving ? s.editSaving : s.editSave)}</button><a class="btn-link" href="#/tester/${esc(tester.userId)}">${esc(s.editCancel)}</a></div>
</form>${claude}</section>`;
}

/** הערכים מהטופס, לפי EDIT_FIELDS. */
export function formValues(form) {
  const out = {};
  for (const key of EDIT_FIELDS) {
    const el = form.elements.namedItem(key);
    if (el && 'value' in el) out[key] = el.value;
  }
  return out;
}
