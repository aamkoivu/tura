import './style.css';
import { sound } from './audio';
import { formatTime } from './ellipse';
import { GameEngine } from './engine';
import { LEVELS } from './levels';
import { Industrial3DRenderer, renderLevelMiniPreview } from './renderer3d';
import { storage } from './storage';
import {
  BONUS_CATALOG,
  type CameraMode,
  type GameSettings,
  type HudSnapshot,
  type LevelSummary,
  type ScreenState,
} from './types';

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

const canvas = byId<HTMLCanvasElement>('game-canvas');
const hudEl = byId<HTMLElement>('hud');
const screenMenu = byId<HTMLElement>('screen-menu');
const screenLevels = byId<HTMLElement>('screen-levels');
const screenLeaderboard = byId<HTMLElement>('screen-leaderboard');
const screenSettings = byId<HTMLElement>('screen-settings');
const screenPause = byId<HTMLElement>('screen-pause');
const screenResult = byId<HTMLElement>('screen-result');
const portraitHint = byId<HTMLElement>('portrait-hint');

// HUD elements
const hudModeLabel = byId<HTMLElement>('hud-mode-label');
const hudLevelName = byId<HTMLElement>('hud-level-name');
const hudProgressFill = byId<HTMLElement>('hud-progress-fill');
const hudTime = byId<HTMLElement>('hud-time');
const hudScore = byId<HTMLElement>('hud-score');
const hudMult = byId<HTMLElement>('hud-mult');
const hudCombo = byId<HTMLElement>('hud-combo');
const hudBricksMeta = byId<HTMLElement>('hud-bricks-meta');
const hudLedProgress = byId<HTMLElement>('hud-led-progress');
const hudLedPower = byId<HTMLElement>('hud-led-power');
const hudLives = byId<HTMLElement>('hud-lives');
const hudCamLabel = byId<HTMLElement>('hud-cam-label');
const btnCameraToggle = byId<HTMLButtonElement>('btn-camera-toggle');
const hudEffects = byId<HTMLElement>('hud-effects');
const hudPrompt = byId<HTMLElement>('hud-prompt');
const touchControls = byId<HTMLElement>('touch-controls');
const btnTouchLeft = byId<HTMLButtonElement>('btn-touch-left');
const btnTouchRight = byId<HTMLButtonElement>('btn-touch-right');
const btnTouchAction = byId<HTMLButtonElement>('btn-touch-action');

// Result elements
const resultBadge = byId<HTMLElement>('result-badge');
const resultTitle = byId<HTMLElement>('result-title');
const resultStars = byId<HTMLElement>('result-stars');
const resBase = byId<HTMLElement>('res-base');
const resTime = byId<HTMLElement>('res-time');
const resTimeBonus = byId<HTMLElement>('res-time-bonus');
const resLivesBonus = byId<HTMLElement>('res-lives-bonus');
const resCombo = byId<HTMLElement>('res-combo');
const resComboBonus = byId<HTMLElement>('res-combo-bonus');
const resTotalLabel = byId<HTMLElement>('res-total-label');
const resTotal = byId<HTMLElement>('res-total');
const highscoreEntry = byId<HTMLElement>('highscore-entry');
const inputPlayerName = byId<HTMLInputElement>('input-player-name');
const btnSaveScore = byId<HTMLButtonElement>('btn-save-score');
const highscoreSavedMsg = byId<HTMLElement>('highscore-saved-msg');
const btnResultPrimary = byId<HTMLButtonElement>('btn-result-primary');
const btnResultRetry = byId<HTMLButtonElement>('btn-result-retry');

// Settings elements
const setCameraMode = byId<HTMLSelectElement>('set-camera-mode');
const setSensitivity = byId<HTMLInputElement>('set-sensitivity');
const setSensitivityVal = byId<HTMLElement>('set-sensitivity-val');
const setInvert = byId<HTMLInputElement>('set-invert');
const setTouchButtons = byId<HTMLSelectElement>('set-touch-buttons');
const setSfx = byId<HTMLInputElement>('set-sfx');
const setMusic = byId<HTMLInputElement>('set-music');
const setShake = byId<HTMLInputElement>('set-shake');

let currentScreen: ScreenState = 'menu';
let settingsReturnScreen: ScreenState = 'menu';
let lastSummary: LevelSummary | null = null;
let scoreSubmitted = false;

const isTouchDevice = (): boolean =>
  'ontouchstart' in window || navigator.maxTouchPoints > 0;

const renderer = new Industrial3DRenderer(
  canvas,
  storage.getSettings().cameraMode
);

const engine = new GameEngine({
  onHudUpdate: (hud) => renderHud(hud),
  onLevelComplete: (summary) => showResultScreen('level_complete', summary),
  onGameOver: (summary) => showResultScreen('game_over', summary),
  onVictory: (summary) => showResultScreen('victory', summary),
});

function setScreen(next: ScreenState): void {
  currentScreen = next;

  hudEl.classList.toggle('hidden', next !== 'playing' && next !== 'paused');
  screenMenu.classList.toggle('hidden', next !== 'menu');
  screenLevels.classList.toggle('hidden', next !== 'levels');
  screenLeaderboard.classList.toggle('hidden', next !== 'leaderboard');
  screenSettings.classList.toggle('hidden', next !== 'settings');
  screenPause.classList.toggle('hidden', next !== 'paused');
  screenResult.classList.toggle(
    'hidden',
    next !== 'level_complete' && next !== 'game_over' && next !== 'victory'
  );

  if (next !== 'playing') {
    exitPointerLockSafe();
  }

  if (next === 'levels') {
    populateLevelsGrid();
  } else if (next === 'leaderboard') {
    populateLeaderboard();
  } else if (next === 'settings') {
    syncSettingsUI(storage.getSettings());
  }

  updateTouchControlsVisibility();
}

function updateTouchControlsVisibility(): void {
  const settings = storage.getSettings();
  const show =
    currentScreen === 'playing' &&
    (settings.touchButtons === 'on' ||
      (settings.touchButtons === 'auto' && isTouchDevice()));
  touchControls.classList.toggle('hidden', !show);
  hudEl.classList.toggle('has-touch-btns', show);
}

function updatePortraitHint(): void {
  const narrowPortrait =
    window.innerWidth < 680 && window.innerHeight > window.innerWidth * 1.15;
  portraitHint.classList.toggle('hidden', !narrowPortrait);
}

function requestPointerLockSafe(): void {
  if (isTouchDevice()) return;
  try {
    if (document.pointerLockElement !== canvas && canvas.requestPointerLock) {
      const result = canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (result && typeof result.catch === 'function') {
        result.catch(() => {
          // Pointer lock may be unavailable in embedded frames; keyboard/drag fallback works seamlessly
        });
      }
    }
  } catch {
    // Ignore
  }
}

function exitPointerLockSafe(): void {
  try {
    if (document.pointerLockElement === canvas && document.exitPointerLock) {
      document.exitPointerLock();
    }
  } catch {
    // Ignore
  }
}

function setLedSegments(container: HTMLElement, activeCount: number): void {
  const bars = container.children;
  for (let i = 0; i < bars.length; i++) {
    bars[i].classList.toggle('on', i < activeCount);
  }
}

const PADDLE_LIFE_SVG = `<svg viewBox="0 0 42 16" aria-hidden="true"><path d="M5 4.5 L11 3 L31 3 L37 4.5 L39 8.5 L35 11.5 L7 11.5 L3 8.5 Z" fill="currentColor" opacity="0.28"/><path d="M5 4.5 L11 3 L31 3 L37 4.5 L39 8.5 L35 11.5 L7 11.5 L3 8.5 Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><rect x="17.5" y="5.2" width="7" height="4" rx="1" fill="currentColor" opacity="0.85"/><path d="M11 11.8 L14.5 11.8 L13.5 14.8 L12 14.8 Z M27.5 11.8 L31 11.8 L30 14.8 L28.5 14.8 Z" fill="currentColor" opacity="0.9"/><circle cx="5.5" cy="7.5" r="1.7" fill="currentColor"/><circle cx="36.5" cy="7.5" r="1.7" fill="currentColor"/></svg>`;

function renderHud(hud: HudSnapshot): void {
  const levelNum = hud.levelId < 10 ? `0${hud.levelId}` : `${hud.levelId}`;
  hudModeLabel.textContent =
    hud.mode === 'arcade' ? `TASO ${levelNum}` : `KENTTÄ ${levelNum}`;
  hudLevelName.textContent = hud.levelName.toUpperCase();

  const cleared = Math.max(0, hud.bricksTotal - hud.bricksLeft);
  const pct = hud.bricksTotal > 0 ? (cleared / hud.bricksTotal) * 100 : 0;
  // Energy bar reflects stage progress or boosted combo surge
  const energyPct = Math.max(pct, Math.min(100, hud.combo * 14));
  hudProgressFill.style.width = `${energyPct.toFixed(1)}%`;

  // Top-right dual segmented LED banks (4 cyan stage segments, 4 amber multiplier segments)
  const cyanSegs =
    cleared === 0 ? 0 : Math.min(4, Math.max(1, Math.ceil((pct / 100) * 4)));
  setLedSegments(hudLedProgress, cyanSegs);
  setLedSegments(hudLedPower, Math.min(4, Math.max(1, hud.multiplier)));
  hudBricksMeta.textContent = `TIILIÄ ${hud.bricksLeft}/${hud.bricksTotal}`;

  hudTime.textContent = formatTime(hud.elapsedSec);
  hudScore.textContent = hud.score.toLocaleString('fi-FI');

  hudMult.textContent = `X${hud.multiplier} KERROIN`;
  hudMult.classList.toggle('is-boosted', hud.multiplier > 1);

  if (hud.combo >= 2) {
    hudCombo.textContent = `COMBO ${hud.combo}X`;
    hudCombo.classList.remove('hidden');
  } else {
    hudCombo.classList.add('hidden');
  }

  // Curved armored paddle SVG life icons (bottom-left Cyberpunk 2 style!)
  const slots = Math.max(3, hud.lives);
  let livesHtml = '';
  for (let i = 0; i < slots; i++) {
    livesHtml += `<span class="life-paddle${i < hud.lives ? '' : ' lost'}">${PADDLE_LIFE_SVG}</span>`;
  }
  hudLives.innerHTML = livesHtml;

  // Render active timed effects
  if (hud.activeEffects.length > 0) {
    hudEffects.innerHTML = hud.activeEffects
      .map((eff) => {
        const meta = BONUS_CATALOG[eff.type];
        return `<span class="effect-pill" style="border-color:${meta.color}77">
          <span class="effect-dot" style="background:${meta.color};box-shadow:0 0 8px ${meta.color}"></span>
          <span>${meta.label}</span>
          <span class="hud-mono" style="color:${meta.color}">${eff.remaining.toFixed(1)}s</span>
        </span>`;
      })
      .join('');
  } else {
    hudEffects.innerHTML = '';
  }

  // Prompt text for launch / pointer lock
  if (currentScreen === 'playing') {
    if (hud.hasStuckBall) {
      hudPrompt.textContent = isTouchDevice()
        ? 'Tähtää liu’uttamalla • Napauta LAUKAISE'
        : hud.pointerLocked
          ? 'Liikuta hiirtä tähdätäksesi • Klikkaa tai Välilyönti laukaisee'
          : 'Klikkaa kenttää kaapataksesi hiiren ja laukaistaksesi pallon';
      hudPrompt.classList.remove('hidden');
    } else if (!hud.pointerLocked && !isTouchDevice()) {
      hudPrompt.textContent = 'Klikkaa kenttää kaapataksesi hiiren (Esc = tauko)';
      hudPrompt.classList.remove('hidden');
    } else {
      hudPrompt.classList.add('hidden');
    }
  } else {
    hudPrompt.classList.add('hidden');
  }

  // Touch action button visibility
  const showActionBtn = hud.hasStuckBall || hud.hasLaser;
  btnTouchAction.classList.toggle('hidden', !showActionBtn);
  btnTouchAction.textContent = hud.hasStuckBall ? 'LAUKAISE' : 'LASER';
}

function renderStarsHtml(count: number): string {
  let html = '';
  for (let i = 1; i <= 3; i++) {
    html += i <= count ? '★' : '<span class="star-empty">★</span>';
  }
  return html;
}

function showResultScreen(
  screen: 'level_complete' | 'game_over' | 'victory',
  summary: LevelSummary
): void {
  lastSummary = summary;
  scoreSubmitted = false;
  setScreen(screen);

  resultBadge.classList.toggle('is-gameover', screen === 'game_over');

  if (screen === 'victory') {
    resultBadge.textContent = 'ARCADE-KAMPANJA LÄPÄISTY!';
    resultTitle.textContent = 'Onneksi olkoon — TURA MESTARI';
  } else if (screen === 'level_complete') {
    resultBadge.textContent = summary.isNewBestScore
      ? 'KENTTÄ LÄPÄISTY • UUSI ENNÄTYS!'
      : 'KENTTÄ LÄPÄISTY';
    resultTitle.textContent = `Kenttä ${summary.levelId}: ${summary.levelName}`;
  } else {
    resultBadge.textContent = 'PELI PÄÄTTYI';
    resultTitle.textContent = `Kenttä ${summary.levelId}: ${summary.levelName}`;
  }

  resultStars.innerHTML = renderStarsHtml(summary.stars);
  resBase.textContent = summary.baseScore.toLocaleString('fi-FI');
  resTime.textContent = formatTime(summary.elapsedSec);
  resTimeBonus.textContent = `+${summary.timeBonus.toLocaleString('fi-FI')}`;
  resLivesBonus.textContent = `+${summary.livesBonus.toLocaleString('fi-FI')}`;
  resCombo.textContent = `${summary.maxCombo}x`;
  resComboBonus.textContent = `+${summary.comboBonus.toLocaleString('fi-FI')}`;

  if (summary.mode === 'arcade') {
    resTotalLabel.textContent = 'Arcade-yhteispisteet';
    resTotal.textContent = summary.campaignTotalScore.toLocaleString('fi-FI');
  } else {
    resTotalLabel.textContent = 'Kentän yhteispisteet';
    resTotal.textContent = summary.totalLevelScore.toLocaleString('fi-FI');
  }

  // Show Arcade leaderboard submission on game over or full victory
  const canSubmit =
    summary.mode === 'arcade' &&
    (screen === 'game_over' || screen === 'victory') &&
    storage.qualifiesForLeaderboard(summary.campaignTotalScore);

  highscoreEntry.classList.toggle('hidden', !canSubmit);
  highscoreSavedMsg.classList.add('hidden');
  btnSaveScore.disabled = false;
  inputPlayerName.disabled = false;
  inputPlayerName.value = storage.getSettings().playerName;

  // Configure primary CTA
  if (screen === 'level_complete' && summary.levelId < LEVELS.length) {
    btnResultPrimary.textContent = 'Seuraava kenttä →';
    btnResultPrimary.classList.remove('hidden');
    btnResultRetry.textContent = 'Pelaa kenttä uudelleen';
  } else if (screen === 'victory') {
    btnResultPrimary.textContent = 'Katso tulostaulukko';
    btnResultPrimary.classList.remove('hidden');
    btnResultRetry.textContent = 'Uusi Arcade-kierros';
  } else {
    btnResultPrimary.textContent =
      summary.mode === 'arcade' ? 'Uusi Arcade-yritys' : 'Yritä uudelleen';
    btnResultPrimary.classList.remove('hidden');
    btnResultRetry.textContent = 'Valitse kenttä';
  }
}

function populateLevelsGrid(): void {
  const grid = byId<HTMLElement>('levels-grid');
  const records = storage.getAllLevelRecords();
  grid.innerHTML = '';

  for (const def of LEVELS) {
    const rec = records[def.id];
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'level-tile';
    tile.id = `level-card-${def.id}`;

    const bestScoreText = rec ? `${rec.bestScore.toLocaleString('fi-FI')} p` : '—';
    const bestTimeText =
      rec && rec.bestTimeSec !== null ? formatTime(rec.bestTimeSec) : '—';

    tile.innerHTML = `
      <div class="level-tile-head">
        <span class="level-num">KENTTÄ ${def.id}</span>
        <span class="level-stars">${renderStarsHtml(rec?.stars ?? 0)}</span>
      </div>
      <canvas class="level-preview" width="176" height="96"></canvas>
      <div class="level-tile-name">${def.name}</div>
      <div class="level-tile-meta">
        <span>${bestScoreText}</span>
        <span>${bestTimeText}</span>
      </div>
    `;

    const miniCanvas = tile.querySelector('canvas');
    if (miniCanvas) {
      renderLevelMiniPreview(miniCanvas, def);
    }

    tile.addEventListener('click', () => {
      sound.unlock();
      engine.startSingleLevel(def.id);
      setScreen('playing');
      requestPointerLockSafe();
    });

    grid.appendChild(tile);
  }
}

function populateLeaderboard(): void {
  const stats = storage.getStats();
  const statsStrip = byId<HTMLElement>('stats-strip');
  statsStrip.innerHTML = `
    <div class="stat-box">
      <div class="stat-box-label">Tuhotut tiilet</div>
      <div class="stat-box-value">${stats.totalBricks.toLocaleString('fi-FI')}</div>
    </div>
    <div class="stat-box">
      <div class="stat-box-label">Paras combo</div>
      <div class="stat-box-value">${stats.bestCombo}x</div>
    </div>
    <div class="stat-box">
      <div class="stat-box-label">Pelatut kierrokset</div>
      <div class="stat-box-value">${stats.gamesPlayed}</div>
    </div>
  `;

  const tbody = byId<HTMLElement>('leaderboard-body');
  const entries = storage.getLeaderboard();

  if (entries.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:24px;">Ei vielä tallennettuja tuloksia.</td></tr>`;
    return;
  }

  tbody.innerHTML = entries
    .map((e, idx) => {
      const rank = idx + 1;
      const rankClass = rank <= 3 ? `lb-rank lb-rank-${rank}` : 'lb-rank';
      const levelCell = e.completed
        ? `<span class="lb-badge-clear">15/15 LÄPI</span>`
        : `Kenttä ${e.levelReached}`;
      return `<tr>
        <td class="${rankClass}">#${rank}</td>
        <td><strong>${escapeHtml(e.name)}</strong></td>
        <td class="lb-score">${e.score.toLocaleString('fi-FI')}</td>
        <td class="hud-mono">${formatTime(e.timeSec)}</td>
        <td>${levelCell}</td>
      </tr>`;
    })
    .join('');
}

function escapeHtml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function syncSettingsUI(s: GameSettings): void {
  setCameraMode.value = s.cameraMode;
  hudCamLabel.textContent =
    s.cameraMode === 'angled' ? 'KAMERA: 3D' : 'KAMERA: TOP';
  setSensitivity.value = s.mouseSensitivity.toFixed(1);
  setSensitivityVal.textContent = `${s.mouseSensitivity.toFixed(1)}x`;
  setInvert.checked = s.invertDirection;
  setTouchButtons.value = s.touchButtons;
  setSfx.checked = s.sfxEnabled;
  setMusic.checked = s.musicEnabled;
  setShake.checked = s.screenShake;
}

function applySettingsPatch(patch: Partial<GameSettings>): void {
  const updated = storage.updateSettings(patch);
  syncSettingsUI(updated);
  engine.refreshSettings(updated);
  renderer.setCameraMode(updated.cameraMode);
  updateTouchControlsVisibility();
}

// ==================== BUTTON WIRING ====================
btnCameraToggle.addEventListener('mousedown', (e) => e.stopPropagation());
btnCameraToggle.addEventListener('pointerdown', (e) => e.stopPropagation());
btnCameraToggle.addEventListener('click', (e) => {
  e.stopPropagation();
  const current = storage.getSettings().cameraMode;
  applySettingsPatch({ cameraMode: current === 'angled' ? 'top' : 'angled' });
});
byId('btn-play-arcade').addEventListener('click', () => {
  sound.unlock();
  engine.startArcade();
  setScreen('playing');
  requestPointerLockSafe();
});

byId('btn-open-levels').addEventListener('click', () => setScreen('levels'));
byId('btn-open-leaderboard').addEventListener('click', () =>
  setScreen('leaderboard')
);
byId('btn-open-settings').addEventListener('click', () => {
  settingsReturnScreen = 'menu';
  setScreen('settings');
});

byId('btn-levels-back').addEventListener('click', () => setScreen('menu'));
byId('btn-leaderboard-back').addEventListener('click', () => setScreen('menu'));
byId('btn-settings-back').addEventListener('click', () =>
  setScreen(settingsReturnScreen)
);

const pauseBtn = byId('btn-pause');
pauseBtn.addEventListener('mousedown', (e) => e.stopPropagation());
pauseBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
pauseBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (currentScreen === 'playing') {
    engine.setPaused(true);
    setScreen('paused');
  }
});

byId('btn-resume').addEventListener('click', () => {
  if (currentScreen === 'paused') {
    engine.setPaused(false);
    setScreen('playing');
    requestPointerLockSafe();
  }
});

byId('btn-pause-restart').addEventListener('click', () => {
  engine.retryCurrentLevel();
  setScreen('playing');
  requestPointerLockSafe();
});

byId('btn-pause-settings').addEventListener('click', () => {
  settingsReturnScreen = 'paused';
  setScreen('settings');
});

byId('btn-pause-menu').addEventListener('click', () => {
  engine.startAttractMode();
  setScreen('menu');
});

btnSaveScore.addEventListener('click', () => {
  if (!lastSummary || scoreSubmitted) return;
  const { rank } = storage.addLeaderboardEntry(
    inputPlayerName.value,
    lastSummary.campaignTotalScore,
    lastSummary.campaignElapsedSec,
    lastSummary.levelId,
    lastSummary.completed && lastSummary.levelId >= LEVELS.length
  );
  scoreSubmitted = true;
  btnSaveScore.disabled = true;
  inputPlayerName.disabled = true;
  highscoreSavedMsg.textContent = `Tallennettu! Sijoitus #${rank} parhaiden taulukossa.`;
  highscoreSavedMsg.classList.remove('hidden');
});

btnResultPrimary.addEventListener('click', () => {
  if (!lastSummary) return;
  if (currentScreen === 'level_complete' && lastSummary.levelId < LEVELS.length) {
    if (lastSummary.mode === 'arcade') {
      engine.startNextLevel();
    } else {
      engine.startSingleLevel(lastSummary.levelId + 1);
    }
    setScreen('playing');
    requestPointerLockSafe();
  } else if (currentScreen === 'victory') {
    engine.startAttractMode();
    setScreen('leaderboard');
  } else {
    engine.retryCurrentLevel();
    setScreen('playing');
    requestPointerLockSafe();
  }
});

btnResultRetry.addEventListener('click', () => {
  if (!lastSummary) return;
  if (currentScreen === 'game_over') {
    engine.startAttractMode();
    setScreen('levels');
  } else if (currentScreen === 'victory') {
    engine.startArcade();
    setScreen('playing');
    requestPointerLockSafe();
  } else {
    engine.startSingleLevel(lastSummary.levelId);
    setScreen('playing');
    requestPointerLockSafe();
  }
});

byId('btn-result-menu').addEventListener('click', () => {
  engine.startAttractMode();
  setScreen('menu');
});

// Settings inputs
setCameraMode.addEventListener('change', () => {
  applySettingsPatch({ cameraMode: setCameraMode.value as CameraMode });
});
setSensitivity.addEventListener('input', () => {
  applySettingsPatch({ mouseSensitivity: parseFloat(setSensitivity.value) });
});
setInvert.addEventListener('change', () => {
  applySettingsPatch({ invertDirection: setInvert.checked });
});
setTouchButtons.addEventListener('change', () => {
  const val = setTouchButtons.value as GameSettings['touchButtons'];
  applySettingsPatch({ touchButtons: val });
});
setSfx.addEventListener('change', () => {
  applySettingsPatch({ sfxEnabled: setSfx.checked });
});
setMusic.addEventListener('change', () => {
  applySettingsPatch({ musicEnabled: setMusic.checked });
});
setShake.addEventListener('change', () => {
  applySettingsPatch({ screenShake: setShake.checked });
});

// ==================== POINTER LOCK & MOUSE INPUT ====================
let mouseDragging = false;
let lastMouseX = 0;

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  engine.setPointerLocked(locked);

  // If player pressed Esc to release pointer lock during play, pause gracefully
  if (!locked && currentScreen === 'playing' && !isTouchDevice()) {
    engine.setPaused(true);
    setScreen('paused');
  }
});

canvas.addEventListener('mousedown', (e) => {
  if (currentScreen !== 'playing') return;
  if (e.button !== 0) return;

  if (document.pointerLockElement !== canvas) {
    requestPointerLockSafe();
    mouseDragging = true;
    lastMouseX = e.clientX;
  }
  engine.triggerAction();
});

window.addEventListener('mouseup', () => {
  mouseDragging = false;
});

window.addEventListener('mousemove', (e) => {
  if (currentScreen !== 'playing') return;
  if (document.pointerLockElement === canvas) {
    engine.queueMouseMove(e.movementX);
  } else if (mouseDragging) {
    const dx = e.clientX - lastMouseX;
    lastMouseX = e.clientX;
    engine.queueMouseMove(dx);
  }
});

// ==================== KEYBOARD INPUT ====================
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;

  if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
    engine.inputLeft = true;
  } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
    engine.inputRight = true;
  } else if (e.code === 'KeyC') {
    if (e.repeat) return;
    const current = storage.getSettings().cameraMode;
    applySettingsPatch({ cameraMode: current === 'angled' ? 'top' : 'angled' });
  } else if (
    e.code === 'Space' ||
    e.code === 'ArrowUp' ||
    e.code === 'KeyW' ||
    e.code === 'Enter'
  ) {
    if (currentScreen === 'playing') {
      e.preventDefault();
      engine.triggerAction();
    }
  } else if (e.code === 'KeyP' || e.code === 'Escape') {
    if (e.repeat) return;
    if (currentScreen === 'playing') {
      engine.setPaused(true);
      setScreen('paused');
    } else if (currentScreen === 'paused') {
      engine.setPaused(false);
      setScreen('playing');
      requestPointerLockSafe();
    } else if (
      currentScreen === 'levels' ||
      currentScreen === 'leaderboard' ||
      currentScreen === 'settings'
    ) {
      setScreen(currentScreen === 'settings' ? settingsReturnScreen : 'menu');
    }
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
    engine.inputLeft = false;
  } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
    engine.inputRight = false;
  }
});

// ==================== TOUCH SWIPE & ON-SCREEN BUTTONS ====================
let activeSwipeId: number | null = null;
let swipeLastX = 0;
let swipeMoved = 0;
let swipeStartTime = 0;

canvas.addEventListener(
  'touchstart',
  (e) => {
    if (currentScreen !== 'playing') return;
    e.preventDefault();
    sound.unlock();
    if (activeSwipeId === null && e.changedTouches.length > 0) {
      const t = e.changedTouches[0];
      activeSwipeId = t.identifier;
      swipeLastX = t.clientX;
      swipeMoved = 0;
      swipeStartTime = performance.now();
    }
  },
  { passive: false }
);

canvas.addEventListener(
  'touchmove',
  (e) => {
    if (currentScreen !== 'playing' || activeSwipeId === null) return;
    e.preventDefault();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === activeSwipeId) {
        const dx = t.clientX - swipeLastX;
        swipeLastX = t.clientX;
        swipeMoved += Math.abs(dx);
        engine.queueTouchMove(dx);
        break;
      }
    }
  },
  { passive: false }
);

const endSwipe = (e: TouchEvent) => {
  if (activeSwipeId === null) return;
  for (let i = 0; i < e.changedTouches.length; i++) {
    const t = e.changedTouches[i];
    if (t.identifier === activeSwipeId) {
      const elapsed = performance.now() - swipeStartTime;
      if (swipeMoved < 12 && elapsed < 260 && currentScreen === 'playing') {
        engine.triggerAction();
      }
      activeSwipeId = null;
      break;
    }
  }
};

canvas.addEventListener('touchend', endSwipe, { passive: true });
canvas.addEventListener('touchcancel', endSwipe, { passive: true });

function bindHoldButton(
  btn: HTMLButtonElement,
  onChange: (pressed: boolean) => void
): void {
  const down = (e: Event) => {
    e.preventDefault();
    sound.unlock();
    btn.classList.add('active');
    onChange(true);
  };
  const up = (e: Event) => {
    e.preventDefault();
    btn.classList.remove('active');
    onChange(false);
  };
  btn.addEventListener('pointerdown', down);
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('pointerleave', up);
}

bindHoldButton(btnTouchLeft, (pressed) => {
  engine.inputLeft = pressed;
});
bindHoldButton(btnTouchRight, (pressed) => {
  engine.inputRight = pressed;
});
btnTouchAction.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  engine.triggerAction();
});

// ==================== RESIZE & MAIN LOOP ====================
window.addEventListener('resize', () => {
  renderer.resize();
  updatePortraitHint();
});

syncSettingsUI(storage.getSettings());
updatePortraitHint();
setScreen('menu');

let lastFrame = performance.now();
function loop(now: number): void {
  requestAnimationFrame(loop);
  const dt = (now - lastFrame) / 1000;
  lastFrame = now;
  engine.update(dt);
  renderer.render(engine);
}

requestAnimationFrame(loop);
