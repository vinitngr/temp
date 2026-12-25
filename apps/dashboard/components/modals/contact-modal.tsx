"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ContactDetail } from "@/components/ui/contact-detail";
import { Button, Pill, SectionLabel, buttonClass, type Tone } from "@/components/ui/primitives";
import { Select } from "@/components/ui/select";
import { panelSelectClass } from "@/components/course/course-ui";
import { useRefunds } from "@/hooks/use-refunds";
import { newEnrollmentHref, samePhone } from "@/lib/contact-links";
import { listTeamRequests, type TeamRequest } from "@/lib/requests-api";
import { getContact, updateContact } from "@/lib/tags-api";
import type { Contact, ContactEnrollmentRef, Tag } from "@/lib/types";
import { ContactRefundsList, ContactRequestsList } from "./contact-modal-parts";

const STATUS_TONE: Record<ContactEnrollmentRef["status"], Tone> = {
  active: "success",
  dropped: "danger",
  stalled: "warn",
  completed: "brand",
};
const PAYMENT_TONE: Record<ContactEnrollmentRef["paymentStatus"], Tone> = {
  paid: "success",
  unpaid: "danger",
  none: "neutral",
};
const PAYMENT_LABEL: Record<ContactEnrollmentRef["paymentStatus"], string> = {
  paid: "Payment paid",
  unpaid: "Payment unpaid",
  none: "No payment",
};
const fmtDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—";

export function ContactModal({
  contactId,
  onClose,
  assignableTags = [],
  canEdit = false,
  busy = null,
  onAssignTag,
  onRemoveTag,
  onSaved,
}: {
  contactId: string;
  onClose: () => void;
  assignableTags?: Tag[];
  canEdit?: boolean;
  busy?: string | null;
  onAssignTag?: (contact: Contact, tagId: string) => Promise<void> | void;
  onRemoveTag?: (contact: Contact, tag: Tag) => Promise<void> | void;
  onSaved?: (contact: Contact) => void;
}) {
  const { refunds, refresh: refreshRefunds } = useRefunds();
  const [contact, setContact] = useState<Contact | null>(null);
  const [requests, setRequests] = useState<TeamRequest[]>([]);
  const [requestsError, setRequestsError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [kippsInboxTemplate, setKippsInboxTemplate] = useState("");

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/admin/settings", { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) return;
        const body = (await r.json()) as { server?: { kippsInboxUrl?: string } };
        const inbox = body.server?.kippsInboxUrl;
        if (!cancelled && inbox) {
          try { new URL(inbox); setKippsInboxTemplate(inbox); } catch { /* ignore */ }
        }
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let active = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError("");
    setRequestsError("");
    void getContact(contactId)
      .then((next) => {
        if (active) {
          setContact(next);
          setName(next.name);
          setEmail(next.email ?? "");
        }
      })
      .catch((caught: unknown) => {
        if (active) setError(caught instanceof Error ? caught.message : "Could not load this contact.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    void listTeamRequests()
      .then((next) => {
        if (active) setRequests(next);
      })
      .catch((caught: unknown) => {
        if (active) setRequestsError(caught instanceof Error ? caught.message : "Could not load requests.");
      });
    void refreshRefunds().catch(() => undefined);
    return () => { active = false; };
  }, [contactId, reloadKey, refreshRefunds]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const contactRefunds = contact
    ? refunds.filter((r) => r.contactId === contact.id || samePhone(r.phone, contact.phone) || samePhone(r.conversationPhone, contact.phone))
    : [];
  const contactRequests = contact
    ? requests.filter((r) => r.contactId === contact.id || samePhone(r.phone, contact.phone) || Boolean(contact.email && r.email && contact.email.toLowerCase() === r.email.toLowerCase()))
    : [];
  const assignedIds = new Set((contact?.tags ?? []).map((t) => t.id));
  const availableTags = assignableTags.filter((t) => !assignedIds.has(t.id));
  const kippsChatUrl = (() => {
    if (!contact || !kippsInboxTemplate) return "";
    try { const url = new URL(kippsInboxTemplate); url.searchParams.set("phone", contact.phone); return url.toString(); } catch { return ""; }
  })();

  async function saveProfile() {
    if (!contact) return;
    setSaving(true);
    setError("");
    try {
      const next = await updateContact(contact.id, { name: name.trim(), email: email.trim() || null });
      setContact(next);
      setEditing(false);
      onSaved?.(next);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save contact.");
    } finally {
      setSaving(false);
    }
  }

  async function handleAssign(tagId: string) {
    if (!contact || !tagId || !onAssignTag) return;
    await onAssignTag(contact, tagId);
    const next = await getContact(contact.id).catch(() => null);
    if (next) { setContact(next); onSaved?.(next); }
  }

  async function handleRemove(tag: Tag) {
    if (!contact || !onRemoveTag) return;
    await onRemoveTag(contact, tag);
    const next = await getContact(contact.id).catch(() => null);
    if (next) { setContact(next); onSaved?.(next); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim p-5" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="contact-modal-title" className="flex max-h-[92vh] w-full max-w-[860px] flex-col overflow-hidden rounded-xl bg-card shadow-modal">
        <div className="flex flex-none items-center gap-2.5 border-b border-line px-[22px] py-3.5">
          <span className="rounded-[4px] bg-brand-bg px-2 py-0.5 text-[11px] font-semibold tracking-[0.04em] text-brand-dark uppercase">Contact profile</span>
          <span className="truncate font-mono text-xs text-mute">{contact?.name ?? contactId}</span>
          <button onClick={onClose} aria-label="Close" className="ml-auto grid h-[30px] w-[30px] place-items-center rounded-md text-xl leading-none text-mute hover:bg-col hover:text-ink">×</button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-[22px] py-5">
          {error ? (
            <div role="alert" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-danger bg-danger-bg px-3 py-2 text-[13px] text-danger">
              <span>{error}</span>
              <Button size="sm" onClick={() => setReloadKey((v) => v + 1)}>Retry</Button>
            </div>
          ) : null}
          {loading && !contact ? <p className="py-10 text-center text-[13px] text-mute">Loading contact…</p> : null}

          {contact ? (
            <div className="grid gap-5">
              <div className="rounded-xl border border-line bg-col/20 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    {!editing ? (
                      <>
                        <div id="contact-modal-title" className="text-lg font-semibold tracking-[-0.01em]">{contact.name}</div>
                        <div className="mt-1 text-[12px] text-mute">
                          <ContactDetail value={contact.phone} kind="phone" />
                          {contact.email ? <> · <ContactDetail value={contact.email} kind="email" /></> : <> · <span>No email</span></>}
                        </div>
                        <div className="mt-1 font-mono text-[10px] text-mute/70">{contact.id} · {contact.source}</div>
                      </>
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-2">
                        <label className="grid gap-1 text-[11px] font-medium text-mute">
                          Name
                          <input className="h-9 rounded-lg border border-line-2 bg-card px-3 text-[13px] text-ink outline-none focus:border-brand" value={name} onChange={(e) => setName(e.target.value)} />
                        </label>
                        <label className="grid gap-1 text-[11px] font-medium text-mute">
                          Email (for meet/access)
                          <input className="h-9 rounded-lg border border-line-2 bg-card px-3 text-[13px] text-ink outline-none focus:border-brand" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
                        </label>
                        <p className="sm:col-span-2 text-[11px] text-mute">Phone stays fixed because it is the contact identity.</p>
                      </div>
                    )}
                  </div>
                  {canEdit ? (
                    <div className="flex items-center gap-2">
                      {editing ? (
                        <>
                          <Button size="sm" variant="ghost" onClick={() => { setEditing(false); setName(contact.name); setEmail(contact.email ?? ""); }}>Cancel</Button>
                          <Button size="sm" variant="pri" disabled={saving || !name.trim()} onClick={() => void saveProfile()}>{saving ? "Saving…" : "Save"}</Button>
                        </>
                      ) : (
                        <Button size="sm" onClick={() => setEditing(true)}>Edit name/email</Button>
                      )}
                    </div>
                  ) : null}
                </div>
              </div>

              <section>
                <SectionLabel right={contact.tags.length}>Tags</SectionLabel>
                <div className="flex flex-wrap items-center gap-1.5">
                  {contact.tags.length === 0 ? <span className="text-xs text-mute">No tags yet.</span> : null}
                  {contact.tags.map((tag) => (
                    <span key={tag.id} title={`${tag.name} · ${tag.type}`} className="inline-flex items-center gap-1 rounded-full border border-line-2 bg-card px-2 py-0.5 text-[11px] font-medium text-ink-2">
                      <span>{tag.name}</span>
                      {canEdit && tag.type === "manual" && onRemoveTag ? (
                        <button type="button" aria-label={`Remove ${tag.name}`} className="text-mute hover:text-danger disabled:opacity-50" disabled={busy !== null} onClick={() => void handleRemove(tag)}>×</button>
                      ) : null}
                    </span>
                  ))}
                </div>
                {canEdit && availableTags.length > 0 && onAssignTag ? (
                  <div className="mt-2 max-w-xs">
                    <Select aria-label={`Add a tag to ${contact.name}`} className={`${panelSelectClass} h-8 w-full text-[12px]`} value="" disabled={busy !== null} placeholder="+ Add tag…" onChange={(value) => { if (value) void handleAssign(value); }} options={availableTags.map((tag) => ({ value: tag.id, label: tag.name }))} />
                  </div>
                ) : null}
              </section>

              <section>
                <SectionLabel right={<Link href={newEnrollmentHref({ name: contact.name, phone: contact.phone, email: contact.email })} onClick={onClose} className="font-medium text-brand hover:underline">+ Add enrollment</Link>}>
                  Enrollments · {contact.enrollments.length}
                </SectionLabel>
                {contact.enrollments.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-line-2 px-3 py-3 text-xs text-mute">Not enrolled in any course yet.</p>
                ) : (
                  <div className="grid gap-2">
                    {contact.enrollments.map((enrollment) => (
                      <div key={enrollment.id} className="rounded-lg border border-line px-3 py-2.5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <b className="text-[13px] font-semibold">{enrollment.courseTitle}</b>
                              <Pill tone={STATUS_TONE[enrollment.status] ?? "neutral"}>{enrollment.status}</Pill>
                              <Pill tone={PAYMENT_TONE[enrollment.paymentStatus] ?? "neutral"}>{PAYMENT_LABEL[enrollment.paymentStatus] ?? enrollment.paymentStatus}</Pill>
                            </div>
                            <div className="mt-0.5 text-[11px] text-mute">{enrollment.batchName ?? "Unassigned batch"} · {enrollment.progress}% progress · enrolled {fmtDate(enrollment.enrolledAt)}</div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Link href={`/enrollments?enrollment=${encodeURIComponent(enrollment.id)}`} onClick={onClose} className={buttonClass("default", "sm")}>Open enrollment</Link>
                            <Link href={`/courses/${encodeURIComponent(enrollment.courseId)}?tab=learners`} onClick={onClose} className={buttonClass("default", "sm")}>Course</Link>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section>
                <SectionLabel right={contactRefunds.length}>Refund requests</SectionLabel>
                <ContactRefundsList refunds={contactRefunds} onClose={onClose} />
              </section>

              <section>
                <SectionLabel right={contactRequests.length}>Support requests</SectionLabel>
                {requestsError ? <p className="mb-2 text-xs text-warn">{requestsError}</p> : null}
                <ContactRequestsList requests={contactRequests} onClose={onClose} />
              </section>
            </div>
          ) : null}
        </div>

        <div className="flex flex-none flex-wrap items-center justify-end gap-2 border-t border-line px-[22px] py-3.5">
          {kippsChatUrl ? <a href={kippsChatUrl} target="_blank" rel="noreferrer" className={buttonClass("default", "sm")}>Open chat in Kipps</a> : null}
          {contact ? (
            <Link href={newEnrollmentHref({ name: contact.name, phone: contact.phone, email: contact.email })} onClick={onClose} className={buttonClass("pri", "sm")}>Add enrollment</Link>
          ) : null}
          <Button size="sm" onClick={onClose}>Close</Button>
        </div>
      </div>
    </div>
  );
}
