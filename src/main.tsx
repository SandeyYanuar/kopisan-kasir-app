import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Aplikasi } from './Aplikasi';
import { PenyediaSesi } from './sesi/Sesi';
import './index.css';

// Halaman pelanggan (pesan sendiri) berdiri di luar aplikasi kasir: tanpa login, tanpa sesi,
// dan baru diunduh saat dibuka dari QR meja.
const HalamanPesan = lazy(() => import('./fitur/pesan/HalamanPesan').then((m) => ({ default: m.HalamanPesan })));
const kodeMeja = /^\/pesan\/([A-Za-z0-9]{6,40})\/?$/.exec(window.location.pathname)?.[1];

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {kodeMeja ? (
      <Suspense fallback={null}>
        <HalamanPesan kode={kodeMeja} />
      </Suspense>
    ) : (
      <BrowserRouter>
        <PenyediaSesi>
          <Aplikasi />
        </PenyediaSesi>
      </BrowserRouter>
    )}
  </StrictMode>,
);
