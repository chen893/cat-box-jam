import { MAIN_LEVELS } from './levels.ts';

export interface ChallengePayload {
  kind: 'main' | 'daily';
  levelNumber?: number;
  dateSeed?: string;
  mode: 'versus' | 'help';
}

export function encodeChallengeToken(payload: ChallengePayload): string {
  const suffix = payload.mode === 'help' ? 'help' : 'play';
  if (payload.kind === 'daily' && payload.dateSeed) {
    const compactDate = payload.dateSeed.replace(/-/g, '');
    return `D${compactDate}-${suffix}`;
  }
  const lv = Math.max(1, Math.min(MAIN_LEVELS.length, Math.floor(payload.levelNumber ?? 1)));
  return `L${lv}-${suffix}`;
}

export function parseChallengeToken(raw: string): ChallengePayload | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const mainMatch = /^L(\d{1,2})-(help|play)$/i.exec(trimmed);
  if (mainMatch) {
    const lv = Number(mainMatch[1]);
    if (lv < 1 || lv > MAIN_LEVELS.length) return null;
    const tail = mainMatch[2]!.toLowerCase();
    return {
      kind: 'main',
      levelNumber: lv,
      mode: tail === 'help' ? 'help' : 'versus',
    };
  }

  const dailyMatch = /^D(\d{4})(\d{2})(\d{2})-(help|play)$/i.exec(trimmed);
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
    };
  }
  return null;
}

export function buildChallengeShareCopy(
  payload: ChallengePayload,
  shareUrl?: string
): string {
  const label =
    payload.kind === 'daily'
      ? '今日残局'
      : `第 ${payload.levelNumber ?? 1} 关`;
  const lead =
    payload.mode === 'help'
      ? `《猫猫钻纸箱》${label}我卡在这关啦，你也来试试？`
      : `《猫猫钻纸箱》${label}我顺利装完啦，你也来试试？`;
  return shareUrl ? `${lead}\n${shareUrl}` : lead;
}
