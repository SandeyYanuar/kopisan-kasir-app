import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../../data/supabase';
import type { Cabang, Perangkat } from '../../data/jenis';
import { pesanGalat } from '../../lib/pesanGalat';
import { Isian, kelasIsian, pastikan, PesanGalat, Saklar, Tombol, useAksi } from '../../ui/Formulir';
import { Lembar } from '../../ui/Lembar';
import { Pemutar, RangkaBaris } from '../../ui/Rangka';

type Kode = { perangkatId: string; kode: string; sampai: number };

/** Daftar tablet toko: menambah tablet, mematikannya, dan membuat kode pendaftaran sekali pakai. */
export function BagianTablet({ tokoId, cabang }: { tokoId: string; cabang: Cabang[] }) {
  const [perangkat, setPerangkat] = useState<Perangkat[] | null>(null);
  const [kode, setKode] = useState<Kode | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [menambah, setMenambah] = useState(false);
  const [nama, setNama] = useState('');
  const [cabangId, setCabangId] = useState('');
  const { sibuk, pesan, jalankan } = useAksi();

  const muat = useCallback(async () => {
    const { data, error } = await supabase.from('perangkat').select('*').order('nama');
    if (error) setGalat(pesanGalat(error));
    else {
      setPerangkat(data as Perangkat[]);
      setGalat(null);
    }
  }, []);

  useEffect(() => {
    void muat();
  }, [muat]);

  const buatKode = (perangkatId: string) =>
    jalankan(async () => {
      const { data } = pastikan(await supabase.rpc('buat_kode_perangkat', { p_perangkat_id: perangkatId }));
      setKode({ perangkatId, kode: data as string, sampai: Date.now() + 15 * 60_000 });
    });

  const ubahAktif = (satu: Perangkat, aktif: boolean) =>
    jalankan(async () => {
      pastikan(await supabase.from('perangkat').update({ aktif }).eq('id', satu.id));
      await muat();
    });

  const tambah = async (kejadian: FormEvent) => {
    kejadian.preventDefault();
    const berhasil = await jalankan(async () => {
      pastikan(await supabase.from('perangkat').insert({ toko_id: tokoId, cabang_id: cabangId || cabang[0]!.id, nama: nama.trim() }));
      await muat();
    });
    if (berhasil) {
      setMenambah(false);
      setNama('');
    }
  };

  const namaCabang = (id: string) => cabang.find((c) => c.id === id)?.nama ?? 'Cabang tidak aktif';

  return (
    <section aria-labelledby="judul-tablet">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="judul-tablet" className="text-xl font-semibold">
            Tablet
          </h2>
          <p className="mt-1 text-sm text-stone-600">
            Buat kode, lalu ketik kode itu di tablet pada layar "Tablet cabang". Kode hanya dapat dipakai sekali.
          </p>
        </div>
        <Tombol onClick={() => setMenambah(true)} disabled={cabang.length === 0}>
          Tambah tablet
        </Tombol>
      </div>
      <div className="mt-3">
        <PesanGalat pesan={galat ?? (menambah ? null : pesan)} />
      </div>
      {perangkat === null ? (
        !galat && (
          <ul className="mt-4 flex flex-col gap-3" role="status" aria-label="Memuat">
            <RangkaBaris jumlah={2} className="rounded-xl border border-stone-200 p-4" />
          </ul>
        )
      ) : perangkat.length === 0 ? (
        <p className="mt-4 text-stone-600">Belum ada tablet.</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-3" aria-label="Daftar tablet">
          {perangkat.map((satu) => (
            <li key={satu.id} className={`rounded-xl border border-stone-200 p-4 ${satu.aktif ? '' : 'opacity-70'}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-lg font-medium">{satu.nama}</p>
                  <p className="text-sm text-stone-600">
                    {namaCabang(satu.cabang_id)} · {satu.akun_id ? 'Sudah terdaftar' : 'Belum terdaftar'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <Saklar label={`${satu.nama} aktif`} nilai={satu.aktif} disabled={sibuk} onUbah={(aktif) => void ubahAktif(satu, aktif)} />
                  <Tombol ragam="utama" disabled={sibuk || !satu.aktif} onClick={() => void buatKode(satu.id)}>
                    {satu.akun_id ? 'Daftarkan ulang' : 'Buat kode'}
                  </Tombol>
                </div>
              </div>
              {kode?.perangkatId === satu.id && (
                <div className="mt-4 rounded-xl bg-stone-100 p-4 text-center">
                  <p className="font-mono text-3xl font-semibold tracking-widest">{kode.kode}</p>
                  <p className="mt-1 text-sm text-stone-600">
                    Berlaku sampai pukul {new Date(kode.sampai).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {menambah && (
        <Lembar judul="Tablet baru" onTutup={() => setMenambah(false)}>
          <form className="flex flex-col gap-4 p-5" onSubmit={(kejadian) => void tambah(kejadian)}>
            <Isian label="Nama tablet" bantuan="Misalnya: Tablet Barista" value={nama} maxLength={60} required onChange={(kejadian) => setNama(kejadian.target.value)} />
            <label className="flex flex-col gap-1 text-sm font-medium text-stone-700">
              Cabang
              <select className={kelasIsian} value={cabangId || cabang[0]?.id} onChange={(kejadian) => setCabangId(kejadian.target.value)}>
                {cabang.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nama}
                  </option>
                ))}
              </select>
            </label>
            <PesanGalat pesan={pesan} />
            <Tombol ragam="utama" type="submit" disabled={sibuk || nama.trim() === ''}>
              {sibuk && <Pemutar />}
              Simpan tablet
            </Tombol>
          </form>
        </Lembar>
      )}
    </section>
  );
}
