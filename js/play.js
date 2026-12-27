// Wayfinding, companion, quests, combat without killing. Shares live state with main.js through the object g.
import * as THREE from 'three';
import { V3, clamp, lerp, damp, smooth, angDiff } from './core.js';
import { height, path, PL, PLACE, streams, waterAt, nearest, X0, Z0, STEP, NX, NZ } from './terrain.js';
import { off } from './props.js';
import { PLACES } from './content.js';
import { DLG } from './talk.js';
const CN = PLACE.maha - PLACE.andi, $ = s => document.querySelector(s);
export const FOR = [[118, 2.4, 'stones'], [164, -2.6, 'fruit'], [218, 2.6, 'fruit'], [246, -2.4, 'stones'], [318, 2.5, 'stones'], [345, -2.6, 'resin'], [402, 2.7, 'fruit'], [446, -2.4, 'stones'], [528, -2.6, 'resin'], [586, 2.5, 'stones'], [630, -2.5, 'fruit'], [682, 2.6, 'fruit'], [745, 2.4, 'stones'], [815, -2.5, 'fruit'], [835, 2.6, 'resin'], [892, 2.4, 'stones'], [958, -2.6, 'resin'], [1012, -2.4, 'stones'], [1030, 2.5, 'fruit'], [PLACE.andi + (CN * .2 | 0), 1.8, 'stones'], [PLACE.andi + (CN * .45 | 0), -1.8, 'resin'], [PLACE.andi + (CN * .66 | 0), 1.8, 'stones']];
const LEADS = [[96, 'c1'], [160, 'c2'], [204, 'c3'], [258, 'c4'], [336, 'c5'], [404, 'c6'], [462, 'c7'], [352, 'c20'], [508, 'c8'], [540, 'c9'], [622, 'c10'], [690, 'c11'], [728, 'c17'], [818, 'c12'], [925, 'c18'], [968, 'c13'], [1006, 'c19'], [PLACE.andi + 14, 'c14'], [PLACE.andi + (CN * .5 | 0), 'c15'], [PLACE.maha - 14, 'c16']];
export function makePlay(g) { // g: { S, P, C, N, props, fauna, audio, scene, cam, tr, objective, gate, busy, act, tens, cine, clock, mode, set, ... } as live getters
  const { P, C, N, tr, toast } = g, BAG = off(394, -7), D = (a, b = P.pos) => Math.hypot(a.x - b.x, a.z - b.z), lamps = g.props.items.filter(i => i.id === 'lamp');
  const NEEDS = [[['හැරමිටිය', 'Staff'], () => g.S.stick], [['ගල්පටිය', 'Sling'], () => g.S.sling], [['දුන්න', 'Bow'], () => g.S.bow], [['පන්දම', 'Torch'], () => g.S.torchN], [['කෑම', 'Food'], () => g.S.flags.cook], [['වතුර', 'Water'], () => g.S.flags.well]];
  const quest = n => { if (n.dead) return false; const S = g.S, F = S.flags; return (n.id === 'guru' && !F.guru) || (n.id === 'cook' && !F.cook) || (n.id === 'torch' && !S.torchN) || (n.id === 'slinger' && !S.sling) || (n.id === 'hunter' && !S.bow) || (n.id === 'loser' && !F.lost) || (n.id === 'brother' && S.bag) || (n.id === 'thirsty' && !F.gave) || (n.id === 'amma' && !F.amma && F.ch1) || (n.id === 'sharer' && !F.pil3 && S.seen.includes('amba')); };

  // ------------------------------------------------ where to go next
  const GIV = { guru: ['නඩේ ගුරා', 'The guide'], cook: ['කෑම', 'Food'], torch: ['පන්දම', 'Torch'], slinger: ['ගල්පටිය', 'Sling'], hunter: ['දුන්න සහ ඊතල', 'Bow & arrows'] };
  function goal() {
    const S = g.S, F = S.flags, o = g.objective(), pt = (i, k) => ({ x: path[i].x, z: path[i].z, i, name: PLACES[k] ? tr([PLACES[k].si, PLACES[k].en]) : tr(k) }), it = k => { const a = g.props.items.find(i => i.id === k); return { x: a.x, z: a.z }; };
    if (o === 'free') return null;
    if (o === 'prep') { if (!F.guru) { const n = N.find(n => n.id === 'guru'); return { x: n.x, z: n.z, h: 2.15, name: tr(GIV.guru) }; } const L = N.filter(n => GIV[n.id] && quest(n)).map(n => ({ x: n.x, z: n.z, h: n.pose === 'squat' ? 1.45 : 2.15, name: tr(GIV[n.id]) })); if (!F.well) L.push({ x: 6.2, z: 20.7, h: 1.7, name: tr(['ළිඳ', 'The well']) }); return L.sort((a, b) => D(a) - D(b))[0] || null; }
    if (F.lost && !S.bag && !F.bagback && Math.abs(P.i - 394) < 38) return { x: BAG.x, z: BAG.z, h: 1.1, name: tr(['නැතිවුණු මල්ල', 'The lost bag']) };
    if (!F.slept1) { if (P.i < PLACE.pala - 6) return pt(PLACE.pala, 'pala'); if (P.i < PLACE.river - 4) return pt(PLACE.river + 6, ['ගඟ', 'The river']); const c = pt(PLACE.cave, 'lena'); return P.i < PLACE.cave - 9 ? c : { ...it('cave'), h: 1.8, name: c.name }; }
    if (!S.seen.includes('nili') && P.i < PLACE.nili) return pt(PLACE.nili, 'nili'); if (!F.washed) return pt(PLACE.seetha, 'seetha'); if (!F.thread) return P.i < PLACE.indi - 6 ? pt(PLACE.indi, 'indi') : { ...it('indi'), h: 2, name: tr([PLACES.indi.si, PLACES.indi.en]) };
    if (!F.slept2) { for (const k of ['dharma', 'gettam', 'hera']) if (!S.seen.includes(k) && P.i < PLACE[k] + 4) return pt(PLACE[k], k); return { ...it('amba'), h: 2, name: tr([PLACES.amba.si, PLACES.amba.en]) }; }
    const l = lamps.find(q => q.i > PLACE.andi && q.i > P.i - 3 && !F['L' + q.i]); if (l) return { x: l.x, z: l.z, i: l.i, h: 1.9, name: tr(['මඟ පහන', 'Wayside lamp']) };
    if (P.i < PLACE.maha - 2) return pt(PLACE.maha, 'maha'); if (g.chain.next() >= 0) { if (g.chain.on) return null; const o = g.chain.at(g.chain.next() ? PLACE.ahas + 5 : PLACE.maha + 7); return { x: o.x, z: o.z, h: 1.9, name: tr(['දම්වැල', 'The chain']) }; } if (P.i < PL - 12) return pt(PL - 4, 'summit'); return { x: g.props.S0.x, z: g.props.S0.z + 3, h: 2, name: tr(['🏁 අවසානය', '🏁 The end']) };
  }
  const c = $('#mini').getContext('2d'); let G1 = null, topo = null;
  function buildTopo() {
    const o = document.createElement('canvas'); o.width = NX; o.height = NZ;
    const k = o.getContext('2d'), im = k.createImageData(NX, NZ), d = im.data;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const x = X0 + i * STEP, z = Z0 - j * STEP, h = height(x, z);
      const hx = height(x + STEP, z) - height(x - STEP, z), hz = height(x, z + STEP) - height(x, z - STEP);
      const sh = clamp(.52 + (hx * -.62 + hz * -.52) * .13, .16, .95);
      const sl = clamp(Math.hypot(hx, hz) * .17, 0, 1);
      const ct = Math.abs(((h / 10) % 1 + 1) % 1 - .5) > .455 ? 11 : 0;
      const hi = smooth(45, 165, h), rk = smooth(.45, .85, sl);
      let r = lerp(40, 62, hi), gr = lerp(52, 68, hi), bl = lerp(43, 62, hi);
      r = lerp(r, 98, rk); gr = lerp(gr, 99, rk); bl = lerp(bl, 92, rk);
      const shade = .56 + sh * .68, p = (j * NX + i) * 4;
      d[p] = clamp(r * shade + ct, 16, 175);
      d[p + 1] = clamp(gr * shade + ct, 20, 178);
      d[p + 2] = clamp(bl * shade + ct, 18, 170);
      d[p + 3] = 255;
    }
    k.putImageData(im, 0, 0);
    return o;
  }
  function rrect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }
  function clampBox(dx, dy, hw, hh) {
    const t = Math.min(dx ? hw / Math.abs(dx) : 1e9, dy ? hh / Math.abs(dy) : 1e9);
    return t < 1 ? [dx * t, dy * t, true] : [dx, dy, false];
  }
  function radar() {
    if (!topo) topo = buildTopo();
    const W = 220, H = 146, bx = 3, by = 3, bw = 214, bh = 123, br = 11;
    const cx = bx + bw * .5, cy0 = by + bh * .58;
    const K = 1.15, sy = Math.sin(C.yaw), cy = Math.cos(C.yaw), px = P.pos.x, pz = P.pos.z, S = g.S;
    const M = (x, z) => { const a = x - px, b = z - pz; return [(-a * cy + b * sy) * K, -(a * sy + b * cy) * K]; };
    const inBox = (x, y, pad = 6) => Math.abs(x) < bw * .5 - pad && Math.abs(y - (by + bh * .5 - cy0)) < bh * .5 - pad;
    const mapY = by + bh * .5 - cy0;
    G1 = goal();

    c.setTransform(2, 0, 0, 2, 0, 0);
    c.clearRect(0, 0, W, H);

    // Outer dark housing behind radar + status strip
    c.fillStyle = 'rgba(8,10,12,.78)';
    rrect(c, bx - 2, by - 2, bw + 4, bh + 18, br + 2);
    c.fill();

    // Clipped radar terrain area
    c.save();
    rrect(c, bx, by, bw, bh, br);
    c.clip();
    c.fillStyle = '#1b221e';
    c.fillRect(bx, by, bw, bh);

    // Pre-baked dark GTA V topographic terrain layer aligned 1:1 with world
    c.save();
    c.transform(-cy * K * STEP, -sy * K * STEP, -sy * K * STEP, cy * K * STEP, cx, cy0);
    c.drawImage(topo, -(px - X0) / STEP, -(Z0 - pz) / STEP);
    c.restore();

    // Subtle tactical grid overlay
    c.strokeStyle = 'rgba(255,255,255,.04)';
    c.lineWidth = 1;
    c.beginPath();
    for (let x = bx + 36; x < bx + bw; x += 36) { c.moveTo(x, by); c.lineTo(x, by + bh); }
    for (let y = by + 31; y < by + bh; y += 31) { c.moveTo(bx, y); c.lineTo(bx + bw, y); }
    c.stroke();

    const line = (L, a, b, st) => { c.beginPath(); let on = false; for (let i = a; i <= b; i += st) { const q = L[i]; if (!q) continue; const [x, y] = M(q.x, q.z); on ? c.lineTo(cx + x, cy0 + y) : c.moveTo(cx + x, cy0 + y); on = true; } c.stroke(); };
    c.lineCap = c.lineJoin = 'round';

    // Rivers & streams (GTA V muted steel-teal water)
    for (const s of streams) {
      c.strokeStyle = '#18323e'; c.lineWidth = s.id === 'river' ? 11.5 : 6; line(s.line, 0, s.line.length - 1, 1);
      c.strokeStyle = '#367591'; c.lineWidth = s.id === 'river' ? 8.5 : 3.8; line(s.line, 0, s.line.length - 1, 1);
    }

    // Main trail road (dark casing + crisp pale slate road)
    const a0 = Math.max(0, P.i - 140), a1 = Math.min(PL, P.i + 140);
    c.strokeStyle = '#121518'; c.lineWidth = 8.4; line(path, a0, a1, 2);
    c.strokeStyle = '#8e9599'; c.lineWidth = 4.8; line(path, a0, a1, 2);
    c.strokeStyle = 'rgba(255,255,255,.22)'; c.lineWidth = 1.2; line(path, a0, a1, 2);

    // Rotated building footprints (real world orientation)
    for (const b of g.props.boxes) {
      const [x, y] = M(b.x, b.z);
      if (Math.hypot(x, y) > 165) continue;
      c.save();
      c.translate(cx + x, cy0 + y);
      c.rotate(-(b.ry || 0) + C.yaw);
      const w = Math.max(4, (b.hx || 1.6) * 2 * K), h = Math.max(4, (b.hz || 1.6) * 2 * K);
      c.fillStyle = '#4c5459';
      c.strokeStyle = '#15191d';
      c.lineWidth = 1.2;
      c.fillRect(-w * .5, -h * .5, w, h);
      c.strokeRect(-w * .5, -h * .5, w, h);
      c.restore();
    }

    // Live GTA V GPS route line leading right to the active goal
    if (G1) {
      const distG = D(G1);
      const gi = G1.i !== undefined ? G1.i : (distG > 22 ? nearest(G1.x, G1.z, 6).i : -1);
      const pts = [];
      pts.push(M(px, pz));
      if (gi >= 0 && Math.abs(gi - P.i) > 3) {
        const dir = Math.sign(gi - P.i), lim = Math.min(Math.abs(gi - P.i), 150);
        for (let k = 0; k <= lim; k += 3) { const q = path[clamp(P.i + dir * k, 0, PL)]; pts.push(M(q.x, q.z)); }
        const endQ = path[clamp(P.i + dir * lim, 0, PL)];
        if (lim === Math.abs(gi - P.i) && Math.hypot(G1.x - endQ.x, G1.z - endQ.z) > 1.5) pts.push(M(G1.x, G1.z));
      } else {
        pts.push(M(G1.x, G1.z));
      }
      const traceGps = () => { c.beginPath(); pts.forEach((p, idx) => idx ? c.lineTo(cx + p[0], cy0 + p[1]) : c.moveTo(cx + p[0], cy0 + p[1])); c.stroke(); };
      c.strokeStyle = 'rgba(18,14,4,.9)'; c.lineWidth = 7.4; traceGps();
      c.strokeStyle = '#f7c531'; c.lineWidth = 4.4; traceGps();
      c.save();
      c.strokeStyle = 'rgba(255,250,214,.85)'; c.lineWidth = 2.0; c.setLineDash([5, 11]); c.lineDashOffset = -g.clock * 26;
      traceGps();
      c.restore();
    }

    // Subtle camera FOV wedge under player arrow
    const fg = c.createLinearGradient(cx, cy0, cx, cy0 - 38);
    fg.addColorStop(0, 'rgba(255,255,255,.26)');
    fg.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = fg;
    c.beginPath(); c.moveTo(cx, cy0); c.lineTo(cx - 22, cy0 - 38); c.lineTo(cx + 22, cy0 - 38); c.closePath(); c.fill();

    // Blips: lamps, fruit, quest NPCs, guide ally, threatening animals
    const blip = (x, z, fill, r, stroke = '#0e1114', pulse = false) => {
      const [dx, dy] = M(x, z);
      if (!inBox(dx, dy, 4)) return;
      if (pulse) {
        const ph = (g.clock * 1.4) % 1;
        c.strokeStyle = fill; c.globalAlpha = (1 - ph) * .55; c.lineWidth = 1.6;
        c.beginPath(); c.arc(cx + dx, cy0 + dy, r + ph * 9, 0, 7); c.stroke(); c.globalAlpha = 1;
      }
      c.fillStyle = fill; c.strokeStyle = stroke; c.lineWidth = 1.4;
      c.beginPath(); c.arc(cx + dx, cy0 + dy, r, 0, 7); c.fill(); c.stroke();
    };
    for (const l of lamps) blip(l.x, l.z, S.flags['L' + l.i] ? '#ffb648' : '#585e63', 2.8);
    if (S.hu < 60) for (const o of PK) if (o.fruit && !S.flags[o.k]) blip(o.x, o.z, '#ff922b', 3.0);
    for (const n of N) if (!n.gone && quest(n)) blip(n.x, n.z, '#2ee06e', 4.0, '#092413', true);
    let closeThreat = false;
    for (const a of g.fauna.L) {
      if (a.a.root.visible && g.fauna.threat(a)) {
        if (D(a) < 28) closeThreat = true;
        blip(a.x, a.z, '#ff3b30', a.kind === 'elephant' ? 5.2 : 3.9, '#2b0907', true);
      }
    }
    const ld = N.find(n => n.lead);
    if (ld) blip(ld.x, ld.z, '#4da6ff', 3.6, '#0a2038');

    // Subtle inner edge vignette + red threat alert border
    const vg = c.createRadialGradient(cx, by + bh * .5, bh * .34, cx, by + bh * .5, bw * .62);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,.42)');
    c.fillStyle = vg; c.fillRect(bx, by, bw, bh);
    if (closeThreat) {
      const a = .22 + .18 * Math.sin(g.clock * 7);
      c.strokeStyle = `rgba(255,52,40,${a.toFixed(2)})`; c.lineWidth = 7;
      rrect(c, bx + 2, by + 2, bw - 4, bh - 4, br - 2); c.stroke();
    }
    c.restore();

    // Crisp outer glass bezel
    c.strokeStyle = 'rgba(255,255,255,.22)'; c.lineWidth = 1.1;
    rrect(c, bx + .5, by + .5, bw - 1, bh - 1, br); c.stroke();

    // Destination beacon inside radar or clamped edge arrow along bezel
    if (G1) {
      let [dx, dy] = M(G1.x, G1.z);
      const offY = dy - mapY;
      const [bx2, by2, clamped] = clampBox(dx, offY, bw * .5 - 8, bh * .5 - 8);
      if (!clamped) {
        const ph = (g.clock * 1.8) % 1;
        c.strokeStyle = `rgba(255,210,63,${((1 - ph) * .7).toFixed(2)})`; c.lineWidth = 1.8;
        c.beginPath(); c.arc(cx + dx, cy0 + dy, 5.5 + ph * 8, 0, 7); c.stroke();
        c.fillStyle = '#ffd23f'; c.strokeStyle = '#181205'; c.lineWidth = 1.7;
        c.beginPath(); c.arc(cx + dx, cy0 + dy, 5.2, 0, 7); c.fill(); c.stroke();
      } else {
        let rx = dx, ry = dy;
        if (G1.i !== undefined && Math.abs(G1.i - P.i) > 8) {
          const q = path[clamp(P.i + Math.sign(G1.i - P.i) * 28, 0, PL)];
          [rx, ry] = M(q.x, q.z);
        }
        const [ex, ey] = clampBox(rx, ry - mapY, bw * .5 - 2, bh * .5 - 2);
        c.save();
        c.translate(cx + ex, by + bh * .5 + ey);
        c.rotate(Math.atan2(rx, -ry));
        c.fillStyle = '#ffd23f'; c.strokeStyle = '#141006'; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(0, -7.5); c.lineTo(6.5, 5.5); c.lineTo(0, 2.5); c.lineTo(-6.5, 5.5); c.closePath();
        c.fill(); c.stroke();
        c.restore();
      }
    }

    // GTA V rotating North 'N' badge on radar bezel edge (-z is north)
    {
      const [nx, ny] = M(px, pz - 100);
      const [ex, ey] = clampBox(nx, ny, bw * .5 - 1, bh * .5 - 1);
      const bxN = cx + ex, byN = by + bh * .5 + ey;
      c.fillStyle = '#111417'; c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 1;
      c.beginPath(); c.arc(bxN, byN, 7, 0, 7); c.fill(); c.stroke();
      c.fillStyle = '#fff'; c.font = '700 8.5px system-ui,sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('N', bxN, byN + .4);
    }

    // Player chevron (white wedge + crisp dark border)
    c.save();
    c.translate(cx, cy0);
    c.rotate(-angDiff(C.yaw, P.h));
    c.fillStyle = '#fff'; c.strokeStyle = '#121518'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(0, -8.5); c.lineTo(6.2, 6.2); c.lineTo(0, 3.0); c.lineTo(-6.2, 6.2); c.closePath();
    c.fill(); c.stroke();
    c.restore();

    // Integrated GTA V slim status bars under radar: Health | Stamina | Warmth
    const barY = by + bh + 4, barH = 7;
    const drawBar = (x, w, pct, col) => {
      c.fillStyle = 'rgba(255,255,255,.16)';
      c.fillRect(x, barY, w, barH);
      c.fillStyle = col;
      c.fillRect(x, barY, w * clamp(pct / 100, 0, 1), barH);
    };
    const hpLow = S.hp < 28 && Math.sin(g.clock * 9) > 0;
    drawBar(bx, 110, S.hp, hpLow ? '#ff453a' : '#43b856');
    drawBar(bx + 112, 50, S.st, '#38a3ff');
    drawBar(bx + 164, 50, S.wa, '#f5b82e');

    const t = G1 ? `${G1.name} · ${Math.round(G1.i ? Math.max(Math.abs(G1.i - P.i), D(G1)) : D(G1))} m` : '';
    if ($('#nav').textContent !== t) $('#nav').textContent = t;
  }
  // ------------------------------------------------ arrows on the ground, marker over the next person or thing, pickups
  const s = new THREE.Shape(); s.moveTo(0, .36); s.lineTo(.34, -.12); s.lineTo(.34, -.32); s.lineTo(0, .1); s.lineTo(-.34, -.32); s.lineTo(-.34, -.12); const sg = new THREE.ShapeGeometry(s); sg.rotateX(-Math.PI / 2); sg.scale(1, 1, -1);
  const chev = new THREE.InstancedMesh(sg, new THREE.MeshBasicMaterial({ color: 0xffc04a, transparent: true, opacity: .85, depthWrite: false, side: 2, fog: false }), 6); chev.frustumCulled = false; chev.renderOrder = 3; g.scene.add(chev);
  const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(.17).scale(1, 1.6, 1), new THREE.MeshBasicMaterial({ color: 0xffc860, fog: false })); g.scene.add(beacon); const PK = [], fx = [];
  for (const [i, sd, k] of FOR) { const o = off(i, sd), m = g.props.pick(k); m.position.set(o.x, o.y + .02, o.z); PK.push({ m, k: 'p' + i, fruit: k === 'fruit', x: o.x, z: o.z }); } { const m = g.props.pick('lostbag'); m.position.set(BAG.x, BAG.y, BAG.z); PK.push({ m, bag: 1, x: BAG.x, z: BAG.z }); }
  for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(.055, 1), g.props.rockM); b.castShadow = true; b.visible = false; g.scene.add(b); fx.push({ m: b, v: new V3(), t: 0 }); }
  const arFx = [], arShaft = new THREE.MeshStandardMaterial({ color: 0x9b7444, roughness: .88 }), arTip = new THREE.MeshStandardMaterial({ color: 0x2f3338, metalness: .65, roughness: .35 }), arFlet = new THREE.MeshBasicMaterial({ color: 0xe6dbc4, side: 2 });
  for (let i = 0; i < 7; i++) { const ag = new THREE.Group(), sh = new THREE.Mesh(new THREE.CylinderGeometry(.008, .009, .78, 5), arShaft); sh.rotation.x = Math.PI / 2; ag.add(sh); const tp = new THREE.Mesh(new THREE.ConeGeometry(.021, .085, 4), arTip); tp.rotation.x = Math.PI / 2; tp.position.z = .42; ag.add(tp); for (let r = 0; r < 2; r++) { const fl = new THREE.Mesh(new THREE.PlaneGeometry(.055, .14), arFlet); fl.position.z = -.31; fl.rotation.x = Math.PI / 2; fl.rotation.y = r * Math.PI / 2; ag.add(fl); } ag.visible = false; g.scene.add(ag); arFx.push({ m: ag, v: new V3(), t: 0, stuck: false }); }
  const cm = new THREE.Matrix4(), ce = new THREE.Euler(0, 0, 0, 'YXZ'), cq = new THREE.Quaternion(), cs = new V3(), cp = new V3(), ap = new V3();
  function guides() {
    const S = g.S, live = g.mode === 'play' && !g.cine && !g.busy, on = live && g.set.guide && G1; chev.visible = !!on; beacon.visible = false;
    if (on) { const far = G1.i && Math.abs(G1.i - P.i) > 3, dir = far ? Math.sign(G1.i - P.i) : 0, dx = G1.x - P.pos.x, dz = G1.z - P.pos.z, l = Math.hypot(dx, dz) || 1;
      for (let k = 0; k < 6; k++) { const ph = (g.clock * .55 + k) % 6, d = 1.7 + ph * 1.5; let x, z, a, sc = smooth(0, .8, ph) * smooth(6, 4.4, ph); if (far) { const j = clamp(P.i + dir * d, 0, PL), o = off(Math.floor(j), 0, j % 1); x = o.x; z = o.z; a = dir > 0 ? o.a : o.a + Math.PI; } else { x = P.pos.x + dx / l * d; z = P.pos.z + dz / l * d; a = Math.atan2(dx, dz); if (d > l - .6) sc = 0; } const h = g.props.ground(x, z, P.pos.y + 2), sx = Math.sin(a) * .5, sz = Math.cos(a) * .5; ce.set(-Math.atan2(height(x + sx, z + sz) - height(x - sx, z - sz), 1), a, 0); cm.compose(cp.set(x, h + .09, z), cq.setFromEuler(ce), cs.setScalar(Math.max(sc, .001))); chev.setMatrixAt(k, cm); } chev.instanceMatrix.needsUpdate = true; }
    if (live) { let t = G1 && G1.h ? G1 : null; if (!t || D(t) > 40) { const n = N.filter(n => !n.gone && quest(n) && D(n) < 40).sort((a, b) => D(a) - D(b))[0]; if (n) t = { x: n.x, z: n.z, h: ['sit', 'squat'].includes(n.pose) ? 1.45 : 2.15 }; } if (t && D(t) < 60 && D(t) > 2.6) { beacon.visible = true; beacon.scale.setScalar(clamp(D(t) / 9, .45, 1.5)); beacon.position.set(t.x, g.props.ground(t.x, t.z) + t.h + Math.sin(g.clock * 3) * .09, t.z); beacon.rotation.y = g.clock * 1.8; } }
    for (const o of PK) o.m.visible = g.mode === 'play' && (o.bag ? S.flags.lost && !S.bag && !S.flags.bagback : !S.flags[o.k]) && D(o) < 60; for (const l of lamps) l.fire.userData.u.uK.value = S.flags['L' + l.i] ? 1 : 0;
  }
  // ------------------------------------------------ the guide who walks with you
  function leader(n, dt) {
    const S = g.S, danger = g.tens > .45; if (n.u === undefined || Math.abs(n.u - P.i) > 34) { n.u = clamp(P.i - 5, 2, PL); n.x = 1e9; } const want = clamp(danger ? P.i - 4 : P.i + 6.5, 2, Math.min(PL - 7, g.gate() - 3)), du = want - n.u; n.mv = 0;
    if ((!g.busy || g.cine) && (du > .8 || (danger && du < -1))) { const v = Math.min(Math.abs(du) * 1.1, P.run ? 6.4 : 4.4); n.u += Math.sign(du) * v * dt; n.mv = v; } const o = off(Math.floor(n.u), danger ? -1.15 : -.85, n.u % 1); if (n.x > 1e8) { n.x = o.x; n.z = o.z; } const x0 = n.x, z0 = n.z; n.x = damp(n.x, o.x, 9, dt); n.z = damp(n.z, o.z, 9, dt);
    n.a += angDiff(n.a, n.mv > .3 ? Math.atan2(n.x - x0, n.z - z0) : Math.atan2(P.pos.x - n.x, P.pos.z - n.z)) * (1 - Math.exp(-dt * 6)); const w = waterAt(n.x, n.z); n.yMin = w ? w.y - .25 : -1e9;
    if (!g.busy && !g.act && g.tens < .35 && !g.talking) for (const [i, k] of LEADS) if (P.i >= i && P.i < i + 34 && !S.flags['c_' + k]) { if (k === 'c10' && !S.flags.slept1) continue; g.flag('c_' + k); g.chatter(k); break; }
  }
  // ------------------------------------------------ sling, staff and shout: animals are driven off, never killed
  let hoo = 0, last = null;
  function aimRay() {
    const F = g.fauna, cy = Math.cos(C.pitch), dx = Math.sin(C.yaw) * cy, dz = Math.cos(C.yaw) * cy, dy = -Math.sin(C.pitch);
    const ox = g.cam.position.x, oy = g.cam.position.y, oz = g.cam.position.z;
    const minT = Math.max(.4, (P.pos.x - ox) * dx + (P.pos.y - oy) * dy + (P.pos.z - oz) * dz + .2);
    let bestT = 46, hit = null, kind = null;
    for (const a of F.L) {
      if (!a.a.root.visible || a.dead || a.gone || (!(P.wpn === 'bow' && g.S.bow) && !F.threat(a))) continue;
      const ay = height(a.x, a.z) + F.mid(a), r = a.kind === 'elephant' ? 1.55 : a.kind === 'buffalo' ? 1.15 : .88;
      const lx = a.x - ox, ly = ay - oy, lz = a.z - oz, tca = lx * dx + ly * dy + lz * dz;
      if (tca < minT || tca > bestT) continue;
      const d2 = lx * lx + ly * ly + lz * lz - tca * tca;
      if (d2 <= r * r) { bestT = tca; hit = a; kind = 'animal'; }
    }
    for (const n of N) {
      if (n.gone || n.dead || !n.h.root.visible) continue;
      const gy = g.props.ground(n.x, n.z), nh = ['sit', 'squat', 'kneel'].includes(n.pose) ? 1.35 : 2.05;
      const lx = n.x - ox, lz = n.z - oz, tca = lx * dx + lz * dz;
      const lenSq = dx * dx + dz * dz; if (lenSq < 1e-4) continue;
      const t = tca / lenSq; if (t < minT || t > bestT) continue;
      const px = ox + dx * t, py = oy + dy * t, pz = oz + dz * t;
      if (Math.hypot(n.x - px, n.z - pz) < .62 && py >= gy - .1 && py <= gy + nh) { bestT = t; hit = n; kind = 'npc'; }
    }
    let pt = null;
    if (!hit) {
      for (let t = minT + .5; t < 46; t += .6) {
        const px = ox + dx * t, py = oy + dy * t, pz = oz + dz * t;
        if (py <= height(px, pz) + .05) { pt = new V3(px, py, pz); bestT = t; break; }
      }
      if (!pt) pt = new V3(ox + dx * 34, oy + dy * 34, oz + dz * 34);
    } else {
      pt = new V3(ox + dx * bestT, oy + dy * bestT, oz + dz * bestT);
    }
    return { pt, hit, kind, d: bestT };
  }
  function aimNpc() {
    const sx = Math.sin(C.yaw), sz = Math.cos(C.yaw); let best = null, bd = 28;
    for (const n of N) {
      if (n.gone || n.dead || !n.h.root.visible) continue;
      const dx = n.x - P.pos.x, dz = n.z - P.pos.z, d = Math.hypot(dx, dz);
      if (d < 1.2 || d > bd) continue;
      if ((dx * sx + dz * sz) / d > .92) { bd = d; best = n; }
    }
    return best;
  }
  function attack() {
    if (g.busy || g.act || P.air > .3 || g.panel || g.chain.on) return;
    const S = g.S, F = g.fauna, bowOn = P.wpn === 'bow' && S.bow, ray = P.aim ? aimRay() : null;
    const t = ray ? (ray.kind === 'animal' ? ray.hit : null) : F.aim(P.pos, C.yaw);
    const nt = ray ? (ray.kind === 'npc' ? ray.hit : null) : (t ? null : aimNpc());
    const d = t ? D(t) : 99;
    P.h = P.aim ? C.yaw : t ? Math.atan2(t.x - P.pos.x, t.z - P.pos.z) : nt ? Math.atan2(nt.x - P.pos.x, nt.z - P.pos.z) : C.yaw;
    if (bowOn) {
      if (S.arrows < 1) return toast(['ඊතල ඉවරයි! (දුන්නේ ඊතල 7ම පාවිච්චි කළා · B: ගල්පටිය)', 'Out of arrows! All 7 arrows used (press B for sling)']);
      S.arrows--; g.audio.S.cloth(); g.audio.S.whirl(); const fast = !!P.aim; g.doAct('bow', fast ? .38 : .52, null);
      g.wait(fast ? .12 : .24).then(() => {
        const f = arFx.find(o => o.t <= 0) || arFx[0], p = f.m.position;
        f.stuck = false;
        const sx = -Math.cos(P.h) * .22, sz = Math.sin(P.h) * .22;
        p.set(P.pos.x + Math.sin(P.h) * .55 + sx, P.pos.y + (P.crouch ? 1.12 : 1.48), P.pos.z + Math.cos(P.h) * .55 + sz);
        if (fast && ray) {
          const dest = ray.pt, dist = p.distanceTo(dest), T = clamp(dist / 44, .06, 1.1);
          f.v.set((dest.x - p.x) / T, (dest.y - p.y) / T + 2.4 * T, (dest.z - p.z) / T);
        } else if (t) {
          const T = clamp(D(t) / 38, .08, 1.1);
          f.v.set((t.x + Math.sin(t.h) * t.sp * T - p.x) / T, (height(t.x, t.z) + F.mid(t) - p.y) / T + 2.4 * T, (t.z + Math.cos(t.h) * t.sp * T - p.z) / T);
        } else {
          const k = Math.cos(C.pitch);
          f.v.set(Math.sin(C.yaw) * k * 40, -Math.sin(C.pitch) * 40 + 1.5, Math.cos(C.yaw) * k * 40);
        }
        ap.copy(p).add(f.v); f.m.lookAt(ap);
        f.t = 3.5; f.m.visible = true;
      });
      return;
    }
    if (!P.aim && t && d < 2.7 && S.stick && t.kind !== 'elephant') { g.audio.S.whirl(); g.doAct('strike', .7, null); g.wait(.32).then(() => { g.audio.S.step('soil', 1.6); F.scare(t, 1); }); return; }
    if (!S.sling) return toast(['ගල්පටියක් නැහැ. ගමේ ගොවියාගෙන් ගන්න', 'You have no sling. Ask the farmer in the village']); if (S.stones < 1) return toast(['ගල් ඉවරයි! “හූ” කියන්න, නැත්නම් මඟින් ගල් අහුලගන්න', 'Out of stones! Shout, or gather more on the path']);
    S.stones--; g.audio.S.whirl(); const fast = !!P.aim; g.doAct('sling', fast ? .46 : .78, null);
    g.wait(fast ? .2 : .44).then(() => {
      const f = fx.find(o => o.t <= 0) || fx[0], p = f.m.position;
      const sx = -Math.cos(P.h) * .28, sz = Math.sin(P.h) * .28;
      p.set(P.pos.x + Math.sin(P.h) * .5 + sx, P.pos.y + (P.crouch ? 1.15 : 1.55), P.pos.z + Math.cos(P.h) * .5 + sz);
      if (fast && ray) {
        const dest = ray.pt, dist = p.distanceTo(dest), T = clamp(dist / 36, .08, 1.2);
        f.v.set((dest.x - p.x) / T, (dest.y - p.y) / T + 4.9 * T, (dest.z - p.z) / T);
      } else if (t) {
        const T = clamp(D(t) / 27, .12, 1.4);
        f.v.set((t.x + Math.sin(t.h) * t.sp * T - p.x) / T, (height(t.x, t.z) + F.mid(t) - p.y) / T + 4.9 * T, (t.z + Math.cos(t.h) * t.sp * T - p.z) / T);
      } else if (nt) {
        const T = clamp(D(nt) / 27, .12, 1.2), ny = g.props.ground(nt.x, nt.z) + (['sit', 'squat', 'kneel'].includes(nt.pose) ? .85 : 1.35);
        f.v.set((nt.x - p.x) / T, (ny - p.y) / T + 4.9 * T, (nt.z - p.z) / T);
      } else {
        const k = Math.cos(C.pitch);
        f.v.set(Math.sin(C.yaw) * k * 25, -Math.sin(C.pitch) * 25 + 4, Math.cos(C.yaw) * k * 25);
      }
      f.t = 3; f.m.visible = true;
    });
  }
  function shout() { if (g.busy || g.act || hoo > 0 || g.panel) return; hoo = 5; g.audio.S.hoo(); g.doAct('shout', 1, null); g.wait(.25).then(() => g.fauna.shout(P.pos)); }
  const NM = { elephant: ['අලියා', 'Elephant'], leopard: ['දිවියා', 'Leopard'], boar: ['වල් ඌරා', 'Boar'], snake: ['සර්පයා', 'Snake'], monkey: ['වඳුරා', 'Langur'], deer: ['මුවා', 'Deer'], buffalo: ['මී හරකා', 'Buffalo'] };
  function combat(dt) {
    hoo = Math.max(0, hoo - dt); const F = g.fauna;
    for (const f of fx) { if (f.t <= 0) continue; f.t -= dt; for (let k = 0; k < 3; k++) { f.v.y -= 9.8 * dt / 3; const p = f.m.position.addScaledVector(f.v, dt / 3), y = height(p.x, p.z); const hitN = N.find(n => !n.gone && !n.dead && n.h.root.visible && Math.hypot(n.x - p.x, n.z - p.z) < .72 && p.y >= g.props.ground(n.x, n.z) - .1 && p.y <= g.props.ground(n.x, n.z) + (['sit', 'squat', 'kneel'].includes(n.pose) ? 1.35 : 2.05)); if (hitN) { f.t = 0; g.audio.S.stone(); F.burst(p.x, p.y, p.z); g.hitNpc?.(hitN); break; } if (p.y < y + .05 || F.L.some(a => a.a.root.visible && !a.dead && F.threat(a) && Math.hypot(a.x - p.x, a.z - p.z) < (a.kind === 'elephant' ? 1.3 : .75) && p.y < y + (a.kind === 'elephant' ? 3 : 1.4))) { f.t = 0; g.audio.S.stone(); F.burst(p.x, p.y, p.z); break; } } if (f.t <= 0) f.m.visible = false; }
    for (const f of arFx) {
      if (f.t <= 0) continue; f.t -= dt;
      if (!f.stuck) {
        for (let k = 0; k < 4; k++) {
          f.v.y -= 4.8 * dt / 4;
          const p = f.m.position.addScaledVector(f.v, dt / 4), y = height(p.x, p.z);
          ap.copy(p).add(f.v); f.m.lookAt(ap);
          const hitN = N.find(n => !n.gone && !n.dead && n.h.root.visible && Math.hypot(n.x - p.x, n.z - p.z) < .65 && p.y >= g.props.ground(n.x, n.z) - .1 && p.y <= g.props.ground(n.x, n.z) + (['sit', 'squat', 'kneel'].includes(n.pose) ? 1.35 : 2.05));
          if (hitN) { f.t = 0; g.hitNpc?.(hitN, 'bow'); break; }
          const hitA = F.L.find(a => a.a.root.visible && !a.dead && !a.gone && Math.hypot(a.x - p.x, a.z - p.z) < (a.kind === 'elephant' ? 1.55 : a.kind === 'buffalo' ? 1.15 : a.kind === 'snake' ? .6 : .85) && p.y >= y - .15 && p.y < y + (a.kind === 'elephant' ? 3.2 : a.kind === 'buffalo' ? 2.1 : 1.55));
          if (hitA) { f.t = 0; g.audio.S.step('soil', 1.4); F.damage(hitA, 1, P.pos); break; }
          if (p.y < y + .04) { f.stuck = true; f.t = 4.5; g.audio.S.step('soil', .85); break; }
        }
      }
      if (f.t <= 0) f.m.visible = false;
    }
    const aimEl = $('#aim'); if (aimEl) aimEl.classList.toggle('hot', P.aim && !g.cine && !g.busy && !!aimRay().hit);
    const t = !g.cine && !g.busy ? F.aim(P.pos, C.yaw, 36) : null, e = $('#tgt'); e.hidden = !t; if (!t) return; cp.set(t.x, height(t.x, t.z) + F.mid(t) * 1.75 + .35, t.z).project(g.cam); if (cp.z > 1 || Math.abs(cp.x) > 1.1) { e.hidden = true; return; } e.style.transform = `translate(${(cp.x * .5 + .5) * innerWidth}px,${(-cp.y * .5 + .5) * innerHeight}px) translate(-50%,-100%)`; if (last !== t) { last = t; e.querySelector('span').textContent = tr(NM[t.kind]); } if (!matchMedia('(pointer:coarse)').matches) { const bowOn = P.wpn === 'bow' && g.S.bow; const h = bowOn ? `Q: ${tr(['දුන්න', 'bow'])} (${g.S.arrows}/7) · B: ${tr(['ගල්පටිය', 'sling'])}` : g.S.sling ? `Q: ${tr(['ගල්පටිය', 'sling'])} (${g.S.stones})${g.S.bow ? ` · B: ${tr(['දුන්න', 'bow'])}` : ''} · G: ${tr(['හූ', 'shout'])}` : ''; if (e.querySelector('small').textContent !== h) e.querySelector('small').textContent = h; } e.querySelector('i').style.width = clamp((t.fear || 0) / F.need(t)) * 100 + '%';
  }
  // A pillar of light and a label mark the end of the game at the summit.
  const bg = new THREE.CylinderGeometry(1.25, 1.25, 34, 24, 8, true); { const a = bg.attributes.position, col = []; for (let i = 0; i < a.count; i++) { const k = 1 - (a.getY(i) + 17) / 34; { const q = k * k; col.push(1 * q, .5 * q, .1 * q); }; } bg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); bg.translate(0, 17, 0); }
  const beam = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .1, blending: THREE.AdditiveBlending, depthWrite: false, side: 2, fog: false })); beam.visible = false; g.scene.add(beam);
  function finish() { const S = g.S, s = g.props.S0, on = g.mode === 'play' && !g.cine && !g.busy && S.flags.slept2 && !S.flags.done && P.i > PLACE.maha - 40, e = $('#fin'); beam.visible = on; e.hidden = !on; if (!on) return; const y = height(s.x, s.z); beam.position.set(s.x, y - 1, s.z); beam.material.opacity = .085 + .02 * Math.sin(g.clock * 2.4); cp.set(s.x, y + 4.4, s.z).project(g.cam); if (cp.z > 1 || Math.abs(cp.x) > .98 || g.chain.on) { e.hidden = true; return; } e.style.transform = `translate(${clamp((cp.x * .5 + .5) * innerWidth, 110, innerWidth - 110)}px,${clamp((-cp.y * .5 + .5) * innerHeight, innerWidth < innerHeight ? 246 : 118, innerHeight * .7)}px) translate(-50%,-100%)`; const t = `🏁 ${tr(['ගමනේ අවසානය', 'The end'])} · ${Math.round(D(s))} m`; if (e.textContent !== t) e.textContent = t; }
  let ck = ''; function hud(prep) { const h = prep ? NEEDS.map(n => `<i class="${n[1]() ? 'ok' : ''}">${n[1]() ? '✓' : '○'} ${tr(n[0])}</i>`).join('') : ''; if (h !== ck) { ck = h; $('#chk').innerHTML = h; } const bowOn = P.wpn === 'bow' && g.S.bow; $('#ta').hidden = !g.S.sling && !g.S.bow; $('#ta b').textContent = bowOn ? `${g.S.arrows}/7` : String(g.S.stones); $('#ta').title = bowOn ? tr(['දුන්න (B: ගල්පටිය)', 'Bow (B: Sling)']) : tr(['ගල්පටිය (B: දුන්න)', 'Sling (B: Bow)']); $('#th').classList.toggle('wait', hoo > 0); radar(); }
  return { goal, quest, guides, leader, attack, shout, combat, finish, hud, BAG, FOR };
}
