"use client";

import { useState } from "react";
import { CalendarCheck2, CalendarX2, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDate } from "@/lib/dates";

type BookedDate = { event_date: string; event_name: string };

export function DateAvailabilityChecker({ today, bookedDates }: { today: string; bookedDates: BookedDate[] }) {
  const [date, setDate] = useState("");
  const match = date ? bookedDates.find((booking) => booking.event_date === date) : undefined;

  return (
    <div>
      <Label htmlFor="availability-date" className="mb-1.5 text-[13px] font-medium text-foreground">
        Event date
      </Label>
      <div className="relative">
        <Input
          id="availability-date"
          type="date"
          min={today}
          value={date}
          onChange={(event) => setDate(event.target.value)}
          className="h-11 rounded-[var(--radius-control)] border-input bg-card px-3.5 text-sm"
          data-testid="availability-date-input"
        />
      </div>

      <div className="mt-3" aria-live="polite" data-testid="availability-result">
        {!date ? (
          <div className="flex items-start gap-2.5 border-y border-dashed border-border px-3.5 py-3 text-xs leading-5 text-muted-foreground">
            <Search className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            Pick a date to check it against your confirmed bookings.
          </div>
        ) : match ? (
          <div className="border-l-2 border-destructive bg-[var(--color-red-wash)] px-3.5 py-3 text-destructive">
            <p className="flex items-center gap-2 text-[13px] font-semibold">
              <CalendarX2 className="size-4" />
              Unavailable on {formatDate(date, "long")}
            </p>
            <p className="mt-1.5 text-xs leading-5">
              Already confirmed for <span className="font-semibold">{match.event_name}</span>. You can still create
              quotations for this date, but a second booking cannot be confirmed.
            </p>
          </div>
        ) : (
          <div className="border-l-2 border-primary bg-accent px-3.5 py-3 text-primary">
            <p className="flex items-center gap-2 text-[13px] font-semibold">
              <CalendarCheck2 className="size-4" />
              Available on {formatDate(date, "long")}
            </p>
            <p className="mt-1.5 text-xs leading-5">
              No confirmed booking exists on this date. The database enforces this again when you confirm a booking.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
