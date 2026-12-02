import type { ContainerSkinId } from '@cat-box-jam/core';

/**
 * 全游戏统一风格定制内联 SVG 彩绘图标集（严禁使用任何 Emoji 或 Unicode 图形符号）
 * 视觉语言：暖深可可粗描边 (#4A2E1B) + 饱满奶油/焦糖/琥珀彩绘填色 + 高光点缀
 */
export const SVG_ICONS = {
  soundOn: `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="#4A2E1B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M11 5.2L6.6 9.2H3.8a1.2 1.2 0 0 0-1.2 1.2v3.2a1.2 1.2 0 0 0 1.2 1.2h2.8l4.4 4V5.2z" fill="#FFCB74"/>
    <path d="M15.2 8.8a4.6 4.6 0 0 1 0 6.4" stroke="#E06D1B" stroke-width="2.3"/>
    <path d="M18.4 6.2a8.4 8.4 0 0 1 0 11.6" stroke="#F59E0B" stroke-width="2.1"/>
  </svg>`,

  soundOff: `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="#4A2E1B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M11 5.2L6.6 9.2H3.8a1.2 1.2 0 0 0-1.2 1.2v3.2a1.2 1.2 0 0 0 1.2 1.2h2.8l4.4 4V5.2z" fill="#DFD4C4"/>
    <path d="M15.6 9.4l5.2 5.2M20.8 9.4l-5.2 5.2" stroke="#D93B3B" stroke-width="2.4"/>
  </svg>`,

  playSmall: `<svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true">
    <path d="M4.2 2.8a1 1 0 0 1 1.52-.85l7.2 4.5a1 1 0 0 1 0 1.7l-7.2 4.5a1 1 0 0 1-1.52-.85v-9z"/>
  </svg>`,

  checkSmall: `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3.2 8.4l3.1 3.1 6.5-6.8"/>
  </svg>`,

  lockSmall: `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="#4A2E1B" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M5.2 7.2V5.1a2.8 2.8 0 0 1 5.6 0v2.1"/>
    <rect x="3.1" y="7.1" width="9.8" height="7" rx="2" fill="#F8C95B"/>
    <circle cx="8" cy="10.5" r="1.1" fill="#4A2E1B" stroke="none"/>
  </svg>`,

  lockGoldBig: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#4A2E1B" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M7.5 10.5V7.8a4.5 4.5 0 0 1 9 0v2.7"/>
    <rect x="4.5" y="10.5" width="15" height="10.5" rx="3" fill="#FFD166"/>
    <circle cx="12" cy="15.4" r="1.6" fill="#4A2E1B" stroke="none"/>
  </svg>`,

  reviveReturnTwo: `<svg viewBox="0 0 32 32" width="30" height="30" fill="none" stroke="#4A2E1B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="13" y="12" width="14" height="14" rx="4" fill="#FFE0A3"/>
    <path d="M20 15.5v7M16.5 19h7" stroke="#D95D14" stroke-width="2.5"/>
    <path d="M12 8.5H6.5a4 4 0 0 0 0 8H10" stroke="#2D8B55" stroke-width="2.4"/>
    <path d="M8.8 5.8L6 8.5l2.8 2.7" stroke="#2D8B55" stroke-width="2.4"/>
  </svg>`,

  reviveMagnet: `<svg viewBox="0 0 32 32" width="30" height="30" fill="none" stroke="#4A2E1B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M8 7v8a8 8 0 0 0 16 0V7" stroke="#E04343" stroke-width="4.4"/>
    <path d="M8 7v8a8 8 0 0 0 16 0V7" stroke="#4A2E1B" stroke-width="1.6"/>
    <rect x="5.5" y="4.5" width="5" height="5" rx="1.4" fill="#F2F6FA"/>
    <rect x="21.5" y="4.5" width="5" height="5" rx="1.4" fill="#F2F6FA"/>
    <path d="M16 25.5v3M11.5 24.5l-1.5 2.5M20.5 24.5l1.5 2.5" stroke="#F59E0B" stroke-width="2.2"/>
  </svg>`,

  sparkleBox: `<svg viewBox="0 0 22 22" width="18" height="18" fill="none" stroke="#4A2E1B" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3.5 8L11 4l7.5 4v7L11 19l-7.5-4V8z" fill="#FFCA7A"/>
    <path d="M3.5 8L11 12l7.5-4M11 12v7"/>
  </svg>`,

  rankMedal: `<svg viewBox="0 0 28 28" width="26" height="26" fill="none" stroke="#4A2E1B" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M9 17.5L7 25.5l7-3.2 7 3.2L19 17.5" fill="#EA6A47"/>
    <circle cx="14" cy="11.5" r="7.8" fill="#FFD166"/>
    <circle cx="14" cy="11.5" r="4.8" fill="#FFF3C4" stroke="#C66B16" stroke-width="1.5"/>
    <path d="M11.6 10.6l.9-2 1.5 1.1 1.5-1.1.9 2" stroke="#C66B16" stroke-width="1.6"/>
    <circle cx="12.6" cy="12.2" r="0.9" fill="#4A2E1B" stroke="none"/>
    <circle cx="15.4" cy="12.2" r="0.9" fill="#4A2E1B" stroke="none"/>
  </svg>`,

  pawHome: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#4A2E1B" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <ellipse cx="12" cy="15.4" rx="5.4" ry="4.2" fill="#FFB97A"/>
    <circle cx="6.5" cy="10.4" r="2.2" fill="#FF8FA3"/>
    <circle cx="10.1" cy="7.4" r="2.2" fill="#FF8FA3"/>
    <circle cx="14.1" cy="7.4" r="2.2" fill="#FF8FA3"/>
    <circle cx="17.6" cy="10.4" r="2.2" fill="#FF8FA3"/>
  </svg>`,

  pawSmall: `<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
    <ellipse cx="8" cy="10.4" rx="3.4" ry="2.6"/>
    <circle cx="4.5" cy="6.8" r="1.4"/>
    <circle cx="6.9" cy="5.0" r="1.4"/>
    <circle cx="9.4" cy="5.0" r="1.4"/>
    <circle cx="11.6" cy="6.8" r="1.4"/>
  </svg>`,

  backArrow: `<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="#4A2E1B" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12.5 4.2L6.8 10l5.7 5.8"/>
  </svg>`,

  giftBox: `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="#4A2E1B" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="4" y="9.8" width="16" height="10.8" rx="2.5" fill="#FFDF9E"/>
    <rect x="2.8" y="6.8" width="18.4" height="3.6" rx="1.4" fill="#F26B5B"/>
    <path d="M12 6.8v13.8" stroke="#E04F3E" stroke-width="2.4"/>
    <path d="M12 6.8c-1.8-3.4-5.2-3.4-5.2-1.1 0 1.4 2.1 1.1 5.2 1.1zm0 0c1.8-3.4 5.2-3.4 5.2-1.1 0 1.4-2.1 1.1-5.2 1.1z" fill="#FF9278"/>
  </svg>`,

  shareSend: `<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3.5 9.8l13-5.8-3.7 13-3.1-4.5-6.2-2.7z" fill="#FFE8CC"/>
    <path d="M9.7 12.5l6.8-8.5"/>
  </svg>`,

  fishTreat: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#4A2E1B" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3.8 12.2c3-4.6 8.8-5.2 13-1.3l3.6-2.8v8.2l-3.6-2.8c-4.2 3.9-10 3.3-13-1.3z" fill="#FFBE55"/>
    <path d="M8.5 9.8c2.2-.8 4.4-.6 6.2.4" stroke="#FFF4D1" stroke-width="1.8"/>
    <circle cx="8.6" cy="11.6" r="1.2" fill="#4A2E1B" stroke="none"/>
  </svg>`,

  fishTreatBig: `<svg viewBox="0 0 44 44" width="42" height="42" fill="none" stroke="#4A2E1B" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <ellipse cx="22" cy="36" rx="13" ry="3.2" fill="rgba(74,46,27,0.12)" stroke="none"/>
    <g transform="translate(0,-2) rotate(-14 22 22)">
      <path d="M6 22c5.4-8.2 15.6-9.2 22.8-2.4l6.2-4.8v14.4l-6.2-4.8C21.6 31.2 11.4 30.2 6 22z" fill="#FFBF47"/>
      <path d="M13 17.6c4.2-1.6 8.6-1.2 11.8.8" stroke="#FFF3C8" stroke-width="2.4"/>
      <path d="M19 18.5c-1.2 2.2-1.2 4.8 0 7M23.5 19c-1 2-1 4.2 0 6" stroke="#C96A12" stroke-width="1.8"/>
      <circle cx="13.5" cy="20.8" r="2.1" fill="#4A2E1B" stroke="none"/>
      <circle cx="14.2" cy="20.1" r="0.7" fill="#FFFFFF" stroke="none"/>
    </g>
  </svg>`,

  fishTreatStack: `<svg viewBox="0 0 48 44" width="46" height="42" fill="none" stroke="#4A2E1B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <ellipse cx="24" cy="38" rx="16" ry="3.2" fill="rgba(74,46,27,0.12)" stroke="none"/>
    <g transform="translate(-2,-6) rotate(-18 24 22)">
      <path d="M8 22c4.8-7 13.6-7.8 19.6-2l5.4-4v12l-5.4-4c-6 5.8-14.8 5-19.6-2z" fill="#F5A623"/>
      <circle cx="14.5" cy="21" r="1.7" fill="#4A2E1B" stroke="none"/>
    </g>
    <g transform="translate(3,5) rotate(8 24 22)">
      <path d="M8 22c4.8-7 13.6-7.8 19.6-2l5.4-4v12l-5.4-4c-6 5.8-14.8 5-19.6-2z" fill="#FFCA57"/>
      <path d="M14 18.4c3.6-1.2 7.2-.9 10 .6" stroke="#FFF5D4" stroke-width="2"/>
      <circle cx="14.5" cy="21" r="1.8" fill="#4A2E1B" stroke="none"/>
      <circle cx="15.1" cy="20.4" r="0.6" fill="#FFFFFF" stroke="none"/>
    </g>
  </svg>`,

  polaroidCamera: `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="#4A2E1B" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="3" y="6.2" width="18" height="13.8" rx="3.5" fill="#FFF2D6"/>
    <path d="M8.2 6.2l1.4-2.4h4.8l1.4 2.4" fill="#F7C272"/>
    <circle cx="12" cy="13.2" r="3.8" fill="#7CC9F2"/>
    <circle cx="11" cy="12.2" r="1.2" fill="#FFFFFF" stroke="none"/>
    <circle cx="17.4" cy="9.4" r="1.1" fill="#E85A4F" stroke="none"/>
  </svg>`,

  receiptShare: `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="#4A2E1B" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M5.5 3.5h13v17l-2.2-1.6-2.1 1.6-2.2-1.6-2.2 1.6-2.1-1.6-2.2 1.6v-17z" fill="#FFFDF6"/>
    <path d="M8.5 8h7M8.5 11.5h5" stroke="#8A6443" stroke-width="1.8"/>
    <circle cx="15" cy="14.2" r="2.2" fill="#FF8C38" stroke="#4A2E1B" stroke-width="1.5"/>
  </svg>`,

  undoStep: `<svg viewBox="0 0 26 26" width="22" height="22" fill="none" stroke="#4A2E1B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="13" cy="13" r="10.5" fill="#BEE4FF"/>
    <path d="M10.2 8.4L6.6 11.8l3.6 3.4" stroke="#1E6091" stroke-width="2.5"/>
    <path d="M7.2 11.8h7.2a4.6 4.6 0 1 1 0 9.2H11" stroke="#1E6091" stroke-width="2.5"/>
  </svg>`,

  evacuateTray: `<svg viewBox="0 0 26 26" width="22" height="22" fill="none" stroke="#4A2E1B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="3" y="15.2" width="20" height="7" rx="3" fill="#FFD6A5"/>
    <path d="M9.2 13V5.8M6.6 8.4L9.2 5.4l2.6 3" stroke="#D9531E" stroke-width="2.5"/>
    <path d="M16.8 13V5.8M14.2 8.4l2.6-3 2.6 3" stroke="#D9531E" stroke-width="2.5"/>
  </svg>`,

  hintBulb: `<svg viewBox="0 0 26 26" width="22" height="22" fill="none" stroke="#4A2E1B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M13 3a6.8 6.8 0 0 0-4.1 12.2c.8.6 1.3 1.5 1.3 2.5h5.6c0-1 .5-1.9 1.3-2.5A6.8 6.8 0 0 0 13 3z" fill="#FFE066"/>
    <path d="M10.4 17.8h5.2v2.4a2.2 2.2 0 0 1-2.2 2.2h-.8a2.2 2.2 0 0 1-2.2-2.2v-2.4z" fill="#D4C2A8"/>
    <path d="M10.2 8.2a3.2 3.2 0 0 1 2.2-2.2" stroke="#FFFFFF" stroke-width="2"/>
  </svg>`,

  flameStreak: `<svg viewBox="0 0 20 20" width="15" height="15" fill="none" aria-hidden="true">
    <path d="M10.4 2.2c.6 2.8-1.6 4.4-1.6 6.2 0 1 .7 1.6 1.5 1.6 1.1 0 1.9-1 2.1-2.4 1.8 1.5 2.8 3.6 2.8 5.6a5.2 5.2 0 1 1-10.4 0c0-3.4 2.3-6.5 5.6-11z" fill="#FF7B24" stroke="#4A2E1B" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M10 11.4c1.2 1 1.9 2.1 1.9 3.3a1.9 1.9 0 1 1-3.8 0c0-1.2.7-2.3 1.9-3.3z" fill="#FFF0A8"/>
  </svg>`,

  heartFilled: `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" aria-hidden="true">
    <path d="M12 20.4l-1.3-1.2C5.4 14.5 2.4 11.8 2.4 8.2a4.8 4.8 0 0 1 4.8-4.8c1.9 0 3.6 1 4.8 2.5 1.2-1.5 2.9-2.5 4.8-2.5a4.8 4.8 0 0 1 4.8 4.8c0 3.6-3 6.3-8.3 11l-1.3 1.2z" fill="#FF5C72" stroke="#5A1C26" stroke-width="2" stroke-linejoin="round"/>
    <circle cx="7.4" cy="7.6" r="1.4" fill="#FFD1D8"/>
  </svg>`,

  heartEmpty: `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" aria-hidden="true">
    <path d="M12 20.4l-1.3-1.2C5.4 14.5 2.4 11.8 2.4 8.2a4.8 4.8 0 0 1 4.8-4.8c1.9 0 3.6 1 4.8 2.5 1.2-1.5 2.9-2.5 4.8-2.5a4.8 4.8 0 0 1 4.8 4.8c0 3.6-3 6.3-8.3 11l-1.3 1.2z" fill="rgba(255,250,242,0.82)" stroke="#6B4C35" stroke-width="2" stroke-linejoin="round"/>
  </svg>`,

  calendarCheck: `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="#4A2E1B" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="3.2" y="5" width="17.6" height="15.6" rx="3.4" fill="#FFF4DC"/>
    <path d="M3.2 8.4a3.4 3.4 0 0 1 3.4-3.4h10.8a3.4 3.4 0 0 1 3.4 3.4v1.8H3.2V8.4z" fill="#F26B5B"/>
    <path d="M8 3.2v3.2M16 3.2v3.2"/>
    <path d="M8.6 15l2.3 2.3 4.7-4.8" stroke="#2D8B55" stroke-width="2.4"/>
  </svg>`,

  videoMini: `<svg viewBox="0 0 16 16" width="11" height="11" fill="currentColor" aria-hidden="true">
    <path d="M4.2 2.8a1 1 0 0 1 1.52-.85l7.2 4.5a1 1 0 0 1 0 1.7l-7.2 4.5a1 1 0 0 1-1.52-.85v-9z"/>
  </svg>`,

  stampSeal: `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="#4A2E1B" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9.2" fill="#FFF3DC"/>
    <circle cx="12" cy="12" r="6.2" stroke="#D14038" stroke-dasharray="2.4 1.8"/>
    <ellipse cx="12" cy="13.5" rx="2.7" ry="2.1" fill="#D14038" stroke="none"/>
    <circle cx="9.2" cy="10.2" r="1.1" fill="#D14038" stroke="none"/>
    <circle cx="11.1" cy="8.8" r="1.1" fill="#D14038" stroke="none"/>
    <circle cx="13.1" cy="8.8" r="1.1" fill="#D14038" stroke="none"/>
    <circle cx="14.9" cy="10.2" r="1.1" fill="#D14038" stroke="none"/>
  </svg>`,

  stampSealLocked: `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="#6B4C35" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9.2" fill="rgba(255,250,242,0.85)"/>
    <circle cx="12" cy="12" r="6" stroke="#9A8068" stroke-dasharray="2.4 2"/>
    <ellipse cx="12" cy="13.5" rx="2.4" ry="1.8" fill="#A9927C" stroke="none"/>
    <circle cx="9.5" cy="10.4" r="0.95" fill="#A9927C" stroke="none"/>
    <circle cx="11.2" cy="9.1" r="0.95" fill="#A9927C" stroke="none"/>
    <circle cx="13" cy="9.1" r="0.95" fill="#A9927C" stroke="none"/>
    <circle cx="14.6" cy="10.4" r="0.95" fill="#A9927C" stroke="none"/>
  </svg>`,

  peekingCatOops: `<svg viewBox="0 0 88 58" width="88" height="58" fill="none" stroke="#4A2E1B" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M18 52c0-16 11-28 26-28s26 12 26 28H18z" fill="#F6B25E"/>
    <path d="M22 32l-4-17 15 9M66 32l4-17-15 9" fill="#F6B25E"/>
    <path d="M23 28l-2-10 9 5M65 28l2-10-9 5" fill="#FFB3BA" stroke="none"/>
    <path d="M36 25v6M44 24v7M52 25v6" stroke="#D17422" stroke-width="2.2"/>
    <circle cx="34" cy="39" r="3.6" fill="#FFFFFF"/>
    <circle cx="34.8" cy="39" r="2" fill="#4A2E1B" stroke="none"/>
    <circle cx="54" cy="39" r="3.6" fill="#FFFFFF"/>
    <circle cx="53.2" cy="39" r="2" fill="#4A2E1B" stroke="none"/>
    <ellipse cx="44" cy="45" rx="3.4" ry="2.6" fill="#FF8FA3"/>
    <path d="M74 14c3 2.5 3 6.5 0 9" stroke="#53B8E8" stroke-width="2.4"/>
    <circle cx="79" cy="24" r="2.2" fill="#7FD3F7" stroke="none"/>
    <rect x="8" y="48" width="72" height="8" rx="4" fill="#D9A96E"/>
  </svg>`,
} as const;

export function getContainerSkinSvg(skin: ContainerSkinId, size = 46): string {
  const wh = `width="${size}" height="${size}"`;
  switch (skin) {
    case 'standard_carton':
      return `<svg viewBox="0 0 36 36" ${wh} fill="none" stroke="#4A2E1B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="5" y="12" width="26" height="19" rx="3.5" fill="#DDA96B"/>
        <path d="M5 13L2 8h9.5l1.5 5M31 13l3-5h-9.5L23 13" fill="#F0CAA0"/>
        <rect x="5" y="19" width="26" height="5" fill="#E87424" stroke="none"/>
        <path d="M15 12v19" stroke="#C98D4F" stroke-width="1.4" opacity="0.5"/>
      </svg>`;
    case 'torn_shoebox':
      return `<svg viewBox="0 0 36 36" ${wh} fill="none" stroke="#4A2E1B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="4.5" y="13" width="27" height="17" rx="3" fill="#DE634F"/>
        <rect x="3.5" y="9" width="29" height="4.5" rx="1.6" fill="#F08673"/>
        <path d="M23.5 13l2.2 4 2.4-2.4" stroke="#4A2E1B"/>
        <circle cx="10.5" cy="21.5" r="2.1" fill="#FFF8EE" stroke="none"/>
      </svg>`;
    case 'open_laptop':
      return `<svg viewBox="0 0 36 36" ${wh} fill="none" stroke="#4A2E1B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="7" y="6.5" width="22" height="15" rx="2.6" fill="#515D6E"/>
        <rect x="9.5" y="9" width="17" height="10" rx="1.2" fill="#8CE2FF" stroke="none"/>
        <path d="M4 28.5h28l-3-7H7l-3 7z" fill="#DCE4EE"/>
        <path d="M14 25h8" stroke="#7A899C" stroke-width="2"/>
      </svg>`;
    case 'air_fryer':
      return `<svg viewBox="0 0 36 36" ${wh} fill="none" stroke="#4A2E1B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="7" y="6" width="22" height="24" rx="7" fill="#424A57"/>
        <path d="M7 16.5h22" stroke="#232830"/>
        <rect x="15.5" y="19" width="5" height="8" rx="2" fill="#E3EAEF"/>
        <circle cx="18" cy="11.2" r="2.2" fill="#FFBF47" stroke="none"/>
      </svg>`;
    case 'supermarket_bag':
      return `<svg viewBox="0 0 36 36" ${wh} fill="none" stroke="#4A2E1B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M8 12h20l1.8 18.5H6.2L8 12z" fill="#FFFDF6"/>
        <path d="M10.5 12V8a3 3 0 0 1 6 0v4M19.5 12V8a3 3 0 0 1 6 0v4" stroke="#E85A47" stroke-width="2.4"/>
        <rect x="7.4" y="19.5" width="21.2" height="4.8" fill="#E85A47" stroke="none"/>
      </svg>`;
    case 'felt_nest':
      return `<svg viewBox="0 0 36 36" ${wh} fill="none" stroke="#4A2E1B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M6.5 14.5c0-3.4 2.2-6.2 4.8-7.4L14 12.2h8l2.7-5.1c2.6 1.2 4.8 4 4.8 7.4v10.5a5 5 0 0 1-5 5h-13a5 5 0 0 1-5-5V14.5z" fill="#F2DFC4"/>
        <path d="M10.5 23.5h15" stroke="#A67E56" stroke-dasharray="2.5 2.5"/>
        <circle cx="11.2" cy="11.6" r="1.7" fill="#F5A6A6" stroke="none"/>
        <circle cx="24.8" cy="11.6" r="1.7" fill="#F5A6A6" stroke="none"/>
      </svg>`;
    case 'lucky_pouch':
      return `<svg viewBox="0 0 36 36" ${wh} fill="none" stroke="#4A2E1B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M9.5 12h17l2.4 16.5a3 3 0 0 1-3 3H10.1a3 3 0 0 1-3-3L9.5 12z" fill="#DF4B3B"/>
        <path d="M12 12c0-3.6 2.5-5.6 6-5.6s6 2 6 5.6" stroke="#FFD15C" stroke-width="2.6"/>
        <circle cx="18" cy="21.5" r="4.2" fill="#FFE07A" stroke="#9E420F" stroke-width="1.6"/>
      </svg>`;
  }
}
