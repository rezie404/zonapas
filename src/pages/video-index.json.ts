import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';

// Indeks video ZonaPasTV untuk daftar Kelola Berita (05 Des 2026):
// daftar video kini dimuat klien langsung dari indeks ini (1 fetch,
// tanpa GitHub API) — sebelumnya Worker mengunduh semua .md video satu
// per satu lewat GitHub API, pola yang sama dengan daftar artikel dan
// ikut menghabiskan batas GitHub 5000/jam. sha tidak ada di sini:
// sha hanya dibutuhkan saat simpan edit, dan itu didapat lewat
// GET /redaksi/api/video-terbit?slug= (1 panggilan).
export const GET: APIRoute = async () => {
  const entries = (await getCollection('video')).sort((a, b) =>
    String(b.data.publishDate.toISOString().slice(0, 10)).localeCompare(
      String(a.data.publishDate.toISOString().slice(0, 10)),
    ),
  );
  const index = entries.map((e) => ({
    slug: e.id.replace(/\.md$/, ''),
    title: e.data.title,
    description: e.data.description ?? '',
    video: e.data.video,
    poster: e.data.poster ?? null,
    publishDate: e.data.publishDate.toISOString().slice(0, 10),
    author: e.data.author ?? 'Rezie',
  }));
  return new Response(JSON.stringify(index), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
