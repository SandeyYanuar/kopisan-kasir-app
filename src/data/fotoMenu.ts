import { supabase } from './supabase';

const WADAH = 'foto-menu';
const SISI_MAKS = 800;

/** Memperkecil foto di perangkat sebelum dikirim, supaya halaman pelanggan tetap ringan di jaringan seluler. */
async function perkecil(berkas: File): Promise<Blob> {
  const gambar = await createImageBitmap(berkas).catch(() => {
    throw new Error('Foto tidak dapat dibaca. Coba foto lain (JPG atau PNG).');
  });
  const skala = Math.min(1, SISI_MAKS / Math.max(gambar.width, gambar.height));
  const kanvas = document.createElement('canvas');
  kanvas.width = Math.round(gambar.width * skala);
  kanvas.height = Math.round(gambar.height * skala);
  kanvas.getContext('2d')!.drawImage(gambar, 0, 0, kanvas.width, kanvas.height);
  gambar.close();
  const hasil = await new Promise<Blob | null>((selesai) => kanvas.toBlob(selesai, 'image/webp', 0.82));
  if (!hasil) throw new Error('Foto tidak dapat diolah. Coba foto lain.');
  return hasil;
}

/** Mengunggah foto sebuah menu dan mengembalikan alamat umumnya. */
export async function unggahFotoMenu(tokoId: string, menuId: string, berkas: File): Promise<string> {
  if (!berkas.type.startsWith('image/')) throw new Error('Berkas harus berupa gambar.');
  const isi = await perkecil(berkas);
  // Nama berkas memuat waktu supaya foto pengganti tidak tertahan salinan lama di HP pelanggan.
  const jalur = `${tokoId}/${menuId}-${Date.now()}.webp`;
  const { error } = await supabase.storage.from(WADAH).upload(jalur, isi, { contentType: 'image/webp', cacheControl: '31536000' });
  if (error) throw new Error(/row-level security|Unauthorized|403/i.test(error.message) ? 'Foto hanya dapat diunggah dari akun pemilik toko.' : error.message);
  return supabase.storage.from(WADAH).getPublicUrl(jalur).data.publicUrl;
}

/** Menghapus berkas foto lama; gagal menghapus tidak dianggap masalah. */
export async function hapusFotoMenu(alamat: string | null): Promise<void> {
  const jalur = alamat?.split(`/object/public/${WADAH}/`)[1];
  if (jalur) await supabase.storage.from(WADAH).remove([decodeURIComponent(jalur)]);
}
