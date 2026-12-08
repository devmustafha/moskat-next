import { getSiteDetails } from "@/lib/site-details-queries";
import { cn } from "@/lib/utils";

/** Opening hours for each service, as set at /admin/site. */
export async function OpeningHours({ className }: { className?: string }) {
  const { hours } = await getSiteDetails();
  return (
    <dl className={cn("divide-y border-y text-small", className)}>
      {hours.map((entry) => (
        <div key={entry.key} className="py-3">
          <dt className="flex items-center gap-2 font-medium">
            {entry.emergency && (
              <span aria-hidden="true" className="size-2 rounded-full bg-alert" />
            )}
            {entry.service}
          </dt>
          {entry.times.map((time) => (
            <dd key={`${time.days}-${time.hours}`} className="mt-1 flex justify-between gap-4">
              <span className="text-ink-muted">{time.days}</span>
              <span>{time.hours}</span>
            </dd>
          ))}
        </div>
      ))}
    </dl>
  );
}
