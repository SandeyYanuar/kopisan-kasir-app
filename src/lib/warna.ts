/** Warna teks yang terbaca di atas warna latar `#rrggbb`: putih atau cokelat tua palet aplikasi. */
export function warnaTeksKontras(latar: string): '#ffffff' | '#4a2c1d' {
  const cocok = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(latar);
  if (!cocok) return '#ffffff';
  const [r, g, b] = [cocok[1]!, cocok[2]!, cocok[3]!].map((bagian) => {
    const nilai = parseInt(bagian, 16) / 255;
    return nilai <= 0.03928 ? nilai / 12.92 : ((nilai + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const terang = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // Kontras terhadap putih dibanding terhadap cokelat tua (#4a2c1d, luminans sekitar 0,035).
  return (1 + 0.05) / (terang + 0.05) >= (terang + 0.05) / (0.035 + 0.05) ? '#ffffff' : '#4a2c1d';
}
