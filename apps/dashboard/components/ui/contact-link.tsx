"use client";

import Link from "next/link";
import { useContactModalOptional } from "@/hooks/use-contact-modal";
import { contactProfileHref } from "@/lib/contact-links";

export function ContactLink({
  contactId,
  className,
  children,
  title,
}: {
  contactId: string | null | undefined;
  className?: string;
  children: React.ReactNode;
  title?: string;
}) {
  const modal = useContactModalOptional();
  const href = contactProfileHref(contactId ?? "");
  if (!contactId) {
    return <span className={className} title={title}>{children}</span>;
  }
  if (modal) {
    return (
      <button type="button" title={title} className={className} onClick={() => modal.openContact(contactId)}>
        {children}
      </button>
    );
  }
  return <Link href={href} className={className} title={title}>{children}</Link>;
}
