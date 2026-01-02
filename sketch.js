/*
  ASCII Face Text Animation - p5.js implementation
  - Loads a user-provided face image
  - Renders animated characters arranged similarly to the reference
  - Character content randomly varies within a user-defined set
  - Color: sample original or duotone
*/

let img = null;
let posterImg = null; // Second image for overlay squares
let canvas;

// UI state
let ui = {
  charsetEl: null,
  fontSelect: null,
  fontSizeEl: null,
  fontSizeVal: null,
  gridSizeEl: null,
  gridSizeVal: null,
  speedEl: null,
  speedVal: null,
  jitterEl: null,
  jitterVal: null,
  contrastEl: null,
  contrastVal: null,
  colorModeEls: null,
  color1El: null,
  color2El: null,
  invertEl: null,
  snapEl: null,
};

// Params
let params = {
  fontFamily: "Noto Sans SC, sans-serif",
  fontSize: 12,
  gridSize: 20,
  speed: 0.3,
  jitter: 1.5,
  contrast: 1.4,
  colorMode: "sample", // force sampling original image
  color1: "#6E40AA",
  color2: "#8F3DB2",
  invert: false,
  snapToPixel: true,
  charset: "", // Start empty, words added from question answers
};

// Derived
let gridCols = 0;
let gridRows = 0;
let gridCache = [];
let wordsArray = []; // Array of words parsed from charset

// Overlay squares (cropped tiles from the image)
let overlaySquares = [];
let overlayNextTime = 0; // ms timestamp when to regenerate
let overlayIntervalMs = 3000; // regenerate cadence (3s)

// Fitted image rect and foreground mask
let fittedRect = { x: 0, y: 0, w: 0, h: 0 };
let maskArray = null; // Uint8 array 0/1 foreground per pixel of maskW x maskH
let maskW = 0, maskH = 0;

function setup() {
  canvas = createCanvas(windowWidth, windowHeight);
  canvas.parent("p5-root");
  pixelDensity(1);
  textAlign(CENTER, CENTER);
  noStroke();
  updateFont();
  parseWords(); // Initialize words array

  // No default images - wait for user upload

  hookUI();

  // Init QA cards logic
  initQuestionModal();

  // File input
  const fileInput = document.getElementById("fileInput");
  fileInput.addEventListener("change", handleFile);

  const saveBtn = document.getElementById("saveBtn");
  if (saveBtn) saveBtn.addEventListener("click", () => {
    if (!img) return;
    saveCanvas(canvas, "ascii-face", "png");
  });

  const toggle = document.getElementById("charsetToggle");
  const modal = document.getElementById("charsetModal");
  if (toggle && modal) {
    toggle.addEventListener("click", () => {
      modal.classList.toggle("collapsed");
    });
  }
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  rebuildGrid();
}

function handleFile(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  loadImage(url, (loaded) => {
    img = loaded;
    rebuildGrid();
  // fade out upload button when image is loaded
  const uploadSection = document.querySelector('.center-upload');
  if (uploadSection) uploadSection.classList.add('fade-out');
    // enable QA cards spawning
    if (window.__qa_enable) { window.__qa_enable(); }
  });
}

function hookUI() {
  ui.charsetEl = document.getElementById("charset");
  // hidden controls removed

  // Bindings
  if (ui.charsetEl) {
  ui.charsetEl.addEventListener("input", () => {
    params.charset = ui.charsetEl.value || " ";
      parseWords();
    refreshChars();
  });
  }
}

// Random QA cards (1-3s interval, 2-3 concurrent, side-biased)
const QUESTIONS = [
  "Are you meek or strong?",
  "Are you lazy or motivated?",
  "Are you nervous or confident?",
  "Are you careless or careful?",
  "Are you creative or conventional?",
  "Are you humble or prideful?",
  "Are you introverted or extroverted?",
  "Are you shy or outgoing?",
  "Are you reserved or expressive?",
  "Are you tall or short?",
  "Are you funny or serious?",
  "Are you kind or mean?",
  "Are you honest or dishonest?",
  "Are you loyal or disloyal?",
  "Are you patient or impatient?",
  "Are you gentle or aggressive?",
  "Are you quiet or loud?",
  "Are you tidy or messy?",
];

let qaSpawnTimer = null;
let hasImageLoaded = false;
let concurrentLimitMin = 2;
let concurrentLimitMax = 3;

function initQuestionModal() {
  const root = document.getElementById('qa-root');
  if (!root) return;

  function currentLimit() {
    return Math.floor(random(concurrentLimitMin, concurrentLimitMax + 1));
  }

  function spawnCard() {
    if (!hasImageLoaded) return;
    const existing = root.querySelectorAll('.qa-card').length;
    const limit = currentLimit();
    if (existing >= limit) return;

    const side = random() < 0.5 ? 'left' : 'right';
    const card = document.createElement('div');
    card.className = `qa-card qa-${side} qa-enter`;

    const vh = window.innerHeight;
    const topPad = 24;
    const bottomPad = 24;
    const top = Math.floor(random(topPad, Math.max(topPad + 1, vh - 240 - bottomPad)));
    card.style.top = `${top}px`;

    const title = document.createElement('h3');
    title.className = 'qa-title';
    title.textContent = 'Question';
    
    const closeBtn = document.createElement('button');
    closeBtn.className = 'qa-close';
    closeBtn.textContent = '×';
    
    // Content wrapper for proper Windows NT padding
    const content = document.createElement('div');
    content.className = 'qa-card-content';
    
    const questionText = QUESTIONS[Math.floor(Math.random() * QUESTIONS.length)];
    const question = document.createElement('p');
    question.className = 'qa-question';
    question.textContent = questionText;
    
    // Parse the question to extract the two options
    // Format: "Are you [option1] or [option2]?"
    const match = questionText.match(/Are you (\w+) or (\w+)\??/i);
    let option1Text = 'Option 1';
    let option2Text = 'Option 2';
    if (match) {
      option1Text = match[1].charAt(0).toUpperCase() + match[1].slice(1);
      option2Text = match[2].charAt(0).toUpperCase() + match[2].slice(1);
    }

    const actions = document.createElement('div');
    actions.className = 'qa-actions';
    
    const option1Btn = document.createElement('button');
    option1Btn.className = 'qa-btn';
    option1Btn.textContent = option1Text;
    
    const option2Btn = document.createElement('button');
    option2Btn.className = 'qa-btn';
    option2Btn.textContent = option2Text;
    
    actions.appendChild(option1Btn);
    actions.appendChild(option2Btn);

    content.appendChild(question);
    content.appendChild(actions);

    card.appendChild(title);
    card.appendChild(closeBtn);
    card.appendChild(content);
    root.appendChild(card);

    function destroy() { if (card.parentNode) card.parentNode.removeChild(card); }
    
    function handleAnswer(answer) {
      const payload = { question: questionText, answer: answer, ts: Date.now() };
      console.log('[QA_CARD_SUBMIT]', payload);
      
      // Add the selected word to the charset
      if (params.charset === "") {
        params.charset = answer;
      } else {
        params.charset += " " + answer;
      }
      
      // Update the words array and refresh the grid
      parseWords();
      refreshChars();
      
      // Regenerate overlay squares immediately to reflect new word count
      if (img && fittedRect.w > 0) {
        generateOverlaySquares(fittedRect.w, fittedRect.h, fittedRect.x, fittedRect.y);
        overlayNextTime = millis() + overlayIntervalMs; // Reset timer
      }
      
      // Update UI if charset element exists
      if (ui.charsetEl) {
        ui.charsetEl.value = params.charset;
      }
      
      destroy();
    }
    
    option1Btn.addEventListener('click', () => handleAnswer(option1Text));
    option2Btn.addEventListener('click', () => handleAnswer(option2Text));
    closeBtn.addEventListener('click', destroy);
  }

  function scheduleNext() {
    if (qaSpawnTimer) { clearTimeout(qaSpawnTimer); qaSpawnTimer = null; }
    if (!hasImageLoaded) return;
    const wait = Math.floor(random(1000, 3001));
    qaSpawnTimer = setTimeout(() => { spawnCard(); scheduleNext(); }, wait);
  }

  window.__qa_enable = () => { hasImageLoaded = true; scheduleNext(); };
}

function updateFont() {
  textFont(params.fontFamily);
  textSize(params.fontSize);
  textLeading(params.fontSize * 1.0);
}

function rebuildGrid() {
  if (!img) return;
  // Fit image to canvas, maintain aspect
  const scale = Math.min(width / img.width, height / img.height);
  const drawW = Math.max(1, Math.floor(img.width * scale));
  const drawH = Math.max(1, Math.floor(img.height * scale));
  const offsetX = Math.floor((width - drawW) / 2);
  const offsetY = Math.floor((height - drawH) / 2);

  // Cache fitted rect and rebuild mask
  fittedRect = { x: offsetX, y: offsetY, w: drawW, h: drawH };
  buildForegroundMask(drawW, drawH);

  // Randomize grid size within 12-20 each rebuild
  params.gridSize = Math.floor(random(12, 21));
  gridCols = Math.max(1, Math.floor(drawW / params.gridSize));
  gridRows = Math.max(1, Math.floor(drawH / params.gridSize));

  gridCache = [];
  for (let gy = 0; gy < gridRows; gy++) {
    for (let gx = 0; gx < gridCols; gx++) {
      const cx = offsetX + gx * params.gridSize + params.gridSize / 2;
      const cy = offsetY + gy * params.gridSize + params.gridSize / 2;
        // Randomize per-cell jitter 0-3, contrast 1-2
        const cellJitter = random(0, 3);
        const cellContrast = random(1, 2);
        gridCache.push({ cx, cy, ch: ' ', wordId: -1, charIndex: -1, j: cellJitter, k: cellContrast });
    }
  }

  placeWords();

  // Also rebuild the overlay set upon layout changes
  generateOverlaySquares(drawW, drawH, offsetX, offsetY);
}

function refreshChars() {
  placeWords();
}

function parseWords() {
  // Split charset by spaces to get individual words
  const s = params.charset.trim();
  if (!s || s.length === 0) {
    wordsArray = [" "];
    return;
  }
  wordsArray = s.split(/\s+/).filter(w => w.length > 0);
  if (wordsArray.length === 0) {
    wordsArray = [" "];
  }
}

function randomWord() {
  // Returns a random word from the words array, with blank space probability
  // decreasing as more words are added (0 blanks at 6+ words)
  
  // Always return space if no words yet
  if (!wordsArray || wordsArray.length === 0) return " ";
  
  // Filter out spaces to count actual words
  const actualWords = wordsArray.filter(w => w !== " " && w.trim().length > 0);
  const wordCount = actualWords.length;
  
  // Calculate blank space probability based on word count
  // 0-1 words: 90% blank
  // 2 words: 70% blank
  // 3 words: 50% blank
  // 4 words: 30% blank
  // 5 words: 15% blank
  // 6+ words: 0% blank
  let blankProbability = 0;
  if (wordCount === 0) {
    blankProbability = 0.95;
  } else if (wordCount === 1) {
    blankProbability = 0.85;
  } else if (wordCount === 2) {
    blankProbability = 0.70;
  } else if (wordCount === 3) {
    blankProbability = 0.50;
  } else if (wordCount === 4) {
    blankProbability = 0.30;
  } else if (wordCount === 5) {
    blankProbability = 0.15;
  } else {
    blankProbability = 0;
  }
  
  // Return blank space based on probability
  if (Math.random() < blankProbability) {
    return " ";
  }
  
  // Otherwise return a random word
  const idx = Math.floor(Math.random() * wordsArray.length);
  return wordsArray[idx];
}

function placeWords() {
  // Clear all cells first
  for (let i = 0; i < gridCache.length; i++) {
    gridCache[i].ch = ' ';
    gridCache[i].wordId = -1;
    gridCache[i].charIndex = -1;
  }
  
  // Place words across the grid
  let wordId = 0;
  for (let gy = 0; gy < gridRows; gy++) {
    let gx = 0;
    while (gx < gridCols) {
      const word = randomWord();
      const wordLen = word.length;
      
      // Check if word fits in current row
      if (gx + wordLen <= gridCols) {
        // Place the entire word
        for (let ci = 0; ci < wordLen; ci++) {
          const idx = gy * gridCols + gx + ci;
          gridCache[idx].ch = word[ci];
          gridCache[idx].wordId = wordId;
          gridCache[idx].charIndex = ci;
        }
        gx += wordLen;
        wordId++;
      } else {
        // Not enough space for word, move to next row
        gx++;
      }
    }
  }
}

function draw() {
  background(0, 0, 0);
  if (!img) {
    push();
    fill(180);
    textSize(18);
    textAlign(CENTER, CENTER);
    text("Please upload a face photo to begin", width / 2, height / 2);
    pop();
    return;
  }

  // Fit image the same as in rebuildGrid
  const scale = Math.min(width / img.width, height / img.height);
  const drawW = Math.max(1, Math.floor(img.width * scale));
  const drawH = Math.max(1, Math.floor(img.height * scale));
  const offsetX = Math.floor((width - drawW) / 2);
  const offsetY = Math.floor((height - drawH) / 2);

  // Prepare sampling image
  push();
  imageMode(CORNER);
  // Draw to an offscreen graphics for accurate sampling
  // Here we sample directly via get() with mapped coords to original
  pop();

  const t = millis() * 0.001 * params.speed;

  // Render characters in grid (per-cell randomized)
  textFont(params.fontFamily);
  // textSize set per-cell
  textAlign(CENTER, CENTER);

  for (let gy = 0, i = 0; gy < gridRows; gy++) {
    for (let gx = 0; gx < gridCols; gx++, i++) {
      const cell = gridCache[i];
      if (!cell) continue;

      // Mask test: skip if outside fitted
      if (!pointInFitted(cell.cx, cell.cy)) continue;

      // Sample source brightness at corresponding image coordinate
      const u = (gx + 0.5) / gridCols; // 0..1 across fitted image
      const v = (gy + 0.5) / gridRows;
      const sx = Math.min(img.width - 1, Math.max(0, Math.floor(u * img.width)));
      const sy = Math.min(img.height - 1, Math.max(0, Math.floor(v * img.height)));
      const c = img.get(sx, sy);
      const r = c[0] / 255, g = c[1] / 255, b = c[2] / 255;
      let luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;

      // Contrast + invert mapping
      // per-cell contrast
      luma = pow(luma, 1.0 / max(0.0001, cell.k));
      if (params.invert) luma = 1.0 - luma;

      // Character flicker/variation over time - change entire word
      if (cell.wordId >= 0 && cell.charIndex === 0) {
        // This is the first character of a word
        if ((frameCount + cell.wordId) % max(1, Math.floor(6 - params.speed * 3)) === 0) {
          if (random() < 0.1 + 0.3 * params.speed) {
            const newWord = randomWord();
            // Update all characters in this word
            let ci = 0;
            for (let j = i; j < gridCache.length && gridCache[j].wordId === cell.wordId; j++) {
              if (ci < newWord.length) {
                gridCache[j].ch = newWord[ci];
                ci++;
              }
            }
          }
        }
      }

      // Position jitter to create the living texture effect
      const jx = (noise(gx * 0.17, gy * 0.19, t * 0.7) - 0.5) * cell.j * params.gridSize * 0.35;
      const jy = (noise(gx * 0.14, gy * 0.22, t * 0.9 + 4.2) - 0.5) * cell.j * params.gridSize * 0.35;

      let x = cell.cx + jx;
      let y = cell.cy + jy;
      if (params.snapToPixel) {
        x = Math.round(x) + 0.5; // center to pixel to avoid blurring
        y = Math.round(y) + 0.5;
      }

      // Color selection
      if (params.colorMode === "sample") {
        fill(c[0], c[1], c[2]);
      } else {
        // duotone blend based on brightness
        const col1 = color(params.color1);
        const col2 = color(params.color2);
        const rr = lerp(red(col1), red(col2), luma);
        const gg = lerp(green(col1), green(col2), luma);
        const bb = lerp(blue(col1), blue(col2), luma);
        fill(rr, gg, bb);
      }

      // Use consistent text size
      push();
      textSize(15); // Fixed size for all characters
      text(cell.ch, x, y);
      pop();
    }
  }

   // Regenerate overlay periodically
  if (millis() >= overlayNextTime) {
    generateOverlaySquares(drawW, drawH, offsetX, offsetY);
    overlayNextTime = millis() + overlayIntervalMs;
  }

  // Draw overlay squares on top
  if (overlaySquares.length) {
    push();
    imageMode(CORNER);
    noStroke();
    
    for (const sq of overlaySquares) {
      // Overlay square params (each has its own size)
      const size = sq.size || 100; // px on canvas

      // Gentle drift using sinus motion, horizontal or vertical
      const tt = millis() * 0.001;
      let dx = 0, dy = 0;
      if (sq.dir === 'h') {
        dx = Math.sin(tt * sq.speed + sq.phase) * sq.amp;
      } else {
        dy = Math.sin(tt * sq.speed + sq.phase) * sq.amp;
      }

      const drawX = sq.x + dx;
      const drawY = sq.y + dy;

      // Skip square if its center is outside fitted area
      const scx = drawX + size * 0.5;
      const scy = drawY + size * 0.5;
      if (!pointInFitted(scx, scy)) {
        continue;
      }

      // Check if this square is currently glitching (entrance or exit)
      const currentTime = millis();
      const age = currentTime - sq.birthTime;
      const timeUntilDeath = sq.deathTime - currentTime;
      
      const glitchDuration = 150; // 0.15 seconds for glitch
      const isEntranceGlitch = age < glitchDuration;
      const isExitGlitch = timeUntilDeath < glitchDuration && timeUntilDeath > 0;
      
      let glitchProgress = 0;
      if (isEntranceGlitch) {
        glitchProgress = age / glitchDuration;
      } else if (isExitGlitch) {
        glitchProgress = 1.0 - (timeUntilDeath / glitchDuration);
      }
      
      const isGlitching = isEntranceGlitch || isExitGlitch;
      
      if (sq.buf) {
        if (isGlitching) {
          drawGlitchedSquareHorizontal(sq.buf, drawX, drawY, size, glitchProgress, sq.glitchSlices);
        } else {
          image(sq.buf, drawX, drawY, size, size);
        }
      } else {
        // Fallback direct draw if buffer missing
        const sw = max(1, Math.floor((size / drawW) * img.width));
        const sh = max(1, Math.floor((size / drawH) * img.height));
        const ssx = constrain(sq.sx, 0, max(0, img.width - sw));
        const ssy = constrain(sq.sy, 0, max(0, img.height - sh));
        if (isGlitching) {
          // Create temp buffer for glitch effect
          const tempBuf = createGraphics(size, size);
          tempBuf.image(img, 0, 0, size, size, ssx, ssy, sw, sh);
          drawGlitchedSquareHorizontal(tempBuf, drawX, drawY, size, glitchProgress, sq.glitchSlices);
        } else {
          image(img, drawX, drawY, size, size, ssx, ssy, sw, sh);
        }
      }
    }
    pop();
  }
}

function pointInFitted(x, y) {
  return (
    x >= fittedRect.x && x < fittedRect.x + fittedRect.w &&
    y >= fittedRect.y && y < fittedRect.y + fittedRect.h
  );
}

function maskIsForeground(x, y) {
  if (!maskArray || maskW === 0 || maskH === 0) return true;
  const u = (x - fittedRect.x) / Math.max(1, fittedRect.w);
  const v = (y - fittedRect.y) / Math.max(1, fittedRect.h);
  const mx = Math.min(maskW - 1, Math.max(0, Math.floor(u * maskW)));
  const my = Math.min(maskH - 1, Math.max(0, Math.floor(v * maskH)));
  return maskArray[my * maskW + mx] === 1;
}

function buildForegroundMask(drawW, drawH) {
  // Build a binary mask by comparing pixels to background color estimated from corners
  maskW = Math.max(1, Math.floor(drawW / 2));
  maskH = Math.max(1, Math.floor(drawH / 2));
  const g = createGraphics(maskW, maskH);
  g.pixelDensity(1);
  // Draw scaled image into mask buffer aligned to fitted area
  g.image(img, 0, 0, maskW, maskH, 0, 0, img.width, img.height);
  g.loadPixels();

  // Estimate background as average of 4 corners in this scaled buffer
  function sample(px, py) {
    const idx = 4 * (py * maskW + px);
    return [g.pixels[idx], g.pixels[idx + 1], g.pixels[idx + 2]];
  }
  const cornerCoords = [
    [0, 0],
    [maskW - 1, 0],
    [0, maskH - 1],
    [maskW - 1, maskH - 1]
  ];
  let br = 0, bgc = 0, bb = 0;
  for (const [cx, cy] of cornerCoords) {
    const [r, g1, b] = sample(cx, cy);
    br += r; bgc += g1; bb += b;
  }
  br /= 4; bgc /= 4; bb /= 4;

  // Threshold based on color distance to background; tweakable factor
  const thresh = 40; // 0..255 distance threshold
  maskArray = new Uint8Array(maskW * maskH);
  for (let y = 0; y < maskH; y++) {
    for (let x = 0; x < maskW; x++) {
      const idx = 4 * (y * maskW + x);
      const dr = g.pixels[idx] - br;
      const dg = g.pixels[idx + 1] - bgc;
      const db = g.pixels[idx + 2] - bb;
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);
      maskArray[y * maskW + x] = dist > thresh ? 1 : 0;
    }
  }

  // Simple dilation to fill tiny gaps and smooth
  maskArray = dilateMask(maskArray, maskW, maskH, 1);
}

function dilateMask(src, w, h, iterations) {
  let out = src;
  for (let it = 0; it < iterations; it++) {
    const dst = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let val = 0;
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const nx = Math.min(w - 1, Math.max(0, x + ox));
            const ny = Math.min(h - 1, Math.max(0, y + oy));
            if (out[ny * w + nx] === 1) { val = 1; }
          }
        }
        dst[y * w + x] = val;
      }
    }
    out = dst;
  }
  return out;
}

function generateOverlaySquares(drawW, drawH, offsetX, offsetY) {
  overlaySquares = [];
  if (!img) return;

  // Count actual words (excluding spaces)
  const actualWords = wordsArray.filter(w => w !== " " && w.trim().length > 0);
  const wordCount = actualWords.length;
  
  // Scale number of squares based on word count
  // 0 words: 0 squares
  // 1 word: 0-2 squares
  // 2 words: 1-4 squares
  // 3 words: 2-7 squares
  // 4 words: 4-10 squares
  // 5 words: 6-13 squares
  // 6+ words: 3-15 squares (full range)
  let minSquares = 0;
  let maxSquares = 0;
  
  if (wordCount === 0) {
    minSquares = 0;
    maxSquares = 0;
  } else if (wordCount === 1) {
    minSquares = 0;
    maxSquares = 2;
  } else if (wordCount === 2) {
    minSquares = 1;
    maxSquares = 4;
  } else if (wordCount === 3) {
    minSquares = 2;
    maxSquares = 7;
  } else if (wordCount === 4) {
    minSquares = 4;
    maxSquares = 10;
  } else if (wordCount === 5) {
    minSquares = 6;
    maxSquares = 13;
  } else {
    minSquares = 3;
    maxSquares = 15;
  }
  
  const count = Math.floor(random(minSquares, maxSquares + 1));

  for (let i = 0; i < count; i++) {
    // Randomly select between main image and poster image
    const useMainImg = random() < 0.5;
    const selectedImg = (useMainImg || !posterImg) ? img : posterImg;
    
    // Random size per square: 50-200 px
    const size = Math.floor(random(50, 201));
    // Random position constrained to the fitted image area
    const x = Math.floor(random(offsetX, offsetX + max(0, drawW - size)));
    const y = Math.floor(random(offsetY, offsetY + max(0, drawH - size)));

    // Map to source image coordinates
    const u = (x - offsetX) / max(1, drawW);
    const v = (y - offsetY) / max(1, drawH);
    const sx = Math.floor(u * selectedImg.width);
    const sy = Math.floor(v * selectedImg.height);

    // Compute source rect in image pixels for this square size
    const sw = max(1, Math.floor((size / drawW) * selectedImg.width));
    const sh = max(1, Math.floor((size / drawH) * selectedImg.height));
    const ssx = constrain(sx, 0, max(0, selectedImg.width - sw));
    const ssy = constrain(sy, 0, max(0, selectedImg.height - sh));

    // Pre-render buffer for performance and duotone mapping
    const buf = createGraphics(size, size);
    buf.pixelDensity(1);
    buf.image(selectedImg, 0, 0, size, size, ssx, ssy, sw, sh);

    if (params.colorMode === "duotone") {
      const col1 = color(params.color1);
      const col2 = color(params.color2);
      buf.loadPixels();
      for (let py = 0; py < size; py++) {
        for (let px = 0; px < size; px++) {
          const idx = 4 * (py * size + px);
          const r = buf.pixels[idx] / 255;
          const g = buf.pixels[idx + 1] / 255;
          const b = buf.pixels[idx + 2] / 255;
          let luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          // match text mapping options
          luma = pow(luma, 1.0 / max(0.0001, params.contrast));
          if (params.invert) luma = 1.0 - luma;
          const rr = lerp(red(col1), red(col2), luma);
          const gg = lerp(green(col1), green(col2), luma);
          const bb = lerp(blue(col1), blue(col2), luma);
          buf.pixels[idx] = rr;
          buf.pixels[idx + 1] = gg;
          buf.pixels[idx + 2] = bb;
          // alpha unchanged
        }
      }
      buf.updatePixels();
    }

    // Assign drift parameters
    const dir = random() < 0.5 ? 'h' : 'v';
    const phase = random(0, Math.PI * 2);
    const amp = random(8, 24); // drift amplitude in px
    const speed = random(0.6, 1.2); // radians/sec

    // Glitch parameters - trigger on creation and before disappearance
    const birthTime = millis();
    const lifetime = overlayIntervalMs; // how long this square lives
    const deathTime = birthTime + lifetime;
    
    // Generate glitch slices once (used for both entrance and exit glitches)
    const glitchSlices = generateGlitchSlices(size);

    overlaySquares.push({ 
      x, y, sx: ssx, sy: ssy, size, dir, phase, amp, speed, buf,
      birthTime, deathTime, glitchSlices
    });
  }
}

function generateGlitchSlices(size) {
  // Generate random horizontal slice positions (3-6 slices)
  const numSlices = Math.floor(random(3, 7));
  const glitchSlices = [];
  for (let s = 0; s < numSlices; s++) {
    glitchSlices.push({
      y: random(0, size),
      height: random(size / numSlices * 0.5, size / numSlices * 1.5),
      offsetPattern: [] // will store offsets over time
    });
  }
  
  // Pre-generate offset pattern for each slice (creates the "teleporting" effect)
  const numTeleports = Math.floor(random(8, 15)); // 8-15 rapid teleports during glitch
  for (let slice of glitchSlices) {
    for (let t = 0; t < numTeleports; t++) {
      // Reduced max distance from 0.8 to 0.3 of image size
      slice.offsetPattern.push(random(-size * 0.3, size * 0.3));
    }
    slice.offsetPattern.push(0); // final position is normal
  }
  
  return glitchSlices;
}

function drawGlitchedSquareHorizontal(buf, x, y, size, progress, slices) {
  push();
  
  // Calculate which teleport we're on based on progress - NO INTERPOLATION
  const numTeleports = slices[0].offsetPattern.length;
  const teleportIndex = Math.floor(progress * numTeleports);
  
  // Sort slices by Y position to draw in order
  const sortedSlices = [...slices].sort((a, b) => a.y - b.y);
  
  let lastY = 0;
  
  for (let i = 0; i < sortedSlices.length; i++) {
    const slice = sortedSlices[i];
    const sliceY = slice.y;
    const sliceHeight = slice.height;
    
    // Get current offset - instant teleport, no smoothing
    const offset = slice.offsetPattern[teleportIndex] || 0;
    
    // Draw the slice with horizontal offset
    const drawSliceHeight = Math.min(sliceHeight, size - sliceY);
    if (drawSliceHeight > 0) {
      push();
      
      // Add some RGB shift for extra glitchiness
      if (progress < 0.9 && Math.abs(offset) > 10) {
        const shift = offset * 0.15;
        
        // Red channel shifted
        tint(255, 0, 0, 180);
        image(buf, x + offset + shift, y + sliceY, size, drawSliceHeight, 
              0, sliceY, size, drawSliceHeight);
        
        // Blue channel shifted opposite direction
        tint(0, 0, 255, 180);
        image(buf, x + offset - shift, y + sliceY, size, drawSliceHeight, 
              0, sliceY, size, drawSliceHeight);
        
        noTint();
      }
      
      // Main slice
      image(buf, x + offset, y + sliceY, size, drawSliceHeight, 
            0, sliceY, size, drawSliceHeight);
      
      pop();
    }
    
    // Fill gap between slices with previous slice to avoid empty space
    if (i > 0 && sliceY > lastY) {
      const gapHeight = sliceY - lastY;
      if (gapHeight > 0) {
        const prevSlice = sortedSlices[i - 1];
        const prevOffset = prevSlice.offsetPattern[teleportIndex] || 0;
        image(buf, x + prevOffset, y + lastY, size, gapHeight,
              0, lastY, size, gapHeight);
      }
    }
    
    lastY = sliceY + drawSliceHeight;
  }
  
  // Fill any remaining space at the bottom
  if (lastY < size) {
    const lastSlice = sortedSlices[sortedSlices.length - 1];
    const lastOffset = lastSlice.offsetPattern[teleportIndex] || 0;
    image(buf, x + lastOffset, y + lastY, size, size - lastY,
          0, lastY, size, size - lastY);
  }
  
  pop();
}


