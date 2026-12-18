const express = require('express');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const { AppError } = require('./errors');

// Penyimpanan: MySQL jika DB_HOST diatur, selain itu memori (data hilang saat server dimatikan).
const repo = process.env.DB_HOST
  ? require('./repo-mysql')({
      host: process.env.DB_HOST, port: Number(process.env.DB_PORT) || 3306,
      user: process.env.DB_USER || 'root', password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME || 'mahkota_papua'
    })
  : require('./repo-memory')();

const app = express();
// Unggah foto produk membawa gambar (base64) sehingga batasnya lebih besar; jalur lain tetap 100 KB.
const jsonKecil = express.json({ limit: '100kb' }), jsonBesar = express.json({ limit: '3mb' });
app.use((req, res, next) => (req.path === '/api/admin/upload' ? jsonBesar : jsonKecil)(req, res, next));
app.use(express.static(path.join(__dirname, '../frontend')));

// Bungkus handler agar galat asinkron menjadi respons JSON (Express 4 tidak menangkapnya sendiri).
const h = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(e => {
  if (e instanceof AppError) return res.status(e.status).json({ error: e.message });
  console.error(e);
  res.status(500).json({ error: 'Terjadi kesalahan di server.' });
});

const str = (v, max) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

// Password: scrypt dengan garam acak per pengguna. Format tersimpan: garam$hash
const hashPw = p => { const s = crypto.randomBytes(16).toString('hex'); return s + '$' + crypto.scryptSync(p, s, 32).toString('hex'); };
const DUMMY = hashPw('dummy');
function cekPw(p, tersimpan) {
  const [s, hx] = tersimpan.split('$');
  const a = crypto.scryptSync(p, s, 32), b = Buffer.from(hx, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Sesi login disimpan di memori; kedaluwarsa 7 hari. Setelah server dimulai ulang, pengguna masuk lagi.
const sessions = new Map();
const SESI_MS = 7 * 24 * 3600 * 1000;
const auth = (req, res, next) => {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  const s = sessions.get(token);
  if (!s || s.exp < Date.now()) { sessions.delete(token); return res.status(401).json({ error: 'Silakan masuk dulu.' }); }
  req.user = s; next();
};

app.post('/api/register', h(async (req, res) => {
  const nama = str(req.body.nama, 80), email = str(req.body.email, 120).toLowerCase(), hp = str(req.body.hp, 20), password = req.body.password;
  if (!nama || !email || !hp || typeof password !== 'string' || !password) throw new AppError('Semua kolom wajib diisi.');
  if (password.length < 6) throw new AppError('Password minimal 6 karakter.');
  const peran = req.body.peran === 'admin' ? 'admin' : 'pembeli';
  await repo.createUser({ nama, email, hp, passwordHash: hashPw(password), peran });
  res.json({ ok: true });
}));

app.post('/api/login', h(async (req, res) => {
  const email = str(req.body.email, 120).toLowerCase(), password = typeof req.body.password === 'string' ? req.body.password : '';
  const u = await repo.findUserByEmail(email);
  const benar = cekPw(password, u ? u.passwordHash : DUMMY); // tetap menghitung agar waktunya sama
  if (!u || !benar) throw new AppError('Email atau password salah.', 401);
  // Halaman pembeli dan halaman admin terpisah: akun admin tidak bisa masuk lewat form pembeli, dan sebaliknya.
  const minta = req.body.peran === 'admin' ? 'admin' : 'pembeli';
  if (u.peran !== minta) throw new AppError(minta === 'admin' ? 'Akun ini bukan akun admin.' : 'Akun admin masuk lewat logo Mahkota Papua.', 403);
  const token = crypto.randomBytes(16).toString('hex');
  sessions.set(token, { id: u.id, nama: u.nama, email: u.email, hp: u.hp, peran: u.peran, exp: Date.now() + SESI_MS });
  res.json({ token, user: { nama: u.nama, email: u.email, hp: u.hp, peran: u.peran } });
}));

// Pengiriman email belum dipasang; jawaban sengaja sama agar email terdaftar tidak bisa ditebak.
app.post('/api/lupa', (req, res) => {
  res.json({ ok: true, pesan: 'Jika email terdaftar, tautan reset akan dikirim.' });
});

app.get('/api/products', h(async (req, res) => res.json(await repo.listProducts())));
app.get('/api/kategori', h(async (req, res) => res.json(await repo.listKategori())));

const pembeli = (req, res, next) => (req.user.peran === 'admin' ? res.status(403).json({ error: 'Fitur ini khusus pembeli.' }) : next());

/* ---------- Keranjang (tabel cart_items) ---------- */
app.get('/api/cart', auth, pembeli, h(async (req, res) => res.json(await repo.cartList(req.user.id))));
app.post('/api/cart', auth, pembeli, h(async (req, res) => {
  const { id, qty } = req.body;
  if (!int(id, 1, 1e9) || !int(qty, 1, 1000)) throw new AppError('Data keranjang tidak valid.');
  res.json(await repo.cartAdd(req.user.id, id, qty));
}));
app.put('/api/cart/:id', auth, pembeli, h(async (req, res) => {
  const id = Number(req.params.id), qty = req.body.qty;
  if (!int(id, 1, 1e9) || !int(qty, 1, 1000)) throw new AppError('Data keranjang tidak valid.');
  res.json(await repo.cartSet(req.user.id, id, qty));
}));
app.delete('/api/cart/:id', auth, pembeli, h(async (req, res) => {
  const id = Number(req.params.id);
  if (!int(id, 1, 1e9)) throw new AppError('Data keranjang tidak valid.');
  res.json(await repo.cartRemove(req.user.id, id));
}));

/* ---------- Pesanan ---------- */
// Pesanan dibuat dari keranjang di server (bukan dari data kiriman browser), lalu keranjang dikosongkan.
app.post('/api/orders', auth, pembeli, h(async (req, res) => {
  const { alamat, pengiriman, pembayaran } = req.body;
  const a = { nama: str(alamat?.nama, 80), hp: str(alamat?.hp, 20), detail: str(alamat?.detail, 300) };
  if (!a.nama || !a.hp || !a.detail) throw new AppError('Lengkapi alamat pengiriman.');
  if (!str(pengiriman, 40) || !str(pembayaran, 40)) throw new AppError('Pilih metode pengiriman dan pembayaran.');
  res.json(await repo.createOrder(req.user.id, { alamat: a, pengiriman: str(pengiriman, 40), pembayaran: str(pembayaran, 40) }));
}));
app.get('/api/orders', auth, pembeli, h(async (req, res) => res.json(await repo.listOrders(req.user.id))));

app.post('/api/orders/:no/ulasan', auth, pembeli, h(async (req, res) => {
  const rating = req.body.rating, komentar = str(req.body.komentar, 300);
  if (!int(rating, 1, 5)) throw new AppError('Pilih bintang 1 sampai 5.');
  res.json(await repo.addReview(req.user.id, req.params.no, rating, komentar));
}));

/* ---------- Admin: kelola pesanan dan produk ---------- */
const admin = (req, res, next) => (req.user.peran === 'admin' ? next() : res.status(403).json({ error: 'Khusus admin.' }));

app.get('/api/admin/pesanan', auth, admin, h(async (req, res) => res.json(await repo.adminListOrders())));
app.post('/api/admin/pesanan/:no/kirim', auth, admin, h(async (req, res) => {
  const kurir = str(req.body.kurir, 20), resi = str(req.body.resi, 30);
  if (!['JNE', 'J&T', 'SiCepat'].includes(kurir)) throw new AppError('Kurir tidak valid.');
  if (!/^[A-Za-z0-9-]{4,30}$/.test(resi)) throw new AppError('Nomor resi tidak valid.');
  res.json(await repo.adminKirim(req.params.no, kurir, resi));
}));
app.post('/api/admin/pesanan/:no/selesai', auth, admin, h(async (req, res) => res.json(await repo.adminSelesai(req.params.no))));

// Memeriksa isian produk. Gambar hanya boleh berupa berkas di folder img (bawaan atau hasil unggah).
function produkDari(b, wajibGambar) {
  const d = { nama: str(b.nama, 80), deskripsi: str(b.deskripsi, 2000), bahan: str(b.bahan, 60), asal: str(b.asal, 60),
    harga: b.harga, stok: b.stok, kategoriId: b.kategoriId, gambar: str(b.gambar, 255) };
  if (!d.nama || !d.deskripsi) throw new AppError('Nama dan deskripsi wajib diisi.');
  if (!int(d.harga, 1, 100000000)) throw new AppError('Harga harus bilangan bulat lebih dari 0.');
  if (!int(d.stok, 0, 100000)) throw new AppError('Stok harus bilangan bulat 0 atau lebih.');
  if (!int(d.kategoriId, 1, 1e9)) throw new AppError('Pilih kategori.');
  if (d.gambar && !/^img\/(upload\/)?[A-Za-z0-9._-]+\.(png|jpe?g|webp)$/.test(d.gambar)) throw new AppError('Foto tidak valid.');
  if (wajibGambar && !d.gambar) throw new AppError('Foto produk wajib diisi.');
  return d;
}
const idProduk = req => { const id = Number(req.params.id); if (!int(id, 1, 1e9)) throw new AppError('Produk tidak valid.'); return id; };
app.post('/api/admin/produk', auth, admin, h(async (req, res) => res.json(await repo.adminCreateProduct(produkDari(req.body, true)))));
app.put('/api/admin/produk/:id', auth, admin, h(async (req, res) => res.json(await repo.adminUpdateProduct(idProduk(req), produkDari(req.body, false)))));
app.delete('/api/admin/produk/:id', auth, admin, h(async (req, res) => { await repo.adminDeleteProduct(idProduk(req)); res.json({ ok: true }); }));

// Unggah foto: isi berkas diperiksa dari byte awalnya (bukan dari nama), maksimal 2 MB, nama berkas dibuat acak.
const FOLDER_UNGGAH = path.join(__dirname, '../frontend/img/upload');
app.post('/api/admin/upload', auth, admin, h(async (req, res) => {
  const b64 = typeof req.body.data === 'string' ? req.body.data : '';
  if (!/^[A-Za-z0-9+/=]+$/.test(b64)) throw new AppError('Berkas foto tidak valid.');
  const buf = Buffer.from(b64, 'base64');
  if (!buf.length || buf.length > 2 * 1024 * 1024) throw new AppError('Ukuran foto maksimal 2 MB.');
  const ext = buf.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) ? 'png'
    : buf.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')) ? 'jpg'
    : buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP' ? 'webp' : '';
  if (!ext) throw new AppError('Foto harus berformat PNG, JPG, atau WEBP.');
  fs.mkdirSync(FOLDER_UNGGAH, { recursive: true });
  const nama = crypto.randomBytes(8).toString('hex') + '.' + ext;
  fs.writeFileSync(path.join(FOLDER_UNGGAH, nama), buf);
  res.json({ gambar: 'img/upload/' + nama });
}));

repo.init().then(() => {
  app.listen(3000, () => console.log(`Penyimpanan: ${repo.nama}. Buka http://localhost:3000`));
}).catch(e => {
  console.error('Gagal menyiapkan penyimpanan:', e.message);
  process.exit(1);
});
