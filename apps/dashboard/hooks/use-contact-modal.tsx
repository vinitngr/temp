"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";

type ContactModalContextValue = {
  contactId: string | null;
  openContact: (contactId: string) => void;
  closeContact: () => void;
};

const ContactModalContext = createContext<ContactModalContextValue | null>(null);

export function ContactModalProvider({ children }: { children: React.ReactNode }) {
  const [contactId, setContactId] = useState<string | null>(null);
  const openContact = useCallback((id: string) => setContactId(id), []);
  const closeContact = useCallback(() => setContactId(null), []);
  const value = useMemo(() => ({ contactId, openContact, closeContact }), [contactId, openContact, closeContact]);
  return <ContactModalContext.Provider value={value}>{children}</ContactModalContext.Provider>;
}

export function useContactModal() {
  const ctx = useContext(ContactModalContext);
  if (!ctx) throw new Error("useContactModal must be used within ContactModalProvider");
  return ctx;
}

export function useContactModalOptional() {
  return useContext(ContactModalContext);
}
