"use client";

import type { AdminSettingsDoc, ServerInfo, SettingFieldSpec } from "@/lib/types";
import { Button, Pill } from "@/components/ui/primitives";
import { Select } from "@/components/ui/select";
import {
  SettingRow,
  SettingsBody,
  SettingsCard,
  SettingsHead,
  settingsInput,
} from "@/components/ui/settings";
import { useKFlow } from "@/hooks/use-kflow";
import { PolicyFields } from "./policy-fields";

function CodeChip({ value }: { value: string }) {
  return (
    <span className="max-w-full truncate rounded-md bg-col px-2.5 py-1.5 font-mono text-[11px] font-medium text-mute" title={value}>
      {value}
    </span>
  );
}

/**
 * Settings → Payments: the org-owned gateway account plus the payment policy.
 *
 * Secrets are write-only (the API never echoes them) and blank inputs keep the
 * stored value. Razorpay test mode and KFlow's own Test checkout are supported.
 */
export function PaymentsTab({
  doc,
  server,
  fields,
  canEdit,
  onGatewayChange,
  onPolicyChange,
}: {
  doc: AdminSettingsDoc;
  server: ServerInfo | null;
  fields: SettingFieldSpec[];
  canEdit: boolean;
  onGatewayChange: (next: AdminSettingsDoc["paymentGateway"]) => void;
  onPolicyChange: (next: Record<string, unknown>) => void;
}) {
  const { toast } = useKFlow();
  const gateway = doc.paymentGateway;
  const configured = server?.paymentConfigured ?? false;

  return (
    <>
      <SettingsCard>
        <SettingsHead
          title="Payment gateway"
          desc="Choose Razorpay test mode or KFlow's built-in Test checkout. Money for Razorpay lands in your account; Test collects nothing."
          aside={
            <Pill tone={configured ? "success" : "warn"}>{configured ? "Configured" : "Not configured"}</Pill>
          }
        />
        <SettingsBody>
          <SettingRow title="Provider" desc="Razorpay payment links, or a self-hosted test checkout for demos.">
            <Select
              className={`${settingsInput} w-56`}
              value={gateway.provider}
              disabled={!canEdit}
              aria-label="Payment provider"
              options={[
                { value: "none", label: "Not set up" },
                { value: "razorpay", label: "Razorpay (test mode)" },
                { value: "test", label: "Test (KFlow own)" },
              ]}
              onChange={(value) => onGatewayChange({ ...gateway, provider: value as typeof gateway.provider })}
            />
          </SettingRow>

          {gateway.provider === "razorpay" ? (
            <>
              <SettingRow title="Razorpay key id" desc="Razorpay dashboard → Settings → API keys. Test keys start with rzp_test_.">
                <input
                  className={`${settingsInput} w-64 font-mono`}
                  value={gateway.razorpayKeyId}
                  disabled={!canEdit}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="rzp_test_..."
                  onChange={(event) => onGatewayChange({ ...gateway, razorpayKeyId: event.target.value })}
                />
              </SettingRow>
              <SettingRow title="Key secret" desc={gateway.razorpayKeySecretConfigured ? "Saved — leave blank to keep it." : "Required to create payment links."}>
                <input
                  className={`${settingsInput} w-64 font-mono`}
                  type="password"
                  value={gateway.razorpayKeySecret}
                  disabled={!canEdit}
                  autoComplete="new-password"
                  placeholder={gateway.razorpayKeySecretConfigured ? "••••••••" : ""}
                  onChange={(event) => onGatewayChange({ ...gateway, razorpayKeySecret: event.target.value })}
                />
              </SettingRow>
              <SettingRow title="Webhook secret" desc={gateway.razorpayWebhookSecretConfigured ? "Saved — leave blank to keep it." : "The secret you set when creating the webhook below."}>
                <input
                  className={`${settingsInput} w-64 font-mono`}
                  type="password"
                  value={gateway.razorpayWebhookSecret}
                  disabled={!canEdit}
                  autoComplete="new-password"
                  placeholder={gateway.razorpayWebhookSecretConfigured ? "••••••••" : ""}
                  onChange={(event) => onGatewayChange({ ...gateway, razorpayWebhookSecret: event.target.value })}
                />
              </SettingRow>
              <SettingRow
                title="Webhook URL"
                desc="Point the Razorpay webhook here. Subscribe it to: payment_link.paid, payment_link.partially_paid and payment.failed."
              >
                <div className="flex items-center gap-2">
                  <CodeChip value={server?.paymentWebhookUrl ?? "—"} />
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!server?.paymentWebhookUrl}
                    onClick={() => {
                      if (!server?.paymentWebhookUrl) return;
                      void navigator.clipboard?.writeText(server.paymentWebhookUrl);
                      toast("Webhook URL copied", undefined);
                    }}
                  >
                    Copy
                  </Button>
                </div>
              </SettingRow>
            </>
          ) : null}

          {gateway.provider === "test" ? (
            <>
              <SettingRow
                title="UPI ID (optional)"
                desc="Shown next to the mock QR on the test checkout page. Nothing is charged."
              >
                <input
                  className={`${settingsInput} w-64 font-mono`}
                  value={gateway.testUpiId}
                  disabled={!canEdit}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="demo@upi"
                  onChange={(event) => onGatewayChange({ ...gateway, testUpiId: event.target.value })}
                />
              </SettingRow>
              <SettingRow
                title="Webhook URL"
                desc="The test checkout page calls this real webhook URL when Pay is clicked — no external setup needed."
              >
                <div className="flex items-center gap-2">
                  <CodeChip value={server?.paymentWebhookUrl ?? "—"} />
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!server?.paymentWebhookUrl}
                    onClick={() => {
                      if (!server?.paymentWebhookUrl) return;
                      void navigator.clipboard?.writeText(server.paymentWebhookUrl);
                      toast("Webhook URL copied", undefined);
                    }}
                  >
                    Copy
                  </Button>
                </div>
              </SettingRow>
            </>
          ) : null}

          {gateway.provider === "none" ? (
            <SettingRow
              title="No gateway yet"
              desc="Pick Razorpay (test mode) or Test (KFlow own) to start creating payment links."
            />
          ) : null}
        </SettingsBody>
      </SettingsCard>

      <SettingsCard>
        <SettingsHead title="Payment policy" desc="Payment link lifetime, grace period, and how unpaid orders are handled." />
        <SettingsBody>
          <PolicyFields
            fields={fields}
            values={doc.paymentPolicy as unknown as Record<string, unknown>}
            canEdit={canEdit}
            onChange={onPolicyChange}
          />
        </SettingsBody>
      </SettingsCard>
    </>
  );
}
