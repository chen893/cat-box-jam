import type { GridCell, ReviveOptionType } from './types.ts';

export const MAX_TELEMETRY_RECORDS = 3;
export const MAX_TELEMETRY_BLOCKED_TAPS = 4;
export const MAX_TELEMETRY_DEAD_END_SEQS = 1;
export const MAX_TELEMETRY_SEQ_STEPS = 10;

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
  const recentRecords = Array.isArray(source.records)
    ? source.records.slice(-MAX_TELEMETRY_RECORDS)
    : [];
  return {
    schemaVersion: 1,
    attemptsByLevel: { ...source.attemptsByLevel },
    records: recentRecords.map((r) => ({
      ...r,
      blockedTapCoords: Array.isArray(r.blockedTapCoords)
        ? r.blockedTapCoords
            .slice(-MAX_TELEMETRY_BLOCKED_TAPS)
            .map((p) => ({ x: p.x, y: p.y }))
        : [],
      deadEndStepSequences: Array.isArray(r.deadEndStepSequences)
        ? r.deadEndStepSequences
            .slice(-MAX_TELEMETRY_DEAD_END_SEQS)
            .map((seq) => (Array.isArray(seq) ? seq.slice(-MAX_TELEMETRY_SEQ_STEPS) : []))
        : [],
      revivesTriggered: Array.isArray(r.revivesTriggered)
        ? r.revivesTriggered.slice(-4)
        : [],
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
    if (this.data.records.length > MAX_TELEMETRY_RECORDS) {
      this.data.records.splice(0, this.data.records.length - MAX_TELEMETRY_RECORDS);
    }
    this.activeAttempt = record;
    return record;
  }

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
    if (this.activeAttempt.blockedTapCoords.length < MAX_TELEMETRY_BLOCKED_TAPS) {
      this.activeAttempt.blockedTapCoords.push({ x: cell.x, y: cell.y });
    }
  }

  recordMoveCount(moveCount: number): void {
    if (!this.activeAttempt) return;
    this.activeAttempt.moveCount = moveCount;
  }

  recordDeadEnd(moveSequence: readonly string[]): void {
    if (!this.activeAttempt) return;
    const seqs = this.activeAttempt.deadEndStepSequences;
    if (seqs.length >= MAX_TELEMETRY_DEAD_END_SEQS) {
      seqs.splice(0, seqs.length - MAX_TELEMETRY_DEAD_END_SEQS + 1);
    }
    seqs.push(moveSequence.slice(-MAX_TELEMETRY_SEQ_STEPS));
  }

  recordRevive(option: ReviveOptionType): void {
    if (!this.activeAttempt) return;
    if (this.activeAttempt.revivesTriggered.length < 4) {
      this.activeAttempt.revivesTriggered.push(option);
    }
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
    return JSON.stringify(this.getData());
  }
}
