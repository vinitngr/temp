# Payments (orders, Razorpay test mode, built-in test checkout)

How money moves: enroll → order → payment link → gateway webhook → paid.

## Providers

- **none**: no gateway configured; enrollment link creation returns 503.
- **razorpay**: Razorpay test-mode payment links (keys in Settings → Payments).
- **test**: KFlow's own demo gateway. No credentials or third-party account.
  `create_payment_link` returns `{KFLOW_API_PUBLIC_URL}/api/misc/test-pay/{link_id}`.
  That page is HTML served by the API, shows order/course/learner/amount/expiry,
  a blurred mock QR placeholder, and a Pay button. Clicking Pay (with a loader)
  POSTs to `/api/misc/test-pay/{link_id}/pay`, which builds a signed
  `payment.captured` event and POSTs it to the real
  `{KFLOW_API_PUBLIC_URL}/api/payments/webhook`. The normal webhook signature
  check, dedupe, and order/enrollment updates then run. Expired links show an
  expired state and refuse to pay (410). Optional `testUpiId` is display-only.
  Signing secret: `KFLOW_TEST_PAYMENT_WEBHOOK_SECRET` (test-only override).

## Layers

| Piece | Home | Knows about Razorpay? |
| --- | --- | --- |
| Order state machine, link timing, grace, partial-payment rules | `packages/core` (`payments.py`, `orders.py`) | no |
| Order/Enrollment/PaymentEvent persistence | `packages/db` | no |
| Provider-neutral gateway contract | `packages/payments` (`models.py`) | no |
| Razorpay test adapter (HTTP, HMAC, payloads) | `packages/payments/razorpay.py` | yes — the only place |
| Services that apply outcomes | `apps/api/src/kflow_api/services/payments.py`, `enrollments.py` | no |
| Webhook route | `apps/api/src/kflow_api/routes/payments.py` | no |

Adding another gateway = one adapter in `packages/payments`; nothing else changes.

## Gateway credentials

Razorpay keys belong to the **workspace**, not env: Settings → Payments
(`workspace_settings.extra.paymentGateway`). Secrets are write-only — GET
returns `…Configured` booleans. Only `rzp_test_…` keys are accepted; live keys
are rejected until Razorpay KYC is done.

## Flow

1. `POST /api/admin/enrollments` (or the `enroll_learner` tool) enrolls the
   contact and creates a pending order (`ORD-xxxxxxxx`) with a Razorpay payment
   link. An existing pending/failed order for the same contact+course is reused
   instead of duplicated; `Idempotency-Key` / `idempotencyKey` short-circuits
   provider retries.
2. The learner pays. Razorpay posts to `POST /api/payments/webhook`.
3. The adapter verifies `X-Razorpay-Signature` (HMAC-SHA256 over the **raw**
   body), requires `X-Razorpay-Event-Id`, and enforces the replay window.
4. The service dedupes by (provider, event id), resolves the order from the
   link `reference_id` (`ORD-…-L2` — regenerations keep a fresh reference but
   still resolve), and applies the normalized outcome: paid → order `paid` +
   enrollment ensured; failed/cancelled → order `failed` (seat kept); expired →
   ignored until the policy sweep acts.

## Policy semantics (Settings → Enrollment / Payments)

- **Seat hold** (`allowUnpaidSeatHold`): off → no enrollment row until payment
  lands (the board shows an order-only row).
- **Link expiry + grace**: link dies after `paymentLinkExpiryMinutes`; grace
  days follow for follow-up. Overdue = grace passed, order still pending.
- **Auto drop** (`autoDropUnpaidAfterGrace`): on → the seat is released when
  grace ends; off → the seat is held until the hard backstop
  (`expireUnpaidOrdersAfterDays`), then cancelled + dropped.
- **Regeneration** (`allowLinkRegeneration`, `maxLinkRegenerations`, 0 =
  unlimited): pending/failed orders can get a fresh link.
- **Manual mark paid** (`allowManualMarkPaid`): admin-only after verifying an
  off-platform transfer.
- **Partial payments** (`allowPartialPayments`): off → short payments are
  ignored; on → partial amounts are recorded and the order completes on the
  full amount.
- **Class access** (`allowClassAccessWithoutPayment`): off → attendance is
  refused while the order is unpaid.
- Every enrollment rule (live course, batch required, capacity, email,
  one-active, re-enroll after drop, auto-assign) is enforced on **both** the
  manual path and the paid path.

## Surfaces

- Admin: `GET/POST /api/admin/enrollments`,
  `POST …/{id}/payment-link|mark-paid|drop` (id resolves an enrollment or an
  order-only row).
- Tools (API key, phone-locked, dev fallback to body phone; production
  requires `X-Phone-Number`): `enroll_learner`, `create_order`,
  `check_payment_status`, `regenerate_payment_link`.

## Testing

No test touches the network: a fake `HttpTransport` is injected through
`app.state.payment_transport` while the **real** adapter (signature checks,
payload parsing) runs. See `packages/payments/tests/` and
`apps/api/tests/test_payments_routes.py`.

## Razorpay dashboard checklist (test mode)

1. Settings → API keys → generate **test** keys (`rzp_test_…`).
2. Paste key id + secret into Settings → Payments (save).
3. Webhooks → add webhook: the URL shown in Settings → Payments, secret of your
   choice (paste it into KFlow too), active; events: `payment_link.paid`,
   `payment_link.partially_paid`, `payment.failed` (plus
   `payment_link.cancelled`/`expired` if you like — they map to failed/ignored).
4. Test by paying a generated link with test cards; the Enrollments board
   flips to Paid when the webhook arrives.
