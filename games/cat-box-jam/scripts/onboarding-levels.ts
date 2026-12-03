import type { LevelDefinition } from '../packages/core/src/types.ts';

/**
 * Lv.1：开箱、让同色猫入箱。
 */
function buildOnboardingLevel1(): LevelDefinition {
  return {
    id: 'lv-01',
    levelNumber: 1,
    title: '第 1 关',
    tier: 'breeze',
    cols: 4,
    rows: 4,
    boxes: [
      { id: 'box-1', color: 'orange', capacity: 2 },
      { id: 'box-2', color: 'calico', capacity: 2 },
    ],
    cats: [
      { id: 'c-1', color: 'orange', head: { x: 0, y: 0 }, direction: 'left', length: 2 },
      { id: 'c-2', color: 'orange', head: { x: 3, y: 1 }, direction: 'right', length: 2 },
      { id: 'c-3', color: 'calico', head: { x: 1, y: 1 }, direction: 'up', length: 2 },
      { id: 'c-4', color: 'calico', head: { x: 3, y: 3 }, direction: 'right', length: 2 },
    ],
  };
}

/**
 * Lv.2：选择第二个台位的箱子，为被挡住的猫开路。
 */
function buildDiscoveryLevel2(): LevelDefinition {
  return {
    id: 'lv-02',
    levelNumber: 2,
    title: '第 2 关',
    tier: 'breeze',
    cols: 6,
    rows: 5,
    boxes: [
      { id: 'box-1', color: 'orange', capacity: 4 },
      { id: 'box-2', color: 'calico', capacity: 2 },
      { id: 'box-3', color: 'siamese', capacity: 2 },
    ],
    cats: [
      { id: 'c-1', color: 'orange', head: { x: 0, y: 0 }, direction: 'left', length: 2 },
      { id: 'c-2', color: 'orange', head: { x: 5, y: 0 }, direction: 'right', length: 2 },
      { id: 'c-3', color: 'calico', head: { x: 0, y: 2 }, direction: 'left', length: 2 },
      { id: 'c-4', color: 'siamese', head: { x: 2, y: 2 }, direction: 'left', length: 2 },
      { id: 'c-5', color: 'orange', head: { x: 4, y: 2 }, direction: 'left', length: 2 },
      { id: 'c-6', color: 'orange', head: { x: 1, y: 4 }, direction: 'right', length: 2 },
      { id: 'c-7', color: 'calico', head: { x: 3, y: 4 }, direction: 'right', length: 2 },
      { id: 'c-8', color: 'siamese', head: { x: 5, y: 4 }, direction: 'right', length: 2 },
    ],
  };
}

/**
 * Lv.3：巩固两种容量和两个台位的配合。
 */
function buildConsolidationLevel3(): LevelDefinition {
  return {
    id: 'lv-03',
    levelNumber: 3,
    title: '第 3 关',
    tier: 'breeze',
    cols: 6,
    rows: 6,
    boxes: [
      { id: 'box-1', color: 'calico', capacity: 4 },
      { id: 'box-2', color: 'siamese', capacity: 2 },
      { id: 'box-3', color: 'cow', capacity: 2 },
      { id: 'box-4', color: 'orange', capacity: 2 },
    ],
    cats: [
      { id: 'c-1', color: 'calico', head: { x: 0, y: 0 }, direction: 'left', length: 2 },
      { id: 'c-2', color: 'calico', head: { x: 5, y: 0 }, direction: 'right', length: 2 },
      { id: 'c-3', color: 'siamese', head: { x: 0, y: 2 }, direction: 'left', length: 2 },
      { id: 'c-4', color: 'cow', head: { x: 2, y: 2 }, direction: 'left', length: 2 },
      { id: 'c-5', color: 'calico', head: { x: 4, y: 2 }, direction: 'left', length: 2 },
      { id: 'c-6', color: 'calico', head: { x: 1, y: 4 }, direction: 'right', length: 2 },
      { id: 'c-7', color: 'siamese', head: { x: 3, y: 4 }, direction: 'right', length: 2 },
      { id: 'c-8', color: 'cow', head: { x: 5, y: 4 }, direction: 'right', length: 2 },
      { id: 'c-9', color: 'orange', head: { x: 0, y: 5 }, direction: 'left', length: 2 },
      { id: 'c-10', color: 'orange', head: { x: 5, y: 5 }, direction: 'right', length: 2 },
    ],
  };
}

function buildRescueLevel4(): LevelDefinition {
  return {
    id: 'lv-04',
    levelNumber: 4,
    title: '第 4 关',
    tier: 'crux',
    firstDeadEndFreeRevive: true,
    cols: 7,
    rows: 6,
    boxes: [
      { id: 'box-1', color: 'void', capacity: 4 },
      { id: 'box-2', color: 'orange', capacity: 2 },
      { id: 'box-3', color: 'cow', capacity: 2 },
      { id: 'box-4', color: 'void', capacity: 2 },
      { id: 'box-5', color: 'siamese', capacity: 2 },
    ],
    cats: [
      { id: 'c-1', color: 'orange', head: { x: 2, y: 0 }, direction: 'up', length: 2 },
      { id: 'c-2', color: 'void', head: { x: 5, y: 0 }, direction: 'right', length: 2 },
      { id: 'c-3', color: 'void', head: { x: 3, y: 1 }, direction: 'up', length: 2 },
      { id: 'c-4', color: 'void', head: { x: 6, y: 1 }, direction: 'down', length: 2 },
      { id: 'c-5', color: 'orange', head: { x: 0, y: 2 }, direction: 'left', length: 2 },
      { id: 'c-6', color: 'void', head: { x: 2, y: 2 }, direction: 'up', length: 2 },
      { id: 'c-7', color: 'siamese', head: { x: 5, y: 2 }, direction: 'left', length: 2 },
      { id: 'c-8', color: 'void', head: { x: 2, y: 4 }, direction: 'up', length: 2 },
      { id: 'c-9', color: 'siamese', head: { x: 6, y: 4 }, direction: 'down', length: 2 },
      { id: 'c-10', color: 'void', head: { x: 0, y: 5 }, direction: 'left', length: 2 },
      { id: 'c-11', color: 'cow', head: { x: 3, y: 5 }, direction: 'left', length: 2 },
      { id: 'c-12', color: 'cow', head: { x: 5, y: 5 }, direction: 'left', length: 2 },
    ],
  };
}

export const ONBOARDING_LEVELS = [
  buildOnboardingLevel1(),
  buildDiscoveryLevel2(),
  buildConsolidationLevel3(),
  buildRescueLevel4(),
];
