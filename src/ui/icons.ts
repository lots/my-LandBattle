/**
 * Small hand-drawn stroke icons. No external assets or icon font needed.
 *
 * `PATHS` holds inner SVG markup on a 24×24 viewBox; `icon(name)` wraps it in
 * an `<svg class="icon">` using `stroke="currentColor"`, so color is inherited
 * from CSS. To add an icon, add a key of path markup and reference `icon('key')`
 * from the UI templates. Unknown names render an empty svg rather than throwing.
 */
const PATHS: Record<string, string> = {
  swords:
    '<path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="m13 19 6-6"/><path d="m16 16 4 4"/><path d="M19.5 17.5 21 6V3h-3L6.5 14.5"/><path d="m5 14-2 2"/><path d="m8 8-4 4"/>',
  duel:
    '<circle cx="6.5" cy="7" r="2.2"/><path d="M2.5 21v-3.2c0-2.4 1.8-4.3 4-4.3s4 1.9 4 4.3V21"/><circle cx="17.5" cy="7" r="2.2"/><path d="M21.5 21v-3.2c0-2.4-1.8-4.3-4-4.3s-4 1.9-4 4.3V21"/><path d="m12 8.8-1.4 3h2.8l-1.4 3.3"/>',
  tombZh:
    '<path d="M3 20h18"/><path d="M4.2 20c0-5 3.3-8.8 7.8-8.8s7.8 3.8 7.8 8.8"/><rect x="9.7" y="5" width="4.6" height="10" rx=".7"/><path d="M10.7 8h2.6M10.7 10.2h2.6"/><path d="M8 20v-1.7h8V20"/>',
  tombWest:
    '<path d="M2.5 20h19"/><path d="M7.5 20V9a4.5 4.5 0 0 1 9 0v11"/><path d="M12 5.8v8.4M9.3 9h5.4"/><path d="M5.5 20h13"/>',
  bot:
    '<rect x="4" y="8" width="16" height="11" rx="3"/><path d="M12 4v4"/><circle cx="12" cy="3" r="1"/><path d="M9 13h.01M15 13h.01"/><path d="M9 16h6"/><path d="M2 12v3M22 12v3"/>',
  book:
    '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M8 7h8M8 11h6"/>',
  sliders:
    '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="10" cy="18" r="2"/>',
  grid:
    '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
  sound:
    '<path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>',
  mute:
    '<path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="m22 9-6 6M16 9l6 6"/>',
  back: '<path d="M19 12H5"/><path d="m12 19-7-7 7-7"/>',
  shuffle:
    '<path d="M3 7h3c4 0 5 10 9 10h6"/><path d="m18 14 3 3-3 3"/><path d="M3 17h3c1.7 0 3-1.8 4-4"/><path d="M15 7h6"/><path d="m18 4 3 3-3 3"/>',
  flag:
    '<path d="M5 21V4"/><path d="M5 4c4-2 8 2 14 0v10c-6 2-10-2-14 0"/>',
  download: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
  crown: '<path d="m3 7 4 5 5-7 5 7 4-5-2 11H5L3 7z"/><path d="M5 21h14"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  play: '<path d="m7 4 13 8-13 8V4z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  stepBack: '<path d="m14 6-6 6 6 6"/>',
  stepForward: '<path d="m10 6 6 6-6 6"/>',
  skipBack: '<path d="M6 5v14"/><path d="M19 6l-9 6 9 6V6z"/>',
  skipForward: '<path d="M18 5v14"/><path d="M5 6l9 6-9 6V6z"/>',
  shield:
    '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff:
    '<path d="m3 3 18 18"/><path d="M10.6 5.2A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3 4.2M6.2 6.4A17 17 0 0 0 2 12s3.5 7 10 7a10 10 0 0 0 4.3-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  retry: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  home: '<path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M9 20v-6h6v6"/>',
  soundWave: '<path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 10v4"/>',
  swordsCross:
    '<path d="m4 4 12 12M4 4l1 4 3-1"/><path d="m20 4-12 12M20 4l-1 4-3-1"/><path d="m14 14 5 5M10 14l-5 5"/><path d="m17 17 2 2M7 17l-2 2"/>',
  chevronUp: '<path d="m6 15 6-6 6 6"/>',
  spark: '<path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8L12 2z"/>',
  arrowRight: '<path d="M4 12h16"/><path d="m14 6 6 6-6 6"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  hand: '<path d="M18 11V7a2 2 0 0 0-4 0v3"/><path d="M14 10V4a2 2 0 0 0-4 0v6"/><path d="M10 10V5a2 2 0 0 0-4 0v10"/><path d="M18 11a2 2 0 0 1 4 0v4a8 8 0 0 1-8 8h-1a8 8 0 0 1-6.6-3.5L3.3 14a2 2 0 0 1 3.2-2.4L9 15"/>',
  cone: '<path d="M9.2 4h5.6l3.2 16H6l3.2-16z"/><path d="M8.1 10h7.8M6.9 15h10.2"/><path d="M3 20h18"/>',
};

/** Returns an inline `<svg>` string for `name`. Use only in trusted template markup. */
export function icon(name: keyof typeof PATHS | string, className = 'icon'): string {
  const body = PATHS[name] ?? '';
  return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}
