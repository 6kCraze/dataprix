import { Home } from "@/components/Home";
import model from "@/public/data/model.json";
import type { Model } from "@/lib/types";

export default function Page() {
  return <Home model={model as unknown as Model} />;
}
