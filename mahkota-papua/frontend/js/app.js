const $app = document.getElementById('app'), $nav = document.getElementById('nav');
const rp = n => 'Rp' + n.toLocaleString('id-ID');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
let token = localStorage.getItem('token'), user = get('user', null), cart = [], cartLoaded = false, products = [], kategori = [];
let tabBeli = 'Diproses', filterKat = 0, tabAdm = 'Pesanan', fPes = 'Diproses';

function logout() {
  localStorage.removeItem('token'); localStorage.removeItem('user'); localStorage.removeItem('lastOrder'); token = user = null; cart = []; cartLoaded = false; products = []; location.hash = '#/masuk';
}
async function api(url, method = 'GET', body) {
  const res = await fetch('/api' + url, {
    method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    body: body && JSON.stringify(body)
  });
  const data = await res.json();
  if (res.status === 401 && token) { logout(); throw new Error('Sesi berakhir. Silakan masuk lagi.'); }
  if (!res.ok) throw new Error(data.error || 'Terjadi kesalahan.');
  return data;
}

// Ikon bergaya garis (dibuat sendiri; ganti dengan SVG dari Figma bila sudah diekspor).
const P = {
  back: '<path d="m15 18-6-6 6-6"/>',
  next: '<path d="m9 18 6-6-6-6"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  cart: '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',
  home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>'
};
const ic = (n, s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;
const bintang = (n, s = 18) => [1, 2, 3, 4, 5].map(i => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="${i <= n ? '#D9A441' : 'none'}" stroke="#D9A441" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`).join('');

const navItems = [['beranda', 'Beranda', 'home'], ['keranjang', 'Keranjang', 'cart'], ['akun', 'Akun', 'user']];
$nav.innerHTML = navItems.map(([r, t, i]) => `<a href="#/${r}" data-r="${r}">${ic(i, 25)}${t}</a>`).join('');

function toast(msg) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.append(t);
  setTimeout(() => t.remove(), 2500);
}
// Dialog. Mengembalikan elemen overlay; tutup lewat close().
function overlay(html) {
  const o = document.createElement('div'); o.className = 'ovl ovl-modal';
  o.innerHTML = `<div class="dialog" role="dialog" aria-modal="true">${html}</div>`;
  const close = () => { o.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = e => e.key === 'Escape' && close();
  o.addEventListener('click', e => { if (e.target === o) close(); });
  document.addEventListener('keydown', onKey);
  o.querySelectorAll('[data-batal]').forEach(b => b.onclick = close);
  o.close = close; document.body.append(o);
  return o;
}

const field = (id, label, type = 'text', ph = '') =>
  `<label for="${id}">${label}</label><input id="${id}" type="${type}" placeholder="${ph}">`;
const val = id => document.getElementById(id).value.trim();
const err = m => document.getElementById('err').textContent = m;
const back = t => `<div class="judul"><button class="back" onclick="history.back()" aria-label="Kembali">${ic('back')}</button><h1>${t}</h1></div>`;
const prod = id => products.find(p => p.id == id);
const foto = (p, cls = '') => `<img class="${cls}" src="${esc(p.gambar)}" alt="${esc(p.nama)}">`;
const tabs = (list, aktif, kelas = '') => `<div class="tabs ${kelas}" role="tablist">${list.map(([k, t]) => `<button role="tab" aria-selected="${k === aktif}" class="${k === aktif ? 'on' : ''}" data-tab="${esc(k)}">${esc(t)}</button>`).join('')}</div>`;
const jmlItem = o => o.items.reduce((s, i) => s + i.qty, 0);
const judulPesanan = o => `${esc(o.items[0].nama)}${o.items.length > 1 ? ` +${o.items.length - 1} lainnya` : ''} (${jmlItem(o)} item)`;
const total = () => cart.reduce((s, i) => s + prod(i.id).harga * i.qty, 0);

const pages = {
  masuk: () => `<div class="auth-masuk"><a class="logo-link" href="#/admin-masuk" aria-label="Logo Mahkota Papua (khusus admin: tekan untuk masuk atau daftar admin)"><img class="logo-img" src="img/logo.png" alt="Logo Mahkota Papua">
    <div class="brand">MAHKOTA PAPUA</div></a><h2>Masuk ke akunmu</h2>
    <p class="sub">Gunakan email yang sudah terdaftar</p>
    ${field('email', 'Email', 'email', 'contoh@gmail.com')}${field('pw', 'Password', 'password', '••••••••')}
    <div class="ingat"><label class="cek"><input type="checkbox" id="ingat"> Ingat Saya</label><a href="#/lupa" class="lupa">Lupa Password?</a></div>
    <p class="err" id="err"></p><button class="btn" id="go">MASUK</button>
    <p class="bawah">Belum punya akun? <a href="#/daftar">Daftar di sini</a></p></div>`,
  daftar: () => `<div class="auth-daftar"><div class="top-daftar"><button class="back-sm" onclick="history.back()" aria-label="Kembali">${ic('back', 20)}</button>
    <a class="mini-brand" href="#/admin-daftar" aria-label="Logo Mahkota Papua (khusus admin: tekan untuk daftar atau masuk admin)"><img src="img/logo.png" alt=""><span>MAHKOTA PAPUA</span></a></div>
    <h1>Daftar Akun Baru</h1><p class="sub">Isi data berikut untuk mulai berbelanja</p>
    ${field('nama', 'Nama Lengkap', 'text', 'Masukkan nama anda')}${field('email', 'Email', 'email', 'Masukkan email anda')}
    ${field('hp', 'No. HP', 'tel', 'Masukkan no. hp anda')}${field('pw', 'Password', 'password', 'Buat password')}
    ${field('pw2', 'Konfirmasi password', 'password', 'Ulangi password')}
    <p class="err" id="err"></p><button class="btn" id="go">DAFTAR</button>
    <p class="bawah">Sudah punya akun? <a class="tebal" href="#/masuk">MASUK</a></p></div>`,
  'admin-masuk': () => `<div class="auth-masuk"><img class="logo-img" src="img/logo.png" alt="Logo Mahkota Papua">
    <div class="brand">MAHKOTA PAPUA</div><div class="lencana">ADMIN</div><h2>Masuk Admin</h2>
    <p class="sub">Khusus pengelola toko</p>
    ${field('email', 'Email', 'email', 'email admin')}${field('pw', 'Password', 'password', '••••••••')}
    <p class="err" id="err"></p><button class="btn" id="go">MASUK ADMIN</button>
    <p class="bawah dekat">Belum punya akun admin? <a href="#/admin-daftar">Daftar admin</a></p>
    <p class="bawah dekat"><a href="#/masuk">← Kembali ke halaman pembeli</a></p></div>`,
  'admin-daftar': () => `<div class="auth-daftar"><div class="top-daftar"><button class="back-sm" onclick="location.hash='#/admin-masuk'" aria-label="Kembali">${ic('back', 20)}</button>
    <div class="mini-brand"><img src="img/logo.png" alt=""><span>MAHKOTA PAPUA</span></div></div>
    <div class="lencana kiri">ADMIN</div><h1>Daftar Admin</h1><p class="sub">Isi data berikut untuk menjadi admin</p>
    ${field('nama', 'Nama Lengkap', 'text', 'Masukkan nama anda')}${field('email', 'Email', 'email', 'Masukkan email anda')}
    ${field('hp', 'No. HP', 'tel', 'Masukkan no. hp anda')}${field('pw', 'Password', 'password', 'Buat password')}${field('pw2', 'Konfirmasi password', 'password', 'Ulangi password')}
    <p class="err" id="err"></p><button class="btn" id="go">DAFTAR ADMIN</button>
    <p class="bawah">Sudah punya akun? <a class="tebal" href="#/admin-masuk">MASUK</a></p></div>`,
  admin: () => `<div class="bar"><img src="img/logo.png" alt=""><b>MAHKOTA PAPUA<br>ADMIN</b>
    <button class="keluar" id="out">Keluar</button></div>
    <p class="muted" style="margin-bottom:12px">Halo, ${esc(user?.nama)}</p>
    <div id="stat" class="stat"></div><div id="adm-tabs"></div><div id="adm"><p class="muted tengah">Memuat...</p></div>`,
  lupa: () => `<div class="auth-daftar"><div class="top-daftar"><button class="back-sm" onclick="history.back()" aria-label="Kembali">${ic('back', 20)}</button>
    <div class="mini-brand"><img src="img/logo.png" alt=""><span>MAHKOTA PAPUA</span></div></div>
    <h1>Lupa Password</h1><p class="sub">Masukkan email yang terdaftar. Kami akan mengirim tautan untuk mengatur ulang password.</p>
    ${field('email', 'Email', 'email', 'contoh@gmail.com')}
    <p class="err" id="err" aria-live="polite"></p><button class="btn" id="go">KIRIM TAUTAN RESET</button></div>`,
  beranda: () => {
    const promo = [['Mahkota Pilihan Minggu Ini', 2, 1], ['Koleksi Mahkota Bulu', 0, 3], ['Mahkota Etnik Papua', 3, 2]];
    const g = i => products[i] || products[0];
    return `<div class="bar"><img src="img/logo.png" alt=""><b>MAHKOTA PAPUA</b>
      <a class="ikon-btn" href="#/keranjang" aria-label="Keranjang">${ic('cart')}</a></div>
    <div class="cari">${ic('search', 20)}<input id="q" placeholder="Cari......" aria-label="Cari produk"></div>
    <div class="slider" id="slider">${promo.map(([t, a, b]) => `<div class="slide"><small>PROMO</small><h3>${t}</h3>
      ${foto(g(a), 'f1')}${foto(g(b), 'f2')}</div>`).join('')}</div>
    <div class="dots" id="dots"><i class="on"></i><i></i><i></i></div>
    <h2 class="sec">Produk</h2><div id="fil"></div><div class="grid" id="list"></div>`;
  },
  produk: id => { const p = prod(id); return !p ? '<p>Produk tidak ditemukan.</p>' : `
    <div class="detail-top"><button class="back" onclick="history.back()" aria-label="Kembali">${ic('back')}</button>
      <h1>Detail Produk</h1><a class="back" href="#/beranda" aria-label="Cari">${ic('search')}</a>
      <a class="back" href="#/keranjang" aria-label="Keranjang">${ic('cart')}</a></div>
    <div class="utama"><img id="utama" src="${esc(p.galeri[0])}" alt="${esc(p.nama)}"></div>
    <div class="thumbs">${p.galeri.map((s, i) => `<button data-s="${esc(s)}" class="${i ? '' : 'on'}" aria-label="Foto ${i + 1}"><img src="${esc(s)}" alt=""></button>`).join('')}</div>
    <h2 class="nama-d">${esc(p.nama)}</h2><p class="harga-d">${rp(p.harga)}</p>
    <p class="desc">${esc(p.deskripsi)}</p>
    <div class="jumlah"><b>Jumlah</b><div class="qty"><button id="min" disabled aria-label="Kurangi">−</button><span id="n">1</span><button id="plus" aria-label="Tambah">+</button></div>
    <span class="stok">Stok: ${p.stok}</span></div>
    <div class="aksi"><button class="btn alt" id="add">+ KERANJANG</button><button class="btn" id="buy">BELI SEKARANG</button></div>`; },
  keranjang: () => back('Keranjang') + (cart.length ? cart.map(i => { const p = prod(i.id); return `<div class="item">
    <div class="foto">${foto(p)}</div>
    <div class="info"><b>${esc(p.nama)}</b><p class="price">${rp(p.harga)}</p>
      <div class="qty kecil-q"><button data-min="${i.id}" aria-label="Kurangi" ${i.qty <= 1 ? 'disabled' : ''}>−</button><span>${i.qty}</span><button data-plus="${i.id}" aria-label="Tambah" ${i.qty >= p.stok ? 'disabled' : ''}>+</button></div></div>
    <button class="hapus" data-del="${i.id}" aria-label="Hapus">${ic('trash', 20)}</button></div>`; }).join('') +
    `<div class="total-box"><div class="baris"><span>Total</span><b>${rp(total())}</b></div><a class="btn kecil" href="#/checkout" style="color:#fff">LANJUT KE CHECKOUT</a></div>`
    : `<div class="kosong"><b>Keranjangmu masih kosong</b><p>Yuk lihat mahkota pilihan dan tambahkan ke keranjang.</p>
    <a class="btn kecil" href="#/beranda" style="color:#fff">MULAI BELANJA</a></div>`),
  checkout: () => !cart.length ? (location.hash = '#/keranjang', '') : back('Checkout') + `<div class="box"><b>Alamat Pengiriman</b>
    <div class="dua"><div><label class="l" for="nama">Nama Penerima</label><input id="nama" value="${esc(user?.nama)}"></div>
    <div><label class="l" for="hp">No. HP</label><input id="hp" type="tel" value="${esc(user?.hp)}"></div></div>
    <label class="l" for="alamat">Alamat Lengkap</label><textarea id="alamat"></textarea></div>
    <div class="box"><b>Metode Pengiriman</b>
    <label class="opt"><input type="radio" name="kirim" value="Reguler (3-5 hari)" checked> <p>Reguler <span>(3-5 hari)</span></p></label>
    <label class="opt"><input type="radio" name="kirim" value="Express (1-2 hari)"> <p>Express <span>(1-2 hari)</span></p></label></div>
    <div class="box"><b>Metode Pembayaran</b>
    <label class="opt"><input type="radio" name="bayar" value="Transfer Bank" checked> <p>Transfer Bank</p></label>
    <label class="opt"><input type="radio" name="bayar" value="QRIS"> <p>QRIS</p></label>
    <label class="opt"><input type="radio" name="bayar" value="COD"> <p>COD <span>(bayar di tempat)</span></p></label></div>
    <div class="box row"><span>Total</span><b class="price" style="font-size:18px">${rp(total())}</b></div>
    <p class="err" id="err"></p><div class="co-btn"><button class="btn" id="go">BUAT PESANAN</button></div>`,
  invoice: () => '<div id="inv"><p class="muted tengah">Memuat invoice...</p></div>',
  pesanan: () => back('Pesanan Saya') + `<div id="tab-wrap"></div><div id="ord"><p class="muted tengah">Memuat...</p></div>`,
  akun: () => `<h1 class="judul-akun">Akun</h1><div class="box" style="margin:16px 0 12px"><b>${esc(user?.nama)}</b><p class="muted">${esc(user?.email)}</p></div>
    <a class="menu-row" href="#/pesanan"><span>Pesanan Saya</span>${ic('next', 20)}</a>
    <button class="btn kecil" id="out">KELUAR</button>`
};

/* ---------- Invoice ---------- */
function htmlInvoice(o) {
  const tgl = new Date(o.tanggal).toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' });
  return `<div class="ceklis kecil-c">✅</div><h1 style="text-align:center">Pesanan Berhasil!</h1>
    <p class="muted" style="text-align:center;margin:8px 0 18px">Terima kasih sudah berbelanja. Simpan invoice ini sebagai bukti pesanan.</p>
    <div class="box invoice"><b>INVOICE</b>
      <div class="row"><span>No. Pesanan</span><b>${esc(o.no)}</b></div>
      <div class="row"><span>Tanggal</span><b>${esc(tgl)}</b></div>
      <div class="row"><span>Status</span><b>${esc(o.status)}</b></div>
      <hr>
      ${o.items.map(i => `<div class="row"><span>${esc(i.nama)}<br><small>${i.qty} × ${rp(i.harga)}</small></span><b>${rp(i.qty * i.harga)}</b></div>`).join('')}
      <hr>
      <div class="row"><span>Total</span><b class="price" style="font-size:18px">${rp(o.total)}</b></div>
      <div class="row"><span>Pengiriman</span><b>${esc(o.pengiriman)}</b></div>
      <div class="row"><span>Pembayaran</span><b>${esc(o.pembayaran)}</b></div>
      <hr>
      <p class="muted kecil-t" style="margin:0">Dikirim ke</p>
      <p style="font-size:14px;margin-top:4px"><b>${esc(o.alamat.nama)}</b> · ${esc(o.alamat.hp)}<br>${esc(o.alamat.detail)}</p></div>
    <a class="btn alt" href="#/pesanan">LIHAT PESANAN SAYA</a><a class="btn kecil" href="#/beranda" style="color:#fff">KEMBALI BERBELANJA</a>`;
}

/* ---------- Pesanan pembeli ---------- */
function kartuBeli(o) {
  const p = prod(o.items[0].id);
  return `<div class="po"><div class="po-row"><div class="foto kecil">${p ? foto(p) : ''}</div>
    <div class="info"><b>${judulPesanan(o)}</b><p class="price">${rp(o.total)}</p>
    <span class="pill">${o.status === 'Selesai' && !o.ulasan ? 'Perlu diulas' : esc(o.status)}</span></div></div>
    <p class="muted kecil-t">${esc(o.no)}${o.resi ? ` · ${esc(o.kurir)} · Resi ${esc(o.resi)}` : ''} · <a href="#/invoice/${encodeURIComponent(o.no)}">Lihat invoice</a></p>
    ${o.ulasan ? `<div class="ulasan"><span class="bt">${bintang(o.ulasan.rating, 16)}</span><p>${esc(o.ulasan.komentar)}</p></div>` : ''}
    ${o.status === 'Selesai' && !o.ulasan ? `<button class="btn kecil sm2" data-ulas="${esc(o.no)}">BERI ULASAN</button>` : ''}</div>`;
}
function bukaUlasan(no, redraw) {
  let nilai = 5;
  const o = overlay(`<h3>Beri Ulasan</h3><p class="muted">Pesanan ${esc(no)}</p>
    <div class="bintang" id="bt" role="radiogroup" aria-label="Nilai">${bintang(5, 32)}</div>
    <label class="l" for="kom">Komentar (opsional)</label><textarea id="kom" maxlength="300"></textarea>
    <p class="err" id="uerr"></p>
    <div class="dua2"><button class="btn alt" data-batal>BATAL</button><button class="btn kecil" id="kirim-u">KIRIM</button></div>`);
  const bt = o.querySelector('#bt');
  const gambar = () => { bt.innerHTML = bintang(nilai, 32); [...bt.children].forEach((s, i) => s.onclick = () => { nilai = i + 1; gambar(); }); };
  gambar();
  o.querySelector('#kirim-u').onclick = async () => { try {
    await api(`/orders/${encodeURIComponent(no)}/ulasan`, 'POST', { rating: nilai, komentar: o.querySelector('#kom').value });
    o.close(); toast('Terima kasih atas ulasanmu.'); redraw(true);
  } catch (e) { o.querySelector('#uerr').textContent = e.message; } };
}

// Login bersama untuk pembeli dan admin; server memeriksa bahwa peran akun sesuai dengan halaman yang dipakai.
async function masukSebagai(peran) {
  const d = await api('/login', 'POST', { email: val('email'), password: val('pw'), peran });
  token = d.token; user = d.user; cartLoaded = false; cart = [];
  localStorage.setItem('token', token); localStorage.setItem('user', JSON.stringify(user));
}

/* ---------- Admin: kelola pesanan dan produk ---------- */
const tglP = t => new Date(t).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
const fd = (id, label, type = 'text', v = '') => `<label class="l" for="${id}">${label}</label><input id="${id}" type="${type}" value="${esc(v)}">`;
const tanya = (teks, aksi) => { const o = overlay(`<h3>Konfirmasi</h3><p class="muted">${esc(teks)}</p><p class="err" id="uerr"></p>
  <div class="dua2"><button class="btn alt" data-batal>BATAL</button><button class="btn kecil" id="ya">YA</button></div>`);
  o.querySelector('#ya').onclick = async () => { try { await aksi(); o.close(); } catch (e) { o.querySelector('#uerr').textContent = e.message; } }; };
const keB64 = f => new Promise((ok, gagal) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => gagal(new Error('Foto tidak bisa dibaca.')); r.readAsDataURL(f); });

function kartuPesananAdmin(o) {
  return `<div class="po"><div class="po-row"><div class="info"><b>${esc(o.no)} · ${esc(o.pembeli.nama)}</b>
    <p class="muted kecil-t" style="margin-top:2px">${esc(o.pembeli.email)} · ${esc(tglP(o.tanggal))}</p></div><span class="pill">${esc(o.status)}</span></div>
    <div class="isi-p">${o.items.map(i => `<div class="row"><span>${esc(i.nama)} × ${i.qty}</span><b>${rp(i.harga * i.qty)}</b></div>`).join('')}
    <div class="row"><span>Total</span><b class="price">${rp(o.total)}</b></div></div>
    <p class="muted kecil-t">Kirim ke: <b>${esc(o.alamat.nama)}</b> · ${esc(o.alamat.hp)}<br>${esc(o.alamat.detail)}<br>${esc(o.pengiriman)} · ${esc(o.pembayaran)}${o.resi ? `<br>${esc(o.kurir)} · Resi ${esc(o.resi)}` : ''}</p>
    ${o.ulasan ? `<div class="ulasan"><span class="bt">${bintang(o.ulasan.rating, 14)}</span><p>${esc(o.ulasan.komentar)}</p></div>` : ''}
    ${o.status === 'Diproses' ? `<button class="btn kecil sm2" data-kirim="${esc(o.no)}">KIRIM PESANAN</button>` : ''}
    ${o.status === 'Dikirim' ? `<button class="btn kecil sm2" data-selesai="${esc(o.no)}">TANDAI SELESAI</button>` : ''}</div>`;
}
function kartuProdukAdmin(p) {
  return `<div class="po"><div class="po-row"><div class="foto kecil">${foto(p)}</div>
    <div class="info"><b>${esc(p.nama)}</b><p class="price">${rp(p.harga)}</p>
    <span class="muted kecil-t">Stok: ${p.stok}${p.stok === 0 ? ' (habis)' : ''} · ${esc(p.kategori)}</span></div></div>
    <div class="dua2" style="margin-top:12px"><button class="btn alt" data-ubah="${p.id}">UBAH</button><button class="btn alt" data-hapus="${p.id}">HAPUS</button></div></div>`;
}
function formProduk(p, simpan) {
  const o = overlay(`<h3>${p ? 'Ubah Produk' : 'Tambah Produk'}</h3>
    ${fd('f-nama', 'Nama produk', 'text', p?.nama)}
    <label class="l" for="f-kat">Kategori</label><select id="f-kat">${kategori.map(k => `<option value="${k.id}" ${p?.kategoriId === k.id ? 'selected' : ''}>${esc(k.nama)}</option>`).join('')}</select>
    <div class="dua"><div>${fd('f-harga', 'Harga (Rp)', 'number', p?.harga)}</div><div>${fd('f-stok', 'Stok', 'number', p?.stok)}</div></div>
    <div class="dua"><div>${fd('f-bahan', 'Bahan', 'text', p?.bahan)}</div><div>${fd('f-asal', 'Asal', 'text', p?.asal)}</div></div>
    <label class="l" for="f-desk">Deskripsi</label><textarea id="f-desk">${esc(p?.deskripsi)}</textarea>
    <label class="l" for="f-foto">Foto produk (PNG, JPG, WEBP, maks. 2 MB)${p ? ' — kosongkan jika tidak diganti' : ''}</label>
    ${p ? `<img class="pratinjau" src="${esc(p.gambar)}" alt="">` : ''}<input id="f-foto" type="file" accept="image/png,image/jpeg,image/webp">
    <p class="err" id="uerr"></p>
    <div class="dua2"><button class="btn alt" data-batal>BATAL</button><button class="btn kecil" id="simpan">SIMPAN</button></div>`);
  o.querySelector('#simpan').onclick = async () => { try {
    const f = o.querySelector('#f-foto').files[0];
    if (f && f.size > 2 * 1024 * 1024) throw new Error('Ukuran foto maksimal 2 MB.');
    if (!p && !f) throw new Error('Foto produk wajib diisi.');
    const g = f ? (await api('/admin/upload', 'POST', { data: await keB64(f) })).gambar : '';
    const v = id => o.querySelector('#' + id).value.trim();
    await simpan({ nama: v('f-nama'), kategoriId: Number(v('f-kat')), harga: v('f-harga') === '' ? 0 : Number(v('f-harga')), stok: v('f-stok') === '' ? -1 : Number(v('f-stok')),
      bahan: v('f-bahan'), asal: v('f-asal'), deskripsi: v('f-desk'), gambar: g });
    o.close();
  } catch (e) { o.querySelector('#uerr').textContent = e.message; } };
}

const after = {
  masuk: () => {
    const saved = localStorage.getItem('ingat');
    if (saved) { email.value = saved; ingat.checked = true; }
    go.onclick = async () => { try {
      await masukSebagai('pembeli');
      ingat.checked ? localStorage.setItem('ingat', val('email')) : localStorage.removeItem('ingat');
      location.hash = '#/beranda'; } catch (e) { err(e.message); } }; },
  'admin-masuk': () => go.onclick = async () => { try { await masukSebagai('admin'); location.hash = '#/admin'; } catch (e) { err(e.message); } },
  'admin-daftar': () => go.onclick = async () => {
    if (val('pw') !== val('pw2')) return err('Konfirmasi password tidak sama.');
    try { await api('/register', 'POST', { nama: val('nama'), email: val('email'), hp: val('hp'), password: val('pw'), peran: 'admin' });
      toast('Akun admin dibuat. Silakan masuk.'); location.hash = '#/admin-masuk'; } catch (e) { err(e.message); } },
  daftar: () => go.onclick = async () => {
    if (val('pw') !== val('pw2')) return err('Konfirmasi password tidak sama.');
    try { await api('/register', 'POST', { nama: val('nama'), email: val('email'), hp: val('hp'), password: val('pw') });
      location.hash = '#/masuk'; } catch (e) { err(e.message); } },
  lupa: () => go.onclick = async () => { try {
    const d = await api('/lupa', 'POST', { email: val('email') });
    const m = document.getElementById('err'); m.style.color = 'var(--tanah)'; m.textContent = d.pesan; } catch (e) { err(e.message); } },
  beranda: () => {
    const draw = () => {
      const t = q.value.toLowerCase();
      list.innerHTML = products.filter(p => (!filterKat || p.kategoriId === filterKat) && p.nama.toLowerCase().includes(t))
        .map(p => `<a class="card" href="#/produk/${p.id}"><div class="foto">${foto(p)}</div><b>${esc(p.nama)}</b><span class="price">${rp(p.harga)}</span><span class="btn sm">Beli</span></a>`).join('')
        || '<p class="muted">Produk tidak ditemukan.</p>';
      fil.innerHTML = tabs([['0', 'Semua'], ...kategori.map(k => [String(k.id), k.nama])], String(filterKat), 'fil');
      fil.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { filterKat = +b.dataset.tab; draw(); });
    };
    draw(); q.oninput = draw;
    slider.onscroll = () => { const i = Math.round(slider.scrollLeft / 350);
      [...dots.children].forEach((d, k) => d.classList.toggle('on', k === i)); }; },
  produk: id => { let n = 1; const p = prod(id); if (!p) return;
    const sync = () => { document.getElementById('n').textContent = n; min.disabled = n <= 1; plus.disabled = n >= p.stok; };
    plus.onclick = () => { if (n < p.stok) { n++; sync(); } };
    min.onclick = () => { if (n > 1) { n--; sync(); } };
    document.querySelectorAll('.thumbs button').forEach(b => b.onclick = () => {
      utama.src = b.dataset.s; document.querySelectorAll('.thumbs button').forEach(x => x.classList.toggle('on', x === b)); });
    const put = async () => { cart = await api('/cart', 'POST', { id: +id, qty: n }); };
    add.onclick = async () => { try { await put(); add.textContent = 'Masuk keranjang ✓'; } catch (e) { toast(e.message); } };
    buy.onclick = async () => { try { await put(); location.hash = '#/checkout'; } catch (e) { toast(e.message); } }; },
  keranjang: () => {
    const ubah = async (id, d) => { try { const c = cart.find(i => i.id == id), p = prod(id);
      cart = await api('/cart/' + id, 'PUT', { qty: Math.max(1, Math.min(p.stok, c.qty + d)) }); render(); } catch (e) { toast(e.message); } };
    document.querySelectorAll('[data-min]').forEach(b => b.onclick = () => ubah(b.dataset.min, -1));
    document.querySelectorAll('[data-plus]').forEach(b => b.onclick = () => ubah(b.dataset.plus, 1));
    document.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { try { cart = await api('/cart/' + b.dataset.del, 'DELETE'); render(); } catch (e) { toast(e.message); } });
  },
  checkout: () => { if (!cart.length) return; go.onclick = async () => { try {
    const r = n => document.querySelector(`[name=${n}]:checked`).value;
    const d = await api('/orders', 'POST', { pengiriman: r('kirim'), pembayaran: r('bayar'),
      alamat: { nama: val('nama'), hp: val('hp'), detail: val('alamat') } });
    localStorage.setItem('lastOrder', JSON.stringify(d)); cart = []; products = []; location.hash = '#/invoice/' + encodeURIComponent(d.no);
  } catch (e) { err(e.message); } }; },
  invoice: async no => {
    const last = get('lastOrder', null);
    let o = last && last.no === no ? last : null;
    if (!o) { try { o = (await api('/orders')).find(x => x.no === no); } catch (e) { inv.innerHTML = `<p class="err">${esc(e.message)}</p>`; return; } }
    inv.innerHTML = o ? htmlInvoice(o) : '<p class="muted tengah">Invoice tidak ditemukan.</p>';
  },
  pesanan: () => {
    const T = [['Diproses', 'Diproses'], ['Dikirim', 'Dikirim'], ['Selesai', 'Selesai'], ['Perlu diulas', 'Perlu diulas']];
    let semua = [];
    const draw = async reload => {
      if (reload) { try { semua = await api('/orders'); } catch (e) { ord.innerHTML = `<p class="err">${esc(e.message)}</p>`; return; } }
      document.getElementById('tab-wrap').innerHTML = tabs(T, tabBeli);
      document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tabBeli = b.dataset.tab; draw(); });
      const lst = semua.filter(o => tabBeli === 'Perlu diulas' ? o.status === 'Selesai' && !o.ulasan
        : tabBeli === 'Selesai' ? o.status === 'Selesai' : o.status === tabBeli).reverse();
      ord.innerHTML = lst.length ? lst.map(kartuBeli).join('') : '<p class="muted tengah">Belum ada pesanan.</p>';
      ord.querySelectorAll('[data-ulas]').forEach(b => b.onclick = () => bukaUlasan(b.dataset.ulas, draw));
    };
    draw(true);
  },
  admin: () => {
    out.onclick = logout;
    let pes = [], prods = [];
    const muat = async () => { try { [pes, prods] = await Promise.all([api('/admin/pesanan'), api('/products')]); products = []; return true; }
      catch (e) { adm.innerHTML = `<p class="err">${esc(e.message)}</p>`; return false; } };
    const aksi = async (fn, pesan) => { await fn(); toast(pesan); if (await muat()) draw(); };
    const draw = () => {
      stat.innerHTML = `<div><b>${pes.filter(o => o.status === 'Diproses').length}</b><span>Perlu dikirim</span></div>
        <div><b>${pes.filter(o => o.status === 'Dikirim').length}</b><span>Sedang dikirim</span></div><div><b>${prods.length}</b><span>Produk</span></div>`;
      document.getElementById('adm-tabs').innerHTML = tabs([['Pesanan', 'Pesanan'], ['Produk', 'Produk']], tabAdm);
      document.querySelectorAll('#adm-tabs [data-tab]').forEach(b => b.onclick = () => { tabAdm = b.dataset.tab; draw(); });
      if (tabAdm === 'Pesanan') {
        const T = [['Diproses', 'Diproses'], ['Dikirim', 'Dikirim'], ['Selesai', 'Selesai'], ['Semua', 'Semua']];
        const lst = pes.filter(o => fPes === 'Semua' || o.status === fPes);
        adm.innerHTML = tabs(T, fPes, 'fil') + (lst.length ? lst.map(kartuPesananAdmin).join('') : '<p class="muted tengah">Tidak ada pesanan.</p>');
        adm.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { fPes = b.dataset.tab; draw(); });
        adm.querySelectorAll('[data-kirim]').forEach(b => b.onclick = () => {
          const o = overlay(`<h3>Kirim Pesanan</h3><p class="muted">Pesanan ${esc(b.dataset.kirim)}</p>
            <label class="l" for="k-kurir">Kurir</label><select id="k-kurir"><option>JNE</option><option>J&amp;T</option><option>SiCepat</option></select>
            ${fd('k-resi', 'Nomor resi', 'text', '')}<p class="err" id="uerr"></p>
            <div class="dua2"><button class="btn alt" data-batal>BATAL</button><button class="btn kecil" id="ok">KIRIM</button></div>`);
          o.querySelector('#ok').onclick = async () => { try {
            await aksi(() => api(`/admin/pesanan/${encodeURIComponent(b.dataset.kirim)}/kirim`, 'POST', { kurir: o.querySelector('#k-kurir').value, resi: o.querySelector('#k-resi').value }), 'Pesanan dikirim.');
            o.close();
          } catch (e) { o.querySelector('#uerr').textContent = e.message; } }; });
        adm.querySelectorAll('[data-selesai]').forEach(b => b.onclick = () => tanya(`Tandai pesanan ${b.dataset.selesai} sebagai selesai?`,
          () => aksi(() => api(`/admin/pesanan/${encodeURIComponent(b.dataset.selesai)}/selesai`, 'POST'), 'Pesanan selesai.')));
      } else {
        adm.innerHTML = `<button class="btn kecil" id="tambah" style="margin:0 0 14px">+ TAMBAH PRODUK</button>` + (prods.length ? prods.map(kartuProdukAdmin).join('') : '<p class="muted tengah">Belum ada produk.</p>');
        document.getElementById('tambah').onclick = () => formProduk(null, d => aksi(() => api('/admin/produk', 'POST', d), 'Produk ditambahkan.'));
        adm.querySelectorAll('[data-ubah]').forEach(b => b.onclick = () => { const p = prods.find(x => x.id == b.dataset.ubah);
          formProduk(p, d => aksi(() => api('/admin/produk/' + p.id, 'PUT', d), 'Produk diperbarui.')); });
        adm.querySelectorAll('[data-hapus]').forEach(b => b.onclick = () => { const p = prods.find(x => x.id == b.dataset.hapus);
          tanya(`Hapus produk "${p.nama}"?`, () => aksi(() => api('/admin/produk/' + p.id, 'DELETE'), 'Produk dihapus.')); });
      }
    };
    muat().then(ok => ok && draw());
  },
  akun: () => { out.onclick = logout; }
};

async function render() {
  if (!products.length) [products, kategori] = await Promise.all([api('/products'), api('/kategori')]);
  const isAdmin = user?.peran === 'admin';
  if (token && !isAdmin && !cartLoaded) { cart = await api('/cart'); cartLoaded = true; }
  cart = cart.filter(i => prod(i.id));
  const [, name = 'beranda', arg] = location.hash.split('/');
  const open = ['masuk', 'daftar', 'lupa', 'admin-masuk', 'admin-daftar'].includes(name);
  if (!open && !token) return location.hash = '#/masuk'; // sesuai diagram: halaman login tampil lebih dulu
  if (token && isAdmin && name !== 'admin') return location.hash = '#/admin'; // admin hanya memakai dasbor admin
  if (token && !isAdmin && name.startsWith('admin')) return location.hash = '#/beranda';
  if (!pages[name]) return location.hash = '#/beranda';
  document.body.classList.toggle('putih', open);
  $app.innerHTML = pages[name](arg && decodeURIComponent(arg));
  $nav.hidden = !['beranda', 'akun'].includes(name);
  $nav.querySelectorAll('a').forEach(a => a.classList.toggle('on', a.dataset.r === name));
  after[name]?.(arg && decodeURIComponent(arg)); window.scrollTo(0, 0);
}
addEventListener('hashchange', render);
render().catch(e => { if (e.message.startsWith('Sesi')) return; $app.innerHTML = '<p class="err">Server belum jalan. Jalankan: cd backend && npm start</p>'; });
