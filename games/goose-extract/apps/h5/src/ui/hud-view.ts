import type { ArmorTier, HideoutStationKind, ItemKind, WeaponId } from '@goose-extract/core';
import {
  COPY_BUTTONS,
  COPY_COMPLIANCE,
  COPY_TITLES,
  type HideoutOverlayKind,
  type HudViewModel,
} from '@goose-extract/session';
import { getWebItemIconDataUrl, getWebUiIconDataUrl } from '../platform/web-host.ts';

const RELOAD_ARC_LEN = 2 * Math.PI * 14;
const EXTRACT_ARC_LEN = 2 * Math.PI * 19;
const CRIT_FLASH_DURATION_MS = 160;
const HIT_ARC_DURATION_MS = 380;
const COVER_FADE_MS = 210;
const DMG_POOL_SIZE = 16;
const DMG_FLOAT_DURATION_SEC = 0.65;
const INTERACT_DEDUP_MS = 260;
const INTERACT_CLICK_FALLBACK_MS = 500;

export type DamageFloatKind = 'normal' | 'crit' | 'blast';

interface DamageFloatItem {
  readonly el: HTMLSpanElement;
  active: boolean;
  wx: number;
  wy: number;
  wz: number;
  jitterX: number;
  age: number;
  kind: DamageFloatKind;
}

export interface HudProjectionPoint {
  readonly x: number;
  readonly y: number;
  readonly visible: boolean;
}

export interface HudWorldContext {
  readonly playerX: number;
  readonly playerZ: number;
  readonly playerAlive: boolean;
  readonly spreadDeg: number;
  readonly touchMode: boolean;
  readonly overlayOpen: boolean;
  readonly pointerInside: boolean;
  readonly activeHideoutOverlay?: HideoutOverlayKind;
  readonly ammo?: number;
  readonly maxAmmo?: number;
  readonly reloading?: boolean;
  readonly hasLootOrCash?: boolean;
  readonly extractTargetX?: number | null;
  readonly extractTargetZ?: number | null;
  readonly inExtractZone?: boolean;
}

export interface HudViewElements {
  readonly root: HTMLElement;
  readonly hpBar: HTMLElement;
  readonly hpLag: HTMLElement;
  readonly hpFill: HTMLElement;
  readonly playerArmorFill: HTMLElement;
  readonly worldCritX: HTMLElement;
  readonly dmgFloatLayer: HTMLElement;
  readonly extractArrow: HTMLElement;
  readonly extractArrowTip: HTMLElement;
  readonly extractArrowDist: HTMLElement;
  readonly hitArc: HTMLElement;
  readonly bossBar: HTMLElement;
  readonly bossName: HTMLElement;
  readonly bossHpLag: HTMLElement;
  readonly bossHpFill: HTMLElement;
  readonly titleCover: HTMLElement;
  readonly titleText: HTMLElement;
  readonly btnEnterGame: HTMLButtonElement;
  readonly titleAgeBadge: HTMLElement;
  readonly titleHealthLine1: HTMLElement;
  readonly titleHealthLine2: HTMLElement;
  readonly rotateHintText: HTMLElement;
  readonly interactPromptBtn: HTMLButtonElement;
  readonly interactLabel: HTMLElement;
  readonly touchInteractBtn: HTMLButtonElement;
  readonly stickAimCancel: HTMLElement;
  readonly btnTouchRoll: HTMLButtonElement;
  readonly btnTouchReload: HTMLButtonElement;
  readonly crosshair: HTMLElement;
  readonly chCrit: HTMLElement;
  readonly chReloadSvg: SVGSVGElement;
  readonly chReloadArc: SVGCircleElement;
  readonly chAmmo: HTMLElement;
  readonly btnMinimap: HTMLButtonElement;
  readonly btnMute: HTMLButtonElement;
  readonly iconSoundOn: SVGSVGElement;
  readonly iconSoundOff: SVGSVGElement;
  readonly btnPause: HTMLButtonElement;
  readonly extractRing: HTMLElement;
  readonly extractArc: SVGCircleElement;
  readonly extractSec: HTMLElement;
  readonly hotbar: HTMLElement;
  readonly raidSlots: HTMLElement;
  readonly hideoutSlots: HTMLElement;
  readonly slotWeapon: HTMLButtonElement;
  readonly hudWeaponIcon: HTMLImageElement;
  readonly hudAmmo: HTMLElement;
  readonly slotHeal: HTMLButtonElement;
  readonly hudHealIcon: HTMLImageElement;
  readonly hudHealCount: HTMLElement;
  readonly slotGrenade: HTMLButtonElement;
  readonly hudGrenadeIcon: HTMLImageElement;
  readonly hudGrenadeCount: HTMLElement;
  readonly slotBag: HTMLButtonElement;
  readonly hudBagIcon: HTMLImageElement;
  readonly hudSafeboxBadge: HTMLElement;
  readonly hudBagCount: HTMLElement;
  readonly btnHideoutStash: HTMLButtonElement;
  readonly btnHideoutWorkbench: HTMLButtonElement;
  readonly btnHideoutMerchant: HTMLButtonElement;
  readonly btnHideoutMirror: HTMLButtonElement;
  readonly btnHideoutDeploy: HTMLButtonElement;
  readonly hudCash: HTMLElement;
  readonly hudCashIcon: HTMLImageElement;
  readonly hudCashVal: HTMLElement;
  readonly hudReadOnly: HTMLElement;
}

export interface HudViewCallbacks {
  readonly worldToScreen: (wx: number, wy: number, wz: number) => HudProjectionPoint;
  readonly onDismissTitleCover: () => void;
  readonly onToggleMinimap: () => void;
  readonly onToggleMute: () => void;
  readonly onTogglePause: () => void;
  readonly onWeaponSlotClick: () => void;
  readonly onHealSlotClick: () => void;
  readonly onGrenadeSlotClick: () => void;
  readonly onBagSlotClick: () => void;
  readonly onInteractClick: () => void;
  readonly onOpenHideoutStation: (kind: HideoutStationKind) => void;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function setElHidden(el: Element, hidden: boolean): void {
  if (hidden) {
    el.setAttribute('hidden', '');
  } else {
    el.removeAttribute('hidden');
  }
}

function getEl<T extends HTMLElement | SVGElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required element #${id}`);
  }
  return el as T;
}

export function queryHudElements(): HudViewElements {
  return {
    root: getEl<HTMLElement>('game-root'),
    hpBar: getEl<HTMLElement>('player-hp-bar'),
    hpLag: getEl<HTMLElement>('player-hp-lag'),
    hpFill: getEl<HTMLElement>('player-hp-fill'),
    playerArmorFill: getEl<HTMLElement>('player-armor-fill'),
    worldCritX: getEl<HTMLElement>('world-crit-x'),
    dmgFloatLayer: getEl<HTMLElement>('dmg-float-layer'),
    extractArrow: getEl<HTMLElement>('extract-arrow'),
    extractArrowTip: getEl<HTMLElement>('extract-arrow-tip'),
    extractArrowDist: getEl<HTMLElement>('extract-arrow-dist'),
    hitArc: getEl<HTMLElement>('hit-arc'),
    bossBar: getEl<HTMLElement>('boss-bar'),
    bossName: getEl<HTMLElement>('boss-name'),
    bossHpLag: getEl<HTMLElement>('boss-hp-lag'),
    bossHpFill: getEl<HTMLElement>('boss-hp-fill'),
    titleCover: getEl<HTMLElement>('title-cover'),
    titleText: getEl<HTMLElement>('title-text'),
    btnEnterGame: getEl<HTMLButtonElement>('btn-enter-game'),
    titleAgeBadge: getEl<HTMLElement>('title-age-badge'),
    titleHealthLine1: getEl<HTMLElement>('title-health-line1'),
    titleHealthLine2: getEl<HTMLElement>('title-health-line2'),
    rotateHintText: getEl<HTMLElement>('rotate-hint-text'),
    interactPromptBtn: getEl<HTMLButtonElement>('interact-prompt'),
    interactLabel: getEl<HTMLElement>('interact-label'),
    touchInteractBtn: getEl<HTMLButtonElement>('touch-interact-btn'),
    stickAimCancel: getEl<HTMLElement>('stick-aim-cancel'),
    btnTouchRoll: getEl<HTMLButtonElement>('btn-roll'),
    btnTouchReload: getEl<HTMLButtonElement>('btn-reload'),
    crosshair: getEl<HTMLElement>('crosshair'),
    chCrit: getEl<HTMLElement>('ch-crit'),
    chReloadSvg: getEl<SVGSVGElement>('ch-reload-svg'),
    chReloadArc: getEl<SVGCircleElement>('ch-reload-arc'),
    chAmmo: getEl<HTMLElement>('ch-ammo'),
    btnMinimap: getEl<HTMLButtonElement>('btn-minimap'),
    btnMute: getEl<HTMLButtonElement>('btn-mute'),
    iconSoundOn: getEl<SVGSVGElement>('icon-sound-on'),
    iconSoundOff: getEl<SVGSVGElement>('icon-sound-off'),
    btnPause: getEl<HTMLButtonElement>('btn-pause'),
    extractRing: getEl<HTMLElement>('extract-ring'),
    extractArc: getEl<SVGCircleElement>('extract-arc'),
    extractSec: getEl<HTMLElement>('extract-sec'),
    hotbar: getEl<HTMLElement>('hotbar'),
    raidSlots: getEl<HTMLElement>('raid-slots'),
    hideoutSlots: getEl<HTMLElement>('hideout-slots'),
    slotWeapon: getEl<HTMLButtonElement>('slot-weapon'),
    hudWeaponIcon: getEl<HTMLImageElement>('hud-weapon-icon'),
    hudAmmo: getEl<HTMLElement>('hud-ammo'),
    slotHeal: getEl<HTMLButtonElement>('slot-heal'),
    hudHealIcon: getEl<HTMLImageElement>('hud-heal-icon'),
    hudHealCount: getEl<HTMLElement>('hud-heal-count'),
    slotGrenade: getEl<HTMLButtonElement>('slot-grenade'),
    hudGrenadeIcon: getEl<HTMLImageElement>('hud-grenade-icon'),
    hudGrenadeCount: getEl<HTMLElement>('hud-grenade-count'),
    slotBag: getEl<HTMLButtonElement>('slot-bag'),
    hudBagIcon: getEl<HTMLImageElement>('hud-bag-icon'),
    hudSafeboxBadge: getEl<HTMLElement>('hud-safebox-badge'),
    hudBagCount: getEl<HTMLElement>('hud-bag-count'),
    btnHideoutStash: getEl<HTMLButtonElement>('btn-hideout-stash'),
    btnHideoutWorkbench: getEl<HTMLButtonElement>('btn-hideout-workbench'),
    btnHideoutMerchant: getEl<HTMLButtonElement>('btn-hideout-merchant'),
    btnHideoutMirror: getEl<HTMLButtonElement>('btn-hideout-mirror'),
    btnHideoutDeploy: getEl<HTMLButtonElement>('btn-hideout-deploy'),
    hudCash: getEl<HTMLElement>('hud-cash'),
    hudCashIcon: getEl<HTMLImageElement>('hud-cash-icon'),
    hudCashVal: getEl<HTMLElement>('hud-cash-val'),
    hudReadOnly: getEl<HTMLElement>('hud-readonly'),
  };
}

function getArmorTierClass(tier: ArmorTier): string {
  if (tier === 1) return 'armor-t1';
  if (tier === 2) return 'armor-t2';
  if (tier === 3) return 'armor-t3';
  return '';
}

export class HudView {
  private readonly el: HudViewElements;
  private readonly cb: HudViewCallbacks;

  private lastHpRatio = -1;
  private lastArmorKey = '';
  private lastAmmoText = '';
  private lastLowAmmo = false;
  private lastBagText = '';
  private lastSafeboxText = '';
  private lastGrenades = -1;
  private lastCashText: string | null | undefined = undefined;
  private lastHealKey = '';
  private lastWeaponId: WeaponId | null = null;
  private lastCoverVisible: boolean | null = null;
  private lastBossId: string | null = null;
  private lastBossRatio = -1;
  private lastExtractDistText = '';
  private coverHideTimer: number | null = null;

  // World-projected crit red-gold X state (visible on both PC & mobile touch)
  private critTimerMs = 0;
  private critWorldX = 0;
  private critWorldY = 0.9;
  private critWorldZ = 0;

  // Lightweight 16-node pooled world-projected floating damage numbers
  private readonly dmgPool: DamageFloatItem[] = [];
  private dmgCursor = 0;
  private dmgJitterSeq = 0;

  // Directional red damage warning arc (380ms, zero text, PC & touch)
  private hitArcTimerMs = 0;
  private hitFromX = 0;
  private hitFromZ = 0;
  private lastInteractFireMs = -10000;

  constructor(el: HudViewElements, cb: HudViewCallbacks) {
    this.el = el;
    this.cb = cb;

    // Unified 24x24 pixel-art HUD icons (V6: same palette as 3D world)
    this.el.hudWeaponIcon.src = getWebUiIconDataUrl('short_rifle');
    this.el.hudBagIcon.src = getWebUiIconDataUrl('bag_icon');
    this.el.hudHealIcon.src = getWebItemIconDataUrl('bandage');
    this.el.hudGrenadeIcon.src = getWebItemIconDataUrl('grenade');
    this.el.hudCashIcon.src = getWebItemIconDataUrl('cash');

    // Populate copy from single cross-platform copy-table (keep tactile SVGs intact on touch buttons)
    this.el.titleText.textContent = COPY_TITLES.gameTitle;
    this.el.btnEnterGame.textContent = COPY_BUTTONS.enter;
    this.el.titleAgeBadge.textContent = COPY_COMPLIANCE.ageBadge;
    this.el.titleHealthLine1.textContent = COPY_COMPLIANCE.healthNoticeLine1;
    this.el.titleHealthLine2.textContent = COPY_COMPLIANCE.healthNoticeLine2;
    this.el.rotateHintText.textContent = COPY_TITLES.rotateHint;
    this.el.stickAimCancel.textContent = COPY_BUTTONS.cancel;
    this.el.btnTouchRoll.setAttribute('aria-label', COPY_BUTTONS.roll);
    this.el.btnTouchReload.setAttribute('aria-label', COPY_BUTTONS.reload);
    this.el.btnHideoutStash.textContent = COPY_BUTTONS.stash;
    this.el.btnHideoutWorkbench.textContent = COPY_BUTTONS.workbench;
    this.el.btnHideoutMerchant.textContent = COPY_BUTTONS.merchant;
    this.el.btnHideoutMirror.textContent = COPY_BUTTONS.mirror;
    this.el.btnHideoutDeploy.textContent = COPY_BUTTONS.deploy;

    // Pre-allocate 16 pooled floating damage nodes (zero runtime DOM allocation)
    const frag = document.createDocumentFragment();
    for (let i = 0; i < DMG_POOL_SIZE; i += 1) {
      const node = document.createElement('span');
      node.className = 'dmg-float';
      node.hidden = true;
      frag.appendChild(node);
      this.dmgPool.push({
        el: node,
        active: false,
        wx: 0,
        wy: 1.35,
        wz: 0,
        jitterX: 0,
        age: 0,
        kind: 'normal',
      });
    }
    this.el.dmgFloatLayer.replaceChildren(frag);

    this.bindEvents();
  }

  public setMuted(muted: boolean): void {
    setElHidden(this.el.iconSoundOn, muted);
    setElHidden(this.el.iconSoundOff, !muted);
  }

  public setMinimapOpen(open: boolean): void {
    this.el.btnMinimap.classList.toggle('icon-btn-active', open);
  }

  public setPointerPosition(x: number, y: number): void {
    this.el.crosshair.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  }

  public triggerCritMarker(wx: number, wy: number, wz: number): void {
    this.critWorldX = wx;
    this.critWorldY = wy;
    this.critWorldZ = wz;
    this.critTimerMs = CRIT_FLASH_DURATION_MS;
  }

  public triggerHitArc(fromX: number, fromZ: number): void {
    this.hitFromX = fromX;
    this.hitFromZ = fromZ;
    this.hitArcTimerMs = HIT_ARC_DURATION_MS;
  }

  public spawnDamageFloat(
    wx: number,
    wy: number,
    wz: number,
    text: string,
    kind: DamageFloatKind,
  ): void {
    const slot = this.dmgPool[this.dmgCursor]!;
    this.dmgCursor = (this.dmgCursor + 1) % DMG_POOL_SIZE;
    this.dmgJitterSeq = (this.dmgJitterSeq + 1) % 7;

    slot.active = true;
    slot.wx = wx;
    slot.wy = wy;
    slot.wz = wz;
    slot.jitterX = (this.dmgJitterSeq - 3) * 5;
    slot.age = 0;
    slot.kind = kind;

    slot.el.textContent = text;
    slot.el.className =
      kind === 'crit'
        ? 'dmg-float dmg-float-crit'
        : kind === 'blast'
          ? 'dmg-float dmg-float-blast'
          : 'dmg-float';
    slot.el.hidden = false;
  }

  public resetTransient(): void {
    this.critTimerMs = 0;
    this.hitArcTimerMs = 0;
    this.el.worldCritX.hidden = true;
    this.el.extractArrow.hidden = true;
    this.el.hitArc.hidden = true;
    this.el.chCrit.hidden = true;
    this.el.bossBar.hidden = true;
    this.lastBossId = null;
    this.lastBossRatio = -1;
    this.lastHpRatio = -1;
    this.lastArmorKey = '';
    this.lastExtractDistText = '';
    this.el.hpFill.style.transform = 'scaleX(1)';
    this.el.hpLag.style.transform = 'scaleX(1)';

    for (let i = 0; i < this.dmgPool.length; i += 1) {
      const slot = this.dmgPool[i]!;
      slot.active = false;
      slot.el.hidden = true;
    }
  }

  public getCashTargetPoint(): { x: number; y: number } {
    const rect = this.el.hudCash.hidden
      ? this.el.slotBag.getBoundingClientRect()
      : this.el.hudCash.getBoundingClientRect();
    return {
      x: rect.left + rect.width * 0.5,
      y: rect.top + rect.height * 0.5,
    };
  }

  public sync(vm: HudViewModel, ctx: HudWorldContext, dt: number): void {
    // 0. Live-3D cold-start title cover (lower-center badge + 1 button, top 15% zero text)
    if (vm.titleCoverVisible !== this.lastCoverVisible) {
      const prevVisible = this.lastCoverVisible;
      this.lastCoverVisible = vm.titleCoverVisible;
      if (this.coverHideTimer !== null) {
        window.clearTimeout(this.coverHideTimer);
        this.coverHideTimer = null;
      }
      if (vm.titleCoverVisible) {
        this.el.titleCover.classList.remove('is-leaving');
        this.el.titleCover.hidden = false;
      } else if (prevVisible === true) {
        this.el.titleCover.classList.add('is-leaving');
        this.coverHideTimer = window.setTimeout(() => {
          this.el.titleCover.hidden = true;
          this.el.titleCover.classList.remove('is-leaving');
          this.coverHideTimer = null;
        }, COVER_FADE_MS);
      } else {
        this.el.titleCover.hidden = true;
        this.el.titleCover.classList.remove('is-leaving');
      }
    }

    // 0b. Top-right pure-icon minimap button (raid only, strictly zero text)
    const showMinimapBtn = vm.screen === 'raid' && !vm.titleCoverVisible;
    if (this.el.btnMinimap.hidden === showMinimapBtn) {
      this.el.btnMinimap.hidden = !showMinimapBtn;
    }

    // 1. Read-only save notice (bottom bar only, top 15% strictly 0 text)
    if (vm.readOnlyNotice !== null) {
      this.el.hudReadOnly.hidden = false;
      if (this.el.hudReadOnly.textContent !== vm.readOnlyNotice) {
        this.el.hudReadOnly.textContent = vm.readOnlyNotice;
      }
    } else {
      this.el.hudReadOnly.hidden = true;
    }

    // 2. Bottom hotbar mode switch (hidden on cover & settlement)
    if (vm.screen === 'settlement' || vm.titleCoverVisible) {
      this.el.hotbar.hidden = true;
    } else {
      this.el.hotbar.hidden = false;
      this.el.raidSlots.hidden = vm.screen !== 'raid';
      this.el.hideoutSlots.hidden = vm.screen !== 'hideout';
    }

    // 2b. Hideout bottom bar active highlight (only active when corresponding overlay is open)
    const activeStation = vm.screen === 'hideout' ? (ctx.activeHideoutOverlay ?? null) : null;
    this.el.btnHideoutStash.classList.toggle('hideout-quick-active', activeStation === 'stash');
    this.el.btnHideoutWorkbench.classList.toggle(
      'hideout-quick-active',
      activeStation === 'workbench',
    );
    this.el.btnHideoutMerchant.classList.toggle(
      'hideout-quick-active',
      activeStation === 'merchant',
    );
    this.el.btnHideoutMirror.classList.toggle('hideout-quick-active', activeStation === 'mirror');
    this.el.btnHideoutDeploy.classList.toggle('hideout-quick-active', activeStation === 'deploy');

    // 3. Dynamic weapon icon & raid hotbar values
    if (vm.weaponId !== this.lastWeaponId) {
      this.lastWeaponId = vm.weaponId;
      this.el.hudWeaponIcon.src = getWebUiIconDataUrl(vm.weaponId);
    }

    if (vm.ammoText !== this.lastAmmoText || vm.isLowAmmo !== this.lastLowAmmo) {
      this.lastAmmoText = vm.ammoText;
      this.lastLowAmmo = vm.isLowAmmo;
      const ammoShort = vm.ammoText.split('/')[0] ?? '';
      this.el.hudAmmo.textContent = vm.ammoText;
      this.el.hudAmmo.classList.toggle('low', vm.isLowAmmo);
      this.el.chAmmo.textContent = ammoShort;
      this.el.chAmmo.classList.toggle('low', vm.isLowAmmo);
    }

    // 3b. Touch reload button dim state when magazine is full & not reloading
    const ammoParts = vm.ammoText.split('/');
    const curAmmo = ctx.ammo ?? Number.parseInt(ammoParts[0] ?? '0', 10);
    const maxAmmo = ctx.maxAmmo ?? Number.parseInt(ammoParts[1] ?? '0', 10);
    const isReloading = ctx.reloading ?? vm.reloadProgress !== null;
    const isFullAmmo = maxAmmo > 0 && curAmmo >= maxAmmo && !isReloading;
    this.el.btnTouchReload.classList.toggle('touch-btn-dim', isFullAmmo);
    this.el.btnTouchReload.classList.toggle('touch-btn-reloading', isReloading);
    this.el.btnTouchReload.setAttribute('aria-disabled', isFullAmmo ? 'true' : 'false');

    if (vm.bagCountText !== this.lastBagText) {
      this.lastBagText = vm.bagCountText;
      this.el.hudBagCount.textContent = vm.bagCountText;
    }

    if (vm.safeboxCountText !== this.lastSafeboxText) {
      this.lastSafeboxText = vm.safeboxCountText;
      this.el.hudSafeboxBadge.textContent = vm.safeboxCountText;
    }

    if (vm.grenades !== this.lastGrenades) {
      this.lastGrenades = vm.grenades;
      const hasGrenade = vm.grenades > 0;
      this.el.slotGrenade.classList.toggle('hot-slot-dim', !hasGrenade);
      if (hasGrenade) {
        const countStr = String(vm.grenades);
        this.el.hudGrenadeCount.hidden = false;
        this.el.hudGrenadeCount.textContent = countStr;
      } else {
        this.el.hudGrenadeCount.hidden = true;
        this.el.hudGrenadeCount.textContent = '';
      }
    }

    const healKey = vm.quickHeal
      ? `${vm.quickHeal.itemId}:${vm.quickHeal.countText}`
      : 'none';
    if (healKey !== this.lastHealKey) {
      this.lastHealKey = healKey;
      const iconKind: ItemKind = vm.quickHeal?.itemId ?? 'bandage';
      this.el.hudHealIcon.src = getWebItemIconDataUrl(iconKind);
      this.el.slotHeal.classList.toggle('hot-slot-dim', vm.quickHeal === null);
      if (vm.quickHeal !== null) {
        this.el.hudHealCount.hidden = false;
        this.el.hudHealCount.textContent = vm.quickHeal.countText;
      } else {
        this.el.hudHealCount.hidden = true;
        this.el.hudHealCount.textContent = '';
      }
    }

    if (vm.cashText !== this.lastCashText) {
      this.lastCashText = vm.cashText;
      if (vm.cashText !== null) {
        this.el.hudCash.hidden = false;
        this.el.hudCashVal.textContent = vm.cashText;
      } else {
        this.el.hudCash.hidden = true;
        this.el.hudCashVal.textContent = '';
      }
    }

    // 4. Overhead player HP bar with overlaid armor strip (single diegetic vitals bar)
    if (Math.abs(vm.hpRatio - this.lastHpRatio) > 0.001) {
      this.lastHpRatio = vm.hpRatio;
      const s = vm.hpRatio.toFixed(4);
      this.el.hpFill.style.transform = `scaleX(${s})`;
      this.el.hpLag.style.transform = `scaleX(${s})`;
    }

    const showArmor = vm.armorTier > 0 && vm.armorRatio > 0.001;
    const armorKey = showArmor
      ? `${vm.armorTier}:${vm.armorRatio.toFixed(3)}`
      : 'none';
    if (armorKey !== this.lastArmorKey) {
      this.lastArmorKey = armorKey;
      const tierCls = getArmorTierClass(vm.armorTier);
      this.el.playerArmorFill.hidden = !showArmor;
      if (showArmor) {
        const s = vm.armorRatio.toFixed(4);
        this.el.playerArmorFill.className = `player-armor-fill ${tierCls}`;
        this.el.playerArmorFill.style.transform = `scaleX(${s})`;
      }
    }

    if (vm.screen === 'raid' && ctx.playerAlive) {
      const proj = this.cb.worldToScreen(ctx.playerX, 1.95, ctx.playerZ);
      if (proj.visible) {
        this.el.hpBar.hidden = false;
        const hx = Math.round(proj.x - 19);
        const hy = Math.round(proj.y - 12);
        this.el.hpBar.style.transform = `translate3d(${hx}px, ${hy}px, 0)`;
      } else {
        this.el.hpBar.hidden = true;
      }
    } else {
      this.el.hpBar.hidden = true;
    }

    // 4b. Boss oppressive slim HP bar (strictly below top 15% safety zone)
    const activeBoss =
      vm.screen === 'raid' && !vm.paused && !ctx.overlayOpen ? vm.activeBoss : null;
    if (activeBoss !== null) {
      this.el.bossBar.hidden = false;
      if (this.lastBossId !== activeBoss.id) {
        this.lastBossId = activeBoss.id;
        this.el.bossName.textContent = activeBoss.name;
      }
      if (Math.abs(activeBoss.hpRatio - this.lastBossRatio) > 0.001) {
        this.lastBossRatio = activeBoss.hpRatio;
        const bs = clamp(activeBoss.hpRatio, 0, 1).toFixed(4);
        this.el.bossHpFill.style.transform = `scaleX(${bs})`;
        this.el.bossHpLag.style.transform = `scaleX(${bs})`;
      }
    } else if (!this.el.bossBar.hidden) {
      this.el.bossBar.hidden = true;
      this.lastBossId = null;
      this.lastBossRatio = -1;
    }

    // 5. Extraction countdown ring & edge direction arrow with live meter distance
    if (vm.extractProgress !== null) {
      this.el.extractRing.hidden = false;
      this.el.extractArc.style.strokeDashoffset = (
        EXTRACT_ARC_LEN *
        (1 - vm.extractProgress.ratio)
      ).toFixed(2);
      this.el.extractSec.textContent = vm.extractProgress.secondsLeftText;
    } else if (!this.el.extractRing.hidden) {
      this.el.extractRing.hidden = true;
    }

    const extractX = vm.nearestExtraction?.worldX ?? ctx.extractTargetX ?? null;
    const extractZ = vm.nearestExtraction?.worldZ ?? ctx.extractTargetZ ?? null;
    const showExtractArrow =
      vm.screen === 'raid' &&
      ctx.playerAlive &&
      !vm.paused &&
      !ctx.overlayOpen &&
      !vm.titleCoverVisible &&
      ctx.hasLootOrCash === true &&
      ctx.inExtractZone !== true &&
      extractX !== null &&
      extractZ !== null;

    if (showExtractArrow && extractX !== null && extractZ !== null) {
      const vw = Math.max(200, window.innerWidth);
      const vh = Math.max(200, window.innerHeight);
      const targetProj = this.cb.worldToScreen(extractX, 0.35, extractZ);
      const playerProj = this.cb.worldToScreen(ctx.playerX, 0.35, ctx.playerZ);
      const cx = playerProj.visible ? playerProj.x : vw * 0.5;
      const cy = playerProj.visible ? playerProj.y : vh * 0.5;
      let dirX = targetProj.visible ? targetProj.x - cx : extractX - ctx.playerX;
      let dirY = targetProj.visible ? targetProj.y - cy : extractZ - ctx.playerZ;
      const dLen = Math.hypot(dirX, dirY);
      if (dLen > 1) {
        dirX /= dLen;
        dirY /= dLen;
        // Project onto viewport safe perimeter (strictly below top 15% clearance band)
        const minX = 24;
        const maxX = vw - 38;
        const minY = Math.max(Math.ceil(vh * 0.165), 64);
        const maxY = vh - 68;
        const boxCx = (minX + maxX) * 0.5;
        const boxCy = (minY + maxY) * 0.5;
        const halfW = Math.max(40, (maxX - minX) * 0.5);
        const halfH = Math.max(40, (maxY - minY) * 0.5);
        const tx = Math.abs(dirX) > 0.0001 ? halfW / Math.abs(dirX) : Number.POSITIVE_INFINITY;
        const ty = Math.abs(dirY) > 0.0001 ? halfH / Math.abs(dirY) : Number.POSITIVE_INFINITY;
        const edgeDist = Math.min(tx, ty);
        const ax = clamp(boxCx + dirX * edgeDist, minX, maxX);
        const ay = clamp(boxCy + dirY * edgeDist, minY, maxY);
        const deg = (Math.atan2(dirY, dirX) * 180) / Math.PI;
        const distMeters =
          vm.nearestExtraction?.distanceMeters ??
          Math.round(Math.hypot(extractX - ctx.playerX, extractZ - ctx.playerZ));
        const distText = `${distMeters}m`;
        if (distText !== this.lastExtractDistText) {
          this.lastExtractDistText = distText;
          this.el.extractArrowDist.textContent = distText;
        }
        this.el.extractArrow.hidden = false;
        this.el.extractArrow.style.transform = `translate3d(${Math.round(ax - 6)}px, ${Math.round(ay - 6)}px, 0)`;
        this.el.extractArrowTip.style.transform = `rotate(${deg.toFixed(1)}deg)`;
      } else {
        this.el.extractArrow.hidden = true;
      }
    } else if (!this.el.extractArrow.hidden) {
      this.el.extractArrow.hidden = true;
    }

    // 6. Interact prompt: PC world-projected capsule vs Touch anchored >=44px button
    const prompt = vm.interactPrompt;
    const canShowPrompt =
      prompt !== null &&
      !vm.titleCoverVisible &&
      !vm.paused &&
      !ctx.overlayOpen &&
      vm.screen !== 'settlement';

    if (canShowPrompt && prompt !== null) {
      if (ctx.touchMode) {
        this.el.interactPromptBtn.hidden = true;
        this.el.touchInteractBtn.hidden = false;
        if (this.el.touchInteractBtn.textContent !== prompt.actionLabel) {
          this.el.touchInteractBtn.textContent = prompt.actionLabel;
        }
      } else {
        this.el.touchInteractBtn.hidden = true;
        const proj = this.cb.worldToScreen(prompt.worldX, 1.25, prompt.worldZ);
        if (proj.visible) {
          this.el.interactPromptBtn.hidden = false;
          if (this.el.interactLabel.textContent !== prompt.actionLabel) {
            this.el.interactLabel.textContent = prompt.actionLabel;
          }
          const px = clamp(Math.round(proj.x - 28), 16, window.innerWidth - 84);
          const py = clamp(Math.round(proj.y - 34), 66, window.innerHeight - 86);
          this.el.interactPromptBtn.style.transform = `translate3d(${px}px, ${py}px, 0)`;
        } else {
          this.el.interactPromptBtn.hidden = true;
        }
      }
    } else {
      this.el.interactPromptBtn.hidden = true;
      this.el.touchInteractBtn.hidden = true;
    }

    // 7. Dual-platform world-projected crit red-gold X (PC + touch)
    if (this.critTimerMs > 0) {
      this.critTimerMs = Math.max(0, this.critTimerMs - dt * 1000);
      const proj = this.cb.worldToScreen(
        this.critWorldX,
        this.critWorldY,
        this.critWorldZ,
      );
      if (proj.visible && this.critTimerMs > 0) {
        const life = this.critTimerMs / CRIT_FLASH_DURATION_MS;
        const scale = 0.85 + 0.45 * life;
        this.el.worldCritX.hidden = false;
        this.el.worldCritX.style.opacity = clamp(life * 1.4, 0, 1).toFixed(2);
        this.el.worldCritX.style.transform = `translate3d(${Math.round(proj.x - 13)}px, ${Math.round(proj.y - 13)}px, 0) scale(${scale.toFixed(2)})`;
      } else {
        this.el.worldCritX.hidden = true;
      }
      this.el.chCrit.hidden = this.critTimerMs <= 0;
    } else {
      if (!this.el.worldCritX.hidden) {
        this.el.worldCritX.hidden = true;
      }
      if (!this.el.chCrit.hidden) {
        this.el.chCrit.hidden = true;
      }
    }

    // 7b. Pooled world-space floating damage numbers (0.65s rise & fade, strictly clipped y >= 16%)
    this.updateDamageFloats(dt, vm.screen === 'raid' && !vm.paused);

    // 8. Directional red damage warning arc (380ms, zero text, PC & touch)
    if (this.hitArcTimerMs > 0) {
      this.hitArcTimerMs = Math.max(0, this.hitArcTimerMs - dt * 1000);
      if (this.hitArcTimerMs > 0 && vm.screen === 'raid') {
        const playerPt = this.cb.worldToScreen(ctx.playerX, 0.7, ctx.playerZ);
        const sourcePt = this.cb.worldToScreen(this.hitFromX, 0.7, this.hitFromZ);
        const cx = playerPt.visible ? playerPt.x : window.innerWidth * 0.5;
        const cy = playerPt.visible ? playerPt.y : window.innerHeight * 0.5;
        const dx = sourcePt.x - playerPt.x;
        const dy = sourcePt.y - playerPt.y;
        const deg =
          Math.hypot(dx, dy) > 1
            ? (Math.atan2(dy, dx) * 180) / Math.PI
            : -90;
        const life = this.hitArcTimerMs / HIT_ARC_DURATION_MS;
        const opacity =
          life > 0.76 ? 0.92 : clamp((life / 0.76) * 0.92, 0, 0.92);
        this.el.hitArc.hidden = false;
        this.el.hitArc.style.opacity = opacity.toFixed(2);
        this.el.hitArc.style.transform = `translate3d(${Math.round(cx)}px, ${Math.round(cy)}px, 0) rotate(${deg.toFixed(1)}deg)`;
      } else {
        this.el.hitArc.hidden = true;
      }
    } else if (!this.el.hitArc.hidden) {
      this.el.hitArc.hidden = true;
    }

    // 9. PC dynamic crosshair (lightweight tactical crosshair following mouse in raid)
    const showCrosshair =
      vm.screen === 'raid' &&
      !ctx.touchMode &&
      !vm.paused &&
      !ctx.overlayOpen &&
      !vm.titleCoverVisible &&
      ctx.pointerInside;

    this.el.root.classList.toggle('cursor-hidden', showCrosshair);
    this.el.crosshair.hidden = !showCrosshair;

    if (showCrosshair) {
      const spreadPx = clamp(3.5 + ctx.spreadDeg * 1.45, 4.5, 19);
      this.el.crosshair.style.setProperty('--spread', `${spreadPx.toFixed(1)}px`);

      if (vm.reloadProgress !== null) {
        setElHidden(this.el.chReloadSvg, false);
        this.el.chReloadArc.style.strokeDashoffset = (
          RELOAD_ARC_LEN *
          (1 - clamp(vm.reloadProgress, 0, 1))
        ).toFixed(2);
      } else if (!this.el.chReloadSvg.hasAttribute('hidden')) {
        setElHidden(this.el.chReloadSvg, true);
      }
    }
  }

  private updateDamageFloats(dt: number, allowShow: boolean): void {
    const vh = Math.max(200, window.innerHeight);
    const minY = Math.max(Math.ceil(vh * 0.16), 62);
    const maxY = vh - 56;
    const maxX = Math.max(200, window.innerWidth) - 24;

    for (let i = 0; i < this.dmgPool.length; i += 1) {
      const item = this.dmgPool[i]!;
      if (!item.active) {
        continue;
      }
      if (!allowShow) {
        item.el.hidden = true;
        continue;
      }
      item.age += Math.max(0, dt);
      if (item.age >= DMG_FLOAT_DURATION_SEC) {
        item.active = false;
        item.el.hidden = true;
        continue;
      }

      const proj = this.cb.worldToScreen(item.wx, item.wy, item.wz);
      if (!proj.visible) {
        item.el.hidden = true;
        continue;
      }

      const t = clamp(item.age / DMG_FLOAT_DURATION_SEC, 0, 1);
      const eased = 1 - (1 - t) * (1 - t);
      const sx = clamp(Math.round(proj.x + item.jitterX), 20, maxX);
      const rawY = Math.round(proj.y - 8 - eased * 28);
      if (rawY < minY) {
        // Strictly never intrude into the top 15% safety clearance zone
        item.el.hidden = true;
        continue;
      }
      const sy = clamp(rawY, minY, maxY);
      const opacity = t < 0.55 ? 1 : clamp((1 - t) / 0.45, 0, 1);
      const scale =
        item.kind === 'crit'
          ? 1.18 - 0.16 * eased
          : item.kind === 'blast'
            ? 1.24 - 0.2 * eased
            : 1.0 - 0.08 * eased;

      item.el.hidden = false;
      item.el.style.opacity = opacity.toFixed(2);
      item.el.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -50%) scale(${scale.toFixed(2)})`;
    }
  }

  private bindEvents(): void {
    this.el.btnEnterGame.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.btnEnterGame.blur();
      this.cb.onDismissTitleCover();
    });

    this.el.btnMinimap.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.btnMinimap.blur();
      this.cb.onToggleMinimap();
    });

    this.el.btnMute.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.btnMute.blur();
      this.cb.onToggleMute();
    });

    this.el.btnPause.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.btnPause.blur();
      this.cb.onTogglePause();
    });

    this.el.slotWeapon.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.slotWeapon.blur();
      this.cb.onWeaponSlotClick();
    });

    this.el.slotHeal.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.slotHeal.blur();
      this.cb.onHealSlotClick();
    });

    this.el.slotGrenade.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.slotGrenade.blur();
      this.cb.onGrenadeSlotClick();
    });

    this.el.slotBag.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.slotBag.blur();
      this.cb.onBagSlotClick();
    });

    this.el.btnHideoutStash.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.btnHideoutStash.blur();
      this.cb.onOpenHideoutStation('stash');
    });

    this.el.btnHideoutWorkbench.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.btnHideoutWorkbench.blur();
      this.cb.onOpenHideoutStation('workbench');
    });

    this.el.btnHideoutMerchant.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.btnHideoutMerchant.blur();
      this.cb.onOpenHideoutStation('merchant');
    });

    this.el.btnHideoutMirror.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.btnHideoutMirror.blur();
      this.cb.onOpenHideoutStation('mirror');
    });

    this.el.btnHideoutDeploy.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.btnHideoutDeploy.blur();
      this.cb.onOpenHideoutStation('deploy_gate');
    });

    // Single-path pointerdown activation + 260ms dedup guard + 500ms click accessibility fallback.
    // Never bind touchstart alongside pointerdown, or a single tap can open and immediately close a crate (P0-01).
    const bindInteractActivation = (btn: HTMLButtonElement): void => {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const now = performance.now();
        if (now - this.lastInteractFireMs < INTERACT_DEDUP_MS) {
          return;
        }
        this.lastInteractFireMs = now;
        btn.blur();
        this.cb.onInteractClick();
      });

      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const now = performance.now();
        if (now - this.lastInteractFireMs < INTERACT_CLICK_FALLBACK_MS) {
          return;
        }
        this.lastInteractFireMs = now;
        btn.blur();
        this.cb.onInteractClick();
      });
    };

    bindInteractActivation(this.el.interactPromptBtn);
    bindInteractActivation(this.el.touchInteractBtn);
  }
}
