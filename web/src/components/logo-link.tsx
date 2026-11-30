"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { scrollToTop } from "@/lib/scroll-top";

/** The header logo: home from anywhere else; on the home page, a glide back to the top. */
export function LogoLink({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <Suspense fallback={<Link href="/" className={className}>{children}</Link>}>
      <Live className={className}>{children}</Live>
    </Suspense>
  );
}

function Live({ className, children }: { className?: string; children: React.ReactNode }) {
  const path = usePathname();
  return (
    <Link href="/" className={className} onClick={(e) => {
      if (path !== "/" || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      scrollToTop();
    }}>{children}</Link>
  );
}
