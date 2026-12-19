import { Landing } from "@/features/landing";
export const dynamic = "force-dynamic";
export default function Home() {
  return <Landing enabled={process.env.DEMO === "true"} />;
}
