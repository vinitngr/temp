"""Public test-checkout routes (non-admin, non-tool).

Only used by the built-in `test` payment provider. GET renders the page,
POST sends the simulated signed webhook (a real POST to `/api/payments/webhook`)
and redirects back to the page showing the updated order status.
"""

from __future__ import annotations

from urllib.parse import quote

from fastapi import APIRouter, Depends
from fastapi.responses import HTMLResponse, RedirectResponse, Response
from sqlalchemy.orm import Session

from kflow_api.config import Settings
from kflow_api.plugins.dependencies import get_db, get_payment_gateway, get_settings
from kflow_api.plugins.errors import ApiError
from kflow_api.routes.misc.page import render_checkout_page, render_error_page
from kflow_api.services.test_checkout import load_test_checkout, pay_test_checkout

router = APIRouter(prefix="/test-pay", tags=["misc"])


@router.get("/{link_id}", response_class=HTMLResponse)
def test_checkout_page(
    link_id: str,
    db: Session = Depends(get_db),
    config: Settings = Depends(get_settings),
) -> HTMLResponse:
    try:
        view = load_test_checkout(db, config, link_id)
    except ApiError as exc:
        return HTMLResponse(render_error_page(exc.message), status_code=exc.status_code)
    return HTMLResponse(render_checkout_page(view))


@router.post("/{link_id}/pay")
def test_checkout_pay(
    link_id: str,
    db: Session = Depends(get_db),
    config: Settings = Depends(get_settings),
    gateway=Depends(get_payment_gateway),
) -> Response:
    try:
        pay_test_checkout(db, config, gateway, link_id)
    except ApiError as exc:
        return HTMLResponse(render_error_page(exc.message), status_code=exc.status_code)
    return RedirectResponse(
        url=f"/api/misc/test-pay/{quote(link_id, safe='')}",
        status_code=303,
    )
