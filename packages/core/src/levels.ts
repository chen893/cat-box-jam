import { VERIFIED_DAILY_POOL } from './daily-pool.ts';
import { hashSeed } from './rng.ts';
import type { LevelDefinition } from './types.ts';

/**
 * 《猫猫钻纸箱》20 关主线题库
 * 全部经由逆向 DAG 防死锁构造 + A* 精确求解器 (100% 可解, 最优峰值占垫 <= 4) + 拟人贪心 Bot 320 局校准生成。
 */
export const MAIN_LEVELS: readonly LevelDefinition[] = [
  {
    "id": "lv-01",
    "levelNumber": 1,
    "title": "初见瓦楞箱",
    "subtitle": "顺着猫头方向轻点，同色直飞入箱",
    "tier": "breeze",
    "cols": 6,
    "rows": 7,
    "cats": [
      {
        "id": "c-1",
        "color": "cow",
        "head": {
          "x": 3,
          "y": 2
        },
        "direction": "left",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-2",
        "color": "calico",
        "head": {
          "x": 2,
          "y": 0
        },
        "direction": "right",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-3",
        "color": "calico",
        "head": {
          "x": 1,
          "y": 5
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-4",
        "color": "siamese",
        "head": {
          "x": 3,
          "y": 3
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-5",
        "color": "cow",
        "head": {
          "x": 4,
          "y": 6
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-6",
        "color": "calico",
        "head": {
          "x": 5,
          "y": 3
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-7",
        "color": "calico",
        "head": {
          "x": 3,
          "y": 4
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-8",
        "color": "calico",
        "head": {
          "x": 5,
          "y": 5
        },
        "direction": "right",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-9",
        "color": "siamese",
        "head": {
          "x": 4,
          "y": 1
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      }
    ],
    "tunnels": [],
    "boxes": [
      {
        "id": "box-1",
        "color": "cow",
        "capacity": 2
      },
      {
        "id": "box-2",
        "color": "calico",
        "capacity": 3
      },
      {
        "id": "box-3",
        "color": "siamese",
        "capacity": 2
      },
      {
        "id": "box-4",
        "color": "calico",
        "capacity": 2
      }
    ]
  },
  {
    "id": "lv-02",
    "levelNumber": 2,
    "title": "长短猫吐司",
    "subtitle": "1×2 与 1×3 混排，不论长短进箱皆占 1 坑",
    "tier": "breeze",
    "cols": 6,
    "rows": 7,
    "cats": [
      {
        "id": "c-1",
        "color": "void",
        "head": {
          "x": 2,
          "y": 2
        },
        "direction": "right",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-2",
        "color": "void",
        "head": {
          "x": 2,
          "y": 6
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-3",
        "color": "cow",
        "head": {
          "x": 2,
          "y": 0
        },
        "direction": "left",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-4",
        "color": "orange",
        "head": {
          "x": 5,
          "y": 5
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-5",
        "color": "orange",
        "head": {
          "x": 4,
          "y": 3
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-6",
        "color": "orange",
        "head": {
          "x": 5,
          "y": 1
        },
        "direction": "right",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-7",
        "color": "void",
        "head": {
          "x": 3,
          "y": 5
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-8",
        "color": "orange",
        "head": {
          "x": 0,
          "y": 3
        },
        "direction": "up",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-9",
        "color": "cow",
        "head": {
          "x": 1,
          "y": 5
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-10",
        "color": "cow",
        "head": {
          "x": 4,
          "y": 6
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      }
    ],
    "tunnels": [],
    "boxes": [
      {
        "id": "box-1",
        "color": "void",
        "capacity": 3
      },
      {
        "id": "box-2",
        "color": "orange",
        "capacity": 2
      },
      {
        "id": "box-3",
        "color": "cow",
        "capacity": 3
      },
      {
        "id": "box-4",
        "color": "orange",
        "capacity": 2
      }
    ]
  },
  {
    "id": "lv-03",
    "levelNumber": 3,
    "title": "猫垫暂存术",
    "subtitle": "先挪开挡路猫暂住猫垫，切勿贪点外圈猫",
    "tier": "standard",
    "cols": 6,
    "rows": 7,
    "cats": [
      {
        "id": "c-1",
        "color": "cow",
        "head": {
          "x": 3,
          "y": 2
        },
        "direction": "right",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-2",
        "color": "cow",
        "head": {
          "x": 1,
          "y": 4
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-3",
        "color": "orange",
        "head": {
          "x": 4,
          "y": 3
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-4",
        "color": "orange",
        "head": {
          "x": 0,
          "y": 3
        },
        "direction": "up",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-5",
        "color": "void",
        "head": {
          "x": 2,
          "y": 5
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-6",
        "color": "void",
        "head": {
          "x": 2,
          "y": 1
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-7",
        "color": "void",
        "head": {
          "x": 3,
          "y": 1
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-8",
        "color": "calico",
        "head": {
          "x": 4,
          "y": 5
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-9",
        "color": "cow",
        "head": {
          "x": 4,
          "y": 0
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-10",
        "color": "calico",
        "head": {
          "x": 3,
          "y": 4
        },
        "direction": "left",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-11",
        "color": "void",
        "head": {
          "x": 5,
          "y": 6
        },
        "direction": "right",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      }
    ],
    "tunnels": [],
    "boxes": [
      {
        "id": "box-1",
        "color": "cow",
        "capacity": 3
      },
      {
        "id": "box-2",
        "color": "orange",
        "capacity": 2
      },
      {
        "id": "box-3",
        "color": "void",
        "capacity": 4
      },
      {
        "id": "box-4",
        "color": "calico",
        "capacity": 2
      }
    ]
  },
  {
    "id": "lv-04",
    "levelNumber": 4,
    "title": "五垫红光试炼",
    "subtitle": "首个高压卡槽局！首次惜败享限免救场特权",
    "tier": "crux",
    "cols": 6,
    "rows": 7,
    "cats": [
      {
        "id": "c-1",
        "color": "void",
        "head": {
          "x": 0,
          "y": 3
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-2",
        "color": "void",
        "head": {
          "x": 5,
          "y": 4
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-3",
        "color": "void",
        "head": {
          "x": 4,
          "y": 2
        },
        "direction": "down",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-4",
        "color": "cow",
        "head": {
          "x": 2,
          "y": 4
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-5",
        "color": "calico",
        "head": {
          "x": 3,
          "y": 2
        },
        "direction": "right",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-6",
        "color": "cow",
        "head": {
          "x": 0,
          "y": 4
        },
        "direction": "up",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-7",
        "color": "cow",
        "head": {
          "x": 1,
          "y": 5
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-8",
        "color": "orange",
        "head": {
          "x": 2,
          "y": 5
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-9",
        "color": "cow",
        "head": {
          "x": 3,
          "y": 0
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-10",
        "color": "orange",
        "head": {
          "x": 3,
          "y": 1
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-11",
        "color": "orange",
        "head": {
          "x": 2,
          "y": 6
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-12",
        "color": "calico",
        "head": {
          "x": 2,
          "y": 3
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      }
    ],
    "tunnels": [],
    "boxes": [
      {
        "id": "box-1",
        "color": "void",
        "capacity": 3
      },
      {
        "id": "box-2",
        "color": "orange",
        "capacity": 3
      },
      {
        "id": "box-3",
        "color": "calico",
        "capacity": 2
      },
      {
        "id": "box-4",
        "color": "cow",
        "capacity": 4
      }
    ],
    "firstDeadEndFreeRevive": true
  },
  {
    "id": "lv-05",
    "levelNumber": 5,
    "title": "连环封箱爽局",
    "subtitle": "攒齐同色一次清垫，听封箱胶带连撕 ASMR",
    "tier": "breeze",
    "cols": 6,
    "rows": 7,
    "cats": [
      {
        "id": "c-1",
        "color": "void",
        "head": {
          "x": 0,
          "y": 5
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-2",
        "color": "void",
        "head": {
          "x": 3,
          "y": 1
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-3",
        "color": "void",
        "head": {
          "x": 3,
          "y": 0
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-4",
        "color": "calico",
        "head": {
          "x": 3,
          "y": 6
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-5",
        "color": "void",
        "head": {
          "x": 4,
          "y": 5
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-6",
        "color": "siamese",
        "head": {
          "x": 3,
          "y": 4
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-7",
        "color": "void",
        "head": {
          "x": 5,
          "y": 3
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-8",
        "color": "calico",
        "head": {
          "x": 4,
          "y": 2
        },
        "direction": "right",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-9",
        "color": "calico",
        "head": {
          "x": 2,
          "y": 3
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-10",
        "color": "calico",
        "head": {
          "x": 5,
          "y": 0
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-11",
        "color": "siamese",
        "head": {
          "x": 2,
          "y": 4
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      }
    ],
    "tunnels": [],
    "boxes": [
      {
        "id": "box-1",
        "color": "void",
        "capacity": 2
      },
      {
        "id": "box-2",
        "color": "calico",
        "capacity": 4
      },
      {
        "id": "box-3",
        "color": "siamese",
        "capacity": 2
      },
      {
        "id": "box-4",
        "color": "void",
        "capacity": 3
      }
    ]
  },
  {
    "id": "lv-06",
    "levelNumber": 6,
    "title": "十字交错猫阵",
    "subtitle": "看清下一箱预告，留足安全缓冲垫位",
    "tier": "standard",
    "cols": 6,
    "rows": 7,
    "cats": [
      {
        "id": "c-1",
        "color": "void",
        "head": {
          "x": 4,
          "y": 6
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-2",
        "color": "void",
        "head": {
          "x": 4,
          "y": 3
        },
        "direction": "down",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-3",
        "color": "siamese",
        "head": {
          "x": 0,
          "y": 1
        },
        "direction": "left",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-4",
        "color": "orange",
        "head": {
          "x": 3,
          "y": 4
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-5",
        "color": "calico",
        "head": {
          "x": 0,
          "y": 5
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-6",
        "color": "calico",
        "head": {
          "x": 2,
          "y": 2
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-7",
        "color": "calico",
        "head": {
          "x": 2,
          "y": 5
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-8",
        "color": "orange",
        "head": {
          "x": 1,
          "y": 6
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-9",
        "color": "orange",
        "head": {
          "x": 3,
          "y": 1
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-10",
        "color": "void",
        "head": {
          "x": 4,
          "y": 0
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-11",
        "color": "siamese",
        "head": {
          "x": 1,
          "y": 3
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-12",
        "color": "orange",
        "head": {
          "x": 5,
          "y": 4
        },
        "direction": "up",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      }
    ],
    "tunnels": [],
    "boxes": [
      {
        "id": "box-1",
        "color": "void",
        "capacity": 3
      },
      {
        "id": "box-2",
        "color": "siamese",
        "capacity": 2
      },
      {
        "id": "box-3",
        "color": "calico",
        "capacity": 3
      },
      {
        "id": "box-4",
        "color": "orange",
        "capacity": 4
      }
    ]
  },
  {
    "id": "lv-07",
    "levelNumber": 7,
    "title": "嘘！呼呼睡猫",
    "subtitle": "新机关：睡猫不可直点，溜过邻格或撞臀惊醒它",
    "tier": "breeze",
    "cols": 6,
    "rows": 7,
    "cats": [
      {
        "id": "c-1",
        "color": "orange",
        "head": {
          "x": 3,
          "y": 4
        },
        "direction": "left",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-2",
        "color": "orange",
        "head": {
          "x": 3,
          "y": 1
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-3",
        "color": "siamese",
        "head": {
          "x": 4,
          "y": 2
        },
        "direction": "down",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-4",
        "color": "siamese",
        "head": {
          "x": 0,
          "y": 2
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-5",
        "color": "orange",
        "head": {
          "x": 2,
          "y": 0
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-6",
        "color": "void",
        "head": {
          "x": 2,
          "y": 1
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-7",
        "color": "orange",
        "head": {
          "x": 2,
          "y": 6
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-8",
        "color": "void",
        "head": {
          "x": 2,
          "y": 3
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-9",
        "color": "siamese",
        "head": {
          "x": 1,
          "y": 2
        },
        "direction": "up",
        "length": 2,
        "sleeping": true,
        "paperBag": false
      },
      {
        "id": "c-10",
        "color": "void",
        "head": {
          "x": 5,
          "y": 3
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      }
    ],
    "tunnels": [],
    "boxes": [
      {
        "id": "box-1",
        "color": "orange",
        "capacity": 2
      },
      {
        "id": "box-2",
        "color": "siamese",
        "capacity": 3
      },
      {
        "id": "box-3",
        "color": "void",
        "capacity": 3
      },
      {
        "id": "box-4",
        "color": "orange",
        "capacity": 2
      }
    ]
  },
  {
    "id": "lv-08",
    "levelNumber": 8,
    "title": "撞臀起床气",
    "subtitle": "故意轻撞前方睡猫屁股，瞬间炸醒不占猫垫",
    "tier": "standard",
    "cols": 6,
    "rows": 7,
    "cats": [
      {
        "id": "c-1",
        "color": "void",
        "head": {
          "x": 1,
          "y": 6
        },
        "direction": "down",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-2",
        "color": "void",
        "head": {
          "x": 1,
          "y": 2
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-3",
        "color": "void",
        "head": {
          "x": 2,
          "y": 4
        },
        "direction": "down",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-4",
        "color": "orange",
        "head": {
          "x": 3,
          "y": 2
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-5",
        "color": "calico",
        "head": {
          "x": 4,
          "y": 4
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-6",
        "color": "orange",
        "head": {
          "x": 5,
          "y": 3
        },
        "direction": "down",
        "length": 2,
        "sleeping": true,
        "paperBag": false
      },
      {
        "id": "c-7",
        "color": "orange",
        "head": {
          "x": 5,
          "y": 1
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-8",
        "color": "siamese",
        "head": {
          "x": 4,
          "y": 1
        },
        "direction": "right",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-9",
        "color": "calico",
        "head": {
          "x": 3,
          "y": 6
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-10",
        "color": "calico",
        "head": {
          "x": 3,
          "y": 3
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-11",
        "color": "orange",
        "head": {
          "x": 4,
          "y": 5
        },
        "direction": "up",
        "length": 2,
        "sleeping": true,
        "paperBag": false
      },
      {
        "id": "c-12",
        "color": "siamese",
        "head": {
          "x": 0,
          "y": 6
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      }
    ],
    "tunnels": [],
    "boxes": [
      {
        "id": "box-1",
        "color": "void",
        "capacity": 3
      },
      {
        "id": "box-2",
        "color": "siamese",
        "capacity": 2
      },
      {
        "id": "box-3",
        "color": "orange",
        "capacity": 4
      },
      {
        "id": "box-4",
        "color": "calico",
        "capacity": 3
      }
    ]
  },
  {
    "id": "lv-09",
    "levelNumber": 9,
    "title": "午睡连环困局",
    "subtitle": "三只睡猫锁住中路，算准唤醒时机再出击",
    "tier": "crux",
    "cols": 6,
    "rows": 7,
    "cats": [
      {
        "id": "c-1",
        "color": "siamese",
        "head": {
          "x": 2,
          "y": 3
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-2",
        "color": "siamese",
        "head": {
          "x": 5,
          "y": 5
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-3",
        "color": "calico",
        "head": {
          "x": 1,
          "y": 2
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-4",
        "color": "calico",
        "head": {
          "x": 3,
          "y": 6
        },
        "direction": "down",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-5",
        "color": "cow",
        "head": {
          "x": 0,
          "y": 4
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-6",
        "color": "calico",
        "head": {
          "x": 4,
          "y": 1
        },
        "direction": "up",
        "length": 2,
        "sleeping": true,
        "paperBag": false
      },
      {
        "id": "c-7",
        "color": "cow",
        "head": {
          "x": 3,
          "y": 3
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-8",
        "color": "void",
        "head": {
          "x": 4,
          "y": 6
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-9",
        "color": "calico",
        "head": {
          "x": 2,
          "y": 5
        },
        "direction": "up",
        "length": 2,
        "sleeping": true,
        "paperBag": false
      },
      {
        "id": "c-10",
        "color": "cow",
        "head": {
          "x": 3,
          "y": 1
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-11",
        "color": "void",
        "head": {
          "x": 4,
          "y": 3
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-12",
        "color": "siamese",
        "head": {
          "x": 1,
          "y": 0
        },
        "direction": "right",
        "length": 2,
        "sleeping": true,
        "paperBag": false
      }
    ],
    "tunnels": [],
    "boxes": [
      {
        "id": "box-1",
        "color": "siamese",
        "capacity": 3
      },
      {
        "id": "box-2",
        "color": "calico",
        "capacity": 4
      },
      {
        "id": "box-3",
        "color": "void",
        "capacity": 2
      },
      {
        "id": "box-4",
        "color": "cow",
        "capacity": 3
      }
    ]
  },
  {
    "id": "lv-10",
    "levelNumber": 10,
    "title": "梦醒入箱时",
    "subtitle": "顺路惊醒熟睡三花，一气呵成清空猫垫",
    "tier": "standard",
    "cols": 6,
    "rows": 7,
    "cats": [
      {
        "id": "c-1",
        "color": "void",
        "head": {
          "x": 5,
          "y": 2
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-2",
        "color": "void",
        "head": {
          "x": 0,
          "y": 3
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-3",
        "color": "cow",
        "head": {
          "x": 0,
          "y": 0
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-4",
        "color": "cow",
        "head": {
          "x": 2,
          "y": 3
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-5",
        "color": "orange",
        "head": {
          "x": 1,
          "y": 2
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-6",
        "color": "orange",
        "head": {
          "x": 4,
          "y": 3
        },
        "direction": "right",
        "length": 2,
        "sleeping": true,
        "paperBag": false
      },
      {
        "id": "c-7",
        "color": "siamese",
        "head": {
          "x": 5,
          "y": 0
        },
        "direction": "right",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-8",
        "color": "orange",
        "head": {
          "x": 4,
          "y": 1
        },
        "direction": "right",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-9",
        "color": "siamese",
        "head": {
          "x": 2,
          "y": 0
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-10",
        "color": "siamese",
        "head": {
          "x": 1,
          "y": 6
        },
        "direction": "down",
        "length": 3,
        "sleeping": true,
        "paperBag": false
      },
      {
        "id": "c-11",
        "color": "cow",
        "head": {
          "x": 3,
          "y": 5
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-12",
        "color": "cow",
        "head": {
          "x": 0,
          "y": 4
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      }
    ],
    "tunnels": [],
    "boxes": [
      {
        "id": "box-1",
        "color": "void",
        "capacity": 2
      },
      {
        "id": "box-2",
        "color": "cow",
        "capacity": 4
      },
      {
        "id": "box-3",
        "color": "siamese",
        "capacity": 3
      },
      {
        "id": "box-4",
        "color": "orange",
        "capacity": 3
      }
    ]
  },
  {
    "id": "lv-11",
    "levelNumber": 11,
    "title": "墙角暗管猫洞",
    "subtitle": "新机关 (7×8)：边缘洞口标余量，前格腾空自动钻猫",
    "tier": "breeze",
    "cols": 7,
    "rows": 8,
    "cats": [
      {
        "id": "c-1",
        "color": "orange",
        "head": {
          "x": 5,
          "y": 4
        },
        "direction": "up",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-2",
        "color": "orange",
        "head": {
          "x": 2,
          "y": 7
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-3",
        "color": "orange",
        "head": {
          "x": 1,
          "y": 0
        },
        "direction": "left",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-4",
        "color": "calico",
        "head": {
          "x": 3,
          "y": 1
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-5",
        "color": "orange",
        "head": {
          "x": 2,
          "y": 1
        },
        "direction": "up",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-6",
        "color": "cow",
        "head": {
          "x": 3,
          "y": 6
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-7",
        "color": "cow",
        "head": {
          "x": 5,
          "y": 7
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-8",
        "color": "cow",
        "head": {
          "x": 0,
          "y": 1
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-9",
        "color": "orange",
        "head": {
          "x": 1,
          "y": 2
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-10",
        "color": "calico",
        "head": {
          "x": 0,
          "y": 5
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-11",
        "color": "cow",
        "head": {
          "x": 1,
          "y": 5
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      }
    ],
    "tunnels": [
      {
        "id": "tunnel-1",
        "pos": {
          "x": 6,
          "y": 4
        },
        "direction": "left",
        "queue": [
          {
            "id": "tc-1-1",
            "color": "cow",
            "length": 2
          }
        ]
      }
    ],
    "boxes": [
      {
        "id": "box-1",
        "color": "orange",
        "capacity": 3
      },
      {
        "id": "box-2",
        "color": "calico",
        "capacity": 2
      },
      {
        "id": "box-3",
        "color": "cow",
        "capacity": 3
      },
      {
        "id": "box-4",
        "color": "orange",
        "capacity": 2
      },
      {
        "id": "box-5",
        "color": "cow",
        "capacity": 2
      }
    ]
  },
  {
    "id": "lv-12",
    "levelNumber": 12,
    "title": "管道排队钻",
    "subtitle": "别急着清洞口！看准箱位再放隧道猫出笼",
    "tier": "standard",
    "cols": 7,
    "rows": 8,
    "cats": [
      {
        "id": "c-1",
        "color": "void",
        "head": {
          "x": 4,
          "y": 1
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-2",
        "color": "void",
        "head": {
          "x": 4,
          "y": 3
        },
        "direction": "up",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-3",
        "color": "void",
        "head": {
          "x": 3,
          "y": 5
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-4",
        "color": "orange",
        "head": {
          "x": 2,
          "y": 2
        },
        "direction": "right",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-5",
        "color": "cow",
        "head": {
          "x": 3,
          "y": 3
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-6",
        "color": "calico",
        "head": {
          "x": 4,
          "y": 6
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-7",
        "color": "calico",
        "head": {
          "x": 0,
          "y": 6
        },
        "direction": "left",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-8",
        "color": "calico",
        "head": {
          "x": 2,
          "y": 7
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-9",
        "color": "cow",
        "head": {
          "x": 1,
          "y": 3
        },
        "direction": "up",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-10",
        "color": "orange",
        "head": {
          "x": 5,
          "y": 6
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-11",
        "color": "cow",
        "head": {
          "x": 5,
          "y": 0
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-12",
        "color": "orange",
        "head": {
          "x": 5,
          "y": 4
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      }
    ],
    "tunnels": [
      {
        "id": "tunnel-1",
        "pos": {
          "x": 6,
          "y": 1
        },
        "direction": "left",
        "queue": [
          {
            "id": "tc-1-1",
            "color": "calico",
            "length": 2
          },
          {
            "id": "tc-1-2",
            "color": "orange",
            "length": 2
          }
        ]
      }
    ],
    "boxes": [
      {
        "id": "box-1",
        "color": "void",
        "capacity": 3
      },
      {
        "id": "box-2",
        "color": "orange",
        "capacity": 4
      },
      {
        "id": "box-3",
        "color": "calico",
        "capacity": 2
      },
      {
        "id": "box-4",
        "color": "cow",
        "capacity": 3
      },
      {
        "id": "box-5",
        "color": "calico",
        "capacity": 2
      }
    ]
  },
  {
    "id": "lv-13",
    "levelNumber": 13,
    "title": "洞口打盹猫",
    "subtitle": "猫隧道 × 呼呼睡猫双机关交汇",
    "tier": "standard",
    "cols": 7,
    "rows": 8,
    "cats": [
      {
        "id": "c-1",
        "color": "calico",
        "head": {
          "x": 5,
          "y": 2
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-2",
        "color": "calico",
        "head": {
          "x": 2,
          "y": 1
        },
        "direction": "left",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-3",
        "color": "calico",
        "head": {
          "x": 6,
          "y": 0
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-4",
        "color": "orange",
        "head": {
          "x": 2,
          "y": 4
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-5",
        "color": "cow",
        "head": {
          "x": 2,
          "y": 5
        },
        "direction": "up",
        "length": 3,
        "sleeping": true,
        "paperBag": false
      },
      {
        "id": "c-6",
        "color": "void",
        "head": {
          "x": 3,
          "y": 5
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-7",
        "color": "calico",
        "head": {
          "x": 4,
          "y": 3
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-8",
        "color": "cow",
        "head": {
          "x": 0,
          "y": 3
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-9",
        "color": "orange",
        "head": {
          "x": 4,
          "y": 6
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-10",
        "color": "void",
        "head": {
          "x": 6,
          "y": 5
        },
        "direction": "up",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-11",
        "color": "cow",
        "head": {
          "x": 3,
          "y": 7
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-12",
        "color": "cow",
        "head": {
          "x": 0,
          "y": 0
        },
        "direction": "left",
        "length": 2,
        "sleeping": true,
        "paperBag": false
      },
      {
        "id": "c-13",
        "color": "void",
        "head": {
          "x": 1,
          "y": 2
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      }
    ],
    "tunnels": [
      {
        "id": "tunnel-1",
        "pos": {
          "x": 5,
          "y": 0
        },
        "direction": "down",
        "queue": [
          {
            "id": "tc-1-1",
            "color": "calico",
            "length": 2
          }
        ]
      }
    ],
    "boxes": [
      {
        "id": "box-1",
        "color": "calico",
        "capacity": 3
      },
      {
        "id": "box-2",
        "color": "orange",
        "capacity": 2
      },
      {
        "id": "box-3",
        "color": "cow",
        "capacity": 4
      },
      {
        "id": "box-4",
        "color": "void",
        "capacity": 3
      },
      {
        "id": "box-5",
        "color": "calico",
        "capacity": 2
      }
    ]
  },
  {
    "id": "lv-14",
    "levelNumber": 14,
    "title": "双洞涌猫潮",
    "subtitle": "五花色齐聚 + 双隧道涌出，步步惊心卡点战",
    "tier": "crux",
    "cols": 7,
    "rows": 8,
    "cats": [
      {
        "id": "c-1",
        "color": "siamese",
        "head": {
          "x": 0,
          "y": 5
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-2",
        "color": "siamese",
        "head": {
          "x": 5,
          "y": 2
        },
        "direction": "up",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-3",
        "color": "siamese",
        "head": {
          "x": 2,
          "y": 5
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-4",
        "color": "void",
        "head": {
          "x": 4,
          "y": 6
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-5",
        "color": "cow",
        "head": {
          "x": 4,
          "y": 0
        },
        "direction": "up",
        "length": 2,
        "sleeping": true,
        "paperBag": false
      },
      {
        "id": "c-6",
        "color": "cow",
        "head": {
          "x": 3,
          "y": 5
        },
        "direction": "left",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-7",
        "color": "calico",
        "head": {
          "x": 2,
          "y": 2
        },
        "direction": "down",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-8",
        "color": "void",
        "head": {
          "x": 5,
          "y": 7
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-9",
        "color": "orange",
        "head": {
          "x": 0,
          "y": 1
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-10",
        "color": "orange",
        "head": {
          "x": 4,
          "y": 2
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-11",
        "color": "calico",
        "head": {
          "x": 3,
          "y": 1
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-12",
        "color": "void",
        "head": {
          "x": 6,
          "y": 5
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-13",
        "color": "cow",
        "head": {
          "x": 6,
          "y": 0
        },
        "direction": "up",
        "length": 2,
        "sleeping": true,
        "paperBag": false
      }
    ],
    "tunnels": [
      {
        "id": "tunnel-1",
        "pos": {
          "x": 1,
          "y": 7
        },
        "direction": "up",
        "queue": [
          {
            "id": "tc-1-1",
            "color": "calico",
            "length": 2
          }
        ]
      },
      {
        "id": "tunnel-2",
        "pos": {
          "x": 6,
          "y": 3
        },
        "direction": "left",
        "queue": [
          {
            "id": "tc-2-1",
            "color": "cow",
            "length": 3
          }
        ]
      }
    ],
    "boxes": [
      {
        "id": "box-1",
        "color": "siamese",
        "capacity": 3
      },
      {
        "id": "box-2",
        "color": "calico",
        "capacity": 3
      },
      {
        "id": "box-3",
        "color": "cow",
        "capacity": 4
      },
      {
        "id": "box-4",
        "color": "orange",
        "capacity": 2
      },
      {
        "id": "box-5",
        "color": "void",
        "capacity": 3
      }
    ]
  },
  {
    "id": "lv-15",
    "levelNumber": 15,
    "title": "顺滑出洞爽局",
    "subtitle": "拨开洞口层层连消，享受丝滑入箱快感",
    "tier": "breeze",
    "cols": 7,
    "rows": 8,
    "cats": [
      {
        "id": "c-1",
        "color": "cow",
        "head": {
          "x": 3,
          "y": 6
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-2",
        "color": "cow",
        "head": {
          "x": 5,
          "y": 1
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-3",
        "color": "orange",
        "head": {
          "x": 6,
          "y": 3
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-4",
        "color": "siamese",
        "head": {
          "x": 6,
          "y": 5
        },
        "direction": "right",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-5",
        "color": "siamese",
        "head": {
          "x": 3,
          "y": 4
        },
        "direction": "down",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-6",
        "color": "siamese",
        "head": {
          "x": 6,
          "y": 0
        },
        "direction": "up",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-7",
        "color": "siamese",
        "head": {
          "x": 6,
          "y": 7
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-8",
        "color": "cow",
        "head": {
          "x": 1,
          "y": 3
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-9",
        "color": "siamese",
        "head": {
          "x": 4,
          "y": 3
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-10",
        "color": "orange",
        "head": {
          "x": 3,
          "y": 1
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-11",
        "color": "cow",
        "head": {
          "x": 0,
          "y": 4
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-12",
        "color": "siamese",
        "head": {
          "x": 1,
          "y": 1
        },
        "direction": "down",
        "length": 2,
        "sleeping": true,
        "paperBag": false
      }
    ],
    "tunnels": [
      {
        "id": "tunnel-1",
        "pos": {
          "x": 2,
          "y": 7
        },
        "direction": "up",
        "queue": [
          {
            "id": "tc-1-1",
            "color": "orange",
            "length": 2
          }
        ]
      }
    ],
    "boxes": [
      {
        "id": "box-1",
        "color": "cow",
        "capacity": 2
      },
      {
        "id": "box-2",
        "color": "orange",
        "capacity": 3
      },
      {
        "id": "box-3",
        "color": "siamese",
        "capacity": 4
      },
      {
        "id": "box-4",
        "color": "cow",
        "capacity": 2
      },
      {
        "id": "box-5",
        "color": "siamese",
        "capacity": 2
      }
    ]
  },
  {
    "id": "lv-16",
    "levelNumber": 16,
    "title": "牛皮纸袋露尾",
    "subtitle": "新机关：套袋猫隐藏花色，前方首次清空才探头亮色",
    "tier": "breeze",
    "cols": 7,
    "rows": 8,
    "cats": [
      {
        "id": "c-1",
        "color": "void",
        "head": {
          "x": 2,
          "y": 5
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-2",
        "color": "void",
        "head": {
          "x": 1,
          "y": 6
        },
        "direction": "left",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-3",
        "color": "void",
        "head": {
          "x": 5,
          "y": 6
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-4",
        "color": "orange",
        "head": {
          "x": 4,
          "y": 3
        },
        "direction": "left",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-5",
        "color": "orange",
        "head": {
          "x": 3,
          "y": 1
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": true
      },
      {
        "id": "c-6",
        "color": "orange",
        "head": {
          "x": 1,
          "y": 0
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-7",
        "color": "orange",
        "head": {
          "x": 5,
          "y": 4
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-8",
        "color": "calico",
        "head": {
          "x": 0,
          "y": 1
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-9",
        "color": "orange",
        "head": {
          "x": 4,
          "y": 7
        },
        "direction": "left",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-10",
        "color": "calico",
        "head": {
          "x": 6,
          "y": 5
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-11",
        "color": "void",
        "head": {
          "x": 1,
          "y": 2
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": true
      },
      {
        "id": "c-12",
        "color": "void",
        "head": {
          "x": 4,
          "y": 4
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      }
    ],
    "tunnels": [],
    "boxes": [
      {
        "id": "box-1",
        "color": "void",
        "capacity": 3
      },
      {
        "id": "box-2",
        "color": "calico",
        "capacity": 2
      },
      {
        "id": "box-3",
        "color": "orange",
        "capacity": 3
      },
      {
        "id": "box-4",
        "color": "void",
        "capacity": 2
      },
      {
        "id": "box-5",
        "color": "orange",
        "capacity": 2
      }
    ]
  },
  {
    "id": "lv-17",
    "levelNumber": 17,
    "title": "盲盒猜猜看",
    "subtitle": "先留空垫再拆纸袋，防备意外花色突袭",
    "tier": "standard",
    "cols": 7,
    "rows": 8,
    "cats": [
      {
        "id": "c-1",
        "color": "cow",
        "head": {
          "x": 0,
          "y": 4
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-2",
        "color": "cow",
        "head": {
          "x": 3,
          "y": 0
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-3",
        "color": "cow",
        "head": {
          "x": 4,
          "y": 5
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-4",
        "color": "siamese",
        "head": {
          "x": 4,
          "y": 2
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-5",
        "color": "siamese",
        "head": {
          "x": 2,
          "y": 5
        },
        "direction": "down",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-6",
        "color": "cow",
        "head": {
          "x": 3,
          "y": 3
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-7",
        "color": "siamese",
        "head": {
          "x": 1,
          "y": 0
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-8",
        "color": "calico",
        "head": {
          "x": 4,
          "y": 3
        },
        "direction": "left",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-9",
        "color": "calico",
        "head": {
          "x": 4,
          "y": 1
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": true
      },
      {
        "id": "c-10",
        "color": "void",
        "head": {
          "x": 3,
          "y": 6
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-11",
        "color": "cow",
        "head": {
          "x": 4,
          "y": 4
        },
        "direction": "left",
        "length": 3,
        "sleeping": false,
        "paperBag": true
      },
      {
        "id": "c-12",
        "color": "siamese",
        "head": {
          "x": 4,
          "y": 6
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-13",
        "color": "calico",
        "head": {
          "x": 5,
          "y": 7
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-14",
        "color": "void",
        "head": {
          "x": 1,
          "y": 6
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": true
      }
    ],
    "tunnels": [],
    "boxes": [
      {
        "id": "box-1",
        "color": "cow",
        "capacity": 3
      },
      {
        "id": "box-2",
        "color": "siamese",
        "capacity": 4
      },
      {
        "id": "box-3",
        "color": "void",
        "capacity": 2
      },
      {
        "id": "box-4",
        "color": "calico",
        "capacity": 3
      },
      {
        "id": "box-5",
        "color": "cow",
        "capacity": 2
      }
    ]
  },
  {
    "id": "lv-18",
    "levelNumber": 18,
    "title": "纸袋与梦境",
    "subtitle": "钻纸袋猫 × 呼呼睡猫，静待前路拨云见日",
    "tier": "standard",
    "cols": 7,
    "rows": 8,
    "cats": [
      {
        "id": "c-1",
        "color": "calico",
        "head": {
          "x": 1,
          "y": 3
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-2",
        "color": "calico",
        "head": {
          "x": 6,
          "y": 3
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-3",
        "color": "calico",
        "head": {
          "x": 0,
          "y": 6
        },
        "direction": "down",
        "length": 3,
        "sleeping": true,
        "paperBag": false
      },
      {
        "id": "c-4",
        "color": "void",
        "head": {
          "x": 5,
          "y": 4
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-5",
        "color": "void",
        "head": {
          "x": 4,
          "y": 6
        },
        "direction": "left",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-6",
        "color": "orange",
        "head": {
          "x": 4,
          "y": 3
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-7",
        "color": "void",
        "head": {
          "x": 2,
          "y": 4
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-8",
        "color": "orange",
        "head": {
          "x": 5,
          "y": 7
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-9",
        "color": "cow",
        "head": {
          "x": 3,
          "y": 5
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": true
      },
      {
        "id": "c-10",
        "color": "cow",
        "head": {
          "x": 4,
          "y": 1
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-11",
        "color": "orange",
        "head": {
          "x": 3,
          "y": 0
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-12",
        "color": "void",
        "head": {
          "x": 6,
          "y": 1
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": true
      },
      {
        "id": "c-13",
        "color": "void",
        "head": {
          "x": 1,
          "y": 0
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-14",
        "color": "cow",
        "head": {
          "x": 1,
          "y": 1
        },
        "direction": "right",
        "length": 2,
        "sleeping": true,
        "paperBag": false
      }
    ],
    "tunnels": [
      {
        "id": "tunnel-1",
        "pos": {
          "x": 0,
          "y": 2
        },
        "direction": "right",
        "queue": [
          {
            "id": "tc-1-1",
            "color": "cow",
            "length": 2
          }
        ]
      }
    ],
    "boxes": [
      {
        "id": "box-1",
        "color": "calico",
        "capacity": 3
      },
      {
        "id": "box-2",
        "color": "void",
        "capacity": 2
      },
      {
        "id": "box-3",
        "color": "cow",
        "capacity": 4
      },
      {
        "id": "box-4",
        "color": "orange",
        "capacity": 3
      },
      {
        "id": "box-5",
        "color": "void",
        "capacity": 3
      }
    ]
  },
  {
    "id": "lv-19",
    "levelNumber": 19,
    "title": "夜仓盲袋奇袭",
    "subtitle": "五大名猫 + 三重机关合围，终章前夜大考",
    "tier": "crux",
    "cols": 7,
    "rows": 8,
    "cats": [
      {
        "id": "c-1",
        "color": "calico",
        "head": {
          "x": 5,
          "y": 3
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-2",
        "color": "calico",
        "head": {
          "x": 3,
          "y": 4
        },
        "direction": "right",
        "length": 3,
        "sleeping": false,
        "paperBag": true
      },
      {
        "id": "c-3",
        "color": "calico",
        "head": {
          "x": 3,
          "y": 2
        },
        "direction": "down",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-4",
        "color": "void",
        "head": {
          "x": 1,
          "y": 2
        },
        "direction": "down",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-5",
        "color": "siamese",
        "head": {
          "x": 5,
          "y": 5
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-6",
        "color": "orange",
        "head": {
          "x": 2,
          "y": 7
        },
        "direction": "down",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-7",
        "color": "siamese",
        "head": {
          "x": 2,
          "y": 1
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-8",
        "color": "void",
        "head": {
          "x": 0,
          "y": 7
        },
        "direction": "down",
        "length": 3,
        "sleeping": true,
        "paperBag": false
      },
      {
        "id": "c-9",
        "color": "orange",
        "head": {
          "x": 4,
          "y": 7
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": true
      },
      {
        "id": "c-10",
        "color": "cow",
        "head": {
          "x": 4,
          "y": 1
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-11",
        "color": "siamese",
        "head": {
          "x": 4,
          "y": 6
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": true
      },
      {
        "id": "c-12",
        "color": "siamese",
        "head": {
          "x": 0,
          "y": 2
        },
        "direction": "down",
        "length": 2,
        "sleeping": true,
        "paperBag": false
      },
      {
        "id": "c-13",
        "color": "orange",
        "head": {
          "x": 6,
          "y": 0
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-14",
        "color": "cow",
        "head": {
          "x": 6,
          "y": 6
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      }
    ],
    "tunnels": [
      {
        "id": "tunnel-1",
        "pos": {
          "x": 6,
          "y": 3
        },
        "direction": "left",
        "queue": [
          {
            "id": "tc-1-1",
            "color": "cow",
            "length": 2
          }
        ]
      }
    ],
    "boxes": [
      {
        "id": "box-1",
        "color": "calico",
        "capacity": 3
      },
      {
        "id": "box-2",
        "color": "siamese",
        "capacity": 4
      },
      {
        "id": "box-3",
        "color": "void",
        "capacity": 2
      },
      {
        "id": "box-4",
        "color": "orange",
        "capacity": 3
      },
      {
        "id": "box-5",
        "color": "cow",
        "capacity": 3
      }
    ]
  },
  {
    "id": "lv-20",
    "levelNumber": 20,
    "title": "猫快递总仓满贯",
    "subtitle": "终极压轴残局！全机关集结，赢取金牌铲屎官面单",
    "tier": "crux",
    "cols": 7,
    "rows": 8,
    "cats": [
      {
        "id": "c-1",
        "color": "calico",
        "head": {
          "x": 1,
          "y": 5
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-2",
        "color": "calico",
        "head": {
          "x": 2,
          "y": 3
        },
        "direction": "down",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-3",
        "color": "calico",
        "head": {
          "x": 0,
          "y": 7
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-4",
        "color": "calico",
        "head": {
          "x": 4,
          "y": 5
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-5",
        "color": "cow",
        "head": {
          "x": 3,
          "y": 6
        },
        "direction": "left",
        "length": 2,
        "sleeping": false,
        "paperBag": true
      },
      {
        "id": "c-6",
        "color": "orange",
        "head": {
          "x": 3,
          "y": 2
        },
        "direction": "left",
        "length": 2,
        "sleeping": true,
        "paperBag": false
      },
      {
        "id": "c-7",
        "color": "orange",
        "head": {
          "x": 5,
          "y": 2
        },
        "direction": "down",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-8",
        "color": "siamese",
        "head": {
          "x": 5,
          "y": 0
        },
        "direction": "right",
        "length": 3,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-9",
        "color": "orange",
        "head": {
          "x": 6,
          "y": 6
        },
        "direction": "down",
        "length": 3,
        "sleeping": true,
        "paperBag": false
      },
      {
        "id": "c-10",
        "color": "void",
        "head": {
          "x": 6,
          "y": 1
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-11",
        "color": "orange",
        "head": {
          "x": 4,
          "y": 4
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": true
      },
      {
        "id": "c-12",
        "color": "cow",
        "head": {
          "x": 4,
          "y": 1
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": true
      },
      {
        "id": "c-13",
        "color": "void",
        "head": {
          "x": 0,
          "y": 0
        },
        "direction": "up",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      },
      {
        "id": "c-14",
        "color": "siamese",
        "head": {
          "x": 4,
          "y": 7
        },
        "direction": "right",
        "length": 2,
        "sleeping": false,
        "paperBag": false
      }
    ],
    "tunnels": [
      {
        "id": "tunnel-1",
        "pos": {
          "x": 1,
          "y": 7
        },
        "direction": "up",
        "queue": [
          {
            "id": "tc-1-1",
            "color": "void",
            "length": 2
          }
        ]
      },
      {
        "id": "tunnel-2",
        "pos": {
          "x": 0,
          "y": 3
        },
        "direction": "right",
        "queue": [
          {
            "id": "tc-2-1",
            "color": "cow",
            "length": 2
          }
        ]
      }
    ],
    "boxes": [
      {
        "id": "box-1",
        "color": "calico",
        "capacity": 4
      },
      {
        "id": "box-2",
        "color": "cow",
        "capacity": 3
      },
      {
        "id": "box-3",
        "color": "siamese",
        "capacity": 2
      },
      {
        "id": "box-4",
        "color": "orange",
        "capacity": 4
      },
      {
        "id": "box-5",
        "color": "void",
        "capacity": 3
      }
    ]
  }
];

export function cloneLevelDefinition(level: LevelDefinition): LevelDefinition {
  return {
    ...level,
    cats: level.cats.map((c) => ({
      ...c,
      head: { ...c.head },
    })),
    tunnels: level.tunnels.map((t) => ({
      ...t,
      pos: { ...t.pos },
      queue: t.queue.map((q) => ({ ...q })),
    })),
    boxes: level.boxes.map((b) => ({ ...b })),
  };
}

export function getMainLevel(levelNumber: number): LevelDefinition {
  const found = MAIN_LEVELS.find((l) => l.levelNumber === levelNumber);
  if (!found) {
    throw new Error(`Main level ${levelNumber} not found`);
  }
  return cloneLevelDefinition(found);
}

export function getDailyLevel(dateSeed: string): LevelDefinition {
  const exact = VERIFIED_DAILY_POOL.find((entry) => entry.seed === dateSeed);
  const picked =
    exact ??
    VERIFIED_DAILY_POOL[hashSeed(`daily-pool:${dateSeed}`) % VERIFIED_DAILY_POOL.length]!;
  const cloned = cloneLevelDefinition(picked.level);
  cloned.id = `daily-${dateSeed}`;
  cloned.title = `每日残局 · ${dateSeed}`;
  return cloned;
}

export function formatLocalDateSeed(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
