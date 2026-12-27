const encoder = new TextEncoder();
const decoder = new TextDecoder();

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

async function hashSHA256(text) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(String(text)));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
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

function jsonRes(data, status, env) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(env) },
  });
}

async function resolveTenant(tenantId, env) {
  const cleanId = String(tenantId || '').trim().toLowerCase();
  if (!cleanId) return { error: 'Header X-Tenant-ID wajib diisi.', status: 400 };
  if (!env.DB) return { error: 'Binding database D1 (DB) belum terpasang.', status: 500 };

  const tenant = await env.DB.prepare('SELECT tenant_id, status, expired_at FROM tenants WHERE tenant_id = ?')
    .bind(cleanId)
    .first();

  if (!tenant) return { error: 'Kode outlet tidak terdaftar.', status: 404 };
  if (tenant.status !== 'active') return { error: 'Akun outlet sedang dinonaktifkan.', status: 402 };
  if (tenant.expired_at) {
    const expStr = tenant.expired_at.includes('T') ? tenant.expired_at : `${tenant.expired_at}T23:59:59Z`;
    if (Date.now() > new Date(expStr).getTime()) return { error: 'Masa langganan outlet telah berakhir.', status: 402 };
  }
  return { tenantId: cleanId };
}

function formatOrderRow(row) {
  let items = [];
  try { items = JSON.parse(row.items_json || '[]'); } catch { items = []; }
  return {
    order_id: row.order_id,
    customer_name: row.customer_name,
    customer_wa: row.customer_wa,
    customer_address: row.customer_address || '',
    items,
    subtotal: Number(row.subtotal) || 0,
    discount: Number(row.discount) || 0,
    promo_code: row.promo_code || '',
    grand_total: Number(row.grand_total) || 0,
    paid_amount: Number(row.paid_amount) || 0,
    payment_method: row.payment_method,
    payment_status: row.payment_status,
    laundry_status: row.laundry_status,
    rack_number: row.rack_number || '',
    notes: row.notes || '',
    photo_data: row.photo_data || '',
    created_at: row.created_at,
    est_done_at: row.est_done_at
  };
}

const VALID_PAYMENT_METHODS = ['TUNAI', 'QRIS', 'TRANSFER'];

function syncOrderSummaryStmt(env, tenantId, orderId) {
  return env.DB.prepare(
    `UPDATE orders
     SET
       paid_amount = COALESCE((
         SELECT SUM(amount) FROM order_payments
         WHERE tenant_id = ?1 AND order_id = ?2 AND status = 'VALID'
       ), 0),
       payment_method = COALESCE((
         SELECT payment_method FROM order_payments
         WHERE tenant_id = ?1 AND order_id = ?2 AND status = 'VALID'
         ORDER BY paid_at DESC, rowid DESC LIMIT 1
       ), 'BELUM_BAYAR'),
       payment_status = CASE
         WHEN COALESCE((
           SELECT SUM(amount) FROM order_payments
           WHERE tenant_id = ?1 AND order_id = ?2 AND status = 'VALID'
         ), 0) >= grand_total THEN 'LUNAS'
         WHEN COALESCE((
           SELECT SUM(amount) FROM order_payments
           WHERE tenant_id = ?1 AND order_id = ?2 AND status = 'VALID'
         ), 0) > 0 THEN 'DP'
         ELSE 'BELUM_LUNAS'
       END
     WHERE tenant_id = ?1 AND order_id = ?2`
  ).bind(tenantId, orderId);
}

async function getOrderWithPayments(env, tenantId, orderId) {
  const orderRow = await env.DB.prepare(
    'SELECT * FROM orders WHERE tenant_id = ? AND order_id = ?'
  ).bind(tenantId, orderId).first();
  if (!orderRow) return null;

  const { results: payments } = await env.DB.prepare(
    `SELECT payment_id, amount, payment_method, payment_type, status, paid_at, created_by, notes, void_reason, voided_at, voided_by
     FROM order_payments
     WHERE tenant_id = ? AND order_id = ?
     ORDER BY paid_at ASC, rowid ASC`
  ).bind(tenantId, orderId).all();

  return { ...formatOrderRow(orderRow), payments: payments || [] };
}

async function attachPaymentsToOrders(env, tenantId, orderRows) {
  if (!Array.isArray(orderRows) || orderRows.length === 0) return [];

  const orderIds = orderRows.map((r) => r.order_id).filter(Boolean);
  const payMap = new Map();
  const chunkSize = 80;

  for (let i = 0; i < orderIds.length; i += chunkSize) {
    const chunk = orderIds.slice(i, i + chunkSize);
    const placeholders = chunk.map(() => '?').join(',');
    const { results } = await env.DB.prepare(
      `SELECT order_id, payment_id, amount, payment_method, payment_type, status,
              paid_at, created_by, notes, void_reason, voided_at, voided_by
       FROM order_payments
       WHERE tenant_id = ? AND order_id IN (${placeholders})
       ORDER BY paid_at ASC, rowid ASC`
    ).bind(tenantId, ...chunk).all();

    for (const p of results || []) {
      if (!payMap.has(p.order_id)) payMap.set(p.order_id, []);
      const { order_id, ...payClean } = p;
      payMap.get(order_id).push(payClean);
    }
  }

  return orderRows.map((row) => ({
    ...formatOrderRow(row),
    payments: payMap.get(row.order_id) || []
  }));
}

async function getAccessibleTenants(env, userId, primaryTenantId, role) {
  const baseRow = await env.DB.prepare(
    `SELECT t.tenant_id, t.status, t.expired_at, COALESCE(t.group_id, '') AS group_id,
            COALESCE(s.shop_name, t.tenant_id) AS shop_name
     FROM tenants t
     LEFT JOIN settings s ON t.tenant_id = s.tenant_id
     WHERE t.tenant_id = ?`
  ).bind(primaryTenantId).first();

  if (!baseRow) return [];
  if (role !== 'OWNER') {
    return [{
      tenant_id: baseRow.tenant_id,
      shop_name: baseRow.shop_name,
      status: baseRow.status,
      expired_at: baseRow.expired_at,
      group_id: baseRow.group_id
    }];
  }

  const groupId = String(baseRow.group_id || '').trim();
  const { results } = await env.DB.prepare(
    `SELECT DISTINCT
       t.tenant_id,
       t.status,
       t.expired_at,
       COALESCE(t.group_id, '') AS group_id,
       COALESCE(s.shop_name, t.tenant_id) AS shop_name
     FROM tenants t
     LEFT JOIN settings s ON t.tenant_id = s.tenant_id
     WHERE t.tenant_id = ?
        OR (? != '' AND t.group_id = ?)
        OR t.tenant_id IN (SELECT ut.tenant_id FROM user_tenants ut WHERE ut.user_id = ?)
     ORDER BY shop_name ASC`
  ).bind(primaryTenantId, groupId, groupId, userId).all();

  return (results || []).map((r) => ({
    tenant_id: r.tenant_id,
    shop_name: r.shop_name,
    status: r.status,
    expired_at: r.expired_at,
    group_id: r.group_id
  }));
}

function normalizePhoneWA(raw) {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('0')) digits = '62' + digits.slice(1);
  return digits;
}

export async function handleGatewayRequest(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(env) });

  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  const method = request.method;

  // --- ENDPOINT TRACKING PUBLIK ---
  const trackMatch = path.match(/^\/public\/([a-zA-Z0-9_-]+)\/track\/([a-zA-Z0-9_-]+)$/);
  if (method === 'GET' && trackMatch) {
    const [, rawTenantId, rawOrderId] = trackMatch;
    const { tenantId, error, status } = await resolveTenant(rawTenantId, env);
    if (error) return jsonRes({ ok: false, error }, status, env);

    const orderId = rawOrderId.trim().toUpperCase();
    const orderRow = await env.DB.prepare('SELECT * FROM orders WHERE tenant_id = ? AND order_id = ?')
      .bind(tenantId, orderId)
      .first();

    if (!orderRow) return jsonRes({ ok: false, error: 'Nomor nota tidak ditemukan.' }, 404, env);

    const shop = await env.DB.prepare('SELECT shop_name, shop_wa FROM settings WHERE tenant_id = ?')
      .bind(tenantId)
      .first();

    const parts = String(orderRow.customer_name || '').trim().split(/\s+/);
    const maskedName = parts.map((p, idx) => (idx === 0 ? p : p[0] + '***')).join(' ');
    const order = formatOrderRow(orderRow);

    return jsonRes({
      ok: true,
      code: 200,
      data: {
        shop_name: shop?.shop_name || 'Laundry',
        shop_wa: shop?.shop_wa || '',
        order_id: order.order_id,
        customer_initial: maskedName,
        laundry_status: order.laundry_status,
        payment_status: order.payment_status,
        rack_number: order.rack_number,
        est_done_at: order.est_done_at,
        grand_total: order.grand_total,
        photo_data: order.photo_data,
        items: order.items
      }
    }, 200, env);
  }

  if (!path.startsWith('/api/')) return jsonRes({ ok: false, error: 'Endpoint tidak ditemukan.' }, 404, env);

  // --- HEALTH CHECK API & DATABASE D1 (PUBLIK, TANPA LOGIN & TANPA X-TENANT-ID) ---
  if ((method === 'GET' || method === 'HEAD') && path === '/api/health') {
    const startedAt = Date.now();
    let res;

    try {
      if (!env.DB) {
        throw new Error('Binding D1 (env.DB) tidak ditemukan');
      }
      await env.DB.prepare('SELECT 1 AS alive').first();
      const latencyMs = Date.now() - startedAt;

      res = jsonRes({
        ok: true,
        status: 'ok',
        service: 'laundrypos-api',
        database: 'connected',
        latency_ms: latencyMs,
        timestamp: new Date().toISOString()
      }, 200, env);
    } catch (err) {
      console.error('[HEALTH_CHECK_ERROR]', err);
      res = jsonRes({
        ok: false,
        status: 'error',
        service: 'laundrypos-api',
        database: 'disconnected',
        error: 'Koneksi database bermasalah',
        timestamp: new Date().toISOString()
      }, 503, env);
    }

    res.headers.set('Cache-Control', 'no-store');
    if (method === 'HEAD') {
      return new Response(null, { status: res.status, headers: res.headers });
    }
    return res;
  }

  // --- PENCATATAN ERROR FRONTEND (TANPA LOGIN AGAR ERROR AWAL TETAP TERCATAT) ---
  if (method === 'POST' && path === '/api/telemetry/errors') {
    try {
      const rawBody = await request.text();
      if (rawBody.length > 4096) {
        return jsonRes({ ok: false, error: 'Payload terlalu besar.' }, 413, env);
      }
      const body = JSON.parse(rawBody || '{}');
      const rawTenant = String(body.tenant_id || 'unknown').trim();
      const tenantSafe = /^[a-zA-Z0-9_-]{1,50}$/.test(rawTenant) ? rawTenant : 'unknown';
      const deviceSafe = String(body.device_id || 'unknown').trim().slice(0, 64);
      const allowedSources = ['window.error', 'unhandledrejection', 'api_sync', 'manual'];
      const sourceSafe = allowedSources.includes(body.source) ? body.source : 'window.error';
      const messageSafe = String(body.message || '').trim().slice(0, 500);
      if (!messageSafe) {
        return jsonRes({ ok: false, error: 'Pesan error kosong.' }, 400, env);
      }
      const stackSafe = String(body.stack || '').trim().slice(0, 1000);
      const urlPathSafe = String(body.url_path || '').trim().slice(0, 160);
      const swVersionSafe = String(body.sw_version || 'unknown').trim().slice(0, 60);
      const nowIso = new Date().toISOString();

      await env.DB.prepare(
        `INSERT INTO client_error_logs
         (tenant_id, device_id, source, message, stack, url_path, sw_version, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        tenantSafe,
        deviceSafe,
        sourceSafe,
        messageSafe,
        stackSafe,
        urlPathSafe,
        swVersionSafe,
        nowIso
      ).run();

      if (Math.random() < 0.05) {
        const cutoffIso = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
        await env.DB.prepare('DELETE FROM client_error_logs WHERE created_at < ?')
          .bind(cutoffIso)
          .run();
      }

      return jsonRes({ ok: true }, 201, env);
    } catch (err) {
      console.error('[TELEMETRY_ERROR_WRITE_FAILED]', err);
      return jsonRes({ ok: false, error: 'Gagal menyimpan log error.' }, 500, env);
    }
  }

  // =========================================================
  // PORTAL RAHASIA SUPER ADMIN (LINTAS OUTLET)
  // =========================================================
  if (path.startsWith('/api/super/')) {
    if (method === 'POST' && path === '/api/super/login') {
      let payload;
      try { payload = await request.json(); } catch { return jsonRes({ ok: false, error: 'Format JSON tidak valid.' }, 400, env); }

      const masterKey = String(env.SUPER_ADMIN_KEY || '').trim();
      if (!masterKey) {
        return jsonRes({ ok: false, error: 'Variabel SUPER_ADMIN_KEY belum diatur di Cloudflare Pages.' }, 500, env);
      }

      const inputKey = String(payload.secret_key || '').trim();
      if (!inputKey || inputKey !== masterKey) {
        return jsonRes({ ok: false, error: 'Kunci rahasia Super Admin salah.' }, 401, env);
      }

      const superToken = await signJWT({ role: 'SUPER_ADMIN', is_super: true }, env.JWT_SECRET, 43200);
      return jsonRes({ ok: true, code: 200, data: { token: superToken } }, 200, env);
    }

    const superAuth = request.headers.get('Authorization') || '';
    const sToken = superAuth.startsWith('Bearer ') ? superAuth.slice(7).trim() : '';
    const superAdmin = await verifyJWT(sToken, env.JWT_SECRET);
    if (!superAdmin || !superAdmin.is_super || superAdmin.role !== 'SUPER_ADMIN') {
      return jsonRes({ ok: false, error: 'Sesi Super Admin habis atau tidak sah.' }, 401, env);
    }

    try {
      // 1. Muat Semua Daftar Outlet, Pengguna & Grup Cabang
      if (method === 'GET' && path === '/api/super/overview') {
        const [tenantRes, userRes, groupRes] = await env.DB.batch([
          env.DB.prepare(
            `SELECT
              t.tenant_id,
              t.status,
              t.expired_at,
              COALESCE(t.group_id, '') AS group_id,
              COALESCE(g.group_name, '') AS group_name,
              COALESCE(s.shop_name, t.tenant_id) AS shop_name,
              COALESCE(s.shop_wa, '') AS shop_wa,
              COALESCE(s.shop_address, '') AS shop_address,
              (SELECT COUNT(*) FROM users u WHERE u.tenant_id = t.tenant_id) AS user_count,
              (SELECT COUNT(*) FROM orders o WHERE o.tenant_id = t.tenant_id) AS order_count
            FROM tenants t
            LEFT JOIN settings s ON t.tenant_id = s.tenant_id
            LEFT JOIN owner_groups g ON t.group_id = g.group_id
            ORDER BY t.group_id DESC, t.tenant_id ASC`
          ),
          env.DB.prepare(
            `SELECT
              u.user_id,
              u.tenant_id,
              u.username,
              u.full_name,
              u.role,
              u.is_active,
              COALESCE(s.shop_name, u.tenant_id) AS shop_name
            FROM users u
            LEFT JOIN settings s ON u.tenant_id = s.tenant_id
            ORDER BY u.tenant_id ASC, u.role DESC, u.full_name ASC`
          ),
          env.DB.prepare('SELECT group_id, group_name FROM owner_groups ORDER BY group_name ASC')
        ]);

        const tenants = tenantRes.results || [];
        const users = (userRes.results || []).map((u) => ({ ...u, is_active: Boolean(u.is_active) }));
        const groups = groupRes.results || [];
        return jsonRes({ ok: true, code: 200, data: { tenants, users, groups } }, 200, env);
      }

      // 2. Daftarkan Outlet Baru + Akun Owner + Layanan Awal
      if (method === 'POST' && path === '/api/super/tenants') {
        let payload;
        try { payload = await request.json(); } catch { return jsonRes({ ok: false, error: 'Body JSON tidak valid.' }, 400, env); }

        const newTenantId = String(payload.tenant_id || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
        const shopName = String(payload.shop_name || '').trim();
        const shopWa = normalizePhoneWA(payload.shop_wa);
        const shopAddress = String(payload.shop_address || '').trim();
        const ownerName = String(payload.owner_name || '').trim();
        const ownerUsername = String(payload.owner_username || '').trim();
        const ownerPassword = String(payload.owner_password || '');
        const validDays = Math.max(1, Number(payload.valid_days) || 30);
        const groupId = String(payload.group_id || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
        const groupName = String(payload.group_name || groupId).trim();

        if (newTenantId.length < 3 || !shopName || !ownerName || !ownerUsername || ownerPassword.length < 6) {
          return jsonRes({ ok: false, error: 'Kode outlet (min. 3 karakter), nama usaha, data owner, dan sandi (min. 6 karakter) wajib diisi.' }, 400, env);
        }

        const exists = await env.DB.prepare('SELECT tenant_id FROM tenants WHERE tenant_id = ?').bind(newTenantId).first();
        if (exists) {
          return jsonRes({ ok: false, error: `Kode outlet "${newTenantId}" sudah terdaftar.` }, 409, env);
        }

        const expiredDate = new Date(Date.now() + validDays * 86400000).toISOString().slice(0, 10);
        const passHash = await hashSHA256(ownerPassword);
        const nowId = Date.now();

        const createBatch = [];
        if (groupId) {
          createBatch.push(
            env.DB.prepare(
              'INSERT INTO owner_groups (group_id, group_name) VALUES (?, ?) ON CONFLICT(group_id) DO UPDATE SET group_name = excluded.group_name'
            ).bind(groupId, groupName)
          );
        }
        createBatch.push(
          env.DB.prepare('INSERT INTO tenants (tenant_id, status, expired_at, group_id) VALUES (?, ?, ?, ?)')
            .bind(newTenantId, 'active', expiredDate, groupId || null),
          env.DB.prepare('INSERT INTO settings (tenant_id, shop_name, shop_address, shop_wa, receipt_footer) VALUES (?, ?, ?, ?, ?)')
            .bind(newTenantId, shopName, shopAddress, shopWa, 'Terima kasih telah mencuci di tempat kami!'),
          env.DB.prepare('INSERT INTO users (user_id, tenant_id, username, password_hash, full_name, role, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)')
            .bind(`USR-${nowId}`, newTenantId, ownerUsername, passHash, ownerName, 'OWNER'),
          env.DB.prepare('INSERT INTO services (service_id, tenant_id, name, category, unit, price, duration_hours, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, 1)')
            .bind(`SRV-${nowId}-1`, newTenantId, 'Cuci Komplit (Cuci + Setrika)', 'Kiloan', 'kg', 7000, 48),
          env.DB.prepare('INSERT INTO services (service_id, tenant_id, name, category, unit, price, duration_hours, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, 1)')
            .bind(`SRV-${nowId}-2`, newTenantId, 'Setrika Saja', 'Kiloan', 'kg', 5000, 24),
          env.DB.prepare('INSERT INTO services (service_id, tenant_id, name, category, unit, price, duration_hours, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, 1)')
            .bind(`SRV-${nowId}-3`, newTenantId, 'Cuci Express Kilat', 'Express', 'kg', 12000, 6)
        );
        await env.DB.batch(createBatch);

        return jsonRes({ ok: true, code: 201, data: { tenant_id: newTenantId, expired_at: expiredDate } }, 201, env);
      }

      // 3. Perbarui Status / Masa Berlaku / Nama / Grup Outlet
      if (method === 'PATCH' && path === '/api/super/tenants') {
        let payload;
        try { payload = await request.json(); } catch { return jsonRes({ ok: false, error: 'Body JSON tidak valid.' }, 400, env); }

        const targetTenant = String(payload.tenant_id || '').trim().toLowerCase();
        const status = payload.status === 'suspended' ? 'suspended' : 'active';
        const expiredAt = String(payload.expired_at || '').trim();
        const shopName = String(payload.shop_name || '').trim();

        if (!targetTenant) return jsonRes({ ok: false, error: 'Kode outlet wajib diisi.' }, 400, env);

        const hasGroupUpdate = payload.group_id !== undefined;
        const groupId = String(payload.group_id || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
        const groupName = String(payload.group_name || groupId).trim();

        if (hasGroupUpdate) {
          if (groupId) {
            await env.DB.prepare(
              'INSERT INTO owner_groups (group_id, group_name) VALUES (?, ?) ON CONFLICT(group_id) DO UPDATE SET group_name = excluded.group_name'
            ).bind(groupId, groupName).run();
          }
          await env.DB.prepare('UPDATE tenants SET status = ?, expired_at = ?, group_id = ? WHERE tenant_id = ?')
            .bind(status, expiredAt || null, groupId || null, targetTenant)
            .run();
        } else {
          await env.DB.prepare('UPDATE tenants SET status = ?, expired_at = ? WHERE tenant_id = ?')
            .bind(status, expiredAt || null, targetTenant)
            .run();
        }

        if (shopName) {
          await env.DB.prepare('UPDATE settings SET shop_name = ? WHERE tenant_id = ?')
            .bind(shopName, targetTenant)
            .run();
        }

        return jsonRes({ ok: true, code: 200, data: { updated: true } }, 200, env);
      }

      // 4. Hapus Outlet Beserta Seluruh Datanya
      if (method === 'POST' && path === '/api/super/tenants/delete') {
        let payload;
        try { payload = await request.json(); } catch { return jsonRes({ ok: false, error: 'Body JSON tidak valid.' }, 400, env); }

        const targetTenant = String(payload.tenant_id || '').trim().toLowerCase();
        if (!targetTenant) return jsonRes({ ok: false, error: 'Kode outlet wajib diisi.' }, 400, env);

        try {
          await env.DB.prepare('DELETE FROM promos WHERE tenant_id = ?').bind(targetTenant).run();
          await env.DB.prepare('DELETE FROM client_heartbeats WHERE tenant_id = ?').bind(targetTenant).run();
          await env.DB.prepare('DELETE FROM client_error_logs WHERE tenant_id = ?').bind(targetTenant).run();
        } catch {}

        await env.DB.batch([
          env.DB.prepare('DELETE FROM order_payments WHERE tenant_id = ?').bind(targetTenant),
          env.DB.prepare('DELETE FROM orders WHERE tenant_id = ?').bind(targetTenant),
          env.DB.prepare('DELETE FROM expenses WHERE tenant_id = ?').bind(targetTenant),
          env.DB.prepare('DELETE FROM customers WHERE tenant_id = ?').bind(targetTenant),
          env.DB.prepare('DELETE FROM services WHERE tenant_id = ?').bind(targetTenant),
          env.DB.prepare('DELETE FROM users WHERE tenant_id = ?').bind(targetTenant),
          env.DB.prepare('DELETE FROM settings WHERE tenant_id = ?').bind(targetTenant),
          env.DB.prepare('DELETE FROM user_tenants WHERE tenant_id = ?').bind(targetTenant),
          env.DB.prepare('DELETE FROM tenants WHERE tenant_id = ?').bind(targetTenant)
        ]);

        return jsonRes({ ok: true, code: 200, data: { deleted: true } }, 200, env);
      }

      // 5. Tambah Akun Pengguna pada Outlet Tertentu
      if (method === 'POST' && path === '/api/super/users') {
        let payload;
        try { payload = await request.json(); } catch { return jsonRes({ ok: false, error: 'Body JSON tidak valid.' }, 400, env); }

        const targetTenant = String(payload.tenant_id || '').trim().toLowerCase();
        const fullName = String(payload.full_name || '').trim();
        const username = String(payload.username || '').trim();
        const password = String(payload.password || '');
        const role = String(payload.role || 'OWNER').toUpperCase() === 'KASIR' ? 'KASIR' : 'OWNER';

        if (!targetTenant || !fullName || !username || password.length < 6) {
          return jsonRes({ ok: false, error: 'Outlet, nama lengkap, username, dan password (min. 6 karakter) wajib diisi.' }, 400, env);
        }

        const hash = await hashSHA256(password);
        const userId = 'USR-' + Date.now();

        try {
          await env.DB.prepare(
            'INSERT INTO users (user_id, tenant_id, username, password_hash, full_name, role, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)'
          ).bind(userId, targetTenant, username, hash, fullName, role).run();
        } catch {
          return jsonRes({ ok: false, error: 'Username sudah terdaftar pada outlet tersebut.' }, 409, env);
        }

        return jsonRes({ ok: true, code: 201, data: { user_id: userId } }, 201, env);
      }

      // 6. Reset Sandi / Ubah Status Aktif Pengguna Lintas Outlet
      if (method === 'PATCH' && path === '/api/super/users') {
        let payload;
        try { payload = await request.json(); } catch { return jsonRes({ ok: false, error: 'Body JSON tidak valid.' }, 400, env); }

        const userId = String(payload.user_id || '').trim();
        if (!userId) return jsonRes({ ok: false, error: 'ID pengguna wajib diisi.' }, 400, env);

        if (payload.new_password !== undefined && String(payload.new_password).length > 0) {
          const newPass = String(payload.new_password);
          if (newPass.length < 6) return jsonRes({ ok: false, error: 'Password baru minimal 6 karakter.' }, 400, env);
          const hash = await hashSHA256(newPass);
          await env.DB.prepare('UPDATE users SET password_hash = ? WHERE user_id = ?').bind(hash, userId).run();
        }

        if (payload.is_active !== undefined) {
          const activeFlag = payload.is_active ? 1 : 0;
          await env.DB.prepare('UPDATE users SET is_active = ? WHERE user_id = ?').bind(activeFlag, userId).run();
        }

        return jsonRes({ ok: true, code: 200, data: { updated: true } }, 200, env);
      }

      // 7. Data Monitoring Perangkat, Versi sw.js, Outbox & Log Error Cabang
      if (method === 'GET' && path === '/api/super/monitoring') {
        const filterTenant = String(url.searchParams.get('tenant_id') || '').trim().toLowerCase();
        const parsedLimit = Number.parseInt(url.searchParams.get('limit'), 10);
        const safeLimit = Math.min(200, Math.max(10, Number.isNaN(parsedLimit) ? 50 : parsedLimit));
        const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

        const hbStmt = filterTenant
          ? env.DB.prepare('SELECT * FROM client_heartbeats WHERE tenant_id = ? ORDER BY last_seen_at DESC LIMIT 200').bind(filterTenant)
          : env.DB.prepare('SELECT * FROM client_heartbeats ORDER BY last_seen_at DESC LIMIT 200');

        const errStmt = filterTenant
          ? env.DB.prepare('SELECT * FROM client_error_logs WHERE tenant_id = ? ORDER BY created_at DESC LIMIT ?').bind(filterTenant, safeLimit)
          : env.DB.prepare('SELECT * FROM client_error_logs ORDER BY created_at DESC LIMIT ?').bind(safeLimit);

        const countStmt = filterTenant
          ? env.DB.prepare(
              'SELECT tenant_id, COUNT(*) AS error_24h FROM client_error_logs WHERE tenant_id = ? AND created_at >= ? GROUP BY tenant_id'
            ).bind(filterTenant, since24h)
          : env.DB.prepare(
              'SELECT tenant_id, COUNT(*) AS error_24h FROM client_error_logs WHERE created_at >= ? GROUP BY tenant_id'
            ).bind(since24h);

        const [hbRes, errRes, countRes] = await env.DB.batch([hbStmt, errStmt, countStmt]);

        return jsonRes({
          ok: true,
          code: 200,
          data: {
            heartbeats: hbRes.results || [],
            errors: errRes.results || [],
            error_counts_24h: countRes.results || [],
            server_time: new Date().toISOString()
          }
        }, 200, env);
      }

      // 8. Bersihkan Log Error Lama
      if (method === 'DELETE' && path === '/api/super/monitoring/errors') {
        const parsedDays = Number.parseInt(url.searchParams.get('days'), 10);
        const days = Math.min(365, Math.max(1, Number.isNaN(parsedDays) ? 14 : parsedDays));
        const cutoffIso = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

        const result = await env.DB.prepare('DELETE FROM client_error_logs WHERE created_at < ?')
          .bind(cutoffIso)
          .run();

        return jsonRes({
          ok: true,
          code: 200,
          data: {
            deleted: result?.meta?.changes || 0,
            older_than_days: days
          }
        }, 200, env);
      }

      return jsonRes({ ok: false, error: 'Endpoint Super Admin tidak ditemukan.' }, 404, env);
    } catch (err) {
      return jsonRes({ ok: false, error: 'Super Admin DB Error: ' + err.message }, 500, env);
    }
  }

  const headerTenant = request.headers.get('X-Tenant-ID');
  const { tenantId, error: tenantErr, status: tenantStatus } = await resolveTenant(headerTenant, env);
  if (tenantErr) return jsonRes({ ok: false, error: tenantErr }, tenantStatus, env);

  // --- LOGIN ---
  if (method === 'POST' && path === '/api/login') {
    let payload;
    try { payload = await request.json(); } catch { return jsonRes({ ok: false, error: 'Format JSON tidak valid.' }, 400, env); }

    const username = String(payload.username || '').trim();
    const password = String(payload.password || '');
    if (!username || !password) return jsonRes({ ok: false, error: 'Username dan password wajib diisi.' }, 400, env);

    const userRow = await env.DB.prepare(
      'SELECT user_id, username, password_hash, full_name, role, is_active FROM users WHERE tenant_id = ? AND lower(username) = lower(?)'
    ).bind(tenantId, username).first();

    if (!userRow || !userRow.is_active) {
      return jsonRes({ ok: false, error: 'Username tidak ditemukan atau nonaktif.' }, 401, env);
    }

    const inputHash = await hashSHA256(password);
    if (inputHash !== userRow.password_hash) {
      return jsonRes({ ok: false, error: 'Password salah.' }, 401, env);
    }

    const userObj = {
      user_id: userRow.user_id,
      username: userRow.username,
      role: userRow.role,
      full_name: userRow.full_name,
      tenant_id: tenantId
    };
    const token = await signJWT(userObj, env.JWT_SECRET, 86400);

    let accessibleTenants = [];
    try {
      accessibleTenants = await getAccessibleTenants(env, userRow.user_id, tenantId, userRow.role);
    } catch (err) {
      return jsonRes({ ok: false, error: 'Database Error (pastikan SQL Tahap 1 sudah dijalankan): ' + err.message }, 500, env);
    }

    return jsonRes({
      ok: true,
      code: 200,
      data: {
        token,
        user: userObj,
        accessible_tenants: accessibleTenants
      }
    }, 200, env);
  }

  // --- VERIFIKASI JWT ---
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const user = await verifyJWT(token, env.JWT_SECRET);
  if (!user) return jsonRes({ ok: false, error: 'Sesi habis atau token tidak valid.' }, 401, env);
  const primaryTenant = String(user.tenant_id || tenantId).trim().toLowerCase();
  if (tenantId !== primaryTenant) {
    if (user.role !== 'OWNER') {
      return jsonRes({ ok: false, error: 'Akses lintas cabang hanya diizinkan untuk pemilik outlet.' }, 403, env);
    }
    try {
      const allowedList = await getAccessibleTenants(env, user.user_id, primaryTenant, user.role);
      const isPermitted = allowedList.some((t) => t.tenant_id === tenantId);
      if (!isPermitted) {
        return jsonRes({ ok: false, error: `Anda tidak memiliki izin mengakses cabang "${tenantId}".` }, 403, env);
      }
    } catch (err) {
      return jsonRes({ ok: false, error: 'Database Error (pastikan SQL Tahap 1 sudah dijalankan): ' + err.message }, 500, env);
    }
  }

  if (method === 'GET' && path === '/api/auth/tenants') {
    try {
      const list = await getAccessibleTenants(env, user.user_id, primaryTenant, user.role);
      return jsonRes({ ok: true, code: 200, data: list }, 200, env);
    } catch (err) {
      return jsonRes({ ok: false, error: 'Database Error (pastikan SQL Tahap 1 sudah dijalankan): ' + err.message }, 500, env);
    }
  }

  const requireOwner = () => user.role !== 'OWNER' ? jsonRes({ ok: false, error: 'Akses khusus Owner.' }, 403, env) : null;

  try {
    if (method === 'GET') {
      if (path === '/api/bootstrap') {
        const [srvRes, cfgRow, ordRes, prmRes] = await env.DB.batch([
          env.DB.prepare('SELECT * FROM services WHERE tenant_id = ? ORDER BY name ASC').bind(tenantId),
          env.DB.prepare('SELECT * FROM settings WHERE tenant_id = ?').bind(tenantId),
          env.DB.prepare('SELECT * FROM orders WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 150').bind(tenantId),
          env.DB.prepare('SELECT * FROM promos WHERE tenant_id = ? ORDER BY is_active DESC, code ASC').bind(tenantId)
        ]);

        const services = (srvRes.results || []).map((s) => ({ ...s, is_active: Boolean(s.is_active) }));
        const rawSettings = (cfgRow.results && cfgRow.results[0]) || {
          shop_name: 'LaundryPOS',
          shop_address: '',
          shop_wa: '',
          receipt_footer: '',
          show_promo_on_pos: 1,
          bank_name: '',
          bank_account_number: '',
          bank_account_holder: '',
          qris_image: ''
        };
        const settings = {
          ...rawSettings,
          show_promo_on_pos: rawSettings.show_promo_on_pos === undefined || rawSettings.show_promo_on_pos === null
            ? true
            : Number(rawSettings.show_promo_on_pos) !== 0,
          bank_name: String(rawSettings.bank_name || ''),
          bank_account_number: String(rawSettings.bank_account_number || ''),
          bank_account_holder: String(rawSettings.bank_account_holder || ''),
          qris_image: String(rawSettings.qris_image || '')
        };
        const orders = await attachPaymentsToOrders(env, tenantId, ordRes.results || []);
        const promos = (prmRes.results || []).map((p) => ({ ...p, is_active: Boolean(p.is_active) }));

        return jsonRes({ ok: true, code: 200, data: { services, settings, orders, promos } }, 200, env);
      }

      if (path === '/api/promos') {
        const { results } = await env.DB.prepare('SELECT * FROM promos WHERE tenant_id = ? ORDER BY is_active DESC, code ASC')
          .bind(tenantId)
          .all();
        return jsonRes({ ok: true, code: 200, data: results.map((p) => ({ ...p, is_active: Boolean(p.is_active) })) }, 200, env);
      }

      if (path === '/api/services') {
        const { results } = await env.DB.prepare('SELECT * FROM services WHERE tenant_id = ? ORDER BY name ASC').bind(tenantId).all();
        return jsonRes({ ok: true, code: 200, data: results.map((s) => ({ ...s, is_active: Boolean(s.is_active) })) }, 200, env);
      }

      if (path === '/api/settings') {
        const row = await env.DB.prepare('SELECT * FROM settings WHERE tenant_id = ?').bind(tenantId).first();
        return jsonRes({ ok: true, code: 200, data: row || {} }, 200, env);
      }

      if (path === '/api/orders') {
        const limit = Math.min(300, Math.max(1, Number(url.searchParams.get('limit')) || 150));
        const { results } = await env.DB.prepare('SELECT * FROM orders WHERE tenant_id = ? ORDER BY created_at DESC LIMIT ?')
          .bind(tenantId, limit)
          .all();
        const data = await attachPaymentsToOrders(env, tenantId, results || []);
        return jsonRes({ ok: true, code: 200, data }, 200, env);
      }

      if (path === '/api/customers') {
        const raw = String(url.searchParams.get('search') || '').trim();
        if (!raw) return jsonRes({ ok: true, code: 200, data: [] }, 200, env);
      
        const q = `%${raw}%`;
        const digits = raw.replace(/\D/g, '');
        const waKey = digits.startsWith('0')
          ? '62' + digits.slice(1)
          : (digits.startsWith('8') ? '62' + digits : digits);
        const qWa = waKey ? `%${waKey}%` : q;
      
        const { results } = await env.DB.prepare(
          `SELECT * FROM customers
           WHERE tenant_id = ?
             AND (phone_wa LIKE ? OR phone_wa LIKE ? OR lower(name) LIKE lower(?))
           ORDER BY CASE WHEN phone_wa = ? THEN 0 ELSE 1 END, name ASC
           LIMIT 10`
        ).bind(tenantId, q, qWa, q, waKey).all();
      
        return jsonRes({ ok: true, code: 200, data: results || [] }, 200, env);
      }

      if (path === '/api/users') {
        const denied = requireOwner();
        if (denied) return denied;
        const { results } = await env.DB.prepare(
          'SELECT user_id, username, full_name, role, is_active FROM users WHERE tenant_id = ? ORDER BY role DESC, full_name ASC'
        ).bind(tenantId).all();
        return jsonRes({ ok: true, code: 200, data: results.map((u) => ({ ...u, is_active: Boolean(u.is_active) })) }, 200, env);
      }

      if (path === '/api/report') {
        const denied = requireOwner();
        if (denied) return denied;

        const startDate = url.searchParams.get('start_date') || '2000-01-01';
        const endDate = url.searchParams.get('end_date') || '2099-12-31';
        const scopeParam = url.searchParams.get('scope') === 'all' ? 'all' : 'current';
        const rawBranch = String(url.searchParams.get('branch_id') || '').trim().toLowerCase();

        const allowedTenants = await getAccessibleTenants(env, user.user_id, user.tenant_id || tenantId, user.role);
        const branchNameMap = new Map(allowedTenants.map((t) => [t.tenant_id, t.shop_name]));
        const allowedIds = new Set(allowedTenants.map((t) => t.tenant_id));

        let targetIds = [tenantId];
        let scope = 'current';
        let selectedBranch = tenantId;

        if (rawBranch === 'all' || (!rawBranch && scopeParam === 'all')) {
          if (allowedTenants.length > 0) {
            targetIds = allowedTenants.map((t) => t.tenant_id);
            scope = 'all';
            selectedBranch = 'all';
          }
        } else if (rawBranch) {
          if (!allowedIds.has(rawBranch)) {
            return jsonRes({ ok: false, error: `Anda tidak memiliki izin melihat laporan cabang "${rawBranch}".` }, 403, env);
          }
          targetIds = [rawBranch];
          scope = 'single';
          selectedBranch = rawBranch;
        }

        const selectedBranchName = selectedBranch === 'all'
          ? `Semua Cabang (${targetIds.length} Outlet)`
          : (branchNameMap.get(selectedBranch) || selectedBranch);

        const placeholders = targetIds.map(() => '?').join(',');

        // Konversi ISO UTC (berakhiran 'Z') ke tanggal WITA (+8 jam); ganti ke '+7 hours' jika cabang di WIB
        const sqlDayExpr = (col) =>
          `CASE WHEN ${col} LIKE '%Z' THEN date(${col}, '+8 hours') ELSE substr(${col}, 1, 10) END`;
        const ordDayExpr = sqlDayExpr('created_at');
        const payDayExpr = sqlDayExpr('paid_at');

        const startMs = new Date(`${startDate}T00:00:00Z`).getTime();
        const endMs = new Date(`${endDate}T00:00:00Z`).getTime();
        const spanDays = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
        const prevEndStr = new Date(startMs - 86400000).toISOString().slice(0, 10);
        const prevStartStr = new Date(startMs - spanDays * 86400000).toISOString().slice(0, 10);

        const [ordRes, expRes, prevOrdRes, prevExpRes, srvRes, payRes] = await env.DB.batch([
          env.DB.prepare(
            `SELECT *, (${ordDayExpr}) AS report_day FROM orders WHERE tenant_id IN (${placeholders}) AND laundry_status != 'BATAL' AND (${ordDayExpr}) >= ? AND (${ordDayExpr}) <= ? ORDER BY created_at ASC`
          ).bind(...targetIds, startDate, endDate),
          env.DB.prepare(
            `SELECT *, (${ordDayExpr}) AS report_day FROM expenses WHERE tenant_id IN (${placeholders}) AND (${ordDayExpr}) >= ? AND (${ordDayExpr}) <= ? ORDER BY created_at DESC`
          ).bind(...targetIds, startDate, endDate),
          env.DB.prepare(
            `SELECT grand_total, paid_amount FROM orders WHERE tenant_id IN (${placeholders}) AND laundry_status != 'BATAL' AND (${ordDayExpr}) >= ? AND (${ordDayExpr}) <= ?`
          ).bind(...targetIds, prevStartStr, prevEndStr),
          env.DB.prepare(
            `SELECT amount FROM expenses WHERE tenant_id IN (${placeholders}) AND (${ordDayExpr}) >= ? AND (${ordDayExpr}) <= ?`
          ).bind(...targetIds, prevStartStr, prevEndStr),
          env.DB.prepare(
            `SELECT tenant_id, service_id, name, category FROM services WHERE tenant_id IN (${placeholders})`
          ).bind(...targetIds),
          env.DB.prepare(
            `SELECT tenant_id, order_id, amount, payment_method, paid_at, (${payDayExpr}) AS report_day
             FROM order_payments
             WHERE tenant_id IN (${placeholders})
               AND status = 'VALID'
               AND (${payDayExpr}) >= ?
               AND (${payDayExpr}) <= ?
             ORDER BY paid_at ASC, rowid ASC`
          ).bind(...targetIds, startDate, endDate)
        ]);

        const orders = ordRes.results || [];
        const expenses = expRes.results || [];
        const prevOrders = prevOrdRes.results || [];
        const prevExpenses = prevExpRes.results || [];
        const payments = payRes.results || [];
        const serviceCatMap = new Map(
          (srvRes.results || []).map((s) => [`${s.tenant_id}:${s.service_id}`, s.category || ''])
        );

        let grossRevenue = 0;
        let totalDiscount = 0;
        let cashIn = 0;
        let receivables = 0;
        let cashOnHand = 0;
        let cashInBank = 0;

        const revenueByCategory = { Kiloan: 0, Satuan: 0, Express: 0, Lainnya: 0 };
        const paymentBreakdown = {};
        const dailyMap = {};
        const rawOrders = [];
        const branchStats = {};

        const ensureDay = (dayKey) => {
          if (!dailyMap[dayKey]) {
            dailyMap[dayKey] = {
              date: dayKey,
              revenue: 0,
              expense: 0,
              cash_in: 0,
              tunai: 0,
              qris: 0,
              transfer: 0
            };
          }
          return dailyMap[dayKey];
        };

        for (const tid of targetIds) {
          branchStats[tid] = {
            tenant_id: tid,
            shop_name: branchNameMap.get(tid) || tid,
            total_orders: 0,
            gross_revenue: 0,
            total_expenses: 0,
            net_profit: 0,
            cash_on_hand: 0,
            cash_in_bank: 0,
            receivables: 0
          };
        }

        // 1. Omzet, piutang nota, dan kategori layanan dari tabel orders
        for (const o of orders) {
          const grand = Number(o.grand_total) || 0;
          const paid = Number(o.paid_amount) || 0;
          const disc = Number(o.discount) || 0;
          const sub = Number(o.subtotal) || grand + disc;
          const bStat = branchStats[o.tenant_id];

          grossRevenue += grand;
          totalDiscount += disc;
          if (grand > paid) receivables += (grand - paid);

          if (bStat) {
            bStat.total_orders += 1;
            bStat.gross_revenue += grand;
            if (grand > paid) bStat.receivables += (grand - paid);
          }

          let items = [];
          try { items = JSON.parse(o.items_json || '[]'); } catch { items = []; }

          for (const it of items) {
            const lineTotal = Number(it.total) || 0;
            const srvCat = String(serviceCatMap.get(`${o.tenant_id}:${it.service_id}`) || '').toLowerCase();
            const itemName = String(it.name || '').toLowerCase();
            const unit = String(it.unit || '').toLowerCase();

            if (srvCat.includes('express') || itemName.includes('express') || itemName.includes('kilat')) {
              revenueByCategory.Express += lineTotal;
            } else if (srvCat.includes('satuan') || ['pcs', 'pasang', 'meter'].includes(unit)) {
              revenueByCategory.Satuan += lineTotal;
            } else if (srvCat.includes('kilo') || unit === 'kg') {
              revenueByCategory.Kiloan += lineTotal;
            } else {
              revenueByCategory.Lainnya += lineTotal;
            }
          }

          const dayKey = o.report_day || String(o.created_at || '').slice(0, 10);
          if (dayKey) {
            ensureDay(dayKey).revenue += grand;
          }

          const method = o.payment_method || (paid > 0 ? 'TUNAI' : 'BELUM_BAYAR');
          rawOrders.push({
            tenant_id: o.tenant_id,
            branch_name: branchNameMap.get(o.tenant_id) || o.tenant_id,
            order_id: o.order_id,
            created_at: o.created_at,
            customer_name: o.customer_name,
            customer_wa: o.customer_wa,
            items_summary: items.map((i) => `${i.name} (${i.qty} ${i.unit})`).join('; '),
            subtotal: sub,
            discount: disc,
            grand_total: grand,
            paid_amount: paid,
            payment_method: method,
            cash_channel: paid === 0 ? 'Piutang' : (method === 'TUNAI' ? 'Kas Laci (Cash on Hand)' : 'Bank / Digital (Cash in Bank)'),
            payment_status: o.payment_status,
            laundry_status: o.laundry_status
          });
        }

        // 2. Arus kas masuk per tanggal & per metode bayar dari tabel order_payments
        for (const p of payments) {
          const amt = Number(p.amount) || 0;
          if (amt <= 0) continue;

          const bStat = branchStats[p.tenant_id];
          const m = String(p.payment_method || 'TUNAI').toUpperCase().trim();

          cashIn += amt;
          paymentBreakdown[m] = (paymentBreakdown[m] || 0) + amt;

          if (m === 'TUNAI') {
            cashOnHand += amt;
            if (bStat) bStat.cash_on_hand += amt;
          } else {
            cashInBank += amt;
            if (bStat) bStat.cash_in_bank += amt;
          }

          const dayKey = p.report_day || String(p.paid_at || '').slice(0, 10);
          if (dayKey) {
            const dRow = ensureDay(dayKey);
            dRow.cash_in += amt;
            if (m === 'TUNAI') dRow.tunai += amt;
            else if (m === 'QRIS') dRow.qris += amt;
            else if (m === 'TRANSFER') dRow.transfer += amt;
          }
        }

        // 3. Pengeluaran operasional dari tabel expenses
        let totalExpenses = 0;
        const expenseBreakdown = {};
        const opexBuckets = {
          'Gaji & Karyawan': 0,
          'Listrik & Air': 0,
          'Detergen & Bahan Baku': 0,
          'MDR Gateway (Midtrans)': 0,
          'Kemasan & Perawatan': 0,
          'Operasional Lainnya': 0
        };

        const expenseItems = [];
        for (const e of expenses) {
          const amt = Number(e.amount) || 0;
          totalExpenses += amt;
          if (branchStats[e.tenant_id]) {
            branchStats[e.tenant_id].total_expenses += amt;
          }

          const cat = e.category || 'Lain-lain';
          const desc = String(e.description || '').toLowerCase();
          const catLower = cat.toLowerCase();

          expenseBreakdown[cat] = (expenseBreakdown[cat] || 0) + amt;

          if (catLower.includes('gaji') || catLower.includes('karyawan')) {
            opexBuckets['Gaji & Karyawan'] += amt;
          } else if (catLower.includes('listrik') || catLower.includes('air') || catLower.includes('gas') || desc.includes('air') || desc.includes('pdam')) {
            opexBuckets['Listrik & Air'] += amt;
          } else if (catLower.includes('bahan') || catLower.includes('detergen') || catLower.includes('parfum')) {
            opexBuckets['Detergen & Bahan Baku'] += amt;
          } else if (catLower.includes('mdr') || catLower.includes('midtrans') || desc.includes('mdr') || desc.includes('midtrans')) {
            opexBuckets['MDR Gateway (Midtrans)'] += amt;
          } else if (catLower.includes('plastik') || catLower.includes('kemasan') || catLower.includes('mesin')) {
            opexBuckets['Kemasan & Perawatan'] += amt;
          } else {
            opexBuckets['Operasional Lainnya'] += amt;
          }

          const dayKey = e.report_day || String(e.created_at || '').slice(0, 10);
          if (dayKey) {
            ensureDay(dayKey).expense += amt;
          }

          const { report_day, ...expClean } = e;
          expenseItems.push({
            ...expClean,
            branch_name: branchNameMap.get(e.tenant_id) || e.tenant_id
          });
        }

        const branchBreakdown = Object.values(branchStats)
          .map((b) => ({ ...b, net_profit: b.gross_revenue - b.total_expenses }))
          .sort((a, b) => b.gross_revenue - a.gross_revenue);

        const prevRevenue = prevOrders.reduce((s, r) => s + (Number(r.grand_total) || 0), 0);
        const prevExpense = prevExpenses.reduce((s, r) => s + (Number(r.amount) || 0), 0);
        const prevNetProfit = prevRevenue - prevExpense;
        const accrualNetProfit = grossRevenue - totalExpenses;
        const trendDaily = Object.values(dailyMap).sort((a, b) => a.date.localeCompare(b.date));

        return jsonRes({
          ok: true,
          code: 200,
          data: {
            scope,
            selected_branch: selectedBranch,
            selected_branch_name: selectedBranchName,
            available_branches: allowedTenants,
            branch_count: targetIds.length,
            branch_breakdown: branchBreakdown,
            period: { start_date: startDate, end_date: endDate, prev_start_date: prevStartStr, prev_end_date: prevEndStr },
            summary: {
              total_orders: orders.length,
              gross_revenue: grossRevenue,
              total_discount: totalDiscount,
              cash_in: cashIn,
              receivables,
              total_expenses: totalExpenses,
              net_profit: accrualNetProfit,
              cash_net_profit: cashIn - totalExpenses,
              prev_revenue: prevRevenue,
              prev_expense: prevExpense,
              prev_net_profit: prevNetProfit
            },
            income_statement: {
              revenue_by_category: revenueByCategory,
              total_discount: totalDiscount,
              net_revenue: grossRevenue,
              opex_buckets: opexBuckets,
              total_opex: totalExpenses,
              operating_profit: accrualNetProfit
            },
            cash_flow: {
              cash_on_hand: cashOnHand,
              cash_in_bank: cashInBank,
              total_cash_in: cashIn,
              total_cash_out: totalExpenses,
              net_cash_flow: cashIn - totalExpenses
            },
            payment_breakdown: paymentBreakdown,
            expense_breakdown: expenseBreakdown,
            trend_daily: trendDaily,
            expense_items: expenseItems,
            raw_orders: rawOrders
          }
        }, 200, env);
      }
    }

    if (method === 'POST' || method === 'PATCH') {
      let payload = {};
      try {
        payload = await request.json();
      } catch {
        return jsonRes({ ok: false, error: 'Format JSON tidak valid.' }, 400, env);
      }
      if (!payload || typeof payload !== 'object') payload = {};
      
      // --- BUAT ORDER BARU + FOTO CUCIAN ---
      if (method === 'POST' && path === '/api/orders') {
        const custName = String(payload.customer_name || '').trim();
        const custWa = normalizePhoneWA(payload.customer_wa);
        const rawItems = Array.isArray(payload.items) ? payload.items : [];
        if (!custName || custWa.length < 9 || rawItems.length === 0) {
          return jsonRes({ ok: false, error: 'Data pelanggan dan item layanan wajib lengkap.' }, 400, env);
        }

        const photoData = String(payload.photo_data || '');
        if (photoData.length > 650000) {
          return jsonRes({ ok: false, error: 'Ukuran foto cucian terlalu besar setelah kompresi.' }, 400, env);
        }

        const { results: dbServices } = await env.DB.prepare('SELECT * FROM services WHERE tenant_id = ?').bind(tenantId).all();
        const srvMap = new Map(dbServices.map((s) => [s.service_id, s]));

        let subtotal = 0;
        let maxHours = 24;
        const finalItems = [];

        for (const it of rawItems) {
          const srv = srvMap.get(it.service_id);
          const qty = Number(it.qty) || 0;
          if (!srv || qty <= 0) continue;
          const lineTotal = Math.round(qty * Number(srv.price));
          subtotal += lineTotal;
          if (Number(srv.duration_hours) > maxHours) maxHours = Number(srv.duration_hours);
          finalItems.push({
            service_id: srv.service_id,
            name: srv.name,
            unit: srv.unit,
            price: Number(srv.price),
            qty,
            total: lineTotal
          });
        }

        if (finalItems.length === 0) return jsonRes({ ok: false, error: 'Layanan tidak valid.' }, 400, env);

        let discount = 0;
        let appliedPromoCode = '';
        const rawPromoCode = String(payload.promo_code || '').trim().toUpperCase();

        if (rawPromoCode) {
          const promo = await env.DB.prepare(
            'SELECT * FROM promos WHERE tenant_id = ? AND upper(code) = ? AND is_active = 1'
          ).bind(tenantId, rawPromoCode).first();

          if (!promo) {
            return jsonRes({ ok: false, error: `Kode promo "${rawPromoCode}" tidak ditemukan atau sudah nonaktif.` }, 400, env);
          }

          const minSub = Number(promo.min_subtotal) || 0;
          if (subtotal < minSub) {
            return jsonRes({
              ok: false,
              error: `Minimal transaksi untuk promo ${promo.code} adalah Rp ${minSub.toLocaleString('id-ID')}.`
            }, 400, env);
          }

          if (promo.discount_type === 'PERCENT') {
            let calc = Math.round(subtotal * ((Number(promo.discount_value) || 0) / 100));
            const maxDisc = Number(promo.max_discount) || 0;
            if (maxDisc > 0 && calc > maxDisc) calc = maxDisc;
            discount = Math.min(subtotal, Math.max(0, calc));
          } else {
            discount = Math.min(subtotal, Math.max(0, Number(promo.discount_value) || 0));
          }
          appliedPromoCode = promo.code;
        } else {
          discount = Math.min(subtotal, Math.max(0, Number(payload.discount) || 0));
        }

        const grandTotal = Math.max(0, subtotal - discount);
        const paidAmount = Math.min(grandTotal, Math.max(0, Number(payload.paid_amount) || 0));
        const paymentStatus = paidAmount >= grandTotal ? 'LUNAS' : (paidAmount > 0 ? 'DP' : 'BELUM_LUNAS');
        const paymentMethod = paidAmount === 0 ? 'BELUM_BAYAR' : (payload.payment_method || 'TUNAI');

        const now = new Date();
        const yymmdd = now.toISOString().slice(2, 10).replace(/-/g, '');
        const prefix = `INV-${yymmdd}-`;
        const countRow = await env.DB.prepare('SELECT COUNT(*) as cnt FROM orders WHERE tenant_id = ? AND order_id LIKE ?')
          .bind(tenantId, `${prefix}%`)
          .first();
        const seq = String((Number(countRow?.cnt) || 0) + 1).padStart(3, '0');
        const orderId = `${prefix}${seq}`;

        const createdAt = now.toISOString();
        const estDoneAt = new Date(now.getTime() + maxHours * 3600000).toISOString();
        const custId = 'CUST-' + Date.now();

        // 1. Pastikan metode bayar valid saat ada DP / pembayaran awal
        const initialPaid = Number(paidAmount) || 0;
        const normalizedMethod = String(paymentMethod || '').toUpperCase().trim();
        if (initialPaid > 0 && !VALID_PAYMENT_METHODS.includes(normalizedMethod)) {
          return jsonRes({ ok: false, error: 'Metode bayar awal harus TUNAI, QRIS, atau TRANSFER.' }, 400, env);
        }
        const finalOrderMethod = initialPaid > 0 ? normalizedMethod : paymentMethod;

        // 2. Tampung statement batch (urutan: customers -> orders -> order_payments)
        const createStmts = [
          env.DB.prepare(
            `INSERT INTO customers (customer_id, tenant_id, name, phone_wa, address)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(tenant_id, phone_wa) DO UPDATE SET name = excluded.name`
          ).bind(custId, tenantId, custName, custWa, String(payload.customer_address || '')),
          env.DB.prepare(
            `INSERT INTO orders (
              order_id, tenant_id, customer_name, customer_wa, customer_address, items_json,
              subtotal, discount, promo_code, grand_total, paid_amount, payment_method, payment_status,
              laundry_status, rack_number, notes, photo_data, created_at, est_done_at, created_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ANTRI', ?, ?, ?, ?, ?, ?)`
          ).bind(
            orderId, tenantId, custName, custWa, String(payload.customer_address || ''), JSON.stringify(finalItems),
            subtotal, discount, appliedPromoCode, grandTotal, initialPaid, finalOrderMethod, paymentStatus,
            String(payload.rack_number || ''), String(payload.notes || ''), photoData, createdAt, estDoneAt, user.username
          )
        ];

        // 3. Catat pembayaran awal / DP ke order_payments jika nominal > 0
        if (initialPaid > 0) {
          createStmts.push(
            env.DB.prepare(
              `INSERT INTO order_payments (
                payment_id, tenant_id, order_id, amount, payment_method,
                payment_type, status, paid_at, created_by, notes
              ) VALUES (?, ?, ?, ?, ?, 'INITIAL', 'VALID', ?, ?, ?)`
            ).bind(
              `INIT-${orderId}`,
              tenantId,
              orderId,
              initialPaid,
              normalizedMethod,
              createdAt,
              user.username,
              initialPaid >= grandTotal ? 'Pembayaran penuh saat order dibuat' : 'DP saat order dibuat'
            )
          );
        }

        await env.DB.batch(createStmts);

        // 4. Kembalikan order beserta array payments
        const createdData = await getOrderWithPayments(env, tenantId, orderId);
        return jsonRes({ ok: true, code: 201, data: createdData }, 201, env);
      }

      // --- 2C: LAPORAN STATUS PERANGKAT KASIR (BUTUH X-TENANT-ID & LOGIN CABANG) ---
      if (method === 'POST' && path === '/api/telemetry/heartbeat') {
        try {
          const data = payload && typeof payload === 'object' ? payload : {};
          const deviceId = String(data.device_id || '').trim().slice(0, 64);
          if (!deviceId) {
            return jsonRes({ ok: false, error: 'device_id wajib diisi.' }, 400, env);
          }

          const deviceLabel = String(data.device_label || '').trim().slice(0, 80);
          const userName = String(data.user_name || user?.username || '').trim().slice(0, 80);
          const swVersion = String(data.sw_version || 'unknown').trim().slice(0, 60);
          const parsedOutbox = Number.parseInt(data.outbox_count, 10);
          const outboxCount = Math.max(0, Math.min(9999, Number.isNaN(parsedOutbox) ? 0 : parsedOutbox));
          const lastSyncAt = String(data.last_sync_at || '').trim().slice(0, 40);
          const nowIso = new Date().toISOString();

          await env.DB.prepare(
            `INSERT INTO client_heartbeats
             (tenant_id, device_id, device_label, user_name, sw_version, outbox_count, last_sync_at, last_seen_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(tenant_id, device_id) DO UPDATE SET
               device_label = excluded.device_label,
               user_name = excluded.user_name,
               sw_version = excluded.sw_version,
               outbox_count = excluded.outbox_count,
               last_sync_at = CASE WHEN excluded.last_sync_at <> '' THEN excluded.last_sync_at ELSE client_heartbeats.last_sync_at END,
               last_seen_at = excluded.last_seen_at`
          ).bind(tenantId, deviceId, deviceLabel, userName, swVersion, outboxCount, lastSyncAt, nowIso).run();

          return jsonRes({ ok: true, code: 200, data: { last_seen_at: nowIso } }, 200, env);
        } catch (err) {
          console.error('[TELEMETRY_HEARTBEAT_ERROR]', err);
          return jsonRes({ ok: false, error: 'Gagal menyimpan status perangkat.' }, 500, env);
        }
      }

      // --- UPDATE STATUS / PELUNASAN ORDER ---
      if (method === 'POST' && path === '/api/orders/payments') {
        const orderId = String(payload.order_id || '').trim();
        const paymentId = String(payload.client_payment_id || crypto.randomUUID()).trim();
        const amount = Number(payload.amount);
        const paymentMethod = String(payload.payment_method || '').toUpperCase().trim();
        const noteText = payload.notes !== undefined ? String(payload.notes).trim() : '';
      
        if (!orderId) return jsonRes({ ok: false, error: 'order_id wajib diisi.' }, 400, env);
        if (!Number.isFinite(amount) || !Number.isInteger(amount) || amount <= 0) {
          return jsonRes({ ok: false, error: 'Nominal pembayaran harus bilangan bulat lebih dari 0.' }, 400, env);
        }
        if (!VALID_PAYMENT_METHODS.includes(paymentMethod)) {
          return jsonRes({ ok: false, error: 'Metode bayar tidak valid.' }, 400, env);
        }
      
        // Idempotensi: jika request yang sama terkirim ulang saat sinyal lambat
        const existingPay = await env.DB.prepare(
          'SELECT order_id FROM order_payments WHERE tenant_id = ? AND payment_id = ?'
        ).bind(tenantId, paymentId).first();
        if (existingPay) {
          const orderData = await getOrderWithPayments(env, tenantId, existingPay.order_id);
          return jsonRes({ ok: true, code: 200, duplicate: true, data: orderData }, 200, env);
        }
      
        const existingOrder = await env.DB.prepare(
          'SELECT order_id, grand_total, laundry_status FROM orders WHERE tenant_id = ? AND order_id = ?'
        ).bind(tenantId, orderId).first();
        if (!existingOrder) return jsonRes({ ok: false, error: 'Nota tidak ditemukan.' }, 404, env);
        if (existingOrder.laundry_status === 'BATAL') {
          return jsonRes({ ok: false, error: 'Nota sudah dibatalkan.' }, 400, env);
        }
      
        const sumRow = await env.DB.prepare(
          `SELECT COALESCE(SUM(amount), 0) AS total_paid
           FROM order_payments
           WHERE tenant_id = ? AND order_id = ? AND status = 'VALID'`
        ).bind(tenantId, orderId).first();
      
        const alreadyPaid = Number(sumRow?.total_paid) || 0;
        const remaining = Math.max(0, (Number(existingOrder.grand_total) || 0) - alreadyPaid);
        if (remaining <= 0) return jsonRes({ ok: false, error: 'Nota ini sudah lunas.' }, 400, env);
        if (amount > remaining) {
          return jsonRes({ ok: false, error: `Nominal melebihi sisa tagihan (Rp ${remaining}).` }, 400, env);
        }
      
        const parsedPaidAt = payload.paid_at ? Date.parse(payload.paid_at) : NaN;
        const paidAt = Number.isFinite(parsedPaidAt) ? new Date(parsedPaidAt).toISOString() : new Date().toISOString();
        const paymentType = amount === remaining ? 'SETTLEMENT' : 'PARTIAL';
      
        const insertStmt = env.DB.prepare(
          `INSERT OR IGNORE INTO order_payments (
            payment_id, tenant_id, order_id, amount, payment_method,
            payment_type, status, paid_at, created_by, notes
          )
          SELECT ?1, ?2, ?3, ?4, ?5, ?6, 'VALID', ?7, ?8, ?9
          WHERE EXISTS (
            SELECT 1 FROM orders
            WHERE tenant_id = ?2 AND order_id = ?3
              AND laundry_status != 'BATAL'
              AND (grand_total - COALESCE((
                SELECT SUM(amount) FROM order_payments
                WHERE tenant_id = ?2 AND order_id = ?3 AND status = 'VALID'
              ), 0)) >= ?4
          )`
        ).bind(paymentId, tenantId, orderId, amount, paymentMethod, paymentType, paidAt, user.username, noteText || null);
      
        const [insertRes] = await env.DB.batch([
          insertStmt,
          syncOrderSummaryStmt(env, tenantId, orderId)
        ]);
      
        if (!insertRes.meta?.changes) {
          const dupAfterRace = await env.DB.prepare(
            'SELECT order_id FROM order_payments WHERE tenant_id = ? AND payment_id = ?'
          ).bind(tenantId, paymentId).first();
          if (dupAfterRace) {
            const orderData = await getOrderWithPayments(env, tenantId, dupAfterRace.order_id);
            return jsonRes({ ok: true, code: 200, duplicate: true, data: orderData }, 200, env);
          }
          return jsonRes({ ok: false, error: 'Sisa tagihan sudah berubah, silakan muat ulang nota.' }, 409, env);
        }
      
        const updatedData = await getOrderWithPayments(env, tenantId, orderId);
        return jsonRes({ ok: true, code: 200, data: updatedData }, 200, env);
      }

      if (method === 'POST' && path === '/api/orders/payments/void') {
        if (user.role !== 'OWNER') {
          return jsonRes({ ok: false, error: 'Hanya Owner yang dapat membatalkan pembayaran.' }, 403, env);
        }
      
        const paymentId = String(payload.payment_id || '').trim();
        const voidReason = String(payload.void_reason || '').trim();
        if (!paymentId || !voidReason) {
          return jsonRes({ ok: false, error: 'payment_id dan alasan pembatalan wajib diisi.' }, 400, env);
        }
      
        const target = await env.DB.prepare(
          'SELECT order_id, status FROM order_payments WHERE tenant_id = ? AND payment_id = ?'
        ).bind(tenantId, paymentId).first();
        if (!target) return jsonRes({ ok: false, error: 'Data pembayaran tidak ditemukan.' }, 404, env);
        if (target.status !== 'VALID') {
          return jsonRes({ ok: false, error: 'Pembayaran ini sudah dibatalkan.' }, 400, env);
        }
      
        await env.DB.batch([
          env.DB.prepare(
            `UPDATE order_payments
             SET status = 'VOID', void_reason = ?, voided_at = ?, voided_by = ?
             WHERE tenant_id = ? AND payment_id = ? AND status = 'VALID'`
          ).bind(voidReason, new Date().toISOString(), user.username, tenantId, paymentId),
          syncOrderSummaryStmt(env, tenantId, target.order_id)
        ]);
      
        const updatedData = await getOrderWithPayments(env, tenantId, target.order_id);
        return jsonRes({ ok: true, code: 200, data: updatedData }, 200, env);
      }
      
      if (method === 'PATCH' && path === '/api/orders') {
        const orderId = String(payload.order_id || '').trim();
        const existing = await env.DB.prepare('SELECT * FROM orders WHERE tenant_id = ? AND order_id = ?')
          .bind(tenantId, orderId)
          .first();
        if (!existing) return jsonRes({ ok: false, error: 'Nota tidak ditemukan.' }, 404, env);
      
        const laundryStatus = payload.laundry_status || existing.laundry_status;
        const rackNumber = payload.rack_number !== undefined ? String(payload.rack_number) : existing.rack_number;
        const notes = payload.notes !== undefined ? String(payload.notes) : existing.notes;
        const grandTotal = Number(existing.grand_total) || 0;
      
        const hasPaidInput = payload.paid_amount !== undefined;
        const hasMethodInput = payload.payment_method !== undefined;
        const existingPaid = Number(existing.paid_amount) || 0;
        const existingMethod = existing.payment_method || (existingPaid > 0 ? 'TUNAI' : 'BELUM_BAYAR');
        const nextPaid = hasPaidInput ? Number(payload.paid_amount) : existingPaid;
        const rawNextMethod = hasMethodInput ? String(payload.payment_method).toUpperCase().trim() : existingMethod;
        const nextMethod = nextPaid === 0 ? 'BELUM_BAYAR' : rawNextMethod;
      
        const paymentChanged =
          (hasPaidInput && nextPaid !== existingPaid) ||
          (hasMethodInput && nextMethod !== existingMethod);
      
        const stmts = [
          env.DB.prepare(
            'UPDATE orders SET laundry_status = ?, rack_number = ?, notes = ? WHERE tenant_id = ? AND order_id = ?'
          ).bind(laundryStatus, rackNumber, notes, tenantId, orderId)
        ];
      
        if (paymentChanged) {
          if (user.role !== 'OWNER') {
            return jsonRes({ ok: false, error: 'Koreksi nominal hanya dapat dilakukan oleh Owner.' }, 403, env);
          }
          if (!Number.isFinite(nextPaid) || !Number.isInteger(nextPaid) || nextPaid < 0 || nextPaid > grandTotal) {
            return jsonRes({ ok: false, error: `Nominal koreksi harus 0 hingga Rp ${grandTotal}.` }, 400, env);
          }
          if (nextPaid > 0 && !VALID_PAYMENT_METHODS.includes(nextMethod)) {
            return jsonRes({ ok: false, error: 'Pilih metode bayar TUNAI, QRIS, atau TRANSFER.' }, 400, env);
          }
      
          const reason = String(payload.correction_reason || '').trim();
          if (!reason) {
            return jsonRes({ ok: false, error: 'Alasan koreksi pembayaran wajib diisi.' }, 400, env);
          }
      
          const nowIso = new Date().toISOString();
          stmts.push(
            env.DB.prepare(
              `UPDATE order_payments
               SET status = 'VOID', void_reason = ?, voided_at = ?, voided_by = ?
               WHERE tenant_id = ? AND order_id = ? AND status = 'VALID'`
            ).bind(`Koreksi total: ${reason}`, nowIso, user.username, tenantId, orderId)
          );
      
          if (nextPaid > 0) {
            stmts.push(
              env.DB.prepare(
                `INSERT INTO order_payments (
                  payment_id, tenant_id, order_id, amount, payment_method,
                  payment_type, status, paid_at, created_by, notes
                ) VALUES (?, ?, ?, ?, ?, 'CORRECTION', 'VALID', ?, ?, ?)`
              ).bind(
                `CORR-${crypto.randomUUID()}`,
                tenantId,
                orderId,
                nextPaid,
                nextMethod,
                existing.created_at,
                user.username,
                `Koreksi total: ${reason}`
              )
            );
          }
      
          stmts.push(syncOrderSummaryStmt(env, tenantId, orderId));
        }
      
        await env.DB.batch(stmts);
        const updatedData = await getOrderWithPayments(env, tenantId, orderId);
        return jsonRes({ ok: true, code: 200, data: updatedData }, 200, env);
      }
      
      // --- TAMBAH PENGELUARAN ---
      if (method === 'POST' && path === '/api/expenses') {
        const amount = Number(payload.amount) || 0;
        const description = String(payload.description || '').trim();
        if (amount <= 0 || !description) return jsonRes({ ok: false, error: 'Keterangan dan nominal wajib diisi.' }, 400, env);

        const expId = 'EXP-' + Date.now();
        await env.DB.prepare(
          'INSERT INTO expenses (expense_id, tenant_id, category, description, amount, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)'
        ).bind(expId, tenantId, String(payload.category || 'Lain-lain'), description, amount, new Date().toISOString(), user.username).run();

        return jsonRes({ ok: true, code: 201, data: { expense_id: expId } }, 201, env);
      }

      // --- SIMPAN LAYANAN ---
      if (method === 'POST' && path === '/api/services') {
        const denied = requireOwner();
        if (denied) return denied;

        const name = String(payload.name || '').trim();
        const price = Number(payload.price) || 0;
        if (!name || price <= 0) return jsonRes({ ok: false, error: 'Nama layanan dan harga wajib diisi.' }, 400, env);

        const serviceId = payload.service_id || ('SRV-' + Date.now());
        const isActive = payload.is_active === false || String(payload.is_active).toUpperCase() === 'FALSE' ? 0 : 1;

        await env.DB.prepare(
          `INSERT INTO services (service_id, tenant_id, name, category, unit, price, duration_hours, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(service_id) DO UPDATE SET
             name = excluded.name, category = excluded.category, unit = excluded.unit,
             price = excluded.price, duration_hours = excluded.duration_hours, is_active = excluded.is_active`
        ).bind(
          serviceId, tenantId, name, String(payload.category || 'Kiloan'),
          String(payload.unit || 'kg'), price, Number(payload.duration_hours) || 48, isActive
        ).run();

        return jsonRes({ ok: true, code: 200, data: { service_id: serviceId } }, 200, env);
      }

      // --- SIMPAN PROMO DISKON (OWNER) ---
      if (method === 'POST' && path === '/api/promos') {
        const denied = requireOwner();
        if (denied) return denied;

        const code = String(payload.code || '').trim().toUpperCase().replace(/\s+/g, '');
        const name = String(payload.name || '').trim();
        const discountType = String(payload.discount_type || 'PERCENT').toUpperCase() === 'FIXED' ? 'FIXED' : 'PERCENT';
        const discountValue = Number(payload.discount_value) || 0;
        const minSubtotal = Math.max(0, Number(payload.min_subtotal) || 0);
        const maxDiscount = discountType === 'PERCENT' ? Math.max(0, Number(payload.max_discount) || 0) : 0;
        const isActive = payload.is_active === false || String(payload.is_active).toUpperCase() === 'FALSE' ? 0 : 1;

        if (!code || !name || discountValue <= 0) {
          return jsonRes({ ok: false, error: 'Kode promo, nama promo, dan nilai diskon wajib diisi.' }, 400, env);
        }
        if (discountType === 'PERCENT' && discountValue > 100) {
          return jsonRes({ ok: false, error: 'Diskon persentase tidak boleh melebihi 100%.' }, 400, env);
        }

        const promoId = payload.promo_id || ('PRM-' + Date.now());

        try {
          await env.DB.prepare(
            `INSERT INTO promos (promo_id, tenant_id, code, name, discount_type, discount_value, min_subtotal, max_discount, is_active)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(promo_id) DO UPDATE SET
               code = excluded.code,
               name = excluded.name,
               discount_type = excluded.discount_type,
               discount_value = excluded.discount_value,
               min_subtotal = excluded.min_subtotal,
               max_discount = excluded.max_discount,
               is_active = excluded.is_active`
          ).bind(promoId, tenantId, code, name, discountType, discountValue, minSubtotal, maxDiscount, isActive).run();
        } catch {
          return jsonRes({ ok: false, error: `Kode promo "${code}" sudah digunakan di outlet ini.` }, 409, env);
        }

        return jsonRes({ ok: true, code: 200, data: { promo_id: promoId } }, 200, env);
      }

      // --- HAPUS PROMO DISKON (OWNER) ---
      if (method === 'POST' && path === '/api/promos/delete') {
        const denied = requireOwner();
        if (denied) return denied;

        const promoId = String(payload.promo_id || '').trim();
        if (!promoId) return jsonRes({ ok: false, error: 'ID promo wajib diisi.' }, 400, env);

        await env.DB.prepare('DELETE FROM promos WHERE tenant_id = ? AND promo_id = ?')
          .bind(tenantId, promoId)
          .run();

        return jsonRes({ ok: true, code: 200, data: { deleted: true } }, 200, env);
      }

      // --- ATUR TAMPILAN FITUR PROMO DI HALAMAN KASIR (OWNER) ---
      if (method === 'PATCH' && path === '/api/settings/promo-visibility') {
        const denied = requireOwner();
        if (denied) return denied;

        const showFlag = (
          payload.show_promo_on_pos === false ||
          payload.show_promo_on_pos === 0 ||
          String(payload.show_promo_on_pos).toLowerCase() === 'false' ||
          String(payload.show_promo_on_pos) === '0'
        ) ? 0 : 1;

        await env.DB.prepare(
          `INSERT INTO settings (tenant_id, shop_name, shop_address, shop_wa, receipt_footer, show_promo_on_pos)
           VALUES (?, ?, '', '', '', ?)
           ON CONFLICT(tenant_id) DO UPDATE SET show_promo_on_pos = excluded.show_promo_on_pos`
        ).bind(tenantId, tenantId, showFlag).run();

        return jsonRes({ ok: true, code: 200, data: { show_promo_on_pos: Boolean(showFlag) } }, 200, env);
      }

      // --- ATUR NOMOR REKENING & GAMBAR QRIS PER CABANG (OWNER) ---
      if (method === 'PATCH' && path === '/api/settings/payment-info') {
        const denied = requireOwner();
        if (denied) return denied;

        const bankName = String(payload.bank_name || '').trim().slice(0, 60);
        const bankAccountNumber = String(payload.bank_account_number || '').trim().slice(0, 60);
        const bankAccountHolder = String(payload.bank_account_holder || '').trim().slice(0, 100);
        const qrisImage = String(payload.qris_image || '').trim();

        if (qrisImage) {
          const isValidDataImg = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(qrisImage);
          const isValidHttps = /^https:\/\/[^\s]+$/i.test(qrisImage);
          if (!isValidDataImg && !isValidHttps) {
            return jsonRes({ ok: false, error: 'Format gambar QRIS tidak valid. Unggah file PNG, JPG, atau WebP.' }, 400, env);
          }
          if (qrisImage.length > 350000) {
            return jsonRes({ ok: false, error: 'Ukuran gambar QRIS terlalu besar. Gunakan gambar beresolusi lebih kecil.' }, 400, env);
          }
        }

        await env.DB.prepare(
          `INSERT INTO settings (tenant_id, shop_name, shop_address, shop_wa, receipt_footer, show_promo_on_pos, bank_name, bank_account_number, bank_account_holder, qris_image)
           VALUES (?, ?, '', '', '', 1, ?, ?, ?, ?)
           ON CONFLICT(tenant_id) DO UPDATE SET
             bank_name = excluded.bank_name,
             bank_account_number = excluded.bank_account_number,
             bank_account_holder = excluded.bank_account_holder,
             qris_image = excluded.qris_image`
        ).bind(tenantId, tenantId, bankName, bankAccountNumber, bankAccountHolder, qrisImage).run();

        return jsonRes({
          ok: true,
          code: 200,
          data: {
            bank_name: bankName,
            bank_account_number: bankAccountNumber,
            bank_account_holder: bankAccountHolder,
            qris_image: qrisImage
          }
        }, 200, env);
      }

      // --- SALIN LAYANAN & PROMO KE CABANG LAIN (OWNER) ---
      if (method === 'POST' && path === '/api/owner/clone-master') {
        const denied = requireOwner();
        if (denied) return denied;

        const targetRaw = String(payload.target_tenant_id || '').trim().toLowerCase();
        const copyServices = Boolean(payload.copy_services);
        const copyPromos = Boolean(payload.copy_promos);

        if (!copyServices && !copyPromos) {
          return jsonRes({ ok: false, error: 'Pilih minimal layanan atau promo yang akan disalin.' }, 400, env);
        }

        const allowed = await getAccessibleTenants(env, user.user_id, user.tenant_id || tenantId, user.role);
        const otherBranches = allowed.filter((t) => t.tenant_id !== tenantId);
        const targets = targetRaw === 'all'
          ? otherBranches.map((t) => t.tenant_id)
          : otherBranches.filter((t) => t.tenant_id === targetRaw).map((t) => t.tenant_id);

        if (targets.length === 0) {
          return jsonRes({ ok: false, error: 'Cabang tujuan tidak ditemukan dalam grup usaha Anda.' }, 400, env);
        }

        const stmts = [];
        const baseTs = Date.now();
        let servicesCopied = 0;
        let promosCopied = 0;

        if (copyServices) {
          const srcSrv = (await env.DB.prepare('SELECT * FROM services WHERE tenant_id = ?').bind(tenantId).all()).results || [];
          for (const tgt of targets) {
            const existing = (await env.DB.prepare('SELECT name FROM services WHERE tenant_id = ?').bind(tgt).all()).results || [];
            const nameSet = new Set(existing.map((r) => String(r.name || '').trim().toLowerCase()));

            srcSrv.forEach((s, idx) => {
              const key = String(s.name || '').trim().toLowerCase();
              if (!key || nameSet.has(key)) return;
              nameSet.add(key);
              const newId = `SRV-${baseTs}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
              stmts.push(
                env.DB.prepare(
                  'INSERT INTO services (service_id, tenant_id, name, category, unit, price, duration_hours, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
                ).bind(newId, tgt, s.name, s.category, s.unit, s.price, s.duration_hours, s.is_active)
              );
              servicesCopied++;
            });
          }
        }

        if (copyPromos) {
          const srcPrm = (await env.DB.prepare('SELECT * FROM promos WHERE tenant_id = ?').bind(tenantId).all()).results || [];
          for (const tgt of targets) {
            const existing = (await env.DB.prepare('SELECT code FROM promos WHERE tenant_id = ?').bind(tgt).all()).results || [];
            const codeSet = new Set(existing.map((r) => String(r.code || '').trim().toUpperCase()));

            srcPrm.forEach((p, idx) => {
              const key = String(p.code || '').trim().toUpperCase();
              if (!key || codeSet.has(key)) return;
              codeSet.add(key);
              const newId = `PRM-${baseTs}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
              stmts.push(
                env.DB.prepare(
                  'INSERT INTO promos (promo_id, tenant_id, code, name, discount_type, discount_value, min_subtotal, max_discount, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
                ).bind(newId, tgt, key, p.name, p.discount_type, p.discount_value, p.min_subtotal, p.max_discount, p.is_active)
              );
              promosCopied++;
            });
          }
        }

        for (let i = 0; i < stmts.length; i += 80) {
          await env.DB.batch(stmts.slice(i, i + 80));
        }

        return jsonRes({
          ok: true,
          code: 200,
          data: {
            target_count: targets.length,
            services_copied: servicesCopied,
            promos_copied: promosCopied
          }
        }, 200, env);
      }

      // --- SIMPAN PENGATURAN TOKO ---
      if (method === 'POST' && path === '/api/settings') {
        const denied = requireOwner();
        if (denied) return denied;

        const data = {
          shop_name: String(payload.shop_name || 'LaundryPOS'),
          shop_address: String(payload.shop_address || ''),
          shop_wa: normalizePhoneWA(payload.shop_wa),
          receipt_footer: String(payload.receipt_footer || '')
        };

        await env.DB.prepare(
          `INSERT INTO settings (tenant_id, shop_name, shop_address, shop_wa, receipt_footer)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(tenant_id) DO UPDATE SET
             shop_name = excluded.shop_name, shop_address = excluded.shop_address,
             shop_wa = excluded.shop_wa, receipt_footer = excluded.receipt_footer`
        ).bind(tenantId, data.shop_name, data.shop_address, data.shop_wa, data.receipt_footer).run();

        return jsonRes({ ok: true, code: 200, data }, 200, env);
      }

      // --- BUAT AKUN STAF BARU ---
      if (method === 'POST' && path === '/api/users') {
        const denied = requireOwner();
        if (denied) return denied;

        const username = String(payload.username || '').trim();
        const password = String(payload.password || '');
        const fullName = String(payload.full_name || '').trim();
        const role = String(payload.role || 'KASIR').toUpperCase() === 'OWNER' ? 'OWNER' : 'KASIR';

        if (!username || !fullName || password.length < 6) {
          return jsonRes({ ok: false, error: 'Nama, username, dan password minimal 6 karakter wajib diisi.' }, 400, env);
        }

        const hash = await hashSHA256(password);
        const userId = 'USR-' + Date.now();

        try {
          await env.DB.prepare(
            'INSERT INTO users (user_id, tenant_id, username, password_hash, full_name, role, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)'
          ).bind(userId, tenantId, username, hash, fullName, role).run();
        } catch {
          return jsonRes({ ok: false, error: 'Username sudah terdaftar di outlet ini.' }, 409, env);
        }

        return jsonRes({ ok: true, code: 201, data: { user_id: userId, username } }, 201, env);
      }

      // --- GANTI SANDI AKUN STAF ---
      if (method === 'POST' && path === '/api/users/reset-password') {
        const denied = requireOwner();
        if (denied) return denied;

        const username = String(payload.username || '').trim();
        const newPassword = String(payload.new_password || '');
        if (!username || newPassword.length < 6) {
          return jsonRes({ ok: false, error: 'Password baru minimal 6 karakter.' }, 400, env);
        }

        const hash = await hashSHA256(newPassword);
        const res = await env.DB.prepare('UPDATE users SET password_hash = ? WHERE tenant_id = ? AND lower(username) = lower(?)')
          .bind(hash, tenantId, username)
          .run();

        if (!res.meta || res.meta.changes === 0) return jsonRes({ ok: false, error: 'Akun tidak ditemukan.' }, 404, env);
        return jsonRes({ ok: true, code: 200, data: { updated: true } }, 200, env);
      }

      // --- HAPUS AKUN STAF ---
      if (method === 'POST' && path === '/api/users/delete') {
        const denied = requireOwner();
        if (denied) return denied;

        const username = String(payload.username || '').trim();
        if (!username) return jsonRes({ ok: false, error: 'Username wajib diisi.' }, 400, env);
        if (username.toLowerCase() === String(user.username).toLowerCase()) {
          return jsonRes({ ok: false, error: 'Akun yang sedang dipakai login tidak dapat dihapus.' }, 400, env);
        }

        const target = await env.DB.prepare('SELECT role FROM users WHERE tenant_id = ? AND lower(username) = lower(?)')
          .bind(tenantId, username)
          .first();
        if (!target) return jsonRes({ ok: false, error: 'Akun staf tidak ditemukan.' }, 404, env);

        if (target.role === 'OWNER') {
          const owners = await env.DB.prepare("SELECT COUNT(*) as cnt FROM users WHERE tenant_id = ? AND role = 'OWNER'")
            .bind(tenantId)
            .first();
          if ((Number(owners?.cnt) || 0) <= 1) {
            return jsonRes({ ok: false, error: 'Minimal harus tersisa 1 akun Owner.' }, 400, env);
          }
        }

        await env.DB.prepare('DELETE FROM users WHERE tenant_id = ? AND lower(username) = lower(?)')
          .bind(tenantId, username)
          .run();

        return jsonRes({ ok: true, code: 200, data: { deleted: true } }, 200, env);
      }
    }

    return jsonRes({ ok: false, error: 'Route tidak didukung.' }, 404, env);
  } catch (err) {
    return jsonRes({ ok: false, error: 'Database Error: ' + err.message }, 500, env);
  }
}
