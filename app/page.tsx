import { Monitor } from "@/components/monitor";
import { getPublicConfig } from "@/lib/config";

export const dynamic = "force-dynamic";

export default function Home() {
  const config = getPublicConfig();
  return (
    <div className="flex min-h-screen flex-1 items-center justify-center bg-black px-4 py-10 font-sans">
      <Monitor config={config} />
    </div>
  );
}
