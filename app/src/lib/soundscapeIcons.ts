/**
 * Inline SVG icon set for the soundscape picker — crisp, consistent
 * rendering everywhere (emoji glyphs vary by platform and may render as
 * tofu). Each icon is a minimal 24×24 stroke drawing.
 */
import type { SoundscapeDef } from './soundscapes';

export function soundscapeIconSvg(def: SoundscapeDef): string {
  const S = 'stroke="currentColor" fill="none" stroke-width="1.6" stroke-linecap="round"';
  switch (def.id) {
    case 'bright': // sun
      return `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4" ${S}/><g ${S}><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/></g></svg>`;
    case 'dark': // subway — rounded tunnel with rails
      return `<svg viewBox="0 0 24 24"><path d="M5 14a7 7 0 0 1 14 0v5H5z" ${S}/><path d="M3 21h18M8 17h.01M16 17h.01" ${S}/></svg>`;
    case 'ocean': // layered waves
      return `<svg viewBox="0 0 24 24"><path d="M2 8c2.5-2.5 5-2.5 7.5 0S15 10.5 17.5 8M2 14c2.5-2.5 5-2.5 7.5 0s5.5 2.5 8 0M2 20c2.5-2.5 5-2.5 7.5 0s5.5 2.5 8 0" ${S}/></svg>`;
    case 'rain': // cloud with slanted drops
      return `<svg viewBox="0 0 24 24"><path d="M6 12a5 5 0 0 1 10-1 3.5 3.5 0 0 1 2 6.5H7A4 4 0 0 1 6 12z" ${S}/><path d="M8 20l1-2M12 21l1-2M16 20l1-2" ${S}/></svg>`;
    case 'stream': // rocks + flowing water
      return `<svg viewBox="0 0 24 24"><path d="M2 10c3-2 6-2 9 0s6 2 9 0M2 16c3-2 6-2 9 0s6 2 9 0" ${S}/><circle cx="8" cy="5" r="1.5" ${S}/><circle cx="14" cy="4" r="1" ${S}/></svg>`;
    case 'night': // moon + cricket
      return `<svg viewBox="0 0 24 24"><path d="M17 12a7 7 0 1 1-7-9 6 6 0 0 0 7 9z" ${S}/><circle cx="18" cy="6" r="1" ${S}/><path d="M17 9h2" ${S}/></svg>`;
    case 'fire': // flame
      return `<svg viewBox="0 0 24 24"><path d="M12 3c1 3-2 4.5-2 7a2.5 2.5 0 0 0 5 .5C17 13 19 12 19 9c2 3 2 7-1 9.5A8 8 0 0 1 5 16c0-4 4-6 5-9 1-1.5 2-2.5 2-4z" ${S}/></svg>`;
    case 'babble': // hertz — sine wave
      return `<svg viewBox="0 0 24 24"><path d="M2 12h2l2-6 2 12 2-12 2 12 2-12 2 12 2-9 2 3h2" ${S}/></svg>`;
    case 'steam': // kettle steam curls
      return `<svg viewBox="0 0 24 24"><path d="M8 3c-1.5 2 1.5 3 0 5M13 3c-1.5 2 1.5 3 0 5M18 3c-1.5 2 1.5 3 0 5" ${S}/><path d="M5 13h14l-2 8H7z" ${S}/></svg>`;
    case 'rain_roof': // car — road with dashed centre line
      return `<svg viewBox="0 0 24 24"><path d="M5 16l1.5-5A2 2 0 0 1 8.4 9.5h7.2A2 2 0 0 1 17.5 11L19 16" ${S}/><path d="M4 16h16v3h-2l-1-1.5h-10L6 19H4z" ${S}/><circle cx="7.5" cy="19" r="1.5" ${S}/><circle cx="16.5" cy="19" r="1.5" ${S}/><path d="M12 3v2M9 4.5L10 6M15 4.5L14 6" ${S}/></svg>`;
    case 'quiet_night': // sunrise over trees
      return `<svg viewBox="0 0 24 24"><path d="M4 16a8 8 0 0 1 16 0" ${S}/><path d="M2 16h20M12 4v3M8 6l1 2M16 6l-1 2" ${S}/><path d="M6 20l3-6 2 3 2-4 2 4 3-3" ${S}/></svg>`;
    default:
      return `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" ${S}/></svg>`;
  }
}
