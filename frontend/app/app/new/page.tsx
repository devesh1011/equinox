import { Suspense } from "react";
import { CATALOG } from "../catalog";
import { getExchange } from "../markets";
import { Builder } from "./builder";

export default function NewBasketPage({ searchParams }: PageProps<"/app/new">) {
  return (
    <Suspense fallback={<div className="basket-skeleton" aria-busy="true" />}>
      <NewBasket searchParams={searchParams} />
    </Suspense>
  );
}

/** `?basket=<id>` starts the builder from an Explore basket. */
async function NewBasket({ searchParams }: { searchParams: PageProps<"/app/new">["searchParams"] }) {
  const { basket } = await searchParams;
  const preset = CATALOG.find((b) => b.id === basket);
  const { markets, phoenix } = await getExchange();
  return <Builder key={preset?.id ?? "blank"} markets={markets} phoenix={phoenix} preset={preset} />;
}
