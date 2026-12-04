import { useCallback, useEffect, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import type { Cabang } from '../../data/jenis';
import { supabase } from '../../data/supabase';
import { pesanGalat } from '../../lib/pesanGalat';
import { Isian, kelasIsian, pastikan, PesanGalat, Saklar, Tombol, useAksi } from '../../ui/Formulir';
import { Lembar } from '../../ui/Lembar';
import { Pemutar, RangkaBaris } from '../../ui/Rangka';

type Meja = { id: string; cabang_id: string; nama: string; jenis: 'meja' | 'ambil_sendiri'; kode: string; aktif: boolean; urutan: number };

/**
 * Alamat yang dibuka HP pelanggan saat memindai QR meja. Bawaannya alamat tempat layar ini dibuka;
 * VITE_ALAMAT_APLIKASI menggantinya, supaya QR yang dicetak dari komputer pengembang (localhost)
 * tetap menunjuk ke alamat aplikasi yang bisa dibuka pelanggan.
 */
const ALAMAT_APLIKASI = (import.meta.env.VITE_ALAMAT_APLIKASI ?? '').trim().replace(/\/+$/, '') || window.location.origin;
export const alamatPesan = (kode: string): string => `${ALAMAT_APLIKASI}/pesan/${kode}`;

const gambarQr = (kode: string): Promise<string> =>
  QRCode.toDataURL(alamatPesan(kode), { width: 640, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#2b1a10', light: '#ffffff' } });

const aman = (teks: string): string => teks.replace(/[&<>"]/g, (huruf) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[huruf]!);

/** Membuka halaman cetak berisi QR beberapa meja, satu kartu per meja. */
async function cetakQr(namaToko: string, namaCabang: string, daftar: Meja[]): Promise<void> {
  const jendela = window.open('', '_blank');
  if (!jendela) throw new Error('Jendela cetak diblokir browser. Izinkan pop-up untuk halaman ini.');
  const kartu = await Promise.all(
    daftar.map(async (meja) => `<div class="kartu"><p class="toko">${aman(namaToko)}</p><img src="${await gambarQr(meja.kode)}" alt=""><p class="meja">${aman(meja.nama)}</p><p class="ket">Pindai untuk memesan · ${aman(namaCabang)}</p></div>`),
  );
  jendela.document.write(`<!doctype html><html lang="id"><head><meta charset="utf-8"><title>QR meja ${aman(namaCabang)}</title><style>
    body{font-family:system-ui,sans-serif;margin:0;padding:12mm;color:#2b1a10}
    .lembar{display:grid;grid-template-columns:repeat(2,1fr);gap:8mm}
    .kartu{border:1px solid #cdb898;border-radius:6mm;padding:6mm;text-align:center;break-inside:avoid}
    .kartu img{width:62mm;height:62mm}
    .toko{font-size:12pt;margin:0 0 2mm}.meja{font-size:22pt;font-weight:700;margin:2mm 0 0}.ket{font-size:10pt;margin:1mm 0 0}
  </style></head><body><div class="lembar">${kartu.join('')}</div></body></html>`);
  jendela.document.close();
  jendela.focus();
  // Gambar QR perlu sejenak untuk tergambar sebelum jendela cetak dibuka.
  jendela.setTimeout(() => jendela.print(), 300);
}

function LembarQr({ meja, namaToko, namaCabang, onTutup, onBerubah }: { meja: Meja; namaToko: string; namaCabang: string; onTutup: () => void; onBerubah: () => Promise<void> }) {
  const [gambar, setGambar] = useState<string | null>(null);
  const [nama, setNama] = useState(meja.nama);
  const [yakinGanti, setYakinGanti] = useState(false);
  const { sibuk, pesan, jalankan } = useAksi();
  const tetap = meja.jenis === 'ambil_sendiri';

  useEffect(() => {
    void gambarQr(meja.kode).then(setGambar);
  }, [meja.kode]);

  return (
    <Lembar judul={`QR ${meja.nama}`} onTutup={onTutup}>
      <div className="flex flex-col gap-4 p-5">
        <div className="flex flex-col items-center gap-2">
          {gambar ? <img src={gambar} alt={`QR ${meja.nama}`} className="h-56 w-56 rounded-xl bg-white p-2" /> : <div className="h-56 w-56 rounded-xl bg-stone-200" />}
          <p className="break-all text-center text-sm text-stone-600" data-testid="alamat-pesan">
            {alamatPesan(meja.kode)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Tombol ragam="utama" className="flex-1" disabled={!gambar} onClick={() => void jalankan(() => cetakQr(namaToko, namaCabang, [meja]))}>
            Cetak
          </Tombol>
          {gambar && (
            <a href={gambar} download={`qr-${meja.nama.toLowerCase().replace(/\s+/g, '-')}.png`} className="flex min-h-12 flex-1 items-center justify-center rounded-xl border-2 border-stone-300 bg-white px-4 text-base font-semibold text-stone-800">
              Unduh gambar
            </a>
          )}
        </div>

        {!tetap && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(kejadian) => {
              kejadian.preventDefault();
              void jalankan(async () => {
                pastikan(await supabase.from('meja').update({ nama: nama.trim() }).eq('id', meja.id));
                await onBerubah();
              });
            }}
          >
            <div className="min-w-40 flex-1">
              <Isian label="Nama meja" value={nama} maxLength={30} required onChange={(kejadian) => setNama(kejadian.target.value)} />
            </div>
            <Tombol type="submit" disabled={sibuk || nama.trim() === '' || nama.trim() === meja.nama}>
              Simpan nama
            </Tombol>
          </form>
        )}

        <PesanGalat pesan={pesan} />

        <div className="rounded-xl bg-stone-100 p-4">
          <p className="text-sm text-stone-700">
            Bila QR ini disalahgunakan, buat QR baru. QR lama langsung tidak berlaku, jadi cetakan di meja harus diganti.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {yakinGanti ? (
              <>
                <Tombol
                  ragam="bahaya"
                  disabled={sibuk}
                  onClick={() =>
                    void jalankan(async () => {
                      pastikan(await supabase.rpc('ganti_kode_meja', { p_meja_id: meja.id }));
                      setYakinGanti(false);
                      await onBerubah();
                    })
                  }
                >
                  {sibuk && <Pemutar />}
                  Ya, buat QR baru
                </Tombol>
                <Tombol onClick={() => setYakinGanti(false)}>Tidak jadi</Tombol>
              </>
            ) : (
              <Tombol onClick={() => setYakinGanti(true)}>Buat QR baru</Tombol>
            )}
            {!tetap && (
              <Tombol
                ragam="bahaya"
                disabled={sibuk}
                onClick={() =>
                  void jalankan(async () => {
                    pastikan(await supabase.from('meja').delete().eq('id', meja.id));
                    await onBerubah();
                    onTutup();
                  })
                }
              >
                Hapus meja
              </Tombol>
            )}
          </div>
        </div>
      </div>
    </Lembar>
  );
}

/** Meja per cabang berikut QR-nya, dan saklar untuk membuka pesan sendiri di cabang itu. */
export function BagianMeja({ tokoId, namaToko, cabang, onCabangBerubah }: { tokoId: string; namaToko: string; cabang: Cabang[]; onCabangBerubah: () => Promise<void> }) {
  const [cabangId, setCabangId] = useState<string>('');
  const [meja, setMeja] = useState<Meja[] | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [nama, setNama] = useState('');
  const [dibukaId, setDibukaId] = useState<string | null>(null);
  const { sibuk, pesan, jalankan } = useAksi();

  const dipilih = cabang.find((c) => c.id === cabangId) ?? cabang[0] ?? null;
  const idCabang = dipilih?.id ?? null;

  const muat = useCallback(async () => {
    if (!idCabang) return;
    const { data, error } = await supabase.from('meja').select('*').eq('cabang_id', idCabang).order('urutan').order('nama');
    if (error) return setGalat(pesanGalat(error));
    // Urutan alami: "Meja 2" sebelum "Meja 10".
    setMeja(((data ?? []) as Meja[]).sort((a, b) => a.urutan - b.urutan || a.nama.localeCompare(b.nama, 'id', { numeric: true })));
    setGalat(null);
  }, [idCabang]);

  useEffect(() => {
    setMeja(null);
    void muat();
  }, [muat]);

  const tambah = async (kejadian: FormEvent) => {
    kejadian.preventDefault();
    if (!dipilih) return;
    const berhasil = await jalankan(async () => {
      pastikan(await supabase.from('meja').insert({ toko_id: tokoId, cabang_id: dipilih.id, nama: nama.trim() }));
      await muat();
    });
    if (berhasil) setNama('');
  };

  const dibuka = (meja ?? []).find((m) => m.id === dibukaId) ?? null;
  const aktif = (meja ?? []).filter((m) => m.aktif);

  return (
    <section aria-labelledby="judul-meja">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="judul-meja" className="text-xl font-semibold">
            Meja dan pesan sendiri
          </h2>
          <p className="mt-1 text-sm text-stone-600">Pelanggan memindai QR di meja untuk memesan dari HP-nya. Cetak QR tiap meja dan tempel di mejanya.</p>
        </div>
        {dipilih && aktif.length > 0 && (
          <Tombol disabled={sibuk} onClick={() => void jalankan(() => cetakQr(namaToko, dipilih.nama, aktif))}>
            Cetak semua QR
          </Tombol>
        )}
      </div>

      {cabang.length === 0 ? (
        <p className="mt-4 text-stone-600">Belum ada cabang aktif.</p>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap items-end gap-4">
            {cabang.length > 1 && (
              <label className="flex flex-col gap-1 text-sm font-medium text-stone-700">
                Cabang
                <select aria-label="Cabang meja" className={`${kelasIsian} sm:w-64`} value={dipilih?.id ?? ''} onChange={(kejadian) => setCabangId(kejadian.target.value)}>
                  {cabang.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nama}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {dipilih && (
              <Saklar
                label={`Pesan sendiri di ${dipilih.nama}`}
                teks="Pelanggan boleh pesan sendiri di cabang ini"
                nilai={dipilih.pesan_sendiri}
                disabled={sibuk}
                onUbah={(nyala) =>
                  void jalankan(async () => {
                    pastikan(await supabase.from('cabang').update({ pesan_sendiri: nyala }).eq('id', dipilih.id));
                    await onCabangBerubah();
                  })
                }
              />
            )}
          </div>
          <div className="mt-3">
            <PesanGalat pesan={galat ?? pesan} />
          </div>

          <ul className="mt-3 flex flex-col gap-2" aria-label="Daftar meja">
            {meja === null && !galat && <RangkaBaris jumlah={2} className="rounded-xl border border-stone-200 px-4 py-3" />}
            {(meja ?? []).map((satu) => (
              <li key={satu.id} className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 px-4 py-2 ${satu.aktif ? '' : 'opacity-70'}`}>
                <span className="text-base font-medium">{satu.nama}</span>
                <span className="flex flex-wrap items-center gap-4">
                  <Saklar
                    label={`${satu.nama} aktif`}
                    teks="Aktif"
                    nilai={satu.aktif}
                    disabled={sibuk}
                    onUbah={(nyala) =>
                      void jalankan(async () => {
                        pastikan(await supabase.from('meja').update({ aktif: nyala }).eq('id', satu.id));
                        await muat();
                      })
                    }
                  />
                  <Tombol aria-label={`QR ${satu.nama}`} onClick={() => setDibukaId(satu.id)}>
                    QR
                  </Tombol>
                </span>
              </li>
            ))}
          </ul>

          <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(kejadian) => void tambah(kejadian)}>
            <div className="min-w-40 flex-1">
              <Isian label="Meja baru" placeholder="Misalnya Meja 1" value={nama} maxLength={30} onChange={(kejadian) => setNama(kejadian.target.value)} />
            </div>
            <Tombol ragam="utama" type="submit" disabled={sibuk || nama.trim() === ''}>
              Tambah meja
            </Tombol>
          </form>
        </>
      )}

      {dibuka && dipilih && <LembarQr key={dibuka.kode} meja={dibuka} namaToko={namaToko} namaCabang={dipilih.nama} onTutup={() => setDibukaId(null)} onBerubah={muat} />}
    </section>
  );
}
