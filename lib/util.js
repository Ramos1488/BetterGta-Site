import crypto from 'node:crypto';
const { SUPABASE_URL, SUPABASE_SERVICE_KEY: KEY, BOT_TOKEN, SESSION_SECRET, ADMIN_IDS = '' } = process.env;

export const sb = async (path, { method = 'GET', body, prefer = 'return=representation' } = {}) => {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method, body: body && JSON.stringify(body),
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json', Prefer: prefer },
  });
  const t = await r.text();
  if (!r.ok) throw new Error(t);
  return t ? JSON.parse(t) : null;
};

const sign = s => crypto.createHmac('sha256', SESSION_SECRET).update(s).digest('base64url');
export const makeSession = u => {
  const p = Buffer.from(JSON.stringify({ ...u, exp: Date.now() + 30 * 864e5 })).toString('base64url');
  return `${p}.${sign(p)}`;
};
export const getUser = req => {
  const m = (req.headers.cookie || '').match(/gb=([^;]+)/);
  if (!m) return null;
  const [p, s] = m[1].split('.');
  if (!s || s !== sign(p)) return null;
  const u = JSON.parse(Buffer.from(p, 'base64url'));
  return u.exp > Date.now() ? u : null;
};
export const isAdmin = u => !!u && ADMIN_IDS.split(',').map(s => s.trim()).includes(String(u.id));

// https://core.telegram.org/widgets/login#checking-authorization
export const verifyTg = ({ hash, ...d }) => {
  const str = Object.keys(d).sort().map(k => `${k}=${d[k]}`).join('\n');
  const key = crypto.createHash('sha256').update(BOT_TOKEN).digest();
  const ok = crypto.createHmac('sha256', key).update(str).digest('hex') === hash;
  return ok && Date.now() / 1000 - Number(d.auth_date) < 86400;
};
