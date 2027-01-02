import assert from 'node:assert/strict';
import { test } from 'node:test';

import { berlinDate, decide, runningMilestone } from './milestone-rule.mjs';

const open = (number, title, dueOn) => ({ number, title, dueOn, state: 'open', closedAt: null });

// The GROVER milestones as planned on 2 January 2027. Number 1 is overdue and still open.
const plan = () => [
  open(1, 'v0.1 - Basic Project Setup', '2026-12-16'),
  open(2, 'Core MVP on Stage', '2027-01-27'),
  open(3, 'Geo profile integrated', '2027-02-09'),
  open(4, 'Release Candidate', '2027-03-05'),
  open(5, 'v1.0.0a - Closed Alpha (FAIR AIMS D8)', '2027-03-31'),
  open(6, 'v1.0.0b - Public Beta', '2027-06-02'),
  open(7, 'v1.0.0 - Release (FAIR AIMS D13)', '2027-09-08'),
];

const close = (milestones, number, closedAt) =>
  milestones.map(milestone => (milestone.number === number ? { ...milestone, state: 'closed', closedAt } : milestone));

const EARLY_JANUARY = '2027-01-02T10:00:00Z';

const numbers = ({ action, running, earliest, target }) => ({
  action,
  running: running?.number ?? null,
  earliest: earliest?.number ?? null,
  target: target?.number ?? null,
});

test('reads the calendar day in Berlin during winter time', () => {
  assert.equal(berlinDate('2027-01-27T22:30:00Z'), '2027-01-27');
  assert.equal(berlinDate('2027-01-27T23:30:00Z'), '2027-01-28');
});

test('reads the calendar day in Berlin during summer time', () => {
  assert.equal(berlinDate('2027-06-02T21:59:00Z'), '2027-06-02');
  assert.equal(berlinDate('2027-06-02T22:00:00Z'), '2027-06-03');
});

test('schedules a new requirement for the milestone after the running one', () => {
  const decision = decide({ milestones: plan(), createdAt: EARLY_JANUARY, assigned: null, assignWhenEmpty: true });

  assert.deepEqual(numbers(decision), { action: 'assign', running: 2, earliest: 3, target: 3 });
  assert.equal(decision.target.title, 'Geo profile integrated');
});

test('counts a milestone as running on its due day', () => {
  assert.equal(runningMilestone(plan(), '2027-01-27T10:00:00Z').number, 2);
});

test('moves on to the next milestone once the due day is over in Berlin', () => {
  const decision = decide({
    milestones: plan(),
    createdAt: '2027-01-27T23:30:00Z',
    assigned: null,
    assignWhenEmpty: true,
  });

  assert.deepEqual(numbers(decision), { action: 'assign', running: 3, earliest: 4, target: 4 });
});

test('moves a requirement out of the milestone that was running when it was filed', () => {
  const decision = decide({ milestones: plan(), createdAt: EARLY_JANUARY, assigned: 2, assignWhenEmpty: false });

  assert.deepEqual(numbers(decision), { action: 'assign', running: 2, earliest: 3, target: 3 });
});

test('moves a requirement out of an overdue milestone', () => {
  const decision = decide({ milestones: plan(), createdAt: EARLY_JANUARY, assigned: 1, assignWhenEmpty: false });

  assert.equal(decision.action, 'assign');
  assert.equal(decision.target.number, 3);
});

test('keeps a requirement in the following milestone or any later one', () => {
  for (const assigned of [3, 6]) {
    const decision = decide({ milestones: plan(), createdAt: EARLY_JANUARY, assigned, assignWhenEmpty: false });

    assert.deepEqual(numbers(decision), { action: 'keep', running: 2, earliest: 3, target: null });
  }
});

test('keeps the earliest milestone fixed after the running one has been closed', () => {
  const milestones = close(plan(), 2, '2027-01-27T17:00:00Z');

  const decision = decide({ milestones, createdAt: EARLY_JANUARY, assigned: 3, assignWhenEmpty: false });

  assert.deepEqual(numbers(decision), { action: 'keep', running: 2, earliest: 3, target: null });
});

test('corrects to the next open milestone when the earliest allowed one is closed', () => {
  const milestones = close(close(plan(), 2, '2027-01-27T17:00:00Z'), 3, '2027-02-09T17:00:00Z');

  const decision = decide({ milestones, createdAt: EARLY_JANUARY, assigned: 2, assignWhenEmpty: false });

  assert.deepEqual(numbers(decision), { action: 'assign', running: 2, earliest: 4, target: 4 });
});

test('does not count a milestone as running that was closed before the issue was filed', () => {
  const milestones = close(plan(), 2, '2027-01-20T09:00:00Z');

  assert.equal(runningMilestone(milestones, '2027-01-22T09:00:00Z').number, 3);
});

test('does not let a milestone that was planned later replace the running one', () => {
  const hotfix = { ...open(8, 'Hotfix', '2027-01-15'), createdAt: '2027-01-10T09:00:00Z' };

  const decision = decide({
    milestones: [...plan(), hotfix],
    createdAt: EARLY_JANUARY,
    assigned: 2,
    assignWhenEmpty: false,
  });

  assert.deepEqual(numbers(decision), { action: 'assign', running: 2, earliest: 3, target: 3 });
});

test('accepts a milestone that was planned later when it comes after the running one', () => {
  const interim = { ...open(9, 'Interim', '2027-02-01'), createdAt: '2027-01-10T09:00:00Z' };

  const decision = decide({
    milestones: [...plan(), interim],
    createdAt: EARLY_JANUARY,
    assigned: 2,
    assignWhenEmpty: false,
  });

  assert.deepEqual(numbers(decision), { action: 'assign', running: 2, earliest: 9, target: 9 });
});

test('leaves a new requirement without a milestone when no later one is planned', () => {
  const decision = decide({
    milestones: plan(),
    createdAt: '2027-09-01T09:00:00Z',
    assigned: null,
    assignWhenEmpty: true,
  });

  assert.deepEqual(numbers(decision), { action: 'keep', running: 7, earliest: null, target: null });
});

test('clears the milestone when the requirement sits in the last planned one', () => {
  const decision = decide({
    milestones: plan(),
    createdAt: '2027-09-01T09:00:00Z',
    assigned: 7,
    assignWhenEmpty: false,
  });

  assert.deepEqual(numbers(decision), { action: 'clear', running: 7, earliest: null, target: null });
});

test('allows every milestone when none was running', () => {
  const createdAt = '2027-10-01T09:00:00Z';

  assert.equal(runningMilestone(plan(), createdAt), null);
  assert.equal(decide({ milestones: plan(), createdAt, assigned: 2, assignWhenEmpty: false }).action, 'keep');
  assert.equal(decide({ milestones: plan(), createdAt, assigned: null, assignWhenEmpty: true }).action, 'keep');
});

test('allows a milestone without a due date and never treats it as running', () => {
  const later = { number: 8, title: 'Later', dueOn: null, state: 'open', closedAt: null };

  assert.equal(runningMilestone([later], EARLY_JANUARY), null);
  assert.equal(
    decide({ milestones: [...plan(), later], createdAt: EARLY_JANUARY, assigned: 8, assignWhenEmpty: false }).action,
    'keep',
  );
});

test('orders milestones due on the same day by their number', () => {
  const milestones = [open(11, 'Second', '2027-05-01'), open(10, 'First', '2027-05-01')];
  const createdAt = '2027-04-01T09:00:00Z';

  assert.deepEqual(numbers(decide({ milestones, createdAt, assigned: 10, assignWhenEmpty: false })), {
    action: 'assign',
    running: 10,
    earliest: 11,
    target: 11,
  });
  assert.equal(decide({ milestones, createdAt, assigned: 11, assignWhenEmpty: false }).action, 'keep');
});

test('leaves a milestone alone that it does not know', () => {
  const decision = decide({ milestones: plan(), createdAt: EARLY_JANUARY, assigned: 99, assignWhenEmpty: false });

  assert.equal(decision.action, 'keep');
});

test('assigns nothing to an issue without a milestone unless asked to', () => {
  const decision = decide({ milestones: plan(), createdAt: EARLY_JANUARY, assigned: null, assignWhenEmpty: false });

  assert.deepEqual(numbers(decision), { action: 'keep', running: 2, earliest: 3, target: null });
});
