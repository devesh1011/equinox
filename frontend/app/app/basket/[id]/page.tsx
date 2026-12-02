import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getExchange } from "../../markets";
import { BasketDetail } from "./basket-detail";

export default function BasketPage({ params }: PageProps<"/app/basket/[id]">) {
  return (
    <div className="page">
      <Link href="/app" className="back">
        ← Portfolio
      </Link>
      <Suspense fallback={<div className="basket-skeleton" aria-busy="true" />}>
        <BasketView params={params} />
      </Suspense>
    </div>
  );
}

async function BasketView({ params }: { params: PageProps<"/app/basket/[id]">["params"] }) {
  const { id } = await params;
  if (!/^\d{1,19}$/.test(id)) notFound();
  const { markets, phoenix } = await getExchange();
  return <BasketDetail basketId={id} markets={markets} phoenix={phoenix} />;
}
