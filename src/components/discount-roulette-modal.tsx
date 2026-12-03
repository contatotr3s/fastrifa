'use client';

import React, { useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import './discount-roulette-halo.css';
import { Dices, X, CheckCircle2 } from 'lucide-react';
import {
  getRouletteSpinDistribution,
  pickWeightedRouletteSlice,
} from '@/lib/discounts';

const sliceColors = [
  { fill: '#D63838', text: '#FFFFFF' },
  { fill: '#F9B62C', text: '#0D1729' },
  { fill: '#0758CD', text: '#FFFFFF' },
  { fill: '#00844F', text: '#FFFFFF' },
];

const [red, yellow, blue, green] = sliceColors;
const palettes = {
  2: [red, green],
  3: [red, yellow, green],
  4: sliceColors,
  5: [red, yellow, { fill: '#00788E', text: '#FFFFFF' }, blue, green],
  6: [red, { fill: '#A84A00', text: '#FFFFFF' }, yellow, { fill: '#00788E', text: '#FFFFFF' }, blue, green],
};

// Aproxima a perda de velocidade por arrasto e atrito do protótipo a 60 Hz.
function spinProgress(progress: number) {
  const drag = -Math.log(0.996) * 60 * 5.6;
  const travel = (t: number) => -Math.expm1(-drag * t) / drag - t * Math.exp(-drag);
  return travel(progress) / travel(1);
}

function playTone(audio: AudioContext | null, frequency: number, length: number, delay = 0, volume = 0.08) {
  if (audio?.state !== 'running') return;
  const start = audio.currentTime + delay;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = 'triangle';
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.001, start + length);
  oscillator.connect(gain);
  gain.connect(audio.destination);
  oscillator.start(start);
  oscillator.stop(start + length);
  oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
}

interface DiscountRouletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  options: number[];
  brandColor?: 'blue' | 'green' | string | null;
  alreadyWonPercent?: number | null;
  minExclusivePercent?: number | null;
  spinRound?: number;
  requestSpin?: () => Promise<{ index: number; percent: number }>;
  onWin: (percent: number) => void;
}

export default function DiscountRouletteModal({
  isOpen,
  onClose,
  options,
  brandColor,
  alreadyWonPercent,
  minExclusivePercent,
  spinRound = 1,
  requestSpin,
  onWin,
}: DiscountRouletteModalProps) {
  const safeOptions = options && options.length >= 2 ? options.slice(0, 6) : [5, 10, 15, 20];
  const isGreen = brandColor === 'green';

  const [isSpinning, setIsSpinning] = useState(false);
  const [spinError, setSpinError] = useState<string | null>(null);
  const [rotation, setRotation] = useState(0);
  const [wonPercent, setWonPercent] = useState<number | null>(alreadyWonPercent || null);

  const wheel = useRef<SVGSVGElement>(null);
  const hub = useRef<HTMLDivElement>(null);
  const ripple = useRef<HTMLSpanElement>(null);
  const idle = useRef<Animation | null>(null);
  const landingTimer = useRef<number | null>(null);
  const [winningSlice, setWinningSlice] = useState<number | null>(null);
  const animation = useRef<Animation | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const audioClips = useRef<Partial<Record<'tick' | 'win', AudioBuffer>>>({});
  const spinId = useRef(0);

  useEffect(() => () => {
    spinId.current++;
    animation.current?.cancel();
    animation.current = null;
    if (landingTimer.current !== null) window.clearTimeout(landingTimer.current);
    void audio.current?.close().catch(() => {});
    audio.current = null;
    audioClips.current = {};
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setWonPercent(alreadyWonPercent ?? null);
      setIsSpinning(false);
      setSpinError(null);
    }
  }, [isOpen, alreadyWonPercent]);

  useEffect(() => {
    if (isOpen) setWinningSlice(null);
  }, [isOpen]);

  const distribution = getRouletteSpinDistribution(safeOptions, minExclusivePercent);
  const sortedEntries = [...distribution.entries].sort((a, b) => a.percent - b.percent);
  const palette = palettes[sortedEntries.length as keyof typeof palettes] ?? sliceColors;
  const coloredEntries = sortedEntries.map((entry, rank) => ({ ...entry, color: palette[rank] }));
  const renderedSlices = distribution.hasHigherOption
    ? coloredEntries.filter((entry) => entry.eligible)
    : coloredEntries;
  const wonColor = coloredEntries.find((entry) => entry.percent === wonPercent)?.color;
  const sliceAngle = 360 / renderedSlices.length;
  const maxOption = distribution.maxOption;
  const isRespin = Boolean(
    minExclusivePercent && minExclusivePercent > 0 && distribution.minEligiblePercent
  );

  const setHubColor = (angle: number) => {
    const index = Math.floor(((360 - angle % 360) % 360) / sliceAngle);
    const fill = renderedSlices[index % renderedSlices.length].color.fill;
    if (hub.current?.style.getPropertyValue('--wheel-halo') !== fill) {
      hub.current?.style.setProperty('--wheel-halo', fill);
    }
  };

  useEffect(() => {
    if (!isOpen || isSpinning || wonPercent !== null || alreadyWonPercent ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const motion = wheel.current?.animate?.(
      [{ transform: 'rotate(' + rotation + 'deg)' }, { transform: 'rotate(' + (rotation + 360) + 'deg)' }],
      { duration: 30000, iterations: Infinity },
    );
    idle.current = motion ?? null;
    if (!motion) return;
    let colorIndex = 0;
    hub.current?.style.setProperty('--wheel-halo', sliceColors[colorIndex].fill);
    const colorTimer = window.setInterval(() => {
      colorIndex = (colorIndex + 1) % sliceColors.length;
      hub.current?.style.setProperty('--wheel-halo', sliceColors[colorIndex].fill);
    }, 2000);
    return () => {
      window.clearInterval(colorTimer);
      motion?.cancel();
      idle.current = null;
    };
  }, [isOpen, isSpinning, wonPercent, alreadyWonPercent, rotation, sliceAngle]);

  if (!isOpen) return null;

  function playClip(name: 'tick' | 'win', volume: number) {
    const context = audio.current;
    const buffer = audioClips.current[name];
    if (context?.state !== 'running' || !buffer) return false;
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    gain.gain.value = volume;
    source.connect(gain);
    gain.connect(context.destination);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    source.start();
    return true;
  }

  async function handleSpin() {
    if (isSpinning || wonPercent) return;

    const id = ++spinId.current;
    let startRotation = rotation + (idle.current?.effect?.getComputedTiming().progress ?? 0) * 360;
    idle.current?.cancel();
    setRotation(startRotation);
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduceMotion) {
      ripple.current?.animate?.(
        [{ transform: 'scale(0.35)', opacity: 0.45 }, { transform: 'scale(1.65)', opacity: 0 }],
        { duration: 480, easing: 'ease-out' },
      );
    }
    try {
      if (!audio.current) {
        const context = new AudioContext();
        audio.current = context;
        for (const [name, file] of [['tick', 'wooden-clack'], ['win', 'winning2']] as const) {
          void fetch('/sounds/discount-roulette/' + file + '.mp3')
            .then((response) => {
              if (!response.ok) throw new Error('Som indisponível');
              return response.arrayBuffer();
            })
            .then((bytes) => context.decodeAudioData(bytes))
            .then((buffer) => { if (audio.current === context) audioClips.current[name] = buffer; })
            .catch(() => {});
        }
      }
      void audio.current.resume().catch(() => {});
    } catch {
      // O giro continua em navegadores que desativam áudio.
    }
    setSpinError(null);
    setIsSpinning(true);
    const initialAngle = startRotation;
    const pending = reduceMotion ? undefined : wheel.current?.animate?.(
      [{ transform: 'rotate(' + initialAngle + 'deg)' }, { transform: 'rotate(' + (initialAngle + 360) + 'deg)' }],
      { duration: 330, iterations: Infinity },
    );
    if (pending) animation.current = pending;

    const pendingAngle = () => initialAngle + (pending?.effect?.getComputedTiming().progress ?? 0) * 360;
    let readAngle = pendingAngle;
    let lastSlice = Math.floor(initialAngle / sliceAngle);
    let lastTick = -Infinity;
    let frame = 0;
    function tick(now: number) {
      if (spinId.current !== id || animation.current?.playState !== 'running') return;
      const angle = readAngle();
      const slice = Math.floor(angle / sliceAngle);
      if (slice !== lastSlice && now - lastTick >= 38) {
        const volume = Math.min(0.30, Math.max(0.08, (now - lastTick) * 0.003));
        if (!playClip('tick', volume)) {
          playTone(audio.current, 430, 0.046, 0, 0.038);
          playTone(audio.current, 810, 0.025, 0, 0.017);
        }
        lastTick = now;
      }
      if (slice !== lastSlice) setHubColor(angle);
      lastSlice = slice;
      frame = requestAnimationFrame(tick);
    }
    if (pending) frame = requestAnimationFrame(tick);

    function stopWithError(message: string) {
      const angle = pendingAngle();
      pending?.cancel();
      cancelAnimationFrame(frame);
      setRotation(angle);
      setSpinError(message);
      setIsSpinning(false);
    }

    let picked;
    try {
      picked = requestSpin ? await requestSpin() : pickWeightedRouletteSlice(safeOptions, minExclusivePercent);
    } catch (error) {
      if (spinId.current !== id) return;
      stopWithError(error instanceof Error ? error.message : 'Não foi possível girar a roleta.');
      return;
    }
    if (spinId.current !== id) return;
    const visualIndex = picked ? renderedSlices.findIndex((entry) => entry.index === picked.index) : -1;
    if (!picked || visualIndex < 0) {
      stopWithError('Atualize a campanha para consultar os descontos disponíveis.');
      return;
    }

    startRotation = pendingAngle();
    const chosenPercent = picked.percent;
    // Ponteiro está no topo (0 deg). Fatia i ocupa [i*sliceAngle, (i+1)*sliceAngle] a partir do topo em sentido horário.
    // Para alinhar o centro da fatia i com 0 deg após girar: rot = 360 - (i + 0.5) * sliceAngle
    const centerAngle =
      renderedSlices.length === 1 ? 0 : (visualIndex + 0.5) * sliceAngle;
    const targetMod = (360 - centerAngle + 360) % 360;
    const forwardDelta = (targetMod - (startRotation % 360) + 360) % 360;
    const finalRotation = startRotation + 360 * 8 + forwardDelta;
    animation.current?.cancel();

    if (!reduceMotion && wheel.current?.animate) {
      const running = wheel.current.animate(
        Array.from({ length: 33 }, (_, index) => ({
          transform: 'rotate(' + (startRotation + (finalRotation - startRotation) * spinProgress(index / 32)) + 'deg)',
        })),
        { duration: 5600, fill: 'forwards' },
      );
      animation.current = running;
      readAngle = () => {
        const progress = running.effect?.getComputedTiming().progress ?? 0;
        return startRotation + (finalRotation - startRotation) * spinProgress(progress);
      };
      if (!pending) frame = requestAnimationFrame(tick);
      try {
        await running.finished;
      } catch {
        return;
      } finally {
        cancelAnimationFrame(frame);
      }
    }
    if (spinId.current !== id) return;
    setRotation(finalRotation);
    setHubColor(finalRotation);
    setWinningSlice(visualIndex);
    if (!reduceMotion) {
      await new Promise<void>((resolve) => {
        landingTimer.current = window.setTimeout(resolve, 650);
      });
    }
    if (spinId.current !== id) return;
    landingTimer.current = null;
    if (!playClip('win', 0.34)) {
      playTone(audio.current, 523.25, 0.22);
      playTone(audio.current, 659.25, 0.23, 0.09);
      playTone(audio.current, 783.99, 0.35, 0.18);
      playTone(audio.current, 1046.5, 0.38, 0.28, 0.065);
    }
    setIsSpinning(false);
    setWonPercent(chosenPercent);
    onWin(chosenPercent);
    if (!reduceMotion) {
      try {
        confetti({
          particleCount: 70,
          spread: 65,
          origin: { y: 0.6 },
          colors: sliceColors.map(({ fill }) => fill),
        });
      } catch {}
    }
  }

  // Gera os caminhos SVG das fatias
  const cx = 140;
  const cy = 140;
  const r = 130;

  function polarToCartesian(angleDeg: number, radius: number) {
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    return {
      x: cx + radius * Math.cos(rad),
      y: cy + radius * Math.sin(rad),
    };
  }

  return (
    <div className="fixed inset-0 z-50 bg-[#0D1729]/60 backdrop-blur-md flex items-center justify-center p-4 overflow-x-hidden overflow-y-auto overscroll-contain animate-in fade-in duration-150">
      <div className="fast-card rounded-[28px] max-w-md w-full p-5 sm:p-7 space-y-4 text-center relative my-auto border border-[#D9E5F7] shadow-2xl">
        {spinError && <p role="alert" className="text-sm text-red-700">{spinError}</p>}
        <button
          type="button"
          onClick={onClose}
          disabled={isSpinning}
          aria-label="Fechar roleta de desconto"
          className="absolute right-4 top-4 p-2 rounded-full text-[#526480] hover:text-[#0D1729] hover:bg-[#F5F9FF] cursor-pointer disabled:opacity-40"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="space-y-2 pt-1">
          <div className="mx-7 inline-flex max-w-[calc(100%-3.5rem)] items-center justify-center gap-2 rounded-[14px] border border-[#F5D08A] bg-gradient-to-r from-[#FFF8EB] via-[#FEF3C7] to-[#FFFBEB] px-3 py-1.5 text-[13px] font-bold text-[#92400E]">
            <Dices aria-hidden="true" className="size-4 shrink-0 text-[#D97706]" />
            <span className="leading-snug motion-safe:animate-pulse">
              {isRespin
                ? 'Novo Giro Liberado • De ' + distribution.minEligiblePercent + '% a ' + maxOption + '% OFF'
                : 'Roleta da Sorte • Desconto Promocional' + (spinRound > 1 ? ' (' + spinRound + 'º Giro)' : '')}
            </span>
          </div>
          {wonPercent !== null ? (
            <>
              <h3 aria-live="polite" className="font-display text-xl font-bold leading-snug tracking-[-0.03em] text-[#0D1729]">
                <strong className="font-black">Parabéns!</strong>{' '}Você ganhou{' '}
                <strong className="fast-glass-pill discount-roulette-prize inline-block rounded-lg px-1.5 py-0.5 font-black"
                  style={wonColor && {
                    background: wonColor.fill,
                    color: wonColor.text,
                  }}>{wonPercent}%</strong>{' '}de desconto!
              </h3>
            </>
          ) : (
            <>
              <h3 className="font-display text-2xl font-bold tracking-[-0.03em] text-[#0D1729]">Gire e ganhe seu desconto!</h3>
              <p className="px-3 text-xs leading-relaxed text-[#475872]">
                {isRespin
                  ? 'Compra anterior confirmada! Agora você concorre apenas entre ' + distribution.minEligiblePercent + '% e ' + maxOption + '% OFF.'
                  : 'O desconto vale para todas as cotas selecionadas — você pode adicionar mais números mantendo o desconto.'}
              </p>
            </>
          )}
        </div>

        {/* Roda SVG + Ponteiro */}
        <div className="relative mx-auto flex aspect-square w-full max-w-[320px] select-none items-center justify-center overflow-clip">
          <svg
            ref={wheel}
            viewBox="0 0 280 280"
            className="h-full w-full"
            style={{ transform: 'rotate(' + rotation + 'deg)' }}
          >
            <circle cx={cx} cy={cy} r={r + 2} fill="#F5FAF8" stroke="#D9E5F7" strokeWidth="1.5" />
            {renderedSlices.length === 1 ? (
              <g key={`single-${renderedSlices[0].percent}`}>
                <circle
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill={renderedSlices[0].color.fill}
                  stroke="#FFFFFF"
                  strokeWidth="2.5"
                />
                <text
                  x={cx}
                  y={cy - r * 0.52}
                  fill={renderedSlices[0].color.text}
                  fontSize="20"
                  fontWeight="800"
                  textAnchor="middle"
                  dominantBaseline="middle"
                >
                  {renderedSlices[0].percent}%
                </text>
              </g>
            ) : (
              renderedSlices.map((entry, idx) => {
                const pct = entry.percent;
                const startAngle = idx * sliceAngle;
                const endAngle = (idx + 1) * sliceAngle;
                const start = polarToCartesian(endAngle, r);
                const end = polarToCartesian(startAngle, r);
                const largeArcFlag = sliceAngle > 180 ? 1 : 0;
                const d = [
                  `M ${cx} ${cy}`,
                  `L ${end.x} ${end.y}`,
                  `A ${r} ${r} 0 ${largeArcFlag} 1 ${start.x} ${start.y}`,
                  'Z',
                ].join(' ');

                const midAngle = startAngle + sliceAngle / 2;
                const labelPos = polarToCartesian(midAngle, r * 0.64);
                const { fill: fillColor, text: textColor } = entry.color;

                return (
                  <g key={entry.index}
                    className="transition-opacity duration-300 motion-reduce:transition-none"
                    opacity={winningSlice === null || winningSlice === idx ? 1 : 0.28}>
                    <path d={d} fill={fillColor} />
                    <text
                      x={labelPos.x}
                      y={labelPos.y}
                      fill={textColor}
                      fontSize={renderedSlices.length > 4 ? 20 : 26}
                      fontWeight="800"
                      textAnchor="middle"
                      dominantBaseline="middle"
                      transform={`rotate(${midAngle}, ${labelPos.x}, ${labelPos.y})`}
                    >
                      {pct}%
                    </text>
                  </g>
                );
              })
            )}
          </svg>
          <div ref={hub} className="absolute grid size-12 place-items-center sm:size-14">
            <span aria-hidden="true"
              className="discount-roulette-halo" />
            <span ref={ripple} aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full bg-[#14213A] opacity-0" />
            <button type="button" onClick={handleSpin} disabled={isSpinning || wonPercent !== null}
              aria-label={isSpinning ? 'Girando a roleta' : 'Girar roleta de desconto'}
              className="fast-btn-primary discount-roulette-spin-button group relative z-10 grid size-full touch-manipulation place-items-center rounded-full text-[11px] font-black tracking-wide">
              <span aria-hidden="true" className="absolute inset-[3px] -rotate-45 rounded-[50%_0_50%_50%] bg-[#14213A] transition-transform group-active:scale-95 motion-reduce:transition-none" />
              <span className="relative">GIRAR</span>
            </button>
          </div>
        </div>

        {/* Botão de Ação */}
        {wonPercent ? (
          <button
            type="button"
            onClick={onClose}
            className="relative z-10 fast-btn-primary w-full py-3.5 rounded-full text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Aplicar Desconto de {wonPercent}% OFF</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}
