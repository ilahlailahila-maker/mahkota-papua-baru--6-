// Data awal katalog. Dipakai oleh penyimpanan MySQL (jika tabel kosong) dan penyimpanan memori.
const deskripsi = 'Topi adat dari bulu kasuari dan manik-manik etnik, ukuran dapat diatur.';
const deskripsiDayak = 'Mahkota Bulu Dayak Premium – Topi adat khas suku Dayak yang dibuat dari perpaduan bulu kasuari asli berkualitas tinggi dan detail manik-manik etnik yang indah. Dilengkapi fitur adjustable (ukuran dapat diatur) sehingga sangat nyaman digunakan untuk acara adat, seni tari, karnaval, maupun sesi foto bertema budaya.';
const img = n => `img/${n}.png`;

module.exports = {
  kategori: [{ id: 1, nama: 'Mahkota Bulu' }, { id: 2, nama: 'Mahkota Etnik' }],
  products: [
    { id: 1, nama: 'M.Bulu Dayak', harga: 155000, stok: 10, deskripsi: deskripsiDayak, kategoriId: 1, bahan: 'Bulu kasuari', asal: 'Dayak', gambar: img('p-dayak'), galeri: [img('p-dayak'), img('p-etnik'), img('p-kasuari-t')] },
    { id: 2, nama: 'M.Bulu Kasuari', harga: 200000, stok: 8, deskripsi, kategoriId: 1, bahan: 'Bulu kasuari', asal: 'Papua', gambar: img('p-kasuari'), galeri: [img('p-kasuari'), img('p-dayak'), img('p-etnik')] },
    { id: 3, nama: 'M.Papua Etnik', harga: 50000, stok: 10, deskripsi, kategoriId: 2, bahan: 'Bulu & manik-manik', asal: 'Papua', gambar: img('p-etnik'), galeri: [img('p-etnik'), img('p-kasuari'), img('p-kasuari-t')] },
    { id: 4, nama: 'M.Bulu Kasuari T', harga: 300000, stok: 10, deskripsi, kategoriId: 1, bahan: 'Bulu kasuari', asal: 'Papua', gambar: img('p-kasuari-t'), galeri: [img('p-kasuari-t'), img('p-dayak'), img('p-kasuari')] }
  ]
};
