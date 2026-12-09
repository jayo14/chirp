from typing import Any, Sequence


def page_result(items: Sequence[Any], total: int, page: int, page_size: int) -> dict[str, Any]:
    return {
        "items": list(items),
        "page": page,
        "page_size": page_size,
        "total": total,
        "total_pages": (total + page_size - 1) // page_size,
    }
