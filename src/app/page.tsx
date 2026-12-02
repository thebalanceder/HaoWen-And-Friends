import Link from "next/link";
import { buttonClass } from "@/components/Button";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-4 p-6">
      <h1 className="text-3xl font-bold">KedaiAgent</h1>
      <p className="text-lg">Reads your WhatsApp orders, adds up what to make tonight, and drafts the replies. You tap to send.</p>
      <Link href="/demo" className={`${buttonClass()} self-start`}>Try demo</Link>
      <p className="text-sm text-neutral-500">No sign-up. You get your own copy of two sample shops for 24 hours.</p>
    </main>
  );
}
