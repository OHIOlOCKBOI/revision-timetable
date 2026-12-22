// Turns subjects, fixed commitments and free hours into a weekly revision timetable.
// No dependencies. Works in the browser (window.Planner) and in Node (require).
(function (root) {
  'use strict';

  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const BREAK = 10; // minutes between two sessions
  const BUFFER = 15; // minutes to breathe after a fixed commitment
  const WEIGHT = { shaky: 3, okay: 2, strong: 1 };

  const toMin = (hhmm) => {
    if (typeof hhmm === 'number') return hhmm;
    const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || '');
    return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
  };
  const toTime = (min) =>
    String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');

  const roundUp = (min, step) => Math.ceil(min / step) * step;

  /** The session slots that fit on one day, around that day's fixed commitments. */
  function daySlots(day, o) {
    const from = toMin(day < 5 ? o.weekdayFrom : o.weekendFrom);
    const until = toMin(o.until);
    const busy = o.busy
      .filter((b) => b.days.includes(day))
      .map((b) => [toMin(b.start), toMin(b.end)])
      .concat(o.pinned.filter((p) => p.day === day).map((p) => [p.start - BREAK, p.end]))
      .filter(([s, e]) => e > s)
      .sort((a, b) => a[0] - b[0]);
    const slots = [];
    let t = from;
    while (t + o.length <= until) {
      const clash = busy.find(([s, e]) => t < e + BUFFER && t + o.length > s);
      if (clash) {
        t = Math.max(t + 5, roundUp(clash[1] + BUFFER, 15));
        continue;
      }
      slots.push({ day, start: t, end: t + o.length });
      t += o.length + BREAK;
    }
    return slots;
  }

  /** Pick `count` slots, spread over the week: one on each free day, then a second, and so on. */
  function chooseSlots(o, count) {
    const perDay = DAYS.map((_, d) => (o.restDays.includes(d) ? [] : daySlots(d, o)));
    const capacity = perDay.reduce((n, s) => n + s.length, 0);
    const load = DAYS.map((_, d) => o.pinned.filter((p) => p.day === d).length);
    const chosen = [];
    const take = (d) => {
      chosen.push(perDay[d].shift());
      load[d]++;
    };
    spread([0, 1, 2, 3, 4, 5, 6].filter((d) => !load[d]), perDay, count).forEach(take);
    while (chosen.length < Math.min(count, capacity)) {
      // The emptiest day next. Weekend days win a tie: they have the most room.
      take([5, 6, 0, 1, 2, 3, 4].filter((d) => perDay[d].length).reduce((a, b) => (load[b] < load[a] ? b : a)));
    }
    chosen.sort((a, b) => a.day - b.day || a.start - b.start);
    return { chosen, capacity };
  }

  /** With fewer sessions than free days, leave even gaps instead of filling Monday first. */
  function spread(order, perDay, count) {
    const open = order.filter((d) => perDay[d].length);
    if (count >= open.length) return open;
    return Array.from({ length: count }, (_, i) => open[Math.floor((i * open.length) / count)]);
  }

  /**
   * How many more sessions each subject gets, when it already has `have[i]`.
   * Weaker subjects get more; every subject gets one if there is room.
   */
  function shares(subjects, total, have) {
    const out = have.slice();
    const score = (i) => (out[i] === 0 ? 1000 + WEIGHT[subjects[i].level] : WEIGHT[subjects[i].level] / (out[i] + 0.5));
    for (let n = 0; n < total; n++) {
      // Give the next session to the subject furthest below its share.
      let best = 0;
      subjects.forEach((_, i) => { if (score(i) > score(best)) best = i; });
      out[best]++;
    }
    return out.map((n, i) => n - have[i]);
  }

  /** Keep the same subject apart: not twice on one day, and not on two days in a row, when that is possible. */
  function assign(slots, subjects, pinned) {
    const used = subjects.map((_, i) => pinned.filter((p) => p.subject === i).map((p) => p.day));
    const total = shares(subjects, slots.length, used.map((d) => d.length));
    const left = total.slice();
    return slots.map((slot) => {
      let best = -1;
      let bestScore = -Infinity;
      subjects.forEach((_, i) => {
        if (!left[i]) return;
        const near = used[i].includes(slot.day) ? 10 : used[i].some((d) => Math.abs(d - slot.day) === 1) ? 1 : 0;
        const score = left[i] / total[i] + left[i] * 0.3 - near;
        if (score > bestScore) {
          best = i;
          bestScore = score;
        }
      });
      left[best]--;
      used[best].push(slot.day);
      return { ...slot, subject: best };
    });
  }

  /**
   * options: { subjects:[{name, level:'shaky'|'okay'|'strong'}], busy:[{days:[0-6], start, end}],
   *            weekdayFrom, weekendFrom, until, length:minutes, count:sessions a week, restDays:[0-6],
   *            pinned:[{day, start, end, subject}] }
   * Day 0 is Monday. Times are 'HH:MM' or minutes after midnight. Pinned sessions stay where they are and count
   * towards `count`. Returns { sessions:[{day, start, end, subject}], missing } with the new sessions only.
   */
  function plan(options) {
    const o = { pinned: [], ...options };
    const wanted = Math.max(0, o.count - o.pinned.length);
    if (!o.subjects.length) return { sessions: [], missing: 0 };
    const { chosen, capacity } = chooseSlots(o, wanted);
    return { sessions: assign(chosen, o.subjects, o.pinned), missing: Math.max(0, wanted - capacity) };
  }

  const pad = (n) => String(n).padStart(2, '0');
  const stamp = (d, min) =>
    `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(Math.floor(min / 60))}${pad(min % 60)}00`;
  const escapeText = (s) => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, ' ');

  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

  /**
   * A calendar file. `weeks` is [{ monday:Date, own:boolean, sessions:[{day, start, end, name}] }], in order.
   * Weeks with own:false share the same sessions, so those become one weekly event that skips the other weeks.
   */
  function toICS(weeks, now, lastDay) {
    const today = addDays(now, 0);
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Weekshape//Revision timetable//EN'];
    let id = 0;
    const event = (date, s, extra) =>
      lines.push(
        'BEGIN:VEVENT',
        `UID:${now.getTime()}-${id++}@weekshape`,
        `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d+/g, '')}`,
        `DTSTART:${stamp(date, s.start)}`,
        `DTEND:${stamp(date, s.end)}`,
        ...extra,
        `SUMMARY:${escapeText(s.name)} revision`,
        'END:VEVENT'
      );
    const open = (date) => date >= today && date <= lastDay;

    const normal = weeks.filter((w) => !w.own);
    (normal[0] ? normal[0].sessions : []).forEach((s) => {
      const first = normal.map((w) => addDays(w.monday, s.day)).find(open);
      if (!first) return;
      const skip = weeks.filter((w) => w.own).map((w) => addDays(w.monday, s.day)).filter((d) => d > first && open(d));
      event(first, s, [`RRULE:FREQ=WEEKLY;UNTIL=${stamp(lastDay, 1439)}`, ...skip.map((d) => `EXDATE:${stamp(d, s.start)}`)]);
    });
    weeks.filter((w) => w.own).forEach((w) =>
      w.sessions.forEach((s) => {
        const date = addDays(w.monday, s.day);
        if (open(date)) event(date, s, []);
      })
    );
    lines.push('END:VCALENDAR');
    return lines.join('\r\n') + '\r\n';
  }

  const api = { DAYS, plan, toICS, toMin, toTime, addDays };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Planner = api;
})(typeof self !== 'undefined' ? self : this);
