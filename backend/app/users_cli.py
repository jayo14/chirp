"""Manage dashboard super-admins.

    python -m backend.app.users_cli create EMAIL [--name NAME]
    python -m backend.app.users_cli set-password EMAIL
    python -m backend.app.users_cli deactivate EMAIL | activate EMAIL
    python -m backend.app.users_cli list

The password is read from the CHIRP_NEW_PASSWORD environment variable, or prompted for (never a CLI argument).
"""
import argparse
import asyncio
import getpass
import os
import sys

from sqlalchemy import select

from backend.app.core.database import async_session_maker
from backend.app.models.dashboard_user import DashboardUser
from backend.app.services import dashboard_user_service as users


def _password() -> str:
    pw = os.environ.get("CHIRP_NEW_PASSWORD")
    if pw:
        return pw
    first, second = getpass.getpass("Password: "), getpass.getpass("Repeat password: ")
    if first != second:
        raise ValueError("Passwords do not match")
    return first


async def run(args: argparse.Namespace) -> None:
    async with async_session_maker() as db:
        if args.command == "create":
            user = await users.create_user(db, args.email, _password(), args.name)
            print(f"Created super-admin {user.email}")
        elif args.command == "set-password":
            user = await users.set_password(db, args.email, _password())
            print(f"Password updated for {user.email}")
        elif args.command in ("activate", "deactivate"):
            user = await users.get_by_email(db, args.email)
            if user is None:
                raise ValueError("No dashboard user with this email")
            user.is_active = args.command == "activate"
            print(f"{user.email} is now {'active' if user.is_active else 'disabled'}")
        else:
            for u in (await db.execute(select(DashboardUser).order_by(DashboardUser.email))).scalars():
                print(f"{u.email}\t{u.role}\t{'active' if u.is_active else 'disabled'}\tlast login: {u.last_login_at or 'never'}")
        await db.commit()


def main() -> None:
    parser = argparse.ArgumentParser(prog="users_cli")
    sub = parser.add_subparsers(dest="command", required=True)
    for name in ("create", "set-password", "activate", "deactivate"):
        p = sub.add_parser(name)
        p.add_argument("email")
        if name == "create":
            p.add_argument("--name")
    sub.add_parser("list")
    try:
        asyncio.run(run(parser.parse_args()))
    except ValueError as exc:
        print(f"error: {exc}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
