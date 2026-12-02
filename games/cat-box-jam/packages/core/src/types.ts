export type CatBreedId = 'orange' | 'calico' | 'siamese' | 'cow' | 'void';

export type Direction = 'up' | 'down' | 'left' | 'right';

export type CatLength = 2 | 3;

export interface GridCell {
  x: number;
  y: number;
}

export interface BoardCat {
  id: string;
  color: CatBreedId;
  head: GridCell;
  direction: Direction;
  length: CatLength;
  /** Lv.7+ 呼呼睡猫：冒 Zzz 不可直点，被后方猫撞屁股回弹或邻格有猫溜过时惊醒 */
  sleeping: boolean;
  /** Lv.16+ 钻纸袋猫：套牛皮纸袋只露尾，前方阻挡首次清空才探头亮出颜色 */
  paperBag: boolean;
  /** Lv.21+ 胶带封印猫：背贴橙色封箱胶带暂不可点，封满第 1 个纸箱后自动撕开解封 */
  taped?: boolean;
}

export interface TunnelQueuedCat {
  id: string;
  color: CatBreedId;
  length: CatLength;
  sleeping?: boolean;
  paperBag?: boolean;
}

export interface CatTunnel {
  id: string;
  /** 边缘洞口所在网格坐标 */
  pos: GridCell;
  /** 洞口朝向盘面内部的方向 */
  direction: Direction;
  /** 待钻出的猫咪队列（余量 = queue.length） */
  queue: TunnelQueuedCat[];
}

export type BoxCapacity = 2 | 3 | 4;

export interface BoxSpec {
  id: string;
  color: CatBreedId;
  capacity: BoxCapacity;
}

export interface BoxState extends BoxSpec {
  filled: number;
  sealed: boolean;
}

export interface SlotCat {
  id: string;
  color: CatBreedId;
  length: CatLength;
}

export type DifficultyTier = 'breeze' | 'standard' | 'crux';

export interface LevelDefinition {
  id: string;
  levelNumber: number;
  title: string;
  subtitle: string;
  tier: DifficultyTier;
  cols: number;
  rows: number;
  cats: BoardCat[];
  tunnels: CatTunnel[];
  boxes: BoxSpec[];
  /** Lv.4 首触死局提供 1 次首次限免救场 */
  firstDeadEndFreeRevive?: boolean;
  /** Lv.26+ 传送带盲盒视野：仅展示当前与下 1 个纸箱，后续纸箱以 ? 盲盒罩隐藏 */
  blindConveyor?: boolean;
}

export type GameStatus = 'playing' | 'won' | 'lost';

export type ReviveOptionType = 'return_two' | 'magnet';

export interface ReviveOption {
  type: ReviveOptionType;
  label: string;
  description: string;
  isFreeOnce: boolean;
}

export type ContainerSkinId =
  | 'standard_carton'
  | 'torn_shoebox'
  | 'open_laptop'
  | 'air_fryer'
  | 'supermarket_bag'
  | 'felt_nest'
  | 'lucky_pouch';

export interface GameState {
  levelId: string;
  levelNumber: number;
  cols: number;
  rows: number;
  cats: BoardCat[];
  tunnels: CatTunnel[];
  boxes: BoxState[];
  activeBoxIndex: number;
  slots: SlotCat[];
  maxSlots: 5 | 6;
  /** 零额外纵高临时缓冲槽（上限 2 格，仅主动道具「移出 2 猫」写入；不自动入箱，需玩家手动点击同色直飞入箱） */
  bufferSlots: SlotCat[];
  /** 本局已使用「移出 2 猫」次数（单局限用 1 次，独立于死局复活额度） */
  evacuateUsed: number;
  maxEvacuate: number;
  status: GameStatus;
  revivesUsed: number;
  maxRevives: number;
  freeReviveAvailable: boolean;
  freeReviveConsumed: boolean;
  moveCount: number;
  totalCatsCount: number;
  packedCatsCount: number;
  moveHistory: string[];
  blockedTapCoords: GridCell[];
  /** 传送带是否启用盲盒视野（仅预告当前 + 下 1 箱） */
  blindConveyor?: boolean;
}

export type GameEvent =
  | {
      type: 'cat_sleeping_tapped';
      catId: string;
      cell: GridCell;
    }
  | {
      type: 'cat_taped_tapped';
      catId: string;
      cell: GridCell;
    }
  | {
      type: 'cat_tape_peeled';
      catIds: string[];
    }
  | {
      type: 'slots_full_need_match';
      catId: string;
    }
  | {
      type: 'cat_blocked_bump';
      catId: string;
      direction: Direction;
      hitCell: GridCell;
      blockerCatId?: string;
      blockerTunnelId?: string;
      wokeCatIds: string[];
    }
  | {
      type: 'cat_woke_up';
      catId: string;
      reason: 'bumped' | 'adjacent_pass';
    }
  | {
      type: 'cat_slid_out';
      catId: string;
      color: CatBreedId;
      length: CatLength;
      fromCells: GridCell[];
      rayCells: GridCell[];
      direction: Direction;
      destination: 'box' | 'slot';
      slotIndex?: number;
      boxId?: string;
    }
  | {
      type: 'cat_entered_box';
      catId: string;
      boxId: string;
      color: CatBreedId;
      fromSlotIndex?: number;
      filled: number;
      capacity: BoxCapacity;
    }
  | {
      type: 'box_sealed';
      boxId: string;
      color: CatBreedId;
      capacity: BoxCapacity;
      nextBoxId?: string;
    }
  | {
      type: 'tunnel_spawned';
      tunnelId: string;
      cat: BoardCat;
      remaining: number;
    }
  | {
      type: 'paper_bag_revealed';
      catId: string;
      color: CatBreedId;
    }
  | {
      type: 'warning_triggered';
      occupied: number;
      maxSlots: number;
    }
  | {
      type: 'sixth_slot_preunlocked';
    }
  | {
      type: 'tray_evacuated';
      movedCats: SlotCat[];
    }
  | {
      type: 'buffer_cat_entered_box';
      catId: string;
      bufferIndex: number;
      boxId: string;
      color: CatBreedId;
    }
  | {
      type: 'buffer_cat_rejected';
      catId: string;
      bufferIndex: number;
      color: CatBreedId;
    }
  | {
      type: 'move_undone';
    }
  | {
      type: 'revived';
      option: ReviveOptionType;
      revivesUsed: number;
      usedFreeRescue: boolean;
      returnedCats?: BoardCat[];
      magnetCatId?: string;
    }
  | {
      type: 'game_won';
    }
  | {
      type: 'game_lost';
    };

export interface TransitionResult {
  state: GameState;
  changed: boolean;
  events: GameEvent[];
}

export const ALL_BREEDS: readonly CatBreedId[] = [
  'orange',
  'calico',
  'siamese',
  'cow',
  'void',
] as const;

export const BREED_META: Record<
  CatBreedId,
  {
    name: string;
    shortName: string;
    vestHex: string;
    vestDarkHex: string;
    vestIcon: 'fish' | 'paw' | 'yarn' | 'clover' | 'moon';
    furBaseHex: string;
    furAccentHex: string;
    eyeHex: string;
  }
> = {
  orange: {
    name: '大橘',
    shortName: '橘',
    vestHex: '#E87424',
    vestDarkHex: '#B6500E',
    vestIcon: 'fish',
    furBaseHex: '#F6B25E',
    furAccentHex: '#D97B24',
    eyeHex: '#FFF099',
  },
  calico: {
    name: '三花',
    shortName: '花',
    vestHex: '#DE4B68',
    vestDarkHex: '#A62842',
    vestIcon: 'paw',
    furBaseHex: '#FFF7ED',
    furAccentHex: '#E07A38',
    eyeHex: '#FFD97D',
  },
  siamese: {
    name: '暹罗',
    shortName: '暹',
    vestHex: '#2488C2',
    vestDarkHex: '#155B85',
    vestIcon: 'yarn',
    furBaseHex: '#F3E6D3',
    furAccentHex: '#4A362B',
    eyeHex: '#8CE8FF',
  },
  cow: {
    name: '奶牛',
    shortName: '奶',
    vestHex: '#2B9E5A',
    vestDarkHex: '#186B3A',
    vestIcon: 'clover',
    furBaseHex: '#F7F9FB',
    furAccentHex: '#272B33',
    eyeHex: '#B6FF85',
  },
  void: {
    name: '玄猫',
    shortName: '玄',
    vestHex: '#8053B8',
    vestDarkHex: '#532F82',
    vestIcon: 'moon',
    furBaseHex: '#2B2836',
    furAccentHex: '#17151F',
    eyeHex: '#FFE259',
  },
};
