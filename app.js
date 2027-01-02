let _reportTrendChart = null;
let _reportExpensePieChart = null;
const DEFAULT_API_URL = window.location.origin;

function laundryApp() {
  return {
    // Konfigurasi & Sesi
    apiUrl: localStorage.getItem('lndry_api_url') || DEFAULT_API_URL,
    tenantId: localStorage.getItem('lndry_tenant') || 'toko_berkah',
    token: localStorage.getItem('lndry_token') || '',
    user: JSON.parse(localStorage.getItem('lndry_user') || 'null'),
    showServerConfig: false,

    // Status Offline-First & Sinkronisasi
    isOnline: navigator.onLine,
    isSyncing: false,
    outboxQueue: [],
    lastSyncedAt: '',

    swVersion: 'unknown',
    lastSyncAt: '',
    _heartbeatTimer: null,

    // Navigasi & UI State
    view: 'login', // login | pos | orders | expenses | report | admin | track
    loading: false,
    toast: { show: false, msg: '', type: 'success' },

    // Form Login
    loginForm: { username: '', password: '' },

    // Master Data
    services: [],
    promos: [],
    settings: {},
    orders: [],
    customers: [],
    staffUsers: [],

    // State POS Kasir
    pos: {
      customer_name: '',
      customer_wa: '',
      customer_address: '',
      cart: [],
      discount_type: 'FIXED', // FIXED | PERCENT
      discount_input: 0,
      promo_code_input: '',
      applied_promo: null,
      paid_amount: 0,
      payment_method: 'TUNAI',
      rack_number: '',
      notes: '',
      photo_data: '',
      selectedServiceId: '',
      qty: 1
    },

    // State Antrean & Modal Update
    payModal: {
    open: false,
    order: null,
    amount: '',
    payment_method: 'TUNAI'
    },
    orderFilter: 'ALL',
    orderSearch: '',
    editModal: {
      open: false,
      order: null,
      laundry_status: 'ANTRI',
      rack_number: '',
      paid_amount: 0,
      payment_method: 'BELUM_BAYAR',
      original_paid: 0,
      original_method: 'BELUM_BAYAR',
      correction_reason: '',
      notes: ''
    },
    
    // Modal Struk (Preview + RawBT + WA)
    receiptModal: {
      open: false,
      order: null,
      text58mm: ''
    },

    // Modal Preview Foto Cucian
    photoModal: {
      open: false,
      order_id: '',
      customer_name: '',
      photo_data: ''
    },

    // Modal Ganti Sandi Staf
    passwordModal: {
      open: false,
      username: '',
      full_name: '',
      new_password: '',
      showPass: false
    },

    // Modal Konfirmasi Hapus Akun Staf
    deleteUserModal: {
      open: false,
      username: '',
      full_name: '',
      role: ''
    },

    // State Pengeluaran
    expenseForm: {
      category: 'Bahan Baku (Detergen/Parfum)',
      description: '',
      amount: ''
    },

    // State Laporan Owner
    reportFilter: {
      start_date: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10),
      end_date: new Date().toISOString().slice(0, 10)
    },
    reportData: null,
    // State Multi-Outlet
    accessibleTenants: (() => {
      try { return JSON.parse(localStorage.getItem('lndry_accessible_tenants') || '[]'); } catch { return []; }
    })(),
    reportScope: 'current', // current | all
    reportBranchFilter: 'current', // 'current' | 'all' | tenant_id spesifik
    paymentInfoForm: {
      bank_name: '',
      bank_account_number: '',
      bank_account_holder: '',
      qris_image: ''
    },
    showPosPromo: localStorage.getItem('lndry_show_pos_promo') === '1',
    cloneForm: { target_tenant_id: 'all', copy_services: true, copy_promos: true },
    superGroups: [],
    reportTrendMode: 'daily',
    reportSubTab: 'summary',
    showBranchCompare: false,
    showReceivablesModal: false,
    reportActivePreset: 'this_month',
    trendChartInstance: null,
    expenseChartInstance: null,
    deferredInstallPrompt: null,
    showInstallBanner: false,
    showInstallGuide: false,
    isStandaloneApp: false,
    isInAppBrowser: false,

    // State Kelola (Owner)
    adminTab: 'services',
    serviceForm: { service_id: '', name: '', category: 'Kiloan', unit: 'kg', price: '', duration_hours: 48, is_active: true },
    promoForm: { promo_id: '', code: '', name: '', discount_type: 'PERCENT', discount_value: '', min_subtotal: 0, max_discount: 0, is_active: true },
    userForm: { username: '', password: '', role: 'KASIR', full_name: '' },
    settingsForm: { shop_name: '', shop_address: '', shop_wa: '', receipt_footer: '' },

    // State Tracking Publik
    trackForm: { tenant: 'toko_berkah', orderId: '' },
    trackResult: null,
    trackError: '',

    // State Portal Rahasia Super Admin
    superToken: localStorage.getItem('lndry_super_token') || '',
    superSecretInput: '',
    showSuperKey: false,
    superTab: 'tenants', // tenants | users
    expectedSwVersion: 'laundrypos-offline-v9',
    monitorFilterTenant: '',
    monitorData: {
      heartbeats: [],
      errors: [],
      error_counts_24h: [],
      server_time: ''
    },
    monitorLoading: false,
    superSearch: '',
    superTenantFilter: 'ALL',
    superTenants: [],
    superUsers: [],
    newTenantForm: {
      tenant_id: '',
      shop_name: '',
      shop_wa: '',
      shop_address: '',
      owner_name: '',
      owner_username: '',
      owner_password: '',
      valid_days: 30,
      group_id: '',
      group_name: ''
    },
    editTenantModal: {
      open: false,
      tenant_id: '',
      shop_name: '',
      status: 'active',
      expired_at: '',
      group_id: '',
      group_name: ''
    },
    superUserModal: {
      open: false,
      mode: 'create', // create | reset
      user_id: '',
      tenant_id: '',
      full_name: '',
      username: '',
      role: 'OWNER',
      new_password: ''
    },

    qrScannerOpen: false,
    qrScannerStatus: '',
    qrScannerError: '',
    _qrUsingFallback: false,
    _qrStream: null,
    _qrRafId: null,
    _qrInstance: null,

    saveTenantIdAuto() {
      const cleanTenant = (this.tenantId || '').trim();
      if (!cleanTenant) return;
      localStorage.setItem('lndry_tenant', cleanTenant);
    },

    async init() {
      const params = new URLSearchParams(window.location.search);
      // Pintasan keyboard rahasia (Ctrl + Shift + L) di halaman login
      window.addEventListener('keydown', (e) => {
        if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'l') {
          e.preventDefault();
          this.view = 'superadmin';
          if (this.superToken) this.loadSuperOverview();
        }
      });

      if (params.get('portal') === 'superadmin' || window.location.hash === '#superadmin') {
        this.view = 'superadmin';
        if (this.superToken) {
          await this.loadSuperOverview();
        }
        return;
      }
      const trackParam = params.get('track');
      const tenantParam = params.get('tenant');

      if (tenantParam) {
        this.tenantId = tenantParam.toLowerCase();
        this.trackForm.tenant = this.tenantId;
      }

      if (trackParam && trackParam.includes('/')) {
        const slashIdx = trackParam.indexOf('/');
        const tId = trackParam.slice(0, slashIdx).trim().toLowerCase();
        const oId = trackParam.slice(slashIdx + 1).trim();
        if (tId && oId) {
          this.trackForm.tenant = tId;
          this.trackForm.orderId = oId;
          this.view = 'track';
          await this.fetchPublicTracking();
          return;
        }
      }
      
      window.addEventListener('online', () => {
        this.isOnline = true;
        this.notify('Koneksi internet kembali terhubung');
        if (this.token && this.user) {
          this.syncOutbox();
        }
      });

      window.addEventListener('offline', () => {
        this.isOnline = false;
        this.notify('Mode Offline aktif — transaksi tetap tersimpan di perangkat', 'error');
      });

      if (this.token && this.user) {
        this.loadOutboxFromStorage();
        this.view = 'pos';
        await this.bootstrapData();
        if (this.isOnline && this.outboxQueue.length > 0) {
          this.syncOutbox();
        }
        if (this.isOnline && this.user?.role === 'OWNER') {
          this.refreshAccessibleTenants();
        }
      }
      this.initInstallPrompt();
    },

    notify(msg, type = 'success') {
      this.toast = { show: true, msg, type };
      setTimeout(() => { this.toast.show = false; }, 3500);
    },

    saveServerUrl() {
      this.apiUrl = this.apiUrl.replace(/\/+$/, '');
      localStorage.setItem('lndry_api_url', this.apiUrl);
      this.showServerConfig = false;
      this.notify('URL Server API disimpan');
    },

    async apiFetch(path, options = {}) {
      const headers = {
        'Content-Type': 'application/json',
        'X-Tenant-ID': this.tenantId.trim().toLowerCase(),
        ...(options.headers || {})
      };
      if (this.token) {
        headers['Authorization'] = `Bearer ${this.token}`;
      }

      const res = await fetch(`${this.apiUrl}${path}`, { ...options, headers });
      const data = await res.json();

      if (res.status === 401 && path !== '/api/login') {
        this.logout();
        throw new Error('Sesi berakhir, silakan login kembali.');
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `Terjadi kesalahan (${res.status})`);
      }
      return data.data;
    },

    // --- AUTENTIKASI ---
    async handleLogin() {
      if (!this.tenantId || !this.loginForm.username || !this.loginForm.password) {
        return this.notify('Lengkapi kode outlet, username, dan password', 'error');
      }
      this.loading = true;
      try {
        const cleanTenant = this.tenantId.trim().toLowerCase();
        this.tenantId = cleanTenant;
        const result = await this.apiFetch('/api/login', {
          method: 'POST',
          body: JSON.stringify(this.loginForm)
        });

        this.token = result.token;
        this.user = result.user;
        localStorage.setItem('lndry_tenant', cleanTenant);
        localStorage.setItem('lndry_token', result.token);
        localStorage.setItem('lndry_user', JSON.stringify(result.user));
        this.accessibleTenants = result.accessible_tenants || [{ tenant_id: cleanTenant, shop_name: cleanTenant }];
        localStorage.setItem('lndry_accessible_tenants', JSON.stringify(this.accessibleTenants));

        this.loginForm.password = '';
        this.view = 'pos';
        await this.bootstrapData();
        this.notify(`Selamat datang, ${this.user.full_name}`);
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    logout() {
      this.token = '';
      this.user = null;
      localStorage.removeItem('lndry_token');
      localStorage.removeItem('lndry_user');
      this.accessibleTenants = [];
      this.reportScope = 'current';
      localStorage.removeItem('lndry_accessible_tenants');
      this.view = 'login';
    },

    // --- PENYIMPANAN CACHE LOKAL & ANTREAN OFFLINE (OUTBOX) ---
    get cacheStorageKey() {
      return `lndry_cache_${this.tenantId.trim().toLowerCase()}`;
    },

    get outboxStorageKey() {
      return `lndry_outbox_${this.tenantId.trim().toLowerCase()}`;
    },

    isNetworkFailure(err) {
      if (!navigator.onLine) return true;
      const msg = String(err?.message || '').toLowerCase();
      return (
        err instanceof TypeError ||
        msg.includes('failed to fetch') ||
        msg.includes('networkerror') ||
        msg.includes('network request failed') ||
        msg.includes('load failed')
      );
    },

    saveLocalCache() {
      const payload = {
        services: this.services,
        settings: this.settings,
        orders: this.orders.slice(0, 150),
        promos: this.promos,
        customers: this.customers,
        synced_at: this.lastSyncedAt || new Date().toISOString()
      };
      try {
        localStorage.setItem(this.cacheStorageKey, JSON.stringify(payload));
      } catch {
        // Jika memori browser penuh karena foto base64, simpan cache baca tanpa foto
        try {
          const liteOrders = payload.orders.map((o) => ({ ...o, photo_data: o._offline ? o.photo_data : '' }));
          localStorage.setItem(this.cacheStorageKey, JSON.stringify({ ...payload, orders: liteOrders }));
        } catch {}
      }
    },

    loadLocalCache() {
      try {
        const raw = localStorage.getItem(this.cacheStorageKey);
        if (!raw) return false;
        const cached = JSON.parse(raw);
        this.services = cached.services || [];
        this.settings = cached.settings || {};
        this.settingsForm = { ...this.settings };
        if (!this.isPromoFeatureEnabled && this.pos.applied_promo) {
          this.removeAppliedPromo();
        }
        this.orders = cached.orders || [];
        this.promos = cached.promos || [];
        this.lastSyncedAt = cached.synced_at || '';

        const firstActive = this.services.find((s) => s.is_active === true || String(s.is_active).toUpperCase() === 'TRUE');
        if (firstActive && !this.pos.selectedServiceId) {
          this.pos.selectedServiceId = firstActive.service_id;
        }
        return true;
      } catch {
        return false;
      }
    },

    loadOutboxFromStorage() {
      try {
        const raw = localStorage.getItem(this.outboxStorageKey);
        this.outboxQueue = raw ? JSON.parse(raw) : [];
      } catch {
        this.outboxQueue = [];
      }
    },

    saveOutboxToStorage() {
      try {
        localStorage.setItem(this.outboxStorageKey, JSON.stringify(this.outboxQueue));
      } catch {
        this.notify('Penyimpanan lokal hampir penuh, segera sinkronkan data saat online', 'error');
      }
    },

    enqueueOutboxAction(action) {
      this.outboxQueue.push({
        queue_id: 'Q-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
        queued_at: new Date().toISOString(),
        ...action
      });
      this.saveOutboxToStorage();
      if (navigator.onLine) this.sendHeartbeat();
    },

    async syncOutbox() {
      if (this.isSyncing || !navigator.onLine) return;
      this.loadOutboxFromStorage();
      if (this.outboxQueue.length === 0) return;

      this.isSyncing = true;
      let syncedCount = 0;

      try {
        while (this.outboxQueue.length > 0) {
          if (!navigator.onLine) break;
          const item = this.outboxQueue[0];

          if (item.type === 'CREATE_ORDER') {
            const serverOrder = await this.apiFetch('/api/orders', {
              method: 'POST',
              body: JSON.stringify(item.payload)
            });

            // Ganti nota lokal sementara dengan nota resmi dari server
            const localIdx = this.orders.findIndex((o) => o.order_id === item.local_order_id);
            if (localIdx !== -1) {
              this.orders.splice(localIdx, 1, serverOrder);
            } else {
              this.orders.unshift(serverOrder);
            }

            // Jika ada UPDATE_ORDER yang mengantre untuk nota lokal ini, perbarui ke order_id resmi
            for (const qItem of this.outboxQueue) {
              if (qItem.type === 'UPDATE_ORDER' && qItem.payload.order_id === item.local_order_id) {
                qItem.payload.order_id = serverOrder.order_id;
              }
            }
          } else if (item.type === 'UPDATE_ORDER') {
            const updatedOrder = await this.apiFetch('/api/orders', {
              method: 'PATCH',
              body: JSON.stringify(item.payload)
            });
            const idx = this.orders.findIndex((o) => o.order_id === updatedOrder.order_id);
            if (idx !== -1) {
              Object.assign(this.orders[idx], updatedOrder, { _offline: false });
            }
          } else if (item.type === 'CREATE_EXPENSE') {
            await this.apiFetch('/api/expenses', {
              method: 'POST',
              body: JSON.stringify(item.payload)
            });
          }

          this.outboxQueue.shift();
          this.saveOutboxToStorage();
          syncedCount++;
        }

        if (syncedCount > 0) {
          this.saveLocalCache();
          this.notify(`${syncedCount} data offline berhasil disinkronkan ke server!`);
          await this.bootstrapData(true);
          this.lastSyncAt = new Date().toISOString();
          this.sendHeartbeat();
        }
          
      } catch (err) {
        if (!this.isNetworkFailure(err)) {
          this.notify(`Sinkronisasi tertunda: ${err.message}`, 'error');
        }
        // Di dalam catch (err) milik syncOutbox(), saat koneksi online tetapi sinkronisasi gagal:
        if (navigator.onLine) {
          window.__laundryMonitor?.report('api_sync', err?.message || 'Gagal sinkronisasi outbox', err?.stack || '');
          this.sendHeartbeat();
        }
      } finally {
        this.isSyncing = false;
      }
    },

    async detectSwVersion() {
      try {
        const controller = navigator.serviceWorker && navigator.serviceWorker.controller;
        if (controller) {
          const reply = await new Promise((resolve) => {
            const channel = new MessageChannel();
            const timer = setTimeout(() => resolve(''), 1000);
            channel.port1.onmessage = (event) => {
              clearTimeout(timer);
              resolve(event.data?.version || '');
            };
            controller.postMessage({ type: 'GET_SW_VERSION' }, [channel.port2]);
          });
          if (reply) {
            this.swVersion = reply;
            return reply;
          }
        }
        if (window.caches) {
          const keys = await caches.keys();
          const swKeys = keys.filter((k) => k.startsWith('laundrypos-offline-')).sort();
          if (swKeys.length) {
            this.swVersion = swKeys[swKeys.length - 1];
            return this.swVersion;
          }
        }
      } catch {}
      this.swVersion = 'unregistered';
      return this.swVersion;
    },

    async sendHeartbeat() {
      if (!navigator.onLine || !this.tenantId) return;
      try {
        await this.detectSwVersion();
        const deviceId = window.__laundryMonitor?.getDeviceId?.() || 'dev-unknown';
        window.__laundryMonitor?.setContext({
          tenantId: String(this.tenantId).toLowerCase(),
          swVersion: this.swVersion
        });
        window.__laundryMonitor?.flush?.();

        const isMobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
        await this.apiFetch('/api/telemetry/heartbeat', {
          method: 'POST',
          body: JSON.stringify({
            device_id: deviceId,
            device_label: isMobile ? 'Perangkat Mobile' : 'Komputer Kasir',
            user_name: this.user?.full_name || this.user?.name || this.user?.username || '',
            sw_version: this.swVersion,
            outbox_count: Array.isArray(this.outboxQueue) ? this.outboxQueue.length : 0,
            last_sync_at: this.lastSyncAt || ''
          })
        });
      } catch {
        // Sengaja diabaikan agar monitoring tidak pernah menghambat transaksi kasir
      }
    },

    startHeartbeatLoop() {
      this.sendHeartbeat();
      if (this._heartbeatTimer) clearInterval(this._heartbeatTimer);
      this._heartbeatTimer = setInterval(() => {
        if (document.visibilityState === 'visible' && navigator.onLine) {
          this.sendHeartbeat();
        }
      }, 15 * 60 * 1000);
    },

    // --- MUAT DATA AWAL (CACHE-FIRST + BACKGROUND SYNC) ---
    async bootstrapData(silent = false) {
      const hasCache = this.loadLocalCache();
      this.loadOutboxFromStorage();

      if (!navigator.onLine) {
        if (!hasCache) {
          this.notify('Perangkat sedang offline dan belum ada data lokal tersimpan', 'error');
        }
        return;
      }

      if (!hasCache && !silent) this.loading = true;
      try {
        const boot = await this.apiFetch('/api/bootstrap');
        this.services = boot.services || [];
        this.settings = boot.settings || {};
        this.settingsForm = { ...this.settings };
        this.paymentInfoForm = {
          bank_name: this.settings.bank_name || '',
          bank_account_number: this.settings.bank_account_number || '',
          bank_account_holder: this.settings.bank_account_holder || '',
          qris_image: this.settings.qris_image || ''
        };
        this.promos = boot.promos || [];

        // Pertahankan order lokal yang belum tersinkron agar tidak hilang saat refresh
        const pendingLocalOrders = this.orders.filter((o) => o._offline);
        const serverOrders = boot.orders || [];
        const serverIds = new Set(serverOrders.map((o) => o.order_id));
        const mergedPending = pendingLocalOrders.filter((o) => !serverIds.has(o.order_id));

        this.orders = [...mergedPending, ...serverOrders];
        this.lastSyncedAt = new Date().toISOString();
        this.saveLocalCache();

        const firstActive = this.services.find((s) => s.is_active === true || String(s.is_active).toUpperCase() === 'TRUE');
        if (firstActive && !this.pos.selectedServiceId) {
          this.pos.selectedServiceId = firstActive.service_id;
          this.startHeartbeatLoop();
        }
      } catch (err) {
        if (!this.isNetworkFailure(err)) {
          this.notify(err.message, 'error');
        }
      } finally {
        this.loading = false;
      }
    },

    // --- KOMPRESI & PILIH FOTO CUCIAN ---
    async handlePhotoSelect(event) {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        return this.notify('File yang dipilih harus berupa gambar', 'error');
      }

      this.loading = true;
      try {
        this.pos.photo_data = await this.compressImage(file, 720, 0.65);
        this.notify('Foto cucian berhasil dilampirkan');
      } catch {
        this.notify('Gagal memproses foto cucian', 'error');
      } finally {
        event.target.value = '';
        this.loading = false;
      }
    },

    compressImage(file, maxWidth = 720, quality = 0.65) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
          const img = new Image();
          img.onload = () => {
            let width = img.width;
            let height = img.height;
            if (width > maxWidth) {
              height = Math.round((height * maxWidth) / width);
              width = maxWidth;
            }
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, width, height);
            resolve(canvas.toDataURL('image/jpeg', quality));
          };
          img.onerror = reject;
          img.src = e.target.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
    },

    removePosPhoto() {
      this.pos.photo_data = '';
    },

    openPhotoModal(ord) {
      this.photoModal = {
        open: true,
        order_id: ord.order_id,
        customer_name: ord.customer_name,
        photo_data: ord.photo_data
      };
    },

    // --- LOGIKA POS KASIR ---
    get activeServices() {
      return this.services.filter((s) => s.is_active === true || String(s.is_active).toUpperCase() === 'TRUE');
    },

    posAutoFilledName: '',
    posAutoFilledWa: '',
    _custSearchSeq: 0,
    
    normalizeWaLocal(raw) {
      const digits = String(raw || '').replace(/\D/g, '');
      if (!digits) return '';
      if (digits.startsWith('0')) return '62' + digits.slice(1);
      if (digits.startsWith('8')) return '62' + digits;
      return digits;
    },
    
    findLocalCustomerByWa(normWa) {
      if (!normWa) return null;
      const hit = (this.orders || []).find((o) => this.normalizeWaLocal(o.customer_wa) === normWa);
      return hit
        ? { name: hit.customer_name || '', phone_wa: hit.customer_wa || '', address: hit.customer_address || '' }
        : null;
    },
    
    applyAutoCustomer(cust, normWa) {
      const curName = String(this.pos.customer_name || '').trim();
      const canOverwrite = !curName || curName === this.posAutoFilledName;
      if (!canOverwrite) return;
    
      this.pos.customer_name = cust.name || '';
      this.posAutoFilledName = cust.name || '';
      this.posAutoFilledWa = normWa;
      if (cust.address && 'customer_address' in this.pos && !this.pos.customer_address) {
        this.pos.customer_address = cust.address;
      }
    },
    
    clearAutoCustomerIfStale(normWa) {
      if (this.posAutoFilledWa && this.posAutoFilledWa !== normWa) {
        if (this.pos.customer_name === this.posAutoFilledName) {
          this.pos.customer_name = '';
        }
        this.posAutoFilledName = '';
        this.posAutoFilledWa = '';
      }
    },
    
    async searchCustomerAuto() {
      const raw = String(this.pos.customer_wa || '').trim();
      const normWa = this.normalizeWaLocal(raw);
      const digits = raw.replace(/\D/g, '');
    
      if (digits.length < 4) {
        this.clearAutoCustomerIfStale('');
        this.customers = [];
        return;
      }
    
      this.clearAutoCustomerIfStale(normWa);
    
      // Isi instan dari cache orders jika nomor sudah cocok persis
      const localMatch = this.findLocalCustomerByWa(normWa);
      if (localMatch) {
        this.applyAutoCustomer(localMatch, normWa);
      }
    
      // Tetap cek server agar pelanggan lama di luar 150 nota terakhir ikut ditemukan
      const seq = ++this._custSearchSeq;
      try {
        // Sesuaikan baris ini dengan fetch / helper API yang dipakai searchCustomerAuto sebelumnya
        const res = await this.apiRequest(`/api/customers?search=${encodeURIComponent(normWa)}`);
        if (seq !== this._custSearchSeq) return;
    
        const list = Array.isArray(res) ? res : (res?.data || []);
        const exact = list.find((c) => this.normalizeWaLocal(c.phone_wa) === normWa);
    
        if (exact) {
          this.applyAutoCustomer(exact, normWa);
          this.customers = [];
        } else if (!localMatch) {
          this.customers = list;
        }
      } catch {
        if (seq !== this._custSearchSeq) return;
        if (!localMatch) this.customers = [];
      }
    },
    
    selectCustomer(c) {
      const normWa = this.normalizeWaLocal(c.phone_wa);
      this.pos.customer_wa = c.phone_wa || '';
      this.pos.customer_name = c.name || '';
      this.posAutoFilledName = c.name || '';
      this.posAutoFilledWa = normWa;
      if (c.address && 'customer_address' in this.pos) {
        this.pos.customer_address = c.address;
      }
      this.customers = [];
    },

    onPaymentMethodChange() {
      if (this.pos.payment_method === 'BELUM_BAYAR') {
        this.pos.paid_amount = 0;
      } else if (Number(this.pos.paid_amount) === 0 && this.posGrandTotal > 0) {
        this.pos.paid_amount = this.posGrandTotal;
      }
    },

    get isPromoFeatureEnabled() {
      const val = this.settings?.show_promo_on_pos;
      if (val === undefined || val === null) return true;
      return val === true || val === 1 || String(val) === '1' || String(val).toLowerCase() === 'true';
    },

    togglePosPromoPanel() {
      this.showPosPromo = !this.showPosPromo;
      localStorage.setItem('lndry_show_pos_promo', this.showPosPromo ? '1' : '0');
    },

    async toggleShowPromoOnPos() {
      const nextVal = !this.isPromoFeatureEnabled;
      this.loading = true;
      try {
        await this.apiFetch('/api/settings/promo-visibility', {
          method: 'PATCH',
          body: JSON.stringify({ show_promo_on_pos: nextVal })
        });
        this.settings = { ...this.settings, show_promo_on_pos: nextVal };
        this.settingsForm = { ...this.settingsForm, show_promo_on_pos: nextVal };
        if (!nextVal) {
          if (this.pos.applied_promo) this.removeAppliedPromo();
          this.showPosPromo = false;
          localStorage.setItem('lndry_show_pos_promo', '0');
        }
        this.saveLocalCache();
        this.notify(
          nextVal
            ? 'Fitur kode dan pilihan promo ditampilkan di halaman kasir'
            : 'Fitur kode dan pilihan promo disembunyikan dari halaman kasir'
        );
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    async handleQrisFileChange(event) {
      const file = event?.target?.files?.[0];
      if (!file) return;

      if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type)) {
        event.target.value = '';
        return this.notify('Pilih file gambar berformat PNG, JPG, atau WebP', 'error');
      }

      try {
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
          reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error('File bukan gambar yang valid'));
            img.onload = () => {
              const maxSize = 520;
              let w = img.width;
              let h = img.height;
              if (w > maxSize || h > maxSize) {
                const ratio = Math.min(maxSize / w, maxSize / h);
                w = Math.round(w * ratio);
                h = Math.round(h * ratio);
              }
              const canvas = document.createElement('canvas');
              canvas.width = w;
              canvas.height = h;
              const ctx = canvas.getContext('2d');
              ctx.fillStyle = '#FFFFFF';
              ctx.fillRect(0, 0, w, h);
              ctx.drawImage(img, 0, 0, w, h);

              let out = canvas.toDataURL('image/webp', 0.9);
              if (out.length > 260000) {
                out = canvas.toDataURL('image/jpeg', 0.88);
              }
              if (out.length > 340000) {
                out = canvas.toDataURL('image/jpeg', 0.72);
              }
              resolve(out);
            };
            img.src = reader.result;
          };
          reader.readAsDataURL(file);
        });

        if (dataUrl.length > 350000) {
          event.target.value = '';
          return this.notify('Ukuran gambar masih terlalu besar, perkecil resolusi gambar QRIS', 'error');
        }

        this.paymentInfoForm.qris_image = dataUrl;
        event.target.value = '';
        this.notify('Gambar QRIS siap disimpan');
      } catch (err) {
        event.target.value = '';
        this.notify(err.message || 'Gagal memproses gambar QRIS', 'error');
      }
    },

    removeQrisImage() {
      this.paymentInfoForm.qris_image = '';
    },

    async savePaymentInfo() {
      this.loading = true;
      try {
        const res = await this.apiFetch('/api/settings/payment-info', {
          method: 'PATCH',
          body: JSON.stringify({
            bank_name: this.paymentInfoForm.bank_name,
            bank_account_number: this.paymentInfoForm.bank_account_number,
            bank_account_holder: this.paymentInfoForm.bank_account_holder,
            qris_image: this.paymentInfoForm.qris_image
          })
        });
        const saved = res?.bank_name !== undefined ? res : this.paymentInfoForm;
        this.settings = {
          ...this.settings,
          bank_name: saved.bank_name || '',
          bank_account_number: saved.bank_account_number || '',
          bank_account_holder: saved.bank_account_holder || '',
          qris_image: saved.qris_image || ''
        };
        this.settingsForm = { ...this.settingsForm, ...saved };
        this.paymentInfoForm = {
          bank_name: this.settings.bank_name,
          bank_account_number: this.settings.bank_account_number,
          bank_account_holder: this.settings.bank_account_holder,
          qris_image: this.settings.qris_image
        };
        this.saveLocalCache();
        this.notify('Info rekening & QRIS cabang berhasil disimpan');
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    async copyBankAccount() {
      const acc = String(this.settings?.bank_account_number || '').trim();
      if (!acc) return;
      try {
        await navigator.clipboard.writeText(acc);
        this.notify('Nomor rekening disalin');
      } catch {
        this.notify('Gagal menyalin otomatis, silakan salin manual', 'error');
      }
    },

    get activePromos() {
      return (this.promos || []).filter((p) => p.is_active === true || String(p.is_active).toUpperCase() === 'TRUE');
    },

    syncPosPaidAmount() {
      this.pos.paid_amount = this.pos.payment_method === 'BELUM_BAYAR' ? 0 : this.posGrandTotal;
    },

    setDiscountType(type) {
      this.pos.discount_type = type;
      this.pos.discount_input = 0;
      this.syncPosPaidAmount();
    },

    applyPromoCode(codeOverride = '') {
      const rawCode = String(codeOverride || this.pos.promo_code_input || '').trim().toUpperCase();
      if (!rawCode) {
        this.removeAppliedPromo();
        return;
      }

      const found = this.activePromos.find((p) => String(p.code).toUpperCase() === rawCode);
      if (!found) {
        return this.notify(`Kode promo "${rawCode}" tidak ditemukan atau tidak aktif`, 'error');
      }

      this.pos.applied_promo = { ...found };
      this.pos.promo_code_input = found.code;
      this.pos.discount_input = 0;
      this.syncPosPaidAmount();

      if (this.posSubtotal > 0 && this.posSubtotal < Number(found.min_subtotal || 0)) {
        this.notify(`Promo ${found.code} dipilih, minimal transaksi Rp ${this.formatNum(found.min_subtotal)}`, 'error');
      } else {
        this.notify(`Promo ${found.code} (${found.name}) diterapkan`);
      }
    },

    removeAppliedPromo() {
      this.pos.applied_promo = null;
      this.pos.promo_code_input = '';
      this.syncPosPaidAmount();
    },

    addToCart() {
      const srv = this.services.find((s) => s.service_id === this.pos.selectedServiceId);
      const qty = parseFloat(this.pos.qty);
      if (!srv || isNaN(qty) || qty <= 0) {
        return this.notify('Pilih layanan dan masukkan jumlah/berat yang benar', 'error');
      }

      const isKg = typeof this.isKiloanItem === 'function'
        ? this.isKiloanItem(srv)
        : /^(kg|kilo|kilogram|kgs)$/i.test(String(srv.unit || srv.unit_label || '').trim());
      const rawPcs = parseInt(String(this.pos.pcs ?? '').replace(/[^\d]/g, ''), 10);
      const pcsVal = isKg && Number.isFinite(rawPcs) && rawPcs > 0 ? rawPcs : 0;

      const existing = this.pos.cart.find((c) => c.service_id === srv.service_id);
      if (existing) {
        existing.qty = Number((existing.qty + qty).toFixed(2));
        existing.total = Math.round(existing.qty * existing.price);
        if (isKg && pcsVal > 0) {
          const prevPcs = parseInt(String(existing.pcs ?? '').replace(/[^\d]/g, ''), 10) || 0;
          existing.pcs = prevPcs + pcsVal;
        }
      } else {
        this.pos.cart.push({
          service_id: srv.service_id,
          name: srv.name,
          unit: srv.unit,
          price: Number(srv.price),
          qty: qty,
          pcs: pcsVal > 0 ? pcsVal : '',
          total: Math.round(qty * Number(srv.price))
        });
      }

      this.pos.qty = 1;
      this.pos.pcs = '';
      this.syncPosPaidAmount();
    },
    
    removeFromCart(idx) {
      this.pos.cart.splice(idx, 1);
      this.syncPosPaidAmount();
    },

    get posSubtotal() {
      return this.pos.cart.reduce((sum, item) => sum + item.total, 0);
    },

    get posDiscountAmount() {
      const sub = this.posSubtotal;
      if (sub <= 0) return 0;

      if (this.pos.applied_promo) {
        const p = this.pos.applied_promo;
        const minSub = Number(p.min_subtotal) || 0;
        if (sub < minSub) return 0;

        if (p.discount_type === 'PERCENT') {
          let calc = Math.round(sub * ((Number(p.discount_value) || 0) / 100));
          const maxDisc = Number(p.max_discount) || 0;
          if (maxDisc > 0 && calc > maxDisc) calc = maxDisc;
          return Math.min(sub, Math.max(0, calc));
        }
        return Math.min(sub, Math.max(0, Number(p.discount_value) || 0));
      }

      const rawInput = Math.max(0, Number(this.pos.discount_input) || 0);
      if (this.pos.discount_type === 'PERCENT') {
        const pct = Math.min(100, rawInput);
        return Math.min(sub, Math.round(sub * (pct / 100)));
      }
      return Math.min(sub, rawInput);
    },

    get posPromoWarning() {
      const p = this.pos.applied_promo;
      if (!p) return '';
      const minSub = Number(p.min_subtotal) || 0;
      if (this.posSubtotal < minSub) {
        return `Minimal transaksi Rp ${this.formatNum(minSub)} agar promo aktif`;
      }
      return '';
    },

    get posGrandTotal() {
      return Math.max(0, this.posSubtotal - this.posDiscountAmount);
    },

    get posChange() {
      const paid = Number(this.pos.paid_amount) || 0;
      return Math.max(0, paid - this.posGrandTotal);
    },

    buildOfflineOrderObject(orderPayload, finalItems, subtotal, maxHours) {
      const now = new Date();
      const yymmdd = now.toISOString().slice(2, 10).replace(/-/g, '');
      const randSeq = String(Math.floor(100 + Math.random() * 900));
      const localId = `OFF-${yymmdd}-${randSeq}`;
      const grandTotal = Math.max(0, subtotal - (Number(orderPayload.discount) || 0));
      const paid = Math.max(0, Number(orderPayload.paid_amount) || 0);
      const paymentStatus = paid >= grandTotal ? 'LUNAS' : (paid > 0 ? 'DP' : 'BELUM_LUNAS');

      return {
        order_id: localId,
        customer_name: orderPayload.customer_name.trim(),
        customer_wa: orderPayload.customer_wa.trim(),
        customer_address: orderPayload.customer_address || '',
        items: finalItems,
        subtotal,
        discount: Number(orderPayload.discount) || 0,
        promo_code: orderPayload.promo_code || '',
        grand_total: grandTotal,
        paid_amount: paid,
        payment_method: paid === 0 ? 'BELUM_BAYAR' : orderPayload.payment_method,
        payment_status: paymentStatus,
        laundry_status: 'ANTRI',
        rack_number: orderPayload.rack_number || '',
        notes: orderPayload.notes || '',
        photo_data: orderPayload.photo_data || '',
        created_at: now.toISOString(),
        est_done_at: new Date(now.getTime() + maxHours * 3600000).toISOString(),
        _offline: true
      };
    },

    async submitOrder() {
      if (this.pos.cart.length === 0) return this.notify('Keranjang layanan masih kosong', 'error');
      if (!this.pos.customer_name.trim() || this.pos.customer_wa.trim().length < 9) {
        return this.notify('Nama dan nomor WhatsApp pelanggan wajib diisi', 'error');
      }
      if (this.pos.applied_promo && this.posPromoWarning) {
        return this.notify(this.posPromoWarning, 'error');
      }

      const finalPaid = this.pos.payment_method === 'BELUM_BAYAR' ? 0 : (Number(this.pos.paid_amount) || 0);
      const finalMethod = finalPaid === 0 ? 'BELUM_BAYAR' : this.pos.payment_method;
      const validPromoCode = (this.pos.applied_promo && this.posDiscountAmount > 0) ? this.pos.applied_promo.code : '';

      // 1. Pastikan unit terbaca & olah jumlah pcs untuk item kiloan
      const enrichedCart = this.pos.cart.map((c) => {
        const srv = this.services.find((s) => s.service_id === c.service_id);
        return {
          ...c,
          unit: c.unit || c.unit_label || srv?.unit || srv?.unit_label || ''
        };
      });
      const itemsPayload = this._attachPcsToItems(enrichedCart);

      const orderPayload = {
        customer_name: this.pos.customer_name,
        customer_wa: this.pos.customer_wa,
        customer_address: this.pos.customer_address,
        items: itemsPayload.map((c) => ({
          service_id: c.service_id,
          qty: c.qty,
          ...(c.pcs ? { pcs: c.pcs } : {})
        })),
        discount: this.posDiscountAmount,
        promo_code: validPromoCode,
        paid_amount: finalPaid,
        payment_method: finalMethod,
        rack_number: this.pos.rack_number,
        notes: this.pos.notes,
        photo_data: this.pos.photo_data
      };

      // 2. Snapshot memakai itemsPayload agar pcs ikut terbawa
      const cartSnapshot = itemsPayload.map((c) => ({ ...c }));
      const subtotalSnapshot = this.posSubtotal;
      let maxHours = 24;
      for (const c of cartSnapshot) {
        const srv = this.services.find((s) => s.service_id === c.service_id);
        if (srv && Number(srv.duration_hours) > maxHours) maxHours = Number(srv.duration_hours);
      }

      // 3. Pasangkan kembali pcs ke objek order (berguna jika API tidak mengembalikan pcs)
      const attachPcsToOrder = (targetOrder) => {
        if (!targetOrder || typeof targetOrder !== 'object') return targetOrder;
        let list = targetOrder.items;
        const wasString = !Array.isArray(list) && typeof targetOrder.items_json === 'string';
        if (wasString) {
          try { list = JSON.parse(targetOrder.items_json); } catch (_) { list = null; }
        }
        if (!Array.isArray(list) || !list.length) return targetOrder;

        const matchedIdx = new Set();
        const updated = list.map((it, idx) => {
          if (!it || typeof it !== 'object') return it;
          let srcIdx = -1;
          if (it.service_id !== undefined && it.service_id !== null) {
            srcIdx = cartSnapshot.findIndex(
              (c, ci) => !matchedIdx.has(ci) && String(c.service_id) === String(it.service_id)
            );
          } else if (cartSnapshot[idx] && !matchedIdx.has(idx)) {
            srcIdx = idx;
          }
          const src = srcIdx >= 0 ? cartSnapshot[srcIdx] : null;
          if (srcIdx >= 0) matchedIdx.add(srcIdx);

          const existingPcs = parseInt(String(it.pcs ?? it.pieces ?? it.piece_count ?? '').replace(/[^\d]/g, ''), 10);
          const finalPcs = Number.isFinite(existingPcs) && existingPcs > 0
            ? existingPcs
            : (Number(src?.pcs) || 0);

          if (!finalPcs) return it;

          const out = { ...it, pcs: finalPcs };
          ['service_name', 'name'].forEach((key) => {
            if (typeof out[key] === 'string' && out[key].trim()) {
              const base = out[key].replace(/\s*\(\d+\s*(?:pcs|pc|potong|ptg)\)\s*$/i, '').trim();
              out[key] = `${base} (${finalPcs} pcs)`;
            }
          });
          return out;
        });

        return wasString
          ? { ...targetOrder, items_json: JSON.stringify(updated) }
          : { ...targetOrder, items: updated };
      };

      const resetPosFields = () => {
        this.pos.customer_name = '';
        this.pos.customer_wa = '';
        this.pos.customer_address = '';
        this.pos.cart = [];
        this.pos.pcs = '';
        this.pos.discount_type = 'FIXED';
        this.pos.discount_input = 0;
        this.pos.promo_code_input = '';
        this.pos.applied_promo = null;
        this.pos.paid_amount = 0;
        this.pos.payment_method = 'TUNAI';
        this.pos.rack_number = '';
        this.pos.notes = '';
        this.pos.photo_data = '';
        this.posAutoFilledName = ''; this.posAutoFilledWa = '';
      };
      
      const saveOfflineFallback = () => {
        const offlineOrder = attachPcsToOrder(
          this.buildOfflineOrderObject(orderPayload, cartSnapshot, subtotalSnapshot, maxHours)
        );
        this.orders.unshift(offlineOrder);
        this.saveLocalCache();
        this.enqueueOutboxAction({
          type: 'CREATE_ORDER',
          local_order_id: offlineOrder.order_id,
          payload: orderPayload
        });
        this.openReceiptModal(offlineOrder);
        resetPosFields();
        this.notify(`Nota ${offlineOrder.order_id} disimpan offline (akan sinkron saat online)`);
      };

      if (!navigator.onLine) {
        saveOfflineFallback();
        return;
      }

      this.loading = true;
      try {
        const createdOrderRaw = await this.apiFetch('/api/orders', {
          method: 'POST',
          body: JSON.stringify(orderPayload)
        });
        const createdOrder = attachPcsToOrder(createdOrderRaw);

        this.orders.unshift(createdOrder);
        this.saveLocalCache();
        this.openReceiptModal(createdOrder);
        resetPosFields();
        this.notify(`Nota ${createdOrder.order_id} berhasil dibuat!`);
      } catch (err) {
        if (this.isNetworkFailure(err)) {
          saveOfflineFallback();
        } else {
          this.notify(err.message, 'error');
        }
      } finally {
        this.loading = false;
      }
    },

    posServiceQuery: '',
    posPromoOpen: false,
    posExtraOpen: false,
    
    get filteredPosServices() {
      const q = String(this.posServiceQuery || '').trim().toLowerCase();
      const list = this.activeServices || [];
      return q ? list.filter((s) => String(s.name || '').toLowerCase().includes(q)) : list;
    },
    
    get selectedPosUnit() {
      const srv = (this.activeServices || []).find((s) => s.service_id === this.pos.selectedServiceId);
      return srv?.unit || 'kg';
    },
    
    get todayPosStats() {
      const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Makassar' });
      let revenue = 0;
      let count = 0;
      let ready = 0;
      for (const o of (this.orders || [])) {
        if (o.laundry_status === 'SIAP_AMBIL') ready++;
        if (o.laundry_status === 'BATAL') continue;
        const d = o.created_at
          ? new Date(o.created_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Makassar' })
          : '';
        if (d === today) {
          count++;
          revenue += Number(o.grand_total) || 0;
        }
      }
      return { revenue, count, ready };
    },
    
    get posRemainingDue() {
      if (this.pos.payment_method === 'BELUM_BAYAR') return Number(this.posGrandTotal) || 0;
      return Math.max(0, (Number(this.posGrandTotal) || 0) - (Number(this.pos.paid_amount) || 0));
    },
    
    isInCart(serviceId) {
      return (this.pos.cart || []).some((i) => i.service_id === serviceId);
    },
    
    pickPosService(srv) {
      this.pos.selectedServiceId = srv.service_id;
      const existing = (this.pos.cart || []).find((i) => i.service_id === srv.service_id);
      if (existing) {
        this.pos.qty = Number(existing.qty) || 1;
      } else {
        this.pos.qty = 1;
        this.pos.cart.push({
          service_id: srv.service_id,
          name: srv.name,
          unit: srv.unit,
          price: Number(srv.price) || 0,
          qty: 1,
          total: Number(srv.price) || 0
        });
      }
      if (typeof this.syncPosPaidAmount === 'function') this.syncPosPaidAmount();
    },
    
    applyPosQty(rawVal) {
      const srv = (this.activeServices || []).find((s) => s.service_id === this.pos.selectedServiceId);
      if (!srv) return;
      let qty = parseFloat(String(rawVal).replace(',', '.'));
      if (!Number.isFinite(qty)) return;
      qty = Math.round(qty * 10) / 10;
    
      if (qty <= 0) {
        const idx = (this.pos.cart || []).findIndex((i) => i.service_id === srv.service_id);
        if (idx >= 0) this.removeFromCart(idx);
        this.pos.qty = 0;
      } else {
        this.pos.qty = qty;
        const total = Math.round(qty * (Number(srv.price) || 0));
        const existing = (this.pos.cart || []).find((i) => i.service_id === srv.service_id);
        if (existing) {
          existing.qty = qty;
          existing.total = total;
        } else {
          this.pos.cart.push({
            service_id: srv.service_id,
            name: srv.name,
            unit: srv.unit,
            price: Number(srv.price) || 0,
            qty,
            total
          });
        }
      }
      if (typeof this.syncPosPaidAmount === 'function') this.syncPosPaidAmount();
    },
    
    stepPosQty(direction) {
      const step = String(this.selectedPosUnit).toLowerCase() === 'kg' ? 0.5 : 1;
      const cur = Number(this.pos.qty) || 0;
      const next = Math.max(0, Math.round((cur + (direction > 0 ? step : -step)) * 10) / 10);
      this.applyPosQty(next);
    },
    
    selectPosPaymentMethod(method) {
      this.pos.payment_method = method;
      this.onPaymentMethodChange();
    },
    
    setQuickCash(amount) {
      this.pos.paid_amount = Number(amount) || 0;
    },

    // --- ANTREAN & UPDATE STATUS ---
    get filteredOrders() {
      return this.orders.filter((o) => {
        if (this.orderFilter === 'BELUM_LUNAS') {
          if (o.payment_status === 'LUNAS' || o.laundry_status === 'BATAL') return false;
        } else if (this.orderFilter !== 'ALL') {
          if (o.laundry_status !== this.orderFilter) return false;
        }

        if (this.orderSearch.trim()) {
          const q = this.orderSearch.toLowerCase();
          return (
            String(o.order_id).toLowerCase().includes(q) ||
            String(o.customer_name).toLowerCase().includes(q) ||
            String(o.customer_wa).includes(q) ||
            String(o.rack_number || '').toLowerCase().includes(q)
          );
        }
        return true;
      });
    },

    nextStatusLabel(current) {
      const flow = {
        ANTRI: 'CUCI',
        CUCI: 'SETRIKA',
        SETRIKA: 'PACKING',
        PACKING: 'SIAP_AMBIL',
        SIAP_AMBIL: 'SELESAI'
      };
      return flow[current] || null;
    },

    applyLocalOrderPatch(order, patchPayload) {
      if (patchPayload.laundry_status) order.laundry_status = patchPayload.laundry_status;
      if (patchPayload.rack_number !== undefined) order.rack_number = patchPayload.rack_number;
      if (patchPayload.notes !== undefined) order.notes = patchPayload.notes;
      if (patchPayload.payment_method) order.payment_method = patchPayload.payment_method;
      if (patchPayload.paid_amount !== undefined) {
        const paid = Math.max(0, Number(patchPayload.paid_amount) || 0);
        const grand = Number(order.grand_total) || 0;
        order.paid_amount = paid;
        order.payment_status = paid >= grand ? 'LUNAS' : (paid > 0 ? 'DP' : 'BELUM_LUNAS');
      }
      order._offline = true;
      this.saveLocalCache();

      // Jika order ini masih berupa CREATE_ORDER di antrean offline, perbarui langsung payload-nya
      const pendingCreate = this.outboxQueue.find(
        (q) => q.type === 'CREATE_ORDER' && q.local_order_id === order.order_id
      );
      if (pendingCreate) {
        if (patchPayload.rack_number !== undefined) pendingCreate.payload.rack_number = patchPayload.rack_number;
        if (patchPayload.notes !== undefined) pendingCreate.payload.notes = patchPayload.notes;
        if (patchPayload.payment_method) pendingCreate.payload.payment_method = patchPayload.payment_method;
        if (patchPayload.paid_amount !== undefined) pendingCreate.payload.paid_amount = patchPayload.paid_amount;
        this.saveOutboxToStorage();
        if (patchPayload.laundry_status && patchPayload.laundry_status !== 'ANTRI') {
          this.enqueueOutboxAction({
            type: 'UPDATE_ORDER',
            payload: { order_id: order.order_id, laundry_status: patchPayload.laundry_status }
          });
        }
        return;
      }

      this.enqueueOutboxAction({
        type: 'UPDATE_ORDER',
        payload: patchPayload
      });
    },

    async quickAdvanceStatus(order) {
      const next = this.nextStatusLabel(order.laundry_status);
      if (!next) return;
      const patchPayload = { order_id: order.order_id, laundry_status: next };

      if (!navigator.onLine || String(order.order_id).startsWith('OFF-')) {
        this.applyLocalOrderPatch(order, patchPayload);
        this.notify(`${order.order_id} → ${next.replace('_', ' ')} (tersimpan offline)`);
        return;
      }

      this.loading = true;
      try {
        const updated = await this.apiFetch('/api/orders', {
          method: 'PATCH',
          body: JSON.stringify(patchPayload)
        });
        order.laundry_status = updated.laundry_status;
        order._offline = false;
        this.saveLocalCache();
        this.notify(`${order.order_id} → ${next.replace('_', ' ')}`);
      } catch (err) {
        if (this.isNetworkFailure(err)) {
          this.applyLocalOrderPatch(order, patchPayload);
          this.notify(`${order.order_id} → ${next.replace('_', ' ')} (tersimpan offline)`);
        } else {
          this.notify(err.message, 'error');
        }
      } finally {
        this.loading = false;
      }
    },

    orderRemaining(order) {
      if (!order) return 0;
      const total = Number(order.grand_total) || 0;
      const paid = Number(order.paid_amount) || 0;
      return Math.max(0, total - paid);
    },

    paymentTypeLabel(payment, order = null) {
      const type = String(payment?.payment_type || '').toUpperCase();
      if (type === 'INITIAL') {
        const amt = Number(payment?.amount) || 0;
        const total = Number(order?.grand_total) || 0;
        return total > 0 && amt >= total ? 'Bayar Penuh' : 'DP / Awal';
      }
      if (type === 'PARTIAL') return 'Bayar Sebagian';
      if (type === 'SETTLEMENT') return 'Pelunasan';
      if (type === 'CORRECTION') return 'Koreksi';
      return 'Pembayaran';
    },
    
    formatPaymentDate(rawDate) {
      if (!rawDate) return '-';
      const str = String(rawDate).trim();
      const hasZone = /Z$|[+-]\d{2}:\d{2}$/.test(str);
      const normalized = str.includes('T') ? str : str.replace(' ', 'T');
      const d = new Date(normalized);
      if (Number.isNaN(d.getTime())) return str.slice(0, 16);
    
      if (hasZone) {
        return new Intl.DateTimeFormat('id-ID', {
          timeZone: 'Asia/Makassar',
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit'
        }).format(d);
      }
      const [datePart, timePart = ''] = normalized.split('T');
      const [y, m, day] = datePart.split('-');
      if (!y || !m || !day) return str.slice(0, 16);
      return timePart ? `${day}/${m}/${y} ${timePart.slice(0, 5)}` : `${day}/${m}/${y}`;
    },
    
    validOrderPayments(order) {
      if (!order) return [];
      const rows = Array.isArray(order.payments)
        ? order.payments.filter((p) => String(p?.status || 'VALID').toUpperCase() === 'VALID')
        : [];
    
      if (rows.length > 0) {
        return rows.map((p) => ({
          payment_id: p.payment_id || '',
          amount: Number(p.amount) || 0,
          payment_method: String(p.payment_method || '-').toUpperCase(),
          payment_type: p.payment_type || 'PARTIAL',
          label: this.paymentTypeLabel(p, order),
          paid_at_label: this.formatPaymentDate(p.paid_at || order.created_at),
          notes: p.notes || ''
        }));
      }
    
      // Cadangan bila order.payments belum ikut termuat dari GET /api/orders atau cache offline
      const paid = Number(order.paid_amount) || 0;
      if (paid <= 0) return [];
      const total = Number(order.grand_total) || 0;
      const method = String(order.payment_method || '-').toUpperCase();
      return [{
        payment_id: `SUM-${order.order_id || ''}`,
        amount: paid,
        payment_method: method === 'BELUM_BAYAR' ? '-' : method,
        payment_type: 'INITIAL',
        label: total > 0 && paid >= total ? 'Bayar Penuh' : 'Sudah Dibayar',
        paid_at_label: this.formatPaymentDate(order.created_at),
        notes: ''
      }];
    },
    
    voidedOrderPayments(order) {
      if (!order || !Array.isArray(order.payments)) return [];
      return order.payments
        .filter((p) => String(p?.status || '').toUpperCase() === 'VOID')
        .map((p) => ({
          payment_id: p.payment_id || '',
          amount: Number(p.amount) || 0,
          payment_method: String(p.payment_method || '-').toUpperCase(),
          paid_at_label: this.formatPaymentDate(p.paid_at),
          void_reason: p.void_reason || '-'
        }));
    },
    
    paymentMethodSummaryText(order) {
      const valid = this.validOrderPayments(order);
      if (valid.length === 0) return 'BELUM BAYAR';
    
      const totals = {};
      for (const p of valid) {
        totals[p.payment_method] = (totals[p.payment_method] || 0) + p.amount;
      }
      const entries = Object.entries(totals);
      if (entries.length === 1) return entries[0][0];
      return entries.map(([method, amt]) => `${method} Rp ${this.formatNum(amt)}`).join(' + ');
    },

    padReceiptLine(left, right, width = 32) {
      const l = String(left ?? '');
      const r = String(right ?? '');
      if (l.length + r.length + 1 <= width) {
        return l + ' '.repeat(width - l.length - r.length) + r;
      }
      const maxLeft = Math.max(1, width - r.length - 1);
      return `${l.slice(0, maxLeft)} ${r}`;
    },
    
    buildPaymentText58mm(order, width = 32) {
      const line = '-'.repeat(width);
      const valid = this.validOrderPayments(order);
      const paidAmount = Number(order?.paid_amount) || 0;
      const grandTotal = Number(order?.grand_total) || 0;
      const remaining = this.orderRemaining(order);
      const statusLabel = String(
        order?.payment_status || (paidAmount >= grandTotal && grandTotal > 0 ? 'LUNAS' : paidAmount > 0 ? 'DP' : 'BELUM_LUNAS')
      ).replace('_', ' ');
    
      const uniqueMethods = [...new Set(valid.map((p) => p.payment_method).filter((m) => m && m !== '-'))];
      const methodText = uniqueMethods.length > 0 ? uniqueMethods.join(' + ') : 'BELUM BAYAR';
    
      const rows = [line, 'Rincian Pembayaran:'];
    
      if (valid.length === 0) {
        rows.push('Belum ada pembayaran');
      } else {
        for (const p of valid) {
          const dateStr = String(p.paid_at_label || '-').replace(',', '');
          rows.push(`${dateStr} (${p.payment_method})`.slice(0, width));
          rows.push(this.padReceiptLine(p.label, `Rp ${this.formatNum(p.amount)}`, width));
        }
      }
    
      rows.push(line);
      if (`Metode ${methodText}`.length <= width) {
        rows.push(this.padReceiptLine('Metode', methodText, width));
      } else {
        rows.push('Metode:');
        rows.push(methodText.slice(0, width));
      }
      rows.push(this.padReceiptLine('Total Dibayar', `Rp ${this.formatNum(paidAmount)}`, width));
      if (remaining > 0) {
        rows.push(this.padReceiptLine('Sisa Tagihan', `Rp ${this.formatNum(remaining)}`, width));
      }
      rows.push(this.padReceiptLine('Status', statusLabel, width));
    
      return rows.join('\n');
    },
    
    openPayModal(order) {
      const remaining = this.orderRemaining(order);
      if (remaining <= 0) {
        this.notify('Tagihan ini sudah lunas');
        return;
      }
      this.payModal = {
        open: true,
        order,
        amount: remaining,
        payment_method: order.payment_method && order.payment_method !== 'BELUM_BAYAR'
          ? order.payment_method
          : 'TUNAI'
      };
    },
    
    async saveOrderPayment() {
      if (this.loading || !this.payModal.order) return;
    
      const order = this.payModal.order;
      const remaining = this.orderRemaining(order);
      const rawAmount = this.payModal.amount;
    
      if (rawAmount === '' || rawAmount === null || rawAmount === undefined) {
        this.notify('Nominal pembayaran wajib diisi', 'error');
        return;
      }
    
      const addAmount = Number(rawAmount);
      if (!Number.isFinite(addAmount) || !Number.isInteger(addAmount) || addAmount <= 0) {
        this.notify('Nominal pembayaran harus berupa angka bulat lebih dari 0', 'error');
        return;
      }
      if (addAmount > remaining) {
        this.notify(`Nominal melebihi sisa tagihan (Rp ${this.formatNum(remaining)})`, 'error');
        return;
      }
    
      const method = this.payModal.payment_method;
      if (!['TUNAI', 'QRIS', 'TRANSFER'].includes(method)) {
        this.notify('Pilih metode pembayaran yang valid', 'error');
        return;
      }
    
      const label = addAmount === remaining ? 'Pelunasan' : 'Bayar sebagian';
      const actor = this.user?.name || this.user?.username || this.user?.role || 'Kasir';
    
      // [DIUBAH] 1. Buat ID transaksi unik untuk mencegah dobel bayar
      const clientPaymentId = (window.crypto && crypto.randomUUID)
        ? crypto.randomUUID()
        : `PAY-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    
      // [DIUBAH] 2. Ganti patchPayload -> payPayload (nominal transaksi baru saja)
      const payPayload = {
        order_id: order.order_id,
        amount: addAmount,
        payment_method: method,
        client_payment_id: clientPaymentId,
        paid_at: new Date().toISOString(),
        notes: `${label} oleh ${actor}`
      };
    
      // [DIUBAH] 3. Tahan pelunasan offline sampai antrean sync mendukung POST /api/orders/payments
      if (!navigator.onLine || String(payPayload.order_id).startsWith('OFF-')) {
        this.notify('Pelunasan perlu koneksi online dan nota yang sudah tersinkron.', 'error');
        return;
      }
    
      this.loading = true;
      try {
        // [DIUBAH] 4. Kirim ke endpoint ledger baru
        const updated = await this.apiFetch('/api/orders/payments', {
          method: 'POST',
          body: JSON.stringify(payPayload)
        });
        Object.assign(order, updated, { _offline: false });
        this.saveLocalCache();
        this.payModal.open = false;
        this.notify(`${label} berhasil disimpan`);
      } catch (err) {
        if (this.isNetworkFailure(err)) {
          this.notify('Koneksi terputus saat menyimpan. Cek ulang status nota sebelum mencoba lagi.', 'error');
        } else {
          this.notify(err.message, 'error');
        }
      } finally {
        this.loading = false;
      }
    },
    
    openEditOrder(order) {
      const paid = Number(order.paid_amount) || 0;
      const method = order.payment_method || (paid > 0 ? 'TUNAI' : 'BELUM_BAYAR');
      this.editModal = {
        open: true,
        order,
        laundry_status: order.laundry_status,
        rack_number: order.rack_number || '',
        paid_amount: paid,
        payment_method: method,
        original_paid: paid,
        original_method: method,
        correction_reason: '',
        notes: order.notes || ''
      };
    },
    
    async saveOrderUpdate() {
      if (this.loading || !this.editModal.order) return;
    
      const order = this.editModal.order;
      const isOwner = this.user?.role === 'OWNER';
      let paidAmount = this.editModal.original_paid;
      let paymentMethod = this.editModal.original_method;
      let updatedNotes = (this.editModal.notes || '').trim();
    
      if (isOwner) {
        const rawPaid = this.editModal.paid_amount;
        if (rawPaid === '' || rawPaid === null || rawPaid === undefined) {
          this.notify('Total kumulatif dibayar tidak boleh kosong (isi 0 jika belum bayar)', 'error');
          return;
        }
    
        paidAmount = Number(rawPaid);
        const grandTotal = Number(order.grand_total) || 0;
        if (!Number.isFinite(paidAmount) || !Number.isInteger(paidAmount) || paidAmount < 0) {
          this.notify('Nominal koreksi tidak valid', 'error');
          return;
        }
        if (paidAmount > grandTotal) {
          this.notify(`Nominal melebihi tagihan (Rp ${this.formatNum(grandTotal)})`, 'error');
          return;
        }
    
        paymentMethod = this.editModal.payment_method || 'BELUM_BAYAR';
        if (paidAmount === 0) {
          paymentMethod = 'BELUM_BAYAR';
        } else if (paymentMethod === 'BELUM_BAYAR') {
          this.notify('Pilih metode bayar (TUNAI, QRIS, atau TRANSFER)', 'error');
          return;
        }
    
        const paymentChanged =
          paidAmount !== this.editModal.original_paid ||
          paymentMethod !== this.editModal.original_method;
    
        if (paymentChanged) {
          const reason = (this.editModal.correction_reason || '').trim();
          if (!reason) {
            this.notify('Alasan koreksi pembayaran wajib diisi', 'error');
            return;
          }
          const actor = this.user?.name || this.user?.username || this.user?.role || 'OWNER';
          const stamp = new Date().toLocaleString('id-ID', {
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
          });
          const auditLine = `[${stamp}] Koreksi Rp${this.formatNum(this.editModal.original_paid)} (${this.editModal.original_method}) -> Rp${this.formatNum(paidAmount)} (${paymentMethod}) oleh ${actor}. Alasan: ${reason}`;
          updatedNotes = updatedNotes ? `${updatedNotes}\n${auditLine}` : auditLine;
        }
      }
    
      const patchPayload = {
        order_id: order.order_id,
        laundry_status: this.editModal.laundry_status,
        rack_number: this.editModal.rack_number,
        paid_amount: paidAmount,
        payment_method: paymentMethod,
        correction_reason: (this.editModal.correction_reason || '').trim(),
        notes: updatedNotes
      };
    
      if (!navigator.onLine || String(patchPayload.order_id).startsWith('OFF-')) {
        this.applyLocalOrderPatch(order, patchPayload);
        this.editModal.open = false;
        this.notify('Perubahan order disimpan offline');
        return;
      }
    
      this.loading = true;
      try {
        const updated = await this.apiFetch('/api/orders', {
          method: 'PATCH',
          body: JSON.stringify(patchPayload)
        });
        Object.assign(order, updated, { _offline: false });
        this.saveLocalCache();
        this.editModal.open = false;
        this.notify('Perubahan order disimpan');
      } catch (err) {
        if (this.isNetworkFailure(err)) {
          this.applyLocalOrderPatch(order, patchPayload);
          this.editModal.open = false;
          this.notify('Perubahan order disimpan offline');
        } else {
          this.notify(err.message, 'error');
        }
      } finally {
        this.loading = false;
      }
    },

    // --- CETAK STRUK THERMAL 58MM (RAWBT) & NOTA WHATSAPP ---
    buildReceipt58mm(order) {
      if (!order) return '';
      const W = 32;
      const line = '-'.repeat(W);

      const wrapLines = (str) => {
        const text = String(str || '').trim();
        if (!text) return [];
        const result = [];
        const words = text.split(/\s+/);
        let current = '';

        for (const word of words) {
          if (word.length > W) {
            if (current) {
              result.push(current);
              current = '';
            }
            for (let i = 0; i < word.length; i += W) {
              result.push(word.slice(i, i + W));
            }
          } else if (!current) {
            current = word;
          } else if (current.length + 1 + word.length <= W) {
            current += ' ' + word;
          } else {
            result.push(current);
            current = word;
          }
        }
        if (current) result.push(current);
        return result;
      };

      const center = (str) => {
        return wrapLines(str).map((s) => {
          const pad = Math.max(0, Math.floor((W - s.length) / 2));
          return ' '.repeat(pad) + s;
        }).join('\n');
      };

      const row = (left, right) => {
        const r = String(right || '').slice(0, W - 2);
        const maxL = Math.max(1, W - r.length - 1);
        const l = String(left || '').slice(0, maxL);
        return l + ' '.repeat(Math.max(1, W - l.length - r.length)) + r;
      };

      const items = order.items || [];
      const itemLines = items.map((it) => {
        const nameLines = wrapLines(it.name).join('\n');
        const qtyPrice = ` ${it.qty} ${it.unit} x ${this.formatNum(it.price)}`;
        const subTotal = this.formatNum(it.total);
        return `${nameLines}\n${row(qtyPrice, subTotal)}`;
      }).join('\n');

      const grand = Number(order.grand_total) || 0;
      const trackLink = `${window.location.host}/?track=${this.tenantId}/${order.order_id}`;

      return [
        center((this.settings.shop_name || 'LAUNDRY').toUpperCase()),
        this.settings.shop_address ? center(this.settings.shop_address) : null,
        this.settings.shop_wa ? center(`WA: ${this.settings.shop_wa}`) : null,
        line,
        row('Nota:', order.order_id),
        row('Tgl :', this.formatDate(order.created_at)),
        row('Est :', this.formatDate(order.est_done_at)),
        row('Plg :', order.customer_name),
        order.rack_number ? row('Rak :', order.rack_number) : null,
        line,
        itemLines,
        line,
        row('Subtotal', `Rp${this.formatNum(order.subtotal)}`),
        Number(order.discount) > 0
          ? row(order.promo_code ? `Diskon (${order.promo_code})` : 'Diskon', `-Rp${this.formatNum(order.discount)}`)
          : null,
        row('TOTAL', `Rp${this.formatNum(grand)}`),
        this.buildPaymentText58mm(order, W),
        line,
        order.notes ? `${wrapLines('Catatan: ' + order.notes).join('\n')}\n${line}` : null,
        center('Cek status cucian online:'),
        center(trackLink),
        '',
        center(this.settings.receipt_footer || 'Terima kasih!'),
        '\n\n'
      ].filter(Boolean).join('\n');
    },

    openReceiptModal(order) {
      if (!order) return;
      const rawText58mm = typeof this.buildReceipt58mm === 'function'
        ? String(this.buildReceipt58mm(order) || '')
        : '';
      this.receiptModal = {
        open: true,
        order,
        rawText58mm,
        text58mm: this.buildReceiptText58mm(order, rawText58mm) || rawText58mm
      };
    },

    isKiloanItem(item) {
      const unit = String(item?.unit || item?.unit_label || '').trim();
      return /^(kg|kilo|kilogram|kgs)$/i.test(unit);
    },

    _sanitizeItemPcs(item) {
      const raw = String(item?.pcs ?? '').replace(/[^\d]/g, '');
      const num = parseInt(raw, 10);
      item.pcs = Number.isFinite(num) && num > 0 ? num : '';
    },

    _attachPcsToItems(items) {
      return (Array.isArray(items) ? items : []).map((it) => {
        const isKg = this.isKiloanItem(it);
        const pcsNum = parseInt(String(it.pcs ?? '').replace(/[^\d]/g, ''), 10);
        const validPcs = isKg && Number.isFinite(pcsNum) && pcsNum > 0 ? pcsNum : 0;

        const rawName = String(it.service_name || it.name || '').trim();
        const baseName = rawName.replace(/\s*\(\d+\s*(?:pcs|pc|potong|ptg)\)\s*$/i, '').trim();
        const finalName = validPcs > 0 ? `${baseName} (${validPcs} pcs)` : baseName;

        return {
          ...it,
          ...(it.service_name !== undefined ? { service_name: finalName } : {}),
          ...(it.name !== undefined ? { name: finalName } : {}),
          pcs: validPcs || null
        };
      });
    },

    _firstValid(...vals) {
      for (const v of vals) {
        if (v === null || v === undefined) continue;
        const s = String(v).trim();
        if (s && s !== '-') return s;
      }
      return '';
    },

    _parsePcs(val) {
      const n = parseInt(String(val ?? '').replace(/[^\d]/g, ''), 10);
      return Number.isFinite(n) && n > 0 ? n : 0;
    },

    _extractFromText58mm(text) {
      const rawLines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const headerLines = [];
      let wa = '';
      let est = '';
      let created = '';
      let rack = '';
      let cashier = '';
      let pcs = '';

      for (const line of rawLines) {
        if (/^[-=]{6,}$/.test(line)) {
          if (headerLines.length > 0) break;
          continue;
        }
        if (/^(Nota|No\.?\s*Nota|Invoice|Order|Tgl\.?|Tanggal|Masuk|Est\.?(?:\s*Selesai)?|Estimasi(?:\s*Selesai)?|Plg|Pelanggan)\s*[:\-]/i.test(line)) {
          break;
        }
        if (/^(?:No\.?\s*)?(?:Telp\s*\/\s*WA|HP\s*\/\s*WA|WA|HP|Telp|Phone)\s*[:\-]/i.test(line)) {
          wa = line.replace(/^(?:No\.?\s*)?(?:Telp\s*\/\s*WA|HP\s*\/\s*WA|WA|HP|Telp|Phone)\s*[:\-]\s*/i, '').trim();
        } else {
          headerLines.push(line);
        }
      }

      for (const line of rawLines) {
        const mEst = line.match(/^(?:Est\.?(?:\s*Selesai)?|Estimasi(?:\s*Selesai)?|Tgl\.?\s*Selesai|Selesai|Target(?:\s*Selesai)?|Deadline)\s*[:\-]\s*(.+)$/i);
        if (mEst && !est) est = mEst[1].trim();
        const mTgl = line.match(/^(?:Masuk|Tgl\.?(?:\s*Masuk)?|Tanggal(?:\s*Masuk)?)\s*[:\-]\s*(.+)$/i);
        if (mTgl && !created) created = mTgl[1].trim();
        const mRak = line.match(/^Rak\s*[:\-]\s*(.+)$/i);
        if (mRak && !rack) rack = mRak[1].trim();
        const mKasir = line.match(/^Kasir\s*[:\-]\s*(.+)$/i);
        if (mKasir && !cashier) cashier = mKasir[1].trim();
        const mPcs = line.match(/^(?:Jumlah(?:\s*Pcs)?|Jml\.?\s*(?:Pcs|Potong)?|Total\s*Pcs|Pcs)\s*[:\-]\s*(\d+)/i);
        if (mPcs && !pcs) pcs = mPcs[1];
      }

      return {
        outletName: headerLines[0] || '',
        addressLines: headerLines.slice(1),
        outletWa: wa,
        est,
        created,
        rack,
        cashier,
        pcs
      };
    },

    _fmtWaNumber(val) {
      const raw = String(val ?? '').replace(/^(?:WA|HP|Telp|Phone)\s*[:\-]\s*/i, '').trim();
      if (!raw) return '';
      if (!/^\+?[\d\s\-()]+$/.test(raw)) return raw;
      let digits = raw.replace(/\D/g, '');
      if (!digits) return raw;
      if (/^620\d{7,}$/.test(digits)) digits = digits.slice(2);
      else if (/^62\d{7,}$/.test(digits)) digits = '0' + digits.slice(2);
      if (/^08\d{7,}$/.test(digits)) {
        return digits.replace(/^(\d{4})(\d{4})(\d+)$/, '$1-$2-$3');
      }
      return /^0\d{7,}$/.test(digits) ? digits : raw;
    },

    _fmtRp(val) {
      return 'Rp' + Math.round(Number(val) || 0).toLocaleString('id-ID');
    },

    _fmtNum(val) {
      return Math.round(Number(val) || 0).toLocaleString('id-ID');
    },

    _fmtDateShort(val) {
      if (!val) return '-';
      const str = String(val).trim();
      if (!str || str === '-') return '-';
      if (/^\d{1,2}\s+[A-Za-z]{3}\s+\d{4}/.test(str)) return str;
      const normalized = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(str)
        ? str.replace(' ', 'T')
        : str;
      const d = new Date(normalized);
      if (Number.isNaN(d.getTime())) return str;
      const bln = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
      const pad = (n) => String(n).padStart(2, '0');
      return `${pad(d.getDate())} ${bln[d.getMonth()]} ${d.getFullYear()}, ${pad(d.getHours())}.${pad(d.getMinutes())}`;
    },

    _wrap32(str, width = 32) {
      const paragraphs = String(str ?? '').split(/\r?\n/);
      const out = [];
      paragraphs.forEach((p) => {
        const words = p.split(/\s+/).filter(Boolean);
        if (!words.length) return;
        let line = '';
        words.forEach((w) => {
          if (w.length > width) {
            if (line) { out.push(line); line = ''; }
            for (let i = 0; i < w.length; i += width) out.push(w.slice(i, i + width));
          } else if (!line) {
            line = w;
          } else if ((line + ' ' + w).length <= width) {
            line += ' ' + w;
          } else {
            out.push(line);
            line = w;
          }
        });
        if (line) out.push(line);
      });
      return out.length ? out : [''];
    },

    _center32(str, width = 32) {
      const s = String(str ?? '').trim();
      const pad = Math.max(0, Math.floor((width - s.length) / 2));
      return ' '.repeat(pad) + s;
    },

    _centerLines32(str, width = 32) {
      return this._wrap32(str, width).map((l) => this._center32(l, width));
    },

    _rowLR(left, right, width = 32) {
      const l = String(left ?? '');
      const r = String(right ?? '');
      const gap = width - l.length - r.length;
      if (gap >= 1) return l + ' '.repeat(gap) + r;
      return l.slice(0, Math.max(1, width - r.length - 1)) + ' ' + r;
    },

    _kvLines(label, value, width = 32) {
      const prefix = `${String(label).padEnd(6, ' ')}: `;
      const lines = this._wrap32(value || '-', width - prefix.length);
      return lines.map((wl, i) => (i === 0 ? prefix : ' '.repeat(prefix.length)) + wl);
    },

    _normalizeOrderItems(order) {
      let raw = order?.items;
      if (!Array.isArray(raw) && typeof order?.items_json === 'string') {
        try { raw = JSON.parse(order.items_json); } catch (_) { raw = []; }
      }
      if (raw && !Array.isArray(raw) && Array.isArray(raw.items)) {
        raw = raw.items;
      }
      if (!Array.isArray(raw)) return [];

      const toNum = (v) => {
        if (v === '' || v === null || v === undefined) return 0;
        const n = Number(String(v).replace(',', '.'));
        return Number.isFinite(n) ? n : 0;
      };

      return raw
        .filter((it) => it !== null && it !== undefined)
        .map((it) => {
          if (typeof it !== 'object') {
            return { name: String(it), qty: '', unit: '', price: 0, subtotal: 0, pcs: '', qtyText: '' };
          }
          const rawName = String(it.service_name || it.name || it.item_name || it.title || 'Layanan Laundry').trim();
          const pcsMatch = rawName.match(/\s*\((\d+)\s*(?:pcs|pc|potong|ptg)\)\s*$/i);
          const cleanName = pcsMatch ? rawName.replace(pcsMatch[0], '').trim() : rawName;

          const rawQty = it.qty ?? it.quantity ?? it.weight ?? '';
          const qtyNum = toNum(rawQty);
          const qtyDisplay = rawQty !== '' && rawQty !== null && rawQty !== undefined
            ? String(rawQty).replace(',', '.')
            : '';
          const unit = String(it.unit || it.unit_label || '').trim();
          const price = toNum(it.price ?? it.unit_price ?? 0);
          const subtotal = it.subtotal !== undefined && it.subtotal !== null && it.subtotal !== ''
            ? toNum(it.subtotal)
            : (it.total !== undefined && it.total !== null && it.total !== ''
                ? toNum(it.total)
                : qtyNum * price);
          const pcs = this._firstValid(
            it.pcs,
            it.pieces,
            it.piece_count,
            it.qty_pcs,
            it.jumlah_pcs,
            it.total_pcs,
            it.pcs_count,
            it.jumlah_potong,
            it.potong,
            pcsMatch ? pcsMatch[1] : ''
          );

          return {
            name: cleanName,
            qty: qtyDisplay,
            unit,
            price,
            subtotal,
            pcs,
            qtyText: ''
          };
        });
    },

    _buildReceiptData(order, fallbackText = '') {
      if (!order) return null;

      const parsed = this._extractFromText58mm(fallbackText);
      let tagData = null;
      if (typeof window.buildOrderTagData === 'function') {
        try { tagData = window.buildOrderTagData(order, fallbackText, 1, ''); } catch (_) { tagData = null; }
      }

      const sepDash = '--------------------------------';
      const outletName = this._firstValid(
        order.outlet_name,
        order.store_name,
        this.outlet?.name,
        this.settings?.outlet_name,
        this.user?.outlet_name,
        tagData?.outletName,
        parsed.outletName,
        'OUTLET LAUNDRY'
      ).toUpperCase();

      const addrRaw = this._firstValid(
        order.outlet_address,
        order.store_address,
        this.outlet?.address,
        this.settings?.outlet_address,
        this.settings?.address,
        this.user?.outlet_address
      );
      const outletAddrLines = addrRaw
        ? addrRaw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
        : parsed.addressLines;

      const outletWaRaw = this._firstValid(
        order.outlet_phone,
        order.outlet_wa,
        order.store_phone,
        this.outlet?.phone,
        this.outlet?.wa,
        this.settings?.outlet_phone,
        this.settings?.outlet_wa,
        this.settings?.wa,
        this.user?.outlet_phone,
        this.user?.outlet_wa,
        parsed.outletWa
      );
      const outletWa = typeof this._fmtWaNumber === 'function'
        ? this._fmtWaNumber(outletWaRaw)
        : outletWaRaw;

      const orderId = this._firstValid(tagData?.orderId, order.order_id, order.invoice_no, order.id, '-');
      const createdLabel = this._fmtDateShort(
        this._firstValid(order.created_at, tagData?.createdLabel, parsed.created)
      );
      const estLabel = this._fmtDateShort(
        this._firstValid(
          tagData?.estLabel,
          order.estimated_done,
          order.estimated_at,
          order.est_done,
          order.estimated_date,
          order.est_date,
          order.est,
          order.estimasi,
          order.estimasi_selesai,
          order.due_date,
          order.deadline,
          order.finish_at,
          order.target_done,
          order.estimated_finish,
          parsed.est
        )
      );
      const customerName = this._firstValid(order.customer_name, tagData?.customerName, '-');
      const rackNumber = this._firstValid(order.rack_number, order.rack, tagData?.rackNumber, parsed.rack);
      const cashierName = this._firstValid(
        order.cashier_name,
        order.staff_name,
        this.user?.name,
        this.user?.full_name,
        this.user?.username,
        parsed.cashier,
        '-'
      );

      const items = this._normalizeOrderItems(order);
      const isPcsUnit = (u) => /^(pcs|pc|potong|ptg|lembar|lbr|helai|pasang|buah|bh)$/i.test(String(u || '').trim());
      const nonPcsItems = items.filter((it) => !isPcsUnit(it.unit));
      const hasItemPcs = nonPcsItems.some((it) => this._parsePcs(it.pcs) > 0);
      const orderPcs = this._parsePcs(
        this._firstValid(
          order.total_pcs,
          order.pcs,
          order.jumlah_pcs,
          order.qty_pcs,
          order.piece_count,
          order.pcs_count,
          order.total_pieces,
          parsed.pcs
        )
      );

      const calcSubtotal = items.reduce((s, it) => s + (Number(it.subtotal) || 0), 0);
      const subtotal = order.subtotal !== undefined && order.subtotal !== null && order.subtotal !== ''
        ? (Number(order.subtotal) || 0)
        : calcSubtotal;
      const discount = Number(order.discount ?? order.discount_amount ?? 0) || 0;
      const total = order.total !== undefined && order.total !== null && order.total !== ''
        ? (Number(order.total) || 0)
        : (order.grand_total !== undefined && order.grand_total !== null && order.grand_total !== ''
            ? (Number(order.grand_total) || 0)
            : Math.max(0, subtotal - discount));

      const rawPayments = Array.isArray(order.payments)
        ? order.payments
        : (Array.isArray(order.payment_history) ? order.payment_history : []);

      const paidFromList = rawPayments.reduce((s, p) => s + (Number(p.amount ?? p.nominal ?? 0) || 0), 0);
      const hasPaidField = (order.paid_amount !== undefined && order.paid_amount !== null && order.paid_amount !== '')
        || (order.dp_amount !== undefined && order.dp_amount !== null && order.dp_amount !== '');
      const paidAmount = hasPaidField
        ? (Number(order.paid_amount ?? order.dp_amount) || 0)
        : (rawPayments.length ? paidFromList : 0);

      const hasRemainingField = order.remaining_amount !== undefined && order.remaining_amount !== null && order.remaining_amount !== '';
      const remaining = hasRemainingField
        ? Math.max(0, Number(order.remaining_amount) || 0)
        : Math.max(0, total - paidAmount);

      const statusStr = String(order.payment_status || order.status_bayar || '').trim().toUpperCase();
      const explicitlyUnpaid = /belum|unpaid|\bdp\b|partial|cicil|hutang|piutang/i.test(statusStr);
      const explicitlyPaid = !explicitlyUnpaid && /^(lunas|paid|settled|selesai bayar)$/i.test(statusStr);
      const isPaid = !explicitlyUnpaid && (explicitlyPaid || (total > 0 && remaining <= 0) || (total === 0 && paidAmount >= 0));

      const mainMethod = String(
        order.payment_method || rawPayments[rawPayments.length - 1]?.method || 'TUNAI'
      ).toUpperCase();

      const beforeQr = [];
      // Kop nota tanpa pemotongan karakter
      this._centerLines32(outletName).forEach((l) => beforeQr.push(l));
      outletAddrLines.forEach((addrLine) => {
        this._centerLines32(addrLine).forEach((l) => beforeQr.push(l));
      });
      if (outletWa) this._centerLines32(`WA: ${outletWa}`).forEach((l) => beforeQr.push(l));
      beforeQr.push(sepDash);

      // Info transaksi tanpa baris Pcs terpisah
      this._kvLines('Nota', orderId).forEach((l) => beforeQr.push(l));
      this._kvLines('Masuk', createdLabel).forEach((l) => beforeQr.push(l));
      this._kvLines('Est', estLabel).forEach((l) => beforeQr.push(l));
      this._kvLines('Plg', customerName).forEach((l) => beforeQr.push(l));
      if (rackNumber) this._kvLines('Rak', rackNumber).forEach((l) => beforeQr.push(l));
      this._kvLines('Kasir', cashierName).forEach((l) => beforeQr.push(l));
      beforeQr.push(sepDash);

      // Daftar layanan dengan jumlah potongan baju dalam tanda kurung
      if (items.length) {
        items.forEach((it) => {
          const ownPcs = this._parsePcs(it.pcs);
          const fallbackBagPcs = !ownPcs && !hasItemPcs && orderPcs > 0 && nonPcsItems.length === 1 && !isPcsUnit(it.unit)
            ? orderPcs
            : 0;
          const displayPcs = ownPcs || fallbackBagPcs;
          const pcsSuffix = displayPcs > 0 && !isPcsUnit(it.unit) ? ` (${displayPcs} pcs)` : '';
          this._wrap32(`${it.name}${pcsSuffix}`).forEach((l) => beforeQr.push(l));
          const leftCalc = it.qty
            ? `${it.qty}${it.unit ? ' ' + it.unit : ''} x ${this._fmtNum(it.price)}`
            : this._fmtNum(it.price);
          beforeQr.push(this._rowLR(leftCalc, this._fmtRp(it.subtotal)));
        });
        if (!hasItemPcs && orderPcs > 0 && nonPcsItems.length > 1) {
          beforeQr.push(`Jumlah isi : ${orderPcs} pcs`);
        }
      } else {
        beforeQr.push('- Rincian item belum tercatat');
      }
      beforeQr.push(sepDash);

      // Subtotal & Total
      beforeQr.push(this._rowLR('Subtotal', this._fmtRp(subtotal)));
      if (discount > 0) beforeQr.push(this._rowLR('Diskon', '-' + this._fmtRp(discount)));
      beforeQr.push(this._rowLR('TOTAL', this._fmtRp(total)));
      beforeQr.push(sepDash);

      // Pembayaran: LUNAS ringkas vs DP / riwayat bayar
      if (isPaid && rawPayments.length <= 1) {
        beforeQr.push(this._rowLR('Metode', mainMethod));
        beforeQr.push(this._rowLR('Dibayar', this._fmtRp(paidAmount || total)));
        beforeQr.push(this._rowLR('Status', 'LUNAS'));
      } else {
        beforeQr.push('Riwayat Bayar:');
        const list = rawPayments.length
          ? rawPayments
          : [{ created_at: order.created_at, method: mainMethod, amount: paidAmount, label: 'DP Awal' }];

        list.forEach((p, idx) => {
          const pDate = this._fmtDateShort(p.created_at || p.paid_at || order.created_at);
          const pMethod = String(p.method || mainMethod).toUpperCase();
          const pLabel = String(p.label || (idx === 0 ? 'DP Awal' : `Bayar #${idx + 1}`));
          const pAmount = Number(p.amount ?? p.nominal ?? 0) || 0;
          this._wrap32(`${pDate} (${pMethod})`).forEach((l) => beforeQr.push(l));
          beforeQr.push(this._rowLR(`  ${pLabel}`, this._fmtRp(pAmount)));
        });

        beforeQr.push(sepDash);
        beforeQr.push(this._rowLR('Total Dibayar', this._fmtRp(paidAmount)));
        if (remaining > 0) beforeQr.push(this._rowLR('Sisa Tagihan', this._fmtRp(remaining)));
        beforeQr.push(this._rowLR('Status', isPaid ? 'LUNAS' : 'BELUM LUNAS'));
      }
      beforeQr.push(sepDash);
      this._centerLines32('Scan QR untuk cek status:').forEach((l) => beforeQr.push(l));

      const afterQr = [];
      this._centerLines32(orderId).forEach((l) => afterQr.push(l));
      afterQr.push('');
      this._centerLines32('Wajib bawa nota saat ambil.').forEach((l) => afterQr.push(l));
      this._centerLines32('Komplain maks. 1x24 jam.').forEach((l) => afterQr.push(l));
      this._centerLines32('Terima kasih telah mencuci di').forEach((l) => afterQr.push(l));
      this._centerLines32('tempat kami!').forEach((l) => afterQr.push(l));

      const tenant = this._getOutletCode(order);
      const trackUrl = (tenant && orderId)
        ? `https://app.loundra.web.id/?track=${encodeURIComponent(tenant)}/${encodeURIComponent(orderId)}`
        : (orderId
            ? `https://app.loundra.web.id/?track=${encodeURIComponent(orderId)}`
            : 'https://app.loundra.web.id/');

      return {
        beforeQr,
        afterQr,
        trackUrl,
        orderId
      };
    },

    buildReceiptText58mm(order, fallbackText = '') {
      const built = this._buildReceiptData(order, fallbackText);
      if (!built) return String(fallbackText || '');
      return [
        ...built.beforeQr,
        this._center32('[ QR CODE ]'),
        ...built.afterQr
      ].join('\n');
    },

    _makeEscPosBuilder() {
      const enc = new TextEncoder();
      const chunks = [];
      return {
        bytes(arr) { chunks.push(new Uint8Array(arr)); return this; },
        text(str) { chunks.push(enc.encode(String(str ?? ''))); return this; },
        line(str = '') { return this.text(String(str ?? '') + '\n'); },
        init() { return this.bytes([0x1B, 0x40]); },
        align(mode = 0) { return this.bytes([0x1B, 0x61, mode]); },
        qr(data, size = 5) {
          const payload = enc.encode(String(data ?? ''));
          if (!payload.length) return this;
          const len = payload.length + 3;
          const pL = len & 0xFF;
          const pH = (len >> 8) & 0xFF;
          this.align(1);
          this.bytes([0x1D, 0x28, 0x6B, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00]);
          this.bytes([0x1D, 0x28, 0x6B, 0x03, 0x00, 0x31, 0x43, size]);
          this.bytes([0x1D, 0x28, 0x6B, 0x03, 0x00, 0x31, 0x45, 0x31]);
          this.bytes([0x1D, 0x28, 0x6B, pL, pH, 0x31, 0x50, 0x30]);
          chunks.push(payload);
          this.bytes([0x1D, 0x28, 0x6B, 0x03, 0x00, 0x31, 0x51, 0x30]);
          this.bytes([0x0A]);
          this.align(0);
          return this;
        },
        toBase64() {
          const totalLen = chunks.reduce((s, c) => s + c.length, 0);
          const merged = new Uint8Array(totalLen);
          let offset = 0;
          chunks.forEach((c) => { merged.set(c, offset); offset += c.length; });
          let binary = '';
          for (let i = 0; i < merged.length; i++) binary += String.fromCharCode(merged[i]);
          return btoa(binary);
        }
      };
    },

    _getOutletCode(order = null) {
      return String(
        order?.tenant_id ||
        order?.tenant ||
        order?.outlet_code ||
        order?.outlet?.code ||
        order?.outlet?.slug ||
        this.tenantId ||
        this.user?.tenant_id ||
        this.user?.tenant ||
        this.user?.outlet_code ||
        this.settings?.tenant_id ||
        this.settings?.tenant ||
        this.settings?.outlet_code ||
        this.settings?.shop_code ||
        this.trackForm?.tenant ||
        ''
      ).trim().toLowerCase();
    },

    _buildTrackUrl(order) {
      const orderId = String(
        order?.invoice_number || order?.invoice_no || order?.order_id || order?.nota || ''
      ).trim();
      const tenant = this._getOutletCode(order);

      if (tenant && orderId) {
        return `${window.location.origin}/?track=${encodeURIComponent(tenant)}/${encodeURIComponent(orderId)}`;
      }
      if (orderId) {
        return `${window.location.origin}/?track=${encodeURIComponent(orderId)}`;
      }
      return `${window.location.origin}/`;
    },

    extractInvoiceFromScan(rawText) {
      const text = String(rawText || '').trim();
      if (!text) return '';

      try {
        const url = new URL(text);
        const trackVal = url.searchParams.get('track');
        if (trackVal) {
          const cleanTrack = trackVal.trim();
          const slashIdx = cleanTrack.indexOf('/');
          return slashIdx !== -1 ? cleanTrack.slice(slashIdx + 1).trim() : cleanTrack;
        }
        const targetKeys = ['orderid', 'order_id', 'nota', 'invoice', 'inv', 'order', 'code', 'no', 'id', 'q'];
        for (const [k, v] of url.searchParams.entries()) {
          if (targetKeys.includes(k.toLowerCase()) && v.trim()) {
            return v.trim();
          }
        }
      } catch (_) {}

      const invMatch = text.match(/INV[-_][A-Z0-9-]+/i);
      if (invMatch) return invMatch[0].toUpperCase();

      if (text.includes('/') && !/^INV\//i.test(text)) {
        const slashIdx = text.indexOf('/');
        const afterSlash = text.slice(slashIdx + 1).trim();
        if (afterSlash) return afterSlash;
      }

      if (text.includes('|')) {
        const parts = text.split('|').map((p) => p.trim()).filter(Boolean);
        return parts[parts.length - 1] || text;
      }

      return text;
    },

    _sendBase64ToRawBT(base64, message) {
      const link = document.createElement('a');
      link.href = `rawbt:base64,${base64}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      this.notify(message);
    },

    printViaRawBT(useNativeQr = true) {
      const isAndroid = /Android/i.test(navigator.userAgent);
      if (!isAndroid) {
        return this.notify('Cetak Bluetooth RawBT hanya berjalan di HP/Tablet Android. Gunakan Print Biasa di perangkat ini.', 'error');
      }

      try {
        const order = this.receiptModal?.order || null;
        const fallbackText = String(this.receiptModal?.rawText58mm || this.receiptModal?.text58mm || '');

        if (!order && !fallbackText) {
          return this.notify('Data struk belum tersedia.', 'error');
        }

        const b = this._makeEscPosBuilder().init().line('');
        if (!order) {
          b.text(fallbackText).line('').line('').line('');
          return this._sendBase64ToRawBT(b.toBase64(), 'Mengirim struk ke aplikasi RawBT...');
        }

        const built = this._buildReceiptData(order, fallbackText);
        built.beforeQr.forEach((l) => b.line(l));
        if (useNativeQr) b.qr(built.trackUrl, 5);
        else b.line(this._center32('[ QR CODE ]'));
        built.afterQr.forEach((l) => b.line(l));
        b.line('').line('').line('');

        this._sendBase64ToRawBT(b.toBase64(), 'Mengirim struk ke aplikasi RawBT...');
      } catch (err) {
        this.notify('Gagal mencetak struk: ' + (err?.message || err), 'error');
      }
    },

    printTagViaRawBT(bagCount = 1, customNote = '', useNativeQr = true) {
      const isAndroid = /Android/i.test(navigator.userAgent);
      if (!isAndroid) {
        return this.notify('Cetak Bluetooth RawBT hanya berjalan di HP/Tablet Android. Gunakan Print Biasa di perangkat ini.', 'error');
      }

      try {
        const order = this.receiptModal?.order || null;
        const text58mm = String(this.receiptModal?.rawText58mm || this.receiptModal?.text58mm || '');
        const parsed = this._extractFromText58mm(text58mm);
        const totalBags = Math.max(1, Math.min(20, parseInt(bagCount, 10) || 1));
        const inputNote = String(customNote || '').trim();

        let data = null;
        if (typeof window.buildOrderTagData === 'function') {
          try { data = window.buildOrderTagData(order, text58mm, totalBags, inputNote); } catch (_) { data = null; }
        }

        const fallbackItems = this._normalizeOrderItems(order);
        const items = Array.isArray(data?.items) && data.items.length
          ? data.items
              .filter((it) => it !== null && it !== undefined)
              .map((it, idx) => {
                if (typeof it !== 'object') {
                  return { name: String(it), qty: '', unit: '', pcs: fallbackItems[idx]?.pcs || '', qtyText: '' };
                }
                const rawName = String(it.name || it.service_name || 'Layanan Laundry').trim();
                const pcsMatch = rawName.match(/\s*\((\d+)\s*(?:pcs|pc|potong|ptg)\)\s*$/i);
                const cleanName = pcsMatch ? rawName.replace(pcsMatch[0], '').trim() : rawName;
                const pcs = this._firstValid(
                  it.pcs,
                  it.pieces,
                  it.piece_count,
                  it.qty_pcs,
                  it.jumlah_pcs,
                  pcsMatch ? pcsMatch[1] : '',
                  fallbackItems[idx]?.pcs
                );
                const qtyText = it.qtyText && String(it.qtyText).trim() !== '-' ? String(it.qtyText).trim() : '';
                return {
                  name: cleanName,
                  qty: it.qty ?? it.quantity ?? it.weight ?? '',
                  unit: String(it.unit || it.unit_label || '').trim(),
                  pcs,
                  qtyText
                };
              })
          : fallbackItems;

        const hasItemPcs = items.some((it) => this._parsePcs(it.pcs) > 0);
        const totalPcs = this._parsePcs(
          this._firstValid(
            order?.total_pcs,
            order?.pcs,
            order?.jumlah_pcs,
            order?.qty_pcs,
            order?.piece_count,
            order?.pcs_count,
            order?.total_pieces,
            parsed.pcs
          )
        );

        const outletName = this._firstValid(
          data?.outletName,
          order?.outlet_name,
          order?.store_name,
          this.outlet?.name,
          this.settings?.outlet_name,
          this.user?.outlet_name,
          parsed.outletName,
          'OUTLET LAUNDRY'
        ).toUpperCase();
        const orderId = this._firstValid(data?.orderId, order?.order_id, order?.invoice_no, order?.id, '-');
        const customerName = this._firstValid(data?.customerName, order?.customer_name, '-');
        const estLabel = this._fmtDateShort(
          this._firstValid(
            data?.estLabel,
            order?.estimated_done,
            order?.estimated_at,
            order?.est_done,
            order?.estimated_date,
            order?.est_date,
            order?.est,
            order?.estimasi,
            order?.estimasi_selesai,
            order?.due_date,
            order?.deadline,
            order?.finish_at,
            order?.target_done,
            order?.estimated_finish,
            parsed.est
          )
        );
        const createdLabel = this._fmtDateShort(
          this._firstValid(data?.createdLabel, order?.created_at, parsed.created)
        );
        const rackNumber = this._firstValid(data?.rackNumber, order?.rack_number, order?.rack, parsed.rack);
        const isExpress = data
          ? Boolean(data.isExpress)
          : Boolean(order?.is_express || /express|kilat/i.test(String(order?.service_speed || order?.priority || '')));
        const note = String(inputNote || data?.note || order?.note || order?.notes || '').trim();

        if (orderId === '-' && customerName === '-' && !items.length) {
          return this.notify('Data transaksi untuk nota tag belum tersedia.', 'error');
        }

        const sepEq = '================================';
        const sepDash = '--------------------------------';
        const b = this._makeEscPosBuilder().init().line('');

        for (let i = 1; i <= totalBags; i++) {
          if (i > 1) b.line(sepEq).line('');

          this._centerLines32(outletName).forEach((l) => b.line(l));
          this._centerLines32(`NOTA TAG (${i}/${totalBags})`).forEach((l) => b.line(l));
          this._centerLines32(isExpress ? '*** KILAT / EXPRESS ***' : '[ REGULER ]').forEach((l) => b.line(l));
          b.line(sepEq);

          this._kvLines('Nota', orderId).forEach((l) => b.line(l));
          this._kvLines('Est', estLabel).forEach((l) => b.line(l));
          this._kvLines('Masuk', createdLabel).forEach((l) => b.line(l));
          this._kvLines('Plg', customerName).forEach((l) => b.line(l));
          if (rackNumber) this._kvLines('Rak', rackNumber).forEach((l) => b.line(l));
          b.line(sepEq);

          b.line('RINCIAN CUCIAN:');
          if (items.length) {
            items.forEach((it) => {
              const qtyLabel = it.qtyText
                ? `${it.qtyText} `
                : (it.qty !== '' && it.qty !== null && it.qty !== undefined
                    ? `${String(it.qty).replace(',', '.')}${it.unit ? ' ' + it.unit : ''} `
                    : '');
              this._wrap32(`${qtyLabel}${it.name}`).forEach((l) => b.line(l));
              const pcsNum = this._parsePcs(it.pcs);
              if (pcsNum > 0) b.line(`Jumlah : ${pcsNum} pcs`);
            });
            if (!hasItemPcs && totalPcs > 0) b.line(`Jumlah : ${totalPcs} pcs`);
          } else {
            b.line('- Rincian item belum tercatat');
          }

          if (note) {
            this._wrap32(`Catatan: ${note}`).forEach((l) => b.line(l));
          }

          b.line(sepEq);
          b.line('[ ] Cuci [ ] Kering [ ] Setrika');
          b.line(sepEq);

          this._centerLines32('Scan update status:').forEach((l) => b.line(l));
          const tagPayload = `TAG:${orderId}`;
          if (useNativeQr) b.qr(tagPayload, 6);
          else b.line(this._center32('[ QR CODE ]'));
          this._centerLines32(tagPayload).forEach((l) => b.line(l));

          b.line(sepDash);
          this._centerLines32('Jepit di kantong luar').forEach((l) => b.line(l));
          b.line('').line('').line('');
        }

        this._sendBase64ToRawBT(b.toBase64(), `Mengirim ${totalBags} nota tag ke aplikasi RawBT...`);
      } catch (err) {
        this.notify('Gagal mencetak nota tag: ' + (err?.message || err), 'error');
      }
    },

    extractInvoiceFromScan(rawText) {
      const text = String(rawText || '').trim();
      if (!text) return '';

      try {
        const url = new URL(text);
        const keys = ['nota', 'invoice', 'inv', 'order', 'code', 'no', 'q'];
        for (const key of keys) {
          const val = url.searchParams.get(key);
          if (val && val.trim()) return val.trim();
        }
        const parts = url.pathname.split('/').filter(Boolean);
        const invPart = parts.find((p) => /^INV[-_]/i.test(p));
        if (invPart) return decodeURIComponent(invPart);
        if (parts.length > 0) return decodeURIComponent(parts[parts.length - 1]);
      } catch (_) {
        // Bukan URL, proses sebagai teks kode nota biasa
      }

      const invMatch = text.match(/INV[-_][A-Z0-9-]+/i);
      if (invMatch) return invMatch[0].toUpperCase();

      if (text.includes('|')) {
        const parts = text.split('|').map((p) => p.trim()).filter(Boolean);
        return parts[parts.length - 1] || text;
      }

      return text;
    },

    async openQrScanner() {
      this.qrScannerError = '';
      this.qrScannerStatus = 'Membuka kamera...';
      this._qrUsingFallback = false;
      this.qrScannerOpen = true;
      await this.$nextTick();

      if ('BarcodeDetector' in window && navigator.mediaDevices?.getUserMedia) {
        try {
          let formats = ['qr_code'];
          if (typeof window.BarcodeDetector.getSupportedFormats === 'function') {
            const supported = await window.BarcodeDetector.getSupportedFormats();
            formats = ['qr_code', 'code_128', 'code_39', 'ean_13'].filter((f) => supported.includes(f));
            if (formats.length === 0) formats = ['qr_code'];
          }

          const stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: 'environment' } },
            audio: false
          });

          if (!this.qrScannerOpen) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }

          this._qrStream = stream;
          const video = this.$refs.qrVideo;
          video.srcObject = stream;
          video.setAttribute('playsinline', true);
          await video.play();

          const detector = new window.BarcodeDetector({ formats });
          this.qrScannerStatus = 'Arahkan kamera ke QR nota tag atau struk';
          this._runNativeQrLoop(video, detector);
          return;
        } catch (err) {
          if (this._qrStream) {
            this._qrStream.getTracks().forEach((t) => t.stop());
            this._qrStream = null;
          }
          if (err?.name === 'NotAllowedError') {
            this.qrScannerStatus = '';
            this.qrScannerError = 'Izin kamera ditolak. Aktifkan izin kamera pada pengaturan situs browser.';
            return;
          }
          if (err?.name === 'NotFoundError') {
            this.qrScannerStatus = '';
            this.qrScannerError = 'Kamera belakang tidak ditemukan pada perangkat ini.';
            return;
          }
        }
      }

      if (typeof window.Html5Qrcode !== 'undefined') {
        try {
          this._qrUsingFallback = true;
          await this.$nextTick();
          this._qrInstance = new window.Html5Qrcode('qr-reader-fallback');
          await this._qrInstance.start(
            { facingMode: 'environment' },
            { fps: 10, qrbox: { width: 220, height: 220 } },
            (decodedText) => this.onQrScanned(decodedText),
            () => {}
          );
          if (!this.qrScannerOpen) {
            await this.closeQrScanner();
            return;
          }
          this.qrScannerStatus = 'Arahkan kamera ke QR nota tag atau struk';
          return;
        } catch (_) {
          this.qrScannerStatus = '';
          this.qrScannerError = 'Gagal membuka kamera. Pastikan halaman diakses melalui HTTPS dan izin kamera aktif.';
          return;
        }
      }

      this.qrScannerStatus = '';
      this.qrScannerError = 'Browser ini belum mendukung pemindai QR bawaan. Gunakan Chrome Android atau tambahkan pustaka html5-qrcode.';
    },

    _runNativeQrLoop(video, detector) {
      if (!this.qrScannerOpen || !this._qrStream) return;

      const scanFrame = async () => {
        if (!this.qrScannerOpen || !this._qrStream) return;
        try {
          if (video.readyState >= 2) {
            const codes = await detector.detect(video);
            if (codes && codes.length > 0 && codes[0].rawValue) {
              this.onQrScanned(codes[0].rawValue);
              return;
            }
          }
        } catch (_) {}
        this._qrRafId = requestAnimationFrame(scanFrame);
      };

      this._qrRafId = requestAnimationFrame(scanFrame);
    },

    async onQrScanned(rawText) {
      if (!this.qrScannerOpen) return;
      const code = this.extractInvoiceFromScan(rawText);
      if (!code) return;

      if (navigator.vibrate) navigator.vibrate(80);
      await this.closeQrScanner();

      // Ganti "this.orderSearch" dengan nama properti x-model kotak cari di tab Antrean Anda
      this.orderSearch = code;
      // Jika pencarian mengambil data dari server, aktifkan pemanggilan fungsi ambil antrean Anda:
      // await this.fetchOrders();
    },

    async closeQrScanner() {
      this.qrScannerOpen = false;
      this.qrScannerStatus = '';
      this.qrScannerError = '';

      if (this._qrRafId !== null) {
        cancelAnimationFrame(this._qrRafId);
        this._qrRafId = null;
      }

      if (this._qrStream) {
        this._qrStream.getTracks().forEach((t) => t.stop());
        this._qrStream = null;
      }

      const video = this.$refs.qrVideo;
      if (video) video.srcObject = null;

      if (this._qrInstance) {
        const instance = this._qrInstance;
        this._qrInstance = null;
        try {
          if (instance.isScanning) await instance.stop();
        } catch (_) {}
        try {
          instance.clear();
        } catch (_) {}
      }
    },

    sendWhatsAppReceipt(order) {
      if (!order) return;
      const waPhone = String(order.customer_wa || '').replace(/\D/g, '').replace(/^0/, '62');
      if (!waPhone) {
        this.notify('Nomor WhatsApp pelanggan belum tersedia', 'error');
        return;
      }
    
      const items = (order.items || [])
        .map((i) => `• ${i.name} (${i.qty} ${i.unit}) = Rp${this.formatNum(i.total)}`)
        .join('\n');
    
      const grandTotal = Number(order.grand_total) || 0;
      const paidAmount = Number(order.paid_amount) || 0;
      const sisa = Math.max(0, grandTotal - paidAmount);
      const trackUrl = `${window.location.origin}/?track=${this.tenantId}/${order.order_id}`;
    
      const validPayments = this.validOrderPayments(order);
      const paymentLines = validPayments.length > 0
        ? validPayments.map(
            (p) => `• ${p.paid_at_label} | ${p.label} (${p.payment_method}): Rp${this.formatNum(p.amount)}`
          )
        : ['• Belum ada pembayaran'];
    
      const methodSummary = this.paymentMethodSummaryText(order);
      const hasMixedMethods = methodSummary.includes('+');
      const statusLabel = String(
        order.payment_status || (paidAmount >= grandTotal && grandTotal > 0 ? 'LUNAS' : paidAmount > 0 ? 'DP' : 'BELUM_LUNAS')
      ).replace('_', ' ');
    
      const msgLines = [
        `*NOTA DIGITAL - ${this.settings.shop_name || 'LAUNDRY'}*`,
        `No. Nota: *${order.order_id}*`,
        `Pelanggan: ${order.customer_name}`,
        `Status Cucian: *${String(order.laundry_status).replace('_', ' ')}*`,
        order.rack_number ? `Lokasi Rak: *${order.rack_number}*` : null,
        `Estimasi Selesai: ${this.formatDate(order.est_done_at)}`,
        ``,
        `*Rincian Layanan:*`,
        items,
        ``,
        Number(order.discount) > 0
          ? `Diskon${order.promo_code ? ' (' + order.promo_code + ')' : ''}: -Rp${this.formatNum(order.discount)}`
          : null,
        `Total: *Rp${this.formatNum(grandTotal)}*`,
        ``,
        `*Rincian Pembayaran:*`,
        ...paymentLines,
        hasMixedMethods ? `Ringkasan Metode: ${methodSummary}` : null,
        `Total Dibayar: *Rp${this.formatNum(paidAmount)}*`,
        `Status Bayar: *${statusLabel}*${sisa > 0 ? ` (Sisa: Rp${this.formatNum(sisa)})` : ''}`,
        ``,
        `Pantau progres & foto cucian Anda di link berikut:`,
        trackUrl,
        ``,
        `Terima kasih telah mempercayakan cucian Anda kepada kami!`
      ].filter((v) => v !== null).join('\n');
    
      const waUrl = `https://wa.me/${waPhone}?text=${encodeURIComponent(msgLines)}`;
      window.open(waUrl, '_blank', 'noopener');
    },

    // --- PENGELUARAN ---
    async submitExpense() {
      if (!this.expenseForm.description || Number(this.expenseForm.amount) <= 0) {
        return this.notify('Isi keterangan dan nominal pengeluaran', 'error');
      }
      const expPayload = {
        category: this.expenseForm.category,
        description: this.expenseForm.description,
        amount: Number(this.expenseForm.amount)
      };

      if (!navigator.onLine) {
        this.enqueueOutboxAction({ type: 'CREATE_EXPENSE', payload: expPayload });
        this.expenseForm.description = '';
        this.expenseForm.amount = '';
        this.notify('Pengeluaran disimpan offline (akan sinkron saat online)');
        return;
      }

      this.loading = true;
      try {
        await this.apiFetch('/api/expenses', {
          method: 'POST',
          body: JSON.stringify(expPayload)
        });
        this.expenseForm.description = '';
        this.expenseForm.amount = '';
        this.notify('Pengeluaran berhasil dicatat');
      } catch (err) {
        if (this.isNetworkFailure(err)) {
          this.enqueueOutboxAction({ type: 'CREATE_EXPENSE', payload: expPayload });
          this.expenseForm.description = '';
          this.expenseForm.amount = '';
          this.notify('Pengeluaran disimpan offline (akan sinkron saat online)');
        } else {
          this.notify(err.message, 'error');
        }
      } finally {
        this.loading = false;
      }
    },

    // --- MULTI-OUTLET: PINDAH CABANG & SALIN MASTER ---
    get otherBranches() {
      return (this.accessibleTenants || []).filter((t) => t.tenant_id !== this.tenantId);
    },

    async refreshAccessibleTenants() {
      try {
        const list = await this.apiFetch('/api/auth/tenants');
        if (Array.isArray(list) && list.length > 0) {
          this.accessibleTenants = list;
          localStorage.setItem('lndry_accessible_tenants', JSON.stringify(list));
        }
      } catch {}
    },

    async switchBranch(newTenantId) {
      const targetId = String(newTenantId || '').trim().toLowerCase();
      if (!targetId || targetId === this.tenantId) return;

      if (this.pos.cart.length > 0 && !confirm('Keranjang kasir saat ini akan dikosongkan saat berpindah cabang. Lanjutkan?')) {
        return;
      }

      const pendingCount = this.outboxQueue.length;
      this.tenantId = targetId;
      localStorage.setItem('lndry_tenant_id', targetId);

      // Reset state sementara agar data antar cabang tidak tercampur
      this.pos.cart = [];
      this.pos.selectedServiceId = '';
      this.pos.discount_input = 0;
      this.pos.promo_code_input = '';
      this.pos.applied_promo = null;
      this.pos.paid_amount = 0;
      this.customers = [];
      this.reportData = null;
      this.reportBranchFilter = 'current';
      this.reportScope = 'current';
      this.orders = [];
      this.services = [];
      this.promos = [];

      this.loadOutboxFromStorage();
      await this.bootstrapData();

      if (this.isOnline && this.outboxQueue.length > 0) {
        this.syncOutbox();
      }
      if (this.view === 'report' && this.user?.role === 'OWNER') {
        await this.loadReport();
      }

      const targetInfo = this.accessibleTenants.find((t) => t.tenant_id === targetId);
      const label = targetInfo ? targetInfo.shop_name : targetId;
      this.notify(
        pendingCount > 0
          ? `Berpindah ke ${label} (${pendingCount} data offline cabang lama tetap tersimpan aman)`
          : `Berpindah ke cabang: ${label}`
      );
    },

    async cloneMasterToBranches() {
      if (!this.cloneForm.copy_services && !this.cloneForm.copy_promos) {
        return this.notify('Pilih layanan dan/atau promo yang ingin disalin', 'error');
      }
      if (!confirm('Salin layanan/promo yang belum ada ke cabang tujuan? Data yang sudah sama tidak akan ditimpa.')) return;

      this.loading = true;
      try {
        const res = await this.apiFetch('/api/owner/clone-master', {
          method: 'POST',
          body: JSON.stringify(this.cloneForm)
        });
        this.notify(
          `Selesai: ${res.services_copied} layanan & ${res.promos_copied} promo disalin ke ${res.target_count} cabang`
        );
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    // --- LAPORAN OWNER, GRAFIK, PDF & EXCEL ---
    setQuickReportRange(preset) {
      const now = new Date();
      if (preset === 'this_month') {
        this.reportFilter.start_date = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
        this.reportFilter.end_date = now.toISOString().slice(0, 10);
      } else if (preset === 'last_month') {
        const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const last = new Date(now.getFullYear(), now.getMonth(), 0);
        this.reportFilter.start_date = first.toISOString().slice(0, 10);
        this.reportFilter.end_date = last.toISOString().slice(0, 10);
      } else if (preset === 'last_7_days') {
        const start = new Date(now.getTime() - 6 * 86400000);
        this.reportFilter.start_date = start.toISOString().slice(0, 10);
        this.reportFilter.end_date = now.toISOString().slice(0, 10);
      }
      this.loadReport();
    },

    calcGrowthPct(current, previous) {
      const cur = Number(current) || 0;
      const prev = Number(previous) || 0;
      if (prev === 0 && cur === 0) return { label: '0,0%', isUp: true, neutral: true };
      if (prev === 0) return { label: '+100%', isUp: true, neutral: false };
      const pct = ((cur - prev) / Math.abs(prev)) * 100;
      const sign = pct >= 0 ? '+' : '';
      return {
        label: `${sign}${pct.toFixed(1).replace('.', ',')}%`,
        isUp: pct >= 0,
        neutral: pct === 0
      };
    },

    formatRupiahSigned(val) {
      const n = Number(val) || 0;
      return n < 0 ? `- Rp ${this.formatNum(Math.abs(n))}` : `Rp ${this.formatNum(n)}`;
    },
    
    formatShortRupiah(val) {
      const n = Math.abs(Number(val) || 0);
      if (n >= 1000000) return `Rp ${(n / 1000000).toFixed(1).replace('.', ',')}jt`;
      if (n >= 1000) return `Rp ${Math.round(n / 1000)}rb`;
      return `Rp ${this.formatNum(n)}`;
    },
    
    getReportGrowthBadge(curr, prev) {
      const c = Number(curr) || 0;
      const p = Number(prev) || 0;
      if (p === 0) {
        if (c > 0) return { text: 'Baru', cls: 'bg-teal-50 text-[#0D9488]' };
        if (c < 0) return { text: '▼ Rugi', cls: 'bg-red-50 text-[#DC2626]' };
        return { text: 'Tetap', cls: 'bg-slate-100 text-slate-600' };
      }
      const g = this.calcGrowthPct(c, p);
      return {
        text: `${g.isUp ? '▲ ' : '▼ '}${g.label}`,
        cls: g.isUp ? 'bg-teal-50 text-[#0D9488]' : 'bg-red-50 text-[#DC2626]'
      };
    },
    
    getReportOpexEntries() {
      const palette = ['#5B21B6', '#0D9488', '#7C3AED', '#64748B', '#0F766E', '#94A3B8'];
      const buckets = this.reportData?.income_statement?.opex_buckets || {};
      let entries = Object.entries(buckets).map(([label, amount]) => ({
        label,
        amount: Number(amount) || 0
      }));
    
      if (entries.length === 0 && Array.isArray(this.reportData?.expense_items)) {
        const grouped = {};
        for (const exp of this.reportData.expense_items) {
          const key = exp.category || 'Lainnya';
          grouped[key] = (grouped[key] || 0) + (Number(exp.amount) || 0);
        }
        entries = Object.entries(grouped).map(([label, amount]) => ({ label, amount }));
      }
    
      const total = entries.reduce((sum, e) => sum + e.amount, 0);
      return entries
        .sort((a, b) => b.amount - a.amount)
        .map((e, idx) => {
          const pct = total > 0 ? (e.amount / total) * 100 : 0;
          return {
            ...e,
            pct,
            pctLabel: `${pct.toFixed(1).replace('.', ',')}%`,
            color: palette[idx % palette.length]
          };
        });
    },
    
    getReportScopeLabel() {
      if (this.reportBranchFilter === 'all' || this.reportData?.scope === 'all') {
        return `Semua Cabang (${this.accessibleTenants.length || this.reportData?.branch_count || 0} Outlet)`;
      }
      return this.reportData?.selected_branch_name || this.settings?.shop_name || this.tenantId;
    },
    
    isReportScopeDifferentFromActive() {
      const selected = this.reportBranchFilter === 'current' ? this.tenantId : this.reportBranchFilter;
      return Boolean(selected && this.tenantId && selected !== this.tenantId);
    },
    
    getReportScopeNote() {
      const activeName = this.settings?.shop_name || this.tenantId;
      if (this.reportBranchFilter === 'all' || this.reportData?.scope === 'all') {
        const count = this.accessibleTenants.length || this.reportData?.branch_count || 0;
        return `Sedang melihat gabungan ${count} cabang (outlet aktif: ${activeName})`;
      }
      return `Sedang melihat cabang ${this.getReportScopeLabel()} (outlet aktif: ${activeName})`;
    },
    
    getUnpaidOrdersForReport() {
      const source = Array.isArray(this.reportData?.raw_orders)
        ? this.reportData.raw_orders
        : (this.orders || []);

      return source.filter((o) => {
        const sisa = (Number(o.grand_total) || 0) - (Number(o.paid_amount) || 0);
        return o.payment_status !== 'LUNAS' && sisa > 0;
      });
    },
    
    setQuickReportRangeWithPreset(preset) {
      this.reportActivePreset = preset;
      this.setQuickReportRange(preset);
    },

    filterReportByBranch(branchId) {
      this.reportBranchFilter = branchId || 'all';
      this.loadReport();
    },

    async loadReport() {
      this.loading = true;
      try {
        const selected = this.reportBranchFilter || 'current';
        const resolvedBranch = selected === 'current' ? this.tenantId : selected;
        const scope = resolvedBranch === 'all' ? 'all' : 'current';
        this.reportScope = scope;

        const q = `start_date=${this.reportFilter.start_date}&end_date=${this.reportFilter.end_date}&scope=${scope}&branch_id=${encodeURIComponent(resolvedBranch)}`; this.reportData = await this.apiFetch(`/api/report?${q}`);
        this.$nextTick(() => {
          setTimeout(() => this.renderReportCharts(), 60);
        });
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    initInstallPrompt() {
      this.isStandaloneApp =
        window.matchMedia('(display-mode: standalone)').matches ||
        window.navigator.standalone === true;
    
      const ua = navigator.userAgent || '';
      this.isInAppBrowser = /FBAN|FBAV|Instagram|WhatsApp|Line|MicroMessenger|; wv\)/i.test(ua);
    
      const dismissed = localStorage.getItem('loundra_hide_install_banner') === '1';
      if (!this.isStandaloneApp && !dismissed) {
        this.showInstallBanner = true;
      }
    
      window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        this.deferredInstallPrompt = e;
        if (!this.isStandaloneApp && localStorage.getItem('loundra_hide_install_banner') !== '1') {
          this.showInstallBanner = true;
        }
      });
    
      window.addEventListener('appinstalled', () => {
        this.deferredInstallPrompt = null;
        this.isStandaloneApp = true;
        this.showInstallBanner = false;
        this.showInstallGuide = false;
        localStorage.setItem('loundra_hide_install_banner', '1');
      });
    },
    
    async triggerInstallApp() {
      if (!this.deferredInstallPrompt) {
        this.showInstallGuide = true;
        return;
      }
      this.deferredInstallPrompt.prompt();
      const { outcome } = await this.deferredInstallPrompt.userChoice;
      this.deferredInstallPrompt = null;
      if (outcome === 'accepted') {
        this.showInstallBanner = false;
        this.showInstallGuide = false;
        localStorage.setItem('loundra_hide_install_banner', '1');
      } else {
        this.showInstallGuide = true;
      }
    },
    
    dismissInstallBanner() {
      this.showInstallBanner = false;
      localStorage.setItem('loundra_hide_install_banner', '1');
    },

    getAggregatedTrend() {
      const daily = this.reportData?.trend_daily || [];
      if (this.reportTrendMode === 'daily') {
        return daily.map((d) => {
          const dt = new Date(`${d.date}T00:00:00`);
          return {
            label: dt.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' }),
            revenue: d.revenue,
            expense: d.expense
          };
        });
      }

      const grouped = {};
      for (const d of daily) {
        const dt = new Date(`${d.date}T00:00:00`);
        let key = '';
        if (this.reportTrendMode === 'weekly') {
          const weekNum = Math.ceil(dt.getDate() / 7);
          const mon = dt.toLocaleDateString('id-ID', { month: 'short' });
          key = `Mgg ${weekNum} ${mon}`;
        } else {
          key = dt.toLocaleDateString('id-ID', { month: 'short', year: 'numeric' });
        }
        if (!grouped[key]) grouped[key] = { label: key, revenue: 0, expense: 0 };
        grouped[key].revenue += d.revenue;
        grouped[key].expense += d.expense;
      }
      return Object.values(grouped);
    },

    renderReportCharts() {
      if (!this.reportData || this.view !== 'report' || this.reportSubTab !== 'summary') return;
    
      // 1. GRAFIK BATANG TREN OMZET VS BIAYA
      const trendCanvas = document.getElementById('reportTrendChart');
      if (trendCanvas) {
        if (_reportTrendChart) {
          _reportTrendChart.destroy();
          _reportTrendChart = null;
        }
    
        const bulanPendek = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
        const rawTrend = Array.isArray(this.reportData.trend_daily) ? this.reportData.trend_daily : [];
        const bucketMap = new Map();

        for (const row of rawTrend) {
          const dateStr = String(row?.date || '').slice(0, 10);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) continue;

          const [y, m, d] = dateStr.split('-').map(Number);
          let key = dateStr;
          let label = `${d} ${bulanPendek[m - 1]}`;

          if (this.reportTrendMode === 'weekly') {
            const dt = new Date(y, m - 1, d);
            const day = dt.getDay();
            const diffToMonday = day === 0 ? -6 : 1 - day;
            dt.setDate(dt.getDate() + diffToMonday);
            const wy = dt.getFullYear();
            const wm = dt.getMonth() + 1;
            const wd = dt.getDate();
            key = `${wy}-${String(wm).padStart(2, '0')}-${String(wd).padStart(2, '0')}`;
            label = `Mgg ${wd} ${bulanPendek[wm - 1]}`;
          } else if (this.reportTrendMode === 'monthly') {
            key = `${y}-${String(m).padStart(2, '0')}`;
            label = `${bulanPendek[m - 1]} ${y}`;
          }

          if (!bucketMap.has(key)) {
            bucketMap.set(key, { label, revenue: 0, expense: 0 });
          }
          const bucket = bucketMap.get(key);
          bucket.revenue += Number(row.revenue) || 0;
          bucket.expense += Number(row.expense) || 0;
        }

        const sortedBuckets = Array.from(bucketMap.entries())
          .sort((a, b) => a[0].localeCompare(b[0]))
          .map(([, val]) => val);

        const labels = sortedBuckets.map((b) => b.label);
        const revenues = sortedBuckets.map((b) => b.revenue);
        const expenses = sortedBuckets.map((b) => b.expense);
    
        _reportTrendChart = new Chart(trendCanvas.getContext('2d'), {
          type: 'bar',
          data: {
            labels,
            datasets: [
              {
                label: 'Omzet',
                data: revenues,
                backgroundColor: '#5B21B6',
                borderRadius: 6,
                maxBarThickness: 28
              },
              {
                label: 'Biaya',
                data: expenses,
                backgroundColor: '#94A3B8',
                borderRadius: 6,
                maxBarThickness: 28
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
              legend: {
                display: true,
                position: 'bottom',
                labels: {
                  usePointStyle: true,
                  boxWidth: 8,
                  padding: 14,
                  color: '#475569',
                  font: { size: 11 }
                }
              },
              tooltip: {
                callbacks: {
                  label: (ctx) => `${ctx.dataset.label}: ${this.formatRupiahSigned(ctx.parsed.y)}`
                }
              }
            },
            scales: {
              x: {
                grid: { display: false },
                ticks: { color: '#64748B', font: { size: 10 } }
              },
              y: {
                beginAtZero: true,
                grid: { color: '#F1F5F9' },
                ticks: {
                  color: '#64748B',
                  font: { size: 10 },
                  callback: (val) => this.formatShortRupiah(val)
                }
              }
            }
          }
        });
      }
    
      // 2. GRAFIK DONAT ALOKASI BIAYA OPERASIONAL
      const pieCanvas = document.getElementById('reportExpensePieChart');
      if (pieCanvas) {
        if (_reportExpensePieChart) {
          _reportExpensePieChart.destroy();
          _reportExpensePieChart = null;
        }
    
        const entries = this.getReportOpexEntries();
        const hasValue = entries.some((e) => e.amount > 0);
    
        _reportExpensePieChart = new Chart(pieCanvas.getContext('2d'), {
          type: 'doughnut',
          data: hasValue
            ? {
                labels: entries.map((e) => e.label),
                datasets: [
                  {
                    data: entries.map((e) => e.amount),
                    backgroundColor: entries.map((e) => e.color),
                    borderWidth: 2,
                    borderColor: '#FFFFFF'
                  }
                ]
              }
            : {
                labels: ['Belum ada biaya'],
                datasets: [
                  {
                    data: [1],
                    backgroundColor: ['#E2E8F0'],
                    borderWidth: 0
                  }
                ]
              },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '70%',
            plugins: {
              legend: { display: false },
              tooltip: {
                enabled: hasValue,
                callbacks: {
                  label: (ctx) => {
                    const item = entries[ctx.dataIndex];
                    return item
                      ? `${item.label}: ${this.formatRupiahSigned(item.amount)} (${item.pctLabel})`
                      : '';
                  }
                }
              }
            }
          }
        });
      }
    },

    downloadReportPDF() {
      if (!this.reportData || !window.jspdf) {
        return this.notify('Library PDF belum siap, muat ulang halaman', 'error');
      }

      const { jsPDF } = window.jspdf;
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const rd = this.reportData;
      const isAll = rd.scope === 'all' || rd.selected_branch === 'all';
      const branchLabel = rd.selected_branch_name || this.settings.shop_name || this.tenantId;
      const shopName = isAll
        ? `${(this.settings.shop_name || 'LAUNDRYPOS').toUpperCase()} — KONSOLIDASI ${rd.branch_count} CABANG`
        : String(branchLabel).toUpperCase();
      const shopAddr = this.settings.shop_address || 'Alamat Outlet Belum Diatur';
      const shopWa = this.settings.shop_wa ? `WhatsApp: ${this.settings.shop_wa}` : '';
      const periodText = `${this.reportFilter.start_date} s/d ${this.reportFilter.end_date}`;

      // 1. KOP SURAT A4
      doc.setFillColor(91, 33, 182);
      doc.rect(14, 12, 182, 2.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(15);
      doc.setTextColor(30, 41, 59);
      doc.text(shopName, 105, 21, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text(`${shopAddr}${shopWa ? ' | ' + shopWa : ''}`, 105, 26.5, { align: 'center' });

      doc.setDrawColor(91, 33, 182);
      doc.setLineWidth(0.7);
      doc.line(14, 30, 196, 30);
      doc.setLineWidth(0.2);
      doc.line(14, 31.2, 196, 31.2);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(15, 23, 42);
      doc.text('LAPORAN KEUANGAN & ARUS KAS OUTLET', 105, 38, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(71, 85, 105);
      const outletInfo = isAll
        ? `Cakupan: ${rd.branch_count} Cabang`
        : `Kode Outlet: ${rd.selected_branch || this.tenantId}`;
      doc.text(`Periode Laporan: ${periodText}   |   ${outletInfo}`, 105, 43, { align: 'center' });

      const rp = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');
      const revCat = rd.income_statement?.revenue_by_category || {};
      const opex = rd.income_statement?.opex_buckets || {};
      const cf = rd.cash_flow || {};

      // 2. TABEL LAPORAN LABA RUGI (ZEBRA STRIPING)
      doc.autoTable({
        startY: 48,
        head: [['I. LAPORAN LABA RUGI (INCOME STATEMENT)', 'NOMINAL']],
        body: [
          [{ content: 'Pendapatan Usaha', styles: { fontStyle: 'bold', fillColor: [243, 232, 255] } }, { content: '', styles: { fillColor: [243, 232, 255] } }],
          ['   Pendapatan Layanan Kiloan', rp(revCat.Kiloan)],
          ['   Pendapatan Layanan Satuan', rp(revCat.Satuan)],
          ['   Pendapatan Layanan Express', rp(revCat.Express)],
          ['   Pendapatan Layanan Lainnya', rp(revCat.Lainnya)],
          ['   Potongan Diskon Pelanggan', `- ${rp(rd.summary.total_discount)}`],
          [{ content: 'Total Pendapatan Bersih', styles: { fontStyle: 'bold' } }, { content: rp(rd.summary.gross_revenue), styles: { fontStyle: 'bold' } }],
          [{ content: 'Beban Operasional', styles: { fontStyle: 'bold', fillColor: [243, 232, 255] } }, { content: '', styles: { fillColor: [243, 232, 255] } }],
          ['   Beban Gaji & Konsumsi Karyawan', rp(opex['Gaji & Karyawan'])],
          ['   Beban Listrik, Gas & Air', rp(opex['Listrik & Air'])],
          ['   Beban Detergen & Bahan Baku', rp(opex['Detergen & Bahan Baku'])],
          ['   Beban MDR Payment Gateway (Midtrans)', rp(opex['MDR Gateway (Midtrans)'])],
          ['   Beban Kemasan & Perawatan Mesin', rp(opex['Kemasan & Perawatan'])],
          ['   Beban Operasional Lainnya', rp(opex['Operasional Lainnya'])],
          [{ content: 'Total Beban Operasional', styles: { fontStyle: 'bold' } }, { content: `(${rp(rd.summary.total_expenses)})`, styles: { fontStyle: 'bold', textColor: [225, 29, 72] } }],
          [{ content: 'LABA / RUGI BERSIH USAHA', styles: { fontStyle: 'bold', fillColor: [237, 233, 254], textColor: [91, 33, 182] } }, { content: rp(rd.summary.net_profit), styles: { fontStyle: 'bold', fillColor: [237, 233, 254], textColor: [13, 148, 136] } }]
        ],
        theme: 'striped',
        headStyles: { fillColor: [91, 33, 182], textColor: 255, fontSize: 9.5 },
        bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles: { 1: { halign: 'right', cellWidth: 52 } },
        margin: { left: 14, right: 14 }
      });

      // 3. TABEL LAPORAN ARUS KAS (CASH FLOW)
      doc.autoTable({
        startY: doc.lastAutoTable.finalY + 6,
        head: [['II. LAPORAN ARUS KAS (CASH FLOW)', 'NOMINAL']],
        body: [
          ['Kas Fisik di Laci (Cash on Hand - Pembayaran Tunai)', rp(cf.cash_on_hand)],
          ['Dana Digital di Rekening / Gateway (Cash in Bank / Midtrans)', rp(cf.cash_in_bank)],
          ['Piutang Pelanggan Belum Lunas (Belum Masuk Kas)', rp(rd.summary.receivables)],
          [{ content: 'Total Arus Kas Masuk', styles: { fontStyle: 'bold' } }, { content: rp(cf.total_cash_in), styles: { fontStyle: 'bold', textColor: [13, 148, 136] } }],
          ['Total Arus Kas Keluar (Biaya Operasional)', `(${rp(cf.total_cash_out)})`],
          [{ content: 'SALDO ARUS KAS BERSIH PERIODE INI', styles: { fontStyle: 'bold', fillColor: [240, 253, 250] } }, { content: rp(cf.net_cash_flow), styles: { fontStyle: 'bold', fillColor: [240, 253, 250], textColor: [13, 148, 136] } }]
        ],
        theme: 'striped',
        headStyles: { fillColor: [13, 148, 136], textColor: 255, fontSize: 9.5 },
        bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles: { 1: { halign: 'right', cellWidth: 52 } },
        margin: { left: 14, right: 14 }
      });

      if (isAll && Array.isArray(rd.branch_breakdown) && rd.branch_breakdown.length > 1) {
        doc.autoTable({
          startY: doc.lastAutoTable.finalY + 6,
          head: [['PERFORMA PER CABANG', 'Order', 'Pendapatan', 'Biaya', 'Laba Bersih']],
          body: rd.branch_breakdown.map((b) => [
            `${b.shop_name} (${b.tenant_id})`,
            b.total_orders,
            rp(b.gross_revenue),
            rp(b.total_expenses),
            rp(b.net_profit)
          ]),
          theme: 'striped',
          headStyles: { fillColor: [51, 65, 85], textColor: 255, fontSize: 8.5 },
          bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          columnStyles: { 1: { halign: 'center' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } },
          margin: { left: 14, right: 14 }
        });
      }

      // 4. TABEL RINCIAN PENGELUARAN
      const expRows = (rd.expense_items || []).map((e, i) => [
        i + 1,
        this.formatDate(e.created_at),
        e.category,
        e.description,
        rp(e.amount)
      ]);

      if (expRows.length > 0) {
        doc.autoTable({
          startY: doc.lastAutoTable.finalY + 6,
          head: [['No', 'Tanggal', 'Kategori', 'Keterangan Pengeluaran', 'Nominal']],
          body: expRows,
          theme: 'striped',
          headStyles: { fillColor: [71, 85, 105], textColor: 255, fontSize: 8.5 },
          bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          columnStyles: {
            0: { cellWidth: 10, halign: 'center' },
            1: { cellWidth: 28 },
            2: { cellWidth: 42 },
            4: { cellWidth: 32, halign: 'right' }
          },
          margin: { left: 14, right: 14 }
        });
      }

      // 5. BLOK TANDA TANGAN
      let signY = doc.lastAutoTable.finalY + 12;
      if (signY > 245) {
        doc.addPage();
        signY = 24;
      }

      const printDate = new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(51, 65, 85);
      doc.text(`Dicetak pada: ${printDate}`, 196, signY, { align: 'right' });

      const boxY = signY + 7;
      doc.text('Dibuat Oleh,', 45, boxY, { align: 'center' });
      doc.text('Mengetahui / Disetujui,', 155, boxY, { align: 'center' });

      doc.setDrawColor(148, 163, 184);
      doc.line(20, boxY + 22, 70, boxY + 22);
      doc.line(130, boxY + 22, 180, boxY + 22);

      doc.setFont('helvetica', 'bold');
      doc.text(this.user?.full_name || 'Admin Outlet', 45, boxY + 27, { align: 'center' });
      doc.text('Pemilik Outlet', 155, boxY + 27, { align: 'center' });

      doc.save(`Laporan-Keuangan-${this.tenantId}-${this.reportFilter.start_date}_sd_${this.reportFilter.end_date}.pdf`);
      this.notify('File PDF Laporan Keuangan berhasil diunduh');
    },

    exportReportExcel() {
      if (!this.reportData || typeof XLSX === 'undefined') {
        return this.notify('Library Excel belum siap, muat ulang halaman', 'error');
      }

      const rd = this.reportData;
      const branchLabel = rd.selected_branch_name || this.settings.shop_name || this.tenantId;
      const fileTag = rd.selected_branch === 'all' ? 'SEMUA-CABANG' : (rd.selected_branch || this.tenantId);
      const revCat = rd.income_statement?.revenue_by_category || {};
      const opex = rd.income_statement?.opex_buckets || {};
      const cf = rd.cash_flow || {};

      // Sheet 1: Ringkasan Laba Rugi & Arus Kas
      const summarySheetData = [
        ['LAPORAN KEUANGAN OUTLET', branchLabel],
        ['Periode', `${this.reportFilter.start_date} s/d ${this.reportFilter.end_date}`],
        [],
        ['LAPORAN LABA RUGI', 'NOMINAL (RP)'],
        ['Pendapatan Layanan Kiloan', revCat.Kiloan || 0],
        ['Pendapatan Layanan Satuan', revCat.Satuan || 0],
        ['Pendapatan Layanan Express', revCat.Express || 0],
        ['Pendapatan Layanan Lainnya', revCat.Lainnya || 0],
        ['Potongan Diskon', -(rd.summary.total_discount || 0)],
        ['Total Pendapatan Bersih', rd.summary.gross_revenue || 0],
        ['Beban Gaji & Karyawan', opex['Gaji & Karyawan'] || 0],
        ['Beban Listrik & Air', opex['Listrik & Air'] || 0],
        ['Beban Detergen & Bahan Baku', opex['Detergen & Bahan Baku'] || 0],
        ['Beban MDR Gateway (Midtrans)', opex['MDR Gateway (Midtrans)'] || 0],
        ['Beban Kemasan & Perawatan', opex['Kemasan & Perawatan'] || 0],
        ['Beban Operasional Lainnya', opex['Operasional Lainnya'] || 0],
        ['Total Beban Operasional', rd.summary.total_expenses || 0],
        ['Laba / Rugi Bersih Usaha', rd.summary.net_profit || 0],
        [],
        ['LAPORAN ARUS KAS', 'NOMINAL (RP)'],
        ['Kas Fisik di Laci (Cash on Hand)', cf.cash_on_hand || 0],
        ['Dana Digital Rekening / Midtrans (Cash in Bank)', cf.cash_in_bank || 0],
        ['Piutang Belum Lunas', rd.summary.receivables || 0],
        ['Total Kas Masuk', cf.total_cash_in || 0],
        ['Total Kas Keluar', cf.total_cash_out || 0],
        ['Arus Kas Bersih', cf.net_cash_flow || 0]
      ];

      // Sheet 2: Raw Data Transaksi Order
      const orderRows = (rd.raw_orders || []).map((o) => ({
        'No. Nota': o.order_id,
        'Waktu Transaksi': o.created_at,
        'Nama Pelanggan': o.customer_name,
        'No. WhatsApp': o.customer_wa,
        'Rincian Item': o.items_summary,
        'Subtotal (Rp)': o.subtotal,
        'Diskon (Rp)': o.discount,
        'Total Tagihan (Rp)': o.grand_total,
        'Jumlah Dibayar (Rp)': o.paid_amount,
        'Metode Pembayaran': o.payment_method,
        'Kanal Kas': o.cash_channel,
        'Status Pembayaran': o.payment_status,
        'Status Cucian': o.laundry_status
      }));

      // Sheet 3: Raw Data Pengeluaran
      const expenseRows = (rd.expense_items || []).map((e) => ({
        'ID Pengeluaran': e.expense_id,
        'Waktu Catat': e.created_at,
        'Kategori': e.category,
        'Keterangan': e.description,
        'Nominal (Rp)': Number(e.amount) || 0,
        'Dicatat Oleh': e.created_by || ''
      }));

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summarySheetData), 'Laba_Rugi_Arus_Kas');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(orderRows.length ? orderRows : [{ Info: 'Tidak ada data transaksi' }]), 'Raw_Transaksi');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(expenseRows.length ? expenseRows : [{ Info: 'Tidak ada data pengeluaran' }]), 'Raw_Pengeluaran');

      if (Array.isArray(rd.branch_breakdown) && rd.branch_breakdown.length > 1) {
        const branchRows = rd.branch_breakdown.map((b) => ({
          'Kode Outlet': b.tenant_id,
          'Nama Cabang': b.shop_name,
          'Jumlah Order': b.total_orders,
          'Pendapatan (Rp)': b.gross_revenue,
          'Pengeluaran (Rp)': b.total_expenses,
          'Laba Bersih (Rp)': b.net_profit,
          'Kas Laci (Rp)': b.cash_on_hand,
          'Dana Digital (Rp)': b.cash_in_bank,
          'Piutang (Rp)': b.receivables
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(branchRows), 'Performa_Cabang');
      }
      
      XLSX.writeFile(wb, `Audit-Keuangan-${fileTag}-${this.reportFilter.start_date}_sd_${this.reportFilter.end_date}.xlsx`);
      this.notify('File Excel (.xlsx) siap audit berhasil diunduh');
    },

    // --- KELOLA MASTER DATA & AKUN STAF (OWNER) ---
    editServiceItem(srv) {
      this.serviceForm = { ...srv };
    },

    resetServiceForm() {
      this.serviceForm = { service_id: '', name: '', category: 'Kiloan', unit: 'kg', price: '', duration_hours: 48, is_active: true };
    },

    async saveService() {
      this.loading = true;
      try {
        await this.apiFetch('/api/services', {
          method: 'POST',
          body: JSON.stringify(this.serviceForm)
        });
        this.services = await this.apiFetch('/api/services');
        this.resetServiceForm();
        this.notify('Layanan berhasil disimpan');
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    // --- KELOLA PROMO DISKON (OWNER) ---
    async loadPromos() {
      this.loading = true;
      try {
        this.promos = await this.apiFetch('/api/promos');
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    editPromoItem(p) {
      this.promoForm = {
        promo_id: p.promo_id,
        code: p.code,
        name: p.name,
        discount_type: p.discount_type || 'PERCENT',
        discount_value: p.discount_value,
        min_subtotal: Number(p.min_subtotal) || 0,
        max_discount: Number(p.max_discount) || 0,
        is_active: Boolean(p.is_active)
      };
    },

    resetPromoForm() {
      this.promoForm = { promo_id: '', code: '', name: '', discount_type: 'PERCENT', discount_value: '', min_subtotal: 0, max_discount: 0, is_active: true };
    },

    async savePromo() {
      if (!this.promoForm.code.trim() || !this.promoForm.name.trim() || Number(this.promoForm.discount_value) <= 0) {
        return this.notify('Lengkapi kode promo, nama promo, dan nilai diskon', 'error');
      }
      this.loading = true;
      try {
        await this.apiFetch('/api/promos', {
          method: 'POST',
          body: JSON.stringify(this.promoForm)
        });
        this.promos = await this.apiFetch('/api/promos');
        this.resetPromoForm();
        this.notify('Promo diskon berhasil disimpan');
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    async togglePromoStatus(p) {
      this.loading = true;
      try {
        await this.apiFetch('/api/promos', {
          method: 'POST',
          body: JSON.stringify({ ...p, is_active: !p.is_active })
        });
        this.promos = await this.apiFetch('/api/promos');
        this.notify(`Promo ${p.code} ${!p.is_active ? 'diaktifkan' : 'dinonaktifkan'}`);
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    async deletePromo(p) {
      if (!confirm(`Hapus promo "${p.code} - ${p.name}" secara permanen?`)) return;
      this.loading = true;
      try {
        await this.apiFetch('/api/promos/delete', {
          method: 'POST',
          body: JSON.stringify({ promo_id: p.promo_id })
        });
        this.promos = this.promos.filter((item) => item.promo_id !== p.promo_id);
        this.notify(`Promo ${p.code} berhasil dihapus`);
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    async saveSettings() {
      this.loading = true;
      try {
        this.settings = await this.apiFetch('/api/settings', {
          method: 'POST',
          body: JSON.stringify(this.settingsForm)
        });
        this.notify('Pengaturan toko diperbarui');
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    async loadStaffUsers() {
      this.loading = true;
      try {
        this.staffUsers = await this.apiFetch('/api/users');
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    async createStaffUser() {
      if (!this.userForm.full_name.trim() || !this.userForm.username.trim() || this.userForm.password.length < 6) {
        return this.notify('Lengkapi nama, username, dan password (min. 6 karakter)', 'error');
      }
      this.loading = true;
      try {
        await this.apiFetch('/api/users', {
          method: 'POST',
          body: JSON.stringify(this.userForm)
        });
        this.userForm = { username: '', password: '', role: 'KASIR', full_name: '' };
        await this.loadStaffUsers();
        this.notify('Akun staf baru berhasil dibuat');
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    openPasswordModal(u) {
      this.passwordModal = {
        open: true,
        username: u.username,
        full_name: u.full_name || u.username,
        new_password: '',
        showPass: false
      };
    },

    async submitResetPassword() {
      if (this.passwordModal.new_password.length < 6) {
        return this.notify('Password baru minimal 6 karakter', 'error');
      }
      this.loading = true;
      try {
        await this.apiFetch('/api/users/reset-password', {
          method: 'POST',
          body: JSON.stringify({
            username: this.passwordModal.username,
            new_password: this.passwordModal.new_password
          })
        });
        const target = this.passwordModal.username;
        this.passwordModal.open = false;
        this.passwordModal.new_password = '';
        this.notify(`Password untuk "${target}" berhasil diperbarui`);
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    openDeleteUserModal(u) {
      if (this.user && String(u.username).toLowerCase() === String(this.user.username).toLowerCase()) {
        return this.notify('Akun yang sedang dipakai login tidak dapat dihapus', 'error');
      }
      this.deleteUserModal = {
        open: true,
        username: u.username,
        full_name: u.full_name || u.username,
        role: u.role || 'KASIR'
      };
    },

    async submitDeleteUser() {
      this.loading = true;
      try {
        const target = this.deleteUserModal.username;
        await this.apiFetch('/api/users/delete', {
          method: 'POST',
          body: JSON.stringify({ username: target })
        });
        this.staffUsers = this.staffUsers.filter(
          (u) => String(u.username).toLowerCase() !== String(target).toLowerCase()
        );
        this.deleteUserModal.open = false;
        this.notify(`Akun "${target}" berhasil dihapus`);
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    // --- HALAMAN TRACKING PUBLIK ---
    openTracking() {
      this.trackError = '';
      this.trackResult = null;
      if (!this.trackForm.tenant && this.tenantId) {
        this.trackForm.tenant = this.tenantId;
      }
      this.view = 'track';
    },
    
    async fetchPublicTracking() {
      if (!this.trackForm.tenant || !this.trackForm.orderId) {
        this.trackError = 'Masukkan kode outlet dan nomor nota.';
        return;
      }
      this.loading = true;
      this.trackError = '';
      this.trackResult = null;
      try {
        const res = await fetch(
          `${this.apiUrl}/public/${encodeURIComponent(this.trackForm.tenant.trim().toLowerCase())}/track/${encodeURIComponent(this.trackForm.orderId.trim().toUpperCase())}`
        );
        const json = await res.json();
        if (!res.ok || !json.ok) {
          throw new Error(json.error || 'Nota tidak ditemukan');
        }
        this.trackResult = json.data;
      } catch (err) {
        this.trackError = err.message;
      } finally {
        this.loading = false;
      }
    },

    // --- PORTAL RAHASIA SUPER ADMIN ---
    async superFetch(path, options = {}) {
      const headers = {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      };
      if (this.superToken) {
        headers['Authorization'] = `Bearer ${this.superToken}`;
      }

      const res = await fetch(`${this.apiUrl}${path}`, { ...options, headers });
      const data = await res.json();

      if (res.status === 401 && path !== '/api/super/login') {
        this.logoutSuperAdmin();
        throw new Error('Sesi Super Admin berakhir, masukkan kunci rahasia kembali.');
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `Terjadi kesalahan (${res.status})`);
      }
      return data.data;
    },

    async handleSuperLogin() {
      if (!this.superSecretInput.trim()) {
        return this.notify('Masukkan kunci rahasia Super Admin', 'error');
      }
      this.loading = true;
      try {
        const res = await this.superFetch('/api/super/login', {
          method: 'POST',
          body: JSON.stringify({ secret_key: this.superSecretInput })
        });
        this.superToken = res.token;
        localStorage.setItem('lndry_super_token', res.token);
        this.superSecretInput = '';
        await this.loadSuperOverview();
        this.notify('Otorisasi Super Admin berhasil');
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    logoutSuperAdmin() {
      this.superToken = '';
      this.superTenants = [];
      this.superUsers = [];
      localStorage.removeItem('lndry_super_token');
    },

    async loadSuperOverview() {
      this.loading = true;
      try {
        const data = await this.superFetch('/api/super/overview');
        this.superTenants = data.tenants || [];
        this.superUsers = data.users || [];
        this.superGroups = data.groups || [];
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    async loadMonitoring() {
      if (!this.superToken) return;
      this.monitorLoading = true;
      try {
        const tenantQuery = String(this.monitorFilterTenant || '').trim().toLowerCase();
        const qs = tenantQuery ? '?tenant_id=' + encodeURIComponent(tenantQuery) : '';
        const res = await fetch('/api/super/monitoring' + qs, {
          headers: { Authorization: 'Bearer ' + this.superToken }
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.ok) {
          throw new Error(json.error || 'Gagal memuat data monitoring.');
        }

        const payload = json.data || {};
        this.monitorData = {
          heartbeats: Array.isArray(payload.heartbeats) ? payload.heartbeats : [],
          errors: Array.isArray(payload.errors) ? payload.errors : [],
          error_counts_24h: Array.isArray(payload.error_counts_24h) ? payload.error_counts_24h : [],
          server_time: payload.server_time || ''
        };
      } catch (err) {
        // Samakan pemanggilan pesan error dengan yang dipakai loadSuperOverview()
        alert(err?.message || 'Gagal memuat data monitoring.');
      } finally {
        this.monitorLoading = false;
      }
    },

    async cleanOldErrorLogs() {
      if (!this.superToken) return;
      if (!confirm('Hapus seluruh log error yang berusia lebih dari 14 hari?')) return;
      try {
        const res = await fetch('/api/super/monitoring/errors?days=14', {
          method: 'DELETE',
          headers: { Authorization: 'Bearer ' + this.superToken }
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.ok) {
          throw new Error(json.error || 'Gagal membersihkan log lama.');
        }
        const deleted = json.data?.deleted || 0;
        alert('Berhasil menghapus ' + deleted + ' log lama.');
        await this.loadMonitoring();
      } catch (err) {
        alert(err?.message || 'Gagal membersihkan log lama.');
      }
    },

    getErrorCount24h(tenantId) {
      const found = (this.monitorData.error_counts_24h || []).find((r) => r.tenant_id === tenantId);
      return found ? Number(found.error_24h) : 0;
    },

    formatMonitorTime(iso) {
      if (!iso) return '-';
      const dt = new Date(iso);
      if (Number.isNaN(dt.getTime())) return String(iso);
      return dt.toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
      });
    },

    isTenantExpired(expiredAt) {
      if (!expiredAt) return false;
      const expStr = expiredAt.includes('T') ? expiredAt : `${expiredAt}T23:59:59Z`;
      return Date.now() > new Date(expStr).getTime();
    },

    get superStats() {
      const totalOutlets = this.superTenants.length;
      const expiredOutlets = this.superTenants.filter((t) => t.status !== 'active' || this.isTenantExpired(t.expired_at)).length;
      const activeOutlets = totalOutlets - expiredOutlets;
      const totalUsers = this.superUsers.length;
      const totalOrders = this.superTenants.reduce((sum, t) => sum + (Number(t.order_count) || 0), 0);
      return { totalOutlets, activeOutlets, expiredOutlets, totalUsers, totalOrders };
    },

    get filteredSuperTenants() {
      const q = this.superSearch.trim().toLowerCase();
      if (!q) return this.superTenants;
      return this.superTenants.filter((t) =>
        String(t.tenant_id).toLowerCase().includes(q) ||
        String(t.shop_name).toLowerCase().includes(q) ||
        String(t.shop_wa || '').includes(q)
      );
    },

    get filteredSuperUsers() {
      const q = this.superSearch.trim().toLowerCase();
      return this.superUsers.filter((u) => {
        if (this.superTenantFilter !== 'ALL' && u.tenant_id !== this.superTenantFilter) return false;
        if (!q) return true;
        return (
          String(u.full_name).toLowerCase().includes(q) ||
          String(u.username).toLowerCase().includes(q) ||
          String(u.tenant_id).toLowerCase().includes(q) ||
          String(u.shop_name).toLowerCase().includes(q)
        );
      });
    },

    async createSuperTenant() {
      const f = this.newTenantForm;
      if (!f.tenant_id.trim() || !f.shop_name.trim() || !f.owner_name.trim() || !f.owner_username.trim() || f.owner_password.length < 6) {
        return this.notify('Lengkapi kode outlet, nama usaha, data owner, dan sandi minimal 6 karakter', 'error');
      }
      this.loading = true;
      try {
        await this.superFetch('/api/super/tenants', {
          method: 'POST',
          body: JSON.stringify(f)
        });
        this.newTenantForm = {
          tenant_id: '',
          shop_name: '',
          shop_wa: '',
          shop_address: '',
          owner_name: '',
          owner_username: '',
          owner_password: '',
          valid_days: 30,
          group_id: '',
          group_name: ''
        };
        await this.loadSuperOverview();
        this.notify('Outlet & akun Owner baru berhasil dibuat');
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    openEditTenantModal(t) {
      this.editTenantModal = {
        open: true,
        tenant_id: t.tenant_id,
        shop_name: t.shop_name,
        status: t.status || 'active',
        expired_at: t.expired_at ? String(t.expired_at).slice(0, 10) : new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
        group_id: t.group_id || '',
        group_name: t.group_name || ''
      };
    },

    extendTenantDays(days) {
      const baseStr = this.editTenantModal.expired_at;
      const baseMs = baseStr ? Math.max(Date.now(), new Date(`${baseStr}T00:00:00Z`).getTime()) : Date.now();
      this.editTenantModal.expired_at = new Date(baseMs + days * 86400000).toISOString().slice(0, 10);
      this.editTenantModal.status = 'active';
    },

    async saveSuperTenant() {
      this.loading = true;
      try {
        await this.superFetch('/api/super/tenants', {
          method: 'PATCH',
          body: JSON.stringify({
            tenant_id: this.editTenantModal.tenant_id,
            shop_name: this.editTenantModal.shop_name,
            status: this.editTenantModal.status,
            expired_at: this.editTenantModal.expired_at,
            group_id: this.editTenantModal.group_id,
            group_name: this.editTenantModal.group_name
          })
        });
        this.editTenantModal.open = false;
        await this.loadSuperOverview();
        this.notify(`Data outlet ${this.editTenantModal.tenant_id} diperbarui`);
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    async toggleTenantStatus(t) {
      const nextStatus = t.status === 'active' ? 'suspended' : 'active';
      this.loading = true;
      try {
        await this.superFetch('/api/super/tenants', {
          method: 'PATCH',
          body: JSON.stringify({
            tenant_id: t.tenant_id,
            status: nextStatus,
            expired_at: t.expired_at ? String(t.expired_at).slice(0, 10) : ''
          })
        });
        await this.loadSuperOverview();
        this.notify(`Outlet ${t.tenant_id} sekarang ${nextStatus === 'active' ? 'AKTIF' : 'DINONAKTIFKAN'}`);
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    async deleteSuperTenant(t) {
      const confirmId = prompt(`PERINGATAN: Seluruh data nota, pelanggan, layanan, dan akun di outlet "${t.shop_name}" akan dihapus permanen.\n\nKetik kode outlet "${t.tenant_id}" untuk konfirmasi:`);
      if (confirmId !== t.tenant_id) {
        if (confirmId !== null) this.notify('Kode outlet tidak cocok, penghapusan dibatalkan', 'error');
        return;
      }
      this.loading = true;
      try {
        await this.superFetch('/api/super/tenants/delete', {
          method: 'POST',
          body: JSON.stringify({ tenant_id: t.tenant_id })
        });
        await this.loadSuperOverview();
        this.notify(`Outlet ${t.tenant_id} beserta seluruh datanya telah dihapus`);
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    openCreateSuperUserModal(defaultTenantId = '') {
      this.superUserModal = {
        open: true,
        mode: 'create',
        user_id: '',
        tenant_id: defaultTenantId || (this.superTenants[0]?.tenant_id || ''),
        full_name: '',
        username: '',
        role: 'OWNER',
        new_password: ''
      };
    },

    openResetSuperUserModal(u) {
      this.superUserModal = {
        open: true,
        mode: 'reset',
        user_id: u.user_id,
        tenant_id: u.tenant_id,
        full_name: u.full_name,
        username: u.username,
        role: u.role,
        new_password: ''
      };
    },

    async submitSuperUserModal() {
      const m = this.superUserModal;
      this.loading = true;
      try {
        if (m.mode === 'create') {
          await this.superFetch('/api/super/users', {
            method: 'POST',
            body: JSON.stringify({
              tenant_id: m.tenant_id,
              full_name: m.full_name,
              username: m.username,
              role: m.role,
              password: m.new_password
            })
          });
          this.notify(`Akun ${m.username} berhasil ditambahkan`);
        } else {
          await this.superFetch('/api/super/users', {
            method: 'PATCH',
            body: JSON.stringify({
              user_id: m.user_id,
              new_password: m.new_password
            })
          });
          this.notify(`Sandi akun ${m.username} berhasil direset`);
        }
        this.superUserModal.open = false;
        await this.loadSuperOverview();
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    async toggleSuperUserActive(u) {
      this.loading = true;
      try {
        await this.superFetch('/api/super/users', {
          method: 'PATCH',
          body: JSON.stringify({
            user_id: u.user_id,
            is_active: !u.is_active
          })
        });
        await this.loadSuperOverview();
        this.notify(`Akun ${u.username} ${!u.is_active ? 'diaktifkan' : 'dinonaktifkan'}`);
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    // --- HELPER FORMAT ---
    formatNum(n) {
      return Number(n || 0).toLocaleString('id-ID');
    },

    formatDate(iso) {
      if (!iso) return '-';
      const d = new Date(iso);
      return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
    },

    statusStepIndex(status) {
      const steps = ['ANTRI', 'CUCI', 'SETRIKA', 'PACKING', 'SIAP_AMBIL', 'SELESAI'];
      return steps.indexOf(status);
    }
  };
}
