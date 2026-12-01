import type {
  CoreRelicKind,
  GearItem,
  SynergyId,
  UpgradeId,
  ValuableKind,
  WeaponId,
} from '@aurora-voxel/core';
import type { WorkshopIconKey } from '@aurora-voxel/session';

const s = (body: string, cls = 'ico'): string =>
  `<svg class="${cls}" viewBox="0 0 24 24" fill="none" aria-hidden="true">${body}</svg>`;

/** Minimal crisp UI control SVGs (only active controls, zero dead icons). */
export const ICONS = {
  heart: s(
    `<path d="M12 21.2C12 21.2 3 15.2 3 8.8C3 5.7 5.4 3.5 8.2 3.5C10 3.5 11.4 4.4 12 5.7C12.6 4.4 14 3.5 15.8 3.5C18.6 3.5 21 5.7 21 8.8C21 15.2 12 21.2 12 21.2Z" fill="currentColor"/>`,
  ),
  map: s(
    `<path d="M3 5.5L9 3.2L15 5.5L21 3.2V18.5L15 20.8L9 18.5L3 20.8V5.5Z" fill="currentColor"/><path d="M9 3.6V18.2M15 5.8V20.4" stroke="#13161c" stroke-width="1.8" opacity="0.5"/>`,
  ),
  soundOn: s(
    `<path d="M3.5 9.2H7.8L13.5 4.4V19.6L7.8 14.8H3.5C2.9 14.8 2.5 14.4 2.5 13.8V10.2C2.5 9.6 2.9 9.2 3.5 9.2Z" fill="currentColor"/><path d="M16.5 8.5C18.2 10.3 18.2 13.7 16.5 15.5M19.2 6C22.2 9.3 22.2 14.7 19.2 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`,
  ),
  soundOff: s(
    `<path d="M3.5 9.2H7.8L13.5 4.4V19.6L7.8 14.8H3.5C2.9 14.8 2.5 14.4 2.5 13.8V10.2C2.5 9.6 2.9 9.2 3.5 9.2Z" fill="currentColor" opacity="0.6"/><path d="M16.5 9.5L21.5 14.5M21.5 9.5L16.5 14.5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>`,
  ),
  reroll: s(
    `<rect x="3.2" y="3.2" width="17.6" height="17.6" rx="4" fill="currentColor"/><circle cx="8.5" cy="8.5" r="1.5" fill="#13161c"/><circle cx="12" cy="12" r="1.5" fill="#13161c"/><circle cx="15.5" cy="15.5" r="1.5" fill="#13161c"/>`,
  ),
  crate: s(
    `<rect x="3" y="6" width="18" height="14" rx="2.6" fill="currentColor"/><path d="M3 11.2H21" stroke="#13161c" stroke-width="2.2" opacity="0.55"/><rect x="10.2" y="9.2" width="3.6" height="4.4" rx="1" fill="#13161c" opacity="0.7"/>`,
  ),
  close: s(
    `<path d="M6 6L18 18M18 6L6 18" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>`,
  ),
  pause: s(
    `<rect x="5.5" y="4.5" width="4.5" height="15" rx="1.6" fill="currentColor"/><rect x="14" y="4.5" width="4.5" height="15" rx="1.6" fill="currentColor"/>`,
  ),
  lock: s(
    `<rect x="5" y="10.5" width="14" height="10" rx="2.2" fill="currentColor"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`,
    'ico ico-lock',
  ),
} as const;

const gearImg = (src: `./icons/${string}.png`, cls = 'gear-art-img'): string =>
  `<img class="${cls}" src="${src}" alt="" draggable="false" />`;

export const STUDIO_ICONS = {
  aim: gearImg('./icons/ui_aim.png'),
  slash: gearImg('./icons/ui_slash.png'),
  bomb: gearImg('./icons/ui_bomb.png'),
  swap: gearImg('./icons/ui_swap.png'),
  stardust: gearImg('./icons/ui_stardust.png'),
  safebox: gearImg('./icons/ui_safebox.png'),
  crate: gearImg('./icons/ui_crate.png'),
  bag: gearImg('./icons/ui_bag.png'),
  merge: gearImg('./icons/ui_merge.png'),
  portal: gearImg('./icons/ui_portal.png'),
  relicDash: gearImg('./icons/relic_dash.png'),
  relicShield: gearImg('./icons/relic_shield.png'),
  relicVital: gearImg('./icons/relic_vital.png'),
  victoryCrest: gearImg('./icons/crest_victory.png', 'art-svg'),
  defeatCrest: gearImg('./icons/crest_defeat.png', 'art-svg'),
  weapon: {
    pistol: gearImg('./icons/wpn_pistol.png'),
    shotgun: gearImg('./icons/wpn_shotgun.png'),
    railgun: gearImg('./icons/wpn_railgun.png'),
    chakram: gearImg('./icons/wpn_chakram.png'),
    mortar: gearImg('./icons/wpn_mortar.png'),
    tether: gearImg('./icons/wpn_tether.png'),
  } as Record<WeaponId, string>,
  synergy: {
    syn_cliff_plow: gearImg('./icons/syn_cliff_plow.png'),
    syn_kiln_nova: gearImg('./icons/syn_kiln_nova.png'),
    syn_astral_spear: gearImg('./icons/syn_astral_spear.png'),
    syn_prism_fan: gearImg('./icons/syn_prism_fan.png'),
  } as Record<SynergyId, string>,
  core: {
    aegis: gearImg('./icons/core_aegis.png'),
    thruster: gearImg('./icons/core_thruster.png'),
    prism: gearImg('./icons/core_prism.png'),
  } as Record<CoreRelicKind, string>,
  valuable: {
    shard: gearImg('./icons/val_shard.png'),
    bronze_mask: gearImg('./icons/val_bronze_mask.png'),
    astrolabe: gearImg('./icons/val_astrolabe.png'),
    glaze_gourd: gearImg('./icons/val_glaze_gourd.png'),
    toad_censer: gearImg('./icons/val_toad_censer.png'),
    kiln_heart: gearImg('./icons/val_kiln_heart.png'),
    wind_chime: gearImg('./icons/val_wind_chime.png'),
    manta_sail: gearImg('./icons/val_manta_sail.png'),
    storm_compass: gearImg('./icons/val_storm_compass.png'),
    mirror_lotus: gearImg('./icons/val_mirror_lotus.png'),
    crane_plume: gearImg('./icons/val_crane_plume.png'),
    moon_mirror: gearImg('./icons/val_moon_mirror.png'),
    balance_weight: gearImg('./icons/val_balance_weight.png'),
    sundial_crown: gearImg('./icons/val_sundial_crown.png'),
    celestial_seal: gearImg('./icons/val_seal.png'),
  } as Record<ValuableKind, string>,
} as const;

export const WORKSHOP_ICON_MAP: Record<WorkshopIconKey, string> = {
  vital: STUDIO_ICONS.relicVital,
  aim: STUDIO_ICONS.aim,
  dash: STUDIO_ICONS.relicDash,
  shield: STUDIO_ICONS.relicShield,
  stardust: STUDIO_ICONS.stardust,
};

export function getGearIcon(item: GearItem): string {
  if (item.category === 'weapon' && item.weaponId) {
    return STUDIO_ICONS.weapon[item.weaponId];
  }
  if (item.category === 'core' && item.coreKind) {
    return STUDIO_ICONS.core[item.coreKind];
  }
  if (item.category === 'valuable' && item.valuableKind) {
    return STUDIO_ICONS.valuable[item.valuableKind];
  }
  return STUDIO_ICONS.stardust;
}

export const WEAPON_SHORT_NAME: Record<WeaponId, string> = {
  pistol: '双铳',
  shotgun: '散弹',
  railgun: '磁轨',
  chakram: '轮刃',
  mortar: '迫击',
  tether: '牵索',
};

export const UPGRADE_ICON: Record<UpgradeId, string> = {
  weapon_pistol: STUDIO_ICONS.weapon.pistol,
  weapon_shotgun: STUDIO_ICONS.weapon.shotgun,
  weapon_railgun: STUDIO_ICONS.weapon.railgun,
  weapon_chakram: STUDIO_ICONS.weapon.chakram,
  weapon_mortar: STUDIO_ICONS.weapon.mortar,
  weapon_tether: STUDIO_ICONS.weapon.tether,
  multishot: gearImg('./icons/skill_multishot.png'),
  ricochet_prism: gearImg('./icons/skill_ricochet_prism.png'),
  homing_missiles: gearImg('./icons/skill_homing_missiles.png'),
  chain_lightning: gearImg('./icons/skill_chain_lightning.png'),
  black_hole_grenade: gearImg('./icons/skill_black_hole_grenade.png'),
  explosive_chain: gearImg('./icons/skill_explosive_chain.png'),
  gale_slash: gearImg('./icons/skill_gale_slash.png'),
  parry_nova: gearImg('./icons/skill_parry_nova.png'),
  wall_quake: gearImg('./icons/skill_wall_quake.png'),
};
