import { start, step, timeMs, STEP_MS, LEVELS } from './engine.mjs';

const $ = selector => document.querySelector(selector);
const canvas = $('canvas');
const ctx = canvas.getContext('2d');
const api = new URL(document.querySelector('meta[name=record-endpoint]').content, import.meta.url);
let game = start();
let active = false;
let input = 0;
let trace = '';
let last = 0;
let carried = 0;
let tilt = false;
let neutral = null;
let tiltSeen = false;
let swipe;
let previousPlayer = game.player;
let previousDrones = game.drones;
let motionAt = 0;

const bars = LEVELS.map(() => $('#sectors').appendChild(document.createElement('i')));
const format = ms => {
  const seconds = Math.floor(ms / 1000);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') +
    '.' + String(Math.floor(ms % 1000 / 10)).padStart(2, '0');
};

function status() {
  $('#sector').textContent = String(game.index + 1).padStart(2, '0') + ' / 05';
  $('#timer').textContent = format(timeMs(game));
  $('#location').textContent = LEVELS[game.index].name;
  $('#signals').textContent = game.remaining.size + (game.remaining.size === 1 ? ' signal left' : ' signals left');
  bars.forEach((bar, i) => {
    bar.className = i < game.index || game.done ? 'complete' : i === game.index ? 'active' : '';
  });
}

function draw(now) {
  const { size } = game;
  const u = canvas.width / size;
  const color = LEVELS[game.index].color;
  const x = cell => (cell % size + .5) * u;
  const y = cell => (Math.floor(cell / size) + .5) * u;
  const progress = Math.min(1, Math.max(0, (now - motionAt) / STEP_MS));
  ctx.fillStyle = '#050a07';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let cell = 0; cell < size * size; cell++) {
    const left = cell % size * u;
    const top = Math.floor(cell / size) * u;
    if (game.open.has(cell)) {
      ctx.fillStyle = '#0b160e';
      ctx.fillRect(left, top, u, u);
      ctx.fillStyle = '#3e7750';
      ctx.fillRect(x(cell) - 1, y(cell) - 1, 2, 2);
    } else {
      ctx.fillStyle = '#14341f';
      ctx.fillRect(left + 1, top + 1, u - 2, u - 2);
      ctx.fillStyle = '#235a35';
      ctx.fillRect(left + 4, top + 4, u - 8, 2);
    }
  }
  ctx.fillStyle = color;
  for (const cell of game.remaining) {
    const radius = u * (.135 + .025 * Math.sin(now / 250 + cell));
    ctx.save();
    ctx.translate(x(cell), y(cell));
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
    ctx.restore();
  }
  game.drones.forEach((cell, i) => {
    const previous = previousDrones[i] ?? cell;
    const cx = x(previous) + (x(cell) - x(previous)) * progress;
    const cy = y(previous) + (y(cell) - y(previous)) * progress;
    ctx.fillStyle = ['#ff809b', '#ffab83', '#a7adff'][i];
    ctx.beginPath();
    ctx.roundRect(cx - u * .26, cy - u * .22, u * .52, u * .44, u * .12);
    ctx.fill();
    ctx.fillStyle = '#0a160e';
    ctx.fillRect(cx - u * .14, cy - u * .04, u * .28, u * .08);
  });
  const cx = x(previousPlayer) + (x(game.player) - x(previousPlayer)) * progress;
  const cy = y(previousPlayer) + (y(game.player) - y(previousPlayer)) * progress;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((game.direction - 1) * Math.PI / 2);
  ctx.fillStyle = '#7bff9f';
  ctx.globalAlpha = active && game.ticks < game.invulnerable && Math.floor(now / 140) % 2 ? .55 : 1;
  ctx.beginPath();
  ctx.moveTo(u * .34, 0);
  ctx.lineTo(-u * .22, u * .25);
  ctx.lineTo(-u * .13, 0);
  ctx.lineTo(-u * .22, -u * .25);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function overlay(label, title, message, button) {
  $('#eyebrow').textContent = label;
  $('#headline').textContent = title;
  $('#description').textContent = message;
  $('#start').textContent = button;
  $('#overlay').hidden = false;
}

async function updateBest(inputs) {
  try {
    const response = await fetch(api, inputs ? {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ inputs }),
    } : undefined);
    if (!response.ok) throw new Error('Record service unavailable');
    const { best, newRecord } = await response.json();
    $('#best').textContent = best ? format(best.ms) : '—';
    if (inputs && !active && game.done && trace === inputs) {
      $('#eyebrow').textContent = newRecord ? 'NEW WORLD BEST' : 'RUN RECORDED';
      $('#description').textContent = newRecord ? 'Your time is now the shared record.' : 'World best · ' + format(best.ms);
    }
  } catch {
    if (inputs && !active && game.done && trace === inputs) {
      $('#description').textContent = 'The server couldn’t save this time.';
      $('#retry').hidden = false;
    } else if (!inputs) $('#best').textContent = 'Offline';
  }
}

function tick(now) {
  if (active && document.visibilityState !== 'hidden') {
    carried += Math.min(200, now - (last || now));
    while (carried >= STEP_MS && active) {
      carried -= STEP_MS;
      const current = game.player;
      const drones = game.drones;
      const index = game.index;
      const hits = game.hits;
      const inputForTick = input.toString(13);
      step(game, input);
      if (index !== game.index || hits !== game.hits) {
        previousPlayer = game.player;
        previousDrones = game.drones;
        if (index !== game.index && !tilt) input = 0;
      } else {
        previousPlayer = current;
        previousDrones = drones;
      }
      motionAt = now;
      if (!game.expired) trace += inputForTick;
      status();
      if (game.done || game.expired) {
        active = false;
        if (game.done) {
          overlay('ALL FIVE SECTORS CLEAR', format(timeMs(game)), 'Saving your run…', 'Run again');
          updateBest(trace);
        } else {
          overlay('TIME LIMIT', 'Signal lost.', 'You have 15 minutes to clear all five sectors.', 'Try again');
        }
      }
    }
  }
  last = now;
  draw(now);
  requestAnimationFrame(tick);
}

const retry = document.createElement('button');
retry.id = 'retry';
retry.type = 'button';
retry.textContent = 'Retry saving';
retry.hidden = true;
retry.addEventListener('click', () => {
  retry.hidden = true;
  updateBest(trace);
});
$('#start').after(retry);

function direction(dir, speed = 2) {
  input = 1 + dir + speed * 4;
}

function startRun() {
  if (active) return;
  game = start();
  active = true;
  input = 0;
  carried = 0;
  trace = '';
  previousPlayer = game.player;
  previousDrones = game.drones;
  $('#overlay').hidden = true;
  retry.hidden = true;
  status();
}

$('#start').addEventListener('click', startRun);
document.addEventListener('keydown', event => {
  const keys = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'];
  const index = keys.indexOf(event.key);
  if (index < 0 || !active) return;
  event.preventDefault();
  direction(index);
});
$('.pad').addEventListener('click', event => {
  const button = event.target.closest('button[data-dir]');
  if (button && active) direction(Number(button.dataset.dir));
});
canvas.addEventListener('pointerdown', event => {
  swipe = [event.clientX, event.clientY];
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', event => {
  if (!swipe || !active) return;
  const x = event.clientX - swipe[0];
  const y = event.clientY - swipe[1];
  if (Math.max(Math.abs(x), Math.abs(y)) < 15) return;
  direction(Math.abs(x) > Math.abs(y) ? x > 0 ? 1 : 3 : y > 0 ? 2 : 0);
  swipe = [event.clientX, event.clientY];
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(type, () => { swipe = null; });
}

function orientation(event) {
  if (!tilt || event.beta === null || event.gamma === null) return;
  if (!neutral) {
    neutral = [event.gamma, event.beta];
    tiltSeen = true;
    $('#notice').textContent = 'Tilt farther to go faster.';
  }
  const wrap = delta => ((delta + 540) % 360) - 180;
  const horizontal = wrap(event.gamma - neutral[0]);
  const vertical = wrap(event.beta - neutral[1]);
  const radians = (screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI / 180;
  const x = horizontal * Math.cos(radians) + vertical * Math.sin(radians);
  const y = vertical * Math.cos(radians) - horizontal * Math.sin(radians);
  const magnitude = Math.max(Math.abs(x), Math.abs(y));
  if (magnitude < 6) input = 0;
  else direction(Math.abs(x) > Math.abs(y) ? x > 0 ? 1 : 3 : y > 0 ? 2 : 0,
    magnitude < 13 ? 0 : magnitude < 22 ? 1 : 2);
}

$('#tilt').addEventListener('click', async () => {
  const button = $('#tilt');
  if (tilt) {
    tilt = false;
    neutral = null;
    input = 0;
    window.removeEventListener('deviceorientation', orientation);
    button.setAttribute('aria-pressed', 'false');
    button.textContent = 'Enable tilt';
    $('#notice').textContent = 'Swipe the maze or use the arrows.';
    return;
  }
  try {
    if (!window.DeviceOrientationEvent || !isSecureContext) throw new Error();
    if (typeof DeviceOrientationEvent.requestPermission === 'function' &&
        await DeviceOrientationEvent.requestPermission() !== 'granted') throw new Error();
    tilt = true;
    tiltSeen = false;
    neutral = null;
    button.setAttribute('aria-pressed', 'true');
    button.textContent = 'Disable tilt';
    $('#notice').textContent = 'Hold your phone comfortably to calibrate.';
    window.addEventListener('deviceorientation', orientation);
    setTimeout(() => {
      if (tilt && !tiltSeen) $('#notice').textContent = 'No tilt signal yet. Swipe or use the arrows.';
    }, 1800);
  } catch {
    $('#notice').textContent = 'Tilt is unavailable here. Swipe or use the arrows.';
  }
});

screen.orientation?.addEventListener('change', () => { neutral = null; });
$('#full').addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
    else throw new Error();
  } catch {
    const expanded = document.body.classList.toggle('expanded');
    $('#full').setAttribute('aria-pressed', String(expanded));
    $('#notice').textContent = expanded ? 'Expanded view.' : 'Swipe the maze or use the arrows.';
  }
});

document.addEventListener('visibilitychange', () => { last = 0; carried = 0; });
status();
updateBest();
requestAnimationFrame(tick);
