// ============================================================================
// board.js — pure board data (no drawing, no rules eval).
// Generates a regular-hexagon board of a given radius, tracks per-cell
// occupancy, computes the fit-to-canvas layout, and places starting tokens.
// ============================================================================

// A Board holds:
//   radius   — hex ring radius (2/3/4)
//   cells    — Map<hexKey, { q, r, owner }>  owner is BUBBLES | CRYSTALS | EMPTY
//   size     — computed pixel cell size (center-to-vertex)
//   origin   — pixel origin so the board is centered under the header
//   layout   — 'header' (info above the board) | 'side' (info in side columns,
//              board at full height); see computeLayout()
function createBoard(radius) {
  const cells = new Map();

  // Regular hexagon: all (q, r) with max(|q|, |r|, |s|) <= radius.
  for (let q = -radius; q <= radius; q++) {
    const rLo = Math.max(-radius, -q - radius);
    const rHi = Math.min(radius, -q + radius);
    for (let r = rLo; r <= rHi; r++) {
      cells.set(hexKey(q, r), { q, r, owner: EMPTY });
    }
  }

  const board = { radius, cells, size: 0, origin: { x: 0, y: 0 }, layout: 'header' };
  computeLayout(board);
  placeStartingTokens(board);
  return board;
}

function getCell(board, q, r) {
  return board.cells.get(hexKey(q, r));
}

function inBounds(board, q, r) {
  return board.cells.has(hexKey(q, r));
}

// Compute cell `size` and `origin` so the board's bounding box fits within the
// available area, centered. Cell size is derived here — never hardcoded per
// board size. Two candidate layouts, the larger board wins:
//   'header' — the field minus the header strip and margins (the 4:3 layout);
//   'side'   — the full height minus margins, centered at x = CANVAS_W/2, with
//              the board tray kept clear of the info column at VIEW's left
//              edge and the HUD column at its right edge. Only possible when
//              the screen is wide enough; re-run on every resize.
function computeLayout(board) {
  const { radius } = board;

  // Bounding box of cell centers at unit size (size = 1), pointy-top.
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const cell of board.cells.values()) {
    const x = SQRT3 * (cell.q + cell.r / 2);
    const y = 1.5 * cell.r;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  // Add each hex's own half-extent: horizontal edge reach = sqrt(3)/2,
  // vertical vertex reach = 1 (at unit size).
  const unitW = (maxX - minX) + SQRT3;
  const unitH = (maxY - minY) + 2;

  // 'header' layout: below the header strip.
  const availW = CANVAS_W - 2 * LAYOUT.MARGIN;
  const availH = CANVAS_H - LAYOUT.HEADER_H - 2 * LAYOUT.MARGIN;
  const headerSize = Math.min(availW / unitW, availH / unitH);

  // 'side' layout: full height, centered at (cx, cy). The tray is a flat-top
  // hexagon of circumradius R = (corner distance + 1.4 cells), see
  // drawBoardTray; at vertical offset dy from its center it is R - |dy|/sqrt3
  // wide each side. The columns only occupy the top of the screen (down to
  // SIDE_BOTTOM / HUD_BOTTOM), so the tray only has to clear them where its
  // sloping upper edges are — which lets it grow well past the columns' inner
  // edges lower down. It must also stay inside the visible area itself.
  const cx = CANVAS_W / 2, cy = CANVAS_H / 2;
  const leftCol  = VIEW.x0 + LAYOUT.MARGIN + LAYOUT.SIDE_W + LAYOUT.SIDE_GAP;
  const rightCol = VIEW.x1 - LAYOUT.MARGIN - LAYOUT.HUD_BTN - LAYOUT.SIDE_GAP;
  const maxR = Math.min(
    cx - leftCol + (cy - LAYOUT.SIDE_BOTTOM) / SQRT3,
    rightCol - cx + (cy - LAYOUT.HUD_BOTTOM) / SQRT3,
    cx - VIEW.x0 - LAYOUT.MARGIN,
    VIEW.x1 - cx - LAYOUT.MARGIN
  );
  const unitTrayR = SQRT3 * radius + 1.4;
  const sideAvailH = CANVAS_H - 2 * LAYOUT.MARGIN;
  const sideSize = maxR > 0 ? Math.min(maxR / unitTrayR, sideAvailH / unitH) : 0;

  board.layout = sideSize > headerSize ? 'side' : 'header';
  board.size = Math.max(headerSize, sideSize);

  // Center the bounding box within the available area.
  const boardW = unitW * board.size;
  const boardH = unitH * board.size;
  const boardLeft = cx - boardW / 2;
  const boardTop = board.layout === 'side'
    ? LAYOUT.MARGIN + (sideAvailH - boardH) / 2
    : LAYOUT.HEADER_H + LAYOUT.MARGIN + (availH - boardH) / 2;

  // origin is the pixel position of axial (0,0). Center of unit bbox maps there.
  const centerUnitX = (minX + maxX) / 2;
  const centerUnitY = (minY + maxY) / 2;
  board.origin = {
    x: boardLeft + boardW / 2 - centerUnitX * board.size,
    y: boardTop + boardH / 2 - centerUnitY * board.size,
  };
}

// The 6 corners of the hexagonal board, in order around the ring.
function boardCorners(radius) {
  return [
    { q: radius, r: 0 },
    { q: 0, r: radius },
    { q: -radius, r: radius },
    { q: -radius, r: 0 },
    { q: 0, r: -radius },
    { q: radius, r: -radius },
  ];
}

// Start: 3 tokens per faction on alternating corners (6 corners, 3 each).
function placeStartingTokens(board) {
  const corners = boardCorners(board.radius);
  corners.forEach((c, i) => {
    const cell = getCell(board, c.q, c.r);
    if (cell) cell.owner = i % 2 === 0 ? BUBBLES : CRYSTALS;
  });
}

// Count tokens per faction.
function countTokens(board) {
  let bubbles = 0, crystals = 0, empty = 0;
  for (const cell of board.cells.values()) {
    if (cell.owner === BUBBLES) bubbles++;
    else if (cell.owner === CRYSTALS) crystals++;
    else empty++;
  }
  return { bubbles, crystals, empty };
}
