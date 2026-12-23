import { esc, formatDateTime } from './format.js';
import { rangeBar, SCREENS, table } from './usage.js?v=4';

/**
 * כל הפעולות של בודק אחד (#/usage/tester/<id>), מהחדשה לישנה. השרת מחזיר רק אירועים ושדות מרשימה סגורה,
 * ו"טען עוד" מוסיף שורות לטבלה הקיימת (main.js).
 */
const EVENTS = {
  app_opened: 'פתחו את האפליקציה',
  screen_view: 'נכנסו למסך',
  screen_time: 'זמן במסך',
  app_error: 'תקלה',
  questionnaire_completed: 'השלימו שאלון',
  reading_entry_created: 'התחילו הזנה',
  reading_submitted: 'שלחו הזנה',
  check_attempt: 'ניסו בדיקה יומית',
  quiz_submitted: 'הגישו מבחן',
  task_marked: 'סימנו משימה',
  task_proposed: 'הציעו משימה',
  task_offer_response: 'ענו על הצעת משימה',
  task_expire_reason: 'סיבה למשימה שפקעה',
  reflection_saved: 'שמרו משוב שבועי',
  survey_answered: 'ענו על הסקר',
  survey_dismissed: 'דחו את הסקר',
};

const FIELDS = {
  screen: 'מסך',
  seconds: 'שניות',
  where: 'מקום',
  kind: 'סוג',
  area: 'תחום',
  stuck_level: 'תקיעות',
  pages: 'עמודים',
  score: 'ציון',
  passed: 'עבר',
  attempt: 'ניסיון',
  done: 'עשיתי',
  window_index: 'חלון',
  passed_now: 'המשימה עברה עכשיו',
  accept: 'אישר',
  reason: 'סיבה',
  change_score: 'דירוג שינוי',
  stuck_now: 'תקיעות עכשיו',
  survey: 'סקר',
  rating: 'דירוג',
  platform: 'מערכת',
};

function value(key, v) {
  if (typeof v === 'boolean') return v ? 'כן' : 'לא';
  return key === 'screen' ? (SCREENS[v] ?? v) : v;
}

const details = (props) =>
  Object.entries(props ?? {})
    .map(([key, v]) => `${esc(FIELDS[key] ?? key)}: <bdi>${esc(value(key, v))}</bdi>`)
    .join(', ');

const cells = (e) => [esc(formatDateTime(e.at)), esc(EVENTS[e.event] ?? e.event), details(e.props)];

export const eventRows = (events) => (events ?? []).map((e) => `<tr>${cells(e).map((c) => `<td>${c}</td>`).join('')}</tr>`).join('');

export function renderEvents(data, { id, days }) {
  const rows = (data.events ?? []).map(cells);
  const list = rows.length
    ? table(['זמן', 'פעולה', 'פרטים'], rows).replace('<tbody>', '<tbody id="events-body">')
    : '<p class="soft">אין פעולות בטווח הזה.</p>';
  const more = data.next
    ? '<p id="events-error" class="note" hidden>ההמשך לא נטען. אפשר לנסות שוב.</p><button type="button" data-action="events-more">טען עוד</button>'
    : '';
  return `${rangeBar(days, `#/usage/tester/${id}`)}<section class="block">
  <p><a class="btn-link" href="#/usage/${esc(days)}">חזרה לשימוש</a> <a class="btn-link" href="#/tester/${esc(id)}">לכרטיס</a></p>
  <h2>כל הפעולות: <bdi>${esc(data.email ?? id)}</bdi></h2>${list}${more}</section>`;
}
