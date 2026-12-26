import { NextRequest, NextResponse } from 'next/server';
import { DOC_PRODUCTS, type DocProduct } from '@/lib/doc-pricing';
import { getCaller, withinRate, type Caller } from '@/lib/doc-wallet';
import { getRazorpay } from '@/lib/razorpay-server';

// Opens a Razorpay order for one download (₹10) or a pack of 20 (₹100).
export async function POST(req: NextRequest) {
  let caller: Caller;
  try {
    caller = await getCaller(req);
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!withinRate(req, 'doc-order', 20)) {
    return NextResponse.json({ error: 'Too many tries. Please wait a minute.' }, { status: 429 });
  }
  try {
    const { product, docType, source, distinctId } = await req.json();
    if (!Object.hasOwn(DOC_PRODUCTS, String(product))) {
      return NextResponse.json({ error: 'Invalid product' }, { status: 400 });
    }
    const amount = DOC_PRODUCTS[product as DocProduct].rupees * 100;
    const note = (v: unknown) => String(v ?? '').slice(0, 200);
    const order = await getRazorpay().orders.create({
      amount,
      currency: 'INR',
      receipt: `doc_${Date.now()}`,
      // The wallet is fixed here, so whoever reports the payment, it lands in the right place.
      notes: {
        product, wallet: caller.walletId, docType: note(docType), source: note(source), distinctId: note(distinctId),
      },
    });
    return NextResponse.json({ orderId: order.id, amount, currency: 'INR', keyId: process.env.RAZORPAY_KEY_ID });
  } catch (err) {
    console.error('doc-order failed:', err);
    return NextResponse.json({ error: 'Could not start the payment.' }, { status: 500 });
  }
}
