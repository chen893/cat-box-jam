import { BREED_META, type CatBreedId, type GameEvent } from './types.ts';

export type ConfessionKind = 'big_box_seal' | 'startle_flip' | 'clean_clear';

export interface MatchConfession {
  kind: ConfessionKind;
  priority: number;
  badgeTag: string;
  headline: string;
  catReply: string;
  actorBreed: CatBreedId;
}

/**
 * 从单步 2.0 引擎事件批次提炼本局高光瞬间（短句克制，零冗长说教）
 */
export function extractMoveConfession(
  events: readonly GameEvent[]
): MatchConfession | null {
  const sealedEvents: Extract<GameEvent, { type: 'box_sealed' }>[] = [];
  const flippedEvents: Extract<GameEvent, { type: 'cat_startled_flip' }>[] = [];
  let slidOut: Extract<GameEvent, { type: 'cat_slid_out' }> | null = null;

  for (let i = 0; i < events.length; i++) {
    const ev = events[i]!;
    if (ev.type === 'box_sealed') sealedEvents.push(ev);
    else if (ev.type === 'cat_startled_flip') flippedEvents.push(ev);
    else if (ev.type === 'cat_slid_out' && !slidOut) slidOut = ev;
  }

  if (flippedEvents.length > 0) {
    const actorBreed: CatBreedId = slidOut ? slidOut.color : flippedEvents[0]!.color;
    const flippedBreed = flippedEvents[0]!.color;
    return {
      kind: 'startle_flip',
      priority: 95 + flippedEvents.length * 5,
      badgeTag: '一掠吓掉头',
      headline: `${BREED_META[actorBreed].name}路过，吓得${BREED_META[flippedBreed].name}原地掉头`,
      catReply: '哎呀吓我一跳，顺势换个方向溜',
      actorBreed,
    };
  }

  if (sealedEvents.length > 0) {
    const sealed = sealedEvents[0]!;
    if (sealed.capacity >= 4) {
      const name = BREED_META[sealed.color].name;
      return {
        kind: 'big_box_seal',
        priority: 80,
        badgeTag: '4座大箱满发',
        headline: `一口气装满 4 只${name}，大箱封盖发车`,
        catReply: '大箱挤满最暖和啦',
        actorBreed: sealed.color,
      };
    }
  }

  return null;
}

export function createCleanClearConfession(
  dominantBreed: CatBreedId
): MatchConfession {
  const name = BREED_META[dominantBreed].name;
  return {
    kind: 'clean_clear',
    priority: 70,
    badgeTag: '双台巧封箱',
    headline: '零救场稳留台位，全盘顺滑清场',
    catReply: `${name}和小伙伴们都准时发车啦`,
    actorBreed: dominantBreed,
  };
}

export function pickBetterConfession(
  current: MatchConfession | null,
  candidate: MatchConfession | null
): MatchConfession | null {
  if (!candidate) return current;
  if (!current) return candidate;
  return candidate.priority >= current.priority ? candidate : current;
}
