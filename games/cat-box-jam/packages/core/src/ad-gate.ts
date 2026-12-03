export type AdPlacement =
  | 'revive_expand_dock'
  | 'hint_step'
  | 'undo_step'
  | 'rewind_box';

export const FREE_UNDOS_PER_LEVEL = 2;
export const FREE_SWAPS_PER_LEVEL = 1;
export const PROP_FISH_COST = 1;

export type PropKind = 'hint' | 'undo' | 'swap' | 'revive';

export type PropAccessBadge =
  | { kind: 'owned'; count: number; text: string }
  | { kind: 'free_level'; count: number; text: string }
  | { kind: 'daily_quota'; count: number; text: string }
  | { kind: 'fish'; cost: number; text: string }
  | { kind: 'video'; text: string }
  | { kind: 'insufficient_fish'; text: string };

export interface PropBadgeInput {
  kind: PropKind;
  freeLevelCount: number;
  ownedCount?: number;
  gateMode: 'daily_quota' | 'rewarded_video';
  dailyQuotaRemaining: number;
  fishTreats: number;
}

export function resolvePropAccessBadge(input: PropBadgeInput): PropAccessBadge {
  const owned = Math.max(0, input.ownedCount ?? 0);
  const freeLevel = Math.max(0, input.freeLevelCount);
  if (input.kind === 'hint') {
    const total = freeLevel + owned;
    if (total > 0) {
      return {
        kind: owned > 0 && freeLevel === 0 ? 'owned' : 'free_level',
        count: total,
        text: `×${total}`,
      };
    }
  } else {
    if (owned > 0) {
      return { kind: 'owned', count: owned, text: `×${owned}` };
    }
    if (freeLevel > 0) {
      return { kind: 'free_level', count: freeLevel, text: `免${freeLevel}` };
    }
  }

  if (input.gateMode === 'rewarded_video') {
    return { kind: 'video', text: '看视频' };
  }

  if (input.dailyQuotaRemaining > 0) {
    return {
      kind: 'daily_quota',
      count: input.dailyQuotaRemaining,
      text: `免${input.dailyQuotaRemaining}`,
    };
  }

  if (input.fishTreats >= PROP_FISH_COST) {
    return {
      kind: 'fish',
      cost: PROP_FISH_COST,
      text: `${PROP_FISH_COST}鱼干`,
    };
  }

  return { kind: 'insufficient_fish', text: '鱼干不足' };
}
