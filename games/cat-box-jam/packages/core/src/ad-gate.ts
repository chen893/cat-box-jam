export type AdPlacement =
  | 'revive_return_two'
  | 'revive_magnet'
  | 'preunlock_sixth_slot'
  | 'hint_step'
  | 'undo_move'
  | 'evacuate_two';

export type AdSessionStatus = 'idle' | 'playing' | 'completed' | 'aborted';

export interface AdSessionState {
  status: AdSessionStatus;
  placement: AdPlacement | null;
  durationMs: number;
  elapsedMs: number;
  rewardGranted: boolean;
}

export const DEFAULT_AD_DURATION_MS = 3000;

/**
 * 纯状态模拟激励视频门控器（与 DOM 完全解耦）
 * 核心铁律：中途关闭 (abort) 严禁发奖；必须满 3000ms 且显式 complete 才可发放单次奖励。
 */
export class RewardedAdGate {
  private state: AdSessionState = {
    status: 'idle',
    placement: null,
    durationMs: DEFAULT_AD_DURATION_MS,
    elapsedMs: 0,
    rewardGranted: false,
  };

  getSnapshot(): AdSessionState {
    return { ...this.state };
  }

  start(placement: AdPlacement, durationMs = DEFAULT_AD_DURATION_MS): AdSessionState {
    this.state = {
      status: 'playing',
      placement,
      durationMs: Math.max(100, durationMs),
      elapsedMs: 0,
      rewardGranted: false,
    };
    return this.getSnapshot();
  }

  tick(deltaMs: number): AdSessionState {
    if (this.state.status !== 'playing') {
      return this.getSnapshot();
    }
    const safeDelta = Math.max(0, deltaMs);
    this.state.elapsedMs = Math.min(
      this.state.durationMs,
      this.state.elapsedMs + safeDelta
    );
    return this.getSnapshot();
  }

  canComplete(): boolean {
    return (
      this.state.status === 'playing' &&
      this.state.elapsedMs >= this.state.durationMs &&
      !this.state.rewardGranted
    );
  }

  abort(): { rewarded: false; placement: AdPlacement | null } {
    const placement = this.state.placement;
    if (this.state.status === 'playing') {
      this.state = {
        ...this.state,
        status: 'aborted',
        rewardGranted: false,
      };
    }
    return { rewarded: false, placement };
  }

  complete(): { rewarded: boolean; placement: AdPlacement | null } {
    if (!this.canComplete() || !this.state.placement) {
      return { rewarded: false, placement: this.state.placement };
    }
    const placement = this.state.placement;
    this.state = {
      ...this.state,
      status: 'completed',
      rewardGranted: true,
    };
    return { rewarded: true, placement };
  }

  reset(): void {
    this.state = {
      status: 'idle',
      placement: null,
      durationMs: DEFAULT_AD_DURATION_MS,
      elapsedMs: 0,
      rewardGranted: false,
    };
  }
}
