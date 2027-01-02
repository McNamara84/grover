// Takes over the answers of a new issue form and keeps FAIR AIMS requirements out of
// milestones they were filed too late for. Called by .github/workflows/issue-intake.yml.

import { areaLabels, parseSections, reportsBug, stakeholder } from './issue-form.mjs';
import { decide } from './milestone-rule.mjs';

export const FAIR_AIMS = 'FAIR AIMS';
export const EXCEPTION_LABEL = 'milestone exception';
export const INITIAL_STATUS = 'Backlog';

const STAKEHOLDER_FIELD = 'Stakeholder';

const MISSING_FIELD = `Configure the ${STAKEHOLDER_FIELD} single-select issue field for the repository owner. Without it the workflow cannot tell which issues are FAIR AIMS requirements.`;

const dueDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

const named = milestone =>
  milestone.dueOn
    ? `**${milestone.title}** (due ${dueDate.format(new Date(`${milestone.dueOn}T00:00:00Z`))})`
    : `**${milestone.title}**`;

const RULE =
  'FAIR AIMS requirements are scheduled for the milestone after the one in progress when they are filed, at the earliest.';

const EXCEPTION = `Maintainers can allow an exception: add the \`${EXCEPTION_LABEL}\` label, then set the milestone again.`;

function scheduledComment({ running, earliest }) {
  return [
    RULE,
    `- In progress when this was filed: ${named(running)}\n- Earliest milestone for this requirement: ${named(earliest)}`,
    `The requirement is now in **${earliest.title}**. The maintainer confirms the schedule during triage and may move it to a later milestone.`,
  ].join('\n\n');
}

function unscheduledComment({ running }) {
  const reason = running
    ? `${named(running)} was in progress when this was filed, and no later milestone is planned yet.`
    : 'No milestone was in progress when this was filed, and no later milestone is planned yet.';
  return [RULE, `${reason} The maintainer schedules this requirement once the next milestone exists.`].join('\n\n');
}

function correctedComment({ running, earliest }, previous) {
  const from = previous ? `**${previous.title}**` : 'its milestone';
  return earliest
    ? [
        `This FAIR AIMS requirement was filed while ${named(running)} was in progress, so it cannot be scheduled before ${named(earliest)}.`,
        `It was moved from ${from} to **${earliest.title}**. ${EXCEPTION}`,
      ].join('\n\n')
    : [
        `This FAIR AIMS requirement was filed while ${named(running)} was in progress, and no later milestone is planned yet.`,
        `It was removed from ${from}. ${EXCEPTION}`,
      ].join('\n\n');
}

/**
 * @param {{action: string, number: number, body: string | null, label: string | null}} event
 *   the activity on the issue; `label` is the label an `unlabeled` event removed
 * @param {ReturnType<typeof createGateway>} gateway
 * @param {(message: string) => void} [log] receives one line for each thing the run decides
 * @returns {Promise<string[]>} one message for each step that failed
 */
export async function intake({ action, number, body, label }, gateway, log = () => {}) {
  const failures = [];
  const attempt = async (what, step) => {
    try {
      await step();
    } catch (error) {
      failures.push(`${what}: ${error.message}`);
    }
  };
  const say = message => log(`Issue #${number}, ${action}: ${message}`);

  if (action === 'unlabeled' && label !== EXCEPTION_LABEL) return failures;

  const issue = await gateway.readIssue(number);
  // Without the field no later run can tell which issues are FAIR AIMS requirements, so every run reports it.
  if (!issue.hasStakeholderField) failures.push(MISSING_FIELD);
  let chosenInForm = null;
  let bugReportForm = false;

  if (action === 'opened') {
    const sections = parseSections(body);
    bugReportForm = reportsBug(sections);

    const labels = areaLabels(sections);
    if (labels.length > 0) {
      await attempt('Labelling the affected areas failed', () => gateway.addLabels(number, labels));
    }

    const chosen = stakeholder(sections);
    if (chosen && !issue.stakeholder) {
      // The rule below follows the form even when the field cannot be written.
      chosenInForm = chosen;
      if (issue.hasStakeholderField) {
        await attempt('Setting the Stakeholder field failed', () => gateway.setStakeholder(number, chosen));
      }
    }

    await attempt('Setting the initial status failed', async () => {
      if ((await gateway.readStatus(number)) === null) await gateway.setStatus(number, INITIAL_STATUS);
    });
  }

  /** Why the rule leaves this reading of the issue alone, or null when it applies. */
  const exemption = reading => {
    const requestedBy = reading.stakeholder ?? chosenInForm;
    if (requestedBy !== FAIR_AIMS) return `stakeholder ${requestedBy ?? 'not set'}`;
    if (reading.type === 'Bug') return 'bugs are exempt';
    // GitHub may not have applied the form's issue type yet, or at all for people without write access.
    if (reading.type === null && bugReportForm) return 'bug reports are exempt';
    if (reading.labels.includes(EXCEPTION_LABEL)) return `the ${EXCEPTION_LABEL} label is set`;
    return null;
  };

  const exempt = exemption(issue);
  if (exempt) {
    say(`the milestone rule does not apply (${exempt}).`);
    return failures;
  }

  await attempt('Applying the milestone rule failed', async () => {
    const milestones = await gateway.listMilestones();
    const judge = reading =>
      decide({
        milestones,
        createdAt: reading.createdAt,
        assigned: reading.milestone,
        assignWhenEmpty: action === 'opened',
      });

    let current = issue;
    let decision = judge(current);
    if (decision.action !== 'keep') {
      // Another run or a maintainer may have changed the issue since it was read. Judge it
      // again right before writing, so that two runs do not both move it and comment.
      current = await gateway.readIssue(number);
      const nowExempt = exemption(current);
      if (nowExempt) {
        say(`the milestone rule no longer applies (${nowExempt}).`);
        return;
      }
      decision = judge(current);
    }
    say(`running ${decision.running?.title ?? 'none'}, earliest allowed ${decision.earliest?.title ?? 'none'}.`);

    if (decision.action === 'keep') {
      if (action === 'opened' && current.milestone === null) {
        await gateway.comment(number, unscheduledComment(decision));
        say('left without a milestone, explained in a comment.');
      } else {
        say('nothing to correct.');
      }
      return;
    }
    await gateway.setMilestone(number, decision.target?.number ?? null);
    say(decision.target ? `moved to ${decision.target.title}.` : 'removed from its milestone.');
    const previous = milestones.find(milestone => milestone.number === current.milestone);
    await gateway.comment(
      number,
      current.milestone === null ? scheduledComment(decision) : correctedComment(decision, previous),
    );
  });

  return failures;
}

const ISSUE_QUERY = `
  query($owner: String!, $repo: String!, $number: Int!) {
    repository(owner: $owner, name: $repo) {
      issueFields(first: 100) {
        nodes { ... on IssueFieldSingleSelect { id name options { id name } } }
      }
      issue(number: $number) {
        id
        createdAt
        issueType { name }
        milestone { number }
        labels(first: 100) { nodes { name } }
        issueFieldValues(first: 100) {
          nodes { ... on IssueFieldSingleSelectValue { name field { ... on IssueFieldSingleSelect { name } } } }
        }
      }
    }
  }`;

// Issue statuses are in public preview, so they are read apart from everything the milestone rule needs.
const STATUS_QUERY = `
  query($owner: String!, $repo: String!, $number: Int!) {
    repository(owner: $owner, name: $repo) {
      planningStatuses(first: 50) { nodes { id name } }
      issue(number: $number) { status { name } }
    }
  }`;

const SET_FIELD = `
  mutation($input: CreateIssueFieldValueInput!) {
    createIssueFieldValue(input: $input) { issue { id } }
  }`;

const SET_STATUS = `
  mutation($input: SetIssueStatusInput!) {
    setIssueStatus(input: $input) { issue { id } }
  }`;

/** Talks to GitHub for one repository through the client that actions/github-script provides. */
export function createGateway({ github, context }) {
  const { owner, repo } = context.repo;
  const issues = github.rest.issues;
  let issueId = null;
  let stakeholderField = null;
  let statuses = [];

  return {
    async readIssue(number) {
      const { repository } = await github.graphql(ISSUE_QUERY, { owner, repo, number });
      const issue = repository.issue;
      issueId = issue.id;
      // Both connections are null when the token may not see issue fields.
      const fields = repository.issueFields?.nodes ?? [];
      const values = issue.issueFieldValues?.nodes ?? [];
      stakeholderField = fields.find(field => field?.name === STAKEHOLDER_FIELD) ?? null;
      const value = values.find(candidate => candidate?.field?.name === STAKEHOLDER_FIELD);
      return {
        createdAt: issue.createdAt,
        type: issue.issueType?.name ?? null,
        milestone: issue.milestone?.number ?? null,
        labels: issue.labels.nodes.map(({ name }) => name),
        stakeholder: value?.name ?? null,
        hasStakeholderField: stakeholderField !== null,
      };
    },

    async readStatus(number) {
      const { repository } = await github.graphql(STATUS_QUERY, { owner, repo, number });
      statuses = repository.planningStatuses.nodes;
      return repository.issue.status?.name ?? null;
    },

    async listMilestones() {
      const milestones = await github.paginate(issues.listMilestones, { owner, repo, state: 'all', per_page: 100 });
      return milestones.map(milestone => ({
        number: milestone.number,
        title: milestone.title,
        // GitHub stores the due date as midnight UTC of the day shown on the milestone.
        dueOn: milestone.due_on?.slice(0, 10) ?? null,
        state: milestone.state,
        closedAt: milestone.closed_at ?? null,
        createdAt: milestone.created_at ?? null,
      }));
    },

    async addLabels(number, labels) {
      await issues.addLabels({ owner, repo, issue_number: number, labels });
    },

    /** @returns {Promise<boolean>} false when the field has no option of that name */
    async setStakeholder(_number, name) {
      if (!stakeholderField) throw new Error(MISSING_FIELD);
      const option = stakeholderField.options.find(candidate => candidate.name === name);
      if (!option) return false;
      await github.graphql(SET_FIELD, {
        input: { issueId, issueField: { fieldId: stakeholderField.id, singleSelectOptionId: option.id } },
      });
      return true;
    },

    async setStatus(_number, name) {
      const status = statuses.find(candidate => candidate.name === name);
      if (!status) throw new Error(`The repository has no issue status named "${name}".`);
      await github.graphql(SET_STATUS, { input: { issueId, statusId: status.id } });
    },

    async setMilestone(number, milestone) {
      await issues.update({ owner, repo, issue_number: number, milestone });
    },

    async comment(number, body) {
      await issues.createComment({ owner, repo, issue_number: number, body });
    },
  };
}

/** Entry point for actions/github-script. */
export async function run({ github, context, core }) {
  const { action, issue, label } = context.payload;
  const failures = await intake(
    { action, number: issue.number, body: issue.body ?? null, label: label?.name ?? null },
    createGateway({ github, context }),
    message => core.info(message),
  );
  if (failures.length > 0) core.setFailed(failures.join('\n'));
}
