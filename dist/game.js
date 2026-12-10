'use strict';
const byId = id => document.getElementById(id);
const board = byId('board');
const menu = byId('levels');
const picker = byId('level-dialog');
const difficultyMenu = byId('level-difficulty');
const levelPicker = byId('open-levels');
const catalogVersion = 2;
const legacyOrder = levels.reduce((order, puzzle, index) => {
  if (Number.isInteger(puzzle.legacy)) order[puzzle.legacy] = index;
  return order;
}, []);
const message = byId('message');
const restartButton = byId('restart');
const nextButton = byId('next');
const complete = byId('complete');
const reviewComplete = byId('review-complete');
const layout = document.querySelector('.layout');
const saveKey = 'shikaku-draft-v1';
const palette = [
  ['#76dfd4','#24665f'], ['#ffcc7c','#785320'], ['#b2bfff','#404c86'],
  ['#ff9bb5','#804358'], ['#9de298','#37633e'], ['#88d0ff','#285c7e']
];
const tutorials = [
  {
    title: 'Primii pași',
    corners: [[0, 0], [2, 0]],
    start: 'Numărul 3 din stânga cere trei căsuțe. Trage între colțurile marcate sau atinge-le pe rând.',
    continue: 'Acoperă toată tabla. Fiecare dreptunghi trebuie să aibă un singur număr, egal cu numărul de căsuțe pe care le acoperă.'
  },
  {
    title: 'Alege forma potrivită',
    corners: [[0, 0], [1, 0]],
    start: 'Pentru 2 din stânga sus, încearcă două căsuțe pe verticală. Folosește colțurile marcate.',
    continue: 'Continuă fără să suprapui dreptunghiurile. Dacă vrei să ștergi o formă, atinge-o de două ori sau fă dublu click.'
  }
];
let levelIndex = 0;
let placedByLevel = levels.map(() => []);
let solvedLevels = new Set();
let history = [];
let cells = [];
let cursor = [0, 0];
let anchor = null;
let pointer = null;
let preview = null;
let lastShapeTap = null;
let owner = 'guest';
let locked = false;
let keyboard = false;

function level() {
  return levels[levelIndex];
}

function pieces() {
  return placedByLevel[levelIndex];
}

function currentArea(rect) {
  return (rect[2] - rect[0] + 1) * (rect[3] - rect[1] + 1);
}

function contains(rect, r, c) {
  return r >= rect[0] && c >= rect[1] && r <= rect[2] && c <= rect[3];
}

function overlaps(a, b) {
  return a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
}

function rectangle(a, b) {
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
}

function check(rect, puzzle, placed) {
  if (placed.some(piece => overlaps(piece, rect))) return 'Dreptunghiurile se suprapun.';
  const inside = puzzle.clues.filter(([r,c]) => contains(rect,r,c));
  if (inside.length !== 1) return 'Dreptunghiul trebuie să conțină exact un număr.';
  if (inside[0][2] !== currentArea(rect)) return 'Pentru acest număr ai nevoie de ' + inside[0][2] + ' căsuțe.';
  return '';
}

function decodeRect(value) {
  if (!Number.isInteger(value) || value < 0 || value > 0xffff) return null;
  return [12, 8, 4, 0].map(shift => (value >> shift) & 15);
}

function restore(saved) {
  if (!saved || typeof saved !== 'object') return;
  const legacy = saved.catalog === undefined;
  if (!legacy && saved.catalog !== catalogVersion) return;
  const index = legacy ? legacyOrder[saved.index] : saved.index;
  if (Number.isInteger(index) && levels[index]) levelIndex = index;
  if (!legacy && Array.isArray(saved.solved)) {
    solvedLevels = new Set(saved.solved.filter(i => Number.isInteger(i) && levels[i]));
  }
  if (!Array.isArray(saved.placed)) return;
  placedByLevel = levels.map((puzzle, i) => {
    const valid = [];
    const list = saved.placed[legacy ? puzzle.legacy : i];
    if (!Array.isArray(list)) return valid;
    for (const piece of list) {
      const rect = legacy ? piece : decodeRect(piece);
      if (!Array.isArray(rect) || rect.length !== 4 || !rect.every(Number.isInteger)) continue;
      const [r, c, r2, c2] = rect;
      if (r < 0 || c < 0 || r2 < r || c2 < c || r2 >= puzzle.rows || c2 >= puzzle.cols) continue;
      if (!check(rect, puzzle, valid)) valid.push(rect);
    }
    if (valid.reduce((area, rect) => area + currentArea(rect), 0) === puzzle.rows * puzzle.cols) {
      solvedLevels.add(i);
    }
    return valid;
  });
}

function checkpoint() {
  // Four coordinates fit in a 16-bit value. Even a full campaign stays within the cloud limit.
  const placed = placedByLevel.map(pieces => pieces.map(rect => rect.reduce((value, coordinate) => (value << 4) | coordinate, 0)));
  return {catalog: catalogVersion, index: levelIndex, placed, solved: [...solvedLevels]};
}

function storageKey(account) {
  return account === 'guest' ? saveKey : saveKey + ':' + account;
}

function readLocal(account) {
  try {
    return JSON.parse(localStorage.getItem(storageKey(account)));
  } catch {
    return null;
  }
}

function persist() {
  const snapshot = checkpoint();
  if (owner !== 'guest') {
    window.ShikakuCloud?.save(snapshot);
    return;
  }
  try {
    localStorage.setItem(saveKey, JSON.stringify(snapshot));
  } catch {
    // The game remains playable when browser storage is unavailable.
  }
}

function tell(text, error = false) {
  message.textContent = text;
  message.classList.toggle('error', error);
}

function overlay(rect, className = '', invalid = false) {
  const puzzle = level();
  const [r,c,r2,c2] = rect;
  const piece = document.createElement('div');
  piece.className = 'piece ' + className;
  piece.classList.toggle('invalid', invalid);
  piece.setAttribute('aria-hidden', 'true');
  Object.assign(piece.style, {
    left: c * 100 / puzzle.cols + '%',
    top: r * 100 / puzzle.rows + '%',
    width: (c2 - c + 1) * 100 / puzzle.cols + '%',
    height: (r2 - r + 1) * 100 / puzzle.rows + '%'
  });
  const clueIndex = puzzle.clues.findIndex(([y,x]) => contains(rect,y,x));
  const [edge, fill] = palette[Math.max(0, clueIndex) % palette.length];
  if (!className) {
    piece.style.setProperty('--edge', edge);
    piece.style.setProperty('--fill', fill);
    const diagonal = (r + r2 + c + c2) / 2;
    const delay = Math.round(240 * diagonal / (puzzle.rows + puzzle.cols - 2));
    piece.style.setProperty('--lift-delay', delay + 'ms');
  }
  board.append(piece);
  return piece;
}

function drawTutorial(done) {
  const hint = tutorials[levelIndex];
  const visible = Boolean(hint && !done);
  const firstMove = visible && pieces().length === 0;
  byId('tutorial').hidden = !visible;
  if (visible) {
    byId('tutorial-title').textContent = hint.title;
    byId('tutorial-text').textContent = firstMove ? hint.start : hint.continue;
  }
  board.setAttribute('aria-describedby', visible ? 'tutorial-text message' : 'message');
  if (hint) {
    for (const [row, col] of hint.corners) {
      cells[row * level().cols + col].classList.toggle('tutorial-corner', firstMove);
    }
  }
}

function draw(celebrate = false) {
  board.querySelectorAll('.piece').forEach(node => node.remove());
  preview = null;
  const puzzle = level();
  for (const rect of pieces()) overlay(rect);
  const area = pieces().reduce((sum, rect) => sum + currentArea(rect), 0);
  const total = puzzle.rows * puzzle.cols;
  const done = area === total;
  board.classList.toggle('solved', done);
  board.classList.toggle('celebrate', done && celebrate);
  byId('counter').textContent = area + ' / ' + total;
  reviewComplete.hidden = !done;
  drawTutorial(done);
  byId('level-count').textContent = solvedLevels.size + ' / ' + levels.length + ' rezolvate';
  updateCursor();
  return done;
}

function selectLevel(index, save = true) {
  if (complete.open) complete.close();
  clearGesture();
  levelIndex = index;
  history = [];
  cursor = [0, 0];
  keyboard = false;
  const puzzle = level();
  board.style.setProperty('--cols', puzzle.cols);
  board.style.setProperty('--rows', puzzle.rows);
  board.dataset.size = puzzle.cols;
  board.setAttribute('aria-label', 'Tablă Shikaku, ' + puzzle.cols + ' coloane, ' + puzzle.rows + ' rânduri');
  board.replaceChildren();
  const clueAt = new Map(puzzle.clues.map(([r,c,n]) => [r * puzzle.cols + c, n]));
  cells = Array.from({length: puzzle.rows * puzzle.cols}, (_, i) => {
    const cell = document.createElement('div');
    cell.className = 'cell';
    cell.setAttribute('aria-hidden', 'true');
    const number = clueAt.get(i);
    if (number) {
      const label = document.createElement('span');
      label.className = 'number';
      label.textContent = number;
      cell.append(label);
    }
    return cell;
  });
  board.append(...cells);
  byId('level-title').textContent = 'Nivelul ' + (index + 1);
  byId('level-meta').textContent = puzzle.cols + ' × ' + puzzle.rows + ' · Dificultate ' + puzzle.difficulty + '/10';
  levelPicker.setAttribute('aria-label', 'Alege nivelul. Nivel curent: ' + (index + 1));
  const done = draw();
  tell(done ? 'Poți redeschide rezultatul din dreptul tablei.' : 'Trage pe tablă sau atinge două colțuri.');
  if (save) persist();
}

function clearGesture() {
  lastShapeTap = null;
  if (pointer && board.hasPointerCapture(pointer.id)) board.releasePointerCapture(pointer.id);
  anchor = null;
  pointer = null;
  preview?.remove();
  preview = null;
}

function showPreview(a, b) {
  preview?.remove();
  preview = null;
  const puzzle = level();
  const rect = rectangle(a, b);
  const width = rect[3] - rect[1] + 1;
  const height = rect[2] - rect[0] + 1;
  const label = width + ' × ' + height + ' = ' + currentArea(rect);
  if (width !== puzzle.cols || height !== puzzle.rows) {
    preview = overlay(rect, 'preview', Boolean(check(rect, puzzle, pieces())));
  }
  tell(label);
}

function commit(rect) {
  clearGesture();
  const error = check(rect, level(), pieces());
  if (error) {
    draw();
    tell(error, true);
    return;
  }
  history.push(pieces());
  placedByLevel[levelIndex] = [...pieces(), rect];
  if (pieces().reduce((area, piece) => area + currentArea(piece), 0) === level().rows * level().cols) {
    solvedLevels.add(levelIndex);
  }
  const done = draw(true);
  tell(done ? 'Toate căsuțele sunt acoperite.' : 'Dreptunghi adăugat.');
  persist();
  if (done) showCompletion();
}

function removeAt([r,c]) {
  const remaining = pieces().filter(rect => !contains(rect,r,c));
  if (remaining.length === pieces().length) {
    tell('Alege un dreptunghi de pe tablă.', true);
    return;
  }
  history.push(pieces());
  placedByLevel[levelIndex] = remaining;
  draw();
  tell('Dreptunghi șters.');
  persist();
}

function usePoint(point) {
  if (anchor) {
    commit(rectangle(anchor, point));
  } else {
    anchor = point;
    showPreview(point, point);
    tell('Alege colțul opus.');
  }
}

function boardPoint(event) {
  const box = board.getBoundingClientRect();
  const puzzle = level();
  const row = Math.floor((event.clientY - box.top - board.clientTop) / board.clientHeight * puzzle.rows);
  const col = Math.floor((event.clientX - box.left - board.clientLeft) / board.clientWidth * puzzle.cols);
  return [Math.max(0, Math.min(row, puzzle.rows - 1)), Math.max(0, Math.min(col, puzzle.cols - 1))];
}

function same(a, b) {
  return a[0] === b[0] && a[1] === b[1];
}

function updateCursor() {
  for (const cell of cells) cell.classList.remove('cursor');
  if (keyboard) cells[cursor[0] * level().cols + cursor[1]]?.classList.add('cursor');
}

function tapPoint(point, event) {
  const shape = pieces().find(rect => contains(rect, ...point));
  if (!shape) {
    lastShapeTap = null;
    usePoint(point);
    return;
  }
  if (lastShapeTap?.shape === shape && lastShapeTap.type === event.pointerType
      && event.timeStamp - lastShapeTap.time <= 400) {
    clearGesture();
    removeAt(point);
    return;
  }
  clearGesture();
  lastShapeTap = {shape, type: event.pointerType, time: event.timeStamp};
  tell('Atinge de două ori forma pentru a o șterge.');
}

board.addEventListener('pointerdown', event => {
  if (locked || !event.isPrimary || event.button !== 0 || pointer) return;
  keyboard = false;
  updateCursor();
  const start = boardPoint(event);
  pointer = {id:event.pointerId, start, moved:false};
  board.setPointerCapture(event.pointerId);
});

board.addEventListener('pointermove', event => {
  if (!pointer || event.pointerId !== pointer.id) return;
  const end = boardPoint(event);
  if (!same(pointer.start,end)) pointer.moved = true;
  if (pointer.moved) showPreview(pointer.start,end);
});

board.addEventListener('pointerup', event => {
  if (!pointer || event.pointerId !== pointer.id) return;
  const end = boardPoint(event);
  const gesture = pointer;
  pointer = null;
  if (board.hasPointerCapture(event.pointerId)) board.releasePointerCapture(event.pointerId);
  if (gesture.moved || !same(gesture.start,end)) {
    commit(rectangle(gesture.start,end));
  } else {
    tapPoint(end, event);
  }
});

board.addEventListener('pointercancel', event => {
  if (pointer?.id !== event.pointerId) return;
  clearGesture();
  draw();
  tell('Trasează un dreptunghi.');
});

board.addEventListener('focus', () => {
  keyboard = !pointer && board.matches(':focus-visible');
  updateCursor();
});

board.addEventListener('blur', () => {
  keyboard = false;
  updateCursor();
});

board.addEventListener('keydown', event => {
  if (locked) return;
  lastShapeTap = null;
  const arrows = {ArrowUp: [-1,0], ArrowDown: [1,0], ArrowLeft: [0,-1], ArrowRight: [0,1]};
  const delta = arrows[event.key];
  if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    undo();
  } else if (delta) {
    event.preventDefault();
    keyboard = true;
    const puzzle = level();
    cursor = [
      Math.min(puzzle.rows - 1, Math.max(0, cursor[0] + delta[0])),
      Math.min(puzzle.cols - 1, Math.max(0, cursor[1] + delta[1]))
    ];
    updateCursor();
    if (anchor) showPreview(anchor,cursor);
    const clue = puzzle.clues.find(([r,c]) => r === cursor[0] && c === cursor[1]);
    tell(message.textContent && anchor
      ? message.textContent
      : 'Rândul ' + (cursor[0] + 1) + ', coloana ' + (cursor[1] + 1) + (clue ? ', numărul ' + clue[2] : '.'));
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    if (event.repeat) return;
    keyboard = true;
    updateCursor();
    usePoint(cursor);
  } else if (event.key === 'Delete') {
    event.preventDefault();
    clearGesture();
    removeAt(cursor);
  } else if (event.key === 'Escape') {
    event.preventDefault();
    clearGesture();
    draw();
    tell('Selecție anulată.');
  }
});

function undo() {
  if (!history.length) return;
  clearGesture();
  placedByLevel[levelIndex] = history.pop();
  draw();
  tell('Ultima modificare a fost anulată.');
  persist();
}

function showCompletion() {
  if (locked || complete.open || reviewComplete.hidden) return;
  byId('complete-text').textContent = solvedLevels.size === levels.length
    ? 'Ai rezolvat toate cele ' + levels.length + ' de niveluri!'
    : 'Nivel rezolvat';
  byId('complete-level').textContent = byId('level-title').textContent + ' · Dificultate ' + level().difficulty + '/10';
  nextButton.textContent = levelIndex + 1 < levels.length ? 'Nivelul următor' : 'Niveluri';
  complete.showModal();
}

reviewComplete.addEventListener('click', showCompletion);
byId('close-complete').addEventListener('click', () => complete.close());

restartButton.addEventListener('click', () => {
  complete.close();
  clearGesture();
  if (pieces().length) history.push(pieces());
  placedByLevel[levelIndex] = [];
  draw();
  tell('Tabla a fost resetată.');
  persist();
  layout.scrollTop = 0;
  board.focus({preventScroll: true});
});

nextButton.addEventListener('click', () => {
  complete.close();
  if (levelIndex + 1 >= levels.length) {
    levelPicker.focus();
    openLevelPicker();
    return;
  }
  selectLevel(levelIndex + 1);
  layout.scrollTop = 0;
  board.focus({preventScroll: true});
});

function renderLevelPicker() {
  const difficulty = Number(difficultyMenu.value);
  menu.replaceChildren();
  levels.forEach((puzzle, i) => {
    if (puzzle.difficulty !== difficulty) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'level';
    button.textContent = 'Nivelul ' + (i + 1);
    if (i === levelIndex) button.setAttribute('aria-current', 'true');
    const size = document.createElement('span');
    const details = [puzzle.cols + ' × ' + puzzle.rows];
    if (tutorials[i]) details.push('Ghidat');
    if (solvedLevels.has(i)) details.push('Rezolvat');
    size.textContent = details.join(' · ');
    button.append(size);
    button.addEventListener('click', () => {
      if (locked) return;
      selectLevel(i);
      picker.close();
    });
    menu.append(button);
  });
}

for (const difficulty of new Set(levels.map(puzzle => puzzle.difficulty))) {
  const count = levels.filter(puzzle => puzzle.difficulty === difficulty).length;
  const option = document.createElement('option');
  option.value = difficulty;
  option.textContent = difficulty + '/10 · ' + count + ' niveluri';
  difficultyMenu.append(option);
}

function openLevelPicker() {
  difficultyMenu.value = level().difficulty;
  renderLevelPicker();
  picker.showModal();
}

levelPicker.addEventListener('click', openLevelPicker);
difficultyMenu.addEventListener('change', renderLevelPicker);
byId('close-levels').addEventListener('click', () => picker.close());

function openState(account, saved) {
  owner = account;
  levelIndex = 0;
  placedByLevel = levels.map(() => []);
  solvedLevels = new Set();
  restore(saved);
  selectLevel(levelIndex, false);
}

window.Shikaku = {
  openState,
  checkpoint,
  readLocal,
  storageKey,
  prepareUpdate() {
    if (locked || pointer || anchor) return false;
    const snapshot = checkpoint();
    if (owner !== 'guest') return window.ShikakuCloud?.prepareUpdate(snapshot) ?? false;
    try {
      const serialized = JSON.stringify(snapshot);
      localStorage.setItem(saveKey, serialized);
      return localStorage.getItem(saveKey) === serialized;
    } catch {
      return false;
    }
  },
  lock(value) {
    locked = value;
    if (value) {
      if (picker.open) picker.close();
      if (complete.open) complete.close();
      clearGesture();
      draw();
    }
    layout.inert = value;
    document.querySelector('footer .tools').inert = value;
  }
};
openState('guest', readLocal('guest'));

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js', {updateViaCache: 'none'}).catch(() => {
    // HTTP previews can play without a service worker.
  });
}
