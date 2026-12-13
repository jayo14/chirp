from fastapi import APIRouter
from backend.app.api.routes.health import router as health_router
from backend.app.api.routes.webhook import router as webhook_router
from backend.app.api.routes.assignments import router as assignments_router
from backend.app.api.routes.admin import router as admin_router
from backend.app.api.routes.admin_resources import router as admin_resources_router
from backend.app.api.routes.ai_admin import router as ai_admin_router
from backend.app.api.routes.business import router as business_router
from backend.app.api.routes.dashboard_auth import router as dashboard_auth_router
from backend.app.api.routes.gateway_auth import router as gateway_auth_router
from backend.app.api.routes.class_signups import admin_router as class_signups_admin_router, public_router as class_signups_public_router

api_router = APIRouter()
api_router.include_router(health_router)
api_router.include_router(webhook_router)
api_router.include_router(assignments_router)
api_router.include_router(admin_router)
api_router.include_router(admin_resources_router)
api_router.include_router(ai_admin_router)
api_router.include_router(business_router)
api_router.include_router(dashboard_auth_router)
api_router.include_router(class_signups_public_router)
api_router.include_router(class_signups_admin_router)
api_router.include_router(gateway_auth_router)
