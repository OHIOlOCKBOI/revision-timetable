// The page: a week you slide into shape, and the tasks for it. planner.js does the fitting.
(function () {
  'use strict';
  const { DAYS, plan, toICS, toMin, toTime, addDays } = window.Planner;
  const LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  // The app's block colours, without ochre (the accent) and sage (too light for white text).
  const COLOURS = ['#3A4B78', '#B85C43', '#2F7A6E', '#76598A', '#2F668C', '#A65A6E', '#7A7536', '#3D5A4C', '#9A5230', '#6B7280'];
  const LEVELS = [['shaky', 'Shaky'], ['okay', 'Okay'], ['strong', 'Strong']];
  const IDEAS = [
    'Write what you remember, then check your notes',
    'Do 5 past paper questions and mark them',
    'Make 10 flash cards, then test yourself',
    'Redo the questions you got wrong last time',
  ];
  const KEY = 'weekshape-revision-timetable-2';
  const FROM = 6 * 60; // the board runs from 06:00 to midnight
  const LAST = 24 * 60 - 5;
  const STEP = 5;
  const SHORTEST = 15;
  const WEEKS = 12; // shown when there is no exam date
  const $ = (id) => document.getElementById(id);
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const uid = () => Math.random().toString(36).slice(2, 9);

  // ---- State
  const fresh = () => {
    const school = {};
    [0, 1, 2, 3, 4].forEach((d) => { school[d] = [510, 930]; });
    return {
      subjects: [['Maths', 'shaky'], ['English', 'okay'], ['Science', 'okay'], ['History', 'strong']].map(([name, level], i) => ({ id: 's' + i, name, level, colour: i })),
      weekdayFrom: '16:30', weekendFrom: '10:00', until: '20:30', length: 45, restDays: [6], exam: '',
      // fixed: things already in the week. times is { day: [start, end] }. pinned: sessions the person placed.
      base: { count: 10, fixed: [{ id: 'school', name: 'School', linked: true, times: school }], pinned: [] },
      weeks: {}, // "YYYY-MM-DD" of a Monday -> its own copy of base
      tasks: {}, // the same key -> { "subjectId#n": { text, done } }
      extra: {}, // the same key -> [{ id, text, done }]
    };
  };
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const short = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const parseDay = (s) => new Date(s + 'T00:00');
  const today = addDays(new Date(), 0);
  const thisMonday = addDays(today, -((today.getDay() + 6) % 7));

  let state = load() || fresh();
  let monday = thisMonday;
  let shown = []; // the sessions on the board now
  let drag = null;
  let ready = false; // true after the first drawing: only bars that arrive later ease in
  let picked = null; // key of a fixed bar chosen by touch
  let editing = null;

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      return s && Array.isArray(s.subjects) && s.base ? { ...fresh(), ...s } : null;
    } catch { return null; }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode */ } }

  const key = () => dayKey(monday);
  /** The plan for the week on screen. Changes go to that week's own copy if it has one, or else to every week. */
  const current = () => state.weeks[key()] || state.base;
  const subject = (id) => state.subjects.find((s) => s.id === id);
  const subjectName = (s) => s.name.trim() || 'Subject ' + (state.subjects.indexOf(s) + 1);
  const colour = (s) => COLOURS[s.colour % COLOURS.length];
  const examDay = () => (state.exam && parseDay(state.exam) > today ? parseDay(state.exam) : null);

  function sessionsFor(p) {
    const count = clamp(Math.round(Number(p.count)) || 0, 0, 40);
    const pinned = p.pinned.filter((s) => subject(s.subject)).slice(0, count);
    const at = (id) => state.subjects.findIndex((s) => s.id === id);
    const result = plan({
      subjects: state.subjects, count, length: Number(state.length), restDays: state.restDays,
      weekdayFrom: state.weekdayFrom, weekendFrom: state.weekendFrom, until: state.until,
      busy: p.fixed.flatMap((f) => Object.entries(f.times).map(([d, [start, end]]) => ({ days: [Number(d)], start, end }))),
      pinned: pinned.map((s) => ({ ...s, subject: at(s.subject) })),
    });
    const all = [...pinned, ...result.sessions.map((s) => ({ ...s, subject: state.subjects[s.subject].id }))]
      .sort((a, b) => a.day - b.day || a.start - b.start);
    // "maths#2" names the second maths session of a week, so its task stays with it when it moves.
    // A pinned session keeps the name it had when it was placed.
    const taken = new Set(pinned.map((s) => s.id));
    return {
      missing: result.missing,
      sessions: all.map((s) => {
        if (s.id) return s;
        let n = 1;
        while (taken.has(`${s.subject}#${n}`)) n++;
        taken.add(`${s.subject}#${n}`);
        return { ...s, id: `${s.subject}#${n}` };
      }),
    };
  }

  // ---- Small helpers for the page
  function el(tag, props, ...kids) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...kids);
    return node;
  }
  const label = (node, text) => { node.setAttribute('aria-label', text); return node; };

  function drawDays(box, days, onChange) {
    const at = [...box.querySelectorAll('input')].indexOf(document.activeElement);
    box.replaceChildren(...DAYS.map((d, i) => {
      const tick = label(el('input', { type: 'checkbox', checked: days.includes(i) }), LONG[i]);
      tick.addEventListener('change', () => {
        const next = tick.checked ? [...days, i].sort() : days.filter((x) => x !== i);
        drawDays(box, next, onChange);
        onChange(next);
      });
      return el('label', {}, tick, el('span', { textContent: d[0] }));
    }));
    if (at >= 0) box.querySelectorAll('input')[at].focus();
  }

  // ---- Week strip
  function weekList() {
    const exam = examDay();
    const n = exam ? clamp(Math.floor(Math.round((exam - thisMonday) / 864e5) / 7) + 1, 1, 45) : WEEKS;
    return Array.from({ length: n }, (_, i) => addDays(thisMonday, i * 7));
  }
  function drawWeeks() {
    const list = weekList();
    const exam = examDay();
    if (!list.some((m) => dayKey(m) === key())) monday = thisMonday;
    $('weeks').replaceChildren(...list.map((m, i) => {
      const on = dayKey(m) === key();
      const isExam = exam && i === list.length - 1;
      const b = el('button', { type: 'button' },
        i === 0 ? 'This week' : isExam ? 'First exam' : `Week ${i + 1}`,
        el('small', { textContent: `${short(m)} to ${short(addDays(m, 6))}` }));
      b.setAttribute('aria-pressed', on);
      b.addEventListener('click', () => goTo(m));
      return b;
    }));
  }
  function goTo(m) {
    const forward = m > monday ? 1 : -1;
    if (dayKey(m) === key()) return;
    monday = m;
    picked = null;
    drawWeeks();
    update();
    const strip = $('weeks');
    const on = strip.querySelector('[aria-pressed=true]');
    on.focus({ preventScroll: true });
    strip.scrollTo({ left: on.offsetLeft - strip.offsetLeft - strip.clientWidth / 2 + on.offsetWidth / 2, behavior: 'smooth' });
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const box of [$('lane'), $('tasks')]) box.animate([{ opacity: 0.2, transform: `translateX(${forward * 24}px)` }, {}], { duration: 220, easing: 'ease-out' });
    }
  }

  // ---- The board
  const bars = new Map();
  const place = (node, day, start, end) => {
    node.style.setProperty('--x', (start - FROM) / 60);
    node.style.setProperty('--w', (end - start) / 60);
    node.style.setProperty('--d', day);
  };

  function items() {
    const fixed = current().fixed.flatMap((f) => Object.entries(f.times).map(([d, [start, end]]) => (
      { key: `${f.id}@${d}`, fixed: f, day: Number(d), start, end, name: f.name.trim() || 'Busy' })));
    const rev = shown.map((s) => ({ key: s.id, session: s, day: s.day, start: s.start, end: s.end, name: subjectName(subject(s.subject)) }));
    return [...fixed, ...rev];
  }

  function drawBoard() {
    const all = items();
    const seen = new Set();
    const tasks = state.tasks[key()] || {};
    for (const it of all) {
      seen.add(it.key);
      let bar = bars.get(it.key);
      if (!bar) {
        bar = el('div', { tabIndex: 0 }, el('i', { className: 'l' }), el('span', {}, '', el('small')), el('i', { className: 'r' }));
        bar.setAttribute('role', 'button');
        bar.dataset.key = it.key;
        bars.set(it.key, bar);
        $('lane').append(bar);
        bar.className = ready ? 'bar new' : 'bar';
        bar.addEventListener('animationend', () => bar.classList.remove('new'));
      }
      const moving = drag && drag.key === it.key;
      const done = it.session && tasks[it.key] && tasks[it.key].done;
      const clash = it.session && all.some((o) => o !== it && o.day === it.day && o.start < it.end && o.end > it.start);
      bar.classList.add('bar');
      bar.classList.toggle('fixed', !!it.fixed);
      bar.classList.toggle('done', !!done);
      bar.classList.toggle('clash', !!clash);
      bar.classList.toggle('moving', !!moving);
      bar.classList.toggle('picked', picked === it.key);
      bar.style.background = it.session ? colour(subject(it.session.subject)) : '';
      const text = bar.querySelector('span');
      text.firstChild.data = it.name;
      text.lastChild.textContent = it.fixed ? `${toTime(it.start)} to ${toTime(it.end)}` : toTime(it.start);
      label(bar, `${it.name}, ${LONG[it.day]}, ${toTime(it.start)} to ${toTime(it.end)}${done ? ', done' : ''}${clash ? ', overlaps something' : ''}`);
      // The bar under the finger follows it exactly; the time in the bubble is the rounded one.
      if (moving) place(bar, it.day, drag.rawStart, drag.rawEnd);
      else place(bar, it.day, it.start, it.end);
      if (moving) {
        const b = $('bubble');
        b.textContent = `${toTime(it.start)} to ${toTime(it.end)}`;
        const x = drag.mode === 'l' ? drag.rawStart : drag.mode === 'r' ? drag.rawEnd : (drag.rawStart + drag.rawEnd) / 2;
        b.style.setProperty('--x', (x - FROM) / 60);
        b.style.setProperty('--d', it.day);
      }
    }
    for (const [k, bar] of bars) if (!seen.has(k)) { bar.remove(); bars.delete(k); }
    $('bubble').hidden = !drag;
  }

  function drawFrame() {
    $('axis').replaceChildren(...Array.from({ length: 17 }, (_, i) => {
      const mark = el('span', { textContent: toTime(FROM + (i + 1) * 60) });
      mark.style.left = `calc(var(--hour)*${i + 1})`;
      return mark;
    }));
  }
  function drawDates() {
    $('dates').replaceChildren(...DAYS.map((d, i) => {
      const date = addDays(monday, i);
      return el('div', { className: dayKey(date) === dayKey(today) ? 'today' : '' }, d, el('small', { textContent: short(date) }));
    }));
    drawNow();
  }
  /** The ochre line at the current time, only in today's row. */
  function drawNow() {
    const now = new Date();
    const min = now.getHours() * 60 + now.getMinutes();
    $('now').hidden = key() !== dayKey(thisMonday) || min < FROM;
    place($('now'), (now.getDay() + 6) % 7, min, min);
  }

  // ---- Changing things on the board
  /** Set new times for a bar in the plan on screen. */
  function setTimes(it, day, start, end) {
    const p = current();
    if (it.fixed) {
      const f = p.fixed.find((x) => x.id === it.fixed.id);
      if (f.linked) for (const d of Object.keys(f.times)) f.times[d] = [start, end];
      else {
        delete f.times[it.day];
        f.times[day] = [start, end];
      }
    } else {
      const next = { id: it.session.id, subject: it.session.subject, day, start, end };
      const i = p.pinned.findIndex((s) => s.id === next.id);
      if (i < 0) p.pinned.push(next);
      else p.pinned[i] = next;
    }
  }
  /** A fixed bar can change day only when it moves alone and the other day does not have it already. */
  const canGo = (f, from, to) => from === to || (!f.linked && !(to in f.times));

  const lane = $('lane');
  const scroller = $('scroller');
  const hourWidth = () => lane.clientWidth / 18;
  const pointAt = (e) => {
    const box = lane.getBoundingClientRect();
    return { min: FROM + ((e.clientX - box.left) / hourWidth()) * 60, day: clamp(Math.floor(((e.clientY - box.top) / box.height) * 7), 0, 6) };
  };
  const snap = (n) => Math.round(n / STEP) * STEP;

  lane.addEventListener('pointerdown', (e) => {
    if (e.button || drag) return;
    const bar = e.target.closest('.bar');
    const at = pointAt(e);
    const touch = e.pointerType !== 'mouse';
    const press = { id: e.pointerId, x: e.clientX, y: e.clientY, at, touch };
    if (bar) {
      const it = items().find((i) => i.key === bar.dataset.key);
      const handle = e.target.tagName === 'I' ? e.target.className : '';
      // On a touch screen, a long fixed bar must not stop the page from scrolling: tap it first, then slide it.
      const canDrag = !touch || it.session || picked === it.key;
      start({ ...press, it, key: it.key, mode: canDrag ? handle || 'move' : 'tap', rawStart: it.start, rawEnd: it.end });
    } else {
      start({ ...press, mode: touch ? 'tap' : 'draw' });
    }
  });

  let press = null;
  function start(p) {
    press = { ...p, before: copy(state) };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', cancel);
    addEventListener('keydown', escape);
  }
  function stop() {
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', cancel);
    removeEventListener('keydown', escape);
    press = drag = null;
    $('draft').hidden = $('bubble').hidden = true;
  }
  function move(e) {
    if (e.pointerId !== press.id) return;
    press.last = e;
    if (press.mode === 'tap') return;
    if (!press.moved) {
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 5) return;
      press.moved = true;
      if (press.it) drag = press;
      requestAnimationFrame(edgeScroll);
    }
    slide(e);
  }
  function slide(e) {
    const at = pointAt(e);
    if (press.mode === 'draw') {
      const a = snap(clamp(Math.min(press.at.min, at.min), FROM, LAST - SHORTEST));
      const b = snap(clamp(Math.max(press.at.min, at.min, a + SHORTEST), a + SHORTEST, LAST));
      press.range = [a, b];
      place($('draft'), press.at.day, a, b);
      $('draft').hidden = false;
      $('bubble').hidden = false;
      $('bubble').textContent = `${toTime(a)} to ${toTime(b)}`;
      $('bubble').style.setProperty('--x', ((a + b) / 2 - FROM) / 60);
      $('bubble').style.setProperty('--d', press.at.day);
      return;
    }
    const { it, mode } = press;
    const by = at.min - press.at.min;
    let day = press.day ?? it.day;
    if (mode === 'l') press.rawStart = clamp(it.start + by, FROM, it.end - SHORTEST);
    else if (mode === 'r') press.rawEnd = clamp(it.end + by, it.start + SHORTEST, LAST);
    else {
      const size = it.end - it.start;
      press.rawStart = clamp(it.start + by, FROM, LAST - size);
      press.rawEnd = press.rawStart + size;
      if (!it.fixed || canGo(it.fixed, it.day, at.day)) day = at.day;
    }
    press.day = day;
    let from = mode === 'r' ? it.start : snap(press.rawStart);
    let to = mode === 'l' ? it.end : mode === 'r' ? snap(press.rawEnd) : from + it.end - it.start;
    if (to > LAST) { from -= to - LAST; to = LAST; }
    // Work from the plan as it was at the start of the slide, so every step is a clean move.
    state = { ...copy(press.before) };
    setTimes(it, day, from, to);
    if (it.fixed) press.key = it.fixed.linked ? it.key : `${it.fixed.id}@${day}`;
    rekey(press);
    refresh();
  }
  /** Sliding one fixed bar to another day changes its key. Keep the same bar on screen. */
  function rekey(p) {
    const old = p.barKey ?? p.it.key;
    if (old === p.key || !bars.has(old)) return;
    const bar = bars.get(old);
    bars.delete(old);
    bar.dataset.key = p.key;
    bars.set(p.key, bar);
    p.barKey = p.key;
  }
  function edgeScroll() {
    if (!press || !press.moved || !press.last) return;
    const box = scroller.getBoundingClientRect();
    const left = box.left + $('dates').offsetWidth;
    const x = press.last.clientX;
    const speed = x > box.right - 36 ? 9 : x < left + 36 ? -9 : 0;
    if (speed) {
      const was = scroller.scrollLeft;
      scroller.scrollLeft += speed;
      if (scroller.scrollLeft !== was) slide(press.last);
    }
    requestAnimationFrame(edgeScroll);
  }
  function up(e) {
    if (e.pointerId !== press.id) return;
    const p = press;
    const at = p.at;
    stop();
    if (p.moved && p.range) return openEdit(null, p.at.day, p.range);
    if (p.moved) {
      if (picked) picked = p.key;
      return update();
    }
    if (p.it) {
      if (p.touch && p.it.fixed && picked !== p.key) { picked = p.key; return drawBoard(); }
      return openEdit(p.it);
    }
    if (picked) { picked = null; return drawBoard(); }
    if (p.touch && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) return;
    const from = clamp(Math.floor(at.min / 30) * 30, FROM, LAST - 60);
    openEdit(null, at.day, [from, from + 60]);
  }
  function cancel() {
    if (press.moved && press.it) state = press.before;
    stop();
    update();
  }
  function escape(e) { if (e.key === 'Escape') cancel(); }

  lane.addEventListener('keydown', (e) => {
    const bar = e.target.closest('.bar');
    if (!bar || press) return;
    const it = items().find((i) => i.key === bar.dataset.key);
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); return openEdit(it); }
    const x = { ArrowLeft: -15, ArrowRight: 15 }[e.key] || 0;
    const y = { ArrowUp: -1, ArrowDown: 1 }[e.key] || 0;
    if (!x && !y) return;
    e.preventDefault();
    const day = clamp(it.day + y, 0, 6);
    if (it.fixed && !canGo(it.fixed, it.day, day)) return;
    const end = it.end + x;
    if (e.shiftKey ? end < it.start + SHORTEST || end > LAST : it.start + x < FROM || end > LAST) return;
    setTimes(it, day, e.shiftKey ? it.start : it.start + x, end);
    update();
    const next = bars.get(it.fixed ? `${it.fixed.id}@${day}` : it.key);
    if (next) next.focus();
  });

  // ---- The dialog
  function openEdit(it, day, range) {
    const f = it && it.fixed;
    editing = { it, day: it ? it.day : day, days: f ? Object.keys(f.times).map(Number) : [it ? it.day : day] };
    $('editTitle').textContent = it ? it.name : 'Add to my week';
    $('kind').replaceChildren(
      el('option', { value: '', textContent: 'School, club, job or other' }),
      ...state.subjects.map((s) => el('option', { value: s.id, textContent: `${subjectName(s)} revision` })));
    $('kind').value = it && it.session ? it.session.subject : '';
    // A saved bar stays the kind it is; only its subject can change.
    for (const o of $('kind').options) o.disabled = !!it && !!o.value !== !!it.session;
    $('kind').parentNode.hidden = !!f;
    $('name').value = f ? f.name : '';
    [$('start').value, $('end').value] = (it ? [it.start, it.end] : range).map(toTime);
    $('linked').checked = f ? f.linked : true;
    $('editRemove').hidden = !it;
    $('timeErr').hidden = true;
    drawEditDays();
    kindChanged();
    $('edit').showModal();
    if (!it) $('name').focus();
  }
  function drawEditDays() {
    const one = !!$('kind').value;
    drawDays($('editDays'), one ? [editing.day] : editing.days, (next) => {
      if (one) {
        const added = next.find((d) => d !== editing.day);
        if (added !== undefined) editing.day = added;
        drawEditDays();
      } else editing.days = next;
      $('linkRow').hidden = one || editing.days.length < 2;
    });
  }
  function kindChanged() {
    const one = !!$('kind').value;
    $('nameRow').hidden = one;
    $('daysLabel').textContent = one ? 'Day' : 'Days';
    $('linkRow').hidden = one || editing.days.length < 2;
  }
  $('kind').addEventListener('change', () => { drawEditDays(); kindChanged(); });

  $('editForm').addEventListener('submit', (e) => {
    const from = clamp(toMin($('start').value), FROM, LAST);
    const to = clamp(toMin($('end').value), FROM, LAST);
    if (!(to >= from + 5)) { e.preventDefault(); $('timeErr').hidden = false; return; }
    const p = current();
    const { it, day, days } = editing;
    const kind = $('kind').value;
    if (kind) {
      if (it) {
        const old = it.session;
        const i = p.pinned.findIndex((s) => s.id === old.id);
        if (kind !== old.subject) { // A new subject needs a new name, so that its task is new too.
          if (i >= 0) p.pinned.splice(i, 1);
          else pinOthers(p, old.id);
          p.pinned.push({ id: `${kind}#${uid()}`, subject: kind, day, start: from, end: to });
        } else setTimes(it, day, from, to);
      } else {
        p.pinned.push({ id: `${kind}#${uid()}`, subject: kind, day, start: from, end: to });
        p.count = Math.max(Number(p.count) + 1, p.pinned.length);
      }
    } else {
      let f = it && p.fixed.find((x) => x.id === it.fixed.id);
      if (!f) p.fixed.push((f = { id: 'f' + uid(), times: {} }));
      const old = f.times;
      f.name = $('name').value;
      f.linked = $('linked').checked;
      f.times = {};
      for (const d of days) f.times[d] = f.linked || d === (it ? it.day : -1) || !old[d] ? [from, to] : old[d];
      if (!days.length) p.fixed.splice(p.fixed.indexOf(f), 1);
    }
    picked = null;
    update();
  });
  /** Hold every other session still, so that taking one away does not shuffle the rest. */
  function pinOthers(p, id) {
    p.pinned = shown.filter((s) => s.id !== id).map(({ id, subject, day, start, end }) => ({ id, subject, day, start, end }));
  }
  $('editRemove').addEventListener('click', () => {
    const p = current();
    const { it } = editing;
    if (it.fixed) p.fixed = p.fixed.filter((f) => f.id !== it.fixed.id);
    else {
      pinOthers(p, it.session.id);
      p.count = p.pinned.length;
    }
    picked = null;
    $('edit').close();
    update();
  });
  $('editCancel').addEventListener('click', () => $('edit').close());

  // ---- Tasks
  const idea = (id, i) => IDEAS[(i + Math.round((monday - thisMonday) / 6048e5)) % IDEAS.length];
  function drawTasks() {
    const k = key();
    const row = (task, when, c, onRemove) => {
      const tick = label(el('input', { type: 'checkbox', checked: !!task.done }), `Done: ${task.text}`);
      const text = label(el('textarea', { value: task.text, rows: 1, maxLength: 120 }), 'What to do');
      const li = el('li', { className: task.done ? 'done' : '' }, tick, when, text, onRemove || '');
      if (c) when.style.setProperty('--c', c);
      tick.addEventListener('change', () => { task.save({ done: tick.checked }); li.classList.toggle('done', tick.checked); drawBoard(); drawProgress(); });
      text.addEventListener('input', () => task.save({ text: text.value }));
      return li;
    };
    const heading = (text, date) => el('li', { className: 'day' }, el('h3', {}, text, el('small', { textContent: date })));
    const rows = shown.map((s, i) => {
      const saved = (state.tasks[k] || {})[s.id] || {};
      const task = {
        text: saved.text ?? idea(s.id, i), done: saved.done,
        save: (change) => { state.tasks[k] = { ...state.tasks[k], [s.id]: { ...(state.tasks[k] || {})[s.id], ...change } }; save(); },
      };
      const subj = subject(s.subject);
      const li = row(task, el('div', { className: 'when' }, el('time', { textContent: toTime(s.start) }), subjectName(subj)), colour(subj));
      return i && shown[i - 1].day === s.day ? [li] : [heading(LONG[s.day], short(addDays(monday, s.day))), li];
    }).flat();
    const extras = (state.extra[k] || []).map((t) => {
      const remove = label(el('button', { type: 'button', className: 'remove', textContent: '×' }), `Remove ${t.text}`);
      remove.addEventListener('click', () => { state.extra[k] = state.extra[k].filter((x) => x.id !== t.id); save(); drawTasks(); });
      return row({ ...t, save: (change) => { Object.assign(state.extra[k].find((x) => x.id === t.id), change); save(); } },
        el('div', { className: 'when' }, 'Any day'), '', remove);
    });
    if (extras.length) extras.unshift(heading('Other tasks', ''));
    $('tasks').replaceChildren(...rows, ...extras);
    drawProgress();
  }
  function drawProgress() {
    const ticks = [...$('tasks').querySelectorAll('input[type=checkbox]')];
    const n = ticks.filter((t) => t.checked).length;
    $('done').textContent = ticks.length ? `${n} of ${ticks.length} done` : 'Nothing yet';
    $('progress').style.width = ticks.length ? (n / ticks.length) * 100 + '%' : 0;
  }
  $('newTask').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('taskText').value.trim();
    if (!text) return;
    (state.extra[key()] ||= []).push({ id: uid(), text, done: false });
    $('taskText').value = '';
    save();
    drawTasks();
  });

  // ---- Subjects and settings
  function drawForm() {
    $('subjects').replaceChildren(...state.subjects.map((s, i) => {
      const dot = el('span', { className: 'dot' });
      dot.style.background = colour(s);
      const name = label(el('input', { type: 'text', value: s.name, maxLength: 40, placeholder: 'Subject' }), `Subject ${i + 1}`);
      name.addEventListener('input', () => { s.name = name.value; update(); });
      const level = label(el('select', {}, ...LEVELS.map(([v, t]) => el('option', { value: v, textContent: t, selected: v === s.level }))), `How ${s.name || 'this subject'} feels`);
      level.addEventListener('change', () => { s.level = level.value; update(); });
      const remove = label(el('button', { type: 'button', className: 'remove', textContent: '×' }), `Remove ${s.name || 'subject'}`);
      remove.addEventListener('click', () => {
        state.subjects.splice(i, 1);
        for (const p of [state.base, ...Object.values(state.weeks)]) p.pinned = p.pinned.filter((x) => x.subject !== s.id);
        drawForm();
        update();
      });
      return el('div', { className: 'subject row' }, dot, name, level, remove);
    }));
    $('addSubject').hidden = state.subjects.length >= COLOURS.length;
    for (const id of ['weekdayFrom', 'weekendFrom', 'until', 'length', 'exam']) $(id).value = state[id];
    drawDays($('rest'), state.restDays, (next) => { state.restDays = next; update(); });
  }
  $('addSubject').addEventListener('click', () => {
    const used = state.subjects.map((s) => s.colour);
    state.subjects.push({ id: 's' + uid(), name: '', level: 'okay', colour: COLOURS.findIndex((_, i) => !used.includes(i)) });
    drawForm();
    update();
    $('subjects').lastChild.querySelector('input').focus();
  });
  for (const id of ['weekdayFrom', 'weekendFrom', 'until', 'length']) $(id).addEventListener('input', () => { state[id] = $(id).value; update(); });
  $('exam').addEventListener('input', () => { state.exam = $('exam').value; drawWeeks(); update(); });
  $('count').addEventListener('input', () => { current().count = $('count').value; update(); });
  $('form').addEventListener('submit', (e) => e.preventDefault());
  $('reset').addEventListener('click', () => { state = fresh(); monday = thisMonday; drawForm(); drawWeeks(); update(); });

  $('add').addEventListener('click', () => openEdit(null, 0, [17 * 60, 18 * 60]));
  $('only').addEventListener('click', () => { state.weeks[key()] = copy(state.base); update(); });
  $('useNormal').addEventListener('click', () => { delete state.weeks[key()]; update(); });
  $('refill').addEventListener('click', () => { current().pinned = []; update(); });
  $('print').addEventListener('click', () => window.print());
  $('ics').addEventListener('click', () => {
    const exam = examDay();
    const weeks = weekList().map((m) => {
      const own = state.weeks[dayKey(m)];
      return { monday: m, own: !!own, sessions: sessionsFor(own || state.base).sessions.map((s) => ({ ...s, name: subjectName(subject(s.subject)) })) };
    });
    const last = exam ? addDays(exam, -1) : addDays(weeks[weeks.length - 1].monday, 6);
    const url = URL.createObjectURL(new Blob([toICS(weeks, new Date(), last)], { type: 'text/calendar' }));
    el('a', { href: url, download: 'revision-timetable.ics' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  // ---- Drawing it all
  /** The fast part, also used while a bar slides. */
  function refresh() {
    const p = current();
    const { sessions, missing } = sessionsFor(p);
    shown = sessions;
    const hours = Math.round(sessions.reduce((n, s) => n + s.end - s.start, 0) / 6) / 10;
    const one = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
    $('total').textContent = sessions.length ? `${one(sessions.length, 'session')}, ${one(hours, 'hour')} of revision` : 'No revision yet';
    $('split').textContent = state.subjects.map((s) => [subjectName(s), sessions.filter((x) => x.subject === s.id).length]).filter(([, n]) => n).map((x) => x.join(' ')).join(', ');
    let warn = '';
    if (!state.subjects.length) warn = 'Add a subject to start.';
    else if (missing) warn = `${one(missing, 'session')} did not fit. Try shorter sessions, a later finish or one less day off.`;
    $('warn').textContent = warn;
    $('warn').hidden = !warn;
    drawBoard();
  }
  function update() {
    save();
    refresh();
    drawDates();
    drawTasks();
    const p = current();
    const own = !!state.weeks[key()];
    $('own').hidden = !own;
    $('only').hidden = own;
    $('refill').hidden = !p.pinned.length;
    if (document.activeElement !== $('count')) $('count').value = p.count;
    $('print').disabled = $('ics').disabled = !shown.length;
  }

  const touchFirst = matchMedia('(pointer: coarse)').matches;
  $('how').textContent = touchFirst
    ? 'Slide a session to move it. Tap a grey bar first, then slide it. Tap an empty space to add something.'
    : 'Slide a bar to move it, or pull its ends. Slide across an empty space to add something.';
  drawFrame();
  drawForm();
  drawWeeks();
  update();
  scroller.scrollLeft = hourWidth() * 1.75; // open at about 08:00
  ready = true;
  setInterval(drawNow, 60000);
})();
