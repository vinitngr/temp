"use client";

import { useEffect, useState, type ReactNode } from "react";
import { KFlowLogo } from "@/components/ui/kflow-logo";

interface AuthCardProps {
  title: string;
  subtitle: string;
  children: ReactNode;
}

type WorkspaceBrand = { name: string; logoUrl: string | null };
const BRAND_CACHE_KEY = "kflow.workspace.brand";

function readCachedBrand(): WorkspaceBrand {
  if (typeof window === "undefined") return { name: "KFlow", logoUrl: null };
  try {
    const raw = window.localStorage.getItem(BRAND_CACHE_KEY);
    if (!raw) return { name: "KFlow", logoUrl: null };
    const data = JSON.parse(raw) as Partial<WorkspaceBrand>;
    if (typeof data.name !== "string" || !data.name.trim()) return { name: "KFlow", logoUrl: null };
    return { name: data.name, logoUrl: typeof data.logoUrl === "string" ? data.logoUrl : null };
  } catch {
    return { name: "KFlow", logoUrl: null };
  }
}

export function AuthCard({ title, subtitle, children }: AuthCardProps) {
  const [brand, setBrand] = useState<WorkspaceBrand>(readCachedBrand);

  useEffect(() => {
    let alive = true;
    fetch("/api/auth/workspace", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!alive || !data?.name) return;
        const next = { name: String(data.name), logoUrl: data.logoUrl ? String(data.logoUrl) : null };
        setBrand(next);
        try { window.localStorage.setItem(BRAND_CACHE_KEY, JSON.stringify(next)); } catch {}
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-page bg-[linear-gradient(180deg,var(--color-col)_0%,var(--color-page)_38%)] px-5 py-10">
      <div className="w-full max-w-[400px]">
        <div className="rounded-xl border border-line bg-card p-7">
          <div className="mb-6 flex items-center gap-2.5">
            {brand.logoUrl ? (
              <img src={brand.logoUrl} alt={brand.name} className="h-[34px] w-[34px] rounded-md object-contain" />
            ) : (
              <KFlowLogo size={34} className="text-ink" />
            )}
            <span className="text-[15px] leading-none font-semibold tracking-[-0.01em]">{brand.name}</span>
          </div>

          <h1 className="text-[22px] leading-tight font-semibold tracking-[-0.02em]">{title}</h1>
          <p className="mt-1 mb-5 text-[13px] text-mute">{subtitle}</p>

          {children}
        </div>
      </div>
    </div>
  );
}
