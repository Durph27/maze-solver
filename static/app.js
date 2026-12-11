"use strict";

const $ = (id) => document.getElementById(id);
const canvas = $("maze");
const context = canvas.getContext("2d");
const mazeLayer = document.createElement("canvas");
const mazeLayerCtx = mazeLayer.getContext("2d");

const descriptions = {
  bfs: "Duyệt theo từng lớp. Đảm bảo đường ngắn nhất khi mỗi bước có cùng chi phí.",
  dfs: "Đi sâu theo một nhánh rồi quay lui. Không đảm bảo đường ngắn nhất trên bản đồ có vòng lặp.",
  astar: "Kết hợp số bước đã đi và khoảng cách Manhattan. Tìm đường ngắn nhất trên lưới này.",
  greedy: "Ưu tiên ô có khoảng cách Manhattan đến đích nhỏ nhất. Không đảm bảo đường ngắn nhất.",
};

const dirAngles = {
  right: 0,
  down: Math.PI / 2,
  left: Math.PI,
  up: -Math.PI / 2,
};

let game = null;
let mode = "manual";
let picking = null;
let algorithm = "bfs";
let busy = false;
let trail = [];
let cellSize = 24;
let elapsed = 0;
let clockStart = null;
let search = null;
let running = false;
let visitIndex = 0;
let pathIndex = 0;
let visited = new Set();
let path = new Set();
let lastFrame = 0;
let credit = 0;
let mouseAngle = 0;
let pulseTime = 0;
let lastPulseDraw = 0;

const key = (cell) => cell.join(",");

function message(text, error = false) {
  $("status").textContent = text;
  $("status").classList.toggle("error", error);
}

async function api(route, data = {}) {
  const response = await fetch(`/api/${route}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: game?.id, ...data }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Không thể thực hiện yêu cầu.");
  return result;
}

async function perform(action) {
  if (busy) return;
  busy = true;
  document.querySelectorAll("button, input").forEach((element) => { element.disabled = true; });
  try {
    await action();
  } catch (error) {
    message(error.message || "Không kết nối được với máy chủ. Hãy kiểm tra server.py.", true);
  } finally {
    busy = false;
    document.querySelectorAll("button, input").forEach((element) => { element.disabled = false; });
  }
}

function stopClock() {
  if (clockStart !== null) elapsed += Date.now() - clockStart;
  clockStart = null;
}

function clearSearch() {
  running = false;
  search = null;
  visitIndex = 0;
  pathIndex = 0;
  visited.clear();
  path.clear();
  lastFrame = 0;
  credit = 0;
  updateSolveButton();
}

function resetProgress() {
  clearSearch();
  elapsed = 0;
  clockStart = null;
  trail = [game.state.start];
  mouseAngle = 0;
  $("win-banner").hidden = true;
}

function setPicking(value) {
  $("size-menu").open = false;
  picking = picking === value ? null : value;
  $("pick-start").classList.toggle("selected", picking === "start");
  $("pick-goal").classList.toggle("selected", picking === "goal");
  $("pick-start").setAttribute("aria-pressed", picking === "start");
  $("pick-goal").setAttribute("aria-pressed", picking === "goal");
  canvas.classList.toggle("picking", !!picking);
  if (picking) {
    running = false;
    updateSolveButton();
    $("win-banner").hidden = true;
    message(picking === "start" ? "Chọn ô xuất phát cho chuột" : "Chọn ô đặt phô mai");
  } else {
    if (game) updateState(game.state);
    message("");
  }
}

function updateState(state) {
  game.state = state;
  for (const [id, label, position] of [
    ["pick-start", "Chuột (xuất phát)", state.start],
    ["pick-goal", "Phô mai (đích đến)", state.goal],
  ]) {
    const description = `${label} (${position.join(", ")})`;
    $(id).title = description;
    $(id).setAttribute("aria-label", description);
  }
  if (state.won) stopClock();
  $("win-banner").hidden = !(state.won && mode === "manual" && !picking);
  $("win-detail").textContent = `${state.moves} bước · ${formatTime(elapsed)}`;
  updateMetrics();
  draw();
}

function formatTime(milliseconds) {
  const seconds = Math.floor(milliseconds / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

function updateMetrics() {
  if (!game) return;
  $("metric-label").textContent = mode === "manual" ? "Bước" : "Đường đi";
  $("moves").textContent = mode === "manual" ? game.state.moves : Math.max(0, pathIndex - 1);
  $("visited-metric").hidden = mode === "manual";
  $("visited").textContent = search ? visitIndex : "—";
  $("elapsed").title = mode === "manual" ? "Thời gian chơi" : "Thời gian tìm kiếm, không gồm animation";
  $("elapsed").textContent = mode === "manual"
    ? formatTime(elapsed + (clockStart === null ? 0 : Date.now() - clockStart))
    : search ? `${search.elapsed_ms.toFixed(2)} ms` : "—";
}

function fitCanvas() {
  if (!game) return;
  const container = canvas.parentElement;
  const ratio = game.grid[0].length / game.grid.length;
  const width = Math.min(container.clientWidth, container.clientHeight * ratio);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${width / ratio}px`;
}

function buildMazeLayer() {
  if (!game) return;
  const grid = game.grid;
  mazeLayer.width = canvas.width;
  mazeLayer.height = canvas.height;

  // Cozy cocoa-wood walls
  mazeLayerCtx.fillStyle = "#4a3222";
  mazeLayerCtx.fillRect(0, 0, mazeLayer.width, mazeLayer.height);

  // Subtle wooden top highlight on walls when cells are large enough
  if (cellSize >= 12) {
    const bevel = Math.max(1.5, Math.floor(cellSize * 0.12));
    mazeLayerCtx.fillStyle = "#5c3f2b";
    for (let row = 0; row < grid.length; row++) {
      for (let col = 0; col < grid[0].length; col++) {
        if (grid[row][col] === 1) {
          mazeLayerCtx.fillRect(col * cellSize, row * cellSize, cellSize, bevel);
        }
      }
    }
  }

  // Warm buttercream corridors
  mazeLayerCtx.fillStyle = "#fdf8ee";
  for (let row = 0; row < grid.length; row++) {
    for (let col = 0; col < grid[0].length; col++) {
      if (grid[row][col] === 0) {
        mazeLayerCtx.fillRect(col * cellSize, row * cellSize, cellSize, cellSize);
      }
    }
  }
}

function isDenseMap() {
  if (!game) return false;
  const minDim = Math.min(canvas.width, canvas.height);
  return minDim * 0.024 > cellSize * 0.62;
}

function getMarkerGeometry(cell) {
  const cx = (cell[1] + 0.5) * cellSize;
  const cy = (cell[0] + 0.5) * cellSize;
  const minDim = Math.min(canvas.width, canvas.height);
  const denseRadius = minDim * 0.024;
  const useBadge = denseRadius > cellSize * 0.62;
  const radius = useBadge ? denseRadius : cellSize * 0.46;

  if (!useBadge) {
    return { cx, cy, bx: cx, by: cy, radius, useBadge: false };
  }

  const margin = radius + 6;
  const bx = Math.max(margin, Math.min(canvas.width - margin, cx));
  const by = Math.max(margin, Math.min(canvas.height - margin, cy));
  return { cx, cy, bx, by, radius, useBadge: true };
}

function drawPawPrint(x, y, angle, side, color) {
  if (cellSize < 14) {
    // Crisp, fast paw-track dot for dense maps (up to 151x151)
    const dotSize = Math.max(1.8, cellSize * 0.24);
    const offset = cellSize * 0.16 * side;
    const ox = -Math.sin(angle) * offset;
    const oy = Math.cos(angle) * offset;
    context.fillStyle = color;
    context.fillRect(x + ox - dotSize / 2, y + oy - dotSize / 2, dotSize, dotSize);
    return;
  }

  const scale = cellSize * 0.14;
  const lateral = cellSize * 0.14 * side;

  context.save();
  context.translate(x - Math.sin(angle) * lateral, y + Math.cos(angle) * lateral);
  context.rotate(angle);
  context.fillStyle = color;

  // Main paw pad
  context.beginPath();
  context.ellipse(-scale * 0.35, 0, scale * 0.72, scale * 0.56, 0, 0, Math.PI * 2);
  context.fill();

  // Three tiny toes pointing forward
  const toes = [
    [scale * 0.72, -scale * 0.58, scale * 0.34],
    [scale * 1.02, 0, scale * 0.38],
    [scale * 0.72, scale * 0.58, scale * 0.34],
  ];
  for (const [tx, ty, tr] of toes) {
    context.beginPath();
    context.arc(tx, ty, tr, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();
}

function drawFootprintSteps(cells, pawColor, skipKey) {
  if (cells.length < 2) return;
  // Deduplicate by keeping the latest step direction per cell so backtracking stays clean
  const steps = new Map();
  for (let i = 0; i < cells.length; i++) {
    const curr = cells[i];
    const k = key(curr);
    if (k === skipKey) continue;
    let dr = 0;
    let dc = 1;
    if (i < cells.length - 1) {
      dr = cells[i + 1][0] - curr[0];
      dc = cells[i + 1][1] - curr[1];
    } else if (i > 0) {
      dr = curr[0] - cells[i - 1][0];
      dc = curr[1] - cells[i - 1][1];
    }
    const angle = Math.atan2(dr, dc);
    steps.set(k, { cell: curr, angle, side: i % 2 === 0 ? -1 : 1 });
  }

  for (const step of steps.values()) {
    const x = (step.cell[1] + 0.5) * cellSize;
    const y = (step.cell[0] + 0.5) * cellSize;
    drawPawPrint(x, y, step.angle, step.side, pawColor);
  }
}

function drawStartBurrow(cell) {
  const x = (cell[1] + 0.5) * cellSize;
  const y = (cell[0] + 0.5) * cellSize;
  const r = Math.max(3, cellSize * 0.34);

  context.save();
  context.translate(x, y);
  // Warm arched mouse hole
  context.fillStyle = "#6c4b35";
  context.beginPath();
  context.arc(0, r * 0.08, r, Math.PI, 0);
  context.lineTo(r, r * 0.85);
  context.lineTo(-r, r * 0.85);
  context.closePath();
  context.fill();

  context.fillStyle = "#3a2417";
  context.beginPath();
  context.arc(0, r * 0.18, r * 0.68, Math.PI, 0);
  context.lineTo(r * 0.68, r * 0.85);
  context.lineTo(-r * 0.68, r * 0.85);
  context.closePath();
  context.fill();
  context.restore();
}

function drawBadgeBackdrop(geom, ringColor, fillColor, borderColor, pulsePhase) {
  const { cx, cy, bx, by, radius } = geom;

  // Pinpoint exact cell + connector when badge is clamped away from edge
  if (Math.hypot(bx - cx, by - cy) > 1.5) {
    context.save();
    context.strokeStyle = borderColor;
    context.lineWidth = Math.max(2, radius * 0.12);
    context.beginPath();
    context.moveTo(cx, cy);
    context.lineTo(bx, by);
    context.stroke();
    context.fillStyle = ringColor;
    context.beginPath();
    context.arc(cx, cy, Math.max(3.5, cellSize * 0.45), 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  // Animated pulsing beacon ring
  const pulse = (Math.sin(pulsePhase) + 1) / 2;
  const pulseRadius = radius * (1.18 + pulse * 0.48);
  context.save();
  context.beginPath();
  context.arc(bx, by, pulseRadius, 0, Math.PI * 2);
  context.strokeStyle = ringColor;
  context.globalAlpha = 0.62 - pulse * 0.42;
  context.lineWidth = Math.max(2.5, radius * 0.14);
  context.stroke();
  context.restore();

  // High-contrast circular medallion with drop shadow
  context.save();
  context.shadowColor = "rgba(38, 22, 12, 0.38)";
  context.shadowBlur = radius * 0.45;
  context.shadowOffsetY = radius * 0.12;
  context.beginPath();
  context.arc(bx, by, radius, 0, Math.PI * 2);
  context.fillStyle = fillColor;
  context.fill();
  context.restore();

  context.save();
  context.beginPath();
  context.arc(bx, by, radius, 0, Math.PI * 2);
  context.lineWidth = Math.max(2.2, radius * 0.13);
  context.strokeStyle = borderColor;
  context.stroke();
  context.restore();
}

function drawCheese(cell) {
  const geom = getMarkerGeometry(cell);
  const { bx, by, radius, useBadge } = geom;

  if (useBadge) {
    drawBadgeBackdrop(geom, "#ff9900", "#fff7d6", "#d97706", pulseTime * 3.2);
  } else {
    // Soft warm glow under cheese so it pops on all map sizes
    context.save();
    context.beginPath();
    context.arc(bx, by, radius * 1.02, 0, Math.PI * 2);
    context.fillStyle = "rgba(255, 212, 71, 0.34)";
    context.fill();
    context.restore();
  }

  const r = useBadge ? radius * 0.74 : radius * 0.96;
  const outline = Math.max(1.2, r * 0.11);

  context.save();
  context.translate(bx, by);

  // Top wedge face (bright golden cheddar)
  context.beginPath();
  context.moveTo(-r * 0.85, r * 0.05);
  context.lineTo(r * 0.32, -r * 0.78);
  context.lineTo(r * 0.88, -r * 0.12);
  context.lineTo(-r * 0.85, r * 0.05);
  context.closePath();
  context.fillStyle = "#ffe05d";
  context.fill();
  context.lineWidth = outline;
  context.strokeStyle = "#5c330a";
  context.lineJoin = "round";
  context.stroke();

  // Front face (richer cheddar)
  context.beginPath();
  context.moveTo(-r * 0.85, r * 0.05);
  context.lineTo(r * 0.88, -r * 0.12);
  context.lineTo(r * 0.88, r * 0.55);
  context.lineTo(-r * 0.85, r * 0.62);
  context.closePath();
  context.fillStyle = "#f5a614";
  context.fill();
  context.stroke();

  // Swiss cheese holes
  context.fillStyle = "#c96f00";
  const holes = [
    [-r * 0.34, r * 0.34, r * 0.17, r * 0.13],
    [r * 0.28, r * 0.26, r * 0.2, r * 0.15],
    [r * 0.14, -r * 0.28, r * 0.14, r * 0.09],
  ];
  for (const [hx, hy, rx, ry] of holes) {
    context.beginPath();
    context.ellipse(hx, hy, rx, ry, -0.1, 0, Math.PI * 2);
    context.fill();
  }

  // Subtle shine highlight
  context.fillStyle = "rgba(255, 255, 255, 0.65)";
  context.beginPath();
  context.arc(r * 0.28, -r * 0.56, r * 0.08, 0, Math.PI * 2);
  context.fill();

  context.restore();
}

function drawMouse(cell, angle) {
  const geom = getMarkerGeometry(cell);
  const { bx, by, radius, useBadge } = geom;

  if (useBadge) {
    drawBadgeBackdrop(geom, "#14b8a6", "#ffffff", "#0f766e", pulseTime * 3.2 + Math.PI);
  } else {
    // Crisp subtle halo so the mouse stands out against cream floor & cocoa walls
    context.save();
    context.beginPath();
    context.arc(bx, by, radius * 1.04, 0, Math.PI * 2);
    context.fillStyle = "rgba(20, 184, 166, 0.22)";
    context.fill();
    context.restore();
  }

  const r = useBadge ? radius * 0.72 : radius * 0.94;
  const outline = Math.max(1.2, r * 0.11);

  context.save();
  context.translate(bx, by);
  context.rotate(angle);

  // Curvy pink tail behind
  context.beginPath();
  context.moveTo(-r * 0.68, 0);
  context.bezierCurveTo(-r * 1.02, -r * 0.34, -r * 0.98, r * 0.42, -r * 1.24, r * 0.15);
  context.strokeStyle = "#e88fa3";
  context.lineWidth = Math.max(1.3, r * 0.14);
  context.lineCap = "round";
  context.stroke();

  // Plump mouse body/head (teardrop facing right)
  context.beginPath();
  context.moveTo(r * 0.88, 0);
  context.bezierCurveTo(r * 0.62, -r * 0.68, -r * 0.72, -r * 0.72, -r * 0.74, 0);
  context.bezierCurveTo(-r * 0.72, r * 0.72, r * 0.62, r * 0.68, r * 0.88, 0);
  context.closePath();
  context.fillStyle = "#e6dfd5";
  context.fill();
  context.lineWidth = outline;
  context.strokeStyle = "#3a2518";
  context.stroke();

  // Two cute round ears
  for (const side of [-1, 1]) {
    context.beginPath();
    context.arc(-r * 0.12, side * r * 0.56, r * 0.34, 0, Math.PI * 2);
    context.fillStyle = "#cfc6ba";
    context.fill();
    context.lineWidth = outline * 0.9;
    context.strokeStyle = "#3a2518";
    context.stroke();

    context.beginPath();
    context.arc(-r * 0.1, side * r * 0.56, r * 0.19, 0, Math.PI * 2);
    context.fillStyle = "#f4a3b5";
    context.fill();
  }

  // Sparkling dark eyes
  for (const side of [-1, 1]) {
    context.beginPath();
    context.arc(r * 0.34, side * r * 0.24, r * 0.12, 0, Math.PI * 2);
    context.fillStyle = "#24160e";
    context.fill();

    context.beginPath();
    context.arc(r * 0.38, side * r * 0.21, r * 0.04, 0, Math.PI * 2);
    context.fillStyle = "#ffffff";
    context.fill();
  }

  // Pink button nose
  context.beginPath();
  context.arc(r * 0.86, 0, r * 0.14, 0, Math.PI * 2);
  context.fillStyle = "#ef6c8a";
  context.fill();

  // Delicate whiskers when large enough to be crisp
  if (r >= 9) {
    context.strokeStyle = "#5c4433";
    context.lineWidth = Math.max(0.8, r * 0.055);
    for (const side of [-1, 1]) {
      context.beginPath();
      context.moveTo(r * 0.68, side * r * 0.14);
      context.lineTo(r * 0.92, side * r * 0.44);
      context.moveTo(r * 0.62, side * r * 0.2);
      context.lineTo(r * 0.78, side * r * 0.54);
      context.stroke();
    }
  }

  context.restore();
}

function draw() {
  if (!game) return;

  // Blit cached walls + cream floor
  context.drawImage(mazeLayer, 0, 0);

  // Visited cells (solver mode) — warm honey tint
  if (visited.size > 0) {
    context.fillStyle = "#f3dcad";
    for (const cellKey of visited) {
      if (path.has(cellKey)) continue;
      const [row, col] = cellKey.split(",").map(Number);
      context.fillRect(col * cellSize, row * cellSize, cellSize, cellSize);
    }
  }

  // Manual trail floor tint
  if (mode === "manual" && trail.length > 0) {
    context.fillStyle = "#f7ebd0";
    for (const [row, col] of trail) {
      context.fillRect(col * cellSize, row * cellSize, cellSize, cellSize);
    }
  }

  // Solver solution path floor tint (bright golden cheese trail)
  if (path.size > 0) {
    context.fillStyle = "#ffe580";
    for (const cellKey of path) {
      const [row, col] = cellKey.split(",").map(Number);
      context.fillRect(col * cellSize, row * cellSize, cellSize, cellSize);
    }
  }

  // Determine current mouse position & angle
  let mouseCell = game.state.position;
  let currentAngle = mouseAngle;
  if (mode === "computer") {
    if (search && pathIndex > 0) {
      const idx = Math.min(pathIndex - 1, search.path.length - 1);
      mouseCell = search.path[idx];
      if (idx > 0) {
        const prev = search.path[idx - 1];
        currentAngle = Math.atan2(mouseCell[0] - prev[0], mouseCell[1] - prev[1]);
      }
    } else {
      mouseCell = game.state.start;
      currentAngle = 0;
    }
  }

  const mouseKey = key(mouseCell);

  // Draw mouse footprints along trail / solution path
  if (mode === "manual") {
    drawFootprintSteps(trail, "#8c5c38", mouseKey);
  } else if (search && pathIndex > 1) {
    drawFootprintSteps(search.path.slice(0, pathIndex), "#7a4a18", mouseKey);
  }

  // Draw start burrow when mouse has moved away from start
  if (key(game.state.start) !== mouseKey) {
    drawStartBurrow(game.state.start);
  }

  // Highlight active frontier cell while solver is searching
  if (mode === "computer" && search && visitIndex > 0 && pathIndex === 0) {
    const frontier = search.visited_order[visitIndex - 1];
    const [fx, fy] = [(frontier[1] + 0.5) * cellSize, (frontier[0] + 0.5) * cellSize];
    context.beginPath();
    context.arc(fx, fy, Math.max(3, cellSize * 0.32), 0, Math.PI * 2);
    context.fillStyle = "#e88d14";
    context.fill();
  }

  // Draw Cheese (goal) and Mouse (player / solver) last so they always pop on top
  drawCheese(game.state.goal);
  drawMouse(mouseCell, currentAngle);
}

async function generate() {
  const width = Number($("width").value);
  const height = Number($("height").value);
  const loop_ratio = Number($("loop-ratio").value) / 100;
  await perform(async () => {
    const next = await api("maze", { width, height, loop_ratio });
    game = next;
    picking = null;
    $("pick-start").classList.remove("selected");
    $("pick-goal").classList.remove("selected");
    $("pick-start").setAttribute("aria-pressed", "false");
    $("pick-goal").setAttribute("aria-pressed", "false");
    $("size-menu").open = false;
    canvas.classList.remove("picking");
    resetProgress();
    cellSize = Math.max(8, Math.floor(1000 / Math.max(width, height)));
    canvas.width = width * cellSize;
    canvas.height = height * cellSize;
    canvas.style.aspectRatio = `${width} / ${height}`;
    buildMazeLayer();
    fitCanvas();
    $("dimensions").textContent = `${width} × ${height}`;
    $("size-menu").querySelector("summary").title = `${width} × ${height} · Phá tường ${Math.round(next.loop_ratio * 100)}%`;
    document.querySelectorAll("[data-size]").forEach((button) => {
      button.classList.toggle("selected", width === height && Number(button.dataset.size) === width);
    });
    updateState(next.state);
    message("");
  });
}

async function reset() {
  await perform(async () => {
    const result = await api("reset");
    picking = null;
    $("pick-start").classList.remove("selected");
    $("pick-goal").classList.remove("selected");
    $("pick-start").setAttribute("aria-pressed", "false");
    $("pick-goal").setAttribute("aria-pressed", "false");
    canvas.classList.remove("picking");
    resetProgress();
    updateState(result.state);
    message("");
  });
}

async function move(direction) {
  if (!game || mode !== "manual" || picking || busy || game.state.won) return;
  if (direction in dirAngles) mouseAngle = dirAngles[direction];
  await perform(async () => {
    const result = await api("move", { direction });
    if (result.moved) {
      if (clockStart === null) clockStart = Date.now();
      trail.push(result.state.position);
      message("");
    } else message("Tường chắn lối");
    updateState(result.state);
  });
}

function setMode(next) {
  mode = next;
  stopClock();
  clearSearch();
  if (picking) setPicking(picking);
  $("manual-mode").classList.toggle("selected", mode === "manual");
  $("computer-mode").classList.toggle("selected", mode === "computer");
  $("manual-mode").setAttribute("aria-pressed", mode === "manual");
  $("computer-mode").setAttribute("aria-pressed", mode === "computer");
  $("computer-controls").hidden = mode !== "computer";
  document.querySelector(".dpad").hidden = mode !== "manual";
  document.querySelector(".key-hint").hidden = mode !== "manual";
  if (game) updateState(game.state);
  message("");
}

const finished = () => search && visitIndex === search.visited_order.length && pathIndex === search.path.length;

function updateSolveButton() {
  const label = running ? "Tạm dừng" : search && !finished() ? "Tiếp tục" : search ? "Chạy lại" : "Chạy";
  $("solve-button").title = label;
  $("solve-button").setAttribute("aria-label", label);
  $("solve-button").querySelector("use").setAttribute("href", running ? "#icon-pause" : search && finished() ? "#icon-reset" : "#icon-play");
}

async function ensureSearch() {
  if (search && !finished()) return;
  clearSearch();
  search = await api("solve", { algorithm });
  updateMetrics();
}

function advance() {
  if (!search || finished()) return;
  if (visitIndex < search.visited_order.length) {
    visited.add(key(search.visited_order[visitIndex++]));
  } else if (pathIndex < search.path.length) {
    path.add(key(search.path[pathIndex++]));
  }
  if (finished()) {
    running = false;
    message(search.found ? "" : "Không có đường đi");
    updateSolveButton();
  }
}

function animate(timestamp) {
  pulseTime = timestamp / 1000;
  let needsDraw = false;

  if (running && search) {
    if (!lastFrame) lastFrame = timestamp;
    credit += Math.min(timestamp - lastFrame, 150) * Number($("speed").value) / 1000;
    lastFrame = timestamp;
    const steps = Math.floor(credit);
    credit -= steps;
    for (let index = 0; index < steps && running; index++) advance();
    if (steps) {
      needsDraw = true;
      updateMetrics();
    }
  } else {
    lastFrame = 0;
  }

  // Smooth pulsing beacon for dense maps (e.g. 41x41 up to 151x151)
  if (!needsDraw && game && isDenseMap() && timestamp - lastPulseDraw >= 33) {
    needsDraw = true;
  }

  if (needsDraw) {
    lastPulseDraw = timestamp;
    draw();
  }

  requestAnimationFrame(animate);
}

$("generate-form").addEventListener("submit", (event) => { event.preventDefault(); generate(); });
$("loop-ratio").addEventListener("input", () => {
  $("loop-output").textContent = `${$("loop-ratio").value}%`;
});
$("new-button").addEventListener("click", generate);
document.addEventListener("click", (event) => {
  if (!event.target.closest("#size-menu")) $("size-menu").open = false;
});
document.querySelectorAll("[data-size]").forEach((button) => button.addEventListener("click", () => {
  $("width").value = $("height").value = button.dataset.size;
  generate();
}));
$("pick-start").addEventListener("click", () => { if (game) setPicking("start"); });
$("pick-goal").addEventListener("click", () => { if (game) setPicking("goal"); });
canvas.addEventListener("click", async (event) => {
  canvas.focus({ preventScroll: true });
  if (!game || !picking || busy) return;
  const rect = canvas.getBoundingClientRect();
  const row = Math.floor((event.clientY - rect.top) / rect.height * game.grid.length);
  const col = Math.floor((event.clientX - rect.left) / rect.width * game.grid[0].length);
  if (game.grid[row]?.[col] !== 0) { message("Không thể chọn tường", true); return; }
  await perform(async () => {
    const result = await api("endpoints", { start: picking === "start" ? [row, col] : game.state.start, goal: picking === "goal" ? [row, col] : game.state.goal });
    setPicking(picking);
    resetProgress();
    updateState(result.state);
    message("");
  });
});
$("manual-mode").addEventListener("click", () => setMode("manual"));
$("computer-mode").addEventListener("click", () => setMode("computer"));
$("reset-button").addEventListener("click", reset);
$("win-reset").addEventListener("click", reset);
document.querySelectorAll("[data-direction]").forEach((button) => button.addEventListener("click", () => move(button.dataset.direction)));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    $("size-menu").open = false;
    if (picking) setPicking(picking);
    return;
  }
  if ($("help-dialog").open || $("size-menu").open || ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName) || mode !== "manual") return;
  const direction = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", w: "up", s: "down", a: "left", d: "right" }[event.key] || { W: "up", S: "down", A: "left", D: "right" }[event.key];
  if (direction) { event.preventDefault(); move(direction); }
});
document.querySelectorAll("[data-algorithm]").forEach((button) => button.addEventListener("click", () => {
  algorithm = button.dataset.algorithm;
  clearSearch();
  document.querySelectorAll("[data-algorithm]").forEach((item) => {
    item.classList.toggle("selected", item === button);
    item.setAttribute("aria-pressed", item === button);
  });
  updateMetrics(); draw();
  message("");
}));
$("speed").addEventListener("input", () => { $("speed-output").textContent = `${$("speed").value}/s`; });
$("solve-button").addEventListener("click", async () => {
  if (running) { running = false; updateSolveButton(); message(""); return; }
  await perform(async () => {
    if (picking) setPicking(picking);
    await ensureSearch();
    running = true;
    lastFrame = 0;
    updateSolveButton();
    message("");
  });
});
$("step-button").addEventListener("click", async () => {
  await perform(async () => {
    if (picking) setPicking(picking);
    running = false;
    await ensureSearch();
    advance();
    updateSolveButton(); updateMetrics(); draw();
    if (!finished()) message("");
  });
});
$("help-button").addEventListener("click", () => { running = false; updateSolveButton(); $("help-dialog").showModal(); });
$("close-help").addEventListener("click", () => $("help-dialog").close());
document.querySelectorAll("[data-algorithm]").forEach((button) => {
  button.title = descriptions[button.dataset.algorithm];
});
new ResizeObserver(fitCanvas).observe(canvas.parentElement);
setInterval(() => { if (mode === "manual" && clockStart !== null) updateMetrics(); }, 250);
requestAnimationFrame(animate);
generate();
