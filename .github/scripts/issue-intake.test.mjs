import assert from 'node:assert/strict';
import { test } from 'node:test';

import { EXCEPTION_LABEL, FAIR_AIMS, INITIAL_STATUS, intake } from './issue-intake.mjs';

const ISSUE = 12;

const open = (number, title, dueOn) => ({ number, title, dueOn, state: 'open', closedAt: null });

const MILESTONES = [
  open(1, 'v0.1 - Basic Project Setup', '2026-12-16'),
  open(2, 'Core MVP on Stage', '2027-01-27'),
  open(3, 'Geo profile integrated', '2027-02-09'),
  open(4, 'Release Candidate', '2027-03-05'),
  open(5, 'v1.0.0a - Closed Alpha (FAIR AIMS D8)', '2027-03-31'),
  open(6, 'v1.0.0b - Public Beta', '2027-06-02'),
  open(7, 'v1.0.0 - Release (FAIR AIMS D13)', '2027-09-08'),
];

const form = ({ stakeholder = FAIR_AIMS, areas = 'Wizard' } = {}) =>
  `### Stakeholder\n\n${stakeholder}\n\n### Affected areas\n\n${areas}\n\n### Requirement\n\nSupport the new vocabulary.`;

/**
 * Stands in for GitHub: answers reads from the given issue and records every call.
 * Calls named in `failing` throw, as an unavailable API would.
 */
function fakeGitHub({ issue = {}, later = null, status = 'Backlog', failing = [] } = {}) {
  const calls = [];
  const call = (name, answer) => async (...args) => {
    calls.push([name, ...args]);
    if (failing.includes(name)) throw new Error(`${name} is unavailable`);
    return answer;
  };
  const stored = {
    createdAt: '2027-01-02T10:00:00Z',
    type: 'Feature',
    milestone: null,
    labels: [],
    stakeholder: null,
    hasStakeholderField: true,
    ...issue,
  };
  const gateway = {
    // `later` is what GitHub answers from the second read on, as if someone changed the issue meanwhile.
    async readIssue(...args) {
      calls.push(['readIssue', ...args]);
      const first = calls.filter(([name]) => name === 'readIssue').length === 1;
      return first || later === null ? stored : { ...stored, ...later };
    },
    readStatus: call('readStatus', status),
    listMilestones: call('listMilestones', MILESTONES),
    addLabels: call('addLabels'),
    setStakeholder: call('setStakeholder', true),
    setStatus: call('setStatus'),
    setMilestone: call('setMilestone'),
    comment: call('comment'),
  };
  const reads = ['readIssue', 'readStatus', 'listMilestones'];
  return {
    gateway,
    calls,
    writes: () => calls.filter(([name]) => !reads.includes(name)),
    comments: () => calls.filter(([name]) => name === 'comment').map(([, , text]) => text),
  };
}

const bugReport =
  '### Stakeholder\n\nFAIR AIMS\n\n### Affected areas\n\nWizard\n\n### Steps to reproduce\n\n1. Open the wizard.';

const opened = (body = form()) => ({ action: 'opened', number: ISSUE, body, label: null });
const milestoned = () => ({ action: 'milestoned', number: ISSUE, body: form(), label: null });

test('takes over the form answers and schedules a new FAIR AIMS requirement', async () => {
  const github = fakeGitHub();

  const failures = await intake(opened(), github.gateway);

  assert.deepEqual(failures, []);
  const [labels, field, milestone, comment] = github.writes();
  assert.deepEqual(labels, ['addLabels', ISSUE, ['Wizard']]);
  assert.deepEqual(field, ['setStakeholder', ISSUE, FAIR_AIMS]);
  assert.deepEqual(milestone, ['setMilestone', ISSUE, 3]);
  assert.equal(comment[0], 'comment');
  assert.equal(github.writes().length, 4);
});

test('tells the reporter which milestone was running and which is the earliest', async () => {
  const github = fakeGitHub();

  await intake(opened(), github.gateway);

  const [text] = github.comments();
  assert.match(text, /\*\*Core MVP on Stage\*\* \(due 27 January 2027\)/u);
  assert.match(text, /\*\*Geo profile integrated\*\* \(due 9 February 2027\)/u);
  assert.match(text, /at the earliest/u);
});

test('puts a new issue without a status into the backlog', async () => {
  const github = fakeGitHub({ status: null });

  await intake(opened(form({ stakeholder: 'DataHub' })), github.gateway);

  assert.deepEqual(
    github.writes().filter(([name]) => name === 'setStatus'),
    [['setStatus', ISSUE, INITIAL_STATUS]],
  );
});

test('leaves the status alone when GitHub has already set one', async () => {
  const github = fakeGitHub({ status: 'Todo' });

  await intake(opened(), github.gateway);

  assert.deepEqual(
    github.writes().filter(([name]) => name === 'setStatus'),
    [],
  );
});

test('does not schedule requests from other stakeholders', async () => {
  const github = fakeGitHub();

  await intake(opened(form({ stakeholder: 'All DataCurators', areas: 'Import, Export' })), github.gateway);

  assert.deepEqual(github.writes(), [
    ['addLabels', ISSUE, ['Import', 'Export']],
    ['setStakeholder', ISSUE, 'All DataCurators'],
  ]);
});

test('does not schedule bugs reported by FAIR AIMS', async () => {
  const github = fakeGitHub({ issue: { type: 'Bug' } });

  await intake(opened(), github.gateway);

  assert.deepEqual(
    github.writes().map(([name]) => name),
    ['addLabels', 'setStakeholder'],
  );
});

test('changes nothing on an issue that was not written with a form', async () => {
  const github = fakeGitHub();

  const failures = await intake(opened(null), github.gateway);

  assert.deepEqual(failures, []);
  assert.deepEqual(github.writes(), []);
});

test('keeps a stakeholder that is already set on the issue', async () => {
  const github = fakeGitHub({ issue: { stakeholder: 'DataHub' } });

  await intake(opened(), github.gateway);

  assert.deepEqual(github.writes(), [['addLabels', ISSUE, ['Wizard']]]);
});

test('moves a FAIR AIMS requirement back out of the milestone that was running', async () => {
  const github = fakeGitHub({ issue: { stakeholder: FAIR_AIMS, milestone: 2 } });

  const failures = await intake(milestoned(), github.gateway);

  assert.deepEqual(failures, []);
  assert.deepEqual(github.writes().slice(0, 1), [['setMilestone', ISSUE, 3]]);
  assert.equal(github.writes().length, 2);
  const [text] = github.comments();
  assert.match(text, /moved from \*\*Core MVP on Stage\*\* to \*\*Geo profile integrated\*\*/u);
  assert.match(text, /`milestone exception`/u);
});

test('accepts the running milestone when a maintainer granted an exception', async () => {
  const github = fakeGitHub({ issue: { stakeholder: FAIR_AIMS, milestone: 2, labels: [EXCEPTION_LABEL] } });

  await intake(milestoned(), github.gateway);

  assert.deepEqual(github.writes(), []);
});

test('accepts a later milestone for a FAIR AIMS requirement', async () => {
  const github = fakeGitHub({ issue: { stakeholder: FAIR_AIMS, milestone: 6 } });

  await intake(milestoned(), github.gateway);

  assert.deepEqual(github.writes(), []);
});

test('does not look at milestones of issues from other stakeholders', async () => {
  const github = fakeGitHub({ issue: { stakeholder: 'DataHub', milestone: 2 } });

  await intake(milestoned(), github.gateway);

  assert.deepEqual(
    github.calls.map(([name]) => name),
    ['readIssue'],
  );
});

test('leaves the milestone alone when another run has already corrected it', async () => {
  const github = fakeGitHub({ issue: { stakeholder: FAIR_AIMS, milestone: 2 }, later: { milestone: 3 } });

  const failures = await intake(milestoned(), github.gateway);

  assert.deepEqual(failures, []);
  assert.deepEqual(github.writes(), []);
});

test('respects an exception that was granted while the run was in flight', async () => {
  const github = fakeGitHub({
    issue: { stakeholder: FAIR_AIMS, milestone: 2 },
    later: { labels: [EXCEPTION_LABEL] },
  });

  await intake(milestoned(), github.gateway);

  assert.deepEqual(github.writes(), []);
});

test('keeps a milestone a maintainer set while the new issue was being processed', async () => {
  const github = fakeGitHub({ later: { stakeholder: FAIR_AIMS, milestone: 5 } });

  await intake(opened(), github.gateway);

  assert.deepEqual(
    github.writes().map(([name]) => name),
    ['addLabels', 'setStakeholder'],
  );
});

test('reports a missing Stakeholder field on every run, because the rule cannot see its issues', async () => {
  const github = fakeGitHub({ issue: { hasStakeholderField: false, milestone: 2 } });

  const failures = await intake(milestoned(), github.gateway);

  assert.equal(failures.length, 1);
  assert.match(failures[0], /Configure the Stakeholder single-select issue field/u);
  assert.deepEqual(github.writes(), []);
});

test('still labels and schedules a new requirement when the Stakeholder field is missing', async () => {
  const github = fakeGitHub({ issue: { hasStakeholderField: false } });

  const failures = await intake(opened(), github.gateway);

  assert.equal(failures.length, 1);
  assert.deepEqual(
    github.writes().map(([name]) => name),
    ['addLabels', 'setMilestone', 'comment'],
  );
});

test('says in the log why a run changed nothing', async () => {
  const github = fakeGitHub({ issue: { stakeholder: 'DataHub', milestone: 2 } });
  const log = [];

  await intake(milestoned(), github.gateway, line => log.push(line));

  assert.match(log.join('\n'), /stakeholder DataHub/u);
  assert.match(log.join('\n'), /does not apply/u);
});

test('says in the log which milestones it compared and what it did', async () => {
  const github = fakeGitHub({ issue: { stakeholder: FAIR_AIMS, milestone: 2 } });
  const log = [];

  await intake(milestoned(), github.gateway, line => log.push(line));

  assert.match(log.join('\n'), /running Core MVP on Stage/u);
  assert.match(log.join('\n'), /moved to Geo profile integrated/u);
});

test('ignores the removal of any label but the exception', async () => {
  const github = fakeGitHub({ issue: { stakeholder: FAIR_AIMS, milestone: 2 } });

  await intake({ action: 'unlabeled', number: ISSUE, body: form(), label: 'Wizard' }, github.gateway);

  assert.deepEqual(github.calls, []);
});

test('enforces the rule again once the exception is withdrawn', async () => {
  const github = fakeGitHub({ issue: { stakeholder: FAIR_AIMS, milestone: 2 } });

  await intake({ action: 'unlabeled', number: ISSUE, body: form(), label: EXCEPTION_LABEL }, github.gateway);

  assert.deepEqual(github.writes().slice(0, 1), [['setMilestone', ISSUE, 3]]);
});

test('does not schedule an issue just because its stakeholder becomes FAIR AIMS', async () => {
  const github = fakeGitHub({ issue: { stakeholder: FAIR_AIMS } });

  await intake({ action: 'field_added', number: ISSUE, body: form(), label: null }, github.gateway);

  assert.deepEqual(github.writes(), []);
});

test('corrects the milestone when the stakeholder becomes FAIR AIMS afterwards', async () => {
  const github = fakeGitHub({ issue: { stakeholder: FAIR_AIMS, milestone: 2 } });

  await intake({ action: 'field_added', number: ISSUE, body: form(), label: null }, github.gateway);

  assert.deepEqual(github.writes().slice(0, 1), [['setMilestone', ISSUE, 3]]);
});

test('explains why a requirement stays unscheduled when no later milestone is planned', async () => {
  const github = fakeGitHub({ issue: { createdAt: '2027-09-01T09:00:00Z' } });

  await intake(opened(), github.gateway);

  assert.deepEqual(
    github.writes().map(([name]) => name),
    ['addLabels', 'setStakeholder', 'comment'],
  );
  const [text] = github.comments();
  assert.match(text, /\*\*v1\.0\.0 - Release \(FAIR AIMS D13\)\*\* \(due 8 September 2027\)/u);
  assert.match(text, /no later milestone is planned/u);
});

test('removes the milestone when a requirement sits in the last planned one', async () => {
  const github = fakeGitHub({
    issue: { stakeholder: FAIR_AIMS, milestone: 7, createdAt: '2027-09-01T09:00:00Z' },
  });

  await intake(milestoned(), github.gateway);

  assert.deepEqual(github.writes().slice(0, 1), [['setMilestone', ISSUE, null]]);
  const [text] = github.comments();
  assert.match(text, /removed from \*\*v1\.0\.0 - Release \(FAIR AIMS D13\)\*\*/u);
  assert.match(text, /`milestone exception`/u);
});

test('still schedules the requirement when the status cannot be read', async () => {
  const github = fakeGitHub({ failing: ['readStatus'] });

  const failures = await intake(opened(), github.gateway);

  assert.deepEqual(
    github.writes().filter(([name]) => name === 'setMilestone'),
    [['setMilestone', ISSUE, 3]],
  );
  assert.equal(failures.length, 1);
  assert.match(failures[0], /status/iu);
});

test('still schedules the requirement when the stakeholder field cannot be set', async () => {
  const github = fakeGitHub({ failing: ['setStakeholder'] });

  const failures = await intake(opened(), github.gateway);

  assert.deepEqual(
    github.writes().filter(([name]) => name === 'setMilestone'),
    [['setMilestone', ISSUE, 3]],
  );
  assert.equal(failures.length, 1);
  assert.match(failures[0], /Stakeholder/u);
});

test('reports a failed milestone change instead of hiding it', async () => {
  const github = fakeGitHub({ issue: { stakeholder: FAIR_AIMS, milestone: 2 }, failing: ['setMilestone'] });

  const failures = await intake(milestoned(), github.gateway);

  assert.equal(failures.length, 1);
  assert.match(failures[0], /milestone/iu);
  assert.deepEqual(github.comments(), []);
});

test('does not schedule a bug report that arrives without its issue type', async () => {
  const github = fakeGitHub({ issue: { type: null } });

  const failures = await intake(opened(bugReport), github.gateway);

  assert.deepEqual(failures, []);
  assert.deepEqual(
    github.writes().map(([name]) => name),
    ['addLabels', 'setStakeholder'],
  );
});

test('schedules a requirement that arrives without an issue type', async () => {
  const github = fakeGitHub({ issue: { type: null } });

  await intake(opened(), github.gateway);

  assert.deepEqual(
    github.writes().map(([name]) => name),
    ['addLabels', 'setStakeholder', 'setMilestone', 'comment'],
  );
});

test('follows the issue type rather than the form once the issue has one', async () => {
  const github = fakeGitHub({ issue: { type: 'Feature' } });

  await intake(opened(bugReport), github.gateway);

  assert.deepEqual(
    github.writes().map(([name]) => name),
    ['addLabels', 'setStakeholder', 'setMilestone', 'comment'],
  );
});
