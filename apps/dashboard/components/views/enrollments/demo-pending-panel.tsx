"use client";

import Link from "next/link";
import { ContactDetail } from "@/components/ui/contact-detail";
import { useKFlow } from "@/hooks/use-kflow";
import { formatDateShort } from "@/lib/course-schedule";

export function DemoPendingPanel() {
  const { data } = useKFlow();
  const pending = data.courses.flatMap((course) =>
    course.demoJoiners
      .filter((joiner) => joiner.status === "pending")
      .map((joiner) => ({
        id: joiner.id,
        name: joiner.name,
        phone: joiner.phone,
        email: joiner.email,
        courseTitle: course.title,
        requestedAt: joiner.requestedAt.slice(0, 10),
        preferredBatchName: joiner.preferredBatchId
          ? (course.batches.find((b) => b.id === joiner.preferredBatchId)?.name ?? "—")
          : null,
        href: `/courses/${course.id}?tab=demo`,
      })),
  );

  if (pending.length === 0) {
    return (
      <div className="mt-4 rounded-xl border border-line bg-card p-6 text-center text-[13px] text-mute">
        No demo joiners waiting for approval.
      </div>
    );
  }

  return (
    <table className="mt-4 w-full border-collapse overflow-hidden rounded-lg border border-line">
      <thead>
        <tr>
          {["Prospect", "Course", "Requested", "Preferred batch", "Action"].map((h) => (
            <th key={h} className="border-b border-line bg-col px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.05em] text-mute">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {pending.map((item) => (
          <tr key={item.id} className="border-t border-line hover:bg-col/40">
            <td className="px-3 py-2.5">
              <div className="text-[12.5px] font-semibold text-ink">{item.name}</div>
              <div className="text-[11px] text-mute">
                <ContactDetail value={item.phone} kind="phone" />
                {item.email ? <> · <ContactDetail value={item.email} kind="email" /></> : ""}
              </div>
            </td>
            <td className="px-3 py-2.5 text-[12.5px] text-ink-2">{item.courseTitle}</td>
            <td className="px-3 py-2.5 text-[12.5px] text-ink-2">{formatDateShort(item.requestedAt)}</td>
            <td className="px-3 py-2.5 text-[12.5px] text-ink-2">{item.preferredBatchName ?? "—"}</td>
            <td className="px-3 py-2.5 text-right">
              <Link
                href={item.href}
                className="inline-flex h-7 items-center rounded-md border border-line bg-card px-2.5 text-[12px] font-medium text-ink transition-colors hover:bg-col hover:no-underline"
              >
                Review
              </Link>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
