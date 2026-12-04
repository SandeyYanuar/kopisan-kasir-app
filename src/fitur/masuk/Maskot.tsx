/**
 * Barista penyambut di halaman masuk.
 *
 * Ada dua gambar yang bertumpuk. Tampak depan adalah karakter kiriman pemilik aplikasi
 * (karakter-3d-barista.svg), dipakai apa adanya dan hanya dikelompokkan per bagian tubuh supaya
 * dapat digerakkan; latar dan lingkaran cahayanya dibuang. Tampak samping, untuk berjalan dan
 * menarik formulir, digambar mengikuti ciri karakter itu karena berkasnya hanya memuat tampak depan.
 * Pergantian gambar dan gerakan tiap bagian diatur di masuk.css.
 */
const KULIT = '#f2b58c';
const KULIT_GELAP = '#d99a72';
const RAMBUT = '#1b1b21';
const KEMEJA = '#f4f5f8';
const CELEMEK = '#4a2c1d';
const SAWI = '#e0a526';
const CELANA = '#2a2428';
const SEPATU = { fill: '#f4f7fb', stroke: '#aebbd0', strokeWidth: 2.5 };

function TampakSamping() {
  return (
    <svg className="sisi" viewBox="0 0 140 300" role="presentation">
      <ellipse cx="72" cy="292" rx="46" ry="6" fill="#4a2c1d" opacity="0.16" />
      <g className="bagian badan">
        <g className="bagian lengan-belakang">
          <rect x="59" y="94" width="14" height="38" rx="7" fill="#cfd4de" />
          <rect x="60.5" y="124" width="11" height="44" rx="5.5" fill={KULIT_GELAP} />
          <circle cx="66" cy="168" r="8" fill={KULIT_GELAP} />
        </g>
        <g className="bagian kaki-belakang">
          <rect x="55" y="170" width="18" height="104" rx="9" fill="#3d3539" />
          <rect x="53" y="266" width="36" height="16" rx="8" {...SEPATU} />
        </g>
        <g className="bagian kaki-depan">
          <rect x="67" y="170" width="18" height="104" rx="9" fill={CELANA} />
          <rect x="65" y="266" width="36" height="16" rx="8" {...SEPATU} />
        </g>

        <rect x="46" y="86" width="48" height="96" rx="21" fill={KEMEJA} stroke="#cfd4de" strokeWidth="1.5" />
        <path d="M60 112c0-14 4-22 12-26" fill="none" stroke={CELEMEK} strokeWidth="5" strokeLinecap="round" />
        <path d="M58 110h36v94a8 8 0 0 1-8 8H66a8 8 0 0 1-8-8z" fill={CELEMEK} />
        <path d="M58 158h36v8H58z" fill="#3a2216" />
        <path d="M58 159.5h36" stroke={SAWI} strokeWidth="1.2" />
        <rect x="70" y="124" width="20" height="9" rx="2.5" fill={SAWI} />
        <path d="M66 176h22v20c-7 3-15 3-22 0z" fill="#573320" />
        <path d="M66 176h22" stroke={SAWI} strokeWidth="1.2" />

        <rect x="62" y="72" width="16" height="18" rx="6" fill={KULIT_GELAP} />
        <circle cx="72" cy="48" r="30" fill={KULIT} />
        <ellipse cx="57" cy="52" rx="6" ry="9" fill={KULIT_GELAP} />
        <path d="M42 54c-5-26 10-44 32-44 18 0 30 10 30 26-8-8-20-11-34-8-10 2-16 9-18 20-1 5-2 9-3 13-4-1-6-3-7-7z" fill={RAMBUT} />
        <path d="M58 22c8-14 30-18 42-6 5 5 6 12 4 20-8-11-24-15-46-14z" fill={RAMBUT} />
        <path d="M82 40c5-3 11-3 15 0" fill="none" stroke={RAMBUT} strokeWidth="3" strokeLinecap="round" />
        <ellipse cx="88" cy="50" rx="3.6" ry="4.6" fill="#2a1d17" />
        <circle cx="89.2" cy="48.6" r="1.2" fill="#fff" />
        <path d="M82 64c5 4 11 4 15-1" fill="none" stroke="#9a4a3a" strokeWidth="3" strokeLinecap="round" />
        <circle cx="79" cy="60" r="5" fill="#ff8f7a" opacity="0.3" />

        <g className="bagian lengan-depan">
          <rect x="64.5" y="94" width="16" height="38" rx="8" fill={KEMEJA} stroke="#cfd4de" strokeWidth="1.5" />
          <rect x="66.5" y="124" width="12" height="46" rx="6" fill={KULIT} />
          <circle cx="72.5" cy="170" r="9" fill={KULIT} />
        </g>
      </g>
    </svg>
  );
}

function TampakDepan() {
  return (
    <svg className="depan" viewBox="0 0 420 960" role="presentation">
      {/*
        Gambar aslinya berukuran 800 x 1000 dengan karakter di tengah. SVG dalam mempertahankan
        koordinat asli itu (viewBox mulai dari 0,0), sehingga titik putar di masuk.css dapat ditulis
        dengan koordinat gambar asli dan dibaca sama oleh semua browser. SVG luar hanya memotong
        ruang kosong di sekeliling karakter.
      */}
      <svg x="-190" y="-40" width="800" height="1000" viewBox="0 0 800 1000" overflow="visible">
      <defs>
        <radialGradient id="mk-skin" cx="0.38" cy="0.32" r="0.8">
          <stop offset="0" stopColor="#ffd9b8"/>
          <stop offset="0.55" stopColor="#f2b58c"/>
          <stop offset="1" stopColor="#d48e66"/>
        </radialGradient>
        <radialGradient id="mk-skinDark" cx="0.4" cy="0.3" r="0.9">
          <stop offset="0" stopColor="#f0b48a"/>
          <stop offset="1" stopColor="#c98560"/>
        </radialGradient>
        <radialGradient id="mk-hair" cx="0.35" cy="0.25" r="0.9">
          <stop offset="0" stopColor="#4a4a55"/>
          <stop offset="0.35" stopColor="#26262d"/>
          <stop offset="1" stopColor="#0d0d11"/>
        </radialGradient>
        <linearGradient id="mk-pants" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#4b4348"/>
          <stop offset="0.45" stopColor="#2a2428"/>
          <stop offset="1" stopColor="#141013"/>
        </linearGradient>
        <radialGradient id="mk-shoe" cx="0.35" cy="0.3" r="0.9">
          <stop offset="0" stopColor="#ffffff"/>
          <stop offset="0.6" stopColor="#e8eef5"/>
          <stop offset="1" stopColor="#b9c6d8"/>
        </radialGradient>
        <linearGradient id="mk-sole" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f4f7fb"/>
          <stop offset="1" stopColor="#aebbd0"/>
        </linearGradient>
        <filter id="mk-soft" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="14"/>
        </filter>
        <filter id="mk-soft4" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="4"/>
        </filter>
        <filter id="mk-soft2" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2"/>
        </filter>
        {/*
          Badan dibuat bervolume: kemeja, celemek, dan sabuk memakai gradasi mendatar seperti tabung
          (terang di tengah agak ke kiri, gelap di kedua tepi), cahaya datang dari kiri atas seperti
          pada kepala. Bayangan dan pantulan di atasnya dipotong mengikuti bentuk celemek dan kaki.
        */}
        <linearGradient id="mk-shirt" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#d3d8e1"/>
          <stop offset="0.16" stopColor="#eef1f5"/>
          <stop offset="0.36" stopColor="#ffffff"/>
          <stop offset="0.68" stopColor="#e6e9ef"/>
          <stop offset="1" stopColor="#bfc6d2"/>
        </linearGradient>
        <linearGradient id="mk-apron" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#3b2115"/>
          <stop offset="0.2" stopColor="#6a3f27"/>
          <stop offset="0.4" stopColor="#7c4b30"/>
          <stop offset="0.7" stopColor="#4a2c1d"/>
          <stop offset="1" stopColor="#21110a"/>
        </linearGradient>
        <linearGradient id="mk-sabuk" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#24130b"/>
          <stop offset="0.36" stopColor="#5c3723"/>
          <stop offset="0.7" stopColor="#3a2216"/>
          <stop offset="1" stopColor="#170b06"/>
        </linearGradient>
        <linearGradient id="mk-saku" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3f2416"/>
          <stop offset="0.25" stopColor="#5e3824"/>
          <stop offset="1" stopColor="#6a4029"/>
        </linearGradient>
        <linearGradient id="mk-gelapBawah" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#000" stopOpacity="0"/>
          <stop offset="1" stopColor="#000" stopOpacity="0.38"/>
        </linearGradient>
        <radialGradient id="mk-kilau" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#e3a777" stopOpacity="0.55"/>
          <stop offset="1" stopColor="#e3a777" stopOpacity="0"/>
        </radialGradient>
        <clipPath id="mk-klip-celemek">
          <path d="M338 404 L462 404 C466 450 470 500 474 556 C500 560 510 560 516 566 C522 640 524 700 520 750 C470 764 330 764 280 750 C276 700 278 640 284 566 C290 560 300 560 326 556 C330 500 334 450 338 404 Z"/>
        </clipPath>
        <clipPath id="mk-klip-kepala">
          <ellipse cx="400" cy="222" rx="96" ry="106"/>
        </clipPath>
        <clipPath id="mk-klip-kemeja">
          <path d="M296 372 C300 344 340 332 400 332 C460 332 500 344 506 372 C520 450 522 540 510 620 C470 640 330 640 290 620 C278 540 282 450 296 372 Z"/>
        </clipPath>
        <clipPath id="mk-klip-kaki-kiri">
          <path d="M292 598 C284 700 296 800 322 912 L388 912 C384 800 392 700 402 598 Z"/>
        </clipPath>
        <clipPath id="mk-klip-kaki-kanan">
          <path d="M398 598 C410 700 408 800 418 912 L486 912 C492 800 504 700 510 598 Z"/>
        </clipPath>
        <linearGradient id="mk-mustard" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f6c24a"/>
          <stop offset="1" stopColor="#c88a12"/>
        </linearGradient>
        <linearGradient id="mk-armSkin" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#e9ad86"/>
          <stop offset="0.35" stopColor="#fbd0b0"/>
          <stop offset="1" stopColor="#bf7a54"/>
        </linearGradient>
      </defs>
      <ellipse cx="405" cy="945" rx="190" ry="26" fill="#4A2C1D" opacity="0.35" filter="url(#mk-soft)"/>
      <ellipse cx="405" cy="940" rx="120" ry="14" fill="#2c180e" opacity="0.35" filter="url(#mk-soft4)"/>
      <g className="bagian badan">
        <g className="bagian kaki-kiri">
          <path d="M292 598 C284 700 296 800 322 912 L388 912 C384 800 392 700 402 598 Z" fill="url(#mk-pants)"/>
          <path d="M300 640 C296 720 306 800 326 890" stroke="#6b6268" strokeWidth="6" fill="none" opacity="0.35" filter="url(#mk-soft2)"/>
          <ellipse cx="338" cy="800" rx="13" ry="30" fill="#8a8088" opacity="0.4" filter="url(#mk-soft4)" clipPath="url(#mk-klip-kaki-kiri)"/>
          <path d="M270 730 H420 V804 H270 Z" fill="#000" opacity="0.5" filter="url(#mk-soft4)" clipPath="url(#mk-klip-kaki-kiri)"/>
          <path d="M316 896 C312 930 296 944 300 958 C306 972 372 974 396 962 C404 950 392 930 388 896 Z" fill="url(#mk-shoe)"/>
          <path d="M298 956 C310 976 374 978 398 962 L398 970 C376 990 306 990 296 968 Z" fill="url(#mk-sole)"/>
          <ellipse cx="338" cy="926" rx="22" ry="12" fill="#fff" opacity="0.7" filter="url(#mk-soft2)"/>
        </g>
        <g className="bagian kaki-kanan">
          <path d="M398 598 C410 700 408 800 418 912 L486 912 C492 800 504 700 510 598 Z" fill="url(#mk-pants)"/>
          <path d="M424 650 C424 740 424 810 430 890" stroke="#000" strokeWidth="10" fill="none" opacity="0.18" filter="url(#mk-soft4)"/>
          <ellipse cx="448" cy="800" rx="12" ry="30" fill="#8a8088" opacity="0.32" filter="url(#mk-soft4)" clipPath="url(#mk-klip-kaki-kanan)"/>
          <path d="M380 730 H530 V804 H380 Z" fill="#000" opacity="0.5" filter="url(#mk-soft4)" clipPath="url(#mk-klip-kaki-kanan)"/>
          <path d="M414 896 C418 930 410 940 418 954 C430 972 498 974 508 960 C512 948 500 928 488 896 Z" fill="url(#mk-shoe)"/>
          <path d="M414 954 C426 978 498 980 510 962 L510 970 C498 992 428 992 414 970 Z" fill="url(#mk-sole)"/>
          <ellipse cx="450" cy="926" rx="22" ry="12" fill="#fff" opacity="0.7" filter="url(#mk-soft2)"/>
        </g>
        <path d="M391 598 L409 598 L406 722 L394 722 Z" fill="#231d21" filter="url(#mk-soft2)"/>
        <path d="M400 612 C401 650 401 690 400 724" stroke="#000" strokeWidth="8" fill="none" opacity="0.3" filter="url(#mk-soft4)"/>
        <path d="M296 372 C300 344 340 332 400 332 C460 332 500 344 506 372 C520 450 522 540 510 620 C470 640 330 640 290 620 C278 540 282 450 296 372 Z" fill="url(#mk-shirt)"/>
        <path d="M300 400 C296 480 300 560 306 610" stroke="#fff" strokeWidth="22" fill="none" opacity="0.6" filter="url(#mk-soft4)"/>
        <path d="M502 400 C508 480 506 560 498 610" stroke="#8892a6" strokeWidth="26" fill="none" opacity="0.3" filter="url(#mk-soft4)"/>
        <g clipPath="url(#mk-klip-kemeja)">
          {/* Bayangan kepala dan dagu di dada, lalu bayangan yang dijatuhkan celemek ke kemeja. */}
          <ellipse cx="404" cy="352" rx="84" ry="26" fill="#56607a" opacity="0.38" filter="url(#mk-soft4)"/>
          <path d="M330 408 C326 458 322 508 318 560" stroke="#6f7a92" strokeWidth="14" fill="none" opacity="0.26" filter="url(#mk-soft4)"/>
          <path d="M472 408 C476 458 480 508 486 560" stroke="#59637b" strokeWidth="18" fill="none" opacity="0.3" filter="url(#mk-soft4)"/>
          <path d="M300 420 C306 440 308 470 304 500" stroke="#7d879c" strokeWidth="10" fill="none" opacity="0.35" filter="url(#mk-soft4)"/>
        </g>
        <g className="bagian lengan-kiri">
          <path d="M282 420 C266 456 254 520 250 590" stroke="url(#mk-armSkin)" strokeWidth="38" strokeLinecap="round" fill="none"/>
          <path d="M300 392 C286 404 278 416 273 430" stroke="url(#mk-shirt)" strokeWidth="56" strokeLinecap="round" fill="none"/>
          <ellipse cx="250" cy="606" rx="26" ry="32" fill="url(#mk-skinDark)"/>
          <path d="M270 444 C258 476 248 524 244 578" stroke="#ffe3cb" strokeWidth="9" strokeLinecap="round" fill="none" opacity="0.6" filter="url(#mk-soft2)"/>
          <path d="M290 446 C277 480 268 528 264 584" stroke="#9c5c38" strokeWidth="9" strokeLinecap="round" fill="none" opacity="0.38" filter="url(#mk-soft2)"/>
          <path d="M254 442 C264 452 284 456 298 448" stroke="#8d6046" strokeWidth="7" strokeLinecap="round" fill="none" opacity="0.45" filter="url(#mk-soft2)"/>
          <ellipse cx="281" cy="402" rx="15" ry="9" fill="#fff" opacity="0.6" filter="url(#mk-soft2)" transform="rotate(-38 281 402)"/>
          <path d="M306 412 C298 422 292 434 290 446" stroke="#8f98ab" strokeWidth="9" strokeLinecap="round" fill="none" opacity="0.3" filter="url(#mk-soft2)"/>
          <ellipse cx="242" cy="596" rx="10" ry="13" fill="#ffe3cb" opacity="0.55" filter="url(#mk-soft2)"/>
        </g>
        <g className="bagian celemek">
        <path d="M352 346 C350 372 346 392 340 412" stroke="url(#mk-apron)" strokeWidth="14" fill="none" strokeLinecap="round"/>
        <path d="M448 346 C450 372 454 392 460 412" stroke="url(#mk-apron)" strokeWidth="14" fill="none" strokeLinecap="round"/>
        <path d="M338 404 L462 404 C466 450 470 500 474 556 C500 560 510 560 516 566 C522 640 524 700 520 750 C470 764 330 764 280 750 C276 700 278 640 284 566 C290 560 300 560 326 556 C330 500 334 450 338 404 Z" fill="url(#mk-apron)"/>
        <g clipPath="url(#mk-klip-celemek)">
          <ellipse cx="372" cy="664" rx="78" ry="104" fill="url(#mk-kilau)"/>
          <ellipse cx="384" cy="474" rx="40" ry="78" fill="url(#mk-kilau)" opacity="0.8"/>
          <path d="M296 600 C292 660 294 710 298 744" stroke="#000" strokeWidth="22" fill="none" opacity="0.32" filter="url(#mk-soft4)"/>
          <path d="M508 596 C514 660 512 710 506 748" stroke="#000" strokeWidth="44" fill="none" opacity="0.5" filter="url(#mk-soft4)"/>
          <path d="M344 410 C340 456 336 506 332 552" stroke="#000" strokeWidth="12" fill="none" opacity="0.28" filter="url(#mk-soft4)"/>
          <path d="M458 408 C462 456 468 506 472 554" stroke="#000" strokeWidth="26" fill="none" opacity="0.42" filter="url(#mk-soft4)"/>
          <path d="M270 690 H530 V770 H270 Z" fill="url(#mk-gelapBawah)"/>
        </g>
        <path d="M282 556 C340 574 460 574 518 556 L520 584 C460 602 340 602 280 584 Z" fill="url(#mk-sabuk)"/>
        <path d="M280 590 C340 610 460 610 520 590 L520 612 C460 630 340 630 280 612 Z" fill="#000" opacity="0.42" filter="url(#mk-soft4)" clipPath="url(#mk-klip-celemek)"/>
        <path d="M290 562 C344 578 420 580 470 572" stroke="#9a6642" strokeWidth="4" strokeLinecap="round" fill="none" opacity="0.55" filter="url(#mk-soft2)"/>
        <path d="M286 562 C340 578 460 578 514 562" stroke="url(#mk-mustard)" strokeWidth="3" fill="none" opacity="0.9"/>
        <path d="M514 566 C536 560 548 574 544 604 C536 596 528 590 516 586 Z" fill="#3a2216"/>
        <path d="M516 570 C540 590 546 620 534 646 C526 626 520 604 512 584 Z" fill="#2c180e"/>
        <path d="M342 410 C346 456 350 500 354 548" stroke="url(#mk-mustard)" strokeWidth="2.5" strokeDasharray="7 6" fill="none" opacity="0.85"/>
        <path d="M458 410 C454 456 450 500 446 548" stroke="url(#mk-mustard)" strokeWidth="2.5" strokeDasharray="7 6" fill="none" opacity="0.85"/>
        <rect x="362" y="448" width="76" height="30" rx="8" fill="url(#mk-mustard)"/>
        <text x="400" y="468" textAnchor="middle" fontFamily="Helvetica, Arial, sans-serif" fontWeight="700" fontSize="14" letterSpacing="1.5" fill="#4A2C1D">BARISTA</text>
        <path d="M342 712 C372 724 430 724 460 712" stroke="#000" strokeWidth="10" fill="none" opacity="0.35" filter="url(#mk-soft4)"/>
        <path d="M338 628 L462 628 L458 708 C430 718 370 718 342 708 Z" fill="url(#mk-saku)"/>
        <path d="M338 628 L462 628" stroke="url(#mk-mustard)" strokeWidth="3"/>
        <path d="M344 702 C372 710 428 710 456 702" stroke="url(#mk-mustard)" strokeWidth="2.5" strokeDasharray="7 6" fill="none" opacity="0.85"/>
        <ellipse cx="400" cy="668" rx="16" ry="21" fill="url(#mk-mustard)" transform="rotate(-25 400 668)"/>
        <path d="M392 654 C404 664 396 674 408 684" stroke="#4A2C1D" strokeWidth="4" strokeLinecap="round" fill="none"/>
        <path d="M282 750 C330 764 470 764 518 750" stroke="#8d5a3a" strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.7"/>
        <path d="M366 334 C378 354 392 366 400 368 C408 366 422 354 434 334 C420 348 380 348 366 334 Z" fill="#fff"/>
        <path d="M366 334 L352 372 L382 372 Z" fill="#f1f3f7"/>
        <path d="M434 334 L448 372 L418 372 Z" fill="#f1f3f7"/>
        </g>
        <g className="bagian kepala">
          <path d="M368 296 L368 340 C384 356 416 356 432 340 L432 296 Z" fill="url(#mk-skinDark)"/>
          <g className="bagian telinga-kiri">
            <ellipse cx="304" cy="232" rx="17" ry="27" fill="url(#mk-skinDark)"/>
            <ellipse cx="306" cy="234" rx="7" ry="14" fill="#b8704c" opacity="0.5"/>
          </g>
          <g className="bagian telinga-kanan">
            <ellipse cx="496" cy="232" rx="17" ry="27" fill="url(#mk-skinDark)"/>
            <ellipse cx="494" cy="234" rx="7" ry="14" fill="#b8704c" opacity="0.5"/>
          </g>
          <ellipse cx="400" cy="222" rx="96" ry="106" fill="url(#mk-skin)"/>
          {/* Wajah bergeser di permukaan kepala saat menoleh; dipotong supaya tidak keluar dari kepala. */}
          <g clipPath="url(#mk-klip-kepala)">
          <g className="bagian wajah">
          <ellipse cx="342" cy="262" rx="24" ry="15" fill="#ff8f7a" opacity="0.28" filter="url(#mk-soft4)"/>
          <ellipse cx="458" cy="262" rx="24" ry="15" fill="#ff8f7a" opacity="0.28" filter="url(#mk-soft4)"/>
          <path d="M338 192 C352 182 372 182 384 190" stroke="#18181d" strokeWidth="8" strokeLinecap="round" fill="none"/>
          <path d="M416 190 C428 182 448 182 462 192" stroke="#18181d" strokeWidth="8" strokeLinecap="round" fill="none"/>
          <ellipse cx="362" cy="220" rx="13" ry="16" fill="#fff"/>
          <ellipse cx="438" cy="220" rx="13" ry="16" fill="#fff"/>
          <ellipse cx="364" cy="222" rx="9" ry="12" fill="#2a1d17"/>
          <ellipse cx="440" cy="222" rx="9" ry="12" fill="#2a1d17"/>
          <circle cx="367" cy="217" r="3.6" fill="#fff"/>
          <circle cx="443" cy="217" r="3.6" fill="#fff"/>
          <path d="M400 226 C394 250 388 262 396 270 C402 274 410 272 412 266" stroke="#c07a52" strokeWidth="5" strokeLinecap="round" fill="none" opacity="0.75"/>
          <ellipse cx="404" cy="262" rx="13" ry="8" fill="#fff" opacity="0.18" filter="url(#mk-soft2)"/>
          <path d="M368 296 C386 316 414 316 432 296" stroke="#9a4a3a" strokeWidth="6" strokeLinecap="round" fill="none"/>
          </g>
          </g>
          <ellipse cx="360" cy="168" rx="46" ry="22" fill="#fff" opacity="0.22" filter="url(#mk-soft4)" transform="rotate(-18 360 168)"/>
          <path d="M300 214 C288 150 318 96 380 84 C430 74 494 92 502 156 C508 184 504 204 498 220 C492 192 478 168 452 158 C420 150 372 154 340 172 C322 184 310 200 300 214 Z" fill="url(#mk-hair)"/>
          <path d="M330 126 C344 74 410 52 462 82 C486 96 498 122 498 150 C470 118 420 104 376 112 C356 116 340 122 330 126 Z" fill="url(#mk-hair)"/>
          <path d="M300 214 C298 236 302 252 308 262 C310 244 312 226 316 208 Z" fill="#14141a"/>
          <path d="M500 214 C502 236 498 252 492 262 C490 244 488 226 484 208 Z" fill="#14141a"/>
          <path d="M352 112 C378 90 420 84 452 98" stroke="#7a7a88" strokeWidth="7" strokeLinecap="round" fill="none" opacity="0.55" filter="url(#mk-soft2)"/>
          <path d="M326 150 C336 130 352 120 370 116" stroke="#6a6a78" strokeWidth="5" strokeLinecap="round" fill="none" opacity="0.5" filter="url(#mk-soft2)"/>
          <path d="M380 130 C408 122 440 126 464 140" stroke="#5a5a68" strokeWidth="4" strokeLinecap="round" fill="none" opacity="0.45"/>
        </g>
        <g className="bagian lengan-kanan">
          <path d="M518 420 C534 456 546 520 550 590" stroke="url(#mk-armSkin)" strokeWidth="38" strokeLinecap="round" fill="none"/>
          <path d="M500 392 C514 404 522 416 527 430" stroke="url(#mk-shirt)" strokeWidth="56" strokeLinecap="round" fill="none"/>
          <ellipse cx="550" cy="606" rx="26" ry="32" fill="url(#mk-skinDark)"/>
          <path d="M512 444 C526 478 536 526 540 580" stroke="#ffe3cb" strokeWidth="9" strokeLinecap="round" fill="none" opacity="0.6" filter="url(#mk-soft2)"/>
          <path d="M532 446 C545 480 554 528 558 584" stroke="#9c5c38" strokeWidth="9" strokeLinecap="round" fill="none" opacity="0.4" filter="url(#mk-soft2)"/>
          <path d="M502 448 C516 456 536 452 546 442" stroke="#8d6046" strokeWidth="7" strokeLinecap="round" fill="none" opacity="0.45" filter="url(#mk-soft2)"/>
          <ellipse cx="507" cy="400" rx="15" ry="9" fill="#fff" opacity="0.6" filter="url(#mk-soft2)" transform="rotate(38 507 400)"/>
          <path d="M536 412 C538 424 536 436 532 446" stroke="#8f98ab" strokeWidth="9" strokeLinecap="round" fill="none" opacity="0.3" filter="url(#mk-soft2)"/>
          <ellipse cx="542" cy="596" rx="10" ry="13" fill="#ffe3cb" opacity="0.55" filter="url(#mk-soft2)"/>
        </g>
      </g>
      </svg>
    </svg>
  );
}

export function Maskot() {
  return (
    <div className="maskot hidden md:block" aria-hidden="true">
      <TampakSamping />
      <TampakDepan />
    </div>
  );
}
