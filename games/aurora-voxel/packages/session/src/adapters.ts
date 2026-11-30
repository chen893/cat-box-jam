export const VAULT_STORAGE_KEY = 'aurora_voxel_vault_v2';

export interface StorageAdapter {
  /**
   * Read serialized payload by key.
   * MUST return `null` ONLY when the key does not exist yet.
   * MUST throw an Error when storage access fails.
   */
  getItem(key: string): string | null;
  /**
   * Persist serialized payload by key.
   * MUST throw an Error when quota or IO write fails.
   */
  setItem(key: string, value: string): void;
}

export class MemoryStorageAdapter implements StorageAdapter {
  private readonly store = new Map<string, string>();
  throwOnGet: Error | null = null;
  throwOnSet: Error | null = null;
  writeCount = 0;

  constructor(initial?: Record<string, string>) {
    if (initial) {
      const keys = Object.keys(initial);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i]!;
        this.store.set(k, initial[k]!);
      }
    }
  }

  getItem(key: string): string | null {
    if (this.throwOnGet) throw this.throwOnGet;
    const val = this.store.get(key);
    return val === undefined ? null : val;
  }

  setItem(key: string, value: string): void {
    if (this.throwOnSet) throw this.throwOnSet;
    this.writeCount += 1;
    this.store.set(key, value);
  }

  peekRaw(key: string): string | null {
    const val = this.store.get(key);
    return val === undefined ? null : val;
  }
}

export type RewardedAdPlacement =
  | 'emergency_revive'
  | 'reroll_upgrade'
  | 'double_chest_appraisal';

export interface RewardedAdRequest {
  placement: RewardedAdPlacement;
  runId: number;
  targetId: string;
  requestId: string;
}

export interface RewardedAdResult {
  completed: boolean;
  cancelled?: boolean;
  error?: string;
}

export interface RewardedAdAdapter {
  showRewardedAd(req: RewardedAdRequest): Promise<RewardedAdResult>;
}
