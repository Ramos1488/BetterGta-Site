const $ = s => document.querySelector(s), app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const md = s => DOMPurify.sanitize(marked.parse(s || ''));
const go = h => (location.hash = h);
const api = async (p, m = 'GET', b) => {
  const r = await fetch('/api/' + p, { method: m, headers: { 'Content-Type': 'application/json' }, body: b && JSON.stringify(b) });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || 'Error');
  return d;
};
let me = {};

function nav() {
  const n = $('#nav');
  if (me.user) {
    n.innerHTML = `<a href="#/new">Upload mod</a>${me.admin ? '<a href="#/admin">Categories</a>' : ''}<span>${me.user.photo ? `<img src="${esc(me.user.photo)}" alt="">` : ''}${esc(me.user.name)}</span><a href="/api/logout">Log out</a>`;
  } else if (me.bot) {
    const s = document.createElement('script');
    s.src = 'https://telegram.org/js/telegram-widget.js?22';
    Object.assign(s.dataset, { telegramLogin: me.bot, size: 'medium', authUrl: '/api/auth' });
    n.append(s);
  }
}

const card = m => `<a class="card" href="#/mod/${m.id}">${m.cover_url ? `<img src="${esc(m.cover_url)}" alt="" loading="lazy">` : '<div class="ph"></div>'}<div><b>${esc(m.title)}</b><small>${esc(m.categories?.name || 'Uncategorized')} · ${m.downloads} downloads</small></div></a>`;

async function home(cat, q) {
  const [cats, mods] = await Promise.all([api('categories'), api(`mods?cat=${cat}&q=${encodeURIComponent(q)}`)]);
  app.innerHTML = `<div class="bar"><input id="q" type="search" placeholder="Search mods" value="${esc(q)}"><div class="chips"><a href="#/" class="${cat ? '' : 'on'}">All</a>${cats.map(c => `<a href="#/?cat=${c.id}" class="${cat == c.id ? 'on' : ''}">${esc(c.name)}</a>`).join('')}</div></div>` +
    (mods.length ? `<div class="grid">${mods.map(card).join('')}</div>`
      : `<p class="empty">${cats.length ? 'No mods found.' : 'No mods yet.'} ${me.admin && !cats.length ? '<a href="#/admin">Create the first category</a>' : me.user && cats.length ? '<a href="#/new">Upload the first mod</a>' : ''}</p>`);
  $('#q').onkeydown = e => e.key === 'Enter' && go(`#/?cat=${cat}&q=${encodeURIComponent(e.target.value)}`);
}

const verForm = `<input name="version" placeholder="Version, e.g. 1.0" required><input name="file_url" type="url" placeholder="Download link (https://…)" required><textarea name="changelog" rows="3" placeholder="Changelog (Markdown)"></textarea>`;
const submit = (f, fn) => f.onsubmit = async e => {
  e.preventDefault();
  try { await fn(Object.fromEntries(new FormData(f))); } catch (x) { alert(x.message); }
};

async function mod(id) {
  const m = await api('mods/' + id), own = me.user && (me.admin || me.user.id == m.author_id);
  app.innerHTML = `<a class="mut" href="#/">Back to mods</a><h1>${esc(m.title)}</h1>
  <p class="mut">${esc(m.categories?.name || 'Uncategorized')} · by ${esc(m.users?.name || 'unknown')} · ${m.downloads} downloads</p>
  ${m.cover_url ? `<img class="cover" src="${esc(m.cover_url)}" alt="">` : ''}
  <div class="md">${md(m.description)}</div>
  <h2>Versions</h2>${m.versions.map((v, i) => `<div class="ver"><div><b>${esc(v.version)}</b>${i ? '' : '<span class="tag">latest</span>'}<small>${new Date(v.created_at).toLocaleDateString()}</small><div class="md">${md(v.changelog)}</div></div><a class="btn" href="/api/dl/${v.id}">Download</a></div>`).join('')}
  ${own ? `<form id="nv" class="f"><h2>Release a new version</h2>${verForm}<button>Publish version</button></form><p><a class="btn ghost" href="#/edit/${m.id}">Edit mod</a> <button class="ghost" id="del">Delete mod</button></p>` : ''}`;
  if (own) {
    submit($('#nv'), async d => { await api(`mods/${id}/versions`, 'POST', d); mod(id); });
    $('#del').onclick = async () => { if (confirm('Delete this mod and all its versions?')) { await api('mods/' + id, 'DELETE'); go('#/'); } };
  }
}

async function form(m) {
  if (!me.user) return (app.innerHTML = '<p class="empty">Log in with Telegram to upload mods.</p>');
  const cats = await api('categories');
  app.innerHTML = `<form class="f"><h1>${m ? 'Edit mod' : 'Upload mod'}</h1>
  <input name="title" placeholder="Title" required value="${esc(m?.title)}">
  <select name="category_id"><option value="">No category</option>${cats.map(c => `<option value="${c.id}" ${m?.category_id == c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
  <input name="cover_url" type="url" placeholder="Cover image link (optional)" value="${esc(m?.cover_url)}">
  <textarea name="description" rows="10" placeholder="Description (Markdown)">${esc(m?.description)}</textarea>
  ${m ? '' : verForm}<button>${m ? 'Save changes' : 'Publish mod'}</button></form>`;
  submit($('form'), async d => { const r = await api(m ? 'mods/' + m.id : 'mods', m ? 'PATCH' : 'POST', d); go('#/mod/' + (m ? m.id : r.id)); });
}

async function admin() {
  if (!me.admin) return (app.innerHTML = '<p class="empty">Admins only.</p>');
  const cats = await api('categories');
  app.innerHTML = `<h1>Categories</h1><form class="f" id="cf" style="flex-direction:row;max-width:none"><input name="name" placeholder="New category, e.g. Maps" required><button>Add</button></form>
  ${cats.length ? cats.map(c => `<div class="row"><span>${esc(c.name)}</span><button class="ghost" data-id="${c.id}">Delete</button></div>`).join('') : '<p class="empty">No categories yet. Add the first one above.</p>'}`;
  submit($('#cf'), async d => { await api('categories', 'POST', d); admin(); });
  app.querySelectorAll('[data-id]').forEach(b => b.onclick = async () => { if (confirm('Delete category? Mods stay, but lose it.')) { await api('categories/' + b.dataset.id, 'DELETE'); admin(); } });
}

function route() {
  const [path, qs] = location.hash.slice(1).split('?'), p = new URLSearchParams(qs), [, a, id] = (path || '/').split('/');
  const run = a === 'mod' ? mod(id) : a === 'new' ? form() : a === 'edit' ? api('mods/' + id).then(form) : a === 'admin' ? admin() : home(p.get('cat') || '', p.get('q') || '');
  run.catch(e => (app.innerHTML = `<p class="empty">${esc(e.message)}</p>`));
}

async function ping() {
  let cid = localStorage.cid || (localStorage.cid = crypto.randomUUID());
  try { $('#online').textContent = (await api('ping', 'POST', { cid })).online + ' online'; } catch {}
}

(async () => {
  me = await api('me').catch(() => ({}));
  nav(); route(); ping();
  addEventListener('hashchange', route);
  setInterval(ping, 30000);
})();
