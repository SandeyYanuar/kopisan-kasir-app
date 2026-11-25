import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Aplikasi } from './Aplikasi';
import { PenyediaSesi } from './sesi/Sesi';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <PenyediaSesi>
        <Aplikasi />
      </PenyediaSesi>
    </BrowserRouter>
  </StrictMode>,
);
