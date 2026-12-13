from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.database import get_db
from backend.app.core.security import verify_admin_auth
from backend.app.services import dashboard_user_service as users

# Called only by the dashboard's server-side login route, which holds the admin API key.
router = APIRouter(prefix="/api/v1/admin/dashboard-users", tags=["Dashboard users"], dependencies=[Depends(verify_admin_auth)])


class VerifyRequest(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=512)


@router.post("/verify")
async def verify(body: VerifyRequest, db: AsyncSession = Depends(get_db)):
    user = await users.authenticate(db, body.email, body.password)
    if user is None:
        await db.rollback()
        return {"ok": False}
    await db.commit()
    return {"ok": True, "user": {"id": user.id, "email": user.email, "name": user.name, "role": user.role}}
