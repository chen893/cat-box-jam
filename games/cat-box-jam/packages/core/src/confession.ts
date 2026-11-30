import { BREED_META, type CatBreedId, type GameEvent } from './types.ts';

export type ConfessionKind =
  | 'double_seal'
  | 'clutch_escape'
  | 'wake_chain'
  | 'paper_bag_peek';

export interface MatchConfession {
  kind: ConfessionKind;
  priority: number;
  badgeTag: string;
  headline: string;
  catReply: string;
  actorBreed: CatBreedId;
  chainBreeds: CatBreedId[];
  chainCount: number;
}

/**
 * 从单步引擎事件批次提炼“本局猫的口供”：
 * - 单步双封箱（一指触发多猫回流连封）
 * - 撞臀/路过唤醒睡猫
 * - 牛皮纸盲袋首次探头
 */
export function extractMoveConfession(
  events: readonly GameEvent[]
): MatchConfession | null {
  const sealedEvents: Extract<GameEvent, { type: 'box_sealed' }>[] = [];
  const slotEnteredEvents: Extract<GameEvent, { type: 'cat_entered_box' }>[] = [];
  const wokeEvents: Extract<GameEvent, { type: 'cat_woke_up' }>[] = [];
  const revealedEvents: Extract<GameEvent, { type: 'paper_bag_revealed' }>[] = [];
  let slidOut: Extract<GameEvent, { type: 'cat_slid_out' }> | null = null;
  let bumped: Extract<GameEvent, { type: 'cat_blocked_bump' }> | null = null;

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (ev.type === 'box_sealed') sealedEvents.push(ev);
    else if (ev.type === 'cat_entered_box' && ev.fromSlotIndex !== undefined) {
      slotEnteredEvents.push(ev);
    } else if (ev.type === 'cat_woke_up') wokeEvents.push(ev);
    else if (ev.type === 'paper_bag_revealed') revealedEvents.push(ev);
    else if (ev.type === 'cat_slid_out' && !slidOut) slidOut = ev;
    else if (ev.type === 'cat_blocked_bump' && !bumped) bumped = ev;
  }

  // 1. 最高光：单步连封 2+ 箱（如一指点暹罗封箱，紧接着垫上大橘自动涌入再封一箱）
  if (sealedEvents.length >= 2) {
    const actorBreed: CatBreedId = slidOut ? slidOut.color : sealedEvents[0].color;
    const actorName = BREED_META[actorBreed].name;
    const chainBreed: CatBreedId =
      slotEnteredEvents.length > 0
        ? slotEnteredEvents[0].color
        : sealedEvents[1].color;
    const chainName = BREED_META[chainBreed].name;
    const chainBreeds: CatBreedId[] = [actorBreed];
    for (let i = 0; i < slotEnteredEvents.length && chainBreeds.length < 4; i++) {
      chainBreeds.push(slotEnteredEvents[i].color);
    }
    if (chainBreeds.length === 1) {
      chainBreeds.push(chainBreed);
    }

    const catReply =
      slotEnteredEvents.length >= 2
        ? `${chainName}口供：箱门一开，我们${slotEnteredEvents.length}只自己就上车了`
        : `${chainName}口供：前箱一合，我们顺势把下箱也封了`;

    return {
      kind: 'double_seal',
      priority: 100 + sealedEvents.length * 5 + slotEnteredEvents.length,
      badgeTag: `一指${sealedEvents.length}连封`,
      headline: `站长口供：我只点了一只${actorName}`,
      catReply,
      actorBreed,
      chainBreeds,
      chainCount: slotEnteredEvents.length + (slidOut ? 1 : 0),
    };
  }

  // 2. 撞臀或擦肩唤醒睡猫
  if (wokeEvents.length > 0) {
    const actorBreed: CatBreedId = slidOut ? slidOut.color : 'orange';
    const byBump = bumped !== null || wokeEvents[0].reason === 'bumped';
    const headline = byBump
      ? '站长口供：不小心怼了一下前排猫屁股'
      : `站长口供：只是让${BREED_META[actorBreed].name}从睡猫旁溜过`;
    const catReply =
      wokeEvents.length >= 2
        ? `睡猫口供：谁吵醒本喵的？连惊醒${wokeEvents.length}只！`
        : '睡猫口供：刚梦到小鱼干，就被一屁股顶醒了';

    return {
      kind: 'wake_chain',
      priority: 70 + wokeEvents.length * 3,
      badgeTag: wokeEvents.length >= 2 ? `连环惊醒×${wokeEvents.length}` : '屁股闹钟',
      headline,
      catReply,
      actorBreed,
      chainBreeds: [actorBreed],
      chainCount: wokeEvents.length,
    };
  }

  // 3. 钻纸袋盲猫首次探头亮色
  if (revealedEvents.length > 0) {
    const revealBreed = revealedEvents[0].color;
    const revealName = BREED_META[revealBreed].name;
    return {
      kind: 'paper_bag_peek',
      priority: 55 + revealedEvents.length * 2,
      badgeTag: '盲袋开盒',
      headline: '站长口供：清开前路顺手验了个牛皮纸袋',
      catReply: `${revealName}口供：藏不住了，是我探头啦！`,
      actorBreed: revealBreed,
      chainBreeds: [revealBreed],
      chainCount: revealedEvents.length,
    };
  }

  return null;
}

export function createClutchConfession(
  dominantBreed: CatBreedId
): MatchConfession {
  const name = BREED_META[dominantBreed].name;
  return {
    kind: 'clutch_escape',
    priority: 85,
    badgeTag: '4/5 丝血反杀',
    headline: '站长口供：猫垫都闪红灯了硬是没爆仓',
    catReply: `${name}口供：差一厘米翻车，全靠本喵丝滑钻箱`,
    actorBreed: dominantBreed,
    chainBreeds: [dominantBreed],
    chainCount: 1,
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
