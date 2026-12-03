import type {
  CosmeticLoadout,
  FeatherColorId,
  GoalId,
  HelmetStyleId,
  ItemKind,
  MerchantOfferId,
  RaidMapId,
  WeaponId,
  WeaponModId,
} from '@goose-extract/core';
import {
  COPY_BUTTONS,
  COPY_TITLES,
  type AppScreen,
  type GoalViewModel,
  type HideoutOverlayViewModel,
  type LootOverlayViewModel,
  type LootSlotViewModel,
  type MerchantOfferViewModel,
  type SettlementItemViewModel,
  type SettlementViewModel,
  type TakenLootEntry,
  type UpgradeCardViewModel,
} from '@goose-extract/session';
import { getWebItemIconDataUrl, getWebUiIconDataUrl } from '../platform/web-host.ts';

const SCAN_ARC_LEN = 2 * Math.PI * 11;
const SETTLE_ROLLUP_MS = 550;

const FEATHER_OPTIONS: readonly {
  readonly id: FeatherColorId;
  readonly label: string;
  readonly swatch: string;
  readonly achievement?: boolean;
}[] = [
  { id: 'snow', label: COPY_BUTTONS.snow, swatch: '#F3EFE4' },
  { id: 'cream', label: COPY_BUTTONS.cream, swatch: '#F2D79B' },
  { id: 'charcoal', label: COPY_BUTTONS.charcoal, swatch: '#58606D' },
  { id: 'gold_plume', label: COPY_BUTTONS.goldPlume, swatch: '#F2C14E', achievement: true },
];

const HELMET_OPTIONS: readonly {
  readonly id: HelmetStyleId;
  readonly label: string;
  readonly swatch: string;
  readonly achievement?: boolean;
}[] = [
  { id: 'steel', label: COPY_BUTTONS.steel, swatch: '#4B6543' },
  { id: 'hardhat', label: COPY_BUTTONS.hardhat, swatch: '#E2A634' },
  { id: 'bucket', label: COPY_BUTTONS.bucket, swatch: '#8D7759' },
  { id: 'boss_crown', label: COPY_BUTTONS.bossCrown, swatch: '#E8B838', achievement: true },
  { id: 'nvg', label: COPY_BUTTONS.nvg, swatch: '#3DE07A', achievement: true },
];

function createLockSvgIcon(): SVGSVGElement {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('class', 'mirror-lock-icon');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.setAttribute('width', '10');
  svg.setAttribute('height', '10');
  svg.setAttribute('aria-hidden', 'true');

  const shackle = document.createElementNS(svgNS, 'path');
  shackle.setAttribute('d', 'M3.5 5.2V3.8a2.5 2.5 0 0 1 5 0v1.4');
  shackle.setAttribute('fill', 'none');
  shackle.setAttribute('stroke', 'currentColor');
  shackle.setAttribute('stroke-width', '1.3');

  const body = document.createElementNS(svgNS, 'rect');
  body.setAttribute('x', '2.2');
  body.setAttribute('y', '5.2');
  body.setAttribute('width', '7.6');
  body.setAttribute('height', '5.6');
  body.setAttribute('rx', '1');
  body.setAttribute('fill', 'currentColor');

  svg.appendChild(shackle);
  svg.appendChild(body);
  return svg;
}

function createBossTrophyBadgeSvg(): SVGSVGElement {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('class', 'trophy-boss-svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.setAttribute('aria-hidden', 'true');

  const shield = document.createElementNS(svgNS, 'path');
  shield.setAttribute('d', 'M10 1.8L17.2 4.8V10.4C17.2 14.3 14.1 17.2 10 18.6C5.9 17.2 2.8 14.3 2.8 10.4V4.8L10 1.8Z');
  shield.setAttribute('fill', '#7A1B1E');
  shield.setAttribute('stroke', '#F2C14E');
  shield.setAttribute('stroke-width', '1.35');

  const crown = document.createElementNS(svgNS, 'path');
  crown.setAttribute('d', 'M5.6 12.6L6.4 7.6L8.7 9.8L10 6.5L11.3 9.8L13.6 7.6L14.4 12.6Z');
  crown.setAttribute('fill', '#F7D26A');

  svg.appendChild(shield);
  svg.appendChild(crown);
  return svg;
}

const DEPLOY_MAPS: readonly {
  readonly id: RaidMapId;
  readonly label: string;
  readonly accent: string;
}[] = [
  { id: 'bus_alley', label: COPY_BUTTONS.busAlley, accent: '#5CC48B' },
  { id: 'freight_yard', label: COPY_BUTTONS.freightYard, accent: '#5A9BE0' },
  { id: 'desert_depot', label: COPY_BUTTONS.desertDepot, accent: '#E5943C' },
  { id: 'snow_outpost', label: COPY_BUTTONS.snowOutpost, accent: '#E8F2FA' },
];

const WORKBENCH_WEAPONS: readonly {
  readonly id: WeaponId;
  readonly label: string;
}[] = [
  { id: 'short_rifle', label: COPY_TITLES.shortRifle },
  { id: 'pump_shotgun', label: COPY_TITLES.pumpShotgun },
  { id: 'smg', label: COPY_TITLES.smg },
  { id: 'dmr', label: COPY_TITLES.dmr },
];

const WORKBENCH_MODS: readonly {
  readonly id: WeaponModId;
  readonly label: string;
}[] = [
  { id: 'optic', label: COPY_BUTTONS.optic },
  { id: 'ext_mag', label: COPY_BUTTONS.extMag },
  { id: 'silencer', label: COPY_BUTTONS.silencer },
];

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function getOfferIconSrc(offer: MerchantOfferViewModel): string {
  if (offer.itemId !== undefined) {
    return getWebItemIconDataUrl(offer.itemId);
  }
  if (offer.weaponId !== undefined) {
    return getWebUiIconDataUrl(offer.weaponId);
  }
  if (offer.modId !== undefined) {
    return getWebUiIconDataUrl(offer.modId);
  }
  return getWebItemIconDataUrl('cash');
}

function parseCashDigits(text: string | null): number {
  if (!text) return 0;
  const n = Number.parseInt(text.replace(/[^0-9]/g, ''), 10);
  return Number.isFinite(n) ? n : 0;
}

interface ScanBinding {
  readonly slotUid: string;
  readonly cell: HTMLDivElement;
  readonly arc: SVGCircleElement;
  readonly isGold: boolean;
}

export interface OverlayViewElements {
  readonly lootOverlay: HTMLElement;
  readonly bagPanel: HTMLElement;
  readonly bagTitle: HTMLElement;
  readonly bagCap: HTMLElement;
  readonly btnCloseBag: HTMLButtonElement;
  readonly safeboxTitle: HTMLElement;
  readonly safeboxCap: HTMLElement;
  readonly safeboxGrid: HTMLElement;
  readonly bagGrid: HTMLElement;
  readonly containerPanel: HTMLElement;
  readonly containerTitle: HTMLElement;
  readonly btnTakeAll: HTMLButtonElement;
  readonly takeAllLabel: HTMLElement;
  readonly btnCloseLoot: HTMLButtonElement;
  readonly containerGrid: HTMLElement;
  readonly hideoutOverlay: HTMLElement;
  readonly stashPanel: HTMLElement;
  readonly stashTitle: HTMLElement;
  readonly stashCap: HTMLElement;
  readonly btnCloseStash: HTMLButtonElement;
  readonly stashGrid: HTMLElement;
  readonly workbenchPanel: HTMLElement;
  readonly workbenchTitle: HTMLElement;
  readonly workbenchCash: HTMLElement;
  readonly btnCloseWorkbench: HTMLButtonElement;
  readonly workbenchBody: HTMLElement;
  readonly merchantPanel: HTMLElement;
  readonly merchantTitle: HTMLElement;
  readonly merchantCash: HTMLElement;
  readonly btnCloseMerchant: HTMLButtonElement;
  readonly btnClearJunk: HTMLButtonElement;
  readonly clearJunkLabel: HTMLElement;
  readonly clearJunkVal: HTMLElement;
  readonly merchantGrid: HTMLElement;
  readonly mirrorPanel: HTMLElement;
  readonly mirrorTitle: HTMLElement;
  readonly btnCloseMirror: HTMLButtonElement;
  readonly mirrorBody: HTMLElement;
  readonly deployPanel: HTMLElement;
  readonly deployTitle: HTMLElement;
  readonly btnCloseDeploy: HTMLButtonElement;
  readonly deployBody: HTMLElement;
  readonly flyLayer: HTMLElement;
  readonly pauseModal: HTMLElement;
  readonly pauseTitle: HTMLElement;
  readonly pauseLootWarning: HTMLElement;
  readonly pauseActions: HTMLElement;
  readonly btnResume: HTMLButtonElement;
  readonly btnPauseHideout: HTMLButtonElement;
  readonly btnRestartPause: HTMLButtonElement;
  readonly settlementModal: HTMLElement;
  readonly settleTitle: HTMLElement;
  readonly settleReadonlyNotice: HTMLElement;
  readonly settleHighlightGold: HTMLElement;
  readonly settleGoldIcon: HTMLImageElement;
  readonly settleGoldName: HTMLElement;
  readonly settleGoldVal: HTMLElement;
  readonly settleValueRow: HTMLElement;
  readonly settleCashIcon: HTMLImageElement;
  readonly settleValue: HTMLElement;
  readonly settleBosses: HTMLElement;
  readonly settleExtraRow: HTMLElement;
  readonly settleSafeboxSection: HTMLElement;
  readonly settleSafeboxTitle: HTMLElement;
  readonly settleSafeboxGrid: HTMLElement;
  readonly settleGrid: HTMLElement;
  readonly btnSettleHideout: HTMLButtonElement;
  readonly btnSettleRetry: HTMLButtonElement;
}

export interface OverlayViewCallbacks {
  readonly getCashTargetPoint: () => { x: number; y: number };
  readonly onCloseLoot: () => void;
  readonly onTakeLootSlot: (slotUid: string) => boolean;
  readonly onTakeAllLoot: () => readonly TakenLootEntry[];
  readonly onTakeLootSlotToSafebox: (slotUid: string) => boolean;
  readonly onMoveBagToSafebox: (uid: string) => boolean;
  readonly onMoveSafeboxToBag: (uid: string) => boolean;
  readonly onCloseHideout: () => void;
  readonly onSellStashItem: (uid: string) => void;
  readonly onClearJunkStash: () => void;
  readonly onBuyMerchantOffer: (offerId: MerchantOfferId) => void;
  readonly onBuyBagUpgrade: (useCashFallback: boolean) => void;
  readonly onBuyShotgunUpgrade: (useCashFallback: boolean) => void;
  readonly onBuySafeboxUpgrade: (useCashFallback: boolean) => void;
  readonly onBuyStashUpgrade: (useCashFallback: boolean) => void;
  readonly onEquipWeapon: (weaponId: WeaponId) => void;
  readonly onToggleWeaponMod: (modId: WeaponModId) => void;
  readonly onClaimGoal: (goalId: GoalId) => void;
  readonly onSetCosmetic: (patch: Partial<CosmeticLoadout>) => void;
  readonly onDeployMap: (mapId: RaidMapId) => void;
  readonly onResumePause: () => void;
  readonly onReturnHideout: () => void;
  readonly onRestartRaid: () => void;
}

function getEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required element #${id}`);
  }
  return el as T;
}

export function queryOverlayElements(): OverlayViewElements {
  return {
    lootOverlay: getEl<HTMLElement>('loot-overlay'),
    bagPanel: getEl<HTMLElement>('bag-panel'),
    bagTitle: getEl<HTMLElement>('bag-title'),
    bagCap: getEl<HTMLElement>('bag-cap'),
    btnCloseBag: getEl<HTMLButtonElement>('btn-close-bag'),
    safeboxTitle: getEl<HTMLElement>('safebox-title'),
    safeboxCap: getEl<HTMLElement>('safebox-cap'),
    safeboxGrid: getEl<HTMLElement>('safebox-grid'),
    bagGrid: getEl<HTMLElement>('bag-grid'),
    containerPanel: getEl<HTMLElement>('container-panel'),
    containerTitle: getEl<HTMLElement>('container-title'),
    btnTakeAll: getEl<HTMLButtonElement>('btn-take-all'),
    takeAllLabel: getEl<HTMLElement>('take-all-label'),
    btnCloseLoot: getEl<HTMLButtonElement>('btn-close-loot'),
    containerGrid: getEl<HTMLElement>('container-grid'),
    hideoutOverlay: getEl<HTMLElement>('hideout-overlay'),
    stashPanel: getEl<HTMLElement>('stash-panel'),
    stashTitle: getEl<HTMLElement>('stash-title'),
    stashCap: getEl<HTMLElement>('stash-cap'),
    btnCloseStash: getEl<HTMLButtonElement>('btn-close-stash'),
    stashGrid: getEl<HTMLElement>('stash-grid'),
    workbenchPanel: getEl<HTMLElement>('workbench-panel'),
    workbenchTitle: getEl<HTMLElement>('workbench-title'),
    workbenchCash: getEl<HTMLElement>('workbench-cash'),
    btnCloseWorkbench: getEl<HTMLButtonElement>('btn-close-workbench'),
    workbenchBody: getEl<HTMLElement>('workbench-body'),
    merchantPanel: getEl<HTMLElement>('merchant-panel'),
    merchantTitle: getEl<HTMLElement>('merchant-title'),
    merchantCash: getEl<HTMLElement>('merchant-cash'),
    btnCloseMerchant: getEl<HTMLButtonElement>('btn-close-merchant'),
    btnClearJunk: getEl<HTMLButtonElement>('btn-clear-junk'),
    clearJunkLabel: getEl<HTMLElement>('clear-junk-label'),
    clearJunkVal: getEl<HTMLElement>('clear-junk-val'),
    merchantGrid: getEl<HTMLElement>('merchant-grid'),
    mirrorPanel: getEl<HTMLElement>('mirror-panel'),
    mirrorTitle: getEl<HTMLElement>('mirror-title'),
    btnCloseMirror: getEl<HTMLButtonElement>('btn-close-mirror'),
    mirrorBody: getEl<HTMLElement>('mirror-body'),
    deployPanel: getEl<HTMLElement>('deploy-panel'),
    deployTitle: getEl<HTMLElement>('deploy-title'),
    btnCloseDeploy: getEl<HTMLButtonElement>('btn-close-deploy'),
    deployBody: getEl<HTMLElement>('deploy-body'),
    flyLayer: getEl<HTMLElement>('fly-layer'),
    pauseModal: getEl<HTMLElement>('pause-modal'),
    pauseTitle: getEl<HTMLElement>('pause-title'),
    pauseLootWarning: getEl<HTMLElement>('pause-loot-warning'),
    pauseActions: getEl<HTMLElement>('pause-actions'),
    btnResume: getEl<HTMLButtonElement>('btn-resume'),
    btnPauseHideout: getEl<HTMLButtonElement>('btn-pause-hideout'),
    btnRestartPause: getEl<HTMLButtonElement>('btn-restart-pause'),
    settlementModal: getEl<HTMLElement>('settlement-modal'),
    settleTitle: getEl<HTMLElement>('settle-title'),
    settleReadonlyNotice: getEl<HTMLElement>('settle-readonly-notice'),
    settleHighlightGold: getEl<HTMLElement>('settle-highlight-gold'),
    settleGoldIcon: getEl<HTMLImageElement>('settle-gold-icon'),
    settleGoldName: getEl<HTMLElement>('settle-gold-name'),
    settleGoldVal: getEl<HTMLElement>('settle-gold-val'),
    settleValueRow: getEl<HTMLElement>('settle-value-row'),
    settleCashIcon: getEl<HTMLImageElement>('settle-cash-icon'),
    settleValue: getEl<HTMLElement>('settle-value'),
    settleBosses: getEl<HTMLElement>('settle-bosses'),
    settleExtraRow: getEl<HTMLElement>('settle-extra-row'),
    settleSafeboxSection: getEl<HTMLElement>('settle-safebox-section'),
    settleSafeboxTitle: getEl<HTMLElement>('settle-safebox-title'),
    settleSafeboxGrid: getEl<HTMLElement>('settle-safebox-grid'),
    settleGrid: getEl<HTMLElement>('settle-grid'),
    btnSettleHideout: getEl<HTMLButtonElement>('btn-settle-hideout'),
    btnSettleRetry: getEl<HTMLButtonElement>('btn-settle-retry'),
  };
}

export class OverlayView {
  private readonly el: OverlayViewElements;
  private readonly cb: OverlayViewCallbacks;

  private lastBagSig = '';
  private lastSafeboxSig = '';
  private lastContainerSig = '';
  private lastHideoutSig = '';
  private lastSettlementSig = '';
  private scanBindings: ScanBinding[] = [];
  private settleRollupRaf = 0;
  private scrollFadeRaf = 0;
  private lootOpenedAtMs = -10000;
  private hideoutOpenedAtMs = -10000;
  private readonly scrollPairs: readonly (readonly [HTMLElement, HTMLElement])[];

  constructor(el: OverlayViewElements, cb: OverlayViewCallbacks) {
    this.el = el;
    this.cb = cb;
    this.scrollPairs = [
      [this.el.bagPanel, this.el.bagGrid],
      [this.el.containerPanel, this.el.containerGrid],
      [this.el.stashPanel, this.el.stashGrid],
      [this.el.workbenchPanel, this.el.workbenchBody],
      [this.el.merchantPanel, this.el.merchantGrid],
      [this.el.mirrorPanel, this.el.mirrorBody],
    ];

    this.el.bagTitle.textContent = COPY_TITLES.bag;
    this.el.safeboxTitle.textContent = COPY_TITLES.safebox;
    this.el.takeAllLabel.textContent = COPY_BUTTONS.takeAll;
    this.el.clearJunkLabel.textContent = COPY_BUTTONS.clearJunk;
    this.el.pauseTitle.textContent = COPY_TITLES.paused;
    this.el.btnResume.textContent = COPY_BUTTONS.continuePlay;
    this.el.btnPauseHideout.textContent = COPY_BUTTONS.toHideout;
    this.el.btnRestartPause.textContent = COPY_BUTTONS.restart;
    this.el.settleCashIcon.src = getWebItemIconDataUrl('cash');
    this.el.settleSafeboxTitle.textContent = COPY_TITLES.safebox;

    this.bindEvents();
  }

  public resetCache(): void {
    this.lastBagSig = '';
    this.lastSafeboxSig = '';
    this.lastContainerSig = '';
    this.lastHideoutSig = '';
    this.lastSettlementSig = '';
    this.scanBindings = [];
    this.cancelSettleRollup();
    if (this.scrollFadeRaf !== 0) {
      cancelAnimationFrame(this.scrollFadeRaf);
      this.scrollFadeRaf = 0;
    }
  }

  private updateSingleScrollFade(panel: HTMLElement, scroller: HTMLElement): void {
    const hasMore =
      !panel.hidden &&
      scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop > 4;
    panel.classList.toggle('has-scroll-more', hasMore);
  }

  private scheduleScrollFadeRefresh(): void {
    if (this.scrollFadeRaf !== 0) {
      return;
    }
    this.scrollFadeRaf = requestAnimationFrame(() => {
      this.scrollFadeRaf = 0;
      for (let i = 0; i < this.scrollPairs.length; i += 1) {
        const [panel, scroller] = this.scrollPairs[i]!;
        this.updateSingleScrollFade(panel, scroller);
      }
    });
  }

  private cancelSettleRollup(): void {
    if (this.settleRollupRaf !== 0) {
      cancelAnimationFrame(this.settleRollupRaf);
      this.settleRollupRaf = 0;
    }
  }

  public syncPause(
    paused: boolean,
    screen: AppScreen,
    pauseLootWarning: string | null = null,
  ): void {
    const show = paused && screen !== 'settlement';
    const isRaid = screen === 'raid';
    this.el.btnPauseHideout.hidden = !isRaid;
    this.el.btnRestartPause.hidden = !isRaid;
    this.el.pauseActions.classList.toggle('pause-actions-single', !isRaid);
    if (isRaid && pauseLootWarning !== null) {
      this.el.pauseLootWarning.textContent = pauseLootWarning;
      this.el.pauseLootWarning.hidden = false;
    } else {
      this.el.pauseLootWarning.textContent = '';
      this.el.pauseLootWarning.hidden = true;
    }
    this.el.pauseModal.hidden = !show;
  }

  public syncLoot(vm: LootOverlayViewModel | null): void {
    if (vm === null) {
      this.el.lootOverlay.hidden = true;
      this.lastContainerSig = '';
      this.scanBindings = [];
      return;
    }

    if (this.el.lootOverlay.hidden) {
      this.lootOpenedAtMs = performance.now();
    }
    this.el.lootOverlay.hidden = false;
    this.el.bagCap.textContent = vm.bagCountText;
    this.el.safeboxCap.textContent = vm.safeboxCountText;
    // Pure bag mode MUST show a close button on the left panel
    this.el.btnCloseBag.hidden = !vm.bagOnly;

    const safeboxSig = `${vm.safeboxMaxSlots}|${vm.safeboxSlots
      .map((s) => `${s.uid}:${s.itemId}:${s.valueText ?? ''}:${s.countText ?? ''}:${s.wanted ? 1 : 0}`)
      .join(',')}`;
    if (safeboxSig !== this.lastSafeboxSig) {
      this.lastSafeboxSig = safeboxSig;
      this.renderSafeboxGrid(vm);
    }

    const bagSig = `${vm.bagMaxSlots}|${vm.bagSlots
      .map((s) => `${s.uid}:${s.itemId}:${s.valueText ?? ''}:${s.countText ?? ''}:${s.wanted ? 1 : 0}`)
      .join(',')}`;
    if (bagSig !== this.lastBagSig) {
      this.lastBagSig = bagSig;
      this.renderBagGrid(vm);
      this.scheduleScrollFadeRefresh();
    }

    if (vm.bagOnly) {
      this.el.containerPanel.hidden = true;
      this.el.btnTakeAll.hidden = true;
      this.lastContainerSig = '';
      this.scanBindings = [];
      this.scheduleScrollFadeRefresh();
      return;
    }

    this.el.containerPanel.hidden = false;
    const label = vm.containerLabel ?? '';
    if (this.el.containerTitle.textContent !== label) {
      this.el.containerTitle.textContent = label;
    }

    const bagFull = vm.bagSlots.length >= vm.bagMaxSlots;
    const hasRevealed = vm.containerSlots.some((s) => s.revealed && !s.taken);
    this.el.btnTakeAll.hidden = !hasRevealed;
    this.el.btnTakeAll.disabled = !vm.canTakeAnyRevealedLoot;

    const containerSig = `${label}|${bagFull ? 1 : 0}|${vm.containerSlots
      .map(
        (s) =>
          `${s.uid}:${s.revealed ? 1 : 0}:${s.taken ? 1 : 0}:${s.valueText ?? ''}:${s.countText ?? ''}:${s.wanted ? 1 : 0}`,
      )
      .join(',')}`;
    if (containerSig !== this.lastContainerSig) {
      this.lastContainerSig = containerSig;
      this.renderContainerGrid(vm.containerSlots, vm.bagSlots.length, bagFull);
      this.scheduleScrollFadeRefresh();
    } else {
      this.updateScanningProgress(vm.containerSlots);
    }
  }

  public syncHideout(vm: HideoutOverlayViewModel | null): void {
    if (vm === null) {
      this.el.hideoutOverlay.hidden = true;
      this.el.stashPanel.hidden = true;
      this.el.workbenchPanel.hidden = true;
      this.el.merchantPanel.hidden = true;
      this.el.mirrorPanel.hidden = true;
      this.el.deployPanel.hidden = true;
      this.lastHideoutSig = '';
      return;
    }

    if (this.el.hideoutOverlay.hidden) {
      this.hideoutOpenedAtMs = performance.now();
    }
    this.el.hideoutOverlay.hidden = false;

    const sig = JSON.stringify({
      kind: vm.kind,
      cash: vm.cashValue,
      cap: vm.stashCountText,
      slots: vm.stashSlots.map(
        (s) => `${s.uid}:${s.wanted ? 1 : 0}:${s.pendingConfirmSell ? 1 : 0}`,
      ),
      goals: vm.activeGoals.map(
        (g) => `${g.id}:${g.completed ? 1 : 0}:${g.canClaim ? 1 : 0}`,
      ),
      u1: `${vm.upgrade.upgraded ? 1 : 0}:${vm.upgrade.hasMaterial ? 1 : 0}:${vm.upgrade.canAffordCash ? 1 : 0}:${vm.upgrade.cashRatioText}`,
      u2: `${vm.shotgunUpgrade.upgraded ? 1 : 0}:${vm.shotgunUpgrade.hasMaterial ? 1 : 0}:${vm.shotgunUpgrade.canAffordCash ? 1 : 0}:${vm.shotgunUpgrade.cashRatioText}`,
      u3: `${vm.safeboxUpgrade.upgraded ? 1 : 0}:${vm.safeboxUpgrade.hasMaterial ? 1 : 0}:${vm.safeboxUpgrade.canAffordCash ? 1 : 0}:${vm.safeboxUpgrade.cashRatioText}`,
      u4: `${vm.stashUpgrade.upgraded ? 1 : 0}:${vm.stashUpgrade.hasMaterial ? 1 : 0}:${vm.stashUpgrade.canAffordCash ? 1 : 0}:${vm.stashUpgrade.cashRatioText}`,
      wpn: `${vm.unlockedWeapons.join(',')}|${vm.equippedWeapon}`,
      mods: `${vm.unlockedMods.join(',')}|${vm.equippedMods.optic ? 1 : 0}${vm.equippedMods.extMag ? 1 : 0}${vm.equippedMods.silencer ? 1 : 0}`,
      offers:
        vm.kind === 'merchant'
          ? vm.merchantOffers.map(
              (o) => `${o.id}:${o.owned ? 1 : 0}:${o.canAfford ? 1 : 0}:${o.actionLabel}`,
            )
          : null,
      junk: `${vm.clearJunkCount}:${vm.clearJunkValueText ?? ''}`,
      cos: `${vm.cosmetic.featherColor}:${vm.cosmetic.helmetStyle}|${vm.cosmeticUnlocks.feathers.gold_plume ? 1 : 0}${vm.cosmeticUnlocks.helmets.boss_crown ? 1 : 0}${vm.cosmeticUnlocks.helmets.nvg ? 1 : 0}`,
      trophies:
        vm.kind === 'mirror'
          ? `${vm.trophyCountText}|${vm.trophies.map((t) => (t.collected ? '1' : '0')).join('')}`
          : '',
      map: vm.selectedMapId,
    });

    if (sig === this.lastHideoutSig) {
      return;
    }
    this.lastHideoutSig = sig;

    this.el.stashPanel.hidden = vm.kind !== 'stash';
    this.el.workbenchPanel.hidden = vm.kind !== 'workbench';
    this.el.merchantPanel.hidden = vm.kind !== 'merchant';
    this.el.mirrorPanel.hidden = vm.kind !== 'mirror';
    this.el.deployPanel.hidden = vm.kind !== 'deploy';

    if (vm.kind === 'stash') {
      this.el.stashTitle.textContent = vm.title;
      this.el.stashCap.textContent = vm.stashCountText;
      this.renderStashGrid(vm);
    } else if (vm.kind === 'workbench') {
      this.el.workbenchTitle.textContent = vm.title;
      this.renderWorkbenchBody(vm);
    } else if (vm.kind === 'merchant') {
      this.el.merchantTitle.textContent = vm.title;
      this.renderMerchantBody(vm);
    } else if (vm.kind === 'mirror') {
      this.el.mirrorTitle.textContent = vm.title;
      this.renderMirrorBody(vm);
    } else {
      this.el.deployTitle.textContent = vm.title;
      this.renderDeployBody(vm);
    }
    this.scheduleScrollFadeRefresh();
  }

  public syncSettlement(vm: SettlementViewModel | null): void {
    if (vm === null) {
      this.el.settlementModal.hidden = true;
      this.lastSettlementSig = '';
      this.cancelSettleRollup();
      return;
    }

    const sig = `${vm.extracted ? 1 : 0}|${vm.totalValueNumber}|${vm.totalValueText ?? ''}|${vm.overflowCashText ?? ''}|${vm.floorCashText ?? ''}|${vm.items.length}|${vm.safeboxItems.length}|${vm.highlightGoldItem?.itemId ?? ''}|${vm.bossesDefeatedNames.join(',')}|${vm.readOnlyNotice ?? ''}`;
    if (sig === this.lastSettlementSig && !this.el.settlementModal.hidden) {
      return;
    }
    this.lastSettlementSig = sig;
    this.cancelSettleRollup();

    this.el.settleTitle.textContent = vm.title;
    this.el.settleTitle.className = vm.extracted
      ? 'settle-title extracted'
      : 'settle-title defeated';

    if (vm.readOnlyNotice !== null) {
      this.el.settleReadonlyNotice.textContent = vm.readOnlyNotice;
      this.el.settleReadonlyNotice.hidden = false;
    } else {
      this.el.settleReadonlyNotice.textContent = '';
      this.el.settleReadonlyNotice.hidden = true;
    }

    // Top highlight gold trophy showcase
    if (vm.highlightGoldItem !== null) {
      this.el.settleHighlightGold.hidden = false;
      this.el.settleGoldIcon.src = getWebItemIconDataUrl(vm.highlightGoldItem.itemId);
      this.el.settleGoldName.textContent = vm.highlightGoldItem.name;
      this.el.settleGoldVal.textContent = vm.highlightGoldItem.valueText;
    } else {
      this.el.settleHighlightGold.hidden = true;
    }

    // Animated 0.55s roll-up valuation (strict zero-value hiding)
    const finalText = vm.totalValueText ?? (vm.extracted ? null : vm.floorCashText);
    const targetNumber =
      vm.totalValueNumber > 0
        ? vm.totalValueNumber
        : parseCashDigits(finalText);
    if (finalText !== null && targetNumber > 0) {
      this.el.settleValueRow.hidden = false;
      this.startSettleValueRollup(targetNumber, finalText);
    } else {
      this.el.settleValueRow.hidden = true;
      this.el.settleValue.textContent = '';
    }

    // Defeated Boss badges
    if (vm.bossesDefeatedNames.length > 0) {
      const bFrag = document.createDocumentFragment();
      for (let i = 0; i < vm.bossesDefeatedNames.length; i += 1) {
        const badge = document.createElement('span');
        badge.className = 'settle-boss-badge';
        badge.textContent = vm.bossesDefeatedNames[i]!;
        bFrag.appendChild(badge);
      }
      this.el.settleBosses.replaceChildren(bFrag);
      this.el.settleBosses.hidden = false;
    } else {
      this.el.settleBosses.replaceChildren();
      this.el.settleBosses.hidden = true;
    }

    // Extra cash breakdown: show floor cash on defeat (even when safebox has items) and overflow cash on both extract & defeat
    const extraParts: string[] = [];
    if (
      !vm.extracted &&
      vm.floorCashText !== null &&
      (vm.safeboxItems.length > 0 ||
        (vm.totalValueText !== null && vm.totalValueText !== vm.floorCashText))
    ) {
      extraParts.push(`+${vm.floorCashText}`);
    }
    if (vm.overflowCashText !== null) {
      extraParts.push(`+${vm.overflowCashText}`);
    }
    if (extraParts.length > 0) {
      this.el.settleExtraRow.hidden = false;
      this.el.settleExtraRow.textContent = extraParts.join(' · ');
    } else {
      this.el.settleExtraRow.hidden = true;
      this.el.settleExtraRow.textContent = '';
    }

    // Independent gold-framed safebox items kept (shown on both extract & defeat!)
    if (vm.safeboxItems.length > 0) {
      this.el.settleSafeboxGrid.replaceChildren(
        this.buildSettlementCells(vm.safeboxItems, true),
      );
      this.el.settleSafeboxSection.hidden = false;
    } else {
      this.el.settleSafeboxGrid.replaceChildren();
      this.el.settleSafeboxSection.hidden = true;
    }

    // Regular extracted items
    if (vm.items.length > 0) {
      this.el.settleGrid.replaceChildren(this.buildSettlementCells(vm.items, false));
      this.el.settleGrid.hidden = false;
    } else {
      this.el.settleGrid.replaceChildren();
      this.el.settleGrid.hidden = true;
    }

    this.el.btnSettleHideout.textContent = vm.primaryActionLabel;
    this.el.btnSettleRetry.textContent = vm.secondaryActionLabel;
    this.el.settlementModal.hidden = false;
  }

  private startSettleValueRollup(target: number, finalText: string): void {
    const startMs = performance.now();
    const tick = (now: number) => {
      const t = clamp((now - startMs) / SETTLE_ROLLUP_MS, 0, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      if (t < 1) {
        const current = Math.max(1, Math.round(target * eased));
        this.el.settleValue.textContent = `$${current}`;
        this.settleRollupRaf = requestAnimationFrame(tick);
      } else {
        this.el.settleValue.textContent = finalText;
        this.settleRollupRaf = 0;
      }
    };
    this.el.settleValue.textContent = `$${Math.max(1, Math.round(target * 0.12))}`;
    this.settleRollupRaf = requestAnimationFrame(tick);
  }

  private buildSettlementCells(
    items: readonly SettlementItemViewModel[],
    safeboxHighlight: boolean,
  ): DocumentFragment {
    const frag = document.createDocumentFragment();
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i]!;
      const cell = document.createElement('div');
      cell.className = [
        'inv-cell',
        it.isGold || safeboxHighlight ? 'inv-cell-gold' : '',
      ]
        .filter(Boolean)
        .join(' ');

      const img = document.createElement('img');
      img.className = 'pixel-icon';
      img.width = 24;
      img.height = 24;
      img.alt = '';
      img.src = getWebItemIconDataUrl(it.itemId);
      cell.appendChild(img);

      const name = document.createElement('span');
      name.className = 'inv-cell-name';
      name.textContent = it.name;
      cell.appendChild(name);

      if (it.countText !== null) {
        const qty = document.createElement('span');
        qty.className = 'inv-cell-qty';
        qty.textContent = it.countText;
        cell.appendChild(qty);
      }

      frag.appendChild(cell);
    }
    return frag;
  }

  private renderSafeboxGrid(vm: LootOverlayViewModel): void {
    const frag = document.createDocumentFragment();
    const total = Math.max(1, vm.safeboxMaxSlots);

    for (let i = 0; i < total; i += 1) {
      const item = vm.safeboxSlots[i];
      if (!item) {
        const empty = document.createElement('div');
        empty.className = 'inv-cell inv-cell-safebox-empty';
        empty.dataset.safeboxIndex = String(i);
        frag.appendChild(empty);
        continue;
      }

      const cell = document.createElement('button');
      cell.type = 'button';
      cell.dataset.safeboxIndex = String(i);
      cell.className = 'inv-cell inv-cell-clickable inv-cell-safebox';
      cell.setAttribute('aria-label', COPY_BUTTONS.safeboxOut);

      if (item.wanted) {
        const dot = document.createElement('span');
        dot.className = 'wanted-dot';
        cell.appendChild(dot);
      }

      const img = document.createElement('img');
      img.className = 'pixel-icon';
      img.width = 22;
      img.height = 22;
      img.alt = '';
      img.src = getWebItemIconDataUrl(item.itemId);
      cell.appendChild(img);

      const label = document.createElement('span');
      label.className = 'inv-cell-name';
      label.textContent = item.name;
      cell.appendChild(label);

      const badgeText = item.valueText ?? item.countText;
      if (badgeText !== null) {
        const qty = document.createElement('span');
        qty.className = item.valueText !== null ? 'inv-cell-qty inv-cell-val' : 'inv-cell-qty';
        qty.textContent = badgeText;
        cell.appendChild(qty);
      }

      const uid = item.uid;
      cell.addEventListener('click', (e) => {
        e.stopPropagation();
        cell.blur();
        this.cb.onMoveSafeboxToBag(uid);
      });

      frag.appendChild(cell);
    }

    this.el.safeboxGrid.replaceChildren(frag);
  }

  private renderBagGrid(vm: LootOverlayViewModel): void {
    const frag = document.createDocumentFragment();
    const total = Math.max(9, vm.bagMaxSlots);

    for (let i = 0; i < total; i += 1) {
      const item = vm.bagSlots[i];
      if (!item) {
        const empty = document.createElement('div');
        empty.className = 'inv-cell inv-cell-empty';
        empty.dataset.slotIndex = String(i);
        frag.appendChild(empty);
        continue;
      }

      const cell = document.createElement('button');
      cell.type = 'button';
      cell.dataset.slotIndex = String(i);
      cell.className = [
        'inv-cell',
        'inv-cell-clickable',
        item.isGold ? 'inv-cell-gold' : '',
      ]
        .filter(Boolean)
        .join(' ');
      cell.setAttribute('aria-label', COPY_BUTTONS.safeboxIn);

      if (item.wanted) {
        const dot = document.createElement('span');
        dot.className = 'wanted-dot';
        cell.appendChild(dot);
      }

      const img = document.createElement('img');
      img.className = 'pixel-icon';
      img.width = 24;
      img.height = 24;
      img.alt = '';
      img.src = getWebItemIconDataUrl(item.itemId);
      cell.appendChild(img);

      const label = document.createElement('span');
      label.className = 'inv-cell-name';
      label.textContent = item.name;
      cell.appendChild(label);

      const badgeText = item.valueText ?? item.countText;
      if (badgeText !== null) {
        const qty = document.createElement('span');
        qty.className = item.valueText !== null ? 'inv-cell-qty inv-cell-val' : 'inv-cell-qty';
        qty.textContent = badgeText;
        cell.appendChild(qty);
      }

      const uid = item.uid;
      cell.addEventListener('click', (e) => {
        e.stopPropagation();
        cell.blur();
        this.cb.onMoveBagToSafebox(uid);
      });

      frag.appendChild(cell);
    }

    this.el.bagGrid.replaceChildren(frag);
  }

  private renderContainerGrid(
    slots: readonly LootSlotViewModel[],
    currentBagLen: number,
    bagFull: boolean,
  ): void {
    const frag = document.createDocumentFragment();
    this.scanBindings = [];
    const totalCells = Math.max(6, Math.ceil(slots.length / 3) * 3);

    for (let i = 0; i < totalCells; i += 1) {
      const slot = slots[i];
      if (!slot || slot.taken) {
        const empty = document.createElement('div');
        empty.className = 'inv-cell inv-cell-empty';
        frag.appendChild(empty);
        continue;
      }

      if (!slot.revealed) {
        const cell = document.createElement('div');
        cell.className =
          slot.isGold && slot.revealProgress > 0
            ? 'inv-cell inv-cell-scanning-gold'
            : 'inv-cell';

        const wrap = document.createElement('div');
        wrap.className = 'scan-wrap';

        const svgNS = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(svgNS, 'svg');
        svg.setAttribute('viewBox', '0 0 28 28');
        svg.setAttribute('class', 'scan-svg');

        const track = document.createElementNS(svgNS, 'circle');
        track.setAttribute('class', 'scan-track');
        track.setAttribute('cx', '14');
        track.setAttribute('cy', '14');
        track.setAttribute('r', '11');

        const arc = document.createElementNS(svgNS, 'circle');
        arc.setAttribute('class', 'scan-arc');
        arc.setAttribute('cx', '14');
        arc.setAttribute('cy', '14');
        arc.setAttribute('r', '11');
        arc.style.strokeDashoffset = (
          SCAN_ARC_LEN *
          (1 - clamp(slot.revealProgress, 0, 1))
        ).toFixed(2);

        svg.appendChild(track);
        svg.appendChild(arc);

        const q = document.createElement('span');
        q.className = 'scan-q';
        q.textContent = '?';

        wrap.appendChild(svg);
        wrap.appendChild(q);
        cell.appendChild(wrap);

        this.scanBindings.push({
          slotUid: slot.uid,
          cell,
          arc,
          isGold: slot.isGold,
        });

        frag.appendChild(cell);
        continue;
      }

      const cellWrap = document.createElement('div');
      cellWrap.className = 'container-cell-wrap';

      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = slot.isGold
        ? 'inv-cell inv-cell-clickable inv-cell-gold'
        : 'inv-cell inv-cell-clickable';

      if (slot.wanted) {
        const dot = document.createElement('span');
        dot.className = 'wanted-dot';
        cell.appendChild(dot);
      }

      const img = document.createElement('img');
      img.className = 'pixel-icon';
      img.width = 24;
      img.height = 24;
      img.alt = '';
      img.src = getWebItemIconDataUrl(slot.itemId);
      cell.appendChild(img);

      const label = document.createElement('span');
      label.className = 'inv-cell-name';
      label.textContent = slot.name;
      cell.appendChild(label);

      const badgeText = slot.valueText ?? slot.countText;
      if (badgeText !== null) {
        const qty = document.createElement('span');
        qty.className = slot.valueText !== null ? 'inv-cell-qty inv-cell-val' : 'inv-cell-qty';
        qty.textContent = badgeText;
        cell.appendChild(qty);
      }

      const slotUid = slot.uid;
      const itemId = slot.itemId;
      const isCurrency = itemId === 'cash';

      cell.addEventListener('click', (e) => {
        e.stopPropagation();
        cell.blur();
        const rect = cell.getBoundingClientRect();
        const startX = rect.left + rect.width * 0.5;
        const startY = rect.top + rect.height * 0.5;
        const taken = this.cb.onTakeLootSlot(slotUid);
        if (taken) {
          const target = this.getFlyTargetPoint(isCurrency, currentBagLen, false);
          this.launchFlyIcon(itemId, startX, startY, target.x, target.y);
        }
      });

      cellWrap.appendChild(cell);

      // Compact gold "存入" direct-to-safebox micro-button for non-currency loot
      if (!isCurrency) {
        const safeBtn = document.createElement('button');
        safeBtn.type = 'button';
        safeBtn.className =
          bagFull || slot.isGold
            ? 'slot-safe-btn slot-safe-btn-hi'
            : 'slot-safe-btn';
        safeBtn.textContent = COPY_BUTTONS.safeboxIn;
        safeBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          safeBtn.blur();
          const rect = cell.getBoundingClientRect();
          const startX = rect.left + rect.width * 0.5;
          const startY = rect.top + rect.height * 0.5;
          const saved = this.cb.onTakeLootSlotToSafebox(slotUid);
          if (saved) {
            const target = this.getFlyTargetPoint(false, 0, true);
            this.launchFlyIcon(itemId, startX, startY, target.x, target.y);
          }
        });
        cellWrap.appendChild(safeBtn);
      }

      frag.appendChild(cellWrap);
    }

    this.el.containerGrid.replaceChildren(frag);
  }

  private updateScanningProgress(slots: readonly LootSlotViewModel[]): void {
    for (let i = 0; i < this.scanBindings.length; i += 1) {
      const bind = this.scanBindings[i]!;
      const slot = slots.find((s) => s.uid === bind.slotUid);
      if (!slot) continue;
      const progress = clamp(slot.revealProgress, 0, 1);
      bind.arc.style.strokeDashoffset = (SCAN_ARC_LEN * (1 - progress)).toFixed(2);
      if (bind.isGold) {
        bind.cell.classList.toggle('inv-cell-scanning-gold', progress > 0);
      }
    }
  }

  private renderStashGrid(vm: HideoutOverlayViewModel): void {
    const frag = document.createDocumentFragment();
    const total = Math.max(12, vm.stashCapacity);

    for (let i = 0; i < total; i += 1) {
      const slot = vm.stashSlots[i];
      if (!slot) {
        const empty = document.createElement('div');
        empty.className = 'inv-cell inv-cell-empty';
        frag.appendChild(empty);
        continue;
      }

      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = [
        'inv-cell',
        'inv-cell-clickable',
        slot.isGold ? 'inv-cell-gold' : '',
        slot.pendingConfirmSell ? 'inv-cell-confirm' : '',
      ]
        .filter(Boolean)
        .join(' ');

      if (slot.wanted) {
        const dot = document.createElement('span');
        dot.className = 'wanted-dot';
        cell.appendChild(dot);
      }

      const img = document.createElement('img');
      img.className = 'pixel-icon';
      img.width = 24;
      img.height = 24;
      img.alt = '';
      img.src = getWebItemIconDataUrl(slot.itemId);
      cell.appendChild(img);

      const label = document.createElement('span');
      label.className = 'inv-cell-name';
      label.textContent = slot.pendingConfirmSell ? COPY_BUTTONS.confirm : slot.name;
      cell.appendChild(label);

      const val = document.createElement('span');
      val.className = 'inv-cell-qty';
      val.textContent = slot.valueText;
      cell.appendChild(val);

      const uid = slot.uid;
      cell.addEventListener('click', (e) => {
        e.stopPropagation();
        cell.blur();
        this.cb.onSellStashItem(uid);
      });

      frag.appendChild(cell);
    }

    this.el.stashGrid.replaceChildren(frag);
  }

  private renderMerchantBody(vm: HideoutOverlayViewModel): void {
    // Explicit warm-gold wallet balance (always visible, including $0)
    const walletText = vm.cashText ?? `$${vm.cashValue}`;
    this.el.merchantCash.hidden = false;
    this.el.merchantCash.textContent = walletText;

    // One-tap clear junk stash button + estimated junk value
    const hasJunk = vm.clearJunkCount > 0 && vm.clearJunkValueText !== null;
    this.el.btnClearJunk.disabled = !hasJunk;
    if (hasJunk && vm.clearJunkValueText !== null) {
      this.el.clearJunkVal.hidden = false;
      this.el.clearJunkVal.textContent = vm.clearJunkValueText;
    } else {
      this.el.clearJunkVal.hidden = true;
      this.el.clearJunkVal.textContent = '';
    }

    const frag = document.createDocumentFragment();
    for (let i = 0; i < vm.merchantOffers.length; i += 1) {
      const offer = vm.merchantOffers[i]!;
      const card = document.createElement('div');
      card.className = offer.owned ? 'mer-card mer-card-owned' : 'mer-card';

      const top = document.createElement('div');
      top.className = 'mer-top';

      const icon = document.createElement('img');
      icon.className = 'pixel-icon';
      icon.width = 22;
      icon.height = 22;
      icon.alt = '';
      icon.src = getOfferIconSrc(offer);
      top.appendChild(icon);

      const meta = document.createElement('div');
      meta.className = 'mer-meta';

      const name = document.createElement('span');
      name.className = 'mer-name';
      name.textContent = offer.label;
      meta.appendChild(name);

      const price = document.createElement('span');
      price.className = offer.canAfford ? 'mer-price' : 'mer-price mer-price-short';
      price.textContent = offer.priceText;
      meta.appendChild(price);

      top.appendChild(meta);
      card.appendChild(top);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = offer.owned ? 'mer-btn mer-btn-owned' : 'mer-btn';
      btn.disabled = offer.owned || !offer.canAfford;
      btn.textContent = offer.actionLabel;
      const offerId = offer.id;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        btn.blur();
        this.cb.onBuyMerchantOffer(offerId);
      });
      card.appendChild(btn);

      frag.appendChild(card);
    }

    this.el.merchantGrid.replaceChildren(frag);
  }

  private createUpgradeCard(
    upgrade: UpgradeCardViewModel,
    iconSrc: string,
    badgeText: string | null,
    onBuy: (useCashFallback: boolean) => void,
  ): HTMLDivElement {
    const card = document.createElement('div');
    card.className = 'wb-card';

    const head = document.createElement('div');
    head.className = 'wb-head';

    const icon = document.createElement('img');
    icon.className = 'pixel-icon';
    icon.width = 20;
    icon.height = 20;
    icon.alt = '';
    icon.src = iconSrc;
    head.appendChild(icon);

    const title = document.createElement('span');
    title.className = 'wb-title';
    title.textContent = upgrade.label;
    head.appendChild(title);

    if (badgeText !== null) {
      const span = document.createElement('span');
      span.className = 'wb-num';
      span.textContent = badgeText;
      head.appendChild(span);
    }

    card.appendChild(head);

    if (upgrade.upgraded) {
      const doneRow = document.createElement('div');
      doneRow.className = 'wb-action-row';
      const doneBtn = document.createElement('button');
      doneBtn.type = 'button';
      doneBtn.className = 'wb-btn wb-btn-done';
      doneBtn.disabled = true;
      doneBtn.textContent = upgrade.actionLabel;
      doneRow.appendChild(doneBtn);
      card.appendChild(doneRow);
      return card;
    }

    // Material upgrade row
    const matRow = document.createElement('div');
    matRow.className = 'wb-action-row';

    const matCost = document.createElement('div');
    matCost.className = 'wb-cost';
    const matImg = document.createElement('img');
    matImg.className = 'pixel-icon';
    matImg.width = 16;
    matImg.height = 16;
    matImg.alt = '';
    matImg.src = getWebItemIconDataUrl(upgrade.materialItemId);
    matCost.appendChild(matImg);

    const matText = document.createElement('span');
    matText.className = 'wb-cost-text';
    matText.textContent = `${upgrade.materialName}×1`;
    matCost.appendChild(matText);
    matRow.appendChild(matCost);

    const matBtn = document.createElement('button');
    matBtn.type = 'button';
    matBtn.className = 'wb-btn wb-btn-compact';
    matBtn.disabled = !upgrade.hasMaterial;
    matBtn.textContent = upgrade.actionLabel;
    matBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      matBtn.blur();
      onBuy(false);
    });
    matRow.appendChild(matBtn);
    card.appendChild(matRow);

    // Cash fallback row
    const cashRow = document.createElement('div');
    cashRow.className = 'wb-action-row';

    const cashCost = document.createElement('div');
    cashCost.className = 'wb-cost';
    const cashImg = document.createElement('img');
    cashImg.className = 'pixel-icon';
    cashImg.width = 16;
    cashImg.height = 16;
    cashImg.alt = '';
    cashImg.src = getWebItemIconDataUrl('cash');
    cashCost.appendChild(cashImg);

    const cashText = document.createElement('span');
    cashText.className = upgrade.canAffordCash
      ? 'wb-cost-text wb-cost-cash'
      : 'wb-cost-text wb-cost-short';
    cashText.textContent = upgrade.cashRatioText;
    cashCost.appendChild(cashText);
    cashRow.appendChild(cashCost);

    const cashBtn = document.createElement('button');
    cashBtn.type = 'button';
    cashBtn.className = 'wb-btn wb-btn-compact';
    cashBtn.disabled = !upgrade.canAffordCash;
    cashBtn.textContent = upgrade.actionLabel;
    cashBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      cashBtn.blur();
      onBuy(true);
    });
    cashRow.appendChild(cashBtn);
    card.appendChild(cashRow);

    return card;
  }

  private createGoalCard(goal: GoalViewModel): HTMLDivElement {
    const goalCard = document.createElement('div');
    goalCard.className = 'wb-goal-item';

    const left = document.createElement('div');
    left.className = 'wb-goal-info';

    const goalHead = document.createElement('span');
    goalHead.className = 'wb-goal-summary';
    goalHead.textContent = goal.summary;
    left.appendChild(goalHead);

    const reward = document.createElement('div');
    reward.className = 'wb-cost';
    const rImg = document.createElement('img');
    rImg.className = 'pixel-icon';
    rImg.width = 14;
    rImg.height = 14;
    rImg.alt = '';
    rImg.src = getWebItemIconDataUrl('cash');
    reward.appendChild(rImg);

    const rText = document.createElement('span');
    rText.className = 'wb-cost-text wb-cost-cash';
    rText.textContent = goal.rewardCashText;
    reward.appendChild(rText);
    left.appendChild(reward);

    goalCard.appendChild(left);

    const claimBtn = document.createElement('button');
    claimBtn.type = 'button';
    claimBtn.className = goal.completed
      ? 'wb-btn wb-btn-compact wb-btn-done-inline'
      : 'wb-btn wb-btn-compact wb-btn-claim';
    claimBtn.disabled = !goal.canClaim;
    claimBtn.textContent = goal.actionLabel;
    const goalId = goal.id;
    claimBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      claimBtn.blur();
      this.cb.onClaimGoal(goalId);
    });
    goalCard.appendChild(claimBtn);

    return goalCard;
  }

  private renderWorkbenchBody(vm: HideoutOverlayViewModel): void {
    // Explicit warm-gold wallet balance in header (always visible, including $0)
    const walletText = vm.cashText ?? `$${vm.cashValue}`;
    this.el.workbenchCash.hidden = false;
    this.el.workbenchCash.textContent = walletText;

    const frag = document.createDocumentFragment();

    // 1. Rolling short goals (up to 2)
    if (vm.activeGoals.length > 0) {
      const goalsWrap = document.createElement('div');
      goalsWrap.className = 'wb-section wb-goals-row';
      for (let i = 0; i < vm.activeGoals.length; i += 1) {
        goalsWrap.appendChild(this.createGoalCard(vm.activeGoals[i]!));
      }
      frag.appendChild(goalsWrap);
    }

    // 2. 4-weapon selector row (short_rifle / pump_shotgun / smg / dmr)
    const weaponsWrap = document.createElement('div');
    weaponsWrap.className = 'wb-section wb-weapons-grid';
    for (let i = 0; i < WORKBENCH_WEAPONS.length; i += 1) {
      const w = WORKBENCH_WEAPONS[i]!;
      const unlocked = vm.unlockedWeapons.indexOf(w.id) !== -1;
      const equipped = vm.equippedWeapon === w.id;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = [
        'wb-weapon-chip',
        equipped ? 'active' : '',
        !unlocked ? 'locked' : '',
      ]
        .filter(Boolean)
        .join(' ');
      btn.disabled = !unlocked || equipped;

      const img = document.createElement('img');
      img.className = 'pixel-icon';
      img.width = 22;
      img.height = 22;
      img.alt = '';
      img.src = getWebUiIconDataUrl(w.id);
      btn.appendChild(img);

      const name = document.createElement('span');
      name.className = 'wb-chip-name';
      name.textContent = w.label;
      btn.appendChild(name);

      const state = document.createElement('span');
      state.className = 'wb-chip-state';
      state.textContent = equipped
        ? COPY_BUTTONS.equipped
        : unlocked
          ? COPY_BUTTONS.equip
          : w.id === 'pump_shotgun'
            ? COPY_BUTTONS.upgrade
            : COPY_BUTTONS.merchant;
      btn.appendChild(state);

      if (unlocked && !equipped) {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          btn.blur();
          this.cb.onEquipWeapon(w.id);
        });
      }

      weaponsWrap.appendChild(btn);
    }
    frag.appendChild(weaponsWrap);

    // 3. 3-slot light weapon mod toggles (optic / ext_mag / silencer)
    const modsWrap = document.createElement('div');
    modsWrap.className = 'wb-section wb-mods-row';
    for (let i = 0; i < WORKBENCH_MODS.length; i += 1) {
      const m = WORKBENCH_MODS[i]!;
      const unlocked = vm.unlockedMods.indexOf(m.id) !== -1;
      const enabled =
        m.id === 'optic'
          ? vm.equippedMods.optic
          : m.id === 'ext_mag'
            ? vm.equippedMods.extMag
            : vm.equippedMods.silencer;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = [
        'wb-mod-chip',
        enabled ? 'active' : '',
        !unlocked ? 'locked' : '',
      ]
        .filter(Boolean)
        .join(' ');
      btn.disabled = !unlocked;

      const img = document.createElement('img');
      img.className = 'pixel-icon';
      img.width = 18;
      img.height = 18;
      img.alt = '';
      img.src = getWebUiIconDataUrl(m.id);
      btn.appendChild(img);

      const label = document.createElement('span');
      label.textContent = m.label;
      btn.appendChild(label);

      const dot = document.createElement('span');
      dot.className = enabled ? 'wb-mod-dot on' : 'wb-mod-dot';
      btn.appendChild(dot);

      if (unlocked) {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          btn.blur();
          this.cb.onToggleWeaponMod(m.id);
        });
      }

      modsWrap.appendChild(btn);
    }
    frag.appendChild(modsWrap);

    // 4. Compact 2x2 upgrade cards (bag / shotgun / safebox / stash)
    const upGrid = document.createElement('div');
    upGrid.className = 'wb-upgrades-grid';

    upGrid.appendChild(
      this.createUpgradeCard(
        vm.upgrade,
        getWebUiIconDataUrl('bag_icon'),
        '9→12',
        (useCash) => this.cb.onBuyBagUpgrade(useCash),
      ),
    );
    upGrid.appendChild(
      this.createUpgradeCard(
        vm.shotgunUpgrade,
        getWebUiIconDataUrl('pump_shotgun'),
        COPY_BUTTONS.pellets5,
        (useCash) => this.cb.onBuyShotgunUpgrade(useCash),
      ),
    );
    upGrid.appendChild(
      this.createUpgradeCard(
        vm.safeboxUpgrade,
        getWebItemIconDataUrl('gold_egg'),
        '1→2',
        (useCash) => this.cb.onBuySafeboxUpgrade(useCash),
      ),
    );
    upGrid.appendChild(
      this.createUpgradeCard(
        vm.stashUpgrade,
        getWebItemIconDataUrl('battery'),
        '12→24',
        (useCash) => this.cb.onBuyStashUpgrade(useCash),
      ),
    );

    frag.appendChild(upGrid);
    this.el.workbenchBody.replaceChildren(frag);
  }

  private renderMirrorBody(vm: HideoutOverlayViewModel): void {
    const frag = document.createDocumentFragment();

    // Row 1: 4 Feather color swatches (<= 2 chars each, >= 44px height)
    const featherGroup = document.createElement('div');
    featherGroup.className = 'mirror-group';
    const featherLabel = document.createElement('span');
    featherLabel.className = 'mirror-label';
    featherLabel.textContent = COPY_BUTTONS.feather;
    featherGroup.appendChild(featherLabel);

    const featherRow = document.createElement('div');
    featherRow.className = 'mirror-row mirror-row-feathers';
    for (let i = 0; i < FEATHER_OPTIONS.length; i += 1) {
      const opt = FEATHER_OPTIONS[i]!;
      const unlocked = Boolean(vm.cosmeticUnlocks.feathers[opt.id]);
      const active = unlocked && vm.cosmetic.featherColor === opt.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = [
        'mirror-chip',
        opt.achievement && unlocked ? 'achievement' : '',
        active ? 'active' : '',
        !unlocked ? 'locked' : '',
      ]
        .filter(Boolean)
        .join(' ');
      btn.disabled = !unlocked;

      const swatch = document.createElement('span');
      swatch.className = 'mirror-swatch';
      swatch.style.background = opt.swatch;
      btn.appendChild(swatch);

      const text = document.createElement('span');
      text.textContent = opt.label;
      btn.appendChild(text);

      if (!unlocked) {
        btn.appendChild(createLockSvgIcon());
      } else {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          btn.blur();
          this.cb.onSetCosmetic({ featherColor: opt.id });
        });
      }
      featherRow.appendChild(btn);
    }
    featherGroup.appendChild(featherRow);
    frag.appendChild(featherGroup);

    // Row 2: 5 Helmet style chips (<= 2 chars each, >= 44px height)
    const helmetGroup = document.createElement('div');
    helmetGroup.className = 'mirror-group';
    const helmetLabel = document.createElement('span');
    helmetLabel.className = 'mirror-label';
    helmetLabel.textContent = COPY_BUTTONS.helmet;
    helmetGroup.appendChild(helmetLabel);

    const helmetRow = document.createElement('div');
    helmetRow.className = 'mirror-row mirror-row-helmets';
    for (let i = 0; i < HELMET_OPTIONS.length; i += 1) {
      const opt = HELMET_OPTIONS[i]!;
      const unlocked = Boolean(vm.cosmeticUnlocks.helmets[opt.id]);
      const active = unlocked && vm.cosmetic.helmetStyle === opt.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = [
        'mirror-chip',
        opt.achievement && unlocked ? 'achievement' : '',
        active ? 'active' : '',
        !unlocked ? 'locked' : '',
      ]
        .filter(Boolean)
        .join(' ');
      btn.disabled = !unlocked;

      const swatch = document.createElement('span');
      swatch.className = 'mirror-swatch mirror-swatch-hat';
      swatch.style.background = opt.swatch;
      btn.appendChild(swatch);

      const text = document.createElement('span');
      text.textContent = opt.label;
      btn.appendChild(text);

      if (!unlocked) {
        btn.appendChild(createLockSvgIcon());
      } else {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          btn.blur();
          this.cb.onSetCosmetic({ helmetStyle: opt.id });
        });
      }
      helmetRow.appendChild(btn);
    }
    helmetGroup.appendChild(helmetRow);
    frag.appendChild(helmetGroup);

    // Row 3: Compact 4x2 Trophy Wall (4 loot treasures + 4 Boss emblems)
    const trophySection = document.createElement('div');
    trophySection.className = 'mirror-trophy-section';

    const trophyHead = document.createElement('div');
    trophyHead.className = 'mirror-trophy-head';

    const trophyTitle = document.createElement('span');
    trophyTitle.className = 'mirror-label';
    trophyTitle.textContent = COPY_TITLES.trophyWall;
    trophyHead.appendChild(trophyTitle);

    const trophyCount = document.createElement('span');
    trophyCount.className = 'mirror-trophy-count';
    trophyCount.textContent = vm.trophyCountText;
    trophyHead.appendChild(trophyCount);
    trophySection.appendChild(trophyHead);

    const trophyGrid = document.createElement('div');
    trophyGrid.className = 'trophy-grid';
    for (let i = 0; i < vm.trophies.length; i += 1) {
      const trophy = vm.trophies[i]!;
      const cell = document.createElement('div');
      cell.className = [
        'trophy-cell',
        trophy.collected ? 'collected' : 'uncollected',
        trophy.kind === 'boss' ? 'trophy-cell-boss' : 'trophy-cell-loot',
      ].join(' ');
      cell.dataset.trophyId = trophy.id;

      if (trophy.kind === 'loot' && trophy.itemId !== undefined) {
        const icon = document.createElement('img');
        icon.className = 'pixel-icon trophy-icon';
        icon.width = 18;
        icon.height = 18;
        icon.alt = '';
        icon.src = getWebItemIconDataUrl(trophy.itemId);
        cell.appendChild(icon);
      } else {
        cell.appendChild(createBossTrophyBadgeSvg());
      }

      const name = document.createElement('span');
      name.className = 'trophy-name';
      name.textContent = trophy.label;
      cell.appendChild(name);

      trophyGrid.appendChild(cell);
    }
    trophySection.appendChild(trophyGrid);
    frag.appendChild(trophySection);

    this.el.mirrorBody.replaceChildren(frag);
  }

  private renderDeployBody(vm: HideoutOverlayViewModel): void {
    const frag = document.createDocumentFragment();
    const row = document.createElement('div');
    row.className = 'deploy-row';

    for (let i = 0; i < DEPLOY_MAPS.length; i += 1) {
      const m = DEPLOY_MAPS[i]!;
      const isSelected = vm.selectedMapId === m.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = isSelected ? 'deploy-map-btn selected' : 'deploy-map-btn';
      btn.dataset.mapId = m.id;

      const bar = document.createElement('span');
      bar.className = 'deploy-map-dot';
      bar.style.background = m.accent;
      btn.appendChild(bar);

      const label = document.createElement('span');
      label.className = 'deploy-map-name';
      label.textContent = m.label;
      btn.appendChild(label);

      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        btn.blur();
        this.cb.onDeployMap(m.id);
      });
      row.appendChild(btn);
    }

    frag.appendChild(row);
    this.el.deployBody.replaceChildren(frag);
  }

  private getFlyTargetPoint(
    isCurrency: boolean,
    targetBagSlotIndex: number,
    toSafebox: boolean,
  ): { x: number; y: number } {
    if (isCurrency) {
      return this.cb.getCashTargetPoint();
    }
    if (toSafebox) {
      const rect = this.el.safeboxGrid.getBoundingClientRect();
      return {
        x: rect.left + rect.width * 0.5,
        y: rect.top + rect.height * 0.5,
      };
    }
    const slotEl = this.el.bagGrid.children[
      clamp(targetBagSlotIndex, 0, Math.max(0, this.el.bagGrid.children.length - 1))
    ] as HTMLElement | undefined;
    const rect = slotEl
      ? slotEl.getBoundingClientRect()
      : this.el.bagGrid.getBoundingClientRect();
    return {
      x: rect.left + rect.width * 0.5,
      y: rect.top + rect.height * 0.5,
    };
  }

  private launchFlyIcon(
    itemId: ItemKind,
    startX: number,
    startY: number,
    endX: number,
    endY: number,
  ): void {
    const img = document.createElement('img');
    img.className = 'fly-icon';
    img.src = getWebItemIconDataUrl(itemId);
    img.alt = '';
    this.el.flyLayer.appendChild(img);

    const ctrlX = (startX + endX) * 0.5;
    const ctrlY = Math.min(startY, endY) - 52;
    const durationMs = 180;
    const startMs = performance.now();

    const step = (now: number) => {
      const t = clamp((now - startMs) / durationMs, 0, 1);
      const eased = 1 - (1 - t) * (1 - t);
      const inv = 1 - eased;
      const x =
        inv * inv * startX + 2 * inv * eased * ctrlX + eased * eased * endX;
      const y =
        inv * inv * startY + 2 * inv * eased * ctrlY + eased * eased * endY;
      const scale = 1.16 - 0.42 * eased;
      const opacity = t > 0.78 ? 1 - (t - 0.78) / 0.22 : 1;

      img.style.transform = `translate3d(${(x - 13).toFixed(1)}px, ${(y - 13).toFixed(1)}px, 0) scale(${scale.toFixed(2)})`;
      img.style.opacity = opacity.toFixed(2);

      if (t < 1) {
        requestAnimationFrame(step);
      } else {
        img.remove();
      }
    };

    requestAnimationFrame(step);
  }

  private bindEvents(): void {
    // Clicking transparent center closes loot / hideout immediately (V8),
    // with open-grace guard so the opening tap's trailing click/pointer event NEVER immediately closes the panel.
    const handleLootBackdropClose = (e: Event): void => {
      if (this.el.lootOverlay.hidden || e.target !== this.el.lootOverlay) {
        return;
      }
      if (performance.now() - this.lootOpenedAtMs < 320) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      this.cb.onCloseLoot();
    };
    this.el.lootOverlay.addEventListener('pointerdown', handleLootBackdropClose);
    this.el.lootOverlay.addEventListener('click', handleLootBackdropClose);

    this.el.btnCloseBag.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.btnCloseBag.blur();
      this.cb.onCloseLoot();
    });

    this.el.btnTakeAll.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.btnTakeAll.blur();
      const taken = this.cb.onTakeAllLoot();
      if (taken.length > 0) {
        const rect = this.el.containerGrid.getBoundingClientRect();
        const startX = rect.left + rect.width * 0.5;
        const startY = rect.top + Math.min(rect.height * 0.45, 72);
        const count = Math.min(taken.length, 5);
        for (let i = 0; i < count; i += 1) {
          const itemId = taken[i]!.itemId;
          const isCurrency = itemId === 'cash';
          const target = this.getFlyTargetPoint(isCurrency, i, false);
          this.launchFlyIcon(
            itemId,
            startX + (i - (count - 1) * 0.5) * 14,
            startY,
            target.x,
            target.y,
          );
        }
      }
    });

    this.el.btnCloseLoot.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.btnCloseLoot.blur();
      this.cb.onCloseLoot();
    });

    for (let i = 0; i < this.scrollPairs.length; i += 1) {
      const [panel, scroller] = this.scrollPairs[i]!;
      scroller.addEventListener(
        'scroll',
        () => {
          this.updateSingleScrollFade(panel, scroller);
        },
        { passive: true },
      );
    }
    window.addEventListener('resize', () => {
      this.scheduleScrollFadeRefresh();
    });

    const handleHideoutBackdropClose = (e: Event): void => {
      if (this.el.hideoutOverlay.hidden || e.target !== this.el.hideoutOverlay) {
        return;
      }
      if (performance.now() - this.hideoutOpenedAtMs < 320) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      this.cb.onCloseHideout();
    };
    this.el.hideoutOverlay.addEventListener('pointerdown', handleHideoutBackdropClose);
    this.el.hideoutOverlay.addEventListener('click', handleHideoutBackdropClose);

    this.el.btnCloseStash.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.btnCloseStash.blur();
      this.cb.onCloseHideout();
    });

    this.el.btnCloseWorkbench.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.btnCloseWorkbench.blur();
      this.cb.onCloseHideout();
    });

    this.el.btnCloseMerchant.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.btnCloseMerchant.blur();
      this.cb.onCloseHideout();
    });

    this.el.btnClearJunk.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.btnClearJunk.blur();
      this.cb.onClearJunkStash();
    });

    this.el.btnCloseMirror.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.btnCloseMirror.blur();
      this.cb.onCloseHideout();
    });

    this.el.btnCloseDeploy.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.btnCloseDeploy.blur();
      this.cb.onCloseHideout();
    });

    // Pause actions
    this.el.btnResume.addEventListener('click', () => {
      this.el.btnResume.blur();
      this.cb.onResumePause();
    });

    this.el.btnPauseHideout.addEventListener('click', () => {
      this.el.btnPauseHideout.blur();
      this.cb.onReturnHideout();
    });

    this.el.btnRestartPause.addEventListener('click', () => {
      this.el.btnRestartPause.blur();
      this.cb.onRestartRaid();
    });

    // Settlement dual exit actions
    this.el.btnSettleHideout.addEventListener('click', () => {
      this.el.btnSettleHideout.blur();
      this.cb.onReturnHideout();
    });

    this.el.btnSettleRetry.addEventListener('click', () => {
      this.el.btnSettleRetry.blur();
      this.cb.onRestartRaid();
    });
  }
}
