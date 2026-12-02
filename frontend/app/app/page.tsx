import { getExchange } from "./markets";
import { Portfolio } from "./portfolio";

export default async function PortfolioPage() {
  const { phoenix } = await getExchange();
  return <Portfolio phoenix={phoenix} />;
}
