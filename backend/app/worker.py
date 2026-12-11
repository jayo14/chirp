"""Dedicated scheduler process: `python -m backend.app.worker`.

Run exactly one of these (or leave RUN_SCHEDULER=true on a single API process)
so API replicas can scale horizontally without each running the scheduler.
"""
import asyncio
import logging
import signal

from backend.app.core.config import settings
from backend.app.scheduler.job_runner import SchedulerService

logging.basicConfig(
    level=logging.DEBUG if settings.DEBUG else logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("chirp.worker")


async def main() -> None:
    settings.validate_production_settings()
    scheduler = SchedulerService()
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(sig, stop.set)
    await scheduler.start()
    logger.info("Chirp scheduler worker running.")
    await stop.wait()
    await scheduler.stop()


if __name__ == "__main__":
    asyncio.run(main())
