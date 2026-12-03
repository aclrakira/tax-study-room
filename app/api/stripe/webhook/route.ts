import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import { generateClient } from 'aws-amplify/data';
import type { Schema } from '@/amplify/data/resource';

const client = generateClient<Schema>();

export async function POST(req: NextRequest) {
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
  const body = await req.text();
  const signature = req.headers.get('stripe-signature')!;

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(
      body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET!
    );
  } catch (err: any) {
    return NextResponse.json({ error: `Webhook署名エラー: ${err.message}` }, { status: 400 });
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object as Stripe.Checkout.Session;
    const userId = session.metadata?.userId;
    const subscriptionId = session.subscription as string;

    if (userId && subscriptionId) {
      const sub = await stripe.subscriptions.retrieve(subscriptionId);
      const trialEndIso = sub.trial_end
        ? new Date(sub.trial_end * 1000).toISOString()
        : null;

      await (client.models.UserProfile as any).update({
        id: userId,
        planStatus: sub.status === 'trialing' ? 'TRIAL' : 'ACTIVE',
        trialEndsAt: trialEndIso,
        stripeCustomerId: session.customer as string,
        stripeSubscriptionId: subscriptionId,
      });
    }
  }

  if (event.type === 'invoice.paid') {
    const invoice = event.data.object as any;
    const subscriptionId = invoice.subscription as string;
    if (subscriptionId) {
      const { data: users } = await (client.models.UserProfile as any).list({
        filter: { stripeSubscriptionId: { eq: subscriptionId } },
      });
      if (users && users.length > 0) {
        await (client.models.UserProfile as any).update({
          id: users[0].id,
          planStatus: 'ACTIVE',
        });
      }
    }
  }

  if (
    event.type === 'customer.subscription.deleted' ||
    event.type === 'invoice.payment_failed'
  ) {
    const obj = event.data.object as any;
    const subscriptionId = obj.id || obj.subscription;
    if (subscriptionId) {
      const { data: users } = await (client.models.UserProfile as any).list({
        filter: { stripeSubscriptionId: { eq: subscriptionId } },
      });
      if (users && users.length > 0) {
        await (client.models.UserProfile as any).update({
          id: users[0].id,
          planStatus: 'EXPIRED',
        });
      }
    }
  }

  return NextResponse.json({ received: true });
}
