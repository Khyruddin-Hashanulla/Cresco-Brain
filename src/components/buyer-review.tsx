"use client";

import { Card, CardHeader, secondaryButtonClass } from "@/components/ui";
import { buildBuyerReview } from "@/lib/buyer-classification";
import { downloadCsv } from "@/lib/csv";
import type { DemoState } from "@/lib/types";

export function BuyerReview({ state, from, to }: { state: DemoState; from: string; to: string }) {
  const review = buildBuyerReview(state, from, to);
  return <Card>
    <CardHeader title="Buyer classification review" description="Review recorded B2B and B2C classifications with your CA. This register is not a GST portal upload." />
    <div className="space-y-3 p-4">
      <p className="text-sm">{review.b2b} B2B document(s) · {review.unclassified} unclassified or invalid document(s) in this period.</p>
      {review.unclassified > 0 ? <p className="text-xs text-on-surface-variant">Check original invoices for legacy records. Keep corrections and classifications in your CA working papers until verified.</p> : null}
      <div className="flex flex-wrap gap-3">
        <button type="button" className={secondaryButtonClass} disabled={review.rows.length < 2}
          onClick={() => downloadCsv(`cresco-buyer-review-${from}-${to}.csv`, review.rows)}>Download buyer review CSV</button>
        <button type="button" className={secondaryButtonClass} disabled={review.lineRows.length < 2}
          onClick={() => downloadCsv(`cresco-hsn-line-review-${from}-${to}.csv`, review.lineRows)}>Download HSN line review CSV</button>
      </div>
    </div>
  </Card>;
}
