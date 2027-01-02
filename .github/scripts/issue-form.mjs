// Reads the answers GitHub writes into the body of an issue created from an issue form.
// Each answer follows a "### <field label>" heading.

const area = (choice, label = choice) => ({ choice, label });

// The options of the "Affected areas" dropdown and the label each one applies.
// Answers outside this list never become labels, so nobody can apply
// "milestone exception" or any other label by editing the submitted text.
export const AREAS = [
  area('Wizard'),
  area('Sample table'),
  area('Excel template'),
  area('Import'),
  area('Export'),
  area('Submission'),
  area('ROR & ORCID search'),
  area('Geo profile'),
  area('Drafts & autosave'),
  area('Accessibility', 'accessibility'),
  area('Documentation', 'documentation'),
];

const NO_RESPONSE = '_No response_';

/**
 * @param {string | null | undefined} body
 * @returns {Map<string, string>} field label → answer; the first answer wins when a label repeats.
 */
export function parseSections(body) {
  const sections = new Map();
  let heading = null;
  let lines = [];
  const close = () => {
    if (heading === null || sections.has(heading)) return;
    const answer = lines.join('\n').trim();
    sections.set(heading, answer === NO_RESPONSE ? '' : answer);
  };

  for (const line of (body ?? '').split(/\r?\n/u)) {
    const match = /^### (.+)$/u.exec(line);
    if (!match) {
      lines.push(line);
      continue;
    }
    close();
    heading = match[1].trim();
    lines = [];
  }
  close();
  return sections;
}

/** @returns {string[]} labels for the areas selected in the form, in the order selected. */
export function areaLabels(sections) {
  const choices = (sections.get('Affected areas') ?? '').split(',').map(choice => choice.trim());
  const labels = choices.flatMap(choice => AREAS.filter(known => known.choice === choice).map(known => known.label));
  return [...new Set(labels)];
}

/** @returns {string | null} the stakeholder selected in the form. */
export function stakeholder(sections) {
  return sections.get('Stakeholder') || null;
}

/**
 * Whether the answers come from the bug report form, the only form that asks for steps to
 * reproduce. Needed while a new issue has no type yet: bugs are exempt from the milestone rule.
 *
 * @param {Map<string, string>} sections
 * @returns {boolean}
 */
export function reportsBug(sections) {
  return sections.has('Steps to reproduce');
}
