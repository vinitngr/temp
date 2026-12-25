"use client";

import { ContactDetail } from "@/components/ui/contact-detail";
import { Button, Lozenge } from "@/components/ui/primitives";

import type { Contact, Tag } from "@/lib/types";

const fmtDate = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
    : "—";

export function ContactsTable({
  contacts,
  canEdit,
  busy,
  onOpenContact,
  onRemove,
  onSync,
}: {
  contacts: Contact[];
  canEdit: boolean;
  busy: string | null;
  onOpenContact: (contactId: string) => void;
  onRemove: (contact: Contact, tag: Tag) => void;
  onSync: (contact: Contact) => void;
}) {
  return (
    <div className="max-h-[calc(100vh-320px)] overflow-auto rounded-lg border border-line">
      <table className="w-full table-fixed border-collapse">
        <thead className="sticky top-0 z-10">
          <tr>
            {["Contact", "Tags", "Kipps"].map((heading) => (
              <th
                key={heading}
                className={`bg-col px-3 py-2 text-left text-[11px] font-semibold tracking-[0.06em] text-mute uppercase ${
                  heading === "Contact" ? "w-[30%]" : heading === "Tags" ? "w-[52%]" : "w-[18%]"
                }`}
              >
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {contacts.map((contact) => {

            return (
              <tr key={contact.id} className="border-t border-line align-top">
                <td className="px-3 py-2.5 text-[13px]">
                  <button
                    type="button"
                    onClick={() => onOpenContact(contact.id)}
                    title="Open contact profile"
                    className="block max-w-full truncate text-left font-semibold hover:text-brand hover:underline"
                  >
                    {contact.name}
                  </button>
                  <span className="block text-xs text-mute">
                    <ContactDetail value={contact.phone} kind="phone" />
                  </span>
                  {contact.email ? (
                    <span className="block truncate text-xs text-mute">
                      <ContactDetail value={contact.email} kind="email" />
                    </span>
                  ) : null}
                  <span className="block text-[11px] text-mute capitalize">
                    Source: {contact.source}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenContact(contact.id)}
                    className="mt-0.5 text-[11px] font-medium text-brand hover:underline"
                  >
                    View profile
                  </button>
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex max-h-24 flex-wrap items-center gap-1 overflow-y-auto pr-1">
                    {contact.tags.length === 0 ? (
                      <span className="text-xs text-mute">No tags</span>
                    ) : null}
                    {contact.tags.map((tag) => (
                      <span
                        key={tag.id}
                        title={tag.name}
                        className="inline-flex max-w-[160px] items-center gap-1 rounded-full border border-line-2 bg-card px-1.5 py-0.5 text-[10.5px] font-medium text-ink-2"
                      >
                        <span className="truncate">{tag.name}</span>
                        {canEdit && tag.type === "manual" ? (
                          <button
                            type="button"
                            aria-label={`Remove ${tag.name} from ${contact.name}`}
                            className="flex-none text-mute hover:text-danger"
                            disabled={busy !== null}
                            onClick={() => onRemove(contact, tag)}
                          >
                            ×
                          </button>
                        ) : null}
                      </span>
                    ))}
                  </div>

                </td>
                <td className="px-3 py-2.5">
                  <Lozenge tone={contact.kippsContactId ? "success" : "neutral"}>
                    {contact.kippsContactId ? "Synced" : "Not synced"}
                  </Lozenge>
                  {contact.kippsSyncedAt ? (
                    <div className="mt-1 text-[11px] text-mute" title={contact.kippsSyncedAt}>
                      {fmtDate(contact.kippsSyncedAt)}
                    </div>
                  ) : null}
                  {canEdit ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy !== null}
                      onClick={() => onSync(contact)}
                    >
                      {busy === `sync-contact-${contact.id}` ? "Syncing…" : "Sync"}
                    </Button>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
