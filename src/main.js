import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.112.2/+esm';
// ?v=7 עוקף עותק ישן שנשמר בדפדפן (GitHub Pages שומר קבצים כ-10 דקות). להעלות כשמשנים אחד מהם.
import { ApiError, fetchOverview, fetchRecordings, fetchTester } from './api.js?v=7';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config.js';
import { clearDraft, changedFields, formValues, readDraft, renderEdit, saveNotes, storeDraft, validAge } from './edit.js?v=1';
import { esc } from './format.js';
import { fetchTasksOverview, renderTasks, reviewTemplate } from './tasks.js?v=3';
import { fetchEvents, fetchUsage, renderUsage, renderUsageUnavailable } from './usage.js?v=4';
import { eventRows, renderEvents } from './usageEvents.js?v=1';
import { filterTesters, renderHome, renderRecordings, selectedIn } from './render.js?v=7';
import { strings as s } from './strings.js?v=7';
import { fetchWeekly, renderWeekly } from './weekly.js?v=1';

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { detectSessionInUrl: true, persistSession: true },
});

const app = document.getElementById('app');
const toolbar = document.getElementById('toolbar');
const tabs = document.getElementById('tabs');
const includeOwnerBox = document.getElementById('include-owner');
const busyLabel = document.getElementById('busy');
const refreshButton = document.querySelector('[data-action="refresh"]');

const TESTER_ROUTE = /^#\/tester\/([0-9a-f-]{36})(\/edit)?$/i;
const RECORDINGS_ROUTE = /^#\/recordings(\/all)?$/;
const USAGE_ROUTE = /^#\/usage(?:\/(30|90|365))?$/;
const EVENTS_ROUTE = /^#\/usage\/tester\/([0-9a-f-]{36})(?:\/(30|90|365))?$/i;
const FRESH_MS = 30_000;

// העתק אחרון של הסקירה: מעבר בין בודקים ולשוניות מציג אותו מיד, וריענון רץ ברקע.
let overview = null;
let overviewIncludesOwner = false;
let overviewAt = 0;
// מצב מסך הבית: סינון, הבודק הנבחר, והאם "מה שהבודק אמר" פתוח. detail נטען לכל בודק פעם אחת.
const view = { status: 'all', call: 'all', selected: null, saidOpen: false, notice: '' };
const details = new Map();
let tasksData = null;
const tasksOpen = new Set();
// רשימת הפעולות שעל המסך: למי, לאיזה טווח, ומאיפה ממשיכים.
let eventsPage = null;

function show(html) {
  app.innerHTML = html;
}

function setBusy(on, text = '') {
  app.setAttribute('aria-busy', String(on));
  busyLabel.textContent = on ? text : '';
  refreshButton.disabled = on;
  refreshButton.setAttribute('aria-busy', String(on));
}

function message(title, body, extra = '') {
  show(`<section class="message"><h2>${esc(title)}</h2><p>${esc(body)}</p>${extra}</section>`);
}

function signInScreen() {
  toolbar.hidden = true;
  tabs.hidden = true;
  setBusy(false);
  overview = null;
  details.clear();
  message(s.signInTitle, s.signInBody, `<button type="button" class="primary" data-action="sign-in">${esc(s.signInButton)}</button>`);
}

async function currentToken() {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

function currentRoute() {
  const hash = location.hash;
  if (hash === '#/tasks') return { name: 'tasks', tab: 'tasks' };
  const usage = USAGE_ROUTE.exec(hash);
  if (usage) return { name: 'usage', tab: 'usage', days: Number(usage[1] ?? 30) };
  const events = EVENTS_ROUTE.exec(hash);
  if (events) return { name: 'events', tab: 'usage', id: events[1].toLowerCase(), days: Number(events[2] ?? 30) };
  if (hash === '#/weekly') return { name: 'weekly', tab: 'weekly' };
  const recordings = RECORDINGS_ROUTE.exec(hash);
  if (recordings) return { name: 'recordings', tab: 'recordings', all: Boolean(recordings[1]) };
  const tester = TESTER_ROUTE.exec(hash);
  if (tester) return { name: tester[2] ? 'edit' : 'home', tab: 'home', id: tester[1].toLowerCase() };
  return { name: 'home', tab: 'home', id: null };
}

function markTab(tab) {
  for (const link of tabs.querySelectorAll('[data-tab]')) {
    if (link.getAttribute('data-tab') === tab) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

async function handleError(error) {
  setBusy(false);
  if (error instanceof ApiError && error.status === 403) {
    toolbar.hidden = true;
    tabs.hidden = true;
    return message(s.forbiddenTitle, s.forbiddenBody, `<button type="button" data-action="sign-out">${esc(s.signOut)}</button>`);
  }
  if (error instanceof ApiError && error.status === 401) {
    await supabase.auth.signOut();
    return signInScreen();
  }
  const code = error instanceof ApiError ? (error.status === 0 ? 'רשת' : error.status) : 'לא ידוע';
  message(
    s.errorTitle,
    s.errorBody,
    `<p class="note"><bdi>${esc(s.errorCode(code))}</bdi></p><button type="button" data-action="refresh">${esc(s.refresh)}</button>`
  );
}

/** הסקירה מהעותק אם הוא טרי, אחרת מהשרת. force מכריח שליפה. */
async function loadOverview(token, { force = false } = {}) {
  const include = includeOwnerBox.checked;
  const fresh = overview !== null && overviewIncludesOwner === include && Date.now() - overviewAt < FRESH_MS;
  if (fresh && !force) return overview;
  const data = await fetchOverview(token, include);
  overview = data;
  overviewIncludesOwner = include;
  overviewAt = Date.now();
  return data;
}

/** הבודק שמוצג בכרטיס, אחרי הסינון. */
function shownTester() {
  if (!overview) return null;
  return selectedIn(filterTesters(overview, view), view.selected);
}

function paintHome() {
  const shown = shownTester();
  const detail = shown ? details.get(shown.userId) ?? 'loading' : null;
  const y = window.scrollY;
  show(renderHome(overview, s, { ...view, selected: shown?.userId ?? null, detail }));
  window.scrollTo(0, y);
}

/** ההיסטוריה ומה שהבודק אמר נטענים רק לבודק שבכרטיס, ופעם אחת. */
async function ensureDetail(token) {
  const shown = shownTester();
  if (!shown || details.has(shown.userId)) return;
  const id = shown.userId;
  details.set(id, 'loading');
  try {
    details.set(id, await fetchTester(token, id));
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return handleError(error);
    details.set(id, 'error');
  }
  const route = currentRoute();
  if (route.name === 'home' && shownTester()?.userId === id) paintHome();
}

async function showHome(token, id, { force = false } = {}) {
  if (id && id !== view.selected) {
    view.selected = id;
    view.saidOpen = false;
    view.notice = '';
  }
  const haveCopy = overview !== null && overviewIncludesOwner === includeOwnerBox.checked;
  if (haveCopy) {
    paintHome();
    ensureDetail(token);
    if (!force && Date.now() - overviewAt < FRESH_MS) return;
  }
  setBusy(true, haveCopy ? s.refreshing : s.loading);
  if (!haveCopy) show(`<p class="soft">${esc(s.loading)}</p>`);
  try {
    await loadOverview(token, { force: true });
    if (force) details.clear();
    if (currentRoute().name !== 'home') return setBusy(false);
    paintHome();
    setBusy(false);
    ensureDetail(token);
  } catch (error) {
    if (haveCopy) setBusy(false);
    else await handleError(error);
  }
}

function findTester(id) {
  return overview?.testers.find((t) => t.userId === id) ?? null;
}

async function showEdit(token, id, state = {}) {
  setBusy(true, s.loading);
  try {
    if (!findTester(id)) await loadOverview(token, { force: true });
    setBusy(false);
    const tester = findTester(id);
    if (!tester) return message(s.editNotFound, '', `<a class="back" href="#/">${esc(s.back)}</a>`);
    if (!overview.cards?.available) {
      return message(s.cardsCallTitle, s.cardsUnavailable, `<a class="back" href="#/tester/${esc(id)}">${esc(s.editBack)}</a>`);
    }
    const draft = readDraft(sessionStorage);
    const restored = draft && draft.userId === id && !state.draft;
    show(renderEdit(tester, s, restored ? { draft: draft.values, notice: s.editDraftRestored } : state));
    window.scrollTo(0, 0);
  } catch (error) {
    await handleError(error);
  }
}

async function submitEdit(form) {
  const id = form.getAttribute('data-user');
  const tester = findTester(id);
  if (!tester) return;
  const values = formValues(form);
  if (!validAge(values.age)) return show(renderEdit(tester, s, { draft: values, error: s.editInvalidAge }));
  const fields = changedFields(tester.notes, values);
  if (Object.keys(fields).length === 0) return show(renderEdit(tester, s, { draft: values, notice: s.editNoChanges }));

  const token = await currentToken();
  if (!token) {
    storeDraft(sessionStorage, id, values);
    return signInScreen();
  }
  // נעילת הכפתור נגד לחיצה כפולה: הטופס מצויר מחדש במצב שמירה עם מה שהוקלד.
  show(renderEdit(tester, s, { draft: values, saving: true }));
  try {
    const result = await saveNotes(token, id, fields);
    tester.notes = result.notes;
    clearDraft(sessionStorage);
    view.notice = s.editSaved;
    view.selected = id;
    location.hash = `#/tester/${id}`;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      // הכניסה פגה: שומרים את מה שהוקלד, ואז אותו ניתוק כמו בכל 401. אחרי הכניסה הטופס נפתח עם הטיוטה.
      storeDraft(sessionStorage, id, values);
      return handleError(error);
    }
    if (error instanceof ApiError && error.status === 403) return handleError(error);
    const text = error instanceof ApiError && error.status === 404 ? s.editNotFound : s.editFailed;
    show(renderEdit(tester, s, { draft: values, error: text }));
  }
}

async function showPage(name, token, load, render) {
  // לפי הכתובת המלאה ולא לפי שם המסך: תשובה של טווח קודם לא דורסת את הנוכחי.
  const asked = location.hash;
  setBusy(true, s.loading);
  show(`<p class="soft">${esc(s.loading)}</p>`);
  try {
    const data = await load(token);
    if (location.hash !== asked) return setBusy(false);
    show(render(data));
    window.scrollTo(0, 0);
    setBusy(false);
  } catch (error) {
    const signedOut = error instanceof ApiError && (error.status === 401 || error.status === 403);
    if (location.hash !== asked && !signedOut) return setBusy(false);
    // 503 בדף השימוש: PostHog לא מוגדר או לא זמין. זו הודעה רגילה ולא שגיאה כללית.
    if ((name === 'usage' || name === 'events') && error instanceof ApiError && error.status === 503) {
      setBusy(false);
      const { days, id } = currentRoute();
      return show(renderUsageUnavailable(days, id ? `#/usage/tester/${id}` : '#/usage'));
    }
    await handleError(error);
  }
}

async function loadMoreEvents(button) {
  const page = eventsPage;
  if (!page?.next || button.disabled) return;
  button.disabled = true;
  const note = app.querySelector('#events-error');
  note.hidden = true;
  const token = await currentToken();
  if (!token) return signInScreen();
  try {
    const data = await fetchEvents(token, page.id, page.days, page.next);
    // המשתמש עבר בינתיים למסך או לטווח אחר.
    if (eventsPage !== page || !button.isConnected) return;
    page.next = data.next;
    app.querySelector('#events-body').insertAdjacentHTML('beforeend', eventRows(data.events));
    if (!data.next) return button.remove();
    button.disabled = false;
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return handleError(error);
    // כשל בהמשך לא מוחק את מה שכבר נטען.
    if (eventsPage !== page || !button.isConnected) return;
    note.hidden = false;
    button.disabled = false;
  }
}

async function route({ force = false } = {}) {
  const token = await currentToken();
  if (!token) return signInScreen();

  // אחרי כניסה מחדש (Google מחזיר בלי ה-hash) טיוטה שנשמרה מחזירה לטופס שלה.
  const draft = readDraft(sessionStorage);
  if (draft && currentRoute().name === 'home' && !currentRoute().id) {
    location.hash = `#/tester/${draft.userId}/edit`;
    return;
  }

  toolbar.hidden = false;
  tabs.hidden = false;
  const next = currentRoute();
  markTab(next.tab);
  // הודעת "נשמר" מוצגת בכרטיס שאחרי השמירה, ונעלמת במעבר למסך אחר.
  if (next.name !== 'home') view.notice = '';

  if (next.name === 'tasks') {
    return showPage('tasks', token, async (t) => (tasksData = await fetchTasksOverview(t)), (data) => renderTasks(data, tasksOpen));
  }
  if (next.name === 'usage') {
    return showPage(
      'usage',
      token,
      async (t) => {
        const [usage, ov] = await Promise.all([fetchUsage(t, next.days), loadOverview(t, { force }).catch(() => null)]);
        return { usage, ov };
      },
      ({ usage, ov }) => renderUsage(usage, ov, s)
    );
  }
  if (next.name === 'events') {
    eventsPage = null;
    return showPage(
      'events',
      token,
      (t) => fetchEvents(t, next.id, next.days),
      (data) => {
        eventsPage = { id: next.id, days: next.days, next: data.next };
        return renderEvents(data, next);
      }
    );
  }
  if (next.name === 'weekly') return showPage('weekly', token, fetchWeekly, (data) => renderWeekly(data, s));
  if (next.name === 'recordings') return showPage('recordings', token, fetchRecordings, (data) => renderRecordings(data, s, !next.all));
  if (next.name === 'edit') return showEdit(token, next.id);
  return showHome(token, next.id, { force });
}

document.addEventListener('click', async (event) => {
  const target = event.target instanceof Element ? event.target : null;
  const actionEl = target?.closest('[data-action]');
  const action = actionEl?.getAttribute('data-action');
  if (action === 'sign-in') {
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${location.origin}${location.pathname}` },
    });
  } else if (action === 'sign-out') {
    clearDraft(sessionStorage);
    await supabase.auth.signOut();
    signInScreen();
  } else if (action === 'refresh') {
    await route({ force: true });
  } else if (action === 'events-more') {
    await loadMoreEvents(actionEl);
  } else if (action === 'toggle-said') {
    view.saidOpen = !view.saidOpen;
    paintHome();
  } else if (target?.closest('[data-filter]')) {
    const btn = target.closest('[data-filter]');
    view[btn.getAttribute('data-filter')] = btn.getAttribute('data-value');
    view.saidOpen = false;
    view.notice = '';
    paintHome();
    const token = await currentToken();
    if (token) ensureDetail(token);
  } else if (target?.closest('[data-tpl]')) {
    const id = target.closest('[data-tpl]').getAttribute('data-tpl');
    if (tasksOpen.has(id)) tasksOpen.delete(id);
    else tasksOpen.add(id);
    if (tasksData) show(renderTasks(tasksData, tasksOpen));
  } else {
    const review = target?.closest('[data-review]');
    if (review) {
      const token = await currentToken();
      if (!token) return signInScreen();
      review.setAttribute('disabled', '');
      try {
        await reviewTemplate(token, review.getAttribute('data-review'), review.getAttribute('data-decision'));
        tasksData = await fetchTasksOverview(token);
        show(renderTasks(tasksData, tasksOpen));
      } catch (error) {
        await handleError(error);
      }
    }
  }
});

document.addEventListener('submit', (event) => {
  const form = event.target instanceof HTMLFormElement ? event.target : null;
  if (form?.id !== 'edit-form') return;
  event.preventDefault();
  const button = form.querySelector('button[type="submit"]');
  if (button?.disabled) return;
  if (button) button.disabled = true;
  submitEdit(form);
});

window.addEventListener('hashchange', () => route());
includeOwnerBox.addEventListener('change', () => route({ force: true }));

// supabase-js מדווח SIGNED_IN גם כשהלשונית חוזרת לפוקוס. טוענים מחדש רק כשהמשתמש
// באמת התחלף, כדי לא לזרוק מסך שפתוח.
let loadedFor = null;
supabase.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_OUT') {
    loadedFor = null;
    signInScreen();
  } else if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN') {
    if (!session) return signInScreen();
    if (session.user.id !== loadedFor) {
      loadedFor = session.user.id;
      route();
    }
  }
});
