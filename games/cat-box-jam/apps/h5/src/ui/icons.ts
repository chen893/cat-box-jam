import type { ContainerSkinId } from '@cat-box-jam/core';

/**
 * 全游戏统一风格定制内联 SVG 图标集（严禁使用任何 Emoji 或粗糙字符替代）
 * 统一规范：24x24 视口、2px 圆头描边、暖棕墨线 (#2B211B) 与琥珀点缀 (#E06D1B)
 */
export const SVG_ICONS = {
  soundOn: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M11 5L6.5 9H3.5a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h3L11 19V5z" fill="#F5DFC2"/>
    <path d="M15.5 8.5a5 5 0 0 1 0 7"/>
    <path d="M18.8 5.8a9 9 0 0 1 0 12.4"/>
  </svg>`,

  soundOff: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M11 5L6.5 9H3.5a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h3L11 19V5z" fill="#E5DDD3"/>
    <path d="M16 9.5l5 5" stroke="#D32F2F"/>
    <path d="M21 9.5l-5 5" stroke="#D32F2F"/>
  </svg>`,

  playSmall: `<svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true">
    <path d="M4.2 2.8a1 1 0 0 1 1.52-.85l7.2 4.5a1 1 0 0 1 0 1.7l-7.2 4.5a1 1 0 0 1-1.52-.85v-9z"/>
  </svg>`,

  checkSmall: `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3.2 8.4l3.1 3.1 6.5-6.8"/>
  </svg>`,

  lockSmall: `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="3.2" y="7.2" width="9.6" height="6.8" rx="1.8"/>
    <path d="M5.4 7.2V5.2a2.6 2.6 0 0 1 5.2 0v2"/>
  </svg>`,

  reviveReturnTwo: `<svg viewBox="0 0 28 28" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="13" y="12" width="11" height="11" rx="3" fill="#FFE4C4"/>
    <path d="M18.5 15v5M16 17.5h5" stroke="#E06D1B"/>
    <path d="M10 7H5.5a3.5 3.5 0 0 0 0 7H9"/>
    <path d="M7.5 4.5L5 7l2.5 2.5"/>
  </svg>`,

  reviveMagnet: `<svg viewBox="0 0 28 28" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M7 6v7a7 7 0 0 0 14 0V6" stroke="#D32F2F"/>
    <rect x="5" y="4" width="4" height="4" rx="1" fill="#ECEFF1"/>
    <rect x="19" y="4" width="4" height="4" rx="1" fill="#ECEFF1"/>
    <path d="M14 22v3M10 21l-1.5 2.5M18 21l1.5 2.5" stroke="#E06D1B"/>
  </svg>`,

  sparkleBox: `<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3.5 7.5L10 4l6.5 3.5v6.5L10 17.5 3.5 14V7.5z" fill="#FFE0B2"/>
    <path d="M3.5 7.5L10 11l6.5-3.5M10 11v6.5"/>
  </svg>`,

  rankMedal: `<svg viewBox="0 0 28 28" width="26" height="26" fill="none" stroke="#2B211B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M9 17.5L7.5 25l6.5-3 6.5 3L19 17.5" fill="#E89A54"/>
    <circle cx="14" cy="11.5" r="7.5" fill="#F8D27C"/>
    <circle cx="14" cy="11.5" r="4.6" fill="#FFF3CF" stroke="#C66B16" stroke-width="1.4"/>
    <path d="M11.6 10.6l.9-2 1.5 1.1 1.5-1.1.9 2" stroke="#C66B16" stroke-width="1.5"/>
    <circle cx="12.6" cy="12.1" r="0.8" fill="#2B211B" stroke="none"/>
    <circle cx="15.4" cy="12.1" r="0.8" fill="#2B211B" stroke="none"/>
  </svg>`,

  pawHome: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <ellipse cx="12" cy="15.2" rx="5.2" ry="4.1" fill="#F9C58D"/>
    <circle cx="6.7" cy="10.4" r="2.1" fill="#FF9EBB"/>
    <circle cx="10.2" cy="7.6" r="2.1" fill="#FF9EBB"/>
    <circle cx="14.1" cy="7.6" r="2.1" fill="#FF9EBB"/>
    <circle cx="17.4" cy="10.4" r="2.1" fill="#FF9EBB"/>
  </svg>`,

  lampOn: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M8 6h8l2.2 7H5.8L8 6z" fill="#FFE49E"/>
    <path d="M12 13v6M8.5 19h7"/>
    <path d="M12 2.5v1.5M5.5 4.5l1 1M18.5 4.5l-1 1" stroke="#E06D1B"/>
  </svg>`,

  lampOff: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M15.8 14.4A6.8 6.8 0 0 1 9.6 5.2a7 7 0 1 0 9.2 9.2c-.9.3-2 .3-3 0z" fill="#FFE082"/>
  </svg>`,

  musicOn: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M9 18V6l11-2v12"/>
    <circle cx="6.5" cy="18" r="2.5" fill="#F8D27C"/>
    <circle cx="17.5" cy="16" r="2.5" fill="#F8D27C"/>
  </svg>`,

  musicOff: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M9 18V6l11-2v12" opacity="0.45"/>
    <circle cx="6.5" cy="18" r="2.5" fill="#E5DDD3"/>
    <circle cx="17.5" cy="16" r="2.5" fill="#E5DDD3"/>
    <path d="M4 4l16 16" stroke="#D32F2F"/>
  </svg>`,

  pawSmall: `<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
    <ellipse cx="8" cy="10.4" rx="3.4" ry="2.6"/>
    <circle cx="4.5" cy="6.8" r="1.4"/>
    <circle cx="6.9" cy="5.0" r="1.4"/>
    <circle cx="9.4" cy="5.0" r="1.4"/>
    <circle cx="11.6" cy="6.8" r="1.4"/>
  </svg>`,

  backArrow: `<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12.5 4.5L7 10l5.5 5.5"/>
  </svg>`,

  giftBox: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="4" y="9.5" width="16" height="11" rx="2.2" fill="#FDE4C8"/>
    <path d="M3 7.5h18v3H3z" fill="#F5B874"/>
    <path d="M12 7.5v13"/>
    <path d="M12 7.5c-1.8-3.4-5.2-3.4-5.2-1.2 0 1.4 2.1 1.2 5.2 1.2zm0 0c1.8-3.4 5.2-3.4 5.2-1.2 0 1.4-2.1 1.2-5.2 1.2z" fill="#E06D1B"/>
  </svg>`,

  shareSend: `<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3.5 9.8l13-5.8-3.7 13-3.1-4.5-6.2-2.7z" fill="#FFE8CC"/>
    <path d="M9.7 12.5l6.8-8.5"/>
  </svg>`,

  fishTreat: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M4.5 12c2.8-4.2 8.2-4.8 12.2-1.2l3.3-2.6v7.6l-3.3-2.6C12.7 16.8 7.3 16.2 4.5 12z" fill="#F6C57A"/>
    <circle cx="9.2" cy="11.4" r="1.1" fill="#2B211B" stroke="none"/>
  </svg>`,

  ticket: `<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3 6.2a1.2 1.2 0 0 1 1.2-1.2h11.6A1.2 1.2 0 0 1 17 6.2v2a1.8 1.8 0 0 0 0 3.6v2a1.2 1.2 0 0 1-1.2 1.2H4.2A1.2 1.2 0 0 1 3 13.8v-2a1.8 1.8 0 0 0 0-3.6v-2z" fill="#FFF0C8"/>
    <path d="M9 5.5v9" stroke-dasharray="2 2"/>
  </svg>`,

  polaroidCamera: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="3.5" y="6.5" width="17" height="13" rx="3" fill="#FCE8CC"/>
    <path d="M8.5 6.5l1.3-2.2h4.4l1.3 2.2"/>
    <circle cx="12" cy="13" r="3.4" fill="#FFFDF8"/>
    <circle cx="17.2" cy="9.6" r="0.9" fill="#E06D1B" stroke="none"/>
  </svg>`,

  undoStep: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M9 7H5v4"/>
    <path d="M5 11a7.2 7.2 0 1 1 2.2 6.2"/>
  </svg>`,

  evacuateTray: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="3.5" y="13.5" width="17" height="6" rx="2.4" fill="#F6E2C4"/>
    <path d="M8.5 11V5.5M6.3 7.7L8.5 5.3l2.2 2.4" stroke="#E06D1B"/>
    <path d="M15.5 11V5.5M13.3 7.7l2.2-2.4 2.2 2.4" stroke="#E06D1B"/>
  </svg>`,

  hintBulb: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z" fill="#FFE49E"/>
    <path d="M12 7v2.5M9.5 10l2.5 1.5L14.5 10" stroke="#C65A00"/>
  </svg>`,

  flameStreak: `<svg viewBox="0 0 20 20" width="14" height="14" fill="none" aria-hidden="true">
    <path d="M10.4 2.2c.6 2.8-1.6 4.4-1.6 6.2 0 1 .7 1.6 1.5 1.6 1.1 0 1.9-1 2.1-2.4 1.8 1.5 2.8 3.6 2.8 5.6a5.2 5.2 0 1 1-10.4 0c0-3.4 2.3-6.5 5.6-11z" fill="#FF8A2B" stroke="#9B3200" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M10 11.4c1.2 1 1.9 2.1 1.9 3.3a1.9 1.9 0 1 1-3.8 0c0-1.2.7-2.3 1.9-3.3z" fill="#FFF0A8"/>
  </svg>`,

  heartFilled: `<svg viewBox="0 0 20 20" width="16" height="16" fill="none" aria-hidden="true">
    <path d="M10 16.8l-1.1-1C4.6 12 2.2 9.8 2.2 6.9a4 4 0 0 1 4-4c1.5 0 2.9.8 3.8 2 .9-1.2 2.3-2 3.8-2a4 4 0 0 1 4 4c0 2.9-2.4 5.1-6.7 8.9l-1.1 1z" fill="#E85A6B" stroke="#7A2431" stroke-width="1.4" stroke-linejoin="round"/>
  </svg>`,

  heartEmpty: `<svg viewBox="0 0 20 20" width="16" height="16" fill="none" aria-hidden="true">
    <path d="M10 16.8l-1.1-1C4.6 12 2.2 9.8 2.2 6.9a4 4 0 0 1 4-4c1.5 0 2.9.8 3.8 2 .9-1.2 2.3-2 3.8-2a4 4 0 0 1 4 4c0 2.9-2.4 5.1-6.7 8.9l-1.1 1z" fill="rgba(255,248,238,0.45)" stroke="#9B7E68" stroke-width="1.5" stroke-linejoin="round"/>
  </svg>`,

  calendarCheck: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="3.5" y="5" width="17" height="15.5" rx="3" fill="#FCE8CC"/>
    <path d="M8 3.2v3.2M16 3.2v3.2M3.5 9.8h17"/>
    <path d="M8.6 14.8l2.2 2.2 4.6-4.8" stroke="#2E7D32" stroke-width="2.2"/>
  </svg>`,

  videoMini: `<svg viewBox="0 0 16 16" width="11" height="11" fill="currentColor" aria-hidden="true">
    <path d="M4.2 2.8a1 1 0 0 1 1.52-.85l7.2 4.5a1 1 0 0 1 0 1.7l-7.2 4.5a1 1 0 0 1-1.52-.85v-9z"/>
  </svg>`,

  stampSeal: `<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="10" cy="10" r="7.2" fill="#FFF3DC"/>
    <circle cx="10" cy="10" r="4.6" stroke="#C62828" stroke-dasharray="2 1.6"/>
    <circle cx="10" cy="10" r="1.4" fill="#C62828" stroke="none"/>
  </svg>`,
} as const;

export function getContainerSkinSvg(skin: ContainerSkinId): string {
  switch (skin) {
    case 'standard_carton':
      return `<svg viewBox="0 0 32 32" width="32" height="32" fill="none" stroke="#2B211B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="5" y="11" width="22" height="16" rx="3" fill="#D9A96E"/>
        <path d="M5 12l-2.5-4h8l1.5 4M27 12l2.5-4h-8l-1.5 4" fill="#E7C08E"/>
        <rect x="5" y="17" width="22" height="4.5" fill="#E06D1B" stroke="none"/>
      </svg>`;
    case 'torn_shoebox':
      return `<svg viewBox="0 0 32 32" width="32" height="32" fill="none" stroke="#2B211B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="4" y="12" width="24" height="15" rx="2.5" fill="#CF5E4B"/>
        <path d="M4 12h24v-3H4v3z" fill="#E47B69"/>
        <path d="M21 12l2 3.5 2-2" stroke="#2B211B"/>
        <circle cx="9" cy="19.5" r="1.6" fill="#FFF8EE" stroke="none"/>
      </svg>`;
    case 'open_laptop':
      return `<svg viewBox="0 0 32 32" width="32" height="32" fill="none" stroke="#2B211B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="6" y="6" width="20" height="13" rx="2" fill="#515C6B"/>
        <rect x="8.5" y="8.5" width="15" height="8" rx="1" fill="#9BE7FF" stroke="none"/>
        <path d="M3.5 25h25l-2.5-6H6l-2.5 6z" fill="#CFD8E3"/>
      </svg>`;
    case 'air_fryer':
      return `<svg viewBox="0 0 32 32" width="32" height="32" fill="none" stroke="#2B211B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="6" y="6" width="20" height="21" rx="6" fill="#3D4450"/>
        <path d="M6 15h20" stroke="#232830"/>
        <rect x="14" y="17" width="4" height="7" rx="1.5" fill="#CFD8DC"/>
        <circle cx="16" cy="10.5" r="1.8" fill="#FFB74D" stroke="none"/>
      </svg>`;
    case 'supermarket_bag':
      return `<svg viewBox="0 0 32 32" width="32" height="32" fill="none" stroke="#2B211B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M7 11h18l1.5 16H5.5L7 11z" fill="#FFF8EE"/>
        <path d="M9.5 11V7.5a2.5 2.5 0 0 1 5 0V11M17.5 11V7.5a2.5 2.5 0 0 1 5 0V11" stroke="#E05A47"/>
        <rect x="6.5" y="17.5" width="19" height="4" fill="#E05A47" stroke="none"/>
      </svg>`;
    case 'felt_nest':
      return `<svg viewBox="0 0 32 32" width="32" height="32" fill="none" stroke="#2B211B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M6 13c0-3 2-5.5 4.2-6.5l2.3 4.5h7l2.3-4.5C24 7.5 26 10 26 13v9.5a4.5 4.5 0 0 1-4.5 4.5h-11A4.5 4.5 0 0 1 6 22.5V13z" fill="#EAD7BE"/>
        <path d="M9.5 21h13" stroke="#9B7550" stroke-dasharray="2.5 2.5"/>
        <circle cx="10.2" cy="10.4" r="1.4" fill="#F2AFA7" stroke="none"/>
        <circle cx="21.8" cy="10.4" r="1.4" fill="#F2AFA7" stroke="none"/>
      </svg>`;
    case 'lucky_pouch':
      return `<svg viewBox="0 0 32 32" width="32" height="32" fill="none" stroke="#2B211B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M8.5 11h15l2 14.5a2.5 2.5 0 0 1-2.5 2.5H9a2.5 2.5 0 0 1-2.5-2.5L8.5 11z" fill="#D84A3A"/>
        <path d="M10.5 11c0-3.2 2.2-5 5.5-5s5.5 1.8 5.5 5" stroke="#F5C451" stroke-width="2.2"/>
        <circle cx="16" cy="19" r="3.4" fill="#F9D56E" stroke="#9E420F" stroke-width="1.4"/>
      </svg>`;
  }
}
