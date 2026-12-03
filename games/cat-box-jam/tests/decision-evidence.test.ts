import { describe, expect, it } from 'vitest';
import {
  checkForwardRayBlock, createGameState, openCandidateBox, tapGridCell,
} from '../packages/core/src/engine.ts';
import type { LevelDefinition } from '../packages/core/src/types.ts';
import { solveStateHonest } from '../packages/core/src/solver.ts';
import { checkPuzzleIntent } from '../scripts/decision-evidence.ts';
import { ONBOARDING_LEVELS } from '../scripts/onboarding-levels.ts';

describe('题意可由实际盘面的操作验证', () => {
  const [tutorial, twoDocks] = ONBOARDING_LEVELS;

  it('两种不同外观的首箱都能通关；两个同色同容量首箱只算一种', () => {
    expect(checkPuzzleIntent(tutorial!, 'free_play').verdict).toBe('proved');
    const identical = {
      ...tutorial!,
      boxes: tutorial!.boxes.map(box => ({ ...box, color: 'orange' as const })),
      cats: tutorial!.cats.map(cat => ({ ...cat, color: 'orange' as const })),
    };
    expect(checkPuzzleIntent(identical, 'free_play').verdict).toBe('contradicted');
    expect(checkPuzzleIntent(identical, 'dock_choice').passed).toBe(false);
  });

  it('从屏幕格位重放到只剩一个台位，两个不同的箱分别能赢和无解', () => {
    const proof = checkPuzzleIntent(twoDocks!, 'dock_choice');
    if (!proof.passed || !proof.witness) throw Error(proof.detail);
    const { prefix, winningBox, losingBox } = proof.witness;
    let state = createGameState(twoDocks!);
    for (const move of prefix) {
      const step = move.type === 'box' ? openCandidateBox(state, move.candidateIndex) : tapGridCell(state, move.head);
      expect(step.changed).toBe(true);
      state = step.state;
    }
    expect(state.docks).toHaveLength(1);
    expect([winningBox.color, winningBox.capacity]).not.toEqual([losingBox.color, losingBox.capacity]);
    expect(state.cats.some(cat => cat.color === losingBox.color && checkForwardRayBlock(state, cat).clear)).toBe(true);
    expect(solveStateHonest(openCandidateBox(state, winningBox.candidateIndex).state).verdict).toBe('solvable');
    expect(solveStateHonest(openCandidateBox(state, losingBox.candidateIndex).state).verdict).toBe('unsolvable');
  });

  it('交换存储顺序并重命名内部标识，玩家仍得到相同的反例', () => {
    const reordered = {
      ...twoDocks!,
      cats: twoDocks!.cats.slice().reverse().map((cat, i) => ({ ...cat, id: `renamed-cat-${i}` })),
      boxes: twoDocks!.boxes.map((box, i) => ({ ...box, id: `renamed-box-${i}` })),
    };
    expect(checkPuzzleIntent(reordered, 'dock_choice')).toEqual(checkPuzzleIntent(twoDocks!, 'dock_choice'));
  });

  it('只有禁用掉头后确实无解的盘面才能证明掉头必要', () => {
    const faceToFace: LevelDefinition = {
      ...tutorial!, cols: 5, rows: 3,
      boxes: [{ id: 'box', color: 'orange', capacity: 4 }],
      cats: [
        { id: 'trapped', color: 'orange', head: { x: 1, y: 0 }, direction: 'right', length: 2, timid: true },
        { id: 'blocker', color: 'orange', head: { x: 3, y: 0 }, direction: 'left', length: 2 },
        { id: 'passes', color: 'orange', head: { x: 1, y: 1 }, direction: 'right', length: 2 },
        { id: 'outside', color: 'orange', head: { x: 0, y: 2 }, direction: 'left', length: 2 },
      ],
    };
    expect(checkPuzzleIntent(faceToFace, 'timid_flip').verdict).toBe('proved');
    const optional = { ...tutorial!, cats: tutorial!.cats.map((cat, i) => ({ ...cat, timid: i === 2 })) };
    expect(checkPuzzleIntent(optional, 'timid_flip').verdict).toBe('contradicted');
    expect(checkPuzzleIntent(optional, 'timid_flip', 0).verdict).toBe('inconclusive');
    expect(checkPuzzleIntent(twoDocks!, 'dock_choice', 0).verdict).toBe('inconclusive');
  });
});
