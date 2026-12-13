import type { Category } from './types';

export interface Limit {
  minSec?: number;
  maxSec?: number;
  toleranceSec: number;
  measureFrom: 'firstSound' | 'fileStart';
}

export interface RuleSet {
  id: string;
  name: string;
  limits: Record<Category, Limit>;
}

export type LimitStatus = 'none' | 'ok' | 'near' | 'under' | 'over';

const NEAR_SEC = 5;

export function emptyLimit(): Limit {
  return { toleranceSec: 0, measureFrom: 'firstSound' };
}

export function defaultRuleSet(): RuleSet {
  return {
    id: 'standard',
    name: 'Standard',
    limits: { Tanzmariechen: emptyLimit(), Schautanz: emptyLimit(), Garde: emptyLimit() },
  };
}

export function evaluateLength(lengthSec: number, limit: Limit): LimitStatus {
  const hasMin = limit.minSec !== undefined;
  const hasMax = limit.maxSec !== undefined;
  if (!hasMin && !hasMax) return 'none';
  const lo = hasMin ? limit.minSec! - limit.toleranceSec : -Infinity;
  const hi = hasMax ? limit.maxSec! + limit.toleranceSec : Infinity;
  if (lengthSec < lo) return 'under';
  if (lengthSec > hi) return 'over';
  if (lengthSec - lo <= NEAR_SEC || hi - lengthSec <= NEAR_SEC) return 'near';
  return 'ok';
}
