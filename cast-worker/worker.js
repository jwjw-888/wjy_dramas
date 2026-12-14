// 刀笔娘子演员表 · 共用名单(Cloudflare Worker + KV)
// KV 绑定名称必须叫 CAST。任何人可新增;删除只限本人新增的那条,或能写入仓库的管理员。
const ORIGINS = ['https://jwjw-888.github.io'];
const REPO = 'jwjw-888/wjy_dramas', MAX_ITEMS = 300, MAX_LEN = 12;

const cors = req => {
  const o = req.headers.get('origin') || '';
  return ORIGINS.includes(o)
    ? { 'access-control-allow-origin': o, 'access-control-allow-headers': 'content-type, authorization', 'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS', vary: 'Origin' }
    : {};
};
const json = (o, s, h) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...h } });
const clean = v => String(v ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, MAX_LEN);
const load = async env => JSON.parse((await env.CAST.get('list')) || '[]');
const pub = a => a.map(({ id, role, actor }) => ({ id, role, actor }));

async function isAdmin(req) { // 带的是能写入仓库的 GitHub 令牌,就当管理员
  const m = (req.headers.get('authorization') || '').match(/^Bearer\s+(\S+)$/i);
  if (!m) return false;
  try {
    const r = await fetch('https://api.github.com/repos/' + REPO, { headers: { authorization: 'Bearer ' + m[1], accept: 'application/vnd.github+json', 'user-agent': 'cast-worker' } });
    return r.ok && !!(await r.json()).permissions?.push;
  } catch { return false; }
}

export default {
  async fetch(req, env) {
    const h = cors(req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    if (!env.CAST) return json({ error: 'no-binding' }, 503, h);
    if (req.method === 'GET') return json({ items: pub(await load(env)) }, 200, h);
    let b; try { b = await req.json(); } catch { return json({ error: 'bad-json' }, 400, h); }
    const all = await load(env);
    if (req.method === 'POST') {
      const role = clean(b.role), actor = clean(b.actor);
      if (!role || !actor) return json({ error: 'empty' }, 400, h);
      if (all.length >= MAX_ITEMS) return json({ error: 'full' }, 409, h);
      const id = crypto.randomUUID().slice(0, 8), key = crypto.randomUUID();
      all.push({ id, role, actor, key });
      await env.CAST.put('list', JSON.stringify(all));
      return json({ item: { id, role, actor }, key }, 200, h);
    }
    if (req.method === 'DELETE') {
      const it = all.find(x => x.id === b.id);
      if (!it) return json({ ok: true }, 200, h);
      if (!(b.key && b.key === it.key) && !(await isAdmin(req))) return json({ error: 'forbidden' }, 403, h);
      await env.CAST.put('list', JSON.stringify(all.filter(x => x.id !== b.id)));
      return json({ ok: true }, 200, h);
    }
    return json({ error: 'method' }, 405, h);
  },
};
