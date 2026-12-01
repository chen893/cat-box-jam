import type {
  CoreRelicKind,
  GearItem,
  SynergyId,
  UpgradeId,
  ValuableKind,
  WeaponId,
} from '@aurora-voxel/core';
import type { WorkshopIconKey } from '@aurora-voxel/session';

/**
 * Commercial-grade bold solid-silhouette SVG game icons (filled shapes + crisp bevel cutouts, zero wireframe stick figures!).
 */
const s = (body: string, cls = 'ico'): string =>
  `<svg class="${cls}" viewBox="0 0 24 24" fill="none" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  // === 6 Sculpted Solid Weapon Silhouettes ===
  pistol: s(
    `<path d="M3 7.5C3 6.7 3.7 6 4.5 6H19.5C20.3 6 21 6.7 21 7.5V10.5C21 11.3 20.3 12 19.5 12H13.5L12.4 13.5H10.2L9.2 18.8C9 19.5 8.4 20 7.7 20H5.4C4.5 20 3.9 19.2 4.1 18.3L5.6 12H4.5C3.7 12 3 11.3 3 10.5V7.5Z" fill="currentColor"/><rect x="6" y="7.8" width="9" height="1.8" rx="0.9" fill="#0b1020" opacity="0.45"/><circle cx="18.2" cy="9" r="1.1" fill="#0b1020" opacity="0.55"/>`,
  ),
  shotgun: s(
    `<path d="M2 13.4L6.8 11.6L9.2 8.2H20.8C21.5 8.2 22 8.7 22 9.4V11.4C22 12.1 21.5 12.6 20.8 12.6H17.5V14C17.5 14.7 16.9 15.2 16.2 15.2H11.6L9.4 16.4L7.8 19.4C7.4 20 6.6 20.2 6 19.9L3.1 18.3C2.3 17.9 2 17 2 16.1V13.4Z" fill="currentColor"/><rect x="10.2" y="9.8" width="9.8" height="1.5" rx="0.7" fill="#0b1020" opacity="0.48"/>`,
  ),
  railgun: s(
    `<path d="M2 10.2C2 9.5 2.5 9 3.2 9H9.5L11.5 7H20.5L22.5 9.5H13.5V11H22.5L20.5 13.5H11.5L9.5 15H7.2L6.2 18.6C6 19.3 5.4 19.8 4.7 19.8H3.2C2.4 19.8 1.9 19.1 2.1 18.3L3.3 14H3.2C2.5 14 2 13.5 2 12.8V10.2Z" fill="currentColor"/><rect x="12" y="10.2" width="8.5" height="1.8" rx="0.9" fill="#0b1020" opacity="0.48"/><polygon points="21,11.1 24,10 24,12.2" fill="currentColor"/>`,
  ),
  chakram: s(
    `<path d="M12 2.5A9.5 9.5 0 1 0 21.5 12A7.2 7.2 0 1 1 12 4.8V2.5Z" fill="currentColor"/><circle cx="12" cy="12" r="4.2" stroke="currentColor" stroke-width="2.2"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/>`,
  ),
  mortar: s(
    `<path d="M4.5 17.5L9.2 7.2L16.8 10.8L12.1 20.5H4.5V17.5Z" fill="currentColor"/><rect x="3" y="19" width="14" height="2.4" rx="1.2" fill="currentColor"/><circle cx="17.8" cy="6.2" r="2.6" fill="currentColor"/>`,
  ),
  tether: s(
    `<polygon points="21.5,3.5 13.5,5.2 15.6,7.3 9.2,13.7 7.4,11.9 3,19.8 10.9,15.4 9.1,13.6 15.5,7.2 17.6,9.3" fill="currentColor"/><circle cx="6.2" cy="17.8" r="2.2" fill="currentColor"/>`,
  ),

  // === Bold Solid Combat Action Icons ===
  slash: s(
    `<path d="M20.6 3.4C15.8 4.2 10.6 7.4 7.4 11.4L4.8 10.4L3.2 12L6.2 14.2L3.5 17.6C3 18.2 3.1 19.1 3.7 19.6L4.4 20.3C5 20.8 5.9 20.8 6.5 20.2L9.8 17.4L12.1 20.4L13.7 18.8L12.7 16.2C16.8 13 19.9 7.9 20.6 3.4Z" fill="currentColor"/><path d="M9.6 13.2L16.5 7.2L11.4 14.8L9.6 13.2Z" fill="#0b1020" opacity="0.4"/>`,
  ),
  bomb: s(
    `<circle cx="11" cy="14" r="7" fill="currentColor"/><path d="M9 5.5H13L12.4 7.8H9.6L9 5.5Z" fill="currentColor"/><path d="M13 6C14.8 4.2 16.6 4.2 18 5.2" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><polygon points="19.5,2.2 20.4,4.5 22.8,5.1 20.6,6.4 20.8,8.8 18.8,7.3 16.6,8.2 17.4,5.9 15.8,4.1 18.2,4.2" fill="currentColor"/><path d="M7.8 12.2C8.4 10.7 9.8 9.7 11.5 9.6" stroke="#0b1020" stroke-width="1.8" stroke-linecap="round" opacity="0.45"/>`,
  ),
  swap: s(
    `<path d="M7 6H17.2L14.8 3.6L16.4 2L21.4 7L16.4 12L14.8 10.4L17.2 8H7V6Z" fill="currentColor"/><path d="M17 18H6.8L9.2 20.4L7.6 22L2.6 17L7.6 12L9.2 13.6L6.8 16H17V18Z" fill="currentColor"/>`,
  ),
  bolt: s(`<polygon points="13.5,2 4.5,13.5 11.2,13.5 10.2,22 19.5,10.5 12.8,10.5" fill="currentColor"/>`),

  // === HUD & Status Solid Icons ===
  heart: s(
    `<path d="M12 21.2C12 21.2 3 15.2 3 8.8C3 5.7 5.4 3.5 8.2 3.5C10 3.5 11.4 4.4 12 5.7C12.6 4.4 14 3.5 15.8 3.5C18.6 3.5 21 5.7 21 8.8C21 15.2 12 21.2 12 21.2Z" fill="currentColor"/><path d="M7 7.6C7 6.8 7.8 6.2 8.8 6.2" stroke="#0b1020" stroke-width="1.6" stroke-linecap="round" opacity="0.35"/>`,
  ),
  shield: s(
    `<path d="M12 2.4L20 5.6V11.8C20 16.9 16.5 20.6 12 22C7.5 20.6 4 16.9 4 11.8V5.6L12 2.4Z" fill="currentColor"/><path d="M12 5.2V18.8C15 17.6 17.2 14.9 17.2 11.6V7.2L12 5.2Z" fill="#0b1020" opacity="0.3"/>`,
  ),
  stardust: s(
    `<polygon points="12,1.8 14.9,8.9 22.2,12 14.9,15.1 12,22.2 9.1,15.1 1.8,12 9.1,8.9" fill="currentColor"/><circle cx="12" cy="12" r="2.2" fill="#0b1020" opacity="0.32"/>`,
  ),
  map: s(
    `<path d="M3 5.5L9 3.2L15 5.5L21 3.2V18.5L15 20.8L9 18.5L3 20.8V5.5Z" fill="currentColor"/><path d="M9 3.6V18.2M15 5.8V20.4" stroke="#0b1020" stroke-width="1.8" opacity="0.45"/>`,
  ),
  soundOn: s(
    `<path d="M3.5 9.2H7.8L13.5 4.4V19.6L7.8 14.8H3.5C2.9 14.8 2.5 14.4 2.5 13.8V10.2C2.5 9.6 2.9 9.2 3.5 9.2Z" fill="currentColor"/><path d="M16.5 8.5C18.2 10.3 18.2 13.7 16.5 15.5M19.2 6C22.2 9.3 22.2 14.7 19.2 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`,
  ),
  soundOff: s(
    `<path d="M3.5 9.2H7.8L13.5 4.4V19.6L7.8 14.8H3.5C2.9 14.8 2.5 14.4 2.5 13.8V10.2C2.5 9.6 2.9 9.2 3.5 9.2Z" fill="currentColor" opacity="0.65"/><path d="M16.5 9.5L21.5 14.5M21.5 9.5L16.5 14.5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>`,
  ),
  restart: s(
    `<path d="M12 4.2A7.8 7.8 0 1 1 5.1 15.6L7.4 14.4A5.2 5.2 0 1 0 12 6.8V9.5L7.2 5.5L12 1.5V4.2Z" fill="currentColor"/>`,
  ),
  reroll: s(
    `<rect x="3.2" y="3.2" width="17.6" height="17.6" rx="4" fill="currentColor"/><circle cx="8.5" cy="8.5" r="1.5" fill="#0b1020"/><circle cx="12" cy="12" r="1.5" fill="#0b1020"/><circle cx="15.5" cy="15.5" r="1.5" fill="#0b1020"/>`,
  ),
  refund: s(
    `<path d="M9.5 4.5L3.5 10L9.5 15.5V11.8H14.5C16.4 11.8 17.8 13.1 17.8 14.8C17.8 16.5 16.4 17.8 14.5 17.8H11V20.5H14.5C18 20.5 20.6 18 20.6 14.8C20.6 11.5 18 9 14.5 9H9.5V4.5Z" fill="currentColor"/>`,
  ),
  abyss: s(
    `<polygon points="12,18.5 5.5,11 9.5,11 9.5,3.5 14.5,3.5 14.5,11 18.5,11" fill="currentColor"/><rect x="4" y="19.5" width="16" height="2.4" rx="1.2" fill="currentColor" opacity="0.65"/>`,
  ),
  parry: s(
    `<circle cx="12" cy="12" r="9.5" fill="currentColor" opacity="0.22"/><polygon points="12,2.5 15.2,8.8 21.5,12 15.2,15.2 12,21.5 8.8,15.2 2.5,12 8.8,8.8" fill="currentColor"/><circle cx="12" cy="12" r="2.6" fill="#0b1020"/>`,
  ),
  crown: s(
    `<path d="M2.5 17.5L4.5 7L9.5 11.5L12 5.2L14.5 11.5L19.5 7L21.5 17.5H2.5Z" fill="currentColor"/><rect x="3.2" y="18.8" width="17.6" height="2.6" rx="1.3" fill="currentColor"/>`,
  ),
  skull: s(
    `<path d="M12 2.5C7 2.5 3.5 6 3.5 10.6C3.5 13.4 5 15.6 7 16.8V20C7 20.8 7.7 21.5 8.5 21.5H15.5C16.3 21.5 17 20.8 17 20V16.8C19 15.6 20.5 13.4 20.5 10.6C20.5 6 17 2.5 12 2.5Z" fill="currentColor"/><circle cx="9" cy="11.2" r="2.1" fill="#0b1020"/><circle cx="15" cy="11.2" r="2.1" fill="#0b1020"/><rect x="9.5" y="17.2" width="1.6" height="3.4" rx="0.6" fill="#0b1020"/><rect x="12.9" y="17.2" width="1.6" height="3.4" rx="0.6" fill="#0b1020"/>`,
  ),

  // === Bold Solid Build Archetype Icons ===
  multishot: s(
    `<polygon points="12,2.2 15.2,9.2 12,7.8 8.8,9.2" fill="currentColor"/><polygon points="4.5,6.2 9.4,11.4 6.4,11.6 4.2,13.6" fill="currentColor"/><polygon points="19.5,6.2 19.8,13.6 17.6,11.6 14.6,11.4" fill="currentColor"/><path d="M10.4 9.5H13.6L14.4 21H9.6L10.4 9.5Z" fill="currentColor" opacity="0.82"/>`,
  ),
  ricochet_prism: s(
    `<polygon points="12,2 20,9 12,16 4,9" fill="currentColor" opacity="0.28"/><polygon points="12,3.5 17.5,9 12,14.5 6.5,9" fill="currentColor"/><path d="M3 19.5L9.5 13.5L14.5 17.5L21 10.5" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`,
  ),
  homing_missiles: s(
    `<path d="M20.5 3.5C15.5 3.8 11.4 6.2 8.4 9.4L4.2 9.2L2.6 11.4L6.4 13.4L10.6 17.6L12.6 21.4L14.8 19.8L14.6 15.6C17.8 12.6 20.2 8.5 20.5 3.5Z" fill="currentColor"/><circle cx="14.2" cy="9.8" r="1.8" fill="#0b1020" opacity="0.5"/>`,
  ),
  chain_lightning: s(
    `<polygon points="14.2,1.8 4.2,13.2 10.8,13.2 9.4,22.2 19.8,10.6 13.2,10.6" fill="currentColor"/>`,
  ),
  black_hole_grenade: s(
    `<circle cx="12" cy="12" r="9.5" fill="currentColor" opacity="0.24"/><path d="M12 3.5A8.5 8.5 0 0 1 20.2 14.2L17.4 13A5.6 5.6 0 0 0 12 6.4V3.5ZM12 20.5A8.5 8.5 0 0 1 3.8 9.8L6.6 11A5.6 5.6 0 0 0 12 17.6V20.5Z" fill="currentColor"/><circle cx="12" cy="12" r="4" fill="#0b1020"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/>`,
  ),
  explosive_chain: s(
    `<polygon points="12,1.5 14.6,7.6 21.2,5.6 17.2,11.2 22.5,15.5 15.6,15.8 15.4,22.4 11.4,17.2 5.6,20.8 7.8,14.4 2,11.6 8.4,9.8 7.2,3.4" fill="currentColor"/><circle cx="12" cy="12" r="3" fill="#0b1020" opacity="0.45"/>`,
  ),
  gale_slash: s(
    `<path d="M19.8 3.2C11.2 4.2 5.4 9.8 3.6 19.6C8.8 18.8 15.2 15.2 19.8 3.2Z" fill="currentColor"/><path d="M17.4 6.6C13.6 10.6 10.4 13.4 6.8 16.2" stroke="#0b1020" stroke-width="2" stroke-linecap="round" opacity="0.4"/>`,
  ),
  parry_nova: s(
    `<path d="M12 2.4L20 5.6V11.8C20 16.9 16.5 20.6 12 22C7.5 20.6 4 16.9 4 11.8V5.6L12 2.4Z" fill="currentColor"/><polygon points="12,6.5 13.6,10.4 17.5,12 13.6,13.6 12,17.5 10.4,13.6 6.5,12 10.4,10.4" fill="#0b1020"/>`,
  ),
  wall_quake: s(
    `<path d="M3 4H10.5L9.2 9.2L11.6 12L9.5 16L10.8 20H3V4Z" fill="currentColor"/><path d="M13.5 4H19V20H13.8L12.5 16L14.6 12L12.2 9.2L13.5 4Z" fill="currentColor"/><path d="M19.8 7.5C21.6 9.5 21.6 14.5 19.8 16.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`,
  ),

  // === Extraction & Permanent Vault Icons ===
  safebox: s(
    `<rect x="3" y="4.5" width="18" height="15" rx="3" fill="currentColor"/><rect x="6" y="7.5" width="12" height="9" rx="1.6" fill="#0b1020" opacity="0.45"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/><path d="M12 9.4V14.6M9.4 12H14.6" stroke="#0b1020" stroke-width="1.3"/>`,
  ),
  bag: s(
    `<path d="M8.5 6.5V5.2C8.5 3.7 9.7 2.5 11.2 2.5H12.8C14.3 2.5 15.5 3.7 15.5 5.2V6.5H18.2C19.5 6.5 20.5 7.5 20.5 8.8V18.5C20.5 20 19.3 21.2 17.8 21.2H6.2C4.7 21.2 3.5 20 3.5 18.5V8.8C3.5 7.5 4.5 6.5 5.8 6.5H8.5Z" fill="currentColor"/><rect x="10.2" y="4.5" width="3.6" height="2" rx="0.8" fill="#0b1020"/><rect x="6.5" y="11" width="11" height="2.2" rx="1.1" fill="#0b1020" opacity="0.45"/><rect x="10.6" y="10.2" width="2.8" height="4.2" rx="0.9" fill="#0b1020" opacity="0.6"/>`,
  ),
  portal: s(
    `<circle cx="12" cy="12" r="9.5" stroke="currentColor" stroke-width="2.4" stroke-dasharray="6 3"/><circle cx="12" cy="12" r="5.5" fill="currentColor" opacity="0.35"/><polygon points="12,6.5 14.2,10.2 17.8,12 14.2,13.8 12,17.5 9.8,13.8 6.2,12 9.8,10.2" fill="currentColor"/>`,
  ),
  merge: s(
    `<polygon points="12,2.5 15.6,8.8 8.4,8.8" fill="currentColor"/><polygon points="5.5,13.5 9.1,19.8 1.9,19.8" fill="currentColor" opacity="0.8"/><polygon points="18.5,13.5 22.1,19.8 14.9,19.8" fill="currentColor" opacity="0.8"/><circle cx="12" cy="13.8" r="2.6" fill="currentColor"/>`,
  ),
  crate: s(
    `<rect x="3" y="6" width="18" height="14" rx="2.6" fill="currentColor"/><path d="M3 11.2H21" stroke="#0b1020" stroke-width="2.2" opacity="0.55"/><rect x="10.2" y="9.2" width="3.6" height="4.4" rx="1" fill="#0b1020" opacity="0.7"/><path d="M5.5 6L7.5 3.2H16.5L18.5 6" fill="currentColor" opacity="0.82"/>`,
  ),
  coreAegis: s(
    `<path d="M12 2.2L20.5 6V12.2C20.5 17.5 16.8 21.1 12 22.5C7.2 21.1 3.5 17.5 3.5 12.2V6L12 2.2Z" fill="currentColor"/><polygon points="12,7 15,12 12,17 9,12" fill="#0b1020" opacity="0.55"/>`,
  ),
  coreThruster: s(
    `<path d="M12 2.2L17.5 10.5L15.2 17.5H8.8L6.5 10.5L12 2.2Z" fill="currentColor"/><path d="M9.5 19.2L12 22.4L14.5 19.2H9.5Z" fill="currentColor" opacity="0.78"/><circle cx="12" cy="10.8" r="2.2" fill="#0b1020" opacity="0.55"/>`,
  ),
  corePrism: s(
    `<polygon points="12,2 21,12 12,22 3,12" fill="currentColor"/><polygon points="12,6.2 16.8,12 12,17.8 7.2,12" fill="#0b1020" opacity="0.45"/><circle cx="12" cy="12" r="2" fill="currentColor"/>`,
  ),
  valShard: s(
    `<polygon points="7,4 16.5,2.5 20.5,11 14,21.5 4.5,17.5 3.5,10" fill="currentColor"/><path d="M10.5 6.5L14.5 14.5" stroke="#0b1020" stroke-width="2" stroke-linecap="round" opacity="0.45"/>`,
  ),
  valAstrolabe: s(
    `<circle cx="12" cy="12" r="9.2" stroke="currentColor" stroke-width="2.4"/><circle cx="12" cy="12" r="4.8" fill="currentColor"/><path d="M12 2V22M2 12H22" stroke="currentColor" stroke-width="1.6" opacity="0.75"/>`,
  ),
  valKilnHeart: s(
    `<path d="M12 2C15.8 6.4 19.5 10.2 19.5 14.5C19.5 18.8 16.2 22 12 22C7.8 22 4.5 18.8 4.5 14.5C4.5 10.2 8.2 6.4 12 2Z" fill="currentColor"/><polygon points="12,9.5 14.6,14 12,18.5 9.4,14" fill="#0b1020" opacity="0.48"/>`,
  ),
  valSeal: s(
    `<path d="M6.5 10.5H17.5L19.5 19.5H4.5L6.5 10.5Z" fill="currentColor"/><path d="M9.2 10.5V6.8C9.2 4.8 10.4 3.4 12 3.4C13.6 3.4 14.8 4.8 14.8 6.8V10.5" stroke="currentColor" stroke-width="2.6"/><rect x="7.5" y="13.5" width="9" height="3" rx="1" fill="#0b1020" opacity="0.48"/>`,
  ),
  close: s(
    `<path d="M6 6L18 18M18 6L6 18" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>`,
  ),
  pause: s(
    `<rect x="5.5" y="4.5" width="4.5" height="15" rx="1.6" fill="currentColor"/><rect x="14" y="4.5" width="4.5" height="15" rx="1.6" fill="currentColor"/>`,
  ),
} as const;

export const CORE_ICON: Record<CoreRelicKind, string> = {
  aegis: ICONS.coreAegis,
  thruster: ICONS.coreThruster,
  prism: ICONS.corePrism,
};

export const VALUABLE_ICON: Record<ValuableKind, string> = {
  shard: ICONS.valShard,
  bronze_mask: ICONS.crown,
  astrolabe: ICONS.valAstrolabe,
  glaze_gourd: ICONS.valKilnHeart,
  toad_censer: ICONS.valKilnHeart,
  kiln_heart: ICONS.valKilnHeart,
  wind_chime: ICONS.valAstrolabe,
  manta_sail: ICONS.valShard,
  storm_compass: ICONS.valAstrolabe,
  mirror_lotus: ICONS.valShard,
  crane_plume: ICONS.crown,
  moon_mirror: ICONS.valAstrolabe,
  balance_weight: ICONS.valSeal,
  sundial_crown: ICONS.crown,
  celestial_seal: ICONS.valSeal,
};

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

export const WEAPON_ICON: Record<WeaponId, string> = {
  pistol: ICONS.pistol,
  shotgun: ICONS.shotgun,
  railgun: ICONS.railgun,
  chakram: ICONS.chakram,
  mortar: ICONS.mortar,
  tether: ICONS.tether,
};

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

/**
 * Multi-tone shaded & beveled SVG medallion art for Star Workshop Relic Cards!
 */
export const ART_ICONS = {

  // Relic 1: Twin-Dash Winged Star Bolt (Multi-tone Jade + Gold)
  relicDash: `<svg class="art-svg" viewBox="0 0 36 36" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="rdJade" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#d2fffc"/>
        <stop offset="52%" stop-color="#4df0e6"/>
        <stop offset="100%" stop-color="#16879c"/>
      </linearGradient>
      <linearGradient id="rdGold" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#fff0b3"/>
        <stop offset="100%" stop-color="#d98a26"/>
      </linearGradient>
    </defs>
    <path d="M22.5 4L9.5 19.2H17.6L15.4 31.8L28.5 16.4H20.4L22.5 4Z" fill="url(#rdJade)" stroke="#0c2633" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M10.5 9.5L4.5 16.5H9.2L7.8 24.5" stroke="url(#rdGold)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
    <polygon points="20.8,9.5 14.5,17.4 19,17.4" fill="#ffffff" opacity="0.65"/>
  </svg>`,

  // Relic 2: Celestial Revive Aegis (Forged Brass Rim + Ivory + Glowing Jade Star Core)
  relicShield: `<svg class="art-svg" viewBox="0 0 36 36" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="rsRim" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#fff2bd"/>
        <stop offset="55%" stop-color="#e8a845"/>
        <stop offset="100%" stop-color="#874c14"/>
      </linearGradient>
      <linearGradient id="rsBody" x1="0.2" y1="0" x2="0.8" y2="1">
        <stop offset="0%" stop-color="#354b73"/>
        <stop offset="100%" stop-color="#16213b"/>
      </linearGradient>
    </defs>
    <path d="M18 3.5L30 8.2V17.6C30 25.2 24.8 30.6 18 32.8C11.2 30.6 6 25.2 6 17.6V8.2L18 3.5Z" fill="url(#rsBody)" stroke="url(#rsRim)" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M18 7.5V29C22.4 27.2 26 23.1 26 17.4V10.6L18 7.5Z" fill="#0b1224" opacity="0.38"/>
    <polygon points="18,10.5 20.5,15.5 25.5,18 20.5,20.5 18,25.5 15.5,20.5 10.5,18 15.5,15.5" fill="#4df0e6"/>
    <circle cx="18" cy="18" r="2.2" fill="#fff8dc"/>
  </svg>`,

  // Relic 3: Vital Kiln Elixir Heart-Crystal (Faceted Ruby + Gold Setting + Specular Highlight)
  relicVital: `<svg class="art-svg" viewBox="0 0 36 36" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="rvRuby" x1="0.15" y1="0.1" x2="0.85" y2="0.95">
        <stop offset="0%" stop-color="#ff9ab3"/>
        <stop offset="42%" stop-color="#ff3e6c"/>
        <stop offset="100%" stop-color="#9e143c"/>
      </linearGradient>
      <linearGradient id="rvGold" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#fff0b5"/>
        <stop offset="100%" stop-color="#cc7e1e"/>
      </linearGradient>
    </defs>
    <path d="M18 31.2C18 31.2 5.5 22.8 5.5 13.5C5.5 8.8 9 5.5 13.2 5.5C15.8 5.5 17.2 6.8 18 8.5C18.8 6.8 20.2 5.5 22.8 5.5C27 5.5 30.5 8.8 30.5 13.5C30.5 22.8 18 31.2 18 31.2Z" fill="url(#rvRuby)" stroke="url(#rvGold)" stroke-width="2" stroke-linejoin="round"/>
    <path d="M18 12.2V21.2M13.5 16.7H22.5" stroke="#fff6ea" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M9.8 11.4C10.3 9.7 11.7 8.8 13.2 8.7" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" opacity="0.72"/>
  </svg>`,
} as const;
