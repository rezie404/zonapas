export interface Category {
  name: string;
  slug: string;
  color: string;
  colorDark: string;
  description: string;
}

// colorDark = varian terang warna kategori untuk mode malam (16 Des 2026):
// warna asli terlalu gelap di latar gelap (Pembinaan #0A2540 kontras 1,21:1),
// label kategori memakai colorDark saat .dark lewat kelas .label-kategori
// di global.css. Mode terang tetap memakai color seperti sebelumnya.
export const CATEGORIES: Category[] = [
  { name: 'Pembinaan', slug: 'pembinaan', color: '#0A2540', colorDark: '#93C5FD', description: 'Pembinaan warga binaan: kepribadian, kemandirian, dan program pembinaan di Lapas, Rutan, dan LPKA.' },
  { name: 'Pengamanan', slug: 'pengamanan', color: '#8B1E1E', colorDark: '#FCA5A5', description: 'Pengamanan dan intelijen pemasyarakatan: deteksi dini, pengawasan, dan kesiapsiagaan.' },
  { name: 'Pelayanan', slug: 'pelayanan', color: '#0E7C5B', colorDark: '#6EE7B7', description: 'Pelayanan pemasyarakatan: layanan kunjungan, hak warga binaan, dan layanan publik.' },
  { name: 'Integrasi & Remisi', slug: 'integrasi-remisi', color: '#7C3AED', colorDark: '#C4B5FD', description: 'Program integrasi (Pembebasan Bersyarat, Cuti Bersyarat) dan remisi bagi warga binaan.' },
  { name: 'Kepegawaian', slug: 'kepegawaian', color: '#B45309', colorDark: '#FCD34D', description: 'Kepegawaian: pembinaan pegawai, disiplin, dan pengembangan SDM pemasyarakatan.' },
  { name: 'Sinergi', slug: 'sinergi', color: '#0369A1', colorDark: '#38BDF8', description: 'Sinergi dan kerja sama Kanwil Ditjenpas Bengkulu dengan pemerintah daerah dan instansi lain.' },
  { name: 'Kegiatan UPT', slug: 'kegiatan-upt', color: '#15803D', colorDark: '#86EFAC', description: 'Kegiatan dan liputan dari UPT Pemasyarakatan di lingkungan Kanwil Ditjenpas Bengkulu.' },
  { name: 'Pengembangan Kompetensi', slug: 'pengembangan-kompetensi', color: '#0F766E', colorDark: '#5EEAD4', description: 'Pengembangan kompetensi pegawai dan warga binaan: pelatihan, bimbingan teknis, dan peningkatan kapasitas.' },
  { name: 'Edukasi', slug: 'edukasi', color: '#BE185D', colorDark: '#F9A8D4', description: 'Edukasi dan penyuluhan pemasyarakatan bagi masyarakat, pegawai, dan warga binaan.' },
  { name: 'Pembimbingan', slug: 'pembimbingan', color: '#4338CA', colorDark: '#A5B4FC', description: 'Pembimbingan warga binaan dan pegawai: pendampingan, konseling, dan pembinaan berkelanjutan.' },
  { name: 'Sosial', slug: 'sosial', color: '#C026D3', colorDark: '#F0ABFC', description: 'Kegiatan sosial dan kemasyarakatan: bakti sosial, bantuan sosial, gotong royong, dan kepedulian terhadap masyarakat.' },
  { name: 'IPKEMINDO', slug: 'ipkemindo', color: '#A16207', colorDark: '#FDE047', description: 'Kegiatan dan berita Ikatan Pembimbing Kemasyarakatan Indonesia (IPKEMINDO): kongres, musyawarah, dan kegiatan organisasi DPW IPKEMINDO Bengkulu.' },
  { name: 'Umum', slug: 'umum', color: '#64748B', colorDark: '#CBD5E1', description: 'Berita umum pemasyarakatan yang tidak masuk kategori khusus.' },
];

export function categoryByName(name: string): Category | undefined {
  return CATEGORIES.find((c) => c.name.toLowerCase() === name.toLowerCase());
}

export function categoryBySlug(slug: string): Category | undefined {
  return CATEGORIES.find((c) => c.slug === slug);
}

// URL thumbnail kecil untuk foto sampul artikel (dibuat saat build oleh
// scripts/buat-thumb.mjs ke dist/images/thumbs/). Dipakai kartu daftar
// dan hasil pencarian supaya HP tidak memuat foto sampul ukuran penuh
// (1200px) hanya untuk tampil selebar 112–380px. Berlaku untuk SEMUA foto
// sampul di /images/ — tidak hanya yang berawalan cover- (sampul lama
// "334083.jpg", "tingkatkan-kompetensi-….jpg", dan sampul tanpa awalan
// cover- lainnya ikut dibuatkan thumbnail). Bila bukan foto (SVG, jalur
// luar), kembalikan jalur aslinya.
export function thumbCover(image: string, lebar: 320 | 640): string {
  const m = /^\/images\/([^/]+)\.(jpg|jpeg|png)$/i.exec(image || '');
  if (!m) return image;
  return `/images/thumbs/${m[1]}-${lebar}.jpg`;
}

// Titik fokus wajah untuk thumbnail sampul (persentase object-position
// CSS). Dihitung saat build oleh scripts/hitung-fokus-wajah.mjs dari
// foto sampul di public/images — jendela 16:9 yang memuat wajah
// terbanyak diubah menjadi object-position, jadi kartu (object-cover)
// menampilkan wajah orang terdepan tanpa memotong berkas foto. Foto
// tanpa wajah terdeteksi tidak ada di JSON dan memakai tengah (50/50).
import fokusWajahData from './fokus-wajah.json';

export function fokusWajah(image: string): { x: number; y: number } {
  const data = fokusWajahData as Record<string, { x: number; y: number }>;
  const f = data[image || ''];
  if (!f || typeof f.x !== 'number' || typeof f.y !== 'number') return { x: 50, y: 50 };
  return { x: Math.min(100, Math.max(0, f.x)), y: Math.min(100, Math.max(0, f.y)) };
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function formatDate(date: Date): string {
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function formatDateShort(date: Date): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

// Urutan berita terbaru (25 Nov 2026): tanggal terbit dulu (terbaru di
// atas). Tanggal terbit artikel hanya tanggal (tanpa jam), jadi semua
// artikel di hari yang sama seri — penentunya jam terbit (breakingSince,
// waktu artikel ditandai Breaking saat terbit) supaya yang terbit
// belakangan di hari yang sama naik ke atas. Artikel tanpa breakingSince
// (bukan Breaking / lama) memakai 0 sehingga urutan lamanya dipertahankan.
export function bandingkanBerita(
  a: { data: { publishDate: Date; breakingSince?: string } },
  b: { data: { publishDate: Date; breakingSince?: string } },
): number {
  const tgl = b.data.publishDate.getTime() - a.data.publishDate.getTime();
  if (tgl !== 0) return tgl;
  const jamA = a.data.breakingSince ? new Date(a.data.breakingSince).getTime() || 0 : 0;
  const jamB = b.data.breakingSince ? new Date(b.data.breakingSince).getTime() || 0 : 0;
  return jamB - jamA;
}

export function readingMinutes(body: string): number {
  const words = body.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

export const SITE = {
  name: 'ZonaPas',
  tagline: 'Melihat Pemasyarakatan Lebih Dekat',
  description:
    'ZonaPas — portal berita pemasyarakatan: pembinaan, pengamanan, pelayanan, integrasi dan remisi, serta kegiatan UPT Pemasyarakatan di lingkungan Kanwil Ditjenpas Bengkulu.',
  url: 'https://zonapas.web.id',
  email: 'redaksi@zonapas.web.id',
};
