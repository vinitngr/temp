"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/use-auth";
import { useKFlow } from "@/hooks/use-kflow";
import { useConfirm } from "@/hooks/use-confirm";
import { useTags } from "@/hooks/use-tags";
import { canManageTeam } from "@/lib/roles";
import type { Contact, Tag } from "@/lib/types";
import { AdminPanel, EmptyState, panelInputClass } from "@/components/course/course-ui";
import { ContactModal } from "@/components/modals/contact-modal";
import { ContactsTable } from "@/components/views/tags/contacts-table";
import { Button, Chip, Lozenge, SearchInput } from "@/components/ui/primitives";

const TAG_TYPE_LABELS: Record<string, string> = {
  manual: "Manual",
  enrollment: "Enrollment",
  payment: "Payment",
  kipps: "Kipps",
  refund: "Refund",
  wishlist: "Wishlist",
  waitlist: "Waitlist",
  campaign: "Campaign",
  system: "System",
};

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function TagsView({ focusContactId }: { focusContactId?: string }) {
  const router = useRouter();
  const { user } = useAuth();
  const { toast } = useKFlow();
  const { confirm, dialog } = useConfirm();
  const {
    tags,
    contacts,
    total,
    loading,
    error,
    searchContacts,
    createTag,
    deleteTag,
    assignContactTag,
    removeContactTag,
    syncContacts,
    syncContact,
  } = useTags();

  const canEdit = canManageTeam(user?.role ?? "");
  const [tab, setTab] = useState<"tags" | "contacts">("contacts");
  const sortedContacts = [...contacts].sort((a, b) => {
    const score = (c: typeof a) => c.tags.length * 10 + c.enrollments.length * 3 + (c.kippsContactId ? 1 : 0);
    return score(b) - score(a) || +new Date(b.createdAt) - +new Date(a.createdAt);
  });
  const [newTagName, setNewTagName] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [selectedContactId, setSelectedContactId] = useState<string | null>(focusContactId ?? null);
  const assignableTags = tags.filter((tag) => tag.type === "manual");

  useEffect(() => {
    if (!focusContactId) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTab("contacts");
    setSelectedContactId(focusContactId);
  }, [focusContactId]);

  function openContact(contactId: string) {
    setTab("contacts");
    setSelectedContactId(contactId);
    router.replace(`/admin/tags?contact=${encodeURIComponent(contactId)}`, { scroll: false });
  }

  function closeContact() {
    setSelectedContactId(null);
    router.replace("/admin/tags", { scroll: false });
  }

  async function handleCreateTag(event: React.FormEvent) {
    event.preventDefault();
    const name = newTagName.trim();
    if (!name) return;
    setBusy("create-tag");
    try {
      const tag = await createTag(name);
      setNewTagName("");
      toast(`Tag "${tag.name}" created`, tag.kippsTagId ? "Mirrored to Kipps" : "Saved locally");
    } catch (err) {
      toast("Could not create the tag", errorText(err, "Try again."));
    } finally {
      setBusy(null);
    }
  }

  async function handleDeleteTag(tag: Tag) {
    const ok = await confirm({
      title: `Delete "${tag.name}"?`,
      message:
        "It is removed from every contact in KFlow and Kipps. Enrollments and other source records are not changed.",
      confirmLabel: "Delete tag",
      danger: true,
    });
    if (!ok) return;
    setBusy(`delete-tag-${tag.id}`);
    try {
      await deleteTag(tag.id);
      toast(`Tag "${tag.name}" deleted`, "Removed locally and from Kipps.");
    } catch (err) {
      toast("Could not delete the tag", errorText(err, "Try again."));
    } finally {
      setBusy(null);
    }
  }

  async function handleSearch(event: React.FormEvent) {
    event.preventDefault();
    setBusy("search");
    try {
      await searchContacts(search);
    } catch (err) {
      toast("Could not search contacts", errorText(err, "Try again."));
    } finally {
      setBusy(null);
    }
  }

  async function handleAssign(contact: Contact, tagId: string) {
    if (!tagId) return;
    setBusy(`assign-${contact.id}`);
    try {
      await assignContactTag(contact.id, tagId);
      toast(`Tag added to ${contact.name}`, "Mirrored to Kipps when configured");
    } catch (err) {
      toast("Could not add the tag", errorText(err, "Try again."));
    } finally {
      setBusy(null);
    }
  }

  async function handleRemove(contact: Contact, tag: Tag) {
    const ok = await confirm({
      title: `Remove "${tag.name}" from ${contact.name}?`,
      message: "The tag is removed in KFlow and mirrored to Kipps when configured. The contact itself is kept.",
      confirmLabel: "Remove tag",
      danger: true,
    });
    if (!ok) return;
    setBusy(`remove-${contact.id}-${tag.id}`);
    try {
      await removeContactTag(contact.id, tag.id);
      toast(`Tag removed from ${contact.name}`, "Mirrored to Kipps when configured");
    } catch (err) {
      toast("Could not remove the tag", errorText(err, "Try again."));
    } finally {
      setBusy(null);
    }
  }

  async function handleSync() {
    setBusy("sync");
    try {
      const summary = await syncContacts();
      if (summary.skipped) {
        toast(
          "Kipps sync is off",
          "Set KIPPS_API_TOKEN on the API server to enable contact mirroring."
        );
        return;
      }
      const pulled = summary.pulled.created + summary.pulled.updated;
      toast(
        "Tags and contacts synced with Kipps",
        `Pulled ${pulled} contacts (${summary.pulled.created} new, ${summary.pulled.updated} updated) · ${summary.pulled.tagsImported} new tags · pushed ${summary.pushed}${summary.failed ? ` · ${summary.failed} failed` : ""}`
      );
    } catch (err) {
      toast("Kipps sync failed", errorText(err, "Local data is unchanged; try again later."));
    } finally {
      setBusy(null);
    }
  }

  async function handleSyncContact(contact: Contact) {
    setBusy(`sync-contact-${contact.id}`);
    try {
      const summary = await syncContact(contact.id);
      if (summary.skipped) {
        toast(
          "Kipps sync is off",
          "Set KIPPS_API_TOKEN on the API server to enable contact mirroring."
        );
        return;
      }
      toast(
        `${contact.name} synced with Kipps`,
        `${summary.pulled.tagsImported} new tags imported · tags pushed${summary.failed ? ` · ${summary.failed} failed` : ""}`
      );
    } catch (err) {
      toast("Could not sync contact with Kipps", errorText(err, "Try again."));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <header className="px-8 pt-[22px]">
        <div className="text-xs text-mute">Admin / Tags &amp; contacts</div>
        <h1 className="mt-0.5 mb-1 text-2xl font-semibold tracking-[-0.02em]">Tags &amp; contacts</h1>
        <div className="text-[13px] text-mute">
          Group contacts with tags. KFlow is the source of truth; changes mirror to Kipps when configured.
        </div>
      </header>

      <div className="px-8 pt-5 pb-11">
        {error ? (
          <div className="mb-3 rounded-lg border border-danger bg-danger-bg px-3 py-2 text-[13px] text-danger">
            {error}
          </div>
        ) : null}

        {loading ? (
          <div className="rounded-lg border border-line bg-card px-3.5 py-6 text-center text-[13px] text-mute">
            Loading tags and contacts…
          </div>
        ) : (
          <div>
            <div className="mb-3.5 flex flex-wrap gap-1.5">
              <Chip active={tab === "contacts"} onClick={() => setTab("contacts")}>
                Contacts · {total}
              </Chip>
              <Chip active={tab === "tags"} onClick={() => setTab("tags")}>
                Tags
              </Chip>
            </div>
            <div className="grid gap-[18px]">
            {tab === "tags" ? (
            <AdminPanel
              title="Tag catalog"
              sub="Manual tags can be assigned to contacts. Enrollment and unpaid/payment tags follow each learner's records."
              aside={
                <>
                  {canEdit ? (
                    <form onSubmit={handleCreateTag} className="flex items-center gap-2">
                      <input
                        className={`${panelInputClass} w-64`}
                        value={newTagName}
                        placeholder="New tag name"
                        onChange={(event) => setNewTagName(event.target.value)}
                      />
                      <Button size="sm" variant="pri" disabled={busy !== null || !newTagName.trim()}>
                        Add tag
                      </Button>
                    </form>
                  ) : null}
                  {canEdit ? (
                    <Button size="sm" disabled={busy !== null} onClick={() => void handleSync()}>
                      {busy === "sync" ? "Syncing…" : "Sync tags & contacts"}
                    </Button>
                  ) : null}
                </>
              }
            >
              {tags.length === 0 ? (
                <EmptyState>No tags yet. Add a manual tag above; enrollment tags appear automatically.</EmptyState>
              ) : (
                <div className="max-h-[calc(100vh-320px)] overflow-auto rounded-lg border border-line">
                  <table className="w-full border-collapse">
                    <thead className="sticky top-0 z-10">
                      <tr>
                        {["Tag", "Slug", "Type", "Kipps", ...(canEdit ? [""] : [])].map((heading, index) => (
                          <th
                            key={index}
                            className="bg-col px-3 py-2 text-left text-[11px] font-semibold tracking-[0.06em] text-mute uppercase"
                          >
                            {heading}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {tags.map((tag) => {
                        const deletable = canEdit && (tag.type === "manual" || tag.type === "kipps");
                        return (
                          <tr key={tag.id} className="border-t border-line">
                            <td className="px-3 py-2 text-[13px] font-medium">{tag.name}</td>
                            <td className="px-3 py-2 font-mono text-xs text-mute">{tag.slug}</td>
                            <td className="px-3 py-2">
                              <Lozenge tone={tag.type === "manual" ? "brand" : tag.type === "kipps" ? "accent" : "neutral"}>
                                {TAG_TYPE_LABELS[tag.type] ?? tag.type}
                              </Lozenge>
                            </td>
                            <td className="px-3 py-2">
                              <Lozenge tone={tag.kippsTagId ? "success" : "neutral"}>
                                {tag.kippsTagId ? "Synced" : "Local"}
                              </Lozenge>
                            </td>
                            {canEdit ? (
                              <td className="px-3 py-2 text-right">
                                {deletable ? (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    disabled={busy !== null}
                                    onClick={() => void handleDeleteTag(tag)}
                                  >
                                    Delete
                                  </Button>
                                ) : null}
                              </td>
                            ) : null}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </AdminPanel>
            ) : null}

            {tab === "contacts" ? (
            <AdminPanel
              title={`Contacts · ${total}`}
              sub="Assign manual tags here; enrollment and unpaid tags update from their source records."
              aside={
                <form onSubmit={handleSearch} className="flex items-center gap-2">
                  <SearchInput
                    value={search}
                    placeholder="Name, phone or email"
                    onChange={(event) => setSearch(event.target.value)}
                  />
                  <Button size="sm" disabled={busy !== null}>
                    Search
                  </Button>
                </form>
              }
            >
              {contacts.length === 0 ? (
                <EmptyState>
                  {search.trim() ? "No contacts match that search." : "No contacts yet."}
                </EmptyState>
              ) : (
                <ContactsTable
                  contacts={sortedContacts}
                  canEdit={canEdit}
                  busy={busy}
                  onOpenContact={openContact}
                  onRemove={(contact, tag) => void handleRemove(contact, tag)}
                  onSync={(contact) => void handleSyncContact(contact)}
                />
              )}
            </AdminPanel>
            ) : null}
            </div>
          </div>
        )}
      </div>
      {selectedContactId ? (
        <ContactModal
          contactId={selectedContactId}
          onClose={closeContact}
          assignableTags={assignableTags}
          canEdit={canEdit}
          busy={busy}
          onAssignTag={async (contact, tagId) => { await handleAssign(contact, tagId); }}
          onRemoveTag={async (contact, tag) => { await handleRemove(contact, tag); }}
        />
      ) : null}
      {dialog}
    </>
  );
}
