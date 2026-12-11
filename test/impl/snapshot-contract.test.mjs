import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { buildDataFromSnapshot } from '../../scripts/snapshot-schema.mjs';

const fixturePath = path.resolve(import.meta.dirname, '../fixtures/generated_data/snapshot.json');
const loadFixture = () => JSON.parse(fs.readFileSync(fixturePath, 'utf8'));

describe('Build-time business data (snapshot.json) must satisfy the v2 contract', () => {
  it('accepts a valid v2 snapshot fixture', () => {
    const data = buildDataFromSnapshot(loadFixture());
    assert.ok(data.trackRecord.clients.length > 0);
    assert.ok(data.holidays.length > 0);
    assert.ok(data.fourLineArchive.lines.length > 0);
  });

  it('rejects snapshots with an unsupported schema version', () => {
    const snap = { ...loadFixture(), version: 1 };
    assert.throws(() => buildDataFromSnapshot(snap));
  });

  it('rejects client names longer than 18 characters', () => {
    const snap = {
      ...loadFixture(),
      clients: [{ name: 'This Client Name Is Way Too Long', featured: true }],
    };
    assert.throws(() => buildDataFromSnapshot(snap));
  });

  it('rejects empty holidays, clients, archive, or work collections', () => {
    for (const key of ['holidays', 'clients', 'archive', 'work_last_12_months']) {
      const snap = { ...loadFixture(), [key]: [] };
      assert.throws(() => buildDataFromSnapshot(snap), `should reject empty ${key}`);
    }
  });

  it('rejects snapshots older than 24 hours or more than 5 minutes in the future when freshness checks are enabled', () => {
    const baseMs = Date.parse('2026-01-17T12:00:00Z');
    const fresh = { ...loadFixture(), generated_at: '2026-01-17T06:00:00Z' };
    assert.doesNotThrow(() => buildDataFromSnapshot(fresh, { checkFreshness: true, nowMs: baseMs }));

    const stale = { ...loadFixture(), generated_at: '2026-01-16T11:00:00Z' };
    assert.throws(
      () => buildDataFromSnapshot(stale, { checkFreshness: true, nowMs: baseMs }),
      /older than 24 hours/
    );

    const future = { ...loadFixture(), generated_at: '2026-01-17T12:10:00Z' };
    assert.throws(
      () => buildDataFromSnapshot(future, { checkFreshness: true, nowMs: baseMs }),
      /in the future/
    );
  });
});
