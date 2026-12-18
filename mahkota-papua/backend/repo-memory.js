// Penyimpanan di memori (hilang saat server dimatikan). Dipakai jika MySQL belum diatur (DB_HOST kosong).
// Aturan bisnisnya harus sama dengan repo-mysql.js.
const { AppError } = require('./errors');
const seed = require('./seed');

module.exports = function buatRepo() {
  const kategori = seed.kategori.map(k => ({ ...k }));
  const products = seed.products.map(p => ({ ...p, galeri: [...p.galeri] }));
  const users = [], carts = new Map(), orders = [];
  const noOf = id => 'MP-' + String(id).padStart(4, '0');
  const viewProduct = p => ({ ...p, galeri: [...p.galeri], kategori: kategori.find(k => k.id === p.kategoriId)?.nama || '' });
  const viewOrder = o => ({ no: noOf(o.id), items: o.items.map(i => ({ ...i })), tanggal: o.tanggal, alamat: { ...o.alamat },
    pengiriman: o.pengiriman, pembayaran: o.pembayaran, total: o.total, status: o.status, kurir: o.kurir, resi: o.resi,
    ulasan: o.ulasan ? { ...o.ulasan } : null });
  const cartOf = uid => { if (!carts.has(uid)) carts.set(uid, []); return carts.get(uid); };
  const cartView = uid => cartOf(uid).map(c => ({ id: c.id, qty: c.qty }));
  const findOrder = no => { const m = /^MP-(\d{1,9})$/.exec(no); return m && orders.find(o => o.id === Number(m[1])); };

  return {
    nama: 'memori',
    async init() {},

    async createUser({ nama, email, hp, passwordHash, peran = 'pembeli' }) {
      if (users.some(u => u.email === email)) throw new AppError('Email sudah terdaftar.');
      users.push({ id: users.length + 1, nama, email, hp, passwordHash, peran });
    },
    async findUserByEmail(email) { const u = users.find(x => x.email === email); return u ? { ...u } : null; },

    async listKategori() { return kategori.map(k => ({ ...k })); },
    async listProducts() { return products.map(viewProduct); },

    async cartList(uid) { return cartView(uid); },
    async cartAdd(uid, pid, qty) {
      const p = products.find(x => x.id === pid);
      if (!p) throw new AppError('Produk tidak ditemukan.', 404);
      if (p.stok < 1) throw new AppError('Stok habis.');
      const c = cartOf(uid).find(x => x.id === pid);
      if (c) c.qty = Math.min(c.qty + qty, p.stok); else cartOf(uid).push({ id: pid, qty: Math.min(qty, p.stok) });
      return cartView(uid);
    },
    async cartSet(uid, pid, qty) {
      const p = products.find(x => x.id === pid), c = cartOf(uid).find(x => x.id === pid);
      if (!p || !c) throw new AppError('Produk tidak ada di keranjang.', 404);
      c.qty = Math.max(1, Math.min(qty, p.stok));
      return cartView(uid);
    },
    async cartRemove(uid, pid) { carts.set(uid, cartOf(uid).filter(x => x.id !== pid)); return cartView(uid); },

    async createOrder(uid, { alamat, pengiriman, pembayaran }) {
      const keranjang = cartOf(uid);
      if (!keranjang.length) throw new AppError('Keranjang kosong.');
      let total = 0; const items = [];
      for (const c of keranjang) {
        const p = products.find(x => x.id === c.id);
        if (!p || c.qty > p.stok) throw new AppError('Stok tidak cukup untuk ' + (p ? p.nama : 'produk'));
        total += p.harga * c.qty; items.push({ id: p.id, nama: p.nama, harga: p.harga, qty: c.qty });
      }
      items.forEach(i => { products.find(x => x.id === i.id).stok -= i.qty; });
      const o = { id: orders.length + 1, uid, items, tanggal: new Date().toISOString(), alamat: { ...alamat }, pengiriman, pembayaran,
        total, status: 'Diproses', kurir: '', resi: '', ulasan: null };
      orders.push(o); carts.set(uid, []);
      return viewOrder(o);
    },
    async listOrders(uid) { return orders.filter(o => o.uid === uid).map(viewOrder); },

    async addReview(uid, no, rating, komentar) {
      const o = findOrder(no);
      if (!o || o.uid !== uid) throw new AppError('Pesanan tidak ditemukan.', 404);
      if (o.status !== 'Selesai') throw new AppError('Ulasan hanya bisa diberikan setelah pesanan selesai.');
      if (o.ulasan) throw new AppError('Pesanan ini sudah diulas.');
      o.ulasan = { rating, komentar };
      return viewOrder(o);
    },

    // ---- Khusus admin ----
    async adminListOrders() {
      return orders.map(o => { const u = users.find(x => x.id === o.uid); return { ...viewOrder(o), pembeli: { nama: u ? u.nama : '-', email: u ? u.email : '-' } }; }).reverse();
    },
    async adminCreateProduct(d) {
      if (!kategori.some(k => k.id === d.kategoriId)) throw new AppError('Kategori tidak ditemukan.');
      const p = { id: products.reduce((m, x) => Math.max(m, x.id), 0) + 1, nama: d.nama, deskripsi: d.deskripsi, kategoriId: d.kategoriId,
        bahan: d.bahan, asal: d.asal, harga: d.harga, stok: d.stok, gambar: d.gambar, galeri: [d.gambar] };
      products.push(p); return viewProduct(p);
    },
    async adminUpdateProduct(id, d) {
      const p = products.find(x => x.id === id);
      if (!p) throw new AppError('Produk tidak ditemukan.', 404);
      if (!kategori.some(k => k.id === d.kategoriId)) throw new AppError('Kategori tidak ditemukan.');
      const lama = p.galeri.slice(1);
      Object.assign(p, { nama: d.nama, deskripsi: d.deskripsi, kategoriId: d.kategoriId, bahan: d.bahan, asal: d.asal, harga: d.harga, stok: d.stok });
      if (d.gambar) { p.gambar = d.gambar; p.galeri = [d.gambar, ...lama]; }
      return viewProduct(p);
    },
    async adminDeleteProduct(id) {
      const i = products.findIndex(x => x.id === id);
      if (i < 0) throw new AppError('Produk tidak ditemukan.', 404);
      if (orders.some(o => o.items.some(x => x.id === id))) throw new AppError('Produk ini sudah pernah dipesan, jadi tidak bisa dihapus. Ubah stoknya menjadi 0 saja.');
      products.splice(i, 1);
      carts.forEach((c, uid) => carts.set(uid, c.filter(x => x.id !== id)));
    },

    async adminKirim(no, kurir, resi) {
      const o = findOrder(no);
      if (!o) throw new AppError('Pesanan tidak ditemukan.', 404);
      if (o.status !== 'Diproses') throw new AppError('Pesanan ini tidak bisa dikirim.');
      Object.assign(o, { status: 'Dikirim', kurir, resi });
      return viewOrder(o);
    },
    async adminSelesai(no) {
      const o = findOrder(no);
      if (!o) throw new AppError('Pesanan tidak ditemukan.', 404);
      if (o.status !== 'Dikirim') throw new AppError('Hanya pesanan yang sudah dikirim yang bisa diselesaikan.');
      o.status = 'Selesai';
      return viewOrder(o);
    }
  };
};
