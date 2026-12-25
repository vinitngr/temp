import { SessionGate } from "@/components/auth/session-gate";
import { AppShell } from "@/components/shell/app-shell";
import { RefundProvider } from "@/hooks/use-refunds";
import { ModalHost } from "@/components/modals/modal-host";
import { ContactModalHost } from "@/components/modals/contact-modal-host";
import { ContactPrivacyProvider } from "@/components/ui/contact-detail";
import { ContactModalProvider } from "@/hooks/use-contact-modal";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionGate>
      <ContactPrivacyProvider><RefundProvider><ContactModalProvider><AppShell>{children}</AppShell><ModalHost /><ContactModalHost /></ContactModalProvider></RefundProvider></ContactPrivacyProvider>
    </SessionGate>
  );
}
