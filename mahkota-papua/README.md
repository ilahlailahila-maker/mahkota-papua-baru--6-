# Mahkota Papua

Web e-commerce mahkota adat untuk pembeli, dengan halaman admin terpisah. Tampilan mengikuti desain Figma, alur mengikuti diagram Karya Papua Store.

## Menjalankan (tanpa database, untuk mencoba cepat)
1. Install Node.js (nodejs.org)
2. Di terminal:
   cd backend
   npm install
   npm start
3. Buka http://localhost:3000 (di DevTools pilih tampilan HP).
Tanpa pengaturan database, data disimpan di memori dan hilang saat server dimatikan.

## Menjalankan dengan MySQL (data permanen)
1. Pastikan MySQL atau MariaDB menyala di komputer Anda.
2. Jalankan server dengan pengaturan berikut (ganti sesuai milik Anda):
   Windows (PowerShell):
     $env:DB_HOST="localhost"; $env:DB_USER="root"; $env:DB_PASSWORD="kata-sandi-mysql"; npm start
   Mac/Linux:
     DB_HOST=localhost DB_USER=root DB_PASSWORD=kata-sandi-mysql npm start
   Pengaturan lain (opsional): DB_PORT (3306), DB_NAME (mahkota_papua).
3. Saat pertama menyala, server membuat database, 7 tabel (lihat backend/schema.sql), dan mengisi 4 produk awal.
   Jika berhasil, terminal menampilkan "Penyimpanan: MySQL".
Disarankan membuat pengguna MySQL khusus (bukan root) untuk aplikasi ini.

## Alur pembeli
Login atau daftar -> telusuri katalog (cari dan filter kategori) -> detail produk -> keranjang (atur jumlah)
-> checkout (alamat, pengiriman, pembayaran) -> invoice -> Pesanan Saya (Diproses, Dikirim, Selesai, Perlu diulas) dan ulasan.
Keranjang tersimpan di server (tabel cart_items), jadi tetap ada saat pembeli masuk dari perangkat lain.

## Admin (kelola toko)
Pembeli langsung melihat halaman Masuk dan Daftar. Admin harus menekan **logo Mahkota Papua** di halaman Masuk (atau Daftar) untuk membuka halaman Masuk Admin dan Daftar Admin.
- Daftar admin tidak memakai kode: isi nama, email, no. HP, dan password, lalu masuk. Karena itu siapa pun yang menekan logo bisa mendaftar sebagai admin. Untuk toko sungguhan, batasi pendaftaran admin (misalnya dengan kode atau persetujuan admin pertama).
- Setelah masuk, dasbor admin berisi: ringkasan, **Pesanan** (kirim pesanan dengan kurir dan nomor resi, tandai selesai) dan **Produk** (tambah, ubah, hapus, unggah foto, atur stok dan harga).
- Akun admin tidak bisa masuk lewat form pembeli, dan sebaliknya. Semua jalur /api/admin dijaga di server (wajib login sebagai admin), bukan hanya disembunyikan di tampilan.
- Produk yang sudah pernah dipesan tidak bisa dihapus (agar riwayat pesanan utuh); ubah stoknya menjadi 0.
- Foto unggahan disimpan di frontend/img/upload (PNG/JPG/WEBP, maksimal 2 MB).
- Pada database lama, kolom users.peran ditambahkan otomatis saat server menyala.

## Catatan
- Sesi login disimpan di memori server (berlaku 7 hari). Jika server dimulai ulang, pembeli perlu masuk lagi; data di MySQL tetap aman.
- Fitur "Lupa Password" belum mengirim email.
- Pembayaran belum terhubung ke penyedia pembayaran; metode hanya dicatat pada pesanan.

## Upload ke GitHub
   git init
   git add .
   git commit -m "Mahkota Papua"
   (buat repo kosong di github.com, lalu ikuti perintah dari GitHub)
Jangan menyimpan kata sandi database di dalam kode; gunakan variabel lingkungan seperti di atas.
