"use client";

import Link from "next/link";
import { ContactDetail } from "@/components/ui/contact-detail";
import type { RefundRecord } from "@/lib/refunds-api";
import type { TeamRequest } from "@/lib/requests-api";
import type { Contact } from "@/lib/types";
import { Lozenge, Pill, buttonClass, type Tone } from "@/components/ui/primitives";
import { inr } from "@/lib/utils";

const fmtDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—";

const REFUND_TONE: Record<string, Tone> = {
  AI_TRIAGE: "brand",
  MANUAL_REVIEW: "warn",
  IN_PROCESS: "accent",
  COMPLETED: "success",
  DECLINED: "danger",
};

const CATEGORY_LABELS: Record<string, string> = {
  email_change: "Email change",
  certificate: "Certificate",
  payment_receipt: "Payment receipt",
  enrollment_change: "Enrollment",
  account_issue: "Account issue",
  other: "Other",
};

function categoryLabel(category: string): string {
  return CATEGORY_LABELS[category] ?? category.replaceAll("_", " ");
}

export function ContactRefundsList({
  refunds,
  onClose,
}: {
  refunds: RefundRecord[];
  onClose: () => void;
}) {
  if (refunds.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-line-2 px-3 py-3 text-xs text-mute">
        No refund requests for this contact.
      </p>
    );
  }
  return (
    <div className="grid gap-2">
      {refunds.map((refund) => (
        <div
          key={refund.id}
          className="rounded-lg border border-line px-3 py-2.5"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <b className="text-[13px] font-semibold">{refund.courseTitle}</b>
                <Pill tone={REFUND_TONE[refund.status] ?? "neutral"}>
                  {refund.status.replaceAll("_", " ")}
                </Pill>
              </div>
              <div className="mt-0.5 text-[11px] text-mute">
                {refund.amount === null ? "Amount unknown" : inr(refund.amount)} · requested{" "}
                {fmtDate(refund.createdAt)}
              </div>
              <p className="mt-1 line-clamp-2 text-xs text-ink-2">{refund.reason}</p>
            </div>
            <Link
              href={`/refunds?id=${encodeURIComponent(refund.id)}`}
              onClick={onClose}
              className={buttonClass("default", "sm")}
            >
              Open refund
            </Link>
          </div>
        </div>
      ))}
    </div>
  );
}

export function ContactRequestsList({
  requests,
  onClose,
}: {
  requests: TeamRequest[];
  onClose: () => void;
}) {
  if (requests.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-line-2 px-3 py-3 text-xs text-mute">
        No support requests for this contact.
      </p>
    );
  }
  return (
    <div className="grid gap-2">
      {requests.map((request) => (
        <div
          key={request.id}
          className="rounded-lg border border-line px-3 py-2.5"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <Lozenge>{categoryLabel(request.category)}</Lozenge>
                <Pill tone={request.status === "open" ? "warn" : "success"}>
                  {request.status}
                </Pill>
              </div>
              <p className="mt-1 text-xs text-ink-2">{request.request}</p>
              <div className="mt-0.5 font-mono text-[10px] text-mute">
                {request.id} · {fmtDate(request.createdAt)}
              </div>
            </div>
            <Link
              href={`/requests?request=${encodeURIComponent(request.id)}`}
              onClick={onClose}
              className={buttonClass("default", "sm")}
            >
              Open request
            </Link>
          </div>
        </div>
      ))}
    </div>
  );
}

export function ContactProfileHeader({ contact }: { contact: Contact }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 id="contact-modal-title" className="text-lg font-semibold tracking-[-0.01em]">
          {contact.name}
        </h2>
        <ContactLine contact={contact} />
        <div className="mt-1 text-[11px] text-mute">
          Source: {contact.source} · Added {fmtDate(contact.createdAt)} ·{" "}
          <span className="font-mono">{contact.id}</span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Lozenge tone={contact.kippsContactId ? "success" : "neutral"}>
          {contact.kippsContactId ? "Kipps synced" : "Not synced to Kipps"}
        </Lozenge>
      </div>
    </div>
  );
}

function ContactLine({ contact }: { contact: Contact }) {
  return (
    <div className="mt-1 text-[12px] text-ink-2">
      <ContactDetail value={contact.phone} kind="phone" />
      {contact.email ? (
        <>
          {" "}· <ContactDetail value={contact.email} kind="email" />
        </>
      ) : null}
    </div>
  );
}
