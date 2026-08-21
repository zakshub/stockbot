export type BuyingPowerTier =
  | 'BELOW_5000'
  | 'FROM_5000_TO_9999'
  | 'FROM_10000_TO_19999'
  | 'FROM_20000_TO_40000'
  | 'ABOVE_40000';

export interface BuyingPowerAssessment {
  readonly buyingPower: number;
  readonly tier: BuyingPowerTier;
  readonly guidanceMinimum: number;
  readonly guidanceMaximum: number;
  readonly aggregateMaximum: number;
}

interface TierDefinition {
  readonly tier: BuyingPowerTier;
  readonly guidanceMinimum: number;
  readonly guidanceMaximum: number;
}

const BELOW_5000: TierDefinition = {
  tier: 'BELOW_5000',
  guidanceMinimum: 1_000,
  guidanceMaximum: 2_000,
};

const FROM_5000_TO_9999: TierDefinition = {
  tier: 'FROM_5000_TO_9999',
  guidanceMinimum: 2_500,
  guidanceMaximum: 5_000,
};

const FROM_10000_TO_19999: TierDefinition = {
  tier: 'FROM_10000_TO_19999',
  guidanceMinimum: 5_000,
  guidanceMaximum: 8_000,
};

const FROM_20000_TO_40000: TierDefinition = {
  tier: 'FROM_20000_TO_40000',
  guidanceMinimum: 8_000,
  guidanceMaximum: 15_000,
};

const ABOVE_40000: TierDefinition = {
  tier: 'ABOVE_40000',
  guidanceMinimum: 18_000,
  guidanceMaximum: 22_000,
};

function resolveTier(buyingPower: number): TierDefinition {
  if (buyingPower < 5_000) {
    return BELOW_5000;
  }
  if (buyingPower < 10_000) {
    return FROM_5000_TO_9999;
  }
  if (buyingPower < 20_000) {
    return FROM_10000_TO_19999;
  }
  if (buyingPower <= 40_000) {
    return FROM_20000_TO_40000;
  }
  return ABOVE_40000;
}

export function assessBuyingPower(buyingPower: number): BuyingPowerAssessment {
  if (!Number.isFinite(buyingPower) || buyingPower < 0) {
    throw new RangeError('Buying power must be a finite, non-negative number.');
  }

  const definition = resolveTier(buyingPower);
  return {
    buyingPower,
    tier: definition.tier,
    guidanceMinimum: definition.guidanceMinimum,
    guidanceMaximum: definition.guidanceMaximum,
    aggregateMaximum: Math.min(buyingPower, definition.guidanceMaximum),
  };
}

