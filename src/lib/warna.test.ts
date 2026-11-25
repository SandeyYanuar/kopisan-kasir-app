import { describe, expect, it } from 'vitest';
import { warnaTeksKontras } from './warna';

describe('warna teks kontras', () => {
  it.each([
    ['#7c4a21', '#ffffff'],
    ['#e0a526', '#4a2c1d'],
    ['#efe2cf', '#4a2c1d'],
    ['#000000', '#ffffff'],
    ['#225577', '#ffffff'],
    ['#b91c1c', '#ffffff'],
    ['#ffffff', '#4a2c1d'],
    ['#fde68a', '#4a2c1d'],
    ['#a7f3d0', '#4a2c1d'],
  ])('di atas %s memakai %s', (latar, teks) => {
    expect(warnaTeksKontras(latar)).toBe(teks);
  });

  it('warna yang tidak sah memakai putih', () => {
    expect(warnaTeksKontras('merah')).toBe('#ffffff');
  });
});
