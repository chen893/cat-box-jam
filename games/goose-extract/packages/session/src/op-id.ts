/**
 * Pure ES2017 rolling-window operation ID generator (LL-015 / P1-01).
 *
 * Guarantees:
 * - Rapid double-taps on the same action within `windowMs` (default 320ms) return
 *   the exact same `opId`, regardless of modulo bucket boundaries (e.g. 959ms vs 960ms).
 * - Distinct sessions with distinct `sessionNonce` values (or advancing `nextRunSeq`)
 *   never collide with persisted `appliedOpIds` after a cold restart.
 */
export interface RollingOpIdGenerator {
  next(actionKey: string, nowMs: number): string;
  reset(): void;
}

interface ActionBucket {
  opId: string;
  lastIssuedMs: number;
}

export function createRollingOpIdGenerator(
  sessionNonce: string,
  windowMs = 320,
): RollingOpIdGenerator {
  const safeNonce = sessionNonce.trim().length > 0 ? sessionNonce.trim() : 's0';
  const safeWindowMs = windowMs > 0 ? windowMs : 320;
  let seq = 0;
  const recent = new Map<string, ActionBucket>();

  return {
    next(actionKey: string, nowMs: number): string {
      const normalizedNow = Number.isFinite(nowMs) ? nowMs : 0;
      const prev = recent.get(actionKey);
      if (prev && normalizedNow >= prev.lastIssuedMs && normalizedNow - prev.lastIssuedMs < safeWindowMs) {
        return prev.opId;
      }
      seq += 1;
      const opId = `op_${safeNonce}_${seq}_${actionKey}`;
      recent.set(actionKey, {
        opId,
        lastIssuedMs: normalizedNow,
      });
      return opId;
    },
    reset(): void {
      recent.clear();
    },
  };
}
