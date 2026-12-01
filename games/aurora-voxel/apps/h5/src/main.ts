import './style.css';
import {
  AuroraWorld,
  describeCoreStats,
  getChapterInfo,
  getZoneIndexAt,
  getZoneSDF,
  RARITY_META,
  WEAPON_GEAR_META,
  type AutoTargetInfo,
  type GearItem,
  type HudViewModel,
  type InputState,
  type SimEvent,
  type WeaponId,
} from '@aurora-voxel/core';
import { SoundEngine } from '@aurora-voxel/audio';
import { AuroraRenderer, type CameraViewMode, type DragPreviewState } from '@aurora-voxel/render';
import {
  AuroraSession,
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
const armoryActiveWpnName = document.getElementById('armory-active-wpn-name') as HTMLElement;
const armoryActiveWpnSpec = document.getElementById('armory-active-wpn-spec') as HTMLSpanElement;
const armoryActiveWpnStats = document.getElementById('armory-active-wpn-stats') as HTMLElement;
const armoryBankVal = document.getElementById('armory-bank-val') as HTMLElement;
const armoryPowerVal = document.getElementById('armory-power-val') as HTMLElement;
const armoryStorageAlert = document.getElementById('armory-storage-alert') as HTMLDivElement;
const armoryNextGoal = document.getElementById('armory-next-goal') as HTMLDivElement;
const armoryCombatStats = document.getElementById('armory-combat-stats') as HTMLSpanElement;
const armoryEquippedSlots = document.getElementById('armory-equipped-slots') as HTMLDivElement;
const btnTrackWeapon = document.getElementById('btn-track-weapon') as HTMLButtonElement;
const btnEquipBest = document.getElementById('btn-equip-best') as HTMLButtonElement;
const armoryMetaGrid = document.getElementById('armory-meta-grid') as HTMLDivElement;
const safeboxTitle = document.getElementById('safebox-title') as HTMLElement;
const btnArmorySafeboxUp = document.getElementById('btn-armory-safebox-up') as HTMLButtonElement;
const armoryVaultCount = document.getElementById('armory-vault-count') as HTMLSpanElement;
const armoryVaultGrid = document.getElementById('armory-vault-grid') as HTMLDivElement;
const armoryCodexGrid = document.getElementById('armory-codex-grid') as HTMLDivElement;
const codexProgress = document.getElementById('codex-progress') as HTMLElement;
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
  btnRevealEquip.classList.toggle('hidden', !equipCandidate);
  btnRevealClose.textContent = closeLabel;
  rewardRevealModal.classList.remove('hidden');
}

btnRevealClose.addEventListener('click', () => {
  cancelActiveInlineAd();
  pendingRevealEquipItem = null;
  rewardRevealModal.classList.add('hidden');
});
btnRevealEquip.addEventListener('click', () => {
  cancelActiveInlineAd();
  const item = pendingRevealEquipItem;
  pendingRevealEquipItem = null;
  rewardRevealModal.classList.add('hidden');
  if (item) equipFromVault(item);
});

function renderLobby(): void {
  const camp = session.getCampViewModel();
  syncStorageWarningDom(camp.storageWarningText);
  titleStardustBank.textContent = String(camp.stardustBank);
  lobbyPowerVal.textContent = String(camp.powerScore);
  lobbySafeText.textContent = `星穹保险箱 ${camp.safeBoxSlots}/${camp.safeBoxMaxSlots}格 · 阵亡100%保底最高价战利品`;

  // 5-Chapter Star-Realm Selector (①赤铜 .. ⑤天衡 with seal badges, highest-unlocked highlight & lock hints!)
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
    const subTag = !ch.unlocked
      ? '🔒未启'
      : ch.cleared
        ? `✦印·${ch.multLabel}`
        : ch.multLabel;
    btn.innerHTML = `<span>${ch.shortTab}</span><small>${subTag}</small>`;
    btn.addEventListener('click', () => {
      sound.unlock();
      if (!ch.unlocked) {
        sound.play('ceramic_break_0', performance.now(), 0.45, 0.85, 30, 0);
        lockedChapterNotice = `🔒 击败第 ${ch.id - 1} 章第 4 岛 Boss 解锁（当前最高第 ${camp.unlockedChapter} 章）`;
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
    lobbyDiffDetail.textContent = lockedChapterNotice;
  } else {
    lobbyDiffDetail.classList.toggle('warn', camp.underPowered);
    lobbyDiffDetail.textContent = `${camp.underPowered ? '⚠ ' : ''}${cInfo.name}（${cInfo.multLabel}）· 推荐战力 ${cInfo.recommendedPower}+ · 首领「${cInfo.bossName}」`;
  }

  armoryRedDot.classList.toggle('hidden', camp.armoryAlertCount === 0);
  if (camp.armoryAlertCount > 0) armoryRedDot.textContent = String(camp.armoryAlertCount);

  const slots: Array<{ label: string; item: GearItem | null }> = [
    { label: '主武器', item: camp.loadout.primary },
    { label: '副武器', item: camp.loadout.secondary },
    { label: '核心圣物', item: camp.loadout.core },
  ];
  lobbyLoadoutSlots.innerHTML = '';
  for (const s of slots) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `lobby-slot${s.item ? ` rarity-${s.item.rarity}` : ''}`;
    btn.innerHTML = s.item
      ? `
        <span class="gear-badge">${RARITY_META[s.item.rarity].shortLabel}</span>
        <span class="lobby-slot-tag">${s.label}</span>
        <span class="lobby-slot-ico">${getGearIcon(s.item)}</span>
        <span class="lobby-slot-name">${s.item.name}</span>
      `
      : `
        <span class="lobby-slot-tag">${s.label}</span>
        <span class="lobby-slot-ico" style="opacity:0.3">${ICONS.crate}</span>
        <span class="lobby-slot-name" style="opacity:0.5">空槽位</span>
      `;
    btn.addEventListener('click', openArmoryModal);
    lobbyLoadoutSlots.appendChild(btn);
  }
}

function equipFromVault(item: GearItem): void {
  if (item.category === 'valuable') return;
  sound.unlock();
  const res = session.dispatch({ type: 'equip_item', uid: item.uid });
  if (!res.ok) return;
  sound.play('upgrade_pick', performance.now(), 0.72, 1.12, 40, 0);
  renderArmoryModal();
  renderLobby();
  if (!started) {
    world = session.createPreviewWorld(20261129);
    renderer.rebuildWorld(world);
    renderer.triggerShowcaseSwap(world, RARITY_META[item.rarity].colorInt);
  }
}

function renderArmoryModal(): void {
  const camp = session.getCampViewModel();
  syncStorageWarningDom(camp.storageWarningText);
  const loadout = camp.loadout;
  const previewStats = camp.previewStats;
  armoryBankVal.textContent = String(camp.stardustBank);
  armoryPowerVal.textContent = String(camp.powerScore);
  armoryVaultCount.textContent = `${camp.totalItemCount} 件`;
  armoryNextGoal.textContent = camp.nextMilestoneText;
  armoryCombatStats.innerHTML = `血 <em>${previewStats.maxHp}</em> · 盾 <em>${previewStats.startShield}</em> · 伤 <em>×${previewStats.damageMult.toFixed(2)}</em>`;
  btnTrackWeapon.textContent = camp.trackedWeaponId
    ? `追踪:${WEAPON_SHORT_NAME[camp.trackedWeaponId]}`
    : '追踪:无';

  const prim = loadout.primary;
  const wMeta = prim.weaponId ? WEAPON_GEAR_META[prim.weaponId] : null;
  armoryActiveWpnName.textContent = prim.name;
  armoryActiveWpnSpec.textContent = `${RARITY_META[prim.rarity].label} · ${getGearTraitHint(prim)} · 战力 ${prim.power} (伤害 ×${RARITY_META[prim.rarity].powerMult.toFixed(2)})`;
  armoryActiveWpnStats.textContent = wMeta
    ? `${wMeta.rangeLabel} · ${wMeta.rateLabel} · ${wMeta.roleDesc}`
    : '';

  // Safe Box 1 -> 2 -> 3 tiered progression
  safeboxTitle.textContent = `星穹随身保险箱 · 当前 ${camp.safeBoxSlots}/${camp.safeBoxMaxSlots} 格`;
  if (camp.safeBoxUpgradeCost === null) {
    btnArmorySafeboxUp.textContent = '保险箱 3/3 已满';
    btnArmorySafeboxUp.disabled = true;
  } else {
    btnArmorySafeboxUp.textContent = `扩容至 ${camp.safeBoxSlots + 1} 格 (✦${camp.safeBoxUpgradeCost})`;
    btnArmorySafeboxUp.disabled = !camp.canUpgradeSafeBox;
  }

  // Top strip: Equipped 3 slots (clicking Secondary swaps with Primary immediately!)
  const eqSlots: Array<{ label: string; item: GearItem | null; isSec?: boolean }> = [
    { label: '主武器', item: loadout.primary },
    { label: '副武器', item: loadout.secondary, isSec: true },
    { label: '圣物核', item: loadout.core },
  ];
  armoryEquippedSlots.innerHTML = '';
  for (const s of eqSlots) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `gear-card equipped-mark${s.item ? ` rarity-${s.item.rarity}` : ''}`;
    btn.innerHTML = s.item
      ? `
        <span class="gear-badge">${RARITY_META[s.item.rarity].shortLabel}</span>
        <span class="gear-eq-tag">${s.label}</span>
        <span class="gear-ico">${getGearIcon(s.item)}</span>
        <span class="gear-name">${s.item.name}</span>
        <span class="gear-trait">${getGearTraitHint(s.item)}</span>
        <span class="gear-sub">${s.isSec ? `战力 ${s.item.power} · 点换主手` : `战力 ${s.item.power}`}</span>
      `
      : `
        <span class="gear-badge">${s.label}</span>
        <span class="gear-ico" style="opacity:0.25">${ICONS.crate}</span>
        <span class="gear-name" style="opacity:0.45">未装备</span>
        <span class="gear-sub">点击下方装配</span>
      `;
    if (s.item && s.isSec) {
      btn.addEventListener('click', () => equipFromVault(s.item!));
    }
    armoryEquippedSlots.appendChild(btn);
  }

  // Tab 2: 5-Track Star Workshop with concrete numeric effects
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

  // Tab 1 bottom: Deduplicated Permanent Inventory (excludes already-equipped 3 items so ZERO duplicate clutter!)
  armoryVaultGrid.innerHTML = '';
  if (camp.unequippedItems.length === 0) {
    armoryVaultGrid.innerHTML = `<div class="empty-slot-hint">当前全部装备均已穿戴！出征开箱或开启补给箱获取更多装备，3件同款同品质可「三合一」升阶。</div>`;
  } else {
    for (const item of camp.unequippedItems) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `gear-card rarity-${item.rarity}`;
      btn.innerHTML = `
        <span class="gear-badge">${RARITY_META[item.rarity].shortLabel}</span>
        <span class="gear-ico">${getGearIcon(item)}</span>
        <span class="gear-name">${item.name}</span>
        <span class="gear-trait">${getGearTraitHint(item)}</span>
        <span class="gear-sub">${item.category === 'valuable' ? `古董 ✦${item.value}` : `战力 ${item.power}`}</span>
      `;
      btn.addEventListener('click', () => equipFromVault(item));
      armoryVaultGrid.appendChild(btn);
    }
  }

  // Tab 3: Antique Collection Codex
  codexProgress.textContent = `${camp.codexUnlockedCount}/${camp.codexTotalCount}`;
  armoryCodexGrid.innerHTML = '';
  for (const cx of camp.codexItems) {
    const card = document.createElement('div');
    card.className = `codex-card rarity-${cx.rarity}${cx.unlocked ? '' : ' locked'}`;
    card.innerHTML = `
      <div class="codex-ico">${getGearIcon(cx.placeholderItem)}</div>
      <div class="codex-info">
        <strong>${cx.name}</strong>
        <span class="codex-badge">${cx.unlocked ? `已点亮 · 基准估值 ✦${cx.baseDisplayValue}` : `未发现 · 首发现赏金 +✦${cx.firstBonus}`}</span>
        <small>${cx.lore}</small>
      </div>
    `;
    armoryCodexGrid.appendChild(card);
  }

  // Concise single-line action buttons (ZERO text wrapping!)
  btnMergeAll.disabled = camp.mergeableGroups === 0;
  btnMergeAll.innerHTML = `<span class="btn-mini-art">${STUDIO_ICONS.merge}</span><span>${camp.mergeableGroups > 0 ? `三合一 (${camp.mergeableGroups})` : '暂无3合1'}</span>`;

  btnSellValuables.disabled = camp.valuableCount === 0;
  btnSellValuables.innerHTML = `<span class="btn-mini-art">${STUDIO_ICONS.stardust}</span><span>${camp.valuableCount > 0 ? `卖古董 +${camp.valuableSellPreview}` : '无古董'}</span>`;

  btnBuyCrate.disabled = !camp.canBuySupplyCrate;
  btnBuyCrate.innerHTML = `<span class="btn-mini-art">${STUDIO_ICONS.crate}</span><span>补给箱 ✦${camp.supplyCrateCost}</span>`;
}

function setArmoryTab(tab: 'gear' | 'workshop' | 'codex'): void {
  tabArmoryGear.classList.toggle('active', tab === 'gear');
  tabArmoryWorkshop.classList.toggle('active', tab === 'workshop');
  tabArmoryCodex.classList.toggle('active', tab === 'codex');
  armoryPaneGear.classList.toggle('hidden', tab !== 'gear');
  armoryPaneWorkshop.classList.toggle('hidden', tab !== 'workshop');
  armoryPaneCodex.classList.toggle('hidden', tab !== 'codex');
}

function resetToCampScene(): void {
  world = session.createPreviewWorld(20261129);
  renderer.rebuildWorld(world);
}

function openArmoryModal(): void {
  sound.unlock();
  armoryOpen = true;
  startOverlay.classList.add('hidden');
  summaryModal.classList.add('hidden');
  floatingLayer.innerHTML = '';
  portalWorldTag.classList.add('hidden');
  descentWorldTag.classList.add('hidden');
  gateWorldTag.classList.add('hidden');
  resetToCampScene();
  renderer.resetArmoryYaw();
  setArmoryTab('gear');
  renderArmoryModal();
  armoryModal.classList.remove('hidden');
}

function closeArmoryModal(): void {
  cancelActiveInlineAd();
  armoryOpen = false;
  rewardRevealModal.classList.add('hidden');
  armoryModal.classList.add('hidden');
  if (!started) {
    startOverlay.classList.remove('hidden');
    renderLobby();
  }
}

tabArmoryGear.addEventListener('click', () => setArmoryTab('gear'));
tabArmoryWorkshop.addEventListener('click', () => setArmoryTab('workshop'));
tabArmoryCodex.addEventListener('click', () => setArmoryTab('codex'));
const TRACK_CYCLE: readonly (WeaponId | null)[] = [null, 'pistol', 'shotgun', 'railgun'];
btnTrackWeapon.addEventListener('click', () => {
  sound.unlock();
  const cur = session.getVault().trackedWeaponId;
  const next = TRACK_CYCLE[(TRACK_CYCLE.indexOf(cur) + 1) % TRACK_CYCLE.length] ?? null;
  session.dispatch({ type: 'set_tracked_weapon', weaponId: next });
  sound.play('upgrade_pick', performance.now(), 0.75, 1.18, 40, 0);
  renderArmoryModal();
  renderLobby();
});

btnEquipBest.addEventListener('click', () => {
  sound.unlock();
  const res = session.dispatch({ type: 'equip_best' });
  if (res.ok) {
    sound.play('upgrade_pick', performance.now(), 0.9, 1.15, 40, 0);
    renderArmoryModal();
    renderLobby();
    resetToCampScene();
    renderer.triggerShowcaseSwap(world, 0x3df5b0);
  }
});
btnDeployFromArmory.addEventListener('click', () => {
  sound.unlock();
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

btnOpenArmory.addEventListener('click', openArmoryModal);
btnLobbyDust.addEventListener('click', openArmoryModal);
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
  const rm = RARITY_META[rolled.rarity];
  if (rolled.rarity === 'epic' || rolled.rarity === 'legendary') {
    audioBackend.playStudioFanfare(0.75);
  } else {
    sound.playHighlight('parry_chime', performance.now(), 0);
  }
  renderer.triggerShowcaseSwap(world, rm.colorInt);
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

function updatePortalWorldTag(): void {
  portalTagNearTopCenter = false;
  if (!started || raidBagOpen || armoryOpen || (world.phase !== 'combat' && world.phase !== 'bridge_open')) {
    portalWorldTag.classList.add('hidden');
    descentWorldTag.classList.add('hidden');
    gateWorldTag.classList.add('hidden');
    return;
  }

  // Locked Bridge Gate World Tag (clearly tells player why the pink barrier is closed!)
  const vm = world.getHudViewModel();
  if (vm.lockedGateWorldPos) {
    const gScr = renderer.projectToScreen(vm.lockedGateWorldPos.x, 2.35, vm.lockedGateWorldPos.z);
    if (gScr.visible && gScr.x > 40 && gScr.x < window.innerWidth - 40 && gScr.y > 46 && gScr.y < window.innerHeight - 40) {
      gateWorldTag.classList.remove('hidden');
      gateWorldTag.textContent = `清敌解封石桥 · 剩 ${vm.enemiesRemaining} 敌`;
      gateWorldTag.style.left = `${gScr.x}px`;
      gateWorldTag.style.top = `${gScr.y}px`;
    } else {
      gateWorldTag.classList.add('hidden');
    }
  } else {
    gateWorldTag.classList.add('hidden');
  }

  const activeZone = world.getActiveZone();
  const portal = activeZone.portal;
  const inCircleChanneling =
    world.extractingPortalStage === portal.stageIndex && vm.extractionInCircle && world.extractionTimer > 0.02;

  // Green Extraction Portal World Tag (Stage 1 disabled; Stage 2/3 12s holdout; Stage 4 2.2s safe extract)
  if (!portal.enabled || !portal.active || inCircleChanneling) {
    portalWorldTag.classList.add('hidden');
  } else {
    const scr = renderer.projectToScreen(portal.x, 1.05, portal.z);
    const inBounds =
      scr.visible && scr.x > 44 && scr.x < window.innerWidth - 44 && scr.y > -24 && scr.y < window.innerHeight - 30;
    if (!inBounds) {
      portalWorldTag.classList.add('hidden');
    } else {
      const clampedY = Math.max(76, Math.min(window.innerHeight - 40, scr.y));
      portalWorldTag.classList.remove('hidden');
      const holdoutPaused = portal.stageIndex < 4 && world.extractionTimer > 0.05;
      portalWorldTag.classList.toggle('channeling', holdoutPaused);
      portalWorldTag.textContent =
        portal.stageIndex === 4
          ? '🟢 归航绿门 · 100%安全归仓'
          : holdoutPaused
            ? `警报守点撤离 · 速回圈内 ${vm.extractionSecondsLeft.toFixed(1)}s`
            : '绿光撤离信标 · 入圈坚守12秒';
      portalWorldTag.style.left = `${Math.max(108, Math.min(window.innerWidth - 108, scr.x))}px`;
      portalWorldTag.style.top = `${clampedY}px`;
      portalTagNearTopCenter = clampedY < 120 && Math.abs(scr.x - window.innerWidth * 0.5) < 190;
    }
  }

  // Stage 4 Right Red Abyss-Descent Portal World Tag
  const descentPortal = activeZone.descentPortal;
  if (!descentPortal || !descentPortal.enabled || !descentPortal.active || vm.descending) {
    descentWorldTag.classList.add('hidden');
  } else {
    const dScr = renderer.projectToScreen(descentPortal.x, 1.05, descentPortal.z);
    const dInBounds =
      dScr.visible && dScr.x > 44 && dScr.x < window.innerWidth - 44 && dScr.y > -24 && dScr.y < window.innerHeight - 30;
    if (!dInBounds) {
      descentWorldTag.classList.add('hidden');
    } else {
      const clampedDY = Math.max(76, Math.min(window.innerHeight - 40, dScr.y));
      descentWorldTag.classList.remove('hidden');
      descentWorldTag.textContent = `🔴 深潜 D${vm.depthTier + 1} · 携技再战/高爆紫装`;
      descentWorldTag.style.left = `${Math.max(108, Math.min(window.innerWidth - 108, dScr.x))}px`;
      descentWorldTag.style.top = `${clampedDY}px`;
      if (clampedDY < 120 && Math.abs(dScr.x - window.innerWidth * 0.5) < 190) {
        portalTagNearTopCenter = true;
      }
    }
  }
}

function updateEdgeIndicators(): void {
  updatePortalWorldTag();
  if (!started || raidBagOpen || (world.phase !== 'combat' && world.phase !== 'bridge_open')) {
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
    const bridge = world.map.bridges.find((b) => b.fromStage === world.stageIndex);
    if (bridge) {
      targets.push({
        wx: bridge.x1 + (bridge.x2 - bridge.x1) * 0.35,
        wz: bridge.z1 + (bridge.z2 - bridge.z1) * 0.35,
        cls: 'bridge',
        prio: 1,
      });
    }
  }

  // Cap chest arrows to max 1 during Boss fight so Boss arena stays visually crisp!
  let chestCount = 0;
  for (let i = 0; i < world.pickups.length; i++) {
    const pk = world.pickups[i]!;
    if (!pk.alive) continue;
    if (pk.kind === 'chest' || (pk.kind === 'loot' && (pk.rarity === 'epic' || pk.rarity === 'legendary'))) {
      if (bossActive && chestCount >= 1) continue;
      chestCount++;
      targets.push({ wx: pk.x, wz: pk.z, cls: 'chest', prio: 2 });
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
    if (hasCentralPit && getZoneIndexAt(world.map, pxNow, pzNow) === activeZone.stageIndex) {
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

  // Draw Bridges (open glowing cyan conduit vs locked crimson barrier)
  for (const b of world.map.bridges) {
    const open = world.unlockedStage >= b.toStage;
    ctx.strokeStyle = open ? 'rgba(77, 240, 230, 0.85)' : 'rgba(255, 76, 106, 0.48)';
    ctx.lineWidth = Math.max(4.5, b.halfWidth * 2 * scale);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(toX(b.x1), toY(b.z1));
    ctx.lineTo(toX(b.x2), toY(b.z2));
    ctx.stroke();
    if (!open) {
      const gx = toX(b.gateX);
      const gy = toY(b.gateZ);
      ctx.strokeStyle = '#ff4c6a';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(gx, gy, 3.2, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Draw All 4 Islands with Distinct Walkable Corridors & Glowing Pit Rims
  for (const z of world.map.zones) {
    const unlocked = world.unlockedStage >= z.stageIndex;
    const isCurrent = world.stageIndex === z.stageIndex;
    ctx.fillStyle = z.cleared
      ? 'rgba(61, 245, 176, 0.24)'
      : isCurrent
        ? 'rgba(245, 198, 118, 0.30)'
        : unlocked
          ? 'rgba(130, 185, 220, 0.22)'
          : 'rgba(110, 128, 165, 0.14)';
    ctx.strokeStyle = z.cleared ? '#3df5b0' : isCurrent ? '#ffe08a' : unlocked ? '#7ec8e3' : 'rgba(160, 175, 205, 0.32)';
    ctx.lineWidth = isCurrent ? 2.0 : 1.3;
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
      ctx.strokeStyle = 'rgba(255, 140, 66, 0.78)';
      ctx.lineWidth = 1.4;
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
      ctx.strokeStyle = 'rgba(77, 240, 230, 0.78)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(cx, cy, z.radius * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Extraction Portal Diamond Marker (skipped on Stage 1 where portal is disabled!)
    if (z.portal.enabled) {
      const px = toX(z.portal.x);
      const py = toY(z.portal.z);
      const pr = z.portal.active ? 5.2 : 2.8;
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
      const dr = z.descentPortal.active ? 5.2 : 2.8;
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

  // Unopened Supply Chests (gold dots)
  for (const pk of world.pickups) {
    if (!pk.alive || pk.kind !== 'chest') continue;
    ctx.fillStyle = '#ffe066';
    ctx.fillRect(toX(pk.x) - 2, toY(pk.z) - 2, 4, 4);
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

function setPaused(next: boolean): void {
  if (!started || runSettled) return;
  paused = next;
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
  portalWorldTag.classList.add('hidden');
  descentWorldTag.classList.add('hidden');
  gateWorldTag.classList.add('hidden');
  ftueBanner.classList.add('hidden');
  btnDash.classList.remove('parry-alert');
  lastRenderedUpgradeKey = '__dirty__';
  lastOwnedUpgradeKey = '__dirty__';
  lastWeaponKey = '__dirty__';
}

function ensureCurrentRaidSettled(): number {
  if (!started) return 0;
  if (world.phase !== 'defeat' && world.phase !== 'extracted' && world.phase !== 'victory') {
    return 0;
  }
  const res = session.dispatch({
    type: 'commit_raid_settlement',
    runId: world.runId,
    settlement: world.getRaidSettlement(),
  });
  return res.settlementOutcome?.codexBonusStardust ?? 0;
}

function returnToBaseLobby(): void {
  cancelActiveInlineAd();
  ensureCurrentRaidSettled();
  started = false;
  runSettled = false;
  paused = false;
  raidBagOpen = false;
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
  if (armoryOpen || raidBagOpen || !started) return;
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

  for (let i = 0; i < events.length; i++) {
    const ev = events[i]!;
    if (ev.type === 'shot') {
      if (ev.weapon === 'shotgun') {
        sound.play('pistol_overcharge', nowMs, 0.85, 0.78, 42, panOf(ev.x));
      } else if (ev.weapon === 'railgun') {
        sound.play('pistol_overcharge', nowMs, 0.85, 1.32, 42, panOf(ev.x));
      } else {
        sound.playShot(nowMs, ev.overcharge, panOf(ev.x));
      }
    } else if (ev.type === 'dash_start') {
      sound.play('dash_whoosh', nowMs, 0.72, 1.0, 50, 0);
    } else if (ev.type === 'slash') {
      sound.play(ev.heavy ? 'heavy_blast' : 'sword_slash', nowMs, ev.heavy ? 0.9 : 0.76, 1.0, 40, 0);
    } else if (ev.type === 'lightning_arc') {
      sound.play('lightning_zap', nowMs, 0.6, 1.05, 55, panOf(ev.x2));
    } else if (ev.type === 'prop_hit') {
      sound.play('ceramic_break_0', nowMs, 0.42, 1.18, 40, panOf(ev.x));
    } else if (ev.type === 'prop_shattered') {
      sound.playVoxelBreak(nowMs, ev.kind === 'pillar' || ev.kind === 'parapet', panOf(ev.x));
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
      showLootToast(ev.item, ev.inSafeBox, ev.bouncedFromSafe);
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
      sound.play('upgrade_pick', nowMs, 0.95, 1.12, 40, panOf(ev.x));
      spawnFloatingText(ev.x, 1.6, ev.z, '物资箱开启!', 'crit');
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
  cancelActiveInlineAd();
  raidBagOpen = false;
  raidBagModal.classList.add('hidden');
  upgradeModal.classList.add('hidden');

  const vm = world.getHudViewModel();
  const s = world.getRaidSettlement();

  // If safely extracted OR no emergency revive left, commit idempotently into Vault right away!
  const canEmergencyRevive =
    !extracted &&
    vm.emergencyReviveAvailable &&
    session.canOfferRewardedAd('emergency_revive', world.runId, 'defeat_revive');
  if (!canEmergencyRevive) {
    lastCodexBonus = ensureCurrentRaidSettled();
    renderLobby();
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
  sumKeptVal.textContent = `✦${s.keptValue}`;
  sumParry.textContent = String(vm.kills);

  settleKeptTitle.textContent = extracted ? '全部战利品永久入库' : '保险箱已保全 (不丢失)';
  settleKeptCount.textContent = `${s.keptItems.length} 件`;
  settleKeptList.innerHTML =
    s.keptItems.length > 0
      ? s.keptItems
          .map(
            (it) =>
              `<span class="settle-item-chip rarity-${it.rarity}"><span class="gear-ico">${getGearIcon(it)}</span>${it.name}</span>`,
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
  upgradeModalHead.innerHTML =
    vm.stageIndex === 1
      ? '<span>✦</span>星穹赐福 · 前哨已清场，石桥已解封<span>✦</span>'
      : vm.stageIndex >= 4
        ? '<span>✦</span>星穹赐福 · 首领伏诛，双门已开启<span>✦</span>'
        : '<span>✦</span>星穹赐福 · 本岛清场，撤离信标与石桥开启<span>✦</span>';
  const altarTargetId = `altar_${world.upgradeOfferSeq}`;
  const canAdReroll =
    vm.rerollsRemaining <= 0 &&
    session.canOfferRewardedAd('reroll_upgrade', world.runId, altarTargetId);
  const key =
    `${vm.rerollsRemaining}|${canAdReroll ? 1 : 0}|${vm.hp}|` +
    vm.upgradeChoices.map((c) => `${c.def.id}:${c.nextLevel}:${c.isNewWeapon ? 1 : 0}`).join(',');
  if (key === lastRenderedUpgradeKey) return;
  lastRenderedUpgradeKey = key;

  upgradeCardsEl.innerHTML = '';
  vm.upgradeChoices.forEach((choice, idx) => {
    const isWeapon = Boolean(choice.def.weaponId);
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `up-card ${choice.def.accent}${isWeapon ? ' weapon-card' : ''}`;
    const badgeTag = choice.isNewWeapon
      ? `<span class="up-syn-tag">新枪</span>`
      : choice.isSynergy
        ? `<span class="up-syn-tag">共鸣</span>`
        : '';
    const lvlText = isWeapon ? `T${choice.nextLevel}` : `Lv.${choice.nextLevel}`;
    card.innerHTML = `
      <div class="up-ribbon"><span>${choice.def.archetypeLabel}</span>${badgeTag}</div>
      <div class="up-pedestal"><span class="up-ico">${UPGRADE_ICON[choice.def.id]}</span></div>
      <div class="up-body">
        <span class="up-name">${choice.def.name}</span>
        <span class="up-spec">${choice.desc}</span>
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
  const rawOnBridge = getZoneIndexAt(world.map, world.player.x, world.player.z) === 0;
  const activeBridge = rawOnBridge
    ? world.map.bridges.find(
        (b) =>
          world.player.z <= Math.max(b.z1, b.z2) + 2.5 &&
          world.player.z >= Math.min(b.z1, b.z2) - 2.5,
      )
    : undefined;
  const onBridge = Boolean(activeBridge && world.unlockedStage >= activeBridge.toStage);
  const isCleared = !onBridge && (vm.bridgeOpen || world.getActiveZone().cleared);
  hudObjective.classList.toggle('cleared', isCleared);
  if (onBridge) {
    hudObjective.textContent =
      vm.enemiesRemaining > 0 ? `石桥遭遇战 · 剩 ${vm.enemiesRemaining} 敌` : '跨桥推进 · 前往下一浮岛';
  } else if (isCleared) {
    hudObjective.textContent =
      vm.stageIndex === 1
        ? '前哨清场 · 搜宝箱过石桥'
        : vm.stageIndex >= 4
          ? `双门抉择 · 绿门归仓 / 红门D${vm.depthTier + 1}`
          : '已清场 · 12s守撤 / 过石桥';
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

  const showToast =
    vm.extracting || vm.descending || hasBoss || portalTagNearTopCenter
      ? ''
      : onBridge
        ? vm.enemiesRemaining > 0
          ? '桥面伏兵来袭！迎战或冲向对岸'
          : '已离开安全区 · 跨桥进入下一浮岛'
        : vm.bridgeOpen
          ? vm.stageIndex === 1
            ? '前哨已清场！搜刮宝箱后踏上石桥前往第 2 岛'
            : vm.stageIndex >= 4
              ? `首领伏诛！左绿门100%安全归仓 · 右红门深潜 D${vm.depthTier + 1}`
              : '本岛已安全！入绿圈坚守12秒撤离，或过桥挑战下岛'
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

  const ownedKey = vm.ownedUpgrades.map((o) => `${o.def.id}:${o.level}`).join(',');
  if (ownedKey !== lastOwnedUpgradeKey) {
    lastOwnedUpgradeKey = ownedKey;
    ownedIconsEl.innerHTML = vm.ownedUpgrades
      .map(
        (o) =>
          `<span class="owned-ico-badge ${o.def.accent}" title="${o.def.name}">${UPGRADE_ICON[o.def.id]}${o.level > 1 ? `<sup>${o.level}</sup>` : ''}</span>`,
      )
      .join('');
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
  if (started && !paused && !raidBagOpen && !armoryOpen) {
    while (accumulator >= FIXED_DT) {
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
