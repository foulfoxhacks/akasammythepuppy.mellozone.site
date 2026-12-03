// Internal event catalogue. No error messages, credentials, visitors, or raw provider payloads
// enter the outbox. Event identity is deterministic for a given claimed job run.
const JOB_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const EVENT_TYPES = Object.freeze({JOB_FAILED: 'system.job.failed'});
export const EVENT_VERSION = 1;

const iso = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
  !Number.isNaN(Date.parse(value)) && new Date(value).toISOString() === value;

export function jobFailure(job, runAt, occurredAt = runAt) {
  if (typeof job !== 'string' || job.length > 64 || !JOB_NAME.test(job)) throw new TypeError('Invalid job name.');
  if (!iso(runAt) || !iso(occurredAt)) throw new TypeError('Invalid event timestamp.');
  const id = \`job-failed:\${job}:\${runAt}\`;
  return {id, type: EVENT_TYPES.JOB_FAILED, version: EVENT_VERSION, occurredAt, data: {job, runAt}, visibility: 'internal'};
}

/** Prepared statement for a D1 batch with the operation's result, idempotent on event ID. */
export function enqueueEvent(db, event) {
  const expected = jobFailure(event?.data?.job, event?.data?.runAt, event?.occurredAt);
  if (event.id !== expected.id || event.type !== expected.type || event.version !== expected.version || event.visibility !== 'internal' || Object.keys(event.data).length !== 2) throw new TypeError('Invalid internal event.');
  return db.prepare(\`INSERT INTO automation_event_outbox
    (id, event_type, event_version, occurred_at, event_json, visibility, status, available_at, correlation_id, created_at)
    VALUES (?, ?, ?, ?, ?, 'internal', 'pending', ?, ?, ?)
    ON CONFLICT(id) DO NOTHING\`).bind(event.id, event.type, event.version, event.occurredAt,
      JSON.stringify(expected.data), event.occurredAt, event.id, event.occurredAt);
}
