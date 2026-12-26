from __future__ import annotations

from fastapi import APIRouter

from kflow_api.routes.misc.test_checkout import router as test_checkout_router

router = APIRouter()
router.include_router(test_checkout_router)
