import type { LevelDefinition } from './types.ts';

export interface VerifiedDailyPoolEntry {
  seed: string;
  level: LevelDefinition;
}

/**
 * 构建期预验的 12 道每日残局题池（全部通过 A* 精确求解与 320 局拟人贪心胜率检验）
 * 运行时 0ms 确定性按日期选题，彻底消除主线程同步生关卡顿与抛错风险。
 */
export const VERIFIED_DAILY_POOL: readonly VerifiedDailyPoolEntry[] = [
  {
    "seed": "2026-11-26",
    "level": {
      "id": "daily-2026-11-26",
      "levelNumber": 0,
      "title": "每日残局 · 2026-11-26",
      "subtitle": "睡猫 × 猫隧道 × 牛皮纸袋全机关残局试炼",
      "tier": "standard",
      "cols": 7,
      "rows": 8,
      "cats": [
        {
          "id": "c-1",
          "color": "calico",
          "head": {
            "x": 3,
            "y": 5
          },
          "direction": "right",
          "length": 3,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-2",
          "color": "calico",
          "head": {
            "x": 1,
            "y": 7
          },
          "direction": "left",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-3",
          "color": "calico",
          "head": {
            "x": 2,
            "y": 0
          },
          "direction": "up",
          "length": 3,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-4",
          "color": "cow",
          "head": {
            "x": 1,
            "y": 2
          },
          "direction": "down",
          "length": 3,
          "sleeping": false,
          "paperBag": true
        },
        {
          "id": "c-5",
          "color": "void",
          "head": {
            "x": 5,
            "y": 0
          },
          "direction": "left",
          "length": 2,
          "sleeping": false,
          "paperBag": true
        },
        {
          "id": "c-6",
          "color": "siamese",
          "head": {
            "x": 5,
            "y": 2
          },
          "direction": "left",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-7",
          "color": "siamese",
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
          "id": "c-8",
          "color": "void",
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
          "id": "c-9",
          "color": "calico",
          "head": {
            "x": 5,
            "y": 4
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
            "x": 5,
            "y": 1
          },
          "direction": "left",
          "length": 2,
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
          "direction": "up",
          "length": 2,
          "sleeping": true,
          "paperBag": false
        },
        {
          "id": "c-12",
          "color": "void",
          "head": {
            "x": 6,
            "y": 6
          },
          "direction": "up",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-13",
          "color": "siamese",
          "head": {
            "x": 4,
            "y": 7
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
            "x": 3,
            "y": 7
          },
          "direction": "up",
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
          "color": "cow",
          "capacity": 2
        },
        {
          "id": "box-3",
          "color": "void",
          "capacity": 4
        },
        {
          "id": "box-4",
          "color": "siamese",
          "capacity": 3
        },
        {
          "id": "box-5",
          "color": "calico",
          "capacity": 2
        }
      ]
    }
  },
  {
    "seed": "2026-11-27",
    "level": {
      "id": "daily-2026-11-27",
      "levelNumber": 0,
      "title": "每日残局 · 2026-11-27",
      "subtitle": "睡猫 × 猫隧道 × 牛皮纸袋全机关残局试炼",
      "tier": "standard",
      "cols": 7,
      "rows": 8,
      "cats": [
        {
          "id": "c-1",
          "color": "calico",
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
          "id": "c-2",
          "color": "calico",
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
          "id": "c-3",
          "color": "calico",
          "head": {
            "x": 2,
            "y": 4
          },
          "direction": "down",
          "length": 2,
          "sleeping": true,
          "paperBag": false
        },
        {
          "id": "c-4",
          "color": "cow",
          "head": {
            "x": 4,
            "y": 4
          },
          "direction": "left",
          "length": 3,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-5",
          "color": "void",
          "head": {
            "x": 4,
            "y": 1
          },
          "direction": "left",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-6",
          "color": "cow",
          "head": {
            "x": 5,
            "y": 5
          },
          "direction": "left",
          "length": 2,
          "sleeping": true,
          "paperBag": false
        },
        {
          "id": "c-7",
          "color": "siamese",
          "head": {
            "x": 6,
            "y": 3
          },
          "direction": "down",
          "length": 3,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-8",
          "color": "siamese",
          "head": {
            "x": 4,
            "y": 3
          },
          "direction": "left",
          "length": 2,
          "sleeping": false,
          "paperBag": true
        },
        {
          "id": "c-9",
          "color": "cow",
          "head": {
            "x": 5,
            "y": 2
          },
          "direction": "right",
          "length": 3,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-10",
          "color": "void",
          "head": {
            "x": 5,
            "y": 6
          },
          "direction": "up",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-11",
          "color": "void",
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
          "id": "c-12",
          "color": "void",
          "head": {
            "x": 3,
            "y": 6
          },
          "direction": "up",
          "length": 2,
          "sleeping": false,
          "paperBag": true
        },
        {
          "id": "c-13",
          "color": "siamese",
          "head": {
            "x": 0,
            "y": 6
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
            "x": 1,
            "y": 7
          },
          "direction": "up",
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
          "color": "cow",
          "capacity": 2
        },
        {
          "id": "box-3",
          "color": "void",
          "capacity": 4
        },
        {
          "id": "box-4",
          "color": "siamese",
          "capacity": 3
        },
        {
          "id": "box-5",
          "color": "cow",
          "capacity": 2
        }
      ]
    }
  },
  {
    "seed": "2026-11-28",
    "level": {
      "id": "daily-2026-11-28",
      "levelNumber": 0,
      "title": "每日残局 · 2026-11-28",
      "subtitle": "睡猫 × 猫隧道 × 牛皮纸袋全机关残局试炼",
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
          "direction": "up",
          "length": 3,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-2",
          "color": "calico",
          "head": {
            "x": 1,
            "y": 6
          },
          "direction": "up",
          "length": 2,
          "sleeping": false,
          "paperBag": true
        },
        {
          "id": "c-3",
          "color": "calico",
          "head": {
            "x": 2,
            "y": 6
          },
          "direction": "left",
          "length": 2,
          "sleeping": true,
          "paperBag": false
        },
        {
          "id": "c-4",
          "color": "void",
          "head": {
            "x": 2,
            "y": 7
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
          "color": "calico",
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
          "id": "c-7",
          "color": "siamese",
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
          "color": "orange",
          "head": {
            "x": 2,
            "y": 2
          },
          "direction": "up",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-9",
          "color": "siamese",
          "head": {
            "x": 6,
            "y": 3
          },
          "direction": "down",
          "length": 3,
          "sleeping": false,
          "paperBag": true
        },
        {
          "id": "c-10",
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
          "id": "c-11",
          "color": "orange",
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
          "id": "c-12",
          "color": "void",
          "head": {
            "x": 5,
            "y": 0
          },
          "direction": "left",
          "length": 2,
          "sleeping": true,
          "paperBag": false
        },
        {
          "id": "c-13",
          "color": "siamese",
          "head": {
            "x": 2,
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
            "x": 0,
            "y": 5
          },
          "direction": "right",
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
          "color": "orange",
          "capacity": 4
        },
        {
          "id": "box-4",
          "color": "siamese",
          "capacity": 3
        },
        {
          "id": "box-5",
          "color": "calico",
          "capacity": 2
        }
      ]
    }
  },
  {
    "seed": "pool-01",
    "level": {
      "id": "daily-pool-01",
      "levelNumber": 0,
      "title": "每日残局 · pool-01",
      "subtitle": "睡猫 × 猫隧道 × 牛皮纸袋全机关残局试炼",
      "tier": "standard",
      "cols": 7,
      "rows": 8,
      "cats": [
        {
          "id": "c-1",
          "color": "siamese",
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
          "id": "c-2",
          "color": "siamese",
          "head": {
            "x": 2,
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
            "x": 4,
            "y": 2
          },
          "direction": "up",
          "length": 3,
          "sleeping": true,
          "paperBag": false
        },
        {
          "id": "c-4",
          "color": "calico",
          "head": {
            "x": 4,
            "y": 5
          },
          "direction": "up",
          "length": 3,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-5",
          "color": "cow",
          "head": {
            "x": 1,
            "y": 3
          },
          "direction": "right",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-6",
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
          "id": "c-7",
          "color": "calico",
          "head": {
            "x": 5,
            "y": 5
          },
          "direction": "left",
          "length": 2,
          "sleeping": true,
          "paperBag": false
        },
        {
          "id": "c-8",
          "color": "void",
          "head": {
            "x": 0,
            "y": 6
          },
          "direction": "up",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-9",
          "color": "void",
          "head": {
            "x": 5,
            "y": 2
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
            "x": 2,
            "y": 6
          },
          "direction": "left",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-11",
          "color": "void",
          "head": {
            "x": 5,
            "y": 4
          },
          "direction": "left",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-12",
          "color": "cow",
          "head": {
            "x": 5,
            "y": 6
          },
          "direction": "left",
          "length": 2,
          "sleeping": false,
          "paperBag": true
        },
        {
          "id": "c-13",
          "color": "void",
          "head": {
            "x": 5,
            "y": 7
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
              "color": "void",
              "length": 2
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
          "capacity": 2
        },
        {
          "id": "box-3",
          "color": "void",
          "capacity": 4
        },
        {
          "id": "box-4",
          "color": "cow",
          "capacity": 3
        },
        {
          "id": "box-5",
          "color": "void",
          "capacity": 2
        }
      ]
    }
  },
  {
    "seed": "pool-02",
    "level": {
      "id": "daily-pool-02",
      "levelNumber": 0,
      "title": "每日残局 · pool-02",
      "subtitle": "睡猫 × 猫隧道 × 牛皮纸袋全机关残局试炼",
      "tier": "standard",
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
            "x": 4,
            "y": 2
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
            "x": 2,
            "y": 0
          },
          "direction": "right",
          "length": 3,
          "sleeping": false,
          "paperBag": true
        },
        {
          "id": "c-4",
          "color": "siamese",
          "head": {
            "x": 0,
            "y": 4
          },
          "direction": "up",
          "length": 2,
          "sleeping": false,
          "paperBag": true
        },
        {
          "id": "c-5",
          "color": "void",
          "head": {
            "x": 0,
            "y": 6
          },
          "direction": "up",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-6",
          "color": "void",
          "head": {
            "x": 2,
            "y": 5
          },
          "direction": "up",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-7",
          "color": "orange",
          "head": {
            "x": 5,
            "y": 5
          },
          "direction": "up",
          "length": 3,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-8",
          "color": "void",
          "head": {
            "x": 1,
            "y": 7
          },
          "direction": "left",
          "length": 3,
          "sleeping": true,
          "paperBag": false
        },
        {
          "id": "c-9",
          "color": "orange",
          "head": {
            "x": 3,
            "y": 4
          },
          "direction": "up",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-10",
          "color": "siamese",
          "head": {
            "x": 1,
            "y": 2
          },
          "direction": "down",
          "length": 2,
          "sleeping": true,
          "paperBag": false
        },
        {
          "id": "c-11",
          "color": "orange",
          "head": {
            "x": 6,
            "y": 7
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
          "color": "void",
          "head": {
            "x": 6,
            "y": 1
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
            "y": 3
          },
          "direction": "left",
          "queue": [
            {
              "id": "tc-1-1",
              "color": "void",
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
          "capacity": 2
        },
        {
          "id": "box-3",
          "color": "void",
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
          "capacity": 2
        }
      ]
    }
  },
  {
    "seed": "pool-03",
    "level": {
      "id": "daily-pool-03",
      "levelNumber": 0,
      "title": "每日残局 · pool-03",
      "subtitle": "睡猫 × 猫隧道 × 牛皮纸袋全机关残局试炼",
      "tier": "standard",
      "cols": 7,
      "rows": 8,
      "cats": [
        {
          "id": "c-1",
          "color": "calico",
          "head": {
            "x": 1,
            "y": 4
          },
          "direction": "up",
          "length": 3,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-2",
          "color": "calico",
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
          "id": "c-3",
          "color": "calico",
          "head": {
            "x": 6,
            "y": 2
          },
          "direction": "up",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-4",
          "color": "void",
          "head": {
            "x": 4,
            "y": 3
          },
          "direction": "right",
          "length": 3,
          "sleeping": true,
          "paperBag": false
        },
        {
          "id": "c-5",
          "color": "siamese",
          "head": {
            "x": 2,
            "y": 4
          },
          "direction": "left",
          "length": 3,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-6",
          "color": "siamese",
          "head": {
            "x": 5,
            "y": 4
          },
          "direction": "left",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-7",
          "color": "void",
          "head": {
            "x": 2,
            "y": 1
          },
          "direction": "up",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-8",
          "color": "void",
          "head": {
            "x": 6,
            "y": 7
          },
          "direction": "right",
          "length": 3,
          "sleeping": true,
          "paperBag": false
        },
        {
          "id": "c-9",
          "color": "siamese",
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
          "id": "c-10",
          "color": "orange",
          "head": {
            "x": 3,
            "y": 2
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
            "x": 4,
            "y": 2
          },
          "direction": "down",
          "length": 3,
          "sleeping": false,
          "paperBag": true
        },
        {
          "id": "c-12",
          "color": "siamese",
          "head": {
            "x": 1,
            "y": 7
          },
          "direction": "right",
          "length": 2,
          "sleeping": false,
          "paperBag": true
        },
        {
          "id": "c-13",
          "color": "siamese",
          "head": {
            "x": 0,
            "y": 1
          },
          "direction": "up",
          "length": 3,
          "sleeping": false,
          "paperBag": false
        }
      ],
      "tunnels": [
        {
          "id": "tunnel-1",
          "pos": {
            "x": 0,
            "y": 5
          },
          "direction": "right",
          "queue": [
            {
              "id": "tc-1-1",
              "color": "siamese",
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
          "color": "siamese",
          "capacity": 4
        },
        {
          "id": "box-4",
          "color": "void",
          "capacity": 3
        },
        {
          "id": "box-5",
          "color": "siamese",
          "capacity": 2
        }
      ]
    }
  },
  {
    "seed": "pool-04",
    "level": {
      "id": "daily-pool-04",
      "levelNumber": 0,
      "title": "每日残局 · pool-04",
      "subtitle": "睡猫 × 猫隧道 × 牛皮纸袋全机关残局试炼",
      "tier": "standard",
      "cols": 7,
      "rows": 8,
      "cats": [
        {
          "id": "c-1",
          "color": "orange",
          "head": {
            "x": 2,
            "y": 1
          },
          "direction": "up",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-2",
          "color": "orange",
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
          "id": "c-3",
          "color": "orange",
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
          "id": "c-4",
          "color": "void",
          "head": {
            "x": 1,
            "y": 4
          },
          "direction": "up",
          "length": 3,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-5",
          "color": "cow",
          "head": {
            "x": 6,
            "y": 4
          },
          "direction": "up",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-6",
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
          "id": "c-7",
          "color": "cow",
          "head": {
            "x": 4,
            "y": 5
          },
          "direction": "left",
          "length": 2,
          "sleeping": true,
          "paperBag": false
        },
        {
          "id": "c-8",
          "color": "siamese",
          "head": {
            "x": 2,
            "y": 4
          },
          "direction": "left",
          "length": 3,
          "sleeping": false,
          "paperBag": true
        },
        {
          "id": "c-9",
          "color": "void",
          "head": {
            "x": 6,
            "y": 6
          },
          "direction": "up",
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
          "direction": "left",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-11",
          "color": "siamese",
          "head": {
            "x": 5,
            "y": 6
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
            "x": 2,
            "y": 6
          },
          "direction": "up",
          "length": 2,
          "sleeping": true,
          "paperBag": false
        },
        {
          "id": "c-13",
          "color": "cow",
          "head": {
            "x": 1,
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
            "x": 0,
            "y": 2
          },
          "direction": "right",
          "queue": [
            {
              "id": "tc-1-1",
              "color": "void",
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
          "color": "siamese",
          "capacity": 3
        },
        {
          "id": "box-5",
          "color": "void",
          "capacity": 2
        }
      ]
    }
  },
  {
    "seed": "pool-05",
    "level": {
      "id": "daily-pool-05",
      "levelNumber": 0,
      "title": "每日残局 · pool-05",
      "subtitle": "睡猫 × 猫隧道 × 牛皮纸袋全机关残局试炼",
      "tier": "standard",
      "cols": 7,
      "rows": 8,
      "cats": [
        {
          "id": "c-1",
          "color": "siamese",
          "head": {
            "x": 3,
            "y": 6
          },
          "direction": "left",
          "length": 3,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-2",
          "color": "siamese",
          "head": {
            "x": 6,
            "y": 1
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
            "x": 5,
            "y": 5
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
            "x": 3,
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
            "x": 1,
            "y": 5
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
            "x": 2,
            "y": 3
          },
          "direction": "right",
          "length": 3,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-7",
          "color": "cow",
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
          "color": "orange",
          "head": {
            "x": 2,
            "y": 2
          },
          "direction": "down",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-9",
          "color": "cow",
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
          "id": "c-10",
          "color": "cow",
          "head": {
            "x": 5,
            "y": 1
          },
          "direction": "down",
          "length": 2,
          "sleeping": true,
          "paperBag": false
        },
        {
          "id": "c-11",
          "color": "siamese",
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
          "id": "c-12",
          "color": "void",
          "head": {
            "x": 0,
            "y": 4
          },
          "direction": "left",
          "length": 2,
          "sleeping": true,
          "paperBag": false
        },
        {
          "id": "c-13",
          "color": "orange",
          "head": {
            "x": 2,
            "y": 0
          },
          "direction": "right",
          "length": 2,
          "sleeping": false,
          "paperBag": true
        }
      ],
      "tunnels": [
        {
          "id": "tunnel-1",
          "pos": {
            "x": 4,
            "y": 7
          },
          "direction": "up",
          "queue": [
            {
              "id": "tc-1-1",
              "color": "siamese",
              "length": 2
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
          "color": "void",
          "capacity": 2
        },
        {
          "id": "box-3",
          "color": "orange",
          "capacity": 4
        },
        {
          "id": "box-4",
          "color": "cow",
          "capacity": 3
        },
        {
          "id": "box-5",
          "color": "siamese",
          "capacity": 2
        }
      ]
    }
  },
  {
    "seed": "pool-06",
    "level": {
      "id": "daily-pool-06",
      "levelNumber": 0,
      "title": "每日残局 · pool-06",
      "subtitle": "睡猫 × 猫隧道 × 牛皮纸袋全机关残局试炼",
      "tier": "standard",
      "cols": 7,
      "rows": 8,
      "cats": [
        {
          "id": "c-1",
          "color": "cow",
          "head": {
            "x": 2,
            "y": 4
          },
          "direction": "up",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-2",
          "color": "cow",
          "head": {
            "x": 5,
            "y": 7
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
            "x": 6,
            "y": 0
          },
          "direction": "right",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-4",
          "color": "calico",
          "head": {
            "x": 6,
            "y": 3
          },
          "direction": "right",
          "length": 3,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-5",
          "color": "calico",
          "head": {
            "x": 6,
            "y": 2
          },
          "direction": "down",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-6",
          "color": "orange",
          "head": {
            "x": 2,
            "y": 6
          },
          "direction": "up",
          "length": 2,
          "sleeping": true,
          "paperBag": false
        },
        {
          "id": "c-7",
          "color": "siamese",
          "head": {
            "x": 4,
            "y": 0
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
            "x": 3,
            "y": 7
          },
          "direction": "left",
          "length": 2,
          "sleeping": false,
          "paperBag": true
        },
        {
          "id": "c-9",
          "color": "orange",
          "head": {
            "x": 3,
            "y": 3
          },
          "direction": "down",
          "length": 3,
          "sleeping": true,
          "paperBag": false
        },
        {
          "id": "c-10",
          "color": "siamese",
          "head": {
            "x": 1,
            "y": 1
          },
          "direction": "right",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-11",
          "color": "cow",
          "head": {
            "x": 0,
            "y": 2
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
            "y": 6
          },
          "direction": "right",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-13",
          "color": "orange",
          "head": {
            "x": 4,
            "y": 2
          },
          "direction": "left",
          "length": 2,
          "sleeping": false,
          "paperBag": true
        }
      ],
      "tunnels": [
        {
          "id": "tunnel-1",
          "pos": {
            "x": 0,
            "y": 4
          },
          "direction": "right",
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
          "capacity": 4
        },
        {
          "id": "box-4",
          "color": "siamese",
          "capacity": 3
        },
        {
          "id": "box-5",
          "color": "cow",
          "capacity": 2
        }
      ]
    }
  },
  {
    "seed": "pool-07",
    "level": {
      "id": "daily-pool-07",
      "levelNumber": 0,
      "title": "每日残局 · pool-07",
      "subtitle": "睡猫 × 猫隧道 × 牛皮纸袋全机关残局试炼",
      "tier": "standard",
      "cols": 7,
      "rows": 8,
      "cats": [
        {
          "id": "c-1",
          "color": "orange",
          "head": {
            "x": 1,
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
            "x": 3,
            "y": 6
          },
          "direction": "left",
          "length": 3,
          "sleeping": false,
          "paperBag": true
        },
        {
          "id": "c-3",
          "color": "orange",
          "head": {
            "x": 4,
            "y": 0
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
            "x": 5,
            "y": 4
          },
          "direction": "down",
          "length": 3,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-5",
          "color": "calico",
          "head": {
            "x": 4,
            "y": 2
          },
          "direction": "right",
          "length": 2,
          "sleeping": true,
          "paperBag": false
        },
        {
          "id": "c-6",
          "color": "void",
          "head": {
            "x": 0,
            "y": 7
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
            "y": 1
          },
          "direction": "left",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-8",
          "color": "void",
          "head": {
            "x": 4,
            "y": 1
          },
          "direction": "left",
          "length": 3,
          "sleeping": true,
          "paperBag": false
        },
        {
          "id": "c-9",
          "color": "calico",
          "head": {
            "x": 2,
            "y": 2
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
            "x": 4,
            "y": 3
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
            "x": 6,
            "y": 6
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
            "x": 3,
            "y": 4
          },
          "direction": "right",
          "length": 2,
          "sleeping": false,
          "paperBag": true
        },
        {
          "id": "c-13",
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
            "x": 0,
            "y": 5
          },
          "direction": "right",
          "queue": [
            {
              "id": "tc-1-1",
              "color": "void",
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
          "color": "void",
          "capacity": 2
        },
        {
          "id": "box-3",
          "color": "siamese",
          "capacity": 4
        },
        {
          "id": "box-4",
          "color": "calico",
          "capacity": 3
        },
        {
          "id": "box-5",
          "color": "void",
          "capacity": 2
        }
      ]
    }
  },
  {
    "seed": "pool-08",
    "level": {
      "id": "daily-pool-08",
      "levelNumber": 0,
      "title": "每日残局 · pool-08",
      "subtitle": "睡猫 × 猫隧道 × 牛皮纸袋全机关残局试炼",
      "tier": "standard",
      "cols": 7,
      "rows": 8,
      "cats": [
        {
          "id": "c-1",
          "color": "siamese",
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
          "color": "siamese",
          "head": {
            "x": 6,
            "y": 3
          },
          "direction": "up",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-3",
          "color": "siamese",
          "head": {
            "x": 6,
            "y": 5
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
            "x": 5,
            "y": 6
          },
          "direction": "right",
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
          "direction": "right",
          "length": 2,
          "sleeping": true,
          "paperBag": false
        },
        {
          "id": "c-6",
          "color": "calico",
          "head": {
            "x": 4,
            "y": 2
          },
          "direction": "down",
          "length": 3,
          "sleeping": false,
          "paperBag": true
        },
        {
          "id": "c-7",
          "color": "calico",
          "head": {
            "x": 3,
            "y": 2
          },
          "direction": "down",
          "length": 3,
          "sleeping": true,
          "paperBag": false
        },
        {
          "id": "c-8",
          "color": "siamese",
          "head": {
            "x": 2,
            "y": 0
          },
          "direction": "up",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-9",
          "color": "cow",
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
          "id": "c-10",
          "color": "void",
          "head": {
            "x": 2,
            "y": 2
          },
          "direction": "up",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-11",
          "color": "void",
          "head": {
            "x": 2,
            "y": 4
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
            "y": 7
          },
          "direction": "down",
          "length": 3,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-13",
          "color": "siamese",
          "head": {
            "x": 0,
            "y": 3
          },
          "direction": "down",
          "length": 2,
          "sleeping": false,
          "paperBag": true
        }
      ],
      "tunnels": [
        {
          "id": "tunnel-1",
          "pos": {
            "x": 1,
            "y": 0
          },
          "direction": "down",
          "queue": [
            {
              "id": "tc-1-1",
              "color": "void",
              "length": 2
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
          "capacity": 2
        },
        {
          "id": "box-3",
          "color": "void",
          "capacity": 4
        },
        {
          "id": "box-4",
          "color": "cow",
          "capacity": 3
        },
        {
          "id": "box-5",
          "color": "siamese",
          "capacity": 2
        }
      ]
    }
  },
  {
    "seed": "pool-09",
    "level": {
      "id": "daily-pool-09",
      "levelNumber": 0,
      "title": "每日残局 · pool-09",
      "subtitle": "睡猫 × 猫隧道 × 牛皮纸袋全机关残局试炼",
      "tier": "standard",
      "cols": 7,
      "rows": 8,
      "cats": [
        {
          "id": "c-1",
          "color": "void",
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
          "id": "c-2",
          "color": "void",
          "head": {
            "x": 1,
            "y": 6
          },
          "direction": "right",
          "length": 2,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-3",
          "color": "void",
          "head": {
            "x": 6,
            "y": 3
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
            "x": 5,
            "y": 4
          },
          "direction": "right",
          "length": 3,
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
          "direction": "up",
          "length": 3,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-6",
          "color": "calico",
          "head": {
            "x": 3,
            "y": 0
          },
          "direction": "up",
          "length": 3,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-7",
          "color": "orange",
          "head": {
            "x": 2,
            "y": 3
          },
          "direction": "up",
          "length": 2,
          "sleeping": true,
          "paperBag": false
        },
        {
          "id": "c-8",
          "color": "calico",
          "head": {
            "x": 4,
            "y": 2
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
            "x": 0,
            "y": 0
          },
          "direction": "up",
          "length": 3,
          "sleeping": false,
          "paperBag": false
        },
        {
          "id": "c-10",
          "color": "cow",
          "head": {
            "x": 4,
            "y": 0
          },
          "direction": "left",
          "length": 2,
          "sleeping": false,
          "paperBag": true
        },
        {
          "id": "c-11",
          "color": "calico",
          "head": {
            "x": 5,
            "y": 2
          },
          "direction": "down",
          "length": 2,
          "sleeping": false,
          "paperBag": true
        },
        {
          "id": "c-12",
          "color": "calico",
          "head": {
            "x": 0,
            "y": 3
          },
          "direction": "up",
          "length": 2,
          "sleeping": true,
          "paperBag": false
        },
        {
          "id": "c-13",
          "color": "calico",
          "head": {
            "x": 2,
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
            "x": 0,
            "y": 5
          },
          "direction": "right",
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
          "color": "void",
          "capacity": 3
        },
        {
          "id": "box-2",
          "color": "cow",
          "capacity": 2
        },
        {
          "id": "box-3",
          "color": "calico",
          "capacity": 4
        },
        {
          "id": "box-4",
          "color": "orange",
          "capacity": 3
        },
        {
          "id": "box-5",
          "color": "calico",
          "capacity": 2
        }
      ]
    }
  }
];
