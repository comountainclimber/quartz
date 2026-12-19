"""Quartz-only estimate. No changes to budgets, resources, or other projects."""
from decimal import Decimal, ROUND_CEILING
import argparse
import json
import subprocess

TEAM = "maxwell-laskys-projects"
PROJECT = "quartz"
BUCKET = "quartz-retro-public"
LIMIT = Decimal("10")
# Reserve the announced higher Standard rate even during the transition.
GB_RATE = Decimal("0.0185")
MILLION = Decimal(1_000_000)


def estimate(metrics, vercel):
    if metrics["bucket"] != BUCKET:
        raise ValueError("Expected metrics for " + BUCKET)
    if (vercel["teamSlug"] != TEAM or vercel["target"]["scope"] != "project"
            or vercel["target"]["name"] != PROJECT or vercel["spend"]["unit"] != "usd"):
        raise ValueError("Expected personal Quartz project spend in USD")
    budget = vercel["budget"]
    if (budget["scope"] != "project" or budget["scopeId"] != vercel["target"]["scopeId"]
            or budget["status"] != "active" or budget["amount"] != 3
            or not any(t["percent"] == 100 and t["pauseUsage"] for t in budget["thresholds"])):
        raise ValueError("Unexpected Quartz pause configuration")
    hosting = Decimal(str(vercel["spend"]["currentSpend"]))
    counts = [metrics[k] for k in ("peak_bytes", "class_a", "class_b")]
    if any(type(n) is not int or n < 0 for n in counts) or not hosting.is_finite() or hosting < 0:
        raise ValueError("Invalid usage")
    peak, writes, reads = counts
    # Treat peak bytes as held all month and assume no shared credits.
    units = (Decimal(peak)/1_000_000_000, writes/MILLION, reads/MILLION)
    rates = (GB_RATE, Decimal("4.50"), Decimal("0.36"))
    raw = sum(n * rate for n, rate in zip(units, rates))
    reserve = sum(n.to_integral_value(rounding=ROUND_CEILING) * rate for n, rate in zip(units, rates))
    return hosting, raw, reserve


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("metrics", type=argparse.FileType("r"),
                        help="Quartz R2 metrics JSON for the current cycle, or - for stdin")
    args = parser.parse_args()
    vercel = json.loads(subprocess.check_output([
        "vercel", "billing", "budgets", "inspect", "--project", PROJECT, "--scope", TEAM, "--json"
    ]))
    hosting, usage, reserve = estimate(json.load(args.metrics), vercel)
    print(f"Vercel {PROJECT} usage ${hosting:.2f}, pause set at $3")
    print(f"R2 {BUCKET} usage estimate ${usage:.6f}, rounded reserve ${reserve:.4f}")
    print(f"Quartz including R2 reserve ${hosting+reserve:.4f} of ${LIMIT} (estimate only)")
    if reserve >= LIMIT - 3 or hosting >= 3 or hosting + reserve >= LIMIT:
        raise SystemExit("Quartz has reached a budget threshold")
