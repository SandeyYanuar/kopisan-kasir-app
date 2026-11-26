import { useRef, useState } from 'react';
import type { CaraBayar, Pesanan, Saluran } from '../../data/jenis';
import { catatPesanan, GalatServer } from '../../data/pesanan';
import { formatRupiah } from '../../lib/format';
import { pesanGalat } from '../../lib/pesanGalat';
import { kembalian, nominalCepat } from '../../lib/uang';
import { mintaPembayaran } from '../../perangkat/pembayaran';
import { Lembar } from '../../ui/Lembar';
import type { KeranjangTampil } from './keranjang';
import { Pemutar } from '../../ui/Rangka';

type Properti = {
  token: string;
  keranjang: KeranjangTampil;
  saluran: Saluran;
  caraBayar: CaraBayar[];
  onBatal: () => void;
  onLunas: (pesanan: Pesanan) => void;
  /** Dipanggil bila server menolak karena menu atau harga berubah; keranjang perlu diperiksa ulang. */
  onMenuBerubah: (pesan: string) => void;
};

/** Galat yang berarti katalog di tablet sudah tertinggal dari server. */
const GALAT_MENU = new Set([
  'total_tidak_cocok', 'menu_tidak_tersedia', 'menu_habis', 'pilihan_tidak_sah', 'pilihan_wajib_kosong',
  'pilihan_terlalu_banyak', 'saluran_tidak_sah', 'cara_bayar_tidak_sah',
]);

const UANG_MAKS = 100_000_000;

export function LayarBayar({ token, keranjang, saluran, caraBayar, onBatal, onLunas, onMenuBerubah }: Properti) {
  const pesanAntar = saluran.jenis === 'pesan_antar';
  const [cara, setCara] = useState<CaraBayar | null>(null);
  const [uang, setUang] = useState(0);
  const [referensi, setReferensi] = useState('');
  const [nomorLayanan, setNomorLayanan] = useState('');
  const [pesan, setPesan] = useState<string | null>(null);
  const [sibuk, setSibuk] = useState(false);
  // Satu kunci untuk satu kali membuka layar bayar: kiriman ulang tidak membuat pesanan kedua.
  const kunci = useRef(crypto.randomUUID());

  const total = keranjang.total;
  const sisa = kembalian(total, uang);

  const kirim = async (nomorReferensi?: string) => {
    if (sibuk) return;
    setSibuk(true);
    setPesan(null);
    try {
      const pesanan = await catatPesanan({
        token,
        kunciPermintaan: kunci.current,
        saluranId: saluran.id,
        baris: keranjang.baris.map((b) => ({ menu_id: b.menuId, jumlah: b.jumlah, pilihan_ids: b.pilihanIds, catatan: b.catatan })),
        totalTampil: total,
        caraBayarId: pesanAntar ? null : cara?.id,
        uangDiterima: !pesanAntar && cara?.jenis === 'tunai' ? uang : null,
        nomorReferensi: !pesanAntar && cara?.jenis === 'non_tunai' ? (nomorReferensi ?? referensi) : null,
        nomorPesananLayanan: pesanAntar ? nomorLayanan : null,
      });
      onLunas(pesanan);
    } catch (galat) {
      if (galat instanceof GalatServer && GALAT_MENU.has(galat.message)) {
        const nama = galat.rincian && !/^[0-9]+$/.test(galat.rincian) ? ` (${galat.rincian})` : '';
        onMenuBerubah(`${pesanGalat(galat)}${nama}`);
      } else {
        setPesan(pesanGalat(galat));
      }
      setSibuk(false);
    }
  };

  const pilihCara = async (pilihan: CaraBayar) => {
    setCara(pilihan);
    setPesan(null);
    setUang(0);
    if (pilihan.jenis !== 'non_tunai') return;
    // Mesin EDC yang tersambung dapat menyelesaikan pembayaran sendiri; tanpa sambungan, kasir yang menegaskan.
    const hasil = await mintaPembayaran({ jumlah: total, caraBayar: pilihan });
    if (hasil.status === 'berhasil') await kirim(hasil.nomorReferensi);
    else if (hasil.status === 'gagal') setPesan(hasil.pesan);
  };

  const ketikAngka = (angka: string) => setUang((lama) => Math.min(UANG_MAKS, Number(`${lama}${angka}`)));

  const tombolAngka = 'h-14 rounded-xl bg-white text-xl font-semibold shadow-sm active:bg-stone-200';
  const tombolUtama = 'min-h-16 w-full rounded-xl bg-utama px-5 text-xl font-semibold text-utama-teks disabled:opacity-50';
  const isian = 'rounded-xl border border-stone-300 bg-white px-4 py-3 text-lg outline-none focus:border-utama';

  return (
    <Lembar judul="Pembayaran" onTutup={sibuk ? () => undefined : onBatal} lebar="lebar">
      <div className="grid gap-6 p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div>
          <p className="text-sm text-stone-600">{pesanAntar ? `Pesanan ${saluran.nama}` : 'Total yang harus dibayar'}</p>
          <p className="text-5xl font-bold tabular-nums" data-testid="total-bayar">
            {formatRupiah(total)}
          </p>
          {keranjang.pajak > 0 && (
            <p className="mt-1 text-sm text-stone-600">
              Subtotal {formatRupiah(keranjang.subtotal)} + pajak {formatRupiah(keranjang.pajak)}
            </p>
          )}

          {!pesanAntar && (
            <div className="mt-6">
              <p className="text-base font-semibold">Cara bayar</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {caraBayar.map((pilihan) => (
                  <button
                    key={pilihan.id}
                    type="button"
                    aria-pressed={cara?.id === pilihan.id}
                    className={`min-h-16 min-w-28 rounded-xl border-2 px-5 text-lg font-semibold ${
                      cara?.id === pilihan.id ? 'border-utama bg-utama text-utama-teks' : 'border-stone-300 bg-white'
                    }`}
                    disabled={sibuk}
                    onClick={() => void pilihCara(pilihan)}
                  >
                    {pilihan.nama}
                  </button>
                ))}
              </div>
            </div>
          )}

          <p role="alert" className="mt-4 min-h-6 text-base font-medium text-red-700">
            {pesan}
          </p>
        </div>

        <div>
          {pesanAntar && (
            <div className="flex flex-col gap-4">
              <p className="text-base text-stone-700">
                Pembayaran sudah dilakukan lewat {saluran.nama}. Tidak ada uang yang diterima di kasir.
              </p>
              <label className="flex flex-col gap-2">
                <span className="text-base font-semibold">Nomor pesanan {saluran.nama} (boleh kosong)</span>
                <input className={isian} value={nomorLayanan} maxLength={60} onChange={(k) => setNomorLayanan(k.target.value)} />
              </label>
              <button type="button" className={tombolUtama} disabled={sibuk} onClick={() => void kirim()}>
                {sibuk && <Pemutar />}
                Catat pesanan
              </button>
            </div>
          )}

          {!pesanAntar && !cara && <p className="pt-8 text-center text-lg text-stone-600">Pilih cara bayar.</p>}

          {!pesanAntar && cara?.jenis === 'tunai' && (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-4 rounded-2xl bg-white p-4 shadow-sm">
                <div>
                  <p className="text-sm text-stone-600">Uang diterima</p>
                  <p className="text-3xl font-bold tabular-nums" data-testid="uang-diterima">
                    {formatRupiah(uang)}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-stone-600">{sisa === null ? 'Kurang' : 'Kembalian'}</p>
                  <p className={`text-3xl font-bold tabular-nums ${sisa === null ? 'text-red-700' : ''}`} data-testid="kembalian">
                    {formatRupiah(sisa ?? total - uang)}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Nominal cepat">
                {nominalCepat(total).map((nominal, urutan) => (
                  <button
                    key={nominal}
                    type="button"
                    className="min-h-14 flex-1 whitespace-nowrap rounded-xl border-2 border-stone-300 bg-white px-2 text-base font-semibold"
                    onClick={() => setUang(nominal)}
                  >
                    {urutan === 0 ? 'Uang pas' : formatRupiah(nominal)}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-2" role="group" aria-label="Papan angka">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0'].map((angka) => (
                  <button key={angka} type="button" className={tombolAngka} onClick={() => ketikAngka(angka)}>
                    {angka}
                  </button>
                ))}
                <button type="button" className={`${tombolAngka} text-base`} onClick={() => setUang((lama) => Math.floor(lama / 10))}>
                  Hapus
                </button>
              </div>
              <button type="button" className={tombolUtama} disabled={sibuk || sisa === null} onClick={() => void kirim()}>
                {sibuk && <Pemutar />}
                Terima pembayaran
              </button>
            </div>
          )}

          {!pesanAntar && cara?.jenis === 'non_tunai' && (
            <div className="flex flex-col gap-4">
              <p className="text-base text-stone-700">
                Proses pembayaran {cara.nama} sebesar <strong>{formatRupiah(total)}</strong> di mesin EDC. Setelah transaksinya
                berhasil, tekan tombol di bawah.
              </p>
              <label className="flex flex-col gap-2">
                <span className="text-base font-semibold">Nomor referensi (boleh kosong)</span>
                <input className={isian} value={referensi} maxLength={60} onChange={(k) => setReferensi(k.target.value)} />
              </label>
              <button type="button" className={tombolUtama} disabled={sibuk} onClick={() => void kirim()}>
                {sibuk && <Pemutar />}
                Pembayaran berhasil
              </button>
            </div>
          )}
        </div>
      </div>
    </Lembar>
  );
}
