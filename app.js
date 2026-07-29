/* ═══════════════════════════════════════════════════════════════════════════
   InsTech Timbangan — APK input data (full data entry, 8 tabel)
   ---------------------------------------------------------------------------
   Tahap ini: UI + flow + OCR. Submit masih STUB (simpan ke riwayat lokal +
   toast). Backend Apps Script ke spreadsheet baru menyusul (lihat catatan
   FLOW di bawah). Form di-generate dari konfigurasi SCHEMA → tinggal ubah
   skema kalau kolom spreadsheet berubah.
   ═══════════════════════════════════════════════════════════════════════════ */

// ─── KONFIG ──────────────────────────────────────────────────────────────────
// URL Apps Script lama (OCR masih jalan). Endpoint write per-tabel menyusul.
const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbx3PjjWA0Ieqkrv5Qh2wODFEOODJRDuFDZgJq7552FEAw9CIGY2pklRuPWHavmj67g0JQ/exec";
// Endpoint utk tabel yg disimpan di spreadsheet terpisah (jelantah) — router
// terbaru ada di deployment ini (produksi @13 tdk kenal tabel jelantah). OCR
// tetap ke APPS_SCRIPT_URL di atas.
const JELANTAH_URL    = "https://script.google.com/macros/s/AKfycbwibCH4WGMq8QqkIlsdQ6xFJuZGmL_M2aL6G0WjA0jPdXAJYRfWXt88-X9sd9v3A9z6RA/exec";
const JPEG_QUALITY    = 0.7;

// ─── MASTER DATA (DUMMY) ─────────────────────────────────────────────────────
// Nanti diganti GET ke Apps Script (sheet Rak_Biopond & Batch_Siklus).
const MASTER = {
  raks: Array.from({length:24}, (_,i) => {
    const n = i + 1;
    return { id: `R${String(n).padStart(2,'0')}`, nama: `Rak ${n}`,
             baris: Math.floor(i/6)+1, kolom: (i%6)+1 };
  }),
  // 8 batch aktif, H9–H16 (selaras dashboard)
  batches: Array.from({length:8}, (_,i) => {
    const hari = 9 + i;
    const r1 = i*3 + 1;
    return { id:`B${i+1}`, nama:`Batch ${i+1}`,
             rak:`R${String(r1).padStart(2,'0')}–R${String(r1+2).padStart(2,'0')}`,
             hari, status: hari>=16?'panen':(hari>=15?'siap_panen':'berjalan') };
  })
};
const optRak   = () => MASTER.raks.map(r => ({v:r.id, t:`${r.id} · ${r.nama}`}));
const optBatch = () => MASTER.batches.map(b => ({v:b.id, t:`${b.id} (${b.rak}) · H${b.hari}`}));

// ─── SCHEMA TABEL ────────────────────────────────────────────────────────────
// type: date|time|text|textarea|number|weight|select|seg
// weight  → input angka + tombol Scan OCR.  computed → diisi otomatis.
const TABLES = {
  limbah: {
    title:'Limbah Masuk', sub:'Sheet: Limbah_Masuk', color:'c-limbah', cat:'Operasional harian', foto:true,
    icon:'<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6"/>',
    fields:[
      {k:'tgl_masuk', l:'Tanggal', type:'date', req:true, def:'today'},
      {k:'jam_masuk', l:'Jam', type:'time', req:true, def:'now'},
      {k:'jenis_limbah', l:'Jenis limbah', type:'seg', options:[{v:'organik',t:'Organik'},{v:'mixed',t:'Mixed'}], def:'organik'},
      {k:'bobot_kg', l:'Bobot', type:'weight', unit:'kg', req:true},
      {k:'io', l:'Arah', type:'seg', options:[{v:'Masuk',t:'Masuk'},{v:'Keluar',t:'Keluar'}], def:'Masuk'},
      {k:'foto', l:'Foto bukti', type:'photo', hint:'foto timbangan, watermark tgl/jam'},
      {k:'keterangan', l:'Catatan', type:'textarea'},
    ]
  },
  panen: {
    title:'Panen Maggot', sub:'Sheet: Panen_Maggot', color:'c-panen', cat:'Operasional harian',
    icon:'<path d="M12 2a10 10 0 1 0 10 10"/><path d="M12 2v10l6 3"/>',
    fields:[
      {k:'tgl_panen', l:'Tanggal panen', type:'date', req:true, def:'today'},
      {k:'rak_id', l:'Rak', type:'select', req:true, options:optRak()},
      {k:'batch_id', l:'Batch', type:'select', req:true, options:optBatch(), fillHari:true},
      {k:'hari_ke', l:'Hari ke', type:'number', req:true, hint:'H9–H16'},
      {k:'bobot_kotor_kg', l:'Bobot kotor', type:'weight', unit:'kg', req:true, recompute:true},
      {k:'tara_wadah_kg', l:'Tara wadah', type:'weight', unit:'kg', req:true, recompute:true},
      {k:'bobot_bersih_kg', l:'Bobot bersih', type:'number', readonly:true, computed:'kotor-tara'},
      {k:'tujuan', l:'Tujuan', type:'select', req:true, options:[
        {v:'jual_segar',t:'Jual segar'},{v:'jual_kering',t:'Jual kering'},
        {v:'stok',t:'Stok'},{v:'breeding',t:'Breeding'}]},
      {k:'keterangan', l:'Catatan', type:'textarea'},
    ]
  },
  nutrien: {
    title:'Nutrien & Telur', sub:'Sheet: Nutrien_Telur', color:'c-nutrien', cat:'Operasional harian',
    icon:'<path d="M12 2C8 6 6 9 6 13a6 6 0 0 0 12 0c0-4-2-7-6-11z"/>',
    fields:[
      {k:'tgl_transaksi', l:'Tanggal', type:'date', req:true, def:'today'},
      {k:'jenis', l:'Jenis', type:'seg', req:true, options:[{v:'nutrien',t:'Nutrien'},{v:'telur',t:'Telur'}], def:'nutrien', setUnit:true},
      {k:'tipe', l:'Tipe', type:'seg', req:true, options:[{v:'masuk',t:'Masuk'},{v:'keluar',t:'Keluar'}], def:'masuk'},
      {k:'jumlah', l:'Jumlah', type:'weight', unit:'kg', req:true},
      {k:'satuan', l:'Satuan', type:'seg', options:[{v:'kg',t:'kg'},{v:'gram',t:'gram'}], def:'kg'},
      {k:'tujuan_asal', l:'Tujuan / asal', type:'select', options:[
        {v:'rak',t:'Rak'},{v:'gudang',t:'Gudang'},{v:'eksternal',t:'Eksternal'}]},
      {k:'batch_id', l:'Batch', type:'select', hint:'jika ke rak', options:[{v:'',t:'—'}].concat(optBatch())},
      {k:'keterangan', l:'Catatan', type:'textarea'},
    ]
  },
  pupuk: {
    title:'Pupuk', sub:'Sheet: Pupuk (baru)', color:'c-pupuk', cat:'Operasional harian',
    icon:'<path d="M12 22V12M12 12C12 8 8 6 4 6c0 4 4 6 8 6zM12 12c0-4 4-6 8-6 0 4-4 6-8 6z"/>',
    fields:[
      {k:'tgl_transaksi', l:'Tanggal', type:'date', req:true, def:'today'},
      {k:'tipe', l:'Tipe', type:'seg', req:true, options:[{v:'masuk',t:'Masuk'},{v:'keluar',t:'Keluar'}], def:'keluar'},
      {k:'bobot_kg', l:'Bobot', type:'weight', unit:'kg', req:true},
      {k:'sumber_tujuan', l:'Sumber / tujuan', type:'select', options:[
        {v:'pangkas',t:'Hasil pangkas'},{v:'gudang',t:'Gudang'},{v:'jual',t:'Jual'},{v:'eksternal',t:'Eksternal'}]},
      {k:'keterangan', l:'Catatan', type:'textarea'},
    ]
  },
  pangkas: {
    title:'Pangkas Media', sub:'Sheet: Pangkas_Media', color:'c-pangkas', cat:'Operasional harian',
    icon:'<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/>',
    fields:[
      {k:'tgl_pangkas', l:'Tanggal', type:'date', req:true, def:'today'},
      {k:'rak_id', l:'Rak', type:'select', req:true, options:optRak()},
      {k:'batch_id', l:'Batch', type:'select', req:true, options:optBatch(), fillHari:true},
      {k:'hari_ke', l:'Hari ke', type:'seg', req:true, options:[{v:'13',t:'H13'},{v:'15',t:'H15'}], def:'13', hint:'wajib H13 & H15'},
      {k:'kondisi_sebelum', l:'Kondisi sebelum', type:'seg', req:true, options:[
        {v:'baik',t:'Baik'},{v:'cukup',t:'Cukup'},{v:'buruk',t:'Buruk'}], def:'baik'},
      {k:'hasil_pangkas_kg', l:'Hasil pangkas', type:'weight', unit:'kg', hint:'berat media terpotong'},
      {k:'keterangan', l:'Catatan', type:'textarea'},
    ]
  },
  observasi: {
    title:'Observasi Harian', sub:'Sheet: Observasi_Harian', color:'c-obs', cat:'Pemantauan',
    icon:'<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
    fields:[
      {k:'tgl_observasi', l:'Tanggal', type:'date', req:true, def:'today'},
      {k:'rak_id', l:'Rak', type:'select', req:true, options:optRak()},
      {k:'batch_id', l:'Batch', type:'select', req:true, options:optBatch(), fillHari:true},
      {k:'hari_ke', l:'Hari ke', type:'number', req:true},
      {k:'kondisi_larva', l:'Kondisi larva', type:'select', req:true, options:[
        {v:'baik',t:'Baik'},{v:'cukup',t:'Cukup'},{v:'kurang',t:'Kurang'},{v:'buruk',t:'Buruk'}]},
      {k:'warna_larva', l:'Warna larva', type:'select', options:[
        {v:'putih',t:'Putih'},{v:'kuning',t:'Kuning'},{v:'coklat',t:'Coklat'},{v:'gelap',t:'Gelap'}]},
      {k:'keaktifan', l:'Keaktifan', type:'seg', options:[{v:'aktif',t:'Aktif'},{v:'lesu',t:'Lesu'},{v:'diam',t:'Diam'}]},
      {k:'kepadatan', l:'Kepadatan', type:'seg', options:[{v:'padat',t:'Padat'},{v:'sedang',t:'Sedang'},{v:'jarang',t:'Jarang'}]},
      {k:'bau_media', l:'Bau media', type:'seg', options:[{v:'normal',t:'Normal'},{v:'menyengat',t:'Menyengat'}]},
      {k:'pakan_skop', l:'Pakan (skop)', type:'number', req:true},
      {k:'sisa_pakan', l:'Sisa pakan', type:'seg', options:[{v:'habis',t:'Habis'},{v:'sedikit',t:'Sedikit'},{v:'banyak',t:'Banyak'}]},
      {k:'suhu_media_c', l:'Suhu media (°C)', type:'number'},
      {k:'catatan', l:'Catatan', type:'textarea'},
    ]
  },
  batch: {
    title:'Batch Siklus', sub:'Sheet: Batch_Siklus', color:'c-batch', cat:'Master & siklus',
    icon:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
    fields:[
      {k:'nama_batch', l:'Nama batch', type:'text', req:true},
      {k:'rak_1', l:'Rak 1', type:'select', req:true, options:optRak()},
      {k:'rak_2', l:'Rak 2', type:'select', req:true, options:optRak()},
      {k:'rak_3', l:'Rak 3', type:'select', req:true, options:optRak()},
      {k:'tgl_masuk', l:'Tgl masuk (H9)', type:'date', req:true, def:'today'},
      {k:'tgl_panen', l:'Tgl panen (H16)', type:'date'},
      {k:'status_batch', l:'Status', type:'select', req:true, options:[
        {v:'berjalan',t:'Berjalan'},{v:'siap_panen',t:'Siap panen'},{v:'selesai',t:'Selesai'}]},
      {k:'bobot_bibit_kg', l:'Bobot bibit', type:'weight', unit:'kg'},
      {k:'keterangan', l:'Catatan', type:'textarea'},
    ]
  },
  rak: {
    title:'Rak / Biopond', sub:'Sheet: Rak_Biopond (master)', color:'c-rak', cat:'Master & siklus',
    icon:'<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="3" x2="9" y2="21"/>',
    fields:[
      {k:'nama_rak', l:'Nama rak', type:'text', req:true},
      {k:'baris', l:'Baris (1–4)', type:'number', req:true},
      {k:'kolom', l:'Kolom (1–6)', type:'number', req:true},
      {k:'batch_id', l:'Batch', type:'select', options:[{v:'',t:'—'}].concat(optBatch())},
      {k:'status_rak', l:'Status rak', type:'seg', options:[{v:'aktif',t:'Aktif'},{v:'kosong',t:'Kosong'},{v:'maintenance',t:'Maint.'}], def:'aktif'},
      {k:'keterangan', l:'Catatan', type:'textarea'},
    ]
  },
  jelantah_masuk: {
    title:'Jelantah Masuk', sub:'Beli dari Garuda', color:'c-jmasuk', cat:'Jelantah', foto:true,
    endpoint:JELANTAH_URL,
    icon:'<path d="M8 2h8M9 2v3.5a2 2 0 0 1-.4 1.2L6 11a5 5 0 0 0-1 3v5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5a5 5 0 0 0-1-3l-2.6-4.3A2 2 0 0 1 15 5.5V2"/><path d="M6 15h12"/>',
    fields:[
      {k:'tanggal', l:'Tanggal', type:'date', req:true, def:'today'},
      {k:'jam', l:'Jam', type:'time', req:true, def:'now'},
      {k:'sumber', l:'Sumber', type:'text', def:'Garuda Food'},
      {k:'no_po', l:'No. PO', type:'text', hint:'jika ada'},
      {k:'jumlah_kg', l:'Jumlah', type:'weight', unit:'kg', req:true, recompute:true},
      {k:'harga_per_kg', l:'Harga / kg', type:'number', req:true, recompute:true},
      {k:'total', l:'Total (Rp)', type:'number', readonly:true, computed:'jml-harga'},
      {k:'foto', l:'Foto bukti', type:'photo', hint:'nota/timbangan'},
      {k:'catatan', l:'Catatan', type:'textarea'},
    ]
  },
  jelantah_keluar: {
    title:'Jelantah Keluar', sub:'Jual / kirim keluar', color:'c-jkeluar', cat:'Jelantah', foto:true,
    endpoint:JELANTAH_URL,
    icon:'<path d="M8 2h8M9 2v3.5a2 2 0 0 1-.4 1.2L6 11a5 5 0 0 0-1 3v5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5a5 5 0 0 0-1-3l-2.6-4.3A2 2 0 0 1 15 5.5V2"/><path d="M14 15l3 3-3 3M17 18H9"/>',
    fields:[
      {k:'tanggal', l:'Tanggal', type:'date', req:true, def:'today'},
      {k:'jam', l:'Jam', type:'time', req:true, def:'now'},
      {k:'tujuan', l:'Tujuan / pembeli', type:'text', req:true},
      {k:'jumlah_kg', l:'Jumlah', type:'weight', unit:'kg', req:true, recompute:true},
      {k:'harga_per_kg', l:'Harga / kg', type:'number', recompute:true},
      {k:'total', l:'Total (Rp)', type:'number', readonly:true, computed:'jml-harga'},
      {k:'foto', l:'Foto bukti', type:'photo', hint:'nota/timbangan'},
      {k:'catatan', l:'Catatan', type:'textarea'},
    ]
  },
};

// Urutan tampil di home, dikelompokkan per kategori
const HOME_GROUPS = [
  {cat:'Operasional harian', keys:['limbah','panen','nutrien','pupuk','pangkas']},
  {cat:'Jelantah',           keys:['jelantah_masuk','jelantah_keluar']},
  {cat:'Pemantauan',         keys:['observasi']},
  {cat:'Master & siklus',    keys:['batch','rak']},
];

// ─── HELPERS ─────────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2,'0');
const todayStr = () => { const d=new Date(); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; };
const nowStr   = () => { const d=new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

$('h-date').textContent = new Date().toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric'});

// ─── NAVIGASI ────────────────────────────────────────────────────────────────
let currentTable = null;
function showView(v){
  document.querySelectorAll('.view').forEach(el=>el.classList.remove('active'));
  $('view-'+v).classList.add('active');
  window.scrollTo(0,0);
}
document.querySelectorAll('.bn-item').forEach(b=>{
  b.addEventListener('click', ()=>{
    document.querySelectorAll('.bn-item').forEach(x=>x.classList.remove('active'));
    b.classList.add('active');
    const nav = b.dataset.nav;
    if(nav==='home') renderHome();
    if(nav==='hist') renderHist();
    showView(nav);
  });
});

// ─── HOME ────────────────────────────────────────────────────────────────────
function renderHome(){
  let html = `<div class="view-head"><div class="view-title">Input Data</div>
    <div class="view-sub">Pilih jenis data yang mau dicatat</div></div>`;
  HOME_GROUPS.forEach(g=>{
    html += `<div class="section-lbl">${g.cat}</div><div class="card-grid">`;
    g.keys.forEach(k=>{
      const t = TABLES[k];
      html += `<button class="input-card ${t.color}" data-open="${k}">
        <span class="ic-icon"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${t.icon}</svg></span>
        <div class="ic-body"><div class="ic-title">${t.title}</div><div class="ic-sub">${t.sub}</div></div>
      </button>`;
    });
    html += `</div>`;
  });
  $('view-home').innerHTML = html;
  $('view-home').querySelectorAll('[data-open]').forEach(c=>{
    c.addEventListener('click', ()=>openForm(c.dataset.open));
  });
}

// ─── FORM ────────────────────────────────────────────────────────────────────
function fieldHTML(f){
  const reqMark = f.req ? '<span class="req">*</span>' : '';
  const hint = f.hint ? `<span class="hint">(${f.hint})</span>` : '';
  const lbl = `<label>${f.l}${reqMark}${hint}</label>`;
  let ctrl='';
  const def = f.def==='today' ? todayStr() : f.def==='now' ? nowStr() : (f.def ?? '');
  switch(f.type){
    case 'date':   ctrl=`<input type="date" id="f-${f.k}" value="${def}">`; break;
    case 'time':   ctrl=`<input type="time" id="f-${f.k}" value="${def}">`; break;
    case 'number': ctrl=`<input type="number" inputmode="decimal" id="f-${f.k}" ${f.readonly?'readonly':''} placeholder="0">`; break;
    case 'text':   ctrl=`<input type="text" id="f-${f.k}">`; break;
    case 'textarea': ctrl=`<textarea id="f-${f.k}" placeholder="opsional"></textarea>`; break;
    case 'weight':
      ctrl=`<div class="scan-row">
        <input type="number" inputmode="decimal" id="f-${f.k}" placeholder="0" data-unit="${f.unit||'kg'}">
        <button type="button" class="btn-scan" data-scan="${f.k}">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
          Scan</button></div>`;
      break;
    case 'select':
      ctrl=`<select id="f-${f.k}">${f.options.map(o=>`<option value="${o.v}">${o.t}</option>`).join('')}</select>`;
      break;
    case 'seg':
      ctrl=`<div class="seg" id="f-${f.k}" data-val="${def}">${f.options.map(o=>
        `<button type="button" data-v="${o.v}" class="${o.v===def?'active':''}">${o.t}</button>`).join('')}</div>`;
      break;
    case 'photo':
      ctrl=`<div class="photo-field" id="pf-${f.k}">
        <div class="photo-preview empty" id="pt-${f.k}">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
          <span>Belum ada foto</span>
        </div>
        <button type="button" class="btn-photo" data-photo="${f.k}">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
          <span class="bp-label">Ambil foto</span></button></div>`;
      break;
  }
  return `<div class="field ${f.type==='weight'?'weight-field':''}">${lbl}${ctrl}
    ${f.computed?`<div class="computed" id="cmp-${f.k}"></div>`:''}</div>`;
}

function openForm(key){
  currentTable = key;
  const t = TABLES[key];
  let html = `<button class="btn-back" id="form-back">‹ Kembali</button>
    <div class="view-head"><div class="view-title">${t.title}</div>
    <div class="view-sub">${t.sub}</div></div>
    <div class="form-card">${t.fields.map(fieldHTML).join('')}</div>
    <div class="form-actions">
      <button class="btn btn-ghost" id="form-reset">Reset</button>
      <button class="btn btn-primary" id="form-save">Simpan</button>
    </div>`;
  $('view-form').innerHTML = html;
  formPhoto = null;        // reset foto tiap buka form
  showView('form');

  $('form-back').addEventListener('click', ()=>{ renderHome(); showView('home'); });
  $('form-reset').addEventListener('click', ()=>openForm(key));
  $('form-save').addEventListener('click', ()=>saveForm(key));

  // segmented handlers
  t.fields.filter(f=>f.type==='seg').forEach(f=>{
    const seg = $('f-'+f.k);
    seg.querySelectorAll('button').forEach(b=>b.addEventListener('click', ()=>{
      seg.querySelectorAll('button').forEach(x=>x.classList.remove('active'));
      b.classList.add('active'); seg.dataset.val = b.dataset.v;
      if(f.setUnit) syncSatuan(b.dataset.v);
    }));
  });
  // scan buttons (weight → OCR, sekaligus simpan foto kalau tabel pakai foto)
  t.fields.filter(f=>f.type==='weight').forEach(f=>{
    $('view-form').querySelector(`[data-scan="${f.k}"]`).addEventListener('click', ()=>openCam(f.k,'ocr'));
    if(f.recompute) $('f-'+f.k).addEventListener('input', recompute);
  });
  // field non-weight yg ikut hitung ulang (mis. harga → total)
  t.fields.filter(f=>f.recompute && f.type!=='weight').forEach(f=>{
    $('f-'+f.k).addEventListener('input', recompute);
  });
  // photo buttons (foto saja)
  t.fields.filter(f=>f.type==='photo').forEach(f=>{
    $('view-form').querySelector(`[data-photo="${f.k}"]`).addEventListener('click', ()=>openCam(f.k,'photo'));
  });
  // batch → autofill hari_ke
  t.fields.filter(f=>f.fillHari).forEach(f=>{
    $('f-'+f.k).addEventListener('change', e=>{
      const b = MASTER.batches.find(x=>x.id===e.target.value);
      const hk = $('f-hari_ke');
      if(b && hk && hk.tagName==='INPUT') hk.value = b.hari;
    });
    // trigger awal
    $('f-'+f.k).dispatchEvent(new Event('change'));
  });
  recompute();
}

function syncSatuan(jenis){
  const s = $('f-satuan'); if(!s) return;
  const v = jenis==='telur' ? 'gram' : 'kg';
  s.dataset.val = v;
  s.querySelectorAll('button').forEach(b=>b.classList.toggle('active', b.dataset.v===v));
  const w = $('f-jumlah'); if(w) w.dataset.unit = v;
}

function recompute(){
  // panen: bobot bersih = kotor − tara
  const cmp = $('cmp-bobot_bersih_kg');
  if(cmp){
    const kotor = parseFloat($('f-bobot_kotor_kg')?.value)||0;
    const tara  = parseFloat($('f-tara_wadah_kg')?.value)||0;
    const bersih = Math.max(0, +(kotor - tara).toFixed(2));
    $('f-bobot_bersih_kg').value = bersih;
    cmp.textContent = `= ${kotor} − ${tara} = ${bersih} kg bersih`;
  }
  // jelantah: total = jumlah × harga
  const ct = $('cmp-total');
  if(ct){
    const j = parseFloat($('f-jumlah_kg')?.value)||0;
    const h = parseFloat($('f-harga_per_kg')?.value)||0;
    const tot = Math.round(j*h);
    if($('f-total')) $('f-total').value = tot;
    ct.textContent = `= ${j} × Rp ${h.toLocaleString('id-ID')} = Rp ${tot.toLocaleString('id-ID')}`;
  }
}

function getVal(f){
  const el = $('f-'+f.k);
  if(!el) return '';
  if(f.type==='seg') return el.dataset.val;
  return el.value;
}

// ─── SAVE (STUB) ─────────────────────────────────────────────────────────────
function saveForm(key){
  const t = TABLES[key];
  const data = {};
  for(const f of t.fields){
    if(f.type==='photo') continue;            // foto ditangani terpisah (formPhoto)
    const v = getVal(f);
    if(f.req && (v===''||v==null)){
      toast(`"${f.l}" wajib diisi`, true);
      $('f-'+f.k)?.focus();
      return;
    }
    data[f.k] = v;
  }
  // foto base64 (watermark) untuk kolom foto di sheet
  const foto = t.foto ? formPhoto : null;
  const payload = { table:key, data, foto };

  // Kirim ke Apps Script → router multi-tabel (appendRow + upload foto ke Drive).
  // no-cors + text/plain: "simple request", hindari preflight & 302 body-loss.
  // Response opaque (fire-and-forget) → konfirmasi optimistis, verifikasi di Sheets.
  const btn = $('form-save');
  btn.disabled = true; btn.textContent = 'Menyimpan...';
  fetch(t.endpoint || APPS_SCRIPT_URL, {
    method:'POST', mode:'no-cors',
    headers:{'content-type':'text/plain;charset=utf-8'},
    body: JSON.stringify(payload)
  }).then(()=>{
    saveHist(key, data, !!foto);
    // Rapid entry: tabel pakai timbangan → reset form + LANGSUNG buka kamera lagi
    // (operator nggak perlu banyak pencet: scan → Simpan → scan → Simpan ...)
    const wf = t.fields.find(f=>f.type==='weight');
    if(wf){
      toast(`${t.title} tersimpan ✓ — siap scan lagi`);
      openForm(key);                              // form baru (tgl/jam auto ke-reset)
      setTimeout(()=>openCam(wf.k,'ocr'), 280);   // auto buka kamera utk scan berikutnya
    } else {
      toast(`${t.title} terkirim${foto?' + foto':''} ✓`);
      renderHome(); showView('home');
      document.querySelectorAll('.bn-item').forEach(x=>x.classList.toggle('active', x.dataset.nav==='home'));
    }
  }).catch(()=>{
    btn.disabled = false; btn.textContent = 'Simpan';
    toast('Gagal mengirim — cek koneksi', true);
  });
}

// ─── RIWAYAT (localStorage, sementara) ───────────────────────────────────────
function saveHist(key, data, hasFoto=false){
  const arr = JSON.parse(localStorage.getItem('instech_hist')||'[]');
  arr.unshift({key, data, foto:hasFoto, ts:Date.now()});
  localStorage.setItem('instech_hist', JSON.stringify(arr.slice(0,50)));
}
function renderHist(){
  const arr = JSON.parse(localStorage.getItem('instech_hist')||'[]');
  let html = `<div class="view-head"><div class="view-title">Riwayat Input</div>
    <div class="view-sub">Tersimpan lokal di perangkat (backend menyusul)</div></div>`;
  if(!arr.length){
    html += `<div class="empty">Belum ada data.<br>Mulai dari tab Input.</div>`;
  } else {
    const colorMap = {limbah:'#8B6F47',panen:'#D85A30',nutrien:'#1D9E75',pupuk:'#639922',
      pangkas:'#BA7517',observasi:'#378ADD',batch:'#7A5AA8',rak:'#4A6080',
      jelantah_masuk:'#C79A3B',jelantah_keluar:'#B4632A'};
    arr.forEach(it=>{
      const t = TABLES[it.key]; if(!t) return;
      const w = it.data.bobot_kg||it.data.bobot_kotor_kg||it.data.jumlah||it.data.jumlah_kg||it.data.hasil_pangkas_kg||it.data.bobot_bibit_kg;
      const unit = it.data.satuan || 'kg';
      const d = new Date(it.ts);
      const when = `${pad(d.getDate())}/${pad(d.getMonth()+1)} ${pad(d.getHours())}.${pad(d.getMinutes())}`;
      html += `<div class="hist-item">
        <span class="hist-dot" style="background:${colorMap[it.key]}"></span>
        <div class="hist-body"><div class="hist-t">${t.title}${it.foto?' <span class="hist-foto">📷</span>':''}</div>
          <div class="hist-meta">${esc(it.data.rak_id||it.data.jenis_limbah||it.data.jenis||it.data.nama_batch||it.data.sumber||it.data.tujuan||it.data.tipe||'—')} · ${when}</div></div>
        ${w?`<div class="hist-val">${esc(w)} ${unit}</div>`:''}
      </div>`;
    });
  }
  $('view-hist').innerHTML = html;
}

// ═════════════════════════════════════════════════════════════════════════════
//  KAMERA / OCR  (carry-over dari versi lama, kini sebagai modal per-field)
// ═════════════════════════════════════════════════════════════════════════════
let fullImg=null, cropRect=null, cropping=false, cropStart=null, scanTarget=null;
let scanMode='ocr';   // 'ocr' (timbangan→angka+foto) | 'photo' (foto saja)
let formPhoto=null;   // base64 JPEG (watermark) untuk dikirim ke kolom foto sheet
const canvas = $('preview');
const ctx = canvas.getContext('2d');

function openCam(fieldKey, mode){
  scanTarget = fieldKey;
  scanMode = mode || 'ocr';
  fullImg=null; cropRect=null;
  // reset input file → foto yg SAMA bisa dipilih ulang (event change tetap nyala)
  $('camera-input').value=''; $('gallery-input').value='';
  $('cam-pick').style.display='flex';
  $('cam-scan').style.display='none';
  $('cam-hint').style.display = scanMode==='ocr' ? 'block' : 'none';
  $('cam-title').textContent = scanMode==='ocr' ? 'Scan Timbangan' : 'Ambil Foto';
  $('btn-ocr').textContent = scanMode==='ocr' ? 'Scan OCR' : 'Gunakan Foto';
  $('cam-status').textContent='Ambil foto atau pilih dari galeri';
  ctx.clearRect(0,0,canvas.width,canvas.height);
  $('cam-ov').classList.add('open');
}
function closeCam(){ $('cam-ov').classList.remove('open'); }

$('cam-close').addEventListener('click', closeCam);
$('camera-input').addEventListener('change', handleFile);
$('gallery-input').addEventListener('change', handleFile);
$('btn-retake').addEventListener('click', ()=>{ $('camera-input').value=''; $('gallery-input').value=''; openCam(scanTarget); });
$('btn-ocr').addEventListener('click', ()=> scanMode==='photo' ? usePhoto() : runOcr());

canvas.addEventListener('mousedown', e=>cropBegin(e));
canvas.addEventListener('mousemove', e=>cropDrag(e));
canvas.addEventListener('mouseup',   ()=>cropEnd());
canvas.addEventListener('touchstart',e=>{e.preventDefault();cropBegin(e.touches[0]);},{passive:false});
canvas.addEventListener('touchmove', e=>{e.preventDefault();cropDrag(e.touches[0]);},{passive:false});
canvas.addEventListener('touchend',  e=>{e.preventDefault();cropEnd();},{passive:false});

function handleFile(e){
  const file = e.target.files[0]; if(!file) return;
  const reader = new FileReader();
  reader.onload = ev=>{
    fullImg = new Image();
    fullImg.onload = ()=>{
      cropRect=null; drawCanvas();
      $('cam-pick').style.display='none';
      $('cam-scan').style.display='flex';
      $('cam-status').textContent = scanMode==='ocr'
        ? 'Drag untuk pilih area angka, lalu Scan OCR'
        : 'Foto siap — tekan Gunakan Foto';
    };
    fullImg.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

function drawCanvas(){
  if(!fullImg) return;
  const wrap = canvas.parentElement;
  const ratio = window.devicePixelRatio||1;
  canvas.width = wrap.clientWidth*ratio;
  canvas.height = wrap.clientHeight*ratio;
  canvas.style.width = wrap.clientWidth+'px';
  canvas.style.height = wrap.clientHeight+'px';
  const scale = Math.min(canvas.width/fullImg.width, canvas.height/fullImg.height);
  const w=fullImg.width*scale, h=fullImg.height*scale;
  const x=(canvas.width-w)/2, y=(canvas.height-h)/2;
  ctx.fillStyle='#0E1726'; ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(fullImg,x,y,w,h);
  canvas.imgRect={x,y,w,h};
  if(cropRect){
    ctx.fillStyle='rgba(90,143,159,0.22)';
    ctx.fillRect(cropRect.x,cropRect.y,cropRect.w,cropRect.h);
    ctx.strokeStyle='#5A8F9F'; ctx.lineWidth=3*ratio;
    ctx.strokeRect(cropRect.x,cropRect.y,cropRect.w,cropRect.h);
    ctx.fillStyle='#5A8F9F'; const cs=10*ratio;
    [[cropRect.x,cropRect.y],[cropRect.x+cropRect.w,cropRect.y],
     [cropRect.x,cropRect.y+cropRect.h],[cropRect.x+cropRect.w,cropRect.y+cropRect.h]
    ].forEach(([cx,cy])=>ctx.fillRect(cx-cs/2,cy-cs/2,cs,cs));
  }
}
function canvasPoint(e){
  const r = canvas.getBoundingClientRect();
  return { x:(e.clientX-r.left)*(canvas.width/r.width), y:(e.clientY-r.top)*(canvas.height/r.height) };
}
function cropBegin(e){ if(!fullImg)return; cropStart=canvasPoint(e); cropping=true; cropRect={x:cropStart.x,y:cropStart.y,w:0,h:0}; $('cam-hint').style.display='none'; }
function cropDrag(e){ if(!cropping)return; const p=canvasPoint(e);
  cropRect={x:Math.min(cropStart.x,p.x),y:Math.min(cropStart.y,p.y),w:Math.abs(p.x-cropStart.x),h:Math.abs(p.y-cropStart.y)}; drawCanvas(); }
function cropEnd(){ cropping=false; }

async function runOcr(){
  if(!fullImg){ toast('Ambil foto dulu', true); return; }
  let sx,sy,sw,sh;
  const ir = canvas.imgRect;
  if(cropRect && cropRect.w>20 && cropRect.h>20){
    sx=(cropRect.x-ir.x)/ir.w*fullImg.width;
    sy=(cropRect.y-ir.y)/ir.h*fullImg.height;
    sw=cropRect.w/ir.w*fullImg.width;
    sh=cropRect.h/ir.h*fullImg.height;
  } else { sx=0; sy=0; sw=fullImg.width; sh=fullImg.height; }

  const maxDim=1024, scale=Math.min(1,maxDim/Math.max(sw,sh));
  const cc=document.createElement('canvas');
  cc.width=Math.max(1,Math.round(sw*scale)); cc.height=Math.max(1,Math.round(sh*scale));
  cc.getContext('2d').drawImage(fullImg,sx,sy,sw,sh,0,0,cc.width,cc.height);
  const base64=cc.toDataURL('image/jpeg',0.85).split(',')[1];

  $('cam-spin').classList.add('show');
  $('cam-status').textContent='Membaca angka...';
  try{
    const weight = await callClaude(base64);
    if(!weight || /tidak\s*terbaca/i.test(weight)){
      $('cam-spin').classList.remove('show');
      $('cam-status').textContent='Tidak terbaca — pilih area lebih tepat';
      return;
    }
    const el = $('f-'+scanTarget);
    if(el){ el.value = String(weight).replace(/[^0-9.]/g,''); el.dispatchEvent(new Event('input')); }
    // simpan foto timbangan sbg bukti kalau tabel ini punya kolom foto
    if(currentTable && TABLES[currentTable].foto){
      formPhoto = renderWatermarkedJpeg();
      updatePhotoThumb();
    }
    closeCam();
    toast('Berat terbaca: '+weight);
  }catch(err){
    $('cam-status').textContent='OCR error: '+err.message;
  }finally{
    $('cam-spin').classList.remove('show');
  }
}

async function callClaude(base64Image){
  const res = await fetch(APPS_SCRIPT_URL, {
    method:'POST', headers:{'content-type':'text/plain;charset=utf-8'},
    body: JSON.stringify({action:'ocr', foto:base64Image})
  });
  if(!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  if(json.status!=='ok') throw new Error(json.message||'OCR failed');
  return String(json.weight||'').replace(/[^0-9.,]/g,'').replace(',','.');
}

// Mode foto-saja: ambil foto (watermark) tanpa OCR
function usePhoto(){
  if(!fullImg){ toast('Ambil foto dulu', true); return; }
  formPhoto = renderWatermarkedJpeg();
  updatePhotoThumb();
  closeCam();
  toast('Foto dilampirkan ✓');
}

// Render foto + watermark tanggal/jam (dipakai untuk kolom foto di sheet)
function renderWatermarkedJpeg(){
  if(!fullImg) return null;
  const maxDim=1280, scale=Math.min(1,maxDim/Math.max(fullImg.width,fullImg.height));
  const w=Math.round(fullImg.width*scale), h=Math.round(fullImg.height*scale);
  const cc=document.createElement('canvas'); cc.width=w; cc.height=h;
  const cx=cc.getContext('2d'); cx.drawImage(fullImg,0,0,w,h);
  // ambil tgl/jam dari field form bila ada, else waktu sekarang
  const dEl = document.querySelector('[id^="f-tgl"]')||document.querySelector('#f-tgl_masuk,#f-tgl_panen,#f-tgl_transaksi');
  const jEl = $('f-jam_masuk');
  const tgl = (dEl&&dEl.value)|| todayStr();
  const jam = (jEl&&jEl.value)|| nowStr();
  const text=`${tgl}  ${jam}`;
  const ts=w*0.04, pad=ts*0.5;
  cx.font=`bold ${ts}px sans-serif`; cx.textBaseline='alphabetic';
  const tw=cx.measureText(text).width, th=ts;
  const x=w-tw-pad*2, y=h-pad*1.2;
  cx.fillStyle='rgba(0,0,0,0.55)'; cx.fillRect(x-pad,y-th+pad*0.1,tw+pad*2,th+pad*0.6);
  cx.fillStyle='rgba(0,0,0,0.85)'; cx.fillText(text,x+2,y+2);
  cx.fillStyle='#fff'; cx.fillText(text,x,y);
  return cc.toDataURL('image/jpeg',JPEG_QUALITY).split(',')[1];
}

// Update preview foto di form
function updatePhotoThumb(){
  const t = TABLES[currentTable]; if(!t) return;
  const pf = t.fields.find(f=>f.type==='photo'); if(!pf) return;
  const box = $('pt-'+pf.k); if(!box) return;
  const btn = $('view-form').querySelector(`[data-photo="${pf.k}"]`);
  if(formPhoto){
    box.classList.remove('empty');
    box.innerHTML = `<img src="data:image/jpeg;base64,${formPhoto}" alt="foto bukti">
      <button type="button" class="photo-del" id="photo-del" title="Hapus foto">×</button>
      <span class="photo-tag">✓ Foto terlampir</span>`;
    $('photo-del').addEventListener('click', ()=>{ formPhoto=null; updatePhotoThumb(); });
    if(btn) btn.querySelector('.bp-label').textContent = 'Ganti foto';
  } else {
    box.classList.add('empty');
    box.innerHTML = `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg><span>Belum ada foto</span>`;
    if(btn) btn.querySelector('.bp-label').textContent = 'Ambil foto';
  }
}

window.addEventListener('resize', ()=>{ if(fullImg && $('cam-ov').classList.contains('open')) drawCanvas(); });

// ─── TOAST ───────────────────────────────────────────────────────────────────
let toastTimer=null;
function toast(msg, isErr=false){
  $('toast-msg').textContent = msg;
  $('toast-ic').textContent = isErr ? '!' : '✓';
  const el = $('toast');
  el.classList.toggle('err', isErr);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>el.classList.remove('show'), 2600);
}

// ─── SERVICE WORKER ──────────────────────────────────────────────────────────
if('serviceWorker' in navigator){
  window.addEventListener('load', ()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));
}

// ─── START ───────────────────────────────────────────────────────────────────
renderHome();
