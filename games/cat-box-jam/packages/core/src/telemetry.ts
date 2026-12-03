import type { GridCell, ReviveOptionType } from './types.ts';

export interface LevelAttemptTelemetry {
  levelId: string;
  attemptIndex: number;
  startedAtIso: string;
  endedAtIso?: string;
  outcome: 'in_progress' | 'won' | 'lost' | 'abandoned';
  moveCount: number;
  blockedTapCoords: GridCell[];
  deadEndStepSequences: string[][];
  revivesTriggered: ReviveOptionType[];
  adAbortsCount: number;
}

export interface TelemetryStoreData {
  schemaVersion: 1;
  attemptsByLevel: Record<string, number>;
  records: LevelAttemptTelemetry[];
}

function cloneTelemetryData(source: TelemetryStoreData): TelemetryStoreData {
  return {
    schemaVersion: source.schemaVersion,
    attemptsByLevel: { ...source.attemptsByLevel },
    records: source.records.map((r) => ({
      ...r,
      blockedTapCoords: r.blockedTapCoords.map((p) => ({ x: p.x, y: p.y })),
      deadEndStepSequences: r.deadEndStepSequences.map((seq) => [...seq]),
      revivesTriggered: [...r.revivesTriggered],
    })),
  };
}

export class TelemetryRecorder {
  private data: TelemetryStoreData;
  private activeAttempt: LevelAttemptTelemetry | null = null;

  constructor(initial?: TelemetryStoreData) {
    this.data = initial
      ? cloneTelemetryData(initial)
      : {
          schemaVersion: 1,
          attemptsByLevel: {},
          records: [],
        };
  }

  startAttempt(levelId: string, nowIso = new Date().toISOString()): LevelAttemptTelemetry {
    if (this.activeAttempt && this.activeAttempt.outcome === 'in_progress') {
      this.activeAttempt.outcome = 'abandoned';
      this.activeAttempt.endedAtIso = nowIso;
    }

    const nextCount = (this.data.attemptsByLevel[levelId] ?? 0) + 1;
    this.data.attemptsByLevel[levelId] = nextCount;

    const record: LevelAttemptTelemetry = {
      levelId,
      attemptIndex: nextCount,
      startedAtIso: nowIso,
      outcome: 'in_progress',
      moveCount: 0,
      blockedTapCoords: [],
      deadEndStepSequences: [],
      revivesTriggered: [],
      adAbortsCount: 0,
    };

    this.data.records.push(record);
    // 控制本地存储体积上限，保留最近 200 条完整诊断记录
    if (this.data.records.length > 200) {
      this.data.records.splice(0, this.data.records.length - 200);
    }
    this.activeAttempt = record;
    return record;
  }

  /**
   * 刷新恢复进行中的残局时，重新绑定最近一条同关卡 in_progress 记录，避免刷新后续步数与结算脱钩
   */
  resumeAttempt(levelId: string, nowIso = new Date().toISOString()): LevelAttemptTelemetry {
    for (let i = this.data.records.length - 1; i >= 0; i--) {
      const rec = this.data.records[i]!;
      if (rec.levelId === levelId && rec.outcome === 'in_progress') {
        this.activeAttempt = rec;
        return rec;
      }
    }
    return this.startAttempt(levelId, nowIso);
  }

  recordBlockedTap(cell: GridCell): void {
    if (!this.activeAttempt) return;
    if (this.activeAttempt.blockedTapCoords.length < 32) {
      this.activeAttempt.blockedTapCoords.push({ x: cell.x, y: cell.y });
    }
  }

  recordMoveCount(moveCount: number): void {
    if (!this.activeAttempt) return;
    this.activeAttempt.moveCount = moveCount;
  }

  recordDeadEnd(moveSequence: readonly string[]): void {
    if (!this.activeAttempt) return;
    this.activeAttempt.deadEndStepSequences.push([...moveSequence]);
  }

  recordRevive(option: ReviveOptionType): void {
    if (!this.activeAttempt) return;
    this.activeAttempt.revivesTriggered.push(option);
  }

  recordAdAbort(): void {
    if (!this.activeAttempt) return;
    this.activeAttempt.adAbortsCount += 1;
  }

  finishAttempt(
    outcome: 'won' | 'lost' | 'abandoned',
    moveCount: number,
    nowIso = new Date().toISOString()
  ): void {
    if (!this.activeAttempt) return;
    this.activeAttempt.outcome = outcome;
    this.activeAttempt.moveCount = moveCount;
    this.activeAttempt.endedAtIso = nowIso;
  }

  getAttemptCount(levelId: string): number {
    return this.data.attemptsByLevel[levelId] ?? 0;
  }

  getData(): TelemetryStoreData {
    return cloneTelemetryData(this.data);
  }

  exportJson(): string {
    return JSON.stringify(this.data, null, 2);
  }
}
