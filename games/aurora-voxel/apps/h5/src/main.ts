import './style.css';
import {
  AuroraWorld,
  describeCoreStats,
  getChapterInfo,
  getZoneAt,
  getZoneSDF,
  isBridgePassable,
  isZoneWalkable,
  RARITY_META,
  SYNERGY_DEFS,
  WEAPON_GEAR_META,
  WEAPON_IDS,
  type AutoTargetInfo,
  type ChestVariant,
  type GearItem,
  type HudViewModel,
  type InputState,
  type SimEvent,
  type SynergyId,
  type WeaponId,
} from '@aurora-voxel/core';
import { SoundEngine } from '@aurora-voxel/audio';
import { AuroraRenderer, type CameraViewMode, type DragPreviewState } from '@aurora-voxel/render';
import {
  AuroraSession,
  type CommitSettlementOutcome,
  type RewardedAdAdapter,
  type RewardedAdPlacement,
  type RewardedAdRequest,
  type RewardedAdResult,
  type StorageAdapter,
} from '@aurora-voxel/session';
import {
  getGearIcon,
  ICONS,
  STUDIO_ICONS,
  UPGRADE_ICON,
  WEAPON_SHORT_NAME,
  WORKSHOP_ICON_MAP,
} from './icons.ts';
import { WebAudioBackend } from './web-audio.ts';

const webStorageAdapter: StorageAdapter = {
  getItem(key: string): string | null {
    return window.localStorage.getItem(key);
  },
  setItem(key: string, value: string): void {
    window.localStorage.setItem(key, value);
  },
};

// DOM refs
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
const minimapCtx = minimapCanvas.getContext('2d')!;
const minimapPanel = document.getElementById('minimap-panel') as HTMLDivElement;
const floatingLayer = document.getElementById('floating-text-layer') as HTMLDivElement;
const portalWorldTag = document.getElementById('portal-world-tag') as HTMLDivElement;
const descentWorldTag = document.getElementById('descent-world-tag') as HTMLDivElement;
const gateWorldTag = document.getElementById('gate-world-tag') as HTMLDivElement;
const routeWeaponTag = document.getElementById('route-weapon-tag') as HTMLDivElement;
const routeTreasureTag = document.getElementById('route-treasure-tag') as HTMLDivElement;
const vaultSealTag = document.getElementById('vault-seal-tag') as HTMLDivElement;
const chestLockTag = document.getElementById('chest-lock-tag') as HTMLDivElement;
const chestLockTxt = document.getElementById('chest-lock-txt') as HTMLSpanElement;
const chestLockFill = document.getElementById('chest-lock-fill') as HTMLDivElement;
const damageVignette = document.getElementById('damage-vignette') as HTMLDivElement;

// WeChat Mini-Game Top-Right System Capsule Safe Inset (prevents HUD buttons colliding with native capsule!)
function applyWeChatCapsuleSafeArea(): void {
  let rightInset = 0;
  const wxObj = (window as unknown as {
    wx?: { getMenuButtonBoundingClientRect?: () => { left: number; width: number; right: number } };
  }).wx;
  if (wxObj && typeof wxObj.getMenuButtonBoundingClientRect === 'function') {
    const rect = wxObj.getMenuButtonBoundingClientRect();
    if (rect && rect.left > 0) {
      rightInset = Math.max(0, Math.ceil(window.innerWidth - rect.left) + 10);
    }
  } else if (/MicroMessenger/i.test(navigator.userAgent)) {
    rightInset = 104;
  }
  document.documentElement.style.setProperty('--wx-capsule-right', `${rightInset}px`);
}
applyWeChatCapsuleSafeArea();
const edgeIndicatorsEl = document.getElementById('edge-indicators') as HTMLDivElement;

// Lobby DOM
const startOverlay = document.getElementById('start-overlay') as HTMLDivElement;
const btnStart = document.getElementById('btn-start') as HTMLButtonElement;
const btnOpenArmory = document.getElementById('btn-open-armory') as HTMLButtonElement;
const btnLobbyDust = document.getElementById('btn-lobby-dust') as HTMLButtonElement;
const armoryRedDot = document.getElementById('armory-red-dot') as HTMLElement;
const titleStardustBank = document.getElementById('title-stardust-bank') as HTMLSpanElement;
const lobbyPowerVal = document.getElementById('lobby-power-val') as HTMLElement;
const lobbyLoadoutSlots = document.getElementById('lobby-loadout-slots') as HTMLDivElement;
const lobbySafeText = document.getElementById('lobby-safe-text') as HTMLSpanElement;
const lobbyChapterRow = document.getElementById('lobby-chapter-row') as HTMLDivElement;
const lobbyDiffDetail = document.getElementById('lobby-diff-detail') as HTMLDivElement;
const lobbyBountyBar = document.getElementById('lobby-bounty-bar') as HTMLDivElement;
const lobbyBountyText = document.getElementById('lobby-bounty-text') as HTMLSpanElement;
const btnClaimBounty = document.getElementById('btn-claim-bounty') as HTMLButtonElement;
const lobbyBountyToast = document.getElementById('lobby-bounty-toast') as HTMLDivElement;
const lobbyStorageAlert = document.getElementById('lobby-storage-alert') as HTMLDivElement;

// Seamless 3D Armory Stage DOM
const armoryModal = document.getElementById('armory-modal') as HTMLDivElement;
const armoryTurntableZone = document.getElementById('armory-turntable-zone') as HTMLDivElement;
const btnCloseArmory = document.getElementById('btn-close-armory') as HTMLButtonElement;
const btnDeployFromArmory = document.getElementById('btn-deploy-from-armory') as HTMLButtonElement;
const tabArmoryGear = document.getElementById('tab-armory-gear') as HTMLButtonElement;
const tabArmoryWorkshop = document.getElementById('tab-armory-workshop') as HTMLButtonElement;
const tabArmoryCodex = document.getElementById('tab-armory-codex') as HTMLButtonElement;
const armoryPaneGear = document.getElementById('armory-pane-gear') as HTMLDivElement;
const armoryPaneWorkshop = document.getElementById('armory-pane-workshop') as HTMLDivElement;
const armoryPaneCodex = document.getElementById('armory-pane-codex') as HTMLDivElement;
const armoryHeroCallout = document.getElementById('armory-hero-callout') as HTMLDivElement;
const armoryActiveWpnName = document.getElementById('armory-active-wpn-name') as HTMLElement;
const armoryInspectRarity = document.getElementById('armory-inspect-rarity') as HTMLSpanElement;
const armoryInspectStatus = document.getElementById('armory-inspect-status') as HTMLSpanElement;
const armoryActiveWpnSpec = document.getElementById('armory-active-wpn-spec') as HTMLDivElement;
const armoryWpnTraits = document.getElementById('armory-wpn-traits') as HTMLDivElement;
const armoryInspectActions = document.getElementById('armory-inspect-actions') as HTMLDivElement;
const armoryBankVal = document.getElementById('armory-bank-val') as HTMLElement;
const armoryPowerVal = document.getElementById('armory-power-val') as HTMLElement;
const armoryStorageAlert = document.getElementById('armory-storage-alert') as HTMLDivElement;
const armoryNextGoal = document.getElementById('armory-next-goal') as HTMLDivElement;
const armoryCombatStats = document.getElementById('armory-combat-stats') as HTMLSpanElement;
const armoryEquippedSlots = document.getElementById('armory-equipped-slots') as HTMLDivElement;
const btnTrackerToggle = document.getElementById('btn-tracker-toggle') as HTMLButtonElement;
const armoryTrackerPopover = document.getElementById('armory-tracker-popover') as HTMLDivElement;
const btnEquipBest = document.getElementById('btn-equip-best') as HTMLButtonElement;
const armoryMetaGrid = document.getElementById('armory-meta-grid') as HTMLDivElement;
const safeboxTitle = document.getElementById('safebox-title') as HTMLElement;
const btnArmorySafeboxUp = document.getElementById('btn-armory-safebox-up') as HTMLButtonElement;
const armoryVaultCount = document.getElementById('armory-vault-count') as HTMLSpanElement;
const armoryVaultGrid = document.getElementById('armory-vault-grid') as HTMLDivElement;
const tabCodexAntiques = document.getElementById('tab-codex-antiques') as HTMLButtonElement;
const tabCodexWeapons = document.getElementById('tab-codex-weapons') as HTMLButtonElement;
const armoryCodexGrid = document.getElementById('armory-codex-grid') as HTMLDivElement;
const armoryCodexWeaponsGrid = document.getElementById('armory-codex-weapons-grid') as HTMLDivElement;
const codexProgress = document.getElementById('codex-progress') as HTMLElement;
const armoryDrawerFoot = document.getElementById('armory-drawer-foot') as HTMLDivElement;
const btnMergeAll = document.getElementById('btn-merge-all') as HTMLButtonElement;
const btnSellValuables = document.getElementById('btn-sell-valuables') as HTMLButtonElement;
const btnBuyCrate = document.getElementById('btn-buy-crate') as HTMLButtonElement;

// Reward Reveal Celebration Modal DOM
const rewardRevealModal = document.getElementById('reward-reveal-modal') as HTMLDivElement;
const revealKicker = document.getElementById('reveal-kicker') as HTMLDivElement;
const revealTitle = document.getElementById('reveal-title') as HTMLHeadingElement;
const revealItemsEl = document.getElementById('reveal-items') as HTMLDivElement;
const revealSub = document.getElementById('reveal-sub') as HTMLParagraphElement;
const revealAdSlot = document.getElementById('reveal-ad-slot') as HTMLDivElement;
const btnRevealDouble = document.getElementById('btn-reveal-double') as HTMLButtonElement;
const btnRevealEquip = document.getElementById('btn-reveal-equip') as HTMLButtonElement;
const btnRevealClose = document.getElementById('btn-reveal-close') as HTMLButtonElement;

// HUD DOM
const hudRoot = document.getElementById('hud-root') as HTMLDivElement;
const vitalChip = document.getElementById('vital-chip') as HTMLDivElement;
const hudStage = document.getElementById('hud-stage') as HTMLSpanElement;
const hudObjective = document.getElementById('hud-objective') as HTMLDivElement;
const barHp = document.getElementById('bar-hp') as HTMLDivElement;
const barHpGhost = document.getElementById('bar-hp-ghost') as HTMLDivElement;
const barSh = document.getElementById('bar-sh') as HTMLDivElement;
const barOd = document.getElementById('bar-od') as HTMLDivElement;
const rowShield = document.getElementById('row-shield') as HTMLDivElement;
const txtHp = document.getElementById('txt-hp') as HTMLSpanElement;
const txtSh = document.getElementById('txt-sh') as HTMLSpanElement;
const reviveDot = document.getElementById('revive-dot') as HTMLSpanElement;
const comboChip = document.getElementById('combo-chip') as HTMLSpanElement;
const ownedIconsEl = document.getElementById('owned-icons') as HTMLDivElement;

const extractBanner = document.getElementById('extract-banner') as HTMLDivElement;
const extractTxt = document.getElementById('extract-txt') as HTMLElement;
const extractFill = document.getElementById('extract-fill') as HTMLDivElement;

const bossBarWrap = document.getElementById('boss-bar-wrap') as HTMLDivElement;
const bossNameEl = document.getElementById('boss-name') as HTMLSpanElement;
const bossStatusEl = document.getElementById('boss-status') as HTMLSpanElement;
const bossHpFill = document.getElementById('boss-hp-fill') as HTMLDivElement;
const bossHintEl = document.getElementById('boss-hint') as HTMLDivElement;
const zoneToast = document.getElementById('zone-toast') as HTMLDivElement;
const lootToast = document.getElementById('loot-toast') as HTMLDivElement;
const ftueBanner = document.getElementById('ftue-banner') as HTMLDivElement;

const btnRaidBag = document.getElementById('btn-raid-bag') as HTMLButtonElement;
const hudSafeCount = document.getElementById('hud-safe-count') as HTMLSpanElement;
const hudSafeVal = document.getElementById('hud-safe-val') as HTMLSpanElement;
const hudBagVal = document.getElementById('hud-bag-val') as HTMLElement;
const hudStardust = document.getElementById('hud-stardust') as HTMLElement;
const statStardustBox = document.getElementById('stat-stardust-box') as HTMLDivElement;

const btnMap = document.getElementById('btn-map') as HTMLButtonElement;
const btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
const btnPause = document.getElementById('btn-pause') as HTMLButtonElement;
const btnReset = document.getElementById('btn-reset') as HTMLButtonElement;
const pauseModal = document.getElementById('pause-modal') as HTMLDivElement;
const pauseSynergiesEl = document.getElementById('pause-synergies') as HTMLDivElement;
const btnResumeRaid = document.getElementById('btn-resume-raid') as HTMLButtonElement;
const btnPauseReturn = document.getElementById('btn-pause-return') as HTMLButtonElement;

// Raid Bag Drawer DOM
const raidBagModal = document.getElementById('raid-bag-modal') as HTMLDivElement;
const btnCloseRaidBag = document.getElementById('btn-close-raid-bag') as HTMLButtonElement;
const bagSafeCap = document.getElementById('bag-safe-cap') as HTMLElement;
const bagPackCap = document.getElementById('bag-pack-cap') as HTMLElement;
const raidSafeGrid = document.getElementById('raid-safe-grid') as HTMLDivElement;
const raidPackGrid = document.getElementById('raid-pack-grid') as HTMLDivElement;

// Touch Controls DOM
const stickLeftZone = document.getElementById('stick-left-zone') as HTMLDivElement;
const stickHint = document.getElementById('stick-hint') as HTMLDivElement;
const stickLeftBase = document.getElementById('stick-left-base') as HTMLDivElement;
const stickLeftKnob = document.getElementById('stick-left-knob') as HTMLDivElement;

const btnWeaponCycle = document.getElementById('btn-weapon-cycle') as HTMLButtonElement;
const swapSvg = document.getElementById('swap-svg') as HTMLSpanElement;
const swapLabel = document.getElementById('swap-label') as HTMLElement;
const btnTactical = document.getElementById('btn-tactical') as HTMLButtonElement;
const tacticalLabel = document.getElementById('tactical-label') as HTMLElement;
const btnDash = document.getElementById('btn-dash') as HTMLButtonElement;
const btnFire = document.getElementById('btn-fire') as HTMLButtonElement;
const fireWpnSvg = document.getElementById('fire-wpn-svg') as HTMLSpanElement;
const fireTierBadge = document.getElementById('fire-tier-badge') as HTMLSpanElement;
const fireDragKnob = document.getElementById('fire-drag-knob') as HTMLDivElement;
const dashPips = document.getElementById('dash-pips') as HTMLSpanElement;
const cdDash = document.getElementById('cd-dash') as HTMLDivElement;
const cdTactical = document.getElementById('cd-tactical') as HTMLDivElement;
const cdTacticalTxt = document.getElementById('cd-tactical-txt') as HTMLSpanElement;

// Upgrade Modal DOM
const upgradeModal = document.getElementById('upgrade-modal') as HTMLDivElement;
const upgradeModalHead = document.getElementById('upgrade-modal-head') as HTMLDivElement;
const upgradeCardsEl = document.getElementById('upgrade-cards') as HTMLDivElement;
const upgradeAdSlot = document.getElementById('upgrade-ad-slot') as HTMLDivElement;
const btnReroll = document.getElementById('btn-reroll') as HTMLButtonElement;
const btnShrineHeal = document.getElementById('btn-shrine-heal') as HTMLButtonElement;

// Settlement Summary Modal DOM
const summaryModal = document.getElementById('summary-modal') as HTMLDivElement;
const summaryCard = document.getElementById('summary-card') as HTMLDivElement;
const summaryEmblem = document.getElementById('summary-emblem') as HTMLDivElement;
const summarySub = document.getElementById('summary-sub') as HTMLSpanElement;
const summaryTitle = document.getElementById('summary-title') as HTMLHeadingElement;
const sumDust = document.getElementById('sum-dust') as HTMLElement;
const sumDustSub = document.getElementById('sum-dust-sub') as HTMLSpanElement;
const sumKeptVal = document.getElementById('sum-kept-val') as HTMLElement;
const sumParry = document.getElementById('sum-parry') as HTMLElement;
const settleKeptTitle = document.getElementById('settle-kept-title') as HTMLSpanElement;
const settleKeptCount = document.getElementById('settle-kept-count') as HTMLElement;
const settleKeptList = document.getElementById('settle-kept-list') as HTMLDivElement;
const settleLostCol = document.getElementById('settle-lost-col') as HTMLDivElement;
const settleLostCount = document.getElementById('settle-lost-count') as HTMLElement;
const settleLostList = document.getElementById('settle-lost-list') as HTMLDivElement;
const summarySynergiesEl = document.getElementById('summary-synergies') as HTMLDivElement;
const summaryTutorialBonusEl = document.getElementById('summary-tutorial-bonus') as HTMLDivElement;
const reviveNote = document.getElementById('revive-note') as HTMLParagraphElement;
const summaryAdSlot = document.getElementById('summary-ad-slot') as HTMLDivElement;
const btnEmergencyRevive = document.getElementById('btn-emergency-revive') as HTMLButtonElement;
const btnOpenArmoryFromSum = document.getElementById('btn-open-armory-from-sum') as HTMLButtonElement;
const btnPlayAgain = document.getElementById('btn-play-again') as HTMLButtonElement;

// Hydrate Studio Hand-Painted 3D Game Art Icons across ALL Lobby, Armory & Combat HUD Elements!
document.getElementById('brand-crest')!.innerHTML = STUDIO_ICONS.portal;
document.getElementById('ico-heart')!.innerHTML = STUDIO_ICONS.relicVital;
document.getElementById('ico-shield')!.innerHTML = STUDIO_ICONS.relicShield;
document.getElementById('ico-bolt')!.innerHTML = STUDIO_ICONS.relicDash;
document.getElementById('ico-dust')!.innerHTML = STUDIO_ICONS.stardust;
document.getElementById('title-ico-dust')!.innerHTML = STUDIO_ICONS.stardust;
document.getElementById('armory-ico-dust')!.innerHTML = STUDIO_ICONS.stardust;
document.getElementById('ico-armory-crest')!.innerHTML = STUDIO_ICONS.weapon.pistol;
document.getElementById('ico-tab-workshop')!.innerHTML = STUDIO_ICONS.safebox;
document.getElementById('ico-tab-codex')!.innerHTML = STUDIO_ICONS.stardust;
document.getElementById('ico-armory-safebox')!.innerHTML = STUDIO_ICONS.safebox;
document.getElementById('ico-btn-armory')!.innerHTML = STUDIO_ICONS.crate;
document.getElementById('ico-lobby-safe')!.innerHTML = STUDIO_ICONS.safebox;
document.getElementById('ico-hud-safe')!.innerHTML = STUDIO_ICONS.safebox;
document.getElementById('ico-hud-bag')!.innerHTML = STUDIO_ICONS.bag;
document.getElementById('ico-drawer-safe')!.innerHTML = STUDIO_ICONS.safebox;
document.getElementById('ico-extract-portal')!.innerHTML = STUDIO_ICONS.portal;
document.getElementById('sum-ico-dust')!.innerHTML = STUDIO_ICONS.stardust;
document.getElementById('sum-ico-abyss')!.innerHTML = STUDIO_ICONS.crate;
document.getElementById('sum-ico-parry')!.innerHTML = STUDIO_ICONS.aim;
document.getElementById('bomb-svg')!.innerHTML = STUDIO_ICONS.bomb;
document.getElementById('slash-svg')!.innerHTML = STUDIO_ICONS.slash;
swapSvg.innerHTML = STUDIO_ICONS.swap;
btnMap.innerHTML = ICONS.map;
btnMute.innerHTML = ICONS.soundOn;
btnPause.innerHTML = ICONS.pause;
btnReset.innerHTML = ICONS.restart;
btnCloseRaidBag.innerHTML = ICONS.close;

// === Inline Modal Simulated 0.5s Rewarded Ad Panel (zero window.confirm, zero external toast!) ===
const AD_PLACEMENT_TITLE: Record<RewardedAdPlacement, string> = {
  emergency_revive: '应急空投复活信标 · 0.5s 激励确认',
  reroll_upgrade: '祭坛星轨重随信标 · 0.5s 激励确认',
  double_chest_appraisal: '秘匣双倍鉴定信标 · 0.5s 激励确认',
};

let activeInlineAdCancel: (() => void) | null = null;

function cancelActiveInlineAd(): void {
  if (activeInlineAdCancel) {
    const cancel = activeInlineAdCancel;
    activeInlineAdCancel = null;
    cancel();
  }
}

function resolveModalAdSlot(placement: RewardedAdPlacement): HTMLDivElement {
  if (placement === 'reroll_upgrade') return upgradeAdSlot;
  if (placement === 'emergency_revive') return summaryAdSlot;
  return revealAdSlot;
}

const inlineRewardedAdAdapter: RewardedAdAdapter = {
  showRewardedAd(req: RewardedAdRequest): Promise<RewardedAdResult> {
    cancelActiveInlineAd();
    const slot = resolveModalAdSlot(req.placement);
    return new Promise<RewardedAdResult>((resolve) => {
      let settled = false;
      let rafId = 0;
      const durationMs = 500;
      const startMs = performance.now();

      slot.innerHTML = `
        <div class="ad-inline-panel" data-ad-request="${req.requestId}">
          <div class="ad-inline-head">
            <span class="ad-inline-title">${AD_PLACEMENT_TITLE[req.placement]}</span>
            <span class="ad-inline-timer" data-ad-timer>连接中 0.5s</span>
          </div>
          <div class="ad-inline-bar"><div class="ad-inline-fill" data-ad-fill></div></div>
          <div class="ad-inline-actions">
            <button type="button" class="pill-btn jade ad-confirm-btn" data-ad-confirm disabled>连接中 (0.5s)…</button>
            <button type="button" class="pill-btn ad-cancel-btn" data-ad-cancel>取消</button>
          </div>
        </div>
      `;
      slot.classList.remove('hidden');

      const fillEl = slot.querySelector<HTMLDivElement>('[data-ad-fill]')!;
      const timerEl = slot.querySelector<HTMLSpanElement>('[data-ad-timer]')!;
      const confirmBtn = slot.querySelector<HTMLButtonElement>('[data-ad-confirm]')!;
      const cancelBtn = slot.querySelector<HTMLButtonElement>('[data-ad-cancel]')!;

      const cleanupAndResolve = (result: RewardedAdResult): void => {
        if (settled) return;
        settled = true;
        if (rafId) cancelAnimationFrame(rafId);
        activeInlineAdCancel = null;
        slot.classList.add('hidden');
        slot.innerHTML = '';
        resolve(result);
      };

      activeInlineAdCancel = () => cleanupAndResolve({ completed: false, cancelled: true });

      const stepProgress = (now: number): void => {
        if (settled) return;
        const elapsed = Math.max(0, now - startMs);
        const ratio = Math.min(1, elapsed / durationMs);
        fillEl.style.width = `${Math.round(ratio * 100)}%`;
        if (ratio >= 1) {
          confirmBtn.disabled = false;
          confirmBtn.textContent = '完成激励领取';
          timerEl.textContent = '信标就绪 · 可领取';
          return;
        }
        const rem = Math.max(0, (durationMs - elapsed) / 1000);
        timerEl.textContent = `连接中 ${rem.toFixed(1)}s`;
        rafId = requestAnimationFrame(stepProgress);
      };
      rafId = requestAnimationFrame(stepProgress);

      confirmBtn.addEventListener('click', () => {
        if (confirmBtn.disabled) return;
        cleanupAndResolve({ completed: true });
      });
      cancelBtn.addEventListener('click', () => {
        cleanupAndResolve({ completed: false, cancelled: true });
      });
    });
  },
};

const session = new AuroraSession({
  storage: webStorageAdapter,
  adAdapter: inlineRewardedAdAdapter,
});

let lockedChapterNotice: string | null = null;
let lockedNoticeTimer: ReturnType<typeof setTimeout> | null = null;

const audioBackend = new WebAudioBackend();
const sound = new SoundEngine(audioBackend);
let world: AuroraWorld = session.createPreviewWorld(20261129);
const renderer = new AuroraRenderer(
  {
    canvas,
    getWidth: () => window.innerWidth,
    getHeight: () => window.innerHeight,
    getDpr: () => window.devicePixelRatio || 1,
    getViewportRect: () => canvas.getBoundingClientRect(),
  },
  world,
  popStardustHud,
);

let started = false;
let runSettled = false;
let paused = false;
let raidBagOpen = false;
let raidAppraisalOpen = false;
let activeAppraisalChestId = 0;
let activeAppraisalVariant: ChestVariant = 'standard';
let activeAppraisalItems: GearItem[] = [];
let armoryOpen = false;
let minimapVisible = window.innerWidth >= 1024;
let lastRenderedUpgradeKey = '';
let lastOwnedUpgradeKey = '';
let lastWeaponKey = '';
let stickHintDismissed = false;
let lootToastTimer: ReturnType<typeof setTimeout> | null = null;

function syncMinimapVisibility(): void {
  minimapPanel.classList.toggle('hidden', !minimapVisible);
  btnMap.classList.toggle('active', minimapVisible);
}
syncMinimapVisibility();

btnMap.addEventListener('click', () => {
  minimapVisible = !minimapVisible;
  syncMinimapVisibility();
});

function popStardustHud(): void {
  statStardustBox.classList.remove('pop');
  void statStardustBox.offsetWidth;
  statStardustBox.classList.add('pop');
  setTimeout(() => statStardustBox.classList.remove('pop'), 180);
}

function popBagHud(): void {
  btnRaidBag.classList.remove('pop');
  void btnRaidBag.offsetWidth;
  btnRaidBag.classList.add('pop');
  setTimeout(() => btnRaidBag.classList.remove('pop'), 220);
}

function showLootToast(item: GearItem, inSafeBox: boolean, bouncedFromSafe?: GearItem): void {
  const rm = RARITY_META[item.rarity];
  lootToast.className = `loot-toast rarity-${item.rarity}`;
  if (inSafeBox && bouncedFromSafe) {
    lootToast.textContent = `[${rm.label}] ${item.name} 锁入保险箱（${bouncedFromSafe.name} 移入普通背包）`;
  } else {
    lootToast.textContent = `[${rm.label}] ${item.name} · ✦${item.value}${inSafeBox ? ' · 已入保险箱' : ' · 普通背包(在险)'}`;
  }
  if (lootToastTimer) clearTimeout(lootToastTimer);
  lootToastTimer = setTimeout(() => lootToast.classList.add('hidden'), 2400);
}

function showCombatChestBanner(items: readonly GearItem[]): void {
  if (items.length === 0) return;
  const top = items[0]!;
  const rm = RARITY_META[top.rarity];
  const inSafe = world.player.safeBox.some((it) => it.uid === top.uid);
  lootToast.className = `loot-toast chest-combat-banner rarity-${top.rarity}`;
  lootToast.textContent = `✦ 秘匣瞬鉴 [${rm.label}] ${top.name} · ✦${top.value}（${inSafe ? '已入保险箱' : '已入背包'}·战中免弹窗）`;
  if (lootToastTimer) clearTimeout(lootToastTimer);
  lootToastTimer = setTimeout(() => lootToast.classList.add('hidden'), 2900);
}

const MAX_FLOATING_POPUPS = 14;
function spawnFloatingText(
  wx: number,
  wy: number,
  wz: number,
  text: string,
  cls: 'normal' | 'crit' | 'slam' | 'parry' | 'abyss' | 'heal',
): void {
  const screen = renderer.projectToScreen(wx, wy, wz);
  if (!screen.visible) return;
  while (floatingLayer.childElementCount >= MAX_FLOATING_POPUPS && floatingLayer.firstElementChild) {
    floatingLayer.firstElementChild.remove();
  }
  const el = document.createElement('div');
  el.className = `float-num ${cls}`;
  el.textContent = text;
  el.style.left = `${screen.x}px`;
  el.style.top = `${screen.y}px`;
  floatingLayer.appendChild(el);
  setTimeout(() => el.remove(), cls === 'abyss' ? 800 : 520);
}

let vignetteTimer: ReturnType<typeof setTimeout> | null = null;
function triggerVignette(kind: 'hit' | 'shield' | 'overdrive'): void {
  damageVignette.className = `damage-vignette ${kind}`;
  if (vignetteTimer) clearTimeout(vignetteTimer);
  vignetteTimer = setTimeout(
    () => {
      damageVignette.className = 'damage-vignette';
    },
    kind === 'overdrive' ? 300 : 180,
  );
}

function getGearTraitHint(item: GearItem): string {
  if (item.category === 'weapon' && item.weaponId) return WEAPON_GEAR_META[item.weaponId].statHint;
  if (item.category === 'core' && item.coreKind) return describeCoreStats(item.coreKind, item.rarity);
  return `估值 ✦${item.value}`;
}

// === Lobby & Armory Rendering (100% driven by @aurora-voxel/session CampViewModel) ===
function syncStorageWarningDom(warningText: string | null): void {
  const hasWarn = Boolean(warningText);
  lobbyStorageAlert.classList.toggle('hidden', !hasWarn);
  armoryStorageAlert.classList.toggle('hidden', !hasWarn);
  if (warningText) {
    lobbyStorageAlert.textContent = warningText;
    armoryStorageAlert.textContent = warningText;
  }
}

let pendingRevealEquipItem: GearItem | null = null;
function openRewardReveal(
  kicker: string,
  title: string,
  items: GearItem[],
  subText: string,
  equipCandidate: GearItem | null = null,
  closeLabel = '收入仓库',
): void {
  cancelActiveInlineAd();
  raidAppraisalOpen = false;
  pendingRevealEquipItem = equipCandidate;
  revealKicker.textContent = kicker;
  revealTitle.textContent = title;
  revealSub.textContent = subText;
  revealItemsEl.innerHTML = items
    .map(
      (item) => `
      <div class="gear-card rarity-${item.rarity}">
        <span class="gear-badge">${RARITY_META[item.rarity].label}</span>
        <span class="gear-ico">${getGearIcon(item)}</span>
        <span class="gear-name">${item.name}</span>
        <span class="gear-trait">${getGearTraitHint(item)}</span>
        <span class="gear-sub">${item.category === 'valuable' ? `古董 ✦${item.value}` : `战力 ${item.power}`}</span>
      </div>`,
    )
    .join('');
  btnRevealDouble.classList.add('hidden');
  btnRevealEquip.classList.toggle('hidden', !equipCandidate);
  btnRevealClose.textContent = closeLabel;
  rewardRevealModal.classList.remove('hidden');
}

function renderRaidAppraisalModal(): void {
  const first = activeAppraisalItems[0];
  if (!first) return;
  revealKicker.textContent =
    activeAppraisalVariant === 'side_vault'
      ? '✦ 侧翼秘宝浮台 · 传世金匣鉴定 ✦'
      : '✦ 星穹秘匣 · 战利品安全鉴定 ✦';
  revealTitle.textContent = activeAppraisalDoubled
    ? `双倍鉴定完成 · 共获 ${activeAppraisalItems.length} 件秘宝！`
    : `鉴定获得 [${RARITY_META[first.rarity].label}] ${first.name}`;

  let safeCount = 0;
  let hasWeapon = false;
  revealItemsEl.innerHTML = activeAppraisalItems
    .map((item) => {
      const inSafe = world.player.safeBox.some((s) => s.uid === item.uid);
      if (inSafe) safeCount++;
      if (item.category === 'weapon') hasWeapon = true;
      const storageTag = inSafe
        ? `<span class="gear-eq-tag auto-safe">已入保险箱</span>`
        : `<span class="gear-eq-tag risk-pack">入普通背包</span>`;
      return `
      <div class="gear-card rarity-${item.rarity}">
        <span class="gear-badge">${RARITY_META[item.rarity].label}</span>
        ${storageTag}
        <span class="gear-ico">${getGearIcon(item)}</span>
        <span class="gear-name">${item.name}</span>
        <span class="gear-trait">${getGearTraitHint(item)}</span>
        <span class="gear-sub">${item.category === 'valuable' ? `古董 ✦${item.value}` : `战力 ${item.power} · ✦${item.value}`}</span>
      </div>`;
    })
    .join('');

  const safeNote =
    safeCount === activeAppraisalItems.length
      ? '已自动锁入随身保险箱（阵亡100%保全）'
      : safeCount > 0
        ? `${safeCount} 件锁入保险箱，其余存入普通背包（需绿门撤离带回）`
        : '已存入普通背包（需抵达绿门撤离带回）';
  revealSub.textContent = hasWeapon ? `${safeNote} · 可在右上背包点「试用枪」即刻换握` : safeNote;

  const targetId = `chest_${activeAppraisalChestId}`;
  const canDouble = session.canOfferRewardedAd('double_chest_appraisal', world.runId, targetId);
  if (canDouble) {
    btnRevealDouble.classList.remove('hidden');
    btnRevealDouble.disabled = session.isAdInFlight();
    btnRevealDouble.textContent = '✦ 激励双倍鉴定 · 再获1件同匣秘宝';
  } else if (activeAppraisalDoubled) {
    btnRevealDouble.classList.remove('hidden');
    btnRevealDouble.disabled = true;
    btnRevealDouble.textContent = '✓ 本局双倍鉴定已领';
  } else {
    btnRevealDouble.classList.add('hidden');
  }
  btnRevealEquip.classList.add('hidden');
  btnRevealClose.textContent = '继续行动';
}

let activeAppraisalDoubled = false;

function openRaidChestAppraisal(
  chestId: number,
  chestVariant: ChestVariant,
  items: readonly GearItem[],
): void {
  if (items.length === 0) return;
  cancelActiveInlineAd();
  pendingRevealEquipItem = null;
  raidAppraisalOpen = true;
  activeAppraisalDoubled = false;
  activeAppraisalChestId = chestId;
  activeAppraisalVariant = chestVariant;
  activeAppraisalItems = items.slice();
  renderRaidAppraisalModal();
  rewardRevealModal.classList.remove('hidden');
}

btnRevealDouble.addEventListener('click', () => {
  if (!raidAppraisalOpen || session.isAdInFlight()) return;
  const targetId = `chest_${activeAppraisalChestId}`;
  if (!session.canOfferRewardedAd('double_chest_appraisal', world.runId, targetId)) return;
  sound.unlock();
  btnRevealDouble.disabled = true;
  void session.requestRewardedAd('double_chest_appraisal', targetId).then((outcome) => {
    if (!outcome.granted) {
      if (raidAppraisalOpen) renderRaidAppraisalModal();
      return;
    }
    const evs = world.consumeEvents();
    if (evs.length > 0) {
      renderer.consumeEvents(evs, world);
      for (let i = 0; i < evs.length; i++) {
        const ev = evs[i]!;
        if (ev.type === 'chest_double_appraised') {
          activeAppraisalDoubled = true;
          activeAppraisalItems.push(ev.item);
          if (ev.item.rarity === 'epic') {
            audioBackend.playStudioFanfare(0.72);
          } else {
            sound.playHighlight('parry_chime', performance.now(), 0);
          }
        }
      }
    }
    popBagHud();
    if (raidAppraisalOpen) renderRaidAppraisalModal();
    updateHud();
  });
});

btnRevealClose.addEventListener('click', () => {
  cancelActiveInlineAd();
  raidAppraisalOpen = false;
  pendingRevealEquipItem = null;
  rewardRevealModal.classList.add('hidden');
});
btnRevealEquip.addEventListener('click', () => {
  cancelActiveInlineAd();
  raidAppraisalOpen = false;
  const item = pendingRevealEquipItem;
  pendingRevealEquipItem = null;
  rewardRevealModal.classList.add('hidden');
  if (item) {
    const slot = item.category === 'core' ? 'core' : 'primary';
    equipFromVault(item, slot);
  }
});

function renderLobby(): void {
  const camp = session.getCampViewModel();
  renderer.setDiscoveredValuables(camp.discoveredValuables);
  syncStorageWarningDom(camp.storageWarningText);
  titleStardustBank.textContent = String(camp.stardustBank);
  lobbyPowerVal.textContent = String(camp.powerScore);
  lobbySafeText.textContent = `保险箱 ${camp.safeBoxSlots}/${camp.safeBoxMaxSlots}`;

  const LOCK_MINI_SVG =
    '<svg class="ch-lock-svg" viewBox="0 0 14 14" fill="none" aria-hidden="true"><rect x="3" y="6.2" width="8" height="5.8" rx="1.4" stroke="currentColor" stroke-width="1.3"/><path d="M4.8 6.2V4.6a2.2 2.2 0 1 1 4.4 0v1.6" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';

  const bounty = camp.bounty;
  if (bounty.allCompleted) {
    lobbyBountyBar.classList.remove('can-claim');
    lobbyBountyBar.classList.add('all-done');
    lobbyBountyText.innerHTML = `<span class="bounty-left"><span class="bounty-tag">悬赏</span><span class="bounty-title">全部 ${bounty.totalSteps} 阶已达成</span></span>`;
    btnClaimBounty.classList.add('hidden');
  } else {
    const gearSuffix = bounty.rewardGearPreview ? ` +${bounty.rewardGearPreview}` : '';
    lobbyBountyBar.classList.toggle('can-claim', bounty.canClaim);
    lobbyBountyBar.classList.remove('all-done');
    lobbyBountyText.innerHTML =
      `<span class="bounty-left"><span class="bounty-tag">悬赏 ${bounty.stepNumber}</span><span class="bounty-title">${bounty.title}</span></span>` +
      `<span class="bounty-right"><span class="bounty-prog">${bounty.progressCurrent}/${bounty.progressTarget}</span><span class="bounty-rew">✦${bounty.rewardStardust}${gearSuffix}</span></span>`;
    btnClaimBounty.classList.toggle('hidden', !bounty.canClaim);
  }

  lobbyChapterRow.innerHTML = '';
  for (const ch of camp.chapters) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className =
      `seg-btn chapter-opt` +
      `${ch.selected ? ' active' : ''}` +
      `${ch.isHighestUnlocked ? ' highest-unlocked' : ''}` +
      `${ch.cleared ? ' cleared' : ''}` +
      `${ch.unlocked ? '' : ' locked'}`;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', ch.selected ? 'true' : 'false');
    const cleanName = ch.shortTab.replace(/^[①②③④⑤]/, '');
    const subTag = !ch.unlocked
      ? LOCK_MINI_SVG
      : ch.cleared
        ? `✦${ch.multLabel}`
        : ch.multLabel;
    btn.innerHTML = `<span>${cleanName}</span><small>${subTag}</small>`;
    btn.addEventListener('click', () => {
      sound.unlock();
      if (!ch.unlocked) {
        sound.play('ceramic_break_0', performance.now(), 0.45, 0.85, 30, 0);
        lockedChapterNotice = `通关第 ${ch.id - 1} 章首领后解锁`;
        if (lockedNoticeTimer) clearTimeout(lockedNoticeTimer);
        lockedNoticeTimer = setTimeout(() => {
          lockedChapterNotice = null;
          renderLobby();
        }, 3000);
        renderLobby();
        return;
      }
      lockedChapterNotice = null;
      if (lockedNoticeTimer) clearTimeout(lockedNoticeTimer);
      const res = session.dispatch({ type: 'select_chapter', chapter: ch.id });
      if (res.ok) {
        sound.play('upgrade_pick', performance.now(), 0.8, 1.12, 40, 0);
        if (!started) {
          resetToCampScene();
        }
      }
      renderLobby();
    });
    lobbyChapterRow.appendChild(btn);
  }

  const cInfo = camp.selectedChapterInfo;
  if (lockedChapterNotice) {
    lobbyDiffDetail.classList.add('warn');
    lobbyDiffDetail.innerHTML = `<span class="ld-warn-msg">${lockedChapterNotice}</span>`;
  } else {
    lobbyDiffDetail.classList.toggle('warn', camp.underPowered);
    lobbyDiffDetail.innerHTML =
      `<span class="ld-left"><span class="ld-k">首领</span><strong class="ld-v">${cInfo.bossName}</strong></span>` +
      `<span class="ld-req${camp.underPowered ? ' warn' : ''}">建议战力 ${cInfo.recommendedPower}</span>`;
  }

  armoryRedDot.classList.toggle('hidden', camp.armoryAlertCount === 0);
  if (camp.armoryAlertCount > 0) armoryRedDot.textContent = String(camp.armoryAlertCount);

  const slots: Array<{ label: string; item: GearItem | null }> = [
    { label: '主', item: camp.loadout.primary },
    { label: '副', item: camp.loadout.secondary },
    { label: '核', item: camp.loadout.core },
  ];
  lobbyLoadoutSlots.innerHTML = '';
  for (const s of slots) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `lobby-slot${s.item ? ` rarity-${s.item.rarity}` : ''}`;
    btn.innerHTML = s.item
      ? `
        <span class="lobby-slot-tag">${s.label}</span>
        <span class="lobby-slot-ico">${getGearIcon(s.item)}</span>
        <span class="lobby-slot-name">${s.item.name}</span>
      `
      : `
        <span class="lobby-slot-tag">${s.label}</span>
        <span class="lobby-slot-ico empty-ico">${ICONS.crate}</span>
        <span class="lobby-slot-name empty-name">空</span>
      `;
    btn.addEventListener('click', () => openArmoryModal(s.item?.uid ?? null));
    lobbyLoadoutSlots.appendChild(btn);
  }
}

let bountyToastTimer: ReturnType<typeof setTimeout> | null = null;

function showLobbyBountyToast(text: string): void {
  lobbyBountyToast.textContent = text;
  lobbyBountyToast.classList.remove('hidden');
  if (bountyToastTimer) clearTimeout(bountyToastTimer);
  bountyToastTimer = setTimeout(() => {
    lobbyBountyToast.classList.add('hidden');
  }, 2800);
}

btnClaimBounty.addEventListener('click', () => {
  sound.unlock();
  const res = session.dispatch({ type: 'claim_bounty' });
  const out = res.bountyOutcome;
  if (!res.ok || !out) return;
  if (out.grantedItem) {
    audioBackend.playStudioFanfare(0.74);
  } else {
    sound.playHighlight('parry_chime', performance.now(), 0);
  }
  if (!started) {
    resetToCampScene();
    renderer.triggerShowcaseSwap(
      world,
      out.grantedItem ? RARITY_META[out.grantedItem.rarity].colorInt : 0xffe066,
    );
  }
  const gearNotice = out.grantedItem
    ? ` · 获赠 [${RARITY_META[out.grantedItem.rarity].label}] ${out.grantedItem.name}`
    : '';
  showLobbyBountyToast(
    `✦ 悬赏 ${out.claimedStepNumber}/20「${out.title}」达成 · +✦${out.stardustEarned}${gearNotice}`,
  );
  renderLobby();
  if (armoryOpen) {
    renderArmoryModal();
  }
});

type ArmoryTabId = 'gear' | 'workshop' | 'codex';
type CodexSubTabId = 'antiques' | 'weapons';

interface ArmoryUiState {
  activeTab: ArmoryTabId;
  codexSubTab: CodexSubTabId;
  selectedItemUid: string | null;
  codexPreviewWeaponId: WeaponId;
  trackerPopoverOpen: boolean;
}

const armoryUi: ArmoryUiState = {
  activeTab: 'gear',
  codexSubTab: 'antiques',
  selectedItemUid: null,
  codexPreviewWeaponId: 'pistol',
  trackerPopoverOpen: false,
};

const CHAPTER_CIRCLED = ['①', '②', '③', '④', '⑤'] as const;

function formatShortCodexSource(chapter: number, sourceKind: string, fallback: string): string {
  const chTag = CHAPTER_CIRCLED[Math.max(0, Math.min(4, chapter - 1))] ?? `${chapter}`;
  if (sourceKind === 'side_vault') return `${chTag}章 · 秘窖箱`;
  if (sourceKind === 'boss') return `${chTag}章 · 首领`;
  if (sourceKind === 'depth2') return `${chTag}章 · D2深潜`;
  return fallback;
}

function formatCompactCoreStat(item: GearItem): string {
  if (item.category !== 'core' || !item.coreKind) return '';
  return describeCoreStats(item.coreKind, item.rarity).replace(/CD/g, '');
}

function findBestOwnedWeaponInVault(weaponId: WeaponId): GearItem | null {
  const vault = session.getVault();
  let best: GearItem | null = null;
  for (let i = 0; i < vault.items.length; i++) {
    const it = vault.items[i]!;
    if (it.category !== 'weapon' || it.weaponId !== weaponId) continue;
    if (!best || it.power > best.power) {
      best = it;
    }
  }
  return best;
}

function resolveSelectedVaultItem(): GearItem | null {
  if (!armoryUi.selectedItemUid) return null;
  return session.getVault().items.find((it) => it.uid === armoryUi.selectedItemUid) ?? null;
}

function syncArmoryHeroWeapon(triggerFlash = false, flashColor?: number): void {
  if (started) return;
  const camp = session.getCampViewModel();
  const loadout = camp.loadout;
  let targetWeaponId: WeaponId = loadout.primary.weaponId ?? 'pistol';
  let targetRarity = loadout.primary.rarity;

  if (armoryUi.activeTab === 'gear') {
    const selected = resolveSelectedVaultItem();
    if (selected && selected.category === 'weapon' && selected.weaponId) {
      targetWeaponId = selected.weaponId;
      targetRarity = selected.rarity;
    }
  } else if (armoryUi.activeTab === 'codex' && armoryUi.codexSubTab === 'weapons') {
    targetWeaponId = armoryUi.codexPreviewWeaponId;
    const owned = findBestOwnedWeaponInVault(targetWeaponId);
    targetRarity = owned?.rarity ?? 'common';
  }

  world.setWeapon(targetWeaponId);
  world.player.weaponPermanentRarities[targetWeaponId] = targetRarity;
  if (triggerFlash) {
    renderer.triggerShowcaseSwap(world, flashColor ?? RARITY_META[targetRarity].colorInt);
  }
}

function equipFromVault(item: GearItem, slot?: 'primary' | 'secondary' | 'core'): void {
  if (item.category === 'valuable') return;
  sound.unlock();
  const res = session.dispatch({ type: 'equip_item', uid: item.uid, slot });
  if (!res.ok) return;
  armoryUi.selectedItemUid = item.uid;
  armoryUi.trackerPopoverOpen = false;
  sound.play('upgrade_pick', performance.now(), 0.72, 1.12, 40, 0);
  if (!started) {
    world = session.createPreviewWorld(20261129);
    renderer.rebuildWorld(world);
    syncArmoryHeroWeapon(true, RARITY_META[item.rarity].colorInt);
  }
  renderArmoryModal();
  renderLobby();
}

function renderArmoryInspector(): void {
  const camp = session.getCampViewModel();
  const loadout = camp.loadout;
  const showCallout =
    armoryUi.activeTab === 'gear' ||
    (armoryUi.activeTab === 'codex' && armoryUi.codexSubTab === 'weapons');
  armoryHeroCallout.classList.toggle('hidden', !showCallout);
  if (!showCallout) return;

  if (armoryUi.activeTab === 'codex' && armoryUi.codexSubTab === 'weapons') {
    const wId = armoryUi.codexPreviewWeaponId;
    const wMeta = WEAPON_GEAR_META[wId];
    const owned = findBestOwnedWeaponInVault(wId);
    const ownedRarity = owned?.rarity ?? null;
    armoryActiveWpnName.textContent = wMeta.name;
    armoryInspectRarity.className = `inspect-rarity-badge${owned ? ` rarity-text-${owned.rarity}` : ''}`;
    armoryInspectRarity.textContent = owned ? RARITY_META[owned.rarity].label : '未拥有';
    armoryInspectStatus.className = 'inspect-status-pill is-codex';
    armoryInspectStatus.textContent = '图鉴预览';
    armoryActiveWpnSpec.textContent = `${wMeta.rangeLabel} · ${wMeta.rateLabel} · ${wMeta.statHint}`;

    const epicUnlocked = ownedRarity === 'epic' || ownedRarity === 'legendary';
    const legUnlocked = ownedRarity === 'legendary';
    armoryWpnTraits.classList.remove('hidden');
    armoryWpnTraits.innerHTML = `
      <div class="wpn-trait-line epic${epicUnlocked ? ' unlocked' : ''}">
        <span class="trait-tier">${epicUnlocked ? '✓紫阶' : '紫阶'}</span>
        <span class="trait-desc">${wMeta.epicTrait}</span>
      </div>
      <div class="wpn-trait-line legendary${legUnlocked ? ' unlocked' : ''}">
        <span class="trait-tier">${legUnlocked ? '✓金阶' : '金阶'}</span>
        <span class="trait-desc">${wMeta.legendaryTrait}</span>
      </div>
    `;
    armoryInspectActions.classList.add('hidden');
    armoryInspectActions.innerHTML = '';
    return;
  }

  let selected = resolveSelectedVaultItem();
  if (!selected) {
    selected = loadout.primary;
    armoryUi.selectedItemUid = selected.uid;
  }

  const isPrimary = selected.uid === loadout.primary.uid;
  const isSecondary = selected.uid === loadout.secondary?.uid;
  const isCore = selected.uid === loadout.core?.uid;
  const statusText = isPrimary
    ? '当前出征主手'
    : isSecondary
      ? '当前副手'
      : isCore
        ? '当前圣物核'
        : selected.category === 'valuable'
          ? '古董藏品'
          : '库存未穿戴';

  armoryActiveWpnName.textContent = selected.name;
  armoryInspectRarity.className = `inspect-rarity-badge rarity-text-${selected.rarity}`;
  armoryInspectRarity.textContent = RARITY_META[selected.rarity].label;
  armoryInspectStatus.className = `inspect-status-pill${isPrimary || isSecondary || isCore ? ' is-equipped' : ''}`;
  armoryInspectStatus.textContent = statusText;

  if (selected.category === 'weapon' && selected.weaponId) {
    const wMeta = WEAPON_GEAR_META[selected.weaponId];
    armoryActiveWpnSpec.textContent = `战力 ${selected.power} · ${wMeta.rangeLabel} · ${wMeta.rateLabel}`;
    const epicUnlocked = selected.rarity === 'epic' || selected.rarity === 'legendary';
    const legUnlocked = selected.rarity === 'legendary';
    armoryWpnTraits.classList.remove('hidden');
    armoryWpnTraits.innerHTML = `
      <div class="wpn-trait-line epic${epicUnlocked ? ' unlocked' : ''}">
        <span class="trait-tier">${epicUnlocked ? '✓紫阶' : '紫阶'}</span>
        <span class="trait-desc">${wMeta.epicTrait}</span>
      </div>
      <div class="wpn-trait-line legendary${legUnlocked ? ' unlocked' : ''}">
        <span class="trait-tier">${legUnlocked ? '✓金阶' : '金阶'}</span>
        <span class="trait-desc">${wMeta.legendaryTrait}</span>
      </div>
    `;
  } else if (selected.category === 'core' && selected.coreKind) {
    armoryActiveWpnSpec.textContent = `战力 ${selected.power} · ${describeCoreStats(selected.coreKind, selected.rarity)}`;
    armoryWpnTraits.classList.add('hidden');
    armoryWpnTraits.innerHTML = '';
  } else {
    armoryActiveWpnSpec.textContent = `估值 ✦${selected.value} · 卖出换星尘（永久保留图鉴与3D展台）`;
    armoryWpnTraits.classList.add('hidden');
    armoryWpnTraits.innerHTML = '';
  }

  armoryInspectActions.classList.remove('hidden');
  armoryInspectActions.innerHTML = '';

  if (selected.category === 'weapon') {
    if (isPrimary) {
      armoryInspectActions.innerHTML = `<span class="inspect-equipped-note">已穿戴出征</span>`;
    } else if (isSecondary) {
      const btnPromote = document.createElement('button');
      btnPromote.type = 'button';
      btnPromote.className = 'inspect-action-btn primary';
      btnPromote.textContent = '设为主手';
      btnPromote.addEventListener('click', () => equipFromVault(selected!, 'primary'));
      armoryInspectActions.appendChild(btnPromote);
    } else {
      const btnPrimary = document.createElement('button');
      btnPrimary.type = 'button';
      btnPrimary.className = 'inspect-action-btn primary';
      btnPrimary.textContent = '装为主手';
      btnPrimary.addEventListener('click', () => equipFromVault(selected!, 'primary'));

      const btnSecondary = document.createElement('button');
      btnSecondary.type = 'button';
      btnSecondary.className = 'inspect-action-btn';
      btnSecondary.textContent = '装为副手';
      btnSecondary.addEventListener('click', () => equipFromVault(selected!, 'secondary'));

      armoryInspectActions.appendChild(btnPrimary);
      armoryInspectActions.appendChild(btnSecondary);
    }
  } else if (selected.category === 'core') {
    if (isCore) {
      armoryInspectActions.innerHTML = `<span class="inspect-equipped-note">已穿戴出征</span>`;
    } else {
      const btnCore = document.createElement('button');
      btnCore.type = 'button';
      btnCore.className = 'inspect-action-btn primary';
      btnCore.textContent = '替换圣物核';
      btnCore.addEventListener('click', () => equipFromVault(selected!, 'core'));
      armoryInspectActions.appendChild(btnCore);
    }
  } else {
    armoryInspectActions.innerHTML = `<span class="inspect-equipped-note">可在下方一键变现</span>`;
  }
}

function renderArmoryModal(): void {
  const camp = session.getCampViewModel();
  renderer.setDiscoveredValuables(camp.discoveredValuables);
  syncStorageWarningDom(camp.storageWarningText);
  const loadout = camp.loadout;
  const previewStats = camp.previewStats;

  if (!resolveSelectedVaultItem()) {
    armoryUi.selectedItemUid = loadout.primary.uid;
  }

  armoryBankVal.textContent = String(camp.stardustBank);
  armoryPowerVal.textContent = String(camp.powerScore);
  armoryVaultCount.textContent = `${camp.unequippedItems.length} 件`;

  const shortMilestone = camp.nextMilestoneText.replace(/^下步目标：/, '');
  armoryNextGoal.textContent = shortMilestone;
  armoryNextGoal.classList.toggle('hidden', !shortMilestone || armoryUi.activeTab === 'codex');
  armoryDrawerFoot.classList.toggle('hidden', armoryUi.activeTab === 'codex');

  armoryCombatStats.innerHTML = `血 <em>${previewStats.maxHp}</em> · 盾 <em>${previewStats.startShield}</em> · 伤 <em>×${previewStats.damageMult.toFixed(2)}</em> · 速 <em>×${previewStats.moveSpeedMult.toFixed(2)}</em>`;

  renderArmoryInspector();

  const wishLabel = camp.trackedWeaponId ? WEAPON_SHORT_NAME[camp.trackedWeaponId] : '不限';
  btnTrackerToggle.textContent = `掉落许愿：${wishLabel} ▾`;
  btnTrackerToggle.classList.toggle('has-wish', camp.trackedWeaponId !== null);
  btnTrackerToggle.setAttribute('aria-expanded', armoryUi.trackerPopoverOpen ? 'true' : 'false');
  armoryTrackerPopover.classList.toggle('hidden', !armoryUi.trackerPopoverOpen);

  armoryTrackerPopover.innerHTML = '';
  const popoverHint = document.createElement('div');
  popoverHint.className = 'tracker-popover-hint';
  popoverHint.textContent = '提高局内宝箱与补给箱掉落该武器的权重，不影响当前穿戴';
  armoryTrackerPopover.appendChild(popoverHint);

  const popoverGrid = document.createElement('div');
  popoverGrid.className = 'tracker-popover-grid';
  const trkOptions: Array<{ weaponId: WeaponId | null; label: string; iconHtml: string }> = [
    ...WEAPON_IDS.map((wId) => ({
      weaponId: wId,
      label: WEAPON_SHORT_NAME[wId],
      iconHtml: STUDIO_ICONS.weapon[wId],
    })),
    { weaponId: null, label: '不限', iconHtml: '' },
  ];
  for (let i = 0; i < trkOptions.length; i++) {
    const opt = trkOptions[i]!;
    const isSel = camp.trackedWeaponId === opt.weaponId;
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = `tracker-pill${isSel ? ' active' : ''}${opt.weaponId === null ? ' clear-opt' : ''}`;
    pill.dataset.trackWeapon = opt.weaponId ?? 'none';
    pill.innerHTML = opt.iconHtml
      ? `<span class="trk-ico">${opt.iconHtml}</span><span>${opt.label}</span>`
      : `<span>${opt.label}</span>`;
    pill.addEventListener('click', (ev) => {
      ev.stopPropagation();
      sound.unlock();
      session.dispatch({ type: 'set_tracked_weapon', weaponId: opt.weaponId });
      armoryUi.trackerPopoverOpen = false;
      sound.play('upgrade_pick', performance.now(), 0.76, 1.18, 40, 0);
      renderArmoryModal();
      renderLobby();
    });
    popoverGrid.appendChild(pill);
  }
  armoryTrackerPopover.appendChild(popoverGrid);

  safeboxTitle.textContent = `保险箱 ${camp.safeBoxSlots}/${camp.safeBoxMaxSlots} 格`;
  if (camp.safeBoxUpgradeCost === null) {
    btnArmorySafeboxUp.textContent = '已满 3/3';
    btnArmorySafeboxUp.disabled = true;
  } else {
    btnArmorySafeboxUp.textContent = `扩容至 ${camp.safeBoxSlots + 1} 格 (✦${camp.safeBoxUpgradeCost})`;
    btnArmorySafeboxUp.disabled = !camp.canUpgradeSafeBox;
  }

  const eqSlots: Array<{ label: string; item: GearItem | null }> = [
    { label: '主', item: loadout.primary },
    { label: '副', item: loadout.secondary },
    { label: '核', item: loadout.core },
  ];
  armoryEquippedSlots.innerHTML = '';
  for (const s of eqSlots) {
    const btn = document.createElement('button');
    btn.type = 'button';
    const isSelected = Boolean(s.item && armoryUi.selectedItemUid === s.item.uid);
    btn.className = `gear-card equipped-mark${s.item ? ` rarity-${s.item.rarity}` : ''}${isSelected ? ' selected' : ''}`;
    if (s.item) {
      const coreLine =
        s.item.category === 'core' && s.item.coreKind
          ? `<span class="gear-trait">${formatCompactCoreStat(s.item)}</span>`
          : '';
      btn.innerHTML = `
        <span class="gear-badge">${RARITY_META[s.item.rarity].shortLabel}</span>
        <span class="gear-eq-tag">${s.label}</span>
        <span class="gear-ico">${getGearIcon(s.item)}</span>
        <span class="gear-name">${s.item.name}</span>
        ${coreLine}
        <span class="gear-sub">战力 ${s.item.power}</span>
      `;
      btn.addEventListener('click', () => {
        sound.unlock();
        const prevUid = armoryUi.selectedItemUid;
        armoryUi.selectedItemUid = s.item!.uid;
        armoryUi.trackerPopoverOpen = false;
        if (prevUid !== s.item!.uid) {
          sound.play('upgrade_pick', performance.now(), 0.56, 1.15, 30, 0);
        }
        syncArmoryHeroWeapon(s.item!.category === 'weapon' && prevUid !== s.item!.uid);
        renderArmoryModal();
      });
    } else {
      btn.innerHTML = `
        <span class="gear-badge">${s.label}</span>
        <span class="gear-ico" style="opacity:0.25">${ICONS.crate}</span>
        <span class="gear-name" style="opacity:0.45">空槽</span>
        <span class="gear-sub">待装配</span>
      `;
      btn.disabled = true;
    }
    armoryEquippedSlots.appendChild(btn);
  }

  armoryMetaGrid.innerHTML = '';
  for (const item of camp.workshopItems) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `meta-tile${item.canBuy ? ' can-buy' : ''}${item.maxed ? ' is-max' : ''}`;
    btn.disabled = !item.canBuy;
    let pipsHtml = '';
    for (let i = 0; i < item.maxLevel; i++) {
      pipsHtml += `<i class="relic-pip${i < item.level ? ' filled' : ''}"></i>`;
    }
    btn.innerHTML = `
      <div class="relic-socket">${WORKSHOP_ICON_MAP[item.iconKey]}</div>
      <span class="meta-tile-name">${item.name}</span>
      <span class="meta-tile-desc">${item.description}</span>
      <div class="relic-pips">${pipsHtml}</div>
      <span class="relic-cta">${item.maxed ? '已满级' : `✦ ${item.cost}`}</span>
    `;
    btn.addEventListener('click', () => {
      sound.unlock();
      const res = session.dispatch({ type: 'upgrade_workshop', key: item.key });
      if (!res.ok) return;
      sound.play('upgrade_pick', performance.now(), 0.9, 1.0, 50, 0);
      renderer.triggerShowcaseSwap(world, 0x3df5b0);
      renderArmoryModal();
      renderLobby();
    });
    armoryMetaGrid.appendChild(btn);
  }

  armoryVaultGrid.innerHTML = '';
  const isVaultEmpty = camp.unequippedItems.length === 0;
  armoryVaultGrid.classList.toggle('is-empty', isVaultEmpty);
  if (isVaultEmpty) {
    armoryVaultGrid.innerHTML = `<div class="empty-slot-hint">暂无闲置装备 · 开启补给箱或撤离带回战利品</div>`;
  } else {
    for (const item of camp.unequippedItems) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isSelected = armoryUi.selectedItemUid === item.uid;
      btn.className = `gear-card rarity-${item.rarity}${isSelected ? ' selected' : ''}`;
      const coreLine =
        item.category === 'core' && item.coreKind
          ? `<span class="gear-trait">${formatCompactCoreStat(item)}</span>`
          : '';
      btn.innerHTML = `
        <span class="gear-badge">${RARITY_META[item.rarity].shortLabel}</span>
        <span class="gear-ico">${getGearIcon(item)}</span>
        <span class="gear-name">${item.name}</span>
        ${coreLine}
        <span class="gear-sub">${item.category === 'valuable' ? `古董 ✦${item.value}` : `战力 ${item.power}`}</span>
      `;
      btn.addEventListener('click', () => {
        sound.unlock();
        const prevUid = armoryUi.selectedItemUid;
        armoryUi.selectedItemUid = item.uid;
        armoryUi.trackerPopoverOpen = false;
        if (prevUid !== item.uid) {
          sound.play('upgrade_pick', performance.now(), 0.56, 1.12, 30, 0);
        }
        syncArmoryHeroWeapon(item.category === 'weapon' && prevUid !== item.uid);
        renderArmoryModal();
      });
      armoryVaultGrid.appendChild(btn);
    }
  }

  codexProgress.textContent = `${camp.codexUnlockedCount}/${camp.codexTotalCount}`;
  tabCodexAntiques.classList.toggle('active', armoryUi.codexSubTab === 'antiques');
  tabCodexAntiques.setAttribute('aria-selected', armoryUi.codexSubTab === 'antiques' ? 'true' : 'false');
  tabCodexWeapons.classList.toggle('active', armoryUi.codexSubTab === 'weapons');
  tabCodexWeapons.setAttribute('aria-selected', armoryUi.codexSubTab === 'weapons' ? 'true' : 'false');
  armoryCodexGrid.classList.toggle('hidden', armoryUi.codexSubTab !== 'antiques');
  armoryCodexWeaponsGrid.classList.toggle('hidden', armoryUi.codexSubTab !== 'weapons');

  armoryCodexGrid.innerHTML = '';
  for (const cx of camp.codexItems) {
    const card = document.createElement('div');
    card.className = `codex-card rarity-${cx.rarity}${cx.unlocked ? '' : ' locked'}`;
    const shortSource = formatShortCodexSource(cx.chapter, cx.sourceKind, cx.sourceHint);
    card.innerHTML = `
      <div class="codex-ico">${getGearIcon(cx.placeholderItem)}</div>
      <div class="codex-info">
        <strong>${cx.name}</strong>
        <span class="codex-badge">${cx.unlocked ? `✓ ✦${cx.baseDisplayValue}` : shortSource}</span>
      </div>
    `;
    armoryCodexGrid.appendChild(card);
  }

  armoryCodexWeaponsGrid.innerHTML = '';
  for (let i = 0; i < WEAPON_IDS.length; i++) {
    const wId = WEAPON_IDS[i]!;
    const wMeta = WEAPON_GEAR_META[wId];
    const owned = findBestOwnedWeaponInVault(wId);
    const isSel = armoryUi.codexPreviewWeaponId === wId;
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `codex-card codex-wpn-card${owned ? ` rarity-${owned.rarity}` : ' locked'}${isSel ? ' selected' : ''}`;
    card.innerHTML = `
      <div class="codex-ico">${STUDIO_ICONS.weapon[wId]}</div>
      <div class="codex-info">
        <strong>${wMeta.name}</strong>
        <span class="codex-badge">${owned ? `${RARITY_META[owned.rarity].shortLabel} · 战力 ${owned.power}` : `${wMeta.rangeLabel} · 未拥有`}</span>
      </div>
    `;
    card.addEventListener('click', () => {
      sound.unlock();
      armoryUi.codexPreviewWeaponId = wId;
      syncArmoryHeroWeapon(true, owned ? RARITY_META[owned.rarity].colorInt : 0x4df0e6);
      sound.play('upgrade_pick', performance.now(), 0.7, 1.16, 35, 0);
      renderArmoryModal();
    });
    armoryCodexWeaponsGrid.appendChild(card);
  }

  btnMergeAll.disabled = camp.mergeableGroups === 0;
  btnMergeAll.classList.toggle('has-action', camp.mergeableGroups > 0);
  btnMergeAll.innerHTML = `<span class="btn-mini-art">${STUDIO_ICONS.merge}</span><span>${camp.mergeableGroups > 0 ? `三合一 (${camp.mergeableGroups})` : '三合一'}</span>`;

  btnSellValuables.disabled = camp.valuableCount === 0;
  btnSellValuables.classList.toggle('has-action', camp.valuableCount > 0);
  btnSellValuables.innerHTML = `<span class="btn-mini-art">${STUDIO_ICONS.stardust}</span><span>${camp.valuableCount > 0 ? `卖古董 +${camp.valuableSellPreview}` : '卖古董'}</span>`;

  btnBuyCrate.disabled = !camp.canBuySupplyCrate;
  btnBuyCrate.classList.toggle('is-affordable', camp.canBuySupplyCrate);
  btnBuyCrate.innerHTML = `<span class="btn-mini-art">${STUDIO_ICONS.crate}</span><span>补给箱 ✦${camp.supplyCrateCost}</span>`;
}

function setArmoryTab(tab: ArmoryTabId): void {
  armoryUi.activeTab = tab;
  armoryUi.trackerPopoverOpen = false;
  tabArmoryGear.classList.toggle('active', tab === 'gear');
  tabArmoryWorkshop.classList.toggle('active', tab === 'workshop');
  tabArmoryCodex.classList.toggle('active', tab === 'codex');
  armoryPaneGear.classList.toggle('hidden', tab !== 'gear');
  armoryPaneWorkshop.classList.toggle('hidden', tab !== 'workshop');
  armoryPaneCodex.classList.toggle('hidden', tab !== 'codex');
  syncArmoryHeroWeapon(false);
  renderArmoryModal();
}

function setCodexSubTab(sub: CodexSubTabId): void {
  armoryUi.codexSubTab = sub;
  syncArmoryHeroWeapon(false);
  renderArmoryModal();
}

function resetToCampScene(): void {
  world = session.createPreviewWorld(20261129);
  renderer.rebuildWorld(world);
}

function hideAllWorldCallouts(): void {
  portalWorldTag.classList.add('hidden');
  descentWorldTag.classList.add('hidden');
  gateWorldTag.classList.add('hidden');
  routeWeaponTag.classList.add('hidden');
  routeTreasureTag.classList.add('hidden');
  vaultSealTag.classList.add('hidden');
  chestLockTag.classList.add('hidden');
}

function openArmoryModal(initialSelectedUid: string | null = null): void {
  sound.unlock();
  const camp = session.getCampViewModel();
  armoryOpen = true;
  armoryUi.activeTab = 'gear';
  armoryUi.codexSubTab = 'antiques';
  armoryUi.selectedItemUid = initialSelectedUid ?? camp.loadout.primary.uid;
  armoryUi.codexPreviewWeaponId = camp.loadout.primary.weaponId ?? 'pistol';
  armoryUi.trackerPopoverOpen = false;
  raidAppraisalOpen = false;
  startOverlay.classList.add('hidden');
  summaryModal.classList.add('hidden');
  floatingLayer.innerHTML = '';
  hideAllWorldCallouts();
  resetToCampScene();
  renderer.resetArmoryYaw();
  setArmoryTab('gear');
  armoryModal.classList.remove('hidden');
}

function closeArmoryModal(): void {
  cancelActiveInlineAd();
  armoryOpen = false;
  armoryUi.trackerPopoverOpen = false;
  const primaryWeaponId = session.getCampViewModel().loadout.primary.weaponId ?? 'pistol';
  armoryUi.codexPreviewWeaponId = primaryWeaponId;
  rewardRevealModal.classList.add('hidden');
  armoryModal.classList.add('hidden');
  if (!started) {
    resetToCampScene();
    world.setWeapon(primaryWeaponId);
    startOverlay.classList.remove('hidden');
    renderLobby();
  }
}

tabArmoryGear.addEventListener('click', () => setArmoryTab('gear'));
tabArmoryWorkshop.addEventListener('click', () => setArmoryTab('workshop'));
tabArmoryCodex.addEventListener('click', () => setArmoryTab('codex'));
tabCodexAntiques.addEventListener('click', () => setCodexSubTab('antiques'));
tabCodexWeapons.addEventListener('click', () => setCodexSubTab('weapons'));

btnTrackerToggle.addEventListener('click', (ev) => {
  ev.stopPropagation();
  sound.unlock();
  armoryUi.trackerPopoverOpen = !armoryUi.trackerPopoverOpen;
  renderArmoryModal();
});

document.addEventListener('pointerdown', (ev) => {
  if (!armoryOpen || !armoryUi.trackerPopoverOpen) return;
  const target = ev.target as HTMLElement | null;
  if (!target) return;
  if (target.closest('#armory-tracker-popover') || target.closest('#btn-tracker-toggle')) return;
  armoryUi.trackerPopoverOpen = false;
  renderArmoryModal();
});

btnEquipBest.addEventListener('click', () => {
  sound.unlock();
  const res = session.dispatch({ type: 'equip_best' });
  if (res.ok) {
    const camp = session.getCampViewModel();
    armoryUi.selectedItemUid = camp.loadout.primary.uid;
    armoryUi.codexPreviewWeaponId = camp.loadout.primary.weaponId ?? 'pistol';
    sound.play('upgrade_pick', performance.now(), 0.9, 1.15, 40, 0);
    resetToCampScene();
    renderArmoryModal();
    renderLobby();
    renderer.triggerShowcaseSwap(world, 0x3df5b0);
  }
});
btnDeployFromArmory.addEventListener('click', () => {
  sound.unlock();
  const primaryWeaponId = session.getCampViewModel().loadout.primary.weaponId ?? 'pistol';
  world.setWeapon(primaryWeaponId);
  startNewRaid();
});

// Interactive 360deg Touch/Mouse Hero Rotation on the Live 3D Armory Turntable!
let turntablePointerId: number | null = null;
let turntableLastX = 0;
armoryTurntableZone.addEventListener('pointerdown', (e) => {
  if ((e.target as HTMLElement).closest('button')) return;
  turntablePointerId = e.pointerId;
  turntableLastX = e.clientX;
  armoryTurntableZone.setPointerCapture(e.pointerId);
});
armoryTurntableZone.addEventListener('pointermove', (e) => {
  if (e.pointerId !== turntablePointerId) return;
  const dx = e.clientX - turntableLastX;
  turntableLastX = e.clientX;
  renderer.rotateArmoryHero(dx * 0.015);
});
const releaseTurntable = (e: PointerEvent): void => {
  if (e.pointerId === turntablePointerId) turntablePointerId = null;
};
armoryTurntableZone.addEventListener('pointerup', releaseTurntable);
armoryTurntableZone.addEventListener('pointercancel', releaseTurntable);

btnOpenArmory.addEventListener('click', () => openArmoryModal(null));
btnLobbyDust.addEventListener('click', () => openArmoryModal(null));
btnCloseArmory.addEventListener('click', closeArmoryModal);

btnArmorySafeboxUp.addEventListener('click', () => {
  sound.unlock();
  const res = session.dispatch({ type: 'upgrade_safebox' });
  if (!res.ok) return;
  sound.playHighlight('parry_chime', performance.now(), 0);
  renderer.triggerShowcaseSwap(world, 0x3df5b0);
  renderArmoryModal();
  renderLobby();
});

btnMergeAll.addEventListener('click', () => {
  sound.unlock();
  const res = session.dispatch({ type: 'merge_all' });
  const outcome = res.mergeOutcome;
  if (res.ok && outcome && outcome.mergedCount > 0 && outcome.topCreated) {
    audioBackend.playStudioFanfare(0.75);
    renderArmoryModal();
    renderLobby();
    resetToCampScene();
    const top = outcome.topCreated;
    renderer.triggerShowcaseSwap(world, RARITY_META[top.rarity].colorInt);
    openRewardReveal(
      '三合一锻造成功',
      `成功合成 ${outcome.mergedCount} 件高阶装备！`,
      outcome.created,
      outcome.alreadyEquipped ? '已自动同步升阶穿戴槽位，战力即刻生效！' : '新锻造高阶装备已入库，可立即穿戴或继续合成',
      outcome.alreadyEquipped ? null : top,
      outcome.alreadyEquipped ? '确认 · 已升阶穿戴' : '收入仓库',
    );
  }
});

btnSellValuables.addEventListener('click', () => {
  sound.unlock();
  const res = session.dispatch({ type: 'sell_all_valuables' });
  const outcome = res.sellOutcome;
  if (res.ok && outcome && outcome.soldCount > 0) {
    sound.play('upgrade_pick', performance.now(), 0.9, 1.25, 40, 0);
    renderer.triggerShowcaseSwap(world, 0xffe066);
    renderArmoryModal();
    renderLobby();
    openRewardReveal(
      '古董变现入账',
      `出售 ${outcome.soldCount} 件古董 · +✦${outcome.stardustEarned}`,
      [],
      `当前星尘余额：✦${session.getVault().stardustBank}（已点亮图鉴永久保留）`,
      null,
    );
  }
});

btnBuyCrate.addEventListener('click', () => {
  sound.unlock();
  const res = session.dispatch({ type: 'buy_supply_crate' });
  const outcome = res.crateOutcome;
  if (!res.ok || !outcome) return;
  const rolled = outcome.item;
  armoryUi.selectedItemUid = rolled.uid;
  armoryUi.trackerPopoverOpen = false;
  const rm = RARITY_META[rolled.rarity];
  if (rolled.rarity === 'epic' || rolled.rarity === 'legendary') {
    audioBackend.playStudioFanfare(0.75);
  } else {
    sound.playHighlight('parry_chime', performance.now(), 0);
  }
  syncArmoryHeroWeapon(true, rm.colorInt);
  renderArmoryModal();
  renderLobby();

  openRewardReveal(
    '星穹补给箱开启',
    `获得 [${rm.label}] ${rolled.name}`,
    [rolled],
    outcome.powerDelta > 0
      ? `比当前槽位高 +${outcome.powerDelta} 战力（总战力 ${outcome.prevPower} → ${outcome.prevPower + outcome.powerDelta}）`
      : '已收录至永久仓库，凑齐 3 件同款同品质可三合一升阶！',
    rolled.category !== 'valuable' ? rolled : null,
  );
});

// === Raid Bag Quick Drawer (Separated Weapon Trial vs Safe-Box Lock!) ===
function renderRaidBagDrawer(): void {
  const vm = world.getHudViewModel();
  bagSafeCap.textContent = `${vm.safeBox.length}/${vm.safeBoxSlots} · 保底 ✦${vm.safeBoxValue}`;
  bagPackCap.textContent = `${vm.backpack.length}/${vm.backpackMaxSlots} · 在险 ✦${vm.atRiskBagValue}`;

  const renderList = (container: HTMLElement, list: GearItem[], isSafe: boolean): void => {
    container.innerHTML = '';
    if (list.length === 0) {
      container.innerHTML = `<div class="empty-slot-hint">${isSafe ? '捡到高价值战利品会自动锁入保险箱' : '普通背包暂无战利品'}</div>`;
      return;
    }
    for (const item of list) {
      const pinned = world.player.pinnedSafeUids.includes(item.uid);
      const isActiveWpn = item.category === 'weapon' && item.weaponId === world.player.weapon;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `gear-card rarity-${item.rarity}`;
      const lockBadge = pinned
        ? `<span class="gear-eq-tag">锁保</span>`
        : isSafe
          ? `<span class="gear-eq-tag auto-safe">自动保</span>`
          : '';
      const trialHtml =
        item.category === 'weapon'
          ? `<span class="trial-pill${isActiveWpn ? ' active-wpn' : ''}" data-trial-uid="${item.uid}">${isActiveWpn ? '执握中' : '试用枪'}</span>`
          : '';
      card.innerHTML = `
        <span class="gear-badge">${RARITY_META[item.rarity].shortLabel}</span>
        ${lockBadge}
        <span class="gear-ico">${getGearIcon(item)}</span>
        <span class="gear-name">${item.name}</span>
        <span class="gear-sub">✦${item.value}</span>
        ${trialHtml}
      `;
      card.addEventListener('click', (ev) => {
        sound.unlock();
        const trialBtn = (ev.target as HTMLElement).closest('[data-trial-uid]');
        if (trialBtn && item.category === 'weapon') {
          ev.stopPropagation();
          world.fieldEquipLootedWeapon(item.uid);
          sound.play('upgrade_pick', performance.now(), 0.82, 1.22, 40, 0);
          renderRaidBagDrawer();
          updateHud();
          return;
        }
        world.togglePinSafeItem(item.uid);
        sound.play('upgrade_pick', performance.now(), 0.72, 1.08, 40, 0);
        renderRaidBagDrawer();
        updateHud();
      });
      container.appendChild(card);
    }
  };
  renderList(raidSafeGrid, vm.safeBox, true);
  renderList(raidPackGrid, vm.backpack, false);
}

btnRaidBag.addEventListener('click', () => {
  if (!started) return;
  raidBagOpen = !raidBagOpen;
  raidBagModal.classList.toggle('hidden', !raidBagOpen);
  if (raidBagOpen) renderRaidBagDrawer();
});

btnCloseRaidBag.addEventListener('click', () => {
  raidBagOpen = false;
  raidBagModal.classList.add('hidden');
});

// De-Cluttered Pooled Edge Indicators (Emerald Extraction Portal / Bridge / Chest / Boss)
const CHEVRON_SVG = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L20.5 20L12 15.2L3.5 20Z"/></svg>`;
const edgeArrowPool: HTMLDivElement[] = [];
for (let i = 0; i < 4; i++) {
  const div = document.createElement('div');
  div.className = 'edge-arrow hidden';
  div.innerHTML = CHEVRON_SVG;
  edgeIndicatorsEl.appendChild(div);
  edgeArrowPool.push(div);
}

let portalTagNearTopCenter = false;

interface PlacedCalloutBox {
  cx: number;
  cy: number;
  hw: number;
  hh: number;
}
const placedCalloutBoxes: PlacedCalloutBox[] = [];

function placeWorldCallout(
  el: HTMLElement,
  wx: number,
  wy: number,
  wz: number,
  estHalfW: number,
  estHalfH = 14,
  hasBoss = false,
): boolean {
  const scr = renderer.projectToScreen(wx, wy, wz);
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (!scr.visible || scr.x < 34 || scr.x > w - 34 || scr.y < 14 || scr.y > h - 22) {
    el.classList.add('hidden');
    return false;
  }

  let x = Math.max(estHalfW + 12, Math.min(w - estHalfW - 12, scr.x));
  let y = Math.max(54 + estHalfH, Math.min(h - 44, scr.y));

  // Strictly avoid Top-Left .hud-tl (.vital-chip + #hud-objective)
  if (x - estHalfW < 262 && y - estHalfH * 2 < 108) {
    y = Math.max(y, 110 + estHalfH * 2);
  }
  // Strictly avoid Top-Right .hud-tr (#btn-raid-bag + stardust + circle buttons)
  if (x + estHalfW > w - 344 && y - estHalfH * 2 < 60) {
    y = Math.max(y, 62 + estHalfH * 2);
  }
  // Strictly avoid expanded Top-Right #minimap-panel
  if (minimapVisible && x + estHalfW > w - 126 && y - estHalfH * 2 < 186) {
    x = Math.min(x, w - 128 - estHalfW);
  }
  // Strictly avoid Top-Center #boss-bar-wrap / #extract-banner / #loot-toast
  const topCenterBusy =
    hasBoss || !extractBanner.classList.contains('hidden') || !lootToast.classList.contains('hidden');
  if (Math.abs(x - w * 0.5) < 168 + estHalfW * 0.5 && y - estHalfH * 2 < 108) {
    if (topCenterBusy) {
      y = Math.max(y, 112 + estHalfH * 2);
    } else {
      portalTagNearTopCenter = true;
    }
  }
  // Strictly avoid Bottom-Right .thumb-arc action buttons
  if (x + estHalfW > w - 204 && y > h - 182) {
    y = Math.min(y, h - 184);
  }

  // De-overlap against higher-priority world callouts already placed this frame
  for (let pass = 0; pass < 3; pass++) {
    let collided = false;
    for (let i = 0; i < placedCalloutBoxes.length; i++) {
      const b = placedCalloutBoxes[i]!;
      const overlapX = Math.abs(x - b.cx) < estHalfW + b.hw + 8;
      const overlapY = Math.abs(y - estHalfH - (b.cy - b.hh)) < estHalfH + b.hh + 5;
      if (overlapX && overlapY) {
        collided = true;
        const pushDown = b.cy + estHalfH * 2 + 6;
        const pushUp = b.cy - b.hh * 2 - 6;
        if (pushDown <= h - 46) {
          y = pushDown;
        } else if (pushUp >= 62 + estHalfH) {
          y = pushUp;
        } else {
          el.classList.add('hidden');
          return false;
        }
      }
    }
    if (!collided) break;
  }

  if (y < 52 + estHalfH || y > h - 38) {
    el.classList.add('hidden');
    return false;
  }

  placedCalloutBoxes.push({ cx: x, cy: y, hw: estHalfW, hh: estHalfH });
  el.classList.remove('hidden');
  el.style.left = `${x.toFixed(1)}px`;
  el.style.top = `${y.toFixed(1)}px`;
  return true;
}

function updatePortalWorldTag(): void {
  portalTagNearTopCenter = false;
  placedCalloutBoxes.length = 0;
  if (
    !started ||
    raidBagOpen ||
    raidAppraisalOpen ||
    armoryOpen ||
    (world.phase !== 'combat' && world.phase !== 'bridge_open')
  ) {
    hideAllWorldCallouts();
    return;
  }

  const vm = world.getHudViewModel();
  const hasBoss = vm.bossMaxHp > 0 && (vm.phase === 'combat' || vm.phase === 'bridge_open');

  // 1. Priority #1: Active Chest 1.2s/1.4s Lockpick Channeling Tag
  if (vm.lockpickingChest) {
    const lc = vm.lockpickingChest;
    chestLockTxt.textContent = `🔑 撬锁开启中 · ${lc.remainingSeconds.toFixed(1)}s`;
    chestLockFill.style.width = `${Math.round(lc.progress * 100)}%`;
    placeWorldCallout(chestLockTag, lc.x, 1.48, lc.z, 76, 18, hasBoss);
  } else {
    chestLockTag.classList.add('hidden');
  }

  // 2. Priority #2: Outer-Flank Side Vault Seal Countdown / Raised Bridge Callout
  if (vm.vaultSealStatus) {
    const vs = vm.vaultSealStatus;
    const distToSeal = Math.hypot(world.player.x - vs.x, world.player.z - vs.z);
    if (vs.state === 'countdown') {
      vaultSealTag.className = 'vault-world-tag';
      vaultSealTag.textContent = `🔓 击破秘宝锁柱升桥 · ${Math.ceil(vs.secondsLeft)}s`;
      placeWorldCallout(vaultSealTag, vs.x, 2.35, vs.z, 92, 13, hasBoss);
    } else if (vs.state === 'unlocked' && !vm.isOnSideVault && distToSeal < 26) {
      vaultSealTag.className = 'vault-world-tag unlocked';
      vaultSealTag.textContent = '✨ 秘宝短桥已升起 · 登台开大金匣';
      placeWorldCallout(vaultSealTag, vs.x, 1.85, vs.z, 98, 13, hasBoss);
    } else if (vs.state === 'expired' && distToSeal < 11) {
      vaultSealTag.className = 'vault-world-tag expired';
      vaultSealTag.textContent = '🔒 秘宝锁柱超时已封死';
      placeWorldCallout(vaultSealTag, vs.x, 1.9, vs.z, 78, 13, hasBoss);
    } else {
      vaultSealTag.classList.add('hidden');
    }
  } else {
    vaultSealTag.classList.add('hidden');
  }

  const activeZone = world.getActiveZone();
  const portal = activeZone.portal;
  const inCircleChanneling =
    world.extractingPortalZoneId === activeZone.zoneId && vm.extractionInCircle && world.extractionTimer > 0.02;

  // 3. Green Extraction Portal World Tag (Stage 1 disabled; Stage 2/3 12s holdout; Stage 4 2.2s safe extract)
  if (!portal.enabled || !portal.active || inCircleChanneling) {
    portalWorldTag.classList.add('hidden');
  } else {
    const holdoutPaused = portal.stageIndex < 4 && world.extractionTimer > 0.05;
    portalWorldTag.classList.toggle('channeling', holdoutPaused);
    portalWorldTag.textContent =
      portal.stageIndex === 4
        ? '🟢 归航绿门 · 100%安全归仓'
        : holdoutPaused
          ? `警报守点撤离 · 速回圈内 ${vm.extractionSecondsLeft.toFixed(1)}s`
          : '绿光撤离信标 · 入圈坚守12秒';
    placeWorldCallout(portalWorldTag, portal.x, 1.05, portal.z, 96, 13, hasBoss);
  }

  // 4. Stage 4 Right Red Abyss-Descent Portal World Tag
  const descentPortal = activeZone.descentPortal;
  if (!descentPortal || !descentPortal.enabled || !descentPortal.active || vm.descending) {
    descentWorldTag.classList.add('hidden');
  } else {
    descentWorldTag.textContent = `🔴 深潜 D${vm.depthTier + 1} · 携技再战/高爆紫装`;
    placeWorldCallout(descentWorldTag, descentPortal.x, 1.05, descentPortal.z, 102, 13, hasBoss);
  }

  // 5. Left Weapon vs Right Treasure Dual-Bridge Signpost Callouts
  let showedRouteCallout = false;
  let wCalloutPlaced = false;
  let tCalloutPlaced = false;
  for (let i = 0; i < vm.routeCallouts.length; i++) {
    const rc = vm.routeCallouts[i]!;
    const dist = Math.hypot(world.player.x - rc.x, world.player.z - rc.z);
    const el = rc.routeKind === 'weapon' ? routeWeaponTag : routeTreasureTag;
    if (rc.sealedByChoice) {
      if (dist > 22) continue;
      el.className = 'route-world-tag sealed';
      el.textContent = rc.routeKind === 'weapon' ? '🔒 军械桥已封闸' : '🔒 秘窖桥已封闸';
      if (placeWorldCallout(el, rc.x, 2.25, rc.z, 68, 13, hasBoss)) {
        showedRouteCallout = true;
        if (rc.routeKind === 'weapon') wCalloutPlaced = true;
        else tCalloutPlaced = true;
      }
    } else if (rc.unlocked) {
      el.className = `route-world-tag ${rc.routeKind}`;
      el.textContent = rc.label;
      if (placeWorldCallout(el, rc.x, 2.35, rc.z, 108, 13, hasBoss)) {
        showedRouteCallout = true;
        if (rc.routeKind === 'weapon') wCalloutPlaced = true;
        else tCalloutPlaced = true;
      }
    } else if (dist < 20) {
      el.className = `route-world-tag ${rc.routeKind} locked-preview`;
      el.textContent =
        rc.routeKind === 'weapon'
          ? `⚔ 军械桥 · 清敌解封 (剩${vm.enemiesRemaining}敌)`
          : `🏺 秘窖桥 · 清敌解封 (剩${vm.enemiesRemaining}敌)`;
      if (placeWorldCallout(el, rc.x, 2.35, rc.z, 98, 13, hasBoss)) {
        showedRouteCallout = true;
        if (rc.routeKind === 'weapon') wCalloutPlaced = true;
        else tCalloutPlaced = true;
      }
    }
  }
  if (!wCalloutPlaced) routeWeaponTag.classList.add('hidden');
  if (!tCalloutPlaced) routeTreasureTag.classList.add('hidden');

  // 6. Locked Single-Bridge Gate Tag (Stage 3 -> Boss Citadel, when dual route tags aren't already covering it)
  if (!showedRouteCallout && vm.lockedGateWorldPos) {
    gateWorldTag.textContent = `清敌解封石桥 · 剩 ${vm.enemiesRemaining} 敌`;
    placeWorldCallout(
      gateWorldTag,
      vm.lockedGateWorldPos.x,
      2.35,
      vm.lockedGateWorldPos.z,
      86,
      13,
      hasBoss,
    );
  } else {
    gateWorldTag.classList.add('hidden');
  }
}

function updateEdgeIndicators(): void {
  updatePortalWorldTag();
  if (
    !started ||
    raidBagOpen ||
    raidAppraisalOpen ||
    (world.phase !== 'combat' && world.phase !== 'bridge_open')
  ) {
    for (let i = 0; i < edgeArrowPool.length; i++) edgeArrowPool[i]!.classList.add('hidden');
    return;
  }

  const w = window.innerWidth;
  const h = window.innerHeight;
  const bossActive = world.enemies.some((e) => e.alive && e.kind === 'boss');
  const padX = 28;
  const padTop = bossActive ? 82 : 62;
  const padBottom = 32;
  const cx = w * 0.5;
  const cy = h * 0.5;

  const targets: Array<{ wx: number; wz: number; cls: string; prio: number }> = [];

  const activeZone = world.getActiveZone();
  if (activeZone.portal.enabled && activeZone.portal.active) {
    targets.push({
      wx: activeZone.portal.x,
      wz: activeZone.portal.z,
      cls: 'portal',
      prio: 0,
    });
  }
  if (activeZone.descentPortal && activeZone.descentPortal.enabled && activeZone.descentPortal.active) {
    targets.push({
      wx: activeZone.descentPortal.x,
      wz: activeZone.descentPortal.z,
      cls: 'descent',
      prio: 0.4,
    });
  }

  if (world.phase === 'bridge_open') {
    for (let i = 0; i < world.map.bridges.length; i++) {
      const b = world.map.bridges[i]!;
      if (b.fromZoneId !== world.mainZoneId || b.routeKind === 'side_vault') continue;
      if (!isBridgePassable(world.map, b, world.unlockedStage)) continue;
      targets.push({
        wx: b.x1 + (b.x2 - b.x1) * 0.35,
        wz: b.z1 + (b.z2 - b.z1) * 0.35,
        cls: b.routeKind === 'treasure' ? 'bridge-treasure' : 'bridge',
        prio: b.routeKind === 'weapon' ? 1.0 : 1.05,
      });
    }
  }

  // Cap chest arrows to max 1 during Boss fight so Boss arena stays visually crisp!
  let chestCount = 0;
  for (let i = 0; i < world.pickups.length; i++) {
    const pk = world.pickups[i]!;
    if (!pk.alive) continue;
    if (pk.zoneId !== undefined && !isZoneWalkable(world.map.zones[pk.zoneId]!, world.unlockedStage)) continue;
    if (pk.kind === 'chest' || (pk.kind === 'loot' && (pk.rarity === 'epic' || pk.rarity === 'legendary'))) {
      if (bossActive && chestCount >= 1) continue;
      chestCount++;
      targets.push({ wx: pk.x, wz: pk.z, cls: 'chest', prio: pk.chestVariant === 'side_vault' ? 0.8 : 2 });
    }
  }

  if (world.phase === 'combat') {
    const px = world.player.x;
    const pz = world.player.z;
    const aliveList = world.enemies.filter((e) => e.alive && !e.falling);
    const showAllFinalEnemies = !bossActive && aliveList.length <= 3;
    for (let i = 0; i < aliveList.length; i++) {
      const e = aliveList[i]!;
      if (e.kind === 'boss') {
        targets.push({ wx: e.x, wz: e.z, cls: 'boss', prio: 1.5 });
      } else if (showAllFinalEnemies) {
        targets.push({ wx: e.x, wz: e.z, cls: 'enemy', prio: 2.5 + Math.hypot(e.x - px, e.z - pz) * 0.01 });
      } else if (e.kind === 'sniper' && e.telegraphTimer > 0 && !bossActive) {
        targets.push({ wx: e.x, wz: e.z, cls: 'sniper', prio: 3 + Math.hypot(e.x - px, e.z - pz) * 0.01 });
      }
    }
  }
  targets.sort((a, b) => a.prio - b.prio);

  const placed: Array<{ x: number; y: number }> = [];
  let used = 0;
  const pxNow = world.player.x;
  const pzNow = world.player.z;
  const hasCentralPit = activeZone.shape === 'twin_fortress' || activeZone.shape === 'ring';

  for (let i = 0; i < targets.length && used < edgeArrowPool.length; i++) {
    const t = targets[i]!;
    const s = renderer.projectToScreen(t.wx, 0.8, t.wz);
    const onScreen = s.visible && s.x >= padX && s.x <= w - padX && s.y >= padTop && s.y <= h - padBottom;
    if (onScreen) continue;

    // Pit-Aware Tangent Guidance: if straight path crosses Island 2/3 central pit, guide around the walkable ring!
    let guideWx = t.wx;
    let guideWz = t.wz;
    if (hasCentralPit && getZoneAt(world.map, pxNow, pzNow)?.zoneId === activeZone.zoneId) {
      const midX = (pxNow + t.wx) * 0.5;
      const midZ = (pzNow + t.wz) * 0.5;
      if (getZoneSDF(activeZone, midX, midZ) < 0.35) {
        const pAng = Math.atan2(pzNow - activeZone.cz, pxNow - activeZone.cx);
        const tAng = Math.atan2(t.wz - activeZone.cz, t.wx - activeZone.cx);
        let diff = tAng - pAng;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const stepAng = pAng + (diff >= 0 ? 0.95 : -0.95);
        const safeR = activeZone.shape === 'ring' ? (activeZone.radius + activeZone.holeRadius) * 0.5 : 14.5;
        guideWx = activeZone.cx + Math.cos(stepAng) * safeR;
        guideWz = activeZone.cz + Math.sin(stepAng) * safeR;
      }
    }
    const gs = guideWx === t.wx && guideWz === t.wz ? s : renderer.projectToScreen(guideWx, 0.8, guideWz);

    let dx = gs.x - cx;
    let dy = gs.y - cy;
    if (!gs.visible) {
      dx = -dx;
      dy = -dy;
    }
    const scale = Math.max(
      Math.abs(dx) / Math.max(1, cx - padX),
      dy < 0 ? Math.abs(dy) / Math.max(1, cy - padTop) : Math.abs(dy) / Math.max(1, h - padBottom - cy),
      1,
    );
    let ex = cx + dx / scale;
    let ey = cy + dy / scale;

    // Keep arrows cleanly clear of top-center Boss HP / Zone Toast / Extraction banners and bottom-center FTUE banner
    const topCenterOccupied =
      bossActive || !zoneToast.classList.contains('hidden') || !extractBanner.classList.contains('hidden');
    if (topCenterOccupied && ey < 86 && ex > w * 0.25 && ex < w * 0.75) {
      ey = 88;
    }
    if (!ftueBanner.classList.contains('hidden') && ey > h - 54 && ex > w * 0.18 && ex < w * 0.82) {
      ey = h - 58;
    }
    if (ex > w - 190 && ey > h - 185) {
      ey = h - 190;
    }
    let tooClose = false;
    for (const prev of placed) {
      if (Math.hypot(ex - prev.x, ey - prev.y) < 34) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    placed.push({ x: ex, y: ey });

    const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    const el = edgeArrowPool[used++]!;
    el.className = `edge-arrow ${t.cls}`;
    el.style.left = `${ex}px`;
    el.style.top = `${ey}px`;
    el.style.transform = `rotate(${angleDeg.toFixed(1)}deg)`;
  }

  for (let i = used; i < edgeArrowPool.length; i++) {
    edgeArrowPool[i]!.classList.add('hidden');
  }
}

function drawMinimap(): void {
  if (!minimapVisible) return;
  const ctx = minimapCtx;
  const W = minimapCanvas.width;
  const H = minimapCanvas.height;
  ctx.clearRect(0, 0, W, H);

  // Auto-frame all 4 islands cleanly with centered margins
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const z of world.map.zones) {
    const rx = z.shape === 'twin_fortress' ? z.halfW : z.radius;
    const rz = z.shape === 'twin_fortress' ? z.halfD : z.radius;
    minX = Math.min(minX, z.cx - rx);
    maxX = Math.max(maxX, z.cx + rx);
    minZ = Math.min(minZ, z.cz - rz);
    maxZ = Math.max(maxZ, z.cz + rz);
  }
  const pad = 15;
  const spanX = Math.max(1, maxX - minX);
  const spanZ = Math.max(1, maxZ - minZ);
  const scale = Math.min((W - pad * 2) / spanX, (H - pad * 2) / spanZ);
  const offX = (W - spanX * scale) * 0.5 - minX * scale;
  const offY = (H - spanZ * scale) * 0.5 - minZ * scale;
  const toX = (wx: number): number => offX + wx * scale;
  const toY = (wz: number): number => offY + wz * scale;

  // Subtle Celestial Astrolabe Radar Polar Rings
  ctx.save();
  ctx.strokeStyle = 'rgba(245, 198, 118, 0.10)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(W * 0.5, H * 0.5, W * 0.38, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(W * 0.5, H * 0.5, W * 0.22, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Draw Bridges (Weapon cyan, Treasure gold, Boss emerald, Sunken/Unlocked Side-Vault violet, Sealed dashed + red gate)
  for (const b of world.map.bridges) {
    const passable = isBridgePassable(world.map, b, world.unlockedStage);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(b.routeKind === 'side_vault' ? 3.2 : 4.2, b.halfWidth * 2 * scale);

    if (b.sealedByChoice) {
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = 'rgba(130, 144, 172, 0.34)';
      ctx.beginPath();
      ctx.moveTo(toX(b.x1), toY(b.z1));
      ctx.lineTo(toX(b.x2), toY(b.z2));
      ctx.stroke();
      ctx.setLineDash([]);
      // Red seal bar across gate
      const gx = toX(b.gateX);
      const gy = toY(b.gateZ);
      const nx = Math.cos(b.gateAngle) * 4.4;
      const ny = Math.sin(b.gateAngle) * 4.4;
      ctx.strokeStyle = '#ff4c6a';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(gx - nx, gy - ny);
      ctx.lineTo(gx + nx, gy + ny);
      ctx.stroke();
    } else if (b.routeKind === 'side_vault') {
      const parentZone = world.map.zones[b.fromZoneId];
      if (parentZone?.lockedByChoice) {
        ctx.restore();
        continue;
      }
      if (!passable) {
        ctx.setLineDash([2.5, 2.5]);
        ctx.strokeStyle = 'rgba(198, 134, 255, 0.36)';
      } else {
        ctx.strokeStyle = 'rgba(218, 156, 255, 0.94)';
      }
      ctx.beginPath();
      ctx.moveTo(toX(b.x1), toY(b.z1));
      ctx.lineTo(toX(b.x2), toY(b.z2));
      ctx.stroke();
    } else {
      if (passable) {
        ctx.strokeStyle =
          b.routeKind === 'weapon'
            ? 'rgba(77, 240, 230, 0.92)'
            : b.routeKind === 'treasure'
              ? 'rgba(255, 198, 88, 0.92)'
              : 'rgba(61, 245, 176, 0.90)';
      } else {
        ctx.strokeStyle =
          b.routeKind === 'weapon'
            ? 'rgba(77, 200, 230, 0.34)'
            : b.routeKind === 'treasure'
              ? 'rgba(245, 182, 72, 0.34)'
              : 'rgba(255, 76, 106, 0.40)';
      }
      ctx.beginPath();
      ctx.moveTo(toX(b.x1), toY(b.z1));
      ctx.lineTo(toX(b.x2), toY(b.z2));
      ctx.stroke();
      if (!passable) {
        const gx = toX(b.gateX);
        const gy = toY(b.gateZ);
        ctx.strokeStyle = '#ff4c6a';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(gx, gy, 2.8, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Draw All Diamond Nodes & Outer-Flank Side Vault Platforms
  for (const z of world.map.zones) {
    if (z.isSideVault && z.parentZoneId !== undefined && world.map.zones[z.parentZoneId]?.lockedByChoice) {
      continue;
    }
    const unlocked = isZoneWalkable(z, world.unlockedStage);
    const isCurrent = world.activeZoneId === z.zoneId;
    if (z.lockedByChoice) {
      ctx.fillStyle = 'rgba(72, 84, 110, 0.10)';
      ctx.strokeStyle = 'rgba(128, 142, 172, 0.22)';
    } else if (z.isSideVault) {
      ctx.fillStyle = unlocked ? 'rgba(198, 134, 255, 0.28)' : 'rgba(162, 110, 224, 0.14)';
      ctx.strokeStyle = unlocked ? '#dfb0ff' : 'rgba(198, 134, 255, 0.45)';
    } else {
      ctx.fillStyle = z.cleared
        ? 'rgba(61, 245, 176, 0.24)'
        : isCurrent
          ? 'rgba(245, 198, 118, 0.30)'
          : unlocked
            ? 'rgba(130, 185, 220, 0.22)'
            : 'rgba(110, 128, 165, 0.14)';
      ctx.strokeStyle = z.cleared
        ? '#3df5b0'
        : isCurrent
          ? '#ffe08a'
          : unlocked
            ? z.routeKind === 'weapon'
              ? '#5cebe2'
              : z.routeKind === 'treasure'
                ? '#ffc864'
                : '#7ec8e3'
            : 'rgba(160, 175, 205, 0.32)';
    }
    ctx.lineWidth = isCurrent ? 2.0 : 1.25;
    const cx = toX(z.cx);
    const cy = toY(z.cz);
    if (z.shape === 'twin_fortress') {
      const rw = z.halfW * 2 * scale;
      const rh = z.halfD * 2 * scale;
      ctx.fillRect(cx - rw * 0.5, cy - rh * 0.5, rw, rh);
      ctx.strokeRect(cx - rw * 0.5, cy - rh * 0.5, rw, rh);
      const hw = z.holeHalfW * 2 * scale;
      const hh = z.holeHalfD * 2 * scale;
      ctx.fillStyle = '#070b16';
      ctx.fillRect(cx - hw * 0.5, cy - hh * 0.5, hw, hh);
      ctx.strokeStyle = z.lockedByChoice ? 'rgba(140, 150, 175, 0.25)' : 'rgba(255, 140, 66, 0.78)';
      ctx.lineWidth = 1.3;
      ctx.strokeRect(cx - hw * 0.5, cy - hh * 0.5, hw, hh);
    } else if (z.shape === 'ring') {
      ctx.beginPath();
      ctx.arc(cx, cy, z.radius * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#070b16';
      ctx.beginPath();
      ctx.arc(cx, cy, z.holeRadius * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = z.lockedByChoice ? 'rgba(140, 150, 175, 0.25)' : 'rgba(77, 240, 230, 0.78)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(cx, cy, z.radius * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Extraction Portal Diamond Marker (skipped on Stage 1 / locked branches)
    if (z.portal.enabled && !z.lockedByChoice) {
      const px = toX(z.portal.x);
      const py = toY(z.portal.z);
      const pr = z.portal.active ? 4.8 : 2.5;
      ctx.fillStyle = z.portal.active ? '#3df5b0' : 'rgba(61, 245, 176, 0.34)';
      ctx.beginPath();
      ctx.moveTo(px, py - pr);
      ctx.lineTo(px + pr, py);
      ctx.lineTo(px, py + pr);
      ctx.lineTo(px - pr, py);
      ctx.closePath();
      ctx.fill();
    }

    // Stage 4 Red Abyss-Descent Portal Diamond Marker
    if (z.descentPortal && z.descentPortal.enabled) {
      const dxp = toX(z.descentPortal.x);
      const dyp = toY(z.descentPortal.z);
      const dr = z.descentPortal.active ? 4.8 : 2.5;
      ctx.fillStyle = z.descentPortal.active ? '#ff4571' : 'rgba(255, 69, 113, 0.36)';
      ctx.beginPath();
      ctx.moveTo(dxp, dyp - dr);
      ctx.lineTo(dxp + dr, dyp);
      ctx.lineTo(dxp, dyp + dr);
      ctx.lineTo(dxp - dr, dyp);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Active Vault Seal Monolith Marker (purple diamond)
  for (const pr of world.props) {
    if (!pr.alive || pr.kind !== 'vault_seal' || pr.sealExpired) continue;
    if (pr.zoneId !== undefined && world.map.zones[pr.zoneId]?.lockedByChoice) continue;
    const sx = toX(pr.x);
    const sy = toY(pr.z);
    ctx.fillStyle = '#d98bff';
    ctx.beginPath();
    ctx.moveTo(sx, sy - 3.6);
    ctx.lineTo(sx + 3.6, sy);
    ctx.lineTo(sx, sy + 3.6);
    ctx.lineTo(sx - 3.6, sy);
    ctx.closePath();
    ctx.fill();
  }

  // Unopened Supply & Side-Vault Grand Chests
  for (const pk of world.pickups) {
    if (!pk.alive || pk.kind !== 'chest') continue;
    if (pk.zoneId !== undefined && world.map.zones[pk.zoneId]?.lockedByChoice) continue;
    const kx = toX(pk.x);
    const ky = toY(pk.z);
    if (pk.chestVariant === 'side_vault') {
      ctx.fillStyle = '#ffe57f';
      ctx.strokeStyle = '#c87dff';
      ctx.lineWidth = 1.2;
      ctx.fillRect(kx - 2.8, ky - 2.8, 5.6, 5.6);
      ctx.strokeRect(kx - 2.8, ky - 2.8, 5.6, 5.6);
    } else {
      ctx.fillStyle = '#ffe066';
      ctx.fillRect(kx - 2, ky - 2, 4, 4);
    }
  }

  // Enemies & Sovereign Boss
  for (const e of world.enemies) {
    if (!e.alive || e.falling) continue;
    const ex = toX(e.x);
    const ey = toY(e.z);
    ctx.fillStyle = e.kind === 'boss' ? '#ffe066' : '#ff4571';
    ctx.beginPath();
    ctx.arc(ex, ey, e.kind === 'boss' ? 5.2 : 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Player Directional Chevron
  const hx = toX(world.player.x);
  const hy = toY(world.player.z);
  const ang = Math.atan2(world.player.aimZ, world.player.aimX);
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(ang);
  ctx.fillStyle = 'rgba(77, 240, 230, 0.18)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, 14, -0.45, 0.45);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#64fff6';
  ctx.strokeStyle = '#07101e';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(5.8, 0);
  ctx.lineTo(-4.2, 4.0);
  ctx.lineTo(-2.2, 0);
  ctx.lineTo(-4.2, -4.0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// === Brawl-Stars Dual-Mode Touch + Desktop Input Isolation ===
type InputMode = 'kbm' | 'touch';
let inputMode: InputMode =
  'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 960 ? 'touch' : 'kbm';

const keys = new Set<string>();
let mouseClientX = window.innerWidth * 0.65;
let mouseClientY = window.innerHeight * 0.45;
let mouseLeftDown = false;

let instantDashQueued = false;
let queuedDashDirX: number | undefined;
let queuedDashDirZ: number | undefined;

let tacticalQueued = false;
let queuedGrenadeTargetX: number | undefined;
let queuedGrenadeTargetZ: number | undefined;

// Left Move Joystick State
let leftPointerId: number | null = null;
let leftOriginX = 0;
let leftOriginY = 0;
let touchMoveX = 0;
let touchMoveY = 0;
let lastTouchFacingX = 0;
let lastTouchFacingZ = -1;

// Right Primary Attack Stick State
let firePointerId: number | null = null;
let fireOriginX = 0;
let fireOriginY = 0;
let fireHeld = false;
let fireManualDrag = false;
let fireDragDirX = 0;
let fireDragDirZ = -1;
let fireQuickTapTimer = 0;

// Shock Grenade Drag-to-Aim State
let bombPointerId: number | null = null;
let bombOriginX = 0;
let bombOriginY = 0;
let bombManualDrag = false;
let bombTargetX = 0;
let bombTargetZ = 0;

btnMute.addEventListener('click', () => {
  sound.unlock();
  const next = !sound.isMuted();
  sound.setMuted(next);
  btnMute.innerHTML = next ? ICONS.soundOff : ICONS.soundOn;
  btnMute.classList.toggle('active', !next);
});

btnWeaponCycle.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  sound.unlock();
  world.cycleUnlockedWeapon();
  updateHud();
});

function renderModalSynergies(container: HTMLElement, synergies: readonly SynergyId[]): void {
  container.classList.toggle('hidden', synergies.length === 0);
  if (synergies.length === 0) {
    container.innerHTML = '';
    return;
  }
  container.innerHTML = synergies
    .map((synId) => {
      const def = SYNERGY_DEFS[synId];
      return `
        <span class="modal-synergy-chip" title="${def.desc}">
          <span class="syn-chip-ico">${STUDIO_ICONS.synergy[synId]}</span>
          <span>超武·${def.name}</span>
        </span>
      `;
    })
    .join('');
}

function setPaused(next: boolean): void {
  if (!started || runSettled) return;
  paused = next;
  if (paused) {
    renderModalSynergies(pauseSynergiesEl, world.player.activeSynergies);
  }
  pauseModal.classList.toggle('hidden', !paused);
  btnPause.classList.toggle('active', paused);
}

btnPause.addEventListener('click', () => {
  sound.unlock();
  setPaused(!paused);
});
btnResumeRaid.addEventListener('click', () => setPaused(false));
btnPauseReturn.addEventListener('click', () => {
  paused = false;
  pauseModal.classList.add('hidden');
  returnToBaseLobby();
});

let ftueHasMoved = false;
let ftueHasFired = false;
let ftueHasLooted = false;
let parryTipShownThisRun = false;

function clearTransientHudDom(): void {
  ownedIconsEl.innerHTML = '';
  floatingLayer.innerHTML = '';
  lootToast.classList.add('hidden');
  hideAllWorldCallouts();
  ftueBanner.classList.add('hidden');
  btnDash.classList.remove('parry-alert');
  lastRenderedUpgradeKey = '__dirty__';
  lastOwnedUpgradeKey = '__dirty__';
  lastWeaponKey = '__dirty__';
}

function ensureCurrentRaidSettled(): CommitSettlementOutcome | null {
  if (!started) return null;
  if (world.phase !== 'defeat' && world.phase !== 'extracted' && world.phase !== 'victory') {
    return null;
  }
  const res = session.dispatch({
    type: 'commit_raid_settlement',
    runId: world.runId,
    settlement: world.getRaidSettlement(),
  });
  return res.settlementOutcome ?? null;
}

function returnToBaseLobby(): void {
  cancelActiveInlineAd();
  ensureCurrentRaidSettled();
  started = false;
  runSettled = false;
  paused = false;
  raidBagOpen = false;
  raidAppraisalOpen = false;
  armoryOpen = false;
  clearTransientHudDom();
  upgradeModal.classList.add('hidden');
  summaryModal.classList.add('hidden');
  raidBagModal.classList.add('hidden');
  pauseModal.classList.add('hidden');
  armoryModal.classList.add('hidden');
  rewardRevealModal.classList.add('hidden');
  hudRoot.classList.add('hidden');
  startOverlay.classList.remove('hidden');
  resetToCampScene();
  renderLobby();
}

function startNewRaid(): void {
  cancelActiveInlineAd();
  ensureCurrentRaidSettled();
  runSettled = false;
  paused = false;
  raidBagOpen = false;
  raidAppraisalOpen = false;
  armoryOpen = false;
  ftueHasMoved = false;
  ftueHasFired = false;
  ftueHasLooted = false;
  parryTipShownThisRun = false;
  clearTransientHudDom();
  upgradeModal.classList.add('hidden');
  summaryModal.classList.add('hidden');
  armoryModal.classList.add('hidden');
  rewardRevealModal.classList.add('hidden');
  raidBagModal.classList.add('hidden');
  pauseModal.classList.add('hidden');
  const raidRes = session.dispatch({
    type: 'start_raid',
    seedOffset: Math.floor(performance.now()) % 100000,
  });
  world = raidRes.raidOutcome!.world;
  renderer.rebuildWorld(world);
  started = true;
  startOverlay.classList.add('hidden');
  hudRoot.classList.remove('hidden');
  updateHud();
}

btnReset.addEventListener('click', () => {
  sound.unlock();
  const hasHaul =
    world.player.safeBox.length + world.player.backpack.length > 0 || world.player.stardust > 0;
  if (started && !runSettled && hasHaul) {
    setPaused(true);
    return;
  }
  returnToBaseLobby();
});

btnPlayAgain.addEventListener('click', () => {
  sound.unlock();
  startNewRaid();
});

btnOpenArmoryFromSum.addEventListener('click', () => {
  cancelActiveInlineAd();
  ensureCurrentRaidSettled();
  started = false;
  clearTransientHudDom();
  hudRoot.classList.add('hidden');
  openArmoryModal();
});

btnEmergencyRevive.addEventListener('click', () => {
  if (world.phase !== 'defeat' || !world.player || world.player.emergencyReviveUsed) return;
  if (session.isAdInFlight()) return;
  sound.unlock();
  void session.requestRewardedAd('emergency_revive', 'defeat_revive').then((outcome) => {
    if (!outcome.granted) return;
    runSettled = false;
    summaryModal.classList.add('hidden');
    const evs = world.consumeEvents();
    renderer.consumeEvents(evs, world);
    sound.playHighlight('parry_chime', performance.now(), 0);
    updateHud();
  });
});

btnStart.addEventListener('click', () => {
  sound.unlock();
  startNewRaid();
});

function pickUpgradeSlot(index: number): void {
  if (world.phase !== 'choosing_upgrade') return;
  cancelActiveInlineAd();
  if (world.pickUpgrade(index)) {
    sound.play('upgrade_pick', performance.now(), 0.95, 1.0, 40, 0);
    upgradeModal.classList.add('hidden');
    lastRenderedUpgradeKey = '';
    updateHud();
  }
}

btnReroll.addEventListener('click', () => {
  if (world.phase !== 'choosing_upgrade') return;
  sound.unlock();
  if (world.player.rerollsRemaining > 0) {
    cancelActiveInlineAd();
    if (world.rerollUpgrades()) {
      sound.play('dash_whoosh', performance.now(), 0.75, 1.25, 40, 0);
      lastRenderedUpgradeKey = '';
      updateHud();
    }
    return;
  }
  const altarTargetId = `altar_${world.upgradeOfferSeq}`;
  if (!session.canOfferRewardedAd('reroll_upgrade', world.runId, altarTargetId)) return;
  void session.requestRewardedAd('reroll_upgrade', altarTargetId).then((outcome) => {
    if (!outcome.granted) {
      lastRenderedUpgradeKey = '';
      updateHud();
      return;
    }
    sound.play('dash_whoosh', performance.now(), 0.75, 1.28, 40, 0);
    lastRenderedUpgradeKey = '';
    updateHud();
  });
});

btnShrineHeal.addEventListener('click', () => pickUpgradeSlot(-1));

// Keyboard (Desktop / PC WeChat Mini-Game Support)
window.addEventListener('keydown', (e) => {
  if (armoryOpen) {
    if (e.code === 'Escape') closeArmoryModal();
    return;
  }
  if (raidAppraisalOpen) {
    if ((e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter') && !session.isAdInFlight()) {
      e.preventDefault();
      btnRevealClose.click();
    }
    return;
  }
  if (raidBagOpen) {
    if (e.code === 'Escape' || e.code === 'Tab' || e.code === 'KeyB') {
      e.preventDefault();
      raidBagOpen = false;
      raidBagModal.classList.add('hidden');
    }
    return;
  }
  if (!started && (e.code === 'Space' || e.code === 'Enter')) {
    sound.unlock();
    startNewRaid();
    return;
  }
  if (world.phase === 'choosing_upgrade') {
    if (e.code === 'Digit1') pickUpgradeSlot(0);
    else if (e.code === 'Digit2') pickUpgradeSlot(1);
    else if (e.code === 'Digit3') pickUpgradeSlot(2);
    else if (e.code === 'KeyR') btnReroll.click();
    else if (e.code === 'KeyH') pickUpgradeSlot(-1);
    return;
  }
  if ((world.phase === 'extracted' || world.phase === 'victory' || world.phase === 'defeat') && e.code === 'Enter') {
    startNewRaid();
    return;
  }
  if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat && started && !runSettled) {
    e.preventDefault();
    setPaused(!paused);
    return;
  }
  if (paused) return;
  keys.add(e.code);
  if (e.code === 'KeyQ' && !e.repeat) {
    world.cycleUnlockedWeapon();
    updateHud();
  }
  if ((e.code === 'KeyB' || e.code === 'Tab') && !e.repeat && started) {
    e.preventDefault();
    raidBagOpen = true;
    raidBagModal.classList.remove('hidden');
    renderRaidBagDrawer();
  }
  if (e.code === 'Space' && !e.repeat) {
    e.preventDefault();
    sound.unlock();
    instantDashQueued = true;
    queuedDashDirX = undefined;
    queuedDashDirZ = undefined;
  }
  if ((e.code === 'KeyE' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat) {
    sound.unlock();
    tacticalQueued = true;
    queuedGrenadeTargetX = undefined;
    queuedGrenadeTargetZ = undefined;
  }
  if (e.code === 'KeyM' && !e.repeat) {
    minimapVisible = !minimapVisible;
    syncMinimapVisibility();
  }
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
    inputMode = 'kbm';
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  if (navigator.maxTouchPoints > 0 && window.innerWidth < 960) return;
  inputMode = 'kbm';
  mouseClientX = e.clientX;
  mouseClientY = e.clientY;
});

canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'mouse') return;
  if (armoryOpen || raidBagOpen || raidAppraisalOpen || !started) return;
  inputMode = 'kbm';
  sound.unlock();
  if (e.button === 0) mouseLeftDown = true;
  if (e.button === 2) {
    instantDashQueued = true;
    queuedDashDirX = undefined;
    queuedDashDirZ = undefined;
  }
});

window.addEventListener('pointerup', (e) => {
  if (e.pointerType !== 'mouse') return;
  if (e.button === 0) mouseLeftDown = false;
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// === Left-Thumb Open Floating Movement Joystick (strictly touch/pen ONLY!) ===
stickLeftZone.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse') return;
  e.preventDefault();
  inputMode = 'touch';
  sound.unlock();
  if (!stickHintDismissed) {
    stickHintDismissed = true;
    stickHint.classList.add('dismissed');
  }
  leftPointerId = e.pointerId;
  leftOriginX = e.clientX;
  leftOriginY = e.clientY;
  stickLeftZone.setPointerCapture(e.pointerId);
  stickLeftBase.style.left = `${leftOriginX}px`;
  stickLeftBase.style.top = `${leftOriginY}px`;
  stickLeftBase.classList.add('active');
  stickLeftKnob.style.transform = 'translate(0px, 0px)';
  touchMoveX = 0;
  touchMoveY = 0;
});

stickLeftZone.addEventListener('pointermove', (e) => {
  if (e.pointerId !== leftPointerId) return;
  const dx = e.clientX - leftOriginX;
  const dy = e.clientY - leftOriginY;
  const maxR = 46;
  const dist = Math.hypot(dx, dy);
  const clamped = Math.min(dist, maxR);
  const nx = dist > 2 ? dx / dist : 0;
  const ny = dist > 2 ? dy / dist : 0;
  stickLeftKnob.style.transform = `translate(${nx * clamped}px, ${ny * clamped}px)`;
  touchMoveX = dist > 4 ? (nx * clamped) / maxR : 0;
  touchMoveY = dist > 4 ? (ny * clamped) / maxR : 0;
  if (dist > 6) {
    lastTouchFacingX = nx;
    lastTouchFacingZ = ny;
  }
});

const resetLeftStick = (e: PointerEvent): void => {
  if (e.pointerId !== leftPointerId) return;
  leftPointerId = null;
  touchMoveX = 0;
  touchMoveY = 0;
  stickLeftBase.classList.remove('active');
  stickLeftKnob.style.transform = 'translate(0px, 0px)';
};
stickLeftZone.addEventListener('pointerup', resetLeftStick);
stickLeftZone.addEventListener('pointercancel', resetLeftStick);

// === Right Primary 82px Attack Stick ===
btnFire.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  inputMode = 'touch';
  sound.unlock();
  firePointerId = e.pointerId;
  fireOriginX = e.clientX;
  fireOriginY = e.clientY;
  fireHeld = true;
  fireManualDrag = false;
  fireQuickTapTimer = 0.24;
  btnFire.setPointerCapture(e.pointerId);
});

btnFire.addEventListener('pointermove', (e) => {
  if (e.pointerId !== firePointerId) return;
  const dx = e.clientX - fireOriginX;
  const dy = e.clientY - fireOriginY;
  const dist = Math.hypot(dx, dy);
  if (dist > 14) {
    fireManualDrag = true;
    const inv = 1 / dist;
    fireDragDirX = dx * inv;
    fireDragDirZ = dy * inv;
    const cl = Math.min(dist, 26);
    btnFire.classList.add('dragging');
    fireDragKnob.style.transform = `translate(${fireDragDirX * cl}px, ${fireDragDirZ * cl}px)`;
  } else {
    fireManualDrag = false;
    btnFire.classList.remove('dragging');
    fireDragKnob.style.transform = 'translate(0px, 0px)';
  }
});

const releaseFireStick = (e: PointerEvent): void => {
  if (e.pointerId !== firePointerId) return;
  firePointerId = null;
  fireHeld = false;
  fireManualDrag = false;
  btnFire.classList.remove('dragging');
  fireDragKnob.style.transform = 'translate(0px, 0px)';
};
btnFire.addEventListener('pointerup', releaseFireStick);
btnFire.addEventListener('pointercancel', releaseFireStick);

// === Dash-Slash & Parry: 0ms INSTANT trigger on pointerdown ===
btnDash.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  inputMode = 'touch';
  sound.unlock();
  instantDashQueued = true;
  queuedDashDirX = undefined;
  queuedDashDirZ = undefined;
});

// === Shock Grenade (Tap auto-arc OR Hold & Drag ground blast ring!) ===
btnTactical.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  inputMode = 'touch';
  sound.unlock();
  bombPointerId = e.pointerId;
  bombOriginX = e.clientX;
  bombOriginY = e.clientY;
  bombManualDrag = false;
  btnTactical.setPointerCapture(e.pointerId);
});

btnTactical.addEventListener('pointermove', (e) => {
  if (e.pointerId !== bombPointerId) return;
  const dx = e.clientX - bombOriginX;
  const dy = e.clientY - bombOriginY;
  const dist = Math.hypot(dx, dy);
  if (dist > 14) {
    bombManualDrag = true;
    const ratio = Math.min(1, (dist - 14) / 60);
    const range = 3.2 + ratio * 8.6;
    bombTargetX = world.player.x + (dx / dist) * range;
    bombTargetZ = world.player.z + (dy / dist) * range;
  } else {
    bombManualDrag = false;
  }
});

const releaseBombBtn = (e: PointerEvent): void => {
  if (e.pointerId !== bombPointerId) return;
  bombPointerId = null;
  tacticalQueued = true;
  if (bombManualDrag) {
    queuedGrenadeTargetX = bombTargetX;
    queuedGrenadeTargetZ = bombTargetZ;
  } else {
    queuedGrenadeTargetX = undefined;
    queuedGrenadeTargetZ = undefined;
  }
  bombManualDrag = false;
};
btnTactical.addEventListener('pointerup', releaseBombBtn);
btnTactical.addEventListener('pointercancel', () => {
  bombPointerId = null;
  bombManualDrag = false;
});

window.addEventListener('resize', () => {
  applyWeChatCapsuleSafeArea();
  renderer.resize();
});

let currentAutoTarget: AutoTargetInfo | null = null;

function buildDragPreview(): DragPreviewState {
  if (bombManualDrag) {
    return { kind: 'grenade', dirX: 0, dirZ: -1, targetX: bombTargetX, targetZ: bombTargetZ };
  }
  if (fireManualDrag) {
    return { kind: 'aim', dirX: fireDragDirX, dirZ: fireDragDirZ, targetX: 0, targetZ: 0 };
  }
  return { kind: 'none', dirX: 0, dirZ: -1, targetX: 0, targetZ: 0 };
}

function buildInputState(dt: number): InputState {
  const dashNow = instantDashQueued;
  const dX = queuedDashDirX;
  const dZ = queuedDashDirZ;
  instantDashQueued = false;
  queuedDashDirX = undefined;
  queuedDashDirZ = undefined;

  const tacNow = tacticalQueued;
  const gX = queuedGrenadeTargetX;
  const gZ = queuedGrenadeTargetZ;
  tacticalQueued = false;
  queuedGrenadeTargetX = undefined;
  queuedGrenadeTargetZ = undefined;

  if (fireQuickTapTimer > 0) {
    fireQuickTapTimer = Math.max(0, fireQuickTapTimer - dt);
  }

  if (inputMode === 'touch') {
    currentAutoTarget = world.getAutoTarget(17.5);
    let aimX = lastTouchFacingX;
    let aimY = lastTouchFacingZ;
    let hasAim = false;
    let manualAimActive = false;

    if (fireManualDrag) {
      aimX = fireDragDirX;
      aimY = fireDragDirZ;
      hasAim = true;
      manualAimActive = true;
    } else if (currentAutoTarget) {
      const dx = currentAutoTarget.x - world.player.x;
      const dz = currentAutoTarget.z - world.player.z;
      const d = Math.hypot(dx, dz) || 1;
      aimX = dx / d;
      aimY = dz / d;
      hasAim = true;
    } else if (Math.hypot(touchMoveX, touchMoveY) > 0.1) {
      aimX = touchMoveX;
      aimY = touchMoveY;
      hasAim = true;
    }

    return {
      moveX: touchMoveX,
      moveY: touchMoveY,
      aimX,
      aimY,
      hasAim,
      firing: fireHeld || fireQuickTapTimer > 0,
      instantDashPressed: dashNow,
      tacticalPressed: tacNow,
      isTouchMode: true,
      manualAimActive,
      dashDirX: dX,
      dashDirZ: dZ,
      grenadeTargetX: gX,
      grenadeTargetZ: gZ,
    };
  }

  currentAutoTarget = null;
  let mx = 0;
  let my = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) my -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) my += 1;
  const aim = renderer.screenToGroundDirection(mouseClientX, mouseClientY, world.player.x, world.player.z);

  return {
    moveX: mx,
    moveY: my,
    aimX: aim.x,
    aimY: aim.y,
    hasAim: true,
    firing: mouseLeftDown,
    instantDashPressed: dashNow,
    tacticalPressed: tacNow,
    isTouchMode: false,
    manualAimActive: true,
    dashDirX: dX,
    dashDirZ: dZ,
    grenadeTargetX: gX,
    grenadeTargetZ: gZ,
  };
}

function handleEventsAudioAndPopups(events: readonly SimEvent[], nowMs: number): void {
  const px = world.player.x;
  const panOf = (x: number): number => Math.max(-1, Math.min(1, (x - px) / 14));

  const chestAppraisedUids = new Set<string>();
  for (let i = 0; i < events.length; i++) {
    const ev = events[i]!;
    if (ev.type === 'chest_opened') {
      for (let j = 0; j < ev.appraisedItems.length; j++) {
        chestAppraisedUids.add(ev.appraisedItems[j]!.uid);
      }
    }
  }

  for (let i = 0; i < events.length; i++) {
    const ev = events[i]!;
    if (ev.type === 'shot') {
      if (ev.weapon === 'shotgun') {
        sound.play('pistol_overcharge', nowMs, 0.85, 0.78, 42, panOf(ev.x));
      } else if (ev.weapon === 'railgun') {
        sound.play('pistol_overcharge', nowMs, 0.85, 1.32, 42, panOf(ev.x));
      } else if (ev.weapon === 'chakram') {
        sound.play('sword_slash', nowMs, 0.78, 1.34, 42, panOf(ev.x));
      } else if (ev.weapon === 'mortar') {
        sound.play('heavy_blast', nowMs, 0.88, 0.84, 48, panOf(ev.x));
      } else if (ev.weapon === 'tether') {
        sound.play('lightning_zap', nowMs, 0.72, 1.22, 42, panOf(ev.x));
      } else {
        sound.playShot(nowMs, ev.overcharge, panOf(ev.x));
      }
    } else if (ev.type === 'synergy_awakened') {
      audioBackend.playStudioFanfare(0.84);
      const synDef = SYNERGY_DEFS[ev.synergyId];
      spawnFloatingText(
        ev.x ?? world.player.x,
        2.15,
        ev.z ?? world.player.z,
        `★ 合体超武 · ${synDef.name}!`,
        'parry',
      );
    } else if (ev.type === 'chakram_slapshot') {
      sound.playHighlight('parry_chime', nowMs, panOf(ev.x));
      spawnFloatingText(ev.x, 1.65, ev.z, '满月拍击!', 'parry');
    } else if (ev.type === 'tether_snapped') {
      sound.play('lightning_zap', nowMs, 0.88, 0.92, 45, panOf(ev.x));
      spawnFloatingText(ev.x, 1.65, ev.z, '切线超载!', 'crit');
    } else if (ev.type === 'dash_start') {
      sound.play('dash_whoosh', nowMs, 0.72, 1.0, 50, 0);
    } else if (ev.type === 'slash') {
      sound.play(ev.heavy ? 'heavy_blast' : 'sword_slash', nowMs, ev.heavy ? 0.9 : 0.76, 1.0, 40, 0);
    } else if (ev.type === 'lightning_arc') {
      sound.play('lightning_zap', nowMs, 0.6, 1.05, 55, panOf(ev.x2));
    } else if (ev.type === 'prop_hit') {
      sound.play('ceramic_break_0', nowMs, 0.42, 1.18, 40, panOf(ev.x));
    } else if (ev.type === 'prop_shattered') {
      sound.playVoxelBreak(nowMs, ev.kind === 'pillar' || ev.kind === 'parapet' || ev.kind === 'vault_seal', panOf(ev.x));
    } else if (ev.type === 'parry_success') {
      sound.playHighlight('parry_chime', nowMs, panOf(ev.x));
      spawnFloatingText(ev.x, ev.y + 0.9, ev.z, '弹反!', 'parry');
    } else if (ev.type === 'grenade_explode') {
      sound.playHighlight('grenade_boom', nowMs, panOf(ev.x));
    } else if (ev.type === 'black_hole_open') {
      sound.play('portal_warp', nowMs, 0.82, 0.78, 60, panOf(ev.x));
    } else if (ev.type === 'bridge_unlocked') {
      sound.play('portal_warp', nowMs, 0.92, 1.12, 50, panOf(ev.x));
      spawnFloatingText(ev.x, 1.8, ev.z, '石桥解封', 'parry');
    } else if (ev.type === 'route_committed') {
      sound.play('wall_slam', nowMs, 0.84, 0.92, 50, panOf(ev.x));
      spawnFloatingText(
        world.player.x,
        1.85,
        world.player.z,
        ev.routeKind === 'weapon' ? '⚔ 已锁定军械路线!' : '🏺 已锁定秘窖路线!',
        'parry',
      );
    } else if (ev.type === 'side_vault_unlocked') {
      sound.playHighlight('parry_chime', nowMs, panOf(ev.x));
      spawnFloatingText(ev.x, 2.0, ev.z, '秘宝短桥升起!', 'parry');
    } else if (ev.type === 'side_vault_expired') {
      sound.play('ceramic_break_0', nowMs, 0.52, 0.72, 50, panOf(ev.x));
      spawnFloatingText(ev.x, 1.85, ev.z, '秘宝锁柱封死', 'normal');
    } else if (ev.type === 'portal_activated') {
      sound.playHighlight('parry_chime', nowMs, panOf(ev.x));
      spawnFloatingText(ev.x, 2.0, ev.z, ev.stageIndex === 4 ? '双门开启!' : '撤离信标开启!', 'heal');
    } else if (ev.type === 'extraction_alarm_started') {
      sound.playHighlight('boss_slam', nowMs, panOf(ev.x));
      spawnFloatingText(ev.x, 2.1, ev.z, '警报兽潮 · 坚守12秒!', 'slam');
    } else if (ev.type === 'chapter_boss_cleared') {
      session.dispatch({ type: 'unlock_next_chapter', clearedChapter: ev.chapter });
      audioBackend.playStudioFanfare(0.76);
      const nextCh = Math.min(5, ev.chapter + 1);
      const sealTxt = ev.chapter < 5 ? `章印授勋 · 解锁第${nextCh}章!` : '天衡神枢 · 五章圆满!';
      spawnFloatingText(world.player.x, 2.25, world.player.z, sealTxt, 'parry');
      renderLobby();
    } else if (ev.type === 'depth_descended') {
      sound.play('portal_warp', nowMs, 1.0, 0.86, 60, 0);
      clearTransientHudDom();
      spawnFloatingText(world.player.x, 2.0, world.player.z, `深潜 D${ev.depthTier}!`, 'crit');
      updateHud();
    } else if (ev.type === 'fuse_ignited') {
      sound.play('pistol_overcharge', nowMs, 0.65, 0.92, 45, panOf(ev.x1));
    } else if (ev.type === 'mirror_reflected') {
      sound.playHighlight('parry_chime', nowMs, panOf(ev.x));
      spawnFloatingText(ev.x, 1.5, ev.z, '折射!', 'parry');
    } else if (ev.type === 'balance_plate_triggered') {
      sound.playHighlight('boss_slam', nowMs, panOf(ev.x));
      spawnFloatingText(ev.x, 1.6, ev.z, '天衡倾覆!', 'slam');
    } else if (ev.type === 'wind_gust_warn') {
      sound.play('dash_whoosh', nowMs, 0.55, 0.72, 60, panOf(ev.x));
    } else if (ev.type === 'loot_dropped') {
      if (ev.item.rarity === 'epic' || ev.item.rarity === 'legendary') {
        if (ev.item.rarity === 'legendary') audioBackend.playStudioFanfare(0.68);
        else sound.playHighlight('parry_chime', nowMs, panOf(ev.x));
        spawnFloatingText(ev.x, 1.6, ev.z, ev.item.rarity === 'legendary' ? '爆金装!!' : '爆紫装!', 'crit');
      }
    } else if (ev.type === 'loot_collected') {
      ftueHasLooted = true;
      sound.play('upgrade_pick', nowMs, 0.85, ev.item.rarity === 'legendary' ? 1.35 : 1.12, 40, panOf(ev.x));
      popBagHud();
      if (!chestAppraisedUids.has(ev.item.uid)) {
        showLootToast(ev.item, ev.inSafeBox, ev.bouncedFromSafe);
      }
      spawnFloatingText(
        ev.x,
        1.4,
        ev.z,
        `${RARITY_META[ev.item.rarity].shortLabel}·${ev.item.name}`,
        ev.inSafeBox ? 'heal' : 'crit',
      );
    } else if (ev.type === 'weapon_evolved') {
      sound.play('upgrade_pick', nowMs, 0.98, 1.05, 40, 0);
      const label = ev.isUnlock
        ? `试用 · ${WEAPON_SHORT_NAME[ev.weapon]}`
        : `${WEAPON_SHORT_NAME[ev.weapon]} T${ev.tier}!`;
      spawnFloatingText(world.player.x, 1.8, world.player.z, label, 'crit');
    } else if (ev.type === 'boss_slam') {
      sound.playHighlight('boss_slam', nowMs, panOf(ev.x));
    } else if (ev.type === 'boss_phase2') {
      sound.playHighlight('boss_slam', nowMs, panOf(ev.x));
      spawnFloatingText(ev.x, 2.5, ev.z, '狂暴!', 'slam');
    } else if (ev.type === 'boss_stunned') {
      sound.playHighlight('parry_chime', nowMs, panOf(ev.x));
      spawnFloatingText(ev.x, ev.y + 0.6, ev.z, '破防 1.5×', 'parry');
    } else if (ev.type === 'revive_triggered') {
      sound.playHighlight('parry_chime', nowMs, 0);
      spawnFloatingText(ev.x, 1.6, ev.z, '免死!', 'parry');
    } else if (ev.type === 'enemy_hit') {
      sound.play('enemy_hit', nowMs, ev.heavy ? 0.92 : 0.7, ev.crit ? 1.16 : 0.98, 35, panOf(ev.x));
      spawnFloatingText(
        ev.x,
        ev.y + 0.85,
        ev.z,
        ev.crit ? `${ev.damage}!` : String(ev.damage),
        ev.crit ? 'crit' : 'normal',
      );
    } else if (ev.type === 'wall_slam') {
      sound.play('wall_slam', nowMs, 0.92, 1.0, 50, panOf(ev.x));
      spawnFloatingText(ev.x, ev.y + 1.1, ev.z, `+${ev.damage}`, 'slam');
    } else if (ev.type === 'enemy_knocked_off') {
      sound.play('abyss_fall', nowMs, 0.82, 1.0, 70, panOf(ev.x));
    } else if (ev.type === 'abyss_kill') {
      sound.play('abyss_firework', nowMs, 0.96, 1.0, 60, panOf(ev.x));
      const label = ev.combo >= 2 ? `坠渊 ×${ev.combo}` : `坠渊 +${ev.stardustGain}`;
      spawnFloatingText(ev.x, 0.6, ev.z, label, 'abyss');
    } else if (ev.type === 'player_damaged') {
      sound.play('player_hit', nowMs, 0.85, 1.0, 80, 0);
      triggerVignette(ev.shielded ? 'shield' : 'hit');
    } else if (ev.type === 'chest_lockpick_interrupted') {
      if (ev.reason === 'damaged') {
        sound.play('ceramic_break_0', nowMs, 0.6, 0.86, 45, panOf(ev.x));
        spawnFloatingText(world.player.x, 1.75, world.player.z, '受击打断！', 'slam');
      }
    } else if (ev.type === 'pickup_collected') {
      sound.play('upgrade_pick', nowMs, 0.52, ev.kind === 'heal' ? 1.18 : 1.38, 45, panOf(ev.x));
      if (ev.kind === 'heal') {
        spawnFloatingText(ev.x, 1.1, ev.z, `+${ev.value}`, 'heal');
      }
    } else if (ev.type === 'overdrive_triggered') {
      sound.playHighlight('parry_chime', nowMs, 0);
      triggerVignette('overdrive');
      spawnFloatingText(ev.x, 1.8, ev.z, '星穹过载!', 'parry');
    } else if (ev.type === 'chest_opened') {
      ftueHasLooted = true;
      popBagHud();
      if (ev.appraisedItems.some((it) => it.rarity === 'epic')) {
        audioBackend.playStudioFanfare(0.7);
      } else {
        sound.playHighlight('parry_chime', nowMs, panOf(ev.x));
      }
      spawnFloatingText(
        ev.x,
        1.65,
        ev.z,
        ev.chestVariant === 'side_vault' ? '传世秘匣开启!' : '星穹秘匣开启!',
        'crit',
      );
      if (ev.safeForModal) {
        openRaidChestAppraisal(ev.chestId, ev.chestVariant, ev.appraisedItems);
      } else {
        showCombatChestBanner(ev.appraisedItems);
      }
    } else if (ev.type === 'run_ended') {
      if (ev.victory || ev.extracted) {
        audioBackend.playStudioFanfare(0.85);
      } else {
        sound.playHighlight('defeat_toll', nowMs, 0);
      }
      openSummaryModal(Boolean(ev.victory || ev.extracted));
    }
  }
}

let lastCodexBonus = 0;

function openSummaryModal(extracted: boolean): void {
  if (runSettled) return;
  runSettled = true;
  lastCodexBonus = 0;
  let tutorialBonusItems: GearItem[] = [];
  let forgeEmbryos: GearItem[] = [];
  cancelActiveInlineAd();
  raidBagOpen = false;
  raidAppraisalOpen = false;
  raidBagModal.classList.add('hidden');
  rewardRevealModal.classList.add('hidden');
  upgradeModal.classList.add('hidden');

  const vm = world.getHudViewModel();
  const s = world.getRaidSettlement();

  // If safely extracted OR no emergency revive left, commit idempotently into Vault right away!
  const canEmergencyRevive =
    !extracted &&
    vm.emergencyReviveAvailable &&
    session.canOfferRewardedAd('emergency_revive', world.runId, 'defeat_revive');
  if (!canEmergencyRevive) {
    const settleOut = ensureCurrentRaidSettled();
    lastCodexBonus = settleOut?.codexBonusStardust ?? 0;
    tutorialBonusItems = settleOut?.tutorialBonusItems ?? [];
    forgeEmbryos = settleOut?.forgeEmbryos ?? [];
    renderLobby();
  }

  renderModalSynergies(summarySynergiesEl, vm.activeSynergies);

  if (tutorialBonusItems.length > 0) {
    const embryoExtra =
      forgeEmbryos.length > 0 ? `，另获古董首归 <b>${forgeEmbryos.length} 件章节锻胚</b>` : '';
    summaryTutorialBonusEl.classList.remove('hidden');
    summaryTutorialBonusEl.innerHTML = `✦ 首撤嘉奖：额外获赠 <b>${tutorialBonusItems.length} 把「精良·星火双铳」</b>${embryoExtra}！点下方「回仓库整备 → 三合一」立合成首把稀有蓝武！`;
  } else if (forgeEmbryos.length > 0) {
    summaryTutorialBonusEl.classList.remove('hidden');
    summaryTutorialBonusEl.innerHTML = `✦ 古董首归入廊：点亮营地 3D 展台（+✦${lastCodexBonus} 星尘），额外铸赠 <b>${forgeEmbryos.length} 件章节锻胚</b> 入库！`;
  } else {
    summaryTutorialBonusEl.classList.add('hidden');
    summaryTutorialBonusEl.innerHTML = '';
  }

  const chInfo = getChapterInfo(vm.chapter);
  summaryCard.classList.toggle('victory-theme', extracted);
  summaryCard.classList.toggle('defeat-theme', !extracted);
  summaryEmblem.innerHTML = extracted ? STUDIO_ICONS.victoryCrest : STUDIO_ICONS.defeatCrest;
  summarySub.textContent = `${vm.chapterName}${vm.depthTier > 1 ? ` · D${vm.depthTier}` : ''} · ${vm.stageTitle}（${chInfo.multLabel}）`;
  summaryTitle.textContent = extracted
    ? s.keptItems.length >= 4
      ? '满载撤离成功'
      : '安全撤离成功'
    : s.clearedChapter
      ? '深潜受挫 · 章印与保险箱已保'
      : '行动受挫 · 保底撤回';
  btnPlayAgain.textContent = `再次出征 · ${chInfo.shortTab}`;

  const totalDustShown = s.keptStardust + lastCodexBonus;
  sumDust.textContent = `+${totalDustShown}`;
  if (extracted) {
    sumDustSub.textContent =
      lastCodexBonus > 0
        ? `撤离+${s.extractionBonusStardust} · 图鉴+${lastCodexBonus}`
        : `含安全撤离奖 +${s.extractionBonusStardust}`;
  } else {
    sumDustSub.textContent = s.clearedChapter
      ? '新章印已永久保留 · 星尘保底35%'
      : s.keptStardust > 0
        ? '阵亡保底 35%'
        : '未击敌无星尘';
  }
  const bonusVal =
    tutorialBonusItems.reduce((acc, it) => acc + it.value, 0) +
    forgeEmbryos.reduce((acc, it) => acc + it.value, 0);
  sumKeptVal.textContent = `✦${s.keptValue + bonusVal}`;
  sumParry.textContent = String(vm.kills);

  const allShownKept = [...s.keptItems, ...forgeEmbryos, ...tutorialBonusItems];
  const bonusUidSet = new Set(tutorialBonusItems.map((it) => it.uid));
  const embryoUidSet = new Set(forgeEmbryos.map((it) => it.uid));
  settleKeptTitle.textContent = extracted ? '全部战利品永久入库' : '保险箱已保全 (不丢失)';
  settleKeptCount.textContent = `${allShownKept.length} 件`;
  settleKeptList.innerHTML =
    allShownKept.length > 0
      ? allShownKept
          .map(
            (it) =>
              `<span class="settle-item-chip rarity-${it.rarity}"><span class="gear-ico">${getGearIcon(it)}</span>${bonusUidSet.has(it.uid) ? `首撤·${it.name}` : embryoUidSet.has(it.uid) ? `锻胚·${it.name}` : it.name}</span>`,
          )
          .join('')
      : `<span class="empty-slot-hint" style="padding:4px">${s.keptStardust > 0 ? '本局未拾取装备，星尘已入账' : '本局暂无战利品，请先清敌开金箱'}</span>`;

  settleLostCol.classList.toggle('hidden', extracted || s.lostItems.length === 0);
  if (!extracted && s.lostItems.length > 0) {
    settleLostCount.textContent = `${s.lostItems.length} 件 · ✦${s.lostValue}`;
    settleLostList.innerHTML = s.lostItems
      .map(
        (it) =>
          `<span class="settle-item-chip rarity-${it.rarity}"><span class="gear-ico">${getGearIcon(it)}</span>${it.name}</span>`,
      )
      .join('');
  }

  // Honest, crystal-clear Emergency Airdrop Revive CTA + explanation note
  const showRescueBtn = canEmergencyRevive && (s.lostItems.length > 0 || vm.stageIndex >= 2 || vm.kills > 0);
  btnEmergencyRevive.classList.toggle('hidden', !showRescueBtn);
  reviveNote.classList.toggle('hidden', !showRescueBtn);
  if (showRescueBtn) {
    const hasRiskLoot = s.lostItems.length > 0;
    btnEmergencyRevive.className = hasRiskLoot ? 'cta-btn emerald' : 'cta-btn subtle';
    btnEmergencyRevive.textContent = hasRiskLoot
      ? `激励空投复活 · 续战保 ✦${s.lostValue}`
      : '激励应急复活 · 满血续战';
    reviveNote.textContent = hasRiskLoot
      ? '说明：本局限 1 次激励空投原地满血+护盾复活，需继续抵达绿光撤离门方可带走背包内战利品。'
      : '说明：本局限 1 次激励空投原地满血+护盾复活，立刻重返当前浮岛继续战斗。';
  }

  summaryModal.classList.remove('hidden');
}

function syncUpgradeModal(vm: HudViewModel): void {
  if (vm.phase !== 'choosing_upgrade') {
    upgradeModal.classList.add('hidden');
    return;
  }
  upgradeModal.classList.remove('hidden');
  upgradeModalHead.innerHTML = vm.midStageAltar
    ? '<span>✦</span>中段星坛 · 赐福择一迎战第 2 波敌潮<span>✦</span>'
    : vm.stageIndex === 1
      ? '<span>✦</span>星穹赐福 · 前哨已清场，石桥已解封<span>✦</span>'
      : vm.stageIndex >= 4
        ? '<span>✦</span>星穹赐福 · 首领伏诛，双门已开启<span>✦</span>'
        : '<span>✦</span>星穹赐福 · 本岛清场，撤离信标与石桥开启<span>✦</span>';
  const altarTargetId = `altar_${world.upgradeOfferSeq}`;
  const canAdReroll =
    vm.rerollsRemaining <= 0 &&
    session.canOfferRewardedAd('reroll_upgrade', world.runId, altarTargetId);
  const key =
    `${vm.rerollsRemaining}|${canAdReroll ? 1 : 0}|${vm.hp}|${vm.midStageAltar ? 1 : 0}|` +
    vm.upgradeChoices
      .map(
        (c) =>
          `${c.def.id}:${c.nextLevel}:${c.isNewWeapon ? 1 : 0}:${c.completesSynergy ?? ''}:${c.recipeBadgeLabel ?? ''}:${c.recipeHint ?? ''}`,
      )
      .join(',');
  if (key === lastRenderedUpgradeKey) return;
  lastRenderedUpgradeKey = key;

  upgradeCardsEl.innerHTML = '';
  vm.upgradeChoices.forEach((choice, idx) => {
    const isWeapon = Boolean(choice.def.weaponId);
    const synId = choice.completesSynergy;
    const synDef = synId ? SYNERGY_DEFS[synId] : null;
    const recSynId = choice.recipeSynergyId;
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `up-card ${choice.def.accent}${isWeapon ? ' weapon-card' : ''}${synDef ? ' completes-synergy' : ''}`;
    const badgeTag = synDef
      ? `<span class="up-syn-tag super">合体超武达成</span>`
      : choice.recipeBadgeLabel
        ? `<span class="up-syn-tag">${choice.recipeBadgeLabel}</span>`
        : choice.isNewWeapon
          ? `<span class="up-syn-tag">新枪</span>`
          : isWeapon && choice.isSynergy
            ? `<span class="up-syn-tag">主手超频</span>`
            : '';
    const lvlText = isWeapon ? `T${choice.nextLevel}` : `Lv.${choice.nextLevel}`;
    const synPreviewHtml =
      synId && synDef
        ? `<div class="up-super-callout"><span class="up-super-ico">${STUDIO_ICONS.synergy[synId]}</span><span>觉醒「${synDef.name}」</span></div>`
        : recSynId && choice.recipeHint
          ? `<div class="up-super-callout recipe-hint"><span class="up-super-ico">${STUDIO_ICONS.synergy[recSynId]}</span><span>${choice.recipeHint}</span></div>`
          : '';
    card.innerHTML = `
      <div class="up-ribbon"><span>${choice.def.archetypeLabel}</span>${badgeTag}</div>
      <div class="up-pedestal"><span class="up-ico">${synId ? STUDIO_ICONS.synergy[synId] : UPGRADE_ICON[choice.def.id]}</span></div>
      <div class="up-body">
        <span class="up-name">${choice.def.name}</span>
        <span class="up-spec">${choice.desc}</span>
        ${synPreviewHtml}
      </div>
      <span class="up-lvl">${lvlText}</span>
    `;
    card.addEventListener('click', () => pickUpgradeSlot(idx));
    upgradeCardsEl.appendChild(card);
  });

  if (vm.rerollsRemaining > 0) {
    btnReroll.disabled = false;
    btnReroll.innerHTML = `${ICONS.reroll}<span>重随 (${vm.rerollsRemaining})</span>`;
  } else if (canAdReroll) {
    btnReroll.disabled = false;
    btnReroll.innerHTML = `${ICONS.reroll}<span>激励重随</span>`;
  } else {
    btnReroll.disabled = true;
    btnReroll.innerHTML = `${ICONS.reroll}<span>已重随</span>`;
  }
  btnShrineHeal.disabled = vm.hp >= vm.maxHp;
  btnShrineHeal.innerHTML = `${ICONS.heart}<span>+38 血</span>`;
}

function updateHud(): void {
  const vm = world.getHudViewModel();
  if (Math.hypot(world.player.vx, world.player.vz) > 1.2) ftueHasMoved = true;
  if (world.player.shotCounter > 0) ftueHasFired = true;
  stickHint.classList.toggle('hidden', inputMode === 'kbm' || stickHintDismissed);

  hudStage.textContent =
    vm.depthTier > 1
      ? `${vm.chapterName} · D${vm.depthTier} · ${vm.stageIndex}/${vm.totalStages}`
      : `${vm.chapterName} · ${vm.stageIndex}/${vm.totalStages}`;
  hudStardust.textContent = String(vm.stardust);
  hudSafeCount.textContent = `${vm.safeBox.length}/${vm.safeBoxSlots}`;
  hudSafeVal.textContent = `✦${vm.safeBoxValue}`;
  hudBagVal.textContent = String(vm.atRiskBagValue);
  btnRaidBag.classList.toggle('has-risk', vm.atRiskBagValue > 0);

  // Live Stage Objective Pill
  const rawOnBridge = getZoneAt(world.map, world.player.x, world.player.z) === null;
  const activeBridge = rawOnBridge
    ? world.map.bridges.find((b) => {
        if (!isBridgePassable(world.map, b, world.unlockedStage)) return false;
        const minX = Math.min(b.x1, b.x2) - b.halfWidth - 1.5;
        const maxX = Math.max(b.x1, b.x2) + b.halfWidth + 1.5;
        const minZ = Math.min(b.z1, b.z2) - 2.5;
        const maxZ = Math.max(b.z1, b.z2) + 2.5;
        return (
          world.player.x >= minX &&
          world.player.x <= maxX &&
          world.player.z >= minZ &&
          world.player.z <= maxZ
        );
      })
    : undefined;
  const onBridge = Boolean(activeBridge);
  const curZone = world.getActiveZone();
  const committedOutBridge = world.map.bridges.find(
    (b) => b.fromZoneId === curZone.zoneId && b.committed && b.routeKind !== 'side_vault',
  );
  const isCleared = !onBridge && (vm.bridgeOpen || curZone.cleared);
  hudObjective.classList.toggle('cleared', isCleared);
  if (vm.isOnSideVault) {
    hudObjective.textContent =
      vm.enemiesRemaining > 0
        ? `星穹秘宝台 · 警惕追兵(${vm.enemiesRemaining}敌) · 开启大金匣`
        : '星穹秘宝台 · 开启传世秘宝大金匣';
  } else if (onBridge) {
    hudObjective.textContent =
      activeBridge?.routeKind === 'side_vault'
        ? '秘宝短桥 · 登台开启传世大金匣'
        : vm.enemiesRemaining > 0
          ? `石桥遭遇战 · 剩 ${vm.enemiesRemaining} 敌`
          : activeBridge?.routeKind === 'weapon'
            ? '⚔ 军械石桥 · 跨桥前往重垒'
            : activeBridge?.routeKind === 'treasure'
              ? '🏺 秘窖石桥 · 跨桥前往火庭'
              : '跨桥推进 · 前往关底圣殿';
  } else if (isCleared) {
    hudObjective.textContent = committedOutBridge
      ? `路线已锁定 · 沿已选${committedOutBridge.routeKind === 'weapon' ? '⚔军械桥' : committedOutBridge.routeKind === 'treasure' ? '🏺秘窖桥' : '圣桥'}推进`
      : vm.stageIndex === 1
        ? '前哨清场 · 抉择左⚔军械桥 / 右🏺秘窖桥'
        : vm.stageIndex === 2
          ? '已清场 · 12s守撤 / 抉择⚔军械·🏺秘窖双桥'
          : vm.stageIndex >= 4
            ? `双门抉择 · 绿门归仓 / 红门D${vm.depthTier + 1}`
            : '已清场 · 12s守撤 / 过桥决战首领';
  } else if (vm.bossMaxHp > 0) {
    hudObjective.textContent = `关底首领「${vm.bossName}」 · 剩 ${vm.enemiesRemaining} 敌`;
  } else {
    hudObjective.textContent = `${vm.stageTitle} · 波次 ${vm.waveInStage}/${vm.totalWavesInStage} · 剩 ${vm.enemiesRemaining} 敌`;
  }

  const hpPct = (vm.hp / Math.max(1, vm.maxHp)) * 100;
  barHp.style.width = `${hpPct}%`;
  barHpGhost.style.width = `${hpPct}%`;
  txtHp.textContent = String(vm.hp);
  vitalChip.classList.toggle('low-hp', hpPct > 0 && hpPct <= 28);

  rowShield.classList.toggle('hidden', vm.shield <= 0);
  if (vm.shield > 0) {
    barSh.style.width = `${(vm.shield / Math.max(1, vm.maxShield)) * 100}%`;
    txtSh.textContent = String(vm.shield);
  }
  reviveDot.classList.toggle('hidden', vm.revivesLeft <= 0);
  barOd.style.width = `${Math.round(vm.overdriveRatio * 100)}%`;
  vitalChip.classList.toggle('overdrive', vm.overdriveActive);
  comboChip.classList.toggle('hidden', vm.combo < 2);
  if (vm.combo >= 2) {
    comboChip.textContent = `×${vm.combo}`;
  }

  // Holdout Extraction (12.0s) / Boss Safe Extract (2.2s) / Red Abyss Descent (2.5s) Progress Banner
  const showChannelBanner = vm.extracting || vm.descending;
  extractBanner.classList.toggle('hidden', !showChannelBanner);
  extractBanner.classList.toggle('danger-descent', vm.descending);
  extractBanner.classList.toggle(
    'holdout-outside',
    !vm.descending && vm.extracting && vm.extractionHoldoutMode && !vm.extractionInCircle,
  );
  if (vm.descending) {
    extractTxt.textContent = `🔴 深潜 D${vm.depthTier + 1} 充能 · ${vm.descentSecondsLeft.toFixed(1)}s（离圈即停·亡丢包）`;
    extractFill.style.width = `${Math.round(vm.descentProgress * 100)}%`;
  } else if (vm.extracting) {
    if (vm.extractionHoldoutMode) {
      extractTxt.textContent = vm.extractionInCircle
        ? `警报守点撤离 · 坚守信标 ${vm.extractionSecondsLeft.toFixed(1)}s`
        : `⚠ 偏离信标回退中 · 速回圈内 ${vm.extractionSecondsLeft.toFixed(1)}s`;
    } else {
      extractTxt.textContent = `🟢 安全归航充能 · ${vm.extractionSecondsLeft.toFixed(1)}s`;
    }
    extractFill.style.width = `${Math.round(vm.extractionProgress * 100)}%`;
  }

  const weaponKey = `${vm.weapon}:${vm.weaponOverclockTier}:${vm.unlockedWeapons.join(',')}`;
  if (weaponKey !== lastWeaponKey) {
    lastWeaponKey = weaponKey;
    fireWpnSvg.innerHTML = STUDIO_ICONS.weapon[vm.weapon];
    fireTierBadge.textContent = `${WEAPON_SHORT_NAME[vm.weapon]}·T${vm.weaponOverclockTier}`;
    const hasSwap = vm.unlockedWeapons.length > 1;
    btnWeaponCycle.classList.toggle('hidden', !hasSwap);
    if (hasSwap) {
      const idx = vm.unlockedWeapons.indexOf(vm.weapon);
      const nextW = vm.unlockedWeapons[(idx + 1) % vm.unlockedWeapons.length]!;
      swapLabel.textContent = `换${WEAPON_SHORT_NAME[nextW]}`;
    }
  }

  tacticalLabel.textContent = world.hasUpgrade('black_hole_grenade') ? '黑洞雷' : '星晶雷';

  let pipsHtml = '';
  for (let i = 0; i < vm.maxDashCharges; i++) {
    pipsHtml += `<span class="dash-pip ${i < vm.dashCharges ? 'ready' : ''}"></span>`;
  }
  dashPips.innerHTML = pipsHtml;

  // Live Golden Parry Alert Pulse: teaches players parry naturally in combat!
  const parryOpportunity = vm.nearestParryOrbDist < 7.8 && vm.dashCharges > 0 && vm.phase === 'combat';
  btnDash.classList.toggle('parry-alert', parryOpportunity);
  if (parryOpportunity && !parryTipShownThisRun && vm.parries === 0) {
    parryTipShownThisRun = true;
    spawnFloatingText(world.player.x, 1.9, world.player.z, '金色巨弹！冲斩可弹反!', 'parry');
  }

  const dashDeg = vm.dashCharges > 0 ? 0 : Math.round((1 - vm.dashReadyRatio) * 360);
  cdDash.style.setProperty('--cd', `${dashDeg}deg`);

  const tacDeg = Math.round((1 - vm.tacticalReadyRatio) * 360);
  cdTactical.style.setProperty('--cd', `${tacDeg}deg`);
  const tacRem = world.player.tacticalCooldown;
  if (tacRem > 0.08) {
    cdTacticalTxt.classList.remove('hidden');
    cdTacticalTxt.textContent = tacRem.toFixed(1);
  } else {
    cdTacticalTxt.classList.add('hidden');
  }

  const hasBoss = vm.bossMaxHp > 0 && (vm.phase === 'combat' || vm.phase === 'bridge_open');
  hudRoot.classList.toggle('has-boss', hasBoss);

  const hasSiblingChoiceBridge =
    activeBridge !== undefined &&
    world.map.bridges.some(
      (b) => b.fromZoneId === activeBridge.fromZoneId && b.id !== activeBridge.id && b.routeKind !== 'side_vault',
    );
  const showToast =
    vm.extracting || vm.descending || hasBoss || portalTagNearTopCenter
      ? ''
      : vm.isOnSideVault
        ? vm.enemiesRemaining > 0
          ? `已登临秘宝台！当心追兵(${vm.enemiesRemaining}敌)打断，卡位驻留1.4秒开匣`
          : '已登临星穹秘宝台！靠近中央金匣驻留1.4秒开启传世秘宝'
        : onBridge
          ? vm.enemiesRemaining > 0
            ? '桥面伏兵来袭！迎战或冲向对岸'
            : activeBridge?.routeKind === 'side_vault'
              ? '沿秘宝短桥登台 · 开启中央传世大金匣'
              : hasSiblingChoiceBridge && !activeBridge?.committed
                ? '过承诺线将锁定未选支线 · 跨桥进入目标浮岛'
                : '跨过石桥 · 前往前方目标圣域'
          : vm.bridgeOpen
            ? committedOutBridge
              ? `路线已锁选 · 请沿已选${committedOutBridge.routeKind === 'weapon' ? '「⚔军械桥」' : '「🏺秘窖桥」'}推进`
              : vm.stageIndex === 1
                ? '前哨已清场！抉择左「⚔军械桥」或右「🏺秘窖桥」（过桥锁选）'
                : vm.stageIndex === 2
                  ? '本岛已安全！入绿圈坚守12秒撤离，或择左⚔军械桥 / 右🏺秘窖桥'
                  : vm.stageIndex >= 4
                    ? `首领伏诛！左绿门100%安全归仓 · 右红门深潜 D${vm.depthTier + 1}`
                    : '本岛已安全！入绿圈坚守12秒撤离，或跨桥迎战关底首领'
            : vm.bannerText
              ? vm.bannerText
              : '';
  zoneToast.classList.toggle('hidden', !showToast);
  if (showToast) zoneToast.textContent = showToast;

  if (hasBoss) {
    bossBarWrap.classList.remove('hidden');
    bossBarWrap.classList.toggle('stunned', vm.bossStunned);
    bossNameEl.textContent = vm.bossPhase2 ? `${vm.bossName} · 狂暴` : vm.bossName;
    bossStatusEl.textContent = vm.bossStatusText;
    bossHintEl.textContent = vm.bossHint;
    bossHpFill.style.width = `${(vm.bossHp / vm.bossMaxHp) * 100}%`;
  } else {
    bossBarWrap.classList.add('hidden');
  }

  // Non-blocking First-Run Live FTUE Guide (only on first run & Stage 1, auto-advances!)
  const showFtue =
    session.getVault().runs === 0 &&
    vm.stageIndex === 1 &&
    (vm.phase === 'combat' || vm.phase === 'bridge_open') &&
    !vm.extracting &&
    !raidBagOpen;
  if (showFtue) {
    let tip = '';
    if (vm.phase === 'bridge_open') {
      tip = '指引 3/3：前哨已清！搜刮宝箱后沿发光石桥前往第 2 岛（第2岛起开放撤离）';
    } else if (!ftueHasMoved || !ftueHasFired) {
      tip =
        inputMode === 'touch'
          ? '指引 1/3：左屏拖动移动 · 按住右下键自动瞄射'
          : '指引 1/3：WASD 移动 · 鼠标左键射击 · 空格冲斩弹反';
    } else if (vm.phase === 'combat' && !ftueHasLooted) {
      tip = '指引 2/3：靠近发光金箱自动搜宝 · 冲斩可反弹金色巨弹回盾';
    }
    ftueBanner.classList.toggle('hidden', !tip);
    if (tip) ftueBanner.textContent = tip;
  } else {
    ftueBanner.classList.add('hidden');
  }

  const ownedKey =
    `${vm.activeSynergies.join('+')}|` +
    vm.ownedUpgrades.map((o) => `${o.def.id}:${o.level}`).join(',');
  if (ownedKey !== lastOwnedUpgradeKey) {
    lastOwnedUpgradeKey = ownedKey;
    const synHtml = vm.activeSynergies
      .map((synId) => {
        const def = SYNERGY_DEFS[synId];
        return `<span class="owned-ico-badge synergy" title="超武·${def.name}：${def.desc}">${STUDIO_ICONS.synergy[synId]}<sup>★</sup></span>`;
      })
      .join('');
    const upHtml = vm.ownedUpgrades
      .map(
        (o) =>
          `<span class="owned-ico-badge ${o.def.accent}" title="${o.def.name}">${UPGRADE_ICON[o.def.id]}${o.level > 1 ? `<sup>${o.level}</sup>` : ''}</span>`,
      )
      .join('');
    ownedIconsEl.innerHTML = synHtml + upHtml;
  }

  syncUpgradeModal(vm);
}

renderLobby();

let lastFrameMs = performance.now();
let accumulator = 0;
const FIXED_DT = 1 / 60;

function tick(nowMs: number): void {
  const frameDt = Math.min(0.05, (nowMs - lastFrameMs) / 1000);
  lastFrameMs = nowMs;

  accumulator += frameDt;
  let stepped = false;
  if (started && !paused && !raidBagOpen && !armoryOpen && !raidAppraisalOpen) {
    while (accumulator >= FIXED_DT) {
      if (raidAppraisalOpen) {
        accumulator = 0;
        break;
      }
      const input = buildInputState(FIXED_DT);
      world.step(FIXED_DT, input);
      const events = world.consumeEvents();
      if (events.length > 0) {
        renderer.consumeEvents(events, world);
        handleEventsAudioAndPopups(events, nowMs);
      }
      accumulator -= FIXED_DT;
      stepped = true;
    }
  } else {
    world.simTime += frameDt;
    accumulator = 0;
  }

  const viewMode: CameraViewMode = started ? 'combat' : armoryOpen ? 'armory' : 'lobby';
  renderer.render(world, frameDt, currentAutoTarget, buildDragPreview(), viewMode);
  if (started) {
    drawMinimap();
    updateEdgeIndicators();
    if (stepped) updateHud();
  } else {
    updateEdgeIndicators();
  }

  requestAnimationFrame(tick);
}

if (!import.meta.env.PROD) {
  (window as unknown as { __auroraStats?: () => unknown }).__auroraStats = () => ({
    ...renderer.getFrameStats(),
    phase: started ? world.phase : 'camp',
    stageIndex: world.stageIndex,
  });
}

requestAnimationFrame(tick);
