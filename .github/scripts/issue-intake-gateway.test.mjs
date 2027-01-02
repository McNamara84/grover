// Runs the workflow's entry point against a stand-in for the client that
// actions/github-script provides, to pin the requests it sends to GitHub.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { run } from './issue-intake.mjs';

const REPO = { owner: 'McNamara84', repo: 'grover' };
const ISSUE = 12;

const FORM = '### Stakeholder\n\nFAIR AIMS\n\n### Affected areas\n\nWizard\n\n### Requirement\n\nSupport the new vocabulary.';

const STAKEHOLDER_FIELD = {
  id: 'FIELD_stakeholder',
  name: 'Stakeholder',
  options: [
    { id: 'OPTION_datahub', name: 'DataHub' },
    { id: 'OPTION_fair_aims', name: 'FAIR AIMS' },
  ],
};

const milestone = (number, title, due) => ({
  number,
  title,
  due_on: due && `${due}T00:00:00Z`,
  state: 'open',
  closed_at: null,
  created_at: '2026-12-01T08:00:00Z',
});

const PLAN = [
  milestone(2, 'Core MVP on Stage', '2027-01-27'),
  milestone(3, 'Geo profile integrated', '2027-02-09'),
  milestone(6, 'v1.0.0b - Public Beta', '2027-06-02'),
];

/** Answers like GitHub for one issue and records every request that changes something. */
function fakeClient({ issue = {}, fields = [{}, STAKEHOLDER_FIELD], statuses, milestones = PLAN } = {}) {
  const changes = [];
  const record = name => async parameters => void changes.push([name, parameters]);
  const listMilestones = Symbol('listMilestones');
  const stored = {
    id: 'ISSUE_node',
    createdAt: '2027-01-02T10:00:00Z',
    issueType: { name: 'Feature' },
    milestone: null,
    labels: { nodes: [] },
    issueFieldValues: { nodes: [] },
    status: { name: 'Backlog' },
    ...issue,
  };
  const github = {
    async graphql(query, variables) {
      for (const mutation of ['createIssueFieldValue', 'setIssueStatus']) {
        if (query.includes(mutation)) return void changes.push([mutation, variables.input]);
      }
      assert.deepEqual(variables, { ...REPO, number: ISSUE });
      if (query.includes('planningStatuses')) {
        return {
          repository: {
            planningStatuses: { nodes: statuses ?? [{ id: 'STATUS_backlog', name: 'Backlog' }] },
            issue: { status: stored.status },
          },
        };
      }
      return { repository: { issueFields: fields && { nodes: fields }, issue: stored } };
    },
    rest: {
      issues: {
        listMilestones,
        addLabels: record('addLabels'),
        update: record('update'),
        createComment: record('createComment'),
      },
    },
    async paginate(endpoint, parameters) {
      assert.equal(endpoint, listMilestones);
      assert.deepEqual(parameters, { ...REPO, state: 'all', per_page: 100 });
      return milestones;
    },
  };
  const failed = [];
  const logged = [];
  const core = { setFailed: message => failed.push(message), info: message => logged.push(message) };
  return { github, core, changes, failed, logged };
}

const event = (action, extra = {}) => ({
  repo: REPO,
  payload: { action, issue: { number: ISSUE, body: FORM }, ...extra },
});

const fairAimsValue = { name: 'FAIR AIMS', field: { name: 'Stakeholder' } };

test('a new FAIR AIMS requirement gets its label, field, milestone and comment', async () => {
  const client = fakeClient();

  await run({ github: client.github, core: client.core, context: event('opened') });

  assert.deepEqual(client.failed, []);
  const [labels, field, update, comment] = client.changes;
  assert.deepEqual(labels, ['addLabels', { ...REPO, issue_number: ISSUE, labels: ['Wizard'] }]);
  assert.deepEqual(field, [
    'createIssueFieldValue',
    { issueId: 'ISSUE_node', issueField: { fieldId: 'FIELD_stakeholder', singleSelectOptionId: 'OPTION_fair_aims' } },
  ]);
  assert.deepEqual(update, ['update', { ...REPO, issue_number: ISSUE, milestone: 3 }]);
  assert.equal(comment[0], 'createComment');
  assert.equal(comment[1].issue_number, ISSUE);
  assert.match(comment[1].body, /\*\*Geo profile integrated\*\* \(due 9 February 2027\)/u);
  assert.equal(client.changes.length, 4);
});

test('a new issue without a status is put into the backlog by its status id', async () => {
  const client = fakeClient({ issue: { status: null } });

  await run({ github: client.github, core: client.core, context: event('opened') });

  assert.deepEqual(
    client.changes.filter(([name]) => name === 'setIssueStatus'),
    [['setIssueStatus', { issueId: 'ISSUE_node', statusId: 'STATUS_backlog' }]],
  );
});

test('a milestone change is judged by the Stakeholder field and the issue labels', async () => {
  const stored = { issueFieldValues: { nodes: [{}, fairAimsValue] }, milestone: { number: 2 } };

  const corrected = fakeClient({ issue: stored });
  await run({ github: corrected.github, core: corrected.core, context: event('milestoned') });
  const excepted = fakeClient({ issue: { ...stored, labels: { nodes: [{ name: 'milestone exception' }] } } });
  await run({ github: excepted.github, core: excepted.core, context: event('milestoned') });

  assert.deepEqual(corrected.changes[0], ['update', { ...REPO, issue_number: ISSUE, milestone: 3 }]);
  assert.match(corrected.changes[1][1].body, /moved from \*\*Core MVP on Stage\*\*/u);
  assert.deepEqual(excepted.changes, []);
});

test('bugs keep their milestone whoever reported them', async () => {
  const client = fakeClient({
    issue: { issueType: { name: 'Bug' }, issueFieldValues: { nodes: [fairAimsValue] }, milestone: { number: 2 } },
  });

  await run({ github: client.github, core: client.core, context: event('milestoned') });

  assert.deepEqual(client.changes, []);
});

test('the removed label decides whether an unlabeled event matters', async () => {
  const stored = { issueFieldValues: { nodes: [fairAimsValue] }, milestone: { number: 2 } };

  const other = fakeClient({ issue: stored });
  await run({ github: other.github, core: other.core, context: event('unlabeled', { label: { name: 'Wizard' } }) });
  const exception = fakeClient({ issue: stored });
  await run({
    github: exception.github,
    core: exception.core,
    context: event('unlabeled', { label: { name: 'milestone exception' } }),
  });

  assert.deepEqual(other.changes, []);
  assert.deepEqual(exception.changes[0], ['update', { ...REPO, issue_number: ISSUE, milestone: 3 }]);
});

test('an answer that is no option of the Stakeholder field is not written', async () => {
  const client = fakeClient();
  const context = event('opened');
  context.payload.issue.body = '### Stakeholder\n\nSomebody else';

  await run({ github: client.github, core: client.core, context });

  assert.deepEqual(client.changes, []);
  assert.deepEqual(client.failed, []);
});

test('a missing Stakeholder field fails the run but not the milestone rule', async () => {
  const client = fakeClient({ fields: [{ id: 'FIELD_priority', name: 'Priority', options: [] }] });

  await run({ github: client.github, core: client.core, context: event('opened') });

  assert.equal(client.failed.length, 1);
  assert.match(client.failed[0], /Configure the Stakeholder single-select issue field/u);
  assert.deepEqual(
    client.changes.filter(([name]) => name === 'update'),
    [['update', { ...REPO, issue_number: ISSUE, milestone: 3 }]],
  );
});

test('a repository without the Backlog status fails the run with a clear message', async () => {
  const client = fakeClient({ issue: { status: null }, statuses: [{ id: 'STATUS_todo', name: 'Todo' }] });

  await run({ github: client.github, core: client.core, context: event('opened') });

  assert.equal(client.failed.length, 1);
  assert.match(client.failed[0], /no issue status named "Backlog"/u);
});

test('an issue without a body is read as an issue without form answers', async () => {
  const client = fakeClient();
  const context = event('opened');
  context.payload.issue.body = null;

  await run({ github: client.github, core: client.core, context });

  assert.deepEqual(client.changes, []);
  assert.deepEqual(client.failed, []);
});

const inCoreMvp = { issueFieldValues: { nodes: [fairAimsValue] }, milestone: { number: 2 } };
const movedToGeoProfile = ['update', { ...REPO, issue_number: ISSUE, milestone: 3 }];

test('a milestone closed after the issue was filed still counts as the one in progress', async () => {
  const [coreMvp, ...later] = PLAN;
  const client = fakeClient({
    issue: inCoreMvp,
    milestones: [{ ...coreMvp, state: 'closed', closed_at: '2027-01-20T10:00:00Z' }, ...later],
  });

  await run({ github: client.github, core: client.core, context: event('milestoned') });

  assert.deepEqual(client.changes[0], movedToGeoProfile);
});

test('a milestone closed before the issue was filed is not the one in progress', async () => {
  const abandoned = {
    ...milestone(1, 'v0.1 - Basic Project Setup', '2027-01-05'),
    state: 'closed',
    closed_at: '2026-12-20T10:00:00Z',
  };
  const client = fakeClient({ issue: inCoreMvp, milestones: [abandoned, ...PLAN] });

  await run({ github: client.github, core: client.core, context: event('milestoned') });

  assert.deepEqual(client.changes[0], movedToGeoProfile);
});

test('a milestone planned after the issue was filed is not the one in progress', async () => {
  const hotfix = { ...milestone(8, 'Hotfix', '2027-01-15'), created_at: '2027-01-10T09:00:00Z' };
  const client = fakeClient({ issue: inCoreMvp, milestones: [...PLAN, hotfix] });

  await run({ github: client.github, core: client.core, context: event('milestoned') });

  assert.deepEqual(client.changes[0], movedToGeoProfile);
});

test('a milestone without a due date is allowed', async () => {
  const client = fakeClient({
    issue: { ...inCoreMvp, milestone: { number: 9 } },
    milestones: [...PLAN, milestone(9, 'Someday', null)],
  });

  await run({ github: client.github, core: client.core, context: event('milestoned') });

  assert.deepEqual(client.changes, []);
  assert.deepEqual(client.failed, []);
});

test('a requirement in the last milestone it was filed during is taken out of it', async () => {
  const client = fakeClient({
    issue: { ...inCoreMvp, createdAt: '2027-03-01T10:00:00Z', milestone: { number: 6 } },
  });

  await run({ github: client.github, core: client.core, context: event('milestoned') });

  assert.deepEqual(client.changes[0], ['update', { ...REPO, issue_number: ISSUE, milestone: null }]);
  assert.match(client.changes[1][1].body, /removed from \*\*v1\.0\.0b - Public Beta\*\*/u);
});

test('a new requirement without an issue type is scheduled all the same', async () => {
  const client = fakeClient({ issue: { issueType: null } });

  await run({ github: client.github, core: client.core, context: event('opened') });

  assert.deepEqual(client.failed, []);
  assert.deepEqual(
    client.changes.find(([name]) => name === 'update'),
    movedToGeoProfile,
  );
});

test('issue fields the token may not see fail the run but not the labels and the milestone rule', async () => {
  const client = fakeClient({ fields: null, issue: { issueFieldValues: null } });

  await run({ github: client.github, core: client.core, context: event('opened') });

  assert.equal(client.failed.length, 1);
  assert.match(client.failed[0], /Configure the Stakeholder single-select issue field/u);
  assert.deepEqual(
    client.changes.map(([name]) => name),
    ['addLabels', 'update', 'createComment'],
  );
});

test('a run says in the workflow log what it decided', async () => {
  const client = fakeClient({ issue: inCoreMvp });

  await run({ github: client.github, core: client.core, context: event('milestoned') });

  assert.ok(client.logged.includes('Issue #12, milestoned: moved to Geo profile integrated.'), client.logged.join('\n'));
});
