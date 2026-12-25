"use client";

import { useContactModal } from "@/hooks/use-contact-modal";
import { ContactModal } from "@/components/modals/contact-modal";

export function ContactModalHost() {
  const { contactId, closeContact } = useContactModal();
  if (!contactId) return null;
  return <ContactModal contactId={contactId} onClose={closeContact} />;
}
