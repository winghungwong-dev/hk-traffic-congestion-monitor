import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  classifyCongestionStatus,
  computeCongestionIndex,
  computeJourneyMinutes,
  computeNetworkHealthScore,
  computeTrend,
} from '../services/congestionMath.js';

describe('congestionMath', () => {
  it('computes normalized congestion index bounded within 0..100', () => {
    assert.equal(computeCongestionIndex(70, 70), 0);
    assert.equal(computeCongestionIndex(35, 70), 50);
    assert.equal(computeCongestionIndex(0, 70), 100);
    assert.equal(computeCongestionIndex(90, 70), 0);
  });

  it('classifies HK Transport Department congestion thresholds', () => {
    assert.equal(classifyCongestionStatus(60, 70), 'SMOOTH');
    assert.equal(classifyCongestionStatus(44, 70), 'SLOW');
    assert.equal(classifyCongestionStatus(25, 70), 'CONGESTED');
    assert.equal(classifyCongestionStatus(12, 70), 'SEVERE');
  });

  it('calculates journey minutes and guards against zero speed', () => {
    assert.equal(computeJourneyMinutes(3, 60), 3);
    assert.equal(computeJourneyMinutes(5, 0), 60);
  });

  it('identifies improving, worsening, and stable trends', () => {
    assert.equal(computeTrend(45, 40).trend, 'improving');
    assert.equal(computeTrend(35, 40).trend, 'worsening');
    assert.equal(computeTrend(41, 40).trend, 'stable');
    assert.equal(computeTrend(41, null).trend, 'stable');
  });

  it('computes network health score as inverse of mean congestion', () => {
    assert.equal(computeNetworkHealthScore([20, 40, 30]), 70);
    assert.equal(computeNetworkHealthScore([]), 100);
  });
});
