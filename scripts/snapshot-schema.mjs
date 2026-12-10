import { createHash } from 'node:crypto';
import { Schema } from 'effect';
import { marked } from 'marked';

const MONTH_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function formatMonthLabel(ym) {
  const [y, m] = String(ym).split('-').map(Number);
  return `${MONTH_FULL[(m || 1) - 1]} ${y}`;
}

const ClientEntrySchema = Schema.Union(
  Schema.String.pipe(Schema.minLength(1), Schema.maxLength(18)),
  Schema.Struct({
    name: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(18)),
    featured: Schema.optional(Schema.Boolean),
  })
);

const WorkTypeSchema = Schema.Struct({
  label: Schema.String.pipe(Schema.minLength(1)),
  description: Schema.String,
  phrase: Schema.optional(Schema.String),
});

const WorkCategorySchema = Schema.Struct({
  name: Schema.String.pipe(Schema.minLength(1)),
  description: Schema.String,
  count: Schema.Number,
  types: Schema.Array(WorkTypeSchema),
});

export const SnapshotSchema = Schema.Struct({
  version: Schema.Literal(2),
  generated_at: Schema.String.pipe(Schema.minLength(1)),
  availability: Schema.Unknown,
  clients: Schema.NonEmptyArray(ClientEntrySchema),
  retainer_clients: Schema.Number,
  work_last_12_months: Schema.NonEmptyArray(WorkCategorySchema),
  sla: Schema.Struct({
    start_date: Schema.String,
    end_date: Schema.String,
    days: Schema.Record({ key: Schema.String, value: Schema.String }),
    performance: Schema.optional(
      Schema.Struct({
        last_30_days: Schema.Number,
        last_90_days: Schema.Number,
        last_6_months: Schema.optional(Schema.Number),
      })
    ),
  }),
  holidays: Schema.NonEmptyArray(
    Schema.Struct({
      date: Schema.String,
      name: Schema.String,
    })
  ),
  archive: Schema.NonEmptyArray(
    Schema.Struct({
      issue_date: Schema.String,
      markdown: Schema.String,
    })
  ),
  reply_histogram: Schema.optional(Schema.Unknown),
});

const decodeSnapshot = Schema.decodeUnknownSync(SnapshotSchema);

const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_FUTURE_MS = 5 * 60 * 1000;

export function assertSnapshotFresh(generatedAt, nowMs = Date.now()) {
  const ts = Date.parse(generatedAt);
  if (Number.isNaN(ts)) {
    throw new Error('Snapshot generated_at is not a valid ISO timestamp');
  }
  if (nowMs - ts > MAX_AGE_MS) {
    throw new Error('Snapshot is older than 24 hours');
  }
  if (ts - nowMs > MAX_FUTURE_MS) {
    throw new Error('Snapshot generated_at is more than 5 minutes in the future');
  }
}

export function buildDataFromSnapshot(rawSnapshot, options = {}) {
  const snapshot = decodeSnapshot(rawSnapshot);
  if (options.checkFreshness) {
    assertSnapshotFresh(snapshot.generated_at, options.nowMs);
  }

  const rawAvail = Array.isArray(snapshot.availability)
    ? snapshot.availability
    : (snapshot.availability && typeof snapshot.availability === 'object' && 'months' in snapshot.availability
        ? snapshot.availability.months
        : []);
  const availability = {
    months: (Array.isArray(rawAvail) ? rawAvail : []).map((m) => ({
      label: m.label || formatMonthLabel(m.month),
      status: m.status,
    })),
  };

  const workItems = snapshot.work_last_12_months
    .filter((w) => w.count > 0)
    .sort((a, b) => b.count - a.count);
  const maxWork = workItems.reduce((mx, w) => Math.max(mx, w.count), 1);
  const workTotal = workItems.reduce((sum, w) => sum + w.count, 0);

  const trackRecord = {
    clients: snapshot.clients.map((c) => (typeof c === 'string' ? c : c.name)),
    retainer_clients: snapshot.retainer_clients,
    work_total: workTotal,
    work_last_12_months: workItems.map((w) => ({
      name: w.name,
      description: w.description,
      count: w.count,
      percent: Math.round((w.count / maxWork) * 1000) / 10,
      types: w.types.map((t) => ({
        label: t.label,
        description: t.description,
        phrase: t.phrase || (t.label ? t.label.charAt(0).toLowerCase() + t.label.slice(1) : ''),
      })),
    })),
  };

  const slaStatus = {
    start_date: snapshot.sla.start_date,
    end_date: snapshot.sla.end_date,
    days: snapshot.sla.days,
    generated_at: snapshot.generated_at,
    sla_policy: 'Respond within 2 business days (Mon-Fri, excluding Japanese holidays)',
    holidays: snapshot.holidays,
    reply_histogram: snapshot.reply_histogram || null,
    performance: snapshot.sla.performance || { last_30_days: 100, last_90_days: 100, last_6_months: 100 },
  };

  const lines = snapshot.archive.map((item) => {
    const md = item.markdown;
    const html = String(marked.parseInline(md));
    const text = html.replaceAll(/<[^>]+>/g, '').trim();
    const id = `${item.issue_date}-${createHash('sha1').update(md).digest('hex').slice(0, 12)}`;
    return {
      id,
      issue_date: item.issue_date,
      line_markdown: md,
      line_html: html,
      line_text: text,
    };
  });
  const fourLineArchive = {
    generated_at: snapshot.generated_at,
    issue_count: new Set(lines.map((l) => l.issue_date)).size,
    line_count: lines.length,
    lines,
  };

  return { availability, trackRecord, slaStatus, fourLineArchive, holidays: snapshot.holidays };
}
