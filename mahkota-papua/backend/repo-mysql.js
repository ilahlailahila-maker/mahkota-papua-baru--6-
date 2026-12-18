// Penyimpanan MySQL/MariaDB. Aturan bisnisnya harus sama dengan repo-memory.js.
// Semua query memakai parameter (tanda ?) agar aman dari SQL injection.
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const { AppError } = require('./errors');
const seed = require('./seed');

const noOf = id => 'MP-' + String(id).padStart(4, '0');
const idOf = no => { const m = /^MP-(\d{1,9})$/.exec(no); return m ? Number(m[1]) : 0; };
const galeriOf = g => (typeof g === 'string' ? JSON.parse(g) : g);

module.exports = function buatRepo(cfg) {
  let pool;
  const toProduct = r => ({ id: r.id, nama: r.nama, deskripsi: r.deskripsi, harga: r.harga, stok: r.stok, kategoriId: r.category_id,
    kategori: r.kategori, bahan: r.bahan, asal: r.asal, gambar: r.gambar, galeri: galeriOf(r.galeri) });

  // Susun pesanan lengkap (item + ulasan) dari baris tabel orders.
  async function hydrate(orderRows) {
    if (!orderRows.length) return [];
    const ids = orderRows.map(o => o.id);
    const [items] = await pool.query('SELECT order_id, product_id, nama, harga, qty FROM order_items WHERE order_id IN (?) ORDER BY id', [ids]);
    const [revs] = await pool.query('SELECT order_id, rating, komentar FROM reviews WHERE order_id IN (?) ORDER BY id', [ids]);
    return orderRows.map(o => {
      const r = revs.find(x => x.order_id === o.id);
      return { no: noOf(o.id), items: items.filter(i => i.order_id === o.id).map(i => ({ id: i.product_id, nama: i.nama, harga: i.harga, qty: i.qty })),
        tanggal: new Date(o.created_at).toISOString(), alamat: { nama: o.nama_penerima, hp: o.hp_penerima, detail: o.alamat },
        pengiriman: o.pengiriman, pembayaran: o.pembayaran, total: o.total, status: o.status, kurir: o.kurir, resi: o.resi,
        ulasan: r ? { rating: r.rating, komentar: r.komentar } : null };
    });
  }
  const orderById = async id => (await hydrate((await pool.query('SELECT * FROM orders WHERE id = ?', [id]))[0]))[0] || null;

  return {
    nama: 'MySQL',

    async init() {
      const nama = cfg.database;
      if (!/^[A-Za-z0-9_]+$/.test(nama)) throw new Error('DB_NAME hanya boleh huruf, angka, dan garis bawah.');
      const base = { host: cfg.host, port: cfg.port, user: cfg.user, password: cfg.password, charset: 'utf8mb4' };
      const c = await mysql.createConnection({ ...base, multipleStatements: true });
      try {
        await c.query('CREATE DATABASE IF NOT EXISTS `' + nama + '` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
        await c.query('USE `' + nama + '`');
        await c.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
        // Database lama (dibuat sebelum ada admin) belum punya kolom peran; tambahkan.
        const [[{ ada }]] = await c.query("SELECT COUNT(*) AS ada FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users' AND COLUMN_NAME = 'peran'", [nama]);
        if (!ada) await c.query("ALTER TABLE users ADD COLUMN peran ENUM('pembeli','admin') NOT NULL DEFAULT 'pembeli' AFTER password_hash");
        const [[{ n }]] = await c.query('SELECT COUNT(*) AS n FROM products');
        if (n === 0) {
          await c.query('DELETE FROM categories');
          await c.query('INSERT INTO categories (id, nama) VALUES ?', [seed.kategori.map(k => [k.id, k.nama])]);
          await c.query('INSERT INTO products (id, category_id, nama, deskripsi, bahan, asal, harga, stok, gambar, galeri) VALUES ?',
            [seed.products.map(p => [p.id, p.kategoriId, p.nama, p.deskripsi, p.bahan, p.asal, p.harga, p.stok, p.gambar, JSON.stringify(p.galeri)])]);
        }
      } finally { await c.end(); }
      pool = mysql.createPool({ ...base, database: nama, waitForConnections: true, connectionLimit: 10, timezone: 'Z' });
      pool.pool.on('connection', k => k.query("SET time_zone = '+00:00'"));
      await pool.query('SELECT 1');
    },

    async createUser({ nama, email, hp, passwordHash, peran = 'pembeli' }) {
      try { await pool.query('INSERT INTO users (nama, email, hp, password_hash, peran) VALUES (?, ?, ?, ?, ?)', [nama, email, hp, passwordHash, peran]); }
      catch (e) { if (e.code === 'ER_DUP_ENTRY') throw new AppError('Email sudah terdaftar.'); throw e; }
    },
    async findUserByEmail(email) {
      const [[u]] = await pool.query('SELECT id, nama, email, hp, password_hash, peran FROM users WHERE email = ? LIMIT 1', [email]);
      return u ? { id: u.id, nama: u.nama, email: u.email, hp: u.hp, passwordHash: u.password_hash, peran: u.peran } : null;
    },

    async listKategori() { const [r] = await pool.query('SELECT id, nama FROM categories ORDER BY id'); return r; },
    async listProducts() {
      const [r] = await pool.query('SELECT p.*, c.nama AS kategori FROM products p JOIN categories c ON c.id = p.category_id ORDER BY p.id');
      return r.map(toProduct);
    },

    async cartList(uid) {
      const [r] = await pool.query('SELECT product_id AS id, qty FROM cart_items WHERE user_id = ? ORDER BY id', [uid]);
      return r;
    },
    async cartAdd(uid, pid, qty) {
      const [[p]] = await pool.query('SELECT stok FROM products WHERE id = ?', [pid]);
      if (!p) throw new AppError('Produk tidak ditemukan.', 404);
      if (p.stok < 1) throw new AppError('Stok habis.');
      await pool.query('INSERT INTO cart_items (user_id, product_id, qty) VALUES (?, ?, LEAST(?, ?)) ON DUPLICATE KEY UPDATE qty = LEAST(qty + ?, ?)',
        [uid, pid, qty, p.stok, qty, p.stok]);
      return this.cartList(uid);
    },
    async cartSet(uid, pid, qty) {
      const [[c]] = await pool.query('SELECT c.id, p.stok FROM cart_items c JOIN products p ON p.id = c.product_id WHERE c.user_id = ? AND c.product_id = ?', [uid, pid]);
      if (!c) throw new AppError('Produk tidak ada di keranjang.', 404);
      await pool.query('UPDATE cart_items SET qty = ? WHERE id = ?', [Math.max(1, Math.min(qty, c.stok)), c.id]);
      return this.cartList(uid);
    },
    async cartRemove(uid, pid) {
      await pool.query('DELETE FROM cart_items WHERE user_id = ? AND product_id = ?', [uid, pid]);
      return this.cartList(uid);
    },

    // Buat pesanan dari keranjang pengguna dalam satu transaksi: baris dikunci, stok dikurangi, keranjang dikosongkan.
    async createOrder(uid, { alamat, pengiriman, pembayaran }) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [rows] = await conn.query(
          'SELECT c.product_id AS id, c.qty, p.nama, p.harga, p.stok FROM cart_items c JOIN products p ON p.id = c.product_id WHERE c.user_id = ? ORDER BY c.product_id FOR UPDATE', [uid]);
        if (!rows.length) throw new AppError('Keranjang kosong.');
        let total = 0;
        for (const r of rows) {
          if (r.qty > r.stok) throw new AppError('Stok tidak cukup untuk ' + r.nama);
          total += r.harga * r.qty;
        }
        const [ins] = await conn.query(
          'INSERT INTO orders (user_id, status, nama_penerima, hp_penerima, alamat, pengiriman, pembayaran, total) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [uid, 'Diproses', alamat.nama, alamat.hp, alamat.detail, pengiriman, pembayaran, total]);
        await conn.query('INSERT INTO order_items (order_id, product_id, nama, harga, qty) VALUES ?', [rows.map(r => [ins.insertId, r.id, r.nama, r.harga, r.qty])]);
        for (const r of rows) {
          const [u] = await conn.query('UPDATE products SET stok = stok - ? WHERE id = ? AND stok >= ?', [r.qty, r.id, r.qty]);
          if (u.affectedRows !== 1) throw new AppError('Stok tidak cukup untuk ' + r.nama);
        }
        await conn.query('DELETE FROM cart_items WHERE user_id = ?', [uid]);
        await conn.commit();
        return orderById(ins.insertId);
      } catch (e) { try { await conn.rollback(); } catch (_) {} throw e; }
      finally { conn.release(); }
    },
    async listOrders(uid) {
      const [rows] = await pool.query('SELECT * FROM orders WHERE user_id = ? ORDER BY id', [uid]);
      return hydrate(rows);
    },

    // Satu ulasan berlaku untuk semua produk di pesanan itu (satu baris reviews per produk).
    async addReview(uid, no, rating, komentar) {
      const id = idOf(no);
      const [[o]] = await pool.query('SELECT id, status FROM orders WHERE id = ? AND user_id = ?', [id, uid]);
      if (!o) throw new AppError('Pesanan tidak ditemukan.', 404);
      if (o.status !== 'Selesai') throw new AppError('Ulasan hanya bisa diberikan setelah pesanan selesai.');
      const [[ada]] = await pool.query('SELECT 1 AS x FROM reviews WHERE order_id = ? LIMIT 1', [id]);
      if (ada) throw new AppError('Pesanan ini sudah diulas.');
      try {
        await pool.query('INSERT INTO reviews (order_id, user_id, product_id, rating, komentar) SELECT ?, ?, product_id, ?, ? FROM order_items WHERE order_id = ?',
          [id, uid, rating, komentar, id]);
      } catch (e) { if (e.code === 'ER_DUP_ENTRY') throw new AppError('Pesanan ini sudah diulas.'); throw e; }
      return orderById(id);
    },

    // ---- Khusus admin ----
    async adminListOrders() {
      const [rows] = await pool.query('SELECT o.*, u.nama AS u_nama, u.email AS u_email FROM orders o JOIN users u ON u.id = o.user_id ORDER BY o.id DESC');
      const lengkap = await hydrate(rows);
      return lengkap.map((o, i) => ({ ...o, pembeli: { nama: rows[i].u_nama, email: rows[i].u_email } }));
    },
    async adminCreateProduct(d) {
      const [[k]] = await pool.query('SELECT id FROM categories WHERE id = ?', [d.kategoriId]);
      if (!k) throw new AppError('Kategori tidak ditemukan.');
      const [r] = await pool.query('INSERT INTO products (category_id, nama, deskripsi, bahan, asal, harga, stok, gambar, galeri) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [d.kategoriId, d.nama, d.deskripsi, d.bahan, d.asal, d.harga, d.stok, d.gambar, JSON.stringify([d.gambar])]);
      return (await this.listProducts()).find(p => p.id === r.insertId);
    },
    async adminUpdateProduct(id, d) {
      const [[lama]] = await pool.query('SELECT galeri FROM products WHERE id = ?', [id]);
      if (!lama) throw new AppError('Produk tidak ditemukan.', 404);
      const [[k]] = await pool.query('SELECT id FROM categories WHERE id = ?', [d.kategoriId]);
      if (!k) throw new AppError('Kategori tidak ditemukan.');
      await pool.query('UPDATE products SET category_id = ?, nama = ?, deskripsi = ?, bahan = ?, asal = ?, harga = ?, stok = ? WHERE id = ?',
        [d.kategoriId, d.nama, d.deskripsi, d.bahan, d.asal, d.harga, d.stok, id]);
      if (d.gambar) {
        const galeri = [d.gambar, ...galeriOf(lama.galeri).slice(1)];
        await pool.query('UPDATE products SET gambar = ?, galeri = ? WHERE id = ?', [d.gambar, JSON.stringify(galeri), id]);
      }
      return (await this.listProducts()).find(p => p.id === id);
    },
    async adminDeleteProduct(id) {
      const [[ada]] = await pool.query('SELECT 1 AS x FROM order_items WHERE product_id = ? LIMIT 1', [id]);
      if (ada) throw new AppError('Produk ini sudah pernah dipesan, jadi tidak bisa dihapus. Ubah stoknya menjadi 0 saja.');
      await pool.query('DELETE FROM cart_items WHERE product_id = ?', [id]);
      try {
        const [r] = await pool.query('DELETE FROM products WHERE id = ?', [id]);
        if (r.affectedRows !== 1) throw new AppError('Produk tidak ditemukan.', 404);
      } catch (e) { if (e.code === 'ER_ROW_IS_REFERENCED_2') throw new AppError('Produk ini masih dipakai data lain, jadi tidak bisa dihapus.'); throw e; }
    },

    async adminKirim(no, kurir, resi) {
      const id = idOf(no);
      const [[o]] = await pool.query('SELECT status FROM orders WHERE id = ?', [id]);
      if (!o) throw new AppError('Pesanan tidak ditemukan.', 404);
      if (o.status !== 'Diproses') throw new AppError('Pesanan ini tidak bisa dikirim.');
      const [u] = await pool.query("UPDATE orders SET status = 'Dikirim', kurir = ?, resi = ? WHERE id = ? AND status = 'Diproses'", [kurir, resi, id]);
      if (u.affectedRows !== 1) throw new AppError('Pesanan ini tidak bisa dikirim.');
      return orderById(id);
    },
    async adminSelesai(no) {
      const id = idOf(no);
      const [[o]] = await pool.query('SELECT status FROM orders WHERE id = ?', [id]);
      if (!o) throw new AppError('Pesanan tidak ditemukan.', 404);
      if (o.status !== 'Dikirim') throw new AppError('Hanya pesanan yang sudah dikirim yang bisa diselesaikan.');
      const [u] = await pool.query("UPDATE orders SET status = 'Selesai' WHERE id = ? AND status = 'Dikirim'", [id]);
      if (u.affectedRows !== 1) throw new AppError('Hanya pesanan yang sudah dikirim yang bisa diselesaikan.');
      return orderById(id);
    }
  };
};
