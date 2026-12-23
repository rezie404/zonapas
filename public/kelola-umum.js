// Kelola Berita — helper bersama semua halaman Portal (portal,
// tulis, tulis-artikel, tulis-video, edit, antrean, pengguna,
// aplikasi-pendukung).
// Script klasik: semua nama top-level (const/let/function) hidup di
// lingkungan global dan dipakai script tiap halaman yang dimuat
// sesudah file ini. Fungsi halaman yang tidak ada di halaman yang
// sedang dibuka dipanggil hanya bila typeof-nya 'function'.
// Semua fetch Worker lewat workerApi/workerGet/workerPost (header
// X-GitHub-Token) — fetch mentah tanpa header ditolak 401.
// Dipindah verbatim dari halaman Kelola Berita lama (Nov 2026).
    const GH_API = 'https://api.github.com/repos/rezie404/zonapas';

    const OAUTH_AUTH_URL = 'https://oauth.zonapas.web.id/auth';

    const OAUTH_ORIGIN = 'https://oauth.zonapas.web.id';

    const SITE_URL = 'https://zonapas.web.id';

    const MAX_COVER_BYTES = 2 * 1024 * 1024;


    // Data pulau JSON dibaca secara defensif: bila isinya tidak terbaca,
    // pakai default kosong supaya satu kegagalan data tidak pernah
    // mematikan seluruh script halaman (dan tombol login).
    let kelolaData = {};

    try {
      const raw = document.getElementById('kelola-data');
      kelolaData = raw && raw.textContent ? JSON.parse(raw.textContent) : {};
    } catch (e) {
      console.warn('Data kelola tidak terbaca, memakai default.', e);
    }

    const CATEGORY_COLORS = kelolaData.categoryColors || {};

    const AUTHORS_MAP = kelolaData.authors || {};


    const $ = (id) => document.getElementById(id);

    // Pasang listener hanya bila elemennya ada: satu elemen yang hilang
    // tidak boleh mematikan seluruh script halaman.
    function on(id, event, fn) {
      const el = $(id);
      if (el) el.addEventListener(event, fn);
    }

    const statusEl = $('status');

    const loginBox = $('login-box');

    const appEl = $('app');


    let token = null;

    try { token = sessionStorage.getItem('zonapas-kelola-token') || null; } catch (e) {}

    let articles = [];

    let editing = null;
 // { path, sha, slug, image }
    let pendingCover = null;
 // { dataUrl, name }
    // --- Peran (login terpadu) ---
    let peran = null;
 // 'admin' | 'penyunting' | 'penulis' | null
    // Akses Aplikasi Pendukung PER APLIKASI (29 Nov 2026): larik slug
    // aplikasi yang diizinkan untuk akun ini (Worker: user.akses_aplikasi;
    // Administrator selalu semua). Dipakai penjaga halaman pendamping.
    // Daftar ini cermin APLIKASI_PENDUKUNG di Worker — tambah entri
    // untuk aplikasi berikutnya.
    const APLIKASI_PENDUKUNG = [
      { slug: 'rekap', label: 'Laporan Harian' },
      { slug: 'sepekan', label: 'Laporan Sepekan' },
      { slug: 'bintorwasdal', label: 'BINTORWASDAL Litmas' },
      { slug: 'poster', label: 'Buat Poster' },
      { slug: 'litmas', label: 'Litmas' },
      { slug: 'binwas', label: 'Pembimbingan & Pengawasan' },
      { slug: 'surat-upt', label: 'Surat ke UPT' },
      { slug: 'waterpas', label: 'Waterpas' },
    ];
    let aksesAplikasi = [];
    let sumberLogin = null;
 // 'github' | 'google' | null
    let identitas = null;
 // { nama, peran, email, login, picture }
    let antrean = [];

    let editingAntrean = null;
 // { id, coverAda, breakingSince }
    let pendingGambarIsi = [];
 // antrean: { filename, dataUrl } — ditahan, diunggah saat simpan
    let fotoIsi = null;
 // foto badan narasi terpisah: { baris, nama } — TIDAK tampil di kotak narasi

    function esc(s) {
      return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }


    // Toast melayang (05 Des 2026; GLOBAL sejak perluasan 05 Des 2026,
    // perintah Bosque): SEMUA pengumuman hasil aksi di portal tampil
    // sebagai toast fixed di bawah layar, bukan spanduk di atas halaman
    // — layar tidak lagi meloncat ke atas saat aksi. Dipakai showStatus
    // di bawah untuk semua halaman yang memuat kelola-umum.js. Satu
    // pengecualian: Laporan Sepekan mendefinisikan showStatus sendiri
    // (toast-nya sendiri) di berkasnya, jadi tidak terganggu.
    let toastEl = null;
    let toastTimer = null;
    let toastSeq = 0;
    function tampilToast(msg, ok) {
      if (!document.body) return;
      if (!toastEl) {
        toastEl = document.createElement('div');
        toastEl.id = 'zona-toast';
        toastEl.setAttribute('role', 'status');
        toastEl.setAttribute('aria-live', 'polite');
        toastEl.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%) translateY(16px);bottom:calc(20px + env(safe-area-inset-bottom, 0px));z-index:9999;display:none;max-width:min(92vw,560px);width:max-content;align-items:flex-start;gap:10px;padding:12px 14px;border-radius:12px;background:#0A2540;color:#fff;font-size:14px;line-height:1.45;box-shadow:0 8px 30px rgba(0,0,0,.35);opacity:0;transition:opacity .18s ease,transform .18s ease;';
        toastEl.innerHTML = '<span id="zona-toast-teks" style="flex:1;min-width:0;"></span><button type="button" id="zona-toast-tutup" aria-label="Tutup pemberitahuan" style="flex:none;border:0;background:transparent;color:#fff;font-size:18px;line-height:1;cursor:pointer;padding:0 2px;">×</button>';
        document.body.appendChild(toastEl);
        toastEl.querySelector('#zona-toast-tutup').addEventListener('click', () => { sembunyikanToast(); });
      }
      const teks = toastEl.querySelector('#zona-toast-teks');
      if (teks) teks.textContent = msg;
      toastEl.style.borderLeft = '4px solid ' + (ok ? '#10B981' : '#EF4444');
      toastEl.style.display = 'flex';
      toastSeq++;
      const seq = toastSeq;
      requestAnimationFrame(() => { if (seq !== toastSeq || !toastEl) return; toastEl.style.opacity = '1'; toastEl.style.transform = 'translateX(-50%) translateY(0)'; });
      if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
      // Sukses hilang sendiri ~4 detik; galat menetap sampai ditutup
      // (tombol ×) supaya tidak terlewat — spanduk lama juga menetap.
      if (ok) toastTimer = setTimeout(() => { sembunyikanToast(); }, 4000);
    }
    function sembunyikanToast() {
      if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
      if (!toastEl) return;
      toastSeq++;
      const seq = toastSeq;
      toastEl.style.opacity = '0';
      toastEl.style.transform = 'translateX(-50%) translateY(16px)';
      setTimeout(() => { if (seq === toastSeq && toastEl) toastEl.style.display = 'none'; }, 200);
    }

    // Kembalikan posisi scroll sesudah render ulang (05 Des 2026):
    // render ulang yang mengubah tinggi halaman bisa membuat browser
    // menjepit scroll ke atas; kembalikan sedekat mungkin dengan posisi
    // semula (dijepit ke batas bawah yang baru bila konten memendek).
    function kembalikanScroll(yAwal) {
      const maks = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      if (window.scrollY !== yAwal) window.scrollTo(0, Math.min(yAwal, maks));
    }


    // showStatus kini SELALU toast melayang (05 Des 2026, perintah
    // Bosque: "Berlakukan pengumuman melayang untuk semua lini") —
    // spanduk #status di atas halaman dan scrollIntoView-nya DIHAPUS.
    // Semua pemakai showStatus (Kelola Berita, Kelola Pengguna,
    // Regulasi, Domain, hub Aplikasi Pendukung, Rekap, Bintorwasdal,
    // antrean, login) ikut berubah tanpa diubah satu per satu.
    function showStatus(msg, ok) {
      tampilToast(msg, ok);
    }


    function slugify(text) {
      return String(text).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'berita';
    }


    function formatDateShort(iso) {
      const d = new Date(iso + 'T00:00:00');
      if (isNaN(d)) return iso;
      return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
    }


    function todayISO() {
      const d = new Date();
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }


    // Format tanggal DD/MM/YYYY (21 Nov 2026): <input type="date"> bawaan
    // menampilkan MM/DD/YYYY di HP Bos Besar (mengikuti lokal perangkat).
    // Kolom tanggal kini berupa teks + tombol kalender; nilai yang dipakai
    // di dalam tetap ISO (YYYY-MM-DD). tanggalDmyKeIso menerima ISO apa
    // adanya (supaya draf lama dan nilai dari server tetap jalan) dan
    // mengubah DMY menjadi ISO; mengembalikan null bila tidak valid.
    function tanggalIsoKeDmy(iso) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
      if (!m) return '';
      return m[3] + '/' + m[2] + '/' + m[1];
    }
    function tanggalDmyKeIso(str) {
      const s = String(str || '').trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
      const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
      if (!m) return null;
      const d = Number(m[1]), mo = Number(m[2]), y = Number(m[3]);
      if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1900 || y > 2100) return null;
      const dt = new Date(y, mo - 1, d);
      if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
      return y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    }
    // Sisipkan '/' otomatis selagi mengetik angka (DD/MM/YYYY).
    function tanggalFormatKetikDmy(el) {
      const digit = el.value.replace(/\D/g, '').slice(0, 8);
      let keluar = digit;
      if (digit.length > 4) keluar = digit.slice(0, 2) + '/' + digit.slice(2, 4) + '/' + digit.slice(4);
      else if (digit.length > 2) keluar = digit.slice(0, 2) + '/' + digit.slice(2);
      el.value = keluar;
    }


    function b64encodeUnicode(str) {
      return btoa(unescape(encodeURIComponent(str)));
    }


    function b64decodeUnicode(b64) {
      return decodeURIComponent(escape(atob(b64.replace(/\s/g, ''))));
    }


    function parseFrontmatter(text) {
      const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
      if (!m) return { data: {}, body: text };
      const data = {};
      const lines = m[1].split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const idx = line.indexOf(':');
        if (idx === -1) continue;
        const key = line.slice(0, idx).trim();
        let val = line.slice(idx + 1).trim();
        if (!key) continue;
        // Skalar blok YAML (mis. ringkasan Decap "summary: >-"): baris-baris
        // terindentasi berikutnya adalah isi nilai, bukan kunci baru. Tanpa
        // ini, "summary: >-" tersimpan harfiah dan isi ringkasan hilang.
        if (val === '>-' || val === '>' || val === '|-' || val === '|') {
          const folded = val.charAt(0) === '>';
          const strip = val.charAt(1) === '-';
          const parts = [];
          let j = i + 1;
          while (j < lines.length && (lines[j].trim() === '' || /^[ \t]/.test(lines[j]))) {
            parts.push(lines[j]);
            j++;
          }
          while (parts.length && parts[parts.length - 1].trim() === '') parts.pop();
          if (folded) {
            // Terlipat: baris isi digabung dengan spasi; baris kosong
            // menjadi pemisah paragraf (newline).
            let out = '';
            let afterBlank = false;
            for (const p of parts) {
              const t = p.trim();
              if (t === '') { out += '\n'; afterBlank = true; continue; }
              if (out !== '' && !afterBlank && !out.endsWith('\n')) out += ' ';
              out += t;
              afterBlank = false;
            }
            val = strip ? out.replace(/\n+$/, '') : (out === '' ? '' : out.replace(/\n*$/, '\n'));
          } else {
            // Literal: baris isi digabung dengan newline.
            val = parts.map((p) => p.trim()).join('\n');
            if (!strip && val !== '') val += '\n';
          }
          data[key] = val;
          i = j - 1;
          continue;
        }
        if (val.startsWith('[') && val.endsWith(']')) {
          try { data[key] = JSON.parse(val); continue; } catch (e) {}
        }
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          try { data[key] = JSON.parse(val); continue; } catch (e) { val = val.slice(1, -1); }
        }
        if (val === 'true') { data[key] = true; continue; }
        if (val === 'false') { data[key] = false; continue; }
        data[key] = val;
      }
      return { data, body: m[2] || '' };
    }


    function sourceBadge(source) {
      if (source === 'jurnalpas') return '<span class="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200">JurnalPAS</span>';
      if (source === 'zonapas') return '<span class="ml-2 rounded-full bg-[#0A2540] px-2 py-0.5 text-[11px] font-bold text-white">Artikel ZonaPas</span>';
      return '<span class="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">Artikel Contoh</span>';
    }


    function catLabel(cat) {
      const color = CATEGORY_COLORS[cat] || '#0A2540';
      return '<span class="text-xs font-bold uppercase tracking-wide" style="color:' + esc(color) + '">' + esc(cat) + '</span>';
    }


    function imageUrl(img) {
      if (!img) return '/images/cover-default.svg';
      if (img.startsWith('http')) return img;
      if (img.startsWith('/')) return SITE_URL + img;
      return SITE_URL + '/' + img;
    }


    // ---------- GitHub API ----------
    async function gh(path, options) {
      const res = await fetch(GH_API + path, {
        ...(options || {}),
        headers: {
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          ...((options && options.headers) || {}),
        },
      });
      let data = null;
      try { data = await res.json(); } catch (e) {}
      if (!res.ok) {
        const msg = (data && data.message) || ('GitHub mengembalikan status ' + res.status);
        const err = new Error(msg);
        err.status = res.status;
        throw err;
      }
      return data;
    }


    async function ghApi(url, options) {
      const res = await fetch(url, {
        ...(options || {}),
        headers: {
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          ...((options && options.headers) || {}),
        },
      });
      let data = null;
      try { data = await res.json(); } catch (e) {}
      if (!res.ok) {
        const msg = (data && data.message) || ('GitHub mengembalikan status ' + res.status);
        const err = new Error(msg);
        err.status = res.status;
        throw err;
      }
      return data;
    }


    // ---------- Peran & Worker Redaksi ----------
    // Semua fetch Worker memakai credentials default (cookie same-origin)
    // + header X-GitHub-Token bila login GitHub; POST juga membawa
    // github_token di body sebagai auth alternatif. Token TIDAK PERNAH
    // ditulis ke log/DOM.
    const ROLE_LABEL = { admin: 'Administrator', penyunting: 'Penyunting', penulis: 'Penulis', pembaca: 'Pembaca' };


    async function workerApi(path, options) {
      const opts = options || {};
      // Batas waktu supaya permintaan tidak menggantung selamanya bila
      // koneksi HP macet (pernah: kotak "Memeriksa status YouTube…"
      // di ZonaPasTV tidak pernah berubah karena fetch menggantung).
      // Default 60 detik; pemanggil bisa mengesampingkan lewat
      // opts.timeoutMs (mis. cek status yang harus cepat).
      const timeoutMs = opts.timeoutMs || 60000;
      const { timeoutMs: _buang, ...fetchOpts } = opts;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const headers = { 'Content-Type': 'application/json' };
        if (token) headers['X-GitHub-Token'] = token;
        const res = await fetch(path, {
          ...fetchOpts,
          signal: controller.signal,
          credentials: 'same-origin',
          headers: { ...headers, ...(fetchOpts.headers || {}) },
        });
        let data = null;
        try { data = await res.json(); } catch (e) {}
        if (!res.ok) {
          const msg = (data && (data.error || data.message)) || ('Worker mengembalikan status ' + res.status);
          const err = new Error(msg);
          err.status = res.status;
          throw err;
        }
        return data || {};
      } catch (e) {
        if (e && e.name === 'AbortError') {
          const err = new Error('Permintaan ke server habis waktu (lebih dari ' + Math.round(timeoutMs / 1000) + ' detik). Periksa koneksi lalu coba lagi.');
          err.status = 0;
          throw err;
        }
        throw e;
      } finally {
        clearTimeout(timer);
      }
    }


    async function workerPost(path, body, opts) {
      const payload = { ...(body || {}) };
      if (token && !(opts && opts.tanpaToken)) payload.github_token = token;
      return workerApi(path, { method: 'POST', body: JSON.stringify(payload) });
    }


    async function workerGet(path, opts) {
      return workerApi(path, { method: 'GET', ...(opts || {}) });
    }


    // Pesan galat ramah untuk kegagalan muat lewat Worker (05 Des 2026):
    // pesan mentah GitHub ("API rate limit exceeded for ...") tidak boleh
    // tampil ke pengguna — ganti dengan pesan Indonesia yang bisa ditindak.
    function pesanMuatRamah(err) {
      const m = String((err && err.message) || '');
      if (/rate limit|api\.github|github mengembalikan|failed to fetch/i.test(m)) return 'Tidak bisa memuat data — periksa koneksi lalu coba lagi.';
      return m || 'Tidak bisa memuat data — periksa koneksi lalu coba lagi.';
    }


    // Kirim FormData (multipart) ke Worker — untuk unggah audio wawancara
    // Litmas. Beda dengan workerApi: header Content-Type TIDAK dipasang
    // (peramban yang menetapkan boundary multipart-nya), dan batas waktu
    // bawaan 300 detik karena transkrip Whisper + ringkasan Llama bisa
    // makan waktu lama. Token GitHub tetap dikirim lewat header
    // X-GitHub-Token seperti workerApi.
    async function workerPostForm(path, formData, opts) {
      const o = opts || {};
      const timeoutMs = o.timeoutMs || 300000;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const headers = {};
        if (token) headers['X-GitHub-Token'] = token;
        const res = await fetch(path, {
          method: 'POST',
          body: formData,
          signal: controller.signal,
          credentials: 'same-origin',
          headers,
        });
        let data = null;
        try { data = await res.json(); } catch (e) {}
        if (!res.ok) {
          const msg = (data && (data.error || data.message)) || ('Worker mengembalikan status ' + res.status);
          const err = new Error(msg);
          err.status = res.status;
          throw err;
        }
        return data || {};
      } catch (e) {
        if (e && e.name === 'AbortError') {
          const err = new Error('Permintaan ke server habis waktu (lebih dari ' + Math.round(timeoutMs / 1000) + ' detik). Periksa koneksi lalu coba lagi.');
          err.status = 0;
          throw err;
        }
        throw e;
      } finally {
        clearTimeout(timer);
      }
    }


    // Tulis file ke repo lewat Worker — dipakai bila TIDAK ADA token GitHub
    // di browser (Administrator yang masuk lewat Google). Worker menulis
    // dengan GITHUB_TOKEN miliknya; jalurnya dibatasi di server.
    async function githubTulis(path, content, message, sha) {
      const payload = { path, content, message };
      if (sha) payload.sha = sha;
      const res = await workerPost('/redaksi/api/github-tulis', payload);
      if (!res || res.ok !== true) {
        const err = new Error((res && res.error) || 'Worker gagal menulis file.');
        err.status = (res && res.status) || 0;
        throw err;
      }
      return res;
    }


    // Tulis file ke repo — Worker DULU, gh() hanya fallback (B5, 13 Nov
    // 2026). Di HP Bos Besar api.github.com sering tidak terjangkau
    // ("Failed to fetch"), sementara Worker (same-origin) selalu bisa
    // dijangkau; urutan lama (gh dulu bila ada token GitHub) membuat
    // simpan video gagal tepat setelah video terkirim ke YouTube.
    // Dipakai tulis/hapus video + hapus artikel; alur artikel
    // (tulis-artikel) sudah Worker-first sejak awal.
    async function tulisFileRepo(path, content, message, sha) {
      try {
        return await githubTulis(path, content, message, sha);
      } catch (errW) {
        if (!token) throw errW;
        console.warn('Tulis via Worker gagal, coba langsung ke GitHub.', errW);
        const payload = { message, content, branch: 'main' };
        if (sha) payload.sha = sha;
        return gh('/contents/' + path, { method: 'PUT', body: JSON.stringify(payload) });
      }
    }


    // Hapus file dari repo — Worker DULU (POST /redaksi/api/github-hapus),
    // gh() hanya fallback (B5 + K18, 13 Nov 2026). Kontrak endpoint:
    // body { path, sha? }, respons { ok: true } atau { ok: false, error },
    // admin-only, 404 ditoleransi (berkas sudah tidak ada = sudah sesuai
    // yang diinginkan). Bila endpoint belum ada / Worker gagal dan ada
    // token GitHub, hapus langsung via GitHub API (ambil sha dulu bila
    // tidak diberikan); 404 di jalur mana pun dianggap berhasil.
    async function githubHapus(path, sha) {
      const repoPath = String(path || '').replace(/^\/+/, '');
      if (!repoPath) throw new Error('Jalur file kosong.');
      try {
        const res = await workerPost('/redaksi/api/github-hapus', sha ? { path: repoPath, sha } : { path: repoPath });
        if (res && res.ok === true) return res;
        throw new Error((res && res.error) || 'Worker gagal menghapus file.');
      } catch (errW) {
        if (!token) throw errW;
        console.warn('Hapus via Worker gagal, coba langsung ke GitHub.', errW);
        let shaPakai = sha;
        if (!shaPakai) {
          try {
            const f = await gh('/contents/' + repoPath + '?ref=main');
            shaPakai = f && f.sha;
          } catch (e) {
            if (e && e.status === 404) return { ok: true };
            throw e;
          }
        }
        if (!shaPakai) return { ok: true };
        try {
          await gh('/contents/' + repoPath, { method: 'DELETE', body: JSON.stringify({ message: 'Hapus file: ' + repoPath, sha: shaPakai, branch: 'main' }) });
        } catch (e) {
          if (e && e.status === 404) return { ok: true };
          throw e;
        }
        return { ok: true };
      }
    }


    // K18 (13 Nov 2026): sampul hanya boleh dihapus bila tidak dipakai
    // artikel/video lain. daftar = articles / videos (global), field =
    // 'image' untuk artikel, 'poster' untuk video. Selain frontmatter,
    // diperiksa juga badan narasi (sampul yang dikutip di badan artikel
    // lain ikut dihitung terpakai).
    function sampulDipakaiLain(daftar, slugSendiri, field, pathSampul) {
      if (!pathSampul) return false;
      return (daftar || []).some((x) => {
        if (!x || x.slug === slugSendiri) return false;
        if (x.data && x.data[field] === pathSampul) return true;
        return !!(x.body && x.body.indexOf(pathSampul) !== -1);
      });
    }


    function labelPeran(r) { return ROLE_LABEL[r] || r || '-'; }


    function terapkanIdentitas(user, sumber) {
      sumberLogin = sumber;
      peran = user.role || null;
      // Daftar slug dari Worker (/redaksi/api/me); akun lama dengan flag
      // akses_pendamping masih dianggap punya semua aplikasi.
      aksesAplikasi = Array.isArray(user.akses_aplikasi) ? user.akses_aplikasi.filter((s) => APLIKASI_PENDUKUNG.some((a) => a.slug === s))
        : (user.akses_pendamping === true ? APLIKASI_PENDUKUNG.map((a) => a.slug) : []);
      identitas = {
        nama: user.name || user.login || user.email || (sumber === 'github' ? 'GitHub' : 'Google'),
        peran: user.role || null,
        email: user.email || '',
        login: user.login || '',
        picture: user.picture || '',
      };
    }


    // Boleh membuka Aplikasi Pendukung: Administrator (semua aplikasi),
    // atau akun Google Penulis/Penyunting yang ditunjuk untuk aplikasi
    // itu. Tanpa slug: boleh membuka aplikasi apa pun (penjaga hub).
    function bisaAksesPendamping(slug) {
      if (peran === 'admin') return true;
      if (!slug) return aksesAplikasi.length > 0;
      return aksesAplikasi.includes(slug);
    }


    // Terbit langsung (tulis ke GitHub tanpa antrean): Administrator dan
    // Penyunting. Penulis selalu lewat Antrean Persetujuan.
    // Login GitHub SELALU admin (rezie404) — tidak ada peran lain via GitHub.
    function bisaTerbitLangsung() {
      return peran === 'admin' || peran === 'penyunting';
    }


    // Jalur antrean aktif: edit antrean atau Penulis (selalu antrean).
    // Penyunting menulis langsung (bukan antrean), kecuali saat mengedit
    // artikel antrean — jadi tidak masuk di sini.
    function jalurAntreanAktif() {
      if (editingAntrean) return true;
      if (peran === 'penulis') return true;
      return false;
    }


    function terapkanPeran() {
      const btnSave = $('btn-save');
      const btnAntrean = $('btn-antrean');
      if (btnSave) btnSave.classList.toggle('hidden', !bisaTerbitLangsung());
      if (btnAntrean) {
        // admin + penyunting: hanya "Simpan Berita" (terbit langsung);
        // penulis: hanya antrean.
        const tampilAntrean = peran === 'penulis';
        btnAntrean.classList.toggle('hidden', !tampilAntrean);
        btnAntrean.textContent = 'Kirim untuk Persetujuan';
      }
      const antreanSection = $('antrean-section');
      if (antreanSection) antreanSection.classList.toggle('hidden', !(peran === 'admin' || peran === 'penyunting' || peran === 'penulis'));
      const moderasiSection = $('moderasi-section');
      const bisaModerasi = peran === 'admin' || peran === 'penyunting';
      if (moderasiSection) moderasiSection.classList.toggle('hidden', !bisaModerasi);
      const penggunaSection = $('pengguna-section');
      if (penggunaSection) penggunaSection.classList.toggle('hidden', peran !== 'admin');
      // Permohonan Penulis: hanya Administrator yang meninjau.
      const permohonanSection = $('permohonan-section');
      if (permohonanSection) permohonanSection.classList.toggle('hidden', peran !== 'admin');
      // ZonaPasTV: unggah & hapus video hanya Administrator.
      const tvSection = $('zonapastv-section');
      if (tvSection) tvSection.classList.toggle('hidden', peran !== 'admin');
      // CATATAN (Nov 2026): daftar antrean/moderasi/pengguna/permohonan/
      // video TIDAK dimuat dari sini — fungsi-fungsi itu hidup di script
      // modul tiap halaman (bukan global) sehingga typeof di sini selalu
      // 'undefined'. Masing-masing halaman memuat daftarnya lewat hook
      // window.__kelolaSetelahLogin (lihat setLoggedIn).
      renderLists();
      terapkanPenulis();
      // Portal & halaman tulis: kartu/tombol yang tampil mengikuti peran.
      const kartuPengguna = $('kartu-pengguna');
      if (kartuPengguna) kartuPengguna.classList.toggle('hidden', peran !== 'admin');
      const kartuDomain = $('kartu-domain');
      if (kartuDomain) kartuDomain.classList.toggle('hidden', peran !== 'admin');
      const kartuAplikasi = $('kartu-aplikasi-pendukung');
      if (kartuAplikasi) kartuAplikasi.classList.toggle('hidden', !bisaAksesPendamping());
      const tombolAntreanHub = $('tombol-antrean-hub');
      if (tombolAntreanHub) tombolAntreanHub.classList.toggle('hidden', peran === 'penulis');
      const kartuVideo = $('kartu-tulis-video');
      if (kartuVideo) kartuVideo.classList.toggle('hidden', peran !== 'admin');
      const kartuEditVideo = $('kartu-edit-video');
      if (kartuEditVideo) kartuEditVideo.classList.toggle('hidden', peran !== 'admin');
      const kartuRegulasi = $('kartu-regulasi');
      if (kartuRegulasi) kartuRegulasi.classList.toggle('hidden', peran !== 'admin');
    }


    // ---------- Status koneksi YouTube (ZonaPasTV) ----------
    let youtubeTerhubung = false;


    // Nama penulis: Penulis/Penyunting memakai nama lengkap dari profil Gmail
    // (tidak bisa diubah); Administrator bebas, default "Rezie". Bila
    // Penyunting sedang mengedit berita milik Penulis lain, nama penulis tetap
    // milik penulis aslinya.
    function terapkanPenulis() {
      const f = $('f-penulis'); if (!f) return;
      const hint = $('f-penulis-hint');
      // Nama penulis dibedakan menurut CARA MASUK, bukan peran: semua yang
      // masuk lewat Google (Penulis, Penyunting, MAUPUN Administrator)
      // memakai nama lengkap Gmail dan tidak bisa mengubahnya; hanya
      // Administrator yang masuk lewat GitHub yang bebas mengganti nama.
      if (sumberLogin !== 'google') {
        f.readOnly = false;
        if (hint) hint.classList.add('hidden');
        return;
      }
      const namaSaya = (identitas && identitas.nama) || '';
      const nilai = (f.value || '').trim();
      const sedangEdit = !!(editing || editingAntrean);
      if (sedangEdit && nilai && nilai !== namaSaya) {
        // sedang mengedit berita orang lain: biarkan nama penulis aslinya
      } else if (namaSaya) {
        f.value = namaSaya;
      }
      f.readOnly = true;
      if (hint) hint.classList.remove('hidden');
    }


    // pesan: error dari Worker (mis. 403 GitHub non-admin) — bila ada,
    // tampilkan apa adanya; bila tidak ada (mis. jalur Google tanpa pesan
    // Worker), biarkan teks baku di panel.
    function tampilkanAksesDitolak(pesan) {
      peran = null; sumberLogin = null; identitas = null;
      loginBox.classList.add('hidden');
      appEl.classList.add('hidden');
      const panel = $('akses-ditolak');
      if (panel) panel.classList.remove('hidden');
      const teks = $('akses-ditolak-pesan');
      if (teks && pesan && String(pesan).indexOf('Worker mengembalikan status') !== 0) {
        teks.textContent = pesan;
      }
    }


    // Ringkasan tidak lagi diisi manual di formulir: diambil otomatis dari
    // awal narasi (teks polos, maks. 160 karakter, dipotong di batas kata).
    // Field ringkasan tetap ditulis ke berkas artikel karena dipakai meta
    // description, JSON-LD, dan RSS — dan skema Astro + validasi Worker
    // mewajibkannya terisi.
    function teksPolosNarasi(teks) {
      return (teks || '')
        .split('\n')
        .filter((b) => !/^\s*!\[.*?\]\(.*?\)\s*$/.test(b))
        .join('\n')
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/[*_`#>|]/g, '')
        .replace(/<[^>]*>/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    }

    function ringkasanOtomatis(narasi) {
      const teks = teksPolosNarasi(narasi);
      if (teks.length <= 160) return teks;
      const potong = teks.slice(0, 160);
      const spasi = potong.lastIndexOf(' ');
      return (spasi > 100 ? potong.slice(0, spasi) : potong) + '…';
    }


    // Kumpulkan + validasi field formulir (dipakai jalur langsung & antrean).
    function kumpulkanDataForm() {
      // Judul dikirim APA ADANYA (termasuk tanda "*" kata manual) supaya
      // server yang menormalisasi dan menghapus tandanya (17 Nov 2026).
      // Jangan dinormalisasi di sini: normalisasi klien akan menghapus
      // tanda "*" sebelum server sempat membacanya.
      const title = String($('f-judul').value || '').trim().replace(/\s+/g, ' ');
      const category = $('f-kategori').value;
      // Kotak narasi hanya berisi narasi: bila ada baris gambar yang ditempel
      // di sana, pindahkan ke foto terpisah (bila belum ada) — total tetap
      // maks. 1 foto, selebihnya ditolak seperti sebelumnya.
      const kota = bacaKotaForm();
      if (!kota) throw new Error('Kota wajib diisi. Pilih kabupaten/kota, atau pilih Lainnya lalu ketik nama kotanya.');
      const isi = pisahkanFotoIsi($('f-isi').value);
      const fotoTempel = isi.foto;
      if ((fotoIsi ? 1 : 0) + fotoTempel.length > 1) throw new Error('Foto badan narasi hanya boleh 1 foto. Hapus foto yang ada dulu bila ingin menggantinya.');
      let barisFoto = fotoIsi ? fotoIsi.baris : '';
      if (!barisFoto && fotoTempel.length === 1) { barisFoto = fotoTempel[0]; aturFotoIsi(barisFoto); }
      // Kota di awal narasi dengan huruf tebal; kotak isi tetap berisi
      // narasi bersih (tanpa awalan kota) supaya tidak tampil ganda.
      const narasi = terapkanKotaKeNarasi(isi.narasi, kota);
      const body = gabungkanFotoIsi(narasi, barisFoto);
      if (hitungFotoBadan(body) > 1) throw new Error('Foto badan narasi hanya boleh 1 foto. Hapus foto yang lain bila ingin menggantinya.');
      $('f-isi').value = isi.narasi;
      const tanggalMentah = String($('f-tanggal').value || '').trim();
      const publishDate = tanggalDmyKeIso(tanggalMentah) || '';
      if (tanggalMentah && !publishDate) throw new Error('Tanggal terbit tidak valid — pakai format DD/MM/YYYY (contoh 21/11/2026).');
      if (!title || !category || !isi.narasi.trim() || !publishDate) throw new Error('Judul, kategori, tanggal terbit, dan isi berita wajib diisi.');
      const summary = ringkasanOtomatis(narasi);
      const breakingChecked = $('f-breaking').checked;
      let breakingSince = '';
      if (breakingChecked) {
        breakingSince = (editing && editing.breakingSince) || (editingAntrean && editingAntrean.breakingSince) || new Date().toISOString();
      }
      // UPT Terkait wajib diisi (23 Des 2026): tidak boleh kosong;
      // "Satker Lainnya" tanpa ketikan juga ditolak saat simpan —
      // sama seperti Kota ("Lainnya" tanpa ketikan).
      const upt = bacaUptForm();
      const uptPilih = $('f-upt');
      if (uptPilih && uptPilih.value === 'satker-lainnya' && !upt) throw new Error('Nama satker wajib diketik bila memilih "Satker Lainnya".');
      if (!upt) throw new Error('UPT Terkait wajib diisi. Pilih UPT-nya, atau pilih "Satker Lainnya" lalu ketik nama satkernya.');
      return {
        title, summary, category,
        tags: $('f-tag').value.split(',').map((t) => t.trim()).filter(Boolean),
        author: $('f-penulis').value.trim() || 'Rezie',
        // Foto penulis: dipertahankan dari artikel yang sedang diedit (jalur
        // terbit langsung admin mengedit berita Penulis); bila artikel baru
        // dan masuk lewat Google (peran apa pun) pakai foto profil Google
        // pengguna saat ini; masuk lewat GitHub -> tanpa foto. Jalur antrean
        // dihitung ulang server dari penulis aslinya, jadi nilai ini
        // diabaikan di sana.
        authorImage: (editing && editing.authorImage) || (sumberLogin === 'google' && identitas && identitas.picture ? identitas.picture : ''),
        publish_date: publishDate,
        publishDate,
        imageCaption: $('f-keterangan').value.trim() || 'Dokumentasi kegiatan. (ZonaPas)',
        featured: $('f-featured').checked,
        breaking: breakingChecked,
        breakingSince,
        upt,
        body,
      };
    }


    // Jalur antrean: buat dulu via Worker, lalu sampul, lalu gambar isi yang
    // ditahan, lalu kirim bila diminta. TIDAK PERNAH memanggil GitHub langsung.
    async function simpanAntrean(id, kirim) {
      const d = kumpulkanDataForm();
      const adaCoverLama = !!(editingAntrean && editingAntrean.coverAda) || !!(editing && editing.image);
      if (!pendingCover && !adaCoverLama) throw new Error('Foto sampul wajib diunggah.');
      let articleId = id || null;
      if (!articleId) {
        const res = await workerPost('/redaksi/api/berita', d);
        articleId = (res && res.article && res.article.id) || (res && res.id) || (res && res.article_id);
        if (!articleId) throw new Error('Worker tidak mengembalikan id artikel antrean.');
      } else {
        await workerPost('/redaksi/api/berita/' + encodeURIComponent(articleId), d);
      }
      if (pendingCover) {
        await workerPost('/redaksi/api/berita/' + encodeURIComponent(articleId) + '/foto', { dataUrl: pendingCover.dataUrl });
      }
      for (const g of pendingGambarIsi) {
        await workerPost('/redaksi/api/berita/' + encodeURIComponent(articleId) + '/gambar-isi', { dataUrl: g.dataUrl, filename: g.filename });
      }
      if (kirim) {
        await workerPost('/redaksi/api/berita/' + encodeURIComponent(articleId) + '/kirim', {});
      }
      showStatus(kirim ? 'Terkirim ke antrean — menunggu persetujuan.' : 'Berita tersimpan di antrean sebagai draf.', true);
      // hapusDraf/resetForm hidup di modul tulis-artikel, muatAntrean di
      // modul antrean — dipanggil lewat properti window (lihat hook).
      if (typeof window.__kelolaHapusDraf === 'function') window.__kelolaHapusDraf();
      if (typeof window.__kelolaResetForm === 'function') window.__kelolaResetForm();
      const fs = $('form-section');
      if (fs) fs.classList.add('hidden');
      if (typeof window.__kelolaMuatAntrean === 'function') await window.__kelolaMuatAntrean();
    }


    // ---------- Permohonan Penulis (admin) ----------
    function fmtTanggalMs(ms) {
      try { return new Date(ms).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; }
    }


    async function loadArticles() {
      // Daftar dari search-index.json situs tayang (05 Des 2026).
      // SATU fetch same-origin tanpa autentikasi, NOL panggilan GitHub
      // API: memuat daftar lewat Worker (1 listing + 121 isi ≈ 164
      // request per muat penuh) telah menghabiskan batas GitHub 5000/jam
      // milik Worker (05 Des 2026 siang). Cache-buster supaya tidak
      // kena salinan usang dari edge cache.
      // Kolom yang dipakai daftar (judul, ringkasan, kategori, UPT,
      // tag, penulis, tanggal, gambar, keterangan gambar, featured,
      // source) semuanya ada di indeks; yang TIDAK ada di indeks:
      // - sha: hanya dibutuhkan saat SIMPAN edit, dan itu didapat lewat
      //   ?slug= (muatUntukEdit) — daftar tidak memakainya. Jalur hapus
      //   (githubHapus) menerima sha kosong: Worker mengambil sha
      //   sendiri dari GitHub (1 panggilan per hapus).
      // - body: hanya dipakai penjaga sampul K18 (sampul yang dikutip
      //   di badan artikel lain). Tanpa body, penjaga itu memeriksa
      //   frontmatter saja — sampul yang dipakai sebagai gambar sampul
      //   artikel lain tetap terlindungi; yang dikutip di dalam badan
      //   narasi saja tidak terdeteksi (kasus langka).
      // - bolehEdit: dilengkapi dari Worker /artikel-izin (DO saja,
      //   tanpa GitHub). Bila peta izin gagal dimuat, daftar tetap
      //   tampil dengan bolehEdit=false (admin tetap melihat tombol
      //   Ubah lewat peran==='admin').
      // Kesegaran: indeks dibangun ulang tiap deploy — artikel yang
      // baru disimpan/diedit mungkin belum ada di indeks sampai rebuild
      // selesai. Artikel yang baru saja disimpan/diedit di sesi ini
      // dititipkan lewat sessionStorage ('zonapas-artikel-baru', ditulis
      // Tulis Artikel saat simpan berhasil) dan digabungkan di sini.
      let entri = null;
      try {
        const res = await fetch('/search-index.json?v=' + Date.now(), { credentials: 'same-origin' });
        if (!res.ok) throw new Error('Indeks berita tidak bisa dimuat (HTTP ' + res.status + ').');
        entri = await res.json();
        if (!Array.isArray(entri)) throw new Error('Indeks berita tidak sah.');
      } catch (e) {
        console.warn('Daftar berita via search-index gagal:', e);
        throw new Error(pesanMuatRamah(e));
      }
      const loaded = [];
      for (const f of entri) {
        if (!f || !f.slug) continue;
        loaded.push({
          slug: f.slug,
          path: 'src/content/berita/' + f.slug + '.md',
          sha: '',
          data: {
            title: f.title || '',
            summary: f.summary || '',
            category: f.category || '',
            tags: Array.isArray(f.tags) ? f.tags : [],
            author: f.author || '',
            publishDate: f.tanggal || '',
            image: f.image || '',
            imageCaption: f.imageCaption || '',
            featured: f.featured === true,
            source: f.source || '',
            upt: f.upt || '',
          },
          body: '',
          bolehEdit: false,
        });
      }
      // Peta izin edit (DO saja, tanpa GitHub) — gagal dimuat tidak
      // menggagalkan daftar (lihat komentar di atas).
      try {
        const izin = await workerGet('/redaksi/api/artikel-izin');
        const peta = (izin && izin.izin) || {};
        for (const a of loaded) {
          if (peta[a.slug] && peta[a.slug].bolehEdit === true) a.bolehEdit = true;
        }
      } catch (e) {
        console.warn('Peta izin edit gagal dimuat (daftar tetap tampil):', e);
      }
      // Artikel yang baru disimpan/diedit di sesi ini (lihat atas).
      try {
        const mentah = sessionStorage.getItem('zonapas-artikel-baru');
        if (mentah) {
          const baru = JSON.parse(mentah);
          if (baru && baru.slug && baru.data) {
            const sudah = loaded.find((x) => x.slug === baru.slug);
            if (sudah) {
              // Indeks sudah memuatnya: bandingkan judul — bila sama,
              // rebuild sudah menangkap simpanannya, titipan boleh dihapus.
              if ((sudah.data.title || '') === (baru.data.title || '')) {
                sessionStorage.removeItem('zonapas-artikel-baru');
              } else {
                sudah.data = { ...sudah.data, ...baru.data };
                sudah.bolehEdit = true;
              }
            } else {
              loaded.unshift({
                slug: baru.slug,
                path: 'src/content/berita/' + baru.slug + '.md',
                sha: '',
                data: baru.data,
                body: '',
                bolehEdit: true,
              });
            }
          }
        }
      } catch (e) { /* titipan rusak: abaikan */ }
      loaded.sort((a, b) => String(b.data.publishDate || '').localeCompare(String(a.data.publishDate || '')));
      articles = loaded;
      renderLists();
    }


    // ---------- ZonaPasTV (khusus Administrator) ----------
    // Video YouTube redaksi: data di src/content/video/*.md, video tetap
    // tersimpan di YouTube (tautan watch / youtu.be / Shorts / ID mentah).
    let videos = [];


    // ---------- Render daftar ----------
    function filteredArticles() {
      const qEl = $('q');
      const q = (qEl ? qEl.value : '').toLowerCase().trim();
      const catEl = $('filter-category');
      const cat = catEl ? catEl.value : '';
      return articles.filter((a) => {
        if (cat && a.data.category !== cat) return false;
        if (!q) return true;
        return ((a.data.title || '') + ' ' + (a.data.summary || '') + ' ' + (a.data.category || '')).toLowerCase().includes(q);
      });
    }


    function rowHtml(a) {
      const d = a.data;
      return '<article class="flex gap-3 py-4">' +
        '<a href="/berita/' + esc(a.slug) + '/" target="_blank" rel="noopener" class="shrink-0">' +
        '<img src="' + esc(imageUrl(d.image)) + '" alt="' + esc(d.imageCaption || d.title) + '" loading="lazy" class="h-auto w-28 shrink-0 rounded-lg" onerror="this.onerror=null;this.src=\'/images/cover-default.svg\'" /></a>' +
        '<div class="min-w-0 flex-1"><div>' + catLabel(d.category || '-') + sourceBadge(d.source) + '</div>' +
        '<a href="/berita/' + esc(a.slug) + '/" target="_blank" rel="noopener" class="mt-0.5 block text-sm font-bold leading-snug hover:text-[#92400E] hover:underline">' + esc(d.title || '(tanpa judul)') + '</a>' +
        '<span class="mt-1 block text-xs text-slate-500 dark:text-slate-400">' + esc(formatDateShort(d.publishDate || '')) + (d.upt ? ' · ' + esc(d.upt) : '') + '</span>' +
        '<span data-tayang="' + esc(a.slug) + '" class="mt-1 block text-xs text-slate-500 dark:text-slate-400"></span>' +
        // Ubah: Administrator semua; Penyunting hanya miliknya sendiri dan
        // milik Penulis (a.bolehEdit dari Worker, 15 Nov 2026). Hapus tetap
        // khusus Administrator.
        (function () {
          const tombolUbah = (a.bolehEdit === true || peran === 'admin') ? '<button type="button" data-edit="' + esc(a.slug) + '" class="rounded-md border border-[#0A2540] px-2.5 py-1 text-xs font-bold text-[#0A2540] hover:bg-[#0A2540] hover:text-white dark:text-white">Ubah</button>' : '';
          const tombolHapus = peran === 'admin' ? '<button type="button" data-delete="' + esc(a.slug) + '" class="rounded-md border border-[#D9232E] px-2.5 py-1 text-xs font-bold text-[#D9232E] hover:bg-[#D9232E] hover:text-white">Hapus</button>' : '';
          return (tombolUbah || tombolHapus) ? '<div class="mt-2 flex gap-2">' + tombolUbah + tombolHapus + '</div>' : '';
        })() +
        '</div></article>';
    }


    function renderLists() {
      // Jaga posisi scroll (05 Des 2026): render ulang mengganti
      // innerHTML daftar — bila tinggi halaman berubah, kembalikan
      // posisi scroll sedekat mungkin (lihat kembalikanScroll).
      const yAwalRender = window.scrollY;
      const list = filteredArticles();
      const countEl = $('count');
      if (countEl) countEl.textContent = list.length + ' dari ' + articles.length + ' berita';
      const featured = list.filter((a) => a.data.featured === true);
      const featEl = $('featured-list');
      if (featEl) {
      if (!featured.length) {
        featEl.innerHTML = '<p class="text-sm text-slate-500">Belum ada artikel yang ditandai sebagai Pilihan Redaksi.</p>';
      } else {
        const hero = featured[0];
        const rest = featured.slice(1);
        let html = '<a href="/berita/' + esc(hero.slug) + '/" target="_blank" rel="noopener" class="group relative block overflow-hidden rounded-2xl">' +
          '<img src="' + esc(imageUrl(hero.data.image)) + '" alt="' + esc(hero.data.imageCaption || hero.data.title) + '" loading="eager" class="h-auto w-full" onerror="this.onerror=null;this.src=\'/images/cover-default.svg\'" />' +
          '<span class="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent"></span>' +
          '<span class="absolute inset-x-0 bottom-0 p-5"><span class="inline-block rounded bg-[#FACC15] px-2 py-1 text-xs font-bold uppercase tracking-wide text-[#0A2540]">' + esc(hero.data.category || '') + '</span>' + sourceBadge(hero.data.source) +
          '<span class="mt-2 block text-xl font-extrabold leading-tight text-white sm:text-2xl">' + esc(hero.data.title || '') + '</span>' +
          '<span class="mt-2 block text-xs text-slate-300">' + esc(formatDateShort(hero.data.publishDate || '')) + '</span></span></a>';
        if (rest.length) html += '<div class="mt-2 divide-y divide-slate-200 dark:divide-slate-800">' + rest.map(rowHtml).join('') + '</div>';
        featEl.innerHTML = html;
      }
      }
      const latestEl = $('latest-list');
      if (latestEl) latestEl.innerHTML = list.length ? list.map(rowHtml).join('') : '<p class="py-3 text-sm text-slate-500">Tidak ada berita yang cocok dengan pencarian.</p>';
      terapkanStatistik();
      if (!statistikDimuat) muatStatistik();
      kembalikanScroll(yAwalRender);
    }


    // ---------- Statistik tayangan ----------
    let statistikTayang = null;

    let statistikDimuat = false;

    async function muatStatistik() {
      if (statistikDimuat || !peran) return;
      statistikDimuat = true;
      try {
        const res = await workerGet('/redaksi/api/statistik');
        statistikTayang = (res && res.perSlug) || {};
        terapkanStatistik();
        renderTerpopuler((res && res.terpopulerMinggu) || []);
      } catch (err) {
        statistikTayang = {};
      }
    }

    function terapkanStatistik() {
      if (!statistikTayang) return;
      document.querySelectorAll('[data-tayang]').forEach((el) => {
        const s = statistikTayang[el.getAttribute('data-tayang')] || { total: 0, minggu: 0 };
        el.textContent = '👁 ' + s.total + ' kali dibaca' + (s.minggu ? ' · ' + s.minggu + ' minggu ini' : '');
      });
    }

    function renderTerpopuler(daftar) {
      const sec = $('terpopuler-section');
      const el = $('terpopuler-list');
      if (!sec || !el) return;
      if (!daftar.length) { sec.classList.add('hidden'); return; }
      sec.classList.remove('hidden');
      el.innerHTML = daftar.map((x, i) => {
        const a = articles.find((art) => art.slug === x.slug);
        const judul = a ? a.data.title : x.slug;
        return '<div class="flex items-center gap-3 py-3">' +
          '<span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#FACC15] text-sm font-black text-[#0A2540]">' + (i + 1) + '</span>' +
          '<div class="min-w-0 flex-1"><a href="/berita/' + esc(x.slug) + '/" target="_blank" rel="noopener" class="block truncate text-sm font-bold hover:underline">' + esc(judul || '(tanpa judul)') + '</a>' +
          '<span class="text-xs text-slate-500 dark:text-slate-400">👁 ' + x.minggu + ' kali dibaca minggu ini · ' + x.total + ' total</span></div></div>';
      }).join('');
    }


    // ---------- Login GitHub (popup + Worker OAuth) ----------
    let popup = null;

    let popupTimer = null;


    // Tombol keluar saat login tinggal di header (posisi tombol Masuk):
    // tautan header bertanda data-header-masuk berubah jadi "Keluar" dan
    // memanggil keluar(); saat keluar, kembali jadi "Masuk" ke /masuk/.
    // Keluar dari Kelola Berita selalu kembali ke menu login (/masuk/),
    // bukan menampilkan kotak login di halaman ini. Akhiri SEMUA sesi:
    // sesi Google (cookie Worker) maupun token GitHub — tanpa ini, sesi
    // Google yang masih hidup di browser yang sama akan dipulihkan
    // otomatis saat halaman dimuat lagi.
    async function keluar(e) {
      if (e) e.preventDefault();
      try { await fetch('/redaksi/logout', { method: 'POST', credentials: 'same-origin' }); } catch (err) {}
      try { sessionStorage.removeItem('zonapas-kelola-token'); } catch (err) {}
      try { localStorage.removeItem('zonapas-aktivitas-terakhir'); } catch (err) {}
      window.location.href = '/masuk/';
    }


    function terapkanTombolHeaderKeluar(aktif) {
      // Hanya di hub /portal/: di sub-halaman, menu profil header
      // (Header.astro) yang mengurus tombol ini — menimpanya akan merusak menu.
      if (window.location.pathname.replace(/\/$/, '') !== '/portal') return;
      document.querySelectorAll('[data-header-masuk]').forEach((el) => {
        if (aktif) {
          el.textContent = 'Keluar';
          el.setAttribute('href', '/portal/');
          el.onclick = keluar;
        } else {
          el.textContent = 'Masuk';
          el.setAttribute('href', '/masuk/');
          el.onclick = null;
        }
      });
    }


    function setLoggedIn(user) {
      // Pembaca TIDAK punya akses Kelola Berita: kembalikan ke beranda.
      if (peran === 'pembaca') {
        showStatus('Akun Anda adalah Pembaca — Kelola Berita hanya untuk Redaksi. Anda dialihkan ke beranda…', false);
        setTimeout(() => { window.location.href = '/'; }, 1500);
        return;
      }
      loginBox.classList.add('hidden');
      const ditolak = $('akses-ditolak');
      if (ditolak) ditolak.classList.add('hidden');
      appEl.classList.remove('hidden');
      terapkanTombolHeaderKeluar(true);
      // Segarkan tombol header (nama + menu profil) seperti halaman lain —
      // di sub-halaman Portal, header diurus Header.astro, bukan di sini.
      // (Di hub /portal/ sendiri hook ini diam, karena tombolnya sengaja
      // jadi "Keluar" lewat terapkanTombolHeaderKeluar di atas.)
      if (typeof window.__segarkanHeaderLogin === 'function') { try { window.__segarkanHeaderLogin(); } catch (e) {} }
      const nama = (identitas && identitas.nama) || user.login || 'GitHub';
      $('user-name').textContent = 'Masuk sebagai ' + nama + (peran ? ' (' + labelPeran(peran) + ')' : '') + ' · ' + (sumberLogin === 'google' ? 'Google' : 'GitHub');
      // Sapaan nama depan di hero hub Portal (/portal/).
      const sapaan = $('portal-nama');
      if (sapaan) sapaan.textContent = String(nama).split(/\s+/)[0] || nama;
      const avatar = $('user-avatar');
      if (user.avatar_url) { avatar.src = user.avatar_url; avatar.alt = user.login || ''; avatar.classList.remove('hidden'); }
      else { avatar.classList.add('hidden'); }
      terapkanPeran();
      // Penjaga halaman: antrean bukan untuk Penulis; halaman pengguna
      // hanya Administrator; aplikasi-pendukung (daftar + semua aplikasi
      // di bawahnya, mis. app-rekap-publish) untuk Administrator dan akun
      // yang ditunjuk; tulis-video hanya Administrator. Dialihkan sebelum
      // daftar dimuat. Halaman aplikasi Rekap menampilkan panel
      // akses-ditolak dulu lalu dialihkan, supaya pesannya terbaca.
      const pathHalaman = window.location.pathname.replace(/\/$/, '');
      if (pathHalaman === '/portal/kelola-berita/antrean' && peran === 'penulis') { window.location.href = '/portal/kelola-berita/'; return; }
      if (pathHalaman === '/portal/kelola-pengguna' && peran !== 'admin') { window.location.href = '/portal/'; return; }
      if (pathHalaman === '/portal/domain' && peran !== 'admin') { window.location.href = '/portal/'; return; }
      // Penjaga Aplikasi Pendukung per aplikasi (29 Nov 2026): tiap
      // halaman aplikasi memeriksa slug-nya sendiri; hub butuh akses
      // aplikasi apa pun. Halaman yang tidak diizinkan menampilkan
      // panel akses-ditolak dulu lalu dialihkan, supaya pesannya terbaca.
      const APLIKASI_HALAMAN = {
        '/portal/aplikasi-pendukung/app-rekap-publish': ['rekap', 'Rekap Laporan Publikasi Harian'],
        '/portal/aplikasi-pendukung/app-laporan-sepekan': ['sepekan', 'Laporan Sepekan'],
        '/portal/aplikasi-pendukung/app-bintorwasdal-litmas': ['bintorwasdal', 'Dashboard BINTORWASDAL Litmas'],
        '/portal/aplikasi-pendukung/app-buat-poster': ['poster', 'Buat Poster'],
        '/portal/aplikasi-pendukung/app-litmas': ['litmas', 'Litmas'],
        '/portal/aplikasi-pendukung/app-pembimbingan-pengawasan': ['binwas', 'Pembimbingan & Pengawasan'],
        '/portal/aplikasi-pendukung/app-surat-upt': ['surat-upt', 'Surat ke UPT'],
        '/portal/aplikasi-pendukung/app-waterpas': ['waterpas', 'Waterpas'],
      };
      // Waterpas punya subhalaman sendiri-sendiri (20 Des 2026): semua
      // halaman di bawah app-waterpas/ memakai slug waterpas yang sama.
      const appHalaman = APLIKASI_HALAMAN[pathHalaman]
        || (pathHalaman.indexOf('/portal/aplikasi-pendukung/app-waterpas/') === 0 ? ['waterpas', 'Waterpas'] : null);
      if (appHalaman && !bisaAksesPendamping(appHalaman[0])) {
        tampilkanAksesDitolak('Halaman ' + appHalaman[1] + ' hanya untuk Administrator dan akun yang ditunjuk Administrator untuk aplikasi itu. Anda dialihkan ke Portal…');
        setTimeout(() => { window.location.href = '/portal/'; }, 2500);
        return;
      }
      if ((pathHalaman === '/portal/aplikasi-pendukung' || pathHalaman.indexOf('/portal/aplikasi-pendukung/') === 0) && !bisaAksesPendamping()) { window.location.href = '/portal/'; return; }
      if (pathHalaman === '/portal/kelola-berita/tulis-video' && peran !== 'admin') { window.location.href = '/portal/kelola-berita/'; return; }
      if (pathHalaman === '/portal/kelola-berita/edit-video' && peran !== 'admin') { window.location.href = '/portal/kelola-berita/edit/'; return; }
      // Hook halaman (script modul) bisa belum jalan saat sesi cookie
      // terverifikasi lebih dulu — tunda sampai DOMContentLoaded bila
      // dokumen masih dimuat (script modul selalu jalan sebelum event itu).
      const jalankanHook = () => { if (typeof window.__kelolaSetelahLogin === 'function') { try { window.__kelolaSetelahLogin(); } catch (e) { console.warn('Hook setelah login gagal.', e); } } };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', jalankanHook, { once: true });
      else jalankanHook();
      showStatus('Masuk sebagai ' + nama + '. Memuat daftar berita…', true);
      loadArticles().then(() => showStatus('Masuk sebagai ' + nama + '.', true)).catch((err) => showStatus('Gagal memuat daftar berita: ' + err.message, false));
      if (window.location.hash === '#antrean') {
        setTimeout(() => { const s = $('antrean-section'); if (s) s.scrollIntoView({ behavior: 'smooth' }); }, 600);
      }
    }


    function setLoggedOut(msg) {
      token = null;
      peran = null; aksesAplikasi = []; sumberLogin = null; identitas = null; antrean = []; editingAntrean = null; pendingGambarIsi = [];
      try { sessionStorage.removeItem('zonapas-kelola-token'); } catch (e) {}
      appEl.classList.add('hidden');
      const ditolak = $('akses-ditolak');
      if (ditolak) ditolak.classList.add('hidden');
      loginBox.classList.remove('hidden');
      terapkanTombolHeaderKeluar(false);
      const fs = $('form-section');
      if (fs) fs.classList.add('hidden');
      if (msg) showStatus(msg, false);
    }


    window.addEventListener('message', async (event) => {
      if (event.origin !== OAUTH_ORIGIN) return;
      if (event.data === 'authorizing:github') {
        // Echo ke pengirim (popup, atau tab baru bila login dibuka lewat
        // tautan fallback). Worker menunggu echo ini; tanpa echo, Worker
        // tetap lanjut setelah 3 detik, tapi echo membuat alur langsung.
        const target = (popup && !popup.closed) ? popup : (event.source || null);
        if (target) target.postMessage('authorizing:github', OAUTH_ORIGIN);
        return;
      }
      if (typeof event.data === 'string' && event.data.indexOf('authorization:github:success:') === 0) {
        try {
          const payload = JSON.parse(event.data.slice('authorization:github:success:'.length));
          token = payload.token;
          try { sessionStorage.setItem('zonapas-kelola-token', token); } catch (e) {}
          if (popupTimer) { clearInterval(popupTimer); popupTimer = null; }
          if (popup && !popup.closed) popup.close();
          // Selesaikan peran lewat Worker SEBELUM menampilkan aplikasi,
          // supaya tombol/seksi sesuai peran langsung tampil (tanpa ini
          // peran null dan halaman tampak kosong sampai dimuat ulang).
          const me = await workerPost('/redaksi/api/me', {});
          if (!me || !me.ok || !me.user || !me.user.role) throw Object.assign(new Error('Peran tidak ditemukan.'), { status: 401 });
          terapkanIdentitas(me.user, 'github');
          // Tukarkan token jadi sesi cookie supaya login langsung bertahan
          // di semua tab (tanpa menunggu muat ulang halaman).
          try { await workerPost('/redaksi/api/github-sesi', {}); } catch (e) {}
          const user = await ghApi('https://api.github.com/user');
          setLoggedIn(user);
        } catch (err) {
          if (err && err.status === 403) { tampilkanAksesDitolak(err.message); return; }
          showStatus('Login gagal: ' + err.message, false);
        }
      }
    });


    const btnLogin = $('btn-login');

    if (btnLogin) btnLogin.addEventListener('click', () => {
      // Status tombol yang terlihat: klik harus selalu memberi respon.
      const labelHtml = btnLogin.innerHTML;
      btnLogin.disabled = true;
      btnLogin.textContent = 'Menghubungkan…';
      const restoreBtn = () => { btnLogin.disabled = false; btnLogin.innerHTML = labelHtml; };
      if (popupTimer) { clearInterval(popupTimer); popupTimer = null; }
      popup = window.open(OAUTH_AUTH_URL, 'zonapas-github-login', 'width=640,height=720,popup=1');
      if (!popup) {
        restoreBtn();
        const fb = $('login-fallback');
        if (fb) fb.classList.remove('hidden');
        showStatus('Popup diblokir browser. Izinkan popup untuk situs ini lalu coba lagi, atau buka login GitHub di tab baru lewat tautan di bawah tombol.', false);
        return;
      }
      showStatus('Jendela login GitHub dibuka. Selesaikan otorisasi di jendela tersebut…', true);
      if (popupTimer) clearInterval(popupTimer);
      popupTimer = setInterval(() => {
        if (popup && popup.closed) {
          clearInterval(popupTimer);
          popupTimer = null;
          if (!token) {
            restoreBtn();
            showStatus('Jendela login ditutup sebelum selesai. Klik "Masuk dengan GitHub" untuk mencoba lagi.', false);
          }
        }
      }, 500);
    });


    // ---------- Gambar di badan narasi ----------
    // Foto dipilih -> di-resize seperti sampul -> langsung diunggah ke
    // public/images -> sintaks Markdown ditambahkan di AKHIR narasi (1 baris
    // kosong di antaranya). Hanya boleh 1 foto badan narasi per artikel,
    // juga saat Ubah (isi narasi yang sudah ada tetap utuh). Bila penulis
    // menutup formulir tanpa menyimpan, foto yang sudah terunggah tetap ada
    // di repo (sama seperti media di Decap CMS) — hapus manual bila tidak
    // terpakai.
    function stampId() {
      const d = new Date();
      const p = (n) => String(n).padStart(2, '0');
      return '' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + String(d.getMilliseconds()).padStart(3, '0') + String(Math.floor(Math.random() * 900) + 100);
    }


    function cleanAlt(name) {
      const base = String(name || '').replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
      return base || 'Foto kegiatan';
    }


    // Foto badan narasi SELALU di akhir narasi (1 baris kosong di antara
    // narasi dan foto) dan posisinya tidak bisa diubah siapa pun — Penulis,
    // Penyunting, maupun Administrator. Fungsi ini memindahkan semua baris
    // gambar Markdown ke akhir isi.
    function normalisasiIsi(teks) {
      const baris = String(teks || '').replace(/\r\n?/g, '\n').split('\n');
      const gambar = [];
      const narasi = [];
      for (const b of baris) {
        if (/^\s*!\[.*\]\(.*\)\s*$/.test(b)) gambar.push(b.trim());
        else narasi.push(b);
      }
      if (!gambar.length) return String(teks || '').replace(/\r\n?/g, '\n');
      // Rapatkan baris kosong berlebih (mis. bekas baris gambar yang dicabut)
      // supaya antarparagraf tetap 1 baris kosong.
      const rapat = [];
      for (const b of narasi) {
        if (b.trim() === '' && rapat.length && rapat[rapat.length - 1].trim() === '') continue;
        rapat.push(b);
      }
      while (rapat.length && rapat[rapat.length - 1].trim() === '') rapat.pop();
      while (rapat.length && rapat[0].trim() === '') rapat.shift();
      if (!rapat.length) return gambar.join('\n');
      return rapat.join('\n') + '\n\n' + gambar.join('\n');
    }


    // Foto badan narasi hanya boleh 1 foto.
    function hitungFotoBadan(teks) {
      return (String(teks || '').match(/^\s*!\[.*\]\(.*\)\s*$/gm) || []).length;
    }


    // Kotak narasi hanya berisi narasi: alamat gambar TIDAK tampil di sana.
    // Foto badan narasi disimpan terpisah (fotoIsi) dan digabung kembali ke
    // akhir isi saat simpan/pratinjau, supaya format tersimpan tidak berubah
    // (server tetap menerima isi dengan 1 baris gambar di akhir).
    function pisahkanFotoIsi(teks) {
      const t = normalisasiIsi(teks);
      const foto = [];
      const narasi = [];
      for (const b of t.split('\n')) {
        if (/^\s*!\[.*\]\(.*\)\s*$/.test(b)) foto.push(b.trim());
        else narasi.push(b);
      }
      return { narasi: narasi.join('\n').trim(), foto };
    }

    function gabungkanFotoIsi(narasi, barisFoto) {
      const n = String(narasi || '').trim();
      if (!barisFoto) return n;
      return n ? n + '\n\n' + barisFoto : barisFoto;
    }

    // Kota di awal narasi (Nov 2026, atas permintaan Bos Besar): kolom
    // "Kota" di formulir Tulis Berita; nama kota masuk ke awal narasi
    // dengan huruf tebal, mis. "**Bengkulu** – ...", sebelum narasi inti.
    // Awalan kota lama dihapus dulu supaya tidak ganda saat disimpan ulang.
    function pisahkanKota(narasi) {
      const teks = String(narasi || '');
      let m = /^\s*\*\*([A-Z][^*.\n,;!?]{1,39})\*\*\s*[—–-]\s*/.exec(teks);
      if (m) return { kota: m[1].trim(), narasi: teks.slice(m[0].length) };
      m = /^\s*([A-Z][A-Za-zÀ-ÿ']{1,20})\s*[—–-]\s+/.exec(teks);
      // Tanpa tebal (narasi lama): hanya bila yang di depan dash adalah
      // nama kota di DAFTAR_KOTA_BENGKULU — "Senin – …" atau kata lain
      // bukan kota (K17). Kota dua kata dicoba dulu (terpanjang dulu)
      // supaya "Bengkulu Selatan" tidak tertangkap sebagai "Bengkulu".
      if (m && DAFTAR_KOTA_BENGKULU.includes(m[1].trim())) return { kota: m[1].trim(), narasi: teks.slice(m[0].length) };
      const daftarDuaKata = DAFTAR_KOTA_BENGKULU.filter((k) => k.indexOf(' ') !== -1).sort((a, b) => b.length - a.length);
      for (const kota of daftarDuaKata) {
        const pola = new RegExp('^\\s*' + kota.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*[—–-]\\s+');
        const cocok = pola.exec(teks);
        if (cocok) return { kota, narasi: teks.slice(cocok[0].length) };
      }
      return { kota: '', narasi: teks };
    }

    function terapkanKotaKeNarasi(narasi, kota) {
      let teks = String(narasi || '').replace(/^\s+/, '');
      teks = teks.replace(/^\*\*[A-Z][^*.\n,;!?]{1,39}\*\*\s*[—–-]\s*/, '');
      const k = String(kota || '').trim();
      if (k) {
        const esc = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        teks = teks.replace(new RegExp('^' + esc + '\\s*[—–-]\\s*', 'i'), '');
        return '**' + k + '** – ' + teks;
      }
      return teks;
    }

    // Kabupaten/kota di Provinsi Bengkulu (1 kota + 9 kabupaten).
    // Kolom Kota di formulir berupa dropdown berisi daftar ini (Bengkulu
    // menjadi bawaan); bila kotanya tidak ada di daftar, pilih "Lainnya"
    // lalu ketik sendiri di kolom yang muncul.
    const DAFTAR_KOTA_BENGKULU = ['Bengkulu', 'Bengkulu Selatan', 'Rejang Lebong', 'Bengkulu Utara', 'Kaur', 'Seluma', 'Mukomuko', 'Lebong', 'Kepahiang', 'Bengkulu Tengah'];

    function bacaKotaForm() {
      const pilih = $('f-kota');
      if (!pilih) return '';
      if (pilih.value === 'lainnya') {
        const lain = $('f-kota-lain');
        return lain ? lain.value.trim() : '';
      }
      return pilih.value.trim();
    }

    function perbaruiInputKotaLain() {
      const pilih = $('f-kota'), lain = $('f-kota-lain');
      if (!pilih || !lain) return;
      lain.classList.toggle('hidden', pilih.value !== 'lainnya');
    }

    function aturKotaForm(kota) {
      const pilih = $('f-kota'), lain = $('f-kota-lain');
      if (!pilih) return;
      // Kolom Kota tidak boleh kosong — kota kosong kembali ke bawaan.
      const k = String(kota || '').trim() || 'Bengkulu';
      if (DAFTAR_KOTA_BENGKULU.includes(k)) { pilih.value = k; if (lain) lain.value = ''; }
      else { pilih.value = 'lainnya'; if (lain) lain.value = k; }
      perbaruiInputKotaLain();
    }

    // UPT Terkait (05 Des 2026): pola yang sama seperti Kota — dropdown
    // berisi daftar UPT tetap; bila satkernya tidak ada di daftar, pilih
    // "Satker Lainnya" lalu ketik sendiri di kolom yang muncul. Nilai
    // tersimpan = nama yang diketik (teks bebas, bukan dari daftar).
    function bacaUptForm() {
      const pilih = $('f-upt');
      if (!pilih) return '';
      if (pilih.value === 'satker-lainnya') {
        const lain = $('f-upt-lain');
        return lain ? lain.value.trim() : '';
      }
      return pilih.value.trim();
    }

    function perbaruiInputUptLain() {
      const pilih = $('f-upt'), lain = $('f-upt-lain');
      if (!pilih || !lain) return;
      lain.classList.toggle('hidden', pilih.value !== 'satker-lainnya');
    }

    function aturUptForm(nama) {
      const pilih = $('f-upt'), lain = $('f-upt-lain');
      if (!pilih) return;
      const n = String(nama || '').trim();
      // Nama dari daftar tetap -> pilih opsinya; nama bebas (termasuk
      // "Semua UPT..." lama) -> tampilkan sebagai ketikan Satker Lainnya.
      const daftar = Array.from(pilih.options || []).map((o) => o.value);
      if (!n) { pilih.value = ''; if (lain) lain.value = ''; }
      else if (daftar.includes(n)) { pilih.value = n; if (lain) lain.value = ''; }
      else { pilih.value = 'satker-lainnya'; if (lain) lain.value = n; }
      perbaruiInputUptLain();
    }

    function namaDariBarisFoto(baris) {
      const m = String(baris || '').match(/\]\(([^)]+)\)/);
      return m ? m[1] : '';
    }

    function tampilkanFotoIsi() {
      const wadah = $('f-isi-foto');
      if (!fotoIsi) {
        wadah.classList.add('hidden');
        wadah.classList.remove('flex');
        $('f-isi-foto-img').src = '';
        $('f-isi-foto-nama').textContent = '';
        return;
      }
      const nama = fotoIsi.nama || namaDariBarisFoto(fotoIsi.baris);
      $('f-isi-foto-img').src = previewImgMap[nama] || nama;
      $('f-isi-foto-nama').textContent = nama;
      wadah.classList.remove('hidden');
      wadah.classList.add('flex');
    }

    function aturFotoIsi(baris, nama) {
      fotoIsi = baris ? { baris, nama: nama || namaDariBarisFoto(baris) } : null;
      tampilkanFotoIsi();
    }


    // Judul artikel: setiap kata diawali huruf kapital lalu huruf kecil.
    // Singkatan resmi tetap kapital semua (UPT, TPP, IIA, ...). Logika SAMA
    // dengan normalisasiJudul di worker.js (server menegakkannya saat simpan).
    // Kata manual (17 Nov 2026, perintah Bos Besar): kata yang diawali "*"
    // dipertahankan persis seperti diketik — huruf kecil/besar apa adanya —
    // dan tanda "*" dihapus ("*perbaikan" jadi "perbaikan", "*JAMUR" jadi
    // "JAMUR"). Kapitalisasi otomatis tidak berlaku untuk kata bertanda "*".
    // Frasa manual *...* (18 Nov 2026, perintah Bos Besar): bintang pembuka
    // + isi + bintang penutup mempertahankan isi persis seperti diketik —
    // boleh 1 kata ("*perbaikan*") atau 2 kata atau lebih ("*BPK RI*").
    // Bintang ganda ("**JAMUR**") juga ditangkap. Frasa dilindungi dulu
    // dengan penanda, judul dinormalisasi per kata seperti biasa, lalu frasa
    // dikembalikan apa adanya. Bintang pembuka tanpa penutup tetap memakai
    // aturan per kata lama ("*perbaikan" jadi "perbaikan"). Bintang penutup
    // harus diikuti spasi/akhir/tanda baca — bila diikuti huruf, itu tanda
    // kata berikutnya, bukan penutup frasa ("*JAMUR dan *perbaikan" tetap
    // dua kata manual, bukan satu frasa).
    // Angka Romawi I–XII masuk daftar singkatan supaya tetap kapital walau
    // tanpa tanda. Judul yang seluruhnya kapital tetap dirapikan ke kapital
    // tiap kata (aturan 05 Nov 2026).
    const AKRONIM_JUDUL = ['UPT', 'LPP', 'WBP', 'LPKA', 'TPP', 'KPLP', 'IIA', 'IIB', 'BIMTEK', 'FGD', 'KPPN', 'PKBI', 'HUT', 'BNN', 'BPK', 'ASN', 'PNS', 'BPKP', 'TNI', 'PPPK',
      // Diperkaya 21 Nov 2026 dari Kamus Abreviasi Bahasa Indonesia (Reniwati &
      // Noviatri, LPTIK Unand 2015) + singkatan baku yang terbukti salah di judul
      // live (PB, RI, SDM, TBC, HIV/AIDS). Hanya singkatan huruf yang dibaca
      // per huruf dan ditulis kapital semua; kata-akronim yang dibaca sebagai
      // kata (Ditjenpas, Kanwil, Bawaslu, Kemenkumham, Perpres, Amdal, Tipikor,
      // Bapas, Lapas, Rutan) dan kata umum (Bakti, Di) SENGAJA tidak masuk —
      // judulnya tetap kapital tiap kata. (Cermin worker.js — ubah di keduanya.)
      'PB', 'RI', 'SDM', 'HIV', 'AIDS', 'TBC', 'DPR', 'MPR', 'DPD', 'DPRD', 'MA', 'MK', 'KY', 'KPK', 'KPU', 'DKPP', 'POLRI', 'BIN', 'BNPT', 'BNPB', 'BMKG', 'BPOM', 'OJK', 'BI', 'LPS', 'BPS', 'BKN', 'BPJS', 'HAM', 'KUHP', 'KUHAP', 'UU', 'UUD',
      'APBN', 'APBD', 'DAK', 'DAU', 'DBH', 'PAD', 'PBB', 'NPWP', 'SPT', 'DJP', 'DIPA', 'UMKM', 'KUR', 'KPR', 'KTP', 'KK', 'BPHTB', 'RKA', 'RKAKL', 'SPM', 'KPA', 'PPK', 'BLT', 'PKH', 'KIP', 'JKN', 'KIS', 'BUMN', 'BUMD', 'PT', 'CV', 'UD', 'PD', 'RPJMD', 'RPJMN', 'RKPD', 'APIP', 'SAKIP', 'SPIP', 'LAKIP', 'WBK', 'WBBM', 'ZI', 'RB', 'SPBE', 'BPD', 'SK', 'SE', 'PP',
      'SPAK', 'SPKP', 'SKM', // Survei Persepsi Anti Korupsi; Survei Persepsi Kualitas Pelayanan / Survei Kepuasan Masyarakat (24 Nov 2026)
      'SD', 'SMP', 'SMA', 'SMK', 'MI', 'UIN', 'IAIN', 'RS', 'RSUD', 'RSU', 'PAUD', 'STNK', 'SIM', 'BPKB', 'IMB', 'PBG', 'SLF', 'UKL', 'UPL', 'RKL', 'RPL', 'TPS', 'TPA', 'RT', 'RW', 'KUA',
      'CB', 'CMB', 'PK', 'SDP', 'TPPO', 'TPPU', 'OTT', 'SPDP', 'BAP', 'LP', 'DPO', 'KDRT', 'LGBT',
      'SPPA', 'PROTAP', 'KEPDIRJEN', 'KEPDIRJENPAS', 'RJ', 'KUH', // Akronim pemasyarakatan (02 Des 2026, impor Regulasi — cermin worker.js)
      'PGRI', 'IDI', 'IBI', 'PPNI', 'IAI', 'KAI', 'PLN', 'PDAM', 'SAR', 'PMI', 'KNPI', 'PKK', 'BKKBN', 'KB', 'DBD', 'ISPA', 'ODGJ', 'ODP', 'PDP',
      'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

    function normalisasiJudul(judul) {
      const frasa = [];
      const lindungi = String(judul || '').trim().replace(/\s+/g, ' ')
        .replace(/(?<![A-Za-z0-9])\*+([^*]+)\*+(?![A-Za-z])/g, (m, isi) => {
          if (!isi.trim()) return m;
          frasa.push(isi);
          return '\u0000' + (frasa.length - 1) + '\u0000';
        });
      const hasil = lindungi.split(' ').map((kata) => {
        const mManual = kata.match(/^([^A-Za-z*]*)\*+([\s\S]*)$/);
        if (mManual && mManual[2]) return mManual[1] + mManual[2];
        const huruf = kata.replace(/[^A-Za-z]/g, '');
        if (!huruf) return kata;
        if (AKRONIM_JUDUL.includes(huruf.toUpperCase())) return kata.replace(huruf, huruf.toUpperCase());
        // Kata gabungan pemisah (21 Nov 2026, cermin worker.js): "HIV/AIDS",
        // "HIV-AIDS", "BPK-RI" — bila SEMUA bagian hurufnya ada di daftar
        // singkatan, seluruh kata dipertahankan kapital semua.
        const bagian = kata.split(/([^A-Za-z]+)/).filter((b) => /^[A-Za-z]+$/.test(b));
        if (bagian.length > 1 && bagian.every((b) => AKRONIM_JUDUL.includes(b.toUpperCase()))) {
          return kata.replace(/[A-Za-z]+/g, (m) => m.toUpperCase());
        }
        const m = kata.match(/^([^A-Za-z]*)([A-Za-z])([\s\S]*)$/);
        if (!m) return kata;
        return m[1] + m[2].toUpperCase() + m[3].toLowerCase();
      }).join(' ');
      return hasil.replace(/\u0000(\d+)\u0000/g, (m, i) => frasa[Number(i)] ?? m);
    }


    // ---------- Pratinjau live isi berita ----------
    // Me-render Markdown narasi menjadi HTML (paragraf, gambar, bold,
    // tautan) di kotak pratinjau di bawah textarea — hanya untuk dilihat,
    // yang disimpan tetap Markdown di textarea. Gambar yang baru diunggah
    // di sesi ini ditampilkan dari dataUrl lokal (previewImgMap) supaya
    // terlihat sebelum rebuild situs.
    const previewImgMap = {};

    function escHtmlPrev(s) {
      return String(s ?? '').split('&').join('&amp;').split('<').join('&lt;').split('>').join('&gt;').split('"').join('&quot;');
    }

    function formatBarisPrev(t) {
      let e = escHtmlPrev(t);
      e = e.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (m, alt, src) => {
        const u = previewImgMap[src] || src;
        return '<img src="' + u + '" alt="' + alt + '" loading="lazy">';
      });
      e = e.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      e = e.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
      return e;
    }

    // Me-render Markdown narasi menjadi HTML (paragraf, gambar, bold,
    // tautan). Dipakai modal pratinjau tampilan terbit.
    // Me-render Markdown narasi menjadi HTML (paragraf, daftar bernomor,
    // daftar bullet, gambar, bold, tautan). Dipakai modal pratinjau
    // tampilan terbit. Daftar dikenali dari penanda di awal baris:
    // "1. " (nomor + spasi, boleh spasi biasa atau spasi tak putus) atau
    // "- " / "* " / "+ ". Baris kosong di antara butir tidak memutus
    // daftar, dan baris biasa setelah butir dianggap lanjutan butir itu
    // — sama seperti perender Markdown halaman terbit — supaya pratinjau
    // dan hasil publish menampilkan daftar yang sama.
    function isiMarkdownToHtml(md) {
      const lines = String(md || '').split('\n');
      const out = [];
      let buf = [];
      let daftar = null; // 'ol' | 'ul' | null
      let butir = null; // teks butir yang sedang dikumpulkan
      const POLA_TERTIB = /^(\d+)[.)]\s+(.*)$/;
      const POLA_BULLET = /^[-*+]\s+(.*)$/;
      const tutupDaftar = () => {
        if (butir !== null) { out.push('<li>' + formatBarisPrev(butir) + '</li>'); butir = null; }
        if (daftar) { out.push('</' + daftar + '>'); daftar = null; }
      };
      const flush = () => {
        tutupDaftar();
        if (!buf.length) return;
        out.push('<p>' + formatBarisPrev(buf.join(' ')) + '</p>');
        buf = [];
      };
      const adaDaftarBerikutnya = (dari) => {
        for (let i = dari; i < lines.length; i++) {
          const t = lines[i].trim();
          if (t === '') continue;
          return POLA_TERTIB.test(t) || POLA_BULLET.test(t);
        }
        return false;
      };
      for (let i = 0; i < lines.length; i++) {
        const t = lines[i].trim();
        if (t === '') {
          // Baris kosong: daftar berlanjut bila butir berikutnya masih
          // daftar; bila tidak, tutup daftar dan akhiri paragraf.
          if (daftar && adaDaftarBerikutnya(i + 1)) continue;
          flush();
          continue;
        }
        const mTertib = t.match(POLA_TERTIB);
        const mBullet = !mTertib && t.match(POLA_BULLET);
        if (mTertib || mBullet) {
          const jenis = mTertib ? 'ol' : 'ul';
          const isi = (mTertib ? mTertib[2] : mBullet[1]).trim();
          if (daftar && daftar !== jenis) tutupDaftar();
          if (!daftar) { flush(); out.push('<' + jenis + '>'); daftar = jenis; }
          else if (butir !== null) { out.push('<li>' + formatBarisPrev(butir) + '</li>'); }
          butir = isi;
          continue;
        }
        if (daftar) {
          // Lanjutan butir (baris terbungkus tanpa penanda).
          butir = (butir ? butir + ' ' : '') + t;
          continue;
        }
        buf.push(t);
      }
      flush();
      return out.join('');
    }

    // ---------- Pratinjau tampilan terbit (modal mata) ----------
    // Merender artikel persis seperti halaman terbit (src/pages/berita/[...slug].astro):
    // breadcrumb, judul, ringkasan (hanya bila tidak menduplikasi awal isi),
    // lencana kategori/UPT/sumber, meta penulis-tanggal-waktu baca, tombol
    // berbagi (visual saja), foto sampul, badan narasi, Baca Juga + Berita
    // Terkait, tag, dan kotak penulis. Hanya membaca nilai formulir saat ini
    // — tidak menyimpan apa pun. Lencana dan tautan dibuat sebagai span
    // (bukan <a>) supaya klik di dalam modal tidak memindahkan halaman dan
    // formulir yang belum disimpan tidak hilang.
    function formatDateLong(iso) {
      const d = new Date((iso || '') + 'T00:00:00');
      if (isNaN(d)) return iso || '';
      return new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
    }


    function readingMinutesOf(body) {
      const words = String(body || '').split(/\s+/).filter(Boolean).length;
      return Math.max(1, Math.round(words / 200));
    }


    function shareButtonsVisual() {
      return '<div class="flex flex-wrap items-center gap-2" aria-label="Bagikan artikel">' +
        '<span class="mr-1 text-sm font-bold text-slate-600 dark:text-slate-300">Bagikan:</span>' +
        '<span class="rounded-full bg-[#25D366] px-3 py-1.5 text-xs font-bold text-white">WhatsApp</span>' +
        '<span class="rounded-full bg-[#1877F2] px-3 py-1.5 text-xs font-bold text-white">Facebook</span>' +
        '<span class="rounded-full bg-black px-3 py-1.5 text-xs font-bold text-white dark:bg-white dark:text-black">X</span>' +
        '<span class="rounded-full bg-[#229ED9] px-3 py-1.5 text-xs font-bold text-white">Telegram</span>' +
        '<span class="rounded-full border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700 dark:border-slate-600 dark:text-slate-200">Salin Link</span></div>';
    }


    // Artikel terkait: kategori sama dulu (+2), lalu tag yang sama (+1 tiap tag).
    function artikelTerkait(kategori, tag, kecualiSlug) {
      return articles.filter((a) => a.slug !== kecualiSlug).map((a) => {
        let score = 0;
        if (a.data.category === kategori) score += 2;
        score += (a.data.tags || []).filter((t) => tag.includes(t)).length;
        return { a, score };
      }).filter((x) => x.score > 0)
        .sort((x, y) => y.score - x.score || String(y.a.data.publishDate || '').localeCompare(String(x.a.data.publishDate || '')))
        .slice(0, 3).map((x) => x.a);
    }


    function artikelLainTerbaru(kecualiSlug) {
      const lain = articles.filter((a) => a.slug !== kecualiSlug)
        .sort((x, y) => String(y.data.publishDate || '').localeCompare(String(x.data.publishDate || '')));
      return lain[0] || null;
    }


    function kartuTerkaitHtml(a) {
      const d = a.data;
      const color = CATEGORY_COLORS[d.category] || '#0A2540';
      return '<div class="block overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">' +
        '<img src="' + esc(imageUrl(d.image)) + '" alt="' + esc(d.imageCaption || d.title || '') + '" loading="lazy" class="h-auto w-full" onerror="this.onerror=null;this.src=\'/images/cover-default.svg\'" />' +
        '<span class="block p-4">' +
        '<span class="text-xs font-bold uppercase tracking-wide" style="color:' + esc(color) + '">' + esc(d.category || '') + '</span>' +
        '<span class="mt-1 block text-base font-bold leading-snug">' + esc(d.title || '') + '</span>' +
        '<span class="mt-2 line-clamp-2 block text-sm text-slate-600 dark:text-slate-400">' + esc(d.summary || '') + '</span>' +
        '<span class="mt-3 block text-xs text-slate-500 dark:text-slate-400">' + esc(formatDateShort(d.publishDate || '')) + '</span></span></div>';
    }


    // Ikon penulis pratinjau: foto profil Google bila ada, menutupi lingkaran
    // huruf awal; bila foto gagal dimuat, gambar dihapus dan huruf awal yang
    // tampil (sama seperti halaman artikel terbit).
    function fotoPenulisHtml(nama, foto, besar) {
      const cls = besar
        ? 'flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#0A2540] text-lg font-black text-white'
        : 'flex h-9 w-9 items-center justify-center rounded-full bg-[#0A2540] text-sm font-black text-white';
      const awal = esc((nama || '?').charAt(0));
      if (!foto) return '<span class="' + cls + '">' + awal + '</span>';
      return '<span class="relative ' + cls + ' overflow-hidden">' + awal + '<img src="' + esc(foto) + '" alt="' + esc(nama || '') + '" class="absolute inset-0 h-full w-full object-cover" loading="lazy" onerror="this.remove()" /></span>';
    }


    function bangunPratinjauTerbit(d) {
      const catColor = CATEGORY_COLORS[d.category] || '#0A2540';
      const authorInfo = AUTHORS_MAP[d.author] || { role: 'Kontributor', bio: '' };
      const bodyPlain = String(d.body || '').replace(/\s+/g, ' ').trim();
      const summaryPlain = String(d.summary || '').replace(/\s+/g, ' ').trim();
      const leadDuplicatesBody = summaryPlain.length > 0 && bodyPlain.startsWith(summaryPlain.slice(0, 100));
      const terkait = artikelTerkait(d.category, d.tags || [], d.kecualiSlug);
      const bacaJuga = terkait[0] || artikelLainTerbaru(d.kecualiSlug);
      const cover = d.image || '/images/cover-default.svg';
      let h = '<article class="mx-auto max-w-[1200px] px-4 pb-10 pt-6"><div class="mx-auto max-w-[760px]">';
      h += '<nav class="text-sm text-slate-500 dark:text-slate-400"><span>Beranda</span><span class="mx-1">/</span><span>' + esc(d.category || '') + '</span><span class="mx-1">/</span><span class="font-semibold text-slate-800 dark:text-slate-200">' + esc(d.title || '(tanpa judul)') + '</span></nav>';
      h += '<h1 class="mt-4 text-3xl font-black leading-tight sm:text-4xl">' + esc(d.title || '(tanpa judul)') + '</h1>';
      if (!leadDuplicatesBody && summaryPlain) {
        h += '<p class="mt-3 text-lg leading-relaxed text-slate-600 dark:text-slate-300">' + esc(d.summary) + '</p>';
      }
      h += '<div class="mt-4 flex flex-wrap items-center gap-2">';
      if (d.category) h += '<span class="rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide text-white" style="background:' + esc(catColor) + '">' + esc(d.category) + '</span>';
      if (d.upt) h += '<span class="rounded-full border border-[#0A2540] px-3 py-1 text-xs font-bold text-[#0A2540] dark:border-slate-400 dark:text-slate-200">' + esc(d.upt) + '</span>';
      h += '<span class="rounded-full bg-[#0A2540] px-3 py-1 text-xs font-bold text-white">Artikel ZonaPas</span></div>';
      h += '<div class="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 border-y border-slate-200 py-3 text-sm dark:border-slate-800">';
      h += fotoPenulisHtml(d.author, d.authorImage, false);
      h += '<span><span class="block font-bold">' + esc(d.author || 'Rezie') + '</span><span class="block text-xs text-slate-500 dark:text-slate-400">' + esc(authorInfo.role || '') + '</span></span>';
      h += '<span class="text-slate-300 dark:text-slate-600">|</span>';
      h += '<span class="text-slate-600 dark:text-slate-300">' + esc(formatDateLong(d.publishDate)) + '</span>';
      h += '<span class="text-slate-300 dark:text-slate-600">|</span>';
      h += '<span class="text-slate-600 dark:text-slate-300">' + readingMinutesOf(d.body) + ' menit baca</span></div>';
      h += '<div class="mt-4">' + shareButtonsVisual() + '</div>';
      h += '<figure class="mt-5"><img src="' + esc(cover) + '" alt="' + esc(d.imageCaption || '') + '" class="h-auto w-full rounded-xl" onerror="this.onerror=null;this.src=\'/images/cover-default.svg\'" />';
      h += '<figcaption class="mt-2 text-sm italic text-slate-500 dark:text-slate-400">' + esc(d.imageCaption || '') + '</figcaption></figure>';
      h += '<div class="article-body mt-6 text-[17px] text-slate-800 dark:text-slate-200">' + (isiMarkdownToHtml(d.body) || '<p class="text-slate-400">Isi berita masih kosong.</p>') + '</div>';
      if (bacaJuga) {
        h += '<aside class="my-6 rounded-xl border-l-4 border-[#D9232E] bg-slate-50 p-4 dark:bg-slate-900" aria-label="Baca juga"><p class="text-xs font-black uppercase tracking-wider text-[#D9232E]">Baca Juga</p><span class="mt-1 block text-lg font-bold leading-snug">' + esc(bacaJuga.data.title || '') + '</span></aside>';
      }
      h += '<div class="mt-8 border-t border-slate-200 pt-5 dark:border-slate-800"><div class="flex flex-wrap items-center gap-2"><span class="text-sm font-bold">Tag:</span>';
      (d.tags || []).forEach((tag) => {
        h += '<span class="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">#' + esc(tag) + '</span>';
      });
      h += '</div><div class="mt-4">' + shareButtonsVisual() + '</div></div>';
      h += '<div class="mt-8 flex items-start gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">';
      h += fotoPenulisHtml(d.author, d.authorImage, true);
      h += '<div><p class="font-bold">' + esc(d.author || 'Rezie') + '</p><p class="text-sm text-slate-500 dark:text-slate-400">' + esc(authorInfo.role || '') + '</p>';
      if (authorInfo.bio) h += '<p class="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">' + esc(authorInfo.bio) + '</p>';
      h += '</div></div></div>';
      if (terkait.length) {
        h += '<section class="mx-auto mt-10 max-w-[1200px]" aria-label="Berita terkait"><h2 class="mb-4 border-b-2 border-[#0A2540] pb-2 text-xl font-black uppercase dark:border-white">Berita Terkait</h2><div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">' + terkait.map(kartuTerkaitHtml).join('') + '</div></section>';
      }
      h += '</article>';
      return h;
    }


    function isiStatus(msg, isError) {
      const el = $('f-isi-status');
      el.textContent = msg;
      el.classList.remove('hidden');
      el.style.color = isError ? '#B91C1C' : '';
    }


    async function uploadBodyImage(file) {
      const dataUrl = await resizeImage(file);
      const slug = editing ? editing.slug : slugify($('f-judul').value.trim() || 'berita');
      const filename = 'isi-' + slug + '-' + stampId() + '.jpg';
      const base64 = dataUrl.split(',')[1];
      // Selalu lewat Worker (githubTulis, same-origin). PUT langsung ke
      // api.github.com (gh()) sering gagal total di HP Bos Besar
      // ("Failed to fetch") sehingga gambar tidak pernah terunggah.
      await githubTulis('public/images/' + filename, base64, 'Unggah gambar isi: ' + filename);
      previewImgMap['/images/' + filename] = dataUrl;
      return '/images/' + filename;
    }


    function resizeImage(file) {
      return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          URL.revokeObjectURL(url);
          const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.width * scale));
          c.height = Math.max(1, Math.round(img.height * scale));
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          const dataUrl = c.toDataURL('image/jpeg', 0.85);
          const bytes = Math.round(dataUrl.length * 0.75);
          if (bytes > MAX_COVER_BYTES) return reject(new Error('Foto hasil akhir lebih dari 2 MB (' + Math.round(bytes / 1024 / 1024 * 10) / 10 + ' MB). Pilih foto lain yang lebih kecil.'));
          resolve(dataUrl);
        };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('File foto tidak bisa dibaca.')); };
        img.src = url;
      });
    }


    function buildMarkdown(d) {
      const q = (v) => JSON.stringify(String(v ?? ''));
      const tags = (d.tags || []).map((t) => JSON.stringify(t)).join(', ');
      const lines = [
        '---',
        'title: ' + q(d.title),
        'summary: ' + q(d.summary),
        'category: ' + q(d.category),
        'tags: [' + tags + ']',
        'author: ' + q(d.author),
        'publishDate: ' + d.publishDate,
        'image: ' + q(d.image),
        'imageCaption: ' + q(d.imageCaption),
        'featured: ' + (d.featured ? 'true' : 'false'),
        'breaking: ' + (d.breaking ? 'true' : 'false'),
      ];
      // Waktu masuk pita Breaking News (ISO): hanya ditulis bila breaking
      // aktif; dipakai aturan kedaluwarsa 2 hari (lihat index.astro).
      if (d.breaking && d.breakingSince) lines.push('breakingSince: ' + q(d.breakingSince));
      if (d.upt) lines.push('upt: ' + q(d.upt));
      // Foto profil penulis (Google) — hanya untuk Penulis/Penyunting;
      // artikel Administrator tidak membawa field ini.
      if (d.authorImage) lines.push('authorImage: ' + q(d.authorImage));
      lines.push('source: "zonapas"', '---', '', d.body.trim() + '', '');
      return lines.join('\n');
    }


    async function uploadCover(slug) {
      if (!pendingCover) return null;
      // stampId() (ms + acak, sama seperti foto isi): stamp presisi menit
      // menimpa sampul bila disimpan ulang dalam menit yang sama (K18).
      const stamp = stampId();
      const filename = 'cover-' + slug + '-' + stamp + '.jpg';
      const base64 = pendingCover.dataUrl.split(',')[1];
      // Selalu lewat Worker (githubTulis, same-origin). PUT langsung ke
      // api.github.com (gh()) sering gagal total di HP Bos Besar
      // ("Failed to fetch") sehingga foto sampul tidak pernah terunggah.
      await githubTulis('public/images/' + filename, base64, 'Unggah foto sampul: ' + filename);
      return '/images/' + filename;
    }

    on('btn-akses-keluar', 'click', () => {
      try { sessionStorage.removeItem('zonapas-kelola-token'); } catch (e) {}
      token = null;
      const p = $('akses-ditolak');
      if (p) p.classList.add('hidden');
      loginBox.classList.remove('hidden');
    });


    // ---------- Pulihkan sesi: cookie dulu, lalu token GitHub ----------
    // Sesi cookie (Google maupun GitHub yang sudah ditukar) berlaku di
    // semua tab dan tidak hilang saat pindah laman — inilah yang membuat
    // login bertahan. Token GitHub di tab ini hanya jadi cadangan: bila
    // cookie belum ada, token ditukar jadi cookie dulu (github-sesi).
    async function cobaMasukCookie() {
      try {
        const me = await workerPost('/redaksi/api/me', {}, { tanpaToken: true });
        if (me && me.ok && me.user && me.user.role) {
          terapkanIdentitas(me.user, me.user.source === 'github' ? 'github' : 'google');
          let ghUser = null;
          if (token) { try { ghUser = await ghApi('https://api.github.com/user'); } catch (e) {} }
          setLoggedIn(ghUser || { login: me.user.name || me.user.email || 'Google' });
          return true;
        }
      } catch (err) {
        if (err && err.status === 403) { tampilkanAksesDitolak(err.message); return true; }
      }
      return false;
    }

    (async () => {
      const tgl = $('f-tanggal');
      if (tgl) tgl.value = tanggalIsoKeDmy(todayISO());
      if (await cobaMasukCookie()) return;
      if (token) {
        // Tukarkan token GitHub jadi sesi cookie supaya login bertahan di
        // semua tab; bila penukaran gagal, token tetap bisa dipakai
        // langsung di tab ini.
        try { await workerPost('/redaksi/api/github-sesi', {}); } catch (e) {}
        if (await cobaMasukCookie()) return;
        try {
          const me = await workerPost('/redaksi/api/me', {});
          if (!me || !me.ok || !me.user || !me.user.role) throw Object.assign(new Error('Peran tidak ditemukan.'), { status: 401 });
          terapkanIdentitas(me.user, 'github');
          let ghUser = null;
          try { ghUser = await ghApi('https://api.github.com/user'); } catch (e) {}
          setLoggedIn(ghUser || { login: me.user.login || me.user.name || 'GitHub' });
        } catch (err) {
          if (err && err.status === 403) { tampilkanAksesDitolak(err.message); return; }
          if (err && err.status === 401) { setLoggedOut('Sesi GitHub sudah berakhir. Silakan masuk lagi.'); return; }
          // Worker tidak bisa dihubungi / peran tidak bisa dipastikan:
          // JANGAN beri akses dari klien tanpa sandaran server. Tampilkan
          // panel login dengan pesan galat (token tetap tersimpan — muat
          // ulang halaman akan mencoba lagi).
          appEl.classList.add('hidden');
          const fsErr = $('form-section');
          if (fsErr) fsErr.classList.add('hidden');
          loginBox.classList.remove('hidden');
          showStatus('Server peran (Worker Redaksi) tidak bisa dihubungi. Periksa koneksi lalu muat ulang halaman untuk mencoba lagi.', false);
        }
        return;
      }
      // Belum login — biarkan panel login tampil.
    })();

    on('btn-keluar', 'click', keluar);

