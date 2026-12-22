# Revision timetable maker

A weekly revision timetable that you slide into shape. Move school, clubs and work, and your revision moves to fit the gaps.

**[Use it here](https://weekshape-home.vercel.app/revision-timetable)**

It is free and has no account.

![The timetable, with time across the top and days down the side](screenshot.png)

## What it does

- Puts revision in your free time, and keeps the same subject on different days when it can.
- Gives more sessions to the subjects that feel shaky.
- Lets you slide bars to move them, or pull their ends, with a mouse, touch or the arrow keys.
- Shows a task for each session, to edit and tick off.
- Prints on A4 and exports a calendar file (.ics).
- Saves in your browser. Nothing is sent to a server.

## Run it

There is nothing to build. Serve the folder with:

```
npx serve .
```

## Use the planner in your own project

`planner.js` has no dependencies and works in the browser (`window.Planner`) or in Node.

```js
const { plan, DAYS, toTime } = require('./planner.js');

const subjects = [
  { name: 'Maths', level: 'shaky' },
  { name: 'History', level: 'strong' },
];

const { sessions } = plan({
  subjects,
  busy: [{ days: [0, 1, 2, 3, 4], start: '08:30', end: '15:30' }], // school. Day 0 is Monday
  weekdayFrom: '16:30',
  weekendFrom: '10:00',
  until: '20:30',
  length: 45, // minutes
  count: 6, // sessions a week
  restDays: [6],
});

for (const s of sessions) {
  console.log(DAYS[s.day], toTime(s.start), subjects[s.subject].name);
}
```

## Who made it

I made this, and I also make [Weekshape](https://weekshape-home.vercel.app/), a weekly planner for iPhone and iPad.

## Licence

[MIT](LICENSE). The Inter and Fraunces fonts have their own licence, the SIL Open Font License 1.1, with the texts in [`fonts/`](fonts/).
