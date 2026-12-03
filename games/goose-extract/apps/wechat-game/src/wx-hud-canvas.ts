import type {
  CosmeticLoadout,
  FeatherColorId,
  GoalId,
  HelmetStyleId,
  HideoutStationKind,
  ItemKind,
  MapId,
  MerchantOfferId,
  RaidMapId,
  WeaponId,
  WeaponModId,
} from '@goose-extract/core';
import {
  PALETTE,
  getItemIconCanvas,
  getUiIconCanvas,
  type OffscreenCanvasFactory,
  type OffscreenCanvasLike,
  type UiIconKind,
} from '@goose-extract/render';
import {
  COPY_BUTTONS,
  COPY_COMPLIANCE,
  COPY_TITLES,
  type HideoutOverlayViewModel,
  type HudViewModel,
  type LootOverlayViewModel,
  type MinimapViewModel,
  type SettlementViewModel,
  type UpgradeCardViewModel,
} from '@goose-extract/session';
import {
  ZERO_SAFE_AREA_INSETS,
  computeCapsuleSafeInsets,
  type CapsuleSafeInsets,
  type SafeAreaInsets,
  type WxMenuButtonRect,
} from './wx-host.ts';

export type WxHudCommand =
  | { readonly type: 'noop' }
  | { readonly type: 'dismiss_title' }
  | { readonly type: 'toggle_minimap' }
  | { readonly type: 'toggle_mute' }
  | { readonly type: 'toggle_pause' }
  | { readonly type: 'resume' }
  | { readonly type: 'restart_raid' }
  | { readonly type: 'enter_hideout' }
  | { readonly type: 'deploy_raid' }
  | { readonly type: 'select_deploy_map'; readonly mapId: RaidMapId }
  | { readonly type: 'open_station'; readonly kind: HideoutStationKind }
  | { readonly type: 'close_overlay' }
  | { readonly type: 'toggle_bag' }
  | { readonly type: 'quick_heal' }
  | { readonly type: 'interact' }
  | { readonly type: 'roll' }
  | { readonly type: 'reload' }
  | { readonly type: 'throw_grenade' }
  | { readonly type: 'take_loot'; readonly slotUid: string }
  | { readonly type: 'take_all_loot' }
  | { readonly type: 'take_loot_to_safebox'; readonly slotUid: string }
  | { readonly type: 'move_bag_to_safebox'; readonly uid: string }
  | { readonly type: 'move_safebox_to_bag'; readonly uid: string }
  | { readonly type: 'sell_stash'; readonly uid: string }
  | { readonly type: 'clear_junk' }
  | { readonly type: 'buy_merchant_offer'; readonly offerId: MerchantOfferId }
  | { readonly type: 'buy_upgrade'; readonly useCashFallback: boolean }
  | { readonly type: 'buy_shotgun_upgrade'; readonly useCashFallback: boolean }
  | { readonly type: 'buy_safebox_upgrade'; readonly useCashFallback: boolean }
  | { readonly type: 'buy_stash_upgrade'; readonly useCashFallback: boolean }
  | { readonly type: 'equip_weapon'; readonly weaponId: WeaponId }
  | { readonly type: 'toggle_mod'; readonly modId: WeaponModId }
  | { readonly type: 'claim_goal' }
  | { readonly type: 'claim_secondary_goal' }
  | { readonly type: 'claim_goal_by_id'; readonly goalId: GoalId }
  | { readonly type: 'set_cosmetic'; readonly cosmetic: Partial<CosmeticLoadout> };

export interface WxHudAreaRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface WxHudLayoutRect extends WxHudAreaRect {
  readonly id: string;
  readonly command: WxHudCommand;
}

export interface WxStickVisual {
  readonly active: boolean;
  readonly originX: number;
  readonly originY: number;
  readonly knobX: number;
  readonly knobY: number;
  readonly radius: number;
  readonly firing?: boolean;
  readonly cancelled?: boolean;
}

export interface WxCritFlashVisual {
  readonly x: number;
  readonly y: number;
  readonly alpha: number;
}

export interface WxDamageArcVisual {
  readonly angleRad: number;
  readonly alpha: number;
}

export interface WxDamageFloatVisual {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly crit: boolean;
  readonly alpha: number;
}

export interface WxExtractionDirVisual {
  readonly dx: number;
  readonly dy: number;
  readonly distanceMeters: number;
  readonly onScreen: boolean;
}

export interface WxPlayerOverheadVisual {
  readonly x: number;
  readonly y: number;
  readonly visible: boolean;
}

export interface WxHudDrawInput {
  readonly hud: HudViewModel;
  readonly loot: LootOverlayViewModel | null;
  readonly hideout: HideoutOverlayViewModel | null;
  readonly settlement: SettlementViewModel | null;
  readonly minimap?: MinimapViewModel | null;
  readonly muted: boolean;
  readonly bagOnly: boolean;
  readonly moveStick: WxStickVisual;
  readonly aimStick: WxStickVisual;
  readonly critFlash: WxCritFlashVisual | null;
  readonly damageArc?: WxDamageArcVisual | null;
  readonly damageFloats?: readonly WxDamageFloatVisual[];
  readonly extractionDir?: WxExtractionDirVisual | null;
  readonly playerOverhead?: WxPlayerOverheadVisual | null;
}

export interface WxHudMetrics {
  readonly persistentAreaPx: number;
  readonly screenAreaPx: number;
  readonly hudAreaRatio: number;
  readonly activeSticksIncluded: number;
  readonly rectCount: number;
}

export interface WxHudLayoutSnapshot {
  readonly width: number;
  readonly height: number;
  readonly dpr: number;
  readonly topSafeClearanceHeight: number;
  readonly hudAreaRatio: number;
  readonly persistentAreaPx: number;
  readonly activeSticksIncluded: number;
  readonly safeArea: SafeAreaInsets;
  readonly capsuleInsets: CapsuleSafeInsets;
  readonly hitRects: readonly WxHudLayoutRect[];
}

const FONT_FAMILY = 'sans-serif';

const COLOR_PANEL_BG = 'rgba(22, 24, 29, 0.86)';
const COLOR_PANEL_BORDER = '#554A3E';
const COLOR_SLOT_BG = 'rgba(34, 37, 45, 0.90)';
const COLOR_SLOT_BORDER = '#675D50';
const COLOR_GOLD_BORDER = '#E8BE4A';
const COLOR_ACCENT_GREEN = '#52E685';
const COLOR_ACCENT_AMBER = '#F0B642';
const COLOR_ACCENT_RED = '#E05A47';
const COLOR_ARMOR_BLUE = '#58B6F2';
const COLOR_BOSS_DARK_RED = '#9B2626';
const COLOR_TEXT_MAIN = '#F5EFE0';
const COLOR_TEXT_SUB = '#C2B8A6';

const MINIMAP_CACHE_W = 240;
const MINIMAP_CACHE_H = 168;

/** Reference resting ring for right aim stick (bottom-right thumb zone) used to guarantee >= 32px action clearance. */
export const RIGHT_STICK_REST_RADIUS = 44;

export function getRightStickRestCenter(
  width: number,
  height: number,
  safeArea: SafeAreaInsets = ZERO_SAFE_AREA_INSETS,
): { x: number; y: number; radius: number } {
  const rightMargin = Math.max(20, safeArea.right + 12);
  const bottomMargin = Math.max(16, safeArea.bottom + 8);
  return {
    x: width - RIGHT_STICK_REST_RADIUS - rightMargin,
    y: height - RIGHT_STICK_REST_RADIUS - bottomMargin,
    radius: RIGHT_STICK_REST_RADIUS,
  };
}

function isAmmoFull(ammoText: string, reloadProgress: number | null): boolean {
  if (reloadProgress !== null) return false;
  const slashIdx = ammoText.indexOf('/');
  if (slashIdx <= 0) return false;
  const cur = Number(ammoText.slice(0, slashIdx));
  const max = Number(ammoText.slice(slashIdx + 1));
  return Number.isFinite(cur) && Number.isFinite(max) && max > 0 && cur >= max;
}

/**
 * Exact axis-aligned rectangle union area via X-sweep line.
 * Prevents double-counting overlapping HUD rects and accurately measures
 * the true persistent HUD coverage (including active dual floating joysticks).
 */
export function computeRectUnionArea(
  rects: readonly WxHudAreaRect[],
  clampWidth: number,
  clampHeight: number,
): number {
  if (rects.length === 0 || clampWidth <= 0 || clampHeight <= 0) {
    return 0;
  }

  const clipped: { x1: number; y1: number; x2: number; y2: number }[] = [];
  const xs: number[] = [];

  for (let i = 0; i < rects.length; i += 1) {
    const r = rects[i]!;
    const x1 = Math.max(0, Math.min(clampWidth, r.x));
    const y1 = Math.max(0, Math.min(clampHeight, r.y));
    const x2 = Math.max(0, Math.min(clampWidth, r.x + r.w));
    const y2 = Math.max(0, Math.min(clampHeight, r.y + r.h));
    if (x2 > x1 && y2 > y1) {
      clipped.push({ x1, y1, x2, y2 });
      xs.push(x1, x2);
    }
  }

  if (clipped.length === 0) {
    return 0;
  }

  xs.sort((a, b) => a - b);
  let totalArea = 0;

  for (let i = 0; i < xs.length - 1; i += 1) {
    const left = xs[i]!;
    const right = xs[i + 1]!;
    const width = right - left;
    if (width <= 1e-6) continue;

    const intervals: [number, number][] = [];
    for (let j = 0; j < clipped.length; j += 1) {
      const c = clipped[j]!;
      if (c.x1 <= left + 1e-6 && c.x2 >= right - 1e-6) {
        intervals.push([c.y1, c.y2]);
      }
    }
    if (intervals.length === 0) continue;

    intervals.sort((a, b) => a[0] - b[0]);
    let coveredY = 0;
    let curStart = intervals[0]![0];
    let curEnd = intervals[0]![1];
    for (let k = 1; k < intervals.length; k += 1) {
      const [s, e] = intervals[k]!;
      if (s <= curEnd) {
        if (e > curEnd) curEnd = e;
      } else {
        coveredY += curEnd - curStart;
        curStart = s;
        curEnd = e;
      }
    }
    coveredY += curEnd - curStart;
    totalArea += width * coveredY;
  }

  return totalArea;
}

function fillRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
  ctx.fill();
}

function trySetLineDash(
  ctx: CanvasRenderingContext2D,
  segments: number[],
): void {
  const dashCapable = ctx as unknown as { setLineDash?: (s: number[]) => void };
  if (typeof dashCapable.setLineDash === 'function') {
    dashCapable.setLineDash(segments);
  }
}

function strokeRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
  ctx.stroke();
}

function fillTacticalPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  borderColor = COLOR_PANEL_BORDER,
  accentTopBar = true,
): void {
  ctx.fillStyle = COLOR_PANEL_BG;
  fillRoundRect(ctx, x, y, w, h, 4);
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.6;
  strokeRoundRect(ctx, x, y, w, h, 4);
  if (accentTopBar) {
    ctx.fillStyle = 'rgba(240, 182, 66, 0.78)';
    ctx.fillRect(x + 2, y + 1, Math.max(0, w - 4), 2);
  }
}

function quantizeHudCoord(value: number, step = 2): number {
  return Math.round(value / step) * step;
}

function computeHudSignature(input: WxHudDrawInput): string {
  const {
    hud,
    loot,
    hideout,
    settlement,
    minimap,
    muted,
    bagOnly,
    moveStick,
    aimStick,
    critFlash,
    damageArc,
    damageFloats,
    extractionDir,
    playerOverhead,
  } = input;

  const parts: string[] = [
    hud.screen,
    hud.mapId,
    hud.titleCoverVisible ? '1' : '0',
    hud.weaponId,
    `${hud.mods.optic ? 1 : 0}${hud.mods.extMag ? 1 : 0}${hud.mods.silencer ? 1 : 0}`,
    hud.cosmetic.featherColor,
    hud.cosmetic.helmetStyle,
    hud.paused ? '1' : '0',
    hud.pauseLootWarning ?? '',
    muted ? '1' : '0',
    bagOnly ? '1' : '0',
    hud.readOnlyNotice ?? '',
    String(Math.round(hud.hpRatio * 100)),
    `${hud.armorTier}:${Math.round(hud.armorRatio * 100)}`,
    hud.ammoText,
    hud.isLowAmmo ? '1' : '0',
    hud.reloadProgress === null ? '' : String(Math.round(hud.reloadProgress * 50)),
    `${hud.grenades}/${hud.maxGrenades}`,
    hud.extractProgress
      ? `${Math.round(hud.extractProgress.ratio * 50)}:${hud.extractProgress.secondsLeftText}`
      : '',
    hud.cashText ?? '',
    hud.quickHeal ? `${hud.quickHeal.itemId}:${hud.quickHeal.countText}` : '',
    hud.bagCountText,
    hud.safeboxCountText,
    hud.activeBoss ? `${hud.activeBoss.id}:${Math.round(hud.activeBoss.hpRatio * 100)}` : '',
    extractionDir
      ? `${Math.round(Math.atan2(extractionDir.dy, extractionDir.dx) * 32)},${Math.max(1, Math.round(extractionDir.distanceMeters))},${extractionDir.onScreen ? 1 : 0}`
      : '',
    playerOverhead && playerOverhead.visible
      ? `oh:${quantizeHudCoord(playerOverhead.x)},${quantizeHudCoord(playerOverhead.y)}`
      : 'oh:0',
    hud.interactPrompt ? `${hud.interactPrompt.targetId}:${hud.interactPrompt.actionLabel}` : '',
    hud.openContainerId ?? '',
    moveStick.active
      ? `m:${quantizeHudCoord(moveStick.originX)},${quantizeHudCoord(moveStick.originY)},${quantizeHudCoord(moveStick.knobX)},${quantizeHudCoord(moveStick.knobY)}`
      : 'm:0',
    aimStick.active
      ? `a:${quantizeHudCoord(aimStick.originX)},${quantizeHudCoord(aimStick.originY)},${quantizeHudCoord(aimStick.knobX)},${quantizeHudCoord(aimStick.knobY)},${aimStick.firing ? 1 : 0},${aimStick.cancelled ? 1 : 0}`
      : 'a:0',
    critFlash
      ? `c:${quantizeHudCoord(critFlash.x)},${quantizeHudCoord(critFlash.y)},${Math.round(critFlash.alpha * 10)}`
      : 'c:0',
    damageArc
      ? `d:${Math.round(damageArc.angleRad * 16)},${Math.round(damageArc.alpha * 10)}`
      : 'd:0',
  ];

  if (damageFloats && damageFloats.length > 0) {
    parts.push('F', String(damageFloats.length));
    for (let i = 0; i < damageFloats.length; i += 1) {
      const f = damageFloats[i]!;
      parts.push(
        `${f.id}:${quantizeHudCoord(f.x)},${quantizeHudCoord(f.y)},${Math.round(f.alpha * 10)}`,
      );
    }
  }

  if (minimap) {
    parts.push(
      'M',
      minimap.mapId,
      String(Math.round(minimap.playerX * 4)),
      String(Math.round(minimap.playerZ * 4)),
      String(Math.round(minimap.playerYaw * 10)),
      minimap.bosses
        .map((b) => `${b.alive ? 1 : 0}:${Math.round(b.x * 2)},${Math.round(b.z * 2)}`)
        .join(';'),
      String(minimap.vaults.filter((v) => v.unlocked).length),
    );
  }

  if (loot) {
    parts.push(
      'L',
      loot.bagOnly ? '1' : '0',
      loot.containerLabel ?? '',
      loot.bagCountText,
      loot.safeboxCountText,
      loot.canTakeAnyRevealedLoot ? '1' : '0',
    );
    for (let i = 0; i < loot.bagSlots.length; i += 1) {
      const s = loot.bagSlots[i]!;
      parts.push(s.uid, s.valueText ?? '', s.countText ?? '', s.wanted ? 'w' : '');
    }
    for (let i = 0; i < loot.safeboxSlots.length; i += 1) {
      const s = loot.safeboxSlots[i]!;
      parts.push('sb', s.uid, s.valueText ?? '', s.countText ?? '');
    }
    for (let i = 0; i < loot.containerSlots.length; i += 1) {
      const s = loot.containerSlots[i]!;
      parts.push(
        s.uid,
        s.revealed ? 'r' : String(Math.round(s.revealProgress * 20)),
        s.taken ? 't' : 'o',
        s.valueText ?? '',
        s.wanted ? 'w' : '',
      );
    }
  }

  if (hideout) {
    parts.push(
      'H',
      hideout.kind,
      hideout.cashText ?? '',
      String(hideout.cashValue),
      hideout.stashCountText,
      hideout.selectedMapId,
      hideout.equippedWeapon,
      hideout.unlockedWeapons.join(','),
      hideout.unlockedMods.join(','),
      `${hideout.equippedMods.optic ? 1 : 0}${hideout.equippedMods.extMag ? 1 : 0}${hideout.equippedMods.silencer ? 1 : 0}`,
      `${hideout.armorTier}:${hideout.armorDurability}:${hideout.grenades}`,
      `${hideout.clearJunkCount}:${hideout.clearJunkValueText ?? ''}`,
      `${hideout.cosmetic.featherColor}:${hideout.cosmetic.helmetStyle}`,
      `${hideout.cosmeticUnlocks.feathers.gold_plume ? 1 : 0}${hideout.cosmeticUnlocks.helmets.boss_crown ? 1 : 0}${hideout.cosmeticUnlocks.helmets.nvg ? 1 : 0}`,
      `${hideout.trophyCountText}:${hideout.trophies.map((t) => (t.collected ? '1' : '0')).join('')}`,
      hideout.activeGoals
        .map((g) => `${g.id}:${g.completed ? 1 : 0}:${g.canClaim ? 1 : 0}`)
        .join(';'),
      `${hideout.upgrade.upgraded ? 1 : 0}:${hideout.upgrade.hasMaterial ? 1 : 0}:${hideout.upgrade.canAffordCash ? 1 : 0}`,
      `${hideout.shotgunUpgrade.upgraded ? 1 : 0}:${hideout.shotgunUpgrade.hasMaterial ? 1 : 0}:${hideout.shotgunUpgrade.canAffordCash ? 1 : 0}`,
      `${hideout.safeboxUpgrade.upgraded ? 1 : 0}:${hideout.safeboxUpgrade.hasMaterial ? 1 : 0}:${hideout.safeboxUpgrade.canAffordCash ? 1 : 0}`,
      `${hideout.stashUpgrade.upgraded ? 1 : 0}:${hideout.stashUpgrade.hasMaterial ? 1 : 0}:${hideout.stashUpgrade.canAffordCash ? 1 : 0}`,
    );
    for (let i = 0; i < hideout.stashSlots.length; i += 1) {
      const s = hideout.stashSlots[i]!;
      parts.push(s.uid, s.pendingConfirmSell ? 'c' : '', s.wanted ? 'w' : '');
    }
    if (hideout.kind === 'merchant') {
      for (let i = 0; i < hideout.merchantOffers.length; i += 1) {
        const o = hideout.merchantOffers[i]!;
        parts.push(o.id, o.owned ? '1' : '0', o.canAfford ? '1' : '0');
      }
    }
  }

  if (settlement) {
    parts.push(
      'S',
      settlement.title,
      settlement.readOnlyNotice ?? '',
      settlement.totalValueText ?? '',
      settlement.overflowCashText ?? '',
      settlement.floorCashText ?? '',
      String(settlement.items.length),
      String(settlement.safeboxItems.length),
      settlement.highlightGoldItem?.name ?? '',
      settlement.bossesDefeatedNames.join(','),
    );
  }

  return parts.join('|');
}

/**
 * Pure Canvas 2D offscreen HUD renderer for WeChat MiniGame (Zero DOM).
 * Composited onto the primary WebGL canvas via GooseRenderer.setHudOverlayCanvas (+1 DC).
 */
export class WxHudCanvas {
  private readonly createOffscreen: OffscreenCanvasFactory;
  private readonly canvas: OffscreenCanvasLike;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly itemIcons = new Map<ItemKind, OffscreenCanvasLike>();
  private readonly uiIcons = new Map<UiIconKind, OffscreenCanvasLike>();
  private readonly minimapStaticCache = new Map<MapId, OffscreenCanvasLike>();

  private width: number;
  private height: number;
  private dpr: number;
  private safeArea: SafeAreaInsets;
  private capsuleInsets: CapsuleSafeInsets;
  private lastSignature = '';
  private lastLayout: WxHudLayoutSnapshot;
  private lastMetrics: WxHudMetrics;

  constructor(
    createOffscreen: OffscreenCanvasFactory,
    width: number,
    height: number,
    dpr: number,
    menuRect?: WxMenuButtonRect | null,
    safeArea: SafeAreaInsets = ZERO_SAFE_AREA_INSETS,
  ) {
    this.createOffscreen = createOffscreen;
    this.width = Math.max(320, Math.floor(width));
    this.height = Math.max(240, Math.floor(height));
    this.dpr = Math.max(1, Math.min(dpr || 1, 2));
    this.safeArea = safeArea;
    this.capsuleInsets = computeCapsuleSafeInsets(
      this.width,
      this.height,
      menuRect,
      this.safeArea,
    );

    this.canvas = this.createOffscreen(
      Math.floor(this.width * this.dpr),
      Math.floor(this.height * this.dpr),
    );
    this.ctx = this.canvas.getContext('2d');
    const screenAreaPx = Math.max(1, this.width * this.height);
    this.lastMetrics = {
      persistentAreaPx: 0,
      screenAreaPx,
      hudAreaRatio: 0,
      activeSticksIncluded: 0,
      rectCount: 0,
    };
    this.lastLayout = {
      width: this.width,
      height: this.height,
      dpr: this.dpr,
      topSafeClearanceHeight: Math.floor(this.height * 0.15),
      hudAreaRatio: 0,
      persistentAreaPx: 0,
      activeSticksIncluded: 0,
      safeArea: this.safeArea,
      capsuleInsets: this.capsuleInsets,
      hitRects: [],
    };
  }

  getCanvas(): OffscreenCanvasLike {
    return this.canvas;
  }

  getLastLayout(): WxHudLayoutSnapshot {
    return this.lastLayout;
  }

  computeHudMetrics(): WxHudMetrics {
    return this.lastMetrics;
  }

  resize(
    width: number,
    height: number,
    dpr: number,
    menuRect?: WxMenuButtonRect | null,
    safeArea: SafeAreaInsets = this.safeArea,
  ): void {
    this.width = Math.max(320, Math.floor(width));
    this.height = Math.max(240, Math.floor(height));
    this.dpr = Math.max(1, Math.min(dpr || 1, 2));
    this.safeArea = safeArea;
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.capsuleInsets = computeCapsuleSafeInsets(
      this.width,
      this.height,
      menuRect,
      this.safeArea,
    );
    this.lastSignature = '';
  }

  hitTest(x: number, y: number): WxHudLayoutRect | null {
    const rects = this.lastLayout.hitRects;
    for (let i = rects.length - 1; i >= 0; i -= 1) {
      const r = rects[i]!;
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
        return r;
      }
    }
    return null;
  }

  render(input: WxHudDrawInput, force = false): boolean {
    const sig = computeHudSignature(input);
    if (!force && sig === this.lastSignature) {
      return false;
    }
    this.lastSignature = sig;

    const hitRects: WxHudLayoutRect[] = [];
    const persistentRects: WxHudAreaRect[] = [];
    let activeSticksIncluded = 0;

    const ctx = this.ctx;
    if (ctx) {
      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.width, this.height);
      ctx.imageSmoothingEnabled = false;
    }

    const showMapBtn = input.hud.screen === 'raid';

    // 1. Top-right pure icon actions (Map [raid] + Mute + Pause, 36x36 visual, >= 8px capsule gap, 44x44 hit, 0 text in top 15%)
    this.drawTopIconActions(
      ctx,
      input.muted,
      showMapBtn,
      input.minimap !== undefined && input.minimap !== null,
      hitRects,
      persistentRects,
    );

    // 2. Read-only lock micro-pill (bottom-left, outside top 15%)
    if (input.hud.readOnlyNotice !== null) {
      this.drawReadOnlyPill(ctx, input.hud.readOnlyNotice, persistentRects);
    }

    // 3. Screen-specific persistent HUD (hideout title cover vs hideout vs raid)
    if (input.hud.screen === 'hideout') {
      if (input.hud.titleCoverVisible) {
        if (!input.hud.paused) {
          this.drawTitleCover(ctx, hitRects, persistentRects);
        }
      } else {
        this.drawHideoutHotbar(
          ctx,
          input.hud,
          input.hideout ? input.hideout.kind : null,
          hitRects,
          persistentRects,
        );
        if (input.hideout === null && !input.hud.paused && input.hud.interactPrompt !== null) {
          this.drawInteractButton(
            ctx,
            input.hud.interactPrompt.actionLabel,
            hitRects,
            persistentRects,
          );
        }
        if (input.hideout === null && !input.hud.paused && input.moveStick.active) {
          this.drawJoystick(ctx, input.moveStick, 'rgba(245, 239, 224, 0.30)', false);
          persistentRects.push(this.stickBoundingRect(input.moveStick));
          activeSticksIncluded += 1;
        }
      }
    } else if (input.hud.screen === 'raid') {
      const hasRaidModal =
        input.loot !== null ||
        (input.minimap !== undefined && input.minimap !== null) ||
        input.hud.paused;

      this.drawRaidHotbar(ctx, input.hud, hitRects, persistentRects);

      if (
        !hasRaidModal &&
        input.playerOverhead !== undefined &&
        input.playerOverhead !== null &&
        input.playerOverhead.visible
      ) {
        this.drawPlayerOverheadVitals(ctx, input.hud, input.playerOverhead, persistentRects);
      }

      if (!hasRaidModal) {
        this.drawRaidTouchButtons(ctx, input.hud, hitRects, persistentRects);

        if (input.hud.activeBoss !== null) {
          this.drawBossBar(ctx, input.hud.activeBoss, persistentRects);
        }

        if (
          input.extractionDir !== undefined &&
          input.extractionDir !== null &&
          !input.extractionDir.onScreen
        ) {
          this.drawExtractionIndicator(ctx, input.extractionDir, persistentRects);
        }

        if (input.moveStick.active) {
          this.drawJoystick(ctx, input.moveStick, 'rgba(245, 239, 224, 0.30)', false);
          persistentRects.push(this.stickBoundingRect(input.moveStick));
          activeSticksIncluded += 1;
        }
        if (input.aimStick.active) {
          const fill = input.aimStick.cancelled
            ? 'rgba(160, 166, 176, 0.42)'
            : input.aimStick.firing
              ? 'rgba(246, 178, 56, 0.56)'
              : 'rgba(232, 169, 72, 0.34)';
          this.drawJoystick(ctx, input.aimStick, fill, true);
          persistentRects.push(this.stickBoundingRect(input.aimStick));
          activeSticksIncluded += 1;
        }
      }

      if (input.hud.extractProgress !== null) {
        this.drawExtractRing(
          ctx,
          input.hud.extractProgress.ratio,
          input.hud.extractProgress.secondsLeftText,
        );
      }
      if (input.damageArc !== undefined && input.damageArc !== null && input.damageArc.alpha > 0.02) {
        this.drawDamageArc(ctx, input.damageArc);
      }
      if (input.critFlash !== null && input.critFlash.alpha > 0.02) {
        this.drawCritFlash(ctx, input.critFlash);
      }
      if (input.damageFloats && input.damageFloats.length > 0) {
        this.drawDamageFloats(ctx, input.damageFloats);
      }
    }

    // 4. Translucent on-demand overlays (never persistent; central >= 35% kept open for live 3D goose)
    if (input.hideout !== null && !input.hud.paused && !input.hud.titleCoverVisible) {
      this.drawHideoutOverlay(ctx, input.hideout, hitRects);
    }
    if (input.loot !== null && !input.hud.paused) {
      this.drawLootOverlay(ctx, input.loot, hitRects);
    }
    if (
      input.minimap !== undefined &&
      input.minimap !== null &&
      input.loot === null &&
      !input.hud.paused
    ) {
      this.drawMinimapOverlay(ctx, input.minimap, hitRects);
    }
    if (input.hud.paused) {
      this.drawPauseModal(ctx, input.hud.screen, input.hud.pauseLootWarning, hitRects);
    }
    if (input.settlement !== null) {
      this.drawSettlementModal(ctx, input.settlement, hitRects);
    }

    if (ctx) {
      ctx.restore();
    }

    // Exact rectangle-union persistent HUD area (Astra P0 #2: includes active dual floating joysticks)
    const totalScreenArea = Math.max(1, this.width * this.height);
    const persistentAreaPx = computeRectUnionArea(persistentRects, this.width, this.height);
    const hudAreaRatio = persistentAreaPx / totalScreenArea;

    this.lastMetrics = {
      persistentAreaPx,
      screenAreaPx: totalScreenArea,
      hudAreaRatio,
      activeSticksIncluded,
      rectCount: persistentRects.length,
    };

    this.lastLayout = {
      width: this.width,
      height: this.height,
      dpr: this.dpr,
      topSafeClearanceHeight: Math.floor(this.height * 0.15),
      hudAreaRatio,
      persistentAreaPx,
      activeSticksIncluded,
      safeArea: this.safeArea,
      capsuleInsets: this.capsuleInsets,
      hitRects,
    };
    return true;
  }

  dispose(): void {
    this.itemIcons.clear();
    this.uiIcons.clear();
    this.minimapStaticCache.clear();
  }

  // ---------------------------------------------------------------------------
  // Icon & Static Minimap Cache Helpers (Zero DOM, unified pixel palette)
  // ---------------------------------------------------------------------------

  private stickBoundingRect(stick: WxStickVisual): WxHudAreaRect {
    const r = Math.max(1, stick.radius);
    return {
      x: stick.originX - r,
      y: stick.originY - r,
      w: r * 2,
      h: r * 2,
    };
  }

  private getItemIcon(itemId: ItemKind): OffscreenCanvasLike {
    const cached = this.itemIcons.get(itemId);
    if (cached) return cached;
    const icon = getItemIconCanvas(itemId, this.createOffscreen);
    this.itemIcons.set(itemId, icon);
    return icon;
  }

  private getUiIcon(kind: UiIconKind): OffscreenCanvasLike {
    const cached = this.uiIcons.get(kind);
    if (cached) return cached;
    const icon = getUiIconCanvas(kind, this.createOffscreen);
    this.uiIcons.set(kind, icon);
    return icon;
  }

  private drawIcon(
    ctx: CanvasRenderingContext2D | null,
    icon: OffscreenCanvasLike,
    x: number,
    y: number,
    size: number,
  ): void {
    if (!ctx || typeof ctx.drawImage !== 'function') return;
    try {
      ctx.drawImage(icon as unknown as CanvasImageSource, x, y, size, size);
    } catch {
      // Ignore in headless mock 2D contexts where drawImage may be a stub
    }
  }

  private getOrBuildMinimapStaticLayer(minimap: MinimapViewModel): OffscreenCanvasLike {
    const cached = this.minimapStaticCache.get(minimap.mapId);
    if (cached) return cached;

    const canvas = this.createOffscreen(MINIMAP_CACHE_W, MINIMAP_CACHE_H);
    const mctx = canvas.getContext('2d');
    if (mctx) {
      mctx.clearRect(0, 0, MINIMAP_CACHE_W, MINIMAP_CACHE_H);
      mctx.fillStyle = 'rgba(18, 24, 28, 0.88)';
      mctx.fillRect(0, 0, MINIMAP_CACHE_W, MINIMAP_CACHE_H);

      // Subtle tactical grid lines
      mctx.strokeStyle = 'rgba(120, 140, 150, 0.14)';
      mctx.lineWidth = 1;
      for (let gx = 30; gx < MINIMAP_CACHE_W; gx += 30) {
        mctx.beginPath();
        mctx.moveTo(gx, 0);
        mctx.lineTo(gx, MINIMAP_CACHE_H);
        mctx.stroke();
      }
      for (let gy = 28; gy < MINIMAP_CACHE_H; gy += 28) {
        mctx.beginPath();
        mctx.moveTo(0, gy);
        mctx.lineTo(MINIMAP_CACHE_W, gy);
        mctx.stroke();
      }

      const halfMapW = Math.max(1, minimap.width * 0.5);
      const halfMapD = Math.max(1, minimap.depth * 0.5);
      const scaleX = (MINIMAP_CACHE_W - 12) / Math.max(1, minimap.width);
      const scaleZ = (MINIMAP_CACHE_H - 12) / Math.max(1, minimap.depth);

      for (let i = 0; i < minimap.obstacles.length; i += 1) {
        const o = minimap.obstacles[i]!;
        const ox = 6 + (o.x + halfMapW - o.halfW) * scaleX;
        const oz = 6 + (o.z + halfMapD - o.halfD) * scaleZ;
        const ow = Math.max(2, o.halfW * 2 * scaleX);
        const od = Math.max(2, o.halfD * 2 * scaleZ);

        if (o.kind === 'bus_teal') {
          mctx.fillStyle = '#3E7E78';
        } else if (o.kind === 'container_yellow') {
          mctx.fillStyle = '#B88D3B';
        } else if (o.kind === 'container_rust') {
          mctx.fillStyle = '#8F4E3A';
        } else if (o.kind === 'campfire') {
          mctx.fillStyle = '#E87C38';
        } else if (o.kind === 'pine_tree') {
          mctx.fillStyle = '#3D6242';
        } else {
          mctx.fillStyle = '#5D6670';
        }
        mctx.fillRect(ox, oz, ow, od);
        mctx.strokeStyle = 'rgba(245, 239, 224, 0.22)';
        mctx.lineWidth = 0.7;
        mctx.strokeRect(ox, oz, ow, od);
      }

      mctx.strokeStyle = 'rgba(232, 190, 74, 0.45)';
      mctx.lineWidth = 1.2;
      mctx.strokeRect(1, 1, MINIMAP_CACHE_W - 2, MINIMAP_CACHE_H - 2);
    }

    this.minimapStaticCache.set(minimap.mapId, canvas);
    return canvas;
  }

  // ---------------------------------------------------------------------------
  // Top-right Pure Icon Actions (Zero text in top 15%, >= 8px capsule gap, 44x44 hit)
  // ---------------------------------------------------------------------------

  private expandHitRect(
    x: number,
    y: number,
    w: number,
    h: number,
    minSize = 44,
  ): WxHudAreaRect {
    const hw = Math.max(w, minSize);
    const hh = Math.max(h, minSize);
    const dx = (hw - w) * 0.5;
    const dy = (hh - h) * 0.5;
    const hx = Math.max(0, Math.min(this.width - hw, x - dx));
    const hy = Math.max(0, Math.min(this.height - hh, y - dy));
    return { x: hx, y: hy, w: hw, h: hh };
  }

  private drawTopIconActions(
    ctx: CanvasRenderingContext2D | null,
    muted: boolean,
    showMapBtn: boolean,
    minimapOpen: boolean,
    hitRects: WxHudLayoutRect[],
    persistentRects: WxHudAreaRect[],
  ): void {
    const { mapRect, muteRect, pauseRect } = this.capsuleInsets;

    if (showMapBtn) {
      const mapHit = this.expandHitRect(mapRect.x, mapRect.y, mapRect.w, mapRect.h, 44);
      hitRects.push({
        id: 'btn-map',
        x: mapHit.x,
        y: mapHit.y,
        w: mapHit.w,
        h: mapHit.h,
        command: { type: 'toggle_minimap' },
      });
      persistentRects.push(mapRect);

      if (ctx) {
        ctx.fillStyle = minimapOpen ? 'rgba(34, 88, 54, 0.92)' : COLOR_PANEL_BG;
        fillRoundRect(ctx, mapRect.x, mapRect.y, mapRect.w, mapRect.h, 8);
        ctx.strokeStyle = minimapOpen ? COLOR_ACCENT_GREEN : COLOR_PANEL_BORDER;
        ctx.lineWidth = 1.5;
        strokeRoundRect(ctx, mapRect.x, mapRect.y, mapRect.w, mapRect.h, 8);

        // Folded tactical map vector icon (strictly zero text)
        const cx = mapRect.x + mapRect.w * 0.5;
        const cy = mapRect.y + mapRect.h * 0.5;
        ctx.strokeStyle = minimapOpen ? COLOR_ACCENT_GREEN : COLOR_TEXT_MAIN;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cx - 9, cy - 5);
        ctx.lineTo(cx - 3, cy - 7);
        ctx.lineTo(cx + 3, cy - 5);
        ctx.lineTo(cx + 9, cy - 7);
        ctx.lineTo(cx + 9, cy + 5);
        ctx.lineTo(cx + 3, cy + 7);
        ctx.lineTo(cx - 3, cy + 5);
        ctx.lineTo(cx - 9, cy + 7);
        ctx.closePath();
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(cx - 3, cy - 7);
        ctx.lineTo(cx - 3, cy + 5);
        ctx.moveTo(cx + 3, cy - 5);
        ctx.lineTo(cx + 3, cy + 7);
        ctx.stroke();
      }
    }

    // Visual 36x36px with >= 8px capsule clearance; transparent hit-test expands to 44x44px
    const muteHit = this.expandHitRect(muteRect.x, muteRect.y, muteRect.w, muteRect.h, 44);
    const pauseHit = this.expandHitRect(pauseRect.x, pauseRect.y, pauseRect.w, pauseRect.h, 44);

    hitRects.push({
      id: 'btn-mute',
      x: muteHit.x,
      y: muteHit.y,
      w: muteHit.w,
      h: muteHit.h,
      command: { type: 'toggle_mute' },
    });
    hitRects.push({
      id: 'btn-pause',
      x: pauseHit.x,
      y: pauseHit.y,
      w: pauseHit.w,
      h: pauseHit.h,
      command: { type: 'toggle_pause' },
    });
    persistentRects.push(muteRect, pauseRect);

    if (ctx) {
      // Mute button background + speaker vector (zero text)
      ctx.fillStyle = COLOR_PANEL_BG;
      fillRoundRect(ctx, muteRect.x, muteRect.y, muteRect.w, muteRect.h, 8);
      ctx.strokeStyle = COLOR_PANEL_BORDER;
      ctx.lineWidth = 1.5;
      strokeRoundRect(ctx, muteRect.x, muteRect.y, muteRect.w, muteRect.h, 8);

      const mx = muteRect.x + muteRect.w * 0.5;
      const my = muteRect.y + muteRect.h * 0.5;
      ctx.fillStyle = COLOR_TEXT_MAIN;
      ctx.beginPath();
      ctx.moveTo(mx - 8, my - 3);
      ctx.lineTo(mx - 4, my - 3);
      ctx.lineTo(mx + 1, my - 7);
      ctx.lineTo(mx + 1, my + 7);
      ctx.lineTo(mx - 4, my + 3);
      ctx.lineTo(mx - 8, my + 3);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = muted ? COLOR_ACCENT_RED : COLOR_TEXT_MAIN;
      ctx.lineWidth = 1.8;
      if (muted) {
        ctx.beginPath();
        ctx.moveTo(mx + 4, my - 4);
        ctx.lineTo(mx + 9, my + 4);
        ctx.moveTo(mx + 9, my - 4);
        ctx.lineTo(mx + 4, my + 4);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(mx + 2, my, 4.5, -0.7, 0.7);
        ctx.stroke();
      }

      // Pause button background + twin bars (zero text)
      ctx.fillStyle = COLOR_PANEL_BG;
      fillRoundRect(ctx, pauseRect.x, pauseRect.y, pauseRect.w, pauseRect.h, 8);
      ctx.strokeStyle = COLOR_PANEL_BORDER;
      ctx.lineWidth = 1.5;
      strokeRoundRect(ctx, pauseRect.x, pauseRect.y, pauseRect.w, pauseRect.h, 8);

      const px = pauseRect.x + pauseRect.w * 0.5;
      const py = pauseRect.y + pauseRect.h * 0.5;
      ctx.fillStyle = COLOR_TEXT_MAIN;
      ctx.fillRect(px - 5, py - 6, 3.5, 12);
      ctx.fillRect(px + 1.5, py - 6, 3.5, 12);
    }
  }

  private drawReadOnlyPill(
    ctx: CanvasRenderingContext2D | null,
    label: string,
    persistentRects: WxHudAreaRect[],
  ): void {
    const w = 40;
    const h = 20;
    const x = Math.max(12, this.safeArea.left + 8);
    const y = this.height - h - Math.max(12, this.safeArea.bottom + 8);
    persistentRects.push({ x, y, w, h });
    if (ctx) {
      ctx.fillStyle = 'rgba(130, 48, 38, 0.88)';
      fillRoundRect(ctx, x, y, w, h, 5);
      ctx.fillStyle = COLOR_TEXT_MAIN;
      ctx.font = `bold 11px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x + w * 0.5, y + h * 0.5);
    }
  }

  // ---------------------------------------------------------------------------
  // Cold-Start Live 3D Title Cover (Mid-lower region only, strictly 0 text in top 15%)
  // ---------------------------------------------------------------------------

  private drawTitleCover(
    ctx: CanvasRenderingContext2D | null,
    hitRects: WxHudLayoutRect[],
    persistentRects: WxHudAreaRect[],
  ): void {
    const badgeW = 188;
    const badgeH = 40;
    const btnW = 136;
    const btnH = 48;
    const gap = 8;
    const stripW = Math.min(
      Math.max(200, this.width - 20 - this.safeArea.left - this.safeArea.right),
      348,
    );
    const stripH = 26;
    const stripY = this.height - stripH - Math.max(4, this.safeArea.bottom + 2);
    const stripX = Math.floor((this.width - stripW) * 0.5);

    const totalH = badgeH + gap + btnH;
    const minTopY = Math.max(
      Math.ceil(this.height * 0.62),
      Math.ceil(this.height * 0.72) - (badgeH + gap),
      Math.ceil(this.height * 0.15) + 40,
    );
    const maxBadgeY = Math.max(Math.ceil(this.height * 0.15) + 20, stripY - totalH - 6);
    const badgeY = Math.min(maxBadgeY, Math.max(minTopY, Math.floor(this.height * 0.62)));
    const badgeX = Math.floor((this.width - badgeW) * 0.5);
    const btnX = Math.floor((this.width - btnW) * 0.5);
    const btnY = badgeY + badgeH + gap;

    hitRects.push({
      id: 'btn-enter-title',
      x: btnX,
      y: btnY,
      w: btnW,
      h: btnH,
      command: { type: 'dismiss_title' },
    });
    persistentRects.push(
      { x: badgeX, y: badgeY, w: badgeW, h: badgeH },
      { x: btnX, y: btnY, w: btnW, h: btnH },
      { x: stripX, y: stripY, w: stripW, h: stripH },
    );

    if (ctx) {
      fillTacticalPanel(ctx, badgeX, badgeY, badgeW, badgeH, COLOR_GOLD_BORDER, true);
      ctx.fillStyle = PALETTE.highlight;
      ctx.font = `bold 20px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(COPY_TITLES.gameTitle, badgeX + badgeW * 0.5, badgeY + badgeH * 0.5 + 1);

      ctx.fillStyle = 'rgba(34, 88, 54, 0.94)';
      fillRoundRect(ctx, btnX, btnY, btnW, btnH, 4);
      ctx.strokeStyle = COLOR_ACCENT_GREEN;
      ctx.lineWidth = 2;
      strokeRoundRect(ctx, btnX, btnY, btnW, btnH, 4);
      ctx.fillStyle = 'rgba(240, 182, 66, 0.85)';
      ctx.fillRect(btnX + 3, btnY + 1, btnW - 6, 2);

      ctx.fillStyle = COLOR_TEXT_MAIN;
      ctx.font = `bold 18px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(COPY_BUTTONS.enter, btnX + btnW * 0.5, btnY + btnH * 0.5);

      ctx.fillStyle = 'rgba(14, 17, 21, 0.78)';
      fillRoundRect(ctx, stripX, stripY, stripW, stripH, 4);
      ctx.strokeStyle = 'rgba(200, 186, 152, 0.24)';
      ctx.lineWidth = 1;
      strokeRoundRect(ctx, stripX, stripY, stripW, stripH, 4);

      const ageW = 28;
      const ageH = 20;
      const ageX = stripX + 4;
      const ageY = stripY + Math.floor((stripH - ageH) * 0.5);
      ctx.fillStyle = 'rgba(42, 108, 66, 0.94)';
      fillRoundRect(ctx, ageX, ageY, ageW, ageH, 3);
      ctx.strokeStyle = 'rgba(156, 228, 178, 0.72)';
      ctx.lineWidth = 1;
      strokeRoundRect(ctx, ageX, ageY, ageW, ageH, 3);
      ctx.fillStyle = COLOR_TEXT_MAIN;
      ctx.font = `bold 10px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(COPY_COMPLIANCE.ageBadge, ageX + ageW * 0.5, ageY + ageH * 0.5 + 0.5);

      const noticeLeft = ageX + ageW + 5;
      const noticeMaxW = Math.max(80, stripW - ageW - 13);
      const noticeCenterX = noticeLeft + noticeMaxW * 0.5;
      ctx.fillStyle = 'rgba(232, 226, 212, 0.86)';
      ctx.font = `9.5px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(COPY_COMPLIANCE.healthNoticeLine1, noticeCenterX, stripY + 8, noticeMaxW);
      ctx.fillText(COPY_COMPLIANCE.healthNoticeLine2, noticeCenterX, stripY + 19, noticeMaxW);
    }
  }

  // ---------------------------------------------------------------------------
  // Hideout Compact 5-Station Bottom Bar (仓库/整备/黑市/换装/出发, <= 2 chars each)
  // ---------------------------------------------------------------------------

  private drawHideoutHotbar(
    ctx: CanvasRenderingContext2D | null,
    hud: HudViewModel,
    activeOverlayKind: HideoutOverlayViewModel['kind'] | null,
    hitRects: WxHudLayoutRect[],
    persistentRects: WxHudAreaRect[],
  ): void {
    const btnW = 52;
    const btnH = 48;
    const gap = 6;
    const items: readonly {
      id: string;
      label: string;
      kind: HideoutStationKind;
      overlayKind: HideoutOverlayViewModel['kind'];
    }[] = [
      { id: 'hideout-stash', label: COPY_BUTTONS.stash, kind: 'stash', overlayKind: 'stash' },
      { id: 'hideout-workbench', label: COPY_BUTTONS.workbench, kind: 'workbench', overlayKind: 'workbench' },
      { id: 'hideout-merchant', label: COPY_BUTTONS.merchant, kind: 'merchant', overlayKind: 'merchant' },
      { id: 'hideout-mirror', label: COPY_BUTTONS.mirror, kind: 'mirror', overlayKind: 'mirror' },
      { id: 'hideout-deploy', label: COPY_BUTTONS.deploy, kind: 'deploy_gate', overlayKind: 'deploy' },
    ];

    const totalW = items.length * btnW + (items.length - 1) * gap;
    const startX = Math.floor((this.width - totalW) * 0.5);
    const y = this.height - btnH - Math.max(12, this.safeArea.bottom + 6);

    for (let i = 0; i < items.length; i += 1) {
      const it = items[i]!;
      const x = startX + i * (btnW + gap);
      const isActive = activeOverlayKind === it.overlayKind;
      hitRects.push({
        id: it.id,
        x,
        y,
        w: btnW,
        h: btnH,
        command: { type: 'open_station', kind: it.kind },
      });
      persistentRects.push({ x, y, w: btnW, h: btnH });

      if (ctx) {
        ctx.fillStyle = isActive
          ? 'rgba(54, 42, 22, 0.94)'
          : it.kind === 'deploy_gate'
            ? 'rgba(34, 72, 48, 0.90)'
            : COLOR_PANEL_BG;
        fillRoundRect(ctx, x, y, btnW, btnH, 4);
        // Only illuminate the orange active border when that specific hideout overlay is open
        const borderColor = isActive
          ? COLOR_ACCENT_AMBER
          : it.kind === 'deploy_gate'
            ? COLOR_ACCENT_GREEN
            : COLOR_SLOT_BORDER;
        ctx.strokeStyle = borderColor;
        ctx.lineWidth = isActive ? 2.0 : 1.4;
        strokeRoundRect(ctx, x, y, btnW, btnH, 4);
        if (isActive) {
          ctx.fillStyle = COLOR_ACCENT_AMBER;
          ctx.fillRect(x + 2, y + 1, btnW - 4, 2);
        }

        ctx.fillStyle = isActive ? PALETTE.highlight : COLOR_TEXT_MAIN;
        ctx.font = `bold 13px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(it.label, x + btnW * 0.5, y + btnH * 0.5 + 1);
      }
    }

    if (hud.cashText !== null) {
      const ch = 26;
      const cx = startX + totalW + 8;
      const rawCw = Math.max(54, 26 + hud.cashText.length * 7);
      const cw = Math.min(rawCw, Math.max(36, this.width - this.safeArea.right - cx - 4));
      const cy = y + Math.floor((btnH - ch) * 0.5);
      persistentRects.push({ x: cx, y: cy, w: cw, h: ch });
      if (ctx) {
        ctx.fillStyle = COLOR_PANEL_BG;
        fillRoundRect(ctx, cx, cy, cw, ch, 6);
        ctx.strokeStyle = COLOR_GOLD_BORDER;
        ctx.lineWidth = 1.2;
        strokeRoundRect(ctx, cx, cy, cw, ch, 6);
        this.drawIcon(ctx, this.getItemIcon('cash'), cx + 4, cy + 5, 16);
        ctx.fillStyle = COLOR_GOLD_BORDER;
        ctx.font = `bold 11px ${FONT_FAMILY}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(hud.cashText, cx + 22, cy + ch * 0.5, Math.max(12, cw - 26));
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Raid Bottom Hotbar (4-Weapon + Heal + Grenade + Bag/Safebox) & Overhead Vitals
  // ---------------------------------------------------------------------------

  private drawPlayerOverheadVitals(
    ctx: CanvasRenderingContext2D | null,
    hud: HudViewModel,
    pos: WxPlayerOverheadVisual,
    persistentRects: WxHudAreaRect[],
  ): void {
    const barW = 38;
    const hpH = 5;
    const minY = Math.max(Math.ceil(this.height * 0.16), 60);
    const leftPad = Math.max(8, this.safeArea.left + 6);
    const rightPad = Math.max(8, this.safeArea.right + 6);
    const bx = Math.max(leftPad, Math.min(this.width - barW - rightPad, Math.round(pos.x - barW * 0.5)));
    const by = Math.max(
      minY,
      Math.min(this.height - Math.max(70, 58 + this.safeArea.bottom), Math.round(pos.y - 12)),
    );

    const showArmor = hud.armorTier > 0 && hud.armorRatio > 0.001;
    const armH = 3;
    const topY = showArmor ? Math.max(minY, by - armH - 2) : by;
    persistentRects.push({
      x: bx,
      y: topY,
      w: barW,
      h: by + hpH - topY,
    });

    if (!ctx) return;

    if (showArmor) {
      ctx.fillStyle = 'rgba(18, 24, 34, 0.86)';
      fillRoundRect(ctx, bx, topY, barW, armH, 1.5);
      const armFillW = Math.max(0, Math.round((barW - 2) * Math.max(0, Math.min(1, hud.armorRatio))));
      if (armFillW > 0) {
        ctx.fillStyle =
          hud.armorTier >= 3
            ? COLOR_GOLD_BORDER
            : hud.armorTier === 2
              ? '#78C8FF'
              : COLOR_ARMOR_BLUE;
        fillRoundRect(ctx, bx + 1, topY + 0.5, armFillW, armH - 1, 1);
      }
    }

    ctx.fillStyle = 'rgba(18, 20, 24, 0.86)';
    fillRoundRect(ctx, bx, by, barW, hpH, 2);
    const fillW = Math.max(0, Math.round((barW - 2) * Math.max(0, Math.min(1, hud.hpRatio))));
    if (fillW > 0) {
      ctx.fillStyle = hud.hpRatio < 0.35 ? COLOR_ACCENT_RED : COLOR_ACCENT_GREEN;
      fillRoundRect(ctx, bx + 1, by + 1, fillW, hpH - 2, 1);
    }
  }

  private drawRaidHotbar(
    ctx: CanvasRenderingContext2D | null,
    hud: HudViewModel,
    hitRects: WxHudLayoutRect[],
    persistentRects: WxHudAreaRect[],
  ): void {
    // R-P1-4: Static duplicate bottom HP/Armor bar removed (overhead vitals bar on goose only)
    // R-P0-2: Dedicated bottom-bar grenade slot (4 slots total: Weapon | Heal | Grenade | Bag)
    const slotW = 48;
    const slotH = 48;
    const gap = 6;
    const totalW = slotW * 4 + gap * 3;
    const startX = Math.floor((this.width - totalW) * 0.5);
    const y = this.height - slotH - Math.max(10, this.safeArea.bottom + 6);

    // Slot 1: Dynamic 4-Weapon Pixel Icon (short_rifle / pump_shotgun / smg / dmr) + Ammo
    const x1 = startX;
    persistentRects.push({ x: x1, y, w: slotW, h: slotH });
    if (ctx) {
      ctx.fillStyle = COLOR_PANEL_BG;
      fillRoundRect(ctx, x1, y, slotW, slotH, 5);
      ctx.strokeStyle = COLOR_ACCENT_AMBER;
      ctx.lineWidth = 1.6;
      strokeRoundRect(ctx, x1, y, slotW, slotH, 5);
      this.drawIcon(ctx, this.getUiIcon(hud.weaponId), x1 + Math.floor((slotW - 24) * 0.5), y + 4, 24);
      ctx.fillStyle = hud.isLowAmmo ? COLOR_ACCENT_RED : COLOR_TEXT_MAIN;
      ctx.font = `bold 11px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(hud.ammoText, x1 + slotW * 0.5, y + slotH - 3);
    }

    // Slot 2: Quick Heal
    const x2 = x1 + slotW + gap;
    hitRects.push({
      id: 'slot-heal',
      x: x2,
      y,
      w: slotW,
      h: slotH,
      command: { type: 'quick_heal' },
    });
    persistentRects.push({ x: x2, y, w: slotW, h: slotH });
    if (ctx) {
      ctx.fillStyle = hud.quickHeal ? COLOR_PANEL_BG : 'rgba(22, 24, 29, 0.52)';
      fillRoundRect(ctx, x2, y, slotW, slotH, 5);
      ctx.strokeStyle = COLOR_SLOT_BORDER;
      ctx.lineWidth = 1.4;
      strokeRoundRect(ctx, x2, y, slotW, slotH, 5);
      const healIconId: ItemKind = hud.quickHeal ? hud.quickHeal.itemId : 'bandage';
      ctx.save();
      if (hud.quickHeal === null) ctx.globalAlpha = 0.35;
      this.drawIcon(ctx, this.getItemIcon(healIconId), x2 + Math.floor((slotW - 24) * 0.5), y + 5, 24);
      ctx.restore();
      if (hud.quickHeal !== null) {
        ctx.fillStyle = COLOR_TEXT_MAIN;
        ctx.font = `bold 11px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(hud.quickHeal.countText, x2 + slotW * 0.5, y + slotH - 3);
      }
    }

    // Slot 3: Dedicated Bottom-Bar Grenade Slot (pixel grenade icon + count badge, >= 44x44px hit)
    const x3 = x2 + slotW + gap;
    const hasGrenade = hud.grenades > 0;
    hitRects.push({
      id: 'slot-grenade',
      x: x3,
      y,
      w: slotW,
      h: slotH,
      command: { type: 'throw_grenade' },
    });
    persistentRects.push({ x: x3, y, w: slotW, h: slotH });
    if (ctx) {
      ctx.fillStyle = hasGrenade ? COLOR_PANEL_BG : 'rgba(22, 24, 29, 0.52)';
      fillRoundRect(ctx, x3, y, slotW, slotH, 5);
      ctx.strokeStyle = hasGrenade ? COLOR_ACCENT_AMBER : 'rgba(103, 93, 80, 0.55)';
      ctx.lineWidth = 1.4;
      strokeRoundRect(ctx, x3, y, slotW, slotH, 5);

      ctx.save();
      if (!hasGrenade) ctx.globalAlpha = 0.35;
      this.drawIcon(ctx, this.getItemIcon('grenade'), x3 + Math.floor((slotW - 24) * 0.5), y + 5, 24);
      ctx.restore();

      if (hasGrenade) {
        ctx.fillStyle = COLOR_GOLD_BORDER;
        ctx.font = `bold 11px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(String(hud.grenades), x3 + slotW * 0.5, y + slotH - 3);
      }
    }

    // Slot 4: Bag + Safebox gold micro-badge
    const x4 = x3 + slotW + gap;
    hitRects.push({
      id: 'slot-bag',
      x: x4,
      y,
      w: slotW,
      h: slotH,
      command: { type: 'toggle_bag' },
    });
    persistentRects.push({ x: x4, y, w: slotW, h: slotH });
    if (ctx) {
      ctx.fillStyle = COLOR_PANEL_BG;
      fillRoundRect(ctx, x4, y, slotW, slotH, 5);
      ctx.strokeStyle = COLOR_SLOT_BORDER;
      ctx.lineWidth = 1.4;
      strokeRoundRect(ctx, x4, y, slotW, slotH, 5);
      this.drawIcon(ctx, this.getUiIcon('bag_icon'), x4 + Math.floor((slotW - 24) * 0.5), y + 5, 24);
      ctx.fillStyle = COLOR_TEXT_MAIN;
      ctx.font = `bold 10px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(hud.bagCountText, x4 + slotW * 0.5, y + slotH - 2);

      // Gold safebox micro-badge inside bag slot top-right corner (0 extra footprint)
      ctx.fillStyle = COLOR_GOLD_BORDER;
      ctx.font = `bold 8px ${FONT_FAMILY}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText(hud.safeboxCountText, x4 + slotW - 3, y + 2);
    }

    if (hud.cashText !== null) {
      const ch = 22;
      const cx = x4 + slotW + 6;
      const rawCw = Math.max(50, 22 + hud.cashText.length * 7);
      const cw = Math.min(rawCw, Math.max(34, this.width - this.safeArea.right - cx - 4));
      const cy = y + Math.floor((slotH - ch) * 0.5);
      persistentRects.push({ x: cx, y: cy, w: cw, h: ch });
      if (ctx) {
        ctx.fillStyle = COLOR_PANEL_BG;
        fillRoundRect(ctx, cx, cy, cw, ch, 5);
        ctx.strokeStyle = COLOR_GOLD_BORDER;
        ctx.lineWidth = 1.2;
        strokeRoundRect(ctx, cx, cy, cw, ch, 5);
        this.drawIcon(ctx, this.getItemIcon('cash'), cx + 3, cy + 4, 14);
        ctx.fillStyle = COLOR_GOLD_BORDER;
        ctx.font = `bold 10px ${FONT_FAMILY}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(hud.cashText, cx + 19, cy + ch * 0.5, Math.max(12, cw - 22));
      }
    }
  }

  private drawRaidTouchButtons(
    ctx: CanvasRenderingContext2D | null,
    hud: HudViewModel,
    hitRects: WxHudLayoutRect[],
    persistentRects: WxHudAreaRect[],
  ): void {
    // R-P0-2: Only 2 circular right-side action buttons (Roll & Reload) placed in upper safe arc
    // strictly >= 32px clear of right stick resting outer ring (grenade moved to bottom hotbar slot-grenade).
    const minActionY = Math.max(
      this.capsuleInsets.pauseRect.y + this.capsuleInsets.pauseRect.h + 14,
      Math.ceil(this.height * 0.16),
    );

    const rightMargin = Math.max(20, this.safeArea.right + 12);
    const bottomMargin = Math.max(16, this.safeArea.bottom + 8);
    const bottomLift = Math.max(0, bottomMargin - 16);

    const reloadSize = 48;
    const reloadX = this.width - rightMargin - reloadSize;
    const reloadY = Math.max(minActionY, this.height - (144 + bottomLift) - reloadSize);
    hitRects.push({
      id: 'btn-reload',
      x: reloadX,
      y: reloadY,
      w: reloadSize,
      h: reloadSize,
      command: { type: 'reload' },
    });
    persistentRects.push({ x: reloadX, y: reloadY, w: reloadSize, h: reloadSize });

    const rollSize = 48;
    const rollX = reloadX - 18 - rollSize;
    const rollY = Math.max(minActionY, reloadY + 14);
    hitRects.push({
      id: 'btn-roll',
      x: rollX,
      y: rollY,
      w: rollSize,
      h: rollSize,
      command: { type: 'roll' },
    });
    persistentRects.push({ x: rollX, y: rollY, w: rollSize, h: rollSize });

    if (ctx) {
      // R-P1-4: Vector tactical icons (no raw CJK letters) + low-saturation dim state (alpha 0.35) when ammo is full
      this.drawRollActionButton(ctx, rollX, rollY, rollSize);
      const fullAmmoDim = isAmmoFull(hud.ammoText, hud.reloadProgress);
      this.drawReloadActionButton(
        ctx,
        reloadX,
        reloadY,
        reloadSize,
        hud.reloadProgress,
        hud.isLowAmmo,
        fullAmmoDim,
      );
    }

    if (hud.interactPrompt !== null) {
      this.drawInteractButton(ctx, hud.interactPrompt.actionLabel, hitRects, persistentRects);
    }
  }

  private drawRollActionButton(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
  ): void {
    const cx = x + size * 0.5;
    const cy = y + size * 0.5;
    const r = size * 0.5;

    ctx.save();
    ctx.fillStyle = COLOR_PANEL_BG;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = COLOR_SLOT_BORDER;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Speed trail lines on left
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(245, 239, 224, 0.72)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx - 11, cy - 5);
    ctx.lineTo(cx - 5, cy - 5);
    ctx.moveTo(cx - 13, cy);
    ctx.lineTo(cx - 4, cy);
    ctx.moveTo(cx - 10, cy + 5);
    ctx.lineTo(cx - 5, cy + 5);
    ctx.stroke();

    // Forward dash / tumble double-chevron vector silhouette
    ctx.strokeStyle = COLOR_TEXT_MAIN;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx - 1, cy - 7);
    ctx.lineTo(cx + 5, cy);
    ctx.lineTo(cx - 1, cy + 7);
    ctx.stroke();

    ctx.strokeStyle = PALETTE.highlight;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx + 5, cy - 7);
    ctx.lineTo(cx + 11, cy);
    ctx.lineTo(cx + 5, cy + 7);
    ctx.stroke();
    ctx.restore();
  }

  private drawReloadActionButton(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    reloadProgress: number | null,
    isLowAmmo: boolean,
    fullAmmoDim: boolean,
  ): void {
    const cx = x + size * 0.5;
    const cy = y + size * 0.5;
    const r = size * 0.5;
    const isReloading = reloadProgress !== null;

    ctx.save();
    if (fullAmmoDim) {
      ctx.globalAlpha = 0.35;
    }

    ctx.fillStyle = fullAmmoDim ? 'rgba(28, 30, 36, 0.82)' : COLOR_PANEL_BG;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = fullAmmoDim
      ? '#6B7078'
      : isReloading || isLowAmmo
        ? COLOR_ACCENT_AMBER
        : COLOR_SLOT_BORDER;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    const iconColor = fullAmmoDim
      ? '#B4BAC4'
      : isReloading
        ? COLOR_ACCENT_AMBER
        : COLOR_TEXT_MAIN;

    // Inner compact magazine silhouette
    ctx.fillStyle = iconColor;
    ctx.beginPath();
    ctx.moveTo(cx - 2.4, cy - 4.8);
    ctx.lineTo(cx + 2.8, cy - 3.6);
    ctx.lineTo(cx + 2.2, cy + 4.4);
    ctx.lineTo(cx - 3.0, cy + 4.4);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(cx - 4.0, cy + 4.2, 7.2, 1.5);

    // Outer twin cyclic reload arrows (vector paths)
    ctx.strokeStyle = iconColor;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const arcR = 10.2;
    // Top clockwise arc + arrowhead
    ctx.beginPath();
    ctx.arc(cx, cy, arcR, -Math.PI * 0.84, -Math.PI * 0.14);
    ctx.stroke();
    const topTipX = cx + Math.cos(-Math.PI * 0.14) * arcR;
    const topTipY = cy + Math.sin(-Math.PI * 0.14) * arcR;
    ctx.beginPath();
    ctx.moveTo(topTipX - 3.8, topTipY - 2.6);
    ctx.lineTo(topTipX + 0.4, topTipY + 0.2);
    ctx.lineTo(topTipX + 1.4, topTipY - 4.4);
    ctx.stroke();

    // Bottom clockwise arc + arrowhead
    ctx.beginPath();
    ctx.arc(cx, cy, arcR, Math.PI * 0.16, Math.PI * 0.86);
    ctx.stroke();
    const botTipX = cx + Math.cos(Math.PI * 0.86) * arcR;
    const botTipY = cy + Math.sin(Math.PI * 0.86) * arcR;
    ctx.beginPath();
    ctx.moveTo(botTipX + 3.8, botTipY + 2.6);
    ctx.lineTo(botTipX - 0.4, botTipY - 0.2);
    ctx.lineTo(botTipX - 1.4, botTipY + 4.4);
    ctx.stroke();

    if (isReloading) {
      ctx.strokeStyle = COLOR_ACCENT_AMBER;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(
        cx,
        cy,
        r - 2,
        -Math.PI * 0.5,
        -Math.PI * 0.5 + Math.PI * 2 * reloadProgress,
      );
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawInteractButton(
    ctx: CanvasRenderingContext2D | null,
    label: string,
    hitRects: WxHudLayoutRect[],
    persistentRects: WxHudAreaRect[],
  ): void {
    const rightMargin = Math.max(20, this.safeArea.right + 12);
    const bottomMargin = Math.max(16, this.safeArea.bottom + 8);
    const w = 62;
    const h = 44;
    const x = this.width - rightMargin - 124 - w;
    const y = this.height - (60 + bottomMargin) - h;

    hitRects.push({
      id: 'btn-interact',
      x,
      y,
      w,
      h,
      command: { type: 'interact' },
    });
    persistentRects.push({ x, y, w, h });

    if (ctx) {
      ctx.fillStyle = 'rgba(34, 72, 48, 0.92)';
      fillRoundRect(ctx, x, y, w, h, 8);
      ctx.strokeStyle = COLOR_ACCENT_GREEN;
      ctx.lineWidth = 1.8;
      strokeRoundRect(ctx, x, y, w, h, 8);
      ctx.fillStyle = COLOR_TEXT_MAIN;
      ctx.font = `bold 13px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x + w * 0.5, y + h * 0.5);
    }
  }

  private drawBossBar(
    ctx: CanvasRenderingContext2D | null,
    boss: NonNullable<HudViewModel['activeBoss']>,
    persistentRects: WxHudAreaRect[],
  ): void {
    // Strictly below top 15% clearance band (top >= 16.5%)
    const w = 152;
    const h = 16;
    const x = Math.floor((this.width - w) * 0.5);
    const y = Math.max(Math.ceil(this.height * 0.168), 66);
    persistentRects.push({ x, y, w, h });

    if (!ctx) return;
    ctx.fillStyle = 'rgba(26, 12, 14, 0.88)';
    fillRoundRect(ctx, x, y, w, h, 3);

    const fillW = Math.max(0, Math.round((w - 2) * Math.max(0, Math.min(1, boss.hpRatio))));
    if (fillW > 0) {
      ctx.fillStyle = COLOR_BOSS_DARK_RED;
      fillRoundRect(ctx, x + 1, y + 1, fillW, h - 2, 2);
    }

    ctx.strokeStyle = '#D94B4B';
    ctx.lineWidth = 1.2;
    strokeRoundRect(ctx, x, y, w, h, 3);

    ctx.fillStyle = COLOR_TEXT_MAIN;
    ctx.font = `bold 10px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(boss.name, x + w * 0.5, y + h * 0.5 + 0.5);
  }

  private drawExtractionIndicator(
    ctx: CanvasRenderingContext2D | null,
    dir: WxExtractionDirVisual,
    persistentRects: WxHudAreaRect[],
  ): void {
    const pillW = 52;
    const pillH = 22;
    const minX = Math.max(12, this.safeArea.left + 8);
    const maxX = this.width - pillW - Math.max(12, this.safeArea.right + 8);
    const topClearY = Math.max(
      Math.ceil(this.height * 0.168) + 4,
      this.capsuleInsets.pauseRect.y + this.capsuleInsets.pauseRect.h + 12,
    );
    const maxY = this.height - pillH - Math.max(72, 62 + this.safeArea.bottom);

    const len = Math.hypot(dir.dx, dir.dy);
    const nx = len > 0.001 ? dir.dx / len : 1;
    const ny = len > 0.001 ? dir.dy / len : 0;

    const cx = this.width * 0.5;
    const cy = (topClearY + maxY) * 0.5;
    const halfSpanX = Math.max(40, (maxX - minX) * 0.5);
    const halfSpanY = Math.max(30, (maxY - topClearY) * 0.5);

    const tx = Math.abs(nx) > 1e-4 ? halfSpanX / Math.abs(nx) : 1e6;
    const ty = Math.abs(ny) > 1e-4 ? halfSpanY / Math.abs(ny) : 1e6;
    const t = Math.min(tx, ty);

    const px = Math.max(minX, Math.min(maxX, Math.round(cx + nx * t - pillW * 0.5)));
    const py = Math.max(topClearY, Math.min(maxY, Math.round(cy + ny * t - pillH * 0.5)));
    persistentRects.push({ x: px, y: py, w: pillW, h: pillH });

    if (!ctx) return;
    ctx.fillStyle = 'rgba(18, 34, 24, 0.86)';
    fillRoundRect(ctx, px, py, pillW, pillH, 6);
    ctx.strokeStyle = COLOR_ACCENT_GREEN;
    ctx.lineWidth = 1.2;
    strokeRoundRect(ctx, px, py, pillW, pillH, 6);

    // Directional emerald arrow
    const angle = Math.atan2(ny, nx);
    const ax = px + 11;
    const ay = py + pillH * 0.5;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(angle);
    ctx.fillStyle = COLOR_ACCENT_GREEN;
    ctx.beginPath();
    ctx.moveTo(5, 0);
    ctx.lineTo(-4, -3.5);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-4, 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = COLOR_TEXT_MAIN;
    ctx.font = `bold 10px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${Math.max(1, Math.round(dir.distanceMeters))}m`, px + 19, py + pillH * 0.5);
  }

  private drawJoystick(
    ctx: CanvasRenderingContext2D | null,
    stick: WxStickVisual,
    fillStyle: string,
    isAim = false,
  ): void {
    if (!ctx) return;
    const cancelled = isAim && stick.cancelled === true;
    const firing = isAim && stick.firing === true && !cancelled;

    ctx.strokeStyle = cancelled
      ? 'rgba(165, 172, 182, 0.78)'
      : firing
        ? 'rgba(246, 178, 56, 0.94)'
        : isAim
          ? 'rgba(245, 239, 224, 0.58)'
          : 'rgba(245, 239, 224, 0.36)';
    ctx.lineWidth = firing ? 2.6 : 2;
    ctx.beginPath();
    ctx.arc(stick.originX, stick.originY, stick.radius, 0, Math.PI * 2);
    ctx.stroke();

    if (isAim) {
      if (cancelled) {
        // Gray inner deadzone cancel ring
        ctx.strokeStyle = 'rgba(180, 186, 196, 0.85)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(stick.originX, stick.originY, Math.max(10, stick.radius * 0.36), 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.strokeStyle = firing ? 'rgba(255, 214, 122, 0.72)' : 'rgba(245, 239, 224, 0.36)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(stick.originX - 9, stick.originY);
        ctx.lineTo(stick.originX + 9, stick.originY);
        ctx.moveTo(stick.originX, stick.originY - 9);
        ctx.lineTo(stick.originX, stick.originY + 9);
        ctx.stroke();
      }
    }

    ctx.fillStyle = fillStyle;
    ctx.beginPath();
    ctx.arc(stick.knobX, stick.knobY, Math.max(13, stick.radius * 0.4), 0, Math.PI * 2);
    ctx.fill();

    if (cancelled) {
      const labelY = Math.max(Math.ceil(this.height * 0.168) + 8, stick.originY - stick.radius - 10);
      ctx.fillStyle = 'rgba(220, 225, 232, 0.92)';
      ctx.font = `bold 11px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(COPY_BUTTONS.cancel, stick.originX, labelY);
    }
  }

  private drawExtractRing(
    ctx: CanvasRenderingContext2D | null,
    ratio: number,
    secondsLeftText: string,
  ): void {
    if (!ctx) return;
    const cx = this.width * 0.5;
    const cy = Math.max(Math.floor(this.height * 0.25), 88);
    const r = 21;

    ctx.fillStyle = 'rgba(18, 28, 22, 0.78)';
    ctx.beginPath();
    ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(82, 230, 133, 0.28)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = COLOR_ACCENT_GREEN;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * ratio);
    ctx.stroke();

    ctx.fillStyle = COLOR_TEXT_MAIN;
    ctx.font = `bold 13px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(secondsLeftText, cx, cy);
  }

  private drawDamageArc(
    ctx: CanvasRenderingContext2D | null,
    arc: WxDamageArcVisual,
  ): void {
    if (!ctx) return;
    const cx = this.width * 0.5;
    const cy = this.height * 0.5;
    const radius = Math.max(46, Math.min(this.width, this.height) * 0.28);
    const halfSpread = 0.5;
    const startAngle = arc.angleRad - halfSpread;
    const endAngle = arc.angleRad + halfSpread;
    const clampedAlpha = Math.max(0, Math.min(1, arc.alpha));

    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = `rgba(224, 58, 42, ${(clampedAlpha * 0.34).toFixed(3)})`;
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, startAngle, endAngle);
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 82, 62, ${(clampedAlpha * 0.88).toFixed(3)})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, startAngle + 0.08, endAngle - 0.08);
    ctx.stroke();
    ctx.restore();
  }

  private drawCritFlash(
    ctx: CanvasRenderingContext2D | null,
    crit: WxCritFlashVisual,
  ): void {
    if (!ctx) return;
    const size = 9;
    ctx.save();
    ctx.globalAlpha = crit.alpha;
    ctx.strokeStyle = '#FF5533';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(crit.x - size, crit.y - size);
    ctx.lineTo(crit.x + size, crit.y + size);
    ctx.moveTo(crit.x + size, crit.y - size);
    ctx.lineTo(crit.x - size, crit.y + size);
    ctx.stroke();

    ctx.strokeStyle = PALETTE.guardGold;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(crit.x - size * 0.7, crit.y - size * 0.7);
    ctx.lineTo(crit.x + size * 0.7, crit.y + size * 0.7);
    ctx.moveTo(crit.x + size * 0.7, crit.y - size * 0.7);
    ctx.lineTo(crit.x - size * 0.7, crit.y + size * 0.7);
    ctx.stroke();
    ctx.restore();
  }

  private drawDamageFloats(
    ctx: CanvasRenderingContext2D | null,
    floats: readonly WxDamageFloatVisual[],
  ): void {
    if (!ctx) return;
    const minSafeY = Math.ceil(this.height * 0.165) + 6;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const limit = Math.min(16, floats.length);
    for (let i = 0; i < limit; i += 1) {
      const f = floats[i]!;
      if (f.alpha <= 0.02) continue;
      const drawY = Math.max(minSafeY, f.y);
      ctx.globalAlpha = Math.max(0, Math.min(1, f.alpha));
      ctx.font = f.crit ? `bold 15px ${FONT_FAMILY}` : `bold 12px ${FONT_FAMILY}`;
      ctx.fillStyle = 'rgba(18, 16, 14, 0.85)';
      ctx.fillText(f.text, f.x + 1, drawY + 1);
      ctx.fillStyle = f.crit ? '#FFD34E' : COLOR_TEXT_MAIN;
      ctx.fillText(f.text, f.x, drawY);
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // On-Demand Semi-Transparent Tactical Minimap (Cached Static Canvas, Zero 2nd Camera)
  // ---------------------------------------------------------------------------

  private drawMinimapOverlay(
    ctx: CanvasRenderingContext2D | null,
    minimap: MinimapViewModel,
    hitRects: WxHudLayoutRect[],
  ): void {
    const pad = 10;
    const headerH = 34;
    const closeSize = 36;
    const minTopY = Math.max(Math.ceil(this.height * 0.165), 60);
    const maxPanelH = Math.max(140, this.height - minTopY - 8);
    const mapDrawH = Math.min(MINIMAP_CACHE_H, Math.max(96, maxPanelH - headerH - pad));
    const panelW = MINIMAP_CACHE_W + pad * 2;
    const panelH = Math.min(maxPanelH, headerH + mapDrawH + pad);
    const x = Math.floor((this.width - panelW) * 0.5);
    const y = Math.max(
      minTopY,
      Math.min(this.height - panelH - 8, Math.floor((this.height - panelH) * 0.5)),
    );

    // P0-4: Backdrop interception so tapping panel gaps/header never closes the panel
    hitRects.push({
      id: 'panel-backdrop-minimap',
      x,
      y,
      w: panelW,
      h: panelH,
      command: { type: 'noop' },
    });

    if (ctx) {
      fillTacticalPanel(ctx, x, y, panelW, panelH, COLOR_ACCENT_GREEN, true);
      ctx.fillStyle = COLOR_TEXT_MAIN;
      ctx.font = `bold 13px ${FONT_FAMILY}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(COPY_TITLES.minimap, x + pad, y + headerH * 0.5);
    }

    this.drawCloseButton(ctx, 'btn-close-minimap', x + panelW - closeSize - 4, y + 1, closeSize, hitRects);

    const mapX = x + pad;
    const mapY = y + headerH;
    const staticCanvas = this.getOrBuildMinimapStaticLayer(minimap);

    if (!ctx) return;

    ctx.save();
    ctx.globalAlpha = 0.94;
    this.drawIconRaw(ctx, staticCanvas, mapX, mapY, MINIMAP_CACHE_W, mapDrawH);
    ctx.restore();

    const halfW = Math.max(1, minimap.width * 0.5);
    const halfD = Math.max(1, minimap.depth * 0.5);
    const sx = (MINIMAP_CACHE_W - 12) / Math.max(1, minimap.width);
    const sz = (mapDrawH - 12) / Math.max(1, minimap.depth);
    const toMapX = (wx: number): number => mapX + 6 + (wx + halfW) * sx;
    const toMapY = (wz: number): number => mapY + 6 + (wz + halfD) * sz;

    // 1. Extraction zones (emerald beacon + distance)
    for (let i = 0; i < minimap.extractions.length; i += 1) {
      const ex = minimap.extractions[i]!;
      if (!ex.active) continue;
      const mx = toMapX(ex.x);
      const my = toMapY(ex.z);
      ctx.fillStyle = 'rgba(82, 230, 133, 0.28)';
      ctx.beginPath();
      ctx.arc(mx, my, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = COLOR_ACCENT_GREEN;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(mx, my, 5, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = COLOR_ACCENT_GREEN;
      ctx.font = `bold 9px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(`${Math.round(ex.distanceMeters)}m`, mx, my + 7);
    }

    // 2. Key Vaults (gold diamond)
    for (let i = 0; i < minimap.vaults.length; i += 1) {
      const v = minimap.vaults[i]!;
      const vx = toMapX(v.x);
      const vy = toMapY(v.z);
      ctx.fillStyle = v.unlocked ? 'rgba(82, 230, 133, 0.7)' : COLOR_GOLD_BORDER;
      ctx.beginPath();
      ctx.moveTo(vx, vy - 5);
      ctx.lineTo(vx + 5, vy);
      ctx.lineTo(vx, vy + 5);
      ctx.lineTo(vx - 5, vy);
      ctx.closePath();
      ctx.fill();
    }

    // 3. Bosses (crimson diamond when alive)
    for (let i = 0; i < minimap.bosses.length; i += 1) {
      const b = minimap.bosses[i]!;
      const bx = toMapX(b.x);
      const by = toMapY(b.z);
      if (b.alive) {
        ctx.fillStyle = '#E84242';
        ctx.beginPath();
        ctx.arc(bx, by, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFD34E';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(180, 180, 180, 0.65)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(bx - 4, by - 4);
        ctx.lineTo(bx + 4, by + 4);
        ctx.moveTo(bx + 4, by - 4);
        ctx.lineTo(bx - 4, by + 4);
        ctx.stroke();
      }
    }

    // 4. Player goose directional arrow
    const px = toMapX(minimap.playerX);
    const py = toMapY(minimap.playerZ);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(minimap.playerYaw);
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#22262C';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-5, -4.5);
    ctx.lineTo(-2.5, 0);
    ctx.lineTo(-5, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawIconRaw(
    ctx: CanvasRenderingContext2D,
    canvas: OffscreenCanvasLike,
    x: number,
    y: number,
    w: number,
    h: number,
  ): void {
    if (typeof ctx.drawImage !== 'function') return;
    try {
      ctx.drawImage(canvas as unknown as CanvasImageSource, x, y, w, h);
    } catch {
      // Headless mock stub
    }
  }

  // ---------------------------------------------------------------------------
  // Translucent Loot, Bag & Gold Safebox Overlay (Central >= 35% open, slots >= 48px)
  // ---------------------------------------------------------------------------

  private drawLootOverlay(
    ctx: CanvasRenderingContext2D | null,
    loot: LootOverlayViewModel,
    hitRects: WxHudLayoutRect[],
  ): void {
    const slotSize = 48;
    const slotGap = 5;
    const pad = 8;
    const headerH = 36;
    const closeSize = 36;

    const bagCols = loot.bagMaxSlots > 6 ? 4 : 3;
    const bagRows = Math.max(1, Math.ceil(loot.bagMaxSlots / bagCols));
    const safeboxHeaderH = 20;
    const safeboxAreaH = safeboxHeaderH + slotSize + 6;
    const bagW = pad * 2 + bagCols * slotSize + (bagCols - 1) * slotGap;
    const bagH =
      pad +
      headerH +
      bagRows * slotSize +
      (bagRows - 1) * slotGap +
      8 +
      safeboxAreaH +
      pad;

    const minTopY = Math.max(60, Math.ceil(this.height * 0.16));
    const bottomPad = Math.max(8, this.safeArea.bottom + 4);
    const panelY = Math.max(
      minTopY,
      Math.min(this.height - bagH - bottomPad, Math.floor((this.height - bagH) * 0.5)),
    );
    const estContainerW = pad * 2 + 3 * slotSize + 2 * slotGap;
    const availSideBudget = Math.max(24, Math.floor(this.width * 0.64 - bagW - estContainerW));
    const bagX = Math.max(
      12,
      Math.min(this.safeArea.left + 8, Math.floor(availSideBudget * 0.5)),
    );

    // P0-4: Left bag/safebox backdrop interception (central 35%+ remains open to close)
    hitRects.push({
      id: 'panel-backdrop-bag',
      x: bagX,
      y: panelY,
      w: bagW,
      h: bagH,
      command: { type: 'noop' },
    });

    if (ctx) {
      fillTacticalPanel(ctx, bagX, panelY, bagW, bagH);

      ctx.fillStyle = COLOR_TEXT_MAIN;
      ctx.font = `bold 13px ${FONT_FAMILY}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(COPY_TITLES.bag, bagX + pad, panelY + headerH * 0.5);

      ctx.fillStyle = COLOR_TEXT_SUB;
      ctx.font = `11px ${FONT_FAMILY}`;
      ctx.textAlign = 'right';
      const capRightX = loot.bagOnly ? bagX + bagW - pad - closeSize - 4 : bagX + bagW - pad;
      ctx.fillText(loot.bagCountText, capRightX, panelY + headerH * 0.5);
    }

    if (loot.bagOnly) {
      const closeX = bagX + bagW - closeSize - 4;
      const closeY = panelY + 1;
      this.drawCloseButton(ctx, 'btn-close-bag', closeX, closeY, closeSize, hitRects);
    }

    // P0-5: Always allow tapping any bag item to trigger move_bag_to_safebox (atomic swap when full)
    const hasSafebox = loot.safeboxMaxSlots > 0;
    for (let i = 0; i < loot.bagMaxSlots; i += 1) {
      const col = i % bagCols;
      const row = Math.floor(i / bagCols);
      const sx = bagX + pad + col * (slotSize + slotGap);
      const sy = panelY + headerH + row * (slotSize + slotGap);
      const item = i < loot.bagSlots.length ? loot.bagSlots[i]! : null;

      if (item !== null && hasSafebox) {
        hitRects.push({
          id: `bag-slot-${item.uid}`,
          x: sx,
          y: sy,
          w: slotSize,
          h: slotSize,
          command: { type: 'move_bag_to_safebox', uid: item.uid },
        });
      }

      if (ctx) {
        this.drawItemCell(
          ctx,
          sx,
          sy,
          slotSize,
          item
            ? {
                itemId: item.itemId,
                name: item.name,
                badgeText: item.valueText ?? item.countText,
                isGold: item.isGold,
                wanted: item.wanted,
              }
            : null,
        );
      }
    }

    // Gold-framed Safebox section inside left panel (tap safebox slot -> move back to bag)
    const sbTopY =
      panelY + headerH + bagRows * slotSize + (bagRows - 1) * slotGap + 8;
    const sbBoxW = bagW - pad * 2;

    if (ctx) {
      ctx.fillStyle = 'rgba(46, 38, 22, 0.86)';
      fillRoundRect(ctx, bagX + pad, sbTopY, sbBoxW, safeboxAreaH, 5);
      ctx.strokeStyle = COLOR_GOLD_BORDER;
      ctx.lineWidth = 1.6;
      strokeRoundRect(ctx, bagX + pad, sbTopY, sbBoxW, safeboxAreaH, 5);

      ctx.fillStyle = COLOR_GOLD_BORDER;
      ctx.font = `bold 11px ${FONT_FAMILY}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(COPY_TITLES.safebox, bagX + pad + 6, sbTopY + safeboxHeaderH * 0.5);

      ctx.textAlign = 'right';
      ctx.fillText(loot.safeboxCountText, bagX + bagW - pad - 6, sbTopY + safeboxHeaderH * 0.5);
    }

    for (let i = 0; i < loot.safeboxMaxSlots; i += 1) {
      const sx = bagX + pad + 6 + i * (slotSize + slotGap);
      const sy = sbTopY + safeboxHeaderH;
      const sbItem = i < loot.safeboxSlots.length ? loot.safeboxSlots[i]! : null;

      if (sbItem !== null) {
        hitRects.push({
          id: `safebox-slot-${sbItem.uid}`,
          x: sx,
          y: sy,
          w: slotSize,
          h: slotSize,
          command: { type: 'move_safebox_to_bag', uid: sbItem.uid },
        });
      }

      if (ctx) {
        this.drawItemCell(
          ctx,
          sx,
          sy,
          slotSize,
          sbItem
            ? {
                itemId: sbItem.itemId,
                name: sbItem.name,
                badgeText: sbItem.valueText ?? sbItem.countText,
                isGold: true,
                wanted: sbItem.wanted,
              }
            : null,
          true,
        );
      }
    }

    // Right Container Panel (when looting a container)
    if (!loot.bagOnly && loot.containerLabel !== null) {
      const cCols = 3;
      const cCount = Math.max(1, loot.containerSlots.length);
      const cRows = Math.max(1, Math.ceil(cCount / cCols));
      // P0-5: Keep direct safebox stash/swap available even when safebox is already full
      let bestDirectSlotUid: string | null = null;
      if (hasSafebox) {
        for (let i = 0; i < loot.containerSlots.length; i += 1) {
          const s = loot.containerSlots[i]!;
          if (!s.taken && s.revealed && s.itemId !== 'cash') {
            if (bestDirectSlotUid === null || s.isGold) {
              bestDirectSlotUid = s.uid;
              if (s.isGold) break;
            }
          }
        }
      }

      const safeboxBtnH = bestDirectSlotUid !== null ? 44 : 0;
      const cW = pad * 2 + cCols * slotSize + (cCols - 1) * slotGap;
      const cH =
        pad +
        headerH +
        cRows * slotSize +
        (cRows - 1) * slotGap +
        (safeboxBtnH > 0 ? safeboxBtnH + 8 : 0) +
        pad;
      const rightMaxInset = Math.max(12, availSideBudget - bagX);
      const cX =
        this.width - cW - Math.max(12, Math.min(this.safeArea.right + 8, rightMaxInset));
      const cY = Math.max(minTopY, Math.min(this.height - cH - bottomPad, panelY));

      // P0-4: Right container panel backdrop interception (scanning cells & 5px gaps hit noop)
      hitRects.push({
        id: 'panel-backdrop-container',
        x: cX,
        y: cY,
        w: cW,
        h: cH,
        command: { type: 'noop' },
      });

      if (ctx) {
        fillTacticalPanel(ctx, cX, cY, cW, cH);

        ctx.fillStyle = COLOR_TEXT_MAIN;
        ctx.font = `bold 13px ${FONT_FAMILY}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(loot.containerLabel, cX + pad, cY + headerH * 0.5);
      }

      const closeX = cX + cW - closeSize - 4;
      const closeY = cY + 1;
      this.drawCloseButton(ctx, 'btn-close-loot', closeX, closeY, closeSize, hitRects);

      // R-P1-2 & P1-06: Header one-tap "全收" button (strictly >= 44x44 hit target, uses shared canTakeAnyRevealedLoot)
      const hasRevealedItems =
        loot.canTakeAnyRevealedLoot ?? loot.containerSlots.some((s) => !s.taken && s.revealed);
      const takeAllW = 48;
      const takeAllH = 28;
      const takeAllX = closeX - 8 - takeAllW;
      const takeAllY = cY + Math.floor((headerH - takeAllH) * 0.5);
      if (hasRevealedItems) {
        const takeAllHitBottom = cY + headerH;
        const takeAllHitY = Math.max(0, takeAllHitBottom - 44);
        const takeAllHitH = Math.max(44, takeAllHitBottom - takeAllHitY);
        hitRects.push({
          id: 'btn-take-all',
          x: takeAllX,
          y: takeAllHitY,
          w: takeAllW,
          h: takeAllHitH,
          command: { type: 'take_all_loot' },
        });
      }
      if (ctx) {
        ctx.fillStyle = hasRevealedItems ? 'rgba(34, 96, 56, 0.94)' : 'rgba(42, 46, 54, 0.72)';
        fillRoundRect(ctx, takeAllX, takeAllY, takeAllW, takeAllH, 4);
        ctx.strokeStyle = hasRevealedItems ? COLOR_ACCENT_GREEN : COLOR_SLOT_BORDER;
        ctx.lineWidth = 1.3;
        strokeRoundRect(ctx, takeAllX, takeAllY, takeAllW, takeAllH, 4);
        ctx.fillStyle = hasRevealedItems ? COLOR_TEXT_MAIN : COLOR_TEXT_SUB;
        ctx.font = `bold 11px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(COPY_BUTTONS.takeAll, takeAllX + takeAllW * 0.5, takeAllY + takeAllH * 0.5);
      }

      for (let i = 0; i < loot.containerSlots.length; i += 1) {
        const slot = loot.containerSlots[i]!;
        const col = i % cCols;
        const row = Math.floor(i / cCols);
        const sx = cX + pad + col * (slotSize + slotGap);
        const sy = cY + headerH + row * (slotSize + slotGap);

        if (!slot.taken && slot.revealed) {
          hitRects.push({
            id: `loot-slot-${slot.uid}`,
            x: sx,
            y: sy,
            w: slotSize,
            h: slotSize,
            command: { type: 'take_loot', slotUid: slot.uid },
          });
        }

        if (ctx) {
          if (slot.taken) {
            this.drawItemCell(ctx, sx, sy, slotSize, null);
          } else if (!slot.revealed) {
            ctx.fillStyle = COLOR_SLOT_BG;
            fillRoundRect(ctx, sx, sy, slotSize, slotSize, 6);
            ctx.strokeStyle = COLOR_SLOT_BORDER;
            ctx.lineWidth = 1.2;
            strokeRoundRect(ctx, sx, sy, slotSize, slotSize, 6);
            const barW = slotSize - 12;
            ctx.fillStyle = 'rgba(245, 239, 224, 0.20)';
            ctx.fillRect(sx + 6, sy + slotSize * 0.5 - 2, barW, 4);
            ctx.fillStyle = COLOR_ACCENT_AMBER;
            ctx.fillRect(
              sx + 6,
              sy + slotSize * 0.5 - 2,
              Math.round(barW * slot.revealProgress),
              4,
            );
          } else {
            this.drawItemCell(ctx, sx, sy, slotSize, {
              itemId: slot.itemId,
              name: slot.name,
              badgeText: slot.valueText ?? slot.countText,
              isGold: slot.isGold,
              wanted: slot.wanted,
            });
          }
        }
      }

      if (bestDirectSlotUid !== null) {
        const bx = cX + pad;
        const by = cY + headerH + cRows * slotSize + (cRows - 1) * slotGap + 8;
        const bw = cW - pad * 2;
        hitRects.push({
          id: 'btn-take-safebox',
          x: bx,
          y: by,
          w: bw,
          h: 44,
          command: { type: 'take_loot_to_safebox', slotUid: bestDirectSlotUid },
        });
        if (ctx) {
          ctx.fillStyle = 'rgba(84, 66, 22, 0.92)';
          fillRoundRect(ctx, bx, by, bw, 44, 5);
          ctx.strokeStyle = COLOR_GOLD_BORDER;
          ctx.lineWidth = 1.6;
          strokeRoundRect(ctx, bx, by, bw, 44, 5);
          ctx.fillStyle = COLOR_GOLD_BORDER;
          ctx.font = `bold 13px ${FONT_FAMILY}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(COPY_BUTTONS.safeboxIn, bx + bw * 0.5, by + 22);
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Hideout Stash / Merchant / Deploy / Mirror / Workbench Translucent Overlays
  // ---------------------------------------------------------------------------

  private drawHideoutOverlay(
    ctx: CanvasRenderingContext2D | null,
    hideout: HideoutOverlayViewModel,
    hitRects: WxHudLayoutRect[],
  ): void {
    const closeSize = 36;
    const headerH = 36;
    const pad = 10;

    if (hideout.kind === 'stash') {
      const minTopY = Math.max(60, Math.ceil(this.height * 0.16));
      const bottomPad = Math.max(8, this.safeArea.bottom + 4);
      const maxPanelH = Math.max(160, this.height - minTopY - bottomPad);
      const cols = hideout.stashCapacity > 16 ? 6 : 4;
      const rows = Math.max(1, Math.ceil(hideout.stashCapacity / cols));
      let slotGap = 5;
      let stashPad = pad;
      let stashHeaderH = headerH;
      let slotSize = 44;
      let targetH = stashPad + stashHeaderH + rows * slotSize + (rows - 1) * slotGap + stashPad;
      if (targetH > maxPanelH) {
        stashPad = 6;
        stashHeaderH = 30;
        slotGap = 4;
        const availRowsH = Math.max(rows * 32, maxPanelH - stashPad * 2 - stashHeaderH - (rows - 1) * slotGap);
        slotSize = Math.min(44, Math.floor(availRowsH / rows));
        targetH = stashPad + stashHeaderH + rows * slotSize + (rows - 1) * slotGap + stashPad;
      }
      const panelW = stashPad * 2 + cols * slotSize + (cols - 1) * slotGap;
      const panelH = Math.min(targetH, maxPanelH);
      const x = Math.max(14, this.safeArea.left + 8);
      const y = Math.max(
        minTopY,
        Math.min(this.height - panelH - bottomPad, Math.floor((this.height - panelH) * 0.5)),
      );

      // P0-4: Stash panel backdrop interception
      hitRects.push({
        id: 'panel-backdrop-stash',
        x,
        y,
        w: panelW,
        h: panelH,
        command: { type: 'noop' },
      });

      if (ctx) {
        fillTacticalPanel(ctx, x, y, panelW, panelH);

        ctx.fillStyle = COLOR_TEXT_MAIN;
        ctx.font = `bold 13px ${FONT_FAMILY}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(hideout.title, x + stashPad, y + stashHeaderH * 0.5);

        ctx.fillStyle = COLOR_TEXT_SUB;
        ctx.font = `12px ${FONT_FAMILY}`;
        ctx.textAlign = 'right';
        ctx.fillText(hideout.stashCountText, x + panelW - closeSize - 10, y + stashHeaderH * 0.5);
      }

      this.drawCloseButton(ctx, 'btn-close-stash', x + panelW - closeSize - 4, y + 1, closeSize, hitRects);

      for (let i = 0; i < hideout.stashCapacity; i += 1) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const sx = x + stashPad + col * (slotSize + slotGap);
        const sy = y + stashHeaderH + row * (slotSize + slotGap);
        const slot = i < hideout.stashSlots.length ? hideout.stashSlots[i]! : null;

        if (slot !== null) {
          hitRects.push({
            id: `stash-slot-${slot.uid}`,
            x: sx,
            y: sy,
            w: slotSize,
            h: slotSize,
            command: { type: 'sell_stash', uid: slot.uid },
          });
        }

        if (ctx) {
          this.drawItemCell(
            ctx,
            sx,
            sy,
            slotSize,
            slot
              ? {
                  itemId: slot.itemId,
                  name: slot.pendingConfirmSell ? COPY_BUTTONS.confirm : slot.name,
                  badgeText: slot.valueText,
                  isGold: slot.isGold,
                  wanted: slot.wanted,
                  highlightConfirm: slot.pendingConfirmSell,
                }
              : null,
          );
        }
      }
      return;
    }

    if (hideout.kind === 'merchant') {
      this.drawMerchantOverlay(ctx, hideout, hitRects);
      return;
    }

    if (hideout.kind === 'deploy') {
      const minTopY = Math.max(60, Math.ceil(this.height * 0.16));
      const bottomPad = Math.max(8, this.safeArea.bottom + 4);
      const maxPanelH = Math.max(150, this.height - minTopY - bottomPad);
      const panelW = 248;
      const panelH = Math.min(160, maxPanelH);
      const x = this.width - panelW - Math.max(16, this.safeArea.right + 8);
      const y = Math.max(
        minTopY,
        Math.min(this.height - panelH - bottomPad, Math.floor((this.height - panelH) * 0.5)),
      );

      // P0-4: Deploy map picker backdrop interception
      hitRects.push({
        id: 'panel-backdrop-deploy',
        x,
        y,
        w: panelW,
        h: panelH,
        command: { type: 'noop' },
      });

      if (ctx) {
        fillTacticalPanel(ctx, x, y, panelW, panelH, COLOR_ACCENT_GREEN, true);
        ctx.fillStyle = COLOR_TEXT_MAIN;
        ctx.font = `bold 14px ${FONT_FAMILY}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(hideout.title, x + pad, y + headerH * 0.5);
      }

      this.drawCloseButton(ctx, 'btn-close-deploy', x + panelW - closeSize - 4, y + 1, closeSize, hitRects);

      const maps: readonly { id: RaidMapId; label: string; accent: string }[] = [
        { id: 'bus_alley', label: COPY_BUTTONS.busAlley, accent: '#5CC48B' },
        { id: 'freight_yard', label: COPY_BUTTONS.freightYard, accent: '#5A9BE0' },
        { id: 'desert_depot', label: COPY_BUTTONS.desertDepot, accent: '#E5943C' },
        { id: 'snow_outpost', label: COPY_BUTTONS.snowOutpost, accent: '#E8F2FA' },
      ];
      const btnW = 108;
      const btnH = 48;
      const colGap = 12;
      const rowGap = 10;
      const startX = x + pad;
      const startY = y + headerH + 8;

      for (let i = 0; i < maps.length; i += 1) {
        const m = maps[i]!;
        const col = i % 2;
        const row = Math.floor(i / 2);
        const bx = startX + col * (btnW + colGap);
        const by = startY + row * (btnH + rowGap);
        const selected = hideout.selectedMapId === m.id;
        hitRects.push({
          id: `btn-deploy-${m.id}`,
          x: bx,
          y: by,
          w: btnW,
          h: btnH,
          command: { type: 'select_deploy_map', mapId: m.id },
        });
        if (ctx) {
          ctx.fillStyle = selected ? 'rgba(34, 88, 54, 0.94)' : COLOR_SLOT_BG;
          fillRoundRect(ctx, bx, by, btnW, btnH, 4);
          ctx.strokeStyle = selected ? COLOR_ACCENT_GREEN : m.accent;
          ctx.lineWidth = selected ? 2 : 1.4;
          strokeRoundRect(ctx, bx, by, btnW, btnH, 4);

          ctx.fillStyle = m.accent;
          ctx.fillRect(bx + 14, by + Math.floor((btnH - 8) * 0.5), 8, 8);

          ctx.fillStyle = COLOR_TEXT_MAIN;
          ctx.font = `bold 15px ${FONT_FAMILY}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(m.label, bx + btnW * 0.5 + 5, by + btnH * 0.5);
        }
      }
      return;
    }

    if (hideout.kind === 'mirror') {
      this.drawMirrorOverlay(ctx, hideout, hitRects);
      return;
    }

    // Workbench panel (4 weapons + 3 mods + 4 upgrades + 2 rolling goals)
    this.drawWorkbenchOverlay(ctx, hideout, hitRects);
  }

  private drawSmallLockIcon(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
  ): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(205, 200, 190, 0.78)';
    ctx.fillStyle = 'rgba(205, 200, 190, 0.78)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(x + 4, y + 3.5, 2.3, Math.PI, 0);
    ctx.stroke();
    ctx.fillRect(x + 1.2, y + 4, 5.6, 4.4);
    ctx.restore();
  }

  private drawBossEmblemBadge(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    collected: boolean,
  ): void {
    ctx.save();
    if (!collected) {
      ctx.globalAlpha = 0.32;
    }
    // Shield silhouette
    ctx.fillStyle = collected ? '#7A1B1E' : '#3A3E46';
    ctx.strokeStyle = collected ? COLOR_GOLD_BORDER : '#7A7E88';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 8);
    ctx.lineTo(cx + 7, cy - 5);
    ctx.lineTo(cx + 7, cy + 1);
    ctx.quadraticCurveTo(cx + 6, cy + 6, cx, cy + 8.5);
    ctx.quadraticCurveTo(cx - 6, cy + 6, cx - 7, cy + 1);
    ctx.lineTo(cx - 7, cy - 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner crown glyph
    ctx.fillStyle = collected ? '#F7D26A' : '#9AA0AA';
    ctx.beginPath();
    ctx.moveTo(cx - 4, cy + 3);
    ctx.lineTo(cx - 3.2, cy - 2);
    ctx.lineTo(cx - 1, cy + 0.3);
    ctx.lineTo(cx, cy - 3.2);
    ctx.lineTo(cx + 1, cy + 0.3);
    ctx.lineTo(cx + 3.2, cy - 2);
    ctx.lineTo(cx + 4, cy + 3);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawMirrorOverlay(
    ctx: CanvasRenderingContext2D | null,
    hideout: HideoutOverlayViewModel,
    hitRects: WxHudLayoutRect[],
  ): void {
    const minTopY = Math.max(60, Math.ceil(this.height * 0.16));
    const maxPanelH = Math.max(160, this.height - minTopY - 8);
    const pad = 8;
    const panelW = Math.min(294, Math.max(264, this.width - 24));
    const innerW = panelW - pad * 2;

    let mHeaderH = 30;
    let topGap = 4;
    let btnH = 44;
    let rowGap = 6;
    let sectionGap = 8;
    let trophyHeadH = 16;
    let trophyGap = 4;
    let trophyCellH = 42;
    let trophyRowGap = 5;
    let bottomPad = 8;

    const trophyCount = hideout.trophies.length;
    const tCols = trophyCount > 12 ? 5 : 4;
    const trophyRows = Math.max(1, Math.ceil(trophyCount / tCols));
    const computeMirrorTargetH = (): number =>
      mHeaderH +
      topGap +
      btnH +
      rowGap +
      btnH +
      sectionGap +
      trophyHeadH +
      trophyGap +
      trophyRows * trophyCellH +
      Math.max(0, trophyRows - 1) * trophyRowGap +
      bottomPad;

    let targetH = computeMirrorTargetH();

    if (targetH > maxPanelH) {
      sectionGap = 5;
      bottomPad = 6;
      if (trophyRows > 2) {
        trophyRowGap = 3;
      }
      targetH = computeMirrorTargetH();
      if (targetH > maxPanelH) {
        const overflow = targetH - maxPanelH;
        const shrinkPerTrophyRow = Math.ceil(overflow / trophyRows);
        trophyCellH = Math.max(22, trophyCellH - shrinkPerTrophyRow);
        targetH = computeMirrorTargetH();
      }
    }

    const panelH = Math.min(targetH, maxPanelH);
    const x = this.width - panelW - Math.max(12, this.safeArea.right + 8);
    const y = Math.max(
      minTopY,
      Math.min(
        this.height - panelH - Math.max(8, this.safeArea.bottom + 4),
        Math.floor((this.height - panelH) * 0.5),
      ),
    );
    const closeSize = Math.min(36, Math.max(28, mHeaderH));

    // P0-4: Mirror panel backdrop interception (locked cosmetics & gaps hit noop, never dismiss)
    hitRects.push({
      id: 'panel-backdrop-mirror',
      x,
      y,
      w: panelW,
      h: panelH,
      command: { type: 'noop' },
    });

    if (ctx) {
      fillTacticalPanel(ctx, x, y, panelW, panelH, PALETTE.busWindowGlint, true);
      ctx.fillStyle = COLOR_TEXT_MAIN;
      ctx.font = `bold 13px ${FONT_FAMILY}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(hideout.title, x + pad, y + mHeaderH * 0.5);
    }

    this.drawCloseButton(
      ctx,
      'btn-close-mirror',
      x + panelW - closeSize - 4,
      y + 1,
      closeSize,
      hitRects,
    );

    const feathers: readonly {
      id: FeatherColorId;
      label: string;
      swatch: string;
      achievement?: boolean;
    }[] = [
      { id: 'snow', label: COPY_BUTTONS.snow, swatch: '#F3EFE4' },
      { id: 'cream', label: COPY_BUTTONS.cream, swatch: '#F0D58C' },
      { id: 'charcoal', label: COPY_BUTTONS.charcoal, swatch: '#4B525C' },
      { id: 'gold_plume', label: COPY_BUTTONS.goldPlume, swatch: '#F2C14E', achievement: true },
    ];
    const helmets: readonly {
      id: HelmetStyleId;
      label: string;
      swatch: string;
      achievement?: boolean;
    }[] = [
      { id: 'steel', label: COPY_BUTTONS.steel, swatch: '#465F3E' },
      { id: 'hardhat', label: COPY_BUTTONS.hardhat, swatch: '#E2A82C' },
      { id: 'bucket', label: COPY_BUTTONS.bucket, swatch: '#7D6852' },
      { id: 'boss_crown', label: COPY_BUTTONS.bossCrown, swatch: '#E8B838', achievement: true },
      { id: 'nvg', label: COPY_BUTTONS.nvg, swatch: '#3DE07A', achievement: true },
    ];

    // Row 1: 4 Feather colors
    const fGap = 6;
    const fBtnW = Math.floor((innerW - fGap * 3) / 4);
    const row1Y = y + mHeaderH + topGap;

    for (let i = 0; i < feathers.length; i += 1) {
      const f = feathers[i]!;
      const bx = x + pad + i * (fBtnW + fGap);
      const unlocked = Boolean(hideout.cosmeticUnlocks.feathers[f.id]);
      const active = unlocked && hideout.cosmetic.featherColor === f.id;

      if (unlocked) {
        hitRects.push({
          id: `btn-cosmetic-feather-${f.id}`,
          x: bx,
          y: row1Y,
          w: fBtnW,
          h: btnH,
          command: { type: 'set_cosmetic', cosmetic: { featherColor: f.id } },
        });
      }

      if (ctx) {
        ctx.fillStyle = !unlocked
          ? 'rgba(24, 26, 32, 0.72)'
          : active
            ? 'rgba(58, 52, 26, 0.94)'
            : f.achievement
              ? 'rgba(46, 38, 22, 0.88)'
              : COLOR_SLOT_BG;
        fillRoundRect(ctx, bx, row1Y, fBtnW, btnH, 4);

        ctx.save();
        if (!unlocked) {
          trySetLineDash(ctx, [3, 3]);
        }
        ctx.strokeStyle = !unlocked
          ? 'rgba(110, 116, 128, 0.45)'
          : active
            ? COLOR_ACCENT_AMBER
            : f.achievement
              ? COLOR_GOLD_BORDER
              : COLOR_SLOT_BORDER;
        ctx.lineWidth = active ? 2 : 1.2;
        strokeRoundRect(ctx, bx, row1Y, fBtnW, btnH, 4);
        if (!unlocked) {
          trySetLineDash(ctx, []);
        }
        ctx.restore();

        ctx.save();
        if (!unlocked) ctx.globalAlpha = 0.35;
        ctx.fillStyle = f.swatch;
        ctx.fillRect(bx + Math.floor((fBtnW - 18) * 0.5), row1Y + 8, 18, 8);
        ctx.strokeStyle = PALETTE.outline;
        ctx.lineWidth = 1;
        ctx.strokeRect(bx + Math.floor((fBtnW - 18) * 0.5), row1Y + 8, 18, 8);
        ctx.restore();

        ctx.fillStyle = unlocked ? COLOR_TEXT_MAIN : 'rgba(168, 164, 156, 0.48)';
        ctx.font = `bold 11px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(f.label, bx + fBtnW * 0.5, row1Y + btnH - 6);

        if (!unlocked) {
          this.drawSmallLockIcon(ctx, bx + fBtnW - 11, row1Y + 3);
        }
      }
    }

    // Row 2: 5 Helmet styles
    const hGap = 4;
    const hBtnW = Math.floor((innerW - hGap * 4) / 5);
    const row2Y = row1Y + btnH + rowGap;

    for (let i = 0; i < helmets.length; i += 1) {
      const h = helmets[i]!;
      const bx = x + pad + i * (hBtnW + hGap);
      const unlocked = Boolean(hideout.cosmeticUnlocks.helmets[h.id]);
      const active = unlocked && hideout.cosmetic.helmetStyle === h.id;

      if (unlocked) {
        hitRects.push({
          id: `btn-cosmetic-helmet-${h.id}`,
          x: bx,
          y: row2Y,
          w: hBtnW,
          h: btnH,
          command: { type: 'set_cosmetic', cosmetic: { helmetStyle: h.id } },
        });
      }

      if (ctx) {
        ctx.fillStyle = !unlocked
          ? 'rgba(24, 26, 32, 0.72)'
          : active
            ? 'rgba(58, 52, 26, 0.94)'
            : h.achievement
              ? 'rgba(46, 38, 22, 0.88)'
              : COLOR_SLOT_BG;
        fillRoundRect(ctx, bx, row2Y, hBtnW, btnH, 4);

        ctx.save();
        if (!unlocked) {
          trySetLineDash(ctx, [3, 3]);
        }
        ctx.strokeStyle = !unlocked
          ? 'rgba(110, 116, 128, 0.45)'
          : active
            ? COLOR_ACCENT_AMBER
            : h.achievement
              ? COLOR_GOLD_BORDER
              : COLOR_SLOT_BORDER;
        ctx.lineWidth = active ? 2 : 1.2;
        strokeRoundRect(ctx, bx, row2Y, hBtnW, btnH, 4);
        if (!unlocked) {
          trySetLineDash(ctx, []);
        }
        ctx.restore();

        ctx.save();
        if (!unlocked) ctx.globalAlpha = 0.35;
        ctx.fillStyle = h.swatch;
        ctx.fillRect(bx + Math.floor((hBtnW - 16) * 0.5), row2Y + 8, 16, 8);
        ctx.strokeStyle = PALETTE.outline;
        ctx.lineWidth = 1;
        ctx.strokeRect(bx + Math.floor((hBtnW - 16) * 0.5), row2Y + 8, 16, 8);
        ctx.restore();

        ctx.fillStyle = unlocked ? COLOR_TEXT_MAIN : 'rgba(168, 164, 156, 0.48)';
        ctx.font = `bold 11px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(h.label, bx + hBtnW * 0.5, row2Y + btnH - 6);

        if (!unlocked) {
          this.drawSmallLockIcon(ctx, bx + hBtnW - 11, row2Y + 3);
        }
      }
    }

    // Row 3: Dynamic Trophy Wall (藏品墙 — renders all vm.trophies entries without hard truncation)
    const trophyHeaderY = row2Y + btnH + sectionGap;
    if (ctx) {
      ctx.fillStyle = 'rgba(232, 190, 74, 0.24)';
      ctx.fillRect(x + pad, trophyHeaderY - 3, innerW, 1);

      ctx.fillStyle = COLOR_TEXT_SUB;
      ctx.font = `bold 11px ${FONT_FAMILY}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(COPY_TITLES.trophyWall, x + pad, trophyHeaderY + trophyHeadH * 0.5);

      ctx.fillStyle = COLOR_GOLD_BORDER;
      ctx.textAlign = 'right';
      ctx.fillText(hideout.trophyCountText, x + panelW - pad, trophyHeaderY + trophyHeadH * 0.5);
    }

    const trophyGridY = trophyHeaderY + trophyHeadH + trophyGap;
    const tGap = tCols > 4 ? 4 : 6;
    const tCellW = Math.floor((innerW - tGap * (tCols - 1)) / tCols);

    for (let i = 0; i < hideout.trophies.length; i += 1) {
      const t = hideout.trophies[i]!;
      const col = i % tCols;
      const row = Math.floor(i / tCols);
      const tx = x + pad + col * (tCellW + tGap);
      const ty = trophyGridY + row * (trophyCellH + trophyRowGap);

      if (ctx) {
        ctx.fillStyle = t.collected
          ? t.kind === 'boss'
            ? 'rgba(84, 24, 26, 0.88)'
            : 'rgba(60, 48, 22, 0.88)'
          : 'rgba(20, 22, 28, 0.68)';
        fillRoundRect(ctx, tx, ty, tCellW, trophyCellH, 4);

        ctx.save();
        if (!t.collected) {
          trySetLineDash(ctx, [2, 2]);
        }
        ctx.strokeStyle = t.collected ? COLOR_GOLD_BORDER : 'rgba(98, 104, 114, 0.4)';
        ctx.lineWidth = t.collected ? 1.5 : 1;
        strokeRoundRect(ctx, tx, ty, tCellW, trophyCellH, 4);
        if (!t.collected) {
          trySetLineDash(ctx, []);
        }
        ctx.restore();

        const iconSize = trophyCellH >= 38 ? 18 : 14;
        if (t.kind === 'loot' && t.itemId !== undefined) {
          ctx.save();
          if (!t.collected) ctx.globalAlpha = 0.28;
          this.drawIcon(
            ctx,
            this.getItemIcon(t.itemId),
            tx + Math.floor((tCellW - iconSize) * 0.5),
            ty + 4,
            iconSize,
          );
          ctx.restore();
        } else {
          this.drawBossEmblemBadge(
            ctx,
            tx + tCellW * 0.5,
            ty + 4 + iconSize * 0.5,
            t.collected,
          );
        }

        ctx.fillStyle = t.collected ? COLOR_TEXT_MAIN : 'rgba(160, 156, 148, 0.48)';
        ctx.font = `bold 9px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(t.label, tx + tCellW * 0.5, ty + trophyCellH - 3);
      }
    }
  }

  private drawMerchantOverlay(
    ctx: CanvasRenderingContext2D | null,
    hideout: HideoutOverlayViewModel,
    hitRects: WxHudLayoutRect[],
  ): void {
    const closeSize = 36;
    const minTopY = Math.max(60, Math.ceil(this.height * 0.155));
    const maxPanelH = Math.max(180, this.height - minTopY - 8);
    const cols = 3;
    const cellW = 102;
    const rows = Math.max(1, Math.ceil(hideout.merchantOffers.length / cols));

    let headerH = 34;
    let pad = 8;
    let gap = 5;
    let clearGap = 6;
    let clearH = 44;
    let cellH = 48;
    let targetH = headerH + clearH + clearGap + rows * cellH + (rows - 1) * gap + pad;

    if (targetH > maxPanelH) {
      headerH = 30;
      pad = 6;
      gap = 4;
      clearGap = 4;
      const availForRows = maxPanelH - headerH - clearH - clearGap - (rows - 1) * gap - pad;
      cellH = Math.max(32, Math.min(48, Math.floor(availForRows / rows)));
      targetH = headerH + clearH + clearGap + rows * cellH + (rows - 1) * gap + pad;
      if (targetH > maxPanelH) {
        clearH = Math.max(32, clearH - (targetH - maxPanelH));
        targetH = headerH + clearH + clearGap + rows * cellH + (rows - 1) * gap + pad;
      }
    }

    const panelW = pad * 2 + cols * cellW + (cols - 1) * gap;
    const panelH = Math.min(targetH, maxPanelH);
    const x = this.width - panelW - Math.max(12, this.safeArea.right + 8);
    const y = Math.max(
      minTopY,
      Math.min(
        this.height - panelH - Math.max(8, this.safeArea.bottom + 4),
        Math.floor((this.height - panelH) * 0.5),
      ),
    );

    // P0-4: Merchant panel backdrop interception (unaffordable/owned offers & gaps hit noop)
    hitRects.push({
      id: 'panel-backdrop-merchant',
      x,
      y,
      w: panelW,
      h: panelH,
      command: { type: 'noop' },
    });

    if (ctx) {
      fillTacticalPanel(ctx, x, y, panelW, panelH, COLOR_GOLD_BORDER, true);
      ctx.fillStyle = COLOR_TEXT_MAIN;
      ctx.font = `bold 13px ${FONT_FAMILY}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(hideout.title, x + pad, y + headerH * 0.5);

      // R-P1-1: Always display explicit $ balance (including $0) in Merchant header
      const merchantCashText =
        hideout.cashText ?? `$${Math.max(0, Math.floor(hideout.cashValue))}`;
      ctx.fillStyle = COLOR_GOLD_BORDER;
      ctx.font = `bold 12px ${FONT_FAMILY}`;
      ctx.textAlign = 'right';
      ctx.fillText(merchantCashText, x + panelW - closeSize - 10, y + headerH * 0.5);
    }

    this.drawCloseButton(
      ctx,
      'btn-close-merchant',
      x + panelW - Math.min(closeSize, headerH) - 4,
      y + 1,
      Math.min(closeSize, headerH),
      hitRects,
    );

    // One-tap Clear Junk button (>= 44px height)
    const clearX = x + pad;
    const clearY = y + headerH;
    const clearW = panelW - pad * 2;
    const hasJunk = hideout.clearJunkCount > 0;
    hitRects.push({
      id: 'btn-clear-junk',
      x: clearX,
      y: clearY,
      w: clearW,
      h: clearH,
      command: { type: 'clear_junk' },
    });

    if (ctx) {
      ctx.fillStyle = hasJunk ? 'rgba(130, 96, 30, 0.94)' : 'rgba(50, 52, 60, 0.72)';
      fillRoundRect(ctx, clearX, clearY, clearW, clearH, 4);
      ctx.strokeStyle = hasJunk ? COLOR_GOLD_BORDER : COLOR_SLOT_BORDER;
      ctx.lineWidth = 1.4;
      strokeRoundRect(ctx, clearX, clearY, clearW, clearH, 4);

      ctx.fillStyle = hasJunk ? COLOR_TEXT_MAIN : COLOR_TEXT_SUB;
      ctx.font = `bold 13px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const clearText =
        hasJunk && hideout.clearJunkValueText
          ? `${COPY_BUTTONS.clearJunk} ${hideout.clearJunkValueText}`
          : COPY_BUTTONS.clearJunk;
      ctx.fillText(clearText, clearX + clearW * 0.5, clearY + clearH * 0.5);
    }

    // 3-column Merchant Offers Grid
    const gridTopY = clearY + clearH + clearGap;
    for (let i = 0; i < hideout.merchantOffers.length; i += 1) {
      const offer = hideout.merchantOffers[i]!;
      const col = i % cols;
      const row = Math.floor(i / cols);
      const bx = x + pad + col * (cellW + gap);
      const by = gridTopY + row * (cellH + gap);

      const buyable = !offer.owned && offer.canAfford;
      if (buyable) {
        hitRects.push({
          id: `btn-merchant-${offer.id}`,
          x: bx,
          y: by,
          w: cellW,
          h: cellH,
          command: { type: 'buy_merchant_offer', offerId: offer.id },
        });
      }

      if (ctx) {
        ctx.fillStyle = offer.owned
          ? 'rgba(34, 62, 46, 0.80)'
          : buyable
            ? 'rgba(42, 48, 58, 0.94)'
            : 'rgba(30, 32, 38, 0.72)';
        fillRoundRect(ctx, bx, by, cellW, cellH, 4);
        ctx.strokeStyle = offer.owned
          ? COLOR_ACCENT_GREEN
          : buyable
            ? COLOR_GOLD_BORDER
            : COLOR_SLOT_BORDER;
        ctx.lineWidth = buyable ? 1.5 : 1.1;
        strokeRoundRect(ctx, bx, by, cellW, cellH, 4);

        // Optional crisp 20x20 pixel icon on left
        const iconY = by + Math.floor((cellH - 20) * 0.5);
        if (offer.weaponId) {
          this.drawIcon(ctx, this.getUiIcon(offer.weaponId), bx + 5, iconY, 20);
        } else if (offer.modId) {
          this.drawIcon(ctx, this.getUiIcon(offer.modId), bx + 5, iconY, 20);
        } else if (offer.itemId) {
          this.drawIcon(ctx, this.getItemIcon(offer.itemId), bx + 5, iconY, 20);
        }

        const textLeft = offer.weaponId || offer.modId || offer.itemId ? bx + 28 : bx + 8;
        ctx.fillStyle = offer.owned ? COLOR_ACCENT_GREEN : COLOR_TEXT_MAIN;
        ctx.font = `bold 11px ${FONT_FAMILY}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(offer.label, textLeft, by + Math.max(4, Math.floor(cellH * 0.14)));

        ctx.fillStyle = offer.owned
          ? COLOR_TEXT_SUB
          : buyable
            ? COLOR_GOLD_BORDER
            : COLOR_TEXT_SUB;
        ctx.font = `bold 10px ${FONT_FAMILY}`;
        ctx.fillText(
          offer.owned ? COPY_BUTTONS.owned : offer.priceText,
          textLeft,
          by + Math.max(18, Math.floor(cellH * 0.54)),
        );
      }
    }
  }

  private drawWorkbenchOverlay(
    ctx: CanvasRenderingContext2D | null,
    hideout: HideoutOverlayViewModel,
    hitRects: WxHudLayoutRect[],
  ): void {
    const minTopY = Math.max(60, Math.ceil(this.height * 0.155));
    const maxPanelH = Math.max(180, this.height - minTopY - 8);
    const compact = maxPanelH < 316;

    let wbHeaderH = compact ? 28 : 32;
    let headerGap = compact ? 2 : 4;
    let sectionGap = compact ? 4 : 6;
    let upgGap = compact ? 4 : 6;
    let pad = compact ? 6 : 8;
    let goalRowH = 44;
    let wepH = 44;
    let modH = 44;
    let cardLabelH = 14;
    let subBtnH = 44;
    let cardH = cardLabelH + subBtnH;

    let targetH =
      wbHeaderH +
      headerGap +
      goalRowH +
      sectionGap +
      wepH +
      sectionGap +
      modH +
      sectionGap +
      cardH * 2 +
      upgGap +
      pad;

    if (targetH > maxPanelH) {
      const scale = Math.max(0.65, maxPanelH / targetH);
      wbHeaderH = Math.max(22, Math.floor(wbHeaderH * scale));
      headerGap = Math.max(2, Math.floor(headerGap * scale));
      sectionGap = Math.max(2, Math.floor(sectionGap * scale));
      upgGap = Math.max(2, Math.floor(upgGap * scale));
      pad = Math.max(4, Math.floor(pad * scale));
      goalRowH = Math.max(30, Math.floor(goalRowH * scale));
      wepH = Math.max(30, Math.floor(wepH * scale));
      modH = Math.max(30, Math.floor(modH * scale));
      cardLabelH = Math.max(11, Math.floor(cardLabelH * scale));
      subBtnH = Math.max(28, Math.floor(subBtnH * scale));
      cardH = cardLabelH + subBtnH;
      targetH =
        wbHeaderH +
        headerGap +
        goalRowH +
        sectionGap +
        wepH +
        sectionGap +
        modH +
        sectionGap +
        cardH * 2 +
        upgGap +
        pad;
    }

    const closeSize = Math.min(36, Math.max(26, wbHeaderH));
    const panelW = Math.min(340, Math.max(300, this.width - 28));
    const panelH = Math.min(targetH, maxPanelH);
    const x = this.width - panelW - Math.max(12, this.safeArea.right + 8);
    const y = Math.max(
      minTopY,
      Math.min(
        this.height - panelH - Math.max(8, this.safeArea.bottom + 4),
        Math.floor((this.height - panelH) * 0.5),
      ),
    );
    const innerW = panelW - pad * 2;

    // P0-4: Workbench backdrop interception (locked weapons/mods, gaps & header hit noop)
    hitRects.push({
      id: 'panel-backdrop-workbench',
      x,
      y,
      w: panelW,
      h: panelH,
      command: { type: 'noop' },
    });

    if (ctx) {
      fillTacticalPanel(ctx, x, y, panelW, panelH, COLOR_ACCENT_AMBER, true);

      ctx.fillStyle = COLOR_TEXT_MAIN;
      ctx.font = `bold 13px ${FONT_FAMILY}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(hideout.title, x + pad, y + wbHeaderH * 0.5);

      // R-P1-1: Always display explicit $ balance (including $0) in Workbench header
      const wbCashText =
        hideout.cashText ?? `$${Math.max(0, Math.floor(hideout.cashValue))}`;
      ctx.fillStyle = COLOR_GOLD_BORDER;
      ctx.font = `bold 12px ${FONT_FAMILY}`;
      ctx.textAlign = 'right';
      ctx.fillText(wbCashText, x + panelW - closeSize - 10, y + wbHeaderH * 0.5);
    }

    this.drawCloseButton(ctx, 'btn-close-workbench', x + panelW - closeSize - 4, y + 1, closeSize, hitRects);

    let cursorY = y + wbHeaderH + headerGap;

    // 1. Two Rolling Active Goals side-by-side (each 44px tall on standard/compact viewports)
    const goalsList =
      hideout.activeGoals.length > 0
        ? hideout.activeGoals.slice(0, 2)
        : [hideout.goal, hideout.secondaryGoal].filter(
            (g): g is NonNullable<HideoutOverlayViewModel['goal']> => g !== null,
          );

    if (goalsList.length > 0) {
      const goalGap = 6;
      const goalW = Math.floor((innerW - (goalsList.length - 1) * goalGap) / goalsList.length);
      for (let i = 0; i < goalsList.length; i += 1) {
        const g = goalsList[i]!;
        const gx = x + pad + i * (goalW + goalGap);
        const btnId =
          g.id === 'bring_wrench'
            ? 'btn-claim-goal'
            : g.id === 'bring_gold'
              ? 'btn-claim-secondary-goal'
              : `btn-claim-goal-${g.id}`;

        if (g.canClaim) {
          hitRects.push({
            id: btnId,
            x: gx,
            y: cursorY,
            w: goalW,
            h: goalRowH,
            command: { type: 'claim_goal_by_id', goalId: g.id },
          });
        }

        if (ctx) {
          ctx.fillStyle = g.canClaim ? 'rgba(34, 96, 56, 0.94)' : COLOR_SLOT_BG;
          fillRoundRect(ctx, gx, cursorY, goalW, goalRowH, 4);
          ctx.strokeStyle = g.canClaim ? COLOR_ACCENT_GREEN : COLOR_SLOT_BORDER;
          ctx.lineWidth = g.canClaim ? 1.6 : 1.1;
          strokeRoundRect(ctx, gx, cursorY, goalW, goalRowH, 4);

          ctx.fillStyle = COLOR_TEXT_MAIN;
          ctx.font = `bold 10px ${FONT_FAMILY}`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillText(g.summary, gx + 5, cursorY + 6);

          ctx.fillStyle = COLOR_GOLD_BORDER;
          ctx.font = `bold 10px ${FONT_FAMILY}`;
          ctx.fillText(g.rewardCashText, gx + 5, cursorY + Math.min(24, goalRowH - 14));

          ctx.fillStyle = g.canClaim ? COLOR_ACCENT_GREEN : COLOR_TEXT_SUB;
          ctx.textAlign = 'right';
          ctx.fillText(g.actionLabel, gx + goalW - 5, cursorY + Math.min(24, goalRowH - 14));
        }
      }
    }
    cursorY += goalRowH + sectionGap;

    // 2. Four Weapons Row (short_rifle / pump_shotgun / smg / dmr)
    const weapons: readonly { id: WeaponId; label: string }[] = [
      { id: 'short_rifle', label: COPY_TITLES.shortRifle },
      { id: 'pump_shotgun', label: COPY_TITLES.pumpShotgun },
      { id: 'smg', label: COPY_TITLES.smg },
      { id: 'dmr', label: COPY_TITLES.dmr },
    ];
    const wepGap = 5;
    const wepW = Math.floor((innerW - wepGap * 3) / 4);

    for (let i = 0; i < weapons.length; i += 1) {
      const w = weapons[i]!;
      const wx = x + pad + i * (wepW + wepGap);
      const unlocked = hideout.unlockedWeapons.includes(w.id);
      const equipped = hideout.equippedWeapon === w.id;

      if (unlocked) {
        hitRects.push({
          id: `btn-equip-${w.id}`,
          x: wx,
          y: cursorY,
          w: wepW,
          h: wepH,
          command: { type: 'equip_weapon', weaponId: w.id },
        });
      }

      if (ctx) {
        ctx.fillStyle = equipped
          ? 'rgba(34, 96, 56, 0.94)'
          : unlocked
            ? 'rgba(46, 50, 58, 0.90)'
            : 'rgba(28, 30, 36, 0.65)';
        fillRoundRect(ctx, wx, cursorY, wepW, wepH, 4);
        ctx.strokeStyle = equipped
          ? COLOR_ACCENT_AMBER
          : unlocked
            ? COLOR_SLOT_BORDER
            : 'rgba(90, 86, 80, 0.5)';
        ctx.lineWidth = equipped ? 1.8 : 1.1;
        strokeRoundRect(ctx, wx, cursorY, wepW, wepH, 4);

        this.drawIcon(ctx, this.getUiIcon(w.id), wx + Math.floor((wepW - 20) * 0.5), cursorY + 3, 20);
        ctx.fillStyle = unlocked ? COLOR_TEXT_MAIN : COLOR_TEXT_SUB;
        ctx.font = `bold 10px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(w.label, wx + wepW * 0.5, cursorY + wepH - 3);
      }
    }
    cursorY += wepH + sectionGap;

    // 3. Three Weapon Mods Row (optic / ext_mag / silencer)
    const mods: readonly { id: WeaponModId; label: string; active: boolean }[] = [
      { id: 'optic', label: COPY_BUTTONS.optic, active: hideout.equippedMods.optic },
      { id: 'ext_mag', label: COPY_BUTTONS.extMag, active: hideout.equippedMods.extMag },
      { id: 'silencer', label: COPY_BUTTONS.silencer, active: hideout.equippedMods.silencer },
    ];
    const modGap = 6;
    const modW = Math.floor((innerW - modGap * 2) / 3);

    for (let i = 0; i < mods.length; i += 1) {
      const m = mods[i]!;
      const mx = x + pad + i * (modW + modGap);
      const unlocked = hideout.unlockedMods.includes(m.id);

      if (unlocked) {
        hitRects.push({
          id: `btn-mod-${m.id}`,
          x: mx,
          y: cursorY,
          w: modW,
          h: modH,
          command: { type: 'toggle_mod', modId: m.id },
        });
      }

      if (ctx) {
        ctx.fillStyle = m.active
          ? 'rgba(34, 88, 56, 0.94)'
          : unlocked
            ? COLOR_SLOT_BG
            : 'rgba(28, 30, 36, 0.65)';
        fillRoundRect(ctx, mx, cursorY, modW, modH, 4);
        ctx.strokeStyle = m.active
          ? COLOR_ACCENT_GREEN
          : unlocked
            ? COLOR_GOLD_BORDER
            : 'rgba(90, 86, 80, 0.5)';
        ctx.lineWidth = m.active ? 1.8 : 1.1;
        strokeRoundRect(ctx, mx, cursorY, modW, modH, 4);

        this.drawIcon(ctx, this.getUiIcon(m.id), mx + 6, cursorY + Math.floor((modH - 20) * 0.5), 20);
        ctx.fillStyle = unlocked ? COLOR_TEXT_MAIN : COLOR_TEXT_SUB;
        ctx.font = `bold 11px ${FONT_FAMILY}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(m.label, mx + 30, cursorY + 7);
        ctx.fillStyle = m.active ? COLOR_ACCENT_GREEN : COLOR_TEXT_SUB;
        ctx.font = `bold 9px ${FONT_FAMILY}`;
        ctx.fillText(
          m.active ? COPY_BUTTONS.equipped : unlocked ? COPY_BUTTONS.equip : COPY_BUTTONS.buy,
          mx + 30,
          cursorY + Math.min(24, modH - 13),
        );
      }
    }
    cursorY += modH + sectionGap;

    // 4. Four Hideout Upgrades in 2x2 Grid
    const upgrades: readonly {
      vm: UpgradeCardViewModel;
      matId: string;
      cashId: string;
      matCmd: WxHudCommand;
      cashCmd: WxHudCommand;
    }[] = [
      {
        vm: hideout.upgrade,
        matId: 'btn-upgrade-material',
        cashId: 'btn-upgrade-cash',
        matCmd: { type: 'buy_upgrade', useCashFallback: false },
        cashCmd: { type: 'buy_upgrade', useCashFallback: true },
      },
      {
        vm: hideout.shotgunUpgrade,
        matId: 'btn-shotgun-material',
        cashId: 'btn-shotgun-cash',
        matCmd: { type: 'buy_shotgun_upgrade', useCashFallback: false },
        cashCmd: { type: 'buy_shotgun_upgrade', useCashFallback: true },
      },
      {
        vm: hideout.safeboxUpgrade,
        matId: 'btn-safebox-material',
        cashId: 'btn-safebox-cash',
        matCmd: { type: 'buy_safebox_upgrade', useCashFallback: false },
        cashCmd: { type: 'buy_safebox_upgrade', useCashFallback: true },
      },
      {
        vm: hideout.stashUpgrade,
        matId: 'btn-stash-material',
        cashId: 'btn-stash-cash',
        matCmd: { type: 'buy_stash_upgrade', useCashFallback: false },
        cashCmd: { type: 'buy_stash_upgrade', useCashFallback: true },
      },
    ];

    const cardW = Math.floor((innerW - upgGap) * 0.5);
    const subBtnGap = 4;
    const subBtnW = Math.floor((cardW - 8 - subBtnGap) * 0.5);

    for (let i = 0; i < upgrades.length; i += 1) {
      const entry = upgrades[i]!;
      const u = entry.vm;
      const col = i % 2;
      const row = Math.floor(i / 2);
      const cx = x + pad + col * (cardW + upgGap);
      const cy = cursorY + row * (cardH + upgGap);
      const btnY = cy + cardH - subBtnH;
      const matX = cx + 4;
      const cashX = matX + subBtnW + subBtnGap;

      if (ctx) {
        ctx.fillStyle = COLOR_SLOT_BG;
        fillRoundRect(ctx, cx, cy, cardW, cardH, 4);
        ctx.fillStyle = COLOR_TEXT_MAIN;
        ctx.font = `bold 10px ${FONT_FAMILY}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(u.label, cx + 5, cy + 2);
        if (!u.upgraded) {
          ctx.fillStyle = u.canAffordCash ? COLOR_ACCENT_GREEN : COLOR_GOLD_BORDER;
          ctx.font = `bold 9px ${FONT_FAMILY}`;
          ctx.textAlign = 'right';
          ctx.fillText(u.cashRatioText, cx + cardW - 4, cy + 2);
        }
      }

      if (!u.upgraded && u.hasMaterial) {
        hitRects.push({
          id: entry.matId,
          x: matX,
          y: btnY,
          w: subBtnW,
          h: subBtnH,
          command: entry.matCmd,
        });
      }
      if (!u.upgraded && u.canAffordCash) {
        hitRects.push({
          id: entry.cashId,
          x: cashX,
          y: btnY,
          w: subBtnW,
          h: subBtnH,
          command: entry.cashCmd,
        });
      }

      if (ctx) {
        if (u.upgraded) {
          // P2-4: Upgraded card renders a single full-width completed status bar (zero duplicate buttons)
          const fullW = cardW - 8;
          ctx.fillStyle = 'rgba(34, 66, 46, 0.82)';
          fillRoundRect(ctx, matX, btnY, fullW, subBtnH, 4);
          ctx.strokeStyle = COLOR_ACCENT_GREEN;
          ctx.lineWidth = 1.2;
          strokeRoundRect(ctx, matX, btnY, fullW, subBtnH, 4);
          ctx.fillStyle = COLOR_ACCENT_GREEN;
          ctx.font = `bold 11px ${FONT_FAMILY}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(u.actionLabel, matX + fullW * 0.5, btnY + subBtnH * 0.5);
        } else {
          ctx.fillStyle = u.hasMaterial ? 'rgba(34, 96, 56, 0.94)' : 'rgba(56, 58, 66, 0.72)';
          fillRoundRect(ctx, matX, btnY, subBtnW, subBtnH, 4);
          ctx.fillStyle = u.hasMaterial ? COLOR_TEXT_MAIN : COLOR_TEXT_SUB;
          ctx.font = `bold 10px ${FONT_FAMILY}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(u.materialName, matX + subBtnW * 0.5, btnY + subBtnH * 0.5);

          ctx.fillStyle = u.canAffordCash ? 'rgba(130, 96, 30, 0.94)' : 'rgba(56, 58, 66, 0.72)';
          fillRoundRect(ctx, cashX, btnY, subBtnW, subBtnH, 4);
          ctx.fillStyle = u.canAffordCash ? COLOR_TEXT_MAIN : COLOR_TEXT_SUB;
          ctx.fillText(`$${u.cashFallbackCost}`, cashX + subBtnW * 0.5, btnY + subBtnH * 0.5);
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Pause & Settlement Modals
  // ---------------------------------------------------------------------------

  private drawPauseModal(
    ctx: CanvasRenderingContext2D | null,
    screen: HudViewModel['screen'],
    pauseLootWarning: string | null,
    hitRects: WxHudLayoutRect[],
  ): void {
    const isRaid = screen === 'raid';
    const showLootWarning = isRaid && pauseLootWarning !== null;
    const cardW = isRaid ? (showLootWarning ? 296 : 284) : 220;
    const cardH = showLootWarning ? 150 : 128;
    const x = Math.floor((this.width - cardW) * 0.5);
    const y = Math.floor((this.height - cardH) * 0.5);

    hitRects.push({
      id: 'panel-backdrop-pause',
      x,
      y,
      w: cardW,
      h: cardH,
      command: { type: 'noop' },
    });

    if (ctx) {
      ctx.fillStyle = 'rgba(12, 14, 18, 0.56)';
      ctx.fillRect(0, 0, this.width, this.height);

      ctx.fillStyle = COLOR_PANEL_BG;
      fillRoundRect(ctx, x, y, cardW, cardH, 12);
      ctx.strokeStyle = COLOR_PANEL_BORDER;
      ctx.lineWidth = 1.6;
      strokeRoundRect(ctx, x, y, cardW, cardH, 12);

      ctx.fillStyle = COLOR_TEXT_MAIN;
      ctx.font = `bold 16px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(COPY_TITLES.paused, x + cardW * 0.5, y + (showLootWarning ? 26 : 34));

      if (showLootWarning && pauseLootWarning !== null) {
        const warnW = cardW - 24;
        const warnH = 22;
        const warnX = x + 12;
        const warnY = y + 46;
        ctx.fillStyle = 'rgba(58, 38, 18, 0.78)';
        fillRoundRect(ctx, warnX, warnY, warnW, warnH, 4);
        ctx.strokeStyle = 'rgba(240, 182, 66, 0.52)';
        ctx.lineWidth = 1;
        strokeRoundRect(ctx, warnX, warnY, warnW, warnH, 4);
        ctx.fillStyle = '#F8D896';
        ctx.font = `bold 10.5px ${FONT_FAMILY}`;
        ctx.fillText(pauseLootWarning, x + cardW * 0.5, warnY + warnH * 0.5 + 0.5, warnW - 10);
      }
    }

    const btnH = 44;
    const by = y + cardH - btnH - (showLootWarning ? 16 : 18);

    // P1-1: Raid pause has 3 buttons (继续 / 回院 / 重开); Hideout pause has ONLY 继续
    if (isRaid) {
      const btnW = 80;
      const gap = 10;
      const bx1 = x + Math.floor((cardW - (btnW * 3 + gap * 2)) * 0.5);
      const bx2 = bx1 + btnW + gap;
      const bx3 = bx2 + btnW + gap;

      hitRects.push({
        id: 'btn-resume',
        x: bx1,
        y: by,
        w: btnW,
        h: btnH,
        command: { type: 'resume' },
      });
      hitRects.push({
        id: 'btn-hideout-pause',
        x: bx2,
        y: by,
        w: btnW,
        h: btnH,
        command: { type: 'enter_hideout' },
      });
      hitRects.push({
        id: 'btn-restart-pause',
        x: bx3,
        y: by,
        w: btnW,
        h: btnH,
        command: { type: 'restart_raid' },
      });

      if (ctx) {
        ctx.fillStyle = 'rgba(34, 96, 56, 0.94)';
        fillRoundRect(ctx, bx1, by, btnW, btnH, 8);
        ctx.fillStyle = COLOR_TEXT_MAIN;
        ctx.font = `bold 14px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(COPY_BUTTONS.continuePlay, bx1 + btnW * 0.5, by + btnH * 0.5);

        ctx.fillStyle = COLOR_SLOT_BG;
        fillRoundRect(ctx, bx2, by, btnW, btnH, 8);
        ctx.strokeStyle = COLOR_GOLD_BORDER;
        ctx.lineWidth = 1.4;
        strokeRoundRect(ctx, bx2, by, btnW, btnH, 8);
        ctx.fillStyle = COLOR_TEXT_MAIN;
        ctx.fillText(COPY_BUTTONS.toHideout, bx2 + btnW * 0.5, by + btnH * 0.5);

        ctx.fillStyle = COLOR_SLOT_BG;
        fillRoundRect(ctx, bx3, by, btnW, btnH, 8);
        ctx.strokeStyle = COLOR_SLOT_BORDER;
        ctx.lineWidth = 1.4;
        strokeRoundRect(ctx, bx3, by, btnW, btnH, 8);
        ctx.fillStyle = COLOR_TEXT_MAIN;
        ctx.fillText(COPY_BUTTONS.restart, bx3 + btnW * 0.5, by + btnH * 0.5);
      }
    } else {
      const btnW = 128;
      const bx1 = x + Math.floor((cardW - btnW) * 0.5);
      hitRects.push({
        id: 'btn-resume',
        x: bx1,
        y: by,
        w: btnW,
        h: btnH,
        command: { type: 'resume' },
      });

      if (ctx) {
        ctx.fillStyle = 'rgba(34, 96, 56, 0.94)';
        fillRoundRect(ctx, bx1, by, btnW, btnH, 8);
        ctx.fillStyle = COLOR_TEXT_MAIN;
        ctx.font = `bold 14px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(COPY_BUTTONS.continuePlay, bx1 + btnW * 0.5, by + btnH * 0.5);
      }
    }
  }

  private drawSettlementModal(
    ctx: CanvasRenderingContext2D | null,
    settlement: SettlementViewModel,
    hitRects: WxHudLayoutRect[],
  ): void {
    const minTopY = Math.max(Math.ceil(this.height * 0.16), 60);
    const maxCardH = Math.max(180, this.height - minTopY - 8);
    const cardW = 324;
    const cardH = Math.min(264, maxCardH);
    const x = Math.floor((this.width - cardW) * 0.5);
    const y = Math.max(
      minTopY,
      Math.min(this.height - cardH - 8, Math.floor((this.height - cardH) * 0.5)),
    );

    // P0-4: Settlement card backdrop interception
    hitRects.push({
      id: 'panel-backdrop-settlement',
      x,
      y,
      w: cardW,
      h: cardH,
      command: { type: 'noop' },
    });

    if (ctx) {
      ctx.fillStyle = 'rgba(12, 14, 18, 0.64)';
      ctx.fillRect(0, 0, this.width, this.height);

      ctx.fillStyle = COLOR_PANEL_BG;
      fillRoundRect(ctx, x, y, cardW, cardH, 10);
      ctx.strokeStyle = settlement.extracted ? COLOR_ACCENT_GREEN : COLOR_ACCENT_RED;
      ctx.lineWidth = 1.8;
      strokeRoundRect(ctx, x, y, cardW, cardH, 10);

      ctx.fillStyle = settlement.extracted ? COLOR_ACCENT_GREEN : COLOR_ACCENT_RED;
      ctx.font = `bold 17px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(settlement.title, x + cardW * 0.5, y + 22);

      if (settlement.readOnlyNotice !== null) {
        const badgeW = 68;
        const badgeH = 20;
        const badgeX = x + cardW - badgeW - 10;
        const badgeY = y + 12;
        ctx.fillStyle = 'rgba(130, 48, 38, 0.88)';
        fillRoundRect(ctx, badgeX, badgeY, badgeW, badgeH, 5);
        ctx.strokeStyle = 'rgba(240, 138, 75, 0.65)';
        ctx.lineWidth = 1;
        strokeRoundRect(ctx, badgeX, badgeY, badgeW, badgeH, 5);
        ctx.fillStyle = '#F6B384';
        ctx.font = `bold 10.5px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.fillText(settlement.readOnlyNotice, badgeX + badgeW * 0.5, badgeY + badgeH * 0.5);
      }

      // P1-9: Zero-value hiding WITHOUT short-circuiting floorCashText or overflowCashText
      const primaryValue =
        settlement.totalValueText ?? settlement.floorCashText ?? settlement.overflowCashText;
      const extraCashParts: string[] = [];
      if (settlement.totalValueText !== null && settlement.floorCashText !== null) {
        extraCashParts.push(`+${settlement.floorCashText}`);
      }
      if (
        settlement.overflowCashText !== null &&
        (settlement.totalValueText !== null || settlement.floorCashText !== null)
      ) {
        extraCashParts.push(`+${settlement.overflowCashText}`);
      }

      let rowY = y + 54;
      if (primaryValue !== null) {
        ctx.fillStyle = COLOR_GOLD_BORDER;
        ctx.font = `bold 15px ${FONT_FAMILY}`;
        ctx.fillText(primaryValue, x + cardW * 0.5, y + 42);
      }
      if (extraCashParts.length > 0) {
        ctx.fillStyle = COLOR_ACCENT_GREEN;
        ctx.font = `bold 11px ${FONT_FAMILY}`;
        ctx.fillText(extraCashParts.join(' · '), x + cardW * 0.5, y + 58);
        rowY = y + 68;
      }

      // Highlight Gold Item frame + ALL Defeated Bosses badge row (P2-6)
      if (settlement.highlightGoldItem !== null) {
        const gw = 152;
        const gh = 34;
        const gx =
          settlement.bossesDefeatedNames.length > 0
            ? x + 12
            : x + Math.floor((cardW - gw) * 0.5);
        ctx.fillStyle = 'rgba(72, 54, 18, 0.90)';
        fillRoundRect(ctx, gx, rowY, gw, gh, 5);
        ctx.strokeStyle = COLOR_GOLD_BORDER;
        ctx.lineWidth = 1.6;
        strokeRoundRect(ctx, gx, rowY, gw, gh, 5);
        this.drawIcon(ctx, this.getItemIcon(settlement.highlightGoldItem.itemId), gx + 6, rowY + 5, 24);
        ctx.fillStyle = COLOR_TEXT_MAIN;
        ctx.font = `bold 11px ${FONT_FAMILY}`;
        ctx.textAlign = 'left';
        ctx.fillText(settlement.highlightGoldItem.name, gx + 34, rowY + 12);
        ctx.fillStyle = COLOR_GOLD_BORDER;
        ctx.font = `bold 11px ${FONT_FAMILY}`;
        ctx.fillText(settlement.highlightGoldItem.valueText, gx + 34, rowY + 25);
      }

      if (settlement.bossesDefeatedNames.length > 0) {
        const hasGold = settlement.highlightGoldItem !== null;
        const bw = hasGold
          ? 136
          : Math.min(cardW - 24, Math.max(136, settlement.bossesDefeatedNames.length * 76));
        const bh = 34;
        const bx = hasGold
          ? x + cardW - bw - 12
          : x + Math.floor((cardW - bw) * 0.5);
        ctx.fillStyle = 'rgba(98, 26, 26, 0.90)';
        fillRoundRect(ctx, bx, rowY, bw, bh, 5);
        ctx.strokeStyle = COLOR_GOLD_BORDER;
        ctx.lineWidth = 1.4;
        strokeRoundRect(ctx, bx, rowY, bw, bh, 5);
        ctx.fillStyle = '#FFD34E';
        ctx.font =
          settlement.bossesDefeatedNames.length > 1
            ? `bold 9.5px ${FONT_FAMILY}`
            : `bold 11px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.fillText(
          settlement.bossesDefeatedNames.join('·'),
          bx + bw * 0.5,
          rowY + bh * 0.5,
        );
      }

      if (settlement.highlightGoldItem !== null || settlement.bossesDefeatedNames.length > 0) {
        rowY += 40;
      }

      // Extracted items preview row (up to 5 tiles; 5th shows +N overflow count if > 5)
      const previewCount = Math.min(5, settlement.items.length);
      if (previewCount > 0) {
        const tileSize = 36;
        const tileGap = 6;
        const rowW = previewCount * tileSize + (previewCount - 1) * tileGap;
        const startX = x + Math.floor((cardW - rowW) * 0.5);
        const overflowItems = settlement.items.length > 5 ? settlement.items.length - 4 : 0;
        const iconSlots = overflowItems > 0 ? 4 : previewCount;

        for (let i = 0; i < iconSlots; i += 1) {
          const it = settlement.items[i]!;
          const tx = startX + i * (tileSize + tileGap);
          ctx.fillStyle = COLOR_SLOT_BG;
          fillRoundRect(ctx, tx, rowY, tileSize, tileSize, 5);
          ctx.strokeStyle = it.isGold ? COLOR_GOLD_BORDER : COLOR_SLOT_BORDER;
          ctx.lineWidth = 1.2;
          strokeRoundRect(ctx, tx, rowY, tileSize, tileSize, 5);
          this.drawIcon(ctx, this.getItemIcon(it.itemId), tx + 6, rowY + 6, 24);
        }
        if (overflowItems > 0) {
          const tx = startX + 4 * (tileSize + tileGap);
          ctx.fillStyle = COLOR_SLOT_BG;
          fillRoundRect(ctx, tx, rowY, tileSize, tileSize, 5);
          ctx.strokeStyle = COLOR_ACCENT_AMBER;
          ctx.lineWidth = 1.2;
          strokeRoundRect(ctx, tx, rowY, tileSize, tileSize, 5);
          ctx.fillStyle = COLOR_ACCENT_AMBER;
          ctx.font = `bold 12px ${FONT_FAMILY}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`+${overflowItems}`, tx + tileSize * 0.5, rowY + tileSize * 0.5);
        }
        rowY += 42;
      }

      // Safebox preserved items list (guaranteed return on both extract and defeat)
      if (settlement.safeboxItems.length > 0) {
        const sbW = cardW - 24;
        const sbH = 36;
        const sbX = x + 12;
        const maxSbY = y + cardH - 58 - sbH;
        const sbY = Math.min(rowY, maxSbY);
        ctx.fillStyle = 'rgba(54, 42, 18, 0.88)';
        fillRoundRect(ctx, sbX, sbY, sbW, sbH, 5);
        ctx.strokeStyle = COLOR_GOLD_BORDER;
        ctx.lineWidth = 1.4;
        strokeRoundRect(ctx, sbX, sbY, sbW, sbH, 5);

        ctx.fillStyle = COLOR_GOLD_BORDER;
        ctx.font = `bold 11px ${FONT_FAMILY}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(COPY_TITLES.safebox, sbX + 8, sbY + sbH * 0.5);

        const sbShow = Math.min(3, settlement.safeboxItems.length);
        for (let i = 0; i < sbShow; i += 1) {
          const it = settlement.safeboxItems[i]!;
          const ix = sbX + 58 + i * 76;
          this.drawIcon(ctx, this.getItemIcon(it.itemId), ix, sbY + 6, 24);
          ctx.fillStyle = COLOR_TEXT_MAIN;
          ctx.font = `bold 10px ${FONT_FAMILY}`;
          ctx.fillText(it.name, ix + 26, sbY + sbH * 0.5);
        }
      }
    }

    const btnW = 124;
    const btnH = 44;
    const gap = 16;
    const bx1 = x + Math.floor((cardW - (btnW * 2 + gap)) * 0.5);
    const bx2 = bx1 + btnW + gap;
    const by = y + cardH - btnH - 12;

    hitRects.push({
      id: 'btn-settle-hideout',
      x: bx1,
      y: by,
      w: btnW,
      h: btnH,
      command: { type: 'enter_hideout' },
    });
    hitRects.push({
      id: 'btn-settle-retry',
      x: bx2,
      y: by,
      w: btnW,
      h: btnH,
      command: { type: 'deploy_raid' },
    });

    if (ctx) {
      ctx.fillStyle = 'rgba(34, 96, 56, 0.94)';
      fillRoundRect(ctx, bx1, by, btnW, btnH, 8);
      ctx.fillStyle = COLOR_TEXT_MAIN;
      ctx.font = `bold 14px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(settlement.primaryActionLabel, bx1 + btnW * 0.5, by + btnH * 0.5);

      ctx.fillStyle = COLOR_SLOT_BG;
      fillRoundRect(ctx, bx2, by, btnW, btnH, 8);
      ctx.strokeStyle = COLOR_SLOT_BORDER;
      ctx.lineWidth = 1.4;
      strokeRoundRect(ctx, bx2, by, btnW, btnH, 8);
      ctx.fillStyle = COLOR_TEXT_MAIN;
      ctx.fillText(settlement.secondaryActionLabel, bx2 + btnW * 0.5, by + btnH * 0.5);
    }
  }

  // ---------------------------------------------------------------------------
  // Shared Cell & Close Button Primitives
  // ---------------------------------------------------------------------------

  private drawCloseButton(
    ctx: CanvasRenderingContext2D | null,
    id: string,
    x: number,
    y: number,
    size: number,
    hitRects: WxHudLayoutRect[],
  ): void {
    const hit = this.expandHitRect(x, y, size, size, 44);
    hitRects.push({
      id,
      x: hit.x,
      y: hit.y,
      w: hit.w,
      h: hit.h,
      command: { type: 'close_overlay' },
    });
    if (!ctx) return;
    ctx.fillStyle = 'rgba(52, 56, 66, 0.86)';
    fillRoundRect(ctx, x, y, size, size, 4);
    ctx.strokeStyle = COLOR_SLOT_BORDER;
    ctx.lineWidth = 1.2;
    strokeRoundRect(ctx, x, y, size, size, 4);

    const cx = x + size * 0.5;
    const cy = y + size * 0.5;
    ctx.strokeStyle = COLOR_TEXT_MAIN;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 5, cy - 5);
    ctx.lineTo(cx + 5, cy + 5);
    ctx.moveTo(cx + 5, cy - 5);
    ctx.lineTo(cx - 5, cy + 5);
    ctx.stroke();
  }

  private drawItemCell(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    item: {
      readonly itemId: ItemKind;
      readonly name: string;
      readonly badgeText: string | null;
      readonly isGold: boolean;
      readonly wanted: boolean;
      readonly highlightConfirm?: boolean;
    } | null,
    goldFrameEmpty = false,
  ): void {
    ctx.fillStyle = item && item.highlightConfirm ? 'rgba(130, 56, 34, 0.92)' : COLOR_SLOT_BG;
    fillRoundRect(ctx, x, y, size, size, 5);
    ctx.strokeStyle =
      item && item.highlightConfirm
        ? COLOR_ACCENT_RED
        : (item && item.isGold) || goldFrameEmpty
          ? COLOR_GOLD_BORDER
          : COLOR_SLOT_BORDER;
    ctx.lineWidth = (item && item.isGold) || goldFrameEmpty ? 1.7 : 1.2;
    strokeRoundRect(ctx, x, y, size, size, 5);

    if (!item) return;

    this.drawIcon(ctx, this.getItemIcon(item.itemId), x + Math.floor((size - 24) * 0.5), y + 3, 24);

    if (item.wanted) {
      ctx.fillStyle = COLOR_ACCENT_AMBER;
      ctx.fillRect(x + 3, y + 3, 6, 6);
    }

    ctx.fillStyle = item.highlightConfirm ? COLOR_ACCENT_AMBER : COLOR_TEXT_MAIN;
    ctx.font = `10px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(item.name, x + size * 0.5, y + size - 2);

    if (item.badgeText !== null) {
      ctx.fillStyle = COLOR_GOLD_BORDER;
      ctx.font = `bold 9px ${FONT_FAMILY}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText(item.badgeText, x + size - 3, y + 3);
    }
  }
}
