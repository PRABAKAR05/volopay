"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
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
  const shouldReduceMotion = useReducedMotion();
  const userInitials = initials(profile.full_name);

  return (
    <div className="app-workspace min-h-dvh">
      <header className="sticky top-0 z-40 border-b border-[color:var(--color-ink)] bg-[var(--color-ink)] text-primary-foreground">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-3 px-4 sm:px-6 lg:px-8">
          <Brand href="/dashboard" subtitle="Event quotations" inverted />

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
                    "inline-flex h-9 items-center gap-2 rounded-[var(--radius-control)] px-3 text-sm font-medium transition-colors duration-[var(--dur-micro)]",
                    active ? "bg-primary text-primary-foreground" : "text-primary-foreground/65 hover:bg-primary-foreground/10 hover:text-primary-foreground"
                  )}
                >
                  <Icon className="size-4" strokeWidth={active ? 2.3 : 2} />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <Link href="/quotes/new" className={cn(buttonVariants({ size: "sm" }), "h-9 rounded-[var(--radius-control)] bg-primary-foreground px-3.5 text-foreground shadow-none hover:bg-[var(--color-paper-muted)]")}>
              <Plus className="size-4" />
              New quote
            </Link>

            <div className="hidden items-center gap-1 border-l border-primary-foreground/15 pl-3 md:flex">
              <div className="flex items-center gap-2 rounded-[var(--radius-control)] px-2 py-1.5">
                <span className="flex size-8 items-center justify-center rounded-full bg-primary-foreground/12 text-[11px] font-semibold text-primary-foreground">
                  {userInitials}
                </span>
                <span className="hidden max-w-[150px] flex-col leading-tight xl:flex">
                  <span className="truncate text-[13px] font-semibold text-primary-foreground">{profile.full_name}</span>
                  <span className="truncate text-[11px] text-primary-foreground/55">{profile.business_name}</span>
                </span>
              </div>
              <form action={signOutAction}>
                <Button type="submit" variant="ghost" size="icon-lg" aria-label="Sign out" title="Sign out" className="rounded-[var(--radius-control)] text-primary-foreground/65 hover:bg-primary-foreground/10 hover:text-primary-foreground">
                  <LogOut className="size-[17px]" />
                </Button>
              </form>
            </div>

            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger
                render={
                  <Button variant="ghost" size="icon-lg" className="rounded-[var(--radius-control)] text-primary-foreground hover:bg-primary-foreground/10 md:hidden" aria-label="Open navigation menu" />
                }
              >
                <Menu className="size-5" />
              </SheetTrigger>
              <SheetContent side="right" className="w-[310px] max-w-[86vw] p-0">
                <SheetHeader className="border-b border-border px-5 py-5">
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
                            "flex items-center gap-3 rounded-[var(--radius-control)] px-3 py-2.5 text-sm font-medium",
                            active ? "bg-accent text-accent-foreground" : "text-foreground hover:bg-muted"
                          )}
                        >
                          <Icon className="size-4" />
                          {item.label}
                        </Link>
                      );
                    })}
                  </nav>
                  <div className="mt-auto border-t border-border pt-4">
                    <div className="flex items-center gap-3">
                      <span className="flex size-9 items-center justify-center rounded-full bg-foreground text-xs font-semibold text-background">
                        {userInitials}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">{profile.full_name}</p>
                        <p className="truncate text-xs text-muted-foreground">{profile.business_name}</p>
                      </div>
                    </div>
                    <p className="mt-3 truncate text-xs text-muted-foreground">{profile.email}</p>
                    <form action={signOutAction} className="mt-3">
                      <Button type="submit" variant="outline" className="w-full justify-center bg-card">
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

      <motion.main
        key={pathname}
        initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: shouldReduceMotion ? 0 : 0.2, ease: [0.2, 0, 0, 1] }}
        className="mx-auto w-full max-w-[1240px] px-4 py-7 sm:px-6 sm:py-8 lg:px-8"
      >
        {children}
      </motion.main>
    </div>
  );
}
