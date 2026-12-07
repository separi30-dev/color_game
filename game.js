(() => {
  'use strict';

  const TOTAL_ROUNDS = 10;
  const RANKING_STORAGE_KEY = 'four_color_puzzle_rankings_v1';

  const COLORS = {
    1: { name: '빨강', short: '빨' },
    2: { name: '노랑', short: '노' },
    3: { name: '초록', short: '초' },
    4: { name: '파랑', short: '파' }
  };

  const state = {
    size: 4,
    currentRound: 1,
    solution: [],
    initialPuzzle: [],
    board: [],
    wrongCells: new Set(),
    activeColor: null,
    selectedCell: null,
    hoveredCell: null,
    hintCell: null,
    roundMistakes: 0,
    totalMistakes: 0,
    accumulatedMs: 0,
    roundElapsedBeforePauseMs: 0,
    roundStartedAtMs: null,
    timerId: null,
    isRoundCompleted: false,
    isChallengeCompleted: false,
    rankSubmitted: false,
    lastSavedRecordId: null,
    activeRankSize: 4,
    clearConfirmPending: false,
    clearConfirmTimerId: null
  };

  const gridBoard = document.getElementById('grid-board');
  const roundDisplayEl = document.getElementById('round-display');
  const roundDotsEl = document.getElementById('round-dots');
  const remainingEl = document.getElementById('remaining-count');
  const mistakeEl = document.getElementById('mistake-count');
  const mistakePill = mistakeEl.closest('.stat-mistakes');
  const timerEl = document.getElementById('timer-display');
  const statusBanner = document.getElementById('status-banner');
  const statusIcon = document.getElementById('status-icon');
  const statusText = document.getElementById('status-text');

  const victoryOverlay = document.getElementById('victory-overlay');
  const victoryEmojiEl = document.getElementById('victory-emoji');
  const victoryTitleEl = document.getElementById('victory-title');
  const victorySummaryEl = document.getElementById('victory-summary');
  const finalTimeEl = document.getElementById('final-time');
  const finalMistakesEl = document.getElementById('final-mistakes');
  const nameEntryForm = document.getElementById('name-entry-form');
  const playerNameInput = document.getElementById('player-name-input');
  const nameErrorEl = document.getElementById('name-error');
  const rankResultBox = document.getElementById('rank-result-box');
  const nextRoundBtn = document.getElementById('next-round-btn');
  const viewRankingBtn = document.getElementById('view-ranking-btn');
  const victoryNewBtn = document.getElementById('victory-new-btn');
  const leaderboardSection = document.querySelector('.leaderboard-section');

  const diffButtons = Array.from(document.querySelectorAll('.diff-btn'));
  const colorButtons = Array.from(document.querySelectorAll('.color-btn'));
  const hintBtn = document.getElementById('hint-btn');
  const restartBtn = document.getElementById('restart-btn');
  const newGameBtn = document.getElementById('new-game-btn');

  const rankTabButtons = Array.from(document.querySelectorAll('.rank-tab-btn'));
  const rankingTable = document.getElementById('ranking-table');
  const rankingTbody = document.getElementById('ranking-tbody');
  const rankingEmptyEl = document.getElementById('ranking-empty');
  const clearRankBtn = document.getElementById('clear-rank-btn');

  function getNeighbors(index, size) {
    const r = Math.floor(index / size);
    const c = index % size;
    const neighbors = [];
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
          neighbors.push(nr * size + nc);
        }
      }
    }
    return neighbors;
  }

  function shuffleArray(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function fillRandomSolution(size) {
    const total = size * size;
    const grid = new Array(total).fill(0);
    const neighborCache = Array.from({ length: total }, (_, idx) => getNeighbors(idx, size));

    function backtrack(idx) {
      if (idx === total) return true;
      const candidates = shuffleArray([1, 2, 3, 4]);
      const neighbors = neighborCache[idx];
      for (const color of candidates) {
        let valid = true;
        for (const nIdx of neighbors) {
          if (grid[nIdx] === color) {
            valid = false;
            break;
          }
        }
        if (valid) {
          grid[idx] = color;
          if (backtrack(idx + 1)) return true;
          grid[idx] = 0;
        }
      }
      return false;
    }

    backtrack(0);
    return grid;
  }

  function canSolveLogically(size, puzzle) {
    const total = size * size;
    const g = puzzle.slice();
    const neighborCache = Array.from({ length: total }, (_, idx) => getNeighbors(idx, size));

    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < total; i++) {
        if (g[i] !== 0) continue;
        let usedMask = 0;
        for (const nIdx of neighborCache[i]) {
          if (g[nIdx] !== 0) {
            usedMask |= (1 << g[nIdx]);
          }
        }
        let availCount = 0;
        let onlyColor = 0;
        for (let col = 1; col <= 4; col++) {
          if ((usedMask & (1 << col)) === 0) {
            availCount++;
            onlyColor = col;
          }
        }
        if (availCount === 0) return false;
        if (availCount === 1) {
          g[i] = onlyColor;
          changed = true;
        }
      }
    }

    return g.every((v) => v !== 0);
  }

  function generatePuzzle(size) {
    const solution = fillRandomSolution(size);
    const puzzle = solution.slice();
    const order = shuffleArray(Array.from({ length: size * size }, (_, i) => i));

    for (const pos of order) {
      const saved = puzzle[pos];
      puzzle[pos] = 0;
      if (!canSolveLogically(size, puzzle)) {
        puzzle[pos] = saved;
      }
    }

    return { size, solution, initialPuzzle: puzzle };
  }

  function formatTimeCompact(ms) {
    const totalSeconds = Math.floor(Math.max(0, ms) / 1000);
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function formatTimePrecise(ms) {
    const safeMs = Math.max(0, ms);
    const tenths = Math.floor(safeMs / 100);
    const totalSeconds = Math.floor(tenths / 10);
    const remTenths = tenths % 10;
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${remTenths}`;
  }

  function formatRecordDate(isoString) {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return '-';
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hours = String(d.getHours()).padStart(2, '0');
    const mins = String(d.getMinutes()).padStart(2, '0');
    return `${month}.${day} ${hours}:${mins}`;
  }

  function getTotalElapsedMs() {
    if (state.roundStartedAtMs !== null) {
      return state.accumulatedMs + (Date.now() - state.roundStartedAtMs);
    }
    return state.accumulatedMs;
  }

  function stopTimerInterval() {
    if (state.timerId !== null) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
  }

  function updateTimerDisplay() {
    timerEl.textContent = formatTimeCompact(getTotalElapsedMs());
  }

  function startRoundTimer() {
    stopTimerInterval();
    state.roundStartedAtMs = Date.now();
    updateTimerDisplay();
    state.timerId = setInterval(() => {
      if (!state.isRoundCompleted && !state.isChallengeCompleted) {
        updateTimerDisplay();
      }
    }, 200);
  }

  function pauseTimer() {
    if (state.roundStartedAtMs !== null) {
      const delta = Date.now() - state.roundStartedAtMs;
      state.accumulatedMs += delta;
      state.roundElapsedBeforePauseMs += delta;
      state.roundStartedAtMs = null;
    }
    stopTimerInterval();
    updateTimerDisplay();
  }

  function setStatus(type, icon, message) {
    statusBanner.className = `status-banner ${type}`;
    statusIcon.textContent = icon;
    statusText.textContent = message;
  }

  function updatePaletteUI() {
    for (const btn of colorButtons) {
      const color = Number(btn.dataset.color);
      const isActive = state.activeColor === color;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    }
  }

  function renderRoundProgress() {
    roundDisplayEl.textContent = `${state.currentRound} / ${TOTAL_ROUNDS} 회`;
    roundDotsEl.innerHTML = '';
    for (let i = 1; i <= TOTAL_ROUNDS; i++) {
      const dot = document.createElement('span');
      dot.className = 'round-dot';
      if (state.isChallengeCompleted || i < state.currentRound || (i === state.currentRound && state.isRoundCompleted)) {
        dot.classList.add('done');
      } else if (i === state.currentRound) {
        dot.classList.add('current');
      }
      dot.title = `${i}라운드`;
      roundDotsEl.appendChild(dot);
    }
  }

  function updateStatsUI() {
    let remaining = 0;
    for (let i = 0; i < state.board.length; i++) {
      if (state.board[i] !== state.solution[i]) {
        remaining++;
      }
    }
    remainingEl.textContent = String(remaining);
    mistakeEl.textContent = String(state.totalMistakes);
    mistakePill.classList.toggle('has-mistakes', state.totalMistakes > 0);
  }

  function loadRankings() {
    try {
      const raw = localStorage.getItem(RANKING_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveRankings(records) {
    try {
      localStorage.setItem(RANKING_STORAGE_KEY, JSON.stringify(records));
    } catch {
      // Ignore storage quota or restricted context errors
    }
  }

  function sortRankings(records) {
    return records.slice().sort((a, b) => {
      if (a.timeMs !== b.timeMs) return a.timeMs - b.timeMs;
      if (a.mistakes !== b.mistakes) return a.mistakes - b.mistakes;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });
  }

  function getRankingsBySize(size) {
    const all = loadRankings().filter((item) => Number(item.size) === Number(size));
    return sortRankings(all);
  }

  function addRankingRecord(name, size, timeMs, mistakes) {
    const all = loadRankings();
    const record = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      size: Number(size),
      name,
      timeMs,
      mistakes,
      createdAt: new Date().toISOString()
    };
    all.push(record);
    saveRankings(all);

    const sorted = getRankingsBySize(size);
    const rank = sorted.findIndex((item) => item.id === record.id) + 1;
    return { record, rank };
  }

  function renderLeaderboard(size = state.activeRankSize) {
    state.activeRankSize = Number(size);
    for (const tab of rankTabButtons) {
      const tabSize = Number(tab.dataset.rankSize);
      const active = tabSize === state.activeRankSize;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
    }

    const records = getRankingsBySize(state.activeRankSize).slice(0, 20);
    rankingTbody.innerHTML = '';

    if (records.length === 0) {
      rankingTable.classList.add('hidden');
      rankingEmptyEl.classList.remove('hidden');
      return;
    }

    rankingTable.classList.remove('hidden');
    rankingEmptyEl.classList.add('hidden');

    records.forEach((entry, idx) => {
      const tr = document.createElement('tr');
      if (entry.id === state.lastSavedRecordId) {
        tr.classList.add('row-highlight');
      }

      const rankTd = document.createElement('td');
      const rankNum = idx + 1;
      if (rankNum === 1) rankTd.textContent = '🥇 1';
      else if (rankNum === 2) rankTd.textContent = '🥈 2';
      else if (rankNum === 3) rankTd.textContent = '🥉 3';
      else rankTd.textContent = String(rankNum);

      const nameTd = document.createElement('td');
      nameTd.className = 'col-name';
      nameTd.textContent = entry.name;
      if (entry.id === state.lastSavedRecordId) {
        const tag = document.createElement('span');
        tag.className = 'my-tag';
        tag.textContent = '내 기록';
        nameTd.appendChild(tag);
      }

      const timeTd = document.createElement('td');
      timeTd.className = 'col-time';
      timeTd.textContent = formatTimePrecise(entry.timeMs);

      const mistakesTd = document.createElement('td');
      mistakesTd.className = `col-mistakes ${entry.mistakes === 0 ? 'zero' : 'nonzero'}`;
      mistakesTd.textContent = `${entry.mistakes}회`;

      const dateTd = document.createElement('td');
      dateTd.className = 'col-date';
      dateTd.textContent = formatRecordDate(entry.createdAt);

      tr.appendChild(rankTd);
      tr.appendChild(nameTd);
      tr.appendChild(timeTd);
      tr.appendChild(mistakesTd);
      tr.appendChild(dateTd);
      rankingTbody.appendChild(tr);
    });
  }

  function resetClearConfirm() {
    state.clearConfirmPending = false;
    if (state.clearConfirmTimerId !== null) {
      clearTimeout(state.clearConfirmTimerId);
      state.clearConfirmTimerId = null;
    }
    clearRankBtn.textContent = '기록 비우기';
  }

  function handleClearRankings() {
    const currentRecords = getRankingsBySize(state.activeRankSize);
    if (currentRecords.length === 0) return;

    if (!state.clearConfirmPending) {
      state.clearConfirmPending = true;
      clearRankBtn.textContent = '정말 삭제할까요?';
      state.clearConfirmTimerId = setTimeout(resetClearConfirm, 3500);
      return;
    }

    const remaining = loadRankings().filter(
      (item) => Number(item.size) !== Number(state.activeRankSize)
    );
    saveRankings(remaining);
    state.lastSavedRecordId = null;
    resetClearConfirm();
    renderLeaderboard(state.activeRankSize);
    setStatus('info', '🗑️', `${state.activeRankSize}×${state.activeRankSize} 순위표 기록을 비웠습니다.`);
  }

  function getHighlightedNeighbors() {
    const focusCell = state.hoveredCell ?? state.selectedCell;
    if (focusCell === null) return new Set();
    return new Set(getNeighbors(focusCell, state.size));
  }

  function renderBoard() {
    const { size, board, initialPuzzle, wrongCells, selectedCell, hintCell } = state;
    gridBoard.style.gridTemplateColumns = `repeat(${size}, 1fr)`;
    gridBoard.style.gridTemplateRows = `repeat(${size}, 1fr)`;
    const neighborSet = getHighlightedNeighbors();

    if (gridBoard.childElementCount !== size * size) {
      gridBoard.innerHTML = '';
      for (let i = 0; i < size * size; i++) {
        const cellBtn = document.createElement('button');
        cellBtn.type = 'button';
        cellBtn.className = 'cell';
        cellBtn.dataset.index = String(i);
        cellBtn.setAttribute('role', 'gridcell');

        const r = Math.floor(i / size) + 1;
        const c = (i % size) + 1;
        cellBtn.setAttribute('aria-label', `${r}행 ${c}열`);

        cellBtn.addEventListener('click', () => handleCellClick(i));
        cellBtn.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          handleRightClick(i);
        });
        cellBtn.addEventListener('mouseenter', () => {
          state.hoveredCell = i;
          refreshNeighborHighlights();
        });
        cellBtn.addEventListener('mouseleave', () => {
          if (state.hoveredCell === i) {
            state.hoveredCell = null;
            refreshNeighborHighlights();
          }
        });

        gridBoard.appendChild(cellBtn);
      }
    }

    const cells = gridBoard.children;
    for (let i = 0; i < cells.length; i++) {
      const cellEl = cells[i];
      const color = board[i];
      const isGiven = initialPuzzle[i] !== 0;
      const isWrong = wrongCells.has(i);
      const isSelected = selectedCell === i;
      const isHint = hintCell === i;
      const isNeighbor = neighborSet.has(i);

      cellEl.className = 'cell';
      if (isGiven) cellEl.classList.add('given');
      if (isWrong) cellEl.classList.add('wrong');
      if (isSelected) cellEl.classList.add('selected');
      if (isHint) cellEl.classList.add('hint-target');
      if (isNeighbor) cellEl.classList.add('neighbor-highlight');

      if (color !== 0) {
        cellEl.dataset.color = String(color);
      } else {
        delete cellEl.dataset.color;
      }

      cellEl.innerHTML = '';
      if (color !== 0) {
        const label = document.createElement('span');
        label.className = 'cell-label';
        label.textContent = COLORS[color].short;
        cellEl.appendChild(label);
      }
      if (isGiven) {
        const dot = document.createElement('span');
        dot.className = 'given-dot';
        dot.setAttribute('aria-hidden', 'true');
        cellEl.appendChild(dot);
      }
      if (isWrong) {
        const badge = document.createElement('span');
        badge.className = 'wrong-badge';
        badge.textContent = '✕';
        badge.setAttribute('aria-hidden', 'true');
        cellEl.appendChild(badge);
      }
    }
  }

  function refreshNeighborHighlights() {
    const neighborSet = getHighlightedNeighbors();
    const cells = gridBoard.children;
    for (let i = 0; i < cells.length; i++) {
      cells[i].classList.toggle('neighbor-highlight', neighborSet.has(i));
    }
  }

  function flashConflictingNeighbors(indices) {
    for (const idx of indices) {
      const cellEl = gridBoard.children[idx];
      if (!cellEl) continue;
      cellEl.classList.remove('conflict-flash');
      void cellEl.offsetWidth;
      cellEl.classList.add('conflict-flash');
    }
  }

  function showRoundClearOverlay(roundTimeMs, totalTimeMs) {
    victoryEmojiEl.textContent = '🎯';
    victoryTitleEl.textContent = `${state.currentRound} / ${TOTAL_ROUNDS} 라운드 완료!`;
    victorySummaryEl.textContent = `이번 판 ${formatTimePrecise(roundTimeMs)} · 틀림 ${state.roundMistakes}회`;
    finalTimeEl.textContent = formatTimePrecise(totalTimeMs);
    finalMistakesEl.textContent = `${state.totalMistakes}회`;

    nameEntryForm.classList.add('hidden');
    nameErrorEl.classList.add('hidden');
    rankResultBox.classList.add('hidden');

    nextRoundBtn.classList.remove('hidden');
    nextRoundBtn.textContent = `다음 라운드 (${state.currentRound + 1}/${TOTAL_ROUNDS}) →`;
    viewRankingBtn.classList.add('hidden');
    victoryNewBtn.textContent = '10회 처음부터 다시';

    victoryOverlay.classList.remove('hidden');
  }

  function showChallengeCompleteOverlay(totalTimeMs) {
    victoryEmojiEl.textContent = '🏆';
    victoryTitleEl.textContent = '10회 챌린지 완료!';
    victorySummaryEl.textContent = `${state.size}×${state.size} 퍼즐 10회를 모두 풀어냈어요!`;
    finalTimeEl.textContent = formatTimePrecise(totalTimeMs);
    finalMistakesEl.textContent = `${state.totalMistakes}회`;

    nextRoundBtn.classList.add('hidden');
    viewRankingBtn.classList.add('hidden');
    rankResultBox.classList.add('hidden');
    nameErrorEl.classList.add('hidden');
    nameEntryForm.classList.remove('hidden');
    playerNameInput.value = '';
    victoryNewBtn.textContent = '새 10회 도전 시작';

    victoryOverlay.classList.remove('hidden');
    setTimeout(() => playerNameInput.focus(), 50);
  }

  function applyColorToCell(index, color) {
    if (state.isRoundCompleted || state.isChallengeCompleted) return;
    if (state.initialPuzzle[index] !== 0) {
      setStatus('info', '🔒', '처음 주어진 힌트 칸은 바꿀 수 없어요.');
      return;
    }

    state.hintCell = null;
    const r = Math.floor(index / state.size) + 1;
    const c = (index % state.size) + 1;

    if (color === 0) {
      if (state.board[index] === 0) return;
      state.board[index] = 0;
      state.wrongCells.delete(index);
      renderBoard();
      updateStatsUI();
      setStatus('info', '🧹', `${r}행 ${c}열의 색을 지웠습니다.`);
      return;
    }

    const previousColor = state.board[index];
    state.board[index] = color;

    if (color !== state.solution[index]) {
      if (previousColor !== color) {
        state.roundMistakes += 1;
        state.totalMistakes += 1;
      }
      state.wrongCells.add(index);

      const conflicts = getNeighbors(index, state.size).filter(
        (nIdx) => state.board[nIdx] === color
      );

      renderBoard();
      updateStatsUI();

      // Re-trigger shake animation cleanly on repeated wrong input
      const cellEl = gridBoard.children[index];
      if (cellEl) {
        cellEl.classList.remove('wrong');
        void cellEl.offsetWidth;
        cellEl.classList.add('wrong');
      }

      if (conflicts.length > 0) {
        flashConflictingNeighbors(conflicts);
        setStatus(
          'error',
          '❌',
          `틀렸습니다! (${r}행 ${c}열) 이웃한 칸과 같은 ${COLORS[color].name}은 칠할 수 없어요.`
        );
      } else {
        setStatus(
          'error',
          '❌',
          `틀렸습니다! (${r}행 ${c}열) ${COLORS[color].name}은(는) 이 칸의 정답이 아니에요. 다른 색을 유추해 보세요.`
        );
      }
      return;
    }

    // Correct color!
    state.wrongCells.delete(index);
    renderBoard();
    updateStatsUI();

    if (checkVictory()) {
      pauseTimer();
      state.isRoundCompleted = true;
      const totalMs = state.accumulatedMs;
      const roundMs = state.roundElapsedBeforePauseMs;

      if (state.currentRound >= TOTAL_ROUNDS) {
        state.isChallengeCompleted = true;
        renderRoundProgress();
        showChallengeCompleteOverlay(totalMs);
        setStatus('success', '🏆', '10회 모두 완료! 이름을 입력해 순위에 기록해 보세요.');
      } else {
        renderRoundProgress();
        showRoundClearOverlay(roundMs, totalMs);
        setStatus('success', '🎉', `${state.currentRound}라운드 정답! 다음 라운드로 이어가세요.`);
      }
    } else {
      setStatus('success', '✅', `${r}행 ${c}열에 ${COLORS[color].name}을(를) 정확히 칠했어요!`);
    }
  }

  function checkVictory() {
    for (let i = 0; i < state.board.length; i++) {
      if (state.board[i] !== state.solution[i]) return false;
    }
    return state.wrongCells.size === 0;
  }

  function handleCellClick(index) {
    if (state.isRoundCompleted || state.isChallengeCompleted) return;

    if (state.initialPuzzle[index] !== 0) {
      state.selectedCell = null;
      renderBoard();
      setStatus('info', '🔒', '처음 주어진 힌트 칸은 고정되어 있어요.');
      return;
    }

    if (state.activeColor !== null) {
      if (state.activeColor !== 0 && state.board[index] === state.activeColor) {
        applyColorToCell(index, 0);
      } else {
        applyColorToCell(index, state.activeColor);
      }
      state.selectedCell = null;
      return;
    }

    state.selectedCell = state.selectedCell === index ? null : index;
    renderBoard();
    if (state.selectedCell !== null) {
      const r = Math.floor(index / state.size) + 1;
      const c = (index % state.size) + 1;
      setStatus('info', '🎨', `${r}행 ${c}열이 선택되었습니다. 아래에서 칠할 색을 골라 주세요.`);
    }
  }

  function handleRightClick(index) {
    if (state.isRoundCompleted || state.isChallengeCompleted) return;
    if (state.initialPuzzle[index] !== 0) return;
    applyColorToCell(index, 0);
  }

  function handleColorSelect(color) {
    if (state.isRoundCompleted || state.isChallengeCompleted) return;

    if (state.selectedCell !== null) {
      const target = state.selectedCell;
      state.selectedCell = null;
      applyColorToCell(target, color);
      return;
    }

    state.activeColor = state.activeColor === color ? null : color;
    updatePaletteUI();

    if (state.activeColor === null) {
      setStatus('info', '💡', '브러시 선택을 해제했어요. 칸을 먼저 누르거나 색을 다시 선택하세요.');
    } else if (state.activeColor === 0) {
      setStatus('info', '⌫', '지우기 모드입니다. 지울 칸을 클릭하세요.');
    } else {
      setStatus('info', '🖌️', `${COLORS[state.activeColor].name} 브러시가 선택되었습니다. 빈 칸을 눌러 칠하세요.`);
    }
  }

  function findNextLogicalHint() {
    const total = state.size * state.size;
    if (state.wrongCells.size > 0) {
      const firstWrong = state.wrongCells.values().next().value;
      return { type: 'fix-wrong', index: firstWrong };
    }

    for (let i = 0; i < total; i++) {
      if (state.board[i] !== 0) continue;
      const neighborColors = new Set();
      for (const nIdx of getNeighbors(i, state.size)) {
        if (state.board[nIdx] !== 0) {
          neighborColors.add(state.board[nIdx]);
        }
      }
      if (neighborColors.size === 3) {
        return {
          type: 'deducible',
          index: i,
          neighborColors: Array.from(neighborColors),
          answer: state.solution[i]
        };
      }
    }

    for (let i = 0; i < total; i++) {
      if (state.board[i] === 0) {
        return { type: 'direct', index: i, answer: state.solution[i] };
      }
    }
    return null;
  }

  function handleHint() {
    if (state.isRoundCompleted || state.isChallengeCompleted) return;
    const hint = findNextLogicalHint();
    if (!hint) return;

    state.hintCell = hint.index;
    const r = Math.floor(hint.index / state.size) + 1;
    const c = (hint.index % state.size) + 1;
    renderBoard();

    if (hint.type === 'fix-wrong') {
      setStatus(
        'hint',
        '💡',
        `힌트: 먼저 ${r}행 ${c}열의 잘못된 색(✕)을 지우거나 다른 색으로 고쳐 보세요.`
      );
    } else if (hint.type === 'deducible') {
      const usedNames = hint.neighborColors.map((col) => COLORS[col].name).join(', ');
      setStatus(
        'hint',
        '💡',
        `힌트: ${r}행 ${c}열의 이웃에 ${usedNames}이(가) 모두 있어 정답은 반드시 '${COLORS[hint.answer].name}'입니다!`
      );
    } else {
      setStatus(
        'hint',
        '💡',
        `힌트: ${r}행 ${c}열의 정답 색깔은 '${COLORS[hint.answer].name}'입니다.`
      );
    }
  }

  function restartCurrentPuzzle() {
    if (state.isRoundCompleted || state.isChallengeCompleted) return;
    state.board = state.initialPuzzle.slice();
    state.wrongCells.clear();
    state.selectedCell = null;
    state.hintCell = null;
    renderBoard();
    updateStatsUI();
    setStatus('info', '↺', '현재 판의 색칠을 비웠습니다. (누적 시간과 틀린 횟수는 유지됩니다)');
  }

  function loadRound(roundNumber) {
    state.currentRound = roundNumber;
    const { solution, initialPuzzle } = generatePuzzle(state.size);
    state.solution = solution;
    state.initialPuzzle = initialPuzzle;
    state.board = initialPuzzle.slice();
    state.wrongCells.clear();
    state.selectedCell = null;
    state.hoveredCell = null;
    state.hintCell = null;
    state.roundMistakes = 0;
    state.roundElapsedBeforePauseMs = 0;
    state.isRoundCompleted = false;

    victoryOverlay.classList.add('hidden');
    gridBoard.innerHTML = '';
    renderBoard();
    renderRoundProgress();
    updateStatsUI();
    startRoundTimer();

    const clueCount = initialPuzzle.filter((v) => v !== 0).length;
    setStatus(
      'info',
      '✨',
      `${roundNumber}/${TOTAL_ROUNDS} 라운드 시작! (초기 힌트 ${clueCount}칸으로 정답을 완성해 보세요)`
    );
  }

  function startNewChallenge(newSize = state.size) {
    stopTimerInterval();
    resetClearConfirm();
    state.size = newSize;
    for (const btn of diffButtons) {
      btn.classList.toggle('active', Number(btn.dataset.size) === newSize);
    }

    state.totalMistakes = 0;
    state.accumulatedMs = 0;
    state.roundElapsedBeforePauseMs = 0;
    state.roundStartedAtMs = null;
    state.isChallengeCompleted = false;
    state.rankSubmitted = false;
    state.lastSavedRecordId = null;

    renderLeaderboard(newSize);
    loadRound(1);
  }

  function handleNameSubmit(e) {
    e.preventDefault();
    if (!state.isChallengeCompleted || state.rankSubmitted) return;

    const trimmedName = playerNameInput.value.trim();
    if (!trimmedName) {
      nameErrorEl.textContent = '이름을 입력해 주세요.';
      nameErrorEl.classList.remove('hidden');
      playerNameInput.focus();
      return;
    }

    nameErrorEl.classList.add('hidden');
    const { record, rank } = addRankingRecord(
      trimmedName,
      state.size,
      state.accumulatedMs,
      state.totalMistakes
    );

    state.rankSubmitted = true;
    state.lastSavedRecordId = record.id;

    nameEntryForm.classList.add('hidden');
    rankResultBox.textContent = `🎉 ${record.name}님이 ${state.size}×${state.size} 순위표 ${rank}위에 등록되었어요! (${formatTimePrecise(record.timeMs)} · 틀림 ${record.mistakes}회)`;
    rankResultBox.classList.remove('hidden');
    viewRankingBtn.classList.remove('hidden');

    renderLeaderboard(state.size);
  }

  diffButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const size = Number(btn.dataset.size);
      startNewChallenge(size);
    });
  });

  colorButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const color = Number(btn.dataset.color);
      handleColorSelect(color);
    });
  });

  rankTabButtons.forEach((tab) => {
    tab.addEventListener('click', () => {
      resetClearConfirm();
      renderLeaderboard(Number(tab.dataset.rankSize));
    });
  });

  hintBtn.addEventListener('click', handleHint);
  restartBtn.addEventListener('click', restartCurrentPuzzle);
  newGameBtn.addEventListener('click', () => startNewChallenge(state.size));
  nextRoundBtn.addEventListener('click', () => {
    if (state.isRoundCompleted && state.currentRound < TOTAL_ROUNDS) {
      loadRound(state.currentRound + 1);
    }
  });
  viewRankingBtn.addEventListener('click', () => {
    victoryOverlay.classList.add('hidden');
    if (leaderboardSection) {
      leaderboardSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
  victoryNewBtn.addEventListener('click', () => startNewChallenge(state.size));
  nameEntryForm.addEventListener('submit', handleNameSubmit);
  clearRankBtn.addEventListener('click', handleClearRankings);

  document.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
      return;
    }

    if (e.key >= '1' && e.key <= '4') {
      handleColorSelect(Number(e.key));
    } else if (e.key === '0' || e.key === 'Backspace' || e.key === 'Delete') {
      if (state.selectedCell !== null) {
        e.preventDefault();
        handleColorSelect(0);
      } else if (e.key === '0') {
        handleColorSelect(0);
      }
    } else if (e.key === 'Escape') {
      state.selectedCell = null;
      state.activeColor = null;
      updatePaletteUI();
      renderBoard();
    }
  });

  startNewChallenge(4);
})();
