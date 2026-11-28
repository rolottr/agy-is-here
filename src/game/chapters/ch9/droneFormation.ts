/**
 * Where Chapter 9's five swarm drones hover in the desk view.
 *
 * The scene lists the free boxes left on screen (around the laptop, the HUD, Aggy, the hero, Elena,
 * the dog and the subtitles) and planDroneFormation packs the drones into one or two of them as
 * a grid, picking the layout that draws them biggest. Labels ride on top of each drone only when
 * the grid cells are wide enough for them, so a label never clips an edge or overlaps a neighbour.
 */

export interface FormationBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface DroneSpot {
  /** Drone centre. */
  x: number;
  y: number;
  /** The box this drone lives in: bobbing, labels and alerts stay inside it. */
  box: FormationBox;
  /** How far the drone may bob sideways / vertically without leaving its grid cell. */
  slackX: number;
  slackY: number;
}

export interface DroneFormation {
  size: number;
  labels: boolean;
  spots: DroneSpot[];
}

/** Vertical room a label pill takes above a drone (17px pill plus a gap). */
export const DRONE_LABEL_SPACE = 21;
/** Narrowest grid cell that fits the widest label ("@architect") without touching a neighbour. */
const LABEL_MIN_CELL_W = 100;
/** A drone's footprint: its sprite is about as wide as tall, plus a little air. */
const CELL_W_PER_SIZE = 1.25;
const CELL_H_PER_SIZE = 1.12;

interface Packed {
  size: number;
  spots: DroneSpot[];
}

function packBox(box: FormationBox, count: number, maxSize: number, labels: boolean): Packed | null {
  const w = box.right - box.left;
  const h = box.bottom - box.top;
  if (count <= 0 || w <= 0 || h <= 0) return null;
  const labelSpace = labels ? DRONE_LABEL_SPACE : 0;
  let best: { size: number; cols: number; rows: number } | null = null;
  for (let cols = 1; cols <= count; cols++) {
    const rows = Math.ceil(count / cols);
    const cellW = w / cols;
    const cellH = h / rows;
    if (labels && cellW < LABEL_MIN_CELL_W) continue;
    const size = Math.min(maxSize, cellW / CELL_W_PER_SIZE, (cellH - labelSpace - 4) / CELL_H_PER_SIZE);
    if (size > 0 && (!best || size > best.size + 0.5)) best = { size, cols, rows };
  }
  if (!best) return null;
  const { size, cols, rows } = best;
  const cellW = w / cols;
  const cellH = h / rows;
  const contentH = labelSpace + size * CELL_H_PER_SIZE;
  const spots: DroneSpot[] = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / cols);
    const inRow = row === rows - 1 ? count - cols * (rows - 1) : cols;
    const col = i % cols;
    const rowInset = ((cols - inRow) * cellW) / 2;
    spots.push({
      x: box.left + rowInset + cellW * (col + 0.5),
      y: box.top + cellH * row + (cellH - contentH) / 2 + labelSpace + size * 0.56,
      box,
      slackX: Math.max(0, (cellW - size * CELL_W_PER_SIZE) / 2),
      slackY: Math.max(0, (cellH - contentH) / 2),
    });
  }
  return { size, spots };
}

/** A squad split over two boxes must draw its drones at least this much bigger than one box would. */
const SPLIT_GAIN = 1.25;

function bestPacking(boxes: FormationBox[], count: number, maxSize: number, labels: boolean): Packed | null {
  let single: Packed | null = null;
  for (const box of boxes) {
    const p = packBox(box, count, maxSize, labels);
    if (p && (!single || p.size > single.size + 0.5)) single = p;
  }
  let split: Packed | null = null;
  // Two boxes, e.g. two drones left of Aggy and three right of him.
  for (let a = 0; a < boxes.length; a++) {
    for (let b = 0; b < boxes.length; b++) {
      if (a === b) continue;
      for (let k = 1; k < count; k++) {
        const first = packBox(boxes[a], k, maxSize, labels);
        const second = packBox(boxes[b], count - k, maxSize, labels);
        if (!first || !second) continue;
        // One size for the whole squad.
        const size = Math.min(first.size, second.size);
        const again = [packBox(boxes[a], k, size, labels), packBox(boxes[b], count - k, size, labels)];
        if (!again[0] || !again[1]) continue;
        if (!split || size > split.size + 0.5) split = { size, spots: [...again[0].spots, ...again[1].spots] };
      }
    }
  }
  if (split && (!single || split.size > single.size * SPLIT_GAIN)) return split;
  return single ?? split;
}

/**
 * The biggest grid of `count` drones that fits the free boxes. With `allowLabels`, labels are
 * kept when the labelled layout is still at least three quarters the size of the bare one.
 */
export function planDroneFormation(
  boxes: FormationBox[],
  count: number,
  maxSize: number,
  allowLabels: boolean,
): DroneFormation | null {
  const usable = boxes.filter((b) => b.right - b.left >= 12 && b.bottom - b.top >= 12);
  const bare = bestPacking(usable, count, maxSize, false);
  if (!bare) return null;
  if (allowLabels) {
    const labelled = bestPacking(usable, count, maxSize, true);
    if (labelled && labelled.size >= Math.max(26, bare.size * 0.75)) {
      return { size: labelled.size, labels: true, spots: labelled.spots };
    }
  }
  return { size: bare.size, labels: false, spots: bare.spots };
}
