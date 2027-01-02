// The milestone rule for FAIR AIMS requirements: a requirement may be scheduled for
// the milestone after the one that was running when it was filed, at the earliest.

/**
 * @typedef {object} Milestone
 * @property {number} number
 * @property {string} title
 * @property {string | null} dueOn due date as YYYY-MM-DD
 * @property {'open' | 'closed'} state
 * @property {string | null} closedAt ISO timestamp
 * @property {string | null} [createdAt] ISO timestamp
 */

const berlinDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** @returns {string} the calendar day in Berlin as YYYY-MM-DD. */
export function berlinDate(iso) {
  const parts = Object.fromEntries(berlinDay.formatToParts(new Date(iso)).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

const byDueDate = (a, b) => a.dueOn.localeCompare(b.dueOn) || a.number - b.number;

const wasOpenAt = (milestone, time) =>
  milestone.state === 'open' || (milestone.closedAt !== null && Date.parse(milestone.closedAt) > Date.parse(time));

// A milestone planned after the issue was filed must not take the place of the one that was
// running then, or the earliest allowed milestone would move.
const existedAt = (milestone, time) =>
  !milestone.createdAt || Date.parse(milestone.createdAt) <= Date.parse(time);

/**
 * The milestone an issue filed at `createdAt` was competing with: the first one that existed
 * and was open then and due that day or later. Overdue milestones and those without a due date never run.
 *
 * @param {Milestone[]} milestones
 * @param {string} createdAt ISO timestamp
 * @returns {Milestone | null}
 */
export function runningMilestone(milestones, createdAt) {
  const day = berlinDate(createdAt);
  const candidates = milestones.filter(
    milestone =>
      milestone.dueOn &&
      milestone.dueOn >= day &&
      existedAt(milestone, createdAt) &&
      wasOpenAt(milestone, createdAt),
  );
  return candidates.sort(byDueDate)[0] ?? null;
}

/**
 * @param {object} input
 * @param {Milestone[]} input.milestones every milestone of the repository, open and closed
 * @param {string} input.createdAt when the issue was filed
 * @param {number | null} input.assigned the milestone the issue is in now
 * @param {boolean} input.assignWhenEmpty whether an issue without a milestone gets the earliest allowed one
 * @returns {{action: 'keep' | 'assign' | 'clear', running: Milestone | null, earliest: Milestone | null, target: Milestone | null}}
 */
export function decide({ milestones, createdAt, assigned, assignWhenEmpty }) {
  const running = runningMilestone(milestones, createdAt);
  const comesLater = milestone => byDueDate(milestone, running) > 0;
  const isAllowed = milestone => !running || !milestone.dueOn || comesLater(milestone);
  const earliest = running
    ? (milestones
        .filter(milestone => milestone.state === 'open' && milestone.dueOn && comesLater(milestone))
        .sort(byDueDate)[0] ?? null)
    : null;
  const decision = (action, target = null) => ({ action, running, earliest, target });

  if (assigned === null) {
    return assignWhenEmpty && earliest ? decision('assign', earliest) : decision('keep');
  }
  const current = milestones.find(milestone => milestone.number === assigned);
  if (!current || isAllowed(current)) return decision('keep');
  return earliest ? decision('assign', earliest) : decision('clear');
}
