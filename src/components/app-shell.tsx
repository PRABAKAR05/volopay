"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarRange, LayoutDashboard, LogOut, Menu, PlugZap, Plus } from "lucide-react";
import { Brand } from "@/components/brand";
import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { signOutAction } from "@/app/(auth)/actions";
import type { ProfileRow } from "@/lib/types";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard, isActive: (path: string) => path === "/dashboard" || path.startsWith("/quotes") },
  { href: "/bookings", label: "Bookings", icon: CalendarRange, isActive: (path: string) => path.startsWith("/bookings") },
  { href: "/integrations", label: "Claude integration", icon: PlugZap, isActive: (path: string) => path.startsWith("/integrations") },
] as const;

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("") || "QF";
}

export function AppShell({
  profile,
  children,
}: {
  profile: Pick<ProfileRow, "full_name" | "business_name" | "email">;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const userInitials = initials(profile.full_name);

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/88 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-3 px-4 sm:px-6 lg:px-8">
          <Brand href="/dashboard" subtitle="Event quotations" />

          <nav className="ml-6 hidden items-center gap-1 lg:flex" aria-label="Primary">
            {NAV_ITEMS.map((item) => {
              const active = item.isActive(pathname);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors",
                    active ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"
                  )}
                >
                  <Icon className="size-4" strokeWidth={active ? 2.3 : 2} />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <Link href="/quotes/new" className={cn(buttonVariants({ size: "sm" }), "h-9 rounded-lg px-3.5 shadow-[0_5px_14px_-6px_rgba(37,99,235,0.8)]")}>
              <Plus className="size-4" />
              New quote
            </Link>

            <div className="hidden items-center gap-1 border-l border-slate-200 pl-3 md:flex">
              <div className="flex items-center gap-2 rounded-lg px-2 py-1.5">
                <span className="flex size-8 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold text-white">
                  {userInitials}
                </span>
                <span className="hidden max-w-[150px] flex-col leading-tight xl:flex">
                  <span className="truncate text-[13px] font-semibold text-slate-800">{profile.full_name}</span>
                  <span className="truncate text-[11px] text-slate-500">{profile.business_name}</span>
                </span>
              </div>
              <form action={signOutAction}>
                <Button type="submit" variant="ghost" size="icon-lg" aria-label="Sign out" title="Sign out" className="rounded-lg text-slate-500 hover:text-slate-900">
                  <LogOut className="size-[17px]" />
                </Button>
              </form>
            </div>

            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger
                render={
                  <Button variant="ghost" size="icon-lg" className="rounded-lg md:hidden" aria-label="Open navigation menu" />
                }
              >
                <Menu className="size-5" />
              </SheetTrigger>
              <SheetContent side="right" className="w-[310px] max-w-[86vw] p-0">
                <SheetHeader className="border-b border-slate-200 px-5 py-5">
                  <SheetTitle className="sr-only">Navigation</SheetTitle>
                  <Brand href="/dashboard" subtitle="Event quotations" />
                  <SheetDescription className="sr-only">Primary navigation and account</SheetDescription>
                </SheetHeader>
                <div className="flex flex-1 flex-col px-3 py-4">
                  <nav className="flex flex-col gap-1" aria-label="Mobile">
                    {NAV_ITEMS.map((item) => {
                      const active = item.isActive(pathname);
                      const Icon = item.icon;
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={() => setOpen(false)}
                          className={cn(
                            "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium",
                            active ? "bg-blue-50 text-blue-700" : "text-slate-700 hover:bg-slate-100"
                          )}
                        >
                          <Icon className="size-4" />
                          {item.label}
                        </Link>
                      );
                    })}
                  </nav>
                  <div className="mt-auto rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <div className="flex items-center gap-3">
                      <span className="flex size-9 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
                        {userInitials}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">{profile.full_name}</p>
                        <p className="truncate text-xs text-slate-500">{profile.business_name}</p>
                      </div>
                    </div>
                    <p className="mt-3 truncate text-xs text-slate-500">{profile.email}</p>
                    <form action={signOutAction} className="mt-3">
                      <Button type="submit" variant="outline" className="w-full justify-center bg-white">
                        <LogOut className="size-4" />
                        Sign out
                      </Button>
                    </form>
                  </div>
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1240px] px-4 py-7 sm:px-6 sm:py-8 lg:px-8">{children}</main>
    </div>
  );
}
