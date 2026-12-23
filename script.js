const SIZE = 9;
const EMPTY = 0;
const BLACK = 1;
const WHITE = -1;
const KOMI = 6.5;

let board = [];
let turn = BLACK;
let captures = { 1: 0, "-1": 0 };
let passCount = 0;
let gameOver = false;
let mode = "pvp";
let difficulty = "normal";
let soundOn = true;
let lastMove = null;
let history = new Set();
let busy = false;

const boardElement = document.getElementById("board");
const statusElement = document.getElementById("status");
const turnElement = document.getElementById("turn");
const blackCapturesElement = document.getElementById("blackCaptures");
const whiteCapturesElement = document.getElementById("whiteCaptures");

const bgm = document.getElementById("bgm");
const stoneSound = document.getElementById("stoneSound");

const difficultySelect = document.getElementById("difficulty");

const hardConfirmArea = document.getElementById("hardConfirmArea");
const confirmHardBtn = document.getElementById("confirmHardBtn");
const cancelHardBtn = document.getElementById("cancelHardBtn");

let previousDifficulty = difficultySelect.value;


// =====================================
// 成就系統（稱號系統）
// =====================================

const ACHIEVEMENTS = [
  { id: "firstWin", name: "初次勝利", description: "第一次戰勝 CPU" },
  { id: "firstCapture", name: "初次提子", description: "第一次吃掉對手的棋子" },
  { id: "bigCapture", name: "大捕獲者", description: "一次吃掉 5 顆以上的棋子" },
  { id: "threeWins", name: "連勝之王", description: "連續戰勝 CPU 3 次" },
  { id: "hardWin", name: "地獄征服者", description: "戰勝 HARD 模式的 CPU" },
  { id: "fiftyCaptures", name: "策略大師", description: "在 CPU 對戰中累計提子 50 顆" },
  { id: "allAchievements", name: "圍棋新星", description: "獲得其他全部 6 個稱號" }
];

// 讀取已保存的成就資料
let achievementData = {
  unlocked: [],
  winStreak: 0,
  totalCaptures: 0
};

try {
  const saved = JSON.parse(localStorage.getItem("goAchievements"));

  if (saved) {
    achievementData = {
      unlocked: Array.isArray(saved.unlocked) ? saved.unlocked : [],
      winStreak: Number(saved.winStreak) || 0,
      totalCaptures: Number(saved.totalCaptures) || 0
    };
  }
} catch (error) {
  console.log("成就資料讀取失敗");
}

// 保存資料
function saveAchievements() {
  localStorage.setItem(
    "goAchievements",
    JSON.stringify(achievementData)
  );
}

// 建立成就按鈕和視窗
function setupAchievementUI() {
  const button = document.createElement("button");
  button.id = "achievementButton";
  button.textContent = "🏆 成就系統";

  const overlay = document.createElement("div");
  overlay.id = "achievementOverlay";
  overlay.className = "achievement-overlay hidden";

  overlay.innerHTML = `
    <div class="achievement-panel">
      <button id="closeAchievement">✕</button>
      <h2>🏆 成就系統</h2>
      <p id="achievementProgress"></p>
      <div id="achievementList"></div>
    </div>
  `;

  document.body.appendChild(button);
  document.body.appendChild(overlay);

  button.addEventListener("click", () => {
    renderAchievements();
    overlay.classList.remove("hidden");
  });

  document.getElementById("closeAchievement")
    .addEventListener("click", () => {
      overlay.classList.add("hidden");
    });

  overlay.addEventListener("click", e => {
    if (e.target === overlay) {
      overlay.classList.add("hidden");
    }
  });
}

// 更新稱號列表
function renderAchievements() {
  const list = document.getElementById("achievementList");
  const progress = document.getElementById("achievementProgress");

  const count = ACHIEVEMENTS.filter(item =>
  achievementData.unlocked.includes(item.id)
).length;

  progress.textContent = `已獲得 ${count} / ${ACHIEVEMENTS.length} 個稱號`;

  list.innerHTML = "";

  ACHIEVEMENTS.forEach(item => {
    const unlocked = achievementData.unlocked.includes(item.id);

    const card = document.createElement("div");
    card.className = unlocked
      ? "achievement-card unlocked"
      : "achievement-card locked";

    card.innerHTML = `
      <div class="achievement-icon">
        ${unlocked ? "🏆" : "🔒"}
      </div>
      <div class="achievement-info">
        <strong>${item.name}</strong>
        <p>${item.description}</p>
      </div>
      <span>${unlocked ? "已獲得" : "未解鎖"}</span>
    `;

    list.appendChild(card);
  });
}

// 顯示獲得稱號的通知
function showAchievementToast(name) {
  const toast = document.createElement("div");
  toast.className = "achievement-toast";
  toast.textContent = `🏆 獲得新稱號：${name}`;

  document.body.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 3000);
}

// 解鎖稱號
function unlockAchievement(id) {
  if (achievementData.unlocked.includes(id)) return;

  const achievement = ACHIEVEMENTS.find(item => item.id === id);

  if (!achievement) return;

  achievementData.unlocked.push(id);

  saveAchievements();
  showAchievementToast(achievement.name);

  // 獲得其他六個稱號後，解鎖最終稱號
  const otherCount = ACHIEVEMENTS
    .filter(item => item.id !== "allAchievements")
    .filter(item => achievementData.unlocked.includes(item.id))
    .length;

  if (otherCount === 6) {
    unlockAchievement("allAchievements");
  }
}


function createBoard() {
  return Array.from({ length: SIZE }, () => Array(SIZE).fill(EMPTY));
}

function boardKey(b) {
  return b.flat().join(",");
}

function cloneBoard(b) {
  return b.map(row => [...row]);
}

function inside(r, c) {
  return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

function neighbors(r, c) {
  return [
    [r - 1, c],
    [r + 1, c],
    [r, c - 1],
    [r, c + 1]
  ].filter(([nr, nc]) => inside(nr, nc));
}

// 取得棋子的連接群組與氣
function getGroup(b, r, c) {
  const color = b[r][c];

  if (color === EMPTY) {
    return { stones: [], liberties: new Set() };
  }

  const stones = [];
  const liberties = new Set();
  const visited = new Set();
  const stack = [[r, c]];

  while (stack.length) {
    const [cr, cc] = stack.pop();
    const key = `${cr},${cc}`;

    if (visited.has(key)) continue;
    visited.add(key);

    stones.push([cr, cc]);

    for (const [nr, nc] of neighbors(cr, cc)) {
      if (b[nr][nc] === EMPTY) {
        liberties.add(`${nr},${nc}`);
      } else if (b[nr][nc] === color) {
        const nextKey = `${nr},${nc}`;
        if (!visited.has(nextKey)) {
          stack.push([nr, nc]);
        }
      }
    }
  }

  return { stones, liberties };
}

// 嘗試下棋
function simulateMove(b, r, c, color) {
  if (!inside(r, c) || b[r][c] !== EMPTY) {
    return null;
  }

  const next = cloneBoard(b);
  next[r][c] = color;

  let captured = 0;
  const checked = new Set();

  // 檢查對手是否沒有氣
  for (const [nr, nc] of neighbors(r, c)) {
    if (next[nr][nc] !== -color) continue;

    const key = `${nr},${nc}`;
    if (checked.has(key)) continue;

    const group = getGroup(next, nr, nc);

    group.stones.forEach(([gr, gc]) => {
      checked.add(`${gr},${gc}`);
    });

    if (group.liberties.size === 0) {
      captured += group.stones.length;

      for (const [gr, gc] of group.stones) {
        next[gr][gc] = EMPTY;
      }
    }
  }

  // 禁止自殺
  const ownGroup = getGroup(next, r, c);

  if (ownGroup.liberties.size === 0) {
    return null;
  }

  // 禁止重複出現以前的盤面
  if (history.has(boardKey(next))) {
    return null;
  }

  return { board: next, captured };
}

// 繪製棋盤
function renderBoard() {
  boardElement.innerHTML = "";

  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const cell = document.createElement("div");
      cell.className = "cell";

      if (board[r][c] !== EMPTY) {
        cell.classList.add("occupied");

        const stone = document.createElement("div");
        stone.className = "stone " +
          (board[r][c] === BLACK ? "black" : "white");

        cell.appendChild(stone);
      }

      if (
        lastMove &&
        lastMove[0] === r &&
        lastMove[1] === c
      ) {
        cell.classList.add("last");

        const marker = document.createElement("div");
        marker.className = "last-marker";
        cell.appendChild(marker);
      }

      cell.addEventListener("click", () => {
        playerMove(r, c);
      });

      boardElement.appendChild(cell);
    }
  }

  updateInfo();
}

function updateInfo() {
  turnElement.textContent = turn === BLACK ? "黑棋" : "白棋";

  blackCapturesElement.textContent = captures[BLACK];
  whiteCapturesElement.textContent = captures[WHITE];
}

// 玩家下棋
function playerMove(r, c) {
  if (gameOver || busy) return;

  if (mode === "cpu" && turn === WHITE) return;

  makeMove(r, c);
}

function makeMove(r, c) {
  const result = simulateMove(board, r, c, turn);

  if (!result) {
    statusElement.textContent = "不能在這個位置下棋！";
    return false;
  }

  board = result.board;
  captures[turn] += result.captured;


  // CPU對戰中的玩家提子成就
  if (mode === "cpu" && turn === BLACK && result.captured > 0) {

    achievementData.totalCaptures += result.captured;

    // 第一次提子
    unlockAchievement("firstCapture");

    // 一次提子5顆以上
    if (result.captured >= 5) {
      unlockAchievement("bigCapture");
    }

    // 累計提子50顆
    if (achievementData.totalCaptures >= 50) {
      unlockAchievement("fiftyCaptures");
    }

    saveAchievements();
  }


  lastMove = [r, c];
  passCount = 0;

  playStoneSound();

  turn = -turn;

  history.add(boardKey(board));

  renderBoard();

  statusElement.textContent =
    turn === BLACK ? "黑棋請下棋" : "白棋請下棋";

  if (mode === "cpu" && turn === WHITE && !gameOver) {
    setTimeout(cpuMove, 450);
  }

  return true;
}

// Pass
function passMove(fromCPU = false) {
  if (gameOver || busy) return;

  if (mode === "cpu" && turn === WHITE && !fromCPU) return;

  passCount++;

  lastMove = null;

  if (passCount >= 2) {
    finishGame();
    return;
  }

  turn = -turn;
  renderBoard();

  statusElement.textContent =
    (turn === BLACK ? "黑棋" : "白棋") + " Passしました";

  if (mode === "cpu" && turn === WHITE) {
    setTimeout(cpuMove, 450);
  }
}

// CPU候補の評価
function evaluateMove(b, r, c, color, captured) {
  const result = simulateMove(b, r, c, color);

  if (!result) return -Infinity;

  const next = result.board;

  let score = captured * 18;

  const own = getGroup(next, r, c);

  // 氣が多いほど少し有利
  score += Math.min(own.liberties.size, 5) * 2;

  // 中央付近を少し優先
  const centerDistance =
    Math.abs(r - 4) + Math.abs(c - 4);

  score += (8 - centerDistance) * 0.8;

  // 周囲の敵・味方の石を評価
  for (const [nr, nc] of neighbors(r, c)) {
    if (next[nr][nc] === -color) {
      const enemy = getGroup(next, nr, nc);

      if (enemy.liberties.size === 1) {
        score += 7;
      }
    }

    if (next[nr][nc] === color) {
      score += 1.5;
    }
  }

  // 自分の石の連結と相手への接近を評価
  if (difficulty !== "easy") {
    for (let nr = 0; nr < SIZE; nr++) {
      for (let nc = 0; nc < SIZE; nc++) {
        if (next[nr][nc] !== -color) continue;

        const distance = Math.abs(nr - r) + Math.abs(nc - c);

        if (distance === 2) {
          score += 1.5;
        }
      }
    }
  }

  // 難易度による調整
  if (difficulty === "easy") {
    score += Math.random() * 12;
  } else if (difficulty === "normal") {
    score += Math.random() * 5;
  } else {
    score += Math.random() * 1.5;
  }

  return score;
}

// CPUの着手
function cpuMove() {
  if (gameOver || mode !== "cpu" || turn !== WHITE) return;

  busy = true;
  statusElement.textContent = "CPU思考中...";

  setTimeout(() => {
    if (gameOver || turn !== WHITE) {
      busy = false;
      return;
    }

    let candidates = [];

    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        if (board[r][c] !== EMPTY) continue;

        const result = simulateMove(board, r, c, WHITE);

        if (!result) continue;

        const score = evaluateMove(
          board, r, c, WHITE, result.captured
        );

        candidates.push({ r, c, score });
      }
    }

    if (candidates.length === 0) {
      busy = false;
      passMove(true);
      return;
    }

    candidates.sort((a, b) => b.score - a.score);

    let selected;

    if (difficulty === "easy") {
      const top = candidates.slice(
        0,
        Math.min(5, candidates.length)
      );
      selected = top[Math.floor(Math.random() * top.length)];
    } else if (difficulty === "normal") {
      const top = candidates.slice(
        0,
        Math.min(3, candidates.length)
      );
      selected = top[Math.floor(Math.random() * top.length)];
    } else {
      selected = candidates[0];
    }

    busy = false;
    makeMove(selected.r, selected.c);

  }, 500);
}

// 計算地盤
function calculateScore() {
  const visited = new Set();

  let blackScore = 0;
  let whiteScore = 0;

  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] === BLACK) {
        blackScore++;
        continue;
      }

      if (board[r][c] === WHITE) {
        whiteScore++;
        continue;
      }

      const key = `${r},${c}`;

      if (visited.has(key)) continue;

      const region = [];
      const borders = new Set();
      const stack = [[r, c]];

      visited.add(key);

      while (stack.length) {
        const [cr, cc] = stack.pop();
        region.push([cr, cc]);

        for (const [nr, nc] of neighbors(cr, cc)) {
          const nextKey = `${nr},${nc}`;

          if (board[nr][nc] === EMPTY) {
            if (!visited.has(nextKey)) {
              visited.add(nextKey);
              stack.push([nr, nc]);
            }
          } else {
            borders.add(board[nr][nc]);
          }
        }
      }

      if (borders.size === 1) {
        if (borders.has(BLACK)) {
          blackScore += region.length;
        } else if (borders.has(WHITE)) {
          whiteScore += region.length;
        }
      }
    }
  }

  whiteScore += KOMI;

  return { blackScore, whiteScore };
}

function finishGame() {
    gameOver = true;
    busy = false;

    const result = calculateScore();

    // CPU對戰成就判定
    if (mode === "cpu") {

        // 玩家黑棋獲勝
        if (result.blackScore > result.whiteScore) {

            unlockAchievement("firstWin");

            achievementData.winStreak++;

            if (achievementData.winStreak >= 3) {
                unlockAchievement("threeWins");
            }

            if (difficulty === "hard") {
                unlockAchievement("hardWin");
            }

        } else {
            achievementData.winStreak = 0;
        }

        saveAchievements();
    }

    // 勝者判定
    let winner = "";

    if (result.blackScore > result.whiteScore) {
        winner = "黑棋獲勝！";
    } else if (result.blackScore < result.whiteScore) {
        winner = "白棋獲勝！";
    } else {
        winner = "平手！";
    }

    // 顯示結果
    document.getElementById("resultWinner").textContent = winner;

    document.getElementById("resultBlack").textContent =
        `黑棋：${result.blackScore} 分`;

    document.getElementById("resultWhite").textContent =
        `白棋：${result.whiteScore} 分`;

    document.getElementById("resultOverlay").classList.remove("hidden");

    renderBoard();
}

// 音效
function playStoneSound() {
  if (!soundOn) return;

  stoneSound.currentTime = 0;
  stoneSound.play().catch(() => {});
}

// 重新開始
function restartGame() {
  board = createBoard();
  turn = BLACK;
  captures = { 1: 0, "-1": 0 };
  passCount = 0;
  gameOver = false;
  busy = false;
  lastMove = null;
  history = new Set();

  history.add(boardKey(board));

  statusElement.textContent = "黑棋先行";

  renderBoard();
}

// 模式切換
document.getElementById("mode").addEventListener("change", e => {
  mode = e.target.value;

  document.getElementById("difficultyBox").style.display =
    mode === "cpu" ? "flex" : "none";

  if (mode !== "cpu") {
    document.body.classList.remove("theme-hard");
  } else if (difficulty === "hard") {
    document.body.classList.add("theme-hard");
  }

  restartGame();
});


// 難易度切換
difficultySelect.addEventListener("change", () => {
  const selected = difficultySelect.value;

  if (selected === "hard") {
    // 暫時恢復原本難度
    difficultySelect.value = previousDifficulty;

    // 顯示確認視窗
    hardConfirmArea.classList.remove("hidden");
  } else {
    difficulty = selected;
    previousDifficulty = selected;

    document.body.classList.remove("theme-hard");

    restartGame();
  }
});

// 接受挑戰
confirmHardBtn.addEventListener("click", () => {
  difficulty = "hard";
  difficultySelect.value = "hard";
  previousDifficulty = "hard";

  document.body.classList.add("theme-hard");

  hardConfirmArea.classList.add("hidden");

  restartGame();
});

// 取消挑戰
cancelHardBtn.addEventListener("click", () => {
  difficultySelect.value = previousDifficulty;

  hardConfirmArea.classList.add("hidden");
});


document.getElementById("restart").addEventListener(
  "click", restartGame
);

document.getElementById("pass").addEventListener(
  "click", passMove
);

// 音效切換
document.getElementById("sound").addEventListener("click", () => {
  soundOn = !soundOn;

  document.getElementById("sound").textContent =
    soundOn ? "音效：ON" : "音效：OFF";

  if (!soundOn) {
    bgm.pause();
  } else {
    bgm.play().catch(() => {});
  }
});

// 第一次互動後播放BGM
document.addEventListener("pointerdown", () => {
  if (soundOn && bgm.paused) {
    bgm.play().catch(() => {});
  }
}, { once: true });

// 初始化
document.getElementById("difficultyBox").style.display = "none";

// 初始化成就系統
setupAchievementUI();
renderAchievements();

restartGame();

document.getElementById("resultRestart").addEventListener("click", () => {
    document.getElementById("resultOverlay").classList.add("hidden");
    restartGame();
});