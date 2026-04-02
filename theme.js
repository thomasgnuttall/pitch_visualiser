/**
 * Theme system — 4 themes cycled by clicking the title.
 *
 * Each theme defines CSS custom properties (applied to :root) and
 * canvas-specific colours consumed by PitchRenderer.
 */

const THEMES = [
  {
    id: 'nights',
    css: {
      '--bg0':        '#030027',
      '--bg1':        '#0d0040',
      '--bg2':        '#1a0060',
      '--nights':     '#9b4fd1',
      '--teal':       '#59c3c3',
      '--coral':      '#f45b69',
      '--gold':       '#ffd700',
      '--text':       '#e8d5ff',
      '--text-muted': '#7b5fa0',
      '--border':     'rgba(155, 79, 209, 0.25)',
      '--glow-p':     'rgba(155, 79, 209, 0.35)',
      '--glow-t':     'rgba(89, 195, 195, 0.35)',
      '--glow-c':     'rgba(244, 91, 105, 0.35)',
    },
    canvas: {
      bg:               '#06001e',
      pitchGlow:        'rgba(244, 91, 105, 0.25)',
      pitch:            '#f45b69',
      playheadGlow:     'rgba(255, 215, 0, 0.2)',
      playhead:         '#ffd700',
      playheadFill:     '#ffd700',
      gridSa:           'rgba(255, 215, 0, 0.45)',
      gridActive:       'rgba(89, 195, 195, 0.25)',
      gridInactive:     'rgba(155, 79, 209, 0.06)',
      labelSa:          '#ffd700',
      labelActive:      '#59c3c3',
      labelInactive:    '#3a1a6a',
      timeLabel:        '#3a1a6a',
      timeTick:         'rgba(155, 79, 209, 0.12)',
      selectionFill:    'rgba(89, 195, 195, 0.08)',
      selectionStroke:  'rgba(89, 195, 195, 0.35)',
      waveform:         'rgba(120, 180, 255, 0.09)',
      plotBorder:       'rgba(155, 79, 209, 0.15)',
    },
    atmosphere: true,
    starfield: true,
    scanlines: true,
  },
  {
    id: 'indian-light',
    css: {
      '--bg0':        '#faf3e8',
      '--bg1':        '#f0e6d0',
      '--bg2':        '#e8dbc0',
      '--nights':     '#8b1a1a',
      '--teal':       '#b8860b',
      '--coral':      '#b8336a',
      '--gold':       '#d4a017',
      '--text':       '#2a1a0a',
      '--text-muted': '#8a7260',
      '--border':     'rgba(139, 26, 26, 0.20)',
      '--glow-p':     'rgba(139, 26, 26, 0.15)',
      '--glow-t':     'rgba(184, 134, 11, 0.20)',
      '--glow-c':     'rgba(184, 51, 106, 0.20)',
    },
    canvas: {
      bg:               '#fef9f0',
      pitchGlow:        'rgba(184, 51, 106, 0.18)',
      pitch:            '#9a2a5a',
      playheadGlow:     'rgba(212, 160, 23, 0.18)',
      playhead:         '#d4a017',
      playheadFill:     '#d4a017',
      gridSa:           'rgba(212, 160, 23, 0.50)',
      gridActive:       'rgba(139, 26, 26, 0.18)',
      gridInactive:     'rgba(139, 26, 26, 0.06)',
      labelSa:          '#b8860b',
      labelActive:      '#8b1a1a',
      labelInactive:    '#cbb99a',
      timeLabel:        '#b0a08a',
      timeTick:         'rgba(139, 26, 26, 0.12)',
      selectionFill:    'rgba(212, 160, 23, 0.10)',
      selectionStroke:  'rgba(212, 160, 23, 0.35)',
      waveform:         'rgba(184, 134, 11, 0.08)',
      plotBorder:       'rgba(139, 26, 26, 0.12)',
    },
    atmosphere: false,
    starfield: false,
    scanlines: false,
  },
  {
    id: 'indian-dark',
    css: {
      '--bg0':        '#1a0808',
      '--bg1':        '#2a1010',
      '--bg2':        '#3a1818',
      '--nights':     '#c44536',
      '--teal':       '#e8a838',
      '--coral':      '#e07040',
      '--gold':       '#ffd700',
      '--text':       '#f0dcc0',
      '--text-muted': '#9a7050',
      '--border':     'rgba(196, 69, 54, 0.25)',
      '--glow-p':     'rgba(196, 69, 54, 0.30)',
      '--glow-t':     'rgba(232, 168, 56, 0.30)',
      '--glow-c':     'rgba(224, 112, 64, 0.30)',
    },
    canvas: {
      bg:               '#140808',
      pitchGlow:        'rgba(224, 112, 64, 0.25)',
      pitch:            '#e07040',
      playheadGlow:     'rgba(255, 215, 0, 0.2)',
      playhead:         '#ffd700',
      playheadFill:     '#ffd700',
      gridSa:           'rgba(255, 215, 0, 0.45)',
      gridActive:       'rgba(232, 168, 56, 0.25)',
      gridInactive:     'rgba(196, 69, 54, 0.08)',
      labelSa:          '#ffd700',
      labelActive:      '#e8a838',
      labelInactive:    '#4a2020',
      timeLabel:        '#4a2020',
      timeTick:         'rgba(196, 69, 54, 0.12)',
      selectionFill:    'rgba(232, 168, 56, 0.10)',
      selectionStroke:  'rgba(232, 168, 56, 0.35)',
      waveform:         'rgba(232, 168, 56, 0.08)',
      plotBorder:       'rgba(196, 69, 54, 0.15)',
    },
    atmosphere: true,
    starfield: false,
    scanlines: false,
  },
  {
    id: 'academic',
    css: {
      '--bg0':        '#f5f5f5',
      '--bg1':        '#e8e8e8',
      '--bg2':        '#dcdcdc',
      '--nights':     '#4a6fa5',
      '--teal':       '#2c5282',
      '--coral':      '#c53030',
      '--gold':       '#2c5282',
      '--text':       '#1a1a2e',
      '--text-muted': '#6b7280',
      '--border':     'rgba(74, 111, 165, 0.20)',
      '--glow-p':     'rgba(74, 111, 165, 0.10)',
      '--glow-t':     'rgba(44, 82, 130, 0.10)',
      '--glow-c':     'rgba(197, 48, 48, 0.10)',
    },
    canvas: {
      bg:               '#ffffff',
      pitchGlow:        'rgba(197, 48, 48, 0.15)',
      pitch:            '#c53030',
      playheadGlow:     'rgba(44, 82, 130, 0.15)',
      playhead:         '#2c5282',
      playheadFill:     '#2c5282',
      gridSa:           'rgba(44, 82, 130, 0.45)',
      gridActive:       'rgba(74, 111, 165, 0.20)',
      gridInactive:     'rgba(74, 111, 165, 0.06)',
      labelSa:          '#2c5282',
      labelActive:      '#4a6fa5',
      labelInactive:    '#c0c0c0',
      timeLabel:        '#b0b0b0',
      timeTick:         'rgba(74, 111, 165, 0.12)',
      selectionFill:    'rgba(44, 82, 130, 0.08)',
      selectionStroke:  'rgba(44, 82, 130, 0.30)',
      waveform:         'rgba(74, 111, 165, 0.07)',
      plotBorder:       'rgba(74, 111, 165, 0.15)',
    },
    atmosphere: false,
    starfield: false,
    scanlines: false,
  },
];

let _themeIndex = 0;
let currentTheme = THEMES[0];

function applyTheme(theme) {
  currentTheme = theme;
  const root = document.documentElement;

  // Apply CSS custom properties
  for (const [prop, value] of Object.entries(theme.css)) {
    root.style.setProperty(prop, value);
  }

  // Toggle atmosphere / starfield / scanlines via body classes
  document.body.classList.toggle('no-atmosphere', !theme.atmosphere);
  document.body.classList.toggle('no-starfield', !theme.starfield);
  document.body.classList.toggle('no-scanlines', !theme.scanlines);

  // Update canvas container background to match canvas bg
  const container = document.getElementById('canvas-container');
  if (container) container.style.background = theme.canvas.bg;

  // Redraw the renderer if it exists
  if (typeof renderer !== 'undefined' && renderer.requestDraw) {
    renderer.requestDraw();
  }
}

function cycleTheme() {
  _themeIndex = (_themeIndex + 1) % THEMES.length;
  applyTheme(THEMES[_themeIndex]);
}
