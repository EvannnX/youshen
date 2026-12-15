import * as THREE from 'three';

// Panels that float in the scene in VR. Each is a canvas drawn in the site's
// own style (near-black ground, white Helvetica, vermilion accents) and mapped on
// a plane; buttons are lines of type over a hairline on that canvas, hit-tested by the UV a
// controller ray strikes.

const STYLE = {
  ground: 'rgba(8, 0, 0, .92)', rule: 'rgba(255, 255, 255, .2)', accent: '#c0392b',
  text: '#ffffff', muted: 'rgba(255, 255, 255, .72)', faint: 'rgba(255, 255, 255, .5)',
  sans: '"Helvetica Neue", Helvetica, "PingFang SC", Arial, sans-serif',
};
const RULE_WIDTH = 2;
const RENDER_ORDER = 20; // drawn over the scene's own transparent surfaces

/** Break text into lines no wider than `width`: by word for Latin text, by character for Chinese. */
function wrap(ctx, text, width) {
  const tokens = text.match(/[　-鿿＀-￯]|[^\s　-鿿＀-￯]+\s*/g) || [];
  const lines = [];
  let line = '';
  for (const token of tokens) {
    if (line && ctx.measureText((line + token).trimEnd()).width > width) { lines.push(line.trimEnd()); line = token; } else line += token;
  }
  if (line) lines.push(line.trimEnd());
  return lines;
}

/**
 * A panel of a given size in metres, drawn on a canvas `pixelWidth` wide.
 * @returns {{ mesh: THREE.Mesh, paint: Function, hit: Function, hover: Function, visible: boolean }}
 */
export function createPanel(widthMetres, heightMetres, pixelWidth) {
  const canvas = document.createElement('canvas');
  canvas.width = pixelWidth; canvas.height = Math.round(pixelWidth * heightMetres / widthMetres);
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(widthMetres, heightMetres),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false, fog: false, depthWrite: false, side: THREE.DoubleSide }));
  mesh.renderOrder = RENDER_ORDER; mesh.userData.noShadow = true;
  const state = { buttons: [], hovered: null, painter: null };

  // A button is a line of type over a hairline; no box.
  const button = (id, label, x, y, width, height, { isActive = false, size = 26, align = 'center' } = {}) => {
    state.buttons.push({ id, x, y, width, height });
    const isHovered = state.hovered === id;
    ctx.fillStyle = isHovered || isActive ? STYLE.accent : STYLE.rule;
    ctx.fillRect(x, y + height - RULE_WIDTH, width, RULE_WIDTH);
    ctx.fillStyle = isActive ? STYLE.accent : isHovered ? STYLE.text : STYLE.muted;
    ctx.font = `400 ${size}px ${STYLE.sans}`; ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.fillText(label, align === 'center' ? x + width / 2 : x, y + height / 2, width);
  };

  const repaint = () => {
    if (!state.painter) return;
    state.buttons = [];
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = STYLE.ground; ctx.fillRect(0, 0, canvas.width, canvas.height);
    state.painter({ ctx, width: canvas.width, height: canvas.height, button, wrap, style: STYLE });
    texture.needsUpdate = true;
  };

  return {
    mesh,
    /** Redraw with a painter: ({ ctx, width, height, button, wrap, style }) => void. */
    paint(painter) { state.painter = painter; repaint(); },
    /** Id of the button under a UV coordinate, or null. */
    hit(uv) {
      const x = uv.x * canvas.width, y = (1 - uv.y) * canvas.height;
      return state.buttons.find((b) => x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height)?.id ?? null;
    },
    hover(id) { if (id !== state.hovered) { state.hovered = id; repaint(); } },
    get visible() { return mesh.visible; },
    set visible(value) { mesh.visible = value; if (!value) this.hover(null); },
  };
}

/** The card beside a figure: where it walks in the procession, its name, what it does, and where to go next. */
export function paintDeityCard({ stage, name, role, description, labels }) {
  return ({ ctx, width, height, button, wrap, style }) => {
    const margin = 64;
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = style.accent; ctx.font = `400 26px ${style.sans}`;
    ctx.letterSpacing = '5px'; ctx.fillText(stage.toUpperCase(), margin, 96); ctx.letterSpacing = '0px';
    ctx.fillStyle = style.text; ctx.font = `700 88px ${style.sans}`; ctx.fillText(name, margin, 204, width - margin * 2);
    ctx.fillStyle = style.faint; ctx.font = `400 28px ${style.sans}`; ctx.fillText(role, margin, 254, width - margin * 2);
    ctx.fillStyle = style.rule; ctx.fillRect(margin, 292, width - margin * 2, 2);
    ctx.fillStyle = style.muted; ctx.font = `300 38px ${style.sans}`;
    wrap(ctx, description, width - margin * 2).slice(0, 4).forEach((line, i) => ctx.fillText(line, margin, 372 + i * 62));
    const gap = 40, buttonWidth = (width - margin * 2 - gap * 3) / 4, y = height - 132;
    [['previous', labels.previous], ['next', labels.next], ['index', labels.index], ['altar', labels.altar]]
      .forEach(([id, label], i) => button(id, label, margin + i * (buttonWidth + gap), y, buttonWidth, 76, { size: 30 }));
  };
}

/** Every figure in the hall, in procession order; the one being visited is marked. */
export function paintIndex({ title, names, selected, closeLabel }) {
  return ({ ctx, width, height, button, style }) => {
    const margin = 56, columns = 3, rows = Math.ceil(names.length / columns);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = style.text; ctx.font = `400 54px ${style.sans}`; ctx.fillText(title, margin, 104);
    ctx.fillStyle = style.faint; ctx.font = `400 26px ${style.sans}`; ctx.fillText(String(names.length), margin + ctx.measureText(title).width * 2.3 + 18, 104);
    button('close', closeLabel, width - margin - 150, 58, 150, 60);
    const gap = 28, top = 150, cellWidth = (width - margin * 2 - gap * (columns - 1)) / columns;
    const cellHeight = (height - top - margin - gap * (rows - 1)) / rows;
    names.forEach((name, i) => {
      const column = Math.floor(i / rows), row = i % rows;
      button(`deity:${i}`, name, margin + column * (cellWidth + gap), top + row * (cellHeight + gap), cellWidth, cellHeight, { isActive: i === selected, size: 25, align: 'left' });
    });
  };
}

/** The small menu on the left wrist. */
export function paintWristMenu({ labels }) {
  return ({ width, height, button }) => {
    const margin = 22, gap = 14, buttonHeight = (height - margin * 2 - gap * 2) / 3;
    [['index', labels.index], ['altar', labels.altar], ['exit', labels.exit]]
      .forEach(([id, label], i) => button(id, label, margin, margin + i * (buttonHeight + gap), width - margin * 2, buttonHeight, { size: 34 }));
  };
}
