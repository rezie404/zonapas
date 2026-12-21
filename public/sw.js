// Service worker ZonaPas.
// - Konten berita TIDAK pernah di-cache: semua permintaan diteruskan ke
//   jaringan supaya konten tidak pernah basi (kecuali halaman offline).
// - Satu-satunya yang di-cache adalah halaman /offline/ (satu berkas HTML
//   mandiri tanpa CSS/font/gambar luar), supaya saat koneksi putus,
//   navigasi menampilkan penjelasan, bukan halaman gagal peramban.
// - Keberadaan service worker juga memenuhi syarat installability (PWA/TWA).
const NAMA_CACHE = 'zonapas-offline-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(NAMA_CACHE).then((cache) => cache.add('/offline/')).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((kunci) => Promise.all(kunci.filter((k) => k !== NAMA_CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  // Navigasi halaman: coba jaringan dulu; bila gagal (offline), tampilkan
  // halaman offline dari cache. Permintaan lain (gambar, API, aset):
  // teruskan ke jaringan seperti semula.
  if (event.request.mode === 'navigate') {
    event.respondWith(
      // Bila cache /offline/ kosong, jangan respondWith(undefined) —
      // kembalikan halaman HTML sederhana (K21).
      fetch(event.request).catch(() =>
        caches.match('/offline/').then((res) => res || new Response(
          '<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ZonaPas — Offline</title></head><body style="font-family:sans-serif;max-width:560px;margin:40px auto;padding:0 16px"><h1>Anda sedang offline</h1><p>Periksa koneksi internet Anda lalu muat ulang halaman ini.</p></body></html>',
          { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        ))
      )
    );
    return;
  }
  event.respondWith(fetch(event.request));
});

// --- Unggahan video ZonaPasTV di latar belakang (Background Fetch) ---
// Halaman Tulis Video menyerahkan pengiriman file ke service worker ini
// supaya unggahan tetap berjalan walau halaman ditutup / pengguna membuka
// aplikasi lain di HP. Hasilnya (ID video YouTube atau tanda gagal)
// ditulis ke IndexedDB 'zonapas-unggah' yang sama dengan yang dibaca
// halaman; pencatatan ke ZonaPasTV dilakukan halaman saat dibuka lagi.
function idbBukaSW() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('zonapas-unggah', 1);
    req.onupgradeneeded = () => { req.result.createObjectStore('status'); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbUbahStatusSW(ubah) {
  try {
    const db = await idbBukaSW();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('status', 'readwrite');
      const store = tx.objectStore('status');
      const ambil = store.get('video');
      ambil.onsuccess = () => {
        const st = ambil.result || {};
        ubah(st);
        store.put(st, 'video');
      };
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (e) { /* abaikan: halaman akan memeriksa posisi ke YouTube */ }
}

self.addEventListener('backgroundfetchsuccess', (event) => {
  event.waitUntil((async () => {
    let ytId = '';
    let privasi = '';
    try {
      const records = await event.registration.matchAll();
      for (const record of records) {
        const res = await record.responseReady;
        if (res && (res.status === 200 || res.status === 201)) {
          const d = await res.clone().json().catch(() => null);
          if (d && d.id) { ytId = d.id; privasi = (d.status && d.status.privacyStatus) || ''; }
        }
      }
    } catch (e) { /* hasil diperiksa halaman lewat posisi sesi */ }
    if (ytId) {
      await idbUbahStatusSW((st) => { st.ytId = ytId; st.privasi = privasi; delete st.bgGagal; });
      event.updateUI({ title: 'Video selesai terunggah ke YouTube — ketuk untuk mencatatnya ke ZonaPasTV.' }).catch(() => {});
    } else {
      await idbUbahStatusSW((st) => { st.bgGagal = true; });
      event.updateUI({ title: 'Unggahan video belum selesai — ketuk untuk melanjutkan.' }).catch(() => {});
    }
  })());
});

self.addEventListener('backgroundfetchfail', (event) => {
  event.waitUntil((async () => {
    await idbUbahStatusSW((st) => { st.bgGagal = true; });
    event.updateUI({ title: 'Unggahan video terputus — ketuk untuk melanjutkan dari posisi terakhir.' }).catch(() => {});
  })());
});

self.addEventListener('backgroundfetchabort', (event) => {
  event.waitUntil(idbUbahStatusSW((st) => { st.bgGagal = true; }));
});

self.addEventListener('backgroundfetchclick', (event) => {
  event.waitUntil((async () => {
    const daftar = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const klien of daftar) {
      if (klien.url.includes('/portal/kelola-berita/tulis-video')) { await klien.focus(); return; }
    }
    await self.clients.openWindow('/portal/kelola-berita/tulis-video/');
  })());
});
