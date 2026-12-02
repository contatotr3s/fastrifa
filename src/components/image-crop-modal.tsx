'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Crop, Loader2, Move, ZoomIn, ZoomOut, X } from 'lucide-react';

interface ImageCropModalProps {
  /** Data URL ou URL externa (com CORS liberado) da imagem a recortar */
  src: string;
  /** Proporção do quadro de corte (largura / altura). Padrão 16:10 = 1.6 */
  aspect?: number;
  /** Proporção aproximada da área exibida no celular (guia tracejado). Padrão 2:1 */
  mobileAspect?: number;
  /** Largura da imagem final gerada */
  outputWidth?: number;
  /** Texto auxiliar opcional (ex.: "Foto 2 de 3") */
  subtitle?: string;
  onCancel: () => void;
  onApply: (dataUrl: string) => void;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

export default function ImageCropModal({
  src,
  aspect = 1.6,
  mobileAspect = 2,
  outputWidth = 1280,
  subtitle,
  onCancel,
  onApply,
}: ImageCropModalProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);

  const [frameW, setFrameW] = useState(0);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  // Centro da área visível em coordenadas naturais da imagem
  const [center, setCenter] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isApplying, setIsApplying] = useState(false);

  const isExternal = !src.startsWith('data:') && !src.startsWith('blob:');

  // Carrega a imagem para obter dimensões naturais
  useEffect(() => {
    let cancelled = false;
    setNatural(null);
    setLoadError(null);
    const img = new Image();
    if (isExternal) img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      imgRef.current = img;
      setNatural({ w: img.naturalWidth, h: img.naturalHeight });
      setCenter({ x: img.naturalWidth / 2, y: img.naturalHeight / 2 });
      setZoom(1);
    };
    img.onerror = () => {
      if (!cancelled) setLoadError('Não foi possível carregar a imagem para recorte.');
    };
    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [src, isExternal]);

  // Mede a largura do quadro (responsivo)
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const update = () => setFrameW(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Fecha com ESC
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onCancel();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  // Tamanho da área recortada em pixels naturais (independe do tamanho do quadro)
  const getSourceSize = useCallback(
    (z: number) => {
      if (!natural) return { sw: 0, sh: 0 };
      const sw = Math.min(natural.w, natural.h * aspect) / z;
      return { sw, sh: sw / aspect };
    },
    [natural, aspect]
  );

  const clampCenter = useCallback(
    (c: { x: number; y: number }, z: number) => {
      if (!natural) return c;
      const { sw, sh } = getSourceSize(z);
      return {
        x: Math.min(Math.max(c.x, sw / 2), natural.w - sw / 2),
        y: Math.min(Math.max(c.y, sh / 2), natural.h - sh / 2),
      };
    },
    [natural, getSourceSize]
  );

  const { sw, sh } = getSourceSize(zoom);
  const scale = sw > 0 && frameW > 0 ? frameW / sw : 0;
  const dispW = natural ? natural.w * scale : 0;
  const dispH = natural ? natural.h * scale : 0;
  const offsetX = frameW / 2 - center.x * scale;
  const offsetY = frameW / aspect / 2 - center.y * scale;

  function handleZoom(next: number) {
    const z = Math.min(Math.max(next, MIN_ZOOM), MAX_ZOOM);
    setZoom(z);
    setCenter((c) => clampCenter(c, z));
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!natural) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId || scale <= 0) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    setCenter((c) => clampCenter({ x: c.x - dx / scale, y: c.y - dy / scale }, zoom));
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (dragRef.current?.pointerId === e.pointerId) {
      dragRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        /* noop */
      }
    }
  }

  function handleWheel(e: React.WheelEvent<HTMLDivElement>) {
    if (!natural) return;
    handleZoom(zoom + (e.deltaY < 0 ? 0.1 : -0.1));
  }

  function handleApply() {
    const img = imgRef.current;
    if (!img || !natural) return;
    setIsApplying(true);
    try {
      const outW = Math.round(outputWidth);
      const outH = Math.round(outputWidth / aspect);
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Não foi possível inicializar o processador gráfico.');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, outW, outH);
      const c = clampCenter(center, zoom);
      ctx.drawImage(img, c.x - sw / 2, c.y - sh / 2, sw, sh, 0, 0, outW, outH);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      onApply(dataUrl);
    } catch {
      setLoadError(
        'Não foi possível recortar esta imagem (o servidor de origem bloqueia o processamento).'
      );
      setIsApplying(false);
    }
  }

  // Faixa visível no celular (proporção mais larga/baixa, centralizada verticalmente)
  const mobileBandPct = Math.min(100, (aspect / mobileAspect) * 100);
  const mobileBandTop = (100 - mobileBandPct) / 2;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0D1729]/55 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Recortar foto do prêmio"
    >
      <div className="fast-card w-full max-w-xl max-h-[95vh] overflow-y-auto p-4 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 font-display font-bold text-[#0D1729] text-[15px]">
              <Crop className="w-4 h-4 text-[#0869F5]" />
              <span>Ajustar enquadramento da foto</span>
            </div>
            <p className="text-[11px] text-[#526480] mt-0.5">
              Arraste para reposicionar e use o zoom. O quadro tem a mesma proporção exibida na
              página da rifa.
              {subtitle ? ` ${subtitle}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-full text-[#526480] hover:bg-[#F5F9FF] hover:text-[#0D1729] transition cursor-pointer"
            title="Cancelar"
            aria-label="Cancelar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Quadro de corte */}
        <div
          ref={frameRef}
          className="relative w-full overflow-hidden rounded-2xl bg-[#0D1729] select-none touch-none cursor-grab active:cursor-grabbing"
          style={{ aspectRatio: `${aspect}` }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
        >
          {natural && scale > 0 ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={src}
              crossOrigin={isExternal ? 'anonymous' : undefined}
              alt="Pré-visualização do recorte"
              draggable={false}
              className="absolute top-0 left-0 max-w-none pointer-events-none"
              style={{
                width: dispW,
                height: dispH,
                transform: `translate(${offsetX}px, ${offsetY}px)`,
              }}
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center text-white/80">
              {loadError ? (
                <span className="text-xs font-semibold px-4 text-center">{loadError}</span>
              ) : (
                <Loader2 className="w-6 h-6 animate-spin" />
              )}
            </div>
          )}

          {/* Grade de terços */}
          <div className="absolute inset-0 pointer-events-none">
            <div className="absolute top-0 bottom-0 left-1/3 w-px bg-white/45" />
            <div className="absolute top-0 bottom-0 left-2/3 w-px bg-white/45" />
            <div className="absolute left-0 right-0 top-1/3 h-px bg-white/45" />
            <div className="absolute left-0 right-0 top-2/3 h-px bg-white/45" />
          </div>

          {/* Área segura visível no celular */}
          <div
            className="absolute left-1.5 right-1.5 pointer-events-none border-2 border-dashed border-white/90 rounded-lg shadow-[0_0_0_9999px_rgba(13,23,41,0.28)]"
            style={{ top: `${mobileBandTop}%`, height: `${mobileBandPct}%` }}
          >
            <span className="absolute left-2 top-1.5 text-[9px] font-bold uppercase tracking-wide text-white bg-black/45 px-1.5 py-0.5 rounded">
              Área visível no celular
            </span>
          </div>

          {natural && (
            <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 text-[10px] font-bold text-white bg-black/50 px-2 py-0.5 rounded-full pointer-events-none">
              <Move className="w-3 h-3" />
              Arraste para mover
            </span>
          )}
        </div>

        {/* Barra de zoom */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => handleZoom(zoom - 0.1)}
            className="p-1.5 rounded-full text-[#0869F5] hover:bg-[#F5F9FF] transition cursor-pointer disabled:opacity-40"
            disabled={!natural || zoom <= MIN_ZOOM}
            aria-label="Diminuir zoom"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <input
            type="range"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.01}
            value={zoom}
            disabled={!natural}
            onChange={(e) => handleZoom(parseFloat(e.target.value))}
            className="flex-1 accent-[#0869F5] cursor-pointer"
            aria-label="Zoom"
          />
          <button
            type="button"
            onClick={() => handleZoom(zoom + 0.1)}
            className="p-1.5 rounded-full text-[#0869F5] hover:bg-[#F5F9FF] transition cursor-pointer disabled:opacity-40"
            disabled={!natural || zoom >= MAX_ZOOM}
            aria-label="Aumentar zoom"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <span className="w-10 text-right text-[11px] font-bold text-[#14213A] tabular-nums">
            {zoom.toFixed(1)}x
          </span>
        </div>

        {loadError && natural && (
          <div className="p-3 bg-[#FFF1F2] border border-[#FECDD3] text-[#BE123C] text-xs font-semibold rounded-[14px]">
            {loadError}
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="fast-btn-secondary px-5 py-2.5 text-xs font-bold cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleApply}
            disabled={!natural || isApplying}
            className="fast-btn-primary px-5 py-2.5 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {isApplying ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Crop className="w-3.5 h-3.5" />
            )}
            Aplicar corte
          </button>
        </div>
      </div>
    </div>
  );
}
