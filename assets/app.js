'use strict';
const { weeks, guide: g, lessons: L, labs } = JSON.parse(document.getElementById('data').textContent);
const $ = (q) => document.querySelector(q),
  $$ = (q) => Array.from(document.querySelectorAll(q));
const join = (xs, f) => xs.map(f).join(''),
  esc = (s) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
const fa = (x) => String(x).replace(/[0-9]/g, (n) => '۰۱۲۳۴۵۶۷۸۹'[n]);
const num = (x) => fa(Math.round(x * 100) / 100).replace('.', '٫');
const en = (x) => `<bdi dir="ltr" lang="en">${esc(x)}</bdi>`;
const entries = weeks
  .flatMap((w) => w.sessions.map((s) => ({ ...s, w, links: Object.fromEntries(s.links) })))
  .filter((s) => L[s.id]);
const ids = entries.map((s) => s.id),
  meta = (id) => entries[ids.indexOf(id)],
  ord = (id) => fa(ids.indexOf(id) + 1);
const topics = ids.flatMap((id) => L[id].topics.map((t, i) => ({ id, t, k: `${id}-${i + 1}`, n: i + 1 })));
const records = {},
  valid = {},
  modes = { parallel: 'کنار هم', stack: 'زیر هم', fa: 'فارسی', en: 'English', hide: 'ترجمهٔ پنهان' };
const views = ['learn', 'read', 'try', 'quiz', 'work', 'speak', 'sources', 'map'];
const KEY = 'cs146s.fa.stanford.fall2026.v4.1';
// The course, edition and semester own a single versioned storage key.
const initial = {
  theme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
  mode: 'parallel',
  size: 18,
  focus: false,
  high: {},
  notes: {},
  stars: {},
  done: {},
  draft: {},
  cards: {},
  quiz: {},
  check: {},
  lab: {},
  last: '',
  position: 0,
};
let S = structuredClone(initial),
  damaged = false;
let id = '',
  n = 1,
  j = 1,
  d,
  w,
  t,
  k,
  view,
  session,
  current = '',
  timer,
  toastTimer,
  restoring = false;
const dialog = $('dialog'),
  root = $('#root');
const isBool = (x) => typeof x === 'boolean',
  integer = Number.isInteger;
function taskNo(s) {
  return s === 'oss' ? 7 : s === 'project' ? 8 : Number(s);
}
function routeOK(path) {
  if (
    /^(home|guide|calendar|workshop|saved|review|glossary|tasks\/[1-8]|week\/(?:[1-9]|10)|lab\/(?:[1-9]|10))$/.test(
      path,
    )
  )
    return true;
  const a = path.split('/'),
    top = ids.includes(a[0]) && L[a[0]].topics[+a[2] - 1];
  return !!(
    top &&
    views.includes(a[1]) &&
    /^\d+$/.test(a[2]) &&
    a.length <= 4 &&
    (a.length === 3 || (/^\d+$/.test(a[3]) && top.pairs[+a[3] - 1]))
  );
}
function register() {
  for (const { id, t, k } of topics) {
    records[k] = t;
    valid[k] = 'topic';
    t.pairs.forEach((p, i) => {
      records[k + '-' + (i + 1)] = p;
      valid[k + '-' + (i + 1)] = 'pair';
    });
  }
  for (const id of ids) {
    valid[id + '-work'] = valid[id + '-speak'] = 'draft';
    L[id].quiz.forEach((q, i) => (valid[id + '-q' + i] = 'quiz'));
    L[id].work.steps.forEach((s, i) => (valid[id + '-c' + i] = 'check'));
  }
  g.tasks.forEach((a, i) => {
    valid['task' + (i + 1)] = 'draft';
    a[4].forEach((_, b) => (valid[`a${i + 1}-${b}`] = 'check'));
  });
  weeks.forEach((a) => a.readings.forEach((_, i) => (valid['r' + a.week + '-' + i] = 'check')));
}
register();
// Files and storage are untrusted. Accept only known records and bounded values.
function validState(s) {
  const obj = (x) => x && typeof x === 'object' && !Array.isArray(x);
  if (!obj(s) || Object.keys(s).sort().join('|') !== Object.keys(initial).sort().join('|')) return false;
  if (
    !['dark', 'light'].includes(s.theme) ||
    !Object.hasOwn(modes, s.mode) ||
    !integer(s.size) ||
    s.size < 15 ||
    s.size > 26 ||
    !isBool(s.focus) ||
    typeof s.last !== 'string' ||
    (s.last && !routeOK(s.last)) ||
    !Number.isFinite(s.position) ||
    s.position < 0 ||
    s.position > 1e7
  )
    return false;
  const checks = {
    notes: (a, b) => ['topic', 'pair'].includes(valid[a]) && typeof b === 'string' && b.length <= 20000,
    draft: (a, b) => ['topic', 'draft'].includes(valid[a]) && typeof b === 'string' && b.length <= 20000,
    stars: (a, b) => ['topic', 'pair'].includes(valid[a]) && b === true,
    done: (a, b) => valid[a] === 'topic' && b === true,
    check: (a, b) => valid[a] === 'check' && b === true,
    quiz: (a, b) => valid[a] === 'quiz' && [0, 1, 2].includes(b),
    cards: (a, b) =>
      valid[a] === 'topic' &&
      Array.isArray(b) &&
      b.length === 2 &&
      b.every(integer) &&
      b[0] >= 0 &&
      b[0] <= 6 &&
      b[1] >= 0 &&
      b[1] < 1e14,
    high: (a, b) => {
      const [key, lang] = a.split(':');
      return (
        valid[key] === 'pair' &&
        /^[01]$/.test(lang) &&
        a === key + ':' + lang &&
        Array.isArray(b) &&
        b.length <= 500 &&
        b.every(
          (p, i) =>
            Array.isArray(p) &&
            p.length === 2 &&
            p.every(integer) &&
            p[0] >= 0 &&
            p[1] <= records[key][lang].length &&
            p[0] < p[1] &&
            (!i || b[i - 1][1] <= p[0]),
        )
      );
    },
    lab: (a, b) => {
      const z = labs[Number(a) - 1];
      return (
        !!z &&
        String(Number(a)) === a &&
        Array.isArray(b) &&
        b.length === 2 &&
        integer(b[0]) &&
        z[3] <= b[0] &&
        b[0] <= z[4] &&
        isBool(b[1])
      );
    },
  };
  return Object.entries(checks).every(
    ([field, fn]) =>
      obj(s[field]) &&
      Object.entries(s[field]).every(([a, b]) =>
        Object.hasOwn(valid, a) || field === 'lab' || field === 'high' ? fn(a, b) : false,
      ),
  );
}
function alertUser(message) {
  $('#alert').hidden = false;
  $('#alert').textContent = message;
}
try {
  const raw = localStorage.getItem(KEY);
  if (raw !== null) {
    damaged = true;
    const data = JSON.parse(raw);
    if (!validState(data)) throw Error();
    S = data;
    damaged = false;
  }
} catch {
  alertUser('خواندن اطلاعات محلی ممکن نشد. برای نگه داشتن تغییرات، از «دفتر من» پشتیبان بگیر.');
}
function save() {
  if (damaged) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
    $('#alert').hidden = true;
  } catch {
    alertUser('ذخیره در مرورگر انجام نشد. از «دفتر من» پشتیبان بگیر.');
  }
}
function toast(msg) {
  clearTimeout(toastTimer);
  const el = $('#toast');
  (dialog.open ? dialog : document.body).append(el);
  el.textContent = msg;
  toastTimer = setTimeout(() => (el.textContent = ''), 2900);
}
function pref() {
  document.documentElement.dataset.theme = S.theme;
  document.documentElement.style.setProperty('--reading', S.size + 'px');
  document.body.classList.toggle('focus', S.focus && !!id);
}
const icon = (name) =>
  `<svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${{ book: '<path d="M12 6Q7 3 2 4v15q5-1 10 2 5-3 10-2V4q-5-1-10 2v15"/>', search: '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>', theme: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18Z" fill="currentColor"/>', menu: '<path d="M3 6h18M3 12h18M3 18h18"/>', back: '<path d="M4 12h16m-7-7 7 7-7 7"/>', star: '<path d="m12 2 3 6.4 7 1-5 5 1 7-6-3.5L6 21.4l1-7-5-5 7-1Z"/>', close: '<path d="m5 5 14 14M19 5 5 19"/>', left: '<path d="M20 12H4m7-7-7 7 7 7"/>' }[name]}</svg>`;
const A = (route, label, cls = '') =>
  `<a href="#${route}" class="${cls}"${route === current ? ' aria-current="page"' : ''}>${label}</a>`;
const B = (act, label, value = '', cls = '', attr = '') =>
  `<button type="button" class="${cls}" data-action="${act}" data-value="${esc(value)}" ${attr}>${label}</button>`;
const I = (act, ic, title, cls = '') =>
  B(act, icon(ic), '', cls + ' icon', `aria-label="${title}" title="${title}"`);
const out = (url, label) =>
  `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label} <small aria-hidden="true">↗</small></a>`;
const box = (title, body, open = false) =>
  `<details ${open ? 'open' : ''}><summary>${title}</summary>${body}</details>`;
const path = (v = 'learn', m = n, p = j, c = id) => `${c}/${v}/${m}/${p}`;
function linkKey(key, v) {
  const [c, m, p] = key.split('-');
  return path(v || (p ? 'read' : 'learn'), m, p || 1, c);
}
const start = (c) => path('learn', 1, 1, c);
const count = (c) => L[c].topics.filter((_, i) => S.done[c + '-' + (i + 1)]).length;
const meter = (num, total) =>
  `<progress value="${num}" max="${total}" aria-label="پیشرفت ${fa(num)} از ${fa(total)}"></progress>`;
function header() {
  $('header').innerHTML =
    `<div class="top">${A('home', icon('book') + '<strong>توسعه‌دهندهٔ نرم‌افزار مدرن</strong><bdi>CS146S</bdi>', 'brand')}<nav aria-label="اصلی">${A('home', 'دوره')}${A('workshop', 'کارگاه')}${A('saved', 'دفتر من')}${A('review', 'مرور من')}${I('search', 'search', 'جست‌وجو')}${I('theme', 'theme', 'تغییر روشنایی')}${I('menu', 'menu', 'فهرست', 'compact')}</nav></div>`;
}
function modal(title, body, wide = false) {
  if (!dialog.open) {
    dialog.showModal();
  }
  dialog.classList.toggle('wide', wide);
  $('#modal').innerHTML =
    `<div class="modalhead"><h2 id="modalTitle">${title}</h2>${I('close', 'close', 'بستن')}</div><div class="modalbody">${body}</div>`;
  dialog.scrollTop = 0;
  ($('#modal input:not([type=checkbox])') || $('#modal textarea') || $('#modal button'))?.focus({
    preventScroll: true,
  });
}
function close() {
  if (dialog.open) dialog.close();
}
function tick(key, text) {
  return `<label class="tick"><input type="checkbox" data-check="${key}" ${S.check[key] ? 'checked' : ''}><span>${text}</span></label>`;
}
function date(str) {
  const [m, a] = str.split(/[-/]/);
  return fa(Number(a)) + ' ' + { 9: 'سپتامبر', 10: 'اکتبر', 11: 'نوامبر', 12: 'دسامبر' }[+m];
}
function when(s) {
  return (s.date.startsWith('Tue') ? 'سه‌شنبه' : 'پنجشنبه') + ' ' + date(s.date.slice(4));
}
function provenance(s) {
  return s.lines ? 'اسلاید و رونوشت' : s.count ? 'بر پایهٔ اسلاید' : 'مطالعهٔ تکمیلی';
}
const deadlines = (i) =>
  join(
    g.deadlines.filter((x) => !i || x[0] === i),
    ([a, b, c, r]) => A('tasks/' + taskNo(r), `<small>${date(b)}</small> ${c}`, 'deadline'),
  );
function rows(x) {
  return join(x.sessions, (s) =>
    s.id === '07a'
      ? `<div class="item muted">${when(s)} · تعطیل رسمی دانشگاه</div>`
      : A(
          start(s.id),
          `<span class="number">${ord(s.id)}</span><span>${esc(L[s.id].title)}<small>${when(s)} · ${provenance(s)}${count(s.id) ? ' · ' + fa(count(s.id)) + ' مبحث خوانده شد' : ''}</small></span>${icon('left')}`,
          'item',
        ),
  );
}
function home() {
  const sum = Object.keys(S.done).length,
    last = S.last && meta(S.last.split('/')[0]);
  return `<div class="hero"><div><div class="kicker">${en('STANFORD  /  CS146S')} &nbsp; پاییز ۲۰۲۶</div><h1>توسعه‌دهندهٔ<br>نرم‌افزار مدرن</h1><p>از ساخت اولین عامل کدنویسی تا تحویل نرم‌افزار در یک تیم. در ۱۰ هفته و ۱۹ جلسه، به دو زبان بخوان و تمرین کن.</p>
 <div class="actions">${A(last ? S.last : start(ids[0]), (last ? 'ادامهٔ جلسهٔ ' + ord(last.id) : 'شروع یادگیری') + ' ' + icon('left'), 'primary')}${A('guide', 'دربارهٔ دوره', 'outline')}</div>
 ${sum ? `<div class="progress">${meter(sum, topics.length)} ${fa(sum)} از ${fa(topics.length)} مبحث</div>` : ''}</div>${$('#art').innerHTML}</div>
 <div class="row heading"><h2>مسیر یادگیری</h2><div class="actions">${A('calendar', 'تقویم و تکلیف‌ها')}${A('glossary', 'واژه‌نامه')}</div></div>
 <div class="grid">${join(weeks, (x) => `<section class="week"><div class="kicker">هفتهٔ ${fa(x.week)}</div><h3>${A('week/' + x.week, x.fa)}</h3>${rows(x)}<div class="row minis">${A('week/' + x.week, 'منابع و برنامه')}${A('lab/' + x.week, 'آزمایش هفته ←')}</div></section>`)}</div>
 <div class="foot">${A('guide', 'راهنما و پرسش‌های رایج')}<a href="${esc(location.href.split('#')[0])}" download="CS146S-FA.html">دریافت نسخهٔ آفلاین</a><span>دفتر مستقل · ویرایش ۴</span>${out(g.site, 'وبگاه رسمی دوره')}${out('https://github.com/BestEmptyStack/stanford-cs146s-fa', 'کد در گیت‌هاب')}</div>`;
}
function about() {
  return `<h1>دربارهٔ دوره</h1><p>${g.intro}</p><p>${g.prereq}</p>
 <div class="paper"><h2>این دفتر چگونه ساخته شده؟</h2><p>مطالب فارسی و انگلیسی تألیفی و هم‌ترازند. این اثر مستقل است و وابستگی رسمی به دانشگاه ندارد. مبنا، برنامهٔ پاییز ۲۰۲۶، ۱۵ ارائه و ۳ رونوشت منتشرشده است. برای چهار جلسهٔ مهمان بدون متن یا ارائه، موضوع هفته را با منابع تکمیلی پی گرفته‌ایم. مثال، آزمایش، گفت‌وگوی مصاحبه و پاسخ نمونه ساختهٔ دفترند.</p>
 <p>در «متن دوزبانه» بازگویی آموزشی را می‌خوانی. برای دیدن متن اصلی در سه جلسهٔ دارای رونوشت، «رونوشت رسمی» را بزن. این کار فایل را از سایت درس می‌خواند و به اینترنت نیاز دارد. ارجاع به سطر و زمان خود فایل است. در دو جلسهٔ هفتهٔ دوم، زمان فقط برای ابتدای متن موجود است. تطبیق با صدا انجام نشده است.</p>
 <p>در حالت مطالعه کلیدهای ${en('Alt + ←')} و ${en('Alt + →')} را برای مبحث بعد و قبل و کلید / را برای جست‌وجو بزن. دکمهٔ بازگشت مرورگر محل مطالعه را برمی‌گرداند. با «دفتر من» می‌توانی داده‌های شخصی را بین نسخهٔ محلی و برخط منتقل کنی.</p></div>
 <h2>سنجش درس</h2>${join(g.grades, ([label, v]) => `<div class="grade"><span>${label}</span>${meter(v, 100)}<b>${fa(v)}٪</b></div>`)}
 <p>${g.class}</p>${box(
   'گروه آموزشی و ساعت رفع اشکال',
   join(g.team, ([name, h, url]) => `<p>${out('https://www.linkedin.com/in/' + url, en(name))} · ${h}</p>`),
 )}
 ${box('همکاران متن‌باز', `<div class="actions">${join(g.partners, (domain) => out('https://' + domain, en(domain.replace('www.', ''))))}</div>`)}
 <h2>پرسش‌های رایج</h2>${join(g.faq, ([q, a]) => box(q, `<p>${a}</p>`))}
 <div class="actions end">${out(g.site, 'صفحهٔ رسمی')}${out(g.calendar, 'تقویم')}${out(g.repo, 'مخزن تکلیف‌ها')}${A('home', 'مسیر یادگیری', 'primary')}</div>`;
}
function readingList(x) {
  return x.readings.length
    ? join(
        x.readings,
        ([title, url], i) =>
          `<div class="unit">${out(url, en(title))}<p>${x.prompts[i]}${x.week === 9 && i === 0 ? ' مسیر این مثال در مخزن عوض شده است. پیوند به محل تازه می‌رود.' : ''}</p>${tick('r' + x.week + '-' + i, 'این منبع را بررسی کردم')}</div>`,
      )
    : '<p>برای این هفته مطالعهٔ جداگانه‌ای در برنامه فهرست نشده است. منابع امنیت را در خود جلسه ببین.</p>';
}
function weekly(x) {
  return `<div class="kicker">هفتهٔ ${fa(x.week)}</div><h1>${x.fa}</h1>${en(x.title)}<p>${x.target}</p>${rows(x)}
 <div class="actions end">${A('lab/' + x.week, 'آزمایش این هفته', 'primary')}${deadlines(x.week)}</div>
 <h2>مطالعهٔ همراه</h2><p class="muted">پیوندها از برنامهٔ رسمی‌اند. پرسش‌ها را هنگام خواندن دنبال کن. بعضی منابع بیرونی به ورود نیاز دارند.</p>${readingList(x)}
 <div class="row end">${x.week > 1 ? A('week/' + (x.week - 1), 'هفتهٔ قبل') : A('home', 'فهرست')}${x.week < 10 ? A('week/' + (x.week + 1), 'هفتهٔ بعد ←') : A('tasks/8', 'پروژهٔ پایانی')}</div>`;
}
function calendar() {
  return `<h1>تقویم پاییز ۲۰۲۶</h1><p>تاریخ‌ها مربوط به برنامهٔ استنفوردند. برای خودآموزی می‌توانی همین ترتیب را با تقویم خودت پیش ببری. برای نام هفته‌های آخر و سمت مهمان‌ها، برنامهٔ درسی و برای موعدها، تقویم کلاس مبناست. معرفی شغلی Lee Robinson و Silas Alberti در دو منبع متفاوت است. اسلاید دوم هفتهٔ سوم، جمعه را برای تکلیف ۳ ذکر می‌کند و تقویم کلاس یکشنبه ۱۱ اکتبر را.</p>
 ${join(
   weeks,
   (
     x,
   ) => `<section class="unit"><h3>${A('week/' + x.week, 'هفتهٔ ' + fa(x.week) + ' · ' + x.fa)}</h3>${rows(x)}
 ${x.week === 2 ? '<small>بعد از کلاس ۱ اکتبر، آشنایی با Factory</small>' : x.week === 3 ? '<small>پس از کلاس ۶ اکتبر، نمایش cmux</small>' : ''}
 <div class="actions end">${deadlines(x.week)}</div></section>`,
 )}
 <h3>هفتهٔ امتحانات</h3>${deadlines(11)}<div class="actions end">${out(g.calendar, 'تقویم اصلی')}${out(g.site, 'برنامهٔ رسمی')}</div>`;
}
function draft(key, placeholder = 'استدلالت را بنویس…', lang = 'fa') {
  return `<textarea aria-label="${placeholder}" placeholder="${placeholder}" data-draft="${key}" maxlength="20000" lang="${lang}" dir="${lang === 'en' ? 'ltr' : 'auto'}">${esc(S.draft[key])}</textarea>`;
}
function workshop() {
  return `<h1>کارگاه</h1><p>دو مسیر را کنار هم پیش ببر. برای تجربهٔ سریع فرض‌های آزمایش را تغییر بده. برای یک تغییر واقعی، شواهد هر تکلیف را ثبت کن.</p>
 <div class="actions">${A('calendar', 'تقویم تحویل‌ها', 'outline')}${out(g.repo, 'مخزن اصلی تکلیف‌ها')}</div><h2>تکلیف‌ها و پروژه</h2>${join(g.tasks, ([title, c, , , steps], i) => A('tasks/' + (i + 1), `<span class="number">${i < 6 ? fa(i + 1) : '◇'}</span><span>${title}<small>${fa(steps.filter((_, b) => S.check[`a${i + 1}-${b}`]).length)} از ${fa(steps.length)} گام</small></span>${icon('left')}`, 'item'))}
 <h2>آزمایش‌های هفته</h2>${join(labs, ([title], i) => A('lab/' + (i + 1), `<span class="number">${fa(i + 1)}</span><span>${title}</span>${icon('left')}`, 'item'))}<h2>تمرین‌های اختصاصی جلسه‌ها</h2>${join(ids, (c) => A(path('work', 1, 1, c), 'جلسهٔ ' + ord(c) + ' · ' + esc(L[c].title), 'listlink'))}`;
}
function task(a) {
  const [title, c, why, grade, steps] = g.tasks[a - 1],
    dues = g.deadlines.filter((row) => taskNo(row[3]) === a);
  return `<div class="kicker">${a < 7 ? 'تکلیف ' + fa(a) + ' · موعد ' + date(dues[0][1]) : 'مسیر پروژه'}</div><h1>${title}</h1><p>${why}</p>
 <div class="actions">${A(start(c), 'درس مرتبط · جلسهٔ ' + ord(c), 'outline')}${a <= 6 ? out(g.repo + '/blob/' + g.revision + '/week' + a + '/assignment.md', 'صورت‌مسئلهٔ اصلی') : out(g.calendar, 'تقویم رسمی')}</div>
 ${a === 6 ? '<p class="muted">در تقویم، عنوان تکلیف ۶ باز مانده بود. این راهنما بر اساس مسئلهٔ منتشرشده در پوشهٔ week6 نوشته شده است.</p>' : ''}
 <h2>معیار ارزیابی</h2><p>${grade}</p><div class="paper">${join(steps, (s, i) => tick('a' + a + '-' + i, s))}</div>
 ${a === 6 ? `<h3>برآورد بخش هزینه</h3><label>هزینهٔ اجرای دارای فراخوانی مدل به سنت<input type="range" min="0" max="200" value="105" id="cost"></label><output id="points">${cost(105)}</output><p class="muted">این برآورد فقط مؤلفهٔ هزینه را با قاعدهٔ خطی منتشرشده حساب می‌کند. امتیاز صحت جداست.</p>` : ''}
 <h3>یادداشت تحویل</h3>${draft('task' + a, 'فقط طرح، شاهد و نکته‌های بدون دادهٔ حساس را اینجا نگه دار.')}
 <p class="muted">این کاربرگ در مرورگر ذخیره می‌شود. هیچ داده‌ای برای ارزیابی فرستاده نمی‌شود. ${a < 7 ? 'برای محیط، فایل‌های پایه و نحوهٔ ارسال دانشجویی، ' + out(g.repo, 'راهنمای اصلی') + ' را ببین.' : ''}</p>
 <div class="row end">${A('workshop', 'فهرست کارگاه')}${a < 8 ? A('tasks/' + (a + 1), 'کار بعدی ←') : A('review', 'مرور من')}</div>`;
}
function cost(c) {
  return `${fa(c)} سنت · حدود ${num(Math.min(35, Math.max(0, ((150 - c) * 35) / 75)))} از ۳۵`;
}
function labReport(i, x, b) {
  const used = b ? x / 2 : x,
    tp = b ? 5 : 6,
    fp = b ? Math.max(0, x - 2) : x,
    r = Math.min(x + (b ? 30 : 0), 100),
    mins = (b ? 24 - x : 24) * 3,
    errors = b ? Math.floor(x * 0.75) : 0;
  return [
    `بودجهٔ لازم ${b ? '۵' : '۳'} فراخوانی است. ${x >= (b ? 5 : 3) ? 'شاهد نهایی در دسترس است.' : 'عامل پیش از تأیید نهایی متوقف می‌شود.'}`,
    `حجم کل ${num(5 + used)} هزار توکن است. ${used <= 11 ? num(11 - used) + ' هزار توکن جا می‌ماند.' : num(used - 11) + ' هزار توکن اضافه است.'}`,
    `دقت تشخیص مثبت ${num((100 * tp) / (tp + fp))}٪ و بازخوانی ${num((100 * tp) / 8)}٪ است. ${fa(fp)} بار بی‌جا فعال شده است.`,
    `جمع ده اجرا ${fa(4000 + x * (b ? 2 : 10))} توکن می‌شود. سهم راهنمای بسته ${fa(x * (b ? 2 : 10))} توکن است.`,
    `میانگین ${num((630 + r) / 8)} و امتیاز آزمون ${fa(r)} است. ${r >= 70 ? 'هر هشت محور از حد لازم گذشته‌اند.' : 'شرط انتشار برقرار نیست.'}`,
    `زمان لازم ${fa(mins)} دقیقه است. ${mins > 45 ? fa(mins - 45) + ' دقیقه کم داری.' : 'زمان کافی است.'}`,
    `${fa(x - 2)} فایل اضافه در دسترس است. ${b ? 'بدون تأیید، درخواست نوشتن رد می‌شود.' : 'مسیر تغییر ناخواسته باز مانده است.'}`,
    `${fa(Math.ceil(12 / x))} موج، ${fa(Math.ceil(12 / x) * 6)} دقیقه اجرا و ${b ? '۲۴' : 'صفر'} دقیقه بازبینی. جمع ${fa(Math.ceil(12 / x) * 6 + (b ? 24 : 0))} دقیقه.`,
    `${fa(80 - errors)} خروجی تحویل می‌شود. ${fa(x - errors)} مورد ناسازگار عبور می‌کند و ${fa(80 - x)} مورد واقعاً درست است.`,
    `هزینهٔ کل ${fa(b ? 200 + 12 * (100 - x) : 1200)} سنت است. ${x > 100 / 6 ? 'مسیر دو مرحله‌ای اینجا ارزان‌تر است.' : 'اجرای مستقیم با مدل سنگین اینجا گران‌تر نیست.'}`,
  ][i - 1];
}
function lab(i) {
  const [title, scenario, label, min, max, v, assume, on, tip] = labs[i - 1],
    [x, b] = S.lab[i] || [v, on];
  return `<div class="kicker">آزمایش آموزشی · هفتهٔ ${fa(i)}</div><h1>${title}</h1><p>${scenario}</p>
 <section class="paper"><label class="row" for="slider">${label}<b id="value">${fa(x)}</b></label><input id="slider" type="range" dir="ltr" min="${min}" max="${max}" value="${x}">
 <label class="tick"><input id="assume" type="checkbox" ${b ? 'checked' : ''}>${assume}</label><output id="report" aria-live="polite">${labReport(i, x, b)}</output>${B('resetLab', 'فرض اولیه', i, 'outline')}</section>
 <p>${tip}</p><small>عددها و رابطه‌ها برای تمرین‌اند. این مدل ساده اجرای واقعی یا پیش‌بینی عملکرد محصول نیست.</small>
 <div class="actions end">${A('week/' + i, 'برنامهٔ هفته')}${A('workshop', 'آزمایش‌های دیگر')}</div>`;
}
const lessonTools = () =>
  `<div class="tools">${join(
    [
      ['map', 'نقشهٔ مفاهیم'],
      ['work', 'کار عملی'],
      ['quiz', 'آزمون'],
      ['speak', 'انگلیسی مصاحبه'],
      ['sources', 'منابع'],
    ],
    ([v, name]) => A(path(v), name, view === v ? 'active' : ''),
  )}</div>`;
function side() {
  const order = ids.indexOf(id);
  return `<label><span class="sr">انتخاب جلسه</span><select data-lesson>${join(
    weeks,
    (x) =>
      `<optgroup label="هفتهٔ ${fa(x.week)} · ${x.fa}">${join(
        x.sessions.filter((s) => L[s.id]),
        (s) =>
          `<option value="${s.id}" ${id === s.id ? 'selected' : ''}>جلسهٔ ${ord(s.id)} · ${esc(L[s.id].title)}</option>`,
      )}</optgroup>`,
  )}</select></label>
 <div class="row minis">${A('week/' + w.week, 'هفتهٔ ' + fa(w.week))}<span>${fa(count(id))} از ${fa(d.topics.length)} خوانده شده</span></div>
 ${meter(count(id), d.topics.length)}<nav aria-label="مبحث‌ها">${join(d.topics, (a, b) => A(path(['learn', 'read', 'try'].includes(view) ? view : 'learn', b + 1, 1), `<small>${S.done[id + '-' + (b + 1)] ? '✓' : fa(b + 1)}</small>${esc(a.title)}`, b + 1 === n ? 'active' : ''))}</nav>
 <div class="row minis">${order ? A(start(ids[order - 1]), 'جلسهٔ قبل') : A('home', 'فهرست')}${ids[order + 1] ? A(start(ids[order + 1]), 'جلسهٔ بعد ←') : A('review', 'مرور ←')}</div>${lessonTools()}<div class="minis">${A('lab/' + w.week, 'آزمایش · ' + labs[w.week - 1][0])}</div>`;
}
function tabs() {
  return `<div class="tabs"><div>${B('contents', icon('book'), '', 'toc icon', 'aria-label="فهرست مبحث‌ها"')}${join(
    [
      ['learn', 'درس‌نامه'],
      ['read', 'متن دوزبانه'],
      ['try', 'تمرین'],
    ],
    ([v, title]) => A(path(v), title, view === v ? 'active' : ''),
  )}${B('tools', 'ابزارها ⌄', '', 'push')}${S.focus ? B('focus', 'خروج', '', 'exit') : ''}</div></div>`;
}
function star(key) {
  return B(
    'star',
    S.stars[key] ? '★ نشان‌شده' : '☆ برای مرور',
    key,
    'outline small',
    `aria-pressed="${!!S.stars[key]}"`,
  );
}
function note(key) {
  return B('note', S.notes[key] ? 'ویرایش یادداشت' : 'یادداشت', key, 'small');
}
const tag = () =>
  `<div class="row"><span class="kicker">جلسهٔ ${ord(id)} · مبحث ${fa(n)} از ${fa(d.topics.length)}</span>${star(k)}</div>`;
function slides(no) {
  let url = session.links.Slides;
  if (session.slides) url = url.split('/edit')[0] + '/edit#slide=id.' + session.slides[no - 1];
  else if (id === '08b') url += '/#' + no;
  return out(url, 'اسلاید ' + fa(no));
}
function transcriptLink(m) {
  let o = d.topics[m - 1];
  return session.lines
    ? B('original', 'رونوشت رسمی' + (o.time ? ' · ' + en(o.time) : ' · سطر ' + fa(o.line)), m, 'small')
    : '';
}
function refs(m) {
  const p = d.topics[m - 1].pages;
  return `${transcriptLink(m)}${p.length ? B('slides', 'اسلاید ' + fa(p[0]) + (p.length > 1 ? ' و ' + fa(p.length - 1) + ' ارجاع دیگر' : ''), m, 'small') : A(path('sources', m, 1), 'مبنای مطالعه')}`;
}
const disclaimer = () =>
  !session.count
    ? `<p class="notice">برای این مهمان، برنامهٔ عمومی اسلاید یا رونوشت ندارد. این مطالعهٔ تکمیلی بر اساس موضوع هفته و منابع پیوست نوشته شده و روایت سخنرانی مهمان نیست.</p>`
    : '';
function learn() {
  const a = t.term;
  return `${tag()}${n === 1 ? `<h1>${esc(d.title)}</h1><div class="muted">${when(session)} · ${provenance(session)}${session.title.startsWith('Guest') ? ' · ' + en(session.title.slice(7).split(' (')[0]) : ''}</div>${disclaimer()}<p>${esc(d.intro)}</p>${box('ارزیابی و حدود شواهد', `<p>${esc(d.assessment)}</p>${A(path('sources'), 'مشاهدهٔ منابع')}`)}<h2>${esc(t.title)}</h2>` : `<h1>${esc(t.title)}</h1>`}
 <p class="text">${esc(t.body)}</p>
 <div class="strip">${A(path('read'), 'متن دوزبانه')}${refs(n)}${A(path('map'), 'نقشهٔ مفاهیم')}</div>
 <section class="paper"><b class="kicker">مثال</b><p>${esc(t.example)}</p>${t.code ? `<pre dir="ltr"><code>${esc(t.code)}</code></pre>` : ''}<ol class="flow">${join(t.flow, (s) => `<li>${esc(s)}</li>`)}</ol>
 <h3>${esc(t.question)}</h3><div class="actions">${A(path('try'), 'پاسخ می‌دهم ←', 'primary')}${A('lab/' + w.week, 'آزمایش هفته')}</div></section>
 ${box(esc(a[0]) + ' · ' + en(a[1]), `<p>${esc(a[2])}</p>${A('glossary', 'همهٔ واژه‌ها')}`)}
 <div class="row end"><label class="tick"><input id="done" type="checkbox" ${S.done[k] ? 'checked' : ''}>این مبحث را خواندم</label>${note(k)}${B('link', 'پیوند', k, 'small')}</div>${neighbors()}`;
}
function neighbors() {
  const a = ids.indexOf(id),
    v = ['read', 'try'].includes(view) ? view : 'learn';
  return `<div class="row end">${n > 1 ? A(path(v, n - 1, 1), '→ مبحث قبلی') : A('week/' + w.week, 'برنامهٔ هفته')}${n < d.topics.length ? A(path(v, n + 1, 1), 'مبحث بعدی ←', 'primary') : A(path('quiz'), 'آزمون جلسه ←', 'primary')}</div>
 ${n === d.topics.length ? `<div class="row end">${A(path('work'), 'کار عملی')}${A(path('speak'), 'انگلیسی مصاحبه')}${ids[a + 1] ? A(start(ids[a + 1]), 'جلسهٔ بعد ←') : A('tasks/8', 'پروژهٔ پایانی')}</div>` : ''}`;
}
function paint(key, lang) {
  const str = records[key][lang],
    ranges = S.high[key + ':' + lang] || [];
  let at = 0,
    h = '';
  for (const [a, b] of ranges) {
    h += esc(str.slice(at, a)) + '<mark>' + esc(str.slice(a, b)) + '</mark>';
    at = b;
  }
  return h + esc(str.slice(at));
}
let revealed = new Set();
function pair(m, p) {
  const key = `${id}-${m}-${p}`;
  const show = S.mode !== 'hide' || revealed.has(key);
  return `<article data-pair="${key}" id="p${m}-${p}" class="pair"><div class="row pairhead">
 <span class="kicker">بند ${fa(m)}٫${fa(p)}</span><div class="actions">${A(path('learn', m, p), 'درس‌نامه')}${A(path('try', m, p), 'تمرین')}${B('pairtools', 'بیشتر •••', key, 'small')}</div></div>
 <div class="bilingual">${S.mode === 'fa' ? '' : `<p dir="ltr" lang="en" data-text="${key}:0">${paint(key, 0)}</p>`}
 ${S.mode === 'hide' ? B('reveal', show ? 'بستن ترجمه' : 'دیدن ترجمه', key, 'outline small', `aria-expanded="${show}"`) : ''}
 ${S.mode === 'en' || !show ? '' : `<p dir="rtl" data-text="${key}:1">${paint(key, 1)}</p>`}</div>
 <div class="pairfoot">${star(key)}${note(key)}${B('highlight', 'برجسته‌سازی', key, 'small')}${B('link', 'پیوند', key, 'small')}</div>${S.notes[key] ? `<p class="notice">${esc(S.notes[key])}</p>` : ''}</article>`;
}
function reader() {
  return `<div class="readerhead"><span class="kicker">متن تألیفی · جلسهٔ ${ord(id)}</span><h1>${esc(d.title)}</h1>
 <p class="muted">بندهای فارسی و انگلیسی دو روایت هم‌تراز از درس‌اند. ${session.lines ? 'متن اصلی کلاس را از «رونوشت رسمی» در هر مبحث باز کن.' : 'برای این جلسه رونوشت رسمی در برنامه نیست.'} برای برجسته کردن بخشی از یک بند، آن را انتخاب کن.</p>${disclaimer()}</div>
 <div class="readbar">${join(Object.entries(modes), ([x, label]) => B('mode', label, x, x === S.mode ? 'current' : '', `aria-pressed="${x === S.mode}"`))}</div>
 <div class="passages ${S.mode}">${join(d.topics, (a, i) => `<section><div class="part" id="part${i + 1}"><h2>${fa(i + 1)}. ${esc(a.title)}</h2><div class="actions">${refs(i + 1)}</div></div>${join(a.pairs, (_, b) => pair(i + 1, b + 1))}</section>`)}</div>
 <div class="row end">${A(path('learn', d.topics.length, 1), 'آخرین مبحث')}${A(path('quiz'), 'آزمون جلسه ←', 'primary')}</div>`;
}
function answer(key, text, eng = false) {
  return `${draft(key, eng ? 'Try your answer in English…' : 'پاسخ خودت را بنویس…', eng ? 'en' : 'fa')}<div class="actions">${B('answer', 'سنجش با نمونه', key, 'primary')}${B('oral', 'پاسخم را شفاهی گفتم', key, 'outline')}</div>
 <section id="model" hidden class="paper"><h3>پاسخ نمونهٔ تألیفی</h3>${text}</section>`;
}
function practice() {
  return `${tag()}<h1>${esc(t.title)}</h1><h2>مصاحبهٔ فنی ارشد</h2><p class="text">${esc(t.question)}</p><p><strong>پرسش پیگیری</strong> · ${esc(t.follow)}</p>${answer(k, `<p>${esc(t.answer)}</p><strong>معیار خودارزیابی</strong><p>${esc(t.criterion)}</p>${star(k)}`)}
 <div class="strip">${A(path('learn'), 'مرور مفهوم')}${A(path('read'), 'بند دوزبانه')}${A(path('speak'), 'تمرین به انگلیسی')}${A(path('work'), 'کار عملی')}</div>${neighbors()}`;
}
function work() {
  const a = d.work;
  return `<span class="kicker">کار عملی · جلسهٔ ${ord(id)}</span><h1>${esc(d.title)}</h1><p>${esc(a.task)}</p><div class="paper">${join(a.steps, (s, i) => tick(id + '-c' + i, esc(s)))}</div><h3>آزمون پذیرش</h3><p>${esc(a.check)}</p>
 ${answer(id + '-work', `<p>${esc(a.solution)}</p>`)}<div class="strip">${A('lab/' + w.week, 'آزمایش هفته')}${A('workshop', 'کارگاه و تکلیف‌ها')}${A(path('quiz'), 'آزمون جلسه')}</div>`;
}
function speak() {
  const a = d.speaking;
  return `<span class="kicker">جلسهٔ ${ord(id)}</span><h1>انگلیسی فنی برای مصاحبه</h1><p lang="en" dir="ltr">${esc(a.ask)}</p><p>${esc(a.tip)}</p>
 ${answer(id + '-speak', `<p dir="ltr" lang="en">${esc(a.model)}</p>`, true)}
 <h2>تمرین بیان استدلال</h2><p>نمونه‌های تألیفی زیر را با صدای بلند بگو. یک فرض یا عدد را عوض کن و نتیجه را دوباره توضیح بده.</p>${join(d.topics, (a, i) => `<section class="unit"><h3>${esc(a.title)}</h3><p dir="ltr" lang="en">${esc(a.pairs.at(-1)[0])}</p><p>${esc(a.pairs.at(-1)[1])}</p>${A(path('read', i + 1, a.pairs.length), 'بازگشت به بافت ←')}</section>`)}`;
}
function quiz() {
  let answered = 0,
    correct = 0;
  const qs = join(d.quiz, (q, i) => {
    const key = id + '-q' + i,
      r = S.quiz[key],
      done = r !== undefined;
    if (done) {
      answered++;
      if (r === q.correct) correct++;
    }
    return `<section id="q${i}" class="unit"><h3>${fa(i + 1)}. ${esc(q.q)}</h3>${join(q.options, (s, b) => B('choice', esc(s), key + '-' + b, 'choice ' + (b === r ? (q.correct === b ? 'good' : 'wrong') : ''), `aria-pressed="${b === r}"`))}
 ${
   done
     ? `<div role="status" class="notice"><b>${r === q.correct ? 'درست است' : 'دوباره بررسی کن'}</b><p>${esc(q.feedback[r])}</p>${A(path('learn', q.topic, 1), 'درس مرتبط')}${
         r === q.correct
           ? box(
               'بررسی سایر گزینه‌ها',
               join(q.feedback, (v, b) => (b === r ? '' : `<p>${fa(b + 1)} · ${esc(v)}</p>`)),
             )
           : ''
       }</div>`
     : ''
 }</section>`;
  });
  return `<span class="kicker">جلسهٔ ${ord(id)}</span><h1>آزمون و تحلیل خطا</h1><div class="row"><span>${fa(answered)} از ${fa(d.quiz.length)} پاسخ · ${fa(correct)} درست</span>${B('retry', 'از نو', '', 'outline')}</div>${qs}${A('review', 'مرور موارد دشوار ←', 'primary')}`;
}
function mapView() {
  return `<div class="kicker">جلسهٔ ${ord(id)}</div><h1>نقشهٔ مفاهیم</h1><p>${esc(d.intro)}</p><ol class="map">${join(d.topics, (a, b) => `<li>${box(`${fa(b + 1)} · ${esc(a.title)}`, `<p>${esc(a.term[2])}</p><ol class="flow">${join(a.flow, (s) => `<li>${esc(s)}</li>`)}</ol><div class="actions">${A(path('learn', b + 1, 1), 'درس‌نامه')}${A(path('read', b + 1, 1), 'متن دوزبانه')}${A(path('try', b + 1, 1), 'تمرین')}</div>`, b + 1 === n)}</li>`)}</ol>
 <h2>در همین هفته</h2>${rows(w)}${A('week/' + w.week, 'برنامهٔ هفته ←')}`;
}
function pageLinks(a) {
  return `<div class="actions">${join(a, (p) => slides(p))}</div>${!session.slides && id !== '08b' ? '<small>پیوند، فایل کامل را در درایو باز می‌کند. در نمایشگر به شمارهٔ صفحهٔ نوشته‌شده برو.</small>' : ''}`;
}
function sources() {
  return `<div class="kicker">جلسهٔ ${ord(id)} · ${when(session)}</div><h1>منابع و ارجاع‌ها</h1><p lang="en" dir="ltr">${esc(session.title)}</p>${disclaimer()}<p>${esc(d.assessment)}</p>
 <div class="actions">${out(g.site, 'برنامهٔ رسمی')}${join(Object.entries(session.links), ([name, url]) => out(url, { Slides: 'ارائهٔ اصلی', Transcript: 'فایل رونوشت', Skills: 'مهارت‌ها', Prompts: 'دستورها', 'Completed code': 'کد کامل کلاس' }[name] || 'صفحهٔ مهمان'))}</div>
 ${
   session.count
     ? `<h2>${fa(session.count)} اسلاید · راهنمای مراجعه</h2>${join(d.topics, (a, b) => box(esc(a.title), `${pageLinks(a.pages)}<div class="actions end">${A(path('learn', b + 1, 1), 'مبحث مرتبط')}${transcriptLink(b + 1)}</div>`, b + 1 === n))}
 ${box('همهٔ اسلایدها', pageLinks(Array.from({ length: session.count }, (_, i) => i + 1)))}`
     : ''
 }
 ${d.sources.length ? `<h2>مبنای مطالعه و محدودیت‌ها</h2>${join(d.sources, ([title, url, comment]) => `<div class="unit">${out(url, `<bdi>${esc(title)}</bdi>`)}<p>${esc(comment)}</p></div>`)}` : ''}
 <h2>مطالعهٔ هفتهٔ ${fa(w.week)}</h2>${readingList(w)}`;
}
const officialCache = {};
async function original(m) {
  const code = id,
    url = session.links.Transcript,
    lesson = d,
    ln = d.topics[m - 1].line;
  const intro = `${out(url, 'فایل اصلی')} · خواندن از سایت درس، بدون تأیید صوتی`;
  modal('رونوشت رسمی انگلیسی', `${intro}<p id="fetching">در حال دریافت متن از منبع…</p>`, true);
  const pending = $('#fetching');
  try {
    if (!officialCache[code]) {
      const r = await fetch(url, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) throw Error();
      const txt = (await r.text()).replace(/\r/g, '').replace(/\n$/, '').split('\n');
      if (txt.length !== meta(code).lines || !txt[0].includes('Mihail Eric')) throw Error();
      officialCache[code] = txt;
    }
    if (!pending.isConnected || !dialog.open) return;
    const lines = officialCache[code];
    modal(
      'رونوشت رسمی · جلسهٔ ' + ord(code),
      `<small>${intro}</small><p>پیوستگی و زمان‌ها مطابق فایل رسمی است. پیوندها به بازگویی آموزشی می‌روند.</p><input type="search" id="findline" aria-label="جست‌وجو در رونوشت" placeholder="جست‌وجو در رونوشت انگلیسی">
  <div id="transcript">${join(lines, (s, i) => (s.trim() ? `<div class="line ${ln === i + 1 ? 'hit' : ''}" id="line${i + 1}">${join(lesson.topics, (a, b) => (a.line === i + 1 ? A(path('read', b + 1, 1, code), esc(a.title) + ' ←', 'listlink') : ''))}<small>${fa(i + 1)}</small><p lang="en" dir="ltr">${esc(s)}</p></div>` : ''))}</div>`,
      true,
    );
    const target = $('#line' + ln);
    if (target) dialog.scrollTop = target.offsetTop - 88;
  } catch {
    if (pending.isConnected)
      pending.textContent =
        'منبع برخط در دسترس نبود یا نسخهٔ فایل تغییر کرده است. پیوند مستقیم بالا را بررسی کن. درس‌نامه و متن دوزبانه آفلاین در دسترس‌اند.';
  }
}
function glossary() {
  return `<h1>واژه‌نامهٔ دوزبانه</h1><input type="search" id="word" aria-label="جست‌وجوی واژه" placeholder="اصطلاح فارسی یا انگلیسی…"><div id="words">${join(topics, ({ t, k, id }) => `<div class="unit"><h3>${esc(t.term[0])} · ${en(t.term[1])}</h3><p>${esc(t.term[2])}</p><div class="actions">${A(linkKey(k), 'جلسهٔ ' + ord(id) + ' · ' + esc(t.title))}${B('card', 'فلش‌کارت', k, 'outline')}</div></div>`)}</div>`;
}
function card(key, flip = false) {
  const a = records[key];
  modal(
    'مرور واژه',
    `<div class="card"><h2>${en(a.term[1])}</h2>${flip ? `<h3>${esc(a.term[0])}</h3><p>${esc(a.term[2])}</p><p>${esc(a.example)}</p><div class="actions">${B('rate', 'دوباره', key + '-0', 'outline')}${B('rate', 'یاد گرفتم', key + '-1', 'primary')}</div>` : `<p>با یک مثال به فارسی توضیحش بده.</p>${B('flip', 'دیدن پاسخ', key, 'primary')}`}</div>${A(linkKey(key), 'بازگشت به مبحث ←')}`,
  );
}
function listSaved(starsOnly) {
  const keys = Object.keys(records).filter(
    (a) => S.stars[a] || (!starsOnly && (S.notes[a] || S.high[a + ':1'] || S.high[a + ':0'])),
  );
  return (
    join(keys, (a) => {
      const c = a.split('-')[0],
        r = records[a],
        pair = Array.isArray(r);
      return `<section class="unit"><div class="row">${A(linkKey(a), 'جلسهٔ ' + ord(c) + ' · ' + (pair ? 'بند ' + fa(a.slice(4).replace('-', '٫')) : esc(r.title)) + ' ←')}${star(a)}</div>
  ${pair ? `<p dir="ltr" lang="en">${paint(a, 0)}</p><p>${paint(a, 1)}</p>` : ''}${S.notes[a] ? `<p class="notice">${esc(S.notes[a])}</p>` : ''}${note(a)}${pair ? B('clear', 'پاک کردن برجسته‌ها', a, 'small') : ''}</section>`;
    }) || '<p class="muted">هنوز موردی ذخیره نشده است.</p>'
  );
}
function saved() {
  return `<h1>دفتر من</h1><p>یادداشت، نشان، پاسخ و پیشرفت در همین مرورگر ذخیره می‌شود. از کادرهای این دفتر برای دادهٔ حساس استفاده نکن. نسخهٔ دانلودی و سایت فضای ذخیرهٔ جدا دارند.</p>
 <div class="actions">${B('export', 'دریافت پشتیبان', '', 'primary')}${B('import', 'بازیابی پشتیبان', '', 'outline')}<input hidden type="file" id="restore" accept="application/json,.json"></div>
 <div id="restoreStatus" role="status"></div>
 <h2>مسیر من</h2>${S.last ? A(S.last, 'ادامه از آخرین محل ←') : A(start(ids[0]), 'شروع درس')}${box(
   'پیشرفت هر جلسه',
   join(ids, (c) =>
     A(start(c), esc(L[c].title) + ' · ' + fa(count(c)) + ' از ' + fa(L[c].topics.length), 'listlink'),
   ),
 )}
 ${box(
   'پیش‌نویس پاسخ‌ها',
   join(Object.entries(S.draft), ([a, s]) => {
     const r = a.startsWith('task')
       ? 'tasks/' + a.slice(4)
       : valid[a] === 'topic'
         ? linkKey(a, 'try')
         : path(a.slice(4), 1, 1, a.slice(0, 3));
     return `<div class="unit">${A(r, 'ویرایش پاسخ ←')}<p dir="auto">${esc(s)}</p></div>`;
   }) || '<p>هنوز پاسخی ننوشته‌ای.</p>',
 )}
 <h2>نشان‌ها، یادداشت‌ها و برجسته‌ها</h2>${listSaved(false)}`;
}
function due() {
  return topics
    .filter(({ k }) => !S.cards[k] || S.cards[k][1] <= Date.now())
    .sort((a, b) => (S.cards[a.k]?.[1] || 0) - (S.cards[b.k]?.[1] || 0));
}
function review() {
  const pending = due();
  const wrong = join(ids, (c) =>
    join(L[c].quiz, (q, i) => {
      const a = S.quiz[c + '-q' + i];
      return a !== undefined && a !== q.correct
        ? `<div class="unit"><b>${esc(q.q)}</b><p>${esc(q.feedback[a])}</p><div class="actions">${A(path('learn', q.topic, 1, c), 'مرور درس')}${A(path('quiz', q.topic, 1, c), 'آزمون جلسهٔ ' + ord(c))}</div></div>`
        : '';
    }),
  );
  return `<h1>مرور من</h1><div class="paper"><h2>فلش‌کارت‌های امروز</h2><p>${fa(pending.length)} کارت تازه یا سررسیده از ${fa(topics.length)} کارت. واژه‌های دشوار ده دقیقهٔ دیگر و واژه‌های آشنا با فاصلهٔ ۱ تا ۳۲ روز برمی‌گردند.</p><div class="actions">${pending.length ? B('card', 'شروع مرور', pending[0].k, 'primary') : ''}${A('glossary', 'واژه‌نامه')}</div></div>
 <h2>اشتباه‌های آزمون</h2>${wrong || '<p>پاسخ اشتباهِ اصلاح‌نشده‌ای نداری.</p>'}
 <h2>برای مرور</h2>${listSaved(true)}`;
}
const norm = (s) =>
  s
    .toLowerCase()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u064B-\u065F]/g, '')
    .replace(/\u200c/g, ' ')
    .trim();
function search() {
  modal(
    'جست‌وجوی دوزبانه',
    `<input type="search" id="query" placeholder="مثلاً زمینه یا context" aria-label="متن جست‌وجو" dir="auto"><select id="scope" aria-label="محدودهٔ جست‌وجو"><option value="">کل دوره</option>${join([...(id ? [id] : []), ...ids.filter((c) => c !== id)], (c) => `<option value="${c}">جلسهٔ ${ord(c)} · ${esc(L[c].title)}</option>`)}</select><div id="results"></div>`,
  );
}
function results() {
  const q = norm($('#query').value),
    c = $('#scope').value;
  let all = [];
  const hit = (r, label, str) => {
    if (!str) return;
    const start = norm(str).indexOf(q);
    if (start < 0) return;
    const clip =
      (start > 65 ? '…' : '') +
      str.slice(Math.max(0, start - 65), start + q.length + 95) +
      (str.length > start + q.length + 95 ? '…' : '');
    all.push(A(r, `<strong>${esc(label)}</strong><span dir="auto">${esc(clip)}</span>`, 'result'));
  };
  if (q) {
    for (const code of c ? [c] : ids) {
      const lesson = L[code],
        title = 'جلسهٔ ' + ord(code);
      hit(start(code), title, lesson.title + ' ' + lesson.intro + ' ' + lesson.assessment);
      for (const [i, a] of lesson.topics.entries()) {
        const label = title + ' · ' + a.title,
          base = code + '-' + (i + 1);
        hit(
          linkKey(base),
          label,
          [a.title, a.body, a.example, a.code, ...a.term, ...a.flow, S.notes[base]].join(' '),
        );
        hit(linkKey(base, 'try'), label, a.question + ' ' + a.follow);
        a.pairs.forEach(([e, f], p) => {
          const key = base + '-' + (p + 1);
          for (const str of [e, f, S.notes[key]]) hit(linkKey(key), label + ' · بند ' + fa(p + 1), str);
        });
      }
      hit(path('work', 1, 1, code), title + ' · تمرین', lesson.work.task);
      hit(path('speak', 1, 1, code), title + ' · مصاحبه', lesson.speaking.ask);
      for (const a of lesson.quiz) hit(path('quiz', a.topic, 1, code), title + ' · آزمون', a.q);
    }
    if (!c) {
      g.tasks.forEach(([name, , why, , steps], i) =>
        hit('tasks/' + (i + 1), name, name + ' ' + why + ' ' + steps.join(' ')),
      );
      weeks.forEach((a) =>
        hit(
          'week/' + a.week,
          a.fa,
          [a.fa, a.title, a.target, ...a.readings.map((z) => z[0]), ...a.prompts].join(' '),
        ),
      );
    }
  }
  $('#results').innerHTML = q ? `<p>${fa(all.length)} نتیجه</p>${all.join('')}` : '';
}
history.scrollRestoration = 'manual';
const sections = { learn, try: practice, read: reader, quiz, work, speak, map: mapView, sources };
const globalViews = {
  home,
  guide: about,
  calendar,
  workshop,
  review,
  saved,
  glossary,
  tasks: task,
  lab,
  week: (i) => weekly(weeks[i - 1]),
};
function setPlace(m, p) {
  n = +m;
  j = +p;
  k = id + '-' + n;
  t = d.topics[n - 1];
}
// A reader route follows the visible paragraph even before the next navigation.
function locationKey() {
  return view === 'read' ? path('read') : current;
}
function track() {
  if (restoring || !current) return;
  if (view === 'read') {
    const bound = $('.readbar').getBoundingClientRect().bottom + 32;
    const a =
      $$('[data-pair]').find((b) => b.getBoundingClientRect().bottom > bound) || $$('[data-pair]').at(-1);
    const [, m, p] = a.dataset.pair.split('-');
    if (+m !== n || +p !== j) {
      setPlace(m, p);
      $('aside').innerHTML = side();
      $('.tabs').outerHTML = tabs();
    }
  }
  if (id) {
    S.last = locationKey();
    S.position = Math.max(0, scrollY);
  }
  history.replaceState(
    { key: current, y: scrollY, place: locationKey(), hasBack: !!history.state?.hasBack },
    '',
    location.href,
  );
  clearTimeout(timer);
  timer = setTimeout(save, 180);
}
function moving() {
  if (restoring) return;
  clearTimeout(moving.wait);
  moving.wait = setTimeout(track, 80);
}
function anchor(pairKey) {
  const a = pairKey && $(`[data-pair="${pairKey}"]`);
  if (!a) return;
  const pad = $('header').offsetHeight + $('.tabs').offsetHeight + $('.readbar').offsetHeight + 14;
  scrollBy(0, a.getBoundingClientRect().top - pad);
}
function render(route, y = null, retain = false) {
  close();
  clearTimeout(moving.wait);
  restoring = true;
  current = routeOK(route) ? route : 'home';
  const [first, second, m, p] = current.split('/');
  id = ids.includes(first) ? first : '';
  if (id) {
    session = meta(id);
    d = L[id];
    w = session.w;
    view = second;
    setPlace(m, p || 1);
  } else {
    view = first;
    n = 1;
    j = 1;
  }
  pref();
  header();
  const title = id ? d.title : 'توسعه‌دهندهٔ نرم‌افزار مدرن';
  document.title = title + ' | CS146S';
  const backButton = history.state?.hasBack
    ? B('back', icon('back') + ' بازگشت', '', 'small')
    : A('home', '→ فهرست دوره');
  root.innerHTML = id
    ? `<div class="workspace"><aside>${side()}</aside><div class="column">${tabs()}<main tabindex="-1" id="content" class="${view === 'read' ? 'reader' : 'article'}">${sections[view]()}<div class="end">${backButton}</div></main></div></div>`
    : `<main tabindex="-1" id="content" class="${view === 'home' ? 'home' : 'article single'}">${view === 'home' ? '' : `<div class="row heading">${backButton}${A('home', 'همهٔ جلسه‌ها')}</div>`}${globalViews[view](+second)}</main>`;
  if (!retain) $('#content').focus({ preventScroll: true });
  if (y !== null) scrollTo(0, y);
  else if (view === 'read' && (n !== 1 || j !== 1 || retain)) anchor(k + '-' + j);
  else scrollTo(0, 0);
  restoring = false;
  track();
}
function go(route, resume = false) {
  const y = resume && route === S.last ? S.position : null;
  track();
  save();
  close();
  if (route !== current) history.pushState({ hasBack: true }, '', '#' + route);
  render(route, y);
  if (y !== null && view === 'read' && locationKey() !== route) {
    const [c, , m, p] = route.split('/');
    anchor(c + '-' + m + '-' + (p || 1));
    track();
  }
}
function redraw() {
  const now = locationKey(),
    y = scrollY;
  render(now, y, true);
}
function changeDisplay(callback) {
  const r = locationKey(),
    target = view === 'read' ? k + '-' + j : '';
  const dy = target ? $(`[data-pair="${target}"]`).getBoundingClientRect().top : 0;
  const y = scrollY;
  callback();
  save();
  render(r, y, true);
  if (target) {
    scrollBy(0, $(`[data-pair="${target}"]`).getBoundingClientRect().top - dy);
    track();
  }
}
window.addEventListener('popstate', (e) => {
  render(e.state?.place || location.hash.slice(1) || 'home', e.state?.y ?? null);
});
window.addEventListener('scroll', moving, { passive: true });
window.addEventListener('pagehide', () => {
  track();
  save();
});
function toggle(obj, key, on) {
  if (on) obj[key] = true;
  else delete obj[key];
  save();
}
// Store offsets in the original strings, never markup or a mutable DOM path.
function markPair(key) {
  const sel = getSelection();
  if (!sel.rangeCount || sel.isCollapsed)
    return toast('بخشی از یک بند را انتخاب کن و سپس برجسته‌سازی را بزن.');
  const rg = sel.getRangeAt(0),
    p = rg.startContainer.parentElement?.closest('[data-text]');
  if (!p || !p.contains(rg.endContainer) || !p.dataset.text.startsWith(key + ':'))
    return toast('انتخاب را به یک زبان و یک بند محدود کن.');
  const a = p.dataset.text,
    r = document.createRange();
  r.selectNodeContents(p);
  r.setEnd(rg.startContainer, rg.startOffset);
  const left = r.toString().length,
    right = left + rg.toString().length;
  if (right <= left) return;
  let ranges = [];
  for (const item of [...(S.high[a] || []), [left, right]].sort((a, b) => a[0] - b[0])) {
    const last = ranges.at(-1);
    if (last && item[0] <= last[1]) last[1] = Math.max(last[1], item[1]);
    else ranges.push(item.slice());
  }
  if (ranges.length > 500) return toast('ظرفیت برجسته‌سازی این بند پر است.');
  S.high[a] = ranges;
  sel.removeAllRanges();
  save();
  p.innerHTML = paint(key, a.split(':')[1]);
  toast('در دفتر من ذخیره شد.');
}
async function copy(s) {
  try {
    await navigator.clipboard.writeText(s);
    toast('کپی شد.');
  } catch {
    modal(
      'کپی دستی',
      `<textarea readonly dir="auto" aria-label="متن برای کپی">${esc(s)}</textarea><p>متن را با فرمان کپی دستگاه بردار.</p>`,
    );
    $('dialog textarea').select();
  }
}
let incoming;
async function restore(file) {
  const notify = $('#restoreStatus');
  if (!file) return;
  incoming = null;
  try {
    if (file.size > 30000000) throw Error();
    const data = JSON.parse(await file.text());
    if (data.key !== KEY || !validState(data.state)) throw Error();
    incoming = data.state;
    notify.innerHTML = `<p>پشتیبان معتبر با ${fa(Object.keys(incoming.notes).length)} یادداشت. همهٔ داده‌های همین دفتر جایگزین می‌شوند.</p>${B('accept', 'تأیید جایگزینی', '', 'primary')}${B('cancel', 'انصراف')}`;
  } catch {
    notify.textContent = 'پشتیبان خراب یا ناسازگار است. هیچ داده‌ای جایگزین نشد.';
  }
}
const actions = {
  close,
  search,
  back() {
    history.back();
  },
  theme() {
    S.theme = S.theme === 'dark' ? 'light' : 'dark';
    pref();
    save();
  },
  contents() {
    modal('فهرست مبحث‌ها', `<div class="mobileSide">${side()}</div>`);
  },
  menu() {
    modal(
      'فهرست',
      `<div class="tools">${A('home', 'مسیر دوره')}${A('workshop', 'کارگاه')}${A('saved', 'دفتر من')}${A('review', 'مرور من')}${A('calendar', 'تقویم')}${A('glossary', 'واژه‌نامه')}${A('guide', 'راهنما')}</div>${id ? `<div class="mobileSide">${side()}</div>` : ''}`,
    );
  },
  tools() {
    modal(
      'ابزارهای مطالعه',
      lessonTools() +
        `<div class="actions end">${B('size', 'قلم بزرگ‌تر', 1, 'outline')}${B('size', 'قلم کوچک‌تر', -1, 'outline')}${B('focus', S.focus ? 'نمای کامل' : 'حالت تمرکز', '', 'outline')}</div><div class="tools">${A('week/' + w.week, 'برنامهٔ هفته')}${A('lab/' + w.week, 'آزمایش')}${A('glossary', 'واژه‌نامه')}${A('calendar', 'تقویم')}${B('menu', 'فهرست جلسه‌ها')}${B('search', 'جست‌وجو')}</div>`,
    );
  },
  size(v) {
    changeDisplay(() => (S.size = Math.max(15, Math.min(26, S.size + +v))));
    toast('اندازهٔ قلم ' + fa(S.size));
  },
  focus() {
    changeDisplay(() => (S.focus = !S.focus));
  },
  mode(v) {
    changeDisplay(() => (S.mode = v));
  },
  reveal(v, b) {
    if (revealed.has(v)) revealed.delete(v);
    else revealed.add(v);
    const [, m, p] = v.split('-');
    b.closest('article').outerHTML = pair(+m, +p);
    $(`[data-action="reveal"][data-value="${v}"]`).focus({ preventScroll: true });
  },
  highlight: markPair,
  star(v, b) {
    toggle(S.stars, v, !S.stars[v]);
    if (['saved', 'review'].includes(view)) redraw();
    else {
      b.outerHTML = star(v);
      $(`[data-action="star"][data-value="${v}"]`)?.focus({ preventScroll: true });
    }
  },
  note(v) {
    modal(
      'یادداشت شخصی',
      `<textarea id="note" dir="auto" maxlength="20000" aria-label="یادداشت شخصی">${esc(S.notes[v])}</textarea><div class="actions">${B('write', 'ذخیره', v, 'primary')}${S.notes[v] ? B('erase', 'حذف', v, 'outline') : ''}</div>`,
    );
  },
  write(v) {
    const val = $('#note').value.trim();
    if (val) S.notes[v] = val;
    else delete S.notes[v];
    save();
    redraw();
    toast('یادداشت به‌روز شد.');
  },
  erase(v) {
    $('#note').value = '';
    actions.write(v);
  },
  clear(v) {
    delete S.high[v + ':0'];
    delete S.high[v + ':1'];
    save();
    redraw();
  },
  link(v) {
    copy(location.href.split('#')[0] + '#' + linkKey(v));
  },
  copy(v) {
    const [key, index] = v.split(':');
    copy(records[key][index]);
  },
  pairtools(v) {
    const [, m, p] = v.split('-'),
      a = d.topics[m - 1];
    modal(
      'بند ' + fa(m) + '٫' + fa(p),
      `<div class="actions">${B('copy', 'کپی انگلیسی', v + ':0', 'outline')}${B('copy', 'کپی فارسی', v + ':1', 'outline')}${B('link', 'کپی پیوند', v, 'outline')}${S.high[v + ':0'] || S.high[v + ':1'] ? B('clear', 'پاک کردن برجسته‌ها', v, 'outline') : ''}</div>
  <h3>${esc(a.title)}</h3><div class="actions">${refs(+m)}${A(linkKey(v, 'learn'), 'توضیح، شکل و مثال')}${A(linkKey(v, 'try'), 'مصاحبه و تمرین')}${A(linkKey(v, 'work'), 'کار عملی')}</div><p>${en(a.term[1])} · ${esc(a.term[2])}</p>`,
    );
  },
  slides(v) {
    modal(
      'اسلایدهای مبحث',
      `<h3>${esc(d.topics[v - 1].title)}</h3>${pageLinks(d.topics[v - 1].pages)}${A(path('sources', v, 1), 'فهرست کامل ارجاع‌ها', 'listlink')}`,
    );
  },
  original(v) {
    original(+v);
  },
  answer(v) {
    if (!S.draft[v]?.trim()) return toast('اول پاسخ را بنویس یا شفاهی تلاش کن.');
    actions.oral();
  },
  oral() {
    $('#model').hidden = false;
    $('#model').scrollIntoView({ block: 'nearest' });
  },
  choice(v) {
    const [c, q, b] = v.split('-');
    S.quiz[c + '-' + q] = +b;
    save();
    redraw();
    $('#' + q).scrollIntoView({ block: 'nearest' });
  },
  retry() {
    d.quiz.forEach((q, i) => delete S.quiz[id + '-q' + i]);
    save();
    render(current);
  },
  card(v) {
    card(v);
  },
  flip(v) {
    card(v, true);
  },
  rate(v) {
    const key = v.slice(0, -2),
      level = v.endsWith('-1') ? Math.min((S.cards[key]?.[0] || 0) + 1, 6) : 0;
    S.cards[key] = [level, Date.now() + (level ? 86400000 * 2 ** (level - 1) : 600000)];
    save();
    if (view === 'review') {
      redraw();
      if (due().length) card(due()[0].k);
    } else close();
    toast('زمان مرور بعدی ثبت شد.');
  },
  resetLab(v) {
    delete S.lab[v];
    save();
    redraw();
  },
  export() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify({ key: KEY, state: S })], { type: 'application/json' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cs146s-fa-backup.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  },
  import() {
    $('#restore').value = '';
    $('#restore').click();
  },
  cancel() {
    incoming = null;
    $('#restoreStatus').textContent = 'بازیابی لغو شد.';
  },
  accept() {
    if (!incoming || !validState(incoming)) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(incoming));
    } catch {
      return alertUser('جای کافی برای بازیابی نیست. اطلاعات قبلی محفوظ ماند.');
    }
    damaged = false;
    S = incoming;
    incoming = null;
    save();
    render('saved');
    toast('پشتیبان بازیابی شد.');
  },
};
document.addEventListener('pointerdown', (e) => {
  if (e.target.closest('[data-action="highlight"]')) e.preventDefault();
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-action]'),
    a = e.target.closest('a[href^="#"]');
  if (b) {
    actions[b.dataset.action](b.dataset.value, b);
    return;
  }
  if (a && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    e.preventDefault();
    const route = a.getAttribute('href').slice(1);
    if (route === 'content') {
      $('#content').focus();
      return;
    }
    go(route, (view === 'home' || view === 'saved') && route === S.last);
    return;
  }
  if (e.target === dialog) {
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
  }
});
document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset.draft) {
    const key = el.dataset.draft;
    if (el.value) S.draft[key] = el.value;
    else delete S.draft[key];
    save();
  }
  if (el.id === 'query') results();
  if (el.id === 'word' || el.id === 'findline') {
    const q = norm(el.value);
    $$(el.id === 'word' ? '#words .unit' : '#transcript .line').forEach(
      (x) => (x.hidden = !norm(x.textContent).includes(q)),
    );
  }
  if (el.id === 'cost') $('#points').textContent = cost(+el.value);
  if (el.id === 'slider' || el.id === 'assume') {
    const a = +current.split('/')[1],
      x = +$('#slider').value,
      b = $('#assume').checked;
    S.lab[a] = [x, b];
    save();
    $('#value').textContent = fa(x);
    $('#report').textContent = labReport(a, x, b);
  }
});
document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.matches('[data-lesson]')) go(start(el.value));
  if (el.dataset.check) toggle(S.check, el.dataset.check, el.checked);
  if (el.id === 'scope') results();
  if (el.id === 'restore') restore(el.files[0]);
  if (el.id === 'done') {
    toggle(S.done, k, el.checked);
    $('aside').innerHTML = side();
  }
});
document.addEventListener('keydown', (e) => {
  if (dialog.open || e.target.matches('input,textarea,select') || e.ctrlKey || e.metaKey) return;
  if (e.key === '/') {
    e.preventDefault();
    search();
  }
  if (id && e.altKey && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
    e.preventDefault();
    const m = n + (e.key === 'ArrowLeft' ? 1 : -1);
    if (d.topics[m - 1]) go(path(['learn', 'read', 'try'].includes(view) ? view : 'learn', m, 1));
  }
});
const init = location.hash.slice(1) || 'home';
const restart = performance.getEntriesByType('navigation')[0]?.type === 'reload';
const firstRoute = (restart && history.state?.place) || init;
const firstY = restart ? (history.state?.y ?? null) : null;
render(firstRoute, firstY);
document.fonts.ready.then(() => {
  if (current !== firstRoute || !id) return;
  if (firstY !== null) scrollTo(0, firstY);
  else if (view === 'read') {
    const [, , m, p] = firstRoute.split('/');
    if (+m !== 1 || +(p || 1) !== 1) anchor(id + '-' + m + '-' + (p || 1));
  }
  track();
});
