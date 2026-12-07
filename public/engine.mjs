export const STEP_MS = 50;
export const MAX_TICKS = 18_000;
export const DIRECTIONS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
export const LEVELS = [
  { name: 'First light', seed: 714, size: 11, signals: 6, drones: 1, pace: 10, color: '#ac9aff' },
  { name: 'Afterglow', seed: 201, size: 11, signals: 8, drones: 1, pace: 8, color: '#6ce2dc' },
  { name: 'Blue shift', seed: 487, size: 13, signals: 8, drones: 2, pace: 8, color: '#8cbaff' },
  { name: 'Perihelion', seed: 911, size: 13, signals: 9, drones: 2, pace: 7, color: '#ffad8b' },
  { name: 'Night signal', seed: 544, size: 13, signals: 10, drones: 3, pace: 7, color: '#efacfd' },
];

function random(seed) {
  return limit => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed / 4294967296 * limit);
  };
}

function move(cell, direction, size, distance = 1) {
  const [dx, dy] = DIRECTIONS[direction];
  const x = cell % size + dx * distance;
  const y = Math.floor(cell / size) + dy * distance;
  return x < 0 || x >= size || y < 0 || y >= size ? -1 : y * size + x;
}

function neighbors(cell, size) {
  return DIRECTIONS.map((_, direction) => move(cell, direction, size));
}

export function createLevel(index) {
  const { seed, size, signals, drones } = LEVELS[index];
  const pick = random(seed);
  const open = new Set([size + 1]);
  const stack = [size + 1];
  while (stack.length) {
    const cell = stack.at(-1);
    const choices = DIRECTIONS.map((_, direction) => ({ direction, next: move(cell, direction, size, 2) }))
      .filter(({ next }) => next >= 0 && !open.has(next));
    if (choices.length === 0) {
      stack.pop();
      continue;
    }
    const { direction, next } = choices[pick(choices.length)];
    open.add(move(cell, direction, size));
    open.add(next);
    stack.push(next);
  }
  const shortcuts = [];
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const cell = y * size + x;
      if (open.has(cell)) continue;
      if ((open.has(cell - 1) && open.has(cell + 1)) ||
          (open.has(cell - size) && open.has(cell + size))) shortcuts.push(cell);
    }
  }
  for (let count = 0; count < size - 3 && shortcuts.length; count++) {
    open.add(shortcuts.splice(pick(shortcuts.length), 1)[0]);
  }
  const spawn = size + 1;
  const candidates = [...open].filter(cell => cell % size + Math.floor(cell / size) >= 6);
  const take = () => candidates.splice(pick(candidates.length), 1)[0];
  const beaconCells = Array.from({ length: signals }, take);
  const droneCells = Array.from({ length: drones }, take);
  return { open, spawn, beaconCells, droneCells, size };
}

export function start() {
  const game = { index: 0, ticks: 0, hits: 0, done: false, expired: false };
  load(game);
  return game;
}

function load(game) {
  const level = createLevel(game.index);
  Object.assign(game, {
    ...level, player: level.spawn, drones: [...level.droneCells],
    remaining: new Set(level.beaconCells), direction: 1, cooldown: 0,
    invulnerable: game.ticks + 32, levelStart: game.ticks, levelHits: 0,
  });
}

function distancesTo(target, open, size) {
  const queue = [target];
  const distances = new Map([[target, 0]]);
  for (let i = 0; i < queue.length; i++) {
    for (const next of neighbors(queue[i], size)) {
      if (!open.has(next) || distances.has(next)) continue;
      distances.set(next, distances.get(queue[i]) + 1);
      queue.push(next);
    }
  }
  return distances;
}

export function step(game, command) {
  if (game.done || game.expired) return;
  game.ticks++;
  if (game.ticks > MAX_TICKS) {
    game.expired = true;
    return;
  }
  if (game.cooldown > 0) game.cooldown--;
  if (command > 0 && game.cooldown === 0) {
    const direction = (command - 1) % 4;
    const next = move(game.player, direction, game.size);
    game.direction = direction;
    if (game.open.has(next)) {
      game.player = next;
      game.cooldown = [5, 3, 2][Math.floor((command - 1) / 4)];
      game.remaining.delete(next);
      if (game.remaining.size === 0) {
        if (game.index === LEVELS.length - 1) game.done = true;
        else {
          game.index++;
          load(game);
        }
        return;
      }
    }
  }
  const { pace } = LEVELS[game.index];
  const collidedBeforeMove = game.drones.includes(game.player);
  if ((game.ticks - game.levelStart) % pace === 0) {
    const distances = distancesTo(game.player, game.open, game.size);
    game.drones = game.drones.map((cell, index) => {
      const paths = neighbors(cell, game.size).filter(next => game.open.has(next));
      paths.sort((a, b) => distances.get(a) - distances.get(b));
      const patrol = (game.ticks / pace + index * 3 + game.index) % 5 < 2;
      return paths[patrol ? Math.min(1, paths.length - 1) : 0] ?? cell;
    });
  }
  if (game.ticks >= game.invulnerable && (collidedBeforeMove || game.drones.includes(game.player))) {
    game.hits++;
    game.levelHits++;
    game.player = game.spawn;
    game.drones = [...game.droneCells];
    game.invulnerable = game.ticks + 36;
    game.cooldown = 0;
  }
}

export function timeMs(game) {
  return game.ticks * STEP_MS + game.hits * 3000;
}

export function replay(inputs) {
  if (typeof inputs !== 'string' || inputs.length > MAX_TICKS || !/^[0-9abc]+$/.test(inputs)) return null;
  const game = start();
  for (const input of inputs) {
    if (game.done) return null;
    step(game, parseInt(input, 13));
  }
  return game.done ? timeMs(game) : null;
}
