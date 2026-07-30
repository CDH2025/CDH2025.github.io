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
  const STEP_MS = 140;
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

  function drawCell(cell, color, radius = 3) {
    const x = cell.x * CELL;
    const y = cell.y * CELL;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x + 2, y + 2, CELL - 4, CELL - 4, radius);
    ctx.fill();
  }

  function draw() {
    ctx.fillStyle = "#091a31";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "rgba(103, 199, 255, .08)";
    for (let i = 1; i < GRID; i += 1) {
      ctx.beginPath(); ctx.moveTo(i * CELL, 0); ctx.lineTo(i * CELL, canvas.height); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * CELL); ctx.lineTo(canvas.width, i * CELL); ctx.stroke();
    }
    drawCell(state.food, "#ffcf70", 8);
    state.enemies.forEach((enemy) => {
      const centerX = enemy.x * CELL + CELL / 2;
      const centerY = enemy.y * CELL + CELL / 2;
      ctx.fillStyle = enemy.exploding ? "#ff8066" : "#b276ff";
      ctx.beginPath();
      ctx.arc(centerX, centerY, enemy.exploding ? CELL * .7 : CELL * .34, 0, Math.PI * 2);
      ctx.fill();
      if (enemy.exploding) {
        ctx.strokeStyle = "#ffd36b";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    });
    state.snake.forEach((segment, index) => drawCell(segment, index === 0 ? "#67c7ff" : "#2f80c4", 5));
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
    const name = keyDirections[event.key];
    if (!name) return;
    event.preventDefault();
    setDirection(name);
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
  window.DHGame = { getState: () => ({ ...state, snake: state.snake.map((segment) => ({ ...segment })), enemies: state.enemies.map((enemy) => ({ ...enemy })) }), startGame, togglePause, resetState, explodeEnemies };
})();
