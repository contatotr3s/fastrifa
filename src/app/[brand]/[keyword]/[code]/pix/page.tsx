'use client';

import { Suspense, use } from 'react';
import { useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import PhysicalCartelaPixView from '@/components/physical-cartela-pix-view';

function BrandRafflePixPageContent({
  brand,
  keyword,
  code,
}: {
  brand: string;
  keyword: string;
  code: string;
}) {
  const searchParams = useSearchParams();
  const requestedOrganizerMode = searchParams.get('canal') === 'organizador';

  return (
    <PhysicalCartelaPixView
      brand={brand}
      keyword={keyword}
      code={code}
      requestedOrganizerMode={requestedOrganizerMode}
    />
  );
}

export default function BrandRafflePixPage({
  params,
}: {
  params: Promise<{ brand: string; keyword: string; code: string }>;
}) {
  const { brand, keyword, code } = use(params);

  return (
    <Suspense
      fallback={
        <div className="min-h-[100dvh] fast-hero-stage flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-[#00A868]" />
        </div>
      }
    >
      <BrandRafflePixPageContent brand={brand} keyword={keyword} code={code} />
    </Suspense>
  );
}
