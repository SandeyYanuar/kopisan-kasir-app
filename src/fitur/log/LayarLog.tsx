import { useCallback, useEffect, useState } from 'react';
import type { Cabang, Pengguna } from '../../data/jenis';
import { supabase } from '../../data/supabase';
import { pesanGalat } from '../../lib/pesanGalat';
import { useSesi } from '../../sesi/Sesi';
import { kelasIsian, PesanGalat, Tombol } from '../../ui/Formulir';
import { Pemutar, RangkaBaris } from '../../ui/Rangka';
import { kalimatLog, NAMA_JENIS, type BarisLog } from './kalimat';

const SEMUA = 'semua';
const UKURAN_HALAMAN = 100;
const SATU_HARI = 86_400_000;

/** Tanggal setempat perangkat dalam bentuk YYYY-MM-DD. */
function tanggalSetempat(waktu: Date): string {
  const geser = new Date(waktu.getTime() - waktu.getTimezoneOffset() * 60_000);
  return geser.toISOString().slice(0, 10);
}

function waktuTampil(waktu: string): string {
  return new Date(waktu).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/**
 * Log aktivitas untuk pemilik toko: siapa mengubah menu, mengubah pengaturan, atau mengunduh CSV.
 * Barisnya ditulis server, jadi layar ini hanya membaca.
 */
export function LayarLog() {
  const { keadaan } = useSesi();
  const toko = 'toko' in keadaan ? keadaan.toko : null;
  const [dari, setDari] = useState(() => tanggalSetempat(new Date(Date.now() - 6 * SATU_HARI)));
  const [sampai, setSampai] = useState(() => tanggalSetempat(new Date()));
  const [jenis, setJenis] = useState<string>(SEMUA);
  const [penggunaId, setPenggunaId] = useState<string>(SEMUA);
  const [cabangId, setCabangId] = useState<string>(SEMUA);
  const [cabang, setCabang] = useState<Cabang[]>([]);
  const [pengguna, setPengguna] = useState<Pengguna[]>([]);
  const [baris, setBaris] = useState<BarisLog[] | null>(null);
  const [masihAda, setMasihAda] = useState(false);
  const [menambah, setMenambah] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([supabase.from('cabang').select('*').order('nama'), supabase.from('pengguna').select('*').order('nama')]).then(([c, p]) => {
      if (c.error ?? p.error) return setGalat(pesanGalat(c.error ?? p.error));
      setCabang((c.data ?? []) as Cabang[]);
      setPengguna((p.data ?? []) as Pengguna[]);
    });
  }, []);

  const rentangSah = dari !== '' && sampai !== '' && dari <= sampai;

  const ambil = useCallback(
    async (lewati: number): Promise<BarisLog[]> => {
      let kueri = supabase
        .from('log_aktivitas')
        .select('id, waktu, nama_pengguna, peran, nama_cabang, jenis, tabel, aksi, nama, rincian')
        .gte('waktu', new Date(`${dari}T00:00:00`).toISOString())
        .lt('waktu', new Date(new Date(`${sampai}T00:00:00`).getTime() + SATU_HARI).toISOString())
        .order('waktu', { ascending: false })
        .order('id', { ascending: false })
        .range(lewati, lewati + UKURAN_HALAMAN);
      if (jenis !== SEMUA) kueri = kueri.eq('jenis', jenis);
      if (penggunaId !== SEMUA) kueri = kueri.eq('pengguna_id', penggunaId);
      if (cabangId !== SEMUA) kueri = kueri.eq('cabang_id', cabangId);
      const { data, error } = await kueri;
      if (error) throw error;
      return (data ?? []) as BarisLog[];
    },
    [dari, sampai, jenis, penggunaId, cabangId],
  );

  useEffect(() => {
    if (!rentangSah) return;
    let batal = false;
    setBaris(null);
    ambil(0)
      .then((hasil) => {
        if (batal) return;
        // Satu baris lebih diminta hanya untuk tahu apakah masih ada halaman berikutnya.
        setMasihAda(hasil.length > UKURAN_HALAMAN);
        setBaris(hasil.slice(0, UKURAN_HALAMAN));
        setGalat(null);
      })
      .catch((kesalahan) => {
        if (!batal) setGalat(pesanGalat(kesalahan));
      });
    return () => {
      batal = true;
    };
  }, [ambil, rentangSah]);

  const muatLagi = async () => {
    if (!baris) return;
    setMenambah(true);
    try {
      const hasil = await ambil(baris.length);
      setMasihAda(hasil.length > UKURAN_HALAMAN);
      setBaris([...baris, ...hasil.slice(0, UKURAN_HALAMAN)]);
    } catch (kesalahan) {
      setGalat(pesanGalat(kesalahan));
    } finally {
      setMenambah(false);
    }
  };

  if (!toko) return null;
  const label = 'flex flex-col gap-1 text-sm font-medium text-stone-700';

  return (
    <div className="kaca mx-auto flex max-w-4xl flex-col gap-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-semibold">Log</h1>
          <p className="text-sm text-stone-600">Siapa mengubah menu, mengubah pengaturan, atau mengunduh CSV.</p>
        </div>
        <label className={label}>
          Dari
          <input className={kelasIsian} type="date" value={dari} max={sampai} onChange={(kejadian) => setDari(kejadian.target.value)} />
        </label>
        <label className={label}>
          Sampai
          <input className={kelasIsian} type="date" value={sampai} min={dari} onChange={(kejadian) => setSampai(kejadian.target.value)} />
        </label>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className={label}>
          Jenis
          <select aria-label="Jenis" className={kelasIsian} value={jenis} onChange={(kejadian) => setJenis(kejadian.target.value)}>
            <option value={SEMUA}>Semua jenis</option>
            {Object.entries(NAMA_JENIS).map(([nilai, nama]) => (
              <option key={nilai} value={nilai}>
                {nama}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          Orang
          <select aria-label="Orang" className={kelasIsian} value={penggunaId} onChange={(kejadian) => setPenggunaId(kejadian.target.value)}>
            <option value={SEMUA}>Semua orang</option>
            {pengguna.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nama}
              </option>
            ))}
          </select>
        </label>
        {cabang.length > 1 && (
          <label className={label}>
            Tablet cabang
            <select aria-label="Tablet cabang" className={kelasIsian} value={cabangId} onChange={(kejadian) => setCabangId(kejadian.target.value)}>
              <option value={SEMUA}>Semua cabang</option>
              {cabang.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nama}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <PesanGalat pesan={galat ?? (dari && sampai && !rentangSah ? 'Tanggal "sampai" harus sama atau setelah tanggal "dari".' : null)} />

      {baris !== null && baris.length === 0 ? (
        <p className="text-stone-600">Tidak ada catatan pada rentang dan saringan ini.</p>
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Log aktivitas">
          {baris === null && !galat && rentangSah && <RangkaBaris jumlah={6} />}
          {(baris ?? []).map((satu) => (
            <li key={satu.id} className="rounded-2xl bg-white px-4 py-3 shadow-sm">
              <p className="text-sm text-stone-600">
                {waktuTampil(satu.waktu)} · <span className="font-semibold text-stone-800">{satu.nama_pengguna}</span> (
                {satu.peran === 'pemilik_toko' ? 'pemilik' : 'kasir'}
                {satu.nama_cabang ? `, ${satu.nama_cabang}` : ''}) · {NAMA_JENIS[satu.jenis]}
              </p>
              <p className="mt-0.5 text-base font-medium">{kalimatLog(satu)}</p>
            </li>
          ))}
        </ul>
      )}

      {masihAda && baris && (
        <Tombol className="self-center" disabled={menambah} onClick={() => void muatLagi()}>
          {menambah && <Pemutar />}
          Muat yang lebih lama
        </Tombol>
      )}
    </div>
  );
}
