// Player name and leaderboard. Uses Supabase if js/config.js sets BOARD.url; otherwise stores everything locally in localStorage.
import { store } from './core.js';
import { BOARD } from './config.js';
const uid = () => crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
let me = store.get('me') || {}; if (!me.key) { me.key = uid(); store.set('me', me); }
const remote = !!BOARD.url;
const localRows = () => { const d = store.get('localBoard'); return Array.isArray(d) ? d : []; };
const saveLocal = rows => store.set('localBoard', rows.slice(0, 100));
async function call(fn, body = {}) { const c = new AbortController(), t = setTimeout(() => c.abort(), 9000); try { const r = await fetch(`${BOARD.url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: BOARD.key, ...(BOARD.key.startsWith('ey') ? { authorization: 'Bearer ' + BOARD.key } : {}) }, body: JSON.stringify(body), signal: c.signal }); if (!r.ok) throw Error(r.status); return await r.json(); } finally { clearTimeout(t); } }
export const net = {
  on: true, uid, get name() { return me.name || ''; },
  async setName(n) {
    n = n.trim().replace(/[<>]/g, '').replace(/\s+/g, ' ');
    if (n.length < 2 || n.length > 16) return 'bad';
    if (!remote) {
      const oldName = me.name;
      me.name = n; me.late = 0; store.set('me', me);
      if (oldName && oldName !== n) {
        const rows = localRows();
        for (const r of rows) if (r.key === me.key) r.name = n;
        saveLocal(rows);
      }
      return 'ok';
    }
    let r; try { r = await call('sp_name', { p_key: me.key, p_name: n }); } catch { r = 'later'; }
    if (r === 'ok' || r === 'later') { me.name = n; me.late = r === 'later' ? 1 : 0; store.set('me', me); return 'ok'; }
    return r;
  },
  async save(S, phone, done = false) {
    if (!me.name || !S.run) return '';
    if (!remote) {
      const rows = localRows(), now = Date.now();
      const entry = { key: me.key, run: S.run, name: me.name, merit: S.pin || 0, secs: Math.round(S.time || S.played || 0), places: (S.seen || []).length, done: !!done, phone: !!phone, at: now };
      const idx = rows.findIndex(r => r.run === S.run);
      if (idx >= 0) rows[idx] = entry; else rows.push(entry);
      saveLocal(rows);
      return 'ok';
    }
    if (me.late) { const r = await this.setName(me.name); if (r === 'taken' || r === 'bad') { me.name = (me.name.slice(0, 12) + ' ' + Math.floor(100 + Math.random() * 900)); await this.setName(me.name); } if (me.late) return ''; }
    return call('sp_save', { p_key: me.key, p_run: S.run, p_merit: S.pin, p_secs: Math.round(S.time || S.played), p_places: S.seen.length, p_done: done, p_phone: phone }).catch(() => '');
  },
  async board(k) {
    if (remote) return call('sp_board', { p_kind: k });
    const rows = localRows(), now = Date.now();
    const mapped = rows.map(r => ({ name: r.name, merit: r.merit, secs: r.secs, places: r.places, done: r.done, ago: Math.max(0, Math.round((now - (r.at || now)) / 1000)) }));
    if (k === 'time') return mapped.filter(r => r.done && r.secs > 0).sort((a, b) => a.secs - b.secs || b.merit - a.merit).slice(0, 50);
    if (k === 'new') return mapped.sort((a, b) => a.ago - b.ago).slice(0, 50);
    return mapped.sort((a, b) => b.merit - a.merit || Number(b.done) - Number(a.done) || (a.secs || 1e9) - (b.secs || 1e9)).slice(0, 50);
  },
  async stats() {
    if (remote) return call('sp_stats');
    const rows = localRows(), now = Date.now();
    const players = new Set(rows.map(r => r.key || r.name)).size;
    const done = rows.filter(r => r.done).length;
    const active = new Set(rows.filter(r => now - (r.at || 0) < 180000).map(r => r.key || r.name)).size;
    return { players, done, now: active };
  }
};
