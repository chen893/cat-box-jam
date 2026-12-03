import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GooseWorld, createBusAlleyMap, getItemDef } from '../packages/core/src/index.ts';
import { COPY_NOTICES } from '../packages/session/src/index.ts';
import {
  InputController,
  type InputControllerElements,
  type InputControllerHooks,
} from '../apps/h5/src/input/input-controller.ts';
import {
  OverlayView,
  type OverlayViewCallbacks,
  type OverlayViewElements,
} from '../apps/h5/src/ui/overlay-view.ts';

type ListenerFn = (event: unknown) => void;

interface MockElement {
  hidden: boolean;
  readonly style: {
    left: string;
    top: string;
    right: string;
    bottom: string;
    transform: string;
  };
  readonly classList: {
    add: (...tokens: string[]) => void;
    remove: (...tokens: string[]) => void;
    toggle: (token: string, force?: boolean) => boolean;
    contains: (token: string) => boolean;
  };
  addEventListener: (type: string, cb: ListenerFn) => void;
  removeEventListener: (type: string, cb: ListenerFn) => void;
  dispatch: (type: string, event: Record<string, unknown>) => void;
  getBoundingClientRect: () => {
    left: number;
    top: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
  };
}

function createMockElement(rect = { left: 0, top: 0, width: 0, height: 0 }): MockElement {
  const classes = new Set<string>();
  const listeners = new Map<string, Set<ListenerFn>>();
  return {
    hidden: false,
    style: { left: '', top: '', right: '', bottom: '', transform: '' },
    classList: {
      add(...tokens: string[]) {
        for (const t of tokens) classes.add(t);
      },
      remove(...tokens: string[]) {
        for (const t of tokens) classes.delete(t);
      },
      toggle(token: string, force?: boolean) {
        const next = force !== undefined ? force : !classes.has(token);
        if (next) classes.add(token);
        else classes.delete(token);
        return next;
      },
      contains(token: string) {
        return classes.has(token);
      },
    },
    addEventListener(type: string, cb: ListenerFn) {
      let bucket = listeners.get(type);
      if (!bucket) {
        bucket = new Set();
        listeners.set(type, bucket);
      }
      bucket.add(cb);
    },
    removeEventListener(type: string, cb: ListenerFn) {
      listeners.get(type)?.delete(cb);
    },
    dispatch(type: string, event: Record<string, unknown>) {
      const ev = {
        type,
        preventDefault() {},
        stopPropagation() {},
        ...event,
      };
      const bucket = listeners.get(type);
      if (!bucket) return;
      for (const cb of Array.from(bucket)) {
        cb(ev);
      }
    },
    getBoundingClientRect() {
      return {
        left: rect.left,
        top: rect.top,
        right: rect.left + rect.width,
        bottom: rect.top + rect.height,
        width: rect.width,
        height: rect.height,
      };
    },
  };
}

describe('H5 InputController touch-vs-pointer joystick ownership', () => {
  const savedWindow = (globalThis as Record<string, unknown>)['window'];
  const savedDocument = (globalThis as Record<string, unknown>)['document'];
  const savedNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const savedPerformance = Object.getOwnPropertyDescriptor(globalThis, 'performance');

  let nowMs = 1000;
  let winTarget: MockElement;
  let docTarget: MockElement;
  let elements: {
    root: MockElement;
    canvasHost: MockElement;
    touchLayer: MockElement;
    stickMove: MockElement;
    stickMoveKnob: MockElement;
    stickAim: MockElement;
    stickAimKnob: MockElement;
    btnRoll: MockElement;
    btnReload: MockElement;
    touchInteractBtn: MockElement;
  };
  let world: GooseWorld;
  let overlayOpen = false;
  let closeOverlayCount = 0;
  let controller: InputController;

  beforeEach(() => {
    nowMs = 1000;
    overlayOpen = false;
    closeOverlayCount = 0;
    winTarget = createMockElement();
    docTarget = createMockElement();

    elements = {
      root: createMockElement(),
      canvasHost: createMockElement({ left: 0, top: 0, width: 844, height: 390 }),
      touchLayer: createMockElement(),
      stickMove: createMockElement({ left: 28, top: 296, width: 80, height: 80 }),
      stickMoveKnob: createMockElement(),
      stickAim: createMockElement({ left: 720, top: 284, width: 92, height: 92 }),
      stickAimKnob: createMockElement(),
      btnRoll: createMockElement({ left: 650, top: 318, width: 52, height: 52 }),
      btnReload: createMockElement({ left: 772, top: 212, width: 52, height: 52 }),
      touchInteractBtn: createMockElement(),
    };
    elements.touchInteractBtn.hidden = true;

    (globalThis as Record<string, unknown>)['window'] = {
      innerWidth: 844,
      innerHeight: 390,
      matchMedia: () => ({ matches: true }),
      addEventListener: winTarget.addEventListener,
      removeEventListener: winTarget.removeEventListener,
    };
    (globalThis as Record<string, unknown>)['document'] = {
      hidden: false,
      addEventListener: docTarget.addEventListener,
      removeEventListener: docTarget.removeEventListener,
    };
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { maxTouchPoints: 5 },
    });
    Object.defineProperty(globalThis, 'performance', {
      configurable: true,
      value: { now: () => nowMs },
    });

    world = new GooseWorld(createBusAlleyMap(), 20260418);
    const hooks: InputControllerHooks = {
      screenToWorld: (x, y) => ({ x, z: y }),
      getSnapshot: () => world.getSnapshot(),
      getScreen: () => 'raid',
      isTitleCoverVisible: () => false,
      isPaused: () => false,
      isOverlayOpen: () => overlayOpen,
      onFirstUserGesture: () => {},
      onTogglePause: () => {},
      onToggleBag: () => {},
      onToggleMinimap: () => {},
      onCloseOverlay: () => {
        overlayOpen = false;
        closeOverlayCount += 1;
      },
      onInteract: () => {},
      onQuickHeal: () => {},
      onThrowGrenade: () => {},
      onSettlementConfirm: () => {},
      onTouchModeChange: () => {},
      onPointerChange: () => {},
    };

    controller = new InputController(
      elements as unknown as InputControllerElements,
      hooks,
    );
    controller.init();
  });

  afterEach(() => {
    controller.dispose();
    if (savedWindow === undefined) {
      delete (globalThis as Record<string, unknown>)['window'];
    } else {
      (globalThis as Record<string, unknown>)['window'] = savedWindow;
    }
    if (savedDocument === undefined) {
      delete (globalThis as Record<string, unknown>)['document'];
    } else {
      (globalThis as Record<string, unknown>)['document'] = savedDocument;
    }
    if (savedNavigator) {
      Object.defineProperty(globalThis, 'navigator', savedNavigator);
    }
    if (savedPerformance) {
      Object.defineProperty(globalThis, 'performance', savedPerformance);
    }
  });

  it('produces non-zero move and aim after 5s idle when W3C pointerdown(touch) precedes touchstart', () => {
    nowMs += 5000;

    elements.canvasHost.dispatch('pointerdown', {
      pointerType: 'touch',
      pointerId: 41,
      clientX: 160,
      clientY: 220,
      button: 0,
    });
    nowMs += 0.1;
    elements.canvasHost.dispatch('touchstart', {
      touches: [{ identifier: 0, clientX: 160, clientY: 220 }],
      changedTouches: [{ identifier: 0, clientX: 160, clientY: 220 }],
    });

    nowMs += 16;
    winTarget.dispatch('pointermove', {
      pointerType: 'touch',
      pointerId: 41,
      clientX: 205,
      clientY: 220,
    });
    winTarget.dispatch('touchmove', {
      touches: [{ identifier: 0, clientX: 205, clientY: 220 }],
      changedTouches: [{ identifier: 0, clientX: 205, clientY: 220 }],
    });

    const moveInput = controller.buildInput(true);
    expect(moveInput.moveX).toBeGreaterThan(0.9);
    expect(Math.abs(moveInput.moveZ)).toBeLessThan(0.05);
    expect(elements.stickMoveKnob.style.transform).not.toBe('translate3d(0, 0, 0)');

    winTarget.dispatch('touchend', {
      touches: [],
      changedTouches: [{ identifier: 0, clientX: 205, clientY: 220 }],
    });
    winTarget.dispatch('pointerup', {
      pointerType: 'touch',
      pointerId: 41,
      clientX: 205,
      clientY: 220,
    });
    expect(controller.buildInput(true).moveX).toBe(0);

    nowMs += 5000;
    elements.canvasHost.dispatch('pointerdown', {
      pointerType: 'touch',
      pointerId: 42,
      clientX: 620,
      clientY: 220,
      button: 0,
    });
    nowMs += 0.1;
    elements.canvasHost.dispatch('touchstart', {
      touches: [{ identifier: 0, clientX: 620, clientY: 220 }],
      changedTouches: [{ identifier: 0, clientX: 620, clientY: 220 }],
    });

    nowMs += 16;
    winTarget.dispatch('pointermove', {
      pointerType: 'touch',
      pointerId: 42,
      clientX: 668,
      clientY: 220,
    });
    winTarget.dispatch('touchmove', {
      touches: [{ identifier: 0, clientX: 668, clientY: 220 }],
      changedTouches: [{ identifier: 0, clientX: 668, clientY: 220 }],
    });

    const aimInput = controller.buildInput(true);
    expect(aimInput.firing).toBe(true);
    expect(elements.stickAimKnob.style.transform).not.toBe('translate3d(0, 0, 0)');
  });

  it('produces non-zero movement in pointer-only touch environments without TouchEvents', () => {
    nowMs += 5000;
    elements.canvasHost.dispatch('pointerdown', {
      pointerType: 'touch',
      pointerId: 7,
      clientX: 180,
      clientY: 240,
      button: 0,
    });

    nowMs += 16;
    winTarget.dispatch('pointermove', {
      pointerType: 'touch',
      pointerId: 7,
      clientX: 180,
      clientY: 196,
    });

    const input = controller.buildInput(true);
    expect(input.moveZ).toBeLessThan(-0.9);
    expect(Math.abs(input.moveX)).toBeLessThan(0.05);

    winTarget.dispatch('pointerup', {
      pointerType: 'touch',
      pointerId: 7,
      clientX: 180,
      clientY: 196,
    });
    expect(controller.buildInput(true).moveZ).toBe(0);

    nowMs += 5000;
    elements.canvasHost.dispatch('pointerdown', {
      pointerType: 'touch',
      pointerId: 8,
      clientX: 180,
      clientY: 240,
      button: 0,
    });
    nowMs += 16;
    winTarget.dispatch('pointermove', {
      pointerType: 'touch',
      pointerId: 8,
      clientX: 196,
      clientY: 240,
    });
    elements.stickAim.dispatch('touchstart', {
      touches: [{ identifier: 3, clientX: 740, clientY: 310 }],
      changedTouches: [{ identifier: 3, clientX: 740, clientY: 310 }],
    });
    nowMs += 16;
    winTarget.dispatch('pointermove', {
      pointerType: 'touch',
      pointerId: 8,
      clientX: 224,
      clientY: 240,
    });
    expect(controller.buildInput(true).moveX).toBeGreaterThan(0.9);
  });

  it('promotes edge-clamped touchstart cleanly when pointerdown clamped stick origin', () => {
    nowMs += 5000;
    elements.canvasHost.dispatch('pointerdown', {
      pointerType: 'touch',
      pointerId: 90,
      clientX: 12,
      clientY: 220,
      button: 0,
    });
    nowMs += 0.1;
    elements.canvasHost.dispatch('touchstart', {
      touches: [{ identifier: 0, clientX: 12, clientY: 220 }],
      changedTouches: [{ identifier: 0, clientX: 12, clientY: 220 }],
    });
    nowMs += 16;
    winTarget.dispatch('touchmove', {
      touches: [{ identifier: 0, clientX: 84, clientY: 220 }],
      changedTouches: [{ identifier: 0, clientX: 84, clientY: 220 }],
    });
    expect(controller.buildInput(true).moveX).toBeGreaterThan(0.9);
  });

  it('keeps simultaneous id=0 move and id=1 aim isolated even across >2s stationary thumb holds', () => {
    nowMs += 5000;
    elements.canvasHost.dispatch('pointerdown', {
      pointerType: 'touch',
      pointerId: 101,
      clientX: 150,
      clientY: 230,
      button: 0,
    });
    elements.canvasHost.dispatch('touchstart', {
      touches: [{ identifier: 0, clientX: 150, clientY: 230 }],
      changedTouches: [{ identifier: 0, clientX: 150, clientY: 230 }],
    });

    nowMs += 16;
    winTarget.dispatch('touchmove', {
      touches: [{ identifier: 0, clientX: 195, clientY: 230 }],
      changedTouches: [{ identifier: 0, clientX: 195, clientY: 230 }],
    });

    nowMs += 2500;
    elements.canvasHost.dispatch('pointerdown', {
      pointerType: 'touch',
      pointerId: 102,
      clientX: 620,
      clientY: 230,
      button: 0,
    });
    elements.canvasHost.dispatch('touchstart', {
      touches: [
        { identifier: 0, clientX: 195, clientY: 230 },
        { identifier: 1, clientX: 620, clientY: 230 },
      ],
      changedTouches: [{ identifier: 1, clientX: 620, clientY: 230 }],
    });

    nowMs += 16;
    winTarget.dispatch('touchmove', {
      touches: [
        { identifier: 0, clientX: 195, clientY: 230 },
        { identifier: 1, clientX: 620, clientY: 274 },
      ],
      changedTouches: [{ identifier: 1, clientX: 620, clientY: 274 }],
    });

    const both = controller.buildInput(true);
    expect(both.moveX).toBeGreaterThan(0.9);
    expect(both.firing).toBe(true);
    expect(controller.getTouchAimGuide()?.active).toBe(true);

    winTarget.dispatch('touchend', {
      touches: [{ identifier: 0, clientX: 195, clientY: 230 }],
      changedTouches: [{ identifier: 1, clientX: 620, clientY: 274 }],
    });
    winTarget.dispatch('pointerup', {
      pointerType: 'touch',
      pointerId: 102,
      clientX: 620,
      clientY: 274,
    });

    const afterAimUp = controller.buildInput(true);
    expect(afterAimUp.moveX).toBeGreaterThan(0.9);
    expect(afterAimUp.firing).toBe(false);
    expect(controller.getTouchAimGuide()).toBeNull();
  });

  it('closes open overlay on right-half touch without accidentally arming tap-fire on follow-up touchstart', () => {
    overlayOpen = true;
    nowMs += 5000;

    elements.canvasHost.dispatch('pointerdown', {
      pointerType: 'touch',
      pointerId: 55,
      clientX: 520,
      clientY: 200,
      button: 0,
    });
    nowMs += 0.1;
    elements.canvasHost.dispatch('touchstart', {
      touches: [{ identifier: 0, clientX: 520, clientY: 200 }],
      changedTouches: [{ identifier: 0, clientX: 520, clientY: 200 }],
    });
    nowMs += 30;
    winTarget.dispatch('touchend', {
      touches: [],
      changedTouches: [{ identifier: 0, clientX: 520, clientY: 200 }],
    });

    expect(overlayOpen).toBe(false);
    expect(closeOverlayCount).toBe(1);
    expect(controller.buildInput(true).firing).toBe(false);
  });

  it('renders H5 OverlayView loot $ badges, raid pause loot-loss warning, and settlement write-lock notice', () => {
    const gameRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
    const html = readFileSync(resolve(gameRoot, 'apps/h5/index.html'), 'utf8');
    expect(html).toContain('id="pause-loot-warning"');
    expect(html).toContain('id="settle-readonly-notice"');

    interface DomNodeStub {
      tagName: string;
      className: string;
      textContent: string;
      hidden: boolean;
      disabled: boolean;
      type: string;
      src: string;
      width: number;
      height: number;
      alt: string;
      dataset: Record<string, string>;
      style: Record<string, string>;
      children: DomNodeStub[];
      classList: { toggle: (token: string, force?: boolean) => void };
      appendChild: (child: DomNodeStub) => DomNodeStub;
      replaceChildren: (...nodes: DomNodeStub[]) => void;
      setAttribute: (k: string, v: string) => void;
      addEventListener: () => void;
      blur: () => void;
      scrollHeight: number;
      clientHeight: number;
      scrollTop: number;
    }

    function makeNode(tagName = 'div'): DomNodeStub {
      const classes = new Set<string>();
      const node: DomNodeStub = {
        tagName,
        className: '',
        textContent: '',
        hidden: false,
        disabled: false,
        type: '',
        src: '',
        width: 0,
        height: 0,
        alt: '',
        dataset: {},
        style: {},
        children: [],
        classList: {
          toggle(token: string, force?: boolean) {
            if (force === undefined ? !classes.has(token) : force) classes.add(token);
            else classes.delete(token);
            node.className = Array.from(classes).join(' ');
          },
        },
        appendChild(child: DomNodeStub) {
          if (child.tagName === '#fragment') {
            node.children.push(...child.children);
          } else {
            node.children.push(child);
          }
          return child;
        },
        replaceChildren(...nodes: DomNodeStub[]) {
          node.children = [];
          for (const n of nodes) node.appendChild(n);
        },
        setAttribute() {},
        addEventListener() {},
        blur() {},
        scrollHeight: 0,
        clientHeight: 0,
        scrollTop: 0,
      };
      return node;
    }

    function collectTexts(root: DomNodeStub): string[] {
      const out: string[] = [];
      if (root.textContent) out.push(root.textContent);
      for (const ch of root.children) {
        out.push(...collectTexts(ch));
      }
      return out;
    }

    const prevRaf = (globalThis as Record<string, unknown>)['requestAnimationFrame'];
    const prevCancelRaf = (globalThis as Record<string, unknown>)['cancelAnimationFrame'];
    (globalThis as Record<string, unknown>)['requestAnimationFrame'] = () => 1;
    (globalThis as Record<string, unknown>)['cancelAnimationFrame'] = () => {};
    (globalThis as Record<string, unknown>)['document'] = {
      hidden: false,
      addEventListener: docTarget.addEventListener,
      removeEventListener: docTarget.removeEventListener,
      createElement: (tag: string) => makeNode(tag),
      createElementNS: (_ns: string, tag: string) => makeNode(tag),
      createDocumentFragment: () => makeNode('#fragment'),
    };

    try {
      const ovEls = {
        lootOverlay: makeNode(),
        bagPanel: makeNode(),
        bagTitle: makeNode(),
        bagCap: makeNode(),
        btnCloseBag: makeNode('button'),
        safeboxTitle: makeNode(),
        safeboxCap: makeNode(),
        safeboxGrid: makeNode(),
        bagGrid: makeNode(),
        containerPanel: makeNode(),
        containerTitle: makeNode(),
        btnTakeAll: makeNode('button'),
        takeAllLabel: makeNode(),
        btnCloseLoot: makeNode('button'),
        containerGrid: makeNode(),
        hideoutOverlay: makeNode(),
        stashPanel: makeNode(),
        stashTitle: makeNode(),
        stashCap: makeNode(),
        btnCloseStash: makeNode('button'),
        stashGrid: makeNode(),
        workbenchPanel: makeNode(),
        workbenchTitle: makeNode(),
        workbenchCash: makeNode(),
        btnCloseWorkbench: makeNode('button'),
        workbenchBody: makeNode(),
        merchantPanel: makeNode(),
        merchantTitle: makeNode(),
        merchantCash: makeNode(),
        btnCloseMerchant: makeNode('button'),
        btnClearJunk: makeNode('button'),
        clearJunkLabel: makeNode(),
        clearJunkVal: makeNode(),
        merchantGrid: makeNode(),
        mirrorPanel: makeNode(),
        mirrorTitle: makeNode(),
        btnCloseMirror: makeNode('button'),
        mirrorBody: makeNode(),
        deployPanel: makeNode(),
        deployTitle: makeNode(),
        btnCloseDeploy: makeNode('button'),
        deployBody: makeNode(),
        flyLayer: makeNode(),
        pauseModal: makeNode(),
        pauseTitle: makeNode(),
        pauseLootWarning: makeNode('p'),
        pauseActions: makeNode(),
        btnResume: makeNode('button'),
        btnPauseHideout: makeNode('button'),
        btnRestartPause: makeNode('button'),
        settlementModal: makeNode(),
        settleTitle: makeNode(),
        settleReadonlyNotice: makeNode('p'),
        settleHighlightGold: makeNode(),
        settleGoldIcon: makeNode('img'),
        settleGoldName: makeNode(),
        settleGoldVal: makeNode(),
        settleValueRow: makeNode(),
        settleCashIcon: makeNode('img'),
        settleValue: makeNode(),
        settleBosses: makeNode(),
        settleExtraRow: makeNode(),
        settleSafeboxSection: makeNode(),
        settleSafeboxTitle: makeNode(),
        settleSafeboxGrid: makeNode(),
        settleGrid: makeNode(),
        btnSettleHideout: makeNode('button'),
        btnSettleRetry: makeNode('button'),
      };

      const cb: OverlayViewCallbacks = {
        getCashTargetPoint: () => ({ x: 0, y: 0 }),
        onCloseLoot: () => {},
        onTakeLootSlot: () => false,
        onTakeAllLoot: () => [],
        onTakeLootSlotToSafebox: () => false,
        onMoveBagToSafebox: () => false,
        onMoveSafeboxToBag: () => false,
        onCloseHideout: () => {},
        onSellStashItem: () => {},
        onClearJunkStash: () => {},
        onBuyMerchantOffer: () => {},
        onBuyBagUpgrade: () => {},
        onBuyShotgunUpgrade: () => {},
        onBuySafeboxUpgrade: () => {},
        onBuyStashUpgrade: () => {},
        onEquipWeapon: () => {},
        onToggleWeaponMod: () => {},
        onClaimGoal: () => {},
        onSetCosmetic: () => {},
        onDeployMap: () => {},
        onResumePause: () => {},
        onReturnHideout: () => {},
        onRestartRaid: () => {},
      };

      const view = new OverlayView(ovEls as unknown as OverlayViewElements, cb);

      view.syncPause(true, 'raid', null);
      expect(ovEls.pauseLootWarning.hidden).toBe(true);
      view.syncPause(true, 'raid', COPY_NOTICES.pauseLootLossWarning);
      expect(ovEls.pauseLootWarning.hidden).toBe(false);
      expect(ovEls.pauseLootWarning.textContent).toBe(COPY_NOTICES.pauseLootLossWarning);

      const armor2Val = `$${getItemDef('armor_2').value}`;
      const goldEggVal = `$${getItemDef('gold_egg').value}`;
      const armor1Val = `$${getItemDef('armor_1').value}`;
      view.syncLoot({
        bagOnly: false,
        containerLabel: '军火箱',
        bagCountText: '1/9',
        bagMaxSlots: 9,
        bagSlots: [
          {
            uid: 'b1',
            itemId: 'armor_1',
            name: '轻甲',
            countText: null,
            valueText: armor1Val,
            isGold: false,
            wanted: false,
          },
        ],
        safeboxCountText: '1/1',
        safeboxMaxSlots: 1,
        safeboxSlots: [
          {
            uid: 'sb1',
            itemId: 'gold_egg',
            name: '金鹅蛋',
            countText: null,
            valueText: goldEggVal,
            isGold: true,
            wanted: false,
          },
        ],
        containerSlots: [
          {
            uid: 'c1',
            itemId: 'armor_2',
            name: '战甲',
            countText: null,
            valueText: armor2Val,
            isGold: false,
            revealed: true,
            taken: false,
            revealProgress: 1,
            wanted: false,
          },
        ],
        canTakeAnyRevealedLoot: true,
      });

      expect(collectTexts(ovEls.bagGrid)).toContain(armor1Val);
      expect(collectTexts(ovEls.safeboxGrid)).toContain(goldEggVal);
      expect(collectTexts(ovEls.containerGrid)).toContain(armor2Val);

      view.syncSettlement({
        title: '行动受挫',
        extracted: false,
        totalValueNumber: 0,
        totalValueText: null,
        overflowCashText: null,
        floorCashText: null,
        items: [],
        safeboxItems: [],
        highlightGoldItem: null,
        bossesDefeatedNames: [],
        readOnlyNotice: COPY_NOTICES.settlementReadOnlyNotice,
        primaryActionLabel: '回院',
        secondaryActionLabel: '重来',
      });
      expect(ovEls.settleReadonlyNotice.hidden).toBe(false);
      expect(ovEls.settleReadonlyNotice.textContent).toBe('本局未保存');
    } finally {
      if (prevRaf === undefined) {
        delete (globalThis as Record<string, unknown>)['requestAnimationFrame'];
      } else {
        (globalThis as Record<string, unknown>)['requestAnimationFrame'] = prevRaf;
      }
      if (prevCancelRaf === undefined) {
        delete (globalThis as Record<string, unknown>)['cancelAnimationFrame'];
      } else {
        (globalThis as Record<string, unknown>)['cancelAnimationFrame'] = prevCancelRaf;
      }
    }
  });

  it('positions H5 hotbar cash and readonly pills out of flex flow so hideout station buttons never shift', () => {
    const gameRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
    const css = readFileSync(resolve(gameRoot, 'apps/h5/src/style.css'), 'utf8');

    const hotbarBlock = /\.hotbar\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(hotbarBlock).toContain('left: 50%');
    expect(hotbarBlock).toContain('translateX(-50%)');

    const cashBlock = /\.cash-pill\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(cashBlock).toContain('position: absolute');
    expect(cashBlock).toMatch(/left:\s*calc\(100%\s*\+/);

    const readOnlyBlock = /\.readonly-pill\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(readOnlyBlock).toContain('position: absolute');
    expect(readOnlyBlock).toMatch(/right:\s*calc\(100%\s*\+/);
  });
});
