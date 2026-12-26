"""HTML renderer for the built-in test-checkout page (no external assets)."""

from __future__ import annotations

import hashlib
import html
from datetime import datetime

from kflow_api.services.test_checkout import TestCheckoutView

_CSS = """
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;
background:#f4f5f7;color:#161a20;font:14px/1.5 ui-sans-serif,system-ui,-apple-system,sans-serif}
.card{width:min(720px,calc(100% - 32px));background:#fff;border:1px solid #e3e6ea;border-radius:16px;
box-shadow:0 12px 40px rgba(16,24,40,.08);padding:24px}
.top{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px}
.brand{font-weight:650;font-size:13px;color:#556070;letter-spacing:.02em;text-transform:uppercase}
.pill{padding:3px 10px;border-radius:999px;font-size:12px;font-weight:600;background:#eef0f3;color:#4b5563}
.pill.ok{background:#e7f7ee;color:#137a44}.pill.warn{background:#fff2dd;color:#9a5a05}
.pill.bad{background:#fdeaea;color:#b42318}
h1{font-size:21px;margin:0 0 4px}.sub{color:#6b7280;margin:0 0 18px}
.body{display:grid;grid-template-columns:1.4fr 1fr;gap:22px;align-items:start}
@media(max-width:600px){.body{grid-template-columns:1fr}.qrbox{justify-self:center}}
table{width:100%;border-collapse:collapse}td{padding:8px 0;border-bottom:1px solid #eef0f3;vertical-align:top}
td:first-child{color:#6b7280;width:40%}td:last-child{font-weight:550;text-align:right}
.amount{font-size:20px;font-weight:700;color:#111827}
.qrbox{display:grid;justify-items:center;gap:8px;padding:14px;border:1px dashed #d5dae1;border-radius:12px;background:#fafbfc}
.qrbox svg{width:168px;height:168px;filter:blur(1.1px);opacity:.88}
.qrcap{font-size:11px;color:#8a94a3;text-align:center}
.upi{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;color:#4b5563;word-break:break-all}
.actions{margin-top:22px;text-align:center}
.pay{width:min(340px,100%);border:0;border-radius:10px;background:#111827;color:#fff;font-size:15px;
font-weight:650;padding:13px 18px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:8px}
.pay:hover{background:#1f2937}.pay:disabled{opacity:.75;cursor:wait}
.spinner{width:15px;height:15px;border:2px solid rgba(255,255,255,.35);border-top-color:#fff;
border-radius:50%;display:inline-block;animation:spin .7s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.note{margin-top:10px;font-size:12px;color:#6b7280}
.message{margin-top:18px;padding:12px 14px;border-radius:10px;font-size:13px;text-align:center}
.message.ok{background:#e7f7ee;color:#137a44}.message.warn{background:#fff2dd;color:#9a5a05}
.message.bad{background:#fdeaea;color:#b42318}
a{color:#111827}
"""


def _when(value: datetime | None) -> str:
    if value is None:
        return "—"
    return value.strftime("%d %b %Y, %I:%M %p UTC").replace(" 0", " ")


def _money(amount: float | int, currency: str) -> str:
    symbol = "₹" if currency == "INR" else f"{currency} "
    is_whole = float(amount).is_integer()
    number = f"{int(amount):,}" if is_whole else f"{amount:,.2f}"
    return f"{symbol}{number}"


def _fake_qr_svg(seed: str) -> str:
    """Deterministic mock QR: blocked pattern, blurred by CSS — visual only."""
    digest = hashlib.sha256(seed.encode("utf-8")).digest()
    cells: list[str] = []
    size = 21
    finders = ((0, 0), (15, 0), (0, 15))
    for y in range(size):
        for x in range(size):
            finder = None
            for fx, fy in finders:
                if fx <= x < fx + 6 and fy <= y < fy + 6:
                    finder = (fx, fy)
                    break
            if finder is not None:
                fx, fy = finder
                ring = x in (fx, fx + 5) or y in (fy, fy + 5)
                core = fx + 2 <= x <= fx + 3 and fy + 2 <= y <= fy + 3
                on = ring or core
            else:
                bit = digest[(x * 7 + y * 11) % len(digest)]
                on = ((bit >> ((x + y) % 8)) & 1) == 1
            if on:
                cells.append(f'<rect x="{x}" y="{y}" width="1" height="1"/>')
    return (
        '<svg viewBox="0 0 21 21" aria-hidden="true" fill="#111827" '
        'shape-rendering="crispEdges">'
        + "".join(cells)
        + "</svg>"
    )


def render_checkout_page(view: TestCheckoutView) -> str:
    e = html.escape
    pill = {
        "payable": ("Pending", "warn"),
        "paid": ("Paid", "ok"),
        "expired": ("Expired", "bad"),
        "closed": ("Closed", "bad"),
    }[view.state]
    amount = _money(view.amount, view.currency)
    detail_rows = [
        ("Order", view.order_id),
        ("Course", view.course_title),
        ("Learner", view.learner_name),
        ("Amount", amount),
        (
            "Link expires",
            _when(view.link_expires_at),
        ),
    ]
    if view.state == "paid":
        detail_rows.append(("Paid", _when(view.paid_at)))
        if view.paid_amount is not None:
            detail_rows.append(("Paid amount", _money(view.paid_amount, view.currency)))
    rows_html = "".join(
        f"<tr><td>{e(label)}</td><td>{e(value)}</td></tr>" for label, value in detail_rows
    )
    upi_html = (
        f'<div class="upi">UPI: {e(view.upi_id)}</div>' if view.upi_id else ""
    )

    if view.state == "payable":
        actions = (
            '<div class="actions">'
            f'<form id="pay-form" method="post" action="/api/misc/test-pay/{e(view.link_id)}/pay">'
            f'<button class="pay" id="pay-btn" type="submit">{e(amount)}</button>'
            "</form>"
            '<div class="note">Test gateway — clicking Pay sends a signed test webhook to '
            "KFlow and marks this order paid. No real money is collected.</div>"
            '<script>(function(){var f=document.getElementById("pay-form"),b=document.getElementById("pay-btn");'
            'f.addEventListener("submit",function(ev){ev.preventDefault();b.disabled=true;'
            'b.innerHTML=\'<span class="spinner"></span>Marking paid...\';'
            'fetch(f.action,{method:"POST"}).then(function(r){return r.text();}).then(function(html){'
            'document.open();document.write(html);document.close();}).catch(function(){f.submit();});});})();</script>'
            "</div>"
        )
    elif view.state == "paid":
        actions = (
            '<div class="message ok">Payment received — this order is marked paid. '
            "You can close this page.</div>"
        )
    elif view.state == "expired":
        actions = (
            '<div class="message warn">This payment link has expired. Ask the team for a '
            "fresh link.</div>"
        )
    else:
        actions = (
            f'<div class="message bad">This order is {e(view.status)} and can no longer be paid.</div>'
        )

    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Test payment · {e(view.order_id)}</title><style>{_CSS}</style></head>
<body><main class="card">
  <div class="top"><span class="brand">KFlow · Test checkout</span>
    <span class="pill {pill[1]}">{e(pill[0])}</span></div>
  <h1>{e(view.course_title)}</h1>
  <p class="sub">Order {e(view.order_id)} · test provider</p>
  <div class="body">
    <table>{rows_html}</table>
    <div class="qrbox">{_fake_qr_svg(view.link_id)}
      <div class="qrcap">Mock QR — visual placeholder</div>{upi_html}
    </div>
  </div>
  {actions}
</main></body></html>"""


def render_error_page(message: str) -> str:
    e = html.escape
    return (
        "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">"
        "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
        f"<title>Test payment</title><style>{_CSS}</style></head><body><main class=\"card\">"
        "<div class=\"top\"><span class=\"brand\">KFlow · Test checkout</span></div>"
        f"<h1>Payment link unavailable</h1><div class=\"message bad\">{e(message)}</div>"
        "</main></body></html>"
    )
