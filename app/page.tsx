import { Home } from "@/components/Home";
import type { Reply } from "@/components/sections/Engineer";
import type { Model } from "@/lib/types";
import engineer from "@/public/data/engineer.json";
import model from "@/public/data/model.json";

export default function Page() {
  const examples = (engineer.examples as Reply[]).filter((x) => !x.answer.includes("behind in front")); // one saved answer is badly worded
  const { right, asked } = engineer.evaluation;
  return <Home model={model as unknown as Model} examples={examples} score={{ right, asked }} />;
}
