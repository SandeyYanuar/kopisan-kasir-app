import { useEffect, useMemo, useState } from 'react';
import type { Cabang } from '../../data/jenis';
import { muatPesananRentang, type PesananBercabang } from '../../data/pesanan';
import { supabase } from '../../data/supabase';
import { formatAngka, formatRupiah, nomorTampil } from '../../lib/format';
import { hariUsaha } from '../../lib/hariUsaha';
import { pesanGalat } from '../../lib/pesanGalat';
import { useSesi } from '../../sesi/Sesi';
import { kelasIsian, PesanGalat, Tombol } from '../../ui/Formulir';
import { buatCsv, ringkas, type Kelompok } from './ringkas';
import { Pemutar, RangkaRingkasan } from '../../ui/Rangka';

const SEMUA = 'semua';

function Angka({ judul, nilai, catatan }: { judul: string; nilai: string; catatan?: string }) {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm">
      <p className="text-sm text-stone-600">{judul}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{nilai}</p>
      {catatan && <p className="mt-1 text-sm text-stone-500">{catatan}</p>}
    </div>
  );
}

function Tabel({ judul, satuan, baris, kosong }: { judul: string; satuan: string; baris: Kelompok[]; kosong: string }) {
  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm" aria-label={judul}>
      <h2 className="text-lg font-semibold">{judul}</h2>
      {baris.length === 0 ? (
        <p className="mt-3 text-stone-500">{kosong}</p>
      ) : (
        <table className="mt-3 w-full text-base">
          <thead>
            <tr className="text-left text-sm text-stone-500">
              <th className="pb-2 font-medium">Nama</th>
              <th className="pb-2 text-right font-medium">{satuan}</th>
              <th className="pb-2 text-right font-medium">Rupiah</th>
            </tr>
          </thead>
          <tbody>
            {baris.map((satu) => (
              <tr key={satu.nama} className="border-t border-stone-100">
                <td className="py-2 pr-2">{satu.nama}</td>
                <td className="py-2 text-right tabular-nums">{formatAngka(satu.jumlah)}</td>
                <td className="py-2 pl-3 text-right tabular-nums">{formatAngka(satu.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** Ringkasan penjualan untuk cabang dan rentang tanggal yang dipilih, dengan unduhan CSV. */
export function LayarRingkasan() {
  const { keadaan } = useSesi();
  const toko = 'toko' in keadaan ? keadaan.toko : null;
  const [cabang, setCabang] = useState<Cabang[]>([]);
  const [cabangId, setCabangId] = useState<string>(SEMUA);
  const [dari, setDari] = useState('');
  const [sampai, setSampai] = useState('');
  const [pesanan, setPesanan] = useState<PesananBercabang[] | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [mengunduh, setMengunduh] = useState(false);

  useEffect(() => {
    if (!toko) return;
    void supabase
      .from('cabang')
      .select('*')
      .order('nama')
      .then(({ data, error }) => {
        if (error) return setGalat(pesanGalat(error));
        const semua = (data ?? []) as Cabang[];
        setCabang(semua);
        const hariIni = hariUsaha(new Date(), semua[0]?.zona_waktu ?? 'WIB', toko.jam_ganti_hari);
        setDari(hariIni);
        setSampai(hariIni);
      });
  }, [toko]);

  const dipilih = useMemo(() => (cabangId === SEMUA ? cabang : cabang.filter((c) => c.id === cabangId)), [cabang, cabangId]);
  const rentangSah = dari !== '' && sampai !== '' && dari <= sampai;

  useEffect(() => {
    if (!rentangSah || dipilih.length === 0) return;
    let batal = false;
    setPesanan(null);
    muatPesananRentang(dipilih, dari, sampai)
      .then((hasil) => {
        if (!batal) {
          setPesanan(hasil);
          setGalat(null);
        }
      })
      .catch((kesalahan) => {
        if (!batal) setGalat(pesanGalat(kesalahan));
      });
    return () => {
      batal = true;
    };
  }, [dipilih, dari, sampai, rentangSah]);

  const hasil = useMemo(() => (pesanan ? ringkas(pesanan) : null), [pesanan]);
  if (!toko) return null;

  const unduh = async () => {
    if (!pesanan) return;
    // Dicatat di log lebih dulu; bila pencatatan gagal, berkas tidak dibuat.
    const namaCabang = cabangId === SEMUA ? 'Semua cabang' : (cabang.find((c) => c.id === cabangId)?.nama ?? '');
    setMengunduh(true);
    const { error } = await supabase.rpc('catat_unduhan', { p_dari: dari, p_sampai: sampai, p_cabang: namaCabang });
    setMengunduh(false);
    if (error) return setGalat(pesanGalat(error));
    const alamat = URL.createObjectURL(new Blob([buatCsv(pesanan)], { type: 'text/csv;charset=utf-8' }));
    const tautan = document.createElement('a');
    tautan.href = alamat;
    tautan.download = `penjualan_${dari}_${sampai}.csv`;
    tautan.click();
    URL.revokeObjectURL(alamat);
  };

  return (
    <div className="kaca mx-auto flex max-w-5xl flex-col gap-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="mr-auto text-2xl font-semibold">Ringkasan</h1>
        <label className="flex flex-col gap-1 text-sm font-medium text-stone-700">
          Cabang
          <select className={kelasIsian} value={cabangId} onChange={(kejadian) => setCabangId(kejadian.target.value)}>
            <option value={SEMUA}>Semua cabang</option>
            {cabang.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nama}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-stone-700">
          Dari
          <input className={kelasIsian} type="date" value={dari} onChange={(kejadian) => setDari(kejadian.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-stone-700">
          Sampai
          <input className={kelasIsian} type="date" value={sampai} min={dari} onChange={(kejadian) => setSampai(kejadian.target.value)} />
        </label>
        <Tombol onClick={() => void unduh()} disabled={mengunduh || !pesanan || pesanan.length === 0}>
          {mengunduh && <Pemutar />}
          Unduh CSV
        </Tombol>
      </div>

      <PesanGalat pesan={galat ?? (dari && sampai && !rentangSah ? 'Tanggal "sampai" harus sama atau setelah tanggal "dari".' : null)} />

      {!hasil ? (
        !galat && rentangSah && <RangkaRingkasan />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="angka-ringkasan">
            <Angka judul="Total penjualan" nilai={formatRupiah(hasil.totalPenjualan)} catatan={hasil.totalPajak > 0 ? `Termasuk pajak ${formatRupiah(hasil.totalPajak)}` : undefined} />
            <Angka judul="Jumlah pesanan" nilai={formatAngka(hasil.jumlahPesanan)} />
            <Angka judul="Diterima di kasir" nilai={formatRupiah(hasil.diterimaKasir)} />
            <Angka judul="Lewat pesan-antar" nilai={formatRupiah(hasil.lewatPesanAntar)} catatan="Belum dipotong komisi layanan" />
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <Tabel judul="Per saluran" satuan="Pesanan" baris={hasil.perSaluran} kosong="Belum ada penjualan." />
            <Tabel judul="Per cara bayar" satuan="Pesanan" baris={hasil.perCaraBayar} kosong="Belum ada pembayaran di kasir." />
            <Tabel judul="Menu terlaris" satuan="Terjual" baris={hasil.terlaris} kosong="Belum ada penjualan." />
            <section className="rounded-2xl bg-white p-4 shadow-sm" aria-label="Pesanan dibatalkan">
              <h2 className="text-lg font-semibold">Pesanan dibatalkan</h2>
              {hasil.dibatalkan.jumlah === 0 ? (
                <p className="mt-3 text-stone-500">Tidak ada pesanan yang dibatalkan.</p>
              ) : (
                <>
                  <p className="mt-3 text-base">
                    {hasil.dibatalkan.jumlah} pesanan senilai {formatRupiah(hasil.dibatalkan.total)}, tidak termasuk dalam angka penjualan.
                  </p>
                  <ul className="mt-2 flex flex-col gap-1 text-sm text-stone-700">
                    {(pesanan ?? [])
                      .filter((p) => p.status === 'dibatalkan')
                      .map((p) => (
                        <li key={p.id}>
                          {p.hari_usaha} · {p.nama_cabang} · nomor {nomorTampil(p)} · {formatRupiah(p.total)} · {p.alasan_batal}
                        </li>
                      ))}
                  </ul>
                </>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
