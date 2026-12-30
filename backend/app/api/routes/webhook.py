from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.database import get_db
from backend.app.core.security import verify_gateway_secret
from backend.app.schemas.webhook import IncomingWhatsAppWebhook
from backend.app.services.orchestrator import WhatsAppOrchestrator
from backend.app.services.rate_limit_service import configured_rate_limit

router = APIRouter(tags=["Webhook"])
orchestrator = WhatsAppOrchestrator()


@router.post(
    "/api/v1/webhook/whatsapp",
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(verify_gateway_secret), Depends(configured_rate_limit("whatsapp_webhook"))],
)
async def receive_whatsapp_webhook(
    payload: IncomingWhatsAppWebhook,
    db: AsyncSession = Depends(get_db),
):
    """
    Receives incoming WhatsApp message and media events forwarded from the Baileys gateway.
    Protected by X-Gateway-Secret header verification.
    """
    result = await orchestrator.handle_incoming_message(payload, db, defer_reply=True)
    return {"success": True, **result}


@router.post("/api/v1/webhook/paystack", status_code=status.HTTP_200_OK, dependencies=[Depends(configured_rate_limit("whatsapp_webhook"))])
async def receive_paystack_webhook(request: Request, db: AsyncSession = Depends(get_db)):
    """Payment confirmations from Paystack. Only a correctly signed body counts."""
    from backend.app.services import funding_service

    body = await request.body()
    if not funding_service.signature_ok(body, request.headers.get("x-paystack-signature")):
        raise HTTPException(status_code=401, detail="Bad signature")
    return {"success": True, "result": await funding_service.process_webhook(db, orchestrator.gateway_client, body)}
