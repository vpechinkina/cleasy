// Face drawing for the skin-type picker: each zone is a tappable shape filled by its skin type.
// Colours and textures come from CSS (style.css, "Face" section), so dark mode just works.

/** Skin types that can be painted on a zone (combination is what you get when zones differ). */
export const PAINTS = ['normal', 'dry', 'oily', 'sensitive'];

// viewBox 0 0 200 240; the face oval clips every zone, so outer edges can be rough
// Drawn in this order, later shapes on top: the cheeks are two halves under everything,
// so together the zones cover the whole face with only thin seams between them.
const ZONE_PATHS = {
  cheeks: ['M0 70 H100 V210 H0 Z', 'M100 70 H200 V210 H100 Z'],
  forehead: ['M0 0 H200 V92 Q100 78 0 92 Z'],
  chin: ['M0 206 Q36 198 58 180 Q78 156 100 154 Q122 156 142 180 Q164 198 200 206 V240 H0 Z'],
  nose: ['M91 86 Q100 84 109 86 L115 148 Q100 162 85 148 Z'],
  undereye: [
    'M48 115 Q68 122 87 115 Q86 137 68 138 Q51 137 48 115 Z',
    'M152 115 Q132 122 113 115 Q114 137 132 138 Q149 137 152 115 Z',
  ],
};

/**
 * The face as inline SVG.
 * zones: { forehead: 'oily', … }; labels: zone id → name (for screen readers).
 * interactive: zones get data-action="zone" and keyboard focus.
 */
export function faceSvg(zones = {}, labels = {}, { interactive = false, id = 'face' } = {}) {
  const zone = (z) => {
    const attrs = interactive
      ? ` data-action="zone" data-id="${z}" role="button" tabindex="0" aria-label="${labels[z] || z}"`
      : '';
    const shapes = ZONE_PATHS[z].map((d) => `<path class="z-fill" d="${d}"/><path class="z-tex" d="${d}"/>`).join('');
    return `<g class="z" data-zone="${z}" data-type="${zones[z] || ''}"${attrs}>${shapes}</g>`;
  };
  return `<svg class="face${interactive ? ' live' : ''}" viewBox="0 -4 200 232" aria-hidden="${interactive ? 'false' : 'true'}">
    <defs>
      <clipPath id="${id}-clip"><ellipse cx="100" cy="128" rx="74" ry="96"/></clipPath>
      <pattern id="${id}-oily" width="16" height="16" patternUnits="userSpaceOnUse">
        <circle cx="4" cy="4" r="1.8" class="tex-shine"/><circle cx="12" cy="11" r="1.1" class="tex-shine"/></pattern>
      <pattern id="${id}-dry" width="14" height="14" patternUnits="userSpaceOnUse">
        <path d="M2 5 l4 -2 M8 12 l4 -2" class="tex-flake"/></pattern>
      <pattern id="${id}-sensitive" width="12" height="12" patternUnits="userSpaceOnUse">
        <circle cx="3" cy="4" r="1.2" class="tex-dot"/><circle cx="9" cy="9" r="1" class="tex-dot"/></pattern>
    </defs>
    <circle class="hair" cx="100" cy="18" r="20"/>
    <ellipse class="hair" cx="100" cy="112" rx="84" ry="88"/>
    <ellipse class="ear" cx="27" cy="132" rx="9" ry="17"/><ellipse class="ear" cx="173" cy="132" rx="9" ry="17"/>
    <ellipse class="face-base" cx="100" cy="128" rx="74" ry="96"/>
    <g clip-path="url(#${id}-clip)" style="--oily:url(#${id}-oily);--dry:url(#${id}-dry);--sensitive:url(#${id}-sensitive)">
      ${Object.keys(ZONE_PATHS).map(zone).join('')}
    </g>
    <g class="features">
      <path d="M54 98 Q69 90 86 97"/><path d="M146 98 Q131 90 114 97"/>
      <path d="M57 112 Q69 119 82 112"/><path d="M143 112 Q131 119 118 112"/>
      <path d="M95 148 Q100 152 105 148"/>
      <path class="lips" d="M84 178 Q92 173 100 176 Q108 173 116 178 Q100 190 84 178 Z"/>
    </g>
    <ellipse class="face-line" cx="100" cy="128" rx="74" ry="96"/>
  </svg>`;
}
