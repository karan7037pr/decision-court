"""How often one visitor may use the court. Addresses stay in memory, for a day at most, and are never saved."""

import ipaddress
import time
from collections import defaultdict, deque

DAY = 24 * 60 * 60


def visitor_key(address: str) -> str:
    """The visitor's IP address. IPv6 homes get a whole block of addresses, so those count as one visitor."""
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return address
    return str(ipaddress.ip_network((ip, 64), strict=False)) if ip.version == 6 else str(ip)


class DailyLimit:
    """Allows `most` uses per visitor in any 24 hours. 0 means no limit."""

    def __init__(self, most: int) -> None:
        self._most = most
        self._uses: defaultdict[str, deque[float]] = defaultdict(deque)

    def take(self, visitor: str) -> bool:
        """Count one use. False when the visitor has none left."""
        if self._most == 0:
            return True
        self._forget_old()
        uses = self._uses[visitor]
        if len(uses) >= self._most:
            return False
        uses.append(time.monotonic())
        return True

    def give_back(self, visitor: str) -> None:
        """For a use that led to nothing, such as a trial that failed on our side."""
        if self._uses.get(visitor):
            self._uses[visitor].pop()

    def _forget_old(self) -> None:
        cutoff = time.monotonic() - DAY
        for visitor, uses in list(self._uses.items()):
            while uses and uses[0] < cutoff:
                uses.popleft()
            if not uses:
                del self._uses[visitor]
