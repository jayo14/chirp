"""Which WhatsApp groups Chirp is in, and who administers them.

Lets Chirp verify that the person linking a class (or acting for one) really is an admin of that group.
The list comes from the WhatsApp gateway and is cached briefly, because it is fetched from WhatsApp itself.
"""
import time
from typing import Iterable, Optional, Set

from backend.app.repositories.admin_repo import AdminRepository

TTL_SECONDS = 300
MAX_ALIASES = 20_000


def _phone(jid: str) -> str:
    return AdminRepository.normalize_jid(jid or "").partition("@")[0]


class GroupDirectory:
    def __init__(self) -> None:
        self._groups: Optional[list] = None
        self._at = 0.0
        self._aliases: dict[str, str] = {}  # phone number -> WhatsApp privacy id

    def clear(self) -> None:
        self._groups, self._at = None, 0.0
        self._aliases.clear()

    def learn(self, sender_jid: str, chat_jid: str) -> None:
        """Remember that a phone number and a privacy id are one person, as a private chat shows.

        Large groups list most members by privacy id only, while the sender of a message is known by phone number.
        """
        if sender_jid.endswith("@s.whatsapp.net") and chat_jid.endswith("@lid"):
            if len(self._aliases) >= MAX_ALIASES:
                self._aliases.clear()  # learned again from each person's next message
            self._aliases[_phone(sender_jid)] = _phone(chat_jid)

    def _ids(self, jid: str) -> Set[str]:
        """Every id this person may be listed under."""
        me = _phone(jid)
        return {me, self._aliases.get(me, me)}

    async def groups(self, gateway, force: bool = False) -> Optional[list]:
        fresh = self._groups is not None and time.monotonic() - self._at < TTL_SECONDS
        if force or not fresh:
            loaded = await gateway.list_groups()
            if loaded is not None:
                self._groups, self._at = loaded, time.monotonic()
        return self._groups  # may be stale or None if the gateway is unreachable

    async def is_group_admin(self, gateway, group_jid: str, sender_jid: str) -> Optional[bool]:
        """True/False when known, None when the directory cannot say (gateway down, group not listed)."""
        for refresh in (False, True):  # a group Chirp was just added to may not be cached yet
            groups = await self.groups(gateway, force=refresh)
            if groups is None:
                return None
            group = next((g for g in groups if g.get("jid") == group_jid), None)
            if group is not None:
                me = self._ids(sender_jid)
                return any(_phone(a) in me for a in group.get("admins", []))
        return None

    async def is_member(self, gateway, group_jid: str, sender_jid: str) -> bool:
        """Whether this person is in the group. Unknown counts as no."""
        me = self._ids(sender_jid)
        for refresh in (False, True):  # someone who just joined may not be cached yet
            groups = await self.groups(gateway, force=refresh) or []
            group = next((g for g in groups if g.get("jid") == group_jid), None)
            if group is not None and any(_phone(m) in me for m in group.get("members", [])):
                return True
        return False

    async def member_groups(self, gateway, sender_jid: str, among: Iterable[str]) -> Set[str]:
        """The given groups this person is in. Empty when there are none, or when WhatsApp cannot be asked."""
        wanted, me = set(among), self._ids(sender_jid)
        for refresh in (False, True):  # someone who just joined may not be cached yet
            groups = await self.groups(gateway, force=refresh) or []
            found = {g["jid"] for g in groups if g.get("jid") in wanted
                     and any(_phone(m) in me for m in [*g.get("members", []), *g.get("admins", [])])}
            if found:
                return found
        return set()

    async def admin_groups(self, gateway, sender_jid: str, among: Iterable[str]) -> Set[str]:
        """The given groups in which this person is an admin."""
        groups = await self.groups(gateway) or []
        wanted = set(among)
        me = self._ids(sender_jid)
        return {g["jid"] for g in groups if g.get("jid") in wanted and any(_phone(a) in me for a in g.get("admins", []))}


group_directory = GroupDirectory()
