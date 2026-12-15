import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyState } from './domain.js';
import { renderCalendar } from './panels.js';

function month(date) {
  const state = emptyState();
  const html = renderCalendar({state, job: state.jobs[0], calendarDate: date, calcs: [], rows: [], escape: String, icon: () => ''});
  const weeks = [...html.matchAll(/class="calendar-week-number" title="Uge (\d+) i (\d+)"/g)];
  const cells = [...html.matchAll(/class="calendar-day-number" data-panel-action="calendar-add" data-date="([^"]+)" aria-label="[^"]*, Uge (\d+) i (\d+)"/g)];
  assert.match(html, /class="calendar-week-label">Uge<\/span><span>Man/);
  assert.equal(weeks.length, 6);
  assert.equal(cells.length, 42);
  for (const [i, week] of weeks.entries()) {
    // The label comes before the week's first button, even for an off-month Monday.
    assert.ok(week.index < cells[i*7].index);
    if (i) assert.ok(week.index > cells[i*7-1].index);
    for (const cell of cells.slice(i*7, i*7+7)) assert.deepEqual(cell.slice(2), week.slice(1));
  }
  return weeks.map((week,i) => [cells[i*7][1], Number(week[1]), Number(week[2])]);
}

test('December 2026 presents ISO weeks 49 to 53 and week 1 of 2027', () => {
  assert.deepEqual(month('2026-12-15'), [
    ['2026-11-30',49,2026], ['2026-12-07',50,2026], ['2026-12-14',51,2026],
    ['2026-12-21',52,2026], ['2026-12-28',53,2026], ['2027-01-04',1,2027]
  ]);
});

test('the first three days of January 2027 still belong to week 53 of 2026', () => {
  assert.deepEqual(month('2027-01-01'), [
    ['2026-12-28',53,2026], ['2027-01-04',1,2027], ['2027-01-11',2,2027],
    ['2027-01-18',3,2027], ['2027-01-25',4,2027], ['2027-02-01',5,2027]
  ]);
});

test('week 1 can also start in the previous calendar year', () => {
  assert.deepEqual(month('2025-01-01')[0], ['2024-12-30',1,2025]);
});
