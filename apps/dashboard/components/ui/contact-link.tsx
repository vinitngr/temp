"use client";

import Link from "next/link";
import { useContactModalOptional } from "@/hooks/use-contact-modal";
import { contactProfileHref } from "@/lib/contact-links";
import { Icon } from "@/components/ui/icons";

export function ContactLink({
  contactId,
  className,
  children,
  title,
  icon = false,
  "aria-label": ariaLabel,
}: {
  contactId: string | null | undefined;
  className?: string;
  children: React.ReactNode;
  title?: string;
  icon?: boolean;
  "aria-label"?: string;
}) {
  const modal = useContactModalOptional();
  const href = contactProfileHref(contactId ?? "");
  const content = icon ? <span className="inline-flex items-center gap-1.5">{<Icon name="user" size={13} />}{children}</span> : children;
  if (!contactId) {
    return <span className={className} title={title}>{content}</span>;
  }
  if (modal) {
    return (
      <button type="button" title={title} aria-label={ariaLabel} className={className} onClick={() => modal.openContact(contactId)}>
        {content}
      </button>
    );
  }
  return <Link href={href} className={className} title={title} aria-label={ariaLabel}>{content}</Link>;
}
