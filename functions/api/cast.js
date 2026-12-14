// 演员表新增名单(任何人可新增;删除只限本人新增的那一条或管理员)
// GET    /api/cast            → { items:[{id,role,actor}] }
// POST   /api/cast  {role,actor}   → { item:{id,role,actor}, key }   key 只在新增时给一次,删除自己加的要带它
// DELETE /api/cast  {id,key}       → 本人(key 相符)或管理员(Authorization)才能删
import { json, requireAdmin, hasKV } from '../_shared.js';

const MAX_ITEMS = 300, MAX_LEN = 12;
const cors = request => {
  const o = request.headers.get('origin') || '';
  const ok = o === 'https://jwjw-888.github.io' || o === new URL(request.url).origin;
  return ok ? { 'access-control-allow-origin': o, 'access-control-allow-headers': 'content-type, authorization', 'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS', vary: 'Origin' } : {};
};
const load = async env => JSON.parse((await env.DATA.get('cast')) || '[]');
const pub = a => a.map(({ id, role, actor }) => ({ id, role, actor }));
const clean = v => String(v ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, MAX_LEN);

export const onRequestOptions = ({ request }) => new Response(null, { status: 204, headers: cors(request) });

export async function onRequestGet({ request, env }) {
  if (!hasKV(env)) return json({ error: 'no-binding' }, 503, cors(request));
  return json({ items: pub(await load(env)) }, 200, cors(request));
}

export async function onRequestPost({ request, env }) {
  const h = cors(request);
  if (!hasKV(env)) return json({ error: 'no-binding' }, 503, h);
  let b; try { b = await request.json(); } catch { return json({ error: 'bad-json' }, 400, h); }
  const role = clean(b.role), actor = clean(b.actor);
  if (!role || !actor) return json({ error: 'empty' }, 400, h);
  const all = await load(env);
  if (all.length >= MAX_ITEMS) return json({ error: 'full' }, 409, h);
  const id = crypto.randomUUID().slice(0, 8), key = crypto.randomUUID();
  all.push({ id, role, actor, key });
  await env.DATA.put('cast', JSON.stringify(all));
  return json({ item: { id, role, actor }, key }, 200, h);
}

export async function onRequestDelete({ request, env }) {
  const h = cors(request);
  if (!hasKV(env)) return json({ error: 'no-binding' }, 503, h);
  let b; try { b = await request.json(); } catch { return json({ error: 'bad-json' }, 400, h); }
  const all = await load(env), it = all.find(x => x.id === b.id);
  if (!it) return json({ ok: true }, 200, h);
  if (!(b.key && b.key === it.key)) {
    const denied = await requireAdmin(request, env);
    if (denied) return new Response(denied.body, { status: denied.status, headers: { ...Object.fromEntries(denied.headers), ...h } });
  }
  await env.DATA.put('cast', JSON.stringify(all.filter(x => x.id !== b.id)));
  return json({ ok: true }, 200, h);
}
