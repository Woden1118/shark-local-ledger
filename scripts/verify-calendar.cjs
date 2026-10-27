const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const source = fs.readFileSync(path.join(__dirname, '../src/utils/calendar.ts'), 'utf8');
const exportsObject = {};
vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: exportsObject, Date });
const { monthDays, shiftMonth, localDateString } = exportsObject;
const days = (year, month) => Array.from(monthDays(year, month)).filter(day => day !== null);
assert.equal(days(2024, 2).length, 29, 'Leap day must be selectable');
assert.equal(days(2025, 2).length, 28);
assert.equal(days(1900, 2).length, 28);
assert.equal(days(2000, 2).length, 29);
assert.equal(days(2026, 4).length, 30);
assert.equal(days(2026, 12).length, 31);
assert.equal(monthDays(2026, 3).length, 42, 'Calendar must keep a stable six-row layout');
assert.equal(monthDays(2026, 3)[0], 1, 'March 2026 starts on Sunday');
assert.equal(monthDays(2024, 2)[4], 1, 'February 2024 starts on Thursday');
assert.deepEqual(Array.from(shiftMonth(2026, 1, -1)), [2025, 12]);
assert.deepEqual(Array.from(shiftMonth(2026, 12, 1)), [2027, 1]);
assert.deepEqual(Array.from(shiftMonth(2026, 2, -12)), [2025, 2]);
assert.deepEqual(Array.from(shiftMonth(1, 1, -12)), [1, 1]);
assert.deepEqual(Array.from(shiftMonth(9999, 12, 12)), [9999, 12]);
assert.equal(localDateString(new Date(2026, 0, 1, 0, 15)), '2026-01-01', 'Use device calendar date rather than UTC');
assert.equal(localDateString(new Date(2026, 11, 31, 23, 45)), '2026-12-31');
console.log('PASS: leap years, month boundaries, year navigation, local dates and stable calendar layout');
