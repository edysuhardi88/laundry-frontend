const encoder = new TextEncoder();
const decoder = new TextDecoder();
const CACHE_TTL_SECONDS = 600;

function base64UrlEncode(input) {
  const bytes = typeof input === 'string' ? encoder.encode(input) : new Uint8Array(input);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecodeToBytes(str) {
  const base64 = str.replace(/-/g, '+').replace(/_/g, '/');
  const pad = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
  const binary = atob(base64 + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function getHmacKey(secret) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function signJWT(payload, secret, expiresInSeconds = 86400) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);
  const body = { ...payload, iat: now, exp: now + expiresInSeconds };
  const signingInput = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(JSON.stringify(body))}`;
  const key = await getHmacKey(secret);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(signingInput));
  return `${signingInput}.${base64UrlEncode(signature)}`;
}

async function verifyJWT(token, secret) {
  try {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return null;
    const [encodedHeader, encodedPayload, encodedSig] = parts;
    const key = await getHmacKey(secret);
    const isValid = await crypto.subtle.verify('HMAC', key, base64UrlDecodeToBytes(encodedSig), encoder.encode(`${encodedHeader}.${encodedPayload}`));
    if (!isValid) return null;
    const payload = JSON.parse(decoder.decode(base64UrlDecodeToBytes(encodedPayload)));
    if (payload.exp && Math.floor(Date.now() / 1000) > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

function corsHeaders(env) {
  return {
    'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '*',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Tenant-ID',
    'Access-Control-Max-Age': '86400',
  };
}

function jsonRes(data, status, env, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(env), ...extraHeaders },
  });
}

async function resolveTenant(tenantId, env) {
  const cleanId = String(tenantId || '').trim().toLowerCase();
  if (!cleanId) return { error: 'Header X-Tenant-ID wajib diisi.', status: 400 };
  const raw = await env.LAUNDRY_TENANTS.get(cleanId);
  if (!raw) return { error: 'Kode outlet tidak terdaftar.', status: 404 };
  let tenant;
  try { tenant = JSON.parse(raw); } catch { return { error: 'Konfigurasi tenant rusak.', status: 500 }; }
  if (tenant.status !== 'active') return { error: 'Akun outlet sedang dinonaktifkan.', status: 402 };
  if (tenant.expired_at) {
    const expStr = tenant.expired_at.includes('T') ? tenant.expired_at : `${tenant.expired_at}T23:59:59Z`;
    if (Date.now() > new Date(expStr).getTime()) return { error: 'Masa langganan outlet telah berakhir.', status: 402 };
  }
  const secret = tenant.api_secret || env.DEFAULT_GAS_SECRET;
  if (!tenant.gas_url || !secret) return { error: 'Konfigurasi backend outlet belum lengkap.', status: 500 };
  return { tenant: { ...tenant, id: cleanId, api_secret: secret } };
}

async function parseGasResponse(res) {
  const text = await res.text();
  try { return JSON.parse(text); } catch { return { ok: false, code: 502, error: 'Respons Apps Script tidak valid.' }; }
}

async function forwardGetToGAS(tenant, action, queryParams = {}, role = 'GUEST') {
  const url = new URL(tenant.gas_url);
  url.searchParams.set('action', action);
  url.searchParams.set('secret', tenant.api_secret);
  url.searchParams.set('_role', role);
  for (const [k, v] of Object.entries(queryParams)) {
    if (v !== null && v !== undefined && v !== '') url.searchParams.set(k, String(v));
  }
  const res = await fetch(url.toString(), { method: 'GET', redirect: 'follow' });
  return parseGasResponse(res);
}

async function forwardPostToGAS(tenant, action, payload = {}, authUser = null) {
  const res = await fetch(tenant.gas_url, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action,
      secret: tenant.api_secret,
      _auth: authUser || { role: 'GUEST', username: '', full_name: '' },
      payload,
    }),
  });
  return parseGasResponse(res);
}

function buildCacheKey(tenantId, cacheName) {
  return new Request(`https://cache.laundry.internal/${tenantId}/${cacheName}`, { method: 'GET' });
}

async function getWithCache(tenant, action, cacheName, role, env, ctx) {
  const cache = caches.default;
  const cacheKey = buildCacheKey(tenant.id, cacheName);
  const cached = await cache.match(cacheKey);
  if (cached) {
    return new Response(await cached.text(), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Cache': 'HIT', ...corsHeaders(env) },
    });
  }
  const gasRes = await forwardGetToGAS(tenant, action, {}, role);
  const status = gasRes.code || (gasRes.ok ? 200 : 500);
  if (gasRes.ok) {
    ctx.waitUntil(cache.put(cacheKey, new Response(JSON.stringify(gasRes), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': `public, max-age=${CACHE_TTL_SECONDS}` },
    })));
  }
  return jsonRes(gasRes, status, env, { 'X-Cache': 'MISS' });
}

export async function handleGatewayRequest(request, env, ctx) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(env) });
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  const method = request.method;

  const trackMatch = path.match(/^\/public\/([a-zA-Z0-9_-]+)\/track\/([a-zA-Z0-9_-]+)$/);
  if (method === 'GET' && trackMatch) {
    const [, tenantId, orderId] = trackMatch;
    const { tenant, error, status } = await resolveTenant(tenantId, env);
    if (error) return jsonRes({ ok: false, error }, status, env);
    const gasRes = await forwardGetToGAS(tenant, 'trackOrder', { order_id: orderId });
    return jsonRes(gasRes, gasRes.code || 200, env);
  }

  if (!path.startsWith('/api/')) return jsonRes({ ok: false, error: 'Endpoint tidak ditemukan.' }, 404, env);

  const tenantId = request.headers.get('X-Tenant-ID');
  const { tenant, error: tenantErr, status: tenantStatus } = await resolveTenant(tenantId, env);
  if (tenantErr) return jsonRes({ ok: false, error: tenantErr }, tenantStatus, env);

  if (method === 'POST' && path === '/api/login') {
    let payload;
    try { payload = await request.json(); } catch { return jsonRes({ ok: false, error: 'Format JSON tidak valid.' }, 400, env); }
    const gasRes = await forwardPostToGAS(tenant, 'login', payload);
    if (!gasRes.ok) return jsonRes(gasRes, gasRes.code || 401, env);
    const user = gasRes.data;
    const token = await signJWT({ user_id: user.user_id, username: user.username, role: user.role, full_name: user.full_name, tenant_id: tenant.id }, env.JWT_SECRET, 86400);
    return jsonRes({ ok: true, code: 200, data: { token, user } }, 200, env);
  }

  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const user = await verifyJWT(token, env.JWT_SECRET);
  if (!user) return jsonRes({ ok: false, error: 'Sesi habis atau token tidak valid.' }, 401, env);
  if (user.tenant_id !== tenant.id) return jsonRes({ ok: false, error: 'Token tidak sesuai dengan outlet.' }, 403, env);

  const requireOwner = () => user.role !== 'OWNER' ? jsonRes({ ok: false, error: 'Akses khusus Owner.' }, 403, env) : null;

  try {
    if (method === 'GET') {
      if (path === '/api/bootstrap') {
        const gasRes = await forwardGetToGAS(tenant, 'bootstrap', {}, user.role);
        return jsonRes(gasRes, gasRes.code || 200, env);
      }
      if (path === '/api/services') return getWithCache(tenant, 'getServices', 'services', user.role, env, ctx);
      if (path === '/api/settings') return getWithCache(tenant, 'getSettings', 'settings', user.role, env, ctx);
      if (path === '/api/orders') {
        const gasRes = await forwardGetToGAS(tenant, 'getOrders', { status: url.searchParams.get('status'), payment_status: url.searchParams.get('payment_status'), search: url.searchParams.get('search'), limit: url.searchParams.get('limit') }, user.role);
        return jsonRes(gasRes, gasRes.code || 200, env);
      }
      if (path === '/api/customers') {
        const gasRes = await forwardGetToGAS(tenant, 'getCustomers', { search: url.searchParams.get('search') }, user.role);
        return jsonRes(gasRes, gasRes.code || 200, env);
      }
      if (path === '/api/report') {
        const denied = requireOwner();
        if (denied) return denied;
        const gasRes = await forwardGetToGAS(tenant, 'getReport', { start_date: url.searchParams.get('start_date'), end_date: url.searchParams.get('end_date') }, user.role);
        return jsonRes(gasRes, gasRes.code || 200, env);
      }
      if (path === '/api/users') {
        const denied = requireOwner();
        if (denied) return denied;
        const gasRes = await forwardGetToGAS(tenant, 'getUsers', {}, user.role);
        return jsonRes(gasRes, gasRes.code || 200, env);
      }
    }

    if (method === 'POST' || method === 'PATCH') {
      let payload;
      try { payload = await request.json(); } catch { return jsonRes({ ok: false, error: 'Body JSON tidak valid.' }, 400, env); }
      if (method === 'POST' && path === '/api/orders') {
        const gasRes = await forwardPostToGAS(tenant, 'createOrder', payload, user);
        return jsonRes(gasRes, gasRes.code || 201, env);
      }
      if (method === 'PATCH' && path === '/api/orders') {
        const gasRes = await forwardPostToGAS(tenant, 'updateOrder', payload, user);
        return jsonRes(gasRes, gasRes.code || 200, env);
      }
      if (method === 'POST' && path === '/api/expenses') {
        const gasRes = await forwardPostToGAS(tenant, 'addExpense', payload, user);
        return jsonRes(gasRes, gasRes.code || 201, env);
      }
      if (method === 'POST' && path === '/api/services') {
        const denied = requireOwner();
        if (denied) return denied;
        const gasRes = await forwardPostToGAS(tenant, 'saveService', payload, user);
        if (gasRes.ok) ctx.waitUntil(caches.default.delete(buildCacheKey(tenant.id, 'services')));
        return jsonRes(gasRes, gasRes.code || 200, env);
      }
      if (method === 'POST' && path === '/api/settings') {
        const denied = requireOwner();
        if (denied) return denied;
        const gasRes = await forwardPostToGAS(tenant, 'saveSettings', payload, user);
        if (gasRes.ok) ctx.waitUntil(caches.default.delete(buildCacheKey(tenant.id, 'settings')));
        return jsonRes(gasRes, gasRes.code || 200, env);
      }
      if (method === 'POST' && path === '/api/users') {
        const denied = requireOwner();
        if (denied) return denied;
        const gasRes = await forwardPostToGAS(tenant, 'createUser', payload, user);
        return jsonRes(gasRes, gasRes.code || 201, env);
      }
      if (method === 'POST' && path === '/api/users/reset-password') {
        const denied = requireOwner();
        if (denied) return denied;
        const gasRes = await forwardPostToGAS(tenant, 'resetPassword', payload, user);
        return jsonRes(gasRes, gasRes.code || 200, env);
      }
      if (method === 'POST' && path === '/api/users/delete') {
        const denied = requireOwner();
        if (denied) return denied;
        const gasRes = await forwardPostToGAS(tenant, 'deleteUser', payload, user);
        return jsonRes(gasRes, gasRes.code || 200, env);
      }
    }
    return jsonRes({ ok: false, error: 'Route tidak didukung.' }, 404, env);
  } catch (err) {
    return jsonRes({ ok: false, error: 'Gateway Error: ' + err.message }, 500, env);
  }
}
