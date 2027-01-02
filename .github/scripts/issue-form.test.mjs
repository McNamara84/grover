import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AREAS, areaLabels, parseSections, stakeholder } from './issue-form.mjs';

const submitted = [
  '### Stakeholder',
  '',
  'FAIR AIMS',
  '',
  '### Affected areas',
  '',
  'Wizard, Geo profile, Documentation',
  '',
  '### Requirement',
  '',
  'Support the new sampleType vocabulary.',
  '',
  'It arrives with the next XSD.',
].join('\n');

test('offers the eleven GROVER areas and maps two of them to existing labels', () => {
  assert.deepEqual(
    AREAS.map(area => area.choice),
    [
      'Wizard',
      'Sample table',
      'Excel template',
      'Import',
      'Export',
      'Submission',
      'ROR & ORCID search',
      'Geo profile',
      'Drafts & autosave',
      'Accessibility',
      'Documentation',
    ],
  );
  assert.deepEqual(
    AREAS.filter(area => area.label !== area.choice),
    [
      { choice: 'Accessibility', label: 'accessibility' },
      { choice: 'Documentation', label: 'documentation' },
    ],
  );
});

test('reads the answers of a submitted form by heading', () => {
  const sections = parseSections(submitted);

  assert.equal(stakeholder(sections), 'FAIR AIMS');
  assert.deepEqual(areaLabels(sections), ['Wizard', 'Geo profile', 'documentation']);
  assert.equal(
    sections.get('Requirement'),
    'Support the new sampleType vocabulary.\n\nIt arrives with the next XSD.',
  );
});

test('reads a form submitted with Windows line endings', () => {
  const sections = parseSections(submitted.replaceAll('\n', '\r\n'));

  assert.equal(stakeholder(sections), 'FAIR AIMS');
  assert.deepEqual(areaLabels(sections), ['Wizard', 'Geo profile', 'documentation']);
});

test('treats an unanswered dropdown as no answer', () => {
  const sections = parseSections(
    '### Affected areas\n\n_No response_\n\n### Stakeholder\n\n_No response_\n\n### Actual behavior\n\nIt broke.',
  );

  assert.deepEqual(areaLabels(sections), []);
  assert.equal(stakeholder(sections), null);
});

test('finds nothing in an issue that was not written with a form', () => {
  for (const body of [null, '', 'The export button does nothing.']) {
    const sections = parseSections(body);

    assert.equal(sections.size, 0);
    assert.deepEqual(areaLabels(sections), []);
    assert.equal(stakeholder(sections), null);
  }
});

test('ignores labels that are not GROVER areas', () => {
  const sections = parseSections('### Affected areas\n\nmilestone exception, wontfix, Wizard');

  assert.deepEqual(areaLabels(sections), ['Wizard']);
});

test('lists an area once even when it is named twice', () => {
  const sections = parseSections('### Affected areas\n\nWizard, Import, Wizard');

  assert.deepEqual(areaLabels(sections), ['Wizard', 'Import']);
});

test('keeps the first answer when free text repeats a heading', () => {
  const sections = parseSections(
    '### Stakeholder\n\nDataHub\n\n### Additional context\n\nSee below.\n\n### Stakeholder\n\nFAIR AIMS',
  );

  assert.equal(stakeholder(sections), 'DataHub');
});
