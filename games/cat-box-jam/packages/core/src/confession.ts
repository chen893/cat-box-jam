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
 * 从单步引擎事件批次提炼本局高光瞬间（短句克制，无审讯腔或竞品串台词）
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
    const ev = events[i]!;
    if (ev.type === 'box_sealed') sealedEvents.push(ev);
    else if (ev.type === 'cat_entered_box' && ev.fromSlotIndex !== undefined) {
      slotEnteredEvents.push(ev);
    } else if (ev.type === 'cat_woke_up') wokeEvents.push(ev);
    else if (ev.type === 'paper_bag_revealed') revealedEvents.push(ev);
    else if (ev.type === 'cat_slid_out' && !slidOut) slidOut = ev;
    else if (ev.type === 'cat_blocked_bump' && !bumped) bumped = ev;
  }

  if (sealedEvents.length >= 2) {
    const actorBreed: CatBreedId = slidOut ? slidOut.color : sealedEvents[0]!.color;
    const actorName = BREED_META[actorBreed].name;
    const chainBreed: CatBreedId =
      slotEnteredEvents.length > 0
        ? slotEnteredEvents[0]!.color
        : sealedEvents[1]!.color;
    const chainBreeds: CatBreedId[] = [actorBreed];
    for (let i = 0; i < slotEnteredEvents.length && chainBreeds.length < 4; i++) {
      chainBreeds.push(slotEnteredEvents[i]!.color);
    }
    if (chainBreeds.length === 1) {
      chainBreeds.push(chainBreed);
    }

    return {
      kind: 'double_seal',
      priority: 100 + sealedEvents.length * 5 + slotEnteredEvents.length,
      badgeTag: `一指${sealedEvents.length}连封`,
      headline: `点出${actorName}，连续封满 ${sealedEvents.length} 箱`,
      catReply: '前箱刚合盖，后面几只顺势钻进新箱',
      actorBreed,
      chainBreeds,
      chainCount: slotEnteredEvents.length + (slidOut ? 1 : 0),
    };
  }

  if (wokeEvents.length > 0) {
    const actorBreed: CatBreedId = slidOut
      ? slidOut.color
      : sealedEvents[0]?.color ?? 'orange';
    const byBump = bumped !== null || wokeEvents[0]!.reason === 'bumped';
    const headline = byBump
      ? `轻撞叫醒 ${wokeEvents.length} 只睡猫`
      : `顺路叫醒 ${wokeEvents.length} 只睡猫`;
    const catReply = byBump
      ? '刚睡着就被轻轻碰醒了'
      : '旁边一动静，睡猫立马睁眼';

    return {
      kind: 'wake_chain',
      priority: 70 + wokeEvents.length * 3,
      badgeTag: wokeEvents.length >= 2 ? `连醒 ${wokeEvents.length} 猫` : '叫醒睡猫',
      headline,
      catReply,
      actorBreed,
      chainBreeds: [actorBreed],
      chainCount: wokeEvents.length,
    };
  }

  if (revealedEvents.length > 0) {
    const revealBreed = revealedEvents[0]!.color;
    const revealName = BREED_META[revealBreed].name;
    return {
      kind: 'paper_bag_peek',
      priority: 55 + revealedEvents.length * 2,
      badgeTag: '纸袋探头',
      headline: `清开前路，纸袋里探出${revealName}`,
      catReply: '藏不住了，是我探头啦',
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
    badgeTag: '极限过关',
    headline: '猫垫只剩 1 格，稳稳清场过关',
    catReply: `差一点就满垫，${name}刚好钻进箱`,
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
