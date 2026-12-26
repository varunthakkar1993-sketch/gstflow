import Razorpay from 'razorpay';
import { NextRequest, NextResponse } from 'next/server';
import { getPostHogClient } from '@/lib/posthog-server';
import { planAmount } from '@/lib/subscription';

export async function POST(req: NextRequest) {
  const razorpay = new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID!,
    key_secret: process.env.RAZORPAY_KEY_SECRET!,
  });
  try {
    const { plan, billing } = await req.json();
    const amount = planAmount(billing);
    if (!amount) {
      return NextResponse.json({ error: 'Invalid plan' }, { status: 400 });
    }
    const order = await razorpay.orders.create({
      amount,
      currency: 'INR',
      receipt: `receipt_${Date.now()}`,
      notes: { plan, billing },
    });
    const posthog = getPostHogClient();
    posthog.capture({
      distinctId: order.id,
      event: 'payment_order_created',
      properties: { plan, billing, amount_paise: amount, order_id: order.id },
    });
    return NextResponse.json({ orderId: order.id, amount, currency: 'INR', keyId: process.env.RAZORPAY_KEY_ID });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
