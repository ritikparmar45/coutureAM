"""
Generates a high-resolution, publication-quality Shopify Webhook Processing
System Architecture Diagram at docs/webhook-architecture.png using matplotlib.
"""
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch, Rectangle
import os

os.makedirs("docs", exist_ok=True)

fig, ax = plt.subplots(figsize=(16.5, 11.2), dpi=200)
fig.patch.set_facecolor("#F8FAFC")
ax.set_facecolor("#F8FAFC")
ax.set_xlim(0, 16.5)
ax.set_ylim(0, 11.2)
ax.axis("off")

C_PRIMARY = "#0F172A"
C_SUB = "#475569"
C_ARROW = "#334155"
C_BLUE_BG, C_BLUE_BD = "#EFF6FF", "#2563EB"
C_INDIGO_BG, C_INDIGO_BD = "#EEF2FF", "#4F46E5"
C_GREEN_BG, C_GREEN_BD = "#ECFDF5", "#059669"
C_AMBER_BG, C_AMBER_BD = "#FFFBEB", "#D97706"
C_RED_BG, C_RED_BD = "#FEF2F2", "#DC2626"
C_PURPLE_BG, C_PURPLE_BD = "#F5F3FF", "#7C3AED"

def draw_box(x, y, w, h, title, subtitle="", fc=C_BLUE_BG, ec=C_BLUE_BD, lw=2.0,
             title_size=10.2, sub_size=7.8, badge=None, badge_color=None):
    box = FancyBboxPatch(
        (x, y), w, h,
        boxstyle="round,pad=0.05,rounding_size=0.14",
        facecolor=fc, edgecolor=ec, linewidth=lw, zorder=3
    )
    ax.add_patch(box)
    if subtitle:
        ax.text(x + w/2, y + h*0.62, title, ha="center", va="center",
                fontsize=title_size, fontweight="bold", color=C_PRIMARY, zorder=4)
        ax.text(x + w/2, y + h*0.28, subtitle, ha="center", va="center",
                fontsize=sub_size, color=C_SUB, zorder=4, linespacing=1.32)
    else:
        ax.text(x + w/2, y + h/2, title, ha="center", va="center",
                fontsize=title_size, fontweight="bold", color=C_PRIMARY, zorder=4)
    if badge:
        bw = max(len(badge) * 0.088 + 0.30, 0.88)
        bh = 0.25
        bx = x + w - bw - 0.14
        # Pill sits cleanly on the top border line — zero overlap with title text!
        by = y + h - bh/2 + 0.03
        b = FancyBboxPatch((bx, by), bw, bh, boxstyle="round,pad=0.02,rounding_size=0.09",
                           facecolor=badge_color or ec, edgecolor="#FFFFFF", linewidth=1.2, zorder=6)
        ax.add_patch(b)
        ax.text(bx + bw/2, by + bh/2, badge, ha="center", va="center",
                fontsize=6.4, fontweight="bold", color="white", zorder=7)

def draw_arrow(x1, y1, x2, y2, label="", color=C_ARROW, ls="-", lw=1.8, rad=0.0,
               label_pos=None, fs=7.6):
    arrow = FancyArrowPatch(
        (x1, y1), (x2, y2),
        arrowstyle="-|>,head_length=7,head_width=4.5",
        connectionstyle=f"arc3,rad={rad}",
        color=color, linewidth=lw, linestyle=ls, zorder=2
    )
    ax.add_patch(arrow)
    if label:
        mx, my = label_pos if label_pos else ((x1 + x2)/2, (y1 + y2)/2)
        ax.text(mx, my, label, ha="center", va="center", fontsize=fs, fontweight="bold",
                color=color,
                bbox=dict(boxstyle="round,pad=0.18", fc="#FFFFFF", ec=color, lw=0.6, alpha=0.95),
                zorder=8)

def draw_polyline_arrow(points, label="", color=C_ARROW, ls="-", lw=1.8, label_pos=None, fs=7.5):
    xs = [p[0] for p in points[:-1]]
    ys = [p[1] for p in points[:-1]]
    ax.plot(xs + [points[-1][0]], ys + [points[-1][1]], color=color, linestyle=ls,
            linewidth=lw, solid_capstyle="round", solid_joinstyle="round", zorder=2)
    # Draw arrowhead on final segment only
    x1, y1 = points[-2]
    x2, y2 = points[-1]
    arrow = FancyArrowPatch(
        (x1, y1), (x2, y2),
        arrowstyle="-|>,head_length=7,head_width=4.5",
        color=color, linewidth=lw, linestyle=ls, zorder=2
    )
    ax.add_patch(arrow)
    if label:
        mx, my = label_pos if label_pos else ((x1 + x2)/2, (y1 + y2)/2)
        ax.text(mx, my, label, ha="center", va="center", fontsize=fs, fontweight="bold",
                color=color,
                bbox=dict(boxstyle="round,pad=0.18", fc="#FFFFFF", ec=color, lw=0.6, alpha=0.96),
                zorder=8)

def draw_zone(x, y, w, h, title, ec="#CBD5E1", fc="#FFFFFF"):
    zone = FancyBboxPatch(
        (x, y), w, h,
        boxstyle="round,pad=0.06,rounding_size=0.18",
        facecolor=fc, edgecolor=ec, linewidth=1.4, linestyle="--", zorder=1
    )
    ax.add_patch(zone)
    ax.text(x + 0.22, y + h - 0.22, title, ha="left", va="center",
            fontsize=8.3, fontweight="bold", color="#64748B", zorder=2)

# Header Banner
ax.text(8.25, 10.72, "Code To Couture — Shopify Webhook Processing Architecture",
        ha="center", va="center", fontsize=17.5, fontweight="bold", color=C_PRIMARY)
ax.text(8.25, 10.30, "HMAC-Verified Ingestion  •  Unique-Index Deduplication  •  Async Queue & Workers  •  Exponential Backoff  •  Dead-Letter Queue  •  Observability",
        ha="center", va="center", fontsize=9.2, color=C_SUB)
ax.plot([0.55, 15.95], [10.02, 10.02], color="#E2E8F0", lw=1.5)

# Main Zones
draw_zone(0.50, 1.38, 7.25, 8.38, "SYNCHRONOUS INGESTION PIPELINE  (Fast ACK < 200ms)", ec="#93C5FD", fc="#FFFFFF")
draw_zone(8.45, 1.38, 7.55, 8.38, "ASYNCHRONOUS PROCESSING, RETRY & DEAD-LETTER PIPELINE", ec="#A5B4FC", fc="#FFFFFF")

# ── LEFT COLUMN: Synchronous Ingestion ───────────────────────────────────────
cx = 2.15
bw, bh = 4.65, 0.90

draw_box(cx, 8.35, bw, bh,
         "1. Shopify Store",
         "Emits orders/create & products/update\nwith X-Shopify-Hmac-SHA256 & X-Shopify-Webhook-Id",
         fc=C_GREEN_BG, ec=C_GREEN_BD, badge="SOURCE")

draw_box(cx, 6.95, bw, bh,
         "2. Webhook HTTP Endpoint",
         "POST /api/v1/webhooks/shopify\nCaptures untouched raw Buffer body (express.json verify)",
         fc=C_BLUE_BG, ec=C_BLUE_BD, badge="EXPRESS")

draw_box(cx, 5.55, bw, bh,
         "3. HMAC Signature Verification",
         "HMAC-SHA256(rawBody, SHOPIFY_WEBHOOK_SECRET)\nConstant-time compare via crypto.timingSafeEqual()",
         fc=C_BLUE_BG, ec=C_BLUE_BD, badge="SECURITY")

draw_box(cx, 4.15, bw, bh,
         "4. Event Validation",
         "Validates topic, webhook ID header & payload\nschema with strict Zod validators",
         fc=C_BLUE_BG, ec=C_BLUE_BD, badge="ZOD")

draw_box(cx, 2.65, bw, 0.96,
         "5. MongoDB Event Storage",
         "Persists WebhookEvent BEFORE acknowledging\nUnique index on eventId  |  Status: queued",
         fc=C_INDIGO_BG, ec=C_INDIGO_BD, badge="MONGODB")

# Rejection & Response Nodes
draw_box(0.72, 5.64, 1.08, 0.72, "401", "Invalid HMAC\nRejected", fc=C_RED_BG, ec=C_RED_BD, title_size=9.5, sub_size=6.7)
draw_box(0.72, 4.24, 1.08, 0.72, "400", "Bad Topic or\nPayload", fc=C_RED_BG, ec=C_RED_BD, title_size=9.5, sub_size=6.7)
draw_box(0.85, 1.60, 2.65, 0.68, "Duplicate Event Check", "11000 unique key -> 200 OK\nSkipped (not processed twice)", fc=C_AMBER_BG, ec=C_AMBER_BD, title_size=8.6, sub_size=6.8)
draw_box(4.55, 1.60, 2.65, 0.68, "Fast ACK: 202 Accepted", "Returned immediately after\npersisting & enqueueing event", fc=C_GREEN_BG, ec=C_GREEN_BD, title_size=8.6, sub_size=6.8)

# Left vertical flow
draw_arrow(cx + bw/2, 8.35, cx + bw/2, 7.85)
draw_arrow(cx + bw/2, 6.95, cx + bw/2, 6.45)
draw_arrow(cx + bw/2, 5.55, cx + bw/2, 5.05)
draw_arrow(cx + bw/2, 4.15, cx + bw/2, 3.61)

# Left rejections & outcomes
draw_arrow(cx, 6.00, 1.80, 6.00, color=C_RED_BD, lw=1.6)
draw_arrow(cx, 4.60, 1.80, 4.60, color=C_RED_BD, lw=1.6)
draw_polyline_arrow([(cx + 1.05, 2.65), (cx + 1.05, 2.45), (2.17, 2.45), (2.17, 2.28)],
                    label="dup?", color=C_AMBER_BD, lw=1.6, label_pos=(2.68, 2.45), fs=7.0)
draw_polyline_arrow([(cx + 3.55, 2.65), (cx + 3.55, 2.45), (5.87, 2.45), (5.87, 2.28)],
                    label="saved", color=C_GREEN_BD, lw=1.6, label_pos=(5.30, 2.45), fs=7.0)

# ── RIGHT COLUMN: Async Processing, Retry & DLQ ──────────────────────────────
rx = 9.95
rbw, rbh = 4.55, 0.90

draw_box(rx, 8.35, rbw, rbh,
         "6. Queue / Worker Adapter",
         "Dev/Test: InMemoryWebhookQueue (non-durable)\nProduction: BullMQ + Redis (jobId = eventId, durable)",
         fc=C_INDIGO_BG, ec=C_INDIGO_BD, badge="QUEUE")

draw_box(rx, 6.80, rbw, rbh,
         "7. Business Logic Processing",
         "Atomic claim lock (status -> processing, attempts++)\norders/create handler   |   products/update handler",
         fc=C_BLUE_BG, ec=C_BLUE_BD, badge="WORKER")

draw_box(rx, 5.25, rbw, rbh,
         "8. Database Update (MongoDB)",
         "Idempotent upsert on Orders (externalOrderId)\n& Products (shopifyProductId)  |  Status: completed",
         fc=C_GREEN_BG, ec=C_GREEN_BD, badge="UPSERT")

# Retry & Backoff + Dead-Letter Boxes
draw_box(9.05, 3.30, 3.00, 1.12,
         "Retry + Exponential Backoff",
         "attempts < maxAttempts (default: 3)\nDelay = baseMs * 2^(attempt - 1)\nStatus: failed -> nextRetryAt scheduled",
         fc=C_AMBER_BG, ec=C_AMBER_BD, title_size=9.1, sub_size=7.1, badge="RETRY")

draw_box(12.50, 3.30, 3.00, 1.12,
         "Dead-Letter Queue / State",
         "attempts >= maxAttempts\nStatus: dead_letter (no more retries)\nAdmin manual replay API available",
         fc=C_RED_BG, ec=C_RED_BD, title_size=9.1, sub_size=7.1, badge="DLQ")

# Monitoring bar
draw_box(9.05, 1.62, 6.45, 0.98,
         "Monitoring, Logging & Admin Inspection",
         "GET /api/v1/webhooks/status  (JWT + Admin role)  •  GET /api/v1/webhooks/events  •  POST .../retry\nTracks: totalReceived, succeeded, failed, pending, deadLetter, totalRetries, avg/max processingDurationMs",
         fc=C_PURPLE_BG, ec=C_PURPLE_BD, title_size=9.8, sub_size=7.3, badge="OBSERVABILITY")

# Clean orthogonal bridge: Step 5 (MongoDB Event Storage) -> Step 6 (Queue / Worker)
draw_polyline_arrow(
    [(cx + bw, 3.13), (8.10, 3.13), (8.10, 8.80), (rx, 8.80)],
    label="enqueue\n(eventId)", color=C_INDIGO_BD, lw=2.2,
    label_pos=(8.10, 5.95), fs=7.3
)

# Right vertical flow
draw_arrow(rx + rbw/2, 8.35, rx + rbw/2, 7.70, label="dispatch", label_pos=(rx + rbw/2 + 0.62, 8.03), fs=7.2)
draw_arrow(rx + rbw/2, 6.80, rx + rbw/2, 6.15, label="success", color=C_GREEN_BD, label_pos=(rx + rbw/2 + 0.62, 6.48), fs=7.2)

# Clean outer-gutter routing for failure paths (NO crossings over Box 8!)
# Transient error -> Retry box (routes cleanly down the LEFT side of Box 8)
draw_polyline_arrow(
    [(rx, 7.12), (9.35, 7.12), (9.35, 4.42)],
    label="transient\nerror", color=C_AMBER_BD, ls="--", lw=1.8,
    label_pos=(9.35, 5.70), fs=6.9
)

# Exhausted retries -> DLQ box (routes cleanly down the RIGHT side of Box 8)
draw_polyline_arrow(
    [(rx + rbw, 7.12), (15.20, 7.12), (15.20, 4.42)],
    label="max retries\nexhausted", color=C_RED_BD, ls="--", lw=1.8,
    label_pos=(15.20, 5.70), fs=6.9
)

# Retry re-enqueue loop -> Queue Adapter (Step 6) cleanly along LEFT gutter inside right zone
draw_polyline_arrow(
    [(9.05, 3.86), (8.72, 3.86), (8.72, 8.55), (rx, 8.55)],
    label="re-enqueue\nafter backoff", color=C_AMBER_BD, ls="--", lw=1.7,
    label_pos=(8.72, 6.95), fs=6.7
)

# Retry -> DLQ exhaustion link
draw_arrow(12.05, 3.86, 12.50, 3.86, color=C_RED_BD, ls="--", lw=1.6)

# Monitoring dotted feeds (clean vertical lines with zero overlap)
draw_arrow(rx + rbw/2, 5.25, rx + rbw/2, 2.60, color=C_PURPLE_BD, ls=":", lw=1.5)
draw_arrow(10.55, 3.30, 10.55, 2.60, color=C_PURPLE_BD, ls=":", lw=1.5)
draw_arrow(14.00, 3.30, 14.00, 2.60, color=C_PURPLE_BD, ls=":", lw=1.5)

# Legend Footer
ax.add_patch(FancyBboxPatch((0.50, 0.25), 15.50, 0.78, boxstyle="round,pad=0.04,rounding_size=0.10",
                            facecolor="#FFFFFF", edgecolor="#CBD5E1", linewidth=1.2))
legend_items = [
    (C_GREEN_BG, C_GREEN_BD, "External / Success"),
    (C_BLUE_BG, C_BLUE_BD, "API / Validation / Logic"),
    (C_INDIGO_BG, C_INDIGO_BD, "Persistence / Queue"),
    (C_AMBER_BG, C_AMBER_BD, "Deduplication / Retry"),
    (C_RED_BG, C_RED_BD, "Rejection / Dead-Letter"),
    (C_PURPLE_BG, C_PURPLE_BD, "Monitoring / Admin API"),
]
lx = 0.85
for fc, ec, text in legend_items:
    ax.add_patch(Rectangle((lx, 0.53), 0.30, 0.22, facecolor=fc, edgecolor=ec, lw=1.6))
    ax.text(lx + 0.40, 0.64, text, va="center", ha="left", fontsize=8.0, color=C_PRIMARY)
    lx += 2.48

ax.text(15.72, 0.38, "Code To Couture Backend Assignment  •  System Design Diagram",
        ha="right", va="center", fontsize=7.5, color="#94A3B8")

plt.tight_layout(pad=0.2)
out_path = os.path.join("docs", "webhook-architecture.png")
plt.savefig(out_path, dpi=200, facecolor="#F8FAFC", bbox_inches="tight")
print(f"Saved diagram to {out_path}")
