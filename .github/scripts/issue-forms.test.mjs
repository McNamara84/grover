// Keeps the issue forms and the intake script in step: the script finds answers by
// field label and only knows the areas listed in issue-form.mjs.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { AREAS, reportsBug } from './issue-form.mjs';

const FORMS = ['bug_report.yml', 'feature_request.yml', 'fair_aims_requirement.yml'];

// Bugs are exempt from the milestone rule, so a form with the wrong type would switch the rule off or on.
const TYPES = { 'bug_report.yml': 'Bug', 'feature_request.yml': 'Feature', 'fair_aims_requirement.yml': 'Feature' };

// The options of the Stakeholder issue field of the repository owner, in its order.
const STAKEHOLDERS = [
  'All DataCurators',
  'Repository Manager',
  'IT Services',
  'Data Protection Officer',
  'DataHub',
  'EPOS MSL',
  'SysAdmin',
  'Head of Section',
  'Data Curator K',
  'Data Curator A',
  'Data Curator M',
  'FAIR AIMS',
];

const read = name => readFileSync(new URL(`../ISSUE_TEMPLATE/${name}`, import.meta.url), 'utf8');

/** The form's fields in order, each as the lines of its YAML block. */
function fields(form) {
  const [, ...blocks] = form.split(/^ {2}- type: /mu);
  return blocks.map(block => {
    const [type, ...lines] = block.split(/\r?\n/u);
    const value = key => lines.map(line => new RegExp(`^ +${key}: (.+)$`, 'u').exec(line)?.[1]).find(Boolean) ?? null;
    const options = lines.flatMap(line => /^ {8}- (.+)$/u.exec(line)?.[1] ?? []);
    return { type: type.trim(), id: value('id'), label: value('label'), options };
  });
}

const field = (form, id) => fields(read(form)).find(candidate => candidate.id === id);

for (const form of FORMS) {
  test(`${form} offers exactly the areas the intake script can label`, () => {
    const areas = field(form, 'affected-areas');

    assert.equal(areas.label, 'Affected areas');
    assert.deepEqual(
      areas.options,
      AREAS.map(area => area.choice),
    );
  });

  test(`${form} asks for the stakeholder under the label the intake script reads`, () => {
    assert.equal(field(form, 'stakeholder').label, 'Stakeholder');
  });

  test(`${form} puts both dropdowns before the first free-text field`, () => {
    const types = fields(read(form));
    const firstFreeText = types.findIndex(({ type }) => type === 'textarea' || type === 'input');
    const lastDropdown = Math.max(
      types.findIndex(({ id }) => id === 'affected-areas'),
      types.findIndex(({ id }) => id === 'stakeholder'),
    );

    assert.ok(firstFreeText > lastDropdown, 'free text must not come before the dropdowns');
  });

  test(`${form} gives every field its own id`, () => {
    const ids = fields(read(form)).flatMap(({ id }) => id ?? []);

    assert.deepEqual(ids, [...new Set(ids)]);
    assert.ok(ids.length > 2);
  });

  test(`${form} is indented with spaces`, () => {
    assert.ok(!read(form).includes('\t'));
  });

  test(`${form} sets the issue type ${TYPES[form]}`, () => {
    assert.equal(/^type: (.+)$/mu.exec(read(form))?.[1], TYPES[form]);
  });
}

test('bug reports and feature requests offer the stakeholders of the issue field', () => {
  assert.deepEqual(field('bug_report.yml', 'stakeholder').options, STAKEHOLDERS);
  assert.deepEqual(field('feature_request.yml', 'stakeholder').options, STAKEHOLDERS);
});

test('the FAIR AIMS form always records FAIR AIMS as the stakeholder', () => {
  assert.deepEqual(field('fair_aims_requirement.yml', 'stakeholder').options, ['FAIR AIMS']);
});

test('blank issues are closed to people without write access', () => {
  assert.match(read('config.yml'), /^blank_issues_enabled: false$/mu);
});

test('only the bug report asks for steps to reproduce, which is how the intake script recognises it', () => {
  const recognisedAsBug = form => reportsBug(new Map(fields(read(form)).map(({ label }) => [label, ''])));

  assert.deepEqual(FORMS.filter(recognisedAsBug), ['bug_report.yml']);
});
