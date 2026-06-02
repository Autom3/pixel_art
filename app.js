const WIDTH = 12;
const HEIGHT = 14;

const STORAGE_KEY = "book_pixel_art";

const COLORS = [
  ["0", "#000000"],
  ["1", "#0000AA"],
  ["2", "#00AA00"],
  ["3", "#00AAAA"],
  ["4", "#AA0000"],
  ["5", "#AA00AA"],
  ["6", "#FFAA00"],
  ["7", "#AAAAAA"],
  ["8", "#555555"],
  ["9", "#5555FF"],
  ["a", "#55FF55"],
  ["b", "#55FFFF"],
  ["c", "#FF5555"],
  ["d", "#FF55FF"],
  ["e", "#FFFF55"],
  ["f", "#FFFFFF"],
];

let zoom = 24;
let currentColor = "0";
let currentTool = "pencil";
let activeLayer = 0;

const undoStack = [];
const redoStack = [];

const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

let state = loadState();

function createLayer(name, transparent = true) {
  return {
    name,
    visible: true,
    pixels: Array(WIDTH * HEIGHT).fill(transparent ? null : "f"),
  };
}

function defaultState() {
  return {
    layers: [createLayer("Background", false)],
  };
}

function loadState() {
  const saved = localStorage.getItem(STORAGE_KEY);

  if (saved) {
    return JSON.parse(saved);
  }

  return defaultState();
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function cloneState() {
  return JSON.parse(JSON.stringify(state));
}

function pushUndo() {
  undoStack.push(cloneState());

  if (undoStack.length > 100) {
    undoStack.shift();
  }

  redoStack.length = 0;
}

function getIndex(x, y) {
  return y * WIDTH + x;
}

function flattenPixel(x, y) {
  const idx = getIndex(x, y);

  for (let i = state.layers.length - 1; i >= 0; i--) {
    const layer = state.layers[i];

    if (!layer.visible) continue;

    const p = layer.pixels[idx];

    if (p !== null) {
      return p;
    }
  }

  return "f";
}

function resizeCanvas() {
  const gap = Math.ceil(zoom / 8);

  canvas.width = WIDTH * zoom + (WIDTH + 1) * gap;

  canvas.height = HEIGHT * zoom + (HEIGHT + 1) * gap;

  draw();
}

function draw() {
  const gap = Math.ceil(zoom / 8);

  ctx.fillStyle = "#FFFAEE";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const code = flattenPixel(x, y);

      const color = COLORS.find((c) => c[0] === code)[1];

      const px = gap + x * (zoom + gap);

      const py = gap + y * (zoom + gap);

      ctx.fillStyle = color;

      ctx.fillRect(px, py, zoom, zoom);
    }
  }
}

function renderPalette() {
  const palette = document.getElementById("palette");

  palette.innerHTML = "";

  for (const [code, color] of COLORS) {
    const div = document.createElement("div");

    div.className = "color" + (currentColor === code ? " selected" : "");

    div.style.background = color;

    div.onclick = () => {
      currentColor = code;
      renderPalette();
    };

    palette.appendChild(div);
  }
}

function renderLayers() {
  const container = document.getElementById("layers");

  container.innerHTML = "";

  [...state.layers].reverse().forEach((layer) => {
    const index = state.layers.indexOf(layer);

    const div = document.createElement("div");

    div.className = "layer" + (index === activeLayer ? " active" : "");

    const vis = document.createElement("input");

    vis.type = "checkbox";

    vis.checked = layer.visible;

    vis.onchange = (e) => {
      e.stopPropagation();

      layer.visible = vis.checked;

      saveState();
      draw();
    };

    vis.onclick = (e) => {
      e.stopPropagation();
    };

    const label = document.createElement("span");

    label.textContent = layer.name;

    const deleteBtn = document.createElement("button");

    deleteBtn.textContent = "🗑";

    deleteBtn.onclick = (e) => {
      e.stopPropagation();

      if (index === 0) {
        return;
      }

      pushUndo();

      state.layers.splice(index, 1);

      activeLayer = Math.min(activeLayer, state.layers.length - 1);

      saveState();

      renderLayers();
      draw();
    };

    const mergeBtn = document.createElement("button");

    mergeBtn.textContent = "⬇";

    mergeBtn.onclick = (e) => {
      e.stopPropagation();

      if (index === 0) {
        return;
      }

      pushUndo();

      const current = state.layers[index];

      const below = state.layers[index - 1];

      for (let i = 0; i < current.pixels.length; i++) {
        const pixel = current.pixels[i];

        if (pixel !== null) {
          below.pixels[i] = pixel;
        }
      }

      state.layers.splice(index, 1);

      activeLayer = Math.max(0, index - 1);

      saveState();

      renderLayers();
      draw();
    };

    div.append(vis, label);

    if (index !== 0) {
      div.append(mergeBtn, deleteBtn);
    }

    div.onclick = () => {
      activeLayer = index;
      renderLayers();
    };

    container.appendChild(div);
  });
}

function canvasToGrid(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();

  const gap = Math.ceil(zoom / 8);

  const x = clientX - rect.left;

  const y = clientY - rect.top;

  const gx = Math.floor((x - gap) / (zoom + gap));

  const gy = Math.floor((y - gap) / (zoom + gap));

  if (gx < 0 || gy < 0 || gx >= WIDTH || gy >= HEIGHT) {
    return null;
  }

  return { gx, gy };
}

function setPixel(x, y, value) {
  state.layers[activeLayer].pixels[getIndex(x, y)] = value;
}

let drawing = false;

function applyTool(x, y) {
  const idx = getIndex(x, y);

  const layer = state.layers[activeLayer];

  switch (currentTool) {
    case "pencil":
      layer.pixels[idx] = currentColor;
      break;

    case "eraser":
      if (activeLayer === 0) {
        layer.pixels[idx] = "f";
      } else {
        layer.pixels[idx] = null;
      }
      break;

    case "picker":
      const picked = flattenPixel(x, y);

      currentColor = picked;

      renderPalette();
      break;

    case "fill":
      floodFill(x, y);
      break;
  }

  saveState();
  draw();
}

function floodFill(x, y) {
  const layer = state.layers[activeLayer];

  const target = layer.pixels[getIndex(x, y)];

  if (target === currentColor) return;

  const stack = [[x, y]];

  while (stack.length) {
    const [cx, cy] = stack.pop();

    if (cx < 0 || cy < 0 || cx >= WIDTH || cy >= HEIGHT) continue;

    const idx = getIndex(cx, cy);

    if (layer.pixels[idx] !== target) continue;

    layer.pixels[idx] = currentColor;

    stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
  }
}

canvas.addEventListener("pointerdown", (e) => {
  pushUndo();

  drawing = true;

  const p = canvasToGrid(e.clientX, e.clientY);

  if (p) {
    applyTool(p.gx, p.gy);
  }
});

canvas.addEventListener("pointermove", (e) => {
  if (!drawing || currentTool === "fill" || currentTool === "picker") {
    return;
  }

  const p = canvasToGrid(e.clientX, e.clientY);

  if (p) {
    applyTool(p.gx, p.gy);
  }
});

window.addEventListener("pointerup", () => (drawing = false));

document.querySelectorAll("[data-tool]").forEach((btn) => {
  btn.onclick = () => {
    currentTool = btn.dataset.tool;
  };
});

document.getElementById("addLayer").onclick = () => {
  state.layers.push(createLayer(`Layer ${state.layers.length}`));

  activeLayer = state.layers.length - 1;

  saveState();

  renderLayers();
};

document.getElementById("undoBtn").onclick = () => {
  if (!undoStack.length) return;

  redoStack.push(cloneState());

  state = undoStack.pop();

  saveState();

  renderLayers();
  draw();
};

document.getElementById("redoBtn").onclick = () => {
  if (!redoStack.length) return;

  undoStack.push(cloneState());

  state = redoStack.pop();

  saveState();

  renderLayers();
  draw();
};

document.getElementById("zoomIn").onclick = () => {
  zoom += 4;

  document.getElementById("zoomValue").textContent = zoom;

  resizeCanvas();
};

document.getElementById("zoomOut").onclick = () => {
  zoom = Math.max(8, zoom - 4);

  document.getElementById("zoomValue").textContent = zoom;

  resizeCanvas();
};

document.getElementById("exportBtn").onclick = () => {
  let page = "";

  for (let y = 0; y < HEIGHT; y++) {
    page += " ";

    let last = null;

    for (let x = 0; x < WIDTH; x++) {
      const c = flattenPixel(x, y);

      if (c !== last) {
        page += "§" + c;
        last = c;
      }

      page += "█";
    }

    if (y !== HEIGHT - 1) {
      page += "\n";
    }
  }

  const json = {
    pages: [page],
  };

  const blob = new Blob([JSON.stringify(json, null, 2)], {
    type: "application/json",
  });

  const a = document.createElement("a");

  a.href = URL.createObjectURL(blob);

  a.download = "book-art.json";

  a.click();
};

document.getElementById("shareBtn").onclick = async () => {
  let data = "";

  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      data += flattenPixel(x, y);
    }
  }

  const url = location.origin + location.pathname + "#" + data;

  await navigator.clipboard.writeText(url);

  alert("Share link copied!");
};

(function loadShare() {
  const hash = location.hash.slice(1);

  if (hash.length !== WIDTH * HEIGHT) {
    return;
  }

  const layer = state.layers[0];

  for (let i = 0; i < hash.length; i++) {
    layer.pixels[i] = hash[i];
  }

  saveState();

  history.replaceState({}, "", location.pathname);
})();

renderPalette();
renderLayers();
resizeCanvas();
