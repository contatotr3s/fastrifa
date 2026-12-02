'use client';

import React, { useEffect, useRef, useState } from 'react';

interface HeroOrbitSceneProps {
  variant?: 'desktop' | 'mobile';
}

export default function HeroOrbitScene({ variant }: HeroOrbitSceneProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const numberRef = useRef<HTMLSpanElement>(null);
  const ring1Ref = useRef<HTMLDivElement>(null);
  const ring2Ref = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  const [isDesktopScreen, setIsDesktopScreen] = useState(true);

  // Detecção sincronizada de tela para garantir que apenas a instância correta monte no DOM
  useEffect(() => {
    setMounted(true);
    const mql = window.matchMedia('(min-width: 1024px)');
    setIsDesktopScreen(mql.matches);
    const handler = (e: MediaQueryListEvent) => setIsDesktopScreen(e.matches);
    mql.addEventListener('change', handler);
    return () => mql.removeEventListener('change', handler);
  }, []);

  const isMobile = variant === 'mobile' || (mounted && !isDesktopScreen);
  const idPrefix = isMobile ? 'mob' : 'dt';

  useEffect(() => {
    // Se o variant não bater com o viewport ativo após montagem, não roda animação desnecessária
    if (mounted) {
      if (variant === 'desktop' && !isDesktopScreen) return;
      if (variant === 'mobile' && isDesktopScreen) return;
    }

    const root = rootRef.current;
    if (!root) return;

    const items = Array.from(root.querySelectorAll<HTMLElement>('.fr-orbit-item'));
    const numberEl = numberRef.current;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    const tiltRad = (-12.032113697747288 * Math.PI) / 180;
    const cosT = Math.cos(tiltRad);
    const sinT = Math.sin(tiltRad);

    const settings = {
      orbitSpeed: 0.00022,
      lotteryInterval: 6000,
      lotteryFrames: 25,
      numberSpeed: 58,
    };

    let angle = -2.15;
    let lastTime = 0;
    let drawing = false;
    let lastMeasuredW = 0;
    let cachedRadiusX = isMobile ? 120 : 280;

    let animationFrameId: number;

    function renderOrbit(timestamp: number) {
      if (!root || !root.isConnected) return;

      if (!lastTime) lastTime = timestamp;
      const dt = Math.min(timestamp - lastTime, 60);
      lastTime = timestamp;

      if (!reduceMotion.matches) {
        angle += dt * settings.orbitSpeed;
      }

      const w = root.clientWidth || (isMobile ? 360 : 720);
      const radiusY = isMobile ? 52 : 165;

      if (w !== lastMeasuredW) {
        lastMeasuredW = w;
        const maxItemW = items.reduce((max, el) => Math.max(max, el.offsetWidth), isMobile ? 160 : 230);
        const minScale = isMobile ? 0.60 : 0.92;
        const scaleRange = isMobile ? 0.16 : 0.26;
        const meanScale = minScale + scaleRange / 2;
        const halfScaleAmp = scaleRange / 2;
        const halfW = w / 2;
        const safetyMargin = isMobile ? 4 : 6;
        const C = (maxItemW / 2) * meanScale;
        const B = radiusY * Math.abs(sinT) + (maxItemW / 2) * halfScaleAmp;
        const targetHyp = Math.max(0, halfW - safetyMargin - C);
        const maxSafeRadiusX = targetHyp > B ? Math.sqrt(targetHyp * targetHyp - B * B) / cosT : 0;
        const baseRadiusX = isMobile ? Math.min(w * 0.36, 140) : Math.min(w * 0.46, 360);
        cachedRadiusX = Math.max(isMobile ? 70 : 120, Math.min(baseRadiusX, maxSafeRadiusX));

        if (!isMobile) {
          const absSinT = Math.abs(sinT);
          const maxRingW = (ringH: number) =>
            Math.max(240, (((halfW - 4) - (ringH / 2) * absSinT) * 2) / cosT);
          if (ring1Ref.current) {
            const w1 = Math.min(Math.round(cachedRadiusX * 2), Math.floor(maxRingW(345)));
            ring1Ref.current.style.width = `${w1}px`;
          }
          if (ring2Ref.current) {
            const w2 = Math.min(Math.round(cachedRadiusX * 2 + 85), Math.floor(maxRingW(390)));
            ring2Ref.current.style.width = `${w2}px`;
          }
        }
      }

      const radiusX = cachedRadiusX;

      items.forEach((item, index) => {
        const a = angle + index * ((Math.PI * 2) / items.length);

        const ex = Math.cos(a) * radiusX;
        const ey = Math.sin(a) * radiusY;

        const x = ex * cosT - ey * sinT;
        const y = ex * sinT + ey * cosT;

        const depth = Math.sin(a);
        const norm = (depth + 1) / 2;

        // Escala plena original de 0.92 a 1.18 no computador
        const scale = (isMobile ? 0.60 : 0.92) + norm * (isMobile ? 0.16 : 0.26);
        const opacity = 0.78 + norm * 0.22;

        item.style.zIndex = depth >= 0 ? '30' : '10';
        item.style.opacity = opacity.toFixed(3);

        const isCard = item.classList.contains('fr-orbit-card');

        if (isCard) {
          const rotX = (-depth * 8.2).toFixed(2);
          const rotY = (-(ex / radiusX) * 21).toFixed(2);
          const rotZ = ((ex / radiusX) * 4.2).toFixed(2);

          item.style.transform =
            `translate(-50%, -50%) translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0px) ` +
            `perspective(1200px) rotateX(${rotX}deg) rotateY(${rotY}deg) rotateZ(${rotZ}deg) scale(${scale.toFixed(3)})`;

          const shadowAlpha = (0.075 + norm * 0.065).toFixed(3);
          const shadowY = (8 + norm * 12).toFixed(1);
          const shadowBlur = (16 + norm * 20).toFixed(1);
          item.style.boxShadow =
            `rgba(25, 77, 150, ${shadowAlpha}) 0px ${shadowY}px ${shadowBlur}px, ` +
            `rgb(217, 232, 251) 0px 3px 0px, white 0px 1px 0px inset`;
        } else {
          item.style.transform =
            `translate(-50%, -50%) translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0px) scale(${scale.toFixed(3)})`;
        }
      });

      if (!reduceMotion.matches) {
        animationFrameId = requestAnimationFrame(renderOrbit);
      }
    }

    function animateNumber() {
      if (drawing || reduceMotion.matches || !numberEl) return;
      drawing = true;
      let frames = 0;

      const timer = setInterval(() => {
        if (!root || !root.isConnected) {
          clearInterval(timer);
          drawing = false;
          return;
        }
        const value = Math.floor(Math.random() * 1000000);
        if (numberEl) {
          numberEl.textContent = String(value).padStart(6, '0');
        }
        frames++;

        if (frames >= settings.lotteryFrames) {
          clearInterval(timer);
          drawing = false;
        }
      }, settings.numberSpeed);
    }

    animationFrameId = requestAnimationFrame(renderOrbit);

    let intervalId: NodeJS.Timeout | null = null;
    if (!reduceMotion.matches) {
      animateNumber();
      intervalId = setInterval(() => {
        if (root && root.isConnected) animateNumber();
      }, settings.lotteryInterval);
    }

    return () => {
      cancelAnimationFrame(animationFrameId);
      if (intervalId) clearInterval(intervalId);
    };
  }, [mounted, isDesktopScreen, isMobile, variant]);

  // Se já montou e o variant não pertence à resolução atual, não insere no DOM
  if (mounted) {
    if (variant === 'desktop' && !isDesktopScreen) return null;
    if (variant === 'mobile' && isDesktopScreen) return null;
  }

  return (
    <div
      ref={rootRef}
      id={`fastRifaOrbit-${variant || 'auto'}`}
      className={`fr-orbit-root relative w-full select-none overflow-visible mx-auto flex items-center justify-center ${
        isMobile
          ? 'max-w-[480px] h-[210px] sm:h-[220px]'
          : 'max-w-[920px] sm:max-w-[1040px] lg:max-w-[1140px] h-[520px] sm:h-[580px] lg:h-[620px]'
      }`}
      aria-label="FastRifa em órbita tridimensional interativa"
    >
      {/* Brilho radial de fundo ampliado dinâmico */}
      <div
        aria-hidden="true"
        className={`fr-orbit-glow-bg pointer-events-none absolute rounded-full -z-10 ${
          isMobile
            ? 'w-[260px] h-[260px] blur-2xl'
            : 'w-[480px] h-[480px] sm:w-[680px] sm:h-[680px] blur-3xl'
        }`}
      />

      {/* Anéis da órbita inclinados com diâmetro generoso dinâmicos (Exclusivos do desktop com máscara suave para não vazar linha no topo) */}
      {!isMobile && (
        <>
          <div
            ref={ring1Ref}
            aria-hidden="true"
            className="fr-orbit-ring-1 pointer-events-none absolute top-1/2 left-1/2 rounded-[50%] border-[1.5px] border-dashed"
            style={{
              width: 710,
              height: 345,
              transform: 'translate(-50%, -50%) rotate(-12.032113697747288deg)',
              maskImage: 'linear-gradient(to bottom, transparent 0%, black 14%, black 100%)',
              WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 14%, black 100%)',
            }}
          />
          <div
            ref={ring2Ref}
            aria-hidden="true"
            className="fr-orbit-ring-2 pointer-events-none absolute top-1/2 left-1/2 rounded-[50%] border"
            style={{
              width: 795,
              height: 390,
              transform: 'translate(-50%, -50%) rotate(-12.032113697747288deg)',
              maskImage: 'linear-gradient(to bottom, transparent 0%, black 14%, black 100%)',
              WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 14%, black 100%)',
            }}
          />
        </>
      )}

      {/* Partículas luminosas */}
      <span className="fr-star fr-star-1" aria-hidden="true">✦</span>
      <span className="fr-star fr-star-2" aria-hidden="true">✧</span>
      <span className="fr-star fr-star-3" aria-hidden="true">✦</span>

      {/* CENTRO: Bilhete 3D em formato real de bilhete */}
      <div className="relative z-20 flex items-center justify-center">
        <div
          className={`relative flex items-center justify-center ${
            isMobile
              ? 'w-[210px] h-[105px]'
              : 'w-[295px] h-[148px] sm:w-[350px] sm:h-[170px]'
          }`}
        >
          <div
            aria-hidden="true"
            className="fr-ticket-glow pointer-events-none absolute -inset-6 rounded-full blur-2xl animate-pulse"
          />

          <div className="fr-ticket-holder pointer-events-auto">
            <div className="fr-speed" aria-hidden="true">
              <i /><i /><i /><i /><i />
            </div>

            {/* Camada de espessura 3D atrás do bilhete */}
            <div className="fr-ticket-depth" aria-hidden="true" />

            {/* Face principal do bilhete com recortes laterais */}
            <div className="fr-ticket">
              <div className="fr-shine" />

              {/* Canhoto esquerdo do bilhete */}
              <div className="fr-ticket-stub">
                <span className="fr-stub-brand">FASTRIFA</span>
              </div>

              {/* Corpo principal com número sorteado */}
              <div className="fr-ticket-main">
                <div className="fr-ticket-inner">
                  <span className="fr-ticket-label">Número sorteado:</span>
                  <span className="fr-number" ref={numberRef}>073842</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 1. Card: Criação em 2 min */}
      <div className="fr-orbit-item fr-orbit-card absolute top-1/2 left-1/2 pointer-events-auto select-none">
        <div
          className={`flex items-center bg-white/95 backdrop-blur-md border border-[#E0E9F7] transition-colors ${
            isMobile
              ? 'gap-2 rounded-[16px] px-2.5 py-1.5'
              : 'gap-3 sm:gap-3.5 rounded-[22px] px-4 py-2.5 sm:px-4.5 sm:py-3'
          }`}
        >
          <span
            className={`fr-orbit-badge flex items-center justify-center flex-shrink-0 border shadow-sm ${
              isMobile
                ? 'w-6 h-6 rounded-[10px]'
                : 'w-9 h-9 sm:w-10 sm:h-10 rounded-[14px]'
            }`}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`lucide lucide-zap ${isMobile ? 'w-3.5 h-3.5' : 'w-4.5 h-4.5 sm:w-5 sm:h-5'}`}
              aria-hidden="true"
            >
              <path d="M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z" />
            </svg>
          </span>
          <div className="text-left select-none">
            <strong
              className={`block font-display font-bold text-[#0D1729] leading-tight whitespace-nowrap ${
                isMobile ? 'text-[11px]' : 'text-[13.5px] sm:text-[14.5px]'
              }`}
            >
              Criação em 2 min
            </strong>
            <small
              className={`text-[#475872] leading-tight mt-0.5 whitespace-nowrap ${
                isMobile ? 'hidden' : 'block text-[11px] sm:text-[12px]'
              }`}
            >
              Sem cadastro longo
            </small>
          </div>
        </div>
      </div>

      {/* 2. Ícone: Ferradura dourada (Atualizado com formato real e 3D) */}
      <div className="fr-orbit-item fr-object" aria-label="Ferradura dourada">
        <svg viewBox="0 0 120 125">
          <defs>
            <linearGradient id={`${idPrefix}-horse-gold`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#fff9cf" />
              <stop offset=".25" stopColor="#f8db70" />
              <stop offset=".55" stopColor="#d99c22" />
              <stop offset=".75" stopColor="#ffe68a" />
              <stop offset="1" stopColor="#97580d" />
            </linearGradient>
          </defs>
          {/* Espessura 3D */}
          <path
            d="M35 20 C16 40, 16 78, 36 96 C50 108, 70 108, 84 96 C104 78, 104 40, 85 20"
            transform="translate(4 6)"
            fill="none"
            stroke="#875013"
            strokeWidth="23"
            strokeLinecap="butt"
          />
          {/* Corpo dourado em formato real de ferradura */}
          <path
            d="M35 20 C16 40, 16 78, 36 96 C50 108, 70 108, 84 96 C104 78, 104 40, 85 20"
            fill="none"
            stroke={`url(#${idPrefix}-horse-gold)`}
            strokeWidth="22"
            strokeLinecap="butt"
          />
          {/* Pontas/calcanhares da ferradura */}
          <rect
            x="24"
            y="13"
            width="22"
            height="10"
            rx="3"
            transform="rotate(-35 35 18)"
            fill={`url(#${idPrefix}-horse-gold)`}
            stroke="#ffeda4"
            strokeWidth="1"
          />
          <rect
            x="74"
            y="13"
            width="22"
            height="10"
            rx="3"
            transform="rotate(35 85 18)"
            fill={`url(#${idPrefix}-horse-gold)`}
            stroke="#ffeda4"
            strokeWidth="1"
          />
          {/* Reflexo metálico */}
          <path
            d="M35 22 C18 42, 18 76, 37 94 C50 105, 70 105, 83 94 C102 76, 102 42, 85 22"
            transform="translate(-4 -2)"
            fill="none"
            stroke="#fff5c0"
            strokeWidth="2.8"
            opacity=".85"
          />
          {/* Furos dos cravos */}
          <g fill="#785019" stroke="#ffeda4" strokeWidth="1.6">
            <circle cx="31" cy="34" r="3.4" />
            <circle cx="24" cy="55" r="3.4" />
            <circle cx="29" cy="77" r="3.4" />
            <circle cx="43" cy="95" r="3.4" />
            <circle cx="77" cy="95" r="3.4" />
            <circle cx="91" cy="77" r="3.4" />
            <circle cx="96" cy="55" r="3.4" />
            <circle cx="89" cy="34" r="3.4" />
          </g>
        </svg>
      </div>

      {/* 3. Card: Chave PIX Direta */}
      <div className="fr-orbit-item fr-orbit-card absolute top-1/2 left-1/2 pointer-events-auto select-none">
        <div
          className={`flex items-center bg-white/95 backdrop-blur-md border border-[#E0E9F7] transition-colors ${
            isMobile
              ? 'gap-2 rounded-[16px] px-2.5 py-1.5'
              : 'gap-3 sm:gap-3.5 rounded-[22px] px-4 py-2.5 sm:px-4.5 sm:py-3'
          }`}
        >
          <span
            className={`fr-orbit-badge flex items-center justify-center flex-shrink-0 border shadow-sm ${
              isMobile
                ? 'w-6 h-6 rounded-[10px]'
                : 'w-9 h-9 sm:w-10 sm:h-10 rounded-[14px]'
            }`}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`lucide lucide-qr-code ${isMobile ? 'w-3.5 h-3.5' : 'w-4.5 h-4.5 sm:w-5 sm:h-5'}`}
              aria-hidden="true"
            >
              <rect width="5" height="5" x="3" y="3" rx="1" />
              <rect width="5" height="5" x="16" y="3" rx="1" />
              <rect width="5" height="5" x="3" y="16" rx="1" />
              <path d="M21 16h-3a2 2 0 0 0-2 2v3" />
              <path d="M21 21v.01" />
              <path d="M12 7v3a2 2 0 0 1-2 2H7" />
              <path d="M3 12h.01" />
              <path d="M12 3h.01" />
              <path d="M12 16v.01" />
              <path d="M16 12h1" />
              <path d="M21 12v.01" />
              <path d="M12 21v-1" />
            </svg>
          </span>
          <div className="text-left select-none">
            <strong
              className={`block font-display font-bold text-[#0D1729] leading-tight whitespace-nowrap ${
                isMobile ? 'text-[11px]' : 'text-[13.5px] sm:text-[14.5px]'
              }`}
            >
              Chave PIX Direta
            </strong>
            <small
              className={`text-[#475872] leading-tight mt-0.5 whitespace-nowrap ${
                isMobile ? 'hidden' : 'block text-[11px] sm:text-[12px]'
              }`}
            >
              100% no seu banco
            </small>
          </div>
        </div>
      </div>

      {/* 4. Ícone: Trevo de quatro folhas (Atualizado com novo cabo e proporção) */}
      <div className="fr-orbit-item fr-object" aria-label="Trevo de quatro folhas">
        <svg viewBox="0 0 120 144">
          <defs>
            <radialGradient id={`${idPrefix}-leaf-gradient`} cx=".32" cy=".25" r=".85">
              <stop offset="0" stopColor="#bbff91" />
              <stop offset=".35" stopColor="#72e546" />
              <stop offset=".7" stopColor="#41bd2c" />
              <stop offset="1" stopColor="#168326" />
            </radialGradient>
            <path
              id={`${idPrefix}-heart`}
              d="M0 0 C-11 -11 -35 -13 -34 -34 C-33 -51 -12 -54 0 -37 C12 -54 33 -51 34 -34 C35 -13 11 -11 0 0 Z"
            />
          </defs>
          <path d="M60 61Q87 98 66 138" stroke="#167a27" strokeWidth="11" strokeLinecap="round" fill="none" />
          <path d="M58 60Q84 96 64 135" stroke="#65ce3c" strokeWidth="7.5" strokeLinecap="round" fill="none" />
          <g transform="translate(60 59)">
            <g transform="translate(1 4)" fill="#146b25">
              <use href={`#${idPrefix}-heart`} />
              <use href={`#${idPrefix}-heart`} transform="rotate(90)" />
              <use href={`#${idPrefix}-heart`} transform="rotate(180)" />
              <use href={`#${idPrefix}-heart`} transform="rotate(270)" />
            </g>
            <g fill={`url(#${idPrefix}-leaf-gradient)`} stroke="#339d2a" strokeWidth="1.3">
              <use href={`#${idPrefix}-heart`} />
              <use href={`#${idPrefix}-heart`} transform="rotate(90)" />
              <use href={`#${idPrefix}-heart`} transform="rotate(180)" />
              <use href={`#${idPrefix}-heart`} transform="rotate(270)" />
            </g>
            <g stroke="#e7ffd2" strokeWidth="3" fill="none" strokeLinecap="round" opacity=".7">
              <path d="M-18 -27Q-11 -42 -3 -32" />
              <path d="M27 -18Q42 -10 30 -3" />
              <path d="M18 27Q10 38 3 30" />
              <path d="M-28 18Q-40 10 -30 3" />
            </g>
            <circle r="5" fill="#52c83a" />
          </g>
        </svg>
      </div>

      {/* 5. Card: Link pro WhatsApp */}
      <div className="fr-orbit-item fr-orbit-card absolute top-1/2 left-1/2 pointer-events-auto select-none">
        <div
          className={`flex items-center bg-white/95 backdrop-blur-md border border-[#E0E9F7] transition-colors ${
            isMobile
              ? 'gap-2 rounded-[16px] px-2.5 py-1.5'
              : 'gap-3 sm:gap-3.5 rounded-[22px] px-4 py-2.5 sm:px-4.5 sm:py-3'
          }`}
        >
          <span
            className={`fr-orbit-badge flex items-center justify-center flex-shrink-0 border shadow-sm ${
              isMobile
                ? 'w-6 h-6 rounded-[10px]'
                : 'w-9 h-9 sm:w-10 sm:h-10 rounded-[14px]'
            }`}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`lucide lucide-message-circle ${isMobile ? 'w-3.5 h-3.5' : 'w-4.5 h-4.5 sm:w-5 sm:h-5'}`}
              aria-hidden="true"
            >
              <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
            </svg>
          </span>
          <div className="text-left select-none">
            <strong
              className={`block font-display font-bold text-[#0D1729] leading-tight whitespace-nowrap ${
                isMobile ? 'text-[11px]' : 'text-[13.5px] sm:text-[14.5px]'
              }`}
            >
              Link pro WhatsApp
            </strong>
            <small
              className={`text-[#475872] leading-tight mt-0.5 whitespace-nowrap ${
                isMobile ? 'hidden' : 'block text-[11px] sm:text-[12px]'
              }`}
            >
              Divulgação em 1 clique
            </small>
          </div>
        </div>
      </div>

      {/* 6. Ícone: Raio dourado 3D */}
      <div className="fr-orbit-item fr-object" aria-label="Raio de sorte">
        <svg viewBox="0 0 120 125">
          <defs>
            <linearGradient id={`${idPrefix}-bolt-gold`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#fffad6" />
              <stop offset=".3" stopColor="#ffd85e" />
              <stop offset=".7" stopColor="#e39d1b" />
              <stop offset="1" stopColor="#9a5a07" />
            </linearGradient>
          </defs>
          <path
            d="M68 8 L22 66 L56 66 L44 116 L94 54 L60 54 Z"
            transform="translate(4 6)"
            fill="#804705"
          />
          <path
            d="M68 8 L22 66 L56 66 L44 116 L94 54 L60 54 Z"
            fill={`url(#${idPrefix}-bolt-gold)`}
            stroke="#ffea9f"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M64 16 L28 64 L56 64 L48 102 L86 56 L60 56 Z"
            fill="#fff3ba"
            opacity=".55"
          />
        </svg>
      </div>

      {/* 7. Card: Grade em Tempo Real */}
      <div className="fr-orbit-item fr-orbit-card absolute top-1/2 left-1/2 pointer-events-auto select-none">
        <div
          className={`flex items-center bg-white/95 backdrop-blur-md border border-[#E0E9F7] transition-colors ${
            isMobile
              ? 'gap-2 rounded-[16px] px-2.5 py-1.5'
              : 'gap-3 sm:gap-3.5 rounded-[22px] px-4 py-2.5 sm:px-4.5 sm:py-3'
          }`}
        >
          <span
            className={`fr-orbit-badge flex items-center justify-center flex-shrink-0 border shadow-sm ${
              isMobile
                ? 'w-6 h-6 rounded-[10px]'
                : 'w-9 h-9 sm:w-10 sm:h-10 rounded-[14px]'
            }`}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`lucide lucide-layout-grid ${isMobile ? 'w-3.5 h-3.5' : 'w-4.5 h-4.5 sm:w-5 sm:h-5'}`}
              aria-hidden="true"
            >
              <rect width="7" height="7" x="3" y="3" rx="1" />
              <rect width="7" height="7" x="14" y="3" rx="1" />
              <rect width="7" height="7" x="14" y="14" rx="1" />
              <rect width="7" height="7" x="3" y="14" rx="1" />
            </svg>
          </span>
          <div className="text-left select-none">
            <strong
              className={`block font-display font-bold text-[#0D1729] leading-tight whitespace-nowrap ${
                isMobile ? 'text-[11px]' : 'text-[13.5px] sm:text-[14.5px]'
              }`}
            >
              Grade em Tempo Real
            </strong>
            <small
              className={`text-[#475872] leading-tight mt-0.5 whitespace-nowrap ${
                isMobile ? 'hidden' : 'block text-[11px] sm:text-[12px]'
              }`}
            >
              Números livres e pagos
            </small>
          </div>
        </div>
      </div>

      {/* 8. Ícone: Moeda dourada 3D com cifrão */}
      <div className="fr-orbit-item fr-object" aria-label="Moeda de ouro">
        <svg viewBox="0 0 120 125">
          <defs>
            <linearGradient id={`${idPrefix}-coin-gold`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#fff8ce" />
              <stop offset=".3" stopColor="#fed75b" />
              <stop offset=".7" stopColor="#d9991e" />
              <stop offset="1" stopColor="#8d5108" />
            </linearGradient>
            <radialGradient id={`${idPrefix}-coin-rim`} cx=".4" cy=".35" r=".7">
              <stop offset="0" stopColor="#fffae0" />
              <stop offset=".6" stopColor="#e2a728" />
              <stop offset="1" stopColor="#874e09" />
            </radialGradient>
          </defs>
          <ellipse cx="63" cy="67" rx="46" ry="46" fill="#754103" />
          <ellipse cx="60" cy="62" rx="46" ry="46" fill={`url(#${idPrefix}-coin-gold)`} stroke="#ffea9f" strokeWidth="2.5" />
          <ellipse cx="60" cy="62" rx="36" ry="36" fill={`url(#${idPrefix}-coin-rim)`} stroke="#a76813" strokeWidth="1.5" />
          <text
            x="60"
            y="74"
            textAnchor="middle"
            fontSize="38"
            fontWeight="900"
            fontFamily="Arial, sans-serif"
            fill="#6d3c02"
          >
            $
          </text>
          <text
            x="59"
            y="73"
            textAnchor="middle"
            fontSize="38"
            fontWeight="900"
            fontFamily="Arial, sans-serif"
            fill="#fff3b0"
          >
            $
          </text>
        </svg>
      </div>

      {/* 9. Card: Sem Taxa no Saque */}
      <div className="fr-orbit-item fr-orbit-card absolute top-1/2 left-1/2 pointer-events-auto select-none">
        <div
          className={`flex items-center bg-white/95 backdrop-blur-md border border-[#E0E9F7] transition-colors ${
            isMobile
              ? 'gap-2 rounded-[16px] px-2.5 py-1.5'
              : 'gap-3 sm:gap-3.5 rounded-[22px] px-4 py-2.5 sm:px-4.5 sm:py-3'
          }`}
        >
          <span
            className={`fr-orbit-badge flex items-center justify-center flex-shrink-0 border shadow-sm ${
              isMobile
                ? 'w-6 h-6 rounded-[10px]'
                : 'w-9 h-9 sm:w-10 sm:h-10 rounded-[14px]'
            }`}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`lucide lucide-shield-check ${isMobile ? 'w-3.5 h-3.5' : 'w-4.5 h-4.5 sm:w-5 sm:h-5'}`}
              aria-hidden="true"
            >
              <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
          </span>
          <div className="text-left select-none">
            <strong
              className={`block font-display font-bold text-[#0D1729] leading-tight whitespace-nowrap ${
                isMobile ? 'text-[11px]' : 'text-[13.5px] sm:text-[14.5px]'
              }`}
            >
              Sem Taxa no Saque
            </strong>
            <small
              className={`text-[#475872] leading-tight mt-0.5 whitespace-nowrap ${
                isMobile ? 'hidden' : 'block text-[11px] sm:text-[12px]'
              }`}
            >
              Caiu no PIX já é seu
            </small>
          </div>
        </div>
      </div>

      {/* 10. Ícone: Maço de cédulas de dinheiro reais */}
      <div className="fr-orbit-item fr-object fr-money" aria-label="Dinheiro em notas">
        <svg viewBox="0 0 130 120">
          <defs>
            <linearGradient id={`${idPrefix}-money-green`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#a3f783" />
              <stop offset=".4" stopColor="#43bf29" />
              <stop offset="1" stopColor="#1a781b" />
            </linearGradient>
          </defs>
          <g transform="rotate(-13 70 60)">
            <rect x="14" y="42" width="110" height="45" rx="10" fill="#227b1d" />
            <rect x="11" y="35" width="110" height="45" rx="10" fill="#34a526" />
            <rect x="8" y="28" width="110" height="45" rx="10" fill="#49c632" />
            <rect x="5" y="21" width="110" height="45" rx="10" fill={`url(#${idPrefix}-money-green)`} stroke="#d1ffa9" strokeWidth="2" />
            <rect x="21" y="29" width="77" height="29" rx="7" stroke="#319c28" strokeWidth="3" fill="none" />
            <circle cx="61" cy="43" r="13" fill="#42ac2b" />
            <circle cx="61" cy="43" r="6" fill="#8ff268" />
            <rect x="51" y="17" width="27" height="55" rx="7" fill="#eac49c" />
            <path d="M56 21V67" stroke="#fff4e2" strokeWidth="3" opacity=".7" />
          </g>
        </svg>
      </div>

      <style>{`
        .fr-orbit-root .fr-orbit-glow-bg {
          background: radial-gradient(
            circle,
            var(--fast-glow-primary, rgba(98, 165, 255, 0.38)) 0%,
            var(--fast-glow-secondary, rgba(225, 237, 255, 0.55)) 45%,
            transparent 72%
          );
        }

        .fr-orbit-root .fr-orbit-ring-1 {
          border-color: var(--fast-orbit-ring-1, rgba(185, 211, 248, 0.75));
        }

        .fr-orbit-root .fr-orbit-ring-2 {
          border-color: var(--fast-orbit-ring-2, rgba(205, 224, 252, 0.50));
          box-shadow: 0 0 35px var(--fast-orbit-shadow, rgba(8, 105, 245, 0.07));
        }

        .fr-orbit-root .fr-ticket-glow {
          background: radial-gradient(
            circle,
            var(--fast-glow-ticket, rgba(98, 165, 255, 0.45)) 0%,
            var(--fast-glow-ticket-core, rgba(8, 105, 245, 0.22)) 55%,
            transparent 75%
          );
        }

        .fr-orbit-root .fr-orbit-badge {
          background-color: var(--fast-orbit-badge-bg, #EDF5FF);
          border-color: var(--fast-orbit-badge-border, #D0E2FC);
          color: var(--fast-orbit-badge-text, #0869F5);
        }

        .fr-orbit-root .fr-object {
          position: absolute;
          top: 50%;
          left: 50%;
          width: ${isMobile ? '50px' : '86px'};
          height: ${isMobile ? '50px' : '86px'};
          pointer-events: auto;
          will-change: transform, opacity;
          filter: drop-shadow(0 10px 14px rgba(8, 52, 118, 0.22));
        }

        .fr-orbit-root .fr-object.fr-money {
          width: ${isMobile ? '60px' : '102px'};
          height: ${isMobile ? '50px' : '86px'};
        }

        .fr-orbit-root .fr-object svg {
          display: block;
          width: 100%;
          height: 100%;
          overflow: visible;
          animation: fr-icon-float 3.5s ease-in-out infinite;
        }

        .fr-orbit-root .fr-orbit-card {
          border-radius: 22px;
          pointer-events: auto;
          will-change: transform, opacity;
        }

        .fr-orbit-root .fr-ticket-holder {
          position: relative;
          width: 100%;
          height: 100%;
          pointer-events: auto;
          animation: fr-ticket-float 4s ease-in-out infinite;
        }

        .fr-orbit-root .fr-ticket-depth {
          position: absolute;
          inset: 0;
          border-radius: 18px;
          background: linear-gradient(135deg, #7c5019, #56340a);
          transform: translate3d(0, 7px, -6px);
          filter: drop-shadow(0 20px 32px rgba(8, 52, 118, 0.28));
        }

        .fr-orbit-root .fr-ticket {
          position: absolute;
          inset: 0;
          border-radius: 18px;
          display: flex;
          background: linear-gradient(
            135deg,
            #fff6cd 0%,
            #fedf7b 24%,
            #e2a42b 54%,
            #fff1ba 78%,
            #caa13a 100%
          );
          border: 2px solid #fff5cc;
          box-shadow:
            inset 0 2px 2px rgba(255, 255, 255, 0.95),
            inset 0 -3px 4px rgba(115, 75, 18, 0.45);
          overflow: hidden;
        }

        .fr-orbit-root .fr-ticket-stub {
          position: relative;
          width: ${isMobile ? '36px' : '54px'};
          flex-shrink: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          border-right: 2px dashed #b28543;
          background: rgba(255, 248, 214, 0.25);
        }

        .fr-orbit-root .fr-stub-brand {
          writing-mode: vertical-rl;
          transform: rotate(180deg);
          font-size: ${isMobile ? '9.5px' : '10.5px'};
          font-weight: 800;
          letter-spacing: 0.22em;
          color: #7a5018;
          opacity: 0.88;
        }

        .fr-orbit-root .fr-ticket-main {
          position: relative;
          flex: 1;
          padding: ${isMobile ? '8px 10px' : '13px 18px 13px 14px'};
          display: flex;
        }

        .fr-orbit-root .fr-ticket-inner {
          position: relative;
          width: 100%;
          border: 1.5px dashed #b28543;
          border-radius: 10px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: ${isMobile ? '2px' : '4px'};
          padding: ${isMobile ? '4px 8px' : '6px 12px'};
        }

        .fr-orbit-root .fr-ticket-label {
          position: relative;
          z-index: 2;
          font-size: ${isMobile ? '10px' : '11.5px'};
          font-weight: 700;
          letter-spacing: 0.05em;
          text-transform: uppercase;
          color: #724b16;
          text-shadow: 0 1px 0 rgba(255, 250, 220, 0.8);
        }

        .fr-orbit-root .fr-number {
          position: relative;
          z-index: 2;
          color: #165b3b;
          font-size: ${isMobile ? 'clamp(20px, 4.5vw, 38px)' : 'clamp(28px, 5vw, 38px)'};
          font-weight: 950;
          letter-spacing: ${isMobile ? '1.2px' : '1.8px'};
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
          line-height: 1;
          text-shadow: 0 1px 0 #fff6c8;
        }

        .fr-orbit-root .fr-shine {
          position: absolute;
          inset: 0;
          z-index: 1;
          pointer-events: none;
          background: linear-gradient(
            110deg,
            transparent 20%,
            rgba(255, 255, 255, 0.7) 45%,
            transparent 60%
          );
          background-size: 260% 100%;
          animation: fr-shine-move 5s ease-in-out infinite;
        }

        .fr-orbit-root .fr-speed {
          position: absolute;
          left: ${isMobile ? '-70px' : '-115px'};
          top: ${isMobile ? '8px' : '14px'};
          width: ${isMobile ? '110px' : '165px'};
          height: ${isMobile ? '85px' : '120px'};
          transform: rotate(-8deg) scale(${isMobile ? '0.75' : '1'});
          z-index: -1;
        }

        .fr-orbit-root .fr-speed i {
          position: absolute;
          right: 0;
          display: block;
          height: 5px;
          border-radius: 50px;
          background: linear-gradient(90deg, transparent, #ffc34a, #ffea94, transparent);
          filter: drop-shadow(0 0 5px #ffc642);
          animation: fr-speed-motion 1s ease-in-out infinite;
        }

        .fr-orbit-root .fr-speed i:nth-child(1) { top: 12px; width: 120px; }
        .fr-orbit-root .fr-speed i:nth-child(2) { top: 34px; width: 155px; animation-delay: -0.2s; }
        .fr-orbit-root .fr-speed i:nth-child(3) { top: 58px; width: 95px; animation-delay: -0.4s; }
        .fr-orbit-root .fr-speed i:nth-child(4) { top: 82px; width: 140px; animation-delay: -0.6s; }
        .fr-orbit-root .fr-speed i:nth-child(5) { top: 104px; width: 90px; animation-delay: -0.8s; }

        .fr-orbit-root .fr-star {
          position: absolute;
          z-index: 25;
          color: #f8bf35;
          pointer-events: none;
          font-size: 22px;
          animation: fr-sparkle 2.4s ease-in-out infinite;
        }

        .fr-orbit-root .fr-star-1 { top: 18%; left: 36%; }
        .fr-orbit-root .fr-star-2 { top: 30%; right: 14%; animation-delay: -0.8s; }
        .fr-orbit-root .fr-star-3 { bottom: 18%; left: 20%; animation-delay: -1.5s; }

        @keyframes fr-ticket-float {
          0%, 100% {
            transform: perspective(1000px) translateY(0) rotate(-6deg) rotateX(6deg) rotateY(-10deg);
          }
          50% {
            transform: perspective(1000px) translateY(-10px) rotate(-2deg) rotateX(-3deg) rotateY(7deg);
          }
        }

        @keyframes fr-icon-float {
          0%, 100% { transform: rotate(-8deg) scale(1); }
          50% { transform: rotate(10deg) scale(1.06); }
        }

        @keyframes fr-shine-move {
          0%, 30% { background-position: 130% 0; }
          70%, 100% { background-position: -140% 0; }
        }

        @keyframes fr-speed-motion {
          0% { opacity: 0; transform: translateX(25px) scaleX(0.7); }
          45% { opacity: 1; }
          100% { opacity: 0; transform: translateX(-45px) scaleX(1.2); }
        }

        @keyframes fr-sparkle {
          0%, 100% { opacity: 0.2; transform: scale(0.6) rotate(0deg); }
          50% { opacity: 1; transform: scale(1.2) rotate(75deg); }
        }

        @media (prefers-reduced-motion: reduce) {
          .fr-orbit-root *,
          .fr-orbit-root *::before,
          .fr-orbit-root *::after {
            animation: none !important;
          }
        }
      `}</style>
    </div>
  );
}
