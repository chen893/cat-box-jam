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
  /** 第 3 章起专题机关：胆小闪电猫（有猫沿逃逸路径从其上下左右邻格掠过时，原地 180° 掉头） */
  timid?: boolean;
}

export type BoxCapacity = 2 | 4;

export interface BoxSpec {
  id: string;
  color: CatBreedId;
  capacity: BoxCapacity;
}

export interface BoxState extends BoxSpec {
  filled: number;
}

export type DifficultyTier = 'breeze' | 'standard' | 'crux';

export interface LevelDefinition {
  id: string;
  levelNumber: number;
  title: string;
  tier: DifficultyTier;
  cols: number;
  rows: number;
  cats: BoardCat[];
  boxes: BoxSpec[];
  /** 首个卡点关首触堵车时提供 1 次免费扩台体验 */
  firstDeadEndFreeRevive?: boolean;
}

export type GameStatus = 'playing' | 'won' | 'lost';

export type ReviveOptionType = 'expand_dock';

export interface ReviveOption {
  type: ReviveOptionType;
  label: string;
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
  /** 当前打包台上的活跃纸箱（最多 maxDocks 个） */
  docks: BoxState[];
  /** 打包台位上限：默认 2 个，单局可通过救场临时扩至 3 个 */
  maxDocks: 2 | 3;
  /** 顶部可选候选纸箱（最多 3 个，按原位从 reserve 补位） */
  candidates: BoxState[];
  /** 100% 明牌可查的后续待补纸箱队列 */
  reserve: BoxState[];
  status: GameStatus;
  revivesUsed: number;
  maxRevives: number;
  freeReviveAvailable: boolean;
  freeReviveConsumed: boolean;
  moveCount: number;
  totalBoxesCount: number;
  totalCatsCount: number;
  packedCatsCount: number;
  moveHistory: string[];
}

export type GameEvent =
  | {
      type: 'box_opened';
      boxId: string;
      candidateIndex: number;
      dockIndex: number;
      color: CatBreedId;
      capacity: BoxCapacity;
    }
  | {
      type: 'docks_full_rejected';
      candidateIndex: number;
    }
  | {
      type: 'cat_need_box';
      catId: string;
      color: CatBreedId;
      cell: GridCell;
    }
  | {
      type: 'cat_blocked_bump';
      catId: string;
      direction: Direction;
      hitCell: GridCell;
      blockerCatId?: string;
    }
  | {
      type: 'cat_slid_out';
      catId: string;
      color: CatBreedId;
      length: CatLength;
      fromCells: GridCell[];
      rayCells: GridCell[];
      direction: Direction;
      dockIndex: number;
      boxId: string;
    }
  | {
      type: 'cat_entered_box';
      catId: string;
      boxId: string;
      dockIndex: number;
      color: CatBreedId;
      filled: number;
      capacity: BoxCapacity;
    }
  | {
      type: 'box_sealed';
      boxId: string;
      dockIndex: number;
      color: CatBreedId;
      capacity: BoxCapacity;
    }
  | {
      type: 'cat_startled_flip';
      catId: string;
      color: CatBreedId;
      newHead: GridCell;
      newDirection: Direction;
    }
  | {
      type: 'move_undone';
      mode: 'step' | 'box';
    }
  | {
      type: 'revived';
      option: ReviveOptionType;
      revivesUsed: number;
      usedFreeRescue: boolean;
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
