// Design tokens. Aesthetic rules live here, not in prompts:
// restrained palette (one tone per group), 1px hairlines, generous but even spacing,
// no drop shadows, no gradients, text always dark on light.
export const FONT = {
  family: "Inter, 'Helvetica Neue', Helvetica, Arial, 'Noto Sans SC', 'Source Han Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif",
  label: 11,        // px, module labels
  sub: 9,           // px, secondary line / shapes
  group: 12,        // px, group (stage) titles
  edge: 9,          // px, edge labels
  lineHeight: 1.25,
};

// Paper column widths in CSS px (96 dpi). Used to compute the *effective* font size after scaling.
export const PAGE = {
  single: 3.33 * 96,  // ~ 3.33 in single column
  double: 7.0 * 96,   // ~ 7 in full width
  slide: 13.33 * 96,  // 16:9 slide width
  minFontPt: 6,       // warn below this effective size
  hardMinFontPt: 5,   // error below this
};

export const TONES = {
  blue:   { fill: '#EEF4FD', soft: '#DCE8FA', stroke: '#7FA6DE', ink: '#1F4E8C', solid: '#4C7FC9' },
  green:  { fill: '#EEF8F1', soft: '#D7EFDF', stroke: '#79BB8E', ink: '#1E6B3A', solid: '#3F9A5E' },
  orange: { fill: '#FDF4EA', soft: '#FBE4CA', stroke: '#E3A665', ink: '#8A4B0F', solid: '#D9822B' },
  purple: { fill: '#F4F0FB', soft: '#E6DCF6', stroke: '#A68AD6', ink: '#4E2E8C', solid: '#7D5BC4' },
  red:    { fill: '#FCEFEF', soft: '#F7D9D9', stroke: '#DA8585', ink: '#8C2323', solid: '#C94C4C' },
  teal:   { fill: '#ECF7F7', soft: '#D3EDED', stroke: '#6DB8B8', ink: '#175C5C', solid: '#349999' },
  gray:   { fill: '#F5F6F7', soft: '#E7E9EC', stroke: '#A9AFB7', ink: '#3A4048', solid: '#6B737D' },
};
export const TONE_ORDER = ['blue', 'orange', 'green', 'purple', 'teal', 'red', 'gray'];

export const INK = { text: '#1D2127', muted: '#5B636E', line: '#3D434B', faint: '#9AA1AA', white: '#FFFFFF' };

export const SPACE = {
  padX: 9, padY: 5,          // inside a module box
  minW: 50, minH: 23,
  radius: 5,
  groupPad: 9, groupTitle: 19,
  nodeGap: 12, layerGap: 21, edgeGap: 7,
  margin: 8,
  token: 9, tokenGap: 2,      // tensor token squares
  opR: 8.5,
};

// Pictures inside nodes: images, procedural drawings, icons.
export const VIS = {
  imageH: 46, imageMaxW: 84, stackH: 30, stackGap: 4, deck: 5,
  icon: 30, inlineIcon: 18, captionGap: 3, tallMinH: 78, trap: 12,
};

// Visual budget for a method figure (what reviewers called "too much text").
export const BUDGET = { wordsWarn: 45, wordsError: 70, nodesWarn: 16, edgesWarn: 20 };

export const CARD = { icon: 24, iconGap: 8, detailGap: 8, detailTop: 7 };

export const ROUTE = {
  lane: 5, layerGap: 20, stackGap: 14, outside: 11,
  portLead: 7, clearance: 4, bendCost: 11, crossingCost: 60, overlapCost: 75,
  sidePortCost: 30, backPortCost: 45, feedbackCrossingFactor: 2,
};

export const EDGE_STYLES = {
  flow:   { stroke: INK.line, width: 1.1, dash: null, arrow: true },
  skip:   { stroke: INK.muted, width: 1.0, dash: null, arrow: true },
  aux:    { stroke: INK.muted, width: 1.0, dash: '3 2.5', arrow: true },
  shared: { stroke: TONES.purple.solid, width: 1.1, dash: '4 3', arrow: false },
  grad:   { stroke: TONES.red.solid, width: 1.1, dash: '3 2.5', arrow: true },
  cond:   { stroke: TONES.orange.solid, width: 1.1, dash: null, arrow: true },
};
