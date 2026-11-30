import './style.css';
import {
  AuroraWorld,
  CORE_RELIC_META,
  countMergeableGroups,
  createStarterVault,
  getLoadoutPowerScore,
  mergeAllInVault,
  RARITY_META,
  resolvePlayerLoadout,
  rollLootItem,
  SeededRng,
  sellAllValuablesInVault,
  sortVaultItems,
  WEAPON_GEAR_META,
  type AutoTargetInfo,
  type DifficultyId,
  type GearItem,
  type HudViewModel,
  type InputState,
  type MetaBonus,
  type SimEvent,
  type VaultState,
  type WeaponId,
} from '@aurora-voxel/core';
import { SoundEngine } from '@aurora-voxel/audio';
import { AuroraRenderer, type CameraViewMode, type DragPreviewState } from '@aurora-voxel/render';
import { ART_ICONS, getGearIcon, ICONS, STUDIO_ICONS, UPGRADE_ICON, WEAPON_SHORT_NAME } from './icons.ts';
import { WebAudioBackend } from './web-audio.ts';

const VAULT_SAVE_KEY = 'celestial_kiln_extraction_v3';
const SAFEBOX_UPGRADE_COST = 220;
const SUPPLY_CRATE_COST = 120;

function loadVault(): VaultState {
  try {
    const raw = localStorage.getItem(VAULT_SAVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<VaultState>;
      const starter = createStarterVault();
      const items = Array.isArray(parsed.items) && parsed.items.length > 0 ? parsed.items : starter.items;
      const v: VaultState = {
        stardustBank: typeof parsed.stardustBank === 'number' ? parsed.stardustBank : starter.stardustBank,
        safeBoxSlots: Math.max(2, Math.min(3, parsed.safeBoxSlots ?? 2)),
        items,
        equippedPrimaryUid: parsed.equippedPrimaryUid ?? starter.equippedPrimaryUid,
        equippedSecondaryUid: parsed.equippedSecondaryUid ?? starter.equippedSecondaryUid,
        equippedCoreUid: parsed.equippedCoreUid ?? starter.equippedCoreUid,
        meta: {
          dashLevel: Math.min(1, Math.max(0, parsed.meta?.dashLevel ?? 0)),
          reviveLevel: Math.min(1, Math.max(0, parsed.meta?.reviveLevel ?? 0)),
          hpLevel: Math.min(3, Math.max(0, parsed.meta?.hpLevel ?? 0)),
        },
        runs: parsed.runs ?? 0,
        extractions: parsed.extractions ?? 0,
        totalLootValue: parsed.totalLootValue ?? 0,
      };
      sortVaultItems(v);
      return v;
    }
  } catch {
    // ignore storage failures
  }
  const fresh = createStarterVault();
  sortVaultItems(fresh);
  return fresh;
}

function persistVault(v: VaultState): void {
  try {
    localStorage.setItem(VAULT_SAVE_KEY, JSON.stringify(v));
  } catch {
    // ignore storage failures
  }
}

interface MetaShopItem {
  key: keyof MetaBonus;
  name: string;
  icon: string;
  maxLevel: number;
  costs: number[];
}

const META_ITEMS: readonly MetaShopItem[] = [
  { key: 'dashLevel', name: '二段冲刺', icon: STUDIO_ICONS.relicDash, maxLevel: 1, costs: [75] },
  { key: 'reviveLevel', name: '免死星盾', icon: STUDIO_ICONS.relicShield, maxLevel: 1, costs: [110] },
  { key: 'hpLevel', name: '气血 +20', icon: STUDIO_ICONS.relicVital, maxLevel: 3, costs: [40, 60, 85] },
];

let vault: VaultState = loadVault();
let selectedDifficulty: DifficultyId = 'standard';

// DOM refs
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
const minimapCtx = minimapCanvas.getContext('2d')!;
const minimapPanel = document.getElementById('minimap-panel') as HTMLDivElement;
const floatingLayer = document.getElementById('floating-text-layer') as HTMLDivElement;
const portalWorldTag = document.getElementById('portal-world-tag') as HTMLDivElement;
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

// Seamless 3D Armory Stage DOM
const armoryModal = document.getElementById('armory-modal') as HTMLDivElement;
const armoryTurntableZone = document.getElementById('armory-turntable-zone') as HTMLDivElement;
const btnCloseArmory = document.getElementById('btn-close-armory') as HTMLButtonElement;
const btnDeployFromArmory = document.getElementById('btn-deploy-from-armory') as HTMLButtonElement;
const tabArmoryGear = document.getElementById('tab-armory-gear') as HTMLButtonElement;
const tabArmoryWorkshop = document.getElementById('tab-armory-workshop') as HTMLButtonElement;
const armoryPaneGear = document.getElementById('armory-pane-gear') as HTMLDivElement;
const armoryPaneWorkshop = document.getElementById('armory-pane-workshop') as HTMLDivElement;
const armoryActiveWpnName = document.getElementById('armory-active-wpn-name') as HTMLElement;
const armoryActiveWpnSpec = document.getElementById('armory-active-wpn-spec') as HTMLSpanElement;
const armoryBankVal = document.getElementById('armory-bank-val') as HTMLElement;
const armoryPowerVal = document.getElementById('armory-power-val') as HTMLElement;
const armoryEquippedSlots = document.getElementById('armory-equipped-slots') as HTMLDivElement;
const armoryMetaGrid = document.getElementById('armory-meta-grid') as HTMLDivElement;
const btnArmorySafeboxUp = document.getElementById('btn-armory-safebox-up') as HTMLButtonElement;
const armoryVaultCount = document.getElementById('armory-vault-count') as HTMLSpanElement;
const armoryVaultGrid = document.getElementById('armory-vault-grid') as HTMLDivElement;
const btnMergeAll = document.getElementById('btn-merge-all') as HTMLButtonElement;
const btnSellValuables = document.getElementById('btn-sell-valuables') as HTMLButtonElement;
const btnBuyCrate = document.getElementById('btn-buy-crate') as HTMLButtonElement;

// HUD DOM
const hudRoot = document.getElementById('hud-root') as HTMLDivElement;
const vitalChip = document.getElementById('vital-chip') as HTMLDivElement;
const hudStage = document.getElementById('hud-stage') as HTMLSpanElement;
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
const zoneToast = document.getElementById('zone-toast') as HTMLDivElement;
const lootToast = document.getElementById('loot-toast') as HTMLDivElement;

const btnRaidBag = document.getElementById('btn-raid-bag') as HTMLButtonElement;
const hudSafeCount = document.getElementById('hud-safe-count') as HTMLSpanElement;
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
const upgradeCardsEl = document.getElementById('upgrade-cards') as HTMLDivElement;
const btnReroll = document.getElementById('btn-reroll') as HTMLButtonElement;
const btnShrineHeal = document.getElementById('btn-shrine-heal') as HTMLButtonElement;

// Settlement Summary Modal DOM
const summaryModal = document.getElementById('summary-modal') as HTMLDivElement;
const summaryCard = document.getElementById('summary-card') as HTMLDivElement;
const summaryEmblem = document.getElementById('summary-emblem') as HTMLDivElement;
const summarySub = document.getElementById('summary-sub') as HTMLSpanElement;
const summaryTitle = document.getElementById('summary-title') as HTMLHeadingElement;
const sumDust = document.getElementById('sum-dust') as HTMLElement;
const sumKeptVal = document.getElementById('sum-kept-val') as HTMLElement;
const sumParry = document.getElementById('sum-parry') as HTMLElement;
const settleKeptTitle = document.getElementById('settle-kept-title') as HTMLSpanElement;
const settleKeptCount = document.getElementById('settle-kept-count') as HTMLElement;
const settleKeptList = document.getElementById('settle-kept-list') as HTMLDivElement;
const settleLostCol = document.getElementById('settle-lost-col') as HTMLDivElement;
const settleLostCount = document.getElementById('settle-lost-count') as HTMLElement;
const settleLostList = document.getElementById('settle-lost-list') as HTMLDivElement;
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
document.getElementById('ico-armory-safebox')!.innerHTML = STUDIO_ICONS.safebox;
document.getElementById('ico-btn-armory')!.innerHTML = STUDIO_ICONS.crate;
document.getElementById('ico-lobby-safe')!.innerHTML = STUDIO_ICONS.safebox;
document.getElementById('ico-hud-safe')!.innerHTML = STUDIO_ICONS.safebox;
document.getElementById('ico-hud-bag')!.innerHTML = STUDIO_ICONS.crate;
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

document.querySelectorAll<HTMLButtonElement>('.diff-opt').forEach((btn) => {
  btn.addEventListener('click', () => {
    selectedDifficulty = (btn.dataset.diff as DifficultyId) || 'standard';
    document.querySelectorAll('.diff-opt').forEach((b) => b.classList.toggle('active', b === btn));
  });
});

const audioBackend = new WebAudioBackend();
const sound = new SoundEngine(audioBackend);
let world = createRaidWorld(20261129);
const renderer = new AuroraRenderer(
  {
    canvas,
    getWidth: () => window.innerWidth,
    getHeight: () => window.innerHeight,
    getDpr: () => window.devicePixelRatio || 1,
    getClientRect: () => canvas.getBoundingClientRect(),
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

function createRaidWorld(seed: number): AuroraWorld {
  const loadout = resolvePlayerLoadout(vault);
  return new AuroraWorld(seed, loadout.meta, selectedDifficulty, loadout.primary.weaponId ?? 'pistol', loadout);
}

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

function showLootToast(item: GearItem, inSafeBox: boolean): void {
  const rm = RARITY_META[item.rarity];
  lootToast.className = `loot-toast rarity-${item.rarity}`;
  lootToast.innerHTML = `[${rm.label}] ${item.name} · ✦${item.value}${inSafeBox ? ' · 已入保险箱' : ''}`;
  if (lootToastTimer) clearTimeout(lootToastTimer);
  lootToastTimer = setTimeout(() => lootToast.classList.add('hidden'), 1800);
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
  if (item.category === 'core' && item.coreKind) return CORE_RELIC_META[item.coreKind].statHint;
  return `估值 ✦${item.value}`;
}

// === Lobby & Armory Rendering ===
function renderLobby(): void {
  const loadout = resolvePlayerLoadout(vault);
  const power = getLoadoutPowerScore(loadout);
  titleStardustBank.textContent = String(vault.stardustBank);
  lobbyPowerVal.textContent = String(power);
  lobbySafeText.textContent = `星穹保险箱 ${vault.safeBoxSlots}格 · 阵亡保底`;

  const merges = countMergeableGroups(vault);
  const valCount = vault.items.filter((i) => i.category === 'valuable').length;
  const alerts = merges + valCount;
  armoryRedDot.classList.toggle('hidden', alerts === 0);
  if (alerts > 0) armoryRedDot.textContent = String(alerts);

  const slots: Array<{ label: string; item: GearItem | null }> = [
    { label: '主武器', item: loadout.primary },
    { label: '副武器', item: loadout.secondary },
    { label: '核心圣物', item: loadout.core },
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
  sound.play('upgrade_pick', performance.now(), 0.72, 1.12, 40, 0);
  if (item.category === 'core') {
    vault.equippedCoreUid = vault.equippedCoreUid === item.uid ? null : item.uid;
  } else if (item.category === 'weapon') {
    if (vault.equippedPrimaryUid === item.uid) {
      // already primary -> no-op
    } else if (vault.equippedSecondaryUid === item.uid) {
      // swap secondary into primary!
      const prevPrimary = vault.equippedPrimaryUid;
      vault.equippedPrimaryUid = item.uid;
      vault.equippedSecondaryUid = prevPrimary;
    } else {
      // Equip into secondary if empty, else replace primary & demote old primary to secondary!
      if (!vault.equippedSecondaryUid) {
        vault.equippedSecondaryUid = item.uid;
      } else {
        const prevPrimary = vault.equippedPrimaryUid;
        vault.equippedPrimaryUid = item.uid;
        vault.equippedSecondaryUid = prevPrimary;
      }
    }
  }
  sortVaultItems(vault);
  persistVault(vault);
  renderArmoryModal();
  renderLobby();
  if (!started) {
    world = createRaidWorld(20261129);
    renderer.rebuildWorld(world);
    renderer.triggerShowcaseSwap(world, RARITY_META[item.rarity].colorInt);
  }
}

function renderArmoryModal(): void {
  sortVaultItems(vault);
  const loadout = resolvePlayerLoadout(vault);
  armoryBankVal.textContent = String(vault.stardustBank);
  armoryPowerVal.textContent = String(getLoadoutPowerScore(loadout));
  armoryVaultCount.textContent = `${vault.items.length} 件`;

  const prim = loadout.primary;
  armoryActiveWpnName.textContent = prim.name;
  armoryActiveWpnSpec.textContent = `${RARITY_META[prim.rarity].label} · ${getGearTraitHint(prim)} · 战力 ${prim.power}`;

  // Safe Box 2 -> 3 upgrade button
  if (vault.safeBoxSlots >= 3) {
    btnArmorySafeboxUp.textContent = '保险箱 3/3 已满';
    btnArmorySafeboxUp.disabled = true;
  } else {
    btnArmorySafeboxUp.textContent = `保险箱+1格 (✦${SAFEBOX_UPGRADE_COST})`;
    btnArmorySafeboxUp.disabled = vault.stardustBank < SAFEBOX_UPGRADE_COST;
  }

  // Left: Equipped 3 slots
  const eqSlots: Array<{ label: string; item: GearItem | null }> = [
    { label: '主武器', item: loadout.primary },
    { label: '副武器', item: loadout.secondary },
    { label: '圣物核', item: loadout.core },
  ];
  armoryEquippedSlots.innerHTML = '';
  for (const s of eqSlots) {
    const div = document.createElement('div');
    div.className = `gear-card equipped-mark${s.item ? ` rarity-${s.item.rarity}` : ''}`;
    div.innerHTML = s.item
      ? `
        <span class="gear-badge">${RARITY_META[s.item.rarity].shortLabel}</span>
        <span class="gear-eq-tag">${s.label}</span>
        <span class="gear-ico">${getGearIcon(s.item)}</span>
        <span class="gear-name">${s.item.name}</span>
        <span class="gear-trait">${getGearTraitHint(s.item)}</span>
        <span class="gear-sub">战力 ${s.item.power}</span>
      `
      : `
        <span class="gear-badge">${s.label}</span>
        <span class="gear-ico" style="opacity:0.25">${ICONS.crate}</span>
        <span class="gear-name" style="opacity:0.45">未装备</span>
        <span class="gear-sub">点击右侧装配</span>
      `;
    armoryEquippedSlots.appendChild(div);
  }

  // Left bottom: Star Workshop Meta Relics
  armoryMetaGrid.innerHTML = '';
  for (const item of META_ITEMS) {
    const lvl = vault.meta[item.key];
    const maxed = lvl >= item.maxLevel;
    const cost = maxed ? 0 : item.costs[lvl]!;
    const canBuy = !maxed && vault.stardustBank >= cost;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `meta-tile${canBuy ? ' can-buy' : ''}${maxed ? ' is-max' : ''}`;
    btn.disabled = !canBuy;
    let pipsHtml = '';
    for (let i = 0; i < item.maxLevel; i++) {
      pipsHtml += `<i class="relic-pip${i < lvl ? ' filled' : ''}"></i>`;
    }
    btn.innerHTML = `
      <div class="relic-socket">${item.icon}</div>
      <span class="meta-tile-name">${item.name}</span>
      <div class="relic-pips">${pipsHtml}</div>
      <span class="relic-cta">${maxed ? '已满级' : `✦ ${cost}`}</span>
    `;
    btn.addEventListener('click', () => {
      if (maxed || vault.stardustBank < cost) return;
      sound.unlock();
      vault.stardustBank -= cost;
      vault.meta[item.key] = lvl + 1;
      persistVault(vault);
      sound.play('upgrade_pick', performance.now(), 0.9, 1.0, 50, 0);
      renderArmoryModal();
      renderLobby();
    });
    armoryMetaGrid.appendChild(btn);
  }

  // Right: Permanent Vault Grid
  armoryVaultGrid.innerHTML = '';
  if (vault.items.length === 0) {
    armoryVaultGrid.innerHTML = `<div class="empty-slot-hint">仓库空空如也，背装出征搜刮吧！</div>`;
  } else {
    for (const item of vault.items) {
      const eqLabel =
        item.uid === vault.equippedPrimaryUid
          ? '主'
          : item.uid === vault.equippedSecondaryUid
            ? '副'
            : item.uid === vault.equippedCoreUid
              ? '核'
              : '';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `gear-card rarity-${item.rarity}${eqLabel ? ' equipped-mark' : ''}`;
      btn.innerHTML = `
        <span class="gear-badge">${RARITY_META[item.rarity].shortLabel}</span>
        ${eqLabel ? `<span class="gear-eq-tag">${eqLabel}</span>` : ''}
        <span class="gear-ico">${getGearIcon(item)}</span>
        <span class="gear-name">${item.name}</span>
        <span class="gear-trait">${getGearTraitHint(item)}</span>
        <span class="gear-sub">${item.category === 'valuable' ? `古董 ✦${item.value}` : `战力 ${item.power}`}</span>
      `;
      btn.addEventListener('click', () => equipFromVault(item));
      armoryVaultGrid.appendChild(btn);
    }
  }

  // Action buttons with cohesive studio hand-painted mini-icons
  const mergeable = countMergeableGroups(vault);
  btnMergeAll.disabled = mergeable === 0;
  btnMergeAll.innerHTML = `<span class="btn-mini-art">${STUDIO_ICONS.portal}</span><span>${mergeable > 0 ? `一键三合一 (${mergeable})` : '暂无3合1'}</span>`;

  const valuables = vault.items.filter((i) => i.category === 'valuable');
  const valSum = valuables.reduce((s, i) => s + i.value, 0);
  btnSellValuables.disabled = valuables.length === 0;
  btnSellValuables.innerHTML = `<span class="btn-mini-art">${STUDIO_ICONS.stardust}</span><span>${valuables.length > 0 ? `出售古董 (+${valSum})` : '无古董'}</span>`;

  btnBuyCrate.disabled = vault.stardustBank < SUPPLY_CRATE_COST;
  btnBuyCrate.innerHTML = `<span class="btn-mini-art">${STUDIO_ICONS.crate}</span><span>补给箱 ✦${SUPPLY_CRATE_COST}</span>`;
}

function setArmoryTab(tab: 'gear' | 'workshop'): void {
  tabArmoryGear.classList.toggle('active', tab === 'gear');
  tabArmoryWorkshop.classList.toggle('active', tab === 'workshop');
  armoryPaneGear.classList.toggle('hidden', tab !== 'gear');
  armoryPaneWorkshop.classList.toggle('hidden', tab !== 'workshop');
}

function openArmoryModal(): void {
  sound.unlock();
  armoryOpen = true;
  startOverlay.classList.add('hidden');
  summaryModal.classList.add('hidden');
  renderer.resetArmoryYaw();
  setArmoryTab('gear');
  renderArmoryModal();
  armoryModal.classList.remove('hidden');
}

function closeArmoryModal(): void {
  armoryOpen = false;
  armoryModal.classList.add('hidden');
  if (!started) {
    startOverlay.classList.remove('hidden');
    renderLobby();
  }
}

tabArmoryGear.addEventListener('click', () => setArmoryTab('gear'));
tabArmoryWorkshop.addEventListener('click', () => setArmoryTab('workshop'));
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
  if (vault.safeBoxSlots >= 3 || vault.stardustBank < SAFEBOX_UPGRADE_COST) return;
  sound.unlock();
  vault.stardustBank -= SAFEBOX_UPGRADE_COST;
  vault.safeBoxSlots = 3;
  persistVault(vault);
  sound.playHighlight('parry_chime', performance.now(), 0);
  renderArmoryModal();
  renderLobby();
});

btnMergeAll.addEventListener('click', () => {
  sound.unlock();
  const res = mergeAllInVault(vault);
  if (res.mergedCount > 0) {
    persistVault(vault);
    audioBackend.playStudioFanfare(0.75);
    renderArmoryModal();
    renderLobby();
  }
});

btnSellValuables.addEventListener('click', () => {
  sound.unlock();
  const res = sellAllValuablesInVault(vault);
  if (res.soldCount > 0) {
    persistVault(vault);
    sound.play('upgrade_pick', performance.now(), 0.9, 1.25, 40, 0);
    renderArmoryModal();
    renderLobby();
  }
});

btnBuyCrate.addEventListener('click', () => {
  if (vault.stardustBank < SUPPLY_CRATE_COST) return;
  sound.unlock();
  vault.stardustBank -= SUPPLY_CRATE_COST;
  const rng = new SeededRng((Date.now() ^ Math.floor(performance.now() * 1000)) >>> 0);
  // Guarantee non-valuable weapon or core gear from Armory Supply Crate!
  let rolled = rollLootItem(rng, 2, 'crate', 'hardcore');
  for (let tries = 0; tries < 5 && rolled.category === 'valuable'; tries++) {
    rolled = rollLootItem(rng, 2, 'crate', 'hardcore');
  }
  vault.items.push(rolled);
  sortVaultItems(vault);
  persistVault(vault);
  sound.playHighlight('parry_chime', performance.now(), 0);
  renderArmoryModal();
  renderLobby();
});

// === Raid Bag Quick Drawer ===
function renderRaidBagDrawer(): void {
  const vm = world.getHudViewModel();
  bagSafeCap.textContent = `${vm.safeBox.length}/${vm.safeBoxSlots}`;
  bagPackCap.textContent = `${vm.backpack.length}/${vm.backpackMaxSlots}`;

  const renderList = (container: HTMLElement, list: GearItem[], isSafe: boolean): void => {
    container.innerHTML = '';
    if (list.length === 0) {
      container.innerHTML = `<div class="empty-slot-hint">${isSafe ? '捡到高价值战利品会自动锁入保险箱' : '普通背包暂无战利品'}</div>`;
      return;
    }
    for (const item of list) {
      const pinned = world.player.pinnedSafeUids.includes(item.uid);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `gear-card rarity-${item.rarity}`;
      card.innerHTML = `
        <span class="gear-badge">${RARITY_META[item.rarity].shortLabel}</span>
        ${pinned ? `<span class="gear-eq-tag">锁</span>` : isSafe ? `<span class="gear-eq-tag">保</span>` : ''}
        <span class="gear-ico">${getGearIcon(item)}</span>
        <span class="gear-name">${item.name}</span>
        <span class="gear-sub">${item.category === 'weapon' ? '点击试用/锁定' : `✦${item.value}`}</span>
      `;
      card.addEventListener('click', () => {
        sound.unlock();
        if (item.category === 'weapon') {
          world.fieldEquipLootedWeapon(item.uid);
        }
        world.togglePinSafeItem(item.uid);
        sound.play('upgrade_pick', performance.now(), 0.72, 1.15, 40, 0);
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

function updatePortalWorldTag(): void {
  if (!started || raidBagOpen || armoryOpen || (world.phase !== 'combat' && world.phase !== 'bridge_open')) {
    portalWorldTag.classList.add('hidden');
    return;
  }
  const portal = world.getActiveZone().portal;
  if (!portal.active) {
    portalWorldTag.classList.add('hidden');
    return;
  }
  const scr = renderer.projectToScreen(portal.x, 2.35, portal.z);
  const inBounds = scr.visible && scr.x > 40 && scr.x < window.innerWidth - 40 && scr.y > 46 && scr.y < window.innerHeight - 40;
  if (!inBounds) {
    portalWorldTag.classList.add('hidden');
    return;
  }
  const channeling = world.extractingPortalStage === portal.stageIndex && world.extractionTimer > 0.02;
  portalWorldTag.classList.remove('hidden');
  portalWorldTag.classList.toggle('channeling', channeling);
  portalWorldTag.textContent = channeling
    ? `撤离中 ${Math.max(0, 3.0 - world.extractionTimer).toFixed(1)}s`
    : '撤离点 · 站3秒';
  portalWorldTag.style.left = `${scr.x}px`;
  portalWorldTag.style.top = `${scr.y}px`;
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
  if (activeZone.portal.active) {
    targets.push({
      wx: activeZone.portal.x,
      wz: activeZone.portal.z,
      cls: 'portal',
      prio: 0,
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
    for (let i = 0; i < world.enemies.length; i++) {
      const e = world.enemies[i]!;
      if (!e.alive || e.falling) continue;
      if (e.kind === 'boss') {
        targets.push({ wx: e.x, wz: e.z, cls: 'boss', prio: 1.5 });
      } else if (e.kind === 'sniper' && e.telegraphTimer > 0 && !bossActive) {
        targets.push({ wx: e.x, wz: e.z, cls: 'sniper', prio: 3 + Math.hypot(e.x - px, e.z - pz) * 0.01 });
      }
    }
  }
  targets.sort((a, b) => a.prio - b.prio);

  const placed: Array<{ x: number; y: number }> = [];
  let used = 0;
  for (let i = 0; i < targets.length && used < edgeArrowPool.length; i++) {
    const t = targets[i]!;
    const s = renderer.projectToScreen(t.wx, 0.8, t.wz);
    const onScreen = s.visible && s.x >= padX && s.x <= w - padX && s.y >= padTop && s.y <= h - padBottom;
    if (onScreen) continue;

    let dx = s.x - cx;
    let dy = s.y - cy;
    if (!s.visible) {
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

    // Keep arrows cleanly clear of top-center Boss HP pill
    if (bossActive && ey < 86 && ex > w * 0.28 && ex < w * 0.72) {
      ex = ex < cx ? w * 0.27 : w * 0.73;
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

  const scale = 0.54;
  const toX = (wx: number): number => 36 + wx * scale;
  const toY = (wz: number): number => H - 16 + wz * scale;

  for (const b of world.map.bridges) {
    ctx.strokeStyle = world.unlockedStage >= b.toStage ? '#4df0e6' : 'rgba(255,62,108,0.55)';
    ctx.lineWidth = Math.max(2.5, b.halfWidth * 2 * scale);
    ctx.beginPath();
    ctx.moveTo(toX(b.x1), toY(b.z1));
    ctx.lineTo(toX(b.x2), toY(b.z2));
    ctx.stroke();
  }

  for (const z of world.map.zones) {
    const unlocked = world.unlockedStage >= z.stageIndex;
    ctx.fillStyle = z.cleared
      ? 'rgba(61,245,176,0.22)'
      : unlocked
        ? 'rgba(245,198,118,0.28)'
        : 'rgba(130,145,175,0.16)';
    ctx.strokeStyle = unlocked ? '#f5c676' : 'rgba(160,175,200,0.35)';
    ctx.lineWidth = 1;
    const cx = toX(z.cx);
    const cy = toY(z.cz);
    if (z.shape === 'twin_fortress') {
      const rw = z.halfW * 2 * scale;
      const rh = z.halfD * 2 * scale;
      ctx.fillRect(cx - rw * 0.5, cy - rh * 0.5, rw, rh);
      ctx.strokeRect(cx - rw * 0.5, cy - rh * 0.5, rw, rh);
      ctx.fillStyle = '#080d1a';
      ctx.fillRect(cx - z.holeHalfW * scale, cy - z.holeHalfD * scale, z.holeHalfW * 2 * scale, z.holeHalfD * 2 * scale);
    } else if (z.shape === 'ring') {
      ctx.beginPath();
      ctx.arc(cx, cy, z.radius * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#080d1a';
      ctx.beginPath();
      ctx.arc(cx, cy, z.holeRadius * scale, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(cx, cy, z.radius * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Draw Extraction Portal Beacon on minimap
    ctx.fillStyle = z.portal.active ? '#3df5b0' : 'rgba(61,245,176,0.28)';
    ctx.beginPath();
    ctx.arc(toX(z.portal.x), toY(z.portal.z), z.portal.active ? 3.2 : 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const e of world.enemies) {
    if (!e.alive || e.falling) continue;
    ctx.fillStyle = e.kind === 'boss' ? '#ffe066' : '#ff3e6c';
    ctx.beginPath();
    ctx.arc(toX(e.x), toY(e.z), e.kind === 'boss' ? 3 : 1.7, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#4df0e6';
  ctx.beginPath();
  ctx.arc(toX(world.player.x), toY(world.player.z), 2.8, 0, Math.PI * 2);
  ctx.fill();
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

function returnToBaseLobby(): void {
  started = false;
  runSettled = false;
  paused = false;
  raidBagOpen = false;
  armoryOpen = false;
  upgradeModal.classList.add('hidden');
  summaryModal.classList.add('hidden');
  raidBagModal.classList.add('hidden');
  pauseModal.classList.add('hidden');
  armoryModal.classList.add('hidden');
  hudRoot.classList.add('hidden');
  startOverlay.classList.remove('hidden');
  world = createRaidWorld(20261129);
  renderer.rebuildWorld(world);
  renderLobby();
}

function startNewRaid(): void {
  runSettled = false;
  paused = false;
  raidBagOpen = false;
  armoryOpen = false;
  lastRenderedUpgradeKey = '';
  lastOwnedUpgradeKey = '';
  lastWeaponKey = '';
  upgradeModal.classList.add('hidden');
  summaryModal.classList.add('hidden');
  armoryModal.classList.add('hidden');
  raidBagModal.classList.add('hidden');
  pauseModal.classList.add('hidden');
  world = createRaidWorld(20261129 + (Math.floor(performance.now()) % 100000));
  renderer.rebuildWorld(world);
  started = true;
  startOverlay.classList.add('hidden');
  hudRoot.classList.remove('hidden');
  updateHud();
}

btnReset.addEventListener('click', () => {
  sound.unlock();
  returnToBaseLobby();
});

btnPlayAgain.addEventListener('click', () => {
  sound.unlock();
  startNewRaid();
});

btnOpenArmoryFromSum.addEventListener('click', () => {
  started = false;
  hudRoot.classList.add('hidden');
  openArmoryModal();
});

btnEmergencyRevive.addEventListener('click', () => {
  if (world.phase !== 'defeat' || !world.player || world.player.emergencyReviveUsed) return;
  sound.unlock();
  if (world.useEmergencyRevive()) {
    // Undo pre-settlement if not yet persisted — note we ONLY commit settlement when user leaves/doesn't revive, OR on extraction!
    runSettled = false;
    summaryModal.classList.add('hidden');
    const evs = world.consumeEvents();
    renderer.consumeEvents(evs, world);
    sound.playHighlight('parry_chime', performance.now(), 0);
    updateHud();
  }
});

btnStart.addEventListener('click', () => {
  sound.unlock();
  startNewRaid();
});

function pickUpgradeSlot(index: number): void {
  if (world.phase !== 'choosing_upgrade') return;
  if (world.pickUpgrade(index)) {
    sound.play('upgrade_pick', performance.now(), 0.95, 1.0, 40, 0);
    upgradeModal.classList.add('hidden');
    lastRenderedUpgradeKey = '';
    updateHud();
  }
}

btnReroll.addEventListener('click', () => {
  if (world.rerollUpgrades()) {
    sound.play('dash_whoosh', performance.now(), 0.75, 1.25, 40, 0);
    lastRenderedUpgradeKey = '';
    updateHud();
  }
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
      spawnFloatingText(ev.x, 2.0, ev.z, '撤离门开启!', 'heal');
    } else if (ev.type === 'loot_dropped') {
      if (ev.item.rarity === 'epic' || ev.item.rarity === 'legendary') {
        if (ev.item.rarity === 'legendary') audioBackend.playStudioFanfare(0.68);
        else sound.playHighlight('parry_chime', nowMs, panOf(ev.x));
        spawnFloatingText(ev.x, 1.6, ev.z, ev.item.rarity === 'legendary' ? '爆金装!!' : '爆紫装!', 'crit');
      }
    } else if (ev.type === 'loot_collected') {
      sound.play('upgrade_pick', nowMs, 0.85, ev.item.rarity === 'legendary' ? 1.35 : 1.12, 40, panOf(ev.x));
      popBagHud();
      showLootToast(ev.item, ev.inSafeBox);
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

let pendingDefeatCommitted = false;

function commitRaidToVault(): void {
  if (pendingDefeatCommitted) return;
  pendingDefeatCommitted = true;
  const s = world.getRaidSettlement();
  vault.stardustBank += s.keptStardust;
  vault.runs++;
  if (s.extracted) vault.extractions++;
  vault.totalLootValue += s.keptValue;
  for (const item of s.keptItems) {
    vault.items.push(item);
  }
  sortVaultItems(vault);
  persistVault(vault);
  renderLobby();
}

function openSummaryModal(extracted: boolean): void {
  if (runSettled) return;
  runSettled = true;
  pendingDefeatCommitted = false;
  raidBagOpen = false;
  raidBagModal.classList.add('hidden');
  upgradeModal.classList.add('hidden');

  const vm = world.getHudViewModel();
  const s = world.getRaidSettlement();

  // If safely extracted OR no emergency revive left, immediately bank loot permanently into Vault!
  const canEmergencyRevive = !extracted && vm.emergencyReviveAvailable;
  if (!canEmergencyRevive) {
    commitRaidToVault();
  }

  summaryCard.classList.toggle('victory-theme', extracted);
  summaryCard.classList.toggle('defeat-theme', !extracted);
  summaryEmblem.innerHTML = extracted ? ART_ICONS.victoryCrest : STUDIO_ICONS.defeatCrest;
  summarySub.textContent = `${vm.stageTitle} · ${extracted ? '安全撤离' : '保险箱已保全'}`;
  summaryTitle.textContent = extracted ? '满载撤离成功' : '行动受挫 · 保底撤回';

  sumDust.textContent = `+${s.keptStardust}`;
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
      : `<span class="empty-slot-hint" style="padding:4px">本局未拾取装备，星尘已入账</span>`;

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

  // Context-Aware Rescue CTA: prominent Emerald rescue ONLY when backpack actually has loot at risk;
  // calm secondary retry on Stage>=2 empty bag, hidden on Stage 1 empty bag!
  const showRescueBtn = canEmergencyRevive && (s.lostItems.length > 0 || vm.stageIndex >= 2);
  btnEmergencyRevive.classList.toggle('hidden', !showRescueBtn);
  if (showRescueBtn) {
    const hasRiskLoot = s.lostItems.length > 0;
    btnEmergencyRevive.className = hasRiskLoot ? 'cta-btn emerald' : 'cta-btn subtle';
    btnEmergencyRevive.textContent = hasRiskLoot
      ? `空投复活 · 保住 ✦${s.lostValue} 战利品`
      : '原地满血再战 (1次)';
  }

  summaryModal.classList.remove('hidden');
}

// Make sure leaving summary without emergency revive commits Safe Box +保底星尘 to permanent Vault!
btnPlayAgain.addEventListener('click', commitRaidToVault, true);
btnOpenArmoryFromSum.addEventListener('click', commitRaidToVault, true);

function syncUpgradeModal(vm: HudViewModel): void {
  if (vm.phase !== 'choosing_upgrade') {
    upgradeModal.classList.add('hidden');
    return;
  }
  upgradeModal.classList.remove('hidden');
  const key =
    `${vm.rerollsRemaining}|${vm.hp}|` +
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

  btnReroll.disabled = vm.rerollsRemaining <= 0;
  btnReroll.innerHTML = `${ICONS.reroll}<span>重随 (${vm.rerollsRemaining})</span>`;
  btnShrineHeal.disabled = vm.hp >= vm.maxHp;
  btnShrineHeal.innerHTML = `${ICONS.heart}<span>+38 血</span>`;
}

function updateHud(): void {
  const vm = world.getHudViewModel();
  hudStage.textContent = `${vm.stageIndex}/${vm.totalStages}`;
  hudStardust.textContent = String(vm.stardust);
  hudSafeCount.textContent = `${vm.safeBox.length}/${vm.safeBoxSlots}`;
  hudBagVal.textContent = String(vm.totalBagValue);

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

  // Emerald Extraction Channeling Progress Banner
  extractBanner.classList.toggle('hidden', !vm.extracting);
  if (vm.extracting) {
    extractTxt.textContent = `翡翠撤离充能 · ${vm.extractionSecondsLeft.toFixed(1)}s`;
    extractFill.style.width = `${Math.round(vm.extractionProgress * 100)}%`;
  }

  const weaponKey = `${vm.weapon}:${vm.weaponTier}:${vm.unlockedWeapons.join(',')}`;
  if (weaponKey !== lastWeaponKey) {
    lastWeaponKey = weaponKey;
    fireWpnSvg.innerHTML = STUDIO_ICONS.weapon[vm.weapon];
    fireTierBadge.textContent = `T${vm.weaponTier}`;
    const hasSwap = vm.unlockedWeapons.length > 1;
    btnWeaponCycle.classList.toggle('hidden', !hasSwap);
    if (hasSwap) {
      const idx = vm.unlockedWeapons.indexOf(vm.weapon);
      const nextW = vm.unlockedWeapons[(idx + 1) % vm.unlockedWeapons.length]!;
      swapLabel.textContent = WEAPON_SHORT_NAME[nextW];
    }
  }

  let pipsHtml = '';
  for (let i = 0; i < vm.maxDashCharges; i++) {
    pipsHtml += `<span class="dash-pip ${i < vm.dashCharges ? 'ready' : ''}"></span>`;
  }
  dashPips.innerHTML = pipsHtml;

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

  const showToast = vm.extracting
    ? ''
    : vm.bridgeOpen
      ? vm.stageIndex >= 4
        ? '巨像倒下！捡满金装踩绿光撤离'
        : '绿光撤离门已亮 · 或过桥博高危岛'
      : vm.bannerText && vm.bossMaxHp === 0
        ? vm.bannerText
        : '';
  zoneToast.classList.toggle('hidden', !showToast);
  if (showToast) zoneToast.textContent = showToast;

  if (vm.bossMaxHp > 0 && (vm.phase === 'combat' || vm.phase === 'bridge_open')) {
    bossBarWrap.classList.remove('hidden');
    bossBarWrap.classList.toggle('stunned', vm.bossStunned);
    bossNameEl.textContent = vm.bossPhase2 ? '赤铜巨像 · 狂暴' : '赤铜巨像';
    bossStatusEl.textContent = vm.bossStunned ? '破防 1.5×' : `弹反 ${vm.bossStaggerHits}/2`;
    bossHpFill.style.width = `${(vm.bossHp / vm.bossMaxHp) * 100}%`;
  } else {
    bossBarWrap.classList.add('hidden');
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

// Comprehensive Automated E2E Testing & Debug Bridge
(window as unknown as Record<string, unknown>).__auroraDebug = {
  getStats: () => ({
    ...renderer.getStats(),
    hud: world.getHudViewModel(),
    vault: {
      stardustBank: vault.stardustBank,
      safeBoxSlots: vault.safeBoxSlots,
      itemCount: vault.items.length,
      mergeableGroups: countMergeableGroups(vault),
      power: getLoadoutPowerScore(resolvePlayerLoadout(vault)),
      extractions: vault.extractions,
      runs: vault.runs,
    },
    playerPos: { x: world.player.x, z: world.player.z },
    started,
    armoryOpen,
    raidBagOpen,
    inputMode,
  }),
  startGame: startNewRaid,
  returnToBaseLobby,
  openArmory: openArmoryModal,
  closeArmory: closeArmoryModal,
  openRaidBag: () => {
    if (!started) return;
    raidBagOpen = true;
    raidBagModal.classList.remove('hidden');
    renderRaidBagDrawer();
  },
  closeRaidBag: () => {
    raidBagOpen = false;
    raidBagModal.classList.add('hidden');
  },
  resetVault: () => {
    vault = createStarterVault();
    persistVault(vault);
    renderLobby();
  },
  switchWeapon: (w: WeaponId) => {
    world.setWeapon(w);
    updateHud();
  },
  pickUpgrade: (idx: number) => pickUpgradeSlot(idx),
  clearCurrentStageEnemies: () => {
    for (const e of world.enemies) {
      if (e.stageIndex === world.stageIndex) e.alive = false;
    }
  },
  collectAllFloorPickups: () => {
    for (const pk of world.pickups) {
      if (pk.alive) {
        pk.x = world.player.x;
        pk.z = world.player.z;
        pk.age = 1.0;
      }
    }
  },
  movePlayerToPortal: (stage?: number) => {
    const z = world.map.zones[(stage ?? world.stageIndex) - 1]!;
    world.player.x = z.portal.x;
    world.player.z = z.portal.z;
    updateHud();
  },
  triggerTestDefeat: () => {
    if (!started) startNewRaid();
    world.player.revivesLeft = 0;
    world.player.hp = 1;
    world.player.shield = 0;
    world.player.invulnTimer = 0;
    world.phase = 'defeat';
    openSummaryModal(false);
  },
  unlockAllAndMoveToIsland: (stage: number) => {
    if (!started) startNewRaid();
    world.unlockedStage = Math.max(world.unlockedStage, stage);
    const z = world.map.zones[stage - 1]!;
    if (stage === 2) {
      world.player.x = z.cx - 14;
      world.player.z = z.cz + 3;
    } else if (stage === 3) {
      world.player.x = z.cx + 17;
      world.player.z = z.cz + 5;
    } else if (stage === 4) {
      world.player.x = z.cx;
      world.player.z = z.cz + 18;
    } else {
      world.player.x = 0;
      world.player.z = 4.5;
    }
    updateHud();
  },
};

requestAnimationFrame(tick);
