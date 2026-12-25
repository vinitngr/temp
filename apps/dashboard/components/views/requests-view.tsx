"use client";

import { ContactDetail } from "@/components/ui/contact-detail";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Chip, Lozenge, buttonClass } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/icons";
import { ContactLink } from "@/components/ui/contact-link";
import { listTeamRequests, reopenTeamRequest, resolveTeamRequest, type TeamRequest } from "@/lib/requests-api";
import { ago, parseTs } from "@/lib/utils";

type RequestTab = "open" | "resolved";
const CATEGORY_LABELS: Record<string, string> = { email_change: "Email change", certificate: "Certificate", payment_receipt: "Payment receipt", enrollment_change: "Enrollment", account_issue: "Account issue", other: "Other" };
const categoryLabel = (c: string) => CATEGORY_LABELS[c] ?? c.replaceAll("_", " ");

export function RequestsView({ focusRequestId }: { focusRequestId?: string }) {
  const [requests, setRequests] = useState<TeamRequest[]>([]);
  const [tab, setTab] = useState<RequestTab>("open");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [kippsInboxTemplate, setKippsInboxTemplate] = useState("");
  const [focusApplied, setFocusApplied] = useState(false);
  const [selected, setSelected] = useState<TeamRequest | null>(null);
  const focusRowRef = useRef<HTMLTableRowElement | null>(null);

  const refresh = useCallback(async (background = false) => {
    if (background) setRefreshing(true);
    else setLoading(true);
    try { setRequests(await listTeamRequests()); setError(""); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not load requests."); }
    finally { setLoading(false); setRefreshing(false); }
  }, []);

  useEffect(() => {
    let active = true;
    void listTeamRequests()
      .then((result) => { if (active) { setRequests(result); setError(""); } })
      .catch((err: unknown) => { if (active) setError(err instanceof Error ? err.message : "Could not load requests."); })
      .finally(() => { if (active) setLoading(false); });
    const timer = window.setInterval(() => { if (!document.hidden) void refresh(true); }, 15000);
    const onFocus = () => void refresh(true);
    window.addEventListener("focus", onFocus);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("focus", onFocus); };
  }, [refresh]);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/admin/settings", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return;
        const body = (await response.json()) as { server?: { kippsInboxUrl?: string } };
        const inbox = body.server?.kippsInboxUrl;
        if (!cancelled && inbox) { try { new URL(inbox); setKippsInboxTemplate(inbox); } catch { /* ignore */ } }
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  const counts = useMemo(() => ({
    open: requests.filter((r) => r.status === "open").length,
    resolved: requests.filter((r) => r.status === "resolved").length,
  }), [requests]);
  const rows = requests.filter((r) => r.status === tab);

  useEffect(() => {
    if (!focusRequestId || focusApplied || loading) return;
    const target = requests.find((r) => r.id === focusRequestId);
    if (!target) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTab(target.status);
    setFocusApplied(true);
    setSelected(target);
  }, [focusRequestId, focusApplied, loading, requests]);

  useEffect(() => {
    if (!focusRequestId || !focusApplied) return;
    focusRowRef.current?.scrollIntoView({ block: "center" });
  }, [focusRequestId, focusApplied, tab, requests]);

  async function updateStatus(row: TeamRequest) {
    setBusyId(row.id);
    setError("");
    try {
      const updated = row.status === "open" ? await resolveTeamRequest(row.id) : await reopenTeamRequest(row.id);
      setRequests((current) => current.map((r) => (r.id === updated.id ? updated : r)));
      setSelected((cur) => (cur?.id === updated.id ? updated : cur));
    } catch (err) { setError(err instanceof Error ? err.message : "Could not update this request."); }
    finally { setBusyId(null); }
  }

  function kippsChatUrl(phone: string) {
    if (!kippsInboxTemplate) return "";
    try { const url = new URL(kippsInboxTemplate); url.searchParams.set("phone", phone); return url.toString(); } catch { return ""; }
  }

  return (
    <main className="px-5 py-6 md:px-8">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs text-mute">Workspace / Support</div>
          <h1 className="mt-1 text-2xl font-semibold tracking-[-0.02em]">Requests</h1>
          <p className="mt-1 max-w-2xl text-sm text-mute">Learner requests logged by Kipps, ready for the team to review and resolve.</p>
        </div>
        <Button size="sm" disabled={refreshing} onClick={() => void refresh(true)} aria-label="Refresh requests" title="Refresh">
          <Icon name="refresh" size={14} className={refreshing ? "animate-spin" : ""} />
          {refreshing ? "Refreshing…" : "Refresh"}
        </Button>
      </header>

      <section className="mb-5 grid gap-3 sm:grid-cols-2" aria-label="Request summary">
        <button type="button" onClick={() => setTab("open")} className={`rounded-xl border px-4 py-4 text-left transition-colors ${tab === "open" ? "border-brand/30 bg-brand-bg/30" : "border-line bg-card hover:bg-col/40"}`}>
          <div className="flex items-center justify-between gap-2"><span className="text-xs font-medium text-mute">Open</span><Lozenge tone="warn">Needs attention</Lozenge></div>
          <div className="mt-2 text-2xl font-semibold">{counts.open}</div>
        </button>
        <button type="button" onClick={() => setTab("resolved")} className={`rounded-xl border px-4 py-4 text-left transition-colors ${tab === "resolved" ? "border-success/30 bg-success-bg/30" : "border-line bg-card hover:bg-col/40"}`}>
          <div className="flex items-center justify-between gap-2"><span className="text-xs font-medium text-mute">Resolved</span><Lozenge tone="success">Done</Lozenge></div>
          <div className="mt-2 text-2xl font-semibold">{counts.resolved}</div>
        </button>
      </section>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Chip active={tab === "open"} onClick={() => setTab("open")}>Open <span className="ml-1 opacity-70">{counts.open}</span></Chip>
        <Chip active={tab === "resolved"} onClick={() => setTab("resolved")}>Resolved <span className="ml-1 opacity-70">{counts.resolved}</span></Chip>
        <span className="ml-auto text-xs text-mute">Click a request to view details</span>
      </div>

      {error && <div role="alert" className="mb-4 rounded-lg border border-danger bg-danger-bg px-3 py-2 text-sm text-danger">{error}</div>}

      <div className="overflow-hidden rounded-xl border border-line bg-card">
        {loading ? (
          <p className="px-4 py-14 text-center text-sm text-mute">Loading requests…</p>
        ) : rows.length ? (
          <div className="divide-y divide-line">
            {rows.map((row) => {
              const chatUrl = kippsChatUrl(row.phone);
              const active = row.id === focusRequestId || row.id === selected?.id;
              return (
                <div key={row.id} ref={row.id === focusRequestId ? (focusRowRef as unknown as React.RefObject<HTMLDivElement>) : undefined}
                  onClick={() => setSelected(row)}
                  className={`cursor-pointer px-4 py-4 transition-colors hover:bg-hover ${active ? "bg-brand-bg/20" : ""}`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-semibold text-ink">{row.learnerName || "Learner"}</span>
                        <Lozenge>{categoryLabel(row.category)}</Lozenge>
                        <span className="text-[11px] text-mute">{ago(parseTs(row.createdAt))} ago</span>
                      </div>
                      <div className="mt-1 text-[12px] text-mute">
                        <ContactDetail value={row.phone} kind="phone" />
                        {row.email ? <> · <ContactDetail value={row.email} kind="email" /></> : ""}
                      </div>
                      <p className="mt-2 line-clamp-2 max-w-3xl text-[13px] leading-relaxed text-ink-2">{row.request}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2" onClick={(e) => e.stopPropagation()}>
                      {row.contactId && <ContactLink contactId={row.contactId} className={buttonClass("default", "sm")} title="Open contact profile" icon>Contact</ContactLink>}
                      {chatUrl && <a href={chatUrl} target="_blank" rel="noreferrer" className={buttonClass("default", "sm")} title="Open chat in Kipps"><Icon name="chat" size={13} />Chat</a>}
                      <Button size="sm" variant={row.status === "open" ? "pri" : "default"} disabled={busyId === row.id} onClick={() => void updateStatus(row)}>
                        {busyId === row.id ? "Saving…" : row.status === "open" ? "Resolve" : "Reopen"}
                      </Button>
                    </div>
                  </div>
                  {tab === "resolved" && row.resolvedBy?.name ? <div className="mt-2 text-[11px] text-mute">Resolved by {row.resolvedBy.name}</div> : null}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="px-5 py-16 text-center">
            <div className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-col text-mute"><Icon name={tab === "open" ? "check" : "chat"} size={18} /></div>
            <h2 className="mt-3 text-sm font-semibold">{tab === "open" ? "All caught up" : "No resolved requests yet"}</h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-mute">{tab === "open" ? "New learner requests from Kipps will appear here when they need team attention." : "Resolved requests will show here after the team handles them."}</p>
          </div>
        )}
      </div>

      {selected ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim p-5" onClick={(e) => { if (e.target === e.currentTarget) setSelected(null); }}>
          <div role="dialog" aria-modal="true" className="w-full max-w-[700px] overflow-hidden rounded-xl bg-card shadow-modal">
            <div className="flex items-center gap-2.5 border-b border-line px-[22px] py-3.5">
              <span className="rounded-[4px] bg-brand-bg px-2 py-0.5 text-[11px] font-semibold tracking-[0.04em] text-brand-dark uppercase">Request</span>
              <span className="font-mono text-xs text-mute">{selected.id}</span>
              <div className="ml-auto flex items-center gap-2">
                <Lozenge tone={selected.status === "open" ? "warn" : "success"}>{selected.status}</Lozenge>
                <button onClick={() => setSelected(null)} aria-label="Close" className="grid h-[30px] w-[30px] place-items-center rounded-md text-xl leading-none text-mute hover:bg-col hover:text-ink">×</button>
              </div>
            </div>
            <div className="grid gap-4 px-[22px] py-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-lg font-semibold">{selected.learnerName || "Learner"}</div>
                  <div className="mt-1 text-[12px] text-mute"><ContactDetail value={selected.phone} kind="phone" />{selected.email ? <> · <ContactDetail value={selected.email} kind="email" /></> : ""}</div>
                </div>
                <Lozenge>{categoryLabel(selected.category)}</Lozenge>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 text-[13px]">
                <div><div className="text-xs font-medium text-mute">Received</div><div className="mt-1">{new Date(selected.createdAt).toLocaleString()}</div></div>
                <div><div className="text-xs font-medium text-mute">Updated</div><div className="mt-1">{new Date(selected.updatedAt).toLocaleString()}</div></div>
              </div>
              <div>
                <div className="text-xs font-medium text-mute">Request</div>
                <p className="mt-1 whitespace-pre-wrap rounded-lg border border-line bg-col/30 px-3 py-3 text-[13px] leading-relaxed text-ink-2">{selected.request}</p>
              </div>
              {selected.resolvedBy?.name ? <div className="text-[12px] text-mute">Resolved by {selected.resolvedBy.name}</div> : null}
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
                {selected.contactId ? <ContactLink contactId={selected.contactId} className={buttonClass("default", "sm")} icon>Open contact</ContactLink> : null}
                {kippsChatUrl(selected.phone) ? <a href={kippsChatUrl(selected.phone)} target="_blank" rel="noreferrer" className={buttonClass("default", "sm")}><Icon name="chat" size={13} />Open chat in Kipps</a> : null}
                <Button size="sm" variant={selected.status === "open" ? "pri" : "default"} disabled={busyId === selected.id} onClick={() => void updateStatus(selected)}>
                  {busyId === selected.id ? "Saving…" : selected.status === "open" ? "Mark resolved" : "Reopen"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
