// People and animals: bodies are modelled as blended volumes, turned into a mesh, skinned to bones and animated in code.
import * as THREE from 'three';
import { G, M, V3, clamp, lerp, smooth, noise, fbm, damp } from './core.js';

// one volume: b bone, a/c ends, r0/r1 radii, k blend, s [x,z] squash, col colour, m material id, f folds
const cap = (b, a, c, r0, r1, col, o = {}) => ({ b, a, c, r0, r1, col, k: .03, s: [1, 1], m: 0, f: 0, ...o });
function sd(p, x, y, z) {
  let ax = x - p.a[0], ay = y - p.a[1], az = z - p.a[2]; const sx = p.s[0], sz = p.s[1]; ax /= sx; az /= sz;
  const bx = (p.c[0] - p.a[0]) / sx, by = p.c[1] - p.a[1], bz = (p.c[2] - p.a[2]) / sz, l = bx * bx + by * by + bz * bz, t = l ? clamp((ax * bx + ay * by + az * bz) / l) : 0;
  let r = p.r0 + (p.r1 - p.r0) * t; if (p.f) { const an = Math.atan2(az, ax); r += p.f * (Math.sin(an * 17 + y * 5) * .6 + Math.sin(an * 29 - y * 9) * .4) * (.3 + t); }
  return (Math.hypot(ax - bx * t, ay - by * t, az - bz * t) - r) * Math.min(sx, sz, 1);
}
const field = (P, x, y, z) => { let d = 1e3; for (const p of P) { if (p.cut) continue; const e = sd(p, x, y, z), h = Math.max(p.k - Math.abs(d - e), 0) / p.k; d = Math.min(d, e) - h * h * p.k * .25; } for (const p of P) if (p.cut) { const e = -sd(p, x, y, z), h = Math.max(p.k - Math.abs(d - e), 0) / p.k; d = Math.max(d, e) + h * h * p.k * .25; } return d; };

// surface nets
function mesh(P, cs, opt = {}) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const p of P) if (!p.cut) for (const q of [p.a, p.c]) for (let i = 0; i < 3; i++) { const r = Math.max(p.r0, p.r1) * (i === 0 ? p.s[0] : i === 2 ? p.s[1] : 1) + cs * 2.5 + p.f; lo[i] = Math.min(lo[i], q[i] - r); hi[i] = Math.max(hi[i], q[i] + r); }
  const n = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i]) / cs) + 1), [nx, ny, nz] = n, F = new Float32Array(nx * ny * nz).fill(1), B = 5;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) { const m = (B - 1) / 2, d = field(P, lo[0] + (i + m) * cs, lo[1] + (j + m) * cs, lo[2] + (k + m) * cs), rad = B * cs * 1.05 + (opt.pad || .02); if (d > rad * 1.35) continue; const neg = d < -rad * 1.35;
    for (let c = k; c < Math.min(k + B, nz); c++) for (let b = j; b < Math.min(j + B, ny); b++) for (let a = i; a < Math.min(i + B, nx); a++) F[(c * ny + b) * nx + a] = neg ? -1 : field(P, lo[0] + a * cs, lo[1] + b * cs, lo[2] + c * cs); }
  const V = new Int32Array(nx * ny * nz).fill(-1), pos = [], idx = []; const O = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const q = (k * ny + j) * nx + i; let mask = 0; for (let c = 0; c < 8; c++) if (F[q + O[c]] < 0) mask |= 1 << c; if (mask === 0 || mask === 255) continue; let x = 0, y = 0, z = 0, m = 0;
    for (const [a, b] of E) { if ((mask >> a & 1) === (mask >> b & 1)) continue; const fa = F[q + O[a]], fb = F[q + O[b]], t = fa / (fa - fb); x += lerp(a & 1, b & 1, t); y += lerp(a >> 1 & 1, b >> 1 & 1, t); z += lerp(a >> 2, b >> 2, t); m++; }
    V[q] = pos.length / 3; pos.push(lo[0] + (i + x / m) * cs, lo[1] + (j + y / m) * cs, lo[2] + (k + z / m) * cs); }
  const quad = (a, b, c, d, fl) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; fl ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const q = (k * ny + j) * nx + i, s = F[q] < 0; if (s !== F[q + 1] < 0) quad(V[q], V[q - nx], V[q - nx - nx * ny], V[q - nx * ny], !s); if (s !== F[q + nx] < 0) quad(V[q], V[q - nx * ny], V[q - nx * ny - 1], V[q - 1], !s); if (s !== F[q + nx * ny] < 0) quad(V[q], V[q - 1], V[q - 1 - nx], V[q - nx], !s); }
  const N = pos.length / 3, nor = new Float32Array(N * 3), col = new Float32Array(N * 3), mt = new Float32Array(N), si = new Uint16Array(N * 4), sw = new Float32Array(N * 4), e = cs * .6, kw = opt.kw || .035;
  for (let v = 0; v < N; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2], f0 = field(P, x + e, y, z) - field(P, x - e, y, z), f1 = field(P, x, y + e, z) - field(P, x, y - e, z), f2 = field(P, x, y, z + e) - field(P, x, y, z - e), l = Math.hypot(f0, f1, f2) || 1; nor[v * 3] = f0 / l; nor[v * 3 + 1] = f1 / l; nor[v * 3 + 2] = f2 / l;
    let best = 1e9, bp, W = {}, cw = 0, c = [0, 0, 0]; for (const p of P) { if (p.cut) continue; const d = sd(p, x, y, z), dd = Math.max(d, 0); if (d - (p.pri || 0) < best) { best = d - (p.pri || 0); bp = p; } const w = Math.exp(-dd / kw) * (p.w || 1); if (p.b === 'skirt') { const t = clamp((p.a[1] - y) / (p.a[1] - p.c[1])), ls = 1 / (1 + Math.exp(-x / .035)), hw = smooth(0, .4, t); const sh = smooth(.55, 1.1, t) * .5; W[0] = (W[0] || 0) + w * 3 * (1 - hw); const L = opt.legs; W[L[0]] = (W[L[0]] || 0) + w * 3 * hw * ls * (1 - sh); W[L[2]] = (W[L[2]] || 0) + w * 3 * hw * (1 - ls) * (1 - sh); W[L[1]] = (W[L[1]] || 0) + w * 3 * hw * ls * sh; W[L[3]] = (W[L[3]] || 0) + w * 3 * hw * (1 - ls) * sh; } else W[p.b] = (W[p.b] || 0) + w; }
    for (const p of P) { if (p.cut || p.m !== bp.m) continue; const w = Math.exp(-Math.max(sd(p, x, y, z) - (p.pri || 0) - best, 0) * (opt.cs || 90)); cw += w; for (let i = 0; i < 3; i++) c[i] += p.col[i] * w; }
    c = c.map(t => t / cw); let m = bp.m; if (opt.paint) { const r = opt.paint(x, y, z, c, m, nor[v * 3 + 2]); if (r) { c = r[0]; m = r[1]; } }
    col.set(c, v * 3); mt[v] = m; const top = Object.entries(W).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((a, t) => a + t[1], 0); top.forEach(([b, w], i) => { si[v * 4 + i] = +b; sw[v * 4 + i] = w / sum; });
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aM', new THREE.BufferAttribute(mt, 1)); g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); g.setIndex(idx); g.computeBoundingSphere(); g.boundingSphere.radius *= 1.6; return g;
}

// one material for all creatures. aM: 0 skin 1 cloth 2 hair 3 eye 4 elephant 5 leopard 6 fur 7 spotted deer 8 brass/comb 9 lips
let bodyMat; export const bodyWet = { value: 0 };
function getMat() {
  return bodyMat || (bodyMat = M({ vertexColors: true, roughness: .55, envMapIntensity: .68 }, { key: 'body4', uniforms: { uBW: bodyWet }, vPars: 'attribute float aM; varying float vM; varying vec3 vR;', v: 'vM=aM; vR=position;',
    fPars: `varying float vM; varying vec3 vR; uniform float uBW; vec3 bN; float bR; float h31(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
     vec2 cells(vec3 p){ vec3 i=floor(p),f=fract(p); float a=9.,b=0.; for(int x=-1;x<2;x++)for(int y=-1;y<2;y++)for(int z=-1;z<2;z++){ vec3 g=vec3(x,y,z); vec3 o=vec3(h31(i+g),h31(i+g+7.),h31(i+g+13.)); float d=length(g+o*.8-f); if(d<a){a=d;b=o.x;} } return vec2(a,b); }`,
    f: `{ vec3 c=diffuseColor.rgb; float m=floor(vM+.5); vec3 q=vR; bN=vec3(0.); bR=.58; vec4 t=texture2D(uNoise,q.xy*2.6+q.z*1.9), t2=texture2D(uNoise,q.zy*9.+q.x*6.);
      if(m<.5){ vec4 p=texture2D(uNoise,q.xy*32.+q.z*26.); c*=1.38*(.94+.10*t.r+.03*(p.g-.5)); float fS=smoothstep(1.42,1.65,q.y); bR=mix(.54,.43,fS*.55+.35*t2.b); bN=(p.rgb-.5)*.045+(t2.rgb-.5)*.02; }
      else if(m<1.5){ float wx=sin(q.x*310.+q.z*150.), wy=sin(q.y*310.); float wv=wx*wy*.5+.5; c*=.96+.05*t.g+.022*(wv-.5); bR=.88; bN=vec3(wx*.032,wy*.03,0.); }
      else if(m<2.5){ float ang=atan(q.x,q.z+1e-5); float st=texture2D(uNoise,vec2(ang*28.+q.y*8.,q.y*12.)).r; float fine=sin(ang*160.+q.y*22.)*.5+.5; c*=.80+.30*st+.10*fine; bR=mix(.30,.42,st); bN=vec3((st-.5)*.10,fine*.04,(t2.r-.5)*.05); }
      else if(m<3.5){ bR=.04; }
      else if(m<4.5){ vec2 w=cells(q*9.); vec2 w2=cells(q*26.+3.); float cr=smoothstep(.0,.35,w2.x); float l=texture2D(uNoise,vec2(q.x*.7+q.z*.9,q.y*3.1)).r; c*=.62+.38*cr; c*=.75+.5*l; c=mix(c,vec3(.30,.17,.10),smoothstep(.45,.75,t.g)*.22); bR=.93; bN=vec3(l-.5,(w.x-.4)*.4,cr-.6)*.7; }
      else if(m<5.5){ vec2 w=cells(q*vec3(11.,11.,11.)); float ring=smoothstep(.20,.27,w.x+(t2.r-.5)*.16)*smoothstep(.52,.44,w.x+(t2.g-.5)*.2); float gap=smoothstep(.25,.4,t2.b); float sp=mix(ring*gap,smoothstep(.42,.32,w.x),smoothstep(.52,.36,q.y)); float in1=smoothstep(.3,.2,w.x); c=mix(c,c*.72,in1); c=mix(c,vec3(.022,.016,.012),sp*.95); c*=.85+.3*t2.a; bR=.62; bN=(t2.rgb-.5)*.25; }
      else if(m<7.5){ float s=texture2D(uNoise,vec2(q.x*3.+q.y*5.,q.z*14.)).a; c*=.7+.6*s; if(m>6.5){ vec2 w=cells(q*12.); c=mix(c,vec3(.85,.8,.7),smoothstep(.24,.17,w.x)*smoothstep(.55,.7,q.y)); } bR=.82; bN=(t2.rgb-.5)*.35; }
      else if(m<8.5){ bR=.22; c*=.92+.16*t2.r; }
      else { bR=.34; c*=.95+.08*t2.r; }
      float wt=max(uBW,uWet*.4); bR=mix(bR,.22,wt*step(m,1.5)*.78+wt*.24); c*=mix(1.,.78,wt*step(.5,m)*step(m,1.5)); diffuseColor.rgb=c; }`,
    fRough: 'roughnessFactor=bR;', fNormal: 'normal=normalize(normal+bN*.42);',
    fLight: `{ vec3 Ls=normalize((viewMatrix*vec4(uSun,0.)).xyz); vec3 Vd=normalize(vViewPosition); float ndv=clamp(dot(normal,Vd),0.,1.); float rim=pow(max(1.-ndv,.0001),3.); float m=floor(vM+.5);
      if(m<.5 || m>8.5){ float wrap=smoothstep(-.55,.45,dot(normal,Ls)); float sss=wrap*(1.-max(dot(normal,Ls),0.)*.55); reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.,.42,.22)*(uSunCol*.18+.06)*sss; reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(.9,.68,.52)*rim*.09; }
      else if(m<1.5){ reflectedLight.directDiffuse+=diffuseColor.rgb*pow(max(1.-ndv,.0001),2.6)*.13; }
      else if(m<2.5){ vec3 H=normalize(Ls+Vd); float nh=max(dot(normal,H),.0001); reflectedLight.directSpecular+=vec3(.18,.15,.12)*uSunCol*pow(nh,26.)*.55; }
      else if(m<3.5){ vec3 H=normalize(Ls+Vd); reflectedLight.directSpecular+=vec3(1.)*uSunCol*pow(max(dot(normal,H),.0001),160.)*1.2; }
      else if(m>7.5 && m<8.5){ vec3 H=normalize(Ls+Vd); float nh=max(dot(normal,H),.0001); reflectedLight.directSpecular+=diffuseColor.rgb*uSunCol*pow(nh,42.)*2.4; reflectedLight.directDiffuse+=diffuseColor.rgb*rim*.35; }
    }` }));
}

// ------------------------------------------------------------ people
export const B = { hips: 0, spine: 1, chest: 2, head: 3, uaL: 4, faL: 5, haL: 6, uaR: 7, faR: 8, haR: 9, thL: 10, shL: 11, ftL: 12, thR: 13, shR: 14, ftR: 15 };
const J = [[0, .93, 0, -1], [0, 1.06, 0, 0], [0, 1.24, 0, 1], [0, 1.47, 0, 2], [.178, 1.395, -.005, 2], [.235, 1.12, -.01, 4], [.275, .88, .03, 5], [-.178, 1.395, -.005, 2], [-.235, 1.12, -.01, 7], [-.275, .88, .03, 8], [.092, .9, 0, 0], [.098, .48, .012, 10], [.1, .08, -.01, 11], [-.092, .9, 0, 0], [-.098, .48, .012, 13], [-.1, .08, -.01, 14]];
export const LOOK = {
  pilgrim: { skin: [.245, .125, .064], cloth: [.74, .70, .61], border: [.48, .065, .042], border2: [.68, .48, .12], hem: .40, shawl: 1, hair: 'bun', beard: .42, sash: [.48, .062, .038], sashEdge: [.70, .50, .14] },
  farmer: { skin: [.195, .098, .050], cloth: [.43, .34, .23], border: [.24, .11, .055], border2: [.54, .39, .18], hem: .54, hair: 'bun', beard: .58, sash: [.32, .19, .095], sashEdge: [.52, .36, .16] },
  man: { skin: [.275, .148, .078], cloth: [.64, .60, .51], border: [.10, .16, .34], border2: [.66, .48, .16], hem: .30, hair: 'bun', comb: 1, beard: .72, sash: [.10, .16, .34], sashEdge: [.70, .52, .18] },
  elder: { skin: [.265, .148, .082], cloth: [.73, .70, .63], border: [.58, .41, .13], border2: [.42, .08, .045], hem: .30, shawl: 1, hair: 'bun', comb: 1, beard: 1, grey: 1, thin: 1, sash: [.64, .58, .46], sashEdge: [.60, .42, .13] },
  woman: { skin: [.285, .154, .082], cloth: [.48, .092, .068], border: [.74, .52, .14], border2: [.28, .035, .025], hem: .14, fem: 1, shawl: 2, hair: 'low', cloth2: [.74, .69, .59], blouseEdge: [.58, .14, .09], jewel: 1 },
  woman2: { skin: [.255, .134, .070], cloth: [.71, .67, .58], border: [.62, .42, .12], border2: [.48, .12, .065], hem: .14, fem: 1, shawl: 2, hair: 'low', cloth2: [.75, .71, .63], blouseEdge: [.64, .44, .14], jewel: 1 },
  monk: { skin: [.26, .142, .076], cloth: [.58, .20, .032], border: [.38, .11, .018], border2: [.66, .27, .05], hem: .14, robe: 1, hair: 'none', beard: 0 },
};

// High-craft parametric skinned mesh builder with seamless wrapped normals and exact bone weights.
function mkBuf() {
  const pos = [], col = [], mt = [], si = [], sw = [], idx = [];
  const normW = w => {
    const a = w.filter(x => x[1] > 1e-4).sort((p, q) => q[1] - p[1]).slice(0, 4);
    const s = a.reduce((t, x) => t + x[1], 0) || 1;
    const i4 = [0, 0, 0, 0], w4 = [0, 0, 0, 0];
    a.forEach(([b, v], k) => { i4[k] = b; w4[k] = v / s; });
    return [i4, w4];
  };
  const v = (x, y, z, c, m, w) => {
    const id = pos.length / 3;
    pos.push(x, y, z); col.push(c[0], c[1], c[2]); mt.push(m);
    const [i4, w4] = normW(w);
    si.push(i4[0], i4[1], i4[2], i4[3]); sw.push(w4[0], w4[1], w4[2], w4[3]);
    return id;
  };
  const tri = (a, b, c) => { idx.push(a, b, c); };
  const quad = (a, b, c, d, flip = 0) => { flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d); };
  // fn(u, v) -> [x, y, z, [r,g,b], matId, [[bone,weight],...]]
  const grid = (nu, nv, fn, cu = false, flip = 0) => {
    const cols = cu ? nu : nu + 1, rows = nv + 1, ids = new Int32Array(rows * cols);
    for (let j = 0; j < rows; j++) {
      const tv = j / nv;
      for (let i = 0; i < cols; i++) {
        const tu = cu ? i / nu : i / nu;
        const p = fn(tu, tv, i, j);
        ids[j * cols + i] = v(p[0], p[1], p[2], p[3], p[4], p[5]);
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const i1 = cu ? (i + 1) % nu : i + 1;
        const a = ids[j * cols + i], b = ids[j * cols + i1], c = ids[(j + 1) * cols + i1], d = ids[(j + 1) * cols + i];
        quad(a, b, c, d, flip);
      }
    }
    return ids;
  };
  // Thick two-sided cloth sheet with rolled hem edges so drapery never looks paper-thin or jagged
  const sheet = (nu, nv, fn, thick = .0055, backTint = .78, flip = 0) => {
    const R = nv + 1, C = nu + 1, P = new Array(R * C), N = new Float32Array(R * C * 3);
    for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) P[j * C + i] = fn(i / nu, j / nv, i, j);
    for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) {
      const pL = P[j * C + Math.max(0, i - 1)], pR = P[j * C + Math.min(nu, i + 1)];
      const pD = P[Math.max(0, j - 1) * C + i], pU = P[Math.min(nv, j + 1) * C + i];
      const ux = pR[0] - pL[0], uy = pR[1] - pL[1], uz = pR[2] - pL[2];
      const vx = pU[0] - pD[0], vy = pU[1] - pD[1], vz = pU[2] - pD[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (flip) { nx = -nx; ny = -ny; nz = -nz; }
      const l = Math.hypot(nx, ny, nz) || 1;
      N[(j * C + i) * 3] = nx / l; N[(j * C + i) * 3 + 1] = ny / l; N[(j * C + i) * 3 + 2] = nz / l;
    }
    const fIds = new Int32Array(R * C), bIds = new Int32Array(R * C);
    for (let k = 0; k < R * C; k++) {
      const p = P[k], nx = N[k * 3], ny = N[k * 3 + 1], nz = N[k * 3 + 2];
      const cB = [p[3][0] * backTint, p[3][1] * backTint, p[3][2] * backTint];
      fIds[k] = v(p[0], p[1], p[2], p[3], p[4], p[5]);
      bIds[k] = v(p[0] - nx * thick, p[1] - ny * thick, p[2] - nz * thick, cB, p[4], p[5]);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * C + i, b = a + 1, c = b + C, d = a + C;
      quad(fIds[a], fIds[b], fIds[c], fIds[d], flip);
      quad(bIds[a], bIds[b], bIds[c], bIds[d], flip ? 0 : 1);
    }
    for (let i = 0; i < nu; i++) {
      const t0 = i, t1 = i + 1; quad(bIds[t0], bIds[t1], fIds[t1], fIds[t0], flip);
      const e0 = nv * C + i, e1 = e0 + 1; quad(fIds[e0], fIds[e1], bIds[e1], bIds[e0], flip);
    }
    for (let j = 0; j < nv; j++) {
      const l0 = j * C, l1 = (j + 1) * C; quad(fIds[l0], fIds[l1], bIds[l1], bIds[l0], flip);
      const r0 = j * C + nu, r1 = (j + 1) * C + nu; quad(bIds[r0], bIds[r1], fIds[r1], fIds[r0], flip);
    }
  };
  const tube = (pts, seg, cFn, mFn, wFn, flip = 0) => {
    const n = pts.length;
    const T = [], N = [], Bn = [];
    for (let k = 0; k < n; k++) {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(n - 1, k + 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2], tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl; ty /= tl; tz /= tl; T.push([tx, ty, tz]);
      let nx, ny, nz;
      if (k === 0) {
        const ref = Math.abs(ty) > .9 ? [1, 0, 0] : [0, 1, 0];
        nx = ref[1] * tz - ref[2] * ty; ny = ref[2] * tx - ref[0] * tz; nz = ref[0] * ty - ref[1] * tx;
      } else {
        const p = N[k - 1], d = p[0] * tx + p[1] * ty + p[2] * tz;
        nx = p[0] - tx * d; ny = p[1] - ty * d; nz = p[2] - tz * d;
      }
      const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      N.push([nx, ny, nz]);
      Bn.push([ty * nz - tz * ny, tz * nx - tx * nz, tx * ny - ty * nx]);
    }
    const ids = new Int32Array(n * seg);
    for (let k = 0; k < n; k++) {
      const t = k / (n - 1), p = pts[k], rx = p[3], rz = p[4] ?? rx;
      for (let i = 0; i < seg; i++) {
        const a = i / seg * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const ox = N[k][0] * ca * rx + Bn[k][0] * sa * rz;
        const oy = N[k][1] * ca * rx + Bn[k][1] * sa * rz;
        const oz = N[k][2] * ca * rx + Bn[k][2] * sa * rz;
        ids[k * seg + i] = v(p[0] + ox, p[1] + oy, p[2] + oz, cFn(t, a, i / seg), mFn(t, a), wFn(t, a));
      }
    }
    for (let k = 0; k < n - 1; k++) for (let i = 0; i < seg; i++) {
      const i1 = (i + 1) % seg;
      quad(ids[k * seg + i], ids[k * seg + i1], ids[(k + 1) * seg + i1], ids[(k + 1) * seg + i], flip);
    }
    // Cap ends smoothly
    const c0 = v(pts[0][0], pts[0][1], pts[0][2], cFn(0, 0, 0), mFn(0, 0), wFn(0, 0));
    const c1 = v(pts[n - 1][0], pts[n - 1][1], pts[n - 1][2], cFn(1, 0, 0), mFn(1, 0), wFn(1, 0));
    for (let i = 0; i < seg; i++) {
      const i1 = (i + 1) % seg;
      if (flip) { tri(c0, ids[i], ids[i1]); tri(c1, ids[(n - 1) * seg + i1], ids[(n - 1) * seg + i]); }
      else { tri(c0, ids[i1], ids[i]); tri(c1, ids[(n - 1) * seg + i], ids[(n - 1) * seg + i1]); }
    }
  };
  const build = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aM', new THREE.Float32BufferAttribute(mt, 1));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  return { v, tri, quad, grid, sheet, tube, build };
}

const geoCache = {};
function human(kind) {
  if (geoCache[kind]) return geoCache[kind];
  const L = LOOK[kind], fm = L.fem || 0, th = L.thin ? .89 : 1;
  const sk = L.skin, skWarm = [sk[0] * 1.18 + .02, sk[1] * .96, sk[2] * .88];
  const skAO = [sk[0] * .62, sk[1] * .58, sk[2] * .56];
  const pal = [sk[0] * 1.38 + .02, sk[1] * 1.34 + .018, sk[2] * 1.28 + .014];
  const nail = [sk[0] * 1.52 + .05, sk[1] * 1.24 + .04, sk[2] * 1.16 + .04];
  const lipC = [sk[0] * .88 + .055, sk[1] * .42 + .012, sk[2] * .38 + .010];
  const cl = L.cloth, c2 = L.cloth2 || cl;
  const br1 = L.border || cl, br2 = L.border2 || cl;
  const hr = L.grey ? [.54, .52, .49] : [.018, .013, .011];
  const hr2 = L.grey ? [.36, .35, .33] : [.032, .022, .017];
  const gold = [.74, .52, .16], combC = L.grey ? [.56, .36, .12] : [.26, .14, .05];
  const mixC = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const gaus = (x, s) => Math.exp(-(x * x) / (2 * s * s));
  const M_ = mkBuf();
  const out = [];

  // ------------------------------------------------ 1. ANATOMICAL TORSO
  const tW = y => {
    const w0 = clamp((y - .90) / .18), w1 = clamp((y - 1.06) / .20), w2 = clamp((y - 1.24) / .20);
    return [[0, 1 - w0 * .65], [1, w0 * (1 - w1) * .85 + (1 - Math.abs(w0 - .5)) * .15], [2, w1 * (1 - w2 * .25) + w2 * .85], [3, Math.pow(w2, 2.5) * .65]];
  };
  M_.grid(32, 26, (u, t) => {
    const a = u * Math.PI * 2, sa = Math.sin(a), ca = Math.cos(a), y = lerp(.88, 1.445, t);
    // Width & depth profile (realistic Kandyan proportions)
    let rx = lerp(fm ? .158 : .146, fm ? .116 : .122, smooth(0, .38, t));
    rx = lerp(rx, (fm ? .142 : .168) * th, smooth(.36, .82, t));
    rx = lerp(rx, .054 * (fm ? .9 : 1), smooth(.86, 1, t));
    let rz = lerp(.102, .086 * th, smooth(0, .36, t));
    rz = lerp(rz, (fm ? .102 : .112) * th, smooth(.38, .78, t));
    rz = lerp(rz, .052 * (fm ? .9 : 1), smooth(.86, 1, t));
    let x = sa * rx, z = ca * rz;
    // Spine natural S-curve offset
    z += Math.sin(t * Math.PI * 1.15 - .45) * .014 - .005;
    // Subtle abdominal tone / navel
    const abs = smooth(.22, .62, t) * smooth(.0, .4, ca);
    z += abs * .006 * Math.cos(a * 1.5);
    const nav = gaus(y - 1.045, .016) * gaus(a, .12) * ca;
    z -= nav * .008;
    // Chest pectorals (men) or natural feminine bust
    if (!fm) {
      const pec = gaus(y - 1.305, .048) * (gaus(sa - .46, .28) + gaus(sa + .46, .28)) * smooth(.1, .75, ca);
      z += pec * .022 * th;
      // Sternum groove & clavicles
      z -= gaus(y - 1.31, .06) * gaus(a, .13) * smooth(.3, .9, ca) * .009;
      const clv = gaus(y - 1.395, .012) * smooth(.12, .72, Math.abs(sa)) * smooth(.15, .8, ca);
      z += clv * .009;
    } else {
      const bst = gaus(y - 1.265, .052) * (gaus(sa - .45, .24) + gaus(sa + .45, .24)) * smooth(.1, .85, ca);
      z += bst * .042;
    }
    // Glutes, back spine furrow & scapulae
    if (ca < 0) {
      const bc = -ca;
      const glu = gaus(y - .935, .055) * (gaus(sa - .42, .28) + gaus(sa + .42, .28)) * bc;
      z -= glu * (fm ? .032 : .022);
      const spf = smooth(.12, .85, t) * gaus(Math.abs(Math.atan2(sa, -ca)), .12) * bc;
      z += spf * .009;
      const scp = gaus(y - 1.315, .05) * (gaus(sa - .48, .22) + gaus(sa + .48, .22)) * bc;
      z -= scp * .014;
    }
    // Shoulder slope rounding into deltoid
    if (t > .74 && t < .95 && Math.abs(sa) > .65) {
      const sh = smooth(.65, .95, Math.abs(sa)) * gaus(t - .84, .065);
      x += Math.sign(sa) * sh * (fm ? .012 : .020);
    }
    let ao = 0;
    ao += gaus(y - 1.36, .04) * gaus(Math.abs(sa) - .98, .12) * .35;
    ao += nav * .45;
    if (!fm) ao += gaus(y - 1.255, .016) * smooth(.2, .8, Math.abs(sa)) * smooth(.2, .8, ca) * .28;
    else ao += gaus(y - 1.21, .02) * smooth(.2, .8, ca) * .3;
    ao += gaus(Math.abs(Math.atan2(sa, -ca)), .1) * smooth(0, -.5, ca) * .18;
    // Slightly warmer tone on shoulders/collarbone
    let c = mixC(sk, skWarm, smooth(.68, .92, t) * .22);
    c = mixC(c, skAO, clamp(ao));
    return [x, y, z, c, 0, tW(y)];
  }, true, 0);

  // ------------------------------------------------ 2. MUSCULAR ARMS & ARTICULATED HANDS
  for (const s of [1, -1]) {
    const bU = s > 0 ? 4 : 7, bF = bU + 1, bH = bU + 2, A = fm ? .84 : th;
    const armPts = [
      [s * .148, 1.402, -.008, .052 * A, .050 * A],
      [s * .178, 1.385, -.006, .055 * A, .052 * A],
      [s * .196, 1.320, -.006, .046 * A, .044 * A],
      [s * .214, 1.235, -.008, .043 * A, .041 * A],
      [s * .229, 1.155, -.011, .037 * A, .035 * A],
      [s * .238, 1.105, -.008, .036 * A, .036 * A],
      [s * .249, 1.040, .002, .039 * A, .035 * A],
      [s * .261, .965, .015, .032 * A, .029 * A],
      [s * .274, .885, .028, .025 * A, .022 * A],
      [s * .279, .855, .032, .027 * A, .019 * A],
    ];
    M_.tube(armPts, 16,
      (t, a) => {
        const sun = Math.sin(a) > 0 ? .18 : 0;
        const elbow = gaus(t - .54, .06) * .16;
        let c = mixC(sk, skWarm, sun * smooth(.05, .8, t));
        return mixC(c, skAO, elbow + (t < .08 ? .25 : 0));
      },
      () => 0,
      t => {
        if (t < .10) return [[2, lerp(.65, .15, t / .10)], [bU, lerp(.35, .85, t / .10)]];
        if (t < .46) return [[bU, 1]];
        if (t < .62) { const k = (t - .46) / .16; return [[bU, 1 - k], [bF, k]]; }
        if (t < .90) return [[bF, 1]];
        const k = (t - .90) / .10; return [[bF, 1 - k], [bH, k]];
      }, 0
    );
    // Palm (anatomical wedge)
    M_.grid(12, 6, (u, t) => {
      const a = u * Math.PI * 2, y = lerp(.868, .792, t);
      const rx = lerp(.022, .0145, t) * (fm ? .92 : 1), rz = lerp(.029, .036, t) * (fm ? .92 : 1);
      const x = s * (.279 + t * .005) + Math.sin(a) * rx;
      const z = .031 + t * .009 + Math.cos(a) * rz;
      const inner = s * Math.sin(a) < -.15 ? .55 : 0;
      const c = mixC(sk, pal, inner * smooth(.1, .7, t));
      return [x, y, z, c, 0, [[bH, 1]]];
    }, true, 1);
    // 4 tapered slightly curved fingers
    for (let f = 0; f < 4; f++) {
      const zOff = .012 + f * .018, len = [.058, .072, .068, .054][f] * (fm ? .92 : 1), rB = [.0086, .0092, .0088, .0076][f] * (fm ? .92 : 1);
      M_.tube([
        [s * .284, .800, zOff, rB, rB * .95],
        [s * .282, .800 - len * .52, zOff + .005, rB * .82, rB * .78],
        [s * .276, .800 - len, zOff + .011, rB * .62, rB * .58],
      ], 7, t => t > .8 ? mixC(sk, nail, .45) : mixC(sk, pal, .28), () => 0, () => [[bH, 1]], 0);
    }
    // Thumb
    M_.tube([
      [s * .276, .848, .056, .0125, .0115],
      [s * .271, .818, .076, .0102, .0094],
      [s * .266, .790, .090, .0082, .0076],
    ], 7, t => t > .78 ? mixC(sk, nail, .42) : mixC(sk, pal, .3), () => 0, () => [[bH, 1]], 0);
  }

  // ------------------------------------------------ 3. LEGS & REALISTIC BARE FEET
  for (const s of [1, -1]) {
    const bT = s > 0 ? 10 : 13, bS = bT + 1, bF = bT + 2;
    const legPts = [
      [s * .091, .920, .000, .082 * th, .084 * th],
      [s * .093, .780, .005, .074 * th, .076 * th],
      [s * .096, .620, .012, .058 * th, .062 * th],
      [s * .098, .500, .016, .050 * th, .051 * th],
      [s * .099, .445, .010, .048 * th, .047 * th],
      [s * .100, .345, -.004, .052 * th, .056 * th],
      [s * .100, .230, -.008, .042 * th, .044 * th],
      [s * .100, .125, -.010, .031 * th, .034 * th],
      [s * .100, .065, -.010, .029 * th, .032 * th],
    ];
    M_.tube(legPts, 16,
      t => mixC(sk, skAO, gaus(t - .48, .06) * .16 + smooth(.85, 1, t) * .18),
      () => 0,
      t => {
        if (t < .08) return [[0, lerp(.55, 0, t / .08)], [bT, lerp(.45, 1, t / .08)]];
        if (t < .44) return [[bT, 1]];
        if (t < .56) { const k = (t - .44) / .12; return [[bT, 1 - k], [bS, k]]; }
        if (t < .90) return [[bS, 1]];
        const k = (t - .90) / .10; return [[bS, 1 - k], [bF, k]];
      }, 0
    );
    // Foot body resting flush at y=0
    M_.tube([
      [s * .100, .036, -.052, .030, .032],
      [s * .100, .042, -.006, .036, .036],
      [s * .102, .032, .056, .039, .028],
      [s * .104, .022, .118, .041, .019],
    ], 12,
      (t, a) => {
        const dirt = smooth(.55, 1, t) * .25 + (Math.sin(a) < -.3 ? .35 : 0);
        return mixC(sk, skAO, dirt);
      },
      () => 0,
      () => [[bF, 1]], 0
    );
    // 5 sculpted toes
    for (let f = 0; f < 5; f++) {
      const tx = s * (.076 + f * .0155), rT = [.0128, .0096, .0088, .0080, .0070][f], ln = [.048, .046, .041, .035, .028][f];
      M_.tube([
        [tx, .017, .122, rT, rT * .88],
        [tx + s * (f - 1) * .002, .013, .122 + ln, rT * .72, rT * .62],
      ], 6, t => t > .72 ? mixC(sk, nail, .45) : mixC(sk, pal, .2), () => 0, () => [[bF, 1]], 0);
    }
  }
  out.push(M_.build());

  // ------------------------------------------------ 4. HIGH-RES SCULPTED HEAD, FACE, EYES, HAIR & BEARD
  const H_ = mkBuf();
  const hScale = fm ? .94 : 1;
  // Neck blending smoothly into jaw & trapezius
  H_.grid(24, 10, (u, t) => {
    const a = u * Math.PI * 2, sa = Math.sin(a), ca = Math.cos(a), y = lerp(1.40, 1.545, t);
    let rx = lerp(.054, .048, smooth(0, .5, t)) * (fm ? .88 : 1), rz = lerp(.052, .048, smooth(0, .5, t)) * (fm ? .88 : 1);
    let x = sa * rx, z = -.012 + ca * rz;
    if (!fm && ca > .2) z += gaus(y - 1.48, .016) * gaus(a, .22) * .007; // subtle Adam's apple
    // Sternocleidomastoid tendons
    z += smooth(0, .9, ca) * (gaus(Math.abs(a) - .46 - (1 - t) * .18, .12)) * .0045;
    const c = mixC(sk, skAO, smooth(.55, 1, t) * .28 + (ca < -.3 ? .14 : 0));
    const b2 = clamp(1 - t * 1.4);
    return [x, y, z, c, 0, [[2, b2 * .5], [3, 1 - b2 * .5]]];
  }, true, 0);

  // Sculpted anatomical head surface (48 x 36)
  H_.grid(48, 36, (u, tv) => {
    const theta = u * Math.PI * 2; // 0 = front (+Z), PI/2 = left (+X)
    const phi = lerp(-Math.PI * .49, Math.PI * .49, tv); // -pi/2 = chin/base, +pi/2 = crown
    const sp = Math.sin(phi), cp = Math.cos(phi), st = Math.sin(theta), ct = Math.cos(theta);
    const ad = Math.abs(Math.atan2(st, ct)); // 0 at exact front, PI at back
    // Base organic oval cranium
    let rx = .080 * hScale, ry = .118 * hScale, rz = .094 * hScale;
    let x = st * cp * rx, y = 1.632 + sp * ry, z = -.006 + ct * cp * rz;
    // Slight occipital fullness in back, wider parietal top, tapered jaw below
    if (ct < 0) z += ct * cp * .014 * smooth(-.25, .65, sp);
    if (sp < 0) {
      const jt = smooth(0, -.75, sp);
      x *= lerp(1, fm ? .62 : .70, jt * (.45 + .55 * smooth(0, 1, ct)));
      if (ct > 0) z -= jt * .010 * (1 - ct * .5);
    } else {
      x *= lerp(1, .94, smooth(.55, .95, sp));
    }
    // Forehead slope
    if (ct > .2 && sp > .25) z -= smooth(.25, .75, sp) * smooth(.2, 1, ct) * .009;
    // Cheekbones (zygomatic) & hollow cheeks
    const cheekY = gaus(sp + .14, .18), cheekA = gaus(ad - .62, .24) * smooth(.0, .6, ct);
    x += Math.sign(st) * cheekY * cheekA * (fm ? .007 : .009);
    z += cheekY * cheekA * .006;
    if (L.thin) {
      const hol = gaus(sp + .34, .15) * gaus(ad - .75, .24) * smooth(.0, .7, ct);
      x -= Math.sign(st) * hol * .0065; z -= hol * .004;
    }
    // Jaw angle & sculpted chin
    const chin = gaus(sp + .68, .17) * gaus(ad, .28) * smooth(.2, 1, ct);
    z += chin * (fm ? .012 : .017); y -= chin * .006;
    const jawA = gaus(sp + .50, .14) * gaus(ad - .95, .22);
    x += Math.sign(st) * jawA * (fm ? .004 : .009);
    // Brow ridge & eye sockets
    const brow = gaus(sp - .21, .065) * smooth(1.0, .1, ad) * smooth(.2, 1, ct);
    z += brow * (fm ? .004 : .0085);
    const eL = Math.hypot((ad - .385) / .175, (sp - .055) / .105);
    const sock = Math.exp(-eL * eL * 1.4) * smooth(.3, .9, ct);
    z -= sock * .0165;
    // Sculpted South Asian nose (narrow bridge, rounded tip, flared nostrils)
    const nBridge = smooth(.20, .06, sp) * smooth(-.30, -.12, sp) * gaus(ad, .085) * smooth(.45, 1, ct);
    const nProfile = lerp(.006, .0245, smooth(.20, -.20, sp));
    z += nBridge * nProfile;
    const nTip = gaus(sp + .21, .072) * gaus(ad, .10) * smooth(.55, 1, ct);
    z += nTip * .0075; y -= nTip * .003;
    const ala = gaus(sp + .235, .05) * gaus(ad - .145, .06) * smooth(.55, 1, ct);
    z += ala * .0095; x += Math.sign(st) * ala * .0055;
    // Philtrum & sculpted Cupid's bow lips
    const phil = gaus(sp + .34, .065) * gaus(ad, .048) * smooth(.6, 1, ct);
    z -= phil * .0028;
    const lipW = smooth(.30, .0, ad) * smooth(.6, 1, ct);
    const uLip = gaus(sp + .425, .036) * lipW * (1 - gaus(ad, .05) * .18);
    const lLip = gaus(sp + .495, .040) * lipW * smooth(.24, .04, ad);
    const mLine = gaus(sp + .460, .016) * smooth(.26, .0, ad) * smooth(.6, 1, ct);
    z += (uLip * .009 + lLip * .0105 - mLine * .0065);
    // Natural face coloring, AO shading, hairline, stubble/beard & lips
    let c = sk, m = 0;
    // Warm blush on cheeks, nose tip, under-eye soft AO
    const blush = gaus(sp + .14, .18) * gaus(ad - .54, .26) * smooth(.2, 1, ct) + nTip * .5;
    c = mixC(c, skWarm, clamp(blush * .42));
    const faceAO = sock * .34 + mLine * .62 + gaus(sp + .285, .032) * gaus(ad - .12, .08) * .62 + smooth(-.65, -.95, sp) * .32;
    c = mixC(c, skAO, clamp(faceAO));
    // Lips (material 9 = subtle satin sheen)
    const isLip = (uLip + lLip) > .38 && mLine < .52 && ad < .26;
    if (isLip) { c = mixC(lipC, skAO, mLine * .4); m = 9; }
    // Subtle dark hairline / shaved scalp shadow
    const hlY = .42 - .08 * gaus(ad - .62, .35) + .10 * gaus(ad, .38);
    const scalp = smooth(hlY - .06, hlY + .06, sp) + smooth(1.65, 1.25, ad) * smooth(-.55, .2, sp);
    if (L.hair === 'none') {
      // Shaved monk scalp micro-stubble sheen
      const buzz = clamp(smooth(hlY - .04, hlY + .08, sp) * .85 + smooth(1.4, 1.9, ad) * smooth(-.55, .2, sp) * .7);
      c = mixC(c, [sk[0] * .76, sk[1] * .74, sk[2] * .72], buzz * .55);
    } else if (scalp > .65 && !isLip && !(ct > .5 && sp < .24)) {
      c = mixC(c, hr, clamp((scalp - .65) * 2.5));
      if (scalp > .88) m = 2;
    }
    // Crisp high-res mustache & beard (zero SDF blurring!)
    if (L.beard && !isLip && ct > -.05) {
      const msh = gaus(sp + .345 + Math.pow(ad, 1.7) * .22, .042) * smooth(.36, .04, ad) * smooth(.62, 1, ct);
      const jawB = smooth(-.24, -.44, sp - Math.max(0, ad - .35) * .22) * smooth(-.92, -.72, sp) * smooth(.15, .5, ct + .42);
      const tx = noise(theta * 28, phi * 34);
      const k = clamp((msh * 1.15 + jawB * (L.grey ? 1 : .82)) * L.beard * (.78 + tx * .38));
      if (k > .18) {
        c = mixC(c, L.grey ? hr : hr2, clamp(k * .92));
        if (k > .58) m = 2;
      }
    }
    return [x, y, z, c, m, [[3, 1]]];
  }, true, 0);

  // Sculpted outer ears (left & right)
  for (const s of [1, -1]) {
    H_.grid(12, 10, (u, t) => {
      const a = u * Math.PI * 2, rx = .0085, rz = .0185, ry = .029 * hScale;
      const y = 1.622 + Math.sin(t * Math.PI - Math.PI * .5) * ry;
      const cr = Math.cos(t * Math.PI - Math.PI * .5);
      const x = s * (.0765 * hScale + cr * (.009 + Math.max(0, Math.sin(a)) * .006));
      const z = -.012 + Math.cos(a) * rz * cr;
      const hollow = Math.sin(a) < -.1 ? .52 : 0;
      const c = mixC(sk, skAO, hollow * cr);
      return [x, y, z, c, 0, [[3, 1]]];
    }, true, s < 0 ? 1 : 0);
    // Traditional Kandyan brass/gold disc earrings (thodu) for women
    if (L.jewel) {
      H_.tube([
        [s * .083 * hScale, 1.588, -.009, .0095, .003],
        [s * .086 * hScale, 1.588, -.009, .0095, .003],
      ], 12, () => gold, () => 8, () => [[3, 1]], 0);
    }
  }

  // Glossy realistic eyes + sculpted upper/lower eyelids + arched eyebrows
  for (const s of [1, -1]) {
    const ex = s * .0305 * hScale, ey = 1.638, ez = .0705 * hScale, er = .0116 * hScale;
    const eye = new THREE.SphereGeometry(er, 18, 14);
    const en = eye.attributes.position.count, ec = new Float32Array(en * 3);
    for (let i = 0; i < en; i++) {
      const px = eye.attributes.position.getX(i), py = eye.attributes.position.getY(i), pz = eye.attributes.position.getZ(i);
      const rr = Math.hypot(px, py);
      if (pz > .003 && rr < .0028 * hScale) ec.set([.003, .002, .002], i * 3); // pupil
      else if (pz > .003 && rr < .0056 * hScale) ec.set([.055, .024, .010], i * 3); // warm dark brown iris
      else if (pz > .003 && rr < .0063 * hScale) ec.set([.014, .009, .006], i * 3); // dark limbal ring
      else {
        const lidAO = clamp(smooth(.002, .009, py) * .42 + smooth(-.003, -.009, py) * .25);
        ec.set([lerp(.58, .30, lidAO), lerp(.53, .25, lidAO), lerp(.48, .22, lidAO)], i * 3);
      }
    }
    eye.translate(ex, ey, ez);
    eye.setAttribute('color', new THREE.BufferAttribute(ec, 3));
    eye.setAttribute('aM', new THREE.BufferAttribute(new Float32Array(en).fill(3), 1));
    const esi = new Uint16Array(en * 4), esw = new Float32Array(en * 4);
    for (let i = 0; i < en; i++) { esi[i * 4] = 3; esw[i * 4] = 1; }
    eye.setAttribute('skinIndex', new THREE.BufferAttribute(esi, 4));
    eye.setAttribute('skinWeight', new THREE.BufferAttribute(esw, 4));
    eye.deleteAttribute('uv');
    out.push(eye);
    // Upper lash/eyelid arc
    H_.tube([
      [ex - s * .0125, ey - .001, ez + .005, .0022, .002],
      [ex - s * .004, ey + .0068, ez + .0112, .0028, .0022],
      [ex + s * .006, ey + .0062, ez + .0104, .0028, .0022],
      [ex + s * .013, ey - .0012, ez + .004, .0020, .0018],
    ], 6, () => [.012, .008, .007], () => 2, () => [[3, 1]], 0);
    // Lower subtle eyelid rim
    H_.tube([
      [ex - s * .011, ey - .002, ez + .0055, .0018, .0016],
      [ex, ey - .0065, ez + .0106, .0022, .0018],
      [ex + s * .011, ey - .0022, ez + .0048, .0018, .0016],
    ], 5, () => mixC(sk, skAO, .32), () => 0, () => [[3, 1]], 0);
    // Sculpted arched eyebrow
    const brT = fm ? .0030 : L.grey ? .0050 : .0042;
    H_.tube([
      [ex - s * .016, ey + .0175, ez + .0118, brT * .95, brT * .72],
      [ex - s * .004, ey + .0225, ez + .0132, brT, brT * .75],
      [ex + s * .009, ey + .022, ez + .0102, brT * .88, brT * .70],
      [ex + s * .019, ey + .016, ez + .003, brT * .55, brT * .52],
    ], 6, () => hr, () => 2, () => [[3, 1]], 0);
  }

  // Authentic 1600s Kandyan hair cap, coiled kondē bun, curved comb (nāmi pana) & jasmine buds
  if (L.hair !== 'none') {
    H_.grid(36, 18, (u, t) => {
      const theta = u * Math.PI * 2;
      const st = Math.sin(theta), ct = Math.cos(theta), ad = Math.abs(Math.atan2(st, ct));
      // Smooth temple-to-nape hairline sweeping cleanly above forehead and down to nape
      const rim = ct > .35 ? lerp(.38, .33, smooth(.35, 1, ct)) : lerp(-.52, .38, smooth(-1, .35, ct));
      const phi = lerp(rim, Math.PI * .495, t);
      const sp = Math.sin(phi), cp = Math.cos(phi);
      const groove = Math.sin(theta * 24) * .0012 * (1 - t * .5);
      const rx = (.0835 + groove) * hScale, ry = .122 * hScale, rz = (.0985 + groove) * hScale;
      let x = st * cp * rx, y = 1.634 + sp * ry, z = -.012 + ct * cp * rz;
      if (ct < 0) z += ct * cp * .015;
      const c = mixC(hr, hr2, .3 + .3 * Math.sin(theta * 14));
      return [x, y, z, c, 2, [[3, 1]]];
    }, true, 0);
    // Coiled Kondē hair bun
    if (L.hair === 'bun') {
      const bx = 0, by = 1.652, bz = -.118 * hScale;
      H_.grid(20, 12, (u, t) => {
        const a = u * Math.PI * 2, b = t * Math.PI * 2;
        const R = .028, r = .0165 + Math.sin(a * 5 + b * 2) * .0018;
        return [bx + Math.cos(a) * (R + Math.cos(b) * r * .7), by + Math.sin(a) * (R + Math.cos(b) * r * .7), bz + Math.sin(b) * r * .85, mixC(hr, hr2, .25 + .25 * Math.cos(b)), 2, [[3, 1]]];
      }, true, 0);
      // Curved traditional Kandyan hair comb (nāmi pana / pānāwa)
      if (L.comb) {
        H_.sheet(16, 4, (u, t) => {
          const ang = lerp(-.92, .92, u);
          const rx = Math.sin(ang) * .068 * hScale, rz = -.025 + Math.cos(ang) * .038 * hScale - .015;
          const ry = 1.716 + Math.cos(ang) * .012 + t * (.026 * Math.cos(ang * .65));
          return [rx, ry, rz, mixC(combC, gold, t * .28), 8, [[3, 1]]];
        }, .0045, .8, 0);
      }
    } else {
      // Women's low draped nape kondē bun + brass hairpin + jasmine buds
      const by = 1.568, bz = -.114 * hScale;
      H_.grid(20, 12, (u, t) => {
        const a = u * Math.PI * 2, p = lerp(-Math.PI * .48, Math.PI * .48, t);
        const r = .040 + Math.sin(a * 6 + p * 3) * .002;
        return [Math.sin(a) * Math.cos(p) * r * 1.15, by + Math.sin(p) * r * .92, bz + Math.cos(a) * Math.cos(p) * r * .9, mixC(hr, hr2, .2 + .25 * Math.cos(p * 2)), 2, [[3, 1]]];
      }, true, 0);
      // Brass hairpin
      H_.tube([[-.058, by + .018, bz + .008, .0024, .0024], [.062, by - .012, bz - .004, .0014, .0014]], 6, () => gold, () => 8, () => [[3, 1]], 0);
      // Delicate jasmine flower garland tucked along upper bun
      for (let f = -3; f <= 3; f++) {
        const fa = f * .22;
        const jg = new THREE.SphereGeometry(.0075, 7, 6);
        jg.translate(Math.sin(fa) * .042, by + .034 + Math.cos(fa) * .008, bz + Math.cos(fa) * .018);
        const jn = jg.attributes.position.count, jc = new Float32Array(jn * 3);
        for (let i = 0; i < jn; i++) jc.set([.86, .84, .76], i * 3);
        jg.setAttribute('color', new THREE.BufferAttribute(jc, 3));
        jg.setAttribute('aM', new THREE.BufferAttribute(new Float32Array(jn).fill(1), 1));
        const jsi = new Uint16Array(jn * 4), jsw = new Float32Array(jn * 4);
        for (let i = 0; i < jn; i++) { jsi[i * 4] = 3; jsw[i * 4] = 1; }
        jg.setAttribute('skinIndex', new THREE.BufferAttribute(jsi, 4));
        jg.setAttribute('skinWeight', new THREE.BufferAttribute(jsw, 4));
        jg.deleteAttribute('uv');
        out.push(jg);
      }
    }
  }
  // Full sculpted dignified elder beard (adds realistic volume beyond painted jaw)
  if (L.grey) {
    H_.grid(16, 12, (u, t) => {
      const a = lerp(-1.05, 1.05, u);
      const y = lerp(1.555, 1.445, t);
      const spread = lerp(.054, .022, t);
      const x = Math.sin(a) * spread;
      const z = .036 + Math.cos(a) * lerp(.052, .032, t) + Math.sin(a * 5) * .0035 * t;
      return [x, y, z, mixC(hr, [.68, .66, .63], t * .35), 2, [[3, 1]]];
    }, false, 1);
  }
  out.push(H_.build());

  // ------------------------------------------------ 5. AUTHENTIC 1600s KANDYAN DRAPED CLOTHING
  const C_ = mkBuf();
  const skW = (x, y) => {
    const t = clamp((.99 - y) / (.99 - L.hem));
    const ls = 1 / (1 + Math.exp(-x / .034)), hw = smooth(0, .38, t), sh = smooth(.55, 1.08, t) * .52;
    return [[0, 1 - hw], [10, hw * ls * (1 - sh)], [11, hw * ls * sh], [13, hw * (1 - ls) * (1 - sh)], [14, hw * (1 - ls) * sh]];
  };

  // Lower wrap: Somana / Sarong / Redda / Andaraya (crisp pleats + razor-sharp woven borders!)
  const skirtTop = .995, skirtBot = L.hem;
  const skirtFn = (u, t, layer = 0) => {
    const a = u * Math.PI * 2, sa = Math.sin(a), ca = Math.cos(a);
    const y = lerp(skirtTop, skirtBot, t);
    const rxBase = lerp(fm ? .166 : .152, fm ? .210 : (L.hem > .45 ? .185 : .194), Math.pow(t, .85));
    const rzBase = lerp(fm ? .122 : .118, fm ? .175 : .155, Math.pow(t, .85));
    // Realistic vertical gravity pleats (smooth handloom folds, zero jagged noise!)
    const fold = (Math.sin(a * 6 + .4) * .0095 + Math.sin(a * 11 - .8) * .0048 + Math.cos(a * 16 + .2) * .0022) * smooth(.05, .85, t);
    const r = layer * .005;
    const x = sa * (rxBase + fold + r);
    const z = .004 + ca * (rzBase + fold * .85 + r);
    // Razor-sharp horizontal woven Kandyan border bands near bottom hem
    let c = cl;
    const bShade = .92 + .08 * Math.sin(a * 6 + .4) + .04 * Math.sin(a * 11 - .8);
    c = [c[0] * bShade, c[1] * bShade, c[2] * bShade];
    if (t > .80 && t < .835) c = br2;
    else if (t >= .835 && t < .915) c = br1;
    else if (t >= .915 && t < .942) c = br2;
    else if (t > .965) c = [cl[0] * .84, cl[1] * .84, cl[2] * .84];
    if (t < .07) c = mixC(c, [c[0] * .76, c[1] * .76, c[2] * .76], (1 - t / .07) * .45);
    return [x, y, z, c, 1, skW(x, y)];
  };
  C_.grid(48, 22, (u, t) => skirtFn(u, t, 0), true, 1);
  // Crisp rolled bottom hem lip so skirt never appears hollow from underneath
  C_.grid(48, 2, (u, t) => {
    const p = skirtFn(u, 1, -t * 1.4);
    p[1] -= t * .004;
    p[3] = [p[3][0] * .62, p[3][1] * .62, p[3][2] * .62];
    return p;
  }, true, 1);

  // Center-front draped pleat panel (neriya)
  if (!L.robe) {
    C_.sheet(14, 14, (u, t) => {
      const a = lerp(-.26, .26, u) + (fm ? .12 : 0);
      const y = lerp(.985, Math.max(.26, L.hem + .05), t);
      const pl = Math.sin(u * Math.PI * 5) * .011 * smooth(0, .5, t);
      const rx = lerp(.145, .185, t), rz = lerp(.126, .162, t) + pl;
      let c = u < .09 || u > .91 ? br2 : cl;
      if (t > .86 && t < .94) c = br1;
      return [Math.sin(a) * rx, y, Math.cos(a) * rz, c, 1, skW(Math.sin(a) * rx, y)];
    }, .006, .78, 0);
  }

  // Folded waist sash (pattiya / kamba) with crisp edge stripes
  const sashC = L.sash || cl, sashE = L.sashEdge || br2;
  if (!L.robe && !fm) {
    C_.grid(42, 8, (u, t) => {
      const a = u * Math.PI * 2, sa = Math.sin(a), ca = Math.cos(a);
      const y = lerp(1.028, .942, t);
      const bulge = Math.sin(t * Math.PI) * .010;
      const rx = .158 + bulge, rz = .124 + bulge;
      const c = (t < .14 || t > .86) ? sashE : sashC;
      return [sa * rx, y, .004 + ca * rz, mixC(c, [c[0] * .8, c[1] * .8, c[2] * .8], (1 - Math.sin(t * Math.PI)) * .35), 1, [[0, 1 - t * .15], [1, t * .15]]];
    }, true, 1);
    // Tucked sash knot & short drape tab on right hip
    C_.sheet(8, 10, (u, t) => {
      const a = lerp(-.95, -.52, u);
      const y = lerp(.965, .74, t);
      const r = .156 + t * .022;
      const c = t > .84 ? sashE : sashC;
      return [Math.sin(a) * r, y, .004 + Math.cos(a) * .128 + Math.sin(u * Math.PI * 3) * .006, c, 1, [[0, 1 - t * .35], [13, t * .35]]];
    }, .006, .76, 0);
  }

  // Men's crisp draped Uttariya / Saluwa shoulder cloth (pilgrim & elder)
  if (L.shawl === 1) {
    const shC = cl.map(v => Math.min(1, v * 1.03));
    C_.sheet(14, 34, (u, t) => {
      // Sweeps gracefully from right hip front → diagonally up chest → over left shoulder → down back to right hip
      const w = (u - .5) * .115;
      const fold = Math.sin(u * Math.PI * 4) * .009;
      let px, py, pz, bw;
      if (t < .5) {
        const k = t * 2;
        px = lerp(-.135, .105, k) + w * .68;
        py = lerp(1.01, 1.435, k) + w * .22;
        pz = lerp(.118, .018, k) + Math.sin(k * Math.PI) * .042 + fold;
        bw = k < .4 ? [[1, 1 - k], [2, k]] : [[2, 1]];
      } else {
        const k = (t - .5) * 2;
        px = lerp(.105, -.135, k) + w * .68;
        py = lerp(1.435, 1.01, k) + w * .22;
        pz = lerp(.018, -.108, k) - Math.sin(k * Math.PI) * .038 - fold;
        bw = k > .6 ? [[1, k - .2], [2, 1.2 - k]] : [[2, 1]];
      }
      const c = (u < .09 || u > .91) ? br1 : (t < .07 || t > .93) ? br2 : shC;
      return [px, py, pz, c, 1, bw];
    }, .0065, .80, 0);
  }

  // Women's fitted Kandyan Hatta short-sleeved blouse + flowing Osariya drape + hip frill + brass jewelry
  if (L.shawl === 2) {
    const bE = L.blouseEdge || br1;
    // Fitted blouse torso
    C_.grid(36, 18, (u, t) => {
      const a = u * Math.PI * 2, sa = Math.sin(a), ca = Math.cos(a), y = lerp(.995, 1.40, t);
      const neckCut = ca > .2 ? gaus(a, .48) * smooth(.72, 1, t) * .075 : 0;
      const yy = y - neckCut;
      let rx = lerp(.130, .148, smooth(.3, .85, t)), rz = lerp(.094, .106, smooth(.3, .85, t));
      const bst = gaus(yy - 1.265, .052) * (gaus(sa - .45, .24) + gaus(sa + .45, .24)) * smooth(.1, .85, ca);
      const z = Math.sin(t * Math.PI * 1.15 - .45) * .014 - .005 + ca * rz + bst * .045;
      const x = sa * rx;
      const c = t > .92 || t < .06 ? bE : c2;
      return [x, yy, z, c, 1, tW(yy)];
    }, true, 0);
    // Short blouse sleeves
    for (const s of [1, -1]) {
      const bU = s > 0 ? 4 : 7;
      C_.tube([
        [s * .152, 1.396, -.006, .050, .048],
        [s * .182, 1.378, -.006, .052, .050],
        [s * .206, 1.280, -.006, .045, .043],
      ], 14, t => t > .84 ? bE : c2, () => 1, t => t < .2 ? [[2, .5], [bU, .5]] : [[bU, 1]], 0);
      // Paired brass wrist bangles
      if (L.jewel) {
        for (const o of [0, .013]) {
          C_.grid(16, 2, (u, t) => {
            const a = u * Math.PI * 2;
            const r = .0295 + Math.sin(t * Math.PI) * .003;
            return [s * .272 + Math.sin(a) * r, .902 + o + t * .007, .026 + Math.cos(a) * r * .92, gold, 8, [[bU + 1, 1]]];
          }, true, 0);
        }
      }
    }
    // Osariya pleated hip frill (neriya)
    C_.sheet(20, 6, (u, t) => {
      const a = lerp(-.9, 1.35, u);
      const y = lerp(1.01, .905, t);
      const fl = Math.sin(u * Math.PI * 9) * .014 * t;
      const r = .152 + t * .036 + fl;
      const c = t > .82 ? br1 : cl;
      return [Math.sin(a) * r, y, .004 + Math.cos(a) * (r * .78), c, 1, [[0, 1]]];
    }, .005, .8, 0);
    // Flowing diagonal Osariya drape (pota) over left shoulder
    C_.sheet(14, 34, (u, t) => {
      const w = (u - .5) * .13, fold = Math.sin(u * Math.PI * 5) * .009;
      let px, py, pz, bw;
      if (t < .5) {
        const k = t * 2;
        px = lerp(-.148, .105, k) + w * .65;
        py = lerp(.96, 1.43, k) + w * .2;
        pz = lerp(.115, .022, k) + Math.sin(k * Math.PI) * .055 + fold;
        bw = k < .4 ? [[1, 1 - k], [2, k]] : [[2, 1]];
      } else {
        const k = (t - .5) * 2;
        px = lerp(.105, .07, k) + w * .85;
        py = lerp(1.43, .82, k);
        pz = lerp(.022, -.145, k) - Math.sin(k * Math.PI) * .03 - fold;
        bw = k > .6 ? [[0, k - .3], [2, 1.3 - k]] : [[2, 1]];
      }
      const c = (u < .10 || u > .90) ? br1 : (t > .91) ? br2 : cl;
      return [px, py, pz, c, 1, bw];
    }, .006, .8, 0);
    // Delicate brass necklace / pendant resting on collarbone
    if (L.jewel) {
      C_.grid(22, 2, (u, t) => {
        const a = lerp(-1.15, 1.15, u);
        const y = 1.388 - Math.cos(a) * .048 + t * .007;
        const x = Math.sin(a) * .076, z = -.004 + Math.cos(a) * .086;
        return [x, y, z, gold, 8, [[2, 1]]];
      }, false, 0);
      C_.tube([[0, 1.338, .086, .009, .005], [0, 1.320, .090, .007, .004]], 8, () => gold, () => 8, () => [[2, 1]], 0);
    }
  }

  // Authentic Buddhist Monk's Chīvara (burnt-saffron draped robe leaving right shoulder bare)
  if (L.robe) {
    const rbD = L.border, rbL = L.border2;
    // Diagonal draped upper robe (uttarasanga)
    C_.grid(40, 22, (u, t) => {
      const a = u * Math.PI * 2, sa = Math.sin(a), ca = Math.cos(a);
      // Right shoulder bare: top edge dips cleanly down on -X side under right armpit
      const dip = smooth(.1, -.95, sa) * .20;
      const y = lerp(.965, 1.432 - dip, t);
      const fold = Math.sin(t * 22 + sa * 5) * .006 + Math.sin(a * 6 + t * 3) * .008;
      const rx = lerp(.166, .178 - dip * .16, smooth(0, .85, t)) + fold;
      const rz = lerp(.126, .118, smooth(0, .85, t)) + fold;
      const c = t > .90 ? rbD : mixC(cl, rbL, Math.sin(t * 22 + sa * 5) * .22 + .22);
      return [sa * rx, y, .004 + ca * rz, c, 1, tW(y)];
    }, true, 0);
    // Flowing folded robe drape over left arm & shoulder
    C_.sheet(16, 22, (u, t) => {
      const a = lerp(.1, 2.9, u);
      const y = lerp(1.43, .88, t);
      const r = lerp(.076, .098, t) + Math.sin(u * Math.PI * 6) * .008;
      const x = .168 + t * .068 + Math.sin(a) * r * .72;
      const z = -.006 + Math.cos(a) * r;
      const c = u < .12 ? rbD : mixC(cl, rbL, .18 + .2 * Math.sin(u * Math.PI * 6));
      return [x, y, z, c, 1, t < .45 ? [[2, 1 - t], [4, t]] : [[4, .6], [5, .4]]];
    }, .007, .75, 0);
  }
  out.push(C_.build());

  return geoCache[kind] = merge(out);
}
function merge(list) { const g = new THREE.BufferGeometry(), I = []; let o = 0; const A = {}; for (const k of ['position', 'normal', 'color', 'aM', 'skinIndex', 'skinWeight']) A[k] = []; for (const m of list) { for (const k in A) A[k].push(m.attributes[k]); for (const i of m.index.array) I.push(i + o); o += m.attributes.position.count; } for (const k in A) { const s = A[k][0].itemSize, T = k === 'skinIndex' ? Uint16Array : Float32Array, a = new T(o * s); let p = 0; for (const b of A[k]) { a.set(b.array, p); p += b.array.length; } g.setAttribute(k, new THREE.BufferAttribute(a, s)); } g.setIndex(I); g.computeBoundingSphere(); g.boundingSphere.radius *= 1.5; return g; }
function rig(geo, joints) {
  const bones = joints.map(() => new THREE.Bone()), root = new THREE.Group(); joints.forEach((j, i) => { const b = bones[i]; if (j[3] < 0) { b.position.set(j[0], j[1], j[2]); root.add(b); } else { const p = joints[j[3]]; b.position.set(j[0] - p[0], j[1] - p[1], j[2] - p[2]); bones[j[3]].add(b); } });
  const m = new THREE.SkinnedMesh(geo, getMat()); m.castShadow = true; m.receiveShadow = true; root.add(m); root.updateMatrixWorld(true); m.bind(new THREE.Skeleton(bones)); m.boundingSphere = geo.boundingSphere.clone(); return { root, bones, mesh: m, far(d) { const g = geo.lod && d > 17 ? geo.lod : geo; if (m.geometry !== g) m.geometry = g; }, rest: bones.map(b => b.position.clone()) };
}

// Pose channels, all in radians except y (hip height offset in metres)
const CH = ['y', 'z', 'lean', 'roll', 'yaw', 'spx', 'chx', 'chy', 'hx', 'hy', 'hz', 'uaLx', 'uaLz', 'uaLy', 'faL', 'haL', 'uaRx', 'uaRz', 'uaRy', 'faR', 'haR', 'thLx', 'thLz', 'shL', 'ftL', 'thRx', 'thRz', 'shR', 'ftR'];
const S = Math.sin, C = Math.cos;
export const GRAB = [.5, .75];
export const POSES = {
  idle: (t) => ({ spx: .02 + S(t * 1.3) * .012, chx: -.02 + S(t * 1.3 + .4) * .015, uaLx: .04, uaRx: .02, faL: .28, faR: .25, uaLz: -.06, uaRz: .06, hy: S(t * .31) * .18, hx: .04 + S(t * .43) * .04, thLx: -.05, thRx: .05, shL: .06, shR: .04, y: -.006, roll: S(t * .5) * .01 }),
  walk: (t, p, k = 1) => { const a = .44 * k, c = q => Math.max(0, S(q)); return { y: -.018 - .018 * C(p * 2), lean: .05 * k, spx: .02, chy: S(p) * .11, yaw: -S(p) * .07, roll: C(p) * .02, hx: .02, hy: -S(p) * .05, thLx: -S(p) * a - .06, thRx: S(p) * a - .06, shL: .1 + .95 * k * Math.pow(c(p + 1.25 + Math.PI * .5 - Math.PI * .5), 1.4) * (C(p) > -.2 ? 1 : .4), shR: .1 + .95 * k * Math.pow(c(p + 1.25 + Math.PI), 1.4) * (-C(p) > -.2 ? 1 : .4), ftL: S(p + .5) * .22, ftR: -S(p + .5) * .22, uaLx: S(p) * .42 * k, uaRx: -S(p) * .42 * k, faL: .3 + .2 * Math.max(0, -S(p)), faR: .3 + .2 * Math.max(0, S(p)), uaLz: -.05, uaRz: .05 }; },
  run: (t, p) => { const c = q => Math.max(0, S(q)); return { y: -.04 + .045 * Math.abs(C(p)), lean: .2, spx: .05, chy: S(p) * .22, yaw: -S(p) * .1, hx: -.12, thLx: -S(p) * .85 - .22, thRx: S(p) * .85 - .22, shL: .3 + 1.45 * Math.pow(c(p + 1.35), 1.2), shR: .3 + 1.45 * Math.pow(c(p + 1.35 + Math.PI), 1.2), ftL: S(p + .5) * .35, ftR: -S(p + .5) * .35, uaLx: S(p) * .8, uaRx: -S(p) * .8, faL: 1.35, faR: 1.35, uaLz: -.12, uaRz: .12 }; },
  climb: (t, p) => { const w = POSES.walk(t, p, 1.05); return { ...w, lean: .3, spx: .12, hx: -.22, thLx: w.thLx * 1.05 - .34, thRx: w.thRx * 1.05 - .34, shL: w.shL + .32, shR: w.shR + .32, uaRx: -.75 - S(p) * .18, faR: .8, uaLx: -.18 + S(p) * .35 }; },
  steep: (t, p) => ({ y: -.12 + .03 * C(p * 2), lean: .62, spx: .16, hx: -.5, thLx: -.85 - S(p) * .55, thRx: -.85 + S(p) * .55, shL: 1.1 + S(p) * .45, shR: 1.1 - S(p) * .45, ftL: -.2, ftR: -.2, uaLx: -1.5 + S(p) * .55, uaRx: -1.5 - S(p) * .55, faL: .7 - S(p) * .4, faR: .7 + S(p) * .4, uaLz: -.1, uaRz: .1 }),
  wade: (t, p) => { const w = POSES.walk(t, p, .7); return { ...w, uaLz: .65 + S(p) * .12, uaRz: -.65 + S(p) * .12, uaLx: -.35, uaRx: -.35, faL: .7, faR: .7, lean: .1, roll: S(p) * .05 }; },
  jump: () => ({ y: 0, lean: .1, thLx: -.95, thRx: -.25, shL: 1.15, shR: .75, uaLx: -.7, uaRx: -.4, uaLz: .5, uaRz: -.5, faL: .8, faR: .7, ftL: .3, ftR: .4 }),
  slip: (t) => ({ y: -.42, z: -.1, lean: -.42, spx: .2, hx: .35, thLx: -1.35, thRx: -.75, shL: .75, shR: 1.35, uaLx: .75, uaRx: .55, uaLz: .7, uaRz: -.8, faL: .35, faR: .4, roll: .1 }),
  down: () => ({ y: -.80, z: 0, lean: 1.42, spx: .1, hx: -.35, thLx: -.15, thRx: -.35, shL: .3, shR: .75, uaLx: -2.1, uaRx: -1.4, uaLz: .3, uaRz: -.4, faL: 1.2, faR: 1.1 }),
  sit: (t) => ({ y: -.735, lean: .04, spx: .2 + S(t * 1.1) * .015, chx: .08, hx: .06 + S(t * .4) * .05, hy: S(t * .23) * .25, thLx: -1.42, thRx: -1.42, thLz: .78, thRz: -.78, shL: 2.3, shR: 2.25, uaLx: -.55, uaRx: -.55, uaLz: .06, uaRz: -.06, faL: .75, faR: .75 }),
  squat: (t) => ({ y: -.58, lean: .3, spx: .22, hx: .0, thLx: -2.05, thRx: -2.05, thLz: .28, thRz: -.28, shL: 2.35, shR: 2.35, ftL: -.25, ftR: -.25, uaLx: -1.05 + S(t * 2.1) * .12, uaRx: -1.15 + S(t * 2.1 + 1) * .16, faL: .8, faR: .75 }),
  crouch: (t) => ({ y: -.38, lean: .34, spx: .22, hx: -.28, hy: S(t * .31) * .12, thLx: -1.18, thRx: -.92, thLz: .16, thRz: -.16, shL: 1.52, shR: 1.38, ftL: -.18, ftR: -.22, uaLx: -.52, uaRx: -.48, uaLz: -.14, uaRz: .14, faL: .78, faR: .74 }),
  crouchWalk: (t, p, k = 1) => { const w = POSES.walk(t, p, .72 * k); return { ...w, y: -.38 - .025 * C(p * 2), lean: .36, spx: .22, hx: -.3, thLx: w.thLx * .82 - .95, thRx: w.thRx * .82 - .95, thLz: .14, thRz: -.14, shL: w.shL * .65 + 1.28, shR: w.shR * .65 + 1.28, ftL: w.ftL - .16, ftR: w.ftR - .16, uaLx: w.uaLx * .55 - .35, uaRx: w.uaRx * .55 - .35, faL: .72, faR: .72 }; },
  drink: (t) => ({ ...POSES.idle(t), spx: -.1, chx: -.1, hx: -.55, uaRx: -2.25, faR: 1.1, uaRz: -.1, uaLx: -.2 }),
  eat: (t) => ({ ...POSES.idle(t), hx: .18, uaRx: -1.15, uaRy: -.45, faR: 1.85 + S(t * 4) * .22, uaLx: -.8, faL: 1.2, uaLy: .35 }),
  light: (t) => ({ ...POSES.idle(t), hx: .3, spx: .12, uaLx: -1.05, faL: .95, uaRx: -1.0, faR: 1.2 + S(t * 9) * .12, uaRy: -.4, uaLy: .3 }),
  reach: (t) => ({ ...POSES.idle(t), y: -.3, lean: .5, spx: .22, thLx: -1.05, thRx: -.65, shL: 1.25, shR: 1.1, uaRx: -1.2, faR: .3, hx: -.1 }),
  pray: (t) => ({ ...POSES.idle(t), hx: .3, spx: .05, uaLx: -1.02, uaRx: -1.02, uaLy: .52, uaRy: -.52, faL: 1.72, faR: 1.72, uaLz: -.12, uaRz: .12, haL: .1, haR: .1 }),
  kneel: (t) => ({ y: -.47, lean: .12 + S(t * .5) * .04, spx: .16, hx: .32, thLx: -.12, thRx: -.12, shL: 1.62, shR: 1.62, ftL: .7, ftR: .7, uaLx: -1.02, uaRx: -1.02, uaLy: .52, uaRy: -.52, faL: 1.72, faR: 1.72 }),
  hoe: (t) => { const q = (S(t * 2.4) + 1) / 2; return { y: -.07, lean: .28 + .3 * q, spx: .14, hx: -.05, thLx: -.55, thRx: .12, shL: .5, shR: .35, uaLx: -2.1 + 1.25 * q, uaRx: -1.8 + 1.25 * q, faL: .5, faR: .65, uaLy: .3, uaRy: -.3 }; },
  carry: (t, p) => ({ ...POSES.walk(t, p, .8), uaRx: -2.95, faR: .9, uaRz: -.15, hx: 0, lean: 0 }),
  talk: (t) => ({ ...POSES.idle(t), uaRx: -.55 + S(t * 1.7) * .22, faR: 1.25 + S(t * 2.3) * .28, uaRz: -.12, hy: S(t * .9) * .16, hx: S(t * 1.9) * .05 }),
  sling: (t, p, k = 0) => { const w = k < .55, a = k * 34; return { ...POSES.idle(t), chy: w ? -.45 : .5, yaw: w ? -.2 : .2, lean: w ? -.06 : .2, thLx: -.35, thRx: .3, shR: .3, shL: .2, y: -.06, uaRx: w ? -2.55 + S(a) * .3 : lerp(-2.3, -.7, clamp((k - .55) * 5)), uaRz: w ? C(a) * .35 : -.1, faR: w ? .7 : .15, uaLx: -1.35, faL: .25 }; },
  bow: (t, p, k = 0) => { const d = clamp(k, 0, 1); return { ...POSES.idle(t), chy: lerp(.28, .48, d), yaw: lerp(-.08, -.18, d), lean: .03, thLx: -.16, thRx: .20, shL: .14, shR: .12, y: -.03, uaRx: lerp(-1.26, -1.54, d), uaRy: 0, uaRz: lerp(-.22, -.40, d), faR: lerp(.28, .10, d), uaLx: -1.56, uaLy: 1.56, uaLz: lerp(.16, 0, d), faL: lerp(.82, 1.98, d), hy: lerp(-.20, -.38, d), hx: -.02 }; },
  chain: (t, p, k = 0) => { const w = k * 2 - 1; return { ...POSES.steep(t, w * 1.5708), lean: .42, yaw: 0, uaLx: -1.75 + w * .4, uaRx: -1.75 - w * .4, uaLz: GRAB[0], uaRz: GRAB[1], uaLy: 0, uaRy: 0, faL: .35 - w * .25, faR: .35 + w * .25 }; },
  strike: (t, p, k = 0) => ({ ...POSES.idle(t), lean: k < .4 ? -.08 : .35, thLx: -.55, thRx: .25, shL: .4, y: -.08, uaRx: k < .4 ? -2.7 : -.75, uaLx: k < .4 ? -2.5 : -.7, faR: k < .4 ? .8 : .25, faL: k < .4 ? .9 : .35, uaLy: .35, uaRy: -.35 }),
  shout: (t) => ({ ...POSES.idle(t), lean: -.08, spx: -.12, hx: -.28, uaLx: -1.25, uaRx: -1.25, uaLy: .55, uaRy: -.55, faL: 2.05, faR: 2.05 }),
  stick: { uaRx: -.55, faR: .95, uaRz: -.05 }, torch: { uaLx: -.95, faL: 1.0, uaLz: .12 },
};
export function makeHuman(kind, scale = 1) {
  const r = rig(human(kind), J); r.root.scale.setScalar(scale); const cur = {}; for (const c of CH) cur[c] = 0; const b = r.bones; let ph = Math.random() * 6; const old = LOOK[kind].thin ? .16 : 0;
  const H = { ...r, kind, cur, phase: ph, t: Math.random() * 50, over: null,
    pose(target, dt, k = 9) {
      for (const c of CH) cur[c] = damp(cur[c], (target[c] || 0), k, dt); const p = cur, o = old;
      b[0].position.set(0, r.rest[0].y + p.y, r.rest[0].z + p.z); b[0].rotation.set(p.lean + o * .4, p.yaw, p.roll); b[1].rotation.set(p.spx + o, 0, 0); b[2].rotation.set(p.chx + o * .5, p.chy, 0); b[3].rotation.set(p.hx - o * 1.1, p.hy, p.hz);
      b[4].rotation.set(p.uaLx, -p.uaLy, p.uaLz - .02); b[5].rotation.set(-p.faL, 0, 0); b[6].rotation.set(-p.haL, 0, 0); b[7].rotation.set(p.uaRx, -p.uaRy, p.uaRz + .02); b[8].rotation.set(-p.faR, 0, 0); b[9].rotation.set(-p.haR, 0, 0);
      const comp = -p.lean; b[10].rotation.set(p.thLx + comp, 0, p.thLz); b[11].rotation.set(p.shL, 0, 0); b[12].rotation.set(p.ftL, 0, 0); b[13].rotation.set(p.thRx + comp, 0, p.thRz); b[14].rotation.set(p.shR, 0, 0); b[15].rotation.set(p.ftR, 0, 0);
    } };
  return H;
}

// ------------------------------------------------------------ four-legged animals
const Q = { body: 0, chest: 1, neck: 2, head: 3, tail: 4, FL: 5, FR: 8, HL: 11, HR: 14, trunk: 17, earL: 21, earR: 22, tail2: 23 };
const ANI = {
  elephant() {
    const c = [.062, .054, .048], P = [], a = (b, p, q, r0, r1, o = {}) => P.push(cap(b, p, q, r0, r1, c, { m: 4, k: .22, ...o }));
    a(0, [0, 1.72, -.75], [0, 1.78, -.1], .66, .74, { s: [.92, 1], k: .3 }); a(1, [0, 1.74, .1], [0, 1.74, .55], .72, .6, { s: [.88, 1], k: .3 }); a(0, [0, 2.1, -.5], [0, 2.18, .1], .34, .34, { k: .4 }); a(2, [0, 1.95, .75], [0, 2.12, 1.08], .44, .4, { k: .25 }); a(3, [0, 2.22, 1.28], [0, 2.36, 1.2], .36, .33, { k: .2 }); for (const s of [1, -1]) { a(3, [s * .13, 2.58, 1.2], [s * .12, 2.55, 1.28], .17, .16, { k: .12 }); a(3, [s * .16, 2.1, 1.42], [s * .15, 1.98, 1.46], .13, .11, { k: .1 }); }
    const T = [[0, 2.06, 1.58], [0, 1.68, 1.76], [0, 1.22, 1.78], [0, .78, 1.72], [0, .42, 1.76]]; a(3, [0, 2.25, 1.42], T[0], .26, .2, { k: .15 }); for (let i = 0; i < 4; i++) a(17 + i, T[i], T[i + 1], .185 - i * .035, .15 - i * .032, { k: .05 });
    for (const s of [1, -1]) { const e = s > 0 ? 21 : 22; for (const [p, q, r] of [[[s * .36, 2.42, 1.12], [s * .48, 2.36, .92], .035], [[s * .37, 2.3, 1.12], [s * .56, 2.16, .66], .045], [[s * .37, 2.16, 1.14], [s * .56, 1.92, .68], .045], [[s * .37, 2.04, 1.16], [s * .5, 1.66, .86], .035], [[s * .53, 2.28, .72], [s * .55, 1.84, .72], .045], [[s * .45, 2.3, .98], [s * .47, 1.92, 1.0], .045]]) a(e, p, q, r, r * .8, { k: .17 });
      for (const [b, z, fr] of [[s > 0 ? 5 : 8, .52, 1], [s > 0 ? 11 : 14, -.82, 0]]) { const x = s * .36; a(b, [x, 1.5, z], [x, .92, z + (fr ? .02 : .08)], fr ? .3 : .34, .215, { k: .16 }); a(b + 1, [x, .92, z + (fr ? .02 : .08)], [x, .3, z], .21, .175, { k: .08 }); a(b + 2, [x, .24, z + .02], [x, .12, z + .03], .19, .205, { k: .06 }); for (let i = -1; i < 2; i++) P.push(cap(b + 2, [x + i * .1, .06, z + .19 - Math.abs(i) * .04], [x + i * .1, .04, z + .2 - Math.abs(i) * .04], .045, .045, [.32, .28, .22], { m: 6, k: .01 })); }
      P.push(cap(3, [s * .16, 1.98, 1.5], [s * .2, 1.78, 1.68], .038, .02, [.72, .66, .52], { m: 0, k: .02 })); }
    a(4, [0, 2.0, -1.35], [0, 1.4, -1.48], .07, .035, { k: .1 }); a(23, [0, 1.4, -1.48], [0, .95, -1.44], .035, .025); P.push(cap(23, [0, .95, -1.44], [0, .78, -1.44], .04, .02, [.03, .025, .02], { m: 2 }));
    const J = [[0, 1.75, -.3, -1], [0, 1.78, .2, 0], [0, 1.95, .72, 1], [0, 2.12, 1.05, 2], [0, 2.0, -1.33, 0]]; const legs = [[.36, .52, 1], [-.36, .52, 1], [.36, -.82, 0], [-.36, -.82, 0]]; for (const [x, z, f] of legs) J.push([x, 1.5, z, f], [x, .92, z + .03, J.length], [x, .28, z, J.length + 1]); for (let i = 0; i < 4; i++) J.push([...T[i], i ? 16 + i : 3]); J.push([.36, 2.25, 1.13, 3], [-.36, 2.25, 1.13, 3], [0, 1.4, -1.48, 4]); return { P, J, cs: .055, eyes: [.292, 2.2, 1.43, .036], kw: .1, h: 2.5, gait: { amp: .34, sw: .5, freq: 1 }, len: 1.4, pad: .15 };
  },
  quad(o) { // leopard, deer, boar, langur, buffalo share one builder
    const { H, L, r, neck, head, legR, col, m = 6, belly = col } = o, P = [], a = (b, p, q, r0, r1, x = {}) => P.push(cap(b, p, q, r0, r1, col, { m, k: r * .5, ...x })), zf = L * .5, zb = -L * .5, hs = o.hip || H;
    a(0, [0, hs - r * .8, zb], [0, H - r, 0], r * .92, r, { s: [.86, 1] }); a(1, [0, H - r, 0], [0, H - r * 1.05, zf], r, r * (o.chest || 1.02), { s: [.84, 1] }); P.push(cap(0, [0, H - r * 1.45, zb * .7], [0, H - r * 1.5, zf * .7], r * .7, r * .8, belly, { m, k: r * .5, s: [.8, 1] })); const nb = [0, H - r * .7, zf + r * .3], nt = [0, H + neck[1], zf + neck[0]]; a(2, nb, nt, o.nr || r * .62, (o.nr || r * .62) * (o.nt || .72), { s: [.8, 1] });
    const hc = [0, nt[1] + head * .12, nt[2] + head * .15], sn = [0, hc[1] - head * (o.sd || .45), hc[2] + head * (o.sl || .95)]; a(3, hc, [0, hc[1] - .01, hc[2] + head * .2], head * .46, head * .4, { k: head * .2, s: [.92, 1] }); a(3, [0, hc[1] - head * .08, hc[2] + head * .25], sn, head * .32, head * (o.sr || .17), { k: head * .25, s: [.85, 1] }); P.push(cap(3, [0, sn[1] + head * .05, sn[2] + head * (o.sr || .17) * .8], [0, sn[1] + head * .045, sn[2] + head * (o.sr || .17) * .82], head * .07, head * .07, [.03, .02, .018], { m: 3, k: head * .05 }));
    for (const s of [1, -1]) { const eb = [s * head * .3, hc[1] + head * .3, hc[2] - head * .08], ear = o.ear || .3; P.push(cap(3, eb, [s * head * (.3 + ear * (o.eo || .5)), eb[1] + head * ear, eb[2] - head * .05], head * .13, head * (o.ep || .09), col, { m: 6, k: head * .08, s: [1, .55] })); if (o.horn) { const h = o.horn; let p = [s * head * .15, hc[1] + head * .42, hc[2] - head * .1]; for (const q of h) { const e = [p[0] + s * q[0] * head, p[1] + q[1] * head, p[2] + q[2] * head]; P.push(cap(3, p, e, head * q[3], head * q[3] * .8, [.13, .1, .075], { m: 6, k: .01 })); if (q[4]) P.push(cap(3, p, [p[0] + s * .02, p[1] + head * .5, p[2] + head * .45], head * q[3] * .8, head * .02, [.2, .16, .12], { m: 6, k: .01 })); p = e; } } if (o.tusk) P.push(cap(3, [s * head * .16, sn[1] + head * .02, sn[2] - head * .1], [s * head * .24, sn[1] + head * .22, sn[2] - head * .06], head * .03, head * .012, [.5, .46, .36], { m: 0, k: .01 })); }
    const J = [[0, hs - r, zb * .4, -1], [0, H - r, zf * .3, 0], [...nb, 1], [...nt, 2], [0, hs - r * .5, zb - r * .8, 0]];
    for (const [s, f] of [[1, 1], [-1, 1], [1, 0], [-1, 0]]) { const x = s * r * .55, z = f ? zf : zb, y0 = (f ? H : hs) - r * 1.15, kn = y0 * .56, b = J.length, dz = f ? -.02 : -.1 * H; a(b, [x, y0 + r * .1, z], [x, kn, z + (f ? .02 : .06) * H], legR * (f ? 1.7 : 2.3), legR * 1.05, { k: r * .35, s: [.75, 1.1] }); a(b + 1, [x, kn, z + (f ? .02 : .06) * H], [x, y0 * .2, z + dz], legR, legR * .62, { k: .03 }); a(b + 2, [x, y0 * .2, z + dz], [x, legR * .7, z + (f ? .02 : -.04) * H], legR * .62, legR * .72, { k: .02 }); P.push(cap(b + 2, [x, legR * .6, z + (f ? .02 : -.04) * H], [x, legR * .45, z + (f ? .06 : .0) * H], legR * .85, legR * .7, o.foot || col, { m: 6, k: .02 })); J.push([x, y0, z, f], [x, kn, z + (f ? .02 : .06) * H, b], [x, y0 * .2, z + dz, b + 1]); }
    const T = o.tail || [r * 1.5, .3]; const t0 = J[4]; a(4, [0, t0[1], t0[2]], [0, t0[1] - T[0] * T[1], t0[2] - T[0] * .55], (T[2] || legR * .7), (T[2] || legR * .7) * .8); const t1 = [0, t0[1] - T[0] * T[1], t0[2] - T[0] * .55]; a(17, t1, [0, t1[1] - T[0] * T[1] * .6, t1[2] - T[0] * .6], (T[2] || legR * .7) * .8, (T[2] || legR * .6) * .7); J.push([...t1, 4]);
    return { P, J, cs: o.cs || r * .13, eyes: [head * .3, hc[1] + head * .12, hc[2] + head * .34, head * .05], kw: r * .16, h: H, len: L, gait: { amp: .5, sw: .85, freq: 1 }, pad: r * .15 };
  },
};
const SPEC = {
  elephant: () => ANI.elephant(),
  leopard: () => ANI.quad({ H: .68, L: .86, r: .16, neck: [.2, .05], head: .225, legR: .05, col: [.235, .125, .045], belly: [.33, .26, .18], m: 5, sl: .62, sd: .3, sr: .24, ear: .16, ep: .1, tail: [.62, .35, .032], nr: .13, nt: .85 }),
  deer: () => ANI.quad({ H: 1.02, L: .85, r: .2, neck: [.34, .38], head: .25, legR: .036, col: [.115, .055, .026], belly: [.22, .17, .12], m: 7, sl: 1, sd: .4, sr: .16, ear: .42, eo: 1, tail: [.16, .6, .035], nr: .13, nt: .6, horn: [[.25, .9, -.55, .05, 1], [.35, .9, .05, .042, 1], [-.1, .8, .45, .03]], foot: [.05, .04, .03] }),
  boar: () => ANI.quad({ H: .78, L: .78, r: .235, neck: [.24, -.1], head: .34, legR: .047, col: [.035, .029, .024], sl: 1.15, sd: .45, sr: .17, ear: .34, tail: [.22, .9, .014], nr: .22, nt: .85, chest: 1.12, hip: .7, tusk: 1, belly: [.032, .027, .023], foot: [.03, .025, .02] }),
  monkey: () => ANI.quad({ H: .46, L: .36, r: .098, neck: [.09, .07], head: .145, legR: .025, col: [.09, .075, .06], belly: [.17, .15, .12], sl: .42, sd: .28, sr: .24, ear: .18, eo: 1.2, tail: [.5, -.22, .017], nr: .07, cs: .015, foot: [.05, .04, .035] }),
  buffalo: () => ANI.quad({ H: 1.32, L: 1.25, r: .37, neck: [.45, -.08], head: .44, legR: .092, col: [.032, .029, .027], sl: 1.05, sd: .55, sr: .25, ear: .3, eo: 2.4, tail: [.6, 1.1, .025], nr: .25, horn: [[1.2, .12, -.35, .1], [.6, .5, -.45, .075], [-.25, .5, -.2, .05]], foot: [.03, .025, .02] }),
};
const aCache = {};
export function makeAnimal(kind) {
  const c = aCache[kind] || (aCache[kind] = (() => { const s = SPEC[kind](); if (geoCache[kind]) return { s, g: geoCache[kind] }; const g = mesh(s.P, s.cs, { kw: s.kw, cs: 40, pad: s.pad }), out = [g], [ex, ey, ez, er] = s.eyes; for (const q of [1, -1]) { const e = new THREE.SphereGeometry(er, 10, 8), n = e.attributes.position.count; e.translate(q * ex, ey, ez); const col = new Float32Array(n * 3); for (let i = 0; i < n; i++) col.set(kind === 'leopard' ? [.3, .24, .06] : [.02, .012, .008], i * 3); e.setAttribute('color', new THREE.BufferAttribute(col, 3)); e.setAttribute('aM', new THREE.BufferAttribute(new Float32Array(n).fill(3), 1)); const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4); for (let i = 0; i < n; i++) { si[i * 4] = 3; sw[i * 4] = 1; } e.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); e.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); out.push(e); } return { s, g: merge(out) }; })());
  const r = rig(c.g, c.s.J), b = r.bones, s = c.s, st = { head: 0, neck: 0, ear: 0, trunk: 0, tail: 0, crouch: 0, look: 0 }, el = kind === 'elephant';
  return { ...r, kind, spec: s, st, phase: Math.random() * 6, t: Math.random() * 40,
    animate(dt, speed, want = {}) {
      this.t += dt; const t = this.t; for (const k in st) st[k] = damp(st[k], want[k] || 0, 4, dt); const stride = s.len * (el ? 1.35 : 1.25 + speed * .16); this.phase += dt * speed / stride * Math.PI * 2; const p = this.phase, gal = !el && speed > 4.2, k = clamp(speed / (el ? 1.2 : 1.1)), A = (el ? .33 : lerp(.42, .72, clamp((speed - 1) / 5))) * k;
      const off = gal ? [0, .5, 2.9, 3.3] : [0, Math.PI, Math.PI * 1.5, Math.PI * .5]; [Q.FL, Q.FR, Q.HL, Q.HR].forEach((i, n) => { const q = p + off[n], sw = Math.max(0, C(q)), cr = st.crouch * (n < 2 ? .5 : -.45); b[i].rotation.x = -S(q) * A + cr; b[i + 1].rotation.x = (n < 2 ? 1 : .9) * sw * A * 1.5 * (n < 2 ? 1 : -.2) - cr * 1.6 + (n > 1 ? sw * A * .7 : 0); b[i + 2].rotation.x = sw * A * .9 + cr * 1.1; });
      b[0].position.y = r.rest[0].y + (gal ? S(p) * .07 * s.h : S(p * 2) * .012 * s.h * k) - st.crouch * s.h * .2 + S(t * 1.4) * .004 * s.h; b[0].rotation.set(gal ? S(p + .7) * .13 : 0, 0, el ? S(p) * .025 * k : 0); b[1].rotation.set(S(t * 1.4) * .012 - (gal ? S(p + .7) * .1 : 0), 0, 0);
      b[2].rotation.set(st.neck + S(p * 2) * .03 * k, st.look * .5, 0); b[3].rotation.set(st.head + S(t * .7) * .03, st.look * .6 + S(t * .4) * .06, 0); b[4].rotation.set(st.tail, S(t * 1.9) * .22, 0);
      if (el) { for (let i = 0; i < 4; i++) b[17 + i].rotation.set(-st.trunk * (.35 + i * .22) + S(t * .8 + i * .7) * .09, 0, S(t * .55 + i * .5) * .1); const f = S(t * (1.7 + st.ear)) * .5 + .5; b[21].rotation.y = -(.38 + st.ear * 1.15 + f * .32 * (1 - st.ear)); b[22].rotation.y = -b[21].rotation.y; b[23].rotation.set(.1, S(t * 2.1) * .35, 0); } else b[17].rotation.set(st.tail * .6 + .15 * S(t * 1.1), S(t * 1.6 + 1) * .4, 0);
    } };
}
export function makeSnake() {
  const N = 40, R = 8, g = new THREE.BufferGeometry(), P = new Float32Array((N + 1) * (R + 1) * 3), Nn = new Float32Array(P.length), U = [], I = [], c = []; for (let i = 0; i <= N; i++) for (let j = 0; j <= R; j++) { U.push(j / R, i / N * 12); const z = Math.abs((i * .5) % 2 - 1), d = j > R * .3 && j < R * .7 ? 1.5 : 1; c.push(...(z > .55 ? [.05, .035, .02] : [.27 * d, .2 * d, .1 * d])); if (i < N && j < R) { const a = i * (R + 1) + j; I.push(a, a + 1, a + R + 1, a + 1, a + R + 2, a + R + 1); } }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(I); const m = new THREE.Mesh(g, M({ vertexColors: true, roughness: .38, side: 2 }, { key: 'snake' })); m.castShadow = true; m.frustumCulled = false; const root = new THREE.Group(); root.add(m); let t = 0;
  return { root, kind: 'snake', animate(dt, sp, w = {}) { t += dt * (.4 + sp * 3); const pts = []; for (let i = 0; i <= N; i++) { const u = i / N, x = S(u * 11 - t * 3) * .11 * (sp > 0 ? 1 : .8 + u) * Math.min(1, u * 6), z = -u * 1.5; let y = .03, zz = z; if (w.rear && u < .22) { const q = 1 - u / .22; y = .03 + .36 * S(q * 1.5); zz = z - .1 * q + .12 * Math.pow(q, 4); } pts.push([x * (w.rear && u < .22 ? u * 4 : 1), y, zz]); } for (let i = 0; i <= N; i++) { const u = i / N, a = pts[Math.max(0, i - 1)], b = pts[Math.min(N, i + 1)], T = new V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), s = new V3(T.z, 0, -T.x).normalize(), n = new V3().crossVectors(T, s).multiplyScalar(-1); let r = .03 * Math.min(1, .55 + u * 5) * (1 - Math.pow(u, 3) * .92), w1 = i < 3 ? 1.35 : 1; if (w.rear && u > .06 && u < .17) w1 = 2.9; for (let j = 0; j <= R; j++) { const an = j / R * 6.283, k = (i * (R + 1) + j) * 3, nx = s.x * C(an) * w1 + n.x * S(an), ny = s.y * C(an) + n.y * S(an), nz = s.z * C(an) * w1 + n.z * S(an); P[k] = pts[i][0] + nx * r; P[k + 1] = pts[i][1] + ny * r; P[k + 2] = pts[i][2] + nz * r; Nn[k] = nx; Nn[k + 1] = ny; Nn[k + 2] = nz; } } g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; } };
}
export const bodyGeo = kind => LOOK[kind] ? human(kind) : (makeAnimal(kind), aCache[kind].g);
// Bodies worked out beforehand by bake.mjs: g near, lod far away. Without them prebuild() works them out here, which takes long on a phone.
export function useBody(kind, g, lod) { g.lod = lod; geoCache[kind] = g; }
export function prebuild(kind) { LOOK[kind] ? human(kind) : makeAnimal(kind); }
