(() => {
  "use strict";

  const canvas = document.querySelector("#game-board");
  const ctx = canvas?.getContext("2d");
  const scoreEl = document.querySelector("#score");
  const highScoreEl = document.querySelector("#high-score");
  const healthEl = document.querySelector("#health");
  const statusEl = document.querySelector("#game-status");
  const startButton = document.querySelector("#start-game");
  const pauseButton = document.querySelector("#pause-game");
  const restartButton = document.querySelector("#restart-game");

  if (!canvas || !ctx || !scoreEl || !highScoreEl || !healthEl || !statusEl) return;

  const GRID = 20;
  const CELL = canvas.width / GRID;
  const STEP_MS = 90;
  const ENEMY_COUNT = 5;
  const EXPLOSION_INTERVAL_MS = 5000;
  const EXPLOSION_DURATION_MS = 550;
  const DAMAGE = 5;
  const INVULNERABILITY_MS = 700;
  const initialHighScore = Number.parseInt(window.localStorage.getItem("dh-snake-high-score") || "0", 10);
  const state = {
    phase: "ready",
    snake: [],
    food: { x: 0, y: 0 },
    direction: { x: 1, y: 0 },
    queuedDirection: { x: 1, y: 0 },
    score: 0,
    highScore: Number.isFinite(initialHighScore) ? initialHighScore : 0,
    health: 100,
    timerId: null,
    enemyTimerId: null,
    explosionTimeoutId: null,
    enemies: [],
    explosionCount: 0,
    lastDamageAt: 0,
    previousSnake: [],
    previousEnemies: [],
    lastTickAt: 0,
    tickStartedAt: 0,
    explosionStartedAt: 0,
    renderFrameId: null,
    rainDrops: [],
    swipeStart: null
  };

  const directions = {
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 }
  };
  const keyDirections = {
    ArrowUp: "up", w: "up", W: "up", ArrowDown: "down", s: "down", S: "down",
    ArrowLeft: "left", a: "left", A: "left", ArrowRight: "right", d: "right", D: "right"
  };

  function randomCell() {
    return Math.floor(Math.random() * GRID);
  }

  function isOccupied(cell, enemies = []) {
    return state.snake.some((segment) => segment.x === cell.x && segment.y === cell.y)
      || (state.food.x === cell.x && state.food.y === cell.y)
      || enemies.some((enemy) => enemy.x === cell.x && enemy.y === cell.y);
  }

  function createEnemy(enemies = []) {
    let candidate;
    let attempts = 0;
    do {
      candidate = { x: randomCell(), y: randomCell() };
      attempts += 1;
    } while (isOccupied(candidate, enemies) && attempts < 400);
    return { ...candidate, direction: { ...directions.right }, exploding: false };
  }

  function createEnemies() {
    const enemies = [];
    while (enemies.length < ENEMY_COUNT) enemies.push(createEnemy(enemies));
    return enemies;
  }

  function placeFood() {
    let candidate;
    do {
      candidate = { x: randomCell(), y: randomCell() };
    } while (state.snake.some((segment) => segment.x === candidate.x && segment.y === candidate.y));
    state.food = candidate;
  }

  function resetState() {
    state.phase = "ready";
    state.snake = [{ x: 10, y: 10 }, { x: 9, y: 10 }, { x: 8, y: 10 }];
    state.direction = { x: 1, y: 0 };
    state.queuedDirection = { x: 1, y: 0 };
    state.score = 0;
    state.health = 100;
    state.explosionCount = 0;
    state.lastDamageAt = 0;
    state.enemies = [];
    placeFood();
    state.enemies = createEnemies();
    state.previousSnake = state.snake.map((segment) => ({ ...segment }));
    state.previousEnemies = state.enemies.map((enemy) => ({ ...enemy }));
    state.lastTickAt = 0;
    state.tickStartedAt = performance.now();
    state.explosionStartedAt = 0;
    if (state.rainDrops.length === 0) {
      state.rainDrops = Array.from({ length: 90 }, () => ({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        speed: 70 + Math.random() * 100,
        length: 5 + Math.random() * 10,
        opacity: .15 + Math.random() * .35
      }));
    }
    updateHud();
    draw();
  }

  function updateHud() {
    scoreEl.textContent = String(state.score);
    highScoreEl.textContent = String(state.highScore);
    healthEl.textContent = String(state.health);
  }

  function setStatus(message) {
    statusEl.textContent = message;
  }

  function setDirection(name) {
    const next = directions[name];
    if (!next || (next.x === -state.direction.x && next.y === -state.direction.y)) return;
    state.queuedDirection = next;
  }

  function drawCell(cell, color, radius = 3, alpha = 1) {
    const x = cell.x * CELL;
    const y = cell.y * CELL;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x + 2, y + 2, CELL - 4, CELL - 4, radius);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function interpolateCell(previous, current, alpha) {
    if (!previous || !current) return current;
    return { x: previous.x + (current.x - previous.x) * alpha, y: previous.y + (current.y - previous.y) * alpha };
  }

  function drawRain(timestamp) {
    ctx.save();
    ctx.strokeStyle = "#79cfff";
    ctx.lineWidth = 1;
    state.rainDrops.forEach((drop) => {
      const y = (drop.y + timestamp / 12 * drop.speed / 100) % (canvas.height + drop.length) - drop.length;
      ctx.globalAlpha = drop.opacity;
      ctx.beginPath();
      ctx.moveTo(drop.x, y);
      ctx.lineTo(drop.x - 3, y + drop.length);
      ctx.stroke();
    });
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function draw(timestamp = performance.now()) {
    ctx.fillStyle = "#091a31";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    drawRain(timestamp);
    ctx.strokeStyle = "rgba(103, 199, 255, .08)";
    for (let i = 1; i < GRID; i += 1) {
      ctx.beginPath(); ctx.moveTo(i * CELL, 0); ctx.lineTo(i * CELL, canvas.height); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * CELL); ctx.lineTo(canvas.width, i * CELL); ctx.stroke();
    }
    drawCell(state.food, "#ffcf70", 8);
    const alpha = state.phase === "running" ? Math.min(1, (timestamp - state.tickStartedAt) / STEP_MS) : 1;
    state.enemies.forEach((enemy, index) => {
      const position = interpolateCell(state.previousEnemies[index], enemy, alpha);
      const centerX = position.x * CELL + CELL / 2;
      const centerY = position.y * CELL + CELL / 2;
      const explosionProgress = enemy.exploding ? Math.min(1, (timestamp - state.explosionStartedAt) / EXPLOSION_DURATION_MS) : 0;
      const ease = 1 - Math.pow(1 - explosionProgress, 3);
      ctx.fillStyle = enemy.exploding ? "#ff8066" : "#b276ff";
      ctx.globalAlpha = enemy.exploding ? 1 - explosionProgress * .35 : 1;
      ctx.beginPath();
      ctx.arc(centerX, centerY, enemy.exploding ? CELL * (.34 + .34 * ease) : CELL * .34, 0, Math.PI * 2);
      ctx.fill();
      if (enemy.exploding) {
        ctx.globalAlpha = 1 - explosionProgress;
        ctx.strokeStyle = "#ffd36b";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(centerX, centerY, CELL * (.65 + 1.5 * ease), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    });
    state.snake.forEach((segment, index) => {
      const position = interpolateCell(state.previousSnake[index], segment, alpha);
      drawCell(position, index === 0 ? "#67c7ff" : "#2f80c4", 5);
    });
    if (state.explosionStartedAt && timestamp - state.explosionStartedAt < EXPLOSION_DURATION_MS) {
      ctx.fillStyle = "#ffcf70";
      ctx.globalAlpha = Math.max(0, .16 * (1 - (timestamp - state.explosionStartedAt) / EXPLOSION_DURATION_MS));
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalAlpha = 1;
    }
  }

  function renderLoop(timestamp) {
    draw(timestamp);
    state.renderFrameId = window.requestAnimationFrame(renderLoop);
  }

  function stopTimer() {
    if (state.timerId !== null) {
      window.clearInterval(state.timerId);
      state.timerId = null;
    }
    if (state.enemyTimerId !== null) {
      window.clearInterval(state.enemyTimerId);
      state.enemyTimerId = null;
    }
    if (state.explosionTimeoutId !== null) {
      window.clearTimeout(state.explosionTimeoutId);
      state.explosionTimeoutId = null;
    }
  }

  function applyDamage(reason) {
    if (state.phase === "gameover" || Date.now() - state.lastDamageAt < INVULNERABILITY_MS) return;
    state.lastDamageAt = Date.now();
    state.health = Math.max(0, state.health - DAMAGE);
    updateHud();
    if (state.health === 0) {
      gameOver("체력이 모두 소진되었습니다");
    } else {
      setStatus(`${reason} 피해 -${DAMAGE}. 남은 체력 ${state.health}`);
    }
  }

  function moveEnemies() {
    state.enemies.forEach((enemy) => {
      if (Math.random() < .25) {
        const names = Object.keys(directions);
        enemy.direction = { ...directions[names[randomCell() % names.length]] };
      }
      let nextX = enemy.x + enemy.direction.x;
      let nextY = enemy.y + enemy.direction.y;
      if (nextX < 0 || nextX >= GRID) {
        enemy.direction = { x: -enemy.direction.x, y: enemy.direction.y };
        nextX = enemy.x + enemy.direction.x;
      }
      if (nextY < 0 || nextY >= GRID) {
        enemy.direction = { x: enemy.direction.x, y: -enemy.direction.y };
        nextY = enemy.y + enemy.direction.y;
      }
      enemy.x = nextX;
      enemy.y = nextY;
    });
    const head = state.snake[0];
    if (state.enemies.some((enemy) => enemy.x === head.x && enemy.y === head.y)) applyDamage("적과 충돌했습니다");
  }

  function explodeEnemies() {
    if (state.phase !== "running") return;
    state.explosionCount += 1;
    state.explosionStartedAt = performance.now();
    state.enemies.forEach((enemy) => { enemy.exploding = true; });
    const head = state.snake[0];
    const inBlast = state.enemies.some((enemy) => Math.abs(enemy.x - head.x) + Math.abs(enemy.y - head.y) <= 1);
    if (inBlast) applyDamage("폭발에 휘말렸습니다");
    setStatus(`적 ${ENEMY_COUNT}개가 동시에 폭발했습니다. 폭발 ${state.explosionCount}회`);
    draw();
    if (state.explosionTimeoutId !== null) window.clearTimeout(state.explosionTimeoutId);
    state.explosionTimeoutId = window.setTimeout(() => {
      state.explosionTimeoutId = null;
      if (state.phase !== "running") return;
      state.enemies = state.explosionCount % 2 === 0 ? createEnemies() : state.enemies.map((enemy) => ({ ...enemy, exploding: false }));
      draw();
    }, EXPLOSION_DURATION_MS);
  }

  function gameOver(message = "게임 오버") {
    stopTimer();
    state.phase = "gameover";
    if (state.score > state.highScore) {
      state.highScore = state.score;
      window.localStorage.setItem("dh-snake-high-score", String(state.highScore));
    }
    pauseButton.disabled = true;
    updateHud();
    setStatus(`${message}. 재시작 버튼으로 다시 도전하세요.`);
  }

  function tick() {
    const now = performance.now();
    if (state.lastTickAt && now - state.lastTickAt < STEP_MS * .65) return;
    state.lastTickAt = now;
    state.previousSnake = state.snake.map((segment) => ({ ...segment }));
    state.previousEnemies = state.enemies.map((enemy) => ({ ...enemy }));
    state.tickStartedAt = now;
    state.direction = state.queuedDirection;
    const head = state.snake[0];
    const nextHead = { x: head.x + state.direction.x, y: head.y + state.direction.y };
    const hitWall = nextHead.x < 0 || nextHead.x >= GRID || nextHead.y < 0 || nextHead.y >= GRID;
    const hitSelf = state.snake.some((segment) => segment.x === nextHead.x && segment.y === nextHead.y);
    if (hitWall || hitSelf) {
      gameOver(hitWall ? "벽에 부딪혔습니다" : "몸에 부딪혔습니다");
      return;
    }
    state.snake.unshift(nextHead);
    if (nextHead.x === state.food.x && nextHead.y === state.food.y) {
      state.score += 10;
      placeFood();
      setStatus("좋아요! 지렁이가 성장했습니다.");
    } else {
      state.snake.pop();
    }
    updateHud();
    moveEnemies();
    draw();
  }

  function startGame() {
    if (state.phase === "running") return;
    if (state.phase === "gameover") resetState();
    state.phase = "running";
    pauseButton.disabled = false;
    pauseButton.textContent = "일시정지";
    setStatus("게임 진행 중입니다.");
    stopTimer();
    state.timerId = window.setInterval(tick, STEP_MS);
    if (state.enemyTimerId === null) state.enemyTimerId = window.setInterval(explodeEnemies, EXPLOSION_INTERVAL_MS);
    canvas.focus();
  }

  function togglePause() {
    if (state.phase === "running") {
      stopTimer();
      state.phase = "paused";
      pauseButton.textContent = "계속하기";
      setStatus("일시정지했습니다.");
    } else if (state.phase === "paused") {
      startGame();
    }
  }

  function handleKeydown(event) {
    if (!document.activeElement?.closest("#games")) return;
    const name = keyDirections[event.key];
    if (!name) return;
    event.preventDefault();
    setDirection(name);
    if (state.phase === "running") tick();
    if (state.phase === "ready") startGame();
  }

  function handleSwipeStart(event) {
    const touch = event.changedTouches[0];
    state.swipeStart = { x: touch.clientX, y: touch.clientY };
  }

  function handleSwipeEnd(event) {
    if (!state.swipeStart) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - state.swipeStart.x;
    const dy = touch.clientY - state.swipeStart.y;
    state.swipeStart = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return;
    if (Math.abs(dx) > Math.abs(dy)) setDirection(dx > 0 ? "right" : "left");
    else setDirection(dy > 0 ? "down" : "up");
    if (state.phase === "ready") startGame();
  }

  document.addEventListener("keydown", handleKeydown);
  canvas.addEventListener("touchstart", handleSwipeStart, { passive: true });
  canvas.addEventListener("touchend", handleSwipeEnd, { passive: true });
  document.querySelectorAll("[data-direction]").forEach((button) => {
    button.addEventListener("click", () => {
      setDirection(button.dataset.direction);
      if (state.phase === "ready") startGame();
    });
  });
  startButton?.addEventListener("click", startGame);
  pauseButton?.addEventListener("click", togglePause);
  restartButton?.addEventListener("click", () => { stopTimer(); resetState(); setStatus("시작 버튼을 눌러 게임을 시작하세요."); });

  resetState();
  state.renderFrameId = window.requestAnimationFrame(renderLoop);
  window.DHGame = { getState: () => ({ ...state, snake: state.snake.map((segment) => ({ ...segment })), enemies: state.enemies.map((enemy) => ({ ...enemy })) }), startGame, togglePause, resetState, explodeEnemies };
})();

(() => {
  "use strict";

  const canvas = document.querySelector("#airplane-board");
  const ctx = canvas?.getContext("2d");
  const scoreEl = document.querySelector("#air-score");
  const healthEl = document.querySelector("#air-health");
  const bossEl = document.querySelector("#air-boss-state");
  const statusEl = document.querySelector("#air-status");
  const startButton = document.querySelector("#air-start");
  const restartButton = document.querySelector("#air-restart");
  if (!canvas || !ctx || !scoreEl || !healthEl || !bossEl || !statusEl) return;

  const MAX_SCORE = 10;
  const MAX_HEALTH = 4;
  const keys = new Set();
  const state = {
    phase: "ready",
    score: 0,
    health: MAX_HEALTH,
    player: { x: canvas.width / 2, y: canvas.height - 60, width: 24, height: 28, speed: 260 },
    bullets: [],
    enemies: [],
    enemyBullets: [],
    boss: null,
    lastFrame: 0,
    lastSpawn: 0,
    lastShot: 0,
    lastDamage: 0,
    frameId: null
  };

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const overlaps = (a, b) => Math.abs(a.x - b.x) < (a.width + b.width) / 2 && Math.abs(a.y - b.y) < (a.height + b.height) / 2;

  function updateHud() {
    scoreEl.textContent = `${state.score} / ${MAX_SCORE}`;
    healthEl.textContent = `${"♥ ".repeat(state.health)}${"♡ ".repeat(MAX_HEALTH - state.health)}`.trim();
    bossEl.textContent = state.boss ? "보스 전투" : (state.score >= MAX_SCORE ? "보스 준비" : "대기");
  }

  function setStatus(message) { statusEl.textContent = message; }

  function resetAirplane() {
    state.phase = "ready";
    state.score = 0;
    state.health = MAX_HEALTH;
    state.player = { x: canvas.width / 2, y: canvas.height - 60, width: 24, height: 28, speed: 260 };
    state.bullets = [];
    state.enemies = [];
    state.enemyBullets = [];
    state.boss = null;
    state.lastFrame = 0;
    state.lastSpawn = 0;
    state.lastShot = 0;
    state.lastDamage = 0;
    updateHud();
    drawAirplane(0);
  }

  function finishAirplane(message) {
    state.phase = "gameover";
    keys.clear();
    setStatus(`${message} 재시작 버튼으로 다시 출격하세요.`);
    updateHud();
  }

  function fireAirplane() {
    if (state.phase !== "running") return;
    const now = performance.now();
    if (now - state.lastShot < 180) return;
    state.lastShot = now;
    state.bullets.push({ x: state.player.x, y: state.player.y - 18, width: 4, height: 12, speed: 440 });
  }

  function spawnAirEnemy(now) {
    if (state.score >= MAX_SCORE || now - state.lastSpawn < 720) return;
    state.lastSpawn = now;
    state.enemies.push({ x: 24 + Math.random() * (canvas.width - 48), y: -20, width: 25, height: 25, speed: 45 + Math.random() * 45, lastShot: now });
  }

  function spawnBoss() {
    if (state.boss || state.score < MAX_SCORE) return;
    state.boss = { x: canvas.width / 2, y: 72, width: 100, height: 58, health: 12, maxHealth: 12, direction: 1, lastShot: performance.now() };
    state.enemies = [];
    setStatus("보스가 등장했습니다! 공격을 피하며 격추하세요.");
  }

  function damageAirplane() {
    const now = performance.now();
    if (now - state.lastDamage < 700 || state.phase !== "running") return;
    state.lastDamage = now;
    state.health = Math.max(0, state.health - 1);
    updateHud();
    if (state.health === 0) finishAirplane("비행기가 격추되었습니다.");
    else setStatus(`피격! 체력 ${state.health}/${MAX_HEALTH}`);
  }

  function updateAirplane(delta, now) {
    const horizontal = (keys.has("ArrowRight") || keys.has("d") ? 1 : 0) - (keys.has("ArrowLeft") || keys.has("a") ? 1 : 0);
    const vertical = (keys.has("ArrowDown") || keys.has("s") ? 1 : 0) - (keys.has("ArrowUp") || keys.has("w") ? 1 : 0);
    state.player.x = clamp(state.player.x + horizontal * state.player.speed * delta, 18, canvas.width - 18);
    state.player.y = clamp(state.player.y + vertical * state.player.speed * delta, 35, canvas.height - 24);
    if (keys.has(" ") || keys.has("Spacebar")) fireAirplane();
    spawnAirEnemy(now);
    state.bullets.forEach((bullet) => { bullet.y -= bullet.speed * delta; });
    state.enemyBullets.forEach((bullet) => { bullet.y += bullet.speed * delta; });
    state.enemies.forEach((enemy) => {
      enemy.y += enemy.speed * delta;
      if (now - enemy.lastShot > 900) {
        enemy.lastShot = now;
        state.enemyBullets.push({ x: enemy.x, y: enemy.y + 14, width: 7, height: 12, speed: 150 });
      }
    });
    if (state.boss) {
      state.boss.x += state.boss.direction * 70 * delta;
      if (state.boss.x < 65 || state.boss.x > canvas.width - 65) state.boss.direction *= -1;
      if (now - state.boss.lastShot > 650) {
        state.boss.lastShot = now;
        [-1, 0, 1].forEach((offset) => state.enemyBullets.push({ x: state.boss.x + offset * 22, y: state.boss.y + 25, width: 8, height: 14, speed: 190 }));
      }
    }
    state.bullets = state.bullets.filter((bullet) => bullet.y > -20);
    state.enemyBullets = state.enemyBullets.filter((bullet) => bullet.y < canvas.height + 20);
    state.enemies = state.enemies.filter((enemy) => enemy.y < canvas.height + 30);
    state.bullets = state.bullets.filter((bullet) => {
      const hitEnemy = state.enemies.find((enemy) => overlaps(bullet, enemy));
      if (hitEnemy) {
        state.enemies = state.enemies.filter((enemy) => enemy !== hitEnemy);
        state.score = Math.min(MAX_SCORE, state.score + 1);
        updateHud();
        if (state.score === MAX_SCORE) spawnBoss();
        return false;
      }
      if (state.boss && overlaps(bullet, state.boss)) {
        state.boss.health -= 1;
        if (state.boss.health <= 0) finishAirplane("보스를 격추했습니다!");
        return false;
      }
      return true;
    });
    if (state.enemies.some((enemy) => overlaps(state.player, enemy)) || state.enemyBullets.some((bullet) => overlaps(state.player, bullet))) damageAirplane();
    if (state.boss && overlaps(state.player, state.boss)) damageAirplane();
  }

  function drawAirplane(timestamp) {
    ctx.fillStyle = "#07172c";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "rgba(103, 199, 255, .4)";
    for (let i = 0; i < 45; i += 1) {
      const x = (i * 83) % canvas.width;
      const y = (i * 47 + timestamp / 18) % canvas.height;
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.save();
    ctx.translate(state.player.x, state.player.y);
    ctx.fillStyle = "#67c7ff";
    ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(13, 13); ctx.lineTo(0, 8); ctx.lineTo(-13, 13); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#ffcf70";
    state.bullets.forEach((bullet) => ctx.fillRect(bullet.x - 2, bullet.y - 6, 4, 12));
    ctx.fillStyle = "#ff8066";
    state.enemyBullets.forEach((bullet) => ctx.fillRect(bullet.x - 3, bullet.y - 6, 6, 12));
    state.enemies.forEach((enemy) => { ctx.fillStyle = "#d46cff"; ctx.fillRect(enemy.x - 12, enemy.y - 12, 24, 24); });
    if (state.boss) {
      ctx.fillStyle = "#ff526e";
      ctx.fillRect(state.boss.x - 50, state.boss.y - 25, 100, 50);
      ctx.fillStyle = "#ffd36b";
      ctx.fillRect(state.boss.x - 50, state.boss.y - 35, 100 * (state.boss.health / state.boss.maxHealth), 5);
    }
  }

  function airplaneLoop(timestamp) {
    if (state.phase === "running") {
      const delta = Math.min(.04, (timestamp - state.lastFrame) / 1000 || 0);
      state.lastFrame = timestamp;
      updateAirplane(delta, timestamp);
    } else {
      state.lastFrame = timestamp;
    }
    drawAirplane(timestamp);
    state.frameId = window.requestAnimationFrame(airplaneLoop);
  }

  function startAirplane() {
    if (state.phase === "running") return;
    if (state.phase === "gameover") resetAirplane();
    state.phase = "running";
    state.lastFrame = performance.now();
    setStatus("출격했습니다. 적의 공격을 피하세요.");
    canvas.focus();
  }

  function airKeyDown(event) {
    if (!document.activeElement?.closest("#airplane-game")) return;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "w", "a", "s", "d", "W", "A", "S", "D", " ", "Spacebar"].includes(event.key)) {
      event.preventDefault();
      keys.add(event.key.length === 1 ? event.key.toLowerCase() : event.key);
      if (event.key === " " || event.key === "Spacebar") fireAirplane();
      if (state.phase === "ready") startAirplane();
    }
  }

  function airKeyUp(event) { keys.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key); }
  document.addEventListener("keydown", airKeyDown);
  document.addEventListener("keyup", airKeyUp);
  document.querySelectorAll("[data-air-direction]").forEach((button) => {
    const direction = button.dataset.airDirection;
    button.addEventListener("pointerdown", () => { keys.add(direction === "left" ? "a" : direction === "right" ? "d" : direction === "up" ? "w" : "s"); if (state.phase === "ready") startAirplane(); });
    ["pointerup", "pointerleave"].forEach((eventName) => button.addEventListener(eventName, () => keys.delete(direction === "left" ? "a" : direction === "right" ? "d" : direction === "up" ? "w" : "s")));
  });
  document.querySelector("[data-air-fire]")?.addEventListener("pointerdown", () => { keys.add(" "); fireAirplane(); if (state.phase === "ready") startAirplane(); });
  document.querySelector("[data-air-fire]")?.addEventListener("pointerup", () => keys.delete(" "));
  startButton?.addEventListener("click", startAirplane);
  restartButton?.addEventListener("click", resetAirplane);
  resetAirplane();
  state.frameId = window.requestAnimationFrame(airplaneLoop);
  window.DHAirplaneGame = { getState: () => ({ phase: state.phase, score: state.score, health: state.health, boss: Boolean(state.boss) }), startAirplane, resetAirplane, fireAirplane };
})();
