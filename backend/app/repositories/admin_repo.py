from typing import List, Optional
import re
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.models.admin import Administrator


class AdminRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    @staticmethod
    def normalize_jid(value: str) -> str:
        local, separator, domain = value.strip().casefold().partition("@")
        local = local.split(":", 1)[0]
        if re.fullmatch(r"[+0-9\s().-]+", local):
            local = re.sub(r"\D", "", local)
            if local.startswith("0") and len(local) == 11:  # Nigerian local format 080... is 234 80...
                local = "234" + local[1:]
        if not separator or domain in {"s.whatsapp.net", "c.us"}:
            return local  # a phone number is the same person with or without the WhatsApp suffix
        return f"{local}@{domain}"

    async def is_admin(self, sender_jid: str, initial_admin_jids: List[str]) -> bool:
        clean_jid = self.normalize_jid(sender_jid)
        configured = {self.normalize_jid(jid) for jid in initial_admin_jids if jid.strip()}

        # Database status overrides the bootstrap allow-list so suspension takes effect.
        result = await self.session.execute(select(Administrator))
        admins = result.scalars().all()
        for admin in admins:
            if self.normalize_jid(admin.phone_or_jid) == clean_jid:
                return admin.is_active
        return clean_jid in configured

    @classmethod
    def to_whatsapp_jid(cls, value: str) -> str:
        """The address WhatsApp can deliver to: a phone number gets the standard suffix, other ids are kept."""
        clean = cls.normalize_jid(value)
        return clean if "@" in clean else f"{clean}@s.whatsapp.net"

    async def get_all_active_admin_jids(self, initial_admin_jids: List[str]) -> List[str]:
        stmt = select(Administrator.phone_or_jid, Administrator.is_active)
        result = await self.session.execute(stmt)
        stored = {self.normalize_jid(jid): (jid, active) for jid, active in result.all()}
        jids = {
            self.normalize_jid(jid): jid
            for jid in initial_admin_jids
            if jid.strip() and self.normalize_jid(jid) not in stored
        }
        for normalized, (jid, active) in stored.items():
            if active:
                jids[normalized] = jid
        return [self.to_whatsapp_jid(jid) for jid in jids.values()]

    async def add_admin(self, phone_or_jid: str, name: Optional[str] = None, role: str = "admin") -> Administrator:
        normalized_jid = self.normalize_jid(phone_or_jid)
        existing = (await self.session.execute(select(Administrator.phone_or_jid))).scalars().all()
        if any(self.normalize_jid(value) == normalized_jid for value in existing):
            raise ValueError("WhatsApp administrator already exists")
        admin = Administrator(
            phone_or_jid=normalized_jid,
            name=name,
            role=role,
            is_active=True,
        )
        self.session.add(admin)
        await self.session.flush()
        return admin

    async def set_active(self, admin_id: str, is_active: bool) -> Optional[Administrator]:
        admin = await self.session.get(Administrator, admin_id)
        if not admin:
            return None
        admin.is_active = is_active
        await self.session.flush()
        return admin
