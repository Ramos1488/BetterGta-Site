import { sb, getUser, makeSession, isAdmin, verifyTg } from '../lib/util.js';
const { UPSTASH_REDIS_REST_URL: UP, UPSTASH_REDIS_REST_TOKEN: UT, BOT_USERNAME } = process.env;
const enc = encodeURIComponent;
const uid = s => /^[0-9a-f-]{36}$/.test(s) ? s : (() => { throw new Error('bad id'); })();
const url = s => (/^https?:\/\//.test(s || '') ? s : null);
const text = (s, n) => String(s || '').slice(0, n);

export default async function handler(req, res) {
  const [a, b, c] = req.query.p || [];
  const u = getUser(req), adm = isAdmin(u), body = req.body || {}, M = req.method;
  const send = (d, s = 200) => res.status(s).json(d);
  const fail = (s, m) => send({ error: m }, s);
  const canEdit = async id => {
    const [m] = await sb(`mods?id=eq.${uid(id)}&select=author_id`);
    return m && (adm || (u && m.author_id == u.id));
  };
  const addVersion = (mod_id, d) => {
    if (!text(d.version, 30) || !url(d.file_url)) throw new Error('Version and a valid https:// download link are required');
    return sb('versions', { method: 'POST', body: { mod_id, version: text(d.version, 30), changelog: text(d.changelog, 5000), file_url: d.file_url } });
  };
  try {
    // --- auth ---
    if (a === 'auth') {
      const { p, ...d } = req.query;
      if (!verifyTg(d)) return fail(403, 'Telegram login failed');
      const user = { id: +d.id, name: [d.first_name, d.last_name].filter(Boolean).join(' '), username: d.username || null, photo: d.photo_url || null };
      await sb('users?on_conflict=id', { method: 'POST', body: user, prefer: 'resolution=merge-duplicates' });
      res.setHeader('Set-Cookie', `gb=${makeSession(user)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`);
      return res.redirect('/');
    }
    if (a === 'logout') { res.setHeader('Set-Cookie', 'gb=; Path=/; Max-Age=0'); return res.redirect('/'); }
    if (a === 'me') return send({ user: u, admin: adm, bot: BOT_USERNAME });

    // --- online (separate DB: Upstash Redis) ---
    if (a === 'ping') {
      const id = u ? 'u' + u.id : 'a' + text(body.cid, 40), now = Date.now();
      const r = await fetch(UP + '/pipeline', {
        method: 'POST', headers: { Authorization: `Bearer ${UT}` },
        body: JSON.stringify([['ZADD', 'online', now, id], ['ZREMRANGEBYSCORE', 'online', 0, now - 70000], ['ZCARD', 'online']]),
      }).then(r => r.json());
      return send({ online: r[2].result });
    }

    // --- categories (admin only) ---
    if (a === 'categories') {
      if (M === 'GET') return send(await sb('categories?order=name'));
      if (!adm) return fail(403, 'Admins only');
      if (M === 'POST') return send((await sb('categories', { method: 'POST', body: { name: text(body.name, 40).trim() } }))[0]);
      if (M === 'DELETE') { await sb(`categories?id=eq.${+b}`, { method: 'DELETE' }); return send({ ok: 1 }); }
    }

    // --- download counter + redirect ---
    if (a === 'dl') {
      const [v] = await sb(`versions?id=eq.${uid(b)}&select=file_url,mod_id`);
      if (!v) return fail(404, 'Not found');
      const [m] = await sb(`mods?id=eq.${v.mod_id}&select=downloads`);
      await sb(`mods?id=eq.${v.mod_id}`, { method: 'PATCH', body: { downloads: m.downloads + 1 } });
      return res.redirect(v.file_url);
    }

    // --- mods ---
    if (a === 'mods') {
      if (!b && M === 'GET') {
        let f = 'select=id,title,cover_url,downloads,categories(name)&order=updated_at.desc&limit=60';
        if (/^\d+$/.test(req.query.cat || '')) f += `&category_id=eq.${req.query.cat}`;
        if (req.query.q) f += `&title=ilike.*${enc(String(req.query.q).replace(/[*,()]/g, ''))}*`;
        return send(await sb('mods?' + f));
      }
      if (!b && M === 'POST') {
        if (!u) return fail(401, 'Log in with Telegram first');
        if (!text(body.title, 120).trim()) return fail(400, 'Title is required');
        if (!url(body.file_url) || !text(body.version, 30)) return fail(400, 'Version and a valid https:// download link are required');
        const [m] = await sb('mods', { method: 'POST', body: { title: text(body.title, 120), description: text(body.description, 20000), cover_url: url(body.cover_url), category_id: +body.category_id || null, author_id: u.id } });
        await addVersion(m.id, body);
        return send(m);
      }
      if (b && !c && M === 'GET') {
        const [m] = await sb(`mods?id=eq.${uid(b)}&select=*,categories(name),users(name,username)`);
        if (!m) return fail(404, 'Mod not found');
        m.versions = await sb(`versions?mod_id=eq.${m.id}&order=created_at.desc`);
        return send(m);
      }
      if (b && !(await canEdit(b))) return fail(403, 'Not your mod');
      if (b && !c && M === 'PATCH') {
        const d = { title: text(body.title, 120), description: text(body.description, 20000), cover_url: url(body.cover_url), category_id: +body.category_id || null, updated_at: new Date().toISOString() };
        return send((await sb(`mods?id=eq.${uid(b)}`, { method: 'PATCH', body: d }))[0]);
      }
      if (b && !c && M === 'DELETE') { await sb(`mods?id=eq.${uid(b)}`, { method: 'DELETE' }); return send({ ok: 1 }); }
      if (b && c === 'versions' && M === 'POST') {
        const v = await addVersion(uid(b), body);
        await sb(`mods?id=eq.${uid(b)}`, { method: 'PATCH', body: { updated_at: new Date().toISOString() } });
        return send(v[0]);
      }
    }
    return fail(404, 'Not found');
  } catch (e) {
    return fail(400, e.message.slice(0, 200));
  }
}
