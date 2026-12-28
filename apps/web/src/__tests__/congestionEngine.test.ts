import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildStandaloneFallbackSummary,
  classifyStatus,
  computeCongestionScore,
  filterAndSortCorridors,
} from '../services/congestionEngine.ts';

describe('congestionEngine', () => {
  it('classifies speed ratios into HK congestion tiers', () => {
    assert.equal(classifyStatus(64, 70), 'SMOOTH');
    assert.equal(classifyStatus(44, 70), 'SLOW');
    assert.equal(classifyStatus(24, 70), 'CONGESTED');
    assert.equal(classifyStatus(12, 70), 'SEVERE');
  });

  it('computes congestion score between 0 and 100', () => {
    assert.equal(computeCongestionScore(70, 70), 0);
    assert.equal(computeCongestionScore(35, 70), 50);
    assert.equal(computeCongestionScore(0, 70), 100);
  });

  it('filters by region and sorts by congestion descending', () => {
    const summary = buildStandaloneFallbackSummary();
    const tunnels = filterAndSortCorridors(summary.corridors, {
      region: 'TUNNELS',
      status: 'ALL',
      search: '',
      sortBy: 'congestion',
      locale: 'en',
    });

    assert.equal(tunnels.length, 3);
    assert.ok(tunnels[0]!.congestionIndex >= tunnels[1]!.congestionIndex);
    assert.ok(tunnels[1]!.congestionIndex >= tunnels[2]!.congestionIndex);
  });
});
