const DEFAULT_API_URL = window.location.origin;

function laundryApp() {
  return {
    // Konfigurasi & Sesi
    apiUrl: localStorage.getItem('lndry_api_url') || DEFAULT_API_URL,
    tenantId: localStorage.getItem('lndry_tenant') || 'toko_berkah',
    token: localStorage.getItem('lndry_token') || '',
    user: JSON.parse(localStorage.getItem('lndry_user') || 'null'),
    showServerConfig: false,

    // Navigasi & UI State
    view: 'login', // login | pos | orders | expenses | report | admin | track
    loading: false,
    toast: { show: false, msg: '', type: 'success' },

    // Form Login
    loginForm: { username: '', password: '' },

    // Master Data
    services: [],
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
      discount: 0,
      paid_amount: 0,
      payment_method: 'TUNAI',
      rack_number: '',
      notes: '',
      photo_data: '',
      selectedServiceId: '',
      qty: 1
    },

    // State Antrean & Modal Update
    orderFilter: 'ALL',
    orderSearch: '',
    editModal: {
      open: false,
      order: null,
      laundry_status: '',
      rack_number: '',
      paid_amount: 0,
      payment_method: 'TUNAI',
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

    // State Kelola (Owner)
    adminTab: 'services',
    serviceForm: { service_id: '', name: '', category: 'Kiloan', unit: 'kg', price: '', duration_hours: 48, is_active: true },
    userForm: { username: '', password: '', role: 'KASIR', full_name: '' },
    settingsForm: { shop_name: '', shop_address: '', shop_wa: '', receipt_footer: '' },

    // State Tracking Publik
    trackForm: { tenant: 'toko_berkah', orderId: '' },
    trackResult: null,
    trackError: '',

    async init() {
      const params = new URLSearchParams(window.location.search);
      const trackParam = params.get('track');
      const tenantParam = params.get('tenant');

      if (tenantParam) {
        this.tenantId = tenantParam.toLowerCase();
        this.trackForm.tenant = this.tenantId;
      }

      if (trackParam && trackParam.includes('/')) {
        const [tId, oId] = trackParam.split('/');
        this.trackForm.tenant = tId;
        this.trackForm.orderId = oId;
        this.view = 'track';
        await this.fetchPublicTracking();
        return;
      }

      if (this.token && this.user) {
        this.view = 'pos';
        await this.bootstrapData();
      }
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
      this.view = 'login';
    },

    // --- MUAT DATA AWAL ---
    async bootstrapData() {
      this.loading = true;
      try {
        const boot = await this.apiFetch('/api/bootstrap');
        this.services = boot.services || [];
        this.settings = boot.settings || {};
        this.settingsForm = { ...this.settings };
        this.orders = boot.orders || [];

        const firstActive = this.services.find((s) => s.is_active === true || String(s.is_active).toUpperCase() === 'TRUE');
        if (firstActive) this.pos.selectedServiceId = firstActive.service_id;
      } catch (err) {
        this.notify(err.message, 'error');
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

    async searchCustomerAuto() {
      const q = this.pos.customer_wa.trim();
      if (q.length < 4) {
        this.customers = [];
        return;
      }
      try {
        this.customers = await this.apiFetch(`/api/customers?search=${encodeURIComponent(q)}`);
      } catch {
        this.customers = [];
      }
    },

    selectCustomer(c) {
      this.pos.customer_name = c.name;
      this.pos.customer_wa = c.phone_wa;
      this.pos.customer_address = c.address || '';
      this.customers = [];
    },

    onPaymentMethodChange() {
      if (this.pos.payment_method === 'BELUM_BAYAR') {
        this.pos.paid_amount = 0;
      } else if (Number(this.pos.paid_amount) === 0 && this.posGrandTotal > 0) {
        this.pos.paid_amount = this.posGrandTotal;
      }
    },

    addToCart() {
      const srv = this.services.find((s) => s.service_id === this.pos.selectedServiceId);
      const qty = parseFloat(this.pos.qty);
      if (!srv || isNaN(qty) || qty <= 0) {
        return this.notify('Pilih layanan dan masukkan jumlah/berat yang benar', 'error');
      }

      const existing = this.pos.cart.find((c) => c.service_id === srv.service_id);
      if (existing) {
        existing.qty = Number((existing.qty + qty).toFixed(2));
        existing.total = Math.round(existing.qty * existing.price);
      } else {
        this.pos.cart.push({
          service_id: srv.service_id,
          name: srv.name,
          unit: srv.unit,
          price: Number(srv.price),
          qty: qty,
          total: Math.round(qty * Number(srv.price))
        });
      }
      this.pos.qty = 1;
      this.pos.paid_amount = this.pos.payment_method === 'BELUM_BAYAR' ? 0 : this.posGrandTotal;
    },

    removeFromCart(idx) {
      this.pos.cart.splice(idx, 1);
      this.pos.paid_amount = this.pos.payment_method === 'BELUM_BAYAR' ? 0 : this.posGrandTotal;
    },

    get posSubtotal() {
      return this.pos.cart.reduce((sum, item) => sum + item.total, 0);
    },

    get posGrandTotal() {
      const disc = Math.max(0, Number(this.pos.discount) || 0);
      return Math.max(0, this.posSubtotal - disc);
    },

    get posChange() {
      const paid = Number(this.pos.paid_amount) || 0;
      return Math.max(0, paid - this.posGrandTotal);
    },

    async submitOrder() {
      if (this.pos.cart.length === 0) return this.notify('Keranjang layanan masih kosong', 'error');
      if (!this.pos.customer_name.trim() || this.pos.customer_wa.trim().length < 9) {
        return this.notify('Nama dan nomor WhatsApp pelanggan wajib diisi', 'error');
      }

      const finalPaid = this.pos.payment_method === 'BELUM_BAYAR' ? 0 : (Number(this.pos.paid_amount) || 0);
      const finalMethod = finalPaid === 0 ? 'BELUM_BAYAR' : this.pos.payment_method;

      this.loading = true;
      try {
        const createdOrder = await this.apiFetch('/api/orders', {
          method: 'POST',
          body: JSON.stringify({
            customer_name: this.pos.customer_name,
            customer_wa: this.pos.customer_wa,
            customer_address: this.pos.customer_address,
            items: this.pos.cart.map((c) => ({ service_id: c.service_id, qty: c.qty })),
            discount: Number(this.pos.discount) || 0,
            paid_amount: finalPaid,
            payment_method: finalMethod,
            rack_number: this.pos.rack_number,
            notes: this.pos.notes,
            photo_data: this.pos.photo_data
          })
        });

        this.orders.unshift(createdOrder);
        this.openReceiptModal(createdOrder);

        this.pos.customer_name = '';
        this.pos.customer_wa = '';
        this.pos.customer_address = '';
        this.pos.cart = [];
        this.pos.discount = 0;
        this.pos.paid_amount = 0;
        this.pos.payment_method = 'TUNAI';
        this.pos.rack_number = '';
        this.pos.notes = '';
        this.pos.photo_data = '';
        this.notify(`Nota ${createdOrder.order_id} berhasil dibuat!`);
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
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

    async quickAdvanceStatus(order) {
      const next = this.nextStatusLabel(order.laundry_status);
      if (!next) return;
      this.loading = true;
      try {
        const updated = await this.apiFetch('/api/orders', {
          method: 'PATCH',
          body: JSON.stringify({ order_id: order.order_id, laundry_status: next })
        });
        order.laundry_status = updated.laundry_status;
        this.notify(`${order.order_id} → ${next.replace('_', ' ')}`);
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    openEditOrder(order) {
      this.editModal = {
        open: true,
        order,
        laundry_status: order.laundry_status,
        rack_number: order.rack_number || '',
        paid_amount: Number(order.paid_amount) || 0,
        payment_method: order.payment_method || 'TUNAI',
        notes: order.notes || ''
      };
    },

    async saveOrderUpdate() {
      this.loading = true;
      try {
        const updated = await this.apiFetch('/api/orders', {
          method: 'PATCH',
          body: JSON.stringify({
            order_id: this.editModal.order.order_id,
            laundry_status: this.editModal.laundry_status,
            rack_number: this.editModal.rack_number,
            paid_amount: Number(this.editModal.paid_amount),
            payment_method: this.editModal.payment_method,
            notes: this.editModal.notes
          })
        });
        Object.assign(this.editModal.order, updated);
        this.editModal.open = false;
        this.notify('Perubahan order disimpan');
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    // --- CETAK STRUK THERMAL 58MM (RAWBT) & NOTA WHATSAPP ---
    buildReceipt58mm(order) {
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

      const paid = Number(order.paid_amount) || 0;
      const grand = Number(order.grand_total) || 0;
      const sisa = Math.max(0, grand - paid);
      const isUnpaid = paid === 0 || order.payment_method === 'BELUM_BAYAR';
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
        Number(order.discount) > 0 ? row('Diskon', `-Rp${this.formatNum(order.discount)}`) : null,
        row('TOTAL', `Rp${this.formatNum(grand)}`),
        isUnpaid
          ? row('Bayar', 'BELUM BAYAR')
          : row(`Bayar (${order.payment_method})`, `Rp${this.formatNum(paid)}`),
        sisa > 0 ? row('SISA TAGIHAN', `Rp${this.formatNum(sisa)}`) : row('STATUS', 'LUNAS'),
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
      this.receiptModal = {
        open: true,
        order,
        text58mm: this.buildReceipt58mm(order)
      };
    },

    printViaRawBT() {
      const isAndroid = /Android/i.test(navigator.userAgent);
      if (!isAndroid) {
        return this.notify('Cetak Bluetooth RawBT hanya berjalan di HP/Tablet Android. Gunakan Print Biasa di perangkat ini.', 'error');
      }

      const rawText = '\x1B\x40' + this.receiptModal.text58mm;
      const bytes = new TextEncoder().encode(rawText);
      let binary = '';
      bytes.forEach((b) => { binary += String.fromCharCode(b); });
      const base64 = btoa(binary);

      const link = document.createElement('a');
      link.href = `rawbt:base64,${base64}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      this.notify('Mengirim struk ke aplikasi RawBT...');
    },

    sendWhatsAppReceipt(order) {
      const items = (order.items || [])
        .map((i) => `• ${i.name} (${i.qty} ${i.unit}) = Rp${this.formatNum(i.total)}`)
        .join('\n');
      const sisa = Math.max(0, Number(order.grand_total) - Number(order.paid_amount));
      const trackUrl = `${window.location.origin}/?track=${this.tenantId}/${order.order_id}`;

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
        `Total: *Rp${this.formatNum(order.grand_total)}*`,
        `Status Bayar: *${order.payment_status}* ${sisa > 0 ? `(Sisa: Rp${this.formatNum(sisa)})` : ''}`,
        ``,
        `Pantau progres & foto cucian Anda di link berikut:`,
        trackUrl,
        ``,
        `Terima kasih telah mempercayakan cucian Anda kepada kami!`
      ].filter((v) => v !== null).join('\n');

      const waUrl = `https://wa.me/${order.customer_wa}?text=${encodeURIComponent(msgLines)}`;
      window.open(waUrl, '_blank');
    },

    // --- PENGELUARAN ---
    async submitExpense() {
      if (!this.expenseForm.description || Number(this.expenseForm.amount) <= 0) {
        return this.notify('Isi keterangan dan nominal pengeluaran', 'error');
      }
      this.loading = true;
      try {
        await this.apiFetch('/api/expenses', {
          method: 'POST',
          body: JSON.stringify({
            category: this.expenseForm.category,
            description: this.expenseForm.description,
            amount: Number(this.expenseForm.amount)
          })
        });
        this.expenseForm.description = '';
        this.expenseForm.amount = '';
        this.notify('Pengeluaran berhasil dicatat');
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    // --- LAPORAN OWNER ---
    async loadReport() {
      this.loading = true;
      try {
        const q = `start_date=${this.reportFilter.start_date}&end_date=${this.reportFilter.end_date}`;
        this.reportData = await this.apiFetch(`/api/report?${q}`);
      } catch (err) {
        this.notify(err.message, 'error');
      } finally {
        this.loading = false;
      }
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
