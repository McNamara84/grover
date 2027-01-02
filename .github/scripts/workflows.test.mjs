// Keeps the intake workflow and the script it loads in step.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import * as intake from './issue-intake.mjs';

const workflow = readFileSync(new URL('../workflows/issue-intake.yml', import.meta.url), 'utf8');

test('the intake workflow runs for exactly the activity the script handles', () => {
  const [, types] = /^ {4}types: \[(.+)\]$/mu.exec(workflow);

  assert.deepEqual(types.split(', '), ['opened', 'milestoned', 'unlabeled', 'field_added']);
});

test('the intake workflow loads the entry point the script exports', () => {
  assert.match(workflow, /await import\(`\$\{process\.env\.GITHUB_WORKSPACE\}\/\.github\/scripts\/issue-intake\.mjs`\)/u);
  assert.equal(typeof intake.run, 'function');
});

test('the intake workflow may write to issues and nothing else', () => {
  const [, permissions] = /^permissions:\n((?: {2}.+\n)+)/mu.exec(workflow);

  assert.equal(permissions, '  contents: read\n  issues: write\n');
});

test('the intake workflow never pastes issue text into its script', () => {
  const script = workflow.slice(workflow.indexOf('script: |'));

  assert.ok(!script.includes('${{'), 'use context.payload inside the script instead of workflow expressions');
});

test('the intake workflow checks out the scripts without keeping credentials', () => {
  assert.match(workflow, /persist-credentials: false/u);
  assert.match(workflow, /sparse-checkout: \.github\/scripts/u);
});
