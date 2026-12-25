"use client";

import { ContactDetail } from "@/components/ui/contact-detail";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useKFlow } from "@/hooks/use-kflow";
import { useConfirm } from "@/hooks/use-confirm";
import { useEnrollments } from "@/hooks/use-enrollments";
import { ContactLink } from "@/components/ui/contact-link";
import { messageOf } from "@/lib/course-api";
import { EnrollmentModal, type EnrollmentPrefill } from "@/components/modals/enrollment-modal";
import { DemoPendingPanel } from "@/components/views/enrollments/demo-pending-panel";
import { EnrollmentDetailModal } from "@/components/modals/enrollment-detail-modal";
import { Modal } from "@/components/ui/modal";
import { Button, Chip, Kpi, Pill } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/icons";
import { formatDateShort } from "@/lib/course-schedule";
import { inr } from "@/lib/utils";
import type { EnrollmentRowInfo } from "@/lib/types";

/**
 * Workspace-wide enrollment pipeline, backed by GET /api/admin/enrollments.
 *
 * Rows are enrollment + order truth from the API: payment state is gateway
 * (webhook) truth, not derived. Order-only rows (seat hold off) appear while a
 * payment is outstanding; the list refreshes on a light poll so a webhook
 * payment shows up without a manual reload.
 */

type Pipeline = "all" | "paid" | "awaiting" | "overdue" | "demo" | "dropped";

const PIPELINES: { id: Pipeline; label: string }[] = [
  { id: "all", label: "All" },
  { id: "paid", label: "Paid" },
  { id: "awaiting", label: "Awaiting payment" },
  { id: "overdue", label: "Overdue" },
  { id: "demo", label: "Demo pending" },
  { id: "dropped", label: "Dropped" },
];

function statusTone(status: string): Parameters<typeof Pill>[0]["tone"] {
  if (status === "active") return "success";
  if (status === "dropped") return "danger";
  if (status === "completed") return "brand";
  if (status === "stalled") return "warn";
  return "neutral";
}

function paymentPill(row: EnrollmentRowInfo) {
  const order = row.order;
  if (!order) return <Pill tone="neutral">No order</Pill>;
  if (order.status === "paid") return <Pill tone="success">Paid</Pill>;
  if (order.status === "failed") return <Pill tone="danger">Failed</Pill>;
  if (order.status === "cancelled") return <Pill tone="neutral">Cancelled</Pill>;
  if (order.status === "refunded") return <Pill tone="warn">Refunded</Pill>;
  if (order.status === "partially_refunded") return <Pill tone="warn">Partial refund</Pill>;
  if (order.overdue) return <Pill tone="danger">Overdue</Pill>;
  if (order.status === "pending") return <Pill tone="warn">Awaiting</Pill>;
  return <Pill tone="neutral">{order.status.replaceAll("_", " ")}</Pill>;
}

function RowActions({
  row,
  busy,
  onRegenerate,
  onMarkPaid,
  onDrop,
  onOpen,
}: {
  row: EnrollmentRowInfo;
  busy: boolean;
  onRegenerate: () => void;
  onMarkPaid: () => void;
  onDrop: () => void;
  onOpen: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative flex items-center justify-end gap-1.5">
      <ContactLink contactId={row.contactId} className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-line bg-card text-ink-2 transition-colors hover:bg-col" aria-label="Open contact" title="Open contact">
        <Icon name="user" size={14} />
      </ContactLink>
      <button className="inline-flex h-7 items-center rounded-md border border-line bg-card px-2.5 text-[12px] font-medium text-ink transition-colors hover:bg-col" onClick={onOpen}>Details</button>
      <button aria-label="More actions" title="More actions" className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-line bg-card text-ink-2 transition-colors hover:bg-col" onClick={() => setOpen((v) => !v)}>⋯</button>
      {open ? (
        <div className="absolute right-0 top-8 z-20 min-w-[170px] rounded-lg border border-line bg-card p-1 shadow-lg">
          {row.order?.paymentUrl && row.actions.hasPaymentLink ? <a href={row.order.paymentUrl} target="_blank" rel="noreferrer" className="block rounded-md px-2.5 py-2 text-[12px] text-ink-2 hover:bg-col hover:no-underline" onClick={() => setOpen(false)}>Open pay link</a> : null}
          {row.actions.canRegenerateLink ? <button disabled={busy} className="block w-full rounded-md px-2.5 py-2 text-left text-[12px] text-ink-2 hover:bg-col disabled:opacity-50" onClick={() => { setOpen(false); onRegenerate(); }}>New payment link</button> : null}
          {row.actions.canMarkPaid ? <button disabled={busy} className="block w-full rounded-md px-2.5 py-2 text-left text-[12px] text-ink-2 hover:bg-col disabled:opacity-50" onClick={() => { setOpen(false); onMarkPaid(); }}>Mark paid</button> : null}
          {row.kind === "enrollment" ? <Link href={`/courses/${row.courseId}?tab=learners`} className="block rounded-md px-2.5 py-2 text-[12px] text-ink-2 hover:bg-col hover:no-underline" onClick={() => setOpen(false)}>Open course</Link> : null}
          <ContactLink contactId={row.contactId} className="block w-full rounded-md px-2.5 py-2 text-left text-[12px] text-ink-2 hover:bg-col" icon>Open contact</ContactLink>
          {row.actions.canDrop ? <button disabled={busy} className="block w-full rounded-md px-2.5 py-2 text-left text-[12px] text-danger hover:bg-danger-bg disabled:opacity-50" onClick={() => { setOpen(false); onDrop(); }}>Drop learner</button> : null}
        </div>
      ) : null}
    </div>
  );
}

export function EnrollmentsView({
  focusEnrollmentId,
  focusOrderId,
  autoNew = false,
  prefill,
}: {
  focusEnrollmentId?: string;
  focusOrderId?: string;
  autoNew?: boolean;
  prefill?: EnrollmentPrefill;
}) {
  const { toast } = useKFlow();
  const { data } = useKFlow();
  const { confirm, dialog } = useConfirm();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { rows, counts, loading, error, busyId, reload, create, regenerate, markPaid, drop } =
    useEnrollments();
  const [filter, setFilter] = useState<Pipeline>("all");
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(Boolean(autoNew));
  const [markTarget, setMarkTarget] = useState<EnrollmentRowInfo | null>(null);
  const [markReason, setMarkReason] = useState("");
  const [markNote, setMarkNote] = useState("");
  const [selectedRowId, setSelectedRowId] = useState<string | null>(focusEnrollmentId ?? focusOrderId ?? null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelectedRowId(focusEnrollmentId ?? focusOrderId ?? null);
  }, [focusEnrollmentId, focusOrderId]);
  const selectedRow = rows.find(row => row.id === selectedRowId || row.order?.id === selectedRowId);

  function replaceParams(mutate: (params: URLSearchParams) => void) {
    const params = new URLSearchParams(searchParams.toString());
    mutate(params);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  function openDetails(row: EnrollmentRowInfo) {
    setSelectedRowId(row.id);
    replaceParams((params) => {
      if (row.kind === "enrollment") {
        // Keep an existing order link when it belongs to this row (refund →
        // enrollment deep links carry both); otherwise drop stale order state.
        if (searchParams.get("enrollment") !== row.id) params.delete("order");
        params.set("enrollment", row.id);
      } else {
        params.delete("enrollment");
        if (row.order?.id) params.set("order", row.order.id);
      }
    });
  }

  function closeDetails() {
    setSelectedRowId(null);
    replaceParams((params) => {
      params.delete("enrollment");
      params.delete("order");
    });
  }

  const liveCourses = useMemo(() => data.courses.filter((course) => course.status === "Live"), [data.courses]);

  const needle = search.trim().toLowerCase();
  const filtered = rows.filter((row) => {
    const order = row.order;
    if (needle) {
      const hay = [row.name, row.phone, row.email ?? "", row.courseTitle, row.id, row.order?.id ?? "", row.batchName ?? ""].join(" ").toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    if (filter === "all") return true;
    if (filter === "dropped") return row.status === "dropped";
    if (filter === "paid") return order?.status === "paid";
    if (filter === "overdue") return order?.overdue === true;
    if (filter === "awaiting")
      return (order?.status === "pending" || order?.status === "failed") && !order.overdue;
    return false; // "demo" is rendered from the separate panel below
  });

  async function runAction(row: EnrollmentRowInfo, action: (row: EnrollmentRowInfo) => Promise<void>, done: string) {
    try {
      await action(row);
      toast(done, undefined);
    } catch (caught) {
      toast(messageOf(caught, "Try again in a moment."), undefined);
    }
  }

  async function handleDrop(row: EnrollmentRowInfo) {
    const ok = await confirm({
      title: `Drop ${row.name} from ${row.courseTitle}?`,
      message: "The seat is released and any pending order is closed. This can't be undone.",
      confirmLabel: "Drop learner",
      danger: true,
    });
    if (!ok) return;
    await runAction(row, drop, "Learner dropped and the seat was released");
  }

  const actionBusy = (row: EnrollmentRowInfo) => busyId === row.id;

  return (
    <>
      <header className="px-8 pt-[22px]">
        <div className="text-xs text-mute">Growth / Enrollments</div>
        <h1 className="mt-0.5 mb-1 text-2xl font-semibold tracking-[-0.02em]">Enrollments</h1>
        <div className="text-[13px] text-mute">
          Every learner across courses, with where their seat and payment stand.
        </div>
      </header>

      <div className="px-8 pt-5 pb-11">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Kpi label="Enrollments" value={counts.total} detail={`${counts.total - counts.dropped} not dropped`} />
          <Kpi label="Paid" value={counts.paid} detail="confirmed by the gateway" />
          <Kpi label="Awaiting payment" value={counts.awaiting} detail="seat held, order pending" />
          <Kpi label="Overdue" value={counts.overdue} detail="past the workspace grace period" />
          <Kpi label="Dropped" value={counts.dropped} detail="seats released" />
        </div>

        <div className="mt-[18px] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap gap-1.5">
            {PIPELINES.map((p) => (
              <Chip key={p.id} active={filter === p.id} onClick={() => setFilter(p.id)}>
                {p.id === "all" ? `All (${rows.length})` : p.label}
              </Chip>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, phone, course…" className="h-9 w-[260px] rounded-lg border border-line-2 bg-card px-3 text-[13px] text-ink outline-none placeholder:text-mute focus:border-brand" />
            <Button size="sm" variant="ghost" onClick={() => void reload()} aria-label="Refresh enrollments" title="Refresh">
              <Icon name="refresh" size={14} />
            </Button>
            <Button size="sm" variant="nav" onClick={() => setModalOpen(true)}>+ New enrollment</Button>
          </div>
        </div>

        {error ? (
          <div className="mt-4 rounded-xl border border-line bg-card p-6 text-center text-[13px] text-danger">{error}</div>
        ) : null}
        {selectedRowId && !selectedRow && !loading && !error &&
          <p className="mt-4 rounded-lg border border-line bg-col p-3 text-xs text-mute">The linked enrollment is not in this list. Check that its order and course still exist.</p>}

        {selectedRow && <EnrollmentDetailModal row={selectedRow} busy={actionBusy(selectedRow)}
          linkedRefundOrderId={focusEnrollmentId && selectedRow.id === focusEnrollmentId ? focusOrderId : undefined}
          onClose={closeDetails}
          onRegenerate={() => void runAction(selectedRow, regenerate, "A fresh payment link was generated")}
          onMarkPaid={() => { setMarkReason(""); setMarkNote(""); setMarkTarget(selectedRow); }}
          onDrop={() => void handleDrop(selectedRow)} />}

        {modalOpen ? (
          <EnrollmentModal
            courses={liveCourses}
            initial={prefill}
            onClose={() => setModalOpen(false)}
            onCreate={async (input) => {
              const order = await create(input);
              toast(
                "Enrollment created",
                order.paymentUrl ? `Payment link ready: ${order.id}` : `Order ${order.id} is pending`,
              );
              return order;
            }}
          />
        ) : null}

        {markTarget ? (
          <Modal label="Manual payment" title="Mark as paid" sub={`${markTarget.name} · ${markTarget.courseTitle}`} onClose={() => setMarkTarget(null)} width={520}
            footer={<>
              <Button onClick={() => setMarkTarget(null)}>Cancel</Button>
              <Button variant="pri" disabled={actionBusy(markTarget)} onClick={() => void (async () => {
                const row = markTarget;
                setMarkTarget(null);
                await runAction(row, (r) => markPaid(r, { reason: markReason.trim() || undefined, note: markNote.trim() || undefined }), "Order marked paid");
              })()}>Mark paid</Button>
            </>}>
            <div className="space-y-3 px-[22px] pb-5">
              <p className="text-[12px] text-mute">Record this only after verifying the off-platform payment. Reason is saved in activity.</p>
              <label className="block">
                <div className="mb-1 text-[12px] font-medium text-ink">Reason</div>
                <input value={markReason} onChange={(e) => setMarkReason(e.target.value)} placeholder="e.g. UPI transfer verified" className="h-9 w-full rounded-lg border border-line-2 bg-card px-3 text-[13px] text-ink outline-none placeholder:text-mute focus:border-brand" />
              </label>
              <label className="block">
                <div className="mb-1 text-[12px] font-medium text-ink">Note (optional)</div>
                <textarea value={markNote} onChange={(e) => setMarkNote(e.target.value)} rows={3} placeholder="Reference / transaction id / context" className="w-full rounded-lg border border-line-2 bg-card px-3 py-2 text-[13px] text-ink outline-none placeholder:text-mute focus:border-brand" />
              </label>
            </div>
          </Modal>
        ) : null}

        {loading ? (
          <div className="mt-4 rounded-xl border border-line bg-card p-6 text-center text-[13px] text-mute">
            Loading enrollments…
          </div>
        ) : filter === "demo" ? (
          <DemoPendingPanel />
        ) : filtered.length === 0 ? (
          <div className="mt-4 rounded-xl border border-line bg-card p-6 text-center text-[13px] text-mute">
            No enrollments match this filter yet.
          </div>
        ) : (
          <table className="mt-4 w-full border-collapse overflow-hidden rounded-lg border border-line">
            <thead>
              <tr>
                {["Learner", "Course", "Batch", "Source", "Enrolled", "Payment", "Status", "Actions"].map((h) => (
                  <th key={h} className="border-b border-line bg-col px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.05em] text-mute">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => (
                <tr key={`${row.kind}:${row.id}`} className="border-t border-line hover:bg-col/40">
                  <td className="px-3 py-2.5">
                    <div className="text-[12.5px] font-semibold text-ink">{row.name}</div>
                    <div className="text-[11px] text-mute">
                      <ContactDetail value={row.phone} kind="phone" />
                      {row.email ? <> · <ContactDetail value={row.email} kind="email" /></> : ""}
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-mute/70">{row.id}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="text-[12.5px] text-ink">{row.courseTitle}</div>
                    <div className="text-[11px] text-mute">{inr(row.price)}</div>
                  </td>
                  <td className="px-3 py-2.5 text-[12.5px] text-ink-2">{row.batchName ?? "Unassigned"}</td>
                  <td className="px-3 py-2.5">
                    <Pill tone={row.source === "order" ? "brand" : row.source === "demo" ? "accent" : "neutral"}>
                      {row.source}
                    </Pill>
                  </td>
                  <td className="px-3 py-2.5 text-[12.5px] text-ink-2">
                    {row.enrolledAt ? formatDateShort(row.enrolledAt) : "—"}
                    {row.kind === "enrollment" ? <span className="ml-1 text-mute">· {row.progress}%</span> : null}
                  </td>
                  <td className="px-3 py-2.5">{paymentPill(row)}</td>
                  <td className="px-3 py-2.5">
                    {row.kind === "order" ? (
                      <Pill tone="neutral">order only</Pill>
                    ) : (
                      <Pill tone={statusTone(row.status)}>{row.status}</Pill>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <RowActions
                      row={row}
                      busy={actionBusy(row)}
                      onRegenerate={() => void runAction(row, regenerate, "A fresh payment link was generated")}
                      onMarkPaid={() => { setMarkReason(""); setMarkNote(""); setMarkTarget(row); }}
                      onDrop={() => void handleDrop(row)}
                      onOpen={() => openDetails(row)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <div className="mt-4 rounded-lg border border-line bg-col/40 px-3.5 py-2.5 text-[12px] text-mute">
          Payment state is confirmed by the gateway webhook; the board refreshes itself every few seconds.
        </div>
      </div>
      {dialog}
    </>
  );
}

