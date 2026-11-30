import type { LoungeCatId } from './cat-collection.ts';
import { hashSeed } from './rng.ts';

/** 避开 0/O/1/I 易混字符的 32 进制字母表 */
const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export interface ShareGiftMilestone {
  readonly requiredFriends: number;
  readonly title: string;
  readonly rewardSummary: string;
  readonly reviveTickets: number;
  readonly fishTreats: number;
  readonly unlockBonusContainer: boolean;
  readonly unlockCatId: LoungeCatId | null;
}

export const SHARE_GIFT_MILESTONES: readonly ShareGiftMilestone[] = [
  {
    requiredFriends: 1,
    title: '首单互助盲盒',
    rewardSummary: '免广救场券 ×1 · 小鱼干 ×3',
    reviveTickets: 1,
    fishTreats: 3,
    unlockBonusContainer: false,
    unlockCatId: null,
  },
  {
    requiredFriends: 2,
    title: '双倍惊喜快递箱',
    rewardSummary: '救场券 ×2 · 小鱼干 ×5 · 提前解锁 1 款容器',
    reviveTickets: 2,
    fishTreats: 5,
    unlockBonusContainer: true,
    unlockCatId: null,
  },
  {
    requiredFriends: 3,
    title: '限定招财锦鲤礼盒',
    rewardSummary: '限定主子「招财锦鲤」· 救场券 ×2 · 小鱼干 ×8',
    reviveTickets: 2,
    fishTreats: 8,
    unlockBonusContainer: false,
    unlockCatId: 'lucky_koi',
  },
] as const;

export const MAX_CLAIMED_FRIEND_CODES = 20;

function computeChecksum(body4: string): string {
  const h = hashSeed(`cat-box-jam:mjs-v2:${body4}`);
  const c1 = CODE_ALPHABET[h % CODE_ALPHABET.length]!;
  const c2 = CODE_ALPHABET[Math.floor(h / CODE_ALPHABET.length) % CODE_ALPHABET.length]!;
  return `${c1}${c2}`;
}

export function generateStationCode(seedInput: string): string {
  let h = hashSeed(`station-id:${seedInput}`);
  let body = '';
  for (let i = 0; i < 4; i++) {
    body += CODE_ALPHABET[h % CODE_ALPHABET.length]!;
    h = hashSeed(`${h}:${i}:${seedInput}`);
  }
  return `MJ-${body}-${computeChecksum(body)}`;
}

export function normalizeStationCode(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

  let body = '';
  let check = '';
  if (cleaned.length === 8 && cleaned.slice(0, 2) === 'MJ') {
    body = cleaned.slice(2, 6);
    check = cleaned.slice(6, 8);
  } else if (cleaned.length === 6) {
    body = cleaned.slice(0, 4);
    check = cleaned.slice(4, 6);
  } else {
    return null;
  }

  for (let i = 0; i < body.length; i++) {
    if (CODE_ALPHABET.indexOf(body[i]!) === -1) return null;
  }
  if (computeChecksum(body) !== check) {
    return null;
  }
  return `MJ-${body}-${check}`;
}

export type FriendCodeValidationResult =
  | { ok: true; code: string }
  | {
      ok: false;
      reason: 'invalid_code' | 'self_code' | 'already_claimed' | 'limit_reached';
      message: string;
    };

export function validateFriendGiftRedemption(
  rawInput: string,
  ownStationCode: string,
  claimedFriendCodes: readonly string[]
): FriendCodeValidationResult {
  const normalized = normalizeStationCode(rawInput);
  if (!normalized) {
    return {
      ok: false,
      reason: 'invalid_code',
      message: '单号格式不对哦，请检查好友发来的 MJ-XXXX-XX 快递单号',
    };
  }
  const ownNorm = normalizeStationCode(ownStationCode) ?? ownStationCode.toUpperCase();
  if (normalized === ownNorm) {
    return {
      ok: false,
      reason: 'self_code',
      message: '不能拆自己的快递单号哦，发给好友互换单号就能双双拆礼盒！',
    };
  }
  if (claimedFriendCodes.indexOf(normalized) !== -1) {
    return {
      ok: false,
      reason: 'already_claimed',
      message: '这位好友的快递礼盒已经拆过啦，换位新好友试试吧',
    };
  }
  if (claimedFriendCodes.length >= MAX_CLAIMED_FRIEND_CODES) {
    return {
      ok: false,
      reason: 'limit_reached',
      message: '驿站好友礼盒已满 20 份，感谢你帮喵急送口碑拉满！',
    };
  }
  return { ok: true, code: normalized };
}

export function getRewardForFriendCount(newFriendCount: number): {
  title: string;
  reviveTickets: number;
  fishTreats: number;
  unlockBonusContainer: boolean;
  unlockCatId: LoungeCatId | null;
} {
  for (let i = 0; i < SHARE_GIFT_MILESTONES.length; i++) {
    const m = SHARE_GIFT_MILESTONES[i]!;
    if (m.requiredFriends === newFriendCount) {
      return {
        title: m.title,
        reviveTickets: m.reviveTickets,
        fishTreats: m.fishTreats,
        unlockBonusContainer: m.unlockBonusContainer,
        unlockCatId: m.unlockCatId,
      };
    }
  }
  return {
    title: '好友补给盲盒',
    reviveTickets: 1,
    fishTreats: 3,
    unlockBonusContainer: false,
    unlockCatId: null,
  };
}

export interface ChallengePayload {
  kind: 'main' | 'daily';
  levelNumber?: number;
  dateSeed?: string;
  mode: 'versus' | 'help';
  targetMoves?: number;
}

export function encodeChallengeToken(payload: ChallengePayload): string {
  const suffix =
    payload.mode === 'versus' && payload.targetMoves && payload.targetMoves > 0
      ? String(Math.floor(payload.targetMoves))
      : 'help';
  if (payload.kind === 'daily' && payload.dateSeed) {
    const compactDate = payload.dateSeed.replace(/-/g, '');
    return `D${compactDate}-${suffix}`;
  }
  const lv = Math.max(1, Math.min(60, Math.floor(payload.levelNumber ?? 1)));
  return `L${lv}-${suffix}`;
}

export function parseChallengeToken(raw: string): ChallengePayload | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const mainMatch = /^L(\d{1,2})-(help|\d{1,3})$/i.exec(trimmed);
  if (mainMatch) {
    const lv = Number(mainMatch[1]);
    if (lv < 1 || lv > 60) return null;
    const tail = mainMatch[2]!.toLowerCase();
    return {
      kind: 'main',
      levelNumber: lv,
      mode: tail === 'help' ? 'help' : 'versus',
      targetMoves: tail === 'help' ? undefined : Number(tail),
    };
  }

  const dailyMatch = /^D(\d{4})(\d{2})(\d{2})-(help|\d{1,3})$/i.exec(trimmed);
  if (dailyMatch) {
    const year = Number(dailyMatch[1]);
    const month = Number(dailyMatch[2]);
    const day = Number(dailyMatch[3]);
    if (year < 2020 || year > 2099 || month < 1 || month > 12 || day < 1 || day > 31) {
      return null;
    }
    const cal = new Date(year, month - 1, day);
    if (
      cal.getFullYear() !== year ||
      cal.getMonth() !== month - 1 ||
      cal.getDate() !== day
    ) {
      return null;
    }
    const dateSeed = `${dailyMatch[1]}-${dailyMatch[2]}-${dailyMatch[3]}`;
    const tail = dailyMatch[4]!.toLowerCase();
    return {
      kind: 'daily',
      dateSeed,
      mode: tail === 'help' ? 'help' : 'versus',
      targetMoves: tail === 'help' ? undefined : Number(tail),
    };
  }
  return null;
}

export function buildGiftInviteCopy(stationCode: string, shareUrl?: string): string {
  const tail = shareUrl ? `\n直达拆盒：${shareUrl}` : '';
  return `【猫猫钻纸箱】送你一份喵急送好友盲盒！输入我的驿站单号「${stationCode}」领免广救场券 + 撸猫小鱼干，集满 3 位好友解锁限定「招财锦鲤猫」${tail}`;
}

export function buildChallengeShareCopy(
  payload: ChallengePayload,
  levelTitle: string,
  shareUrl?: string
): string {
  const token = encodeChallengeToken(payload);
  const label =
    payload.kind === 'daily'
      ? `今日残局`
      : `第 ${payload.levelNumber ?? 1} 关「${levelTitle}」`;
  const lead =
    payload.mode === 'help'
      ? `【猫猫钻纸箱 · 求助】我在${label}被五只猫垫卡住了！敢不敢帮我破局？`
      : `【猫猫钻纸箱 · 挑衅】我用 ${payload.targetMoves ?? 0} 步装完${label}，不服来破我纪录！`;
  const tail = shareUrl ? `\n点开直通原盘：${shareUrl}` : `\n挑战码：${token}`;
  return `${lead}${tail}`;
}
