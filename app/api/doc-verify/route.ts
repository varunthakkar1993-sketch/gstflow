import { NextRequest, NextResponse } from 'next/server';
import { DOC_PRODUCTS } from '@/lib/doc-pricing';
import { getCaller, parseDoc, settleOrder, unlock, withinRate, type Caller, type Settled } from '@/lib/doc-wallet';
import { getPostHogClient } from '@/lib/posthog-server';
import { getRazorpay } from '@/lib/razorpay-server';

// Checks orders with Razorpay, credits the paid ones, then unlocks the document.
export async function POST(req: NextRequest) {
  let caller: Caller;
  try {
    caller = await getCaller(req);
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!withinRate(req, 'doc-verify', 60)) {
    return NextResponse.json({ error: 'Too many tries. Please wait a minute.' }, { status: 429 });
  }
  try {
    const { orderIds, doc } = await req.json();
    const ids = (Array.isArray(orderIds) ? orderIds : [])
      .filter((id): id is string => typeof id === 'string' && /^order_[A-Za-z0-9]{1,40}$/.test(id))
      .slice(0, 5);
    const razorpay = getRazorpay();
    const orders: Record<string, Settled['status']> = {};
    await Promise.all(ids.map(async (id) => {
      const s = await settleOrder(razorpay, id);
      orders[id] = s.status;
      if (s.status !== 'credited' || !s.product) return;
      try {
        await getPostHogClient().captureImmediate({
          distinctId: s.notes?.distinctId || s.notes?.wallet || id,
          event: 'doc_payment_completed',
          properties: {
            product: s.product, rupees: DOC_PRODUCTS[s.product].rupees,
            doc_type: s.notes?.docType, source: s.notes?.source, order_id: id,
          },
        });
      } catch (err) {
        // The payment is credited already; losing the event must not undo that.
        console.error('PostHog capture failed:', err);
      }
    }));
    return NextResponse.json({ orders, ...(await unlock(caller, parseDoc(doc), true)) });
  } catch (err) {
    console.error('doc-verify failed:', err);
    return NextResponse.json({ error: 'Could not check the payment.' }, { status: 500 });
  }
}
