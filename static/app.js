"use strict";

const $ = (id) => document.getElementById(id);
const canvas = $("maze");
const context = canvas.getContext("2d");
const descriptions = {
  bfs: "Duyệt theo từng lớp. Đảm bảo đường ngắn nhất khi mỗi bước có cùng chi phí.",
  dfs: "Đi sâu theo một nhánh rồi quay lui. Không đảm bảo đường ngắn nhất trên bản đồ có vòng lặp.",
  astar: "Kết hợp số bước đã đi và khoảng cách Manhattan. Tìm đường ngắn nhất trên lưới này.",
  greedy: "Ưu tiên ô có khoảng cách Manhattan đến đích nhỏ nhất. Không đảm bảo đường ngắn nhất.",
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
    message(picking === "start" ? "Chọn ô xuất phát" : "Chọn ô đích");
  } else {
    if (game) updateState(game.state);
    message("");
  }
}

function updateState(state) {
  game.state = state;
  for (const [id, label, position] of [
    ["pick-start", "Xuất phát", state.start],
    ["pick-goal", "Đích đến", state.goal],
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

function draw() {
  if (!game) return;
  const grid = game.grid;
  context.fillStyle = "#193f32";
  context.fillRect(0, 0, canvas.width, canvas.height);
  const trailSet = mode === "manual" ? new Set(trail.map(key)) : new Set();
  for (let row = 0; row < grid.length; row++) {
    for (let col = 0; col < grid[0].length; col++) {
      if (grid[row][col] !== 0) continue;
      const cellKey = `${row},${col}`;
      context.fillStyle = path.has(cellKey) ? "#d8ee91" : visited.has(cellKey) ? "#729b85" : trailSet.has(cellKey) ? "#e5e9bb" : "#f1f3e6";
      context.fillRect(col * cellSize, row * cellSize, cellSize, cellSize);
    }
  }
  const center = ([row, col]) => [(col + .5) * cellSize, (row + .5) * cellSize];
  const circle = (cell, radius, color) => {
    const [x, y] = center(cell);
    context.beginPath();
    context.arc(x, y, cellSize * radius, 0, Math.PI * 2);
    context.fillStyle = color;
    context.fill();
  };
  circle(game.state.start, .35, "#ba922e");
  circle(game.state.start, .21, "#f7d772");
  const [gx, gy] = center(game.state.goal);
  context.strokeStyle = "#a15838";
  context.lineWidth = Math.max(1, cellSize * .09);
  context.beginPath();
  context.moveTo(gx - cellSize * .16, gy + cellSize * .29);
  context.lineTo(gx - cellSize * .16, gy - cellSize * .29);
  context.stroke();
  context.beginPath();
  context.moveTo(gx - cellSize * .11, gy - cellSize * .29);
  context.lineTo(gx + cellSize * .3, gy - cellSize * .12);
  context.lineTo(gx - cellSize * .11, gy + cellSize * .03);
  context.fillStyle = "#cf744e";
  context.fill();
  if (mode === "manual") {
    circle(game.state.position, .39, "#193f32");
    circle(game.state.position, .29, "#f7d772");
    circle(game.state.position, .10, "#fff6cb");
  } else if (search && visitIndex > 0 && pathIndex === 0) {
    circle(search.visited_order[visitIndex - 1], .22, "#d8ee91");
  }
}

async function generate() {
  const width = Number($("width").value);
  const height = Number($("height").value);
  await perform(async () => {
    const next = await api("maze", { width, height });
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
    fitCanvas();
    $("dimensions").textContent = `${width} × ${height}`;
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
  if (running && search) {
    if (!lastFrame) lastFrame = timestamp;
    credit += Math.min(timestamp - lastFrame, 150) * Number($("speed").value) / 1000;
    lastFrame = timestamp;
    const steps = Math.floor(credit);
    credit -= steps;
    for (let index = 0; index < steps && running; index++) advance();
    if (steps) { draw(); updateMetrics(); }
  } else lastFrame = 0;
  requestAnimationFrame(animate);
}

$("generate-form").addEventListener("submit", (event) => { event.preventDefault(); generate(); });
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
