import { FUNCTION_URL } from './config.js';
import { ApiError } from './api.js?v=6';
import { esc, formatDateTime } from './format.js';

/**
 * דף השימוש באתר המנהל. הנתונים מ-admin-analytics, שמסכמת את האירועים מ-PostHog (30 הימים האחרונים, ימים לפי UTC).
 * האירועים מכילים רק שמות ומספרים, ולכן אין כאן טקסט של משתמשים. כל ערך מהשרת מוצג דרך esc.
 * פתיחות וזמן באפליקציה נשארים בדף הראשי (מ-app_sessions) ולא מחושבים כאן.
 */
const USAGE_URL = FUNCTION_URL.replace('/admin-overview', '/admin-analytics');

// התוויות של השאלון באפליקציה (src/lib/questionnaire.ts), ושלושה תחומים ישנים שנשארו בשאלונים קיימים.
const AREAS = {
  business: 'עסקים ויזמות',
  career: 'קריירה והתקדמות',
  habits: 'הרגלים ומשמעת עצמית',
  focus: 'ריכוז וניהול זמן',
  relationships: 'יחסים ותקשורת',
  stress: 'רגש ובריאות',
  other: 'אחר',
  persistence: 'התמדה',
  time: 'ניהול זמן',
  motivation: 'מוטיבציה',
};
const REASONS = { forgot: 'שכחתי', too_hard: 'קשה מדי', no_time: 'אין זמן', not_relevant: 'לא רלוונטית' };
const FUNNEL = {
  questionnaire_completed: 'מילאו שאלון',
  reading_entry_created: 'התחילו הזנה',
  reading_submitted: 'שלחו הזנה',
  check_attempt: 'ניסו בדיקה יומית',
  task_marked: 'סימנו משימה',
  reflection_saved: 'כתבו משוב שבועי',
  survey_answered: 'ענו על הסקר',
};
const SCREENS = {
  index: 'כניסה',
  home: 'בית',
  auth: 'התחברות',
  auth_callback: 'חזרה מהתחברות',
  ai_consent: 'הסכמה לבינה מלאכותית',
  permissions: 'הרשאות',
  privacy: 'פרטיות',
  settings: 'הגדרות',
  feedback: 'דיווח',
  questionnaire: 'שאלון',
  my_questionnaires: 'השאלונים שלי',
  reading: 'קריאה',
  mirror: 'מראה',
  gaps: 'פערים',
  retrieval: 'שליפה',
  check: 'בדיקה יומית',
  reread: 'קריאה חוזרת',
  recall_mode: 'מצב שליפה',
  catchup_quiz: 'מבחן מקיף',
  weekly_quiz: 'מבחן שבועי',
  finish_quiz: 'מבחן סיום',
  scores: 'ציונים',
  tasks: 'משימות',
  memory_tips: 'טיפים',
  cover_camera: 'צילום כריכה',
  book: 'ספר',
  book_ideas: 'רעיונות הספר',
  admin: 'אזור מנהל',
  admin_privacy: 'פרטיות (מנהל)',
  admin_reminders: 'תזכורות (מנהל)',
  other: 'אחר',
};

async function call(token) {
  let response;
  try {
    response = await fetch(USAGE_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'usage' }),
    });
  } catch {
    throw new ApiError(0);
  }
  if (!response.ok) throw new ApiError(response.status);
  return response.json();
}

export const fetchUsage = (token) => call(token);

function table(head, rows) {
  if (rows.length === 0) return '';
  return `<div class="table-wrap"><table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows
    .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)
    .join('')}</tbody></table></div>`;
}

const n = (v) => String(Number(v) || 0);
const avg = (v) => (v === null || v === undefined ? '…' : String(Number(v)));
const percent = (part, whole) => (Number(whole) > 0 ? `${Math.round((Number(part) / Number(whole)) * 100)}%` : '…');

/** הודעה כשהמדידה לא זמינה (סודות חסרים, PostHog נפל או הגביל). 503 מהשרת. */
export function renderUsageUnavailable() {
  return `<a class="back" href="#/">חזרה</a>
  <section class="message"><h2>המדידה לא זמינה כרגע</h2>
  <p>הנתונים מ-PostHog לא הגיעו. החיבור עוד לא הוגדר, השירות לא זמין, או שהוא הגביל את מספר הקריאות. נסה לרענן עוד דקה.</p></section>`;
}

export function renderUsage(data) {
  const funnel = (data.funnel ?? []).map((f) => [esc(FUNNEL[f.event] ?? f.event), n(f.users), n(f.events)]);
  const gate = (data.gate ?? []).map((g) => [`ניסיון ${n(g.attempt)}`, n(g.tries), percent(g.passed, g.tries), avg(g.avgScore)]);
  const reasons = (data.expireReasons ?? []).map((r) => [esc(REASONS[r.reason] ?? r.reason), n(r.count)]);
  const areas = (data.questionnaire ?? []).map((a) => [esc(AREAS[a.area] ?? a.area), n(a.count), avg(a.avgStuck)]);
  const screens = (data.screens ?? []).map((s) => [esc(SCREENS[s.screen] ?? s.screen), n(s.views), n(s.users), avg(s.avgSeconds)]);
  const errors = (data.errors ?? []).map((e) => [`<bdi>${esc(e.where)}</bdi>`, `<bdi>${esc(e.kind)}</bdi>`, n(e.count), n(e.users)]);
  const testers = (data.testers ?? []).map((t) => [
    `<bdi>${esc(t.email ?? t.userId)}</bdi>`,
    t.lastSeenAt ? esc(formatDateTime(t.lastSeenAt)) : 'עוד לא נמדד',
    n(t.totals?.reading_submitted),
    n(t.totals?.check_attempt),
    n(t.totals?.task_marked),
    n(t.totals?.app_error),
    esc((t.topScreens ?? []).map((s) => SCREENS[s.screen] ?? s.screen).join(', ')),
  ]);

  const tasks = data.tasks ?? { marked: 0, done: 0, passedNow: 0 };
  const quizzes = data.quizzes ?? { tries: 0, passed: 0, avgScore: null };
  const survey = data.survey ?? { answers: 0, dismissed: 0, avgRating: null, distribution: [0, 0, 0, 0, 0] };
  const truncated = data.truncated ? '<p class="note">יש יותר אירועים מהתקרה, והנתונים כאן חלקיים.</p>' : '';
  const empty = '<p class="soft">עוד אין נתונים.</p>';

  return `<a class="back" href="#/">חזרה</a>
  <section><h2>שימוש באפליקציה</h2>
  <p class="soft">${n(data.windowDays)} הימים האחרונים, ימים לפי UTC. פתיחות וזמן באפליקציה בדף הראשי.</p>${truncated}
  <h3>משפך</h3>${table(['שלב', 'משתמשים', 'פעמים'], funnel) || empty}
  <h3>בדיקה יומית לפי ניסיון</h3>${table(['ניסיון', 'פעמים', 'עברו', 'ציון ממוצע'], gate) || empty}
  <p>מבחנים (ספר ומקיף): <bdi>${n(quizzes.tries)}</bdi> ניסיונות, <bdi>${n(quizzes.passed)}</bdi> עברו, ציון ממוצע <bdi>${avg(quizzes.avgScore)}</bdi>.</p>
  <h3>משימות</h3>
  <p>סומנו <bdi>${n(tasks.marked)}</bdi> ימים, מתוכם "עשיתי" <bdi>${n(tasks.done)}</bdi> (${percent(tasks.done, tasks.marked)}). משימות שעברו עכשיו: <bdi>${n(tasks.passedNow)}</bdi>.</p>
  <h3>סיבות פקיעה</h3>${table(['סיבה', 'כמות'], reasons) || empty}
  <h3>שאלון: תחום ורמת תקיעות</h3>${table(['תחום', 'שאלונים', 'תקיעות ממוצעת'], areas) || empty}
  <h3>מסכים</h3>${table(['מסך', 'צפיות', 'משתמשים', 'שניות ממוצעות'], screens) || empty}
  <h3>שגיאות</h3>${table(['מקום', 'סוג', 'פעמים', 'משתמשים'], errors) || '<p class="soft">אין שגיאות.</p>'}
  <h3>סקר: עד כמה המשימות עזרו</h3>
  <p>ענו <bdi>${n(survey.answers)}</bdi>, נדחו <bdi>${n(survey.dismissed)}</bdi>, ממוצע <bdi>${avg(survey.avgRating)}</bdi>. התפלגות 1 עד 5: <bdi>${(survey.distribution ?? []).map(n).join(' / ')}</bdi>.</p>
  <h3>פעילות לכל בודק</h3>${table(['בודק', 'פעילות אחרונה', 'הזנות', 'בדיקות', 'סימוני משימה', 'שגיאות', 'מסכים מובילים'], testers) || empty}
  </section>`;
}
