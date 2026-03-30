/**
 * app.js
 * Main application — camera setup, MediaPipe integration, render loop,
 * skeleton overlay, and debug panel.
 *
 * Depends on (loaded before this script):
 *   gestures.js  → GestureEngine
 *   effects.js   → EffectEngine
 */

// ── Canvas dimensions ─────────────────────────────────────────────────────
const W = 640;
const H = 480;

// ── DOM refs ──────────────────────────────────────────────────────────────
const dbgEl     = document.getElementById('debug');
const video     = document.getElementById('webcam');
const fxCanvas  = document.getElementById('fx-canvas');
const ovCanvas  = document.getElementById('overlay-canvas');
const fxCtx     = fxCanvas.getContext('2d');
const ovCtx     = ovCanvas.getContext('2d');
const gestLabel = document.getElementById('gesture-label');
const gestDot   = document.getElementById('gesture-dot');
const statusBar = document.getElementById('status-bar');
const startBtn  = document.getElementById('start-btn');
const clearBtn  = document.getElementById('clear-btn');

// Size both canvases
fxCanvas.width  = ovCanvas.width  = W;
fxCanvas.height = ovCanvas.height = H;

// ── App state ─────────────────────────────────────────────────────────────
let frame   = 0;
let gesture = 'none';
let palm    = { x: W / 2, y: H / 2 };

// MediaPipe pipeline counters (shown in debug panel)
let busy = false, sent = 0, recv = 0, errs = 0, lastRecv = 0;

// ── Debug panel (refreshes every 300 ms) ──────────────────────────────────
setInterval(() => {
  const age     = lastRecv ? ((Date.now() - lastRecv) / 1000).toFixed(1) + 's ago' : 'never';
  const fingers = GestureEngine.getRawFingers();
  dbgEl.textContent =
    `sent/recv : ${sent} / ${recv}   errors: ${errs}\n` +
    `last recv : ${age}   busy: ${busy}\n` +
    `gesture   : ${gesture}\n` +
    `fingers   : index=${fingers[0]}  middle=${fingers[1]}  ring=${fingers[2]}  pinky=${fingers[3]}\n` +
    `palm pos  : x=${Math.round(palm.x)}  y=${Math.round(palm.y)}   active effects: ${EffectEngine.getCount()}`;
}, 300);

// ── Skeleton overlay ──────────────────────────────────────────────────────
// Pairs of landmark indices that form the hand skeleton edges
const CONNECTIONS = [
  [0, 1], [1, 2],  [2, 3],  [3, 4],          // thumb
  [0, 5], [5, 6],  [6, 7],  [7, 8],           // index finger
  [5, 9], [9, 10], [10, 11],[11, 12],          // middle finger
  [9, 13],[13, 14],[14, 15],[15, 16],          // ring finger
  [13,17],[0, 17], [17, 18],[18, 19],[19, 20], // pinky
];

const SKEL_COLORS = {
  open:  '#f7c948',
  fist:  '#4af7a0',
  one:   '#f74a4a',
  peace: '#a04af7',
  three: '#4ab8f7',
  none:  '#aaa',
};

function drawSkeleton(lm) {
  ovCtx.clearRect(0, 0, W, H);

  // Landmark dots (colour matches gesture)
  ovCtx.fillStyle = SKEL_COLORS[gesture] || '#fff';
  for (const pt of lm) {
    ovCtx.beginPath();
    ovCtx.arc((1 - pt.x) * W, pt.y * H, 3.5, 0, Math.PI * 2);
    ovCtx.fill();
  }

  // Bone lines
  ovCtx.strokeStyle = 'rgba(255, 255, 255, .22)';
  ovCtx.lineWidth   = 1.5;
  for (const [a, b] of CONNECTIONS) {
    ovCtx.beginPath();
    ovCtx.moveTo((1 - lm[a].x) * W, lm[a].y * H);
    ovCtx.lineTo((1 - lm[b].x) * W, lm[b].y * H);
    ovCtx.stroke();
  }
}

// ── Render loop ───────────────────────────────────────────────────────────
function renderLoop() {
  frame++;

  // Delegate all canvas drawing to EffectEngine
  const { colors, names } = EffectEngine.render(fxCtx, ovCtx, gesture, palm, frame, W, H);

  // Update gesture badge
  gestDot.style.background = colors[gesture] || '#333';
  gestLabel.textContent    = names[gesture]  || 'No gesture';

  requestAnimationFrame(renderLoop);
}

// ── Script loader (used to pull MediaPipe from CDN on demand) ─────────────
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s  = document.createElement('script');
    s.src    = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error('Failed to load: ' + src));
    document.head.appendChild(s);
  });
}

// ── Camera + MediaPipe setup ──────────────────────────────────────────────
async function startCamera() {
  startBtn.style.display = 'none';
  statusBar.textContent  = 'Requesting camera…';

  // 1. Request webcam access
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: W, height: H, facingMode: 'user' },
      audio: false,
    });
    video.srcObject = stream;
    await new Promise(res => { video.onloadedmetadata = res; });
    await video.play();
    statusBar.textContent = 'Loading MediaPipe…';
  } catch (err) {
    statusBar.textContent  = 'Camera error: ' + err.message;
    startBtn.style.display = 'block';
    return;
  }

  // 2. Load MediaPipe Hands from CDN
  try {
    await loadScript('https://cdn.jsdelivr.net/npm/@mediapipe/hands/hands.js');
  } catch (e) {
    statusBar.textContent = 'CDN error — check your connection';
    return;
  }

  // 3. Configure the Hands model
  const hands = new Hands({
    locateFile: f => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${f}`,
  });
  hands.setOptions({
    maxNumHands:           1,
    modelComplexity:       1,
    minDetectionConfidence: 0.6,
    minTrackingConfidence:  0.5,
  });

  // 4. Handle results
  hands.onResults(results => {
    busy = false;
    recv++;
    lastRecv = Date.now();

    if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
      const lm = results.multiHandLandmarks[0];
      gesture  = GestureEngine.classify(lm);
      palm     = GestureEngine.palmCenter(lm, W, H);
      drawSkeleton(lm);
    } else {
      gesture = 'none';
      ovCtx.clearRect(0, 0, W, H);
    }
  });

  // 5. Initialise model weights
  try {
    await hands.initialize();
    statusBar.textContent = 'Ready — show your hand!';
  } catch (e) {
    statusBar.textContent = 'Model init error: ' + e.message;
    return;
  }

  // 6. Watchdog — unstick the pipeline if it hangs for > 2 s
  setInterval(() => {
    if (busy && lastRecv && Date.now() - lastRecv > 2000) {
      busy = false;
      errs++;
    }
  }, 1000);

  // 7. Frame pump — send ~16 fps to MediaPipe (browser-friendly rate)
  setInterval(() => {
    if (!busy && video.readyState >= 2 && !video.paused) {
      busy = true;
      sent++;
      hands.send({ image: video }).catch(() => { busy = false; errs++; });
    }
  }, 60);
}

// ── Button events ─────────────────────────────────────────────────────────
startBtn.addEventListener('click', startCamera);
clearBtn.addEventListener('click', () => EffectEngine.clear(fxCtx, W, H));

// ── Kick off the render loop immediately (no camera needed to start) ───────
renderLoop();
