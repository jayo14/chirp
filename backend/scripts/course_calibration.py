"""Compare Chirp's course certainty with what admins actually kept.

    python -m backend.scripts.course_calibration [--target 0.95]

Reads the saved assignments and their audit trail (read-only) and prints, per certainty band and per clue, how often
Chirp's chosen or suggested course stayed on the assignment. Run it after a few weeks of real use; with fewer than
about 40 decisions it only says "too few".
"""
import argparse
import asyncio

from sqlalchemy import select
from sqlalchemy.orm import selectinload

from backend.app.core.database import async_session_maker
from backend.app.models.assignment import Assignment
from backend.app.services import course_resolution as cr
from backend.app.services.course_calibration import rows_from_audit, summarise


async def load() -> list:
    async with async_session_maker() as session:
        found = (await session.execute(select(Assignment).options(selectinload(Assignment.audit_logs)))).scalars().all()
        return [
            {"course_code": a.course_code, "status": a.status.value,
             "audits": sorted(({"action": x.action, "new_state": x.new_state, "previous_state": x.previous_state,
                                "at": x.created_at} for x in a.audit_logs), key=lambda x: x["at"])}
            for a in found
        ]


def show(report: dict) -> None:
    print(f"{report['decisions']} course decisions\n")
    print("certainty band   n   right  rate  claimed")
    for b in report["bands"]:
        rate = "-" if b["rate"] is None else f"{b['rate']:.0%}"
        claimed = "-" if b["expected"] is None else f"{b['expected']:.0%}"
        note = "" if b["enough_data"] or not b["n"] else "  (too few to trust)"
        print(f"{b['from']:.2f}-{b['to']:.2f}    {b['n']:4d}  {b['right']:5d}  {rate:>4}  {claimed:>7}{note}")
    print("\nclue                                   n   right")
    for why, v in report["by_clue"].items():
        print(f"{why:36s} {v['n']:4d}  {v['rate']:.0%}")
    print("\n" + report["advice"])


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--target", type=float, default=0.95, help="accuracy the 'use it' threshold must reach")
    args = parser.parse_args()
    show(summarise(rows_from_audit(asyncio.run(load())), target_accuracy=args.target, use_at=cr.USE_AT))


if __name__ == "__main__":
    main()
