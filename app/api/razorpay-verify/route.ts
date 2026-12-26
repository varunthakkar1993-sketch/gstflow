import crypto from 'crypto';
import Razorpay from 'razorpay';
import { NextRequest, NextResponse } from 'next/server';
import sgMail from '@sendgrid/mail';
import { getPostHogClient } from '@/lib/posthog-server';
import { getAdmin, verifyAuth } from '@/lib/verify-auth';
import { planAmount, renewedEnd } from '@/lib/subscription';

// Nothing here initialises at module scope on purpose. Next collects page data
// for every route at build time, so a module-scope admin.initializeApp() or
// sgMail.setApiKey() fails the whole build on any machine without the server
// env vars set. Both are created lazily inside the handler instead.

export async function POST(req: NextRequest) {
  try {
    const admin = getAdmin();
    const db = admin.firestore();
    // Authenticate the caller from their Firebase ID token, not the request body.
    let userId: string;
    try {
      userId = await verifyAuth(req);
    } catch {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = await req.json();

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return NextResponse.json({ error: 'Missing payment details' }, { status: 400 });
    }

    const body = razorpay_order_id + '|' + razorpay_payment_id;
    const expectedSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET!)
      .update(body)
      .digest('hex');

    if (expectedSignature !== razorpay_signature) {
      return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
    }

    // Derive plan/billing/amount from the ACTUAL order on Razorpay, never from
    // the client, so a cheap order cannot be redeemed as a more expensive plan.
    const razorpay = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID!,
      key_secret: process.env.RAZORPAY_KEY_SECRET!,
    });
    const order = await razorpay.orders.fetch(razorpay_order_id);

    // Confirm the order was actually paid.
    if (order.status !== 'paid') {
      return NextResponse.json({ error: 'Order not paid' }, { status: 400 });
    }

    const plan = (order.notes?.plan as string) || 'pro';
    const billing = (order.notes?.billing as string) || '';
    // Only plan orders buy a plan. A paid ₹10 download order is genuine too, and
    // must not turn into a month of Pro.
    if (!planAmount(billing) || Number(order.amount) !== planAmount(billing)) {
      return NextResponse.json({ error: 'Not a plan payment' }, { status: 400 });
    }

    const subRef = db.collection('subscriptions').doc(userId);
    const usedRef = db.collection('planPayments').doc(razorpay_order_id);
    const outcome = await db.runTransaction(async (tx) => {
      const used = (await tx.get(usedRef)).data();
      const existing = (await tx.get(subRef)).data();
      // One order buys one period for one account, however often it is sent.
      if (used && used.userId !== userId) return 'taken';
      if (used || existing?.orderId === razorpay_order_id) return 'done';
      // Each payment buys a period; paying while still active extends it.
      const end = renewedEnd(billing, existing);
      tx.set(usedRef, { userId, billing, usedAt: new Date().toISOString() });
      tx.set(subRef, {
        plan,
        billing: existing?.billing === 'lifetime' ? 'lifetime' : billing,
        amountPaid: order.amount,
        paymentId: razorpay_payment_id,
        orderId: razorpay_order_id,
        activatedAt: new Date().toISOString(),
        expiresAt: end ? admin.firestore.Timestamp.fromDate(end) : null,
        status: 'active',
      });
      return 'new';
    });
    if (outcome === 'taken') {
      return NextResponse.json({ error: 'This payment was already used' }, { status: 400 });
    }
    if (outcome === 'done') return NextResponse.json({ success: true });

    // Send Pro confirmation email
    try {
      const userRecord = await admin.auth().getUser(userId);
      const userEmail = userRecord.email;
      if (userEmail) {
        const planLabel = billing === 'lifetime' ? 'Lifetime Deal' : billing === 'yearly' ? 'Pro Yearly' : 'Pro Monthly';
        const amountLabel = billing === 'lifetime' ? 'Rs. 5,999 (one-time)' : billing === 'yearly' ? 'Rs. 2,499/year' : 'Rs. 299/month';

        sgMail.setApiKey(process.env.SENDGRID_API_KEY || '');
        await sgMail.send({
          to: userEmail,
          from: { email: 'noreply@paavti.in', name: 'Paavti' },
          subject: `Welcome to Paavti Pro!`,
          html: `
            <div style="font-family: 'Helvetica Neue', Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 40px 24px;">
              <div style="text-align: center; margin-bottom: 32px;">
                <h1 style="font-size: 24px; color: #0f1f5c; margin: 0;">Paav<span style="color: #2563eb;">ti</span></h1>
              </div>
              <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 12px; padding: 20px; text-align: center; margin-bottom: 28px;">
                <div style="font-size: 28px; margin-bottom: 8px;">🎉</div>
                <div style="font-size: 18px; font-weight: 600; color: #16a34a;">You are now on ${planLabel}!</div>
              </div>
              <p style="font-size: 15px; color: #374151; line-height: 1.7; margin-bottom: 20px;">
                Thank you for upgrading. Your payment has been confirmed and your account is now unlocked with full Pro access.
              </p>
              <div style="background: #f8faff; border: 1px solid #e5e9f5; border-radius: 10px; padding: 18px 20px; margin-bottom: 24px;">
                <div style="font-size: 13px; color: #6b7280; margin-bottom: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">Payment Details</div>
                <div style="display: flex; justify-content: space-between; font-size: 14px; color: #374151; margin-bottom: 8px;">
                  <span>Plan</span>
                  <span style="font-weight: 600;">${planLabel}</span>
                </div>
                <div style="display: flex; justify-content: space-between; font-size: 14px; color: #374151; margin-bottom: 8px;">
                  <span>Amount</span>
                  <span style="font-weight: 600;">${amountLabel}</span>
                </div>
                <div style="display: flex; justify-content: space-between; font-size: 14px; color: #374151;">
                  <span>Payment ID</span>
                  <span style="font-weight: 600; font-size: 12px; color: #6b7280;">${razorpay_payment_id}</span>
                </div>
              </div>
              <p style="font-size: 15px; color: #374151; line-height: 1.7; margin-bottom: 8px;">
                Here is what you now have access to:
              </p>
              <ul style="font-size: 14px; color: #374151; line-height: 2; padding-left: 20px; margin-bottom: 28px;">
                <li>Unlimited invoices and quotes</li>
                <li>Custom logo on invoices</li>
                <li>Expense tracker with net profit</li>
                <li>Unlimited clients</li>
                <li>WhatsApp sharing</li>
                <li>Business dashboard</li>
              </ul>
              <div style="text-align: center; margin-bottom: 28px;">
                <a href="https://paavti.com/dashboard" style="background: #2563eb; color: #fff; padding: 13px 36px; border-radius: 9px; font-size: 15px; font-weight: 600; text-decoration: none; display: inline-block;">Go to Dashboard</a>
              </div>
              <div style="border-top: 1px solid #f0f4ff; padding-top: 20px; text-align: center;">
                <p style="font-size: 12px; color: #9ca3af;">Questions? Just reply to this email.</p>
                <p style="font-size: 12px; color: #9ca3af; margin-top: 4px;">Paavti. Built for India.</p>
              </div>
            </div>
          `,
        });
      }
    } catch (emailErr) {
      // Don't fail the payment verification if email fails
      console.error('Pro confirmation email failed:', emailErr);
    }

    const posthog = getPostHogClient();
    posthog.capture({
      distinctId: userId,
      event: 'payment_verified',
      properties: { plan, billing, payment_id: razorpay_payment_id, order_id: razorpay_order_id },
    });

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
