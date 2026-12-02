'use client';

import Image from 'next/image';
import { useEffect, useRef } from 'react';
import useEmblaCarousel from 'embla-carousel-react';
import { ArrowRight } from 'lucide-react';
import './how-it-works-showcase.css';

const steps = [
  {
    id: 'criar',
    label: 'Criar',
    title: 'Você cria em 1 minuto',
    description: 'Informe o título do prêmio, a quantidade de cotas, o valor por número e sua chave Pix. Sua rifa já pode ir ao ar.',
    alt: 'Tela inicial do Fast Rifa com o botão Criar rifa',
  },
  {
    id: 'divulgar',
    label: 'Divulgar',
    title: 'Você divulga nas redes',
    description: 'Copie seu link ou gere uma imagem com QR Code para a página da rifa. Compartilhe nos grupos, no Status do WhatsApp e nos Stories. O link abre rápido no celular.',
    alt: 'Tela de divulgação com prévia da imagem e QR Code',
  },
  {
    id: 'escolher',
    label: 'Vender',
    title: 'Seu cliente escolhe e paga',
    description: 'O cliente escolhe os números da sorte, copia seu Pix, paga e envia o comprovante direto para o seu WhatsApp.',
    alt: 'Grade de cotas com um número selecionado e resumo da reserva',
  },
  {
    id: 'confirmar',
    label: 'Receber',
    title: 'Você recebe e confirma',
    description: 'O Pix cai direto na sua conta. Confira o pagamento e confirme as cotas com um toque no painel.',
    alt: 'Celular com a tela de confirmação de pagamento',
  },
  {
    id: 'bonus',
    label: 'Bônus',
    title: 'E muitos bônus',
    alt: 'Ilustração de um bilhete dourado, uma cartela física e uma roleta verde',
  },
] as const;

const bonusDescription = 'Roleta, descontos progressivos e outras promoções. Cartela pronta para impressão com a sua marca. Sorteador para lives e resultado da Loteria Federal.';

const mobile = '(max-width: 1023px)';

export default function HowItWorksShowcase() {
  const sectionRef = useRef<HTMLElement>(null);
  const [carouselRef, carousel] = useEmblaCarousel({
    active: false,
    loop: true,
    align: 'center',
    breakpoints: { [mobile]: { active: true } },
  });

  useEffect(() => {
    const section = sectionRef.current;
    if (!section || !('IntersectionObserver' in window)) return;

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      section.dataset.entered = 'true';
      observer.disconnect();
    }, { threshold: 0.18 });
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const section = sectionRef.current;
    if (!carousel || !section || !('IntersectionObserver' in window)) return;

    const compact = window.matchMedia(mobile);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false;
    let interacted = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function schedule() {
      clearTimeout(timer);
      if (!visible || interacted || !compact.matches || reducedMotion.matches || document.hidden) return;
      timer = setTimeout(() => {
        carousel?.scrollNext();
        schedule();
      }, 5200);
    }

    function stop() {
      interacted = true;
      clearTimeout(timer);
    }

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.intersectionRatio >= 0.55;
      schedule();
    }, { threshold: 0.55 });
    observer.observe(section);
    compact.addEventListener('change', schedule);
    reducedMotion.addEventListener('change', schedule);
    document.addEventListener('visibilitychange', schedule);
    section.addEventListener('focusin', stop);
    section.addEventListener('pointerdown', stop);

    return () => {
      observer.disconnect();
      clearTimeout(timer);
      compact.removeEventListener('change', schedule);
      reducedMotion.removeEventListener('change', schedule);
      document.removeEventListener('visibilitychange', schedule);
      section.removeEventListener('focusin', stop);
      section.removeEventListener('pointerdown', stop);
    };
  }, [carousel]);

  return (
    <section ref={sectionRef} id="como-funciona" aria-labelledby="como-funciona-titulo" className="fast-section-seam scroll-mt-20 fr-praticidade-section">
      <div className="mx-auto w-full max-w-[1400px] px-4 sm:px-8">
        <header className="fr-praticidade-header">
          <span>Praticidade de Ponta a Ponta</span>
          <h2 id="como-funciona-titulo" className="font-display font-bold text-[clamp(2rem,3.6vw,3.25rem)] leading-[1.06] tracking-[-0.04em] text-[#0D1729]">Criar, divulgar, vender e receber.</h2>
        </header>

        <div
          ref={carouselRef}
          className="fr-praticidade-viewport"
          role="region"
          aria-label="Etapas. Em telas pequenas, deslize ou use as setas do teclado."
          tabIndex={0}
          onKeyDown={(event) => {
            if (!carousel || !window.matchMedia(mobile).matches) return;
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            const jump = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            if (event.key === 'ArrowRight') carousel.scrollNext(jump);
            else carousel.scrollPrev(jump);
          }}
        >
          <ol className="fr-praticidade-steps">
            {steps.map((step, index) => {
              const isBonus = step.id === 'bonus';
              return (
                <li key={step.id} className="fr-praticidade-step">
                  <div className="fr-praticidade-step-content">
                    <article className="fast-card fr-praticidade-card">
                      <div className="fr-praticidade-visual" data-image={step.id}>
                        {isBonus ? (
                          <Image
                            className="fr-praticidade-bonus-art"
                            src="/images/praticidade/bonus-sem-fundo.webp"
                            alt={step.alt}
                            width={800}
                            height={600}
                            sizes="(min-width: 1024px) 260px, 350px"
                            draggable={false}
                          />
                        ) : (
                          <div className="fr-praticidade-device">
                            <div className="fr-praticidade-screen">
                              <Image src={`/images/praticidade/${step.id}.webp`} alt={step.alt} fill sizes="(min-width: 1024px) 260px, 350px" draggable={false} />
                            </div>
                          </div>
                        )}
                      </div>
                      <div className="fr-praticidade-copy">
                        <h3>{step.title}</h3>
                        <p>{'description' in step ? step.description : bonusDescription}</p>
                      </div>
                      <div className="fr-praticidade-marker" aria-hidden="true">
                        <span className="fast-glass-pill">{isBonus ? '+' : String(index + 1).padStart(2, '0')}</span>
                        <span>{step.label}</span>
                        {!isBonus && <ArrowRight className="fr-praticidade-arrow" size={15} />}
                      </div>
                    </article>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
}
