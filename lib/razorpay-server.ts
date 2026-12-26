import Razorpay from 'razorpay';

// Created per request, not at module scope: the build has no server env vars.
export function getRazorpay() {
  return new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID!,
    key_secret: process.env.RAZORPAY_KEY_SECRET!,
  });
}
