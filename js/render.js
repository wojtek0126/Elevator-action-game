/* The King of Elevators — pixel-art renderer.
 * The whole building is drawn at native resolution onto a small "world" canvas,
 * then scaled up with smoothing disabled for crisp, chunky pixels. */
(function (G) {
  'use strict';
  const KOE = (G.KOE = G.KOE || {});
  const C = KOE.config;
  const T = C.TUNING;
  const scorecarderImage = typeof G.Image === 'function' ? new G.Image() : null;
  if (scorecarderImage) scorecarderImage.src = 'assets/scorecarder.png';

  const FH = C.FLOOR_H;
  const floorTop = (f) => C.ROOF_H + (C.FLOORS - 1 - f) * FH;
  const feetY = (f) => floorTop(f) + FH - 2;
  const cabTop = (pos) => C.ROOF_H + (C.FLOORS - 1 - pos) * FH + 2;
  const UNDER_Y = C.ROOF_H + (C.FLOORS - C.MIN_FLOOR) * FH;
  const canteenSeated = (actor) => actor.floor !== C.CANTEEN.floor || !!actor.canteenSeat &&
    actor.canteenSeat.seat !== null && actor.x === actor.canteenSeat.seat;

  function drawWeaponHand(ctx, x, y, face, reach, skin, sleeve) {
    px(ctx, Math.min(x + face, x + face * reach), y + 1, reach, 2, sleeve);
    px(ctx, x + face * reach - 1, y + 1, 2, 2, skin);
  }

  function corridorSpin(ctx, x, y, angle, width, top, bottom, hop = 0) {
    const height = bottom - top;
    const half = (Math.abs(Math.sin(angle)) * width + Math.abs(Math.cos(angle)) * height) / 2;
    const available = FH - 2;
    const scale = Math.min(1, available / (2 * half));
    const clearance = Math.max(0, available - 2 * half * scale);
    ctx.translate(x, y - half * scale - Math.min(hop, clearance));
    ctx.scale(scale, scale);
    ctx.rotate(angle);
    ctx.translate(-x, -(y + (top + bottom) / 2));
  }

  // ---------- tiny 3x5 bitmap font ----------
  const GLYPHS = {
    0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111', 4: '101101111001001',
    5: '111100111001111', 6: '111100111101111', 7: '111001010010010', 8: '111101111101111', 9: '111101111001111',
    A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
    F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010',
    K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010',
    P: '110101110100100', Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
    U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010',
    Z: '111001010100111', '?': '111001010000010', '!': '010010010000010', ':': '000010000010000', '-': '000000111000000',
    '+': '000010111010000', '%': '101001010100101', $: '011110010011110', '.': '000000000000010', '/': '001001010100100',
    ' ': '000000000000000', x: '000101010101000', '#': '101111101111101',
    a: '000011101101011', e: '000010101110011', i: '010000010010010', k: '100101110101101',
    p: '000110101110100', s: '000011110001110', u: '000101101101011', y: '000101101011110',
  };
  const canvasText = (str) => (KOE.locale ? KOE.locale.t(str) : String(str)).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L').toUpperCase();
  function text(ctx, str, x, y, color, scale, preserveCase) {
    scale = scale || 1;
    x = Math.round(x);
    y = Math.round(y);
    ctx.fillStyle = color;
    str = preserveCase ? String(str) : canvasText(str);
    for (let i = 0; i < str.length; i++) {
      const g = GLYPHS[str[i]] || GLYPHS['?'];
      for (let b = 0; b < 15; b++) if (g[b] === '1') ctx.fillRect(x + i * 4 * scale + (b % 3) * scale, y + Math.floor(b / 3) * scale, scale, scale);
    }
  }
  const textW = (str, scale) => canvasText(str).length * 4 * (scale || 1) - (scale || 1);

  // ---------- emoji → chunky pixel sprites ----------
  const emojiCache = {};
  function emoji(ch, size) {
    const key = ch + size;
    if (emojiCache[key]) return emojiCache[key];
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const x = c.getContext('2d');
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.font = size - 1 + 'px sans-serif';
    x.fillText(ch, size / 2, size / 2 + 1);
    emojiCache[key] = c;
    return c;
  }

  function drawFoamSpray(ctx, x, targetX, y, t) {
    const face = Math.sign(targetX - x) || 1;
    px(ctx, x - face * 5, y - 10, 4, 8, '#d83d38');
    px(ctx, x + face * 5, y - 10, 5, 2, '#cfd8dc');
    for (let i = 0; i < 16; i++) {
      const progress = (t * 2 + i / 16) % 1;
      const sprayX = x + face * 9 + (targetX - x - face * 9) * progress;
      const sprayY = y - 9 + Math.sin(t * 18 + i * 2) * (1 + progress * 4);
      px(ctx, sprayX, sprayY, 2 + progress * 3, 2, i % 3 ? '#f5fcff' : '#9ddce8');
    }
  }

  function px(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), w, h);
  }

  function drawWcDoor(ctx, x, y, occupied) {
    px(ctx, x - 8, y + 6, 17, 16, '#1d1d1d');
    px(ctx, x - 7, y + 7, 15, 15, '#405d64');
    px(ctx, x - 7, y + 7, 15, 1, lerpColor('#405d64', '#ffffff', 0.18));
    px(ctx, x - 7, y + 8, 1, 13, lerpColor('#405d64', '#ffffff', 0.12));
    px(ctx, x + 7, y + 8, 1, 14, lerpColor('#405d64', '#000000', 0.25));
    px(ctx, x - 5, y + 9, 10, 1, '#2b464e');
    px(ctx, x - 5, y + 10, 1, 9, '#2b464e');
    px(ctx, x + 5, y + 10, 1, 9, '#58777a');
    px(ctx, x - 3, y + 17, 6, 1, '#1e3940');
    px(ctx, x - 3, y + 19, 6, 1, '#1e3940');
    px(ctx, x + 3, y + 13, 2, 2, occupied ? '#ffb74d' : '#c5d8ca');
    px(ctx, x - 4, y + 10, 2, 2, occupied ? '#e46c58' : '#91bd87');
  }

  function drawDoorCover(ctx, s, actor, t) {
    const room = actor.doorCover;
    const x = Math.round(room.x), y = feetY(room.floor);
    const wc = room.kind === 'wc';
    const half = wc ? 8 : 5;
    const occupants = wc ? [...(s.invasion?.patrol?.members || []), ...(s.vale ? [s.vale] : []),
      ...(s.invasion?.aliens || []), ...s.incidents].filter((a) =>
      a.doorCover?.kind === 'wc' && a.floor === room.floor).sort((a, b) => a.id - b.id) : [actor];
    const width = wc ? 4 : 6;
    px(ctx, x - half, y - 16, half * 2, 16, '#1d1d1d');
    px(ctx, x - half + 1, y - 15, half * 2 - 2, 15, '#273139');
    // The crouched body stays within the opening, even for the widest recruit.
    for (const [slot, occupant] of occupants.entries()) {
      const left = wc ? x - 6 + slot * 4 : x - 3;
      const skin = occupant.type && occupant.type !== 'bastard' ? '#90c56d' : '#d9a07a';
      const shirt = occupant === s.vale ? '#245475' : occupant.rank === 'captain' ? '#f4f4f8' :
        occupant.rank ? '#4f8f3a' : occupant.type === 'bastard' ? '#9d2533' : '#527b48';
      px(ctx, left + 1, y - 13, width - 2, 3, skin);
      px(ctx, left + 1, y - 14, width - 2, 1, '#533c2a');
      px(ctx, left, y - 10, width, 5, shirt);
      px(ctx, left, y - 5, width - 1, 3, '#25384d');
      px(ctx, left + 1, y - 2, width - 1, 2, '#172027');
      px(ctx, left + (occupant.face < 0 ? 0 : width - 2), y - 9, 2, 2, skin);
      const face = occupant.face || 1;
      const gunX = face < 0 ? left - 2 : left + width - 1;
      px(ctx, gunX, y - 9, 3, 1, '#bbc5c5');
      if (occupant.firing && Math.floor(t * 20) % 2) px(ctx, gunX + face * 3, y - 10, 2, 2, '#ffe27a');
    }
    px(ctx, x + half, y - 15, 3, 15, wc ? '#405d64' : '#6a4b32');
    px(ctx, x + half + 1, y - 8, 1, 1, '#e0c060');
    if (actor.beam?.t > 0 && actor.beam.floor === room.floor) {
      px(ctx, Math.min(actor.x, actor.beam.x), y - 9, Math.abs(actor.beam.x - actor.x), 1, '#ffe27a');
    }
  }

  // A loading bar: v in 0..1.
  function bar(ctx, x, y, w, v, fg, bg) {
    v = Math.max(0, Math.min(1, v));
    px(ctx, x - 1, y - 1, w + 2, 4, '#000');
    px(ctx, x, y, w, 2, bg || '#333');
    px(ctx, x, y, Math.round(w * v), 2, fg);
  }
  const healthColor = (v) => (v > 0.6 ? '#4caf50' : v > 0.3 ? '#ffc107' : '#f44336');

  function drawHeart(ctx, x, y, color) {
    px(ctx, x, y, 2, 2, color);
    px(ctx, x + 3, y, 2, 2, color);
    px(ctx, x, y + 1, 5, 2, color);
    px(ctx, x + 1, y + 3, 3, 1, color);
    px(ctx, x + 2, y + 4, 1, 1, color);
  }

  // ---------- palettes ----------
  const SKIN = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524'];
  const HAIR = ['#2b1b0e', '#6b3e1e', '#d8b55b', '#a33a2a', '#9a9a9a'];
  const SHIRT = ['#c0392b', '#2980b9', '#27ae60', '#8e44ad', '#f39c12', '#16a085', '#d35400', '#7f8c8d'];

  function lerpColor(a, b, t) {
    if (a.length === 4) a = '#' + a.slice(1).replace(/./g, '$&$&');
    if (b.length === 4) b = '#' + b.slice(1).replace(/./g, '$&$&');
    const pa = parseInt(a.slice(1), 16);
    const pb = parseInt(b.slice(1), 16);
    const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
    const g = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
    const bl = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
    return '#' + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1);
  }
  const SKY_KEYS = [
    [0, '#070a22'], [4.5, '#0d1238'], [6, '#e3876a'], [7.5, '#88c4ee'], [17, '#7ab8e6'], [19, '#ef8a5a'], [20.5, '#3b2a60'], [22, '#0a0d2a'], [24, '#070a22'],
  ];
  function skyColor(hour) {
    for (let i = 0; i < SKY_KEYS.length - 1; i++) {
      const a = SKY_KEYS[i];
      const b = SKY_KEYS[i + 1];
      if (hour >= a[0] && hour <= b[0]) return lerpColor(a[1], b[1], (hour - a[0]) / (b[0] - a[0]));
    }
    return SKY_KEYS[0][1];
  }
  function darkness(hour) {
    if (hour >= 7.5 && hour <= 18.5) return 0;
    if (hour > 18.5 && hour < 21.5) return (hour - 18.5) / 3;
    if (hour > 4.5 && hour < 7.5) return 1 - (hour - 4.5) / 3;
    return 1;
  }

  // ---------- static building layer ----------
  function buildStatic() {
    const c = document.createElement('canvas');
    c.width = C.WORLD_W;
    c.height = C.WORLD_H;
    const g = c.getContext('2d');
    // under the building: the old cemetery
    px(g, 0, UNDER_Y, C.WORLD_W, C.UNDER_H, '#2a1d14');
    for (let i = 0; i < 260; i++) {
      const x = (i * 97) % C.WORLD_W;
      const y = UNDER_Y + 6 + ((i * 53) % (C.UNDER_H - 8));
      px(g, x, y, 1, 1, i % 3 ? '#3a2a1c' : '#1c130c');
    }
    for (let clump = 0; clump < 95; clump++) {
      const rx = (clump * 137 + clump * clump * 3) % C.WORLD_W;
      const ry = UNDER_Y + 5 + (clump * 47 + clump * clump) % (C.UNDER_H - 12);
      const width = 2 + clump % 5;
      px(g, rx, ry, width, 1, clump % 3 ? '#493322' : '#1c1713');
      px(g, rx + 1, ry + 1, Math.max(1, width - 2), 1, '#38291d');
    }
    for (let root = 0; root < 20; root++) {
      const rx = root * 21;
      px(g, rx, UNDER_Y + 2, 1, 5 + root % 7, '#78915c');
      px(g, rx, UNDER_Y + 5, 3, 1, '#526b45');
    }
    for (let x = 0; x < C.WORLD_W; x += 3) {
      const depth = 1 + (x * 7) % 4;
      px(g, x, UNDER_Y, 3, depth, '#51452d');
      px(g, x, UNDER_Y + depth, 2, 1, '#716042');
    }
    for (let i = 0; i < 9; i++) {
      // tombstones
      const x = 14 + i * 42 + ((i * 13) % 11);
      const y = UNDER_Y + 18 + ((i * 7) % 22);
      if (x > 104 && x < 284) continue;
      px(g, x, y, 9, 12, '#8b8b8b');
      px(g, x + 1, y - 2, 7, 2, '#8b8b8b');
      px(g, x + 2, y - 3, 5, 1, '#8b8b8b');
      px(g, x + 3, y + 2, 3, 1, '#555');
      px(g, x + 4, y + 1, 1, 4, '#555');
      px(g, x - 2, y + 12, 13, 2, '#1c130c');
    }
    for (let i = 0; i < 6; i++) {
      // bones & skulls
      const x = 20 + i * 61;
      const y = UNDER_Y + 50 + (i % 2) * 6;
      px(g, x, y, 6, 1, '#d9d4c0');
      px(g, x - 1, y - 1, 1, 3, '#d9d4c0');
      px(g, x + 6, y - 1, 1, 3, '#d9d4c0');
      if (i % 2) {
        px(g, x + 12, y - 4, 4, 4, '#d9d4c0');
        px(g, x + 13, y - 3, 1, 1, '#000');
        px(g, x + 15, y - 3, 1, 1, '#000');
      }
    }
    // roof
    px(g, 0, C.ROOF_H - 6, C.WORLD_W, 6, '#3d3d46');
    px(g, 0, C.ROOF_H - 7, C.WORLD_W, 1, '#6b6b75');
    // water tower and rooftop billboard
    px(g, 330, C.ROOF_H - 24, 18, 14, '#7b5a3a');
    px(g, 331, C.ROOF_H - 26, 16, 2, '#5e432a');
    px(g, 333, C.ROOF_H - 10, 2, 4, '#444');
    px(g, 343, C.ROOF_H - 10, 2, 4, '#444');
    px(g, 26, C.ROOF_H - 18, 2, 12, '#7b8590');
    px(g, 88, C.ROOF_H - 18, 2, 12, '#7b8590');
    px(g, 18, C.ROOF_H - 32, 80, 15, '#40212b');
    px(g, 19, C.ROOF_H - 31, 78, 13, '#171d2b');
    px(g, 19, C.ROOF_H - 31, 78, 1, '#f2bb5a');
    text(g, 'Yupikaey MFs', 34, C.ROOF_H - 27, '#ffec9c', 1, true);
    // machine rooms on top of the shafts
    C.ELEVATORS.forEach((def, i) => {
      const x = C.SHAFT_X0 + i * C.SHAFT_W;
      px(g, x + 1, C.ROOF_H - 16, C.SHAFT_W - 2, 10, def.service ? '#4a4a2a' : '#2e2e38');
      px(g, x + 1, C.ROOF_H - 16, C.SHAFT_W - 2, 1, '#555');
    });

    for (let f = C.MIN_FLOOR; f < C.FLOORS; f++) {
      const y = floorTop(f);
      const type = f === -1 ? 'engine' : f === -2 ? 'carpark' : C.FLOOR_TYPES[f];
      const info = C.FLOOR_INFO[type];
      // hall wall
      px(g, 16, y, C.WORLD_W - 16, FH, info.color);
      px(g, 16, y, C.WORLD_W - 16, 1, lerpColor(info.color, '#000000', 0.35));
      const mortar = lerpColor(info.color, '#172133', 0.3);
      for (let row = 0; row < 3; row++) {
        px(g, 16, y + row * 6 + 2, C.WORLD_W - 16, 1, mortar);
        for (let bx = 18 + (row % 2) * 9; bx < C.WORLD_W; bx += 18) {
          px(g, bx, y + row * 6 + 2, 1, 6, mortar);
          px(g, bx + 2, y + row * 6 + 3, 5, 1, lerpColor(info.color, '#ffffff', 0.07));
        }
      }
      px(g, 16, y + 18, C.WORLD_W - 16, 4, type === 'apartment' ? '#735039' : '#435163');
      for (let plank = 18; plank < C.WORLD_W; plank += 12) {
        px(g, plank, y + 19, 9, 1, type === 'apartment' ? '#98704b' : '#657487');
        px(g, plank + 10, y + 19, 1, 3, '#222e3c');
      }
      for (const lampX of [34, 96, 296, 378]) {
        for (let glow = 3; glow > 0; glow--) {
          px(g, lampX - glow * 2, y + 2, glow * 4 + 1, 3 + glow * 2,
            lerpColor(info.color, '#ffe4a3', (4 - glow) * 0.035));
        }
        px(g, lampX - 2, y + 2, 5, 1, '#283342');
        px(g, lampX - 1, y + 3, 3, 1, '#ffe6ad');
      }
      if (C.CHRISTMAS_FLOORS.includes(f)) {
        px(g, 285, y + 1, C.WORLD_W - 285, 1, '#27633f');
        for (let light = 288; light < C.WORLD_W - 2; light += 6) {
          px(g, light, y + 2, 2, 2, ['#ffe36b', '#f05a62', '#78dffa'][Math.floor((light - 288) / 6) % 3]);
        }
      }
      // wainscot
      px(g, 16, y + 15, C.WORLD_W - 16, 1, lerpColor(info.color, '#ffffff', 0.15));
      // floor slab
      px(g, 0, y + FH - 2, C.WORLD_W, 2, '#22252b');
      px(g, 0, y + FH - 2, C.WORLD_W, 1, '#727780');
      // stairs
      px(g, 0, y, 16, FH - 2, '#2b2b33');
      for (let k = 0; k < 6; k++) px(g, 2 + k * 2, y + FH - 4 - k * 3, 4, 1, '#55555f');
      // left / right doors
      C.LEFT_DOORS.concat(C.RIGHT_DOORS).forEach((dx, k) => {
        if (f <= 0) return;
        const doorColor = type === 'apartment' ? '#5b3a1e' : type === 'office' ? '#9aa6b2' : type === 'servers' ? '#3c4f4f' : type === 'storage' ? '#6b5a2e' : '#555';
        px(g, dx - 5, y + 6, 10, 16, '#1d1d1d');
        px(g, dx - 4, y + 7, 8, 15, doorColor);
        px(g, dx - 4, y + 7, 8, 1, lerpColor(doorColor, '#ffffff', 0.18));
        px(g, dx - 4, y + 8, 1, 13, lerpColor(doorColor, '#ffffff', 0.12));
        px(g, dx + 3, y + 8, 1, 14, lerpColor(doorColor, '#000000', 0.25));
        px(g, dx + 2, y + 14, 1, 1, '#e0c060');
        if (type === 'office') px(g, dx - 2, y + 9, 4, 3, '#cfe6f5');
        if (k === 1 || k === 4) {
          // room plate
          px(g, dx - 2, y + 3, 5, 2, '#d8d0b0');
        }
      });
      // decorations
      if (type === 'servers') {
        [184, 204, 224, 244].forEach(() => {});
        for (let k = 0; k < 3; k++) {
          const rx = 286 + k * 0;
          void rx;
        }
      }
      if (type === 'storage') {
        px(g, 288, y + 15, 7, 7, '#a57c3a');
        px(g, 289, y + 16, 5, 1, '#c79b52');
        px(g, 368, y + 12, 8, 10, '#8a6a2f');
        px(g, 366, y + 18, 5, 4, '#a57c3a');
      }
      if (type === 'canteen') {
        px(g, 18, y + 3, 83, 18, '#b8c2a0');
        for (let tile = 18; tile < 101; tile += 8) px(g, tile, y + 12, 1, 8, '#889a7c');
        px(g, 22, y + 15, 73, 6, '#758b8a');
        px(g, 22, y + 14, 73, 2, '#d3ddce');
        [32, 52, 72].forEach((x) => {
          px(g, x, y + 11, 12, 3, '#343e42');
          px(g, x + 1, y + 10, 10, 2, '#d5ba66');
        });
        text(g, 'CANTEEN', 40, y + 3, '#314831');
        [26, 62, 298, 334, 404, 440].forEach((x) => {
          px(g, x, y + 15, 22, 2, '#b18152');
          px(g, x + 2, y + 17, 2, 5, '#684b35');
          px(g, x + 18, y + 17, 2, 5, '#684b35');
          px(g, x + 6, y + 13, 9, 2, '#e3ead7');
          px(g, x + 8, y + 13, 4, 1, '#71934c');
          px(g, x - 3, y + 17, 4, 4, '#85493d');
          px(g, x + 15, y + 17, 4, 4, '#85493d');
        });
        px(g, 360, y + 4, 37, 17, '#b8c2a0');
        px(g, 387, y + 5, 10, 16, '#9cb2ad');
        px(g, 388, y + 6, 8, 14, '#d4e4dc');
        px(g, 389, y + 12, 6, 1, '#839d98');
        px(g, 394, y + 8, 1, 3, '#4d6864');
        px(g, 360, y + 15, 26, 6, '#758b8a');
        px(g, 359, y + 14, 28, 2, '#d3ddce');
        px(g, 366, y + 12, 8, 2, '#d5ba66');
      }
      if (type === 'office') {
        if (!C.CHRISTMAS_FLOORS.includes(f)) {
          px(g, 368, y + 16, 3, 6, '#3b2a1a');
          px(g, 366, y + 12, 7, 5, '#3f8f3f');
          px(g, 367, y + 12, 2, 3, '#86bc62');
        }
        px(g, 29, y + 10, 9, 7, '#302d3f');
        px(g, 30, y + 11, 7, 5, '#7196ab');
        px(g, 31, y + 12, 4, 1, '#d4e4b7');
      }
      if (type === 'apartment') {
        px(g, 29, y + 9, 8, 8, '#493a36');
        px(g, 30, y + 10, 6, 6, '#92b7b2');
        px(g, 30, y + 14, 6, 2, '#4e795b');
        px(g, 33, y + 11, 2, 2, '#ffe6ad');
        px(g, 370, y + 18, 8, 4, '#88583d');
        px(g, 373, y + 11, 1, 8, '#557b46');
        px(g, 369, y + 12, 5, 3, '#6d9d50');
        px(g, 373, y + 9, 4, 3, '#94b45d');
      }
      if (type === 'service') {
        px(g, 16, y + 3, C.WORLD_W - 16, 2, '#777');
        px(g, 16, y + 8, 80, 1, '#a55');
      }
      if (type === 'engine') {
        px(g, 18, y + 3, 83, 18, '#303c43');
        text(g, 'ENGINE ROOM', 29, y + 2, '#e5e9d8');
        px(g, 20, y + 8, 77, 2, '#b99b63');
        px(g, 25, y + 9, 2, 5, '#b99b63');
        px(g, 86, y + 9, 2, 6, '#b99b63');
        px(g, 21, y + 12, 21, 9, '#344c54');
        px(g, 23, y + 13, 17, 7, '#78959a');
        px(g, 25, y + 14, 12, 1, '#c0d0c9');
        px(g, 28, y + 16, 8, 3, '#46626a');
        px(g, 42, y + 15, 5, 3, '#b8c2b5');
        px(g, 47, y + 11, 21, 10, '#394b52');
        px(g, 49, y + 12, 17, 8, '#71878a');
        px(g, 54, y + 13, 7, 6, '#26383f');
        px(g, 55, y + 14, 5, 4, '#a8bbaf');
        px(g, 57, y + 14, 1, 4, '#455f65');
        px(g, 70, y + 11, 11, 10, '#435960');
        px(g, 72, y + 12, 7, 4, '#26383f');
        px(g, 73, y + 13, 2, 2, '#82d29c');
        px(g, 77, y + 13, 2, 2, '#e9b465');
        px(g, 82, y + 15, 14, 6, '#697a74');
        px(g, 84, y + 16, 10, 1, '#c3cabc');
        px(g, 286, y + 2, 96, 19, '#30373a');
        px(g, 287, y + 2, 1, 19, '#89908a');
        text(g, 'STAFF STORE', 311, y + 2, '#e4dfc8');
        px(g, 291, y + 8, 10, 13, '#66736b');
        px(g, 293, y + 9, 6, 11, '#39483f');
        px(g, 298, y + 14, 1, 1, '#d6c58d');
        px(g, 306, y + 8, 31, 13, '#1e2828');
        px(g, 307, y + 10, 29, 1, '#a8a894');
        px(g, 307, y + 16, 29, 1, '#a8a894');
        px(g, 310, y + 8, 6, 2, '#c4b279');
        px(g, 320, y + 8, 6, 2, '#8eab9a');
        px(g, 310, y + 12, 5, 4, '#a48c60');
        px(g, 319, y + 12, 6, 4, '#778b78');
        px(g, 328, y + 12, 5, 4, '#bbc0ac');
        px(g, 345, y + 9, 11, 11, '#6d7f72');
        px(g, 347, y + 10, 7, 7, '#a7b3a0');
        px(g, 348, y + 17, 5, 2, '#a7b3a0');
        px(g, 350, y + 19, 1, 1, '#a7b3a0');
        px(g, 361, y + 14, 14, 7, '#8a7049');
        px(g, 362, y + 15, 12, 1, '#c1a06d');
        px(g, 367, y + 15, 1, 5, '#5e5038');
      }
      if (type === 'carpark') {
        px(g, 18, y + 4, 83, 17, '#2b343a');
        px(g, 20, y + 19, 80, 1, '#e7dc93');
        text(g, 'CAR PARK', 38, y + 3, '#d4dedf');
        px(g, 286, y + 4, 96, 17, '#2b343a');
        px(g, 288, y + 19, 92, 1, '#e7dc93');
        text(g, 'CAR PARK', 313, y + 3, '#d4dedf');
        [27, 303].forEach((x) => {
          px(g, x, y + 9, 58, 9, '#14191b');
          px(g, x + 1, y + 10, 56, 7, '#ffd34e');
          text(g, '!', x + 3, y + 11, '#202020');
          text(g, 'WATCH CARS', x + 9, y + 11, '#202020');
        });
      }
      if (f >= 0) {
        // The new wing has a quiet service corridor beyond the original rooms.
        px(g, 410, y + 3, 14, 11, '#354b50');
        px(g, 411, y + 4, 12, 9, f % 2 ? '#829f99' : '#9aaf9f');
        px(g, 413, y + 6, 8, 1, '#d7dfca');
        px(g, 413, y + 8, 5 + f % 3, 1, '#d7dfca');
        px(g, 454, y + 3, 2, 15, '#758781');
        px(g, 457, y + 4, 6, 5, '#394b4b');
        px(g, 458, y + 5, 4, 3, f % 3 ? '#8bb6a5' : '#d6bd78');
      }
      if (f === C.STAFF_HIDEOUT_FLOOR) {
        px(g, C.STAFF_HIDEOUT_X - 5, y + 6, 10, 16, '#1d1d1d');
        px(g, C.STAFF_HIDEOUT_X - 4, y + 7, 8, 15, '#47665c');
        px(g, C.STAFF_HIDEOUT_X - 4, y + 7, 8, 1, lerpColor('#47665c', '#ffffff', 0.18));
        px(g, C.STAFF_HIDEOUT_X - 4, y + 8, 1, 13, lerpColor('#47665c', '#ffffff', 0.12));
        px(g, C.STAFF_HIDEOUT_X + 3, y + 8, 1, 14, lerpColor('#47665c', '#000000', 0.25));
        px(g, C.STAFF_HIDEOUT_X + 2, y + 14, 1, 1, '#e0c060');
        text(g, 'HIDE', C.STAFF_HIDEOUT_X - 7, y, '#d6f1dc');
        text(g, 'STAFF', 360, y + 3, '#d6f1dc');
      }
      if (f === 0) {
        // lobby: reception desk + revolving doors
        px(g, 300, y + 13, 50, 9, '#7a4b2a');
        px(g, 300, y + 13, 50, 1, '#a8764a');
        px(g, 18, y + 4, 10, 18, '#9fd3e8');
        px(g, 22, y + 4, 1, 18, '#6aa');
        px(g, C.WORLD_W - 12, y + 4, 10, 18, '#9fd3e8');
        px(g, C.WORLD_W - 8, y + 4, 1, 18, '#6aa');
        px(g, C.STAFF_QUARTERS_X - 6, y + 6, 12, 16, '#1d1d1d');
        px(g, C.STAFF_QUARTERS_X - 5, y + 7, 10, 15, '#47665c');
        px(g, C.STAFF_QUARTERS_X - 5, y + 7, 10, 1, lerpColor('#47665c', '#ffffff', 0.18));
        px(g, C.STAFF_QUARTERS_X - 5, y + 8, 1, 13, lerpColor('#47665c', '#ffffff', 0.12));
        px(g, C.STAFF_QUARTERS_X + 4, y + 8, 1, 14, lerpColor('#47665c', '#000000', 0.25));
        px(g, C.STAFF_QUARTERS_X - 3, y + 9, 6, 5, '#29483f');
        px(g, C.STAFF_QUARTERS_X - 2, y + 10, 4, 3, '#90b9a2');
        px(g, C.STAFF_QUARTERS_X - 3, y + 17, 6, 1, '#29483f');
        px(g, C.STAFF_QUARTERS_X - 3, y + 19, 6, 1, '#618779');
        px(g, C.STAFF_QUARTERS_X + 3, y + 14, 1, 1, '#e0c060');
        text(g, 'REST', C.STAFF_QUARTERS_X - 7, y, '#d6f1dc');
      }
      if (C.TOILETS.some((spot) => spot.floor === f)) {
        const x = C.TOILETS.find((spot) => spot.floor === f).x;
        px(g, x - 9, y + 1, 19, 21, '#d4dfd6');
        drawWcDoor(g, x, y, false);
        text(g, 'WC', x - 3, y + 2, '#244347');
      }
      // floor number on the stair wall
      const lab = KOE.sim.floorLabel(f);
      px(g, 1, y + 2, textW(lab) + 2, 7, '#000');
      text(g, lab, 2, y + 3, '#ffd54f');
      // shafts
      C.ELEVATORS.forEach((def, i) => {
        const x = C.SHAFT_X0 + i * C.SHAFT_W;
        const served = def.floors.indexOf(f) !== -1;
        px(g, x, y, C.SHAFT_W, FH - 2, '#141419');
        px(g, x, y, 1, FH - 2, '#000');
        px(g, x + C.SHAFT_W - 1, y, 1, FH - 2, '#000');
        px(g, x + 1, y, 1, FH - 2, '#35434f');
        px(g, x + C.SHAFT_W - 2, y, 1, FH - 2, '#26333e');
        for (let bolt = 4; bolt < FH - 2; bolt += 10) {
          px(g, x + 1, y + bolt, 1, 1, '#87949b');
          px(g, x + C.SHAFT_W - 2, y + bolt, 1, 1, '#657482');
        }
        if (served) {
          // landing door frame
          px(g, x + 2, y + 1, C.SHAFT_W - 4, 1, def.service ? '#a89a3a' : '#8a8a96');
          px(g, x + 2, y + 1, 1, FH - 3, def.service ? '#a89a3a' : '#8a8a96');
          px(g, x + C.SHAFT_W - 3, y + 1, 1, FH - 3, def.service ? '#a89a3a' : '#8a8a96');
        } else {
          // this elevator does NOT stop here: bricked wall pattern
          for (let r = 0; r < 5; r++) for (let q = 0; q < 3; q++) px(g, x + 3 + q * 6 + (r % 2) * 3, y + 2 + r * 4, 5, 3, '#25202a');
        }
      });
    }
    return c;
  }

  // ---------- sprites ----------
  function drawHuman(ctx, x, y, look, gender, opts) {
    // x = center, y = feet
    opts = opts || {};
    x = Math.round(x);
    y = Math.round(y);
    const skin = opts.skin || SKIN[look[0] % SKIN.length];
    const hair = opts.hair || HAIR[look[1] % HAIR.length];
    const shirt = opts.shirt || SHIRT[look[2] % SHIRT.length];
    const pants = opts.pants || '#2c3e50';
    const moving = !!opts.walk && !opts.sitting;
    const gait = moving ? Math.floor(opts.walk / 3) % 4 : 0;
    const stride = [0, 1, 0, -1][gait];
    const phase = (opts.time || 0) + (opts.seed === undefined ? look[0] + look[1] * 0.3 : opts.seed * 0.37);
    const blink = opts.time !== undefined && phase % 4.5 > 4.35;
    const lift = moving ? gait % 2 : !opts.sitting && opts.time !== undefined && Math.sin(phase * 2) > 0.92 ? 1 : 0;
    const swing = moving ? stride : opts.working ? Math.floor(phase * 5) % 2 : 0;
    const idlePose = !moving && !opts.working && !opts.sitting && opts.time !== undefined ?
      ((Math.floor(phase / 3) % 3) + 3) % 3 : 0;
    const leftArm = swing - (idlePose === 1 ? 2 : 0);
    const rightArm = -swing - (idlePose === 2 ? 2 : 0);
    const big = opts.big ? 1 : 0;
    const outline = '#171c28';
    const shirtShadow = lerpColor(shirt, outline, 0.3);
    const skinShadow = lerpColor(skin, '#70442f', 0.3);
    if (opts.lying) {
      px(ctx, x - 7, y - 5, 5, 5, outline);
      px(ctx, x - 2, y - 4, 7, 4, outline);
      px(ctx, x + 4, y - 3, 4, 3, outline);
      px(ctx, x - 6, y - 4, 3, 3, skin);
      px(ctx, x - 6, y - 4, 3, 1, opts.cap || hair);
      px(ctx, x - 5, y - 2, 2, 1, outline);
      px(ctx, x - 1, y - 3, 5, 2, shirt);
      px(ctx, x - 1, y - 3, 3, 1, lerpColor(shirt, '#ffffff', 0.2));
      px(ctx, x, y - 1, 3, 1, skin);
      px(ctx, x + 4, y - 2, 3, 1, pants);
      px(ctx, x + 7, y - 2, 2, 2, outline);
      return;
    }
    const legH = opts.sitting ? 1 : 3 + big;
    const bodyH = 4 + big;
    const bodyTop = y - legH - bodyH;
    const bodyX = x - 1 - big;
    const bodyW = 3 + big * 2;
    px(ctx, bodyX - 1, bodyTop - 1, bodyW + 2, bodyH + 2, outline);
    if (gender === 'f') {
      px(ctx, x - 1 + stride, y - 2, 1, 2, skin);
      px(ctx, x + 1 - stride, y - 2, 1, 2, skin);
      px(ctx, x - 3 - big, y - legH - 1, 7 + big * 2, 3, outline);
      px(ctx, x - 2 - big, y - legH, 5 + big * 2, 2, opts.skirt || shirt);
      px(ctx, x - 1 - big, y - legH, 1, 2, lerpColor(opts.skirt || shirt, '#ffffff', 0.15));
    } else {
      px(ctx, x - 1 - big + stride, y - legH, 1 + big, legH, pants);
      px(ctx, x + 1 - stride, y - legH, 1 + big, legH, pants);
    }
    px(ctx, x - 2 - big + stride, y - 1 - (opts.stairs && gait % 2 ? 2 : 0), 2 + big, 1, outline);
    px(ctx, x + 1 - stride, y - 1 - (opts.stairs && !(gait % 2) ? 2 : 0), 2 + big, 1, outline);
    px(ctx, bodyX, bodyTop, bodyW, bodyH, shirt);
    px(ctx, bodyX, bodyTop, 1, bodyH - 1, lerpColor(shirt, '#ffffff', 0.2));
    px(ctx, bodyX + bodyW - 1, bodyTop + 1, 1, bodyH - 1, shirtShadow);
    px(ctx, bodyX - 1, bodyTop + 1 + leftArm, 1, bodyH - 1, shirtShadow);
    px(ctx, bodyX + bodyW, bodyTop + 1 + rightArm, 1, bodyH - 1, shirtShadow);
    px(ctx, bodyX - 1, bodyTop + bodyH + leftArm, 1, 1, skin);
    px(ctx, bodyX + bodyW, bodyTop + bodyH + rightArm, 1, 1, skin);
    if (opts.sitting) px(ctx, x + 2, y - 1, 3, 1, pants);
    const headY = bodyTop - 3 - big - lift;
    const hairExtra = gender === 'f' ? 1 : 0;
    px(ctx, bodyX - 1 - hairExtra, headY - 2, bodyW + 2 + hairExtra * 2, 6 + big, outline);
    px(ctx, bodyX, headY, bodyW, 3 + big, skin);
    px(ctx, bodyX + bodyW - 1, headY + 1, 1, 2 + big, skinShadow);
    px(ctx, bodyX, headY - 1, bodyW, 1 + (gender === 'f' ? 1 : 0), hair);
    px(ctx, bodyX, headY - 1, Math.max(1, bodyW - 2), 1, lerpColor(hair, '#ffffff', 0.2));
    if (gender === 'f') {
      px(ctx, x - 2 - big, headY, 1, 4 + big, hair);
      px(ctx, x + 2 + big, headY, 1, 4 + big, hair);
    }
    if (opts.profile && !opts.sitting) {
      const face = opts.face || 1;
      px(ctx, x + face * (1 + big), headY + 1, 1, 1, blink ? skinShadow : '#111720');
      px(ctx, x + face * (2 + big), headY + 2, 1, 1, skin);
      px(ctx, x - face * (1 + big), headY + 2, 1, 1, skinShadow);
    } else {
      px(ctx, bodyX, headY + 1, 1, 1, blink ? skinShadow : '#111720');
      px(ctx, bodyX + bodyW - 1, headY + 1, 1, 1, blink ? skinShadow : '#111720');
      px(ctx, x, headY + 2 + big, 1, 1, lerpColor(skin, '#5d3440', 0.4));
    }
    if (opts.cap) {
      px(ctx, x - 3 - big, headY - 3, 7 + big * 2, 3, outline);
      px(ctx, x - 2 - big, headY - 2, 5 + big * 2, 2, opts.cap);
      px(ctx, bodyX, headY - 2, bodyW, 1, lerpColor(opts.cap, '#ffffff', 0.25));
    }
    if (opts.tie) {
      px(ctx, x - 1, bodyTop, 3, 1, '#cfd8dc');
      px(ctx, x, bodyTop, 1, 3, opts.tie);
    }
    if (opts.angry) {
      if (opts.profile && !opts.sitting) {
        const face = opts.face || 1;
        px(ctx, x + face * (1 + big), headY, 1, 1, '#000');
        px(ctx, x + face * (1 + big), headY + 2 + big, 2, 1, '#b71c1c');
      } else {
        px(ctx, x - 1 - big, headY + 1, 1, 1, '#000');
        px(ctx, x + 1 + big, headY + 1, 1, 1, '#000');
        px(ctx, x - 1 - big, headY + 2 + big, 3 + big * 2, 1, '#b71c1c');
      }
    }
    return headY;
  }

  function drawDog(ctx, x, y, t, face, breed, stairs = false) {
    x = Math.round(x);
    y = Math.round(y);
    const f = face || 1;
    const step = Math.floor(t * 8) % 2;
    const colors = C.DOG_BREEDS[breed] || C.DOG_BREEDS.mixed;
    const long = breed === 'dachshund' ? 3 : 0;
    const bodyOffset = f > 0 ? long : 0;
    px(ctx, x - 4 - bodyOffset, y - 5, 8 + long, 5, colors.shade);
    px(ctx, x + f * 3 - (f < 0 ? 2 : 0) - 1, y - 7, 5, 5, colors.shade);
    px(ctx, x - 3 - bodyOffset, y - 4, 6 + long, 3, colors.coat);
    px(ctx, x - 2 - bodyOffset, y - 4, 4 + long, 1, colors.highlight);
    px(ctx, x + f * 3 - (f < 0 ? 2 : 0), y - 6, 3, 3, colors.coat);
    px(ctx, x + f * 2, y - (breed === 'shepherd' ? 8 : 7), 1, breed === 'labrador' ? 4 : 3, colors.ear);
    px(ctx, x + f * 4, y - 5, 1, 1, '#151b26');
    px(ctx, x + f * 6, y - 5, 1, 1, '#000');
    px(ctx, x - 3 - bodyOffset + step, y - 1 - (stairs ? step * 2 : 0), 1, 1, colors.ear);
    px(ctx, x + 2 + (f < 0 ? long : 0) - step, y - 1, 1, 1, colors.ear);
    px(ctx, x - f * (4 + long), y - 6 + step, 1, 2, colors.coat);
  }
  function drawChicken(ctx, x, y, t, face, stairs = false) {
    x = Math.round(x);
    y = Math.round(y);
    const f = face || 1;
    const bob = Math.floor(t * 6) % 2;
    px(ctx, x - 3, y - 5, 6, 5, '#39414a');
    px(ctx, x + f * 1 - 1, y - 7 - bob, 4, 4, '#39414a');
    px(ctx, x - 2, y - 4, 4, 3, '#f5f5f5');
    px(ctx, x - 1, y - 3, 2, 1, '#bfc9d3');
    px(ctx, x + f * 1, y - 6 - bob, 2, 2, '#f5f5f5');
    px(ctx, x + f * 1, y - 5 - bob, 1, 1, '#151b26');
    px(ctx, x + f * 1, y - 7 - bob, 2, 1, '#e53935');
    px(ctx, x + f * 3 - (f < 0 ? 1 : 0), y - 5 - bob, 1, 1, '#ffb300');
    px(ctx, x - 1 + bob, y - 1 - (stairs ? bob * 2 : 0), 1, 1, '#ffb300');
    px(ctx, x + 1 - bob, y - 1, 1, 1, '#ffb300');
  }

  function drawReindeer(ctx, x, y, t, face, stairs = false) {
    x = Math.round(x);
    y = Math.round(y);
    const f = face || 1;
    const step = Math.floor(t * 7) % 2;
    px(ctx, x - 6, y - 10, 12, 6, '#915832');
    px(ctx, x - 3, y - 5, 6, 2, '#c39466');
    for (const leg of [-5, -2, 2, 4]) {
      const raised = stairs && (leg < 0 ? step : !step);
      px(ctx, x + leg + (leg < 0 ? step : -step), y - 4, 1, raised ? 2 : 4, '#633b27');
    }
    px(ctx, x + f * 5 - 1, y - 15, 3, 10, '#915832');
    px(ctx, x + f * 6 - 2, y - 16, 5, 4, '#b57b4a');
    px(ctx, x + f * 8, y - 14, 2, 2, '#ef4c51');
    px(ctx, x + f * 6, y - 15, 1, 1, '#161b25');
    px(ctx, x + f * 4, y - 21, 1, 6, '#d6bd8b');
    px(ctx, x + f * 7, y - 21, 1, 5, '#d6bd8b');
    px(ctx, x + f * 4 - 2, y - 20, 3, 1, '#d6bd8b');
    px(ctx, x + f * 7, y - 19, 3, 1, '#d6bd8b');
    px(ctx, x + f * 4 - 1, y - 11, 4, 1, '#c62d3e');
    px(ctx, x + f * 4, y - 10, 2, 2, '#ffe086');
    px(ctx, x - f * 7, y - 11 + step, 2, 3, '#ded5bd');
  }

  function drawHolidayCharacter(ctx, type, x, y, t, inc, lying = false) {
    x = Math.round(x);
    y = Math.round(y);
    const santa = type === 'santa';
    if (lying) {
      ctx.save();
      ctx.translate(x, y - 2);
      ctx.rotate(-Math.PI / 2);
      drawHolidayCharacter(ctx, type, 0, 0, t, { ...inc, mode: 'down', antic: null, strikeT: 0 });
      ctx.restore();
      px(ctx, x - 6, y - 3, 3, 1, santa ? '#fff0d6' : '#81c34a');
      px(ctx, x - 2, y - 1, 4, 1, santa ? '#e5b094' : '#81c34a');
      px(ctx, x + 2, y - 1, 3, 1, '#20232a');
      return;
    }
    if (santa && inc.antic === 'binPoo' && inc.anticT > 0 && !inc.scaled) {
      ctx.save();
      ctx.translate(x, y - 8);
      ctx.scale(0.64, 0.5);
      drawHolidayCharacter(ctx, type, 0, 0, t, { ...inc, scaled: true });
      ctx.restore();
      px(ctx, x - 7, y - 10, 4, 2, '#cb283b');
      px(ctx, x + 4, y - 10, 4, 2, '#cb283b');
      px(ctx, x - 8, y - 8, 3, 3, '#20232a');
      px(ctx, x + 6, y - 8, 3, 3, '#20232a');
      return;
    }
    if (!inc.scaled) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(santa ? 0.64 : 0.75, santa ? inc.santaMeal?.phase === 'eating' && canteenSeated(inc) ? 0.48 : 0.64 : 0.75);
      drawHolidayCharacter(ctx, type, 0, 0, t, { ...inc, scaled: true });
      ctx.restore();
      return;
    }
    const f = inc.face || 1;
    const moving = ['roaming', 'stairs', 'fleeing', 'leaving'].includes(inc.mode) && !inc.antic &&
      (inc.santaMeal?.phase !== 'eating' || !canteenSeated(inc));
    const profile = moving || ['harassing', 'stealing', 'scuffling'].includes(inc.mode) ||
      ['pee', 'vomit'].includes(inc.antic) || inc.strikeT > 0;
    const stride = moving ? Math.floor(t * (santa ? 5 : 10)) % 2 : 0;
    const sway = santa && inc.mode !== 'down' && inc.antic !== 'binPoo' ? Math.round(Math.sin(t * 4) * 2) : 0;
    x += sway;
    const coat = santa ? '#cb283b' : '#96364a';
    const skin = santa ? '#e5b094' : '#81c34a';
    const headY = y - (santa ? 23 : 21) + (inc.antic === 'vomit' ? 3 : 0);
    if (!(santa && inc.antic === 'binPoo' && inc.anticT > 0)) {
      px(ctx, x - 5, y - 4, 4, 3 - stride - (inc.mode === 'stairs' && stride ? 1 : 0), '#20232a');
      px(ctx, x + 2, y - 4 + stride, 4, 3 - stride, '#20232a');
    }
    px(ctx, x - (santa ? 7 : 4), y - 16, santa ? 15 : 9, 12, coat);
    if (santa) px(ctx, x - 8, y - 13, 17, 7, '#e13d49');
    px(ctx, x - 1, y - 16, 3, 11, '#fff0d6');
    px(ctx, x - (santa ? 7 : 4), y - 8, santa ? 15 : 9, 2, '#24232c');
    px(ctx, x - 1, y - 8, 3, 2, '#ffd56c');
    if (profile) {
      const side = (dx, dy, width, height, color) =>
        px(ctx, x + (f > 0 ? dx : -dx - width), headY + dy, width, height, color);
      if (santa) {
        side(-4, 0, 8, 7, '#c58e78');
        side(-3, 0, 7, 6, skin);
        side(-4, 1, 2, 3, '#fff6e3');
        side(1, 1, 3, 1, '#fff6e3');
        side(2, 2, 2, 1, '#25262b');
        side(3, 3, 3, 2, '#f17972');
        side(-3, 4, 7, 4, '#fff6e3');
        side(-1, 7, 5, 2, '#fff6e3');
        side(2, 5, 3, 1, '#d6cbbd');
      } else {
        side(-4, 0, 8, 7, '#699f35');
        side(-3, 0, 7, 6, skin);
        side(-6, 1, 3, 3, '#699f35');
        side(1, 0, 4, 1, '#365829');
        side(1, 2, 3, 2, '#fff080');
        side(3, 2, 1, 2, '#28242b');
        side(3, 4, 3, 2, skin);
        side(1, 5, 5, 1, '#273c28');
        side(3, 5, 1, 1, '#f4eec5');
      }
      side(-4, -2, 9, 2, '#fff6e3');
      side(-4, -5, 7, 3, '#cb283b');
      side(-7, -4, 4, 2, '#cb283b');
      side(-8, -3, 2, 2, '#fff6e3');
    } else {
      px(ctx, x - 4, headY, 9, 7, skin);
      px(ctx, x - 3, headY + 2, 2, 1, '#25262b');
      px(ctx, x + 2, headY + 2, 2, 1, '#25262b');
      if (santa) {
        px(ctx, x - 4, headY + 4, 9, 3, '#fff6e3');
        px(ctx, x - 2, headY + 7, 5, 2, '#fff6e3');
        px(ctx, x, headY + 3, 3, 2, '#f17972');
      } else {
        px(ctx, x - 6, headY + 1, 3, 3, '#699f35');
        px(ctx, x + 5, headY + 1, 3, 3, '#699f35');
        px(ctx, x - 3, headY + 2, 3, 2, '#fff080');
        px(ctx, x + 2, headY + 2, 3, 2, '#fff080');
        px(ctx, x - 2, headY + 2, 1, 2, '#28242b');
        px(ctx, x + 3, headY + 2, 1, 2, '#28242b');
        px(ctx, x - 4, headY, 4, 1, '#365829');
        px(ctx, x + 2, headY, 4, 1, '#365829');
        px(ctx, x - 3, headY + 5, 7, 1, '#273c28');
        px(ctx, x - 1, headY + 5, 2, 1, '#f4eec5');
      }
      px(ctx, x - 4, headY - 2, 9, 2, '#fff6e3');
      px(ctx, x - 2, headY - 5, 7, 3, '#cb283b');
      px(ctx, x + 3, headY - 4, 4, 2, '#cb283b');
      px(ctx, x + 6, headY - 3, 2, 2, '#fff6e3');
    }
    if (!santa) {
      px(ctx, x - 7, y - 14, 2, 5, '#689b38');
      px(ctx, x + 5, y - 14, 2, 5, '#689b38');
    }
    const gesture = Math.floor(t * 8) % 2;
    const armX = x + f * (santa ? 8 : 5);
    if (inc.strikeT > 0) {
      const reach = 6 + Math.round(Math.sin(inc.strikeT / 0.8 * Math.PI) * 5);
      const strikeFace = inc.strikeFace || f;
      px(ctx, x + strikeFace * 6 - (strikeFace < 0 ? reach : 0), y - 15, reach, 3, coat);
      px(ctx, x + strikeFace * (6 + reach), y - 16, 3, 4, skin);
      text(ctx, 'POW!', x + strikeFace * 15 - 5, y - 27, '#ffef80');
    } else if (santa && inc.antic === 'binPoo' && inc.anticT > 0) {
      px(ctx, x - 10, y - 11, 3, 3, skin);
      px(ctx, x + 8, y - 11, 3, 3, skin);
    } else if (inc.antic === 'pee') {
      px(ctx, x + f * 5, y - 8, 3, 2, skin);
      for (let drop = 0; drop < 9; drop++) {
        px(ctx, x + f * (8 + drop), y - 6 + Math.floor(drop * drop / 12) + gesture, 2, 1, '#ffdc54');
      }
      text(ctx, 'PSSS!', x + f * 12 - (f < 0 ? 20 : 0), y - 19, '#ffe480');
    } else if (inc.antic === 'vomit') {
      for (let drop = 0; drop < 8; drop++) {
        px(ctx, x + f * (5 + drop), headY + 5 + drop * 2 + gesture, 3, 2, '#91a34e');
      }
      px(ctx, armX, y - 12, 3, 3, skin);
      text(ctx, 'BLEURGH!', x + f * 12 - (f < 0 ? 32 : 0), y - 19, '#c7e472');
    } else if (inc.mode === 'harassing') {
      px(ctx, armX, y - 17 - gesture, 5, 2, skin);
      px(ctx, armX + f * 5, y - 20 - gesture, 2, 4, skin);
      const bubbleX = x + (f > 0 ? 13 : -42);
      px(ctx, bubbleX, y - 19, 29, 9, '#fff0d5');
      text(ctx, gesture ? 'HO! HO!' : 'OI! YOU!', bubbleX + 1, y - 17, '#a32e32');
    } else if (inc.mode === 'stealing') {
      px(ctx, armX + f * gesture, y - 12, 7, 2, skin);
      px(ctx, armX + f * 5, y - 10 + gesture, 5, 5, '#d44a56');
      text(ctx, 'SNATCH!', x - 12, santa ? headY - 12 : y - 18, '#ffe480');
    } else if (inc.mode === 'scuffling') {
      const reach = 6 + gesture * 4;
      px(ctx, x + f * 4 - (f < 0 ? reach : 0), y - 15 - gesture, reach, 3, coat);
      px(ctx, x + f * (4 + reach) - (f < 0 ? 2 : 0), y - 16 - gesture, 3, 3, skin);
      px(ctx, x - f * 5, y - 5 - gesture * 3, 5, 2, '#81c34a');
      px(ctx, x - f * 8, y - 6 - gesture * 3, 3, 2, '#20232a');
    } else {
      px(ctx, armX, y - 14 + stride, 2, 5, skin);
      if (santa) {
        px(ctx, x - f * 10, y - 12 + gesture, 3, 6, '#43775b');
        px(ctx, x - f * 10 + 1, y - 14 + gesture, 1, 3, '#43775b');
        text(ctx, 'HIC!', x + 10, y - 20 - gesture, '#ffdba4');
      }
    }
    if (!santa && inc.loot > 0) {
      px(ctx, x - f * 8 - 3, y - 13, 7, 9, '#a88147');
      px(ctx, x - f * 8 - 2, y - 15, 5, 3, '#d5b66c');
      px(ctx, x - f * 8, y - 12, 2, 4, '#d44a56');
    }
  }

  function drawCat(ctx, x, y, t, face = 1, stairs = false) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(face || 1, 1);
    x = 0;
    y = 0;
    px(ctx, x - 3, y - 4, 7, 4, '#56371d');
    px(ctx, x + 1, y - 6, 4, 4, '#56371d');
    px(ctx, x - 2, y - 3, 5, 2, '#ff9800');
    px(ctx, x - 1, y - 3, 3, 1, '#ffc45c');
    px(ctx, x + 2, y - 5, 2, 2, '#ff9800');
    px(ctx, x + 2, y - 6, 1, 1, '#ff9800');
    px(ctx, x + 3, y - 4, 1, 1, '#253238');
    px(ctx, x - 3, y - 5 + (Math.floor(t * 4) % 2), 1, 2, '#ff9800');
    const step = Math.floor(t * 8) % 2;
    px(ctx, x - 2, y - 1 - (stairs && step ? 2 : 0), 1, 1, '#56371d');
    px(ctx, x + 2, y - 1 - (stairs && !step ? 2 : 0), 1, 1, '#56371d');
    ctx.restore();
  }

  function drawBurningPerson(ctx, x, y, t) {
    for (let i = 0; i < 3; i++) {
      const height = 3 + Math.floor((Math.sin(t * 15 + i * 2) + 1) * 2);
      px(ctx, x - 4 + i * 3, y - 4 - height, 3, height, '#ff6d00');
      px(ctx, x - 3 + i * 3, y - 3 - height, 1, height - 1, '#ffe45c');
    }
  }

  function drawKnockoutStars(ctx, x, y, t) {
    const phase = Math.floor(t * 5) % 4;
    for (const [dx, dy] of [[-8 + phase, -9 - phase % 2], [7 - phase, -10 + phase % 2]]) {
      px(ctx, x + dx - 2, y + dy - 1, 5, 3, '#171c28');
      px(ctx, x + dx - 1, y + dy, 3, 1, '#ffffff');
      px(ctx, x + dx, y + dy - 1, 1, 3, '#ffffff');
    }
  }

  const KNOCKOUT_FALL_SECONDS = 0.6;
  function drawFalling(ctx, x, y, age, drawUpright, drawLying) {
    if (!Number.isFinite(age) || age >= KNOCKOUT_FALL_SECONDS) {
      drawLying();
      return;
    }
    const progress = Math.max(0, age) / KNOCKOUT_FALL_SECONDS;
    const tilt = progress * progress * (3 - 2 * progress);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-Math.PI / 2 * tilt);
    ctx.translate(Math.sin(progress * Math.PI) * 2, -Math.sin(progress * Math.PI) * 2);
    drawUpright();
    ctx.restore();
  }

  function drawKnockoutImpact(ctx, x, y, age) {
    if (!Number.isFinite(age) || age < 0.4 || age >= 0.8) return;
    const spread = Math.floor((age - 0.4) * 10);
    px(ctx, x - 10 - spread, y - 4, 3, 1, '#fff3a0');
    px(ctx, x + 8 + spread, y - 4, 3, 1, '#fff3a0');
    px(ctx, x - 2, y - 7 - spread, 1, 2, '#fff3a0');
    px(ctx, x - 12 - spread, y - 2, 5, 2, '#d7c6ae');
    px(ctx, x + 8 + spread, y - 2, 5, 2, '#d7c6ae');
    text(ctx, 'POW!', x - 7, y - 21 - spread, '#ffe680');
  }

  function drawScuffle(ctx, x, y, t) {
    const phase = Math.floor(t * 9) % 4;
    for (let i = 0; i < 4; i++) {
      const dx = [-12, 9, -8, 11][i] + (phase % 2 ? 2 : -2);
      const dy = [-7, -10, -14, -5][i] + (phase + i) % 3;
      px(ctx, x + dx, y + dy, 3, 2, i % 2 ? '#f5dc9a' : '#d8d0bc');
    }
    const sx = x + (phase % 2 ? 4 : -5);
    const sy = y - 12 - phase % 2;
    px(ctx, sx - 3, sy, 7, 2, '#fff17a');
    px(ctx, sx, sy - 3, 2, 7, '#ffb357');
    px(ctx, x - 14 + phase, y - 4, 4, 2, '#d7c6ae');
    px(ctx, x + 11 - phase, y - 3, 4, 2, '#d7c6ae');
    px(ctx, x - 10 + phase * 2, y - 18, 3, 1, '#fff4bd');
    px(ctx, x + 7 - phase, y - 20, 2, 2, '#ffd25b');
  }

  function drawVomit(ctx, x, y, face, t) {
    const phase = Math.floor(t * 8) % 2;
    for (let drop = 0; drop < 6; drop++) {
      px(ctx, x + face * (3 + drop), y - 9 + drop + phase, 1, 1, '#91a34e');
    }
    text(ctx, 'URK!', x + (face > 0 ? 8 : -24), y - 19, '#c7e472');
  }

  function drawBodilyAction(ctx, x, y, face, kind, t, animal) {
    if (kind === 'vomit') {
      drawVomit(ctx, x, y, face, t);
      return;
    }
    const phase = Math.floor(t * 8) % 2;
    const direction = animal ? -face : face;
    const color = kind === 'pee' ? '#fdd835' : '#6d4c41';
    for (let drop = 0; drop < 3; drop++) {
      px(ctx, x + direction * (3 + drop), y - 5 + drop * 2 + phase, 2, 2, color);
    }
  }

  function drawPooPotionBurst(ctx, x, y, remaining, t, id) {
    const age = C.TUNING.pooPotionBurstSeconds - remaining;
    const radius = 2 + age * 7;
    const phase = Math.floor(t * 12 + id) % 2;
    const colors = ['#70442a', '#a16a38', '#d2a15c'];
    for (let drop = 0; drop < 8; drop++) {
      const angle = drop * Math.PI / 4 + phase * 0.12;
      const dx = Math.round(Math.cos(angle) * radius);
      const dy = Math.round(Math.sin(angle) * radius * 0.7);
      px(ctx, x + dx, y - 10 + dy, drop % 3 === phase ? 2 : 1, 2, colors[drop % colors.length]);
    }
    px(ctx, x - 2, y - 12, 4, 3, colors[phase]);
  }

  function drawBodilyPose(ctx, x, y, active, draw) {
    if (!active) return draw();
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.8);
    ctx.translate(-x, -y);
    draw();
    ctx.restore();
  }

  function drawSlip(ctx, x, y, remaining, draw) {
    if (!(remaining > 0)) {
      draw();
      return;
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.9 * Math.sin(Math.PI * (1 - remaining)));
    ctx.translate(-x, -y);
    draw();
    ctx.restore();
    text(ctx, 'SLIP!', x - 8, y - 22, '#ffec80');
  }

  function drawScorecarder(ctx, x, y, face, stride) {
    x = Math.round(x);
    px(ctx, x - 3 + stride, y - 6, 3, 5, '#39434b');
    px(ctx, x + 1 - stride, y - 6, 3, 5, '#252d35');
    px(ctx, x - 4 + stride, y - 2, 4, 2, '#15191e');
    px(ctx, x + 1 - stride, y - 2, 4, 2, '#15191e');
    ctx.save();
    ctx.translate(x, y - 6);
    ctx.scale(face === -1 ? -1 : 1, 1);
    if (stride) ctx.rotate(stride * 0.035);
    ctx.drawImage(scorecarderImage, -8, -14, 16, 14);
    ctx.restore();
  }

  function drawPerson(ctx, p, y, t, harasser) {
    if (p.blastRagT > 0) {
      ctx.save();
      ctx.translate(p.x, y - 4);
      ctx.rotate((p.face || 1) * Math.sin(Math.min(1, p.blastRagT / 0.6) * Math.PI) * 1.2);
      ctx.translate(-p.x, -(y - 4));
      drawPerson(ctx, { ...p, blastRagT: 0 }, y, t, harasser);
      ctx.restore();
      return;
    }
    if (C.PERSON_KINDS[p.kind]?.animal) {
      if (p.blastKoT > 0 || p.blastDead) {
        ctx.save();
        ctx.translate(p.x, y - 3);
        ctx.rotate(Math.PI / 2);
        drawPerson(ctx, { ...p, x: 0, blastKoT: 0, blastDead: false, animalAction: null }, 0, 0, harasser);
        ctx.restore();
        if (!p.blastDead) drawKnockoutStars(ctx, p.x, y - 9, t);
        return;
      }
      const action = p.animalAction?.kind;
      const animalTime = ['walkIn', 'walkOut', 'visitorSpot', 'walkToSeat', 'fleeLobby', 'loverWalk', 'stairs'].includes(p.state) ||
        p.terror?.fleeing ? t : 0;
      if (action === 'jump') y -= Math.round(3 * Math.sin(Math.PI * p.animalAction.timer / 0.6));
      if (p.kind === 'dog' && ['sit', 'lie'].includes(action)) {
        ctx.save();
        ctx.translate(p.x, y);
        ctx.scale(1, action === 'lie' ? 0.5 : 0.7);
        drawDog(ctx, 0, 0, 0, p.face, p.breed);
        ctx.restore();
      } else if (p.kind === 'dog') drawDog(ctx, p.x, y, animalTime, p.face, p.breed, p.state === 'stairs');
      else if (p.kind === 'reindeer') drawReindeer(ctx, p.x, y, animalTime, p.face, p.state === 'stairs');
      else {
        drawChicken(ctx, p.x, y, animalTime, p.face, p.state === 'stairs');
        if (p.kind === 'duck') px(ctx, p.x - 2, y - 4, 4, 2, '#cdbb78');
        if (p.kind === 'goose') {
          px(ctx, p.x + (p.face || 1), y - 10, 2, 5, '#f5f5f5');
          if (action === 'bite') text(ctx, 'NIP!', p.x - 6, y - 17, '#ffb357');
        }
      }
      if (p.burned) drawBurningPerson(ctx, p.x, y, t);
      return;
    }
    const moving = p.burning && !p.burnInjury || p.ratFleeT > 0 || p.terror?.fleeing ||
      ['walkIn', 'walkOut', 'visitorSpot', 'walkToSeat', 'fleeLobby', 'loverWalk', 'stairs'].includes(p.state);
    const o = { time: t, seed: p.id, face: p.face, profile: moving, stairs: p.state === 'stairs',
      walk: moving ? p.state === 'stairs' || p.state === 'fleeLobby' && p.floor > 0 ? t * 20 + p.id : p.x : 0,
      lying: p.state === 'knockedOut' || !!p.cabinExposure?.fainted, sitting: p.state === 'sitting' || p.state === 'chatting' || p.dining?.phase === 'eating' && canteenSeated(p),
      angry: p.mood <= 0 || p.pervDisgustT > 0 };
    if (p.dining?.sick) o.skin = '#b7c889';
    if (p.kind === 'ceo') {
      o.shirt = '#1a1a1a';
      o.pants = '#1a1a1a';
      o.tie = '#ffd700';
      o.skirt = '#1a1a1a';
    } else if (p.kind === 'staff') {
      o.shirt = '#1f5fa8';
      o.pants = '#1f5fa8';
      o.cap = '#f0c419';
    } else if (p.kind === 'bigot') {
      o.angry = true;
      o.skin = '#e57373';
    } else if (p.kind === 'drunk') {
      o.shirt = '#a06b2e';
      o.skin = '#e6a184';
    } else if (p.kind === 'drugvisitor') {
      o.shirt = '#76608f';
      o.pants = '#495365';
    } else if (p.kind === 'celebrity') {
      o.shirt = '#a93e9e';
      o.pants = '#362045';
    }
    if (p.furious) {
      o.angry = true;
      o.skin = '#e0503c';
    }
    if (p.coldT > 0) o.skin = '#70bce3';
    const flinch = harasser ? Math.round(Math.sin(t * 20 + p.id)) : 0;
    if (p.state === 'knockedOut') {
      const age = T.danielKnockoutSeconds - p.knockoutT;
      const look = p.look || [0, 0, 0];
      const photo = p.scorecarder && scorecarderImage?.complete && scorecarderImage.naturalWidth;
      drawFalling(ctx, p.x, y, age,
        () => photo ? drawScorecarder(ctx, 0, 0, p.face, 0) : drawHuman(ctx, 0, 0, look, p.gender, { ...o, lying: false, sitting: false }),
        () => {
          if (!photo) return drawHuman(ctx, p.x, y, look, p.gender, o);
          ctx.save();
          ctx.translate(p.x, y - 3);
          ctx.rotate(Math.PI / 2);
          drawScorecarder(ctx, 0, 0, p.face, 0);
          ctx.restore();
        });
      text(ctx, 'KO', p.x - 3, y - 14, '#ffca80');
      drawKnockoutImpact(ctx, p.x, y, age);
      drawKnockoutStars(ctx, p.x, y, t);
      if (p.burned) drawBurningPerson(ctx, p.x, y, t);
      return;
    }
    let headY;
    if (p.scorecarder && scorecarderImage?.complete && scorecarderImage.naturalWidth && !o.lying) {
      const x = Math.round(p.x + flinch);
      const walking = moving || p.dining?.phase === 'eating' && !canteenSeated(p);
      const stride = walking && !o.sitting ? [0, 2, 0, -2][Math.floor(Math.abs(p.x) / 3) % 4] : 0;
      drawScorecarder(ctx, x, y, p.face, stride);
      headY = y - 19;
    } else {
      headY = drawHuman(ctx, p.x + flinch, y, p.look || [0, 0, 0], p.gender, o);
    }
    if (p.carryingBag) {
      const bx = Math.round(p.x + (p.face || 1) * 5);
      px(ctx, bx - 2, y - 7, 5, 5, '#a35b36');
      px(ctx, bx - 1, y - 9, 3, 2, '#edc878');
      px(ctx, bx, y - 4, 1, 1, '#edc878');
    }
    if (p.litterT > 0) {
      const face = Math.sign(C.BIN_X - p.x) || p.face || 1;
      const swing = Math.floor(t * 8) % 2;
      const progress = 1 - p.litterT / 0.8;
      const litterX = Math.round(p.x + (C.BIN_X - p.x) * progress);
      const litterY = Math.round(y - 12 - Math.sin(Math.PI * progress) * 8);
      px(ctx, p.x + face * 3 - (face < 0 ? 4 : 0), y - 10 - swing, 4, 2, '#efc39a');
      px(ctx, litterX - 1, litterY, 3, 2, '#f2e8c8');
      px(ctx, litterX, litterY + 1, 1, 1, '#a99572');
    }
    if (p.hauntFlee || p.terror?.kind === 'panic' || p.burning && !p.burnInjury) drawPanicArms(ctx, p.x, y, t, p.id);
    if (harasser) {
      const recoil = Math.floor(t * 6) % 2;
      px(ctx, p.x - 5 + flinch, y - 12 - recoil, 2, 4, '#efc39a');
      px(ctx, p.x + 4 + flinch, y - 12 - recoil, 2, 4, '#efc39a');
      px(ctx, p.x + 5, headY + 1 + recoil, 1, 2, '#69c5ed');
      text(ctx, '?!', p.x - 3, headY - 9 - recoil, '#ffca80');
    }
    if (p.burned) drawBurningPerson(ctx, p.x, y, t);
    if (p.kind === 'ceo') px(ctx, p.x + 2, y - 4, 3, 3, '#5d4037');
    if (p.kind === 'claustro' && (p.patience < 60 || p.state === 'waiting') && Math.floor(t * 2) % 2) px(ctx, p.x + 2, headY, 1, 2, '#64b5f6');
    if (p.scared > 0 || p.terror) text(ctx, p.terror ? '!!' : '!', p.x - 1, headY - 8, '#ff5252');
    if (p.disgustedT > 0) text(ctx, 'URK!', p.x - 6, headY - 11, '#9ab64d');
    if (p.ratScreamT > 0) text(ctx, '!!!', p.x - 4, headY - 12, '#ff5252');
    if (p.kind === 'drugvisitor') text(ctx, p.state === 'sitting' ? '...' : '?', p.x - 2, headY - 8, '#cfb7e6');
    if (p.staffId?.startsWith('receptionist:') && p.floor === 0 && p.state === 'visitorSpot' && p.staffActivity === 'work') {
      px(ctx, p.x - 7, y - 9, 14, 9, '#7a4b2a');
      px(ctx, p.x - 7, y - 9, 14, 1, '#a8764a');
    }
  }

  function drawStains(ctx, x, y, stains, animal = false, lying = false) {
    if (!stains) return;
    if (stains.pee) px(ctx, x - 2, y - (lying ? 2 : animal ? 2 : 3), 2, 2, '#fdd835');
    if (stains.vomit) {
      px(ctx, x - 1, y - (lying ? 2 : animal ? 4 : 7), 3, 2, '#91a34e');
      px(ctx, x + 1, y - (lying ? 3 : animal ? 5 : 8), 1, 1, '#b7ba65');
    }
    if (stains.poo) {
      px(ctx, x - 3, y - (lying ? 3 : 7), 3, 2, '#795239');
      px(ctx, x + 1, y - (lying ? 2 : 5), 2, 2, '#a57a4d');
    }
  }

  function drawGhostAfflictions(ctx, actor, x, y, t) {
    if (actor.ghostRoaches) {
      for (let i = 0; i < 7; i++) {
        const crawl = t * 5 + i * 1.7;
        const bx = x + Math.round(Math.sin(crawl) * 5);
        const by = y - 3 - (Math.floor(crawl * 3) % 16);
        px(ctx, bx, by, 2, 2, '#241a12');
        px(ctx, bx - 1, by + (i % 2), 4, 1, '#594031');
      }
    }
    if (actor.ghostGoo) {
      px(ctx, x - 4, y - 12, 5, 4, '#7ea829');
      px(ctx, x + 2, y - 8, 3, 4, '#b3dc42');
      px(ctx, x - 3, y - 8, 2, 3 + Math.floor(t * 5) % 3, '#9cc638');
    }
    if (actor.ghostStench || actor.ghostGoo) {
      for (let i = 0; i < 3; i++) {
        const rise = (t * 6 + i * 5) % 15;
        px(ctx, x - 7 + i * 6 + Math.round(Math.sin(t * 4 + i)), y - 18 - rise,
          2 + i % 2, 2, actor.ghostStench ? '#91a655' : '#b3dc42');
      }
    }
  }

  function drawChild(ctx, x, y, index, opts) {
    const outline = '#171c28';
    const shirt = index ? '#e7819f' : '#6a97dd';
    const hair = index ? '#654438' : '#855835';
    if (opts.lying) {
      px(ctx, x - 7, y - 4, 5, 4, outline);
      px(ctx, x - 2, y - 4, 6, 4, outline);
      px(ctx, x + 3, y - 3, 3, 3, outline);
      px(ctx, x - 6, y - 3, 3, 2, '#efc39a');
      px(ctx, x - 6, y - 3, 3, 1, hair);
      px(ctx, x - 5, y - 2, 2, 1, outline);
      px(ctx, x - 1, y - 3, 4, 2, shirt);
      px(ctx, x, y - 1, 2, 1, '#efc39a');
      px(ctx, x + 3, y - 2, 2, 1, '#343447');
      drawStains(ctx, x, y, opts.stains, false, true);
      return;
    }
    const run = opts.run || 0;
    px(ctx, x - 2 - run, y - 2 - (opts.stairs && run ? 2 : 0), 2, 2, outline);
    px(ctx, x + 1 + run, y - 2, 2, 2, outline);
    px(ctx, x - 3, y - 6, 7, 4, outline);
    px(ctx, x - 2, y - 5, 5, 2, shirt);
    px(ctx, x - 3, y - 10, 6, 5, outline);
    px(ctx, x - 2, y - 9, 4, 1, hair);
    px(ctx, x - 2, y - 8, 4, 2, '#efc39a');
    if (opts.profile) {
      px(ctx, x + (opts.face < 0 ? -2 : 1), y - 7, 1, 1, outline);
      px(ctx, x + (opts.face < 0 ? -3 : 2), y - 6, 1, 1, '#efc39a');
    } else {
      px(ctx, x - 2, y - 7, 1, 1, outline);
      px(ctx, x + 1, y - 7, 1, 1, outline);
    }
    drawStains(ctx, x, y + 1, opts.stains);
  }

  function drawPanicArms(ctx, x, y, t, seed) {
    const swing = Math.floor(t * 9 + seed) % 2;
    px(ctx, x - 7, y - 14 + swing * 5, 4, 2, '#efc39a');
    px(ctx, x - 8, y - 17 + swing * 5, 2, 4, '#efc39a');
    px(ctx, x + 4, y - 9 - swing * 5, 4, 2, '#efc39a');
    px(ctx, x + 7, y - 12 - swing * 5, 2, 4, '#efc39a');
  }

  const ROLE_STYLE = {
    manager: { shirt: '#263238', pants: '#263238', tie: '#c62828', skirt: '#263238' },
    janitor: { shirt: '#2e7d32', pants: '#1b5e20', cap: '#2e7d32', skirt: '#1b5e20' },
    medic: { shirt: '#f5f5f5', pants: '#e0e0e0', skirt: '#f5f5f5' },
    technician: { shirt: '#ef6c00', pants: '#37474f', cap: '#ffca28', skirt: '#37474f' },
    security: { shirt: '#203b66', pants: '#172844', cap: '#172844', skirt: '#203b66' },
  };
  function drawGuardFace(ctx, x, headY, f, look, female, id, profile) {
    const skin = SKIN[look[0] % SKIN.length];
    const hair = HAIR[look[1] % HAIR.length];
    const outline = '#171c28';
    if (female) {
      const tailX = x - f * 4 - (f > 0 ? 1 : 0);
      if (id % 2) {
        px(ctx, tailX - 1, headY - 4, 4, 4, outline);
        px(ctx, tailX, headY - 3, 2, 2, hair);
      } else {
        px(ctx, tailX - (f > 0 ? 1 : 0), headY - 1, 3, 7, outline);
        px(ctx, tailX, headY, 2, 5, hair);
      }
      px(ctx, x - 3, headY, 1, 5, hair);
      px(ctx, x + 3, headY, 1, 5, hair);
      if (profile) {
        px(ctx, x + f * 2, headY, 1, 1, '#111720');
        px(ctx, x + f * 2, headY + 2, 1, 1, lerpColor(skin, '#f06292', 0.45));
        px(ctx, x + f * 2, headY + 3, 1, 1, '#c2185b');
      } else {
        px(ctx, x - 2, headY, 1, 1, '#111720');
        px(ctx, x + 2, headY, 1, 1, '#111720');
        px(ctx, x - 2, headY + 2, 1, 1, lerpColor(skin, '#f06292', 0.45));
        px(ctx, x + 2, headY + 2, 1, 1, lerpColor(skin, '#f06292', 0.45));
        px(ctx, x - 1, headY + 3, 3, 1, '#c2185b');
      }
      px(ctx, x - 3, headY + 3, 1, 1, '#ffd54f');
      px(ctx, x + 3, headY + 3, 1, 1, '#ffd54f');
    } else {
      const whiskers = lerpColor(hair, '#000000', 0.25);
      px(ctx, x - 2, headY, 2, 1, whiskers);
      px(ctx, x + 1, headY, 2, 1, whiskers);
      px(ctx, x - 1, headY + 2, 3, 1, whiskers);
      if (id % 2) {
        px(ctx, x - 2, headY + 3, 5, 1, whiskers);
        px(ctx, x - 1, headY + 4, 3, 1, whiskers);
      } else {
        px(ctx, x - 2, headY + 3, 5, 1, lerpColor(skin, '#37474f', 0.4));
      }
      px(ctx, x, headY + 3, 1, 1, '#5d3440');
    }
  }

  function drawCrew(ctx, c, y, t, knockoutAge) {
    if (c.fireRollT > 0) {
      ctx.save();
      corridorSpin(ctx, c.x, y, (c.face || 1) * (1 - c.fireRollT / 0.6) * Math.PI * 2, 20, -19, 1);
      const headY = drawCrew(ctx, { ...c, fireRollT: 0, blastRagT: 0 }, y, t, knockoutAge);
      ctx.restore();
      return headY;
    }
    if (c.blastRagT > 0) {
      ctx.save();
      ctx.translate(c.x, y - 4);
      ctx.rotate((c.face || 1) * Math.sin(c.blastRagT / 0.6 * Math.PI) * 1.2);
      ctx.translate(-c.x, -(y - 4));
      const headY = drawCrew(ctx, { ...c, blastRagT: 0 }, y, t, knockoutAge);
      ctx.restore();
      return headY;
    }
    const o = Object.assign({ big: true, time: t, seed: c.id, working: !!c.task,
      face: c.face, profile: c.state === 'walk' || c.state === 'stairs' || c.burning,
      stairs: c.state === 'stairs',
      walk: c.state === 'stairs' ? t * 20 + c.id : c.burning && (c.fireHero || 0) < 4 ? t * 32 + c.id : c.state === 'walk' ? c.x : 0,
      lying: c.state === 'down' || c.slimeyKnockoutT > 0, sitting: c.dumpSitT > 0 && c.state === 'idle' || c.state === 'chatting' || c.state === 'seated' || c.state === 'meal' && canteenSeated(c) }, ROLE_STYLE[c.role]);
    const look = [c.id % 4, c.id % 5, 0];
    if (c.state === 'down') {
      drawFalling(ctx, c.x, y, knockoutAge,
        () => drawHuman(ctx, 0, 0, look, c.gender, { ...o, lying: false, sitting: false }),
        () => drawHuman(ctx, c.x, y, look, c.gender, o));
      if (c.burned) drawBurningPerson(ctx, c.x, y, t);
      drawKnockoutImpact(ctx, c.x, y, knockoutAge);
      return y - 4;
    }
    const headY = drawHuman(ctx, c.x, y, look, c.gender, o);
    drawStains(ctx, c.x, y, c.stains);
    drawGhostAfflictions(ctx, c, c.x, y, t);
    if (c.stains?.poo) px(ctx, c.x + 2, y + 1 + Math.floor(t * 5) % 4, 1, 2, '#795239');
    if (c.terror) {
      text(ctx, '!!', c.x - 3, headY - 8 + Math.floor(t * 5) % 2, '#ffca80');
      px(ctx, c.x + 5, headY + Math.floor(t * 6) % 3, 1, 2, '#69c5ed');
    }
    if (c.bodilyT > 0) drawBodilyAction(ctx, c.x, y, c.face || 1, c.bodilyKind, t, false);
    if (c.pooPotionBurstT > 0) drawPooPotionBurst(ctx, c.x, y, c.pooPotionBurstT, t, c.id);
    if (c.burned) drawBurningPerson(ctx, c.x, y, t);
    const x = Math.round(c.x);
    const f = c.face || 1;
    if (c.speedBurst > 0) {
      const phase = Math.floor(t * 12) % 3;
      for (let i = 0; i < 3; i++) {
        const trailX = x - f * (7 + i * 4 + phase);
        px(ctx, trailX - (f > 0 ? 3 : 0), y - 10 + i * 4, 3 + phase, 1, i === 1 ? '#e0fff5' : '#69f0ae');
      }
      px(ctx, x - 4 + phase * 3, y + 1, 2, 1, '#b9f6ca');
    }
    if (c.role === 'medic') {
      px(ctx, x - 1, y - 8, 3, 1, '#e53935');
      px(ctx, x, y - 9, 1, 3, '#e53935');
    }
    if (c.role === 'janitor') {
      const sweep = c.task ? Math.floor(t * 5 + c.id) % 2 : 0;
      px(ctx, x + f * (3 + sweep), y - 10, 1, 10, '#8d6e63');
      px(ctx, x + f * (3 + sweep) - 1, y - 1, 3, 1, '#bdbdbd');
    }
    if (c.role === 'technician') px(ctx, x + f * 3, y - 6 - (c.task ? Math.floor(t * 5 + c.id) % 2 : 0), 2, 1, '#b0bec5');
    if (c.role === 'manager') px(ctx, x - f * 3 - (f > 0 ? 1 : 0), y - 7, 2, 3, '#efebe9');
    if (c.torch) {
      px(ctx, x + f * 3, y - 12, 3, 2, '#cfd8dc');
      px(ctx, x + f * 5, y - 12, 2, 1, '#ffd54f');
    }
    if (c.role === 'security') {
      const moving = c.state === 'walk' || c.state === 'stairs';
      const phase = c.state === 'stairs' ? t * 8 + c.id : c.x / 3;
      const female = c.gender === 'f';
      const sway = moving ? Math.round(Math.sin(phase * 1.6) * (female ? 1 : 1.5)) : 0;
      const sag = moving ? Math.round((1 + Math.sin(phase * 2 - 0.8)) * (female ? 0.5 : 1)) : 0;
      const bellyX = x + sway;
      const bellyY = y - 9 + sag;
      const radius = female ? 4 : 6;
      const shoulder = female ? 5 : 6;
      px(ctx, x - shoulder, y - 9, shoulder * 2, 5, '#171c28');
      px(ctx, x - shoulder + 1, y - 8, shoulder * 2 - 2, 3, '#203b66');
      px(ctx, x - f * 3, y - 8, 2, 2, '#f4d35e');
      const step = moving ? Math.round(Math.sin(phase)) : 0;
      px(ctx, x - 5 + step, y - 3 - (c.state === 'stairs' && step > 0 ? 2 : 0), 3, 2, '#172844');
      px(ctx, x + 3 - step, y - 3, 3, 2, '#172844');
      for (let row = 0; row < 6; row++) {
        const half = radius + [-2, 0, 1, 1, 0, -2][row];
        px(ctx, bellyX - half - 1, bellyY + row, half * 2 + 3, 1, '#171c28');
        px(ctx, bellyX - half, bellyY + row, half * 2 + 1, 1, '#2c4c78');
        px(ctx, bellyX + half - 1, bellyY + row, 2, 1, '#182e50');
      }
      px(ctx, bellyX - radius + 1, bellyY + 1, 2, 3, '#5877a0');
      px(ctx, bellyX - 1, bellyY + 2, 1, 2, '#b8c5d2');
      px(ctx, bellyX - radius + 1, bellyY + 6, radius * 2 - 1, 1, '#0f1b30');
      px(ctx, bellyX - 1, bellyY + 6, 3, 1, '#d6b960');
      if (female) {
        const bounce = moving && Math.sin(phase * 2) > 0 ? 1 : 0;
        const chestY = y - 7 + bounce;
        for (const offset of [-4, 1]) {
          px(ctx, x + offset, chestY + 1, 3, 1, '#1c3455');
          px(ctx, x + offset, chestY, 3, 1, '#7594bb');
        }
      }
      drawGuardFace(ctx, x, headY, f, look, female, c.id, moving);
      if (c.donutT >= T.donutCravingSeconds) {
        const bubbleX = x - 23;
        const bubbleY = y - 38 + Math.round(Math.sin(t * 4));
        px(ctx, bubbleX, bubbleY, 47, 10, '#171717');
        px(ctx, bubbleX + 1, bubbleY + 1, 45, 8, '#fff8dc');
        px(ctx, x + 2, bubbleY + 9, 4, 3, '#171717');
        px(ctx, x + 3, bubbleY + 9, 2, 2, '#fff8dc');
        px(ctx, bubbleX + 3, bubbleY + 3, 7, 5, '#b87533');
        px(ctx, bubbleX + 4, bubbleY + 2, 5, 5, '#ee9fbc');
        px(ctx, bubbleX + 6, bubbleY + 4, 2, 2, '#fff8dc');
        text(ctx, 'DONUTS!', bubbleX + 14, bubbleY + 3, '#b34028');
      }
    }
    for (let i = 1; i < (c.level || 1); i++) px(ctx, x - 2 + i, y - 7, 1, 1, '#ffdc54');
    if (c.hurt > 0 && Math.floor(t * 10) % 2) px(ctx, x - 2, headY, 5, 4, '#ff1744');
    if (c.task && Math.floor(t * 4) % 2) {
      // working sparkle
      px(ctx, x + f * 5, y - 9, 1, 1, '#fff59d');
      px(ctx, x + f * 6, y - 8, 1, 1, '#fff59d');
    }
    if (c.goal?.intent?.type === 'restockDispenser' && c.goal.intent.stage !== 'collect') {
      const boxX = x + f * 5;
      px(ctx, boxX - 2, y - 8, 5, 5, '#8d6338');
      px(ctx, boxX - 2, y - 8, 5, 1, '#d6aa62');
      px(ctx, boxX - 1, y - 6, 3, 1, '#f4df9b');
      px(ctx, boxX, y - 7, 1, 3, '#f4df9b');
    }
    return headY;
  }

  function drawLitterCarrier(ctx, c, y, t, upgraded) {
    const face = c.face || 1;
    const x = Math.max(6, Math.min(C.WORLD_W - 7, Math.round(c.x - face * 11)));
    if (!upgraded) {
      px(ctx, x - 3, y - 7, 7, 7, '#17201d');
      px(ctx, x - 2, y - 6, 5, 5, '#46594c');
      px(ctx, x - 1, y - 9, 3, 2, '#46594c');
      px(ctx, x, y - 8, 1, 2, '#a8bb94');
      return;
    }
    px(ctx, x - 5, y - 9, 10, 7, '#263c38');
    px(ctx, x - 4, y - 8, 8, 5, '#608773');
    px(ctx, x - 3, y - 10, 6, 2, '#384d40');
    px(ctx, x + (face > 0 ? 5 : -8), y - 8, 3, 1, '#a0b7a4');
    const moving = c.state === 'walk' || c.state === 'stairs';
    const spoke = moving ? Math.floor(t * 10) % 2 : 0;
    for (const offset of [-4, 2]) {
      px(ctx, x + offset, y - 3, 3, 3, '#192127');
      px(ctx, x + offset + spoke, y - 2, 1, 1, '#d7dfca');
    }
  }

  function drawWasteSystem(ctx, s, t) {
    const x = C.LITTER_LIFT_X;
    const top = floorTop(-1);
    const bottom = feetY(-2);
    px(ctx, x - 9, top + 1, 18, bottom - top - 1, '#202d30');
    px(ctx, x - 9, top + 1, 2, bottom - top - 1, '#869894');
    px(ctx, x + 7, top + 1, 2, bottom - top - 1, '#596d6a');
    px(ctx, x - 1, top + 1, 2, bottom - top - 1, '#566d64');
    const progress = Math.max(0, Math.min(1, s.waste.progress / 5));
    const position = s.waste.phase === 'descending' ? progress :
      ['arriving', 'collecting'].includes(s.waste.phase) ? 1 : s.waste.phase === 'ascending' ? 1 - progress : 0;
    const y = Math.round(feetY(-1) + (feetY(-2) - feetY(-1)) * position);
    px(ctx, x - 7, y - 16, 14, 16, '#172420');
    px(ctx, x - 6, y - 15, 12, 14, '#688676');
    px(ctx, x - 5, y - 14, 10, 2, '#a3b6a6');
    px(ctx, x - 1, y - 12, 1, 11, '#334f43');
    px(ctx, x - 6, y - 1, 12, 1, '#d1bb70');
    const buttonY = feetY(-1) - 10;
    px(ctx, x - 11, buttonY - 1, 3, 4, '#24352f');
    px(ctx, x - 10, buttonY, 1, 2,
      s.waste.phase === 'disembarking' && s.waste.progress > 0 ? '#f5dd75' : '#9aab88');
    const collecting = s.waste.phase === 'collecting';
    const bagPhase = collecting ? (s.waste.progress % C.WASTE_BAG_SECONDS) / C.WASTE_BAG_SECONDS : 0;
    const collected = collecting ? Math.floor(s.waste.progress / C.WASTE_BAG_SECONDS) : 0;
    const remaining = Math.max(0, s.waste.bags - collected - (collecting && bagPhase >= 0.25 ? 1 : 0));
    for (let bag = 0; bag < Math.min(3, remaining); bag++) {
      px(ctx, x - 5 + bag * 3, y - 5, 3, 4, '#24362d');
      px(ctx, x - 4 + bag * 3, y - 6, 1, 1, '#d1bb70');
    }
    for (let bag = 0; bag < Math.min(3, s.waste.queued); bag++) {
      px(ctx, x - 17 - bag * 3, feetY(-1) - 5, 3, 4, '#24362d');
    }

    for (const bin of s.bins) {
      const bx = Math.round(bin.x);
      const by = feetY(bin.floor);
      const level = Math.max(0, Math.min(1, bin.fill / C.BIN_CAPACITY));
      px(ctx, bx - 4, by - 9, 8, 9, '#1b2b29');
      px(ctx, bx - 3, by - 8, 6, 7, '#607f6d');
      if (level > 0) px(ctx, bx - 2, by - 2 - Math.ceil(level * 5), 4, Math.ceil(level * 5), level >= 1 ? '#df8751' : '#c8c883');
      px(ctx, bx - 5, by - 10, 10, 2, '#344d43');
      px(ctx, bx - 2, by - 11, 4, 1, '#94a99b');
      if (bin.porkBag) {
        px(ctx, bx - 2, by - 13, 4, 3, '#d7a580');
        px(ctx, bx - 2, by - 14, 4, 1, '#533c2a');
        if (bin.porkPooed) {
          px(ctx, bx - 3, by - 12, 2, 2, '#795239');
          px(ctx, bx + 1, by - 11, 2, 2, '#a57a4d');
        }
      }
      if (bin.stinkT > 0 || bin.porkPooed) {
        const stink = Math.floor(t * 4 + bin.floor);
        for (let puff = 0; puff < 3; puff++) {
          const sx = bx - 4 + puff * 4 + (stink + puff) % 2;
          const sy = by - 16 - ((stink + puff * 2) % 4);
          px(ctx, sx, sy, 2, 2, puff % 2 ? '#a5c85a' : '#c1d76d');
        }
        text(ctx, 'STINK', bx - 9, by - 21, '#a5c85a');
      }
      if (s.invasion?.aliens.some((a) => a.inBin && a.floor === bin.floor)) {
        px(ctx, bx - 3, by - 13, 6, 3, '#86c75d');
        px(ctx, bx - 2, by - 12, 1, 1, '#222222');
        px(ctx, bx + 1, by - 12, 1, 1, '#222222');
      }
      if (bin.dirty) {
        px(ctx, bx - 4, by - 6, 2, 2, '#89683f');
        px(ctx, bx + 1, by - 4, 2, 2, '#604b32');
        px(ctx, bx + 5, by - 2, 2, 1, '#8a7343');
        px(ctx, bx + 5 + Math.floor(t * 3 + bin.floor) % 2, by - 12, 1, 1, '#d4c96e');
      }
    }
    if (['arriving', 'collecting', 'ascending'].includes(s.waste.phase)) {
      const ground = feetY(-2);
      const approach = s.waste.phase === 'arriving' ? progress :
        s.waste.phase === 'collecting' ? 1 : 1 - progress;
      const truck = Math.round(C.WORLD_W + 20 - 37 * approach);
      px(ctx, truck - 14, ground - 11, 28, 9, '#1c2826');
      px(ctx, truck - 13, ground - 10, 18, 7, '#688c61');
      px(ctx, truck + 5, ground - 8, 8, 5, '#91a675');
      px(ctx, truck + 7, ground - 7, 4, 2, '#b8d7d2');
      px(ctx, truck - 12, ground - 9, 15, 1, '#a9c39b');
      for (const wheel of [-10, 7]) {
        px(ctx, truck + wheel, ground - 4, 5, 4, '#18201f');
        px(ctx, truck + wheel + 1, ground - 3, 3, 2, '#a6b2a1');
      }
      if (collecting && s.waste.bags > 0) {
        const pickupX = x - 6;
        const truckX = truck - 16;
        const approaching = bagPhase < 0.25;
        const picking = bagPhase >= 0.25 && bagPhase < 0.375;
        const carrying = bagPhase >= 0.375 && bagPhase < 0.7;
        const throwing = bagPhase >= 0.7 && bagPhase < 0.85;
        const workerX = approaching ? truckX + (pickupX - truckX) * bagPhase / 0.25 :
          picking ? pickupX : carrying ? pickupX + (truckX - pickupX) * (bagPhase - 0.375) / 0.325 : truckX;
        if (picking) {
          ctx.save();
          ctx.translate(workerX, ground);
          ctx.scale(1, 0.75);
          drawHuman(ctx, 0, 0, [2, 1, 2], 'm',
            { time: t, shirt: '#db8e35', pants: '#445849', cap: '#e7bf4e', working: true, profile: true });
          ctx.restore();
        } else {
          drawHuman(ctx, workerX, ground, [2, 1, 2], 'm',
            { time: t, shirt: '#db8e35', pants: '#445849', cap: '#e7bf4e',
              walk: approaching || carrying ? s.waste.progress * 10 : 0, profile: true, face: approaching ? -1 : 1,
              working: throwing });
        }
        if (picking || carrying || throwing) {
          const toss = throwing ? (bagPhase - 0.7) / 0.15 : 0;
          const bagX = throwing ? truckX + 4 + toss * 12 : workerX + 4;
          const bagY = picking ? ground - 5 - 4 * (bagPhase - 0.25) / 0.125 :
            throwing ? ground - 9 - toss * 3 - Math.sin(toss * Math.PI) * 8 : ground - 9;
          px(ctx, bagX, bagY, 4, 5, '#263c32');
          px(ctx, bagX + 1, bagY - 1, 2, 1, '#a7b993');
        }
      }
    }
  }

  function drawGhost(ctx, x, y, t, alpha, tier = 1, haunting = false, details = {}) {
    const base = C.GHOST_TIERS[tier];
    const identity = details.identity || 'generic';
    const size = ['santa', 'bum', 'celebrity', 'ceo'].includes(identity) ? 4 :
      identity === 'devops' ? -2 : (details.id || 0) % 3 - 1;
    const ghost = { ...base, width: Math.max(7, base.width + size), height: Math.max(9, base.height + Math.round(size / 2)) };
    ctx.globalAlpha = alpha;
    const bob = details.slimeyGooGhost ? Math.round(Math.sin(t * 8)) :
      Math.round(Math.sin(t * 3) * 2);
    x = Math.round(x);
    const top = Math.round(y - ghost.height + (details.slimeyGooGhost ? 1 : -3) + bob);
    const half = Math.floor(ghost.width / 2);
    for (let row = 0; row < ghost.height; row++) {
      const round = Math.sqrt(Math.max(0, 1 - Math.pow((row - ghost.height * 0.48) / (ghost.height * 0.52), 2)));
      const radius = Math.max(2, Math.round(half * round));
      const pulse = row > 3 && row < ghost.height - 3 ? Math.round(Math.sin(t * 4 + row * 0.6)) : 0;
      px(ctx, x - radius - pulse, top + row, radius * 2 + 1 + pulse * 2, 1, ghost.color);
    }
    if (tier === 1) {
      px(ctx, x - 2, top, 5, 1, ghost.color);
      px(ctx, x - 2, top + ghost.height - 2, 5, 1, ghost.shade);
      px(ctx, x - 1, top + ghost.height - 1, 3, 2, '#8fbda6');
      px(ctx, x - 2, top + 3, 1, 2, '#203446');
      px(ctx, x + 1, top + 3, 1, 2, '#203446');
      px(ctx, x - 3, top + 2, 3, 1, '#203446');
      px(ctx, x + 1, top + 2, 3, 1, '#203446');
      px(ctx, x - 2, top + 6, 5, 2, '#203446');
      px(ctx, x - 1, top + 7, 1, 1, '#fff5db');
      px(ctx, x + 1, top + 7, 1, 1, '#fff5db');
    } else {
      px(ctx, x + half - 1, top + 5, 1, ghost.height - 9, ghost.shade);
      for (let i = 0; i < ghost.width; i += 3) {
        px(ctx, x - half + i, top + ghost.height - 2, 2, 2 + (Math.floor(t * 4 + i) % 2), ghost.shade);
      }
      if (tier === 2) {
        px(ctx, x - half - 2, top + 1, 2, 4, ghost.shade);
        px(ctx, x + half + 1, top + 1, 2, 4, ghost.shade);
        px(ctx, x - 3, top + 4, 3, 2, '#203446');
        px(ctx, x + 1, top + 4, 3, 2, '#203446');
        px(ctx, x - 2, top + 5, 2, 3, '#203446');
        px(ctx, x + 1, top + 5, 2, 3, '#203446');
        px(ctx, x - 3, top + 10, 7, 3, '#203446');
        px(ctx, x - 2, top + 11, 1, 1, '#fff5db');
        px(ctx, x, top + 11, 1, 1, '#fff5db');
        px(ctx, x + 2, top + 11, 1, 1, '#fff5db');
      } else {
        px(ctx, x - half - 3, top + 6, 3, tier === 4 ? 6 : 3, ghost.shade);
        px(ctx, x + half + 1, top + 6, 3, tier === 4 ? 6 : 3, ghost.shade);
        px(ctx, x - 4, top + 5, 2, 2, '#341b46');
        px(ctx, x + 3, top + 5, 2, 2, '#341b46');
        px(ctx, x - 4, top + 9, 9, tier === 4 ? 5 : 3, '#341b46');
        px(ctx, x - 3, top + 9, 7, 1, '#fff5db');
        px(ctx, x - 3, top + 10, 1, 2, '#fff5db');
        px(ctx, x, top + 10, 1, 2, '#fff5db');
        px(ctx, x + 3, top + 10, 1, 2, '#fff5db');
        if (tier === 4) {
          for (let i = -1; i <= 1; i++) px(ctx, x + i * 5 - 1, top - 3, 3, 3, '#ffd166');
          px(ctx, x - 6, top - 1, 13, 2, '#ffd166');
          px(ctx, x - 5, top + 3, 3, 1, '#68273e');
          px(ctx, x + 3, top + 3, 3, 1, '#68273e');
          px(ctx, x - 2, top + 4, 2, 1, '#68273e');
          px(ctx, x + 1, top + 4, 2, 1, '#68273e');
          px(ctx, x - 3, top + 10, 1, 2, '#fff5db');
          px(ctx, x + 3, top + 10, 1, 2, '#fff5db');
        } else px(ctx, x - 2, top + 12, 5, 1, ghost.shade);
      }
    }
    if (tier > 1) {
      px(ctx, x - half + 2, top + Math.floor(ghost.height / 2), 2, 2, ghost.shade);
      px(ctx, x + half - 3, top + Math.floor(ghost.height / 2) + 1, 2, 2, ghost.shade);
      px(ctx, x - 1, top + ghost.height - 3, 2, 4, tier === 2 ? '#de8db1' : '#9abb6d');
    }
    if (haunting) {
      px(ctx, x - half - 2, top + 2, 2, 3, ghost.shade);
      px(ctx, x + half + 1, top + 2, 2, 3, ghost.shade);
      px(ctx, x - 3, top + 3, 2, 2, '#fa4b68');
      px(ctx, x + 2, top + 3, 2, 2, '#fa4b68');
      px(ctx, x - 2, top + ghost.height - 2, 5, 2, '#44314b');
      px(ctx, x, top + ghost.height, 2, 3 + Math.floor(t * 3) % 2, '#a5b74c');
    }
    if (details.staffGhost) {
      px(ctx, x - 2, top + ghost.height - 2, 4, 1, '#c5d7cf');
    } else {
      const slime = identity === 'bum' ? '#b5a33c' : '#9abb6d';
      for (let i = 0; i < 3; i++) {
        const drip = Math.floor(t * 5 + i * 2) % 5;
        px(ctx, x - half + 3 + i * Math.max(2, Math.floor(ghost.width / 4)), top + ghost.height - 3,
          2, 3 + drip, slime);
        px(ctx, x - half + 2 + i * 4, top + 8 + (i % 2) * 3, 2, 2, '#627e4b');
      }
    }
    if (details.slimeyGooGhost) {
      const crawl = Math.floor(t * 10) % 2;
      px(ctx, x - half - 3, top + ghost.height - 2 + crawl, 4, 2, ghost.shade);
      px(ctx, x + half - 1, top + ghost.height - 2 - crawl, 4, 2, ghost.shade);
    }
    if (details.look) {
      const hair = ['#495464', '#776447', '#65846b', '#a0a0a8'][details.look[2] % 4];
      px(ctx, x - 4, top + 1, 3 + details.look[2] % 4, 2, hair);
    }
    if (identity === 'santa') {
      px(ctx, x - half + 2, top - 2, ghost.width - 4, 3, '#9e344b');
      px(ctx, x - half + 1, top, ghost.width - 2, 2, '#c8d6ad');
      px(ctx, x - 4, top + 7, 9, 2, '#c8d6ad');
    } else if (identity === 'blobfish') {
      px(ctx, x - 2, top + 5, 5, 4, '#c493ae');
      px(ctx, x - half - 2, top + 7, 3, 3, ghost.shade);
    } else if (identity === 'daniel') {
      px(ctx, x - 4, top - 1, 9, 3, '#424553');
      px(ctx, x - half - 3, top + 8, 4, 3, '#92a17a');
    } else if (identity === 'bum') {
      px(ctx, x - 5, top - 1, 10, 2, '#625a3b');
      for (let i = 0; i < 4; i++) px(ctx, x - 5 + i * 3, top + 4 + Math.floor(t * 5 + i) % 8, 1, 2, '#241a12');
    } else if (['bastard1', 'bastard2', 'bastard3', 'ditrichVoss'].includes(identity)) {
      const uniform = identity === 'bastard1' ? '#303940' : identity === 'bastard2' ? '#9c3438' : '#e5e3d6';
      px(ctx, x - 5, top + 1, 10, 2, '#292a30');
      px(ctx, x - 4, top + 12, 9, 3, uniform);
      if (identity === 'ditrichVoss') px(ctx, x - 2, top + 14, 5, 2, '#bd4845');
    } else if (['ceo', 'celebrity'].includes(identity)) {
      px(ctx, x - 5, top + 4, 11, 2, '#252133');
      px(ctx, x, top + 12, 2, 5, '#c6b072');
      px(ctx, x + half, top + 11, 4, 5, '#596064');
    } else if (identity === 'devops') {
      px(ctx, x - 5, top + 4, 4, 3, '#283c45');
      px(ctx, x + 1, top + 4, 4, 3, '#283c45');
      px(ctx, x - 1, top + 5, 2, 1, '#d2edb0');
      px(ctx, x + half, top + 3, 2, 6, '#283c45');
    } else if (Object.prototype.hasOwnProperty.call(C.STAFF_PROFESSIONS, identity)) {
      px(ctx, x - 4, top + 12, 3, 4, '#b8c5b0');
      px(ctx, x + 2, top + 12, 3, 4, '#b8c5b0');
      px(ctx, x - 1, top + 13, 2, 2, '#607a8b');
    }
    if (details.attackKind === 'stink' || identity === 'bum') {
      for (let i = 0; i < 3; i++) {
        const rise = (Math.floor(t * 5) + i * 4) % 12;
        px(ctx, x - half - 2 + i * Math.max(3, half), top - 4 - rise, 3, 2, '#82935b');
      }
    }
    if (details.attackT > 0) {
      px(ctx, x - 3, top + 8, 7, 5, '#242238');
      px(ctx, x - 1, top + 12, 3, 3, '#aab953');
    }
    ctx.globalAlpha = 1;
  }

  function drawGhostAttack(ctx, ghost, x, y, t) {
    if (!(ghost.attackT > 0) || ghost.attackFloor !== ghost.floor) return;
    const color = ghost.attackKind === 'roaches' ? '#403022' :
      ghost.attackKind === 'strike' ? '#e8c6d9' : ghost.attackKind === 'fright' ? '#b596da' : '#a9d13e';
    const progress = 1 - ghost.attackT / 0.8;
    const origin = y - C.GHOST_TIERS[ghost.tier].height + 5;
    if (ghost.attackKind === 'strike') {
      const direction = Math.sign(ghost.attackX - x) || 1;
      const reach = Math.max(6, Math.round(Math.abs(ghost.attackX - x) * Math.sin(progress * Math.PI)));
      const hand = x + direction * reach;
      px(ctx, direction > 0 ? x : hand, origin + 3, reach, 3, C.GHOST_TIERS[ghost.tier].shade);
      for (let i = 0; i < 3; i++) px(ctx, hand + direction * i, origin + i * 3, 3, 2, '#e8c6d9');
      return;
    }
    for (let i = 0; i < 10; i++) {
      const travel = (progress * 2 + i / 10) % 1;
      const tx = x + (ghost.attackX - x) * travel;
      const ty = origin + (y - 10 - origin) * travel + Math.sin(t * 16 + i) * 3;
      px(ctx, Math.round(tx), Math.round(ty), ghost.attackKind === 'roaches' ? 1 : 3, 2, color);
    }
  }
  function drawShadow(ctx, x, y, t) {
    x = Math.round(x);
    ctx.globalAlpha = 0.85;
    px(ctx, x - 3, y - 18, 7, 18, '#050505');
    px(ctx, x - 4, y - 14, 9, 12, '#050505');
    ctx.globalAlpha = 1;
    if (Math.floor(t * 3) % 5) {
      px(ctx, x - 2, y - 15, 1, 1, '#ff1744');
      px(ctx, x + 2, y - 15, 1, 1, '#ff1744');
    }
  }

  // ---------- renderer ----------
  function create(canvas) {
    const ctx = canvas.getContext('2d');
    const world = document.createElement('canvas');
    world.width = C.WORLD_W;
    world.height = C.WORLD_H;
    const w = world.getContext('2d');
    let staticLayer = null;
    let staticLanguage = null;
    const dark = document.createElement('canvas');
    dark.width = C.WORLD_W;
    dark.height = C.WORLD_H;
    const dctx = dark.getContext('2d');

    const view = { cx: C.WORLD_W / 2, cy: feetY(0) - 60, zoom: 3, selected: null, hover: null, floats: [], shake: 0, gore: [], splats: [], gorePop: [], alienExplosions: [], animalCatches: [], crossovers: [], scuffles: [], slaps: [] };
    let quality = 2;
    let hitState = null;
    let previousHealth = new Map();
    const hits = new Map();

    function updateHitReactions(s, dt) {
      if (hitState !== s) {
        hitState = s;
        previousHealth.clear();
        hits.clear();
      }
      for (const [id, hit] of hits) {
        hit.age += dt;
        if (hit.age >= 0.3) hits.delete(id);
      }
      const actors = new Set([...s.people, ...s.crew, ...s.responders, ...s.incidents, ...s.cryingChildren,
        ...(s.construction?.builders || []),
        ...(s.invasion?.aliens || []), ...(s.invasion?.patrol?.members || []),
        ...(s.invasion?.police?.officers || []), ...(s.vale ? [s.vale] : [])]);
      const next = new Map();
      for (const actor of new Set([...actors, ...previousHealth.keys()])) {
        const down = ['down', 'knockedOut', 'ko', 'dead'].includes(actor.state) ||
          actor.knockoutT > 0 || actor.slimeyKnockoutT > 0 || actor.bastard?.blastDownT > 0 || actor.bastard?.downT > 0;
        const old = previousHealth.get(actor);
        if (old && (Number.isFinite(actor.hp) && actor.hp < old.hp || down && !old.down) &&
            !(hits.get(actor.id ?? actor)?.age < 0.12)) {
          const dir = -(actor.face || 1);
          const color = (s.invasion?.aliens || []).includes(actor) || actor.type === 'slimey' ? '#38bb83' :
            actor.type === 'ghost' || actor.type === 'shadow' ? '#a7f9ff' : '#d50000';
          hits.set(actor.id ?? actor, { age: 0, dir });
          if (quality > 0) for (let i = 0; i < (quality === 1 ? 2 : 4); i++) {
            view.gore.push({ x: actor.x, y: feetY(actor.floor) - 8,
              vx: dir * (8 + i * 5), vy: -12 - i * 4, c: color, s: 1, age: 0 });
          }
        }
        if (actors.has(actor)) next.set(actor, { hp: actor.hp, down });
      }
      previousHealth = next;
    }

    function drawHitActor(g, actor, draw) {
      const hit = hits.get(actor.id ?? actor) || hits.get(actor.personVictim) || hits.get(actor.crewVictim);
      if (!hit) return draw();
      g.save();
      g.translate(hit.dir * Math.sin((0.08 + hit.age / 0.3 * 0.92) * Math.PI) * 2, 0);
      const result = draw();
      if (hit.age < 0.15) {
        const y = feetY(actor.floor) - 8;
        px(g, actor.x - 3, y, 7, 1, '#fff3a0');
        px(g, actor.x, y - 2, 1, 5, '#fff3a0');
      }
      g.restore();
      return result;
    }

    function setQuality(value) {
      if (value === quality) return;
      quality = value;
      if (quality === 0) {
        view.gore.length = 0;
        view.gorePop.length = 0;
        view.splats.length = 0;
        view.floats.length = 0;
      }
    }

    function resize() {
      const dpr = Math.min(G.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(canvas.clientWidth * dpr);
      canvas.height = Math.floor(canvas.clientHeight * dpr);
      view.dpr = dpr;
      clampView();
    }
    function minZoom() {
      return Math.max(canvas.width / C.WORLD_W, 0.5);
    }
    function clampView() {
      view.zoom = Math.max(minZoom() * 0.999, Math.min(12 * (view.dpr || 1), view.zoom));
      const hw = canvas.width / view.zoom / 2;
      const hh = canvas.height / view.zoom / 2;
      view.cx = C.WORLD_W / 2 <= hw ? C.WORLD_W / 2 : Math.max(hw, Math.min(C.WORLD_W - hw, view.cx));
      view.cy = Math.max(hh - 30, Math.min(C.WORLD_H - hh + 10, view.cy));
    }
    function screenToWorld(sx, sy) {
      const d = view.dpr || 1;
      return {
        x: view.cx + (sx * d - canvas.width / 2) / view.zoom,
        y: view.cy + (sy * d - canvas.height / 2) / view.zoom,
      };
    }
    function worldToScreen(x, y) {
      const d = view.dpr || 1;
      return { x: ((x - view.cx) * view.zoom + canvas.width / 2) / d, y: ((y - view.cy) * view.zoom + canvas.height / 2) / d };
    }
    function floorAt(y) {
      return Math.max(C.MIN_FLOOR, Math.min(C.FLOORS - 1, C.FLOORS - 1 - Math.floor((y - C.ROOF_H) / FH)));
    }
    function focusFloor(f, x) {
      view.cy = feetY(f) - 8;
      if (x !== undefined) view.cx = x;
      clampView();
    }

    function focusCrew(s, c) {
      let floor = c.floor;
      if (c.state === 'riding' || c.state === 'trapped') {
        const elevator = s.elevators.find((e) => e.riders.includes(c.id));
        if (!elevator) return false;
        floor = elevator.pos;
      } else if (c.state === 'stairs') {
        floor += c.stairsT / T.stairsSecondsPerFloor * (c.stairsDir || 0);
      }
      focusFloor(floor, c.x);
      return true;
    }

    function focusElevator(e) {
      focusFloor(e.pos, C.SHAFT_X0 + e.idx * C.SHAFT_W + C.SHAFT_W / 2);
    }

    function focusGameOver(location) {
      view.zoom = Math.max(view.zoom, 5 * (view.dpr || 1));
      view.cx = location.x;
      view.cy = feetY(location.floor) - 8 - canvas.height * 0.15 / view.zoom;
      view.selected = null;
      clampView();
    }

    function addFloat(ev) {
      if (quality === 0) return;
      if (quality === 1 && view.floats.length >= 12) return;
      view.floats.push({ text: ev.text, color: ev.color || '#fff', x: ev.x, y: feetY(ev.floor) - 14, age: 0 });
    }

    function addAnimalCatch(ev) {
      view.animalCatches.push({ animal: ev.animal, breed: ev.breed, x: ev.x, y: feetY(ev.floor), face: ev.face, age: 0 });
    }

    function addCrossover(ev) {
      view.crossovers.push({ x: ev.x, y: feetY(ev.floor) - 10, age: 0 });
    }

    function addScuffle(ev) {
      view.scuffles.push({ x: ev.x, y: feetY(ev.floor), age: 0 });
    }

    function addSlap(ev) {
      view.slaps.push({ x: ev.x, targetX: ev.targetX, y: feetY(ev.floor), crew: ev.crew,
        person: ev.person, gentle: ev.kind === 'calming', age: 0 });
    }

    function reactionOffset(kind, id) {
      const slap = view.slaps.find((effect) => !effect.gentle && effect[kind] === id && effect.age > 0.15);
      return slap ? Math.sign(slap.targetX - slap.x) * Math.sin(Math.min(1, (slap.age - 0.15) / 0.7) * Math.PI) * 3 : 0;
    }

    function drawSlaps(g, dt) {
      for (let i = view.slaps.length - 1; i >= 0; i--) {
        const effect = view.slaps[i];
        effect.age += dt;
        if (effect.age >= 1.1) {
          view.slaps.splice(i, 1);
          continue;
        }
        const progress = Math.min(1, effect.age / 0.25);
        const x = effect.x + (effect.targetX - effect.x) * progress;
        const y = effect.y - 14 - Math.sin(progress * Math.PI) * 4;
        if (effect.gentle) {
          const radius = 3 + Math.round(effect.age * 8);
          g.globalAlpha = 1 - effect.age / 1.1;
          g.strokeStyle = '#a7f9cc';
          g.beginPath();
          g.arc(effect.targetX, effect.y - 12, radius, 0, Math.PI * 2);
          g.stroke();
          text(g, 'OK', effect.targetX - 4, effect.y - 24 - effect.age * 5, '#a7f9cc');
          g.globalAlpha = 1;
        } else {
          if (effect.age < 0.45) {
            px(g, x - 2, y - 2, 4, 4, '#efc39a');
            px(g, x - 2, y - 4, 1, 3, '#ffe0b2');
            px(g, x, y - 5, 1, 3, '#ffe0b2');
            px(g, x + 2, y - 4, 1, 3, '#ffe0b2');
          }
          if (effect.age > 0.15) {
            const sway = Math.sin(effect.age * 18) * 3;
            text(g, '!?', effect.targetX - 4 + sway, effect.y - 25, '#ffca80');
            px(g, effect.targetX + sway + 5, effect.y - 19, 2, 2, '#fff3a6');
            px(g, effect.targetX - sway - 6, effect.y - 20, 2, 2, '#fff3a6');
          }
        }
      }
    }

    function drawScuffles(g, dt) {
      for (let i = view.scuffles.length - 1; i >= 0; i--) {
        const effect = view.scuffles[i];
        effect.age += dt;
        if (effect.age >= 1.2) {
          view.scuffles.splice(i, 1);
          continue;
        }
        drawScuffle(g, effect.x, effect.y, effect.age);
      }
    }

    function drawCrossovers(g, dt) {
      for (let i = view.crossovers.length - 1; i >= 0; i--) {
        const flash = view.crossovers[i];
        flash.age += dt;
        if (flash.age >= 0.8) {
          view.crossovers.splice(i, 1);
          continue;
        }
        const radius = 4 + Math.round(flash.age * 20);
        g.globalAlpha = 1 - flash.age / 0.8;
        px(g, flash.x - radius, flash.y - 2, radius * 2, 4, '#a7f9ff');
        px(g, flash.x - 2, flash.y - radius, 4, radius * 2, '#fff8d6');
        px(g, flash.x - 3, flash.y - 3, 6, 6, '#ffffff');
        g.globalAlpha = 1;
      }
    }

    function drawAnimalCatches(g, dt) {
      for (let i = view.animalCatches.length - 1; i >= 0; i--) {
        const effect = view.animalCatches[i];
        effect.age += dt;
        if (effect.age >= 0.9) {
          view.animalCatches.splice(i, 1);
          continue;
        }
        const progress = effect.age / 0.9;
        const y = effect.y - Math.sin(progress * Math.PI) * 9;
        g.globalAlpha = Math.min(1, (1 - progress) * 3);
        if (effect.animal === 'dog') drawDog(g, effect.x, y, effect.age, effect.face, effect.breed);
        else if (['chicken', 'duck', 'goose'].includes(effect.animal)) drawChicken(g, effect.x, y, effect.age, effect.face);
        else if (effect.animal === 'reindeer') drawReindeer(g, effect.x, y, effect.age, effect.face);
        else if (effect.animal === 'cat') drawCat(g, effect.x, y, effect.age);
        const radius = 4 + progress * 9;
        for (let j = 0; j < 5; j++) {
          const angle = j * Math.PI * 2 / 5 + progress;
          const x = effect.x + Math.cos(angle) * radius;
          const sparkY = y - 5 + Math.sin(angle) * radius;
          px(g, x - 1, sparkY, 3, 1, '#ffe082');
          px(g, x, sparkY - 1, 1, 3, '#fff8d6');
        }
        g.globalAlpha = 1;
      }
    }

    // ---------- cartoon gore: over-the-top, bouncy, comic-book (never realistic) ----------
    const GORE_BITS = ['#ff1744', '#ff1744', '#d50000', '#ff5252', '#ff80ab'];
    const GORE_PROPS = ['🦷', '🩹', '👁️', '🦴', '⭐', '💫', '🍗'];
    function addGore(ev) {
      const size = ev.size || 1;
      const screenWide = !!ev.screen;
      const x = screenWide ? view.cx : ev.x;
      const y = screenWide ? view.cy : feetY(ev.floor) - 8;
      const n = 14 * size + (screenWide ? 40 : 0);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = 20 + Math.random() * 50 * Math.min(size, 3);
        view.gore.push({
          x: x + (screenWide ? (Math.random() - 0.5) * 160 : 0),
          y: y + (screenWide ? (Math.random() - 0.5) * 80 : 0),
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v - 40,
          c: ev.zap ? (i % 2 ? '#ffeb3b' : '#212121') : GORE_BITS[i % GORE_BITS.length],
          s: 1 + (Math.random() < 0.3 ? 1 : 0),
          age: 0,
        });
      }
      // a few silly props fly out of the cartoon carnage
      for (let i = 0; i < Math.min(5, size + 1); i++) {
        view.gorePop.push({ x, y, vx: (Math.random() - 0.5) * 60, vy: -50 - Math.random() * 40, e: ev.zap ? '⚡' : GORE_PROPS[Math.floor(Math.random() * GORE_PROPS.length)], age: 0, spin: Math.random() * 6 });
      }
      if (!ev.zap && !screenWide) view.splats.push({ x, y: feetY(ev.floor), r: 3 + size * 2, age: 0 });
      if (view.splats.length > 40) view.splats.shift();
      const words = ev.words || ['SPLAT!'];
      view.floats.push({ text: words[Math.floor(Math.random() * words.length)], color: ev.zap ? '#ffeb3b' : '#ff1744', x, y: y - 6, age: 0, big: true });
      view.shake = Math.max(view.shake, 0.25 * size);
    }

    // Directional blood spray for patrol hits on aliens.
    function addBlood(ev) {
      if (quality === 0) return;
      const y = feetY(ev.floor) - 8;
      const n = (ev.big ? 36 : 16) / (quality === 1 ? 2 : 1);
      for (let i = 0; i < n; i++) {
        const a = -Math.random() * Math.PI * 0.9 + (ev.dir > 0 ? 0.15 : -0.15);
        const v = 25 + Math.random() * 55;
        view.gore.push({
          x: ev.x,
          y,
          vx: Math.cos(a) * v * (ev.dir || 1) * (Math.random() < 0.25 ? -0.5 : 1),
          vy: Math.sin(a) * v,
          c: ['#b71c1c', '#d50000', '#ff1744'][i % 3],
          s: 1 + (Math.random() < 0.25 ? 1 : 0),
          age: 0,
        });
      }
      if (ev.big) view.splats.push({ x: ev.x, y: feetY(ev.floor), r: 6, age: 0 });
      if (view.splats.length > 40) view.splats.shift();
    }

    function addAlienExplosion(ev) {
      const y = feetY(ev.floor) - 7;
      const dir = ev.dir || 1;
      view.alienExplosions.push({ x: ev.x, y, age: 0, big: !!ev.big, poo: !!ev.poo, dir });
      for (let i = 0; i < (quality === 0 ? 0 : (ev.big ? 28 : 14) / (quality === 1 ? 2 : 1)); i++) {
        const angle = -Math.PI * (0.12 + Math.random() * 0.76);
        const speed = 25 + Math.random() * 65;
        view.gore.push({ x: ev.x, y, vx: Math.cos(angle) * speed * dir, vy: Math.sin(angle) * speed,
          c: (ev.poo ? ['#70442a', '#a16a38', '#d2a15c'] : ['#38bb83', '#9ce887', '#6cba70'])[i % 3], s: 1 + i % 2, age: 0 });
      }
      if (ev.dismember && quality > 0) {
        for (let i = 0; i < 5; i++) {
          view.gore.push({ x: ev.x, y, vx: (i - 2) * 23, vy: -60 - Math.random() * 45,
            c: i % 2 ? '#247e80' : '#baa0cf', s: 3, age: 0,
            part: i === 0 ? 'head' : 'limb', spin: (i % 2 ? -1 : 1) * (4 + i) });
        }
      }
      if (quality > 0) view.splats.push({ x: ev.x, y: feetY(ev.floor), r: ev.big ? 6 : 3, age: 0, alien: true });
      if (view.splats.length > 40) view.splats.shift();
      view.shake = Math.max(view.shake, ev.big ? 0.5 : 0.25);
    }

    function drawGore(g, dt) {
      // floor splats (comic puddles with a shiny highlight) that slowly fade
      for (let i = view.splats.length - 1; i >= 0; i--) {
        const sp = view.splats[i];
        sp.age += dt;
        if (sp.age > 45) {
          view.splats.splice(i, 1);
          continue;
        }
        g.globalAlpha = Math.max(0, 1 - sp.age / 45);
        px(g, sp.x - sp.r, sp.y - 1, sp.r * 2, 1, sp.alien ? '#27895d' : '#d50000');
        px(g, sp.x - sp.r + 2, sp.y - 2, sp.r * 2 - 4, 1, sp.alien ? '#73d68b' : '#ff1744');
        px(g, sp.x - 1, sp.y - 2, 1, 1, sp.alien ? '#d5ffc9' : '#ffcdd2');
        g.globalAlpha = 1;
      }
      for (let i = view.alienExplosions.length - 1; i >= 0; i--) {
        const ex = view.alienExplosions[i];
        ex.age += dt;
        if (ex.age >= 0.8) {
          view.alienExplosions.splice(i, 1);
          continue;
        }
        const p = ex.age / 0.8;
        const r = Math.round((ex.big ? 18 : 10) * Math.sin(Math.min(1, p * 1.6) * Math.PI / 2));
        g.globalAlpha = 1 - p;
        px(g, ex.x - r, ex.y - 3, r * 2, 6, ex.poo ? '#70442a' : '#f17935');
        px(g, ex.x - 3, ex.y - r, 6, r * 2, ex.poo ? '#a16a38' : '#ffc44f');
        px(g, ex.x - 4, ex.y - 4, 8, 8, ex.poo ? '#d2a15c' : '#fff0a0');
        if (!ex.poo) {
          for (let j = -2; j <= 2; j++) {
            const height = Math.max(1, Math.round((1 - p) * (5 + (2 - Math.abs(j)) * 3)));
            px(g, ex.x + j * 4 - 2, ex.y - height, 4, height, '#f04b20');
            px(g, ex.x + j * 4 - 1, ex.y - Math.ceil(height * 0.6), 2, Math.ceil(height * 0.6), '#ffdc58');
          }
        }
        for (let j = 0; j < 3; j++) {
          const dx = ex.dir * (5 + j * 4 + p * (18 + j * 5));
          const dy = -p * (15 + j * 5) + p * p * 25;
          px(g, ex.x + dx, ex.y + dy, 3 + j % 2, 2,
            ex.poo ? (j === 1 ? '#d2a15c' : '#70442a') : (j === 1 ? '#9a69bd' : '#40bfa6'));
        }
        g.globalAlpha = 1;
      }
      for (let i = view.gore.length - 1; i >= 0; i--) {
        const b = view.gore[i];
        b.age += dt;
        if (b.age > 2.2) {
          view.gore.splice(i, 1);
          continue;
        }
        b.vy += 140 * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.part) {
          g.save();
          g.translate(Math.round(b.x), Math.round(b.y));
          g.rotate(b.age * b.spin);
          px(g, -2, -2, b.part === 'head' ? 5 : 3, b.part === 'head' ? 5 : 7, b.c);
          px(g, -2, -2, 3, 1, '#841d30');
          if (b.part === 'head') px(g, 1, 0, 1, 1, '#191321');
          g.restore();
        } else px(g, Math.round(b.x), Math.round(b.y), b.s, b.s, b.c);
      }
      for (let i = view.gorePop.length - 1; i >= 0; i--) {
        const b = view.gorePop[i];
        b.age += dt;
        if (b.age > 2) {
          view.gorePop.splice(i, 1);
          continue;
        }
        b.vy += 120 * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        const im = emoji(b.e, 8);
        if (im) g.drawImage(im, Math.round(b.x) - 4, Math.round(b.y) - 4, 8, 8);
      }
    }

    const returnedPoo = [];
    function addSlimeyReturn(ev) {
      returnedPoo.push({ ...ev, age: 0 });
    }

    function draw(s, t, dt) {
      updateHitReactions(s, dt);
      for (let i = returnedPoo.length - 1; i >= 0; i--) {
        returnedPoo[i].age += dt;
        if (returnedPoo[i].age >= 0.6) returnedPoo.splice(i, 1);
      }
      const language = KOE.locale ? KOE.locale.getLanguage() : null;
      if (!staticLayer || staticLanguage !== language) {
        staticLayer = buildStatic();
        staticLanguage = language;
      }
      const hour = (T.shiftStartHour + s.minutes / 60) % 24;
      const nightmare = KOE.sim.isNightmare(s);
      const dk = Math.max(darkness(hour), nightmare ? 0.55 : 0);
      let sky = skyColor(hour);
      if (nightmare) sky = lerpColor(sky, '#4a0000', 0.7);

      // sky strip above the roof
      w.fillStyle = sky;
      w.fillRect(0, 0, C.WORLD_W, C.ROOF_H);
      for (let band = 0; band < C.ROOF_H; band += 4) {
        px(w, 0, band, C.WORLD_W, 4, lerpColor(sky, '#b8c5da', band / C.ROOF_H * 0.15));
      }
      for (let hill = 0; hill < 18; hill++) {
        const height = 8 + (hill * 13) % 18;
        px(w, hill * 24, C.ROOF_H - height, 24, height, lerpColor(sky, '#344c68', 0.38));
        px(w, hill * 24 + 6, C.ROOF_H - height - 4, 12, 4, lerpColor(sky, '#344c68', 0.38));
      }
      for (let cloud = 0; cloud < 4; cloud++) {
        const cloudX = (cloud * 111 + Math.floor(t * 2)) % (C.WORLD_W + 55) - 40;
        const cloudY = 4 + cloud % 2 * 8;
        px(w, cloudX, cloudY + 3, 28, 3, lerpColor(sky, '#ffffff', 0.2));
        px(w, cloudX + 6, cloudY, 15, 5, lerpColor(sky, '#ffffff', 0.25));
      }
      if (dk > 0.3) {
        for (let i = 0; i < 40; i++) px(w, (i * 71) % C.WORLD_W, (i * 37) % (C.ROOF_H - 8), 1, 1, 'rgba(255,255,255,' + (dk * (0.4 + ((i + Math.floor(t)) % 3) * 0.2)).toFixed(2) + ')');
        const moonX = 250 + Math.round(Math.sin(hour / 4) * 60);
        px(w, moonX, 6, 8, 8, nightmare ? '#d50000' : '#fff8d6');
        px(w, moonX + 5, 6, 3, 3, sky);
      } else {
        px(w, 60 + Math.round(((hour - 6) / 12) * 260), 8, 8, 8, '#ffe082');
      }
      for (let i = 0; i < 38; i++) {
        const x = (i * 43 + Math.floor(t * (2 + i % 3))) % C.WORLD_W;
        const y = (i * 23 + Math.floor(t * (4 + i % 4))) % (C.ROOF_H - 7);
        px(w, x, y, i % 7 === 0 ? 2 : 1, 1, '#f4fbff');
      }
      // neon sign
      const neon = Math.floor(t * 2) % 7 ? (nightmare ? '#ff1744' : '#ff4fd8') : '#552244';
      text(w, nightmare ? 'KING OF DEATH' : 'KING OF ELEVATORS', 160 - (nightmare ? 0 : 16), C.ROOF_H - 22, neon);

      w.drawImage(staticLayer, 0, 0);
      const coffinPages = Math.max(1, Math.ceil(s.casualties.length / 60));
      const coffinPage = Math.floor(t / 8) % coffinPages;
      s.casualties.slice(coffinPage * 60, (coffinPage + 1) * 60).forEach((entry, index) => {
        const x = 5 + (index % 20) * 23;
        const y = UNDER_Y + 30 + Math.floor(index / 20) * 10;
        const purged = entry.ghost === 'purged';
        px(w, x, y, 19, 7, purged ? '#dae8d7' : '#4a2c17');
        px(w, x + 2, y + 1, 15, 1, purged ? '#8fc8a9' : '#8a5734');
        px(w, x + 9, y + 1, 1, 5, entry.ghost === 'cancelled' ? '#9a9a9a' : '#c9a94d');
        px(w, x + 7, y + 2, 5, 1, '#c9a94d');
        if (purged) px(w, x + 14, y + 3, 3, 2, '#2f805f');
      });
      if (coffinPages > 1) text(w, String(coffinPage + 1) + '/' + coffinPages, 440, UNDER_Y + 3, '#d6c6a9');
      if (s.day >= T.basementShift) {
        px(w, 16, UNDER_Y + 4, 86, 22, '#242433');
        px(w, 42, UNDER_Y + 7, 14, 19, '#090912');
        text(w, 'BASEMENT', 62, UNDER_Y + 9, '#b9a1df');
        const hiddenGhost = s.incidents.find((inc) => inc.type === 'ghost' && inc.hidden);
        if (hiddenGhost) drawGhost(w, 49, UNDER_Y + 25, t, 0.6, hiddenGhost.tier, hiddenGhost.haunting);
      }

      // windows to the outside (show sky on every floor)
      for (let f = 0; f < C.FLOORS; f++) {
        const y = floorTop(f);
        [42, 66, 314, 339].forEach((x, k) => {
          if (f === 0) return;
          px(w, x - 1, y + 5, 6, 7, '#222');
          px(w, x, y + 6, 4, 5, sky);
          px(w, x - 1, y + 12, 6, 1, '#8a969f');
          px(w, x, y + 6, 1, 1, '#c2d2db');
          if (dk > 0.5 && C.FLOOR_TYPES[f] === 'apartment' && (f * 7 + k) % 3 === 0) px(w, x, y + 6, 4, 5, '#ffe9a6');
          px(w, x + (f + k) % 4, y + 6 + (Math.floor(t * 3) + f + k) % 5, 1, 1, '#f4fbff');
        });
        if (C.FLOOR_TYPES[f] === 'servers') {
          for (let k = 0; k < 4; k++) {
            const rx = 182 + k * 0;
            void rx;
          }
          const hot = s.incidents.some((i) => i.type === 'overheat' && i.floor === f);
          [284, 305, 359].forEach((x, k) => {
            px(w, x, y + 6, 8, 16, '#1c2626');
            for (let r = 0; r < 4; r++) px(w, x + 2 + ((r + Math.floor(t * 4) + k) % 3), y + 8 + r * 3, 1, 1, hot ? '#ff3d00' : (r + k) % 2 ? '#00e676' : '#29b6f6');
          });
          if (s.upgrades['cooling' + f]) {
            px(w, 372, y + 4, 10, 8, '#b3e5fc');
            px(w, 373, y + 5, 8, 6, '#4fc3f7');
            if (Math.floor(t * 6) % 2) px(w, 376, y + 12, 2, 1, '#e1f5fe');
          }
        }
      }

      for (const shower of s.showers) {
        const x = C.SHOWER.x;
        const y = floorTop(shower.floor);
        const occupant = s.people.find((p) => p.dining?.phase === 'showering' && p.dining.shower === shower.floor);
        const bum = s.incidents.find((inc) => inc.type === 'bum' && inc.bumShower?.phase === 'washing' &&
          inc.bumShower.floor === shower.floor);
        const actor = s.crew.concat(s.invasion?.aliens || []).find((item) =>
          item.showerVisit?.phase === 'washing' && item.showerVisit.floor === shower.floor &&
          (item.actor ? item.state === 'active' && !item.heldBy && !item.fallen : item.state === 'idle' && !item.terror));
        const entrant = s.people.find((p) => p.dining?.phase === 'showerQueue' &&
          p.dining.shower === shower.floor && p.x > x - 12) ||
          s.incidents.find((inc) => inc.type === 'bum' && inc.bumShower?.phase === 'queue' &&
            inc.bumShower.floor === shower.floor && inc.x > x - 12) ||
          s.crew.concat(s.invasion?.aliens || []).find((item) => item.showerVisit?.phase === 'queue' &&
            item.showerVisit.floor === shower.floor && item.x > x - 12);
        const remaining = occupant?.dining.timer ?? bum?.bumShower.timer ?? actor?.showerVisit.timer;
        const open = remaining !== undefined ? Math.max(0, Math.min(1, C.SHOWER.seconds - remaining < 1 ?
          remaining - C.SHOWER.seconds + 1 : 1 - remaining)) :
          entrant ? Math.min(1, (entrant.x - (x - 12)) / 12) : 0;
        px(w, x - 9, y + 1, 18, 21, '#43585c');
        px(w, x - 8, y + 2, 16, 19, '#b7d4d0');
        if (occupant || bum || actor) {
          const sway = Math.round(Math.sin(t * 5) * 2);
          px(w, x - 2 + sway, y + 6, 4, 4, '#93aaa4');
          px(w, x - 4 + sway, y + 10, 8, 8, '#91aaa4');
          px(w, x - 6, y + 3 + Math.floor(t * 6) % 8, 1, 3, '#def3ef');
        }
        const panelX = x - 8 + Math.round(14 * open);
        const panelWidth = Math.max(0, 15 - Math.round(14 * open));
        px(w, panelX, y + 2, panelWidth, 19, 'rgba(135,168,166,0.65)');
        px(w, panelX, y + 2, panelWidth, 1, '#e2efea');
        if (panelWidth > 2) px(w, panelX + panelWidth - 2, y + 10, 1, 3, '#384d50');
        if (shower.dirt.poo) px(w, panelX + 2, y + 13, Math.min(4, panelWidth), 4, '#795239');
        if (shower.dirt.pee) px(w, panelX + 5, y + 8, Math.min(3, panelWidth), 6, '#c6b455');
        if (shower.dirt.vomit) px(w, panelX + 8, y + 11, Math.min(4, panelWidth), 4, '#778b48');
        if (s.incidents.some((inc) => inc.type === 'showerjam' && inc.floor === shower.floor)) {
          text(w, 'JAM', x - 7, y - 4, '#ff8176');
        }
      }
      drawWasteSystem(w, s, t);
      drawRoofDamage(w, s);
      if (s.upgrades.hideoutUpgrade) {
        const x = C.STAFF_HIDEOUT_X;
        const y = floorTop(C.STAFF_HIDEOUT_FLOOR);
        px(w, x - 6, y + 6, 12, 1, '#e1c776');
        px(w, x - 6, y + 7, 1, 14, '#e1c776');
        px(w, x + 5, y + 7, 1, 14, '#e1c776');
        px(w, x - 2, y + 10, 4, 4, '#a5e3bc');
      }
      if (s.upgrades.restEquipment) {
        const x = C.STAFF_QUARTERS_X;
        const y = floorTop(C.STAFF_QUARTERS_FLOOR);
        px(w, x - 7, y + 6, 14, 1, '#d7bd75');
        px(w, x - 4, y + 11, 8, 2, '#c6e4da');
        px(w, x - 4, y + 13, 8, 1, '#6daba1');
      }
      if (s.upgrades.engineRoom || s.upgrades.fireSwitch || s.fireLockdown) {
        const x = C.ENGINE_PANEL.x;
        const y = floorTop(C.ENGINE_PANEL.floor);
        const fault = s.upgrades.engineRoom && KOE.sim.engineFaults(s).length > 0;
        px(w, x - 5, y + 10, 11, 11, '#17292f');
        px(w, x - 4, y + 11, 9, 8, '#5e7780');
        px(w, x - 3, y + 12, 3, 3, fault || (s.fireLockdown && !s.emergencyLightsActive) ?
          (Math.floor(t * 3) % 2 ? '#ff302f' : '#6a1515') : '#29453c');
        px(w, x + 1, y + 12, 3, 3, s.emergencyLightsActive ? '#80ed9b' :
          s.upgrades.engineRoom && s.engineOverrideActive ? '#80ed9b' : '#38594d');
        px(w, x - 3, y + 17, 7, 1, '#c2d1bd');
        if (s.upgrades.fireSwitch) {
          px(w, x + 7, y + 10, 7, 10, '#b52828');
          px(w, x + 9, y + 12, 3, 4, '#ffcf9a');
        }
      }
      {
        const x = C.TOILET_VALVE.x;
        const y = floorTop(C.TOILET_VALVE.floor);
        px(w, x - 6, y + 13, 12, 3, '#687a76');
        px(w, x - 2, y + 7, 4, 12, '#a44236');
        px(w, x - 5, y + 8, 10, 2, '#c85c49');
        px(w, x - 1, y + 5, 2, 7, '#c85c49');
      }
      if (s.upgrades.cabinHeaters || s.upgrades.cabinCooling) {
        const x = C.TEMPERATURE_PANEL.x;
        const y = floorTop(C.TEMPERATURE_PANEL.floor);
        px(w, x - 5, y + 10, 11, 11, '#26363b');
        px(w, x - 4, y + 11, 9, 7, '#7898a0');
        px(w, x - 3, y + 12, 3, 3, s.upgrades.cabinHeaters ? '#ed7955' : '#475456');
        px(w, x + 1, y + 12, 3, 3, s.upgrades.cabinCooling ? '#89d8ee' : '#475456');
        px(w, x - 3, y + 19, 7, 1, '#c2d1bd');
      }
      {
        const x = C.DIVINE_SWITCH.x;
        const y = floorTop(C.DIVINE_SWITCH.floor);
        px(w, x - 5, y + 9, 11, 12, '#432b58');
        px(w, x - 3, y + 11, 7, 8, '#b895d2');
        px(w, x - 1, y + 13, 3, 3, s.divineResetDay === s.day ? '#63556a' : '#ffe378');
        text(w, '✦', x - 3, y + 7, '#ffe378');
      }
      if (s.upgrades.securityBooth) {
        const x = 28;
        const y = feetY(0);
        px(w, x, y - 22, 27, 21, '#17232b');
        px(w, x + 2, y - 20, 23, 17, '#35515c');
        px(w, x + 3, y - 19, 9, 12, '#a8d7dc');
        px(w, x + 14, y - 19, 9, 12, '#263a42');
        px(w, x + 15, y - 17, 7, 5, '#67d8e8');
        px(w, x + 18, y - 11, 3, 3, '#4caf50');
        px(w, x + 1, y - 3, 25, 2, '#c6a45a');
        text(w, KOE.locale.getLanguage() === 'pl' ? 'OCHR' : 'SEC', x + 6, y - 24, '#ffe082');
      }
      s.fireExtinguishers.forEach((cabinet) => {
        const y = feetY(cabinet.floor);
        px(w, cabinet.x - 4, y - 17, 8, 16, '#ad3030');
        px(w, cabinet.x - 3, y - 16, 6, 14, '#38262a');
        if (cabinet.stock) {
          px(w, cabinet.x - 2, y - 12, 4, 10, '#ef5350');
          px(w, cabinet.x - 1, y - 14, 3, 2, '#cfd8dc');
          px(w, cabinet.x + 2, y - 13, 1, 7, '#111');
          px(w, cabinet.x - 1, y - 8, 2, 3, '#fff');
        }
      });
      if (s.upgrades.fireSystems) {
        for (let floor = 0; floor < C.FLOORS; floor++) {
          if (C.FLOOR_TYPES[floor] === 'servers') continue;
          const ceiling = floorTop(floor) + 2;
          for (const x of [48, 88, 308, 350]) {
            px(w, x - 2, ceiling, 5, 1, '#90a4ae');
            px(w, x, ceiling + 1, 1, 2, s.sprayT > 0 ? '#81d4fa' : '#b0bec5');
            if (s.sprayT > 0) {
              for (let i = 0; i < 7; i++) {
                const fall = (Math.floor(t * 45) + i * 3) % 20;
                px(w, x + (i - 3) * Math.floor(fall / 5), ceiling + 3 + fall, 1, 2, i % 2 ? '#81d4fa' : '#e1f5fe');
              }
              px(w, x - 12, ceiling + 21, 25, 1, '#4f899d');
            }
          }
        }
      }
      C.LOUNGES.forEach((spot) => {
        const y = feetY(spot.floor);
        px(w, spot.x - 6, y - 7, 12, 2, '#bd9564');
        px(w, spot.x - 4, y - 5, 1, 5, '#6b4a32');
        px(w, spot.x + 3, y - 5, 1, 5, '#6b4a32');
        px(w, spot.x - 1, y - 10, 2, 3, '#eee0ba');
        spot.seats.forEach((x, i) => {
          px(w, x - 3, y - 3, 7, 2, '#507b80');
          px(w, x + (i ? 3 : -3), y - 8, 1, 6, '#76a6ad');
          px(w, x - 2, y - 1, 1, 1, '#384b51');
          px(w, x + 2, y - 1, 1, 1, '#384b51');
        });
        C.REST_CHAIRS.forEach((chair) => {
          const y = feetY(chair.floor);
          px(w, chair.x - 4, y - 4, 8, 2, '#457a82');
          px(w, chair.x - 4, y - 11, 2, 8, '#73b2b4');
          px(w, chair.x - 3, y - 2, 1, 2, '#384b51');
          px(w, chair.x + 3, y - 2, 1, 2, '#384b51');
          text(w, '+', chair.x - 1, y - 17, '#a5d6a7');
        });
      });
      // dispensers (vending machines) + cooldown loading bar
      s.dispensers.forEach((d, i) => {
        const y = feetY(d.floor);
        const x = d.x;
        px(w, x - 5, y - 16, 10, 16, '#b71c1c');
        px(w, x - 4, y - 15, 5, 9, d.cooldown > 0 ? '#3b3b3b' : '#80deea');
        for (let r = 0; r < 3; r++) px(w, x - 3, y - 14 + r * 3, 3, 1, ['#ffeb3b', '#8bc34a', '#ff9800'][(r + i) % 3]);
        px(w, x + 2, y - 14, 2, 1, d.cooldown > 0 ? '#ff1744' : '#00e676');
        px(w, x + 2, y - 11, 2, 4, '#212121');
        px(w, x - 4, y - 4, 8, 2, '#212121');
        if (d.cooldown > 0) bar(w, x - 6, y - 20, 12, 1 - d.cooldown / C.DISPENSER_COOLDOWN, '#4fc3f7', '#102030');
        if (d.broken) {
          const warning = Math.floor(t * 4) % 2 ? '#ff4b45' : '#9d2028';
          for (let j = 0; j < 5; j++) {
            px(w, x - 3 + j, y - 14 + j, 1, 1, warning);
            px(w, x + 1 - j, y - 14 + j, 1, 1, warning);
          }
        }
      });
      s.coffeeMachines.forEach((machine) => {
        const x = machine.x;
        const y = feetY(machine.floor);
        px(w, x - 5, y - 15, 10, 15, '#282b31');
        px(w, x - 4, y - 14, 8, 8, machine.broken ? '#8b3131' : '#9a7652');
        px(w, x - 3, y - 12, 6, 1, '#e3d2a7');
        px(w, x - 2, y - 5, 4, 3, '#ece6d8');
        if (machine.cooldown > 0) bar(w, x - 6, y - 19, 12, 1 - machine.cooldown / 10, '#cda870', '#282b31');
        if (machine.service) {
          const progress = machine.service.progress / 15;
          const floor = machine.service.phase === 'working' ? machine.floor :
            Math.min(machine.floor, Math.floor(progress * (machine.floor + 1)));
          const workerX = machine.service.phase === 'working' ? machine.x - 12 : 8;
          drawHuman(w, workerX, feetY(floor), [2, 1, 3], 'm',
            { time: t, shirt: '#735239', cap: '#e8d1a3', walk: machine.service.phase === 'arriving' ? t * 10 : 0, working: machine.service.phase === 'working' });
        }
      });

      // Installed stops and toilets are dynamic; the static tower only draws original fixtures.
      s.elevators.forEach((e) => e.floors.filter((floor) => !C.ELEVATORS[e.idx].floors.includes(floor)).forEach((floor) => {
        const x = C.SHAFT_X0 + e.idx * C.SHAFT_W;
        const y = floorTop(floor);
        px(w, x + 2, y + 1, C.SHAFT_W - 4, FH - 3, '#141419');
        px(w, x + 2, y + 1, C.SHAFT_W - 4, 1, '#8a8a96');
        px(w, x + 2, y + 1, 1, FH - 3, '#8a8a96');
        px(w, x + C.SHAFT_W - 3, y + 1, 1, FH - 3, '#8a8a96');
      }));

      // elevators
      const celebration = s.endlessNight?.phase === 'celebrating' ? s.finaleCelebration : null;
      const celebrationTime = celebration ? 120 - celebration.remaining : 0;
      const celebrationStage = celebrationTime % 24;
      const celebrationIds = new Set(celebration ? celebration.pairs.flat() : []);
      s.elevators.forEach((e) => {
        const pair = celebration?.pairs[e.idx];
        if (!pair) return drawElevator(w, s, e, t);
        const rise = Math.max(0, Math.min(1, (celebrationStage - 5) / 7));
        const descend = Math.max(0, Math.min(1, (celebrationStage - 18) / 5));
        const pos = 2 * (rise - descend);
        const open = celebrationStage < 4 || celebrationStage >= 23 ? 1 : 0;
        const view = { ...e, pos, doorT: open, riders: celebrationStage >= 4 ? pair : [],
          loveT: celebrationStage >= 10 && celebrationStage < 20 ? 1 : 0, dateT: 0,
          falling: false, possessed: false };
        drawElevator(w, s, view, celebrationTime);
      });
      if (celebration && celebrationStage < 4) {
        celebration.pairs.forEach((pair, index) => {
          const x = KOE.sim.doorX(index);
          pair.forEach((id, side) => {
            const actor = KOE.sim.getAgent(s, id);
            const distance = Math.max(3, 18 - celebrationStage * 4);
            const staged = { ...actor, x: x + (side ? distance : -distance), state: 'walk' };
            if (actor.role) drawCrew(w, staged, feetY(0), celebrationTime);
            else drawPerson(w, staged, feetY(0), celebrationTime);
          });
        });
      }

      s.responders.forEach((r) => {
        if (r.team && r.id !== r.team) return;
        if (r.phase === 'arriving' && r.t > 4) return;
        const x = KOE.sim.responderCarX(r);
        const y = feetY(C.MIN_FLOOR);
        if (r.kind === 'morguepatrol') {
          px(w, x - 20, y - 12, 40, 10, '#1b1c24');
          px(w, x - 19, y - 11, 38, 8, '#67677c');
          px(w, x - 18, y - 18, 15, 7, '#67677c');
          px(w, x - 17, y - 17, 12, 5, '#90bdcf');
          px(w, x - 1, y - 12, 19, 5, '#30303b');
          const loaded = s.responders.filter((m) => m.team === r.team).reduce((n, m) => n + m.loaded, 0);
          for (let i = 0; i < Math.min(6, loaded); i++) px(w, x + i * 3, y - 14 - i % 2, 3, 6, '#b4bec6');
          s.responders.filter((m) => m.team === r.team && m.loadT > 0).forEach((m) => {
            const progress = 1 - m.loadT / 0.7;
            const bagX = x - 17 + progress * 27;
            const bagY = y - 7 - Math.sin(progress * Math.PI) * 18;
            px(w, bagX, bagY, 8, 4, '#b4bec6');
            px(w, bagX + 2, bagY - 1, 4, 1, '#e1e5e9');
          });
          for (const wheel of [-15, 10]) {
            px(w, x + wheel, y - 5, 6, 5, '#161b20');
            px(w, x + wheel + 1, y - 4, 4, 3, '#9ca7a9');
          }
          text(w, 'MORGUE', x - 12, y - 10, '#e1f4f4');
          if (KOE.sim.carWaiting(s, r)) text(w, 'WAIT', x - 7, y - 24, '#ffd54f');
          return;
        }
        const color = r.kind === 'police' ? '#315fb3' : r.kind === 'ambulance' ? '#f3f3e8' :
          r.kind === 'firebrigade' || r.kind === 'rescue' ? '#c73838' :
            r.kind === 'ghostbusters' ? '#d9cfb4' : r.kind === 'petCoroner' ? '#408d91' :
              r.kind === 'bugpatrol' ? '#8ead66' : r.kind === 'rodentcontrol' ? '#927a5e' : '#899199';
        const van = ['ghostbusters', 'petCoroner', 'bugpatrol', 'rodentcontrol'].includes(r.kind);
        px(w, x - 16, y - 11, 32, 9, '#161b20');
        px(w, x - 15, y - 10, 30, 7, color);
        px(w, x - (van ? 13 : 10), y - (van ? 17 : 15), van ? 26 : 20, van ? 7 : 6, '#161b20');
        px(w, x - (van ? 12 : 9), y - (van ? 16 : 14), van ? 24 : 18, van ? 6 : 5, color);
        px(w, x - 10, y - 13, 7, 4, '#90bdcf');
        px(w, x + 2, y - 13, van ? 7 : 5, 4, '#90bdcf');
        px(w, x - 9, y - 13, 4, 1, '#e1f4f4');
        px(w, x - 1, y - 10, 1, 7, '#5d6260');
        px(w, x + 1, y - 8, 2, 1, '#263238');
        px(w, x - 15, y - 4, 30, 1, '#606a70');
        px(w, x - 15, y - 8, 2, 2, '#fff0aa');
        px(w, x + 13, y - 8, 2, 2, '#e84c3d');
        for (const wheel of [-11, 7]) {
          px(w, x + wheel, y - 4, 5, 4, '#161b20');
          px(w, x + wheel + 1, y - 3, 3, 2, '#9ca7a9');
        }
        if (KOE.sim.carWaiting(s, r)) {
          text(w, 'WAIT', x - 7, y - 21, '#ffd54f');
        }
        if (r.kind === 'petCoroner') {
          text(w, 'PET', x + 1, y - 7, '#e1f4f4');
        } else if (van) {
          px(w, x + 3, y - 7, 5, 3, '#f5f0d9');
          px(w, x + 5, y - 7, 1, 3, '#b7484b');
          px(w, x + 3, y - 6, 5, 1, '#b7484b');
        }
        if (['police', 'ambulance', 'firebrigade', 'rescue'].includes(r.kind)) {
          px(w, x - 2, y - 16, 5, 2, Math.floor(t * 4) % 2 ? '#f44336' : '#69a9ff');
        }
      });

      for (const [toiletIndex, toilet] of KOE.sim.toiletLocations(s).entries()) {
        if (!C.TOILETS.some((spot) => spot.floor === toilet.floor)) {
          const y = floorTop(toilet.floor);
          px(w, toilet.x - 9, y + 1, 19, 21, '#d4dfd6');
          drawWcDoor(w, toilet.x, y, false);
          text(w, 'WC', toilet.x - 3, y + 2, '#244347');
        }
        const occupied = KOE.sim.toiletOccupancy(s, toilet.floor);
        if (occupied) {
          const y = feetY(toilet.floor);
          drawWcDoor(w, toilet.x, floorTop(toilet.floor), true);
          text(w, occupied + '/' + C.WC.capacity, toilet.x - 4, y - 22, occupied === C.WC.capacity ? '#ef9a9a' : '#ffcc80');
        }
        if (s.incidents.some((inc) => inc.floor === toilet.floor && inc.pooPotion?.phase === 'shake') ||
            s.people.some((p) => p.floor === toilet.floor && p.scorecarderPotion?.phase === 'toilet' &&
              p.state === 'dining' && p.dining?.phase === 'using')) {
          const y = floorTop(toilet.floor);
          const shake = Math.round(Math.sin(t * 35) * 2);
          drawWcDoor(w, toilet.x + shake, y, true);
          for (let drop = 0; drop < 4; drop++) {
            const phase = (Math.floor(t * 12) + drop * 3) % 12;
            px(w, toilet.x + (drop % 2 ? 9 + phase : -11 - phase), y + 8 + phase % 8, 2, 2, '#6d4c41');
          }
        }
        if (s.toiletValveSequence?.floor === toilet.floor) {
          const y = floorTop(toilet.floor);
          const shake = Math.round(Math.sin(t * 35) * 2);
          drawWcDoor(w, toilet.x + shake, y, true);
          if (s.toiletValveSequence.remaining <= 3) {
            text(w, KOE.locale?.t('Shit door have stuck') || 'Shit door have stuck', toilet.x - 38, y - 5, '#ffca80');
            for (let drop = 0; drop < 4; drop++) {
              const phase = (Math.floor(t * 12) + drop * 3) % 12;
              px(w, toilet.x + (drop % 2 ? 9 + phase : -11 - phase), y + 8 + phase % 8, 2, 2, '#6d4c41');
            }
          }
        }
        const captor = s.invasion?.aliens.find((a) => a.state === 'active' &&
          a.hostage?.toiletIndex === toiletIndex && ['locked', 'negotiating', 'breach'].includes(a.hostage.phase));
        if (captor) {
          const y = floorTop(toilet.floor);
          drawWcDoor(w, toilet.x, y, true);
          px(w, toilet.x - 5, y + 9, 10, 3, '#841d30');
          px(w, toilet.x - 2, y + 6, 4, 4, '#e3b94f');
          px(w, toilet.x - 1, y + 8, 2, 4, '#e3b94f');
          const remaining = Math.max(0, Math.ceil(captor.hostage.remaining));
          const timer = Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0');
          text(w, timer, toilet.x - 7, y - 9, remaining <= 60 ? '#ff7777' : '#ffcc80');
          text(w, String(captor.hostage.hostageIds.length), toilet.x + 7, y + 7, '#ffcc80');
        }
      }

      if (s.roadworks) {
        const x = Math.round(s.roadworks.x);
        const y = feetY(C.MIN_FLOOR);
        px(w, x - 13, y - 10, 25, 7, '#daa520');
        px(w, x - 5, y - 18, 8, 8, '#d78d29');
        px(w, x - 3, y - 16, 5, 5, '#a7d6e0');
        px(w, x - 12, y - 4, 9, 4, '#50535a');
        px(w, x + 3, y - 5, 10, 5, '#777c80');
        px(w, x - 2, y - 22, 4, 4, '#e1ae80');
        px(w, x - 3, y - 23, 6, 2, '#f4c631');
        if (s.roadworks.phase === 'return') {
          text(w, 'Opps I forgot to fix over there', Math.max(0, x - 80), y - 29, '#fff3a0');
        }
      }

      // incidents (ground layer)
      s.incidents.forEach((inc) => {
        if (inc.lift?.phase === 'riding') return;
        if (inc.dumpFlight) {
          const y = feetY(KOE.sim.porkShaftFloor(inc.dumpFlight.t)) - 5;
          px(w, inc.x - 3, y - 3, 6, 5, '#704328');
          px(w, inc.x - 2, y - 5, 4, 2, '#986038');
        }
        if (inc.peeFlight) {
          const y = feetY(KOE.sim.porkShaftFloor(inc.peeFlight.t)) - 5;
          px(w, inc.x - 2, y - 4, 4, 6, '#d8c75b');
          px(w, inc.x - 1, y - 6, 2, 2, '#f0e58b');
        }
        const fighting = KOE.sim.battleWorkers(s, inc).length > 0;
        if (fighting) {
          w.save();
          w.translate(Math.floor(t * 9) % 2 ? 1 : -1, 0);
        }
        drawSlip(w, inc.x, feetY(inc.floor), inc.slipAnim, () =>
          drawHitActor(w, inc, () => drawIncidentGround(w, s, inc, t)));
        if (s.towerEncounter && inc.type === 'towerEngineer' &&
            s.towerEncounter.elapsed >= (s.towerEncounter.timeline === 2 ? 37 : 32) && s.towerEncounter.elapsed < 42) {
          drawScuffle(w, inc.x + 10, feetY(inc.floor), t);
        }
        if (s.towerEncounter && inc.type === 'towerEngineer' && s.towerEncounter.elapsed >= 40 && s.towerEncounter.elapsed < 44) {
          text(w, 'CLEAR THE SHAFT!', inc.x - 26, feetY(inc.floor) - 25, '#fff3a0');
        }
        if (s.towerEncounter && inc.type === 'towerSaboteur' && s.towerEncounter.elapsed >= 42) {
          text(w, 'AAAAA!', inc.x + 7, feetY(inc.floor) - 14, '#fff3a0');
        }
        if (inc.terror || inc.hauntFlee) {
          if (inc.hauntFlee || inc.terror?.kind === 'panic') drawPanicArms(w, inc.x, feetY(inc.floor), t, inc.id);
          text(w, '!!', inc.x - 3, feetY(inc.floor) - 25 + Math.floor(t * 5) % 2, '#ffca80');
          px(w, inc.x + 5, feetY(inc.floor) - 17 + Math.floor(t * 6) % 3, 1, 2, '#69c5ed');
        }
        if (inc.type === 'santa' && inc.shoutT > 0 && !(inc.knockoutT > 0)) {
          const x = Math.max(0, Math.min(C.WORLD_W - 59, inc.x - 26));
          const y = feetY(inc.floor) - 42 - Math.floor(t * 3) % 2;
          px(w, x, y, 59, 15, '#171717');
          px(w, x + 1, y + 1, 57, 13, '#fff0d5');
          text(w, 'HO HO', x + 2, y + 2, '#a32e32');
          text(w, 'STUPID HO', x + 2, y + 8, '#a32e32');
        }
        if (inc.vomitT > 0) drawVomit(w, inc.x, feetY(inc.floor), inc.face || 1, t);
        if (inc.bodilyT > 0 && ['pee', 'poo'].includes(inc.bodilyKind) && inc.type !== 'scumbag' &&
            inc.type !== 'disruptor' && inc.lift?.phase !== 'riding') {
          drawBodilyAction(w, inc.x, feetY(inc.floor), inc.face || 1, inc.bodilyKind, t, false);
        }
        if (inc.pooPotionBurstT > 0 && inc.lift?.phase !== 'riding') {
          drawPooPotionBurst(w, inc.x, feetY(inc.floor), inc.pooPotionBurstT, t, inc.id);
        }
        if (inc.stains?.poo && inc.lift?.phase !== 'riding') {
          const drip = Math.floor(t * 7 + inc.id) % 8;
          px(w, inc.x + 3, feetY(inc.floor) - 8 + drip, 1, 2, '#6d4c41');
        }
        if (fighting) w.restore();
      });

      for (const furniture of s.furniture) {
        if (furniture.stolen) continue;
        const x = Math.round(furniture.x);
        const flight = furniture.flight;
        const arc = flight ? Math.round(Math.sin(Math.PI * flight.elapsed / T.furnitureFlightSeconds) * 12) : 0;
        const y = feetY(furniture.floor) - arc;
        if (furniture.kind === 'tree') {
          px(w, x - 1, y - 3, 3, 3, '#724627');
          px(w, x - 6, y - 7, 13, 5, '#205a39');
          px(w, x - 4, y - 12, 9, 6, '#297a46');
          px(w, x - 2, y - 16, 5, 5, '#359555');
          px(w, x, y - 18, 1, 2, '#ffdc56');
          px(w, x - 3, y - 7, 2, 2, '#f06064');
          px(w, x + 2, y - 11, 2, 2, '#f7dd74');
        } else if (furniture.kind === 'present') {
          px(w, x - 4, y - 6, 8, 6, '#d44a56');
          px(w, x - 1, y - 6, 2, 6, '#f6d46b');
          px(w, x - 4, y - 4, 8, 1, '#f6d46b');
          px(w, x - 2, y - 7, 4, 1, '#f6d46b');
        } else {
          px(w, x - 4, y - 9, 2, 8, '#5d3925');
          px(w, x - 4, y - 4, 8, 2, '#b78251');
          px(w, x - 3, y - 2, 1, 2, '#5d3925');
          px(w, x + 2, y - 2, 1, 2, '#5d3925');
        }
        if (flight) {
          px(w, x - 6, y - 7, 2, 1, '#fff8ff');
          px(w, x + 5, y - 5, 2, 1, '#80deea');
        }
      }
      for (const bag of s.celebrityBags || []) {
        const x = Math.round(bag.x);
        const y = feetY(bag.floor);
        px(w, x - 4, y - 5, 9, 5, '#a35b36');
        px(w, x - 2, y - 7, 5, 2, '#edc878');
        px(w, x, y - 3, 1, 1, '#edc878');
      }
      for (const tip of s.cashTips || []) {
        const x = Math.round(tip.x);
        const y = feetY(tip.floor);
        const bob = Math.floor(t * 2 + tip.id) % 2;
        px(w, x - 3, y - 3 - bob, 7, 3, '#3f9d4b');
        px(w, x - 2, y - 2 - bob, 5, 1, '#9be29b');
        px(w, x, y - 3 - bob, 1, 3, '#1f5f2a');
        if (Math.floor(t * 4 + tip.id) % 4 === 0) px(w, x + 4, y - 7, 1, 1, '#fff4bd');
      }
      for (const gift of s.reindeerGifts) {
        const x = Math.round(gift.x);
        const y = feetY(gift.floor);
        px(w, x - 3, y - 5, 7, 5, '#357aaf');
        px(w, x - 1, y - 6, 2, 6, '#ffe086');
        px(w, x - 3, y - 3, 7, 1, '#ffe086');
        px(w, x + 5, y - 9 - Math.floor(t * 3) % 2, 1, 3, '#fff4bd');
      }
      for (const children of s.cryingChildren) {
        for (let i = 0; i < 2; i++) {
          const fighting = children.state === 'scuffling';
          const grinch = fighting && s.incidents.find((inc) => inc.id === children.scuffleGrinch);
          const side = i ? -1 : 1;
          const lunge = Math.floor(t * 10 + i) % 2;
          const x = fighting && grinch ? grinch.x + side * (11 - lunge * 3) : children.x - i * 12;
          const y = feetY(children.floor + (children.stairsDir || 0) * (children.stairsT || 0) / T.stairsSecondsPerFloor);
          const sob = Math.floor(t * 5 + i) % 2;
          if (children.state === 'knockedOut') {
            const age = T.danielKnockoutSeconds - children.knockoutT;
            drawHitActor(w, children, () => drawFalling(w, x, y, age, () => {
              drawChild(w, 0, 0, i, { stains: children.childStains?.[i] });
            }, () => {
              drawChild(w, x, y, i, { lying: true, stains: children.childStains?.[i] });
            }));
            drawKnockoutImpact(w, x, y, age);
            drawKnockoutStars(w, x, y, t);
            continue;
          }
          const run = children.state === 'chasing' ? Math.floor(t * 10 + i) % 2 : 0;
          drawSlip(w, x, y, children.slipAnim, () => drawHitActor(w, children, () => {
            drawChild(w, x, y, i, { run, stairs: !!children.stairsDir, profile: children.state === 'chasing',
              face: children.face || 1, stains: children.childStains?.[i] });
            if (fighting) {
              const swing = Math.floor(t * 10 + i) % 2;
              const direction = grinch ? Math.sign(grinch.x - x) || 1 : 1;
              const reach = 4 + swing * 3;
              const armX = x + direction * 3 - (direction < 0 ? reach : 0);
              px(w, armX, y - 7 - swing, reach, 3, '#171c28');
              px(w, armX, y - 6 - swing, reach, 1, '#efc39a');
              px(w, x + direction * (3 + reach) - (direction < 0 ? 2 : 0), y - 7 - swing, 2, 2, '#ffe0af');
              px(w, x - direction * 5, y - 3 - (1 - swing), 4, 2, '#171c28');
              return;
            }
            px(w, x - 3, y - 6 + sob, 1, 2, '#79dfff');
            px(w, x + 3, y - 6 + sob, 1, 2, '#79dfff');
            text(w, sob ? 'WAA!' : 'SOB!', x - 7, y - 18, '#8edfff');
          }));
        }
        if (children.state === 'scuffling') drawScuffle(w, children.x, feetY(children.floor), t);
      }

      // people
      const hostageIds = new Set((s.invasion?.aliens || []).flatMap((a) =>
        a.state === 'active' && a.hostage && ['locked', 'negotiating', 'breach'].includes(a.hostage.phase) ?
          a.hostage.hostageIds : []));
      for (const p of s.people) {
        if (celebrationIds.has(p.id)) continue;
        if (hostageIds.has(p.id)) continue;
        if (s.incidents.some((inc) => inc.type === 'imperator' &&
            inc.endlessBoss?.suction?.id === p.id && p.frozenBy === inc.id)) continue;
        if (p.scorecarderCarrier || p.scorecarderShaft) {
          const carrier = s.crew.find((c) => c.id === p.scorecarderCarrier);
          if (p.scorecarderShaft || carrier && !['riding', 'stairs'].includes(carrier.state)) {
            const x = p.scorecarderShaft ? p.x : carrier.x - (carrier.face || 1) * 7;
            const y = p.scorecarderShaft ? feetY(KOE.sim.porkShaftFloor(p.scorecarderShaft.t)) : feetY(carrier.floor);
            w.save();
            w.translate(x, y - 4);
            w.rotate(p.scorecarderShaft ? p.scorecarderShaft.t * 6 : Math.PI / 2);
            if (p.scorecarderShaft) {
              w.scale(0.7, 0.7);
              w.translate(0, 10);
            }
            if (scorecarderImage?.complete && scorecarderImage.naturalWidth) drawScorecarder(w, 0, 0, p.face, 0);
            else drawHuman(w, 0, 0, p.look || [0, 0, 0], p.gender, { lying: true });
            w.restore();
          }
          continue;
        }
        if (p.state === 'riding' || p.state === 'trapped' || p.state === 'injured') continue;
        if (p.state === 'dining' && ['using', 'showering'].includes(p.dining?.phase)) continue;
        const escort = p.escortedBy && s.responders.find((r) => r.id === p.escortedBy);
        const pf = escort && escort.state === 'stairs' ? escort.floor + escort.stairsT / T.stairsSecondsPerFloor * escort.stairsDir :
          p.state === 'stairs' ? p.floor + p.stairsT / T.stairsSecondsPerFloor * p.stairsDir : p.floor;
        const harasser = s.incidents.find((inc) => ['blobfish', 'dick', 'porkhead', 'santa'].includes(inc.type) &&
          inc.mode === 'harassing' && !inc.escortedBy && !(inc.knockoutT > 0) && inc.target === p.id &&
          inc.floor === p.floor && Math.abs(inc.x - p.x) <= 22);
        const vomiting = p.state !== 'knockedOut' && (p.vomitT > 0 ||
          (p.dining?.sick && !p.dining.vomitNext && p.dining.messT > 4.4));
        if (p.scorecarderPotion?.phase === 'fall' && p.dining?.phase === 'potionFall') {
          w.save();
          w.translate(p.x, feetY(pf));
          w.rotate(Math.min(1, (1.2 - p.dining.timer) / 0.6) * Math.PI / 2);
          if (scorecarderImage?.complete && scorecarderImage.naturalWidth) drawScorecarder(w, 0, 0, p.face, 0);
          else drawHuman(w, 0, 0, p.look || [0, 0, 0], p.gender, {});
          w.restore();
          continue;
        }
        drawSlip(w, p.x, feetY(pf), p.slipAnim, () =>
          drawBodilyPose(w, p.x, feetY(pf), (p.bodilyT > 0 || vomiting) && p.state !== 'knockedOut',
            () => {
              const recoil = reactionOffset('person', p.id);
              drawHitActor(w, p, () => drawPerson(w, recoil ? { ...p, x: p.x + recoil } : p, feetY(pf), t, harasser));
              drawStains(w, p.x, feetY(pf), p.stains, !!C.PERSON_KINDS[p.kind]?.animal, p.state === 'knockedOut');
              drawGhostAfflictions(w, p, p.x, feetY(pf), t);
            }));
        const pervTalk = s.invasion?.aliens.find((a) => a.state === 'active' && a.pervConversation?.person === p.id)?.pervConversation;
        if (pervTalk?.stage === 'reply') {
          alienBubble(w, p.x, feetY(pf) - 30, KOE.locale?.t(pervTalk.reply) || pervTalk.reply, '#a32e32');
        } else if (pervTalk?.stage === 'answer' && pervTalk.slap && pervTalk.remaining > 0.9) {
          const face = p.face || 1;
          px(w, p.x + (face > 0 ? 3 : -8), feetY(pf) - 11, 5, 2, '#f0c9a7');
          px(w, p.x + (face > 0 ? 7 : -9), feetY(pf) - 13, 2, 4, '#f0c9a7');
        } else if (p.pervDisgustT > 0) {
          text(w, KOE.locale?.t('Ugh!') || 'Ugh!', p.x - 6, feetY(pf) - 25, '#e89672');
        }
        if (p.bodilyT > 0 && p.state !== 'knockedOut') {
          drawBodilyAction(w, p.x, feetY(pf), p.face || 1, p.bodilyKind, t, !!C.PERSON_KINDS[p.kind]?.animal);
        }
        if (p.pooPotionBurstT > 0 && p.state !== 'knockedOut') {
          drawPooPotionBurst(w, p.x, feetY(pf), p.pooPotionBurstT, t, p.id);
        }
        if (p.stains?.poo) {
          px(w, p.x + 2, feetY(pf) - 5 + Math.floor(t * 5) % 4, 2, 2, '#795239');
        }
        if (p.hitT > 0) {
          px(w, p.x - 4, feetY(pf) - 13, 9, 2, '#fff3a0');
          px(w, p.x - 1, feetY(pf) - 16, 3, 8, '#ff7043');
        }
        const maxHp = p.scorecarder ? 45 : 100;
        if (p.hp < maxHp) bar(w, p.x - 6, feetY(pf) - (p.scorecarder ? 23 : 20), 12, p.hp / maxHp, healthColor(p.hp / maxHp));
        if (p.dining?.phase === 'eating' && canteenSeated(p)) {
          const bite = Math.floor(t * 3) % 2;
          px(w, p.x + 3, feetY(p.floor) - 9 - bite * 2, 4, 1, '#e6d4ac');
          text(w, 'YUM', p.x - 4, feetY(p.floor) - 23, '#e3e7ad');
        }
        if (p.dining?.sick && !vomiting) {
          text(w, 'URK!', p.x - 5, feetY(pf) - 23, '#b9df73');
        }
        if (vomiting) {
          drawVomit(w, p.x, feetY(pf), p.face || 1, t);
        }
        if (s.lovers && s.lovers.ids.includes(p.id)) {
          drawHeart(w, p.x - 2, feetY(p.floor) - 21 - Math.round(Math.sin(t * 3)), '#ff82ae');
        }
        if (p.state === 'chatting' && KOE.sim.hasChatPartner(s, p)) text(w, Math.floor(t * 2) % 2 ? 'HA!' : '...', p.x - 4, feetY(p.floor) - 22, '#d8fff0');
        if (p.frozenBy) text(w, '!!', p.x - 3, feetY(p.floor) - 24, '#80deea');
      }
      // responders
      s.responders.forEach((r) => drawHitActor(w, r, () => drawResponder(w, s, r, t)));
      const construction = s.construction;
      if (construction && construction.phase !== 'done') {
        const e = s.elevators.find((lift) => lift.id === construction.elev);
        if (construction.phase !== 'arriving') {
          const x = construction.type === 'toilet' ? 354 : construction.type === 'shower' ? C.SHOWER.x :
            C.SHAFT_X0 + e.idx * C.SHAFT_W + C.SHAFT_W / 2;
          const y = feetY(construction.floor);
          px(w, x - 5, y - 7, 7, 5, '#e8b933');
          px(w, x - 4, y - 6, 5, 1, '#242424');
          px(w, x + 2, y - 7, 7, 5, '#e8b933');
          px(w, x + 3, y - 6, 5, 1, '#242424');
          if (construction.phase === 'working' && !['toilet', 'shower'].includes(construction.type)) {
            px(w, x + 7, y - 13, Math.round(8 * construction.progress / C.CONSTRUCTION.work), 8, '#090d12');
            px(w, x + 12, y - 14 - Math.floor(t * 5) % 2, 2, 2, '#fff3a0');
          } else if (construction.phase === 'working') {
            const progress = construction.progress / C.CONSTRUCTION.work;
            px(w, x - 8, y - 19, 16, 18, '#202a30');
            px(w, x - 7, y - 18, 14, 17, '#6d7476');
            px(w, x - 6, y - 17, Math.max(1, Math.round(12 * progress)), 15, '#59422d');
            px(w, x + 3, y - 10, 1, 1, '#e8c66a');
            px(w, x + 11, y - 14 - Math.floor(t * 5) % 2, 2, 2, '#fff3a0');
          }
        }
        construction.builders.forEach((builder, i) => {
          const y = feetY(builder.floor);
          drawHitActor(w, builder, () => drawHuman(w, builder.x, y, [i, 1, 3], 'm', { time: t, seed: builder.id,
            shirt: '#e47e24', pants: '#475564', cap: '#f3cf42',
            walk: construction.phase === 'arriving' ? t * 10 : 0,
            working: construction.phase === 'working' && builder.hp > 0, lying: builder.hp <= 0 }));
          if (builder.hp < 100) bar(w, builder.x - 6, y - 20, 12, builder.hp / 100, healthColor(builder.hp / 100));
        });
      }
      // crew
      for (const c of s.crew) {
        if (celebrationIds.has(c.id)) continue;
        if (c.state === 'dead' || c.state === 'hidden' || c.state === 'hospital' || c.state === 'riding' ||
            c.state === 'sleeping' || c.state === 'toilet' ||
            c.showerVisit?.phase === 'washing' && c.state === 'idle' && !c.terror) continue;
        let y = feetY(c.floor);
        if (c.state === 'stairs') y -= Math.round((c.stairsT / T.stairsSecondsPerFloor) * FH * (c.stairsDir || 0));
        const injury = c.state === 'down' && s.incidents.find((inc) => inc.type === 'injury' && inc.crewVictim === c.id &&
          !inc.hidden && inc.floor === c.floor && inc.x === c.x);
        const recoil = reactionOffset('crew', c.id);
        const operatingWaste = s.waste.phase === 'disembarking' && !s.waste.operatorMissing && c.id === s.waste.exitCrew;
        const drawing = operatingWaste ? { ...c, state: s.waste.progress > 0 ? 'idle' : 'walk' } : c;
        drawHitActor(w, c, () => drawCrew(w, recoil ? { ...drawing, x: c.x + recoil } : drawing, y, t, injury ? injury.age : undefined));
        if (c.fireRefusalT > 0) alienBubble(w, c.x, y - 28, KOE.locale?.t(c.fireRefusal) || c.fireRefusal, '#a32e32');
        if (operatingWaste && s.waste.progress > 0) {
          px(w, c.x + 3, y - 10, 4, 2, '#d6aa83');
        }
        if (c.role === 'janitor' && c.litterLoad > 0 && c.state !== 'down') {
          drawLitterCarrier(w, c, y, t, !!s.upgrades.litterCarrier);
        }
        if (c.strikeT > 0) {
          const face = c.strikeFace || c.face || 1;
          const reach = 4 + Math.round(Math.sin(c.strikeT / 0.8 * Math.PI) * 5);
          px(w, c.x + face * 4 - (face < 0 ? reach : 0), y - 12, reach, 2, '#efc39a');
          px(w, c.x + face * (5 + reach), y - 14, 2, 5, '#fff3a0');
        }
        if (c.state === 'down' && !injury) drawKnockoutStars(w, c.x, y, t);
        if (c.state === 'meal' && canteenSeated(c)) {
          px(w, c.x + 3, y - 9 - Math.floor(t * 3) % 2 * 2, 4, 1, '#e6d4ac');
          text(w, 'YUM', c.x - 4, y - 23, '#e3e7ad');
        }
        if (c.state === 'chatting' && KOE.sim.hasChatPartner(s, c)) text(w, Math.floor(t * 2) % 2 ? 'HA!' : '...', c.x - 4, y - 22, '#d8fff0');
      }
      for (const inc of s.incidents) {
        const workers = KOE.sim.battleWorkers(s, inc);
        if (!workers.length) continue;
        const y = feetY(inc.floor);
        for (const worker of workers) {
          const face = Math.sign(inc.x - worker.x) || worker.face || 1;
          const swing = Math.floor(t * 9 + worker.id) % 2;
          px(w, worker.x + face * 4 - (face < 0 ? 5 + swing * 2 : 0), y - 12 - swing, 5 + swing * 2, 2, '#efc39a');
        }
        drawScuffle(w, inc.x, y, t);
      }
      drawAnimalCatches(w, dt);
      drawCrossovers(w, dt);
      drawScuffles(w, dt);
      drawSlaps(w, dt);
      drawGore(w, dt);
      drawInvasion(w, s, t);
      drawSlimeyEncounter(w, s, t);
      drawSpaceAmbulance(w, s, t);
      // incident icons + bars (top layer)
      s.incidents.forEach((inc) => drawIncidentTop(w, s, inc, t));
      s.incidents.filter((inc) => inc.type === 'burning' && inc.burnVictim?.kind === 'incident')
        .forEach((inc) => {
          drawBurningPerson(w, inc.x, feetY(inc.floor), t);
          const victim = s.incidents.find((a) => a.id === inc.burnVictim.id);
          if (victim?.hp > 0 && !victim.burnInjury) drawPanicArms(w, inc.x, feetY(inc.floor), t, victim.id);
        });
      // thought clouds
      for (const p of s.people) if (p.state === 'waiting' || p.staffId && p.state === 'visitorSpot') drawThought(w, s, p, t);
      // crew overlays (hotkeys, hp, items, selection)
      s.crew.forEach((c, i) => drawCrewOverlay(w, s, c, i, t));
      drawRoofStrike(w, s);

      // darkness: night / blackout / nightmare
      const fireDark = KOE.sim.fireDark(s);
      const blackout = KOE.sim.powerOut(s) || KOE.sim.lightsOut(s) || fireDark;
      if (blackout || dk > 0.05 || nightmare) {
        dctx.globalCompositeOperation = 'source-over';
        dctx.clearRect(0, 0, C.WORLD_W, C.WORLD_H);
        dctx.fillStyle = blackout ? 'rgba(0,0,0,0.86)' : nightmare ? 'rgba(40,0,0,' + (0.25 + dk * 0.2).toFixed(2) + ')' : 'rgba(8,12,40,' + (dk * 0.32).toFixed(2) + ')';
        dctx.fillRect(0, C.ROOF_H - 6, C.WORLD_W, C.WORLD_H);
        dctx.globalCompositeOperation = 'destination-out';
        const lights = [];
        if (blackout) {
          s.crew.forEach((c) => c.torch && !['dead', 'hidden', 'hospital'].includes(c.state) &&
            lights.push([c.x, feetY(c.floor) - 8, 25]));
          s.responders.forEach((r) => r.phase !== 'arriving' && r.kind === 'firebrigade' &&
            lights.push([r.x, feetY(r.floor) - 8, 34]));
        } else {
          s.crew.forEach((c) => c.state !== 'dead' && c.state !== 'hidden' && c.state !== 'hospital' && lights.push([c.x, feetY(c.floor) - 8, blackout ? 22 : 16]));
          if (!blackout) s.elevators.forEach((e) => lights.push([C.SHAFT_X0 + e.idx * C.SHAFT_W + 12, cabTop(e.pos) + 10, 12]));
          s.responders.forEach((r) => r.phase !== 'arriving' && lights.push([r.x, feetY(r.floor) - 8, 20]));
        }
        s.incidents.filter((inc) => inc.type === 'fire').forEach((inc) => lights.push([inc.x, feetY(inc.floor) - 8, 38]));
        if (s.towerEncounter) s.incidents.filter((inc) => inc.id === s.towerEncounter.engineer || inc.id === s.towerEncounter.saboteur)
          .forEach((inc) => lights.push([inc.x, feetY(inc.floor) - 8, 27]));
        if (blackout && s.upgrades.emergencyLighting) {
          dctx.fillStyle = 'rgba(0,0,0,0.82)';
          for (let floor = C.MIN_FLOOR; floor < C.FLOORS; floor++) {
            const y = floorTop(floor);
            dctx.fillRect(16, y + 7, C.SHAFT_X0 - 16, C.FLOOR_H - 7);
            const right = C.SHAFT_X0 + C.SHAFT_W * C.ELEVATORS.length;
            dctx.fillRect(right, y + 7, C.WORLD_W - right, C.FLOOR_H - 7);
          }
        }
        lights.forEach((l) => {
          if (quality === 2) {
            const g = dctx.createRadialGradient(l[0], l[1], 2, l[0], l[1], l[2]);
            g.addColorStop(0, 'rgba(0,0,0,1)');
            g.addColorStop(1, 'rgba(0,0,0,0)');
            dctx.fillStyle = g;
          } else dctx.fillStyle = 'rgba(0,0,0,0.65)';
          dctx.fillRect(l[0] - l[2], l[1] - l[2], l[2] * 2, l[2] * 2);
        });
        dctx.globalCompositeOperation = 'source-over';
        w.drawImage(dark, 0, 0);
      }
      if (nightmare) {
        // blood drips from the ceilings
        for (let i = 0; i < 24; i++) {
          const x = (i * 149) % C.WORLD_W;
          const f = (i * 7) % C.FLOORS;
          const len = 2 + ((Math.floor(t * 2) + i) % 6);
          px(w, x, floorTop(f) + 1, 1, len, '#8b0000');
        }
      }
      if ((s.superT > 0 || s.superBoostT > 0) && Math.floor(t * 4) % 2) {
        // golden hour sparkle
        for (let i = 0; i < 30; i++) px(w, (i * 131 + Math.floor(t * 60)) % C.WORLD_W, C.ROOF_H + ((i * 389 + Math.floor(t * 40)) % (C.FLOORS * FH)), 1, 1, '#ffd700');
      }
      if (s.superBoostT > 0) {
        s.crew.filter((c) => !['dead', 'hidden', 'hospital', 'riding'].includes(c.state)).forEach((c) => {
          const y = feetY(c.floor);
          const offset = Math.floor(t * 5 + c.id) % 3;
          px(w, c.x - 7 + offset * 2, y - 22 - offset, 2, 2, '#fff0a0');
          px(w, c.x + 5, y - 15 - offset, 2, 2, '#ffe04a');
        });
      }

      if (s.over && s.over.location) {
        const x = s.over.location.x;
        const y = feetY(s.over.location.floor) - 8;
        const color = '#ffdb70';
        px(w, x - 12, y - 14, 6, 1, color);
        px(w, x - 12, y - 14, 1, 6, color);
        px(w, x + 7, y - 14, 6, 1, color);
        px(w, x + 12, y - 14, 1, 6, color);
        px(w, x - 12, y + 10, 6, 1, color);
        px(w, x - 12, y + 5, 1, 6, color);
        px(w, x + 7, y + 10, 6, 1, color);
        px(w, x + 12, y + 5, 1, 6, color);
      }

      // composite to screen
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = nightmare ? '#1a0000' : '#0b0b12';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const shake = view.shake > 0 ? (Math.random() - 0.5) * view.shake * 6 : 0;
      if (view.shake > 0) view.shake = Math.max(0, view.shake - dt);
      const sw = canvas.width / view.zoom;
      const sh = canvas.height / view.zoom;
      const sx = view.cx - sw / 2 + shake;
      const sy = view.cy - sh / 2;
      ctx.drawImage(world, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

      // crisp overlay text: floats + selected crew name
      const d = view.dpr || 1;
      ctx.textAlign = 'center';
      ctx.font = 'bold ' + Math.round(13 * d) + 'px monospace';
      for (let i = view.floats.length - 1; i >= 0; i--) {
        const fl = view.floats[i];
        fl.age += dt;
        if (fl.age > 1.8) {
          view.floats.splice(i, 1);
          continue;
        }
        const p = worldToScreen(fl.x, fl.y - fl.age * 10);
        ctx.globalAlpha = Math.max(0, 1 - fl.age / 1.8);
        ctx.font = 'bold ' + Math.round((fl.big ? 20 + 6 * Math.max(0, 0.3 - fl.age) * 10 : 13) * d) + 'px monospace';
        ctx.fillStyle = '#000';
        ctx.fillText(fl.text, p.x * d + d, p.y * d + d);
        ctx.fillStyle = fl.color;
        ctx.fillText(fl.text, p.x * d, p.y * d);
        ctx.globalAlpha = 1;
      }
      const sel = s.crew.find((c) => c.id === view.selected);
      if (sel && sel.state !== 'hospital' && sel.state !== 'hidden') {
        const p = worldToScreen(sel.x, feetY(sel.floor) - 26);
        ctx.font = 'bold ' + Math.round(11 * d) + 'px monospace';
        ctx.fillStyle = '#000';
        ctx.fillText(sel.name, p.x * d + d, p.y * d + d);
        ctx.fillStyle = '#ffeb3b';
        ctx.fillText(sel.name, p.x * d, p.y * d);
      }
    }

    function alienBubble(g, x, y, str, color) {
      const w = str.length * 4 + 3;
      const bx = Math.round(x - w / 2);
      px(g, bx, y, w, 9, '#171717');
      px(g, bx + 1, y + 1, w - 2, 7, '#fff8dc');
      px(g, Math.round(x) - 1, y + 9, 3, 2, '#171717');
      text(g, str, bx + 2, y + 2, color || '#7a2fa8');
    }

    function drawAlienCraft(g, x, lift, t) {
      const y = C.ROOF_H - 7 - Math.round(lift);
      px(g, x - 19, y - 5, 38, 4, '#2c1d3d');
      px(g, x - 18, y - 6, 36, 3, '#7a4aa8');
      px(g, x - 13, y - 9, 26, 4, '#5b3a7c');
      px(g, x - 9, y - 16, 18, 8, '#1f4a47');
      px(g, x - 8, y - 15, 16, 7, '#9fe6e0');
      px(g, x - 5, y - 18, 10, 2, '#9fe6e0');
      px(g, x - 5, y - 13, 3, 3, '#111');
      px(g, x + 2, y - 13, 3, 3, '#111');
      px(g, x - 4, y - 12, 1, 1, '#fff');
      px(g, x + 3, y - 12, 1, 1, '#fff');
      px(g, x - 2, y - 9, 4, 1, '#c24a7a');
      px(g, x, y - 22, 1, 4, '#9fe6e0');
      px(g, x - 1, y - 24, 3, 2, Math.floor(t * 4) % 2 ? '#ff4081' : '#76ff03');
      for (let i = 0; i < 6; i++) px(g, x - 15 + i * 6, y - 5, 2, 1, (Math.floor(t * 5) + i) % 2 ? '#ffeb3b' : '#ff4081');
      px(g, x - 13, y - 1, 2, 2, '#444');
      px(g, x + 11, y - 1, 2, 2, '#444');
      if (lift > 0) px(g, x - 4, y - 1, 8, 5, Math.floor(t * 12) % 2 ? '#ffb040' : '#ff7040');
    }

    function drawAlienBus(g, x, lift, t) {
      const y = C.ROOF_H - 7 - Math.round(lift);
      px(g, x - 36, y - 18, 72, 17, '#49385e');
      px(g, x - 34, y - 20, 66, 19, '#dfc6a0');
      px(g, x - 32, y - 19, 62, 2, '#f5e1b5');
      px(g, x - 34, y - 6, 68, 3, '#a35f9b');
      for (let i = 0; i < 6; i++) {
        const wx = x - 31 + i * 10;
        px(g, wx, y - 16, 8, 7, '#32495b');
        px(g, wx + 1, y - 15, 6, 5, '#8ad5d4');
        px(g, wx + 1, y - 15, 2, 1, '#e0ffff');
      }
      px(g, x + 24, y - 16, 1, 14, '#49385e');
      px(g, x + 29, y - 10, 1, 2, '#fff1aa');
      // Five-point pixel star on the tour bus flank.
      px(g, x - 4, y - 8, 8, 2, '#ffe260');
      px(g, x - 2, y - 10, 4, 6, '#ffe260');
      px(g, x - 3, y - 4, 2, 1, '#ffe260');
      px(g, x + 1, y - 4, 2, 1, '#ffe260');
      px(g, x - 27, y - 2, 7, 3, '#292938');
      px(g, x + 20, y - 2, 7, 3, '#292938');
      if (lift > 0) {
        const flame = Math.floor(t * 12) % 2 ? '#ffb040' : '#ff7040';
        px(g, x - 26, y + 1, 5, 5, flame);
        px(g, x + 21, y + 1, 5, 5, flame);
      }
    }

    function drawEagle5(g, x, lift, t) {
      const y = C.ROOF_H - 7 - Math.round(lift);
      px(g, x - 21, y - 10, 42, 8, '#4b5563');
      px(g, x - 20, y - 9, 40, 6, '#e7ebf2');
      px(g, x + 20, y - 8, 6, 5, '#e7ebf2');
      px(g, x + 26, y - 7, 2, 3, '#4b5563');
      px(g, x - 21, y - 16, 6, 7, '#4caf50');
      px(g, x - 16, y - 14, 12, 4, '#9aa6b8');
      px(g, x + 6, y - 14, 12, 4, '#1b2a3a');
      px(g, x + 8, y - 13, 8, 1, '#7fd3ff');
      px(g, x - 20, y - 5, 40, 1, '#4caf50');
      text(g, 'EAGLE 5', x - 13, y - 8, '#1b2a3a');
      px(g, x - 14, y - 2, 2, 2, '#444');
      px(g, x + 12, y - 2, 2, 2, '#444');
      if (lift > 0) {
        px(g, x - 18, y - 1, 6, 6, Math.floor(t * 12) % 2 ? '#ffb040' : '#ff7040');
        px(g, x + 8, y - 1, 6, 6, Math.floor(t * 12) % 2 ? '#ff7040' : '#ffb040');
      }
    }

    function drawMacaoRocket(g, x, lift, t) {
      const y = C.ROOF_H - 25 - lift;
      px(g, x - 9, y - 25, 18, 26, '#ad7fbe');
      px(g, x - 5, y - 34, 10, 9, '#e6b9d8');
      px(g, x - 14, y - 7, 5, 11, '#70537c');
      px(g, x + 9, y - 7, 5, 11, '#70537c');
      px(g, x - 4, y - 18, 8, 7, '#6ae1d7');
      px(g, x - 5, y + 2, 10, 6 + Math.floor(t * 9) % 5, '#f4c553');
      text(g, '7777', x - 8, y - 4, '#fff4dc');
    }

    function drawBattleRocket(g, x, lift, t) {
      const y = C.ROOF_H - 8 - Math.round(lift);
      px(g, x - 11, y - 28, 22, 27, '#52643c');
      px(g, x - 7, y - 34, 14, 6, '#81965b');
      px(g, x - 4, y - 38, 8, 4, '#afbd71');
      px(g, x - 15, y - 10, 5, 11, '#984542');
      px(g, x + 10, y - 10, 5, 11, '#984542');
      px(g, x - 5, y - 23, 10, 7, '#63bbbc');
      px(g, x - 4, y - 21, 3, 2, '#c7ffff');
      px(g, x - 7, y - 9, 14, 3, '#d7bd57');
      if (lift > 0) px(g, x - 5, y, 10, 5 + Math.floor(t * 9) % 4, '#ffb040');
    }

    function drawRapRocket(g, x, lift, t) {
      const y = C.ROOF_H - 25 - lift;
      px(g, x - 13, y - 29, 26, 30, '#e44ba9');
      px(g, x - 9, y - 36, 18, 7, '#ffdc39');
      px(g, x - 17, y - 8, 6, 10, '#4ddde1');
      px(g, x + 11, y - 8, 6, 10, '#4ddde1');
      px(g, x - 6, y - 22, 12, 8, '#312a64');
      px(g, x - 11, y - 9, 22, 4, '#67ee87');
      px(g, x - 5, y + 2, 10, 5 + Math.floor(t * 9) % 6, '#ff9d38');
      text(g, 'YO!', x - 8, y - 8, '#17142b');
    }

    function drawPeselRocket(g, x, lift, t, dirty) {
      const y = C.ROOF_H - 20 - lift;
      px(g, x - 22, y - 13, 44, 13, '#d75d44');
      px(g, x - 15, y - 23, 28, 11, '#e47b5b');
      px(g, x - 12, y - 21, 10, 7, '#9ed3d3');
      px(g, x + 1, y - 21, 9, 7, '#9ed3d3');
      px(g, x - 1, y - 21, 2, 8, '#6d403c');
      px(g, x - 20, y - 5, 40, 2, '#f4d0a6');
      px(g, x - 18, y - 1, 8, 5, '#282731');
      px(g, x + 10, y - 1, 8, 5, '#282731');
      px(g, x - 16, y, 4, 2, '#b9b6b0');
      px(g, x + 12, y, 4, 2, '#b9b6b0');
      px(g, x - 25, y - 11, 3, 5, '#f9d782');
      px(g, x + 22, y - 10, 3, 5, '#ef9d59');
      px(g, x - 5, y + 4, 10, 5 + Math.floor(t * 9) % 4, '#f5a13c');
      if (dirty) {
        px(g, x - 16, y - 12, 6, 4, '#70442a');
        px(g, x - 13, y - 15, 3, 8, '#70442a');
        px(g, x + 4, y - 8, 8, 5, '#70442a');
        px(g, x + 10, y - 11, 3, 7, '#70442a');
      }
    }

    function drawGrumpolRocket(g, x, lift, t) {
      const y = C.ROOF_H - 25 - lift;
      px(g, x - 11, y - 25, 22, 26, '#353d64');
      px(g, x - 7, y - 34, 14, 9, '#b94f4a');
      px(g, x - 15, y - 8, 5, 10, '#b94f4a');
      px(g, x + 10, y - 8, 5, 10, '#b94f4a');
      px(g, x - 7, y - 20, 5, 2, '#fff0cc');
      px(g, x + 2, y - 20, 5, 2, '#fff0cc');
      px(g, x - 7, y - 23, 6, 2, '#1b1b2b');
      px(g, x + 1, y - 23, 6, 2, '#1b1b2b');
      px(g, x - 6, y - 10, 12, 4, '#a3a2aa');
      px(g, x - 5, y + 2, 10, 5 + Math.floor(t * 9) % 5, '#ffb440');
    }

    function drawGrumpol(g, a, t) {
      const x = Math.round(a.x), y = feetY(a.floor);
      const moving = !['eating', 'using', 'pickup'].includes(a.grumpol.phase);
      const stride = moving ? Math.round(Math.sin(t * 8 + a.id) * 2) : 0;
      const angry = a.grumpol.angry;
      g.save();
      g.translate(x, y);
      g.scale(a.face || 1, 1);
      px(g, -8 + stride, -4, 6, 4, '#222129');
      px(g, 2 - stride, -4, 6, 4, '#222129');
      px(g, -9, -18, 18, 15, '#292831');
      px(g, -11, -16 + stride, 4, 11, '#35343e');
      px(g, 7, -16 - stride, 4, 11, '#35343e');
      px(g, -8, -27, 16, 12, '#28272f');
      px(g, -9, -25, 18, 5, '#393842');
      if (!moving) px(g, -6, -23, 3, 2, angry ? '#ff8b67' : '#f1ead6');
      px(g, 3, -23, 3, 2, angry ? '#ff8b67' : '#f1ead6');
      if (angry) {
        if (!moving) px(g, -7, -25, 5, 2, '#111118');
        px(g, 2, -25, 5, 2, '#111118');
      }
      px(g, -8, -18, 19, 7, '#64616a');
      if (moving) px(g, 8, -17, 5, 5, '#64616a');
      px(g, -6, -19, 3, 2, '#e9dfc9');
      px(g, -1, -19, 3, 2, '#e9dfc9');
      px(g, 4, -19, 3, 2, '#e9dfc9');
      px(g, -6, -28, 2, 3, '#4b4a55');
      px(g, -1, -29, 2, 4, '#4b4a55');
      px(g, 4, -28, 2, 3, '#4b4a55');
      if (angry) px(g, 8, -13, 6, 3, '#516997');
      g.restore();
    }

    function drawPeselosaurus(g, a, t) {
      const x = Math.round(a.x), y = feetY(a.floor);
      const moving = !['eating', 'using', 'pickup'].includes(a.pesel.phase) && !a.heldBy && !a.fallen;
      const stride = moving ? Math.round(Math.sin(t * 8 + a.id) * 2) : 0;
      const bob = moving ? Math.abs(stride) : Math.round(Math.sin(t * 2 + a.id) * 0.5);
      const suit = ['#d94952', '#36a4a2', '#e3a334', '#6682d0'][a.id % 4];
      g.save();
      g.translate(x, y);
      g.scale((a.face || 1) * 0.68, 0.68);
      if (moving) g.rotate(Math.sin(t * 3 + a.id) * 0.11);
      px(g, -5 + stride, -4, 4, 4, '#292b36');
      px(g, 1 - stride, -4, 4, 4, '#292b36');
      px(g, -5, -12 - bob, 10, 9, suit);
      px(g, -4, -11 - bob, 1, 7, '#f3e7d2');
      px(g, 3, -11 - bob, 1, 7, '#f3e7d2');
      px(g, -7, -11 - bob + stride, 2, 6, suit);
      px(g, 5, -11 - bob - stride, 2, 6, suit);
      if (a.pesel.female) {
        px(g, -9, -32 - bob, 16, 5, '#493024');
        px(g, -9, -28 - bob, 15, 17, '#493024');
        px(g, -10, -23 - bob, 4, 13, '#6b432a');
        px(g, -8, -20 - bob, 3, 11, '#9a6840');
        px(g, 5, -23 - bob, 4, 12, '#493024');
      }
      px(g, -6, -29 - bob, 10, 4, '#624378');
      px(g, -8, -26 - bob, 14, 11, '#76528a');
      px(g, -9, -18 - bob, 18, 7, '#61406f');
      px(g, -8, -17 - bob, 16, 5, '#9870a1');
      if (a.pesel.female) {
        px(g, -6, -12 - bob, 3, 2, suit);
        px(g, 3, -12 - bob, 3, 2, suit);
        px(g, -1, -11 - bob, 2, 1, '#f3e7d2');
      }
      px(g, 4, -23 - bob, 2, 2, '#f2e5d7');
      px(g, 5, -23 - bob, 1, 2, '#25212a');
      if (!moving) {
        px(g, -5, -23 - bob, 2, 2, '#f2e5d7');
        px(g, -4, -23 - bob, 1, 2, '#25212a');
      }
      px(g, 1, -14 - bob, 6, 1, '#4b304d');
      if (a.cap) {
        px(g, -7, -31 - bob, 13, 4, '#354b8d');
        px(g, 4, -29 - bob, 5, 2, '#354b8d');
      }
      g.restore();
    }

    function drawSuckodoodler(g, a, t, s) {
      const x = Math.round(a.x);
      const y = feetY(a.floor);
      const f = a.face || 1;
      const palette = [
        ['#9eaccb', '#7584a6', '#d2d8e5', '#6b517b', '#9d7ca6'],
        ['#caa69b', '#9e796f', '#ead1c1', '#446878', '#77a1a1'],
        ['#98bfa8', '#6d977e', '#c9e2c7', '#8a554f', '#c48d6a'],
      ][(a.look || 0) % 3];
      const [skin, shade, light, sweater, trim] = palette;
      const seated = a.cards?.phase === 'cards' && !a.heldBy && canteenSeated(a);
      const destination = a.cards?.phase === 'canteen' ? { floor: C.CANTEEN.floor, x: C.CANTEEN.x + (a.cards.seat ? 14 : -14) } :
        a.cards?.phase === 'roof' ? { floor: C.FLOORS - 1, x: 250 } :
        a.cards?.phase === 'toilet' ? KOE.sim.toiletLocations(s)[a.cards.toilet] : null;
      const moving = !a.heldBy && !seated && ['toilet', 'canteen', 'roof'].includes(a.cards?.phase) &&
        (!a.lift || a.lift.phase === 'walking') && !(a.busyWait > 0) &&
        destination && (a.floor !== destination.floor || Math.abs(a.x - destination.x) > 1);
      const profile = !seated && (moving || !!a.beam || !!a.heldBy);
      const stride = moving ? Math.round(Math.sin(t * 11 + a.id) * 2) : 0;
      const sway = seated ? Math.round(Math.sin(t * 3 + a.id) * 1) : moving ? Math.abs(stride) : Math.round(Math.sin(t * 2 + a.id) * 0.5);
      const headY = y - 27 - sway;
      g.save();
      g.translate(x, y);
      g.scale(0.625, 0.625);
      g.translate(-x, -y);

      px(g, x - 3, y - 9 - sway, 6, 7, sweater);
      px(g, x - 3, y - 4 - sway, 6, 1, trim);
      px(g, x - 2, y - 8 - sway, 1, 4, trim);
      px(g, x + 1, y - 8 - sway, 1, 4, trim);
      if (seated) {
        px(g, x - 5, y - 3, 5, 2, '#30364b');
        px(g, x + 1, y - 3, 5, 2, '#30364b');
      } else {
        px(g, x - 3 + stride, y - 3, 2, 3, '#30364b');
        px(g, x + 1 - stride, y - 3, 2, 3, '#30364b');
        px(g, x - 4 + stride, y - 1 - (a.stairsT > 0 && stride > 0 ? 3 : 0), 3, 1, '#1d2434');
        px(g, x + 1 - stride, y - 1, 3, 1, '#1d2434');
      }
      const arm = seated ? Math.round(Math.sin(t * 4 + a.id) * 2) : stride;
      px(g, x - 5, y - 9 - sway + arm, 2, 5, sweater);
      px(g, x + 3, y - 9 - sway - arm, 2, 5, sweater);
      px(g, x - 5, y - 5 - sway + arm, 2, 2, skin);
      px(g, x + 3, y - 5 - sway - arm, 2, 2, skin);

      if (profile) {
        g.save();
        g.translate(x, 0);
        g.scale(f, 1);
        px(g, -6, headY + 2, 11, 12, shade);
        px(g, -5, headY + 1, 10, 11, skin);
        px(g, -4, headY, 8, 2, light);
        px(g, -7, headY + 5, 3, 4, skin);
        px(g, -6, headY + 6, 1, 2, shade);
        px(g, 1, headY + 4, 4, 1, '#34303b');
        px(g, 2, headY + 5, 3, 1, '#34303b');
        px(g, 2, headY + 6, 2, 1, '#e8d9bc');
        px(g, 3, headY + 6, 1, 1, '#151722');
        const trunkSway = Math.round(Math.sin(t * (moving ? 8 : 3) + a.id));
        px(g, 4, headY + 8, 4, 3, shade);
        px(g, 6, headY + 10, 3, 4, skin);
        px(g, 7 + trunkSway, headY + 13, 3, 2, shade);
        px(g, 4, headY + 10, 2, 2, light);
        g.restore();
      } else {
        px(g, x - 8, headY + 2, 16, 12, shade);
        px(g, x - 7, headY + 1, 14, 11, skin);
        px(g, x - 6, headY, 12, 2, light);
        px(g, x - 10, headY + 5, 3, 4, skin);
        px(g, x + 7, headY + 5, 3, 4, skin);
        px(g, x - 9, headY + 6, 1, 2, shade);
        px(g, x + 8, headY + 6, 1, 2, shade);
        px(g, x - 5, headY + 4, 4, 1, '#34303b');
        px(g, x - 4, headY + 5, 3, 1, '#34303b');
        px(g, x + 1, headY + 4, 4, 1, '#34303b');
        px(g, x + 1, headY + 5, 3, 1, '#34303b');
        px(g, x - 3, headY + 6, 2, 1, '#e8d9bc');
        px(g, x + 2, headY + 6, 2, 1, '#e8d9bc');
        px(g, x - 2 + f, headY + 7, 1, 1, '#151722');
        px(g, x + 2 + f, headY + 7, 1, 1, '#151722');
        const trunkSway = Math.round(Math.sin(t * 3 + a.id));
        px(g, x - 2 + f, headY + 8, 4, 3, shade);
        px(g, x - 1 + f + trunkSway, headY + 10, 3, 4, skin);
        px(g, x + f + trunkSway, headY + 13, 3, 2, shade);
        px(g, x - 4, headY + 10, 2, 2, light);
        px(g, x + 4, headY + 10, 2, 2, light);
      }

      if (seated) {
        const handX = x + (a.cards.seat ? -10 : 5);
        px(g, handX, y - 9 - sway + arm, 5, 4, '#f4ead4');
        px(g, handX + 1, y - 8 - sway + arm, 1, 2, '#b63c51');
      } else if (a.beam) {
        px(g, x + f * 5 - (f < 0 ? 5 : 0), y - 10 - sway, 5, 2, '#384450');
        px(g, x + f * 9 - (f < 0 ? 2 : 0), y - 10 - sway, 2, 1, '#f48a85');
      }
      g.restore();
    }

    function drawCurvidoodler(g, a, t) {
      const x = Math.round(a.x), y = feetY(a.floor), f = a.face || 1;
      const moving = a.state === 'active' && !a.fallen &&
        (a.moving === true || a.mode === 'stairs' || a.mode === 'wander');
      const step = moving ? Math.round(Math.sin(t * 9 + a.id) * 2) : 0;
      if (a.state === 'ko' || a.fallen) {
        px(g, x - 8, y - 4, 15, 4, '#304f3f');
        px(g, x - 6, y - 4, 8, 3, '#4b8c55');
        px(g, x + 3, y - 5, 5, 4, '#a6be96');
        px(g, x + 3, y - 6, 5, 2, '#435842');
        return;
      }
      px(g, x - f * 6 - 1, y - 5, 5, 1, '#254c31');
      px(g, x - 3 + step, y - 6, 2, 6, '#244c31');
      px(g, x + 1 - step, y - 6, 2, 6, '#244c31');
      px(g, x - 4 + step, y - 1, 3, 1, '#182720');
      px(g, x + 1 - step, y - 1, 3, 1, '#182720');
      px(g, x - 3, y - 11, 6, 6, '#2b653e');
      px(g, x - 2, y - 10, 4, 4, '#4b8c55');
      px(g, x - 2, y - 9, 4, 3, '#455643');
      px(g, x - 2, y - 8, 1, 2, '#a9bd74');
      px(g, x + 1, y - 8, 1, 2, '#a9bd74');
      px(g, x - 4, y - 10, 1, 5, '#3f7d4a');
      px(g, x + 3, y - 10, 1, 5, '#3f7d4a');
      px(g, x - 4, y - 17, 8, 6, '#304f3f');
      px(g, x - 3, y - 16, 6, 5, '#a6be96');
      px(g, x - 4, y - 19, 8, 3, '#435842');
      px(g, x - 3, y - 20, 6, 1, '#657859');
      if (moving) {
        px(g, x + f * 2 - (f < 0 ? 1 : 0), y - 15, 1, 1, '#202d25');
        px(g, x + f * 4 - (f < 0 ? 2 : 0), y - 13, 2, 2, '#789b77');
        px(g, x + f * 5 - (f < 0 ? 1 : 0), y - 11, 1, 1, '#789b77');
      } else {
        px(g, x - 2, y - 15, 1, 1, '#202d25');
        px(g, x + 1, y - 15, 1, 1, '#202d25');
        px(g, x, y - 13, 1, 3, '#789b77');
      }
      px(g, x + (f > 0 ? 3 : -8), y - 9, 5, 2, '#252d33');
      px(g, x + (f > 0 ? 7 : -9), y - 9, 2, 1, '#fa6e56');
    }

    function drawScoorvivij(g, a, t) {
      const x = Math.round(a.x), y = feetY(a.floor), f = a.face || 1;
      const moving = a.state === 'active' && !a.fallen &&
        (a.moving === true || a.mode === 'stairs' || a.mode === 'wander');
      const step = moving ? Math.round(Math.sin(t * 8 + a.id) * 2) : 0;
      const wave = Math.round(Math.sin(t * 7 + a.id) * 2);
      if (a.state === 'ko' || a.fallen) {
        px(g, x - 10, y - 4, 20, 3, '#922f37');
        px(g, x - 8, y - 5, 6, 2, '#c14a50');
        px(g, x + 3, y - 5, 7, 3, '#d75356');
        px(g, x - 9, y - 2, 18, 1, '#6d2932');
        return;
      }
      px(g, x - 4 + step, y - 7, 2, 7, '#882b35');
      px(g, x + 2 - step, y - 7, 2, 7, '#882b35');
      px(g, x - 5 + step, y - 1, 4, 1, '#54252e');
      px(g, x + 1 - step, y - 1, 4, 1, '#54252e');
      px(g, x - 4, y - 13, 8, 7, '#a93340');
      px(g, x - 3, y - 12, 6, 5, '#d34b50');
      px(g, x - 5, y - 19, 10, 7, '#a93340');
      px(g, x - 4, y - 18, 8, 5, '#db5a59');
      px(g, x - 4, y - 19, 8, 2, '#7f2b34');
      px(g, x - 2, y - 16, 1, 2, '#261d25');
      px(g, x + 1, y - 16, 1, 2, '#261d25');
      px(g, x - 1, y - 14, 2, 1, '#f2c56d');
      px(g, x - 4, y - 12, 1, 3, '#e07868');
      px(g, x + 3, y - 12, 1, 3, '#e07868');
      for (const side of [-1, 1]) {
        const reach = a.scoorvivij?.attackT > 0 ? 44 : 8;
        const sway = side * wave;
        px(g, x + side * 4 + (side < 0 ? -reach : 0), y - 12 + sway, reach, 2, '#8e2937');
        px(g, x + side * 4 + (side < 0 ? -reach : 0), y - 13 + sway, 2, 4, '#df665b');
        px(g, x + side * 4 + (side < 0 ? -reach : 0) + (side < 0 ? 0 : reach - 2), y - 15 + sway, 2, 3, '#d95051');
      }
      if (f < 0) {
        px(g, x - 4, y - 16, 2, 2, '#261d25');
        px(g, x - 5, y - 14, 2, 1, '#f2c56d');
      }
    }

    function drawAlien(g, a, t, s) {
      if (a.doorCover) { drawDoorCover(g, s, a, t); return; }
      const body = a.type === 'curvidoodler' ? drawCurvidoodler : a.type === 'scoorvivij' ? drawScoorvivij :
        a.type === 'grumpol' ? drawGrumpol : a.type === 'peselosaurus' ? drawPeselosaurus :
        a.type === 'suckodoodler' ? (g, a, t) => drawSuckodoodler(g, a, t, s) : drawAlienBody;
      const f = a.face || 1;
      const fy = feetY(a.floor);
      if (a.blastRagT > 0) {
        g.save();
        const tilt = (a.ragDir || 1) * Math.sin(a.blastRagT / 0.6 * Math.PI) * 1.2;
        if (a.type === 'curvidoodler') corridorSpin(g, Math.round(a.x), fy, tilt, 22, -20, 0);
        else {
          g.translate(Math.round(a.x), fy - 4);
          g.rotate(tilt);
          g.translate(-Math.round(a.x), -(fy - 4));
        }
        body(g, a, t);
        g.restore();
      } else if (a.doorKoT > 0) {
        body(g, { ...a, state: 'ko' }, t);
        drawKnockoutStars(g, a.x, fy - 8, t);
      } else if (a.heldBy) {
        g.save();
        if (a.type === 'curvidoodler') {
          g.translate(Math.round(a.x), fy - 6);
          g.scale(0.65, 0.65);
          g.translate(-Math.round(a.x), -fy);
        } else g.translate(0, -11);
        body(g, a, t);
        g.restore();
      } else if (['suckodoodler', 'peselosaurus', 'grumpol'].includes(a.type) && (a.state === 'ko' || a.fallen)) {
        g.save();
        g.translate(Math.round(a.x), fy - 3);
        g.rotate(f * Math.PI / 2);
        g.translate(-Math.round(a.x), -(fy - 3));
        body(g, a, t);
        g.restore();
        if (a.state === 'ko') drawKnockoutStars(g, a.x, fy - 8, t);
      } else if (a.flip > 0) {
        const prog = 1 - a.flip;
        g.save();
        const large = a.type === 'grumpol' || a.type === 'peselosaurus';
        corridorSpin(g, Math.round(a.x), fy, -f * Math.PI * 2 * prog,
          a.type === 'curvidoodler' ? 22 : large ? 30 : 24,
          a.type === 'curvidoodler' ? -20 : large ? -35 : -24,
          a.type === 'curvidoodler' ? 0 : 1, Math.sin(prog * Math.PI) * 3);
        body(g, a, t);
        g.restore();
      } else if (a.ragT > 0 && a.state === 'active') {
        const prog = 1 - a.ragT / 0.4;
        const tilt = (a.ragDir || 1) * Math.sin(Math.min(1, prog * 1.6) * Math.PI) * (a.fallen ? 0.6 : 0.22);
        g.save();
        if (a.type === 'curvidoodler') corridorSpin(g, Math.round(a.x), fy, tilt, 22, -20, 0);
        else {
          g.translate(Math.round(a.x), fy - 6);
          g.rotate(tilt);
          g.translate(-Math.round(a.x), -(fy - 6) - Math.round(Math.sin(Math.min(1, prog * 1.4) * Math.PI) * 2));
        }
        body(g, a, t);
        g.restore();
      } else if ((a.alienMeal?.phase === 'eating' || a.pesel?.phase === 'eating' || a.grumpol?.phase === 'eating') && a.state === 'active' && canteenSeated(a)) {
        const bx = Math.round(a.x);
        g.save();
        g.translate(bx, fy);
        g.scale(1, 0.72);
        g.translate(-bx, -fy);
        body(g, a, t);
        g.restore();
        px(g, bx + f * 5, fy - 6 - Math.floor(t * 3) % 2, 4, 2, '#d5ba66');
      } else if (a.searching && a.state === 'active') {
        const bx = Math.round(a.x);
        g.save();
        g.translate(bx, fy);
        g.scale(1, 0.72);
        g.rotate(f * (0.2 + Math.sin(t * 9) * 0.07));
        g.translate(-bx, -fy);
        body(g, a, t);
        g.restore();
        if (Math.floor(t * 8) % 2) px(g, bx + f * 9, fy - 3, 2, 1, '#ffe082');
      } else body(g, a, t);
      if (a.rapLeader && a.state === 'active' && !a.heldBy && !a.fallen) {
        const x = Math.round(a.x), y = fy;
        px(g, x - 5, y - 16, 10, 3, '#d62c79');
        px(g, x + f * 4 - (f < 0 ? 5 : 0), y - 14, 5, 1, '#f4c740');
        px(g, x - 4, y - 11, 8, 2, '#0c1022');
        px(g, x - 3, y - 10, 6, 1, '#65d4e5');
        px(g, x - 4, y - 6, 8, 1, '#f6d24a');
        px(g, x - 1, y - 5, 2, 2, '#f6d24a');
        px(g, x - f * 9 - 3, y - 8, 6, 6, '#6d49bd');
        px(g, x - f * 9 - 2, y - 7, 2, 2, '#f3a5d6');
        px(g, x + f * 6, y - 7, 2, 4, '#d0e5e1');
        if (a.type === 'raperozaurus') bar(g, x - 10, y - 22, 20, a.hp / T.raperozaurusHp, '#75e46a');
      }
      if (a.stains?.poo) {
        drawStains(g, a.x, fy, a.stains);
        px(g, a.x + 2, fy + 1 + Math.floor(t * 5) % 4, 1, 2, '#795239');
      }
      if (a.bodilyT > 0) drawBodilyAction(g, a.x, fy, a.face || 1, a.bodilyKind, t, false);
      if (a.pooPotionBurstT > 0) drawPooPotionBurst(g, a.x, fy, a.pooPotionBurstT, t, a.id);
      if (a.dynamite) drawAttachedDynamite(g, a, t);
    }

    function drawAttachedDynamite(g, a, t) {
      const dx = Math.round(a.x) - (a.face || 1) * 7 - 2;
      const y = feetY(a.floor);
      px(g, dx, y - 6, 4, 5, '#9d343d');
      px(g, dx + 1, y - 5, 2, 3, '#ef6760');
      px(g, dx + 1, y - 7, 2, 1, '#35313b');
      const timerColor = a.dynamite.remaining <= 3 && Math.floor(t * 8) % 2 ? '#fff080' : '#b83b51';
      px(g, dx, y - 9, 4, 2, timerColor);
      text(g, String(Math.max(0, Math.ceil(a.dynamite.remaining))), dx - 2, y - 15, timerColor);
    }

    function drawBolt(g, floor, ox, tx, prog, t, colors, len, yOff) {
      const y = feetY(floor) - yOff;
      const dir = Math.sign(tx - ox) || 1;
      const head = ox + (tx - ox) * Math.min(1, prog);
      const tail = Math.abs(head - ox) < len ? ox : head - dir * len;
      const lo = Math.round(Math.min(head, tail));
      const w = Math.max(2, Math.round(Math.abs(head - tail)));
      px(g, lo, y - 1, w, 3, colors[0]);
      px(g, lo, y, w, 1, colors[1]);
      px(g, Math.round(head) - (dir > 0 ? 2 : 0), y - 1, 3, 3, colors[2]);
      if (Math.floor(t * 30) % 2) px(g, Math.round(head) - 1, y - 3, 2, 7, colors[1]);
      if (prog < 0.3) {
        px(g, Math.round(ox) + dir * 2 - 2, y - 2, 4, 5, colors[1]);
        px(g, Math.round(ox) + dir * 2 - 1, y - 1, 2, 3, colors[2]);
      }
    }

    // Alien lasers fly off at a crooked angle to show how badly the aliens aim.
    function drawWildBeam(g, a, prog, t) {
      const b = a.beam;
      const len = 90;
      const ox = b.ox ?? a.x;
      const oy = feetY(a.floor) - 7;
      const head = Math.min(1, prog) * len;
      const tail = Math.max(0, head - 16);
      const cos = Math.cos(b.ang) * b.dir;
      const sin = Math.sin(b.ang);
      for (let d = tail; d <= head; d += 1) {
        const x = Math.round(ox + cos * d);
        const y = Math.round(oy + sin * d);
        px(g, x, y - 1, 1, 3, '#8a1020');
        px(g, x, y, 1, 1, d > head - 3 ? '#ffe0e4' : '#ff3040');
      }
      if (Math.floor(t * 30) % 2) px(g, Math.round(ox + cos * head) - 1, Math.round(oy + sin * head) - 2, 3, 5, '#ff5060');
      if (prog < 0.3) px(g, Math.round(ox) + b.dir * 2 - 2, oy - 2, 4, 5, '#ff5060');
    }

    function drawDoodlosaur(g, a, t, x, y, f) {
      const sit = a.curiosity?.phase === 'sit' && canteenSeated(a);
      const inspecting = a.curiosity?.phase === 'inspect';
      const interacting = inspecting && a.curiosity.t >= 1;
      const singing = (interacting && a.curiosity.kind === 'tree') || a.mode === 'sing' || a.mode === 'singing' || a.singT > 0;
      const peeing = (interacting && (a.curiosity.kind === 'tree' || a.curiosity.kind === 'bin')) || a.mode === 'pee' || a.mode === 'peeing' || a.peeT > 0;
      const ko = a.state === 'ko' || a.fallen;
      const bob = !ko && a.mode === 'party' ? Math.floor(t * 6) % 2 : 0;
      const headY = y - (ko ? 7 : sit ? 12 : 17) - bob;
      const moving = !ko && !sit && !inspecting && !['party', 'drop', 'surrender', 'singing', 'peeing'].includes(a.mode) &&
        a.lift?.phase !== 'waiting' && !(a.busyWait > 0);
      const stride = moving ? Math.round(Math.sin(t * 9 + a.id)) : 0;
      const fur = '#17171d';
      const edge = '#08090d';
      px(g, x - 3 + stride, y - 5, 2, a.stairsT > 0 && stride > 0 ? 3 : 5, edge);
      px(g, x + 1 - stride, y - 5, 2, 5, edge);
      px(g, x - 4, y - (ko ? 5 : 10), 8, ko ? 4 : 8, edge);
      px(g, x - 3, y - (ko ? 5 : 10), 6, ko ? 3 : 7, fur);
      px(g, x - 5, headY, 10, 7, edge);
      px(g, x - 4, headY - 1, 8, 7, fur);
      for (let i = 0; i < 7; i++) {
        px(g, x - 5 + i * 2, headY - 2 + i % 2, 1, 2, '#34343d');
        px(g, x - 4 + i, y - 9 + i % 3, 1, 2, '#34343d');
      }
      if (ko) {
        px(g, x - 2, headY + 2, 4, 1, '#382d49');
        if (a.state === 'ko') drawKnockoutStars(g, x, headY, t);
      } else {
        px(g, x + (moving && f > 0 ? 0 : -4), headY, 4, 4, '#f2f1e8');
        if (!moving) px(g, x + 1, headY, 4, 4, '#f2f1e8');
        px(g, x + (moving ? f > 0 ? 2 : -3 : -2), headY + 1, 1, 2, '#08090d');
        if (!moving) px(g, x + 2, headY + 1, 1, 2, '#08090d');
        px(g, x + (moving ? f * 3 : 0), headY + 5, singing ? 2 : 1, singing ? 2 : 1, '#ba8b92');
        if (singing) {
          px(g, x + f * 8, headY - 5 - Math.floor(t * 4) % 2, 1, 4, '#d38ff2');
          px(g, x + f * 8 - 1, headY - 2 - Math.floor(t * 4) % 2, 2, 1, '#d38ff2');
        }
        if (peeing) {
          px(g, x + f * 6, y - 3, 2, 3, '#e7dc65');
          px(g, x + f * 6 - 2, y - 1, 6, 1, '#e7dc65');
        }
        // Pocket diary opens while inspecting.
        px(g, x + f * 4 - 2, y - 8, 4, 5, '#765297');
        px(g, x + f * 4 - 1, y - 7, inspecting ? 3 : 2, 3, '#eee0bd');
      }
      if (a.accidentT > 0) {
        const color = { shock: '#ffe870', burn: '#ff8050', bump: '#fff3a5', dirty: '#76513a' }[a.accidentKind] || '#ffe870';
        px(g, x - 7, headY - 2, 2, 2, color);
        px(g, x + 6, headY + 1, 2, 2, color);
        px(g, x - 1, headY - 4, 2, 2, color);
        if (a.accidentKind === 'shock') {
          px(g, x - 8, headY + 1, 2, 5, color);
          px(g, x - 9, headY + 5, 3, 1, color);
          px(g, x - 9, headY + 6, 1, 3, color);
        } else if (a.accidentKind === 'dirty') {
          px(g, x - 3, y - 7, 3, 2, color);
          px(g, x + 2, y - 4, 2, 2, color);
        } else if (a.accidentKind === 'burn') {
          px(g, x + 6, headY - 2, 1, 4, color);
          px(g, x + 7, headY - 4, 1, 3, color);
        }
      }
    }

    function drawPerveesaurus(g, a, t, x, y, f) {
      const skin = '#baa0cf';
      const coat = '#593d65';
      g.save();
      g.translate(x, y);
      g.scale(0.6, 0.6);
      g.translate(-x, -y);
      if (a.state === 'ko' || a.fallen) {
        px(g, x - 10, y - 5, 16, 5, coat);
        px(g, x + 5, y - 7, 7, 6, skin);
        px(g, x + 10, y - 5, 2, 1, '#231d2b');
        px(g, x + 8, y - 3, 4, 2, '#321626');
        px(g, x + 8, y - 1, 4, 1, '#8b668f');
        if (a.state === 'ko') drawKnockoutStars(g, x, y - 7, t);
        g.restore();
        return;
      }
      const waiting = a.hostage?.phase === 'wait' && a.floor === C.FLOORS - 1 && Math.abs(a.x - C.WORLD_W / 2) < 1;
      const moving = !waiting && !['drop', 'party', 'surrender'].includes(a.mode) &&
        a.lift?.phase !== 'waiting' && !(a.busyWait > 0);
      const stride = moving ? Math.floor(t * 5 + a.id) % 2 : 0;
      px(g, x - 5 + stride, y - 5, 3, a.stairsT > 0 && stride ? 3 : 5, '#302439');
      px(g, x + 2 - stride, y - 5, 3, 5, '#302439');
      px(g, x - 9, y - 13, 18, 8, coat);
      px(g, x - 7, y - 16, 14, 14, coat);
      px(g, x - 6, y - 14, 5, 10, '#795781');
      px(g, x + f * 6 - 1, y - 13, 3, 7, skin);
      px(g, x - 6, y - 24, 11, 11, skin);
      px(g, x - 4, y - 25, 7, 2, skin);
      px(g, x - 3, y - 24, 5, 1, '#d7c3e3');
      const jawDrop = Math.floor(t * 3 + a.id) % 2;
      if (moving) {
        const side = (dx, dy, width, height, color) =>
          px(g, x + (f > 0 ? dx : -dx - width), y + dy, width, height, color);
        side(3, -21, 4, 5, skin);
        side(2, -22, 3, 2, '#231d2b');
        px(g, x + f * 3, y - 22, 1, 1, '#fff3d4');
        side(0, -17, 8, 5 + jawDrop, '#321626');
        side(2, -17, 4, 1, '#e8ddc8');
        side(3, -14, 4, 2, '#bf7188');
        side(1, -12 + jawDrop, 7, 2, '#8b668f');
        side(2, -11 + jawDrop, 6, 2, skin);
      } else {
        px(g, x - 4, y - 22, 2, 2, '#231d2b');
        px(g, x + 2, y - 22, 2, 2, '#231d2b');
        px(g, x - 5, y - 17, 10, 5 + jawDrop, '#321626');
        px(g, x - 4, y - 17, 8, 1, '#e8ddc8');
        px(g, x - 3, y - 14, 6, 2, '#bf7188');
        px(g, x - 5, y - 12 + jawDrop, 10, 2, '#8b668f');
        px(g, x - 4, y - 11 + jawDrop, 8, 2, skin);
      }
      px(g, x - 2, y - 12, 2, 2, '#c2b35e');
      g.restore();
    }

    function drawAlienBody(g, a, t) {
      const x = Math.round(a.x);
      const f = a.face || 1;
      let y = feetY(a.floor);
      if (a.mode === 'drop') y -= Math.round(Math.min(1, Math.max(0, a.dropT)) * 12);
      if (a.type === 'doodlosaur') {
        drawDoodlosaur(g, a, t, x, y, f);
        return;
      }
      if (a.type === 'perveesaurus') {
        drawPerveesaurus(g, a, t, x, y, f);
        return;
      }
      const hop = Math.floor((t + a.id) * 6) % 2;
      const moving = !['party', 'drop', 'surrender'].includes(a.mode) && a.state === 'active' && !a.fallen &&
        a.lift?.phase !== 'waiting' && !(a.busyWait > 0) && !a.sniffing && !(a.wcT > 0 && !a.wcDone);
      if (a.type === 'curvinox') {
        const col = ['#3a6fd0', '#d8c030', '#2d6a3a'][a.look % 3];
        const shade = lerpColor(col, '#000000', 0.35);
        if (a.state === 'ko' || a.fallen) {
          px(g, x - 9, y - 4, 16, 4, shade);
          px(g, x - 8, y - 4, 14, 3, col);
          px(g, x + 6, y - 5, 4, 4, col);
          px(g, x + 8, y - 4, 1, 1, '#000');
          if (a.state === 'ko') drawKnockoutStars(g, x, y - 4, t);
          return;
        }
        const st = moving ? hop : 0;
        px(g, x - f * 6, y - 4, 4, 1, shade);
        px(g, x - f * 8, y - 3, 3, 1, shade);
        px(g, x - 3 + st, y - 6, 2, 6, shade);
        px(g, x + 1 - st, y - 6, 2, 6, shade);
        px(g, x - 4 + st, y - 1 - (a.stairsT > 0 && st ? 2 : 0), 3, 1, '#111');
        px(g, x + 1 - st, y - 1, 3, 1, '#111');
        px(g, x - 2, y - 12, 4, 7, shade);
        px(g, x - 1, y - 11, 2, 5, col);
        px(g, x - 1, y - 9, 2, 1, lerpColor(col, '#ffffff', 0.3));
        px(g, x - 4, y - 11 + st, 1, 6, shade);
        px(g, x + 3, y - 11 - st, 1, 6, shade);
        px(g, x - 5, y - 17, 10, 6, shade);
        px(g, x - 4, y - 16, 8, 5, col);
        if (moving) {
          px(g, x + f * 2 - (f < 0 ? 2 : 0), y - 15, 3, 3, '#000');
          px(g, x + f * 3, y - 14, 1, 1, '#fff');
          px(g, x + f * 5 - (f < 0 ? 3 : 0), y - 13, 3, 2, col);
        } else {
          px(g, x - 4, y - 15, 3, 3, '#000');
          px(g, x + 1, y - 15, 3, 3, '#000');
          px(g, x - 3, y - 14, 1, 1, '#fff');
          px(g, x + 2, y - 14, 1, 1, '#fff');
        }
        px(g, x - 2, y - 12, 1, 1, '#000');
        px(g, x + 1, y - 12, 1, 1, '#000');
        px(g, x - 4, y - 19, 1, 3, '#e8e0c8');
        px(g, x - 5, y - 21, 1, 3, '#e8e0c8');
        px(g, x - 4, y - 21, 1, 1, '#b8ad8c');
        px(g, x + 3, y - 19, 1, 3, '#e8e0c8');
        px(g, x + 4, y - 21, 1, 3, '#e8e0c8');
        px(g, x + 3, y - 21, 1, 1, '#b8ad8c');
        px(g, x - 4, y - 12, 1, 3, '#e8e0c8');
        px(g, x - 3, y - 10, 1, 1, '#e8e0c8');
        px(g, x + 3, y - 12, 1, 3, '#e8e0c8');
        px(g, x + 2, y - 10, 1, 1, '#e8e0c8');
        if (a.stained) {
          for (const [dx, dy, w, h] of [[-3, -16, 2, 2], [2, -14, 3, 2], [-1, -11, 3, 3], [-4, -8, 2, 2], [1, -7, 3, 2], [-3, -3, 2, 2], [2, -2, 2, 2]]) {
            px(g, x + dx, y + dy, w, h, '#4e342e');
            px(g, x + dx, y + dy, 1, 1, '#6d4c41');
          }
        }
        if (a.sniffing) {
          px(g, x + f * 6, y - 14, 1, 2, '#9ccc65');
          px(g, x + f * 7, y - 16 + Math.floor(t * 4) % 3, 1, 1, '#9ccc65');
        }
      } else {
        const fur = ['#19191d', '#2c2d31', '#414247'][a.look % 3] || '#19191d';
        const dark = '#0c0d0f';
        const light = a.look === 2 ? '#64666b' : '#505156';
        if (a.state === 'ko' || a.fallen) {
          px(g, x - 8, y - 5, 16, 5, dark);
          px(g, x - 7, y - 5, 14, 4, fur);
          px(g, x - 1, y - 2, 1, 1, '#fff');
          px(g, x + 3, y - 2, 1, 1, '#fff');
          if (a.state === 'ko') drawKnockoutStars(g, x, y - 5, t);
          return;
        }
        const st = moving ? hop : 0;
        const bob = a.mode === 'party' ? Math.floor(t * 6 + a.id) % 2 : 0;
        const shoes = a.id % 3 === 0;
        const shoeY = y - 1 - (a.stairsT > 0 && st ? 2 : 0);
        px(g, x - 3 + st, shoeY, shoes ? 3 : 2, shoes ? 2 : 1, shoes ? '#e5e8e9' : '#222');
        px(g, x + 1 - st, y - 1, shoes ? 3 : 2, shoes ? 2 : 1, shoes ? '#e5e8e9' : '#222');
        if (shoes) {
          px(g, x - 3 + st, shoeY, 2, 1, '#476b91');
          px(g, x + 1 - st, y - 1, 2, 1, '#476b91');
        }
        px(g, x - 6, y - 11 - bob, 12, 8, dark);
        px(g, x - 4, y - 13 - bob, 8, 12, dark);
        px(g, x - 5, y - 10 - bob, 10, 7, fur);
        px(g, x - 3, y - 12 - bob, 6, 10, fur);
        px(g, x - 3, y - 11 - bob, 4, 1, light);
        if (moving) {
          px(g, x + f * 2 - (f < 0 ? 2 : 0), y - 8 - bob, 2, 2, '#fff');
          px(g, x + f * 2, y - 7 - bob, 1, 1, '#000');
        } else {
          px(g, x - 3, y - 8 - bob, 2, 2, '#fff');
          px(g, x + 1, y - 8 - bob, 2, 2, '#fff');
          px(g, x - 2, y - 7 - bob, 1, 1, '#000');
          px(g, x + 2, y - 7 - bob, 1, 1, '#000');
        }
        if (a.cap === 1) {
          px(g, x - 4, y - 15 - bob, 8, 3, '#c62828');
          px(g, x - 4, y - 13 - bob, 8, 1, '#eee');
          px(g, x - 1, y - 17 - bob, 3, 2, '#fff');
        } else if (a.cap === 2) {
          px(g, x - 4, y - 15 - bob, 8, 3, '#1565c0');
          px(g, x + (f > 0 ? 3 : -8), y - 13 - bob, 5, 1, '#0d3c78');
        }
      }
    }

    const PATROL_PL = {
      'cleanup time': 'zrobic porzadek',
      'no room dumbasses': 'tepe chuje',
      'stairs dumbasses': 'schodami tepe chuje',
      'do alien trick': 'pokaz sztuczke',
      crappy: 'chujowa',
      'Napier..': 'napierdalac',
      'tepy ch...': 'tepy chuj',
      'tepy chooj': 'tepy chuj',
      'lets go dumbasses': 'lecimy tepe chuje',
      'My sis steals': 'moja siora',
      'alien icecream': 'opierdala kielbachy kosmitom',
    };
    const patrolLine = (line) => {
      if (!KOE.locale || KOE.locale.getLanguage() !== 'pl') return line;
      return PATROL_PL[line] || line;
    };
    const ALIEN_PL = {
      'Hey girl, hop on my chimney': 'mała wskakuj na komin',
      'Yes, do that to me': 'tak mi rób',
      zapp: 'jeb z lasera',
      'ZAP!': 'jeb z lasera',
      'AAAH!': 'o kurwa',
      'where hores at': 'gdzie sa kurwy',
      'I want sniff line of shit': 'syp scieche z gowna',
      'please dont shoot me': 'nie zabijajcie mnie',
      'i am a moron': 'jestem uposledzony',
    };
    const alienLine = (line) => KOE.locale && KOE.locale.getLanguage() === 'pl' ?
      ALIEN_PL[line] || KOE.locale.t(line) : line;

    function drawPatrolCharge(g, ex, t, holder) {
      const progress = ex.motion ? Math.min(1, ex.motion.elapsed / ex.motion.duration) : 1;
      const airborne = progress < 1;
      const landing = ex.motion ? (ex.motion.elapsed - ex.motion.duration) / 0.25 : 1;
      const bounce = landing > 0 && landing < 1 ? Math.sin(landing * Math.PI) * 3 : 0;
      const x = Math.round(holder ? holder.x + (holder.face || 1) * 6 :
        airborne ? ex.motion.fromX + (ex.x - ex.motion.fromX) * progress : ex.x);
      const height = holder ? 10 : airborne ?
        (1 - progress) * 9 + (ex.type === 'grenade' ? Math.sin(progress * Math.PI) * 12 : 0) : bounce;
      const y = feetY(ex.floor) - Math.round(height);
      if (ex.type === 'grenade' && airborne) {
        const dir = Math.sign(ex.x - ex.motion.fromX) || 1;
        px(g, x - dir * 6, y - 3, 2, 1, '#c2cea0');
        px(g, x - dir * 10, y - 2, 1, 1, '#829768');
      }
      const bomb = ex.type === 'bomb';
      px(g, x - (bomb ? 4 : 3), y - (bomb ? 7 : 5), bomb ? 8 : 6, bomb ? 7 : 5, bomb ? '#313440' : '#526b3e');
      px(g, x - 2, y - (bomb ? 6 : 4), 2, 2, bomb ? '#8b94a0' : '#a2b579');
      px(g, x - 1, y - (bomb ? 9 : 7), 2, 2, '#a78c5c');
      if (Math.floor(t * 8) % 2) px(g, x + 3, y - 7, 2, 2, '#fff080');
      if (!holder && landing > 0 && landing < 1) {
        px(g, x - 7, feetY(ex.floor) - 1, 3, 1, '#c1af87');
        px(g, x + 5, feetY(ex.floor) - 1, 3, 1, '#c1af87');
      }
      if (holder) {
        px(g, x - (holder.face < 0 ? 0 : 4), y - 2, 4, 2, '#d5b5e8');
      }
    }

    function drawPatrolMember(g, s, m, t) {
      if (m.doorCover) { drawDoorCover(g, s, m, t); return; }
      const x0 = Math.round(m.x);
      const y = feetY(m.floor);
      if (m.state === 'reviving') return;
      if (m.fireRollT > 0) {
        g.save();
        corridorSpin(g, x0, y, (m.face || 1) * (1 - m.fireRollT / 0.6) * Math.PI * 2, 24, -19, 1);
        drawPatrolMember(g, s, { ...m, fireRollT: 0, rollT: 0, blastRagT: 0 }, t);
        g.restore();
        return;
      }
      if (m.burning) drawBurningPerson(g, x0, y, t);
      if (m.blastRagT > 0) {
        g.save();
        g.translate(x0, y - 4);
        g.rotate((m.face || 1) * Math.sin(m.blastRagT / 0.6 * Math.PI) * 1.2);
        g.translate(-x0, -(y - 4));
        drawPatrolMember(g, s, { ...m, blastRagT: 0 }, t);
        g.restore();
        return;
      }
      if (m.state === 'dead' || m.hp === 0 || m.doorKoT > 0) {
        drawHuman(g, x0, y, [0, 0, 0], 'm', { lying: true, shirt: m.rank === 'captain' ? '#c2c2ce' : '#385f2e',
          pants: '#383e48', skin: '#bd8b81' });
        px(g, x0 - 5, y - 3, 5, 2, '#8e283c');
        px(g, x0 + 5, y - 4, 3, 2, '#e3dfe9');
        if (m.draggedBy) {
          px(g, x0 - 10, y - 2, 6, 1, '#d7c6a1');
          px(g, x0 - 11, y - 2, 2, 3, '#d7c6a1');
        }
        if (m.doorKoT > 0) drawKnockoutStars(g, x0, y - 8, t);
        else text(g, 'SOS', x0 - 5, y - 12, '#ffc477');
        return;
      }
      const f = m.face || 1;
      // each shot kicks the whole body and the gun back, easing out over the shot
      const kick = m.recoil > 0 ? Math.min(1, m.recoil / 0.12) : 0;
      const x = x0 - Math.round(f * kick * 1.5);
      const captain = m.rank === 'captain';
      const wide = m.rank === 'fat' ? 1 : 0;
      const suit = captain ? '#f4f4f8' : '#4f8f3a';
      const dark = captain ? '#9aa0ad' : '#2f5f26';
      const face = captain ? '#e8b894' : wide ? '#c98f6a' : '#d9a07a';
      const walking = !m.firing && !(m.eatT > 0) && m.lift?.phase !== 'waiting' &&
        (!!m.order || !!m.fireJob && !m.fireJob.progress || ['deploy', 'leaving'].includes(s.invasion.patrol.phase));
      const profile = walking || !!m.firing;
      if (m.rollT > 0) {
        g.save();
        corridorSpin(g, x, y, f * (1 - m.rollT / 0.6) * Math.PI * 2, 24, -19, 1);
      }
      const headY = drawHuman(g, x, y, [0, 0, 0], 'm', {
        skin: face, hair: suit, shirt: suit, pants: dark, time: t, seed: m.id,
        face: f, profile, stairs: m.stairsT > 0 && walking,
        walk: walking ? Math.floor(t * 10) + m.id : 0,
      });
      const placing = s.invasion.explosives?.find((ex) => ex.type === 'bomb' && ex.owner === m.id &&
        ex.motion && ex.motion.elapsed < ex.motion.duration && ex.floor === m.floor);
      if (placing) {
        const progress = placing.motion.elapsed / placing.motion.duration;
        const handX = x + (placing.x - x) * progress;
        px(g, Math.min(x, handX), y - 10 + Math.round(progress * 7), Math.abs(handX - x) + 3, 2, face);
      }
      if (wide) {
        px(g, x - 3, y - 7, 7, 4, suit);
        px(g, x - 3, y - 7, 1, 4, lerpColor(suit, '#ffffff', 0.25));
        px(g, x + 3, y - 6, 1, 3, dark);
        px(g, x - 2, y - 4, 5, 1, dark);
      }
      const b = wide;
      // open-faced helmet: dome and visor on top, cheek guards, face visible below
      px(g, x - 3 - b, headY - 2, 7 + b * 2, 4, suit);
      px(g, x - 3 - b, headY - 2, 7 + b * 2, 1, lerpColor(suit, '#ffffff', 0.4));
      px(g, x - 2 - b, headY, 5 + b * 2, 1, '#10131a');
      px(g, x - 2 - b, headY, 5 + b * 2, 1, '#3c6bb5');
      px(g, x - 3 - b, headY + 2, 1, 2, suit);
      px(g, x + 3 + b, headY + 2, 1, 2, suit);
      px(g, x - 2 - b, headY + 2, 5 + b * 2, 2, face);
      px(g, x - 1, headY + 3, 3, 1, '#8a4a3a');
      if (profile) {
        px(g, x + f * (2 + b), headY + 1, 1, 1, '#111');
        px(g, x + f * (3 + b) - (f < 0 ? 1 : 0), headY + 2, 2, 1, face);
      } else {
        px(g, x - 2 - b, headY + 1, 1, 1, '#111');
        px(g, x + 2 + b, headY + 1, 1, 1, '#111');
      }
      const health = m.maxHp ? m.hp / m.maxHp : 1;
      if (health <= 0.5) {
        px(g, x - 3 - b, y - 10, 3, 2, '#8e283c');
        px(g, x + 2 + b, y - 7, 2, 3, '#a5464e');
        px(g, x - 2, headY + 3, 2, 1, '#773145');
        px(g, x + 1, headY - 2, 1, 3, '#49505d');
        px(g, x - 3, y - 3, 2, 1, '#38414d');
      }
      if (health <= 0.2) {
        px(g, x - 4 - b, y - 13, 3, 5, '#713042');
        px(g, x - 2, y - 8, 4, 3, '#9d3547');
        px(g, x + 1, headY + 2, 3, 2, '#b05b66');
        px(g, x - 3, headY + 2, 3, 1, '#ece4cd');
        px(g, x - 3, headY + 3, 1, 2, '#ece4cd');
        px(g, x + 2 + b, headY - 2, 1, 3, '#272e3a');
        px(g, x + 3 + b, headY - 1, 1, 2, '#272e3a');
        px(g, x + 1, y - 3, 3, 2, '#713042');
      }
      const recoil = Math.round(kick * 3);
      const gx = x + f * (3 + b) - f * recoil;
      if (m.coverEarsT > 0) {
        const wobble = Math.floor(t * 10) % 2;
        px(g, x - 5 - b, headY + 1 + wobble, 2, 4, suit);
        px(g, x + 4 + b, headY + 1 + wobble, 2, 4, suit);
        px(g, x - 5 - b, headY + 1 + wobble, 2, 2, face);
        px(g, x + 4 + b, headY + 1 + wobble, 2, 2, face);
      } else if (m.highFiveT > 0 && !m.firing) {
        const side = m.highFiveFace || f;
        px(g, x + (side > 0 ? 2 : -7), y - 12, 5, 2, suit);
        px(g, x + (side > 0 ? 6 : -8), y - 15, 2, 4, face);
      } else if (m.strikeT > 0 && !m.firing) {
        px(g, x + (f > 0 ? 2 : -9), y - 10, 7, 2, suit);
        px(g, x + (f > 0 ? 8 : -10), y - 10, 2, 2, face);
      } else {
        px(g, Math.min(gx, gx + f * 6), y - 6, 6, 2, '#2b2b2b');
        px(g, gx + f * 2 - (f < 0 ? 1 : 0), y - 4, 2, 3, '#4a3b2a');
        px(g, gx + f * 3 - (f < 0 ? 1 : 0), y - 5, 3, 2, '#111');
        if (m.order?.type === 'execution') {
          px(g, gx + f * 2 - (f < 0 ? 4 : 0), y - 4, 4, 3, '#4b4d50');
          px(g, gx + f * 3 - (f < 0 ? 3 : 0), y - 3, 3, 2, '#242529');
        }
        if (m.minigun) {
          for (let i = 0; i < 3; i++) px(g, Math.min(gx + f * 3, gx + f * 10), y - 8 + i * 2, 7, 1, '#666d72');
          px(g, gx + f * 8 - (f < 0 ? 1 : 0), y - 8, 2, 5, '#242930');
        }
        drawWeaponHand(g, x, y - 6, f, Math.max(2, 4 + b - recoil), face, suit);
      }
      if (m.recoil > 0 && !(m.coverEarsT > 0)) {
        // flash and smoke at the barrel tip
        const mx = gx + f * (m.minigun ? 10 : 6) - (f < 0 ? 4 : 0);
        const big = Math.floor(t * 40) % 2;
        px(g, mx, y - 8 - big, 4, 5 + big * 2, '#ff9800');
        px(g, mx - (f > 0 ? 0 : 2), y - 7, 6, 3, '#ffeb3b');
        px(g, mx + 1, y - 6, 2, 1, '#ffffff');
        px(g, mx + f * 5 - (f < 0 ? 1 : 0), y - 8 - Math.round((1 - kick) * 3), 2, 2, '#9aa0a8');
        px(g, gx + f * 5 - (f < 0 ? 1 : 0), y - 9 - big, 1, 2, '#c8a64a');
      }
      if (m.spitT > 0) {
        const p = 1 - m.spitT / 1.3;
        px(g, x + f * (4 + Math.round(p * 12)), headY + 3 + Math.round(p * p * 10), 2, 2, '#d7f2a0');
        px(g, x + f * (3 + Math.round(p * 6)), headY + 3 + Math.round(p * 3), 1, 1, '#d7f2a0');
      }
      if (m.eatT > 0) {
        // hamburger being eaten
        px(g, x - 3, headY - 8, 6, 1, '#c68642');
        px(g, x - 3, headY - 7, 6, 1, '#4caf50');
        px(g, x - 3, headY - 6, 6, 1, '#7b3f1d');
        px(g, x - 3, headY - 5, 6, 1, '#c68642');
      }
      if (m.rollT > 0) g.restore();
      if (m.fireJob?.progress > 0) {
        const target = s.incidents.find((inc) => inc.id === m.fireJob.target);
        if (target) drawFoamSpray(g, m.x, target.x, y, t);
      }
      if (view.selectedPatrol && view.selectedPatrol.includes(m.id)) {
        const bob = Math.floor(t * 4) % 2;
        px(g, x - 1, headY - 12 - bob, 3, 1, '#ffeb3b');
        px(g, x, headY - 11 - bob, 1, 1, '#ffeb3b');
        if (m.order?.type === 'move') {
          const gy = feetY(m.order.floor);
          px(g, Math.round(m.order.x), gy - 8, 1, 8, '#fff');
          px(g, Math.round(m.order.x) + 1, gy - 8, 4, 3, '#ffeb3b');
        }
      }
      if (m.maxHp && ((view.selectedPatrol && view.selectedPatrol.includes(m.id)) || m.hp < m.maxHp || m.stamina < m.maxStamina)) {
        bar(g, x - 6, y - 2 - 20, 12, m.hp / m.maxHp, healthColor(m.hp / m.maxHp));
        bar(g, x - 6, y - 2 - 18, 12, m.stamina / m.maxStamina, '#4fc3f7');
      }
    }

    function drawSpaceAmbulance(g, s, t) {
      const amb = s.spaceAmbulance;
      if (!amb || amb.phase === 'idle') return;
      const arriving = amb.phase === 'arriving';
      const arrival = Math.min(1, amb.timer / C.TUNING.spaceAmbulanceArrival);
      const x = Math.round(C.LITTER_LIFT_X + (arriving ? (1 - arrival) * 90 : 0));
      const y = feetY(-2) - 7;
      const pulse = Math.floor(t * 8) % 2;
      if (!arriving) {
        const top = feetY(-1) - 2;
        px(g, x - 8, top, 16, y - 22 - top, '#164c5b');
        for (let i = 0; i < 3; i++) {
          px(g, x - 9, top + (Math.floor(t * 12) + i * 7) % Math.max(1, y - 22 - top), 18, 1, '#79e9dc');
        }
      }
      for (const side of [-1, 1]) {
        px(g, x + side * 23 - 4, y - 1, 8, 3 + pulse, '#70dfd6');
        px(g, x + side * 25 - 4, y - 7, 8, 6, '#526b85');
      }
      px(g, x - 33, y - 15, 66, 9, '#344c68');
      px(g, x - 27, y - 23, 54, 16, '#d6e5ec');
      px(g, x - 24, y - 25, 48, 3, '#90a9bc');
      px(g, x - 12, y - 28, 24, 4, '#a7f6ed');
      px(g, x - 10, y - 22, 20, 10, '#286475');
      px(g, x - 7, y - 21, 14, 8, '#7bcbbe');
      if (!arriving) {
        px(g, x - 5, y - 17, 10, 3, '#c2c2ce');
        px(g, x - 6, y - 19, 3, 3, '#d8b49d');
        px(g, x - 1, y - 19, 1, 7, '#ecf7f5');
        px(g, x - 4, y - 16, 7, 1, '#ecf7f5');
      }
      px(g, x - 23, y - 20, 9, 7, '#415a79');
      px(g, x - 22, y - 19, 6, 2, '#8ee9e1');
      px(g, x + 17, y - 21, 3, 10, '#d94c68');
      px(g, x + 14, y - 18, 9, 3, '#d94c68');
      px(g, x - 28, y - 26, 6, 3, pulse ? '#6fdcf2' : '#cc3d68');
      px(g, x + 22, y - 26, 6, 3, pulse ? '#cc3d68' : '#6fdcf2');
      px(g, x - 25, y - 7, 50, 2, '#7e92b0');
      if (!arriving) {
        const duration = C.TUNING.spaceAmbulanceTreatment;
        bar(g, x - 19, y - 4, 38, amb.timer / duration, '#79e9dc');
        text(g, Math.ceil(Math.max(0, duration - amb.timer)) + 's', x - 6, y + 6, '#b9fff0');
      }
      if (amb.quote) alienBubble(g, x, y - 43, amb.quote, '#286475');
    }

    function drawValeBullet(g, shot, remaining) {
      const dir = Math.sign(shot.x - shot.ox) || 1;
      const muzzle = shot.ox + dir * Math.min(8, Math.abs(shot.x - shot.ox));
      const progress = Math.max(0, Math.min(1, 1 - remaining / 0.18));
      const bulletX = muzzle + (shot.x - muzzle) * progress;
      px(g, bulletX - (dir < 0 ? 2 : 0), feetY(shot.floor) - (shot.yOff ?? 7), 2, 1, '#ffe27a');
    }

    function drawSlimeyEncounter(g, s, t) {
      for (const shot of s.valeShots || []) drawValeBullet(g, shot, shot.remaining);
      for (const shot of s.bastardShots || []) {
        const progress = 1 - shot.remaining / 0.2;
        const x = shot.ox + (shot.x - shot.ox) * progress;
        const direction = Math.sign(shot.x - shot.ox) || 1;
        px(g, x - direction * 5, feetY(shot.floor) - 9, 5, 2, '#cf9e4c');
        px(g, x, feetY(shot.floor) - 9, 3, 2, '#fff1ac');
      }
      for (const flight of returnedPoo) {
        const progress = flight.age / 0.6;
        const x = flight.fromX + (flight.x - flight.fromX) * progress;
        const y = feetY(flight.fromFloor) + (feetY(flight.floor) - feetY(flight.fromFloor)) * progress -
          10 - Math.sin(progress * Math.PI) * 18;
        px(g, x - 6, y - 3, 12, 6, '#785b35');
        px(g, x - 3, y - 5, 6, 3, '#a5ad60');
      }
      for (const boss of s.incidents.filter((inc) => inc.type === 'slimey' && inc.age < 12)) {
        const lift = boss.age < 4 ? (1 - boss.age / 4) * 90 : boss.age > 8 ? (boss.age - 8) * 24 : 0;
        const x = boss.landingX ?? 340, y = feetY(C.FLOORS - 1) - 24 - lift;
        px(g, x - 25, y - 48, 50, 43, '#766950');
        px(g, x - 24, y - 48, 48, 4, '#b3a18a');
        px(g, x - 24, y - 9, 48, 4, '#484943');
        px(g, x - 23, y - 35, 46, 19, '#997941');
        text(g, 'SAUSAGE', x - 20, y - 30, '#e2d7b1');
        for (let i = 0; i < 7; i++) {
          px(g, x - 20 + i * 6, y - 42 + i % 3 * 9, 3, 4, '#7e3f28');
          px(g, x - 20 + i * 6, y - 6, 3, 3, '#292c2b');
        }
        for (const side of [-1, 1]) {
          px(g, x + side * 23 - 3, y - 17, 7, 16, '#333c40');
          px(g, x + side * 23 - 2, y - 1, 5, 7 + Math.floor(t * 20) % 7, '#ed792c');
          px(g, x + side * 23 - 1, y - 1, 3, 5, '#ffe17c');
        }
      }
      for (const grenade of s.slimeyGrenades || []) {
        const y = feetY(grenade.floor), x = grenade.x;
        px(g, x - 8, y - 4, 16, 4, '#573e29');
        px(g, x - 5, y - 8, 10, 4, '#85683d');
        px(g, x - 2, y - 11, 4, 3, '#aac16b');
        text(g, Math.ceil(grenade.remaining) + 's', x - 5, y - 20, '#ffb96b');
      }
      for (const plasma of s.endlessNight?.plasma || []) {
        const progress = Math.min(1, (3 - plasma.remaining) / 0.6);
        const x = plasma.fromX + (plasma.x - plasma.fromX) * progress;
        const y = feetY(plasma.floor) - 4 - Math.sin(progress * Math.PI) * 18;
        const pulse = Math.floor(t * 10) % 2;
        px(w, x - 4, y - 4, 9, 9, pulse ? '#336f8f' : '#644694');
        px(w, x - 2, y - 2, 5, 5, '#6effdd');
        px(w, x, y - 1, 2, 2, '#eafff8');
      }
      for (const venom of s.endlessNight?.venom || []) {
        const progress = Math.min(1, 1 - venom.remaining / 0.35);
        const x = venom.fromX + (venom.x - venom.fromX) * progress;
        const y = feetY(venom.floor) - 16 + progress * 10 - Math.sin(progress * Math.PI) * 5;
        px(w, x - 2, y - 2, 5, 4, '#769639');
        px(w, x - 1, y - 1, 2, 2, '#c5d361');
        px(w, x - Math.sign(venom.x - venom.fromX) * 5, y, 3, 1, '#435c30');
      }
      for (const grenade of s.valeGrenades || []) {
        const progress = Math.min(1, (3 - grenade.remaining) / 0.65);
        const x = grenade.fromX + (grenade.x - grenade.fromX) * progress;
        const y = feetY(grenade.floor) - 4 - Math.sin(progress * Math.PI) * 12;
        px(g, x - 3, y - 4, 6, 5, '#46583d');
        px(g, x - 1, y - 6, 2, 2, '#c7bf85');
        text(g, Math.ceil(grenade.remaining) + 's', x - 5, y - 13, '#ffb96b');
      }
      const m = s.vale;
      if (m?.doorCover) drawDoorCover(g, s, m, t);
      if (m && !m.doorCover && !(m.phase === 'hiding' && m.floor === C.STAFF_HIDEOUT_FLOOR && m.x === C.STAFF_HIDEOUT_X)) {
        const y = feetY(m.floor), x = m.x;
        const headY = drawHitActor(g, m, () => {
          g.save();
          if (m.rollT > 0) {
            corridorSpin(g, x, y, (m.face || 1) * (1 - m.rollT / 0.6) * Math.PI * 2, 28, -16, 1);
          }
          const head = drawHuman(g, x, y, [0, 0, 0], 'm', {
            shirt: '#245475', pants: '#25384d', hair: '#533c2a', time: t, seed: m.id,
            face: m.face, profile: true, walk: m.stairsT > 0 ? Math.floor(t * 8) : 0,
            sitting: m.duckT > 0 || m.manualHidden, angry: m.angryT > 0,
            lying: m.doorKoT > 0,
          });
          const face = m.face || 1;
          const rocketEquipped = m.weapon === 'rocket' || m.weapon === 'auto' && s.upgrades.valeRocket;
          const gunLength = rocketEquipped ? 9 : m.weapon === 'minigun' ? 8 : 5;
          const gunY = y - 8 + (m.duckT > 0 ? 2 : 0);
          const gunX = x + (face > 0 ? 3 : -3 - gunLength);
          px(g, gunX, gunY, gunLength, rocketEquipped || m.weapon === 'minigun' ? 4 : 2, '#384341');
          drawWeaponHand(g, Math.round(x), gunY, face, 4, SKIN[0], '#245475');
          g.restore();
          return head;
        });
        if (view.selectedVale) {
          const bob = Math.floor(t * 4) % 2;
          px(g, x - 1, headY - 12 - bob, 3, 1, '#ffeb3b');
          px(g, x, headY - 11 - bob, 1, 1, '#ffeb3b');
        }
        bar(g, x - 7, headY - 7, 14, m.hp / m.maxHp, '#66bb6a');
        if (m.beam?.t > 0) {
          drawValeBullet(g, { ...m.beam, ox: m.beam.ox ?? x }, m.beam.t);
        }
        for (const rocket of m.rockets) {
          const progress = 1 - rocket.remaining / 0.6;
          const dir = Math.sign(rocket.x - rocket.fromX) || 1;
          const muzzle = rocket.fromX + dir * Math.min(12, Math.abs(rocket.x - rocket.fromX));
          const rx = muzzle + (rocket.x - muzzle) * progress;
          const ry = feetY(rocket.floor) - 6;
          px(g, rx + (dir < 0 ? -4 : 0), ry - 1, 4, 2, '#78806b');
          px(g, rx + dir * 4 - (dir < 0 ? 1 : 0), ry - 1, 1, 2, '#e3d4a7');
          px(g, rx + (dir < 0 ? 0 : -3), ry, 3, 1, '#ffb44a');
        }
      }
      for (const officer of s.responders.filter((r) => r.kind === 'police' && r.beam?.t > 0)) {
        px(g, Math.min(officer.x, officer.beam.x), feetY(officer.floor) - 7,
          Math.abs(officer.beam.x - officer.x), 1, '#ffe27a');
      }
    }

    function drawExplosive(g, s, ex, t, vale = false) {
      if (ex.type === 'dynamite') {
        const target = ex.target && typeof ex.target === 'object' ?
          ex.target.kind === 'alien' ? s.invasion?.aliens.find((a) => a.id === ex.target.id) :
            ex.target.kind === 'person' ? s.people.find((p) => p.id === ex.target.id) :
              s.incidents.find((inc) => inc.id === ex.target.id) :
          s.incidents.find((inc) => inc.id === ex.target);
        if (!target || (!target.hidden && target.lift?.phase !== 'riding' && target.state !== 'riding')) {
          drawAttachedDynamite(g, { ...(target || ex), dynamite: ex }, t);
        }
        return;
      }
      if (ex.carrier !== undefined) return;
      const x = Math.round(ex.x);
      const y = feetY(ex.floor);
      if (ex.type === 'mine') {
        px(g, x - 5, y - 2, 10, 2, '#63402d');
        px(g, x - 4, y - 4, 8, 2, '#815638');
        px(g, x - 2, y - 5, 4, 1, '#a4764c');
        if (ex.sniffT > 0) px(g, x + 3, y - 8 - Math.floor(t * 3) % 2, 1, 2, '#9cc66e');
      } else {
        drawPatrolCharge(g, ex, t);
      }
      if (ex.armed && ex.remaining <= 3 && Math.floor(t * 8) % 2) px(g, x + 3, y - 7, 2, 2, '#fff080');
    }

    function drawInvasion(g, s, t) {
      for (const ex of s.valeExplosives || []) drawExplosive(g, s, ex, t, true);
      const inv = s.invasion;
      const waveT = s.scoorvivijWave?.elapsed ?? s.curvidoodlerWave?.elapsed;
      if (waveT !== undefined && waveT < 12) {
        const lift = waveT < 4 ? (1 - waveT / 4) * 80 : waveT < 8 ? 0 : (waveT - 8) / 4 * 90;
        drawBattleRocket(g, 250, lift, t);
      }
      if (!inv || inv.phase === 'done' && !inv.patrol) return;
      const shipT = inv.shipT ?? inv.t;
      const alienShipLift = shipT < 4 ? (1 - shipT / 4) * 80 : shipT < 8 ? 0 : shipT < 12 ? (shipT - 8) / 4 * 90 : -1;
      if (alienShipLift >= 0) {
        const shipX = waveT !== undefined && waveT < 12 ? 315 : 250;
        if (inv.shipKind === 'grumpolRocket') drawGrumpolRocket(g, shipX, alienShipLift, t);
        else if (inv.shipKind === 'peselRocket') drawPeselRocket(g, shipX, alienShipLift, t, false);
        else if (inv.shipKind === 'rapRocket') drawRapRocket(g, shipX, alienShipLift, t);
        else if (inv.shipKind === 'macaoRocket') drawMacaoRocket(g, shipX, alienShipLift, t);
        else if (inv.shipKind === 'bus') drawAlienBus(g, shipX, alienShipLift, t);
        else drawAlienCraft(g, shipX, alienShipLift, t);
      }
      const pol = inv.police;
      if (pol && pol.phase === 'hunt') {
        for (const o of pol.officers) {
          if (o.hp <= 0 || o.lift?.phase === 'riding') continue;
          const y = feetY(o.floor);
          const headY = drawHitActor(g, o, () => {
            const head = drawHuman(g, o.x, y, [0, 0, 0], 'm', { shirt: '#2b4a8a', pants: '#1b2a4a', cap: '#1b2a4a', time: t, seed: o.id, walk: Math.floor(t * 10) });
            const face = o.face || 1;
            px(g, o.x + (face > 0 ? 3 : -7), y - 6, 4, 1, '#222');
            drawWeaponHand(g, Math.round(o.x), y - 6, face, 4, SKIN[0], '#2b4a8a');
            return head;
          });
          bar(g, o.x - 5, headY - 6, 10, o.hp / 50, healthColor(o.hp / 50));
          if (o.beam && o.beam.floor === o.floor) px(g, Math.min(o.x, o.beam.x), y - 5, Math.abs(o.beam.x - o.x), 1, '#ffd740');
        }
      }
      const p = inv.patrol;
      if (p && p.phase !== 'gone') {
        const lift = p.phase === 'landing' ? (1 - Math.min(1, p.t / 4)) * 80 : p.phase === 'takeoff' ? Math.min(1, p.t / 4) * 90 : 0;
        drawEagle5(g, 305, lift, t);
      }
      for (const ex of inv.explosives || []) {
        drawExplosive(g, s, ex, t);
      }
      const peselPickup = inv.aliens.find((a) => a.pesel?.phase === 'pickup' && a.state === 'active');
      const grumpolPickup = inv.aliens.find((a) => a.grumpol?.phase === 'pickup' && a.state === 'active');
      if (grumpolPickup) drawGrumpolRocket(g, 250, Math.max(0, grumpolPickup.grumpol.t - 1) * 24, t);
      if (peselPickup) {
        const partner = inv.aliens.find((a) => a.id === peselPickup.pesel.partner);
        const waiting = partner?.state === 'active' && partner.pesel.phase !== 'pickup' && peselPickup.pesel.t < 90;
        drawPeselRocket(g, 250, waiting ? 0 : Math.max(0, peselPickup.pesel.t - 1) * 24, t,
          inv.aliens.some((a) => (a.id === peselPickup.id || a.id === peselPickup.pesel.partner) && a.pesel?.poo));
      }
      for (const a of inv.aliens) {
        if (a.rap?.phase === 'pickup' && a.state === 'active') drawRapRocket(g, a.x, 0, t);
        if (a.cards?.phase === 'pickup' && a.state === 'active') drawMacaoRocket(g, a.x, Math.min(70, a.cards.t * 18), t);
        if (a.type === 'suckodoodler' && a.state === 'dead' && a.ragT > 0 && !(a.blastRagT > 0)) {
          px(g, a.x - 6, feetY(a.floor) - 3, 12, 3, '#9eaccb');
          if (a.sayT > 0) alienBubble(g, a.x, feetY(a.floor) - 24, a.say);
        }
        if (['arrested', 'departed', 'hospital'].includes(a.state) || a.state === 'dead' && !(a.blastRagT > 0)) continue;
        if (a.cards?.phase === 'using' || a.pesel?.phase === 'using' || a.grumpol?.phase === 'using' ||
            a.curvidoodler?.toilet?.phase === 'using' || a.inBin) continue;
        if (a.shaftDrop) {
          const drop = a.shaftDrop;
          const floor = drop.from + (C.MIN_FLOOR - drop.from) * drop.t / 4;
          g.save();
          g.translate(a.x, feetY(floor));
          g.rotate(drop.t * 6);
          g.translate(0, -feetY(0));
          drawAlien(g, { ...a, x: 0, floor: 0 }, t, s);
          if (drop.bomb) {
            px(g, 4, feetY(0) - 10, 5, 5, '#333333');
            px(g, 6, feetY(0) - 12, 2, 2, '#ffb541');
          }
          g.restore();
          continue;
        }
        if (a.hostage && ['locked', 'negotiating', 'breach'].includes(a.hostage.phase)) {
          const toilet = KOE.sim.toiletLocations(s)[a.hostage.toiletIndex];
          if (toilet && a.hostage.phase === 'breach') {
            drawPatrolCharge(g, { type: 'bomb', floor: toilet.floor, x: toilet.x - 6, remaining: a.hostage.bombT }, t);
          }
          if (toilet && a.sayT > 0 && a.say) alienBubble(g, toilet.x, feetY(toilet.floor) - 34, alienLine(a.say));
          continue;
        }
        if (a.lift?.phase === 'riding') {
          if (a.type === 'doodlosaur' && a.cabinSayT > 0 && a.cabinSay) {
            const lift = s.elevators.find((e) => e.id === a.lift.id);
            if (lift) alienBubble(g, C.SHAFT_X0 + lift.idx * C.SHAFT_W + 12, cabTop(lift.pos) - 12, alienLine(a.cabinSay));
          }
          continue;
        }
        if (a.mode === 'drop' && a.dropT > 1 || a.showerVisit?.phase === 'washing' && a.state === 'active' && !a.heldBy) continue;
        drawHitActor(g, a, () => drawAlien(g, a, t, s));
        if (a.burning) {
          drawBurningPerson(g, a.x, feetY(a.floor), t);
          if (a.hp > 0 && !a.burnInjury) drawPanicArms(g, a.x, feetY(a.floor), t, a.id);
        }
        const heldCharge = inv.explosives?.find((ex) => ex.carrier === a.id);
        if (heldCharge) drawPatrolCharge(g, heldCharge, t, a);
        if (a.beam && a.beam.floor === a.floor) {
          const d = a.beam.d || 0.35;
          if (a.beam.ang !== undefined) drawWildBeam(g, a, 1 - a.beam.t / d, t);
          else drawBolt(g, a.floor, a.beam.ox ?? a.x, a.beam.x, 1 - a.beam.t / d, t, ['#8a1020', '#ff5060', '#ffe0e4'], 9, 7);
        }
        if (a.sayT > 0 && a.say) alienBubble(g, a.x, feetY(a.floor) - 34, alienLine(a.say));
        if (inv.phase === 'argue' && a.mode === 'party') alienBubble(g, a.x, feetY(a.floor) - 34, '!#@%', '#b71c1c');
      }
      if (p) {
        for (const m of p.members) {
          if (p.phase === 'landing' || m.aboard || m.lift?.phase === 'riding') continue;
          drawHitActor(g, m, () => drawPatrolMember(g, s, m, t));
          if (m.sayT > 0 && m.say) alienBubble(g, m.x, feetY(m.floor) - 30, patrolLine(m.say), m.rank === 'captain' ? '#1b5e20' : '#33691e');
        }
        for (const m of p.members) {
          if (m.beam && m.beam.floor === m.floor) {
            const d = m.beam.d || 0.18;
            const far = m.beam.hit ? m.beam.x : m.beam.x + Math.sign(m.beam.x - m.beam.ox || 1) * 24;
            drawBolt(g, m.floor, m.beam.ox ?? m.x, far, 1 - m.beam.t / d, t, ['#a86a00', '#ffe27a', '#ffffff'], 7, 5);
          }
        }
      }
    }

    function drawRoofDamage(g, s) {
      for (const scar of s.roofScars || []) {
        const x = scar.x;
        px(g, x - 7, C.ROOF_H, 14, 3, '#37323b');
        px(g, x - 4, C.ROOF_H + 1, 8, 3, '#171821');
        for (let i = 0; i < 5; i++) {
          px(g, x + (i % 2 ? 2 : 0), C.ROOF_H + 4 + i * 3, 1, 3, '#10151b');
        }
        px(g, x - 8, C.ROOF_H + 8, 3, 2, '#a5a0a4');
        px(g, x + 7, C.ROOF_H + 18, 3, 2, '#a5a0a4');
      }
    }

    function drawRoofStrike(g, s) {
      const strike = s.roofStrike;
      if (!strike || strike.age >= 8) return;
      const x = strike.x;
      const fall = T.roofStrikeFallSeconds;
      if (strike.age < fall) {
        const y = Math.round(4 + strike.age / fall * (C.ROOF_H - 4));
        px(g, x - 2, y - 18, 4, 12, '#e96c24');
        px(g, x - 1, y - 24, 2, 8, '#ffce62');
        if (strike.kind === 'missile') {
          px(g, x - 3, y - 10, 6, 10, '#b8c8d6');
          px(g, x - 2, y - 3, 4, 4, '#c23b46');
          px(g, x - 5, y - 11, 10, 3, '#63758a');
        } else {
          px(g, x - 5, y - 9, 10, 9, '#6b554c');
          px(g, x - 3, y - 7, 3, 3, '#d78441');
          px(g, x + 1, y - 4, 3, 2, '#332e37');
        }
        return;
      }
      const age = strike.age - fall;
      if (age < 0.8) {
        const radius = Math.round(8 + age * 28);
        px(g, x - radius, C.ROOF_H - radius, radius * 2, radius * 2, '#e96c24');
        px(g, x - radius / 2, C.ROOF_H - radius / 2, radius, radius, '#ffdb78');
        text(g, 'BOOM!', x - 14, C.ROOF_H - radius - 8, '#fff3c4');
      } else {
        for (let i = 0; i < 3; i++) {
          const y = C.ROOF_H - Math.round(age * 3) - i * 6;
          px(g, x - 5 + i * 3, y, 9, 5, '#72717c');
        }
      }
    }

    function drawElevator(g, s, e, t) {
      const x = C.SHAFT_X0 + e.idx * C.SHAFT_W;
      const m = C.MODELS[e.model];
      // machine room indicator: letter + current floor + health loading bar
      const roofY = C.ROOF_H - 15;
      text(g, e.id, x + 3, roofY + 1, e.service ? '#ffee58' : '#fff');
      const fl = Math.round(e.pos);
      text(g, KOE.sim.floorLabel(fl), x + 10, roofY + 1, '#ff9800');
      bar(g, x + 3, roofY + 8, 18, KOE.sim.minPart(e) / 100, healthColor(KOE.sim.minPart(e) / 100));
      // cable
      let top = cabTop(e.pos);
      const digging = e.falling && e.pos <= C.MIN_FLOOR - 0.5;
      const shakeX = digging ? Math.round(Math.sin(t * 63) * 2) :
        e.possessed ? Math.round(Math.sin(t * 40)) : e.loveT > 0 || e.dateT > 0 ? Math.round(Math.sin(t * 24) * 2) : 0;
      if (digging) top += Math.round(Math.cos(t * 47));
      if (e.loveT > 0) top += Math.round(Math.sin(t * 18));
      if (!e.falling) px(g, x + 11, C.ROOF_H - 6, 1, Math.max(0, top - C.ROOF_H + 6),
        e.abilities.includes('unbreacable') ? '#78e6d4' : '#666');
      // pending hall calls: tiny lit buttons
      e.stops.forEach((f) => {
        const y = floorTop(f);
        px(g, x + 1, y + 10, 1, 2, '#ffeb3b');
      });
      const cx = x + 3 + shakeX;
      const color = e.service ? '#8d8d3a' : m.color;
      if (digging) px(g, cx - 3, UNDER_Y + 12, 24, Math.max(2, top + 20 - UNDER_Y - 12), '#241a19');
      px(g, cx, top, 18, 20, '#000');
      px(g, cx + 1, top + 1, 16, 18, color);
      px(g, cx + 1, top + 1, 16, 1, lerpColor(color, '#ffffff', 0.25));
      px(g, cx + 16, top + 2, 1, 17, lerpColor(color, '#000000', 0.3));
      if (m.blessed) px(g, cx + 1, top + 1, 16, 1, '#fffde7');
      // interior visible when doors open
      const open = e.doorT || 0;
      px(g, cx + 2, top + 3, 14, 15, '#1d1a14');
      // rider heads
      const n = e.riders.length;
      for (let i = 0; i < n && i < 8; i++) {
        const a = KOE.sim.getAgent(s, e.riders[i]);
        const hx = cx + 3 + (i % 4) * 3 + (i >= 4 ? 1 : 0);
        const hy = top + 8 + (i >= 4 ? 3 : 0);
        let col = '#e0ac69';
        if (a && a.role) col = ROLE_STYLE[a.role].shirt;
        else if (a && a.kind === 'dog') col = (C.DOG_BREEDS[a.breed] || C.DOG_BREEDS.mixed).coat;
        else if (a && a.kind === 'chicken') col = '#fafafa';
        else if (a && a.kind === 'ceo') col = '#ffd700';
        else if (a && a.kind === 'bigot') col = '#e57373';
        else if (a && a.type === 'blobfish') col = '#f1d36d';
        else if (a && a.type === 'dick') col = '#101017';
        else if (a && a.type === 'porkhead') col = '#533c2a';
        else if (a && a.actor) col = a.type === 'scoorvol' ? '#111' : a.type === 'curvinox' ? '#2e7d4f' : a.rank ? '#e8f5e9' : '#2b4a8a';
        const shirtCol = a && Array.isArray(a.look) ? SHIRT[a.look[2] % SHIRT.length] : a?.actor ? col : '#555';
        if (a?.slipAnim > 0) {
          px(g, hx - 1, hy + 5, 2, 2, col);
          px(g, hx + 1, hy + 5, 5, 2, shirtCol);
          px(g, hx + 2, hy + 1, 2, 2, '#ffec80');
        } else {
          px(g, hx, hy, 2, 2, col);
          px(g, hx, hy + 2, 2, 5, shirtCol);
        }
        if (a?.stains?.pee) px(g, hx, hy + 6, 2, 1, '#fdd835');
        if (a?.stains?.vomit) px(g, hx, hy + 4, 2, 1, '#91a34e');
        if (a && (a.vomitT > 0 || (a.dining?.sick && !a.dining.vomitNext && a.dining.messT > 4.4))) {
          px(g, Math.min(cx + 15, hx + 2), hy + 2 + Math.floor(t * 12) % 2, 1, 2, '#91a34e');
        }
        if (a?.bodilyT > 0) {
          const color = a.bodilyKind === 'pee' ? '#fdd835' : '#6d4c41';
          px(g, Math.min(cx + 15, hx + 2), hy + 4 + Math.floor(t * 8) % 2, 1, 2, color);
        }
        if (a?.lift?.phase === 'riding' && a.mode === 'harassing') {
          px(g, Math.min(cx + 15, hx + 2), hy + 2 + Math.floor(t * 5) % 2, 2, 1, '#efc39a');
        }
        if (a && s.incidents.some((inc) => inc.lift?.id === e.id &&
            inc.lift.phase === 'riding' && inc.mode === 'harassing' && inc.target === a.id)) {
          px(g, hx, hy - 2, 2, 1, '#ffb74d');
        }
        if (a && a.kind === 'ghostbusters') {
          px(g, hx + 1, hy + 5, 2, 2, a.phase === 'box' ? C.GHOST_TIERS[a.boxTier].color : '#d7bd75');
        }
      }
      // Star Patrol on board: flashing blue beacon on the cab roof and a blue shaft letter
      if (e.riders.some((id) => KOE.sim.getAgent(s, id)?.rank)) {
        const on = Math.floor(t * 4) % 2;
        px(g, cx + 7, top - 3, 4, 3, on ? '#42a5f5' : '#1565c0');
        px(g, cx + 8, top - 4, 2, 1, on ? '#e3f2fd' : '#0d47a1');
        text(g, e.id, x + 3, roofY + 1, on ? '#42a5f5' : '#fff');
      }
      // dirt and animal accidents
      const dirt = e.dirt || 0;
      for (let i = 0; i < Math.floor(dirt / 12); i++) px(g, cx + 3 + ((i * 5) % 12), top + 16 + (i % 2), 2, 1, '#5d4037');
      if (e.soiled === 'pee') px(g, cx + 4, top + 17, 9, 1, '#fdd835');
      if (e.soiled === 'vomit') px(g, cx + 4, top + 16, 9, 2, '#91a34e');
      if (e.soiled === 'poo') {
        px(g, cx + 7, top + 15, 3, 2, '#6d4c41');
        px(g, cx + 8, top + 14, 1, 1, '#6d4c41');
      }
      if (e.soiled && Math.floor(t * 3) % 2) {
        px(g, cx + 5, top - 3, 1, 2, '#9ccc65');
        px(g, cx + 11, top - 4, 1, 2, '#9ccc65');
      }
      // overload: cab sags, sparks, flashing weight warning
      const over = n - KOE.sim._capacity(e);
      if (over > 0 && !e.falling) {
        px(g, cx + 1, top + 19, 16, 1, Math.floor(t * 6) % 2 ? '#ff1744' : '#ff9800');
        if (Math.floor(t * 10) % 3 === 0) px(g, x + 11 + (Math.floor(t * 30) % 3) - 1, top - 2, 1, 1, '#ffeb3b');
        if (Math.floor(t * 3) % 2) text(g, 'MAX', cx + 3, top - 7, '#ff1744');
      }
      // doors slide open
      const half = Math.round(7 * (1 - open));
      px(g, cx + 2, top + 3, half, 15, '#b0bec5');
      px(g, cx + 16 - half, top + 3, half, 15, '#b0bec5');
      if (half > 0) px(g, cx + 2 + half - 1, top + 3, 1, 15, '#78909c');
      const infested = s.incidents.some((inc) => inc.type === 'roaches' && inc.elev === e.id);
      if (half > 0) {
        for (const side of [-1, 1]) {
          g.save();
          g.beginPath();
          g.rect(side < 0 ? cx + 2 : cx + 16 - half, top + 3, half, 15);
          g.clip();
          g.translate(side * (7 - half), 0);
          g.globalAlpha = 0.7;
          for (let part = 0; part < C.PARTS.length; part++) {
            const wear = 100 - e.parts[C.PARTS[part]];
            for (let i = 0; i < Math.floor(wear / 15); i++) {
              const dx = cx + 2 + (part * 3 + i * 7) % 13;
              const dy = top + 3 + (part * 5 + i * 3) % 14;
              px(g, dx, dy, 1 + (i % 2), 1, '#70442f');
              px(g, dx, dy + 1, 1, 1, '#30343b');
            }
            if (wear >= 45) {
              for (let i = 0; i < Math.floor(wear / 20); i++) {
                px(g, cx + 3 + (part * 3 + i % 3) % 12, top + 4 + i * 2, 1, 1, '#25232a');
              }
            }
            if (wear >= 75) px(g, cx + 2 + part * 3, top + 5 + part * 2, 2, 2, '#18191e');
          }
          g.globalAlpha = 1;
          if (infested) {
            for (let i = 0; i < 12; i++) {
              px(g, cx + 2 + (i * 5 + Math.floor(t * 2 + i)) % 14,
                top + 4 + (i * 3 + Math.floor(t * 3 + i / 2)) % 13, 1, 1, i % 2 ? '#362a1f' : '#58412a');
            }
          }
          g.restore();
        }
      }
      if (infested && n && e.phase === 'moving') {
        text(g, KOE.locale.t(['Yuck!', 'What are these bugs?', 'Bleeee!'][Math.floor(t / 3) % 3]), cx - 12, top - 9, '#c5d681');
      }
      s.incidents.filter((inc) => inc.type === 'rat' && inc.elev === e.id).forEach((rat) => {
        const rx = cx + 7 + Math.round(Math.sin(t * 4 + rat.id) * 2);
        const ry = top + 16 + (rat.id % 2);
        g.save();
        g.beginPath();
        g.rect(cx + 2, top + 3, 14, 15);
        g.clip();
        px(g, rx - 2, ry, 4, 2, '#55483e');
        px(g, rx + 1, ry - 2, 2, 2, '#55483e');
        px(g, rx + 2, ry - 2, 1, 1, '#d6a49b');
        px(g, rx - 4, ry + 1, 2, 1, '#8e7770');
        px(g, rx + 2, ry, 1, 1, '#fff3d1');
        g.restore();
      });
      if (KOE.sim.minPart(e) < 25) {
        px(g, cx + 1, top + 18, 4, 1, '#70442f');
        px(g, cx + 12, top + 1, 3, 1, '#18191e');
        if (Math.floor(t * 8) % 2) px(g, cx + 15, top + 17, 2, 2, '#ffc14a');
      }
      if (s.incidents.some((inc) => inc.lift?.id === e.id &&
          inc.lift.phase === 'riding' && inc.bodilyKind === 'pee')) {
        text(g, 'PSS!', cx + 1, top - 7, '#fdd835');
      } else if (s.incidents.some((inc) => inc.lift?.id === e.id &&
          inc.lift.phase === 'riding' && inc.mode === 'harassing')) {
        text(g, Math.floor(t * 5) % 2 ? 'BLA!' : '!!!', cx + 1, top - 7, '#ffb74d');
      }
      // status
      if (e.oos && !e.broken) {
        for (let i = 0; i < 4; i++) px(g, cx + 1 + i * 4, top + 1, 2, 2, i % 2 ? '#000' : '#ffeb3b');
        if (e.autoReturn === 'maint') px(g, cx + 14, top + 12, 2, 2, '#ff9800');
        if (e.autoReturn === 'clean') px(g, cx + 14, top + 12, 2, 2, '#4fc3f7');
      }
      if (e.broken && Math.floor(t * 8) % 2) {
        px(g, cx + 2, top + 2, 2, 1, '#ffeb3b');
        px(g, cx + 14, top + 18, 2, 1, '#ffeb3b');
        px(g, cx + 8, top - 1, 1, 2, '#ff9800');
      }
      if (e.possessed) {
        g.globalAlpha = 0.35 + 0.2 * Math.sin(t * 10);
        px(g, cx - 1, top - 1, 20, 22, '#ff0000');
        g.globalAlpha = 1;
        px(g, cx + 5, top + 6, 2, 1, '#ff1744');
        px(g, cx + 11, top + 6, 2, 1, '#ff1744');
      }
      if (e.falling) {
        for (let i = 0; i < 4; i++) px(g, cx + 2 + i * 5, top - 6 - (Math.floor(t * 20) + i) % 6, 1, 4, '#fff');
        if (digging) {
          for (let i = 0; i < 12; i++) {
            const age = (t * 2 + i / 12) % 1;
            const side = i % 2 ? 1 : -1;
            const dx = cx + 8 + side * (8 + age * 18);
            const dy = top + 15 - Math.sin(age * Math.PI) * 18;
            px(g, dx, dy, 2 + i % 3, 2, i % 3 ? '#8b6850' : '#b8a28b');
          }
          px(g, cx - 5, top + 16, 4, 3, '#afa696');
          px(g, cx + 19, top + 12, 3, 4, '#afa696');
        }
      }
      if (s.fireLockdown && !e.falling) {
        const red = Math.floor(t * 4) % 2 ? '#ff1744' : '#a72d29';
        px(g, cx, top, 18, 1, red);
        px(g, cx, top + 19, 18, 1, red);
        text(g, 'FIRE', cx - 1, top - 7, red);
      }
      if ((e.loveT > 0 || e.dateT > 0) && !e.falling) {
        if (e.dateT > 0) text(g, 'LOVE', cx + 1, top - 8, '#ff82ae');
        for (let i = 0; i < 5; i++) {
          const age = (t * 0.8 + i / 5) % 1;
          const hx = cx - 4 + i * 6 + Math.round(Math.sin(t * 3 + i));
          const hy = top + 12 - Math.round(age * 28);
          g.globalAlpha = 1 - age;
          drawHeart(g, hx, hy, '#ff1744');
        }
        g.globalAlpha = 1;
      }
    }

    function drawIncidentGround(g, s, inc, t) {
      if (inc.hidden || (inc.escortedBy && (inc.person || inc.state === 'riding'))) return;
      if (inc.doorCover) { drawDoorCover(g, s, inc, t); return; }
      if (['imperator', 'suczygonov'].includes(inc.type)) {
        const x = Math.round(inc.x);
        const leap = inc.werewolf?.phase === 'leap' ?
          Math.sin((1 - inc.werewolf.remaining / 0.6) * Math.PI) * 22 : 0;
        const y = feetY(inc.floor + (inc.stairsDir || 0) *
          (inc.stairsT || 0) / T.stairsSecondsPerFloor) - leap;
        const face = inc.face || 1;
        g.save();
        if (inc.type === 'imperator') {
          g.globalAlpha = inc.hurt > 0 ? 0.9 : 0.7;
          drawHuman(g, x, y - 2 - Math.floor(t * 3) % 2, [0, 0, 0], 'm', {
            skin: '#a8edbb', shirt: '#563b73', pants: '#36425a', hair: '#e2e4da',
            face, profile: inc.moving, walk: inc.moving ? t * 8 : 0, time: t, seed: inc.id,
          });
          px(g, x - 5, y - 27, 11, 3, '#e7c751');
          for (const offset of [-5, 0, 5]) px(g, x + offset, y - 30, 2, 4, '#ffeb91');
          const person = s.people.find((p) => p.id === inc.endlessBoss?.suction?.id);
          if (person) {
            g.translate(x + face * 8, y - 15);
            g.rotate(t * 12);
            drawHuman(g, 0, 0, person.look, person.gender, { lying: true });
            px(g, -4, -4, 8, 3, '#7ea33d');
          }
        } else {
          const sitting = ['sit', 'eating'].includes(inc.werewolf?.phase);
          const eating = inc.werewolf?.phase === 'eating';
          if (sitting) {
            g.translate(x, y);
            g.scale(1, 0.72);
            g.translate(-x, -y);
          }
          if (eating) g.translate(Math.floor(t * 7) % 2, 0);
          const stride = inc.moving ? Math.floor(t * (inc.werewolf?.phase === 'run' ? 16 : 8)) % 2 * 3 : 0;
          const fur = inc.hurt > 0 ? '#aa645c' : '#52603d';
          px(g, x - 7, y - 22, 15, 17, fur);
          px(g, x - 9, y - 19, 3, 13, '#34432f');
          px(g, x + 7, y - 19, 3, 13, '#34432f');
          px(g, x - 6 - stride, y - 6, 5, 6, fur);
          px(g, x + 2 + stride, y - 6, 5, 6, fur);
          px(g, x - 7, y - 31, 15, 12, fur);
          px(g, x - 7, y - 35, 4, 6, '#34432f');
          px(g, x + 4, y - 35, 4, 6, '#34432f');
          px(g, x + face * 7 - 3, y - 26, 8, 5, '#87936b');
          px(g, x + face * 5, y - 28, 2, 2, '#ffe76d');
          px(g, x + face * 9, y - 23, 2, 3, '#ddd1a0');
          px(g, x - face * 10, y - 14, 5, 3, '#34432f');
          for (const offset of [-4, 2]) px(g, x + offset, y - 15, 3, 4, '#819348');
          if (!inc.moving && !eating) px(g, x - face * 4, y - 28, 2, 2, '#ffe76d');
          drawStains(g, x, y, inc.stains);
        }
        g.restore();
        if (inc.werewolf?.sayT > 0) alienBubble(g, x, y - 39,
          KOE.locale?.t(inc.werewolf.say) || inc.werewolf.say, '#63863a');
        return;
      }
      if (inc.type === 'bastard') {
        const look = KOE.sim.bastardLook(inc);
        const colors = inc.bastard.wave === 2 ?
          [inc.bastard.weapon === 'shotgun' ? '#285fa5' : '#9d2533', '#263449', '#28201d'] : {
            white: ['#e5e3d6', '#bdbbae', '#d9c48a'],
            red: ['#9d2533', '#263449', '#28201d'],
            dietrich: ['#e5e3d6', '#8d8b82', '#e8d9a0'],
            papa: ['#3a3a44', '#202027', '#d8d8d8'],
            helmut: ['#59633f', '#343b29', '#e8d9a0'],
          }[look] || [
          ['#673b68', '#34263a', '#d2a37d'],
          ['#483552', '#20242d', '#a9795c'],
          ['#69735a', '#283630', '#d5a77e'],
          ['#79534c', '#302e37', '#e4bc96'],
          ['#405f76', '#273344', '#bd8d68'],
          ['#7e5d2f', '#3e3327', '#d5a276'],
          ['#6b4141', '#32272c', '#c89776'],
        ][inc.bastard.index];
        let x = inc.x;
        let y = feetY(inc.floor);
        const friendlyStairs = inc.bastard.friendlyStairsT > 0 && inc.bastard.friendlyStairsDir;
        if (inc.vossShaft) {
          y = feetY(inc.vossShaft.from + (C.MIN_FLOOR - inc.vossShaft.from) * inc.vossShaft.t / 4);
        } else if (inc.vossCarrier) {
          const carrier = s.crew.find((c) => c.id === inc.vossCarrier);
          if (carrier) x = carrier.x - (carrier.face || 1) * 7;
        } else if (friendlyStairs) {
          y -= Math.round(inc.bastard.friendlyStairsDir *
            Math.min(1, inc.bastard.friendlyStairsT / T.stairsSecondsPerFloor) * FH);
          x = 8;
        } else if (inc.bastard.phase === 'stairs' && inc.bastard.friendlyStairsT === undefined) {
          y -= Math.round(Math.min(1, inc.bastard.stairsT / T.stairsSecondsPerFloor) * FH);
          x = 8;
        }
        const down = inc.doorKoT > 0 || inc.bastard.blastDownT > 0 || inc.bastard.downT > 0;
        const moving = !down && (friendlyStairs || inc.bastard.phase === 'stairs' || inc.bastard.phase === 'stairsWalk' ||
          inc.bastard.phase === 'roam' || inc.bastard.routine?.kind === 'potion' || inc.bastard.toilet?.phase === 'travel' ||
          inc.bastard.toilet?.phase === 'return' ||
          inc.bastard.phase === 'floorWait' && Math.abs(inc.x - inc.bastard.roamX) > 1);
        g.save();
        if (inc.hurt > 0) g.translate(-(inc.face || 1) * Math.ceil(inc.hurt * 8), -1);
        drawHuman(g, x, y, [0, 0, 0], 'm', {
          time: t, seed: inc.id, shirt: inc.stains?.poo ? '#795239' : colors[0],
          pants: colors[1], hair: colors[2], lying: down,
          face: inc.face, profile: moving || inc.beam?.t > 0,
          stairs: !!friendlyStairs || inc.bastard.phase === 'stairs' && inc.bastard.friendlyStairsT === undefined,
          walk: moving ? t * 18 + inc.id : 0,
          big: inc.bastard.weapon === 'shotgun' || ['dietrich', 'helmut', 'papa'].includes(look),
        });
        if (!down && ['dietrich', 'helmut', 'papa'].includes(look)) {
          px(g, x - 4, y - 12, 9, 5, '#4b515a');
          px(g, x - 2, y - 11, 5, 1, '#9aa3ad');
          if (look === 'helmut') {
            px(g, x - 5, y - 23, 11, 3, '#4c5a35');
            px(g, x - 3, y - 25, 7, 2, '#66753f');
          } else if (look === 'papa') {
            px(g, x - 3, y - 15, 7, 2, '#d8d8d8');
          }
        }
        const face = inc.face || 1;
        const length = { machinegun: 10, shotgun: 8, rocket: 13, grenadier: 8 }[inc.bastard.weapon] || 5;
        const gx = face > 0 ? x + 5 : x - 5 - length;
        const gy = y - 10;
        if (!down) {
          px(g, gx, gy, length, inc.bastard.weapon === 'rocket' || inc.bastard.weapon === 'grenadier' ? 4 : 2,
            inc.bastard.weapon === 'rocket' ? '#4c5a35' : '#20232b');
          px(g, face > 0 ? gx + length - 2 : gx, gy - 1, 2, 1, '#75808a');
          drawWeaponHand(g, Math.round(x), gy, face, 6, SKIN[0], inc.stains?.poo ? '#795239' : colors[0]);
        }
        if (inc.stains?.poo) {
          px(g, x - 5, y - 5, 2, 2, '#68442d');
          text(g, 'STINK', x - 10, y - 22, '#9ca85a');
        }
        if (inc.hurt > 0) px(g, x - 2, y - 10, 4, 3, '#ff6860');
        if (inc.bastard.toilet?.phase === 'use') text(g, 'WC', x - 4, y - 28, '#a5d6a7');
        bar(g, x - 12, y - 25, 24, inc.hp / KOE.sim.bastardMaxHp(inc), '#e34b43');
        g.restore();
        if (inc.beam?.t > 0) {
          const progress = Math.max(0, Math.min(1, 1 - inc.beam.t / 0.2));
          const bulletX = inc.beam.ox + (inc.beam.x - inc.beam.ox) * progress;
          const direction = Math.sign(inc.beam.x - inc.beam.ox) || 1;
          px(g, bulletX - direction * 5, feetY(inc.beam.floor) - 9, 5, 1, '#cf9e4c');
          px(g, bulletX, feetY(inc.beam.floor) - 9, 2, 1, '#fff1ac');
        }
        if (s.incidents.find((item) => item.type === 'bastard') === inc) {
          for (const shell of s.bastardWave?.shells || []) {
            const p = Math.max(0, Math.min(1, 1 - shell.remaining / shell.total));
            const sx = shell.ox + (shell.x - shell.ox) * (shell.kind === 'rocket' ? p : Math.min(1, p * 2));
            const sy = feetY(shell.floor) - (shell.kind === 'rocket' ? 10 : 2 + Math.abs(Math.sin(p * Math.PI * 2)) * 14 * (1 - p));
            if (shell.kind === 'rocket') {
              const direction = Math.sign(shell.x - shell.ox) || 1;
              px(g, sx - 3, sy - 1, 7, 3, '#cfd4d8');
              px(g, sx + direction * 4, sy - 1, 2, 3, '#d9463c');
              px(g, sx - direction * 7, sy, 4, 1, t * 20 % 2 < 1 ? '#ffb63d' : '#fff1ac');
            } else {
              px(g, sx - 2, sy - 2, 4, 4, '#4d6b3a');
              if (t * 8 % 2 < 1) px(g, sx - 1, sy - 3, 2, 1, '#ff6a3d');
            }
          }
        }
        return;
      }
      if (inc.type === 'slimey') {
        if (inc.mode === 'landing') return;
        const tier = inc.tier || 1;
        const maxHp = KOE.sim.slimeyMaxHp(inc);
        const critical = inc.hp <= maxHp / 5;
        const scale = 0.8 * (1 + (tier - 1) * 0.03);
        const colors = [
          ['#78823e', '#9a9d4c', '#829443', '#697d32', '#576328'],
          ['#a69332', '#c4b744', '#b5a535', '#998629', '#7b6e26'],
          ['#9e4940', '#c45e4c', '#ae5141', '#893c34', '#6f332d'],
          ['#436e9a', '#578bb8', '#4d79a2', '#345e85', '#294a70'],
        ][tier - 1];
        g.save();
        const moving = inc.moving && inc.mode !== 'eating';
        const hit = inc.hurt > 0;
        const face = inc.face || -1;
        g.translate(Math.round(inc.x + (hit ? -face * inc.hurt * 10 : critical ? Math.sin(t * 7) : 0)),
          feetY(inc.floor) - (moving ? Math.floor(t * 8) % 2 : Math.sin(t * 2 + inc.id) > 0.9 ? 1 : 0));
        g.scale(scale, critical ? scale * 0.85 : scale);
        const x = 0, y = 0, f = inc.face || -1;
        const stride = moving ? Math.floor(t * 8) % 2 : 0;
        px(g, x - 9, y - 4 + stride, 7, 4 - stride, '#323e23');
        px(g, x + 3, y - 4 - stride, 7, 4 + stride, '#323e23');
        px(g, x - 12, y - 15, 24, 12, colors[0]);
        px(g, x - 10, y - 14, 20, 8, colors[1]);
        px(g, x - 8, y - 21, 17, 9, colors[2]);
        px(g, x - 5, y - 19, 3, 2, '#f2df86');
        px(g, x + 3, y - 19, 3, 2, '#f2df86');
        px(g, x - 4, y - 19, 1, 2, '#b73329');
        px(g, x + 4, y - 19, 1, 2, '#b73329');
        if (moving || inc.beam?.t > 0) {
          px(g, x - 5, y - 19, 11, 2, colors[2]);
          px(g, x + f * 5, y - 19, 3, 2, '#f2df86');
          px(g, x + f * 6, y - 19, 1, 2, '#b73329');
          px(g, x + f * 9 - 1, y - 17, 4, 3, colors[1]);
        } else if ((t + inc.id * 0.37) % 4.5 > 4.35) {
          px(g, x - 5, y - 19, 3, 2, colors[2]);
          px(g, x + 3, y - 19, 3, 2, colors[2]);
        }
        px(g, x - 6, y - 15, 13, 2, '#303822');
        px(g, x - 4, y - 15, 2, 1, '#e6dc9c');
        px(g, x + 3, y - 15, 2, 1, '#e6dc9c');
        px(g, x + f * 12 - 2, y - 12, 5, 7, colors[3]);
        for (let i = 0; i < 5; i++) px(g, x - 9 + i * 4, y - 11 + i % 3, 2, 2, colors[4]);
        if (inc.hp <= maxHp / 2) {
          px(g, x - 8, y - 13, 6, 2, '#6d4933');
          px(g, x + 3, y - 10, 5, 2, '#6d4933');
        }
        if (critical) {
          px(g, x - 7, y - 20, 5, 1, '#483c28');
          px(g, x + 2, y - 20, 5, 1, '#483c28');
          px(g, x - 3, y - 14, 7, 2, '#673d30');
        }
        if (inc.mode === 'eating') {
          px(g, x + f * 10 - 3, y - 14, 6, 3, '#b68a4b');
        }
        if (hit) px(g, x - 7, y - 18, 3, 2, '#ff8c73');
        bar(g, x - 14, y - 28, 28, inc.hp / maxHp, '#ce4739');
        g.restore();
        if (inc.beam?.t > 0) {
          px(g, Math.min(inc.x, inc.beam.x), feetY(inc.floor) - 9, Math.abs(inc.beam.x - inc.x), 2, '#e7434d');
          px(g, Math.min(inc.x, inc.beam.x), feetY(inc.floor) - 9, Math.abs(inc.beam.x - inc.x), 1, '#ffecb0');
        }
        return;
      }
      if (inc.porkShaft) {
        const floor = KOE.sim.porkShaftFloor(inc.porkShaft.t);
        const y = feetY(floor);
        g.save();
        g.translate(inc.x, y - 5);
        g.rotate(inc.porkShaft.t * 6);
        drawHuman(g, 0, 0, [0, 0, 0], 'm', { lying: true, shirt: '#365875', pants: '#25384d', hair: '#533c2a' });
        g.restore();
        return;
      }
      if (inc.type === 'roaches') {
        if (inc.elev) return;
        for (let i = 0; i < 18; i++) {
          const x = inc.x - 15 + (i * 7 + Math.floor(t * 3 + i)) % 30;
          const y = feetY(inc.floor) - 5 - (i * 5 + Math.floor(t * 4 + i)) % (C.FLOOR_H - 8);
          px(g, x, y, 1 + i % 2, 1, i % 2 ? '#362a1f' : '#58412a');
          if (i % 3 === 0) px(g, x - 1, y - 1, 1, 1, '#58412a');
        }
        return;
      }
      if (inc.type === 'rat') {
        if (inc.elev) return;
        const y = feetY(inc.floor) - 1;
        const twitch = Math.floor(t * 3 + inc.id) % 2;
        px(g, inc.x - 2, y - 2 + twitch, 4, 2, '#55483e');
        px(g, inc.x + 1, y - 4 + twitch, 2, 2, '#55483e');
        px(g, inc.x + 2, y - 4 + twitch, 1, 1, '#d6a49b');
        px(g, inc.x - 4, y - 1 + twitch, 2, 1, '#8e7770');
        px(g, inc.x + 2, y - 2 + twitch, 1, 1, '#fff3d1');
        return;
      }
      if (inc.blastRagT > 0) {
        const y = feetY(inc.floor) - 4;
        g.save();
        g.translate(inc.x, y);
        g.rotate((inc.face || 1) * Math.sin(Math.min(1, inc.blastRagT / 0.6) * Math.PI) * 1.2);
        g.translate(-inc.x, -y);
        drawIncidentGround(g, s, { ...inc, blastRagT: 0 }, t);
        g.restore();
        return;
      }
      if (inc.type === 'santa' && inc.santaWcT > 0 && !(inc.knockoutT > 0)) return;
      if (inc.type === 'santa' && inc.pooPotion?.phase === 'shake' ||
          inc.type === 'bum' && inc.bumShower?.phase === 'washing') return;
      if (inc.porkCarrier) {
        const carrier = s.crew.find((c) => c.id === inc.porkCarrier);
        if (carrier && !['riding', 'stairs'].includes(carrier.state)) {
          drawHuman(g, carrier.x - (carrier.face || 1) * 7, feetY(carrier.floor), [0, 0, 0], 'm',
            { lying: true, shirt: '#365875', pants: '#25384d', hair: '#533c2a' });
        }
        return;
      }
      let y = feetY(inc.floor);
      let x = inc.x;
      const escort = inc.escortedBy && s.responders.find((r) => r.id === inc.escortedBy);
      if (escort?.porkDrop?.stage === 'fall') {
        y = feetY(KOE.sim.porkShaftFloor(escort.porkDrop.t));
      } else if (escort && escort.state === 'stairs' && escort.porkDrop?.stage !== 'retrieve') {
        y = feetY(escort.floor + escort.stairsT / T.stairsSecondsPerFloor * escort.stairsDir);
      }
      if (inc.knockoutT > 0 || inc.pooPotion?.phase === 'fall') {
        if (inc.type === 'grinch' && escort?.dragging) {
          drawHolidayCharacter(g, inc.type, x, y, t, inc, true);
          drawKnockoutStars(g, x, y, t);
          return;
        }
        if (inc.pooPotion?.phase === 'fall') {
          const age = 1.2 - inc.pooPotion.timer;
          if (inc.type === 'santa') {
            drawFalling(g, x, y, age, () => drawHolidayCharacter(g, 'santa', 0, 0, t, inc),
              () => drawHolidayCharacter(g, 'santa', x, y, t, inc, true));
          } else {
            drawFalling(g, x, y, age, () => drawHuman(g, 0, 0, [0, 0, 0], 'm',
              { shirt: inc.type === 'porkhead' ? '#365875' : '#1a1a1a', pants: '#25384d' }),
            () => drawHuman(g, x, y, [0, 0, 0], 'm',
              { lying: true, shirt: inc.type === 'porkhead' ? '#365875' : '#1a1a1a', pants: '#25384d' }));
          }
          drawStains(g, x, y, inc.stains, false, true);
          text(g, 'KO', x - 3, y - 14, '#ffca80');
          drawKnockoutStars(g, x, y, t);
          return;
        }
        const age = (inc.type === 'ghost' ? T.danielGhostKnockoutSeconds : T.danielKnockoutSeconds) - inc.knockoutT;
        if (inc.type === 'ghost') {
          const ghost = C.GHOST_TIERS[inc.tier];
          drawFalling(g, x, y, age, () => drawGhost(g, 0, 0, t, 1, inc.tier, inc.haunting), () => {
            px(g, x - Math.floor(ghost.width / 2), y - 4, ghost.width, 3, ghost.color);
            px(g, x - Math.floor(ghost.width / 2) + 1, y - 5, ghost.width - 2, 1, ghost.shade);
            px(g, x - 3, y - 3, 2, 1, '#283342');
            px(g, x + 1, y - 3, 2, 1, '#283342');
            px(g, x - 1, y - 2, 2, 1, '#283342');
            px(g, x + Math.floor(ghost.width / 2) - 1, y - 1, 2, 1, ghost.color);
          });
        } else {
          if (['santa', 'grinch'].includes(inc.type)) {
            drawFalling(g, x, y, age, () => drawHolidayCharacter(g, inc.type, 0, 0, t, inc),
              () => drawHolidayCharacter(g, inc.type, x, y, t, inc, true));
          } else {
            const opts = { shirt: '#2775bd', pants: '#17191f' };
            drawFalling(g, x, y, age, () => drawHuman(g, 0, 0, [0, 0, 0], 'm', opts),
              () => drawHuman(g, x, y, [0, 0, 0], 'm', { ...opts, lying: true }));
          }
        }
        text(g, 'KO', x - 3, y - 14, '#ffca80');
        drawKnockoutImpact(g, x, y, age);
        drawKnockoutStars(g, x, y, t);
        drawStains(g, x, y, inc.stains, inc.type === 'cat', true);
        return;
      }
      if (inc.mode === 'stairs' && !escort) {
        const dir = inc.targetFloor >= inc.floor ? 1 : -1;
        const step = Math.min(1, (inc.stairsT || 0) / T.stairsSecondsPerFloor);
        y -= Math.round(step * FH * dir);
        x = 8;
      }
      if ((inc.type === 'scumbag' || inc.type === 'marauder') && inc.mode === 'stealing') {
        const side = inc.roomSide || 1;
        const doorX = inc.x;
        px(g, doorX - 5, feetY(inc.floor) - 16, 10, 15, '#1b1b20');
        px(g, doorX - 4, feetY(inc.floor) - 15, 8, 13, '#40505b');
        px(g, doorX + side * 4 - 1, feetY(inc.floor) - 8, 1, 1, '#f4d35e');
        x += side * 11;
      }
      switch (inc.type) {
        case 'towerEngineer':
        case 'towerSaboteur': {
          const scene = s.towerEncounter;
          if (!scene) break;
          const engineer = inc.type === 'towerEngineer';
          const falling = !engineer && scene.elapsed >= 42;
          const fighting = scene.elapsed >= (scene.timeline === 2 ? 37 : 32) && scene.elapsed < 42;
          const shooting = scene.timeline === 2 ? scene.elapsed >= 2 && scene.elapsed < 12 : scene.elapsed < 28;
          const walking = scene.timeline === 2 ? scene.elapsed < 2 ||
            (scene.elapsed >= 12 && scene.elapsed < (engineer ? 37 : 32)) : scene.elapsed < 32;
          const dodge = shooting && Math.sin(scene.elapsed * 7 + (engineer ? 0 : 1)) > 0.6;
          const opts = engineer ? { shirt: '#e18a28', pants: '#245475', hair: '#532a22', gender: 'm' } :
            { shirt: '#724783', pants: '#302c48', hair: '#b1a68b', gender: 'm' };
          if (falling) {
            g.save();
            g.translate(x, y - 6);
            g.rotate((scene.elapsed - 42) * 5);
            drawHuman(g, 0, 0, [1, 1, 1], opts.gender, opts);
            drawStains(g, 0, 0, inc.stains);
            g.restore();
            px(g, x - 5, y - 28, 10, 7, '#3c4652');
            px(g, x - 4, y - 27, 8, 2, '#a4b2b8');
            for (let i = 0; i < 3; i++) px(g, x - 5 + i * 4, y - 15 - (Math.floor(t * 15) + i * 4) % 12, 1, 5, '#a9d8e9');
          } else {
            const bob = fighting ? (Math.floor(t * 9 + (engineer ? 0 : 1)) % 2 ? 2 : -2) : 0;
            drawHuman(g, x + bob, y + (dodge ? 3 : 0), [1, 1, 1], opts.gender,
              { ...opts, walk: walking ? t * 24 : 0, working: fighting, time: t });
            if (shooting) {
              const dir = engineer ? -1 : 1;
              const shot = (scene.elapsed * 2 + (engineer ? 0 : 0.5)) % 1;
              const other = s.incidents.find((actor) => actor.id === (engineer ? scene.saboteur : scene.engineer));
              px(g, x + (dir < 0 ? -8 : 3), y - 8, 5, 2, '#d6a77b');
              px(g, x + (dir < 0 ? -10 : 8), y - 9, 3, 2, '#343944');
              if (other) {
                const bulletX = x + (other.x - x) * shot;
                px(g, bulletX, y - 9, 4, 1, '#fff19b');
                if (shot < 0.15) px(g, x + (dir < 0 ? -13 : 11), y - 10, 3, 3, '#ffb357');
              }
            }
          }
          break;
        }
        case 'santa':
        case 'grinch':
          if (inc.type === 'grinch' && s.cryingChildren.some((c) => c.state === 'scuffling' && c.scuffleGrinch === inc.id)) {
            drawHolidayCharacter(g, inc.type, x + (Math.floor(t * 10) % 2 ? 2 : -2), y, t, { ...inc, mode: 'scuffling' });
          } else drawHolidayCharacter(g, inc.type, x, y, t, inc);
          if (inc.type === 'santa' && inc.santaMeal?.phase === 'eating' && canteenSeated(inc)) {
            px(g, x + 5, y - 10, 5, 2, '#e6d4ac');
            text(g, 'YUM', x + 7, y - 19, '#e3e7ad');
          }
          break;
        case 'petcorpse':
          if (inc.animal === 'cat') {
            g.save();
            g.translate(x, y - 3);
            g.rotate(Math.PI / 2);
            drawCat(g, 0, 0, 0);
            g.restore();
          } else if (C.PERSON_KINDS[inc.animal]?.animal) {
            drawPerson(g, { kind: inc.animal, x, face: 1, blastDead: true }, y, 0);
          }
          text(g, 'PET', x - 5, y - 16, '#b7dfd8');
          break;
        case 'corpse':
          if (inc.visitorDeath && inc.escortedBy) {
            px(g, x - 9, y - 5, 18, 5, '#c7ced0');
            px(g, x - 7, y - 6, 14, 1, '#e8eded');
            px(g, x - 6, y - 3, 12, 1, '#858f92');
          } else if (inc.visitorDeath) {
            drawHuman(g, x, y, [1, 1, 2], 'm', { lying: true, shirt: '#555866', pants: '#383844' });
          } else if (inc.victim === 'Perveesaurus') {
            drawPerveesaurus(g, { state: 'dead', fallen: true }, t, x, y, 1);
          } else if (inc.victim === 'Doodlosaur') {
            drawDoodlosaur(g, { state: 'dead', fallen: true }, t, x, y, 1);
          } else if (inc.victim === 'Suckodoodler') {
            drawAlien(g, { type: 'suckodoodler', state: 'dead', fallen: true, x, floor: inc.floor }, t, s);
          } else if (inc.victim === 'Curvinox' || inc.victim === 'Scoorvol') {
            const furry = inc.victim === 'Scoorvol';
            px(g, x - 9, y - 4, 16, 4, furry ? '#4a2f66' : '#1f4a2a');
            px(g, x - 8, y - 4, 14, 3, furry ? '#8a5bbf' : '#2d6a3a');
            px(g, x + 6, y - 5, 4, 4, furry ? '#8a5bbf' : '#2d6a3a');
            px(g, x + 7, y - 4, 1, 1, '#000');
            px(g, x - 3, y - 2, 1, 1, '#000');
          } else drawHuman(g, x, y, [1, 1, 2], 'm', { lying: true, shirt: '#555866', pants: '#383844' });
          if (inc.sceneSecured) {
            px(g, x - 20, y - 12, 2, 12, '#5e6060');
            px(g, x + 19, y - 12, 2, 12, '#5e6060');
            px(g, x - 19, y - 11, 38, 3, '#ffdc33');
            for (let stripe = 0; stripe < 6; stripe++) px(g, x - 17 + stripe * 6, y - 11, 2, 3, '#292929');
          }
          if (inc.age >= T.corpseRotSeconds && !inc.escortedBy) {
            for (let i = 0; i < 3; i++) {
              const flyX = x + Math.round(Math.sin(t * 9 + i * 2) * 9);
              const flyY = y - 6 - i * 3 + Math.round(Math.cos(t * 7 + i) * 2);
              px(g, flyX, flyY, 2, 1, '#c8cbb0');
              px(g, flyX, flyY + 1, 1, 1, '#111');
              px(g, x - 4 + i * 4, y - 5 - (Math.floor(t * 3) + i) % 6, 1, 3, '#6b9155');
            }
          }
          break;
        case 'mess':
          if (inc.kind === 'graffiti') {
            px(g, x - 14, y - 18, 28, 12, '#7b287b');
            text(g, inc.tag || 'YO!', x - 12, y - 16, '#6ff0b2');
          } else if (inc.kind === 'blood stain') {
            px(g, x - 8, y - 2, 15, 2, '#841d30');
            px(g, x - 5, y - 3, 10, 2, '#b72b41');
            px(g, x + 7, y - 4, 2, 2, '#841d30');
            px(g, x - 10, y - 3, 1, 1, '#b72b41');
            px(g, x - 2, y - 3, 3, 1, '#e26774');
          } else if (inc.kind === 'dirty toilet') {
            px(g, x - 6, y - 2, 12, 2, '#73734b');
            if (inc.dirt.poo > 50) {
              px(g, x - 6, y - 6, 5, 4, '#795239');
              px(g, x - 3, y - 8, 3, 3, '#a57a4d');
            }
            if (inc.dirt.pee >= 50) px(g, x + 1, y - 2, 7, 2, '#fdd835');
            if (inc.dirt.vomit >= 50) {
              px(g, x - 5, y - 4, 8, 2, '#91a34e');
              px(g, x - 3, y - 5, 5, 1, '#b7ba65');
            }
          } else if (inc.foul) {
            const pee = /pee/.test(inc.kind);
            const poo = /poo/.test(inc.kind);
            px(g, x - 5, y - 2, 10, 2, pee ? '#fdd835' : poo ? '#795239' : '#91a34e');
            px(g, x - 2, y - 3, 5, 1, pee ? '#ffec80' : poo ? '#a57a4d' : '#b7ba65');
          } else if (inc.kind === 'poo skidmarks') {
            px(g, x - 6, y - 2, 5, 2, '#795239');
            px(g, x + 1, y - 2, 5, 2, '#795239');
          } else if (inc.animal) {
            if (/pee/.test(inc.kind)) px(g, x - 5, y - 1, 10, 1, '#fdd835');
            else {
              px(g, x - 2, y - 2, 4, 2, '#6d4c41');
              px(g, x - 1, y - 3, 2, 1, '#6d4c41');
              if (/feather/.test(inc.kind)) {
                px(g, x + 4, y - 1, 2, 1, '#fff');
                px(g, x - 6, y - 2, 1, 1, '#fff');
              }
            }
          } else px(g, x - 5, y - 1, 10, 1, inc.spooky ? '#4caf50' : '#8d6e63');
          break;
        case 'toiletjam':
          px(g, x - 7, y - 15, 15, 15, '#70443c');
          for (let stripe = 0; stripe < 3; stripe++) px(g, x - 7 + stripe * 5, y - 10, 3, 3, '#edc752');
          px(g, x - 9, y - 1, 19, 1, '#8a9e49');
          text(g, 'JAM', x - 5, y - 22, Math.floor(t * 3) % 2 ? '#ffb74d' : '#ff7777');
          break;
        case 'fire': {
          if (inc.source === 'explosion') {
            const height = 4 + Math.floor(t * 8) % 3;
            px(g, x - 2, y - height, 4, height, '#e96c24');
            px(g, x - 1, y - height + 2, 2, height - 2, '#ffdb78');
            if (inc.foamT > 0) px(g, x - 3, y - 2, 6, 2, '#f4fbff');
            break;
          }
          const radius = KOE.sim.fireRadius(inc);
          for (let i = 0; i < Math.ceil(radius / 2); i++) {
            const height = 5 + inc.intensity * 3 + (Math.floor(t * 10) + i * 3) % 8;
            px(g, x - radius + i * 4, y - height, 4, height, '#e96c24');
            px(g, x - radius + 1 + i * 4, y - Math.max(3, height - 4), 2, Math.max(3, height - 4), '#ffdb78');
          }
          g.globalAlpha = 0.35;
          for (let i = 0; i < inc.intensity * 4; i++) {
            const rise = (Math.floor(t * 12) + i * 5) % 24;
            px(g, x - radius + (i * 13) % (radius * 2) + Math.round(Math.sin(t + i) * 4), y - 10 - rise, 8, 4, '#55515c');
          }
          g.globalAlpha = 1;
          for (let i = 0; i < inc.intensity * 2; i++) px(g, x - radius + (i * 17) % (radius * 2), y - 10 - (Math.floor(t * 18) + i * 3) % 16, 1, 2, '#ffd600');
          for (let i = 0; i < inc.intensity * 4; i++) {
            const rise = (Math.floor(t * 24) + i * 7) % 30;
            px(g, x - radius + (i * 23 + Math.floor(t * 3)) % (radius * 2), y - 13 - rise, 1, 1, i % 2 ? '#fff5a8' : '#ff9e44');
          }
          if (inc.foamT > 0) {
            for (let i = 0; i < 12; i++) px(g, x - radius + i * radius / 6, y - 2 - (i + Math.floor(t * 8)) % 4, 3, 2, '#f4fbff');
          }
          break;
        }
        case 'scumbag': {
          const sway = Math.round(Math.sin(t * 3 + inc.id) * 1);
          drawBodilyPose(g, x, y, inc.bodilyT > 0, () => {
            const headY = drawHuman(g, x + sway, y, [2, 7, 5], 'm', {
              time: t, seed: inc.id,
              big: true, skin: '#c98e6b', shirt: '#6f3547', pants: '#292b3d',
              face: inc.face, profile: inc.mode === 'roaming' || inc.mode === 'stairs', stairs: inc.mode === 'stairs',
              hair: '#27232b', walk: inc.mode === 'stealing' ? 0 : t * 9,
            });
            px(g, x - 5 + sway, headY + 1, 10, 2, '#4c2938');
            px(g, x - 5 + sway, headY + 2, 2, 1, '#c98e6b');
            px(g, x + 4 + sway, y - 7, 3, 4, '#282b34');
            px(g, x + 5 + sway, y - 9, 2, 2, '#ad8051');
            if (inc.loot > 0) {
              px(g, x + 7 + sway, y - 8, 5, 5, '#8a633e');
              px(g, x + 8 + sway, y - 7, 3, 1, '#d6b36a');
              px(g, x + 9 + sway, y - 9, 1, 2, '#d6b36a');
            }
          });
          if (inc.bodilyT > 0 && !inc.escortedBy) drawBodilyAction(g, x, y, inc.face || 1, inc.bodilyKind, t, false);
          break;
        }
        case 'blobfish':
        case 'dick':
        case 'porkhead': {
          const woman = inc.type === 'blobfish';
          const pork = inc.type === 'porkhead';
          const face = inc.face || 1;
          const style = {
            time: t, seed: inc.id,
            big: !pork, shirt: pork ? '#365875' : woman ? '#263238' : '#1a1a1a', pants: pork ? '#25384d' : '#1a1a1a', skirt: '#263238',
            hair: pork ? '#533c2a' : woman ? '#f1d36d' : '#101017', tie: pork ? '#7898b3' : woman ? '#c62828' : '#ffd700',
            face, profile: !!inc.porkInspect || inc.mode === 'roaming' || inc.mode === 'stairs', stairs: inc.mode === 'stairs',
            walk: inc.mode === 'harassing' || inc.porkInspect || ['drinking', 'using'].includes(inc.routine) ||
              inc.routine === 'eating' && canteenSeated(inc) ? 0 : t * 7,
            sitting: inc.routine === 'eating' && canteenSeated(inc),
            angry: pork || inc.mode === 'harassing',
          };
          if (inc.porkInspect) {
            g.save();
            g.translate(x, y);
            g.scale(1, 0.65);
            drawHuman(g, 0, 0, [0, 0, 0], 'm', style);
            g.restore();
            const stage = Math.min(4, Math.floor(5 - inc.porkInspect.remaining));
            const phrase = ['sniff', 'sniff', 'lick', 'mmm', inc.porkInspect.vegan ? 'vegan' : 'non vegan'][stage];
            alienBubble(g, x, y - 22, KOE.locale ? KOE.locale.t(phrase) : phrase, '#365875');
          } else {
            const shake = inc.pooPotion?.phase === 'shake' ? Math.round(Math.sin(t * 35) * 3) : 0;
            drawHuman(g, x + shake, y, [0, 0, 0], woman ? 'f' : 'm',
              { ...style, walk: inc.pooPotion?.phase === 'flee' ? t * 24 : style.walk });
          }
          if (inc.routine === 'eating' && canteenSeated(inc)) {
            px(g, x + face * 5, y - 11, 5, 2, '#e6d4ac');
            text(g, 'YUM', x + face * 7, y - 19, '#e3e7ad');
          }
          if (!pork) px(g, x - face * 5, y - 8, 3, 5, woman ? '#ece8dc' : '#65452f');
          if (inc.routine === 'drinking') px(g, x + face * 4, y - 7, 2, 3, '#e8dcc5');
          if (woman) px(g, x - face * 5, y - 7, 2, 1, '#607d8b');
          if (inc.mode === 'harassing') {
            const gesture = Math.floor(t * 5) % 2;
            px(g, x + face * 4 - (face < 0 ? 5 : 0), y - 10 - gesture, 6, 2, '#efc39a');
            px(g, x + face * 10, y - 12 - gesture, 1, 3, '#efc39a');
            const bubbleX = x + face * 9 - (face < 0 ? 18 : 0);
            px(g, bubbleX, y - 28 - gesture, 19, 10, '#171717');
            px(g, bubbleX + 1, y - 27 - gesture, 17, 8, '#fff0d5');
            text(g, gesture ? 'BLA!' : '!!!', bubbleX + 2, y - 25 - gesture, '#b34028');
            const victim = s.people.find((p) => p.id === inc.target && p.floor === inc.floor && Math.abs(p.x - inc.x) <= 22);
            if (victim) {
              const distance = Math.abs(victim.x - inc.x);
              for (let i = 0; i < 3; i++) {
                const rayX = x + face * (11 + (Math.floor(t * 16) + i * 4) % 12);
                if (Math.abs(rayX - x) < distance - 4) px(g, rayX, y - 14 + i * 2, 2, 1, '#ffb74d');
              }
            }
          }
          if (inc.pooPotion?.phase === 'shake') text(g, 'SHAKING!', x - 12, y - 22, '#ffca80');
          if (inc.stains?.poo) {
            text(g, 'PHEW!', x - 9, y - 25, '#a5c85a');
            for (let puff = 0; puff < 3; puff++) {
              const sx = x - 5 + puff * 5 + (Math.floor(t * 4 + inc.id + puff) % 2);
              px(g, sx, y - 19 - (Math.floor(t * 3 + puff * 2) % 4), 2, 2, '#a5c85a');
            }
          }
          break;
        }
        case 'marauder': {
          const sway = Math.round(Math.sin(t * 1.2 + inc.id) * 1);
          const mx = x + sway;
          const skin = '#d9a77f';
          const gold = '#ffd54f';
          const headY = drawHuman(g, mx, y, [3, 5, 6], 'f', {
            time: t, seed: inc.id,
            big: true, skin, shirt: '#f7f7f2', skirt: '#c62828', hair: '#0b0b10',
            face: inc.face, profile: inc.mode === 'roaming' || inc.mode === 'stairs',
            stairs: inc.mode === 'stairs', walk: inc.mode === 'stealing' ? 0 : t * 8,
          });
          // wide white blouse
          px(g, mx - 7, y - 11, 14, 6, '#171c28');
          px(g, mx - 6, y - 10, 12, 4, '#f7f7f2');
          px(g, mx - 6, y - 10, 2, 4, '#ffffff');
          px(g, mx + 3, y - 9, 3, 3, '#d6d6cc');
          // big red skirt
          px(g, mx - 9, y - 7, 18, 6, '#171c28');
          px(g, mx - 8, y - 6, 16, 4, '#c62828');
          px(g, mx - 7, y - 6, 2, 4, '#e53935');
          px(g, mx + 1, y - 6, 1, 4, '#8e0000');
          px(g, mx + 5, y - 6, 1, 4, '#8e0000');
          // black hair and round face
          px(g, mx - 4, headY - 1, 8, 2, '#0b0b10');
          px(g, mx - 4, headY, 1, 6, '#0b0b10');
          px(g, mx + 3, headY, 1, 6, '#0b0b10');
          px(g, mx - 3, headY + 3, 6, 2, skin);
          if (inc.mode === 'roaming' || inc.mode === 'stairs') {
            const face = inc.face || 1;
            px(g, mx + face * 3 - (face < 0 ? 1 : 0), headY + 2, 2, 2, skin);
            px(g, mx + face * 2, headY + 1, 1, 1, '#171c28');
            px(g, mx + face * 3, headY + 4, 1, 1, '#b71c1c');
          } else px(g, mx - 1, headY + 3, 2, 1, '#b71c1c');
          // jewellery: earrings, necklace with pendant, bracelets and ring
          px(g, mx - 5, headY + 3, 1, 2, gold);
          px(g, mx + 4, headY + 3, 1, 2, gold);
          px(g, mx - 4, y - 11, 8, 1, gold);
          px(g, mx - 3, y - 10, 1, 1, gold);
          px(g, mx + 2, y - 10, 1, 1, gold);
          px(g, mx - 1, y - 10, 2, 2, '#ff1744');
          px(g, mx - 8, y - 7, 2, 1, gold);
          px(g, mx + 6, y - 7, 2, 1, gold);
          px(g, mx + 7, y - 6, 1, 1, '#80deea');
          px(g, mx - 6, y - 8, 1, 1, skin);
          px(g, mx + 5, y - 8, 1, 1, skin);
          px(g, mx + 8, y - 13, 4, 8, '#725b38');
          px(g, mx + 9, y - 15, 3, 3, '#ad8d58');
          if (inc.loot > 0) {
            px(g, mx + 11, y - 9, 6, 6, '#8a633e');
            px(g, mx + 12, y - 8, 4, 1, '#d6b36a');
            px(g, mx + 13, y - 10, 2, 2, '#d6b36a');
          }
          break;
        }        case 'daniel': {
          const stride = [0, 1, 0, -1][Math.floor(t * 7) % 4];
          const attack = inc.strikeT > 0;
          const strikeFace = inc.strikeFace || inc.face || 1;
          drawHuman(g, x, y - (attack ? 6 : 2), [0, 0, 0], 'm', {
            time: t, seed: inc.id, skin: '#f0c9a7', hair: '#e5c76b',
            shirt: '#2775bd', pants: '#17191f', walk: t * 9,
            face: inc.face, profile: !attack, stairs: inc.mode === 'stairs',
          });
          const offset = attack ? 4 : 0;
          px(g, x - 3, y - 8 - offset, 7, 5, '#17191f');
          px(g, x - 2, y - 7 - offset, 5, 3, '#394252');
          px(g, x, y - 6 - offset, 1, 3, '#17191f');
          px(g, x - 2, y - 4 - offset, 2, 1, '#69758a');
          px(g, x + 1, y - 4 - offset, 2, 1, '#69758a');
          px(g, x - 1 + stride, y - 3 - offset, 1, 1, '#f0c9a7');
          px(g, x + 1 - stride, y - 3 - offset, 1, 1, '#f0c9a7');
          px(g, x - 2 + stride, y - 2 - offset - (inc.mode === 'stairs' && stride > 0 ? 2 : 0), 2, 1, '#f0c9a7');
          px(g, x + 1 - stride, y - 2 - offset, 2, 1, '#f0c9a7');
          px(g, x - 2, y - 9 - offset, 1, 3, '#f0c9a7');
          px(g, x + 2, y - 9 - offset, 1, 3, '#f0c9a7');
          px(g, x - 1, y - 8 - offset, 3, 1, '#a3adbd');
          if (attack) {
            px(g, x - 6, y - 7, 4, 1, '#f0c9a7');
            px(g, x + 3, y - 8, 4, 1, '#f0c9a7');
            px(g, x + (strikeFace < 0 ? -7 : 3), y - 13, 5, 1, '#f0c9a7');
            px(g, x + (strikeFace < 0 ? -10 : 6), y - 8, 4, 1, '#f0c9a7');
          } else if (inc.highFiveT > 0) {
            const side = inc.highFiveFace || inc.face || 1;
            px(g, x + (side > 0 ? 3 : -7), y - 13, 4, 2, '#f0c9a7');
            px(g, x + (side > 0 ? 6 : -8), y - 16, 2, 4, '#f0c9a7');
          }
          break;
        }
        case 'injury':
          px(g, x - 6, y - 1, 12, 1, '#b71c1c');
          if (!s.crew.some((c) => c.id === inc.crewVictim && c.state === 'down' && c.floor === inc.floor && c.x === x)) {
            drawFalling(g, x, y, inc.age, () => drawHuman(g, 0, 0, [1, 1, 2], 'm', {}),
              () => drawHuman(g, x, y, [1, 1, 2], 'm', { lying: true }));
            drawKnockoutImpact(g, x, y, inc.age);
          }
          drawKnockoutStars(g, x, y, t);
          if (inc.personVictim !== undefined) {
            const victim = s.people.find((p) => p.id === inc.personVictim);
            if (victim) drawStains(g, x, y, victim.stains, !!C.PERSON_KINDS[victim.kind]?.animal, true);
          }
          break;
        case 'ghost': {
          const fighter = s.responders.find((r) => r.kind === 'ghostbusters' && r.phase === 'work' &&
            r.ghostFight === inc.id && r.inc === inc.id && r.floor === inc.floor);
          if (fighter) {
            const progress = Math.min(1, fighter.work / 4);
            const targetX = fighter.x + 5;
            const ghostX = x + (targetX - x) * progress * 0.8;
            const scale = 1 - progress * 0.75;
             const centerY = y - 10 - 7 * progress;
             const radius = 8 + Math.round(2 * Math.sin(t * 7));
             for (let i = 0; i < 6; i++) {
               const angle = t * 5 + i * Math.PI / 3;
               const sparkX = Math.round(ghostX + Math.cos(angle) * radius);
               const sparkY = Math.round(centerY + Math.sin(angle) * (radius * 0.65));
               px(g, sparkX - 1, sparkY, 3, 1, i % 2 ? '#80deea' : '#f5bcff');
               px(g, sparkX, sparkY - 1, 1, 3, '#fff8ff');
             }
            g.save();
            g.translate(ghostX, y - 7 * progress);
            g.scale(scale, scale);
            drawGhost(g, 0, 0, t, 0.75, inc.tier, inc.haunting, inc);
            g.restore();
          } else {
            drawGhost(g, x, y, t, 0.75, inc.tier, inc.haunting, inc);
            drawGhostAttack(g, inc, x, y, t);
          }
          break;
        }
        case 'shadow':
          drawShadow(g, x, y, t);
          break;
        case 'intruder':
          drawHuman(g, x, y, [0, 0, 0], 'm', { time: t, seed: inc.id, shirt: '#111', pants: '#111', skin: '#111', walk: inc.paused ? 0 : t * 20 });
          px(g, x - 1, y - 9, 3, 1, '#fff');
          break;
        case 'robber':
          drawHuman(g, x, y, [0, 0, 0], 'm', { time: t, seed: inc.id, shirt: Math.floor(t * 2) % 2 ? '#111' : '#eee', pants: '#111', cap: '#111' });
          px(g, x + 2, y - 6, 4, 4, '#9e7c4a');
          text(g, '$', x + 3, y - 12, '#ffd700');
          break;
        case 'cat':
          if (inc.blastKoT > 0) {
            g.save();
            g.translate(x, y - 3);
            g.rotate(Math.PI / 2);
            drawCat(g, 0, 0, 0);
            g.restore();
            drawKnockoutStars(g, x, y - 9, t);
          } else drawCat(g, x, y, t, inc.face, inc.mode === 'stairs');
          break;
        case 'bum':
          drawHuman(g, x, y, [1, 4, 7], 'm', { time: t, seed: inc.id, shirt: '#6d5a3a', pants: '#4e4232',
            sitting: inc.bumShower?.phase === 'eating' && canteenSeated(inc),
            walk: inc.bumShower?.phase === 'eating' && canteenSeated(inc) ? 0 : t * 10 });
          if (inc.bumShower?.phase === 'eating' && canteenSeated(inc)) text(g, 'YUM', x - 4, y - 22, '#e3e7ad');
          if (inc.stains?.poo) {
            drawStains(g, x, y, inc.stains);
            px(g, x + 2, y - 5 + Math.floor(t * 5) % 4, 2, 2, '#795239');
          }
          px(g, x - 1, y - 8, 3, 2, '#9e9e9e');
          if (Math.floor(t * 3) % 2) {
            px(g, x - 4, y - 16, 1, 3, '#9ccc65');
            px(g, x + 4, y - 17, 1, 3, '#9ccc65');
          }
          break;
        case 'disruptor': {
          const sway = Math.round(Math.sin(t * 2));
          drawBodilyPose(g, x, y, inc.bodilyT > 0 && !inc.escortedBy, () => {
            const headY = drawHuman(g, x + sway, y, [1, 4, 7], 'm', { time: t, seed: inc.id, big: true, angry: true,
              skin: '#deb18b', shirt: '#6d5a3a', pants: '#41394c', face: inc.face,
              profile: inc.mode === 'roaming' || inc.mode === 'stairs', stairs: inc.mode === 'stairs',
              walk: inc.mode === 'stairs' ? t * 20 + inc.id : inc.mode === 'roaming' ? inc.x : 0 });
            px(g, x - 1 + sway, headY - 1, 3, 1, '#deb18b');
            px(g, x + 4 + sway, y - 6, 2, 5, '#62884f');
            px(g, x + 4 + sway, y - 8, 1, 2, '#a5bf84');
          });
          for (let i = 0; i < 3; i++) px(g, x - 8 + i * 7, y - 13 - (Math.floor(t * 4) + i) % 5, 1, 2, '#a8bd59');
          if (inc.bodilyT > 0 && !inc.escortedBy) drawBodilyAction(g, x, y, inc.face || 1, inc.bodilyKind, t, false);
          break;
        }
        case 'overheat':
          for (let i = 0; i < 6; i++) px(g, x - 6 + i * 2, y - 18 - ((Math.floor(t * 10) + i * 3) % 4), 1, 3, i % 2 ? '#ff6d00' : '#ffd600');
          break;
        default:
      }
      if (!(inc.type === 'towerSaboteur' && s.towerEncounter?.elapsed >= 42)) {
        drawStains(g, x, y, inc.stains, inc.type === 'cat', inc.type === 'corpse');
      }
      if (inc.dumpDone) {
        px(g, x - 5, y - 5, 10, 4, '#704328');
        px(g, x - 3, y - 7, 5, 3, '#986038');
        for (let i = 0; i < 3; i++) px(g, x - 7 + i * 6, y - 10 - (Math.floor(t * 4) + i * 3) % 8, 2, 3, '#9aaf58');
        if (inc.dumpSplashT > 0) {
          const spread = Math.round((1 - inc.dumpSplashT) * 12);
          for (let i = 0; i < 4; i++) px(g, x + (i % 2 ? spread : -spread), y - 4 - i * 2, 2, 2, '#986038');
        }
      }
      if (inc.peeDone) {
        px(g, x - 5, y - 3, 10, 3, '#c7b64c');
        px(g, x - 3, y - 6, 6, 2, '#e2d46c');
        if (inc.peeSplashT > 0) {
          const spread = Math.round((1 - inc.peeSplashT) * 12);
          for (let i = 0; i < 4; i++) px(g, x + (i % 2 ? spread : -spread), y - 4 - i * 2, 2, 2, '#d8c75b');
        }
      }
    }

    function drawIncidentTop(g, s, inc, t) {
      if (inc.hidden || inc.escortedBy || inc.lift?.phase === 'riding' || inc.type === 'roofdamage' || inc.type === 'rat') return;
      if (inc.type === 'santa' && inc.santaWcT > 0 && !(inc.knockoutT > 0)) return;
      if (inc.type === 'grinch' || inc.type === 'towerEngineer' || inc.type === 'towerSaboteur') return;
      const def = C.INCIDENTS[inc.type];
      if (inc.type === 'bastard' && inc.bastard.index === 0 && s.bastardWave?.phase === 'rappel') {
        const hx = 340, hy = 17 + Math.round(Math.sin(t * 3) * 1.5);
        const rotor = Math.abs(Math.sin(t * 75) * 50);
        px(g, hx - 28, hy - 10, 53, 18, '#101721');
        px(g, hx - 23, hy - 13, 39, 3, '#364554');
        px(g, hx - 29, hy - 4, 58, 12, '#202c39');
        px(g, hx + 16, hy - 7, 12, 8, '#6ca2ba');
        px(g, hx - 11, hy - 6, 17, 12, '#10151e');
        px(g, hx - 10, hy - 5, 14, 5, '#4a7186');
        px(g, hx - 55, hy - 1, 28, 4, '#273746');
        px(g, hx - 58, hy - 12, 5, 16, '#263342');
        px(g, hx - 63, hy - 5, 15, 2, '#8d9aa5');
        px(g, hx - 8, hy - 19, 4, 7, '#626e79');
        px(g, hx - rotor, hy - 20, rotor * 2, 2, '#a5b2bd');
        px(g, hx - 21, hy + 8, 3, 4, '#75818e');
        px(g, hx + 15, hy + 8, 3, 4, '#75818e');
        px(g, hx - 27, hy + 12, 52, 2, '#9ba6af');
        px(g, hx - 2, hy + 4, 1, 11, '#b8c2c9');
        px(g, hx + 4, hy + 4, 1, 11, '#b8c2c9');
        px(g, hx - 2, hy + 15, 1, 4, '#d5a276');
        px(g, hx + 4, hy + 15, 1, 4, '#d5a276');
      }
      const harasser = ['blobfish', 'dick', 'porkhead', 'santa'].includes(inc.type);
      let x = inc.x;
      let y = feetY(inc.floor) - 22;
      if (inc.type === 'santa') {
        x += x > C.WORLD_W - 35 ? -16 : 16;
        y = feetY(inc.floor) - 14;
      }
      if (inc.type === 'ghost') y = feetY(inc.floor) - C.GHOST_TIERS[inc.tier].height - 15;
      if (inc.mode === 'stairs') {
        const dir = inc.targetFloor >= inc.floor ? 1 : -1;
        y -= Math.round(Math.min(1, (inc.stairsT || 0) / T.stairsSecondsPerFloor) * FH * dir);
        x = 8;
      } else if ((inc.type === 'scumbag' || inc.type === 'marauder') && inc.mode === 'stealing') {
        x += (inc.roomSide || 1) * 11;
      }
      if (inc.type === 'trapped' || inc.type === 'possessed' || inc.type === 'malfunction' || (inc.type === 'roaches' && inc.elev)) {
        const e = s.elevators.find((k) => k.id === inc.elev);
        if (e) {
          x = C.SHAFT_X0 + e.idx * C.SHAFT_W + 12;
          y = cabTop(e.pos) - 12;
        }
      }
      const bob = Math.round(Math.sin(t * 4 + inc.id) * 1.5);
      const pulse = inc.timer !== null && inc.timer < 20 && Math.floor(t * 6) % 2;
      if (pulse) px(g, x - 6, y - 6 + bob, 12, 12, '#ff1744');
      const iconX = inc.type === 'marauder' ? x + 14 : x;
      g.drawImage(emoji(def.icon, 10), Math.round(iconX - 5), Math.round(y - 5 + bob));
      if (inc.type === 'ghost') text(g, 'T' + inc.tier, x + 7, y - 2, C.GHOST_TIERS[inc.tier].color);
      if (inc.type === 'bastard') {
        const labelW = textW(inc.bastard.name);
        const labelX = x + labelW + 14 < C.WORLD_W ? x + 12 : Math.max(2, x - labelW - 12);
        text(g, inc.bastard.name, labelX, y - 1 + bob, '#ffcf7a');
        bar(g, labelX, y + 7, Math.min(36, labelW), inc.hp / KOE.sim.bastardMaxHp(inc), '#e34b43');
        if (inc.bastard.sayT > 0 && inc.bastard.say) {
          alienBubble(g, x, feetY(inc.floor) - 36, KOE.locale ? KOE.locale.t(inc.bastard.say) : inc.bastard.say, '#6d2532');
        }
      }
      // deadline loading bar (drains) and work progress bar (fills)
      if (inc.timer !== null && def.deadline) bar(g, x - 7, y + 7, 14, inc.timer / (def.deadline * (inc.timerMax ? 1 : 1)), inc.paused ? '#90a4ae' : '#ff5252', '#3a0000');
      if (def.work > 0 && inc.progress > 0 && !harasser && inc.type !== 'daniel') bar(g, x - 7, y + 11, 14, inc.progress / def.work, '#4caf50', '#0a2a0a');
      if (inc.type === 'trapped') bar(g, x - 7, y + 7, 14, 1 - Math.min(1, inc.trappedT / T.trappedFaintAfter), '#ff9800', '#3a1a00');
      if (inc.type === 'daniel') {
        text(g, 'DANIEL S.', x + 10 < C.WORLD_W - 45 ? x + 10 : x - 48, y - 1 + bob, '#a9d8ff');
        bar(g, x - 9, y - 17, 18, inc.stamina / 100, '#ef5350', '#321515');
        if (inc.progress > 0) bar(g, x - 9, y - 13, 18, inc.progress / def.work, '#4caf50', '#0a2a0a');
      }
      if (inc.type === 'scumbag' || inc.type === 'marauder') {
        if (inc.mode === 'stealing') {
          if (inc.type !== 'marauder') text(g, KOE.locale.t('THEFT'), x - 10, y - 13 + bob, '#ffd54f');
          if (inc.theftT > 0) bar(g, x - 8, inc.type === 'marauder' ? y - 1 : y + 14, 16, Math.min(1, inc.theftT / 3), '#ffca28', '#463716');
        }
        if (inc.type === 'marauder' && Number.isFinite(inc.stamina)) {
          bar(g, x - 9, y + 3, 18, Math.max(0, inc.stamina / 100), '#ef5350', '#321515');
        }
      }
      if (harasser) {
        const labelW = Math.max(18, textW(def.name));
        const labelX = x + labelW + 14 < C.WORLD_W ? x + 12 : Math.max(2, x - labelW - 12);
        text(g, def.name, labelX, y - 1 + bob, '#ffd180');
        if (inc.type === 'santa') {
          const santaX = inc.mode === 'stairs' ? 8 : inc.x;
          const santaFeet = y + 14;
          const treeCount = s.furniture.filter((item) => item.kind === 'tree').length;
          bar(g, santaX - 8, santaFeet - 21, 16, treeCount ? inc.visitedTrees.length / treeCount : 1, '#ffb74d', '#382615');
        } else {
          const visitLeft = inc.type === 'porkhead' ?
            Math.max(0, 1 - s.minutes / ((T.porkDepartureHour - T.shiftStartHour) * 60)) :
            inc.departureMinute === undefined ? 1 - inc.age / T.harasserVisitSeconds :
              Math.max(0, 1 - s.minutes / inc.departureMinute);
          bar(g, labelX, y + 7, 16, visitLeft, '#ffb74d', '#382615');
        }
        if (inc.progress > 0) bar(g, labelX, y + 11, 16, inc.progress / def.work, '#4caf50', '#0a2a0a');
      }
      if (inc.responder !== null) {
        const r = s.responders.find((k) => k.id === inc.responder);
        if (r) g.drawImage(emoji(C.SERVICES[r.kind].icon, 8), Math.round(x + 6), Math.round(y - 8));
      }
    }

    function drawResponder(g, s, r, t) {
      if (r.state === 'riding') return;
      if (r.phase === 'arriving' || r.phase === 'standby' || r.phase === 'departing') return;
      const y = feetY(r.state === 'stairs' ? r.floor + r.stairsT / T.stairsSecondsPerFloor * r.stairsDir : r.floor);
      const style = {
        rescue: { shirt: '#d84315', pants: '#3e2723', cap: '#ffd600' },
        ambulance: { shirt: '#fafafa', pants: '#c62828', cap: '#fafafa' },
        police: { shirt: '#1a237e', pants: '#0d1442', cap: '#1a237e' },
        exorcist: { shirt: '#111', pants: '#111', tie: '#fff' },
        coroner: { shirt: '#67677c', pants: '#30303b', cap: '#67677c' },
        morguepatrol: { shirt: '#67677c', pants: '#30303b', cap: '#b4bec6' },
        petCoroner: { shirt: '#408d91', pants: '#233f49', cap: '#b7dfd8' },
        firebrigade: { shirt: '#ff6d00', pants: '#3e2723', cap: '#ffd600' },
        buildingrepair: { shirt: '#e6b450', pants: '#455a64', cap: '#ffeb3b' },
        ghostbusters: { shirt: '#c6b58a', pants: '#6b613f', cap: '#80deea' },
        vending: { shirt: '#317d75', pants: '#314b56', cap: '#80cbc4' },
        vendingrepair: { shirt: '#317d75', pants: '#314b56', cap: '#80cbc4' },
        cleaning: { shirt: '#63a699', pants: '#314b56', cap: '#d8efe8' },
        bugpatrol: { shirt: '#b8d5a1', pants: '#314b36', cap: '#d8efe8' },
        rodentcontrol: { shirt: '#927a5e', pants: '#493b2c', cap: '#e5d5b8' },
        elevatorTuning: { shirt: '#ef6c00', pants: '#37474f', cap: '#ffca28' },
      }[r.kind];
      if (r.phase === 'knockedOut') {
        const age = T.danielKnockoutSeconds - r.knockoutT;
        drawFalling(g, r.x, y, age,
          () => drawHuman(g, 0, 0, [r.id % 4, 0, 0], 'm', style),
          () => drawHuman(g, r.x, y, [r.id % 4, 0, 0], 'm', { ...style, lying: true }));
        drawKnockoutImpact(g, r.x, y, age);
        drawKnockoutStars(g, r.x, y, t);
        text(g, 'KO', r.x - 3, y - 14, '#ffca80');
        return;
      }
      if (r.kind === 'ghostbusters' && r.phase === 'work') {
        const ghost = s.incidents.find((inc) => inc.id === r.inc && inc.id === r.ghostFight);
        if (ghost && ghost.floor === r.floor) {
          const progress = Math.min(1, r.work / 4);
          g.strokeStyle = Math.floor(t * 8) % 2 ? '#80deea' : '#f5bcff';
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(r.x + 5, y - 8);
          g.lineTo(ghost.x + (r.x + 5 - ghost.x) * progress * 0.8, y - 12);
          g.stroke();
          const endX = ghost.x + (r.x + 5 - ghost.x) * progress * 0.8;
          for (let i = 0; i < 4; i++) {
            const along = ((t * 2 + i / 4) % 1);
            const sparkX = r.x + 5 + (endX - r.x - 5) * along;
            const sparkY = y - 8 - along * 4 + Math.sin(t * 12 + i * 2) * 2;
            px(g, sparkX, sparkY, 2, 2, i % 2 ? '#80deea' : '#fff8ff');
          }
        }
      }
      drawHuman(g, r.x, y, [r.id % 4, 0, 0], r.id % 2 ? 'm' : 'f', Object.assign({ big: true, time: t, seed: r.id,
        face: r.face, profile: r.state === 'walk' || r.state === 'stairs',
        stairs: r.state === 'stairs',
        walk: r.terror?.fleeing ? r.x : r.state === 'stairs' ? t * 20 : r.state === 'walk' ? r.x : 0 }, style));
      if (r.kind === 'bugpatrol') {
        px(g, r.x - 5, y - 14, 4, 8, '#507d45');
        px(g, r.x + 5, y - 9, 5, 2, '#c8d6bd');
        if (r.phase === 'work') {
          const target = s.incidents.find((inc) => inc.id === r.inc);
          const direction = target && target.x < r.x ? -1 : 1;
          g.save();
          g.globalAlpha = 0.35;
          for (let i = 0; i < 10; i++) {
            const distance = (t * 14 + i * 3) % 28;
            px(g, r.x + direction * distance, y - 10 + Math.sin(t * 5 + i) * 4,
              4 + i % 4, 3 + i % 3, '#83c957');
          }
          g.restore();
          bar(g, r.x - 7, y - 24, 14, r.work / 4, '#83c957', '#20351a');
        }
      }
      if (r.terror) {
        if (r.terror.kind === 'panic') drawPanicArms(g, r.x, y, t, r.id);
        text(g, '!!', r.x - 3, y - 25, '#ff5252');
      }
      if (r.vomitT > 0) drawVomit(g, r.x, y, r.face || 1, t);
      if (r.bodilyT > 0) drawBodilyAction(g, r.x, y, r.face || 1, r.bodilyKind, t, false);
      if (r.kind === 'vending' && r.phase === 'work') bar(g, r.x - 7, y - 24, 14, r.work / 5, '#4caf50', '#0a2a0a');
      if (r.kind === 'cleaning' && r.phase === 'work') bar(g, r.x - 7, y - 24, 14, r.work / 4, '#4caf50', '#0a2a0a');
      if (r.kind === 'elevatorTuning' && r.phase === 'work') {
        px(g, r.x - 5, y - 11, 2, 5, '#b0bec5');
        px(g, r.x + 3, y - 11, 2, 5, '#b0bec5');
        bar(g, r.x - 7, y - 24, 14, r.work / C.ELEVATOR_TUNING_SECONDS, '#ffca28', '#3b2c12');
      }
      if (r.kind === 'firebrigade') {
        px(g, r.x + 5, y - 10, 2, 1, '#cfd8dc');
        px(g, r.x + 7, y - 10, 2, 1, '#ffd54f');
        const target = s.incidents.find((inc) => inc.id === r.inc);
        if (r.phase === 'work' && target) {
          drawFoamSpray(g, r.x, target.x, y, t);
          bar(g, r.x - 8, y - 26, 16, r.work / C.EXTINGUISH_SECONDS, '#50c8df');
        }
      }
      if (r.kind === 'petCoroner') {
        px(g, r.x + 5, y - 8, 7, 6, '#accbc7');
        px(g, r.x + 7, y - 10, 3, 2, '#557b79');
        px(g, r.x + 7, y - 6, 3, 2, '#408d91');
      }
      if (r.kind === 'police' && Math.floor(t * 6) % 2) px(g, r.x - 1, y - 18, 3, 1, Math.floor(t * 3) % 2 ? '#2962ff' : '#ff1744');
      if (r.kind === 'police' && r.phase === 'work') bar(g, r.x - 7, y - 24, 14, r.work / T.policeCatchSeconds, '#4caf50', '#0a2a0a');
      if (r.kind === 'police' && r.phase === 'work' &&
          s.incidents.some((inc) => inc.id === r.inc && inc.type === 'grinch' && !(inc.knockoutT > 0))) {
        const flash = Math.floor(t * 8) % 2;
        px(g, r.x + 5, y - 13, 5 + flash * 2, 2, '#fff17a');
        px(g, r.x + 7, y - 15, 2, 6, '#ff8b56');
        text(g, 'POW!', r.x + 9, y - 20, '#ffef80');
        drawScuffle(g, r.x + 7, y, t);
      }
      if (r.phase === 'escort' && !['fall', 'retrieve'].includes(r.porkDrop?.stage)) {
        px(g, r.dragging ? r.x - (r.face || 1) * 7 : r.x + 3, y - (r.dragging ? 3 : 7), 7, 1, '#b0bec5');
        text(g, r.porkDrop?.stage === 'roof' ? 'TOP' : 'B2', r.x - 2, y - 25, '#90caf9');
      }
      if (r.kind === 'ghostbusters') {
        px(g, r.x + 4, y - 10, 7, 8, '#d7bd75');
        px(g, r.x + 5, y - 9, 5, 1, r.phase === 'box' ? C.GHOST_TIERS[r.boxTier].color : '#48535a');
        px(g, r.x + 6, y - 7, 1, 4, '#685639');
      }
      if (r.scared) text(g, '!!', r.x - 3, y - 25, '#ffca80');
    }

    function drawThought(g, s, p, t) {
      const kd = C.PERSON_KINDS[p.kind];
      if (kd && kd.animal) return;
      const x = Math.round(p.x);
      const y = feetY(p.floor) - 21;
      const working = p.staffId && p.state === 'visitorSpot';
      const profession = working ? p.staffId.split(':')[0] : null;
      const hour = KOE.sim.clockHour(s);
      const greeting = profession === 'receptionist' && p.floor === 0 && p.staffActivity === 'work' ?
        hour === 9 ? 'hello' : hour === 17 ? 'goodbye' : null : null;
      const stranded = !working && !p.elev;
      const label = greeting || (working ? KOE.locale?.t(p.staffActivity === 'coffee' ? 'Coffee' :
        C.STAFF_PROFESSIONS[profession].activity) || C.STAFF_PROFESSIONS[profession].activity :
        stranded ? '?!' : p.dest === 0 ? 'L' : String(p.dest));
      const wdt = textW(label) + 4;
      const v = p.patience / 100;
      const edge = stranded ? '#ff1744' : healthColor(v);
      px(g, x - wdt / 2 - 1, y - 1, wdt + 2, 9, edge);
      px(g, x - wdt / 2, y, wdt, 7, '#fff');
      px(g, x - 1, y + 8, 2, 1, '#fff');
      px(g, x, y + 10, 1, 1, '#fff');
      text(g, label, x - wdt / 2 + 2, y + 1, stranded ? '#d50000' : p.kind === 'ceo' ? '#b8860b' : p.kind === 'bigot' ? '#c62828' : '#111');
      if (p.kind === 'ceo') px(g, x + wdt / 2, y - 2, 2, 2, '#ffd700');
      if (p.kind === 'claustro') px(g, x - wdt / 2 - 2, y - 2, 2, 2, '#64b5f6');
      if (p.patience < 30) bar(g, x - 5, y - 4, 10, v, healthColor(v));
    }

    function drawCrewOverlay(g, s, c, i, t) {
      if (c.state === 'dead' || c.state === 'hidden' || c.state === 'hospital' || c.state === 'riding' || c.state === 'toilet') return;
      let y = feetY(c.floor);
      if (c.state === 'stairs') y -= Math.round((c.stairsT / T.stairsSecondsPerFloor) * FH * (c.stairsDir || 0));
      const x = Math.round(c.x);
      const selected = c.id === view.selected || (view.selectedExtra || []).includes(c.id);
      if (c.state === 'sleeping') {
        text(g, 'Z', x - 1, y - 22, selected ? '#ffeb3b' : '#c6e7ff');
        return;
      }
      if (i < 9) {
        px(g, x - 2, y - 22, 5, 7, selected ? '#ffeb3b' : '#000');
        text(g, String(i + 1), x - 1, y - 21, selected ? '#000' : '#ffeb3b');
      }
      if (selected) {
        const b = Math.floor(t * 4) % 2;
        px(g, x - 1, y - 27 - b, 3, 1, '#ffeb3b');
        px(g, x, y - 26 - b, 1, 1, '#ffeb3b');
        if (c.goal && (!c.goal.intent || c.goal.intent.type !== 'finishTransit')) {
          const gy = feetY(c.goal.floor);
          px(g, c.goal.x, gy - 8, 1, 8, '#fff');
          px(g, c.goal.x + 1, gy - 8, 4, 3, '#ffeb3b');
        }
      }
      if (c.hp < KOE.sim.crewMax(c)) bar(g, x - 6, y - 14 - 4, 12, c.hp / KOE.sim.crewMax(c), healthColor(c.hp / KOE.sim.crewMax(c)));
      const restocking = c.goal?.intent;
      if (restocking?.type === 'restockDispenser' && restocking.stage === 'working') {
        bar(g, x - 8, y - 32, 16, restocking.progress / C.RESTOCK_SECONDS, '#50c8df');
      }
      if (restocking?.type === 'use' && restocking.progress !== undefined && c.item?.type === 'extinguisher') {
        bar(g, x - 8, y - 32, 16, restocking.progress / C.EXTINGUISH_SECONDS, '#50c8df');
        const target = s.incidents.find((inc) => inc.id === restocking.inc);
        if (target) drawFoamSpray(g, x, target.x, y, t);
      }
      if (c.item) g.drawImage(emoji(C.ITEMS[c.item.type].icon, 7), x + 3, y - 17);
      if (c.buff > 0 && Math.floor(t * 8) % 2) px(g, x - 4, y - 3, 1, 1, '#ffeb3b');
    }

    return { canvas, view, resize, draw, setQuality, screenToWorld, worldToScreen, floorAt, focusFloor, focusCrew, focusElevator, focusGameOver, addFloat, addAnimalCatch, addCrossover, addScuffle, addSlap, addBlood, addAlienExplosion, addSlimeyReturn, clampView, feetY, alienLine, patrolLine };
  }

  KOE.render = { create, feetY, floorTop, cabTop, emoji };
})(typeof window !== 'undefined' ? window : globalThis);
