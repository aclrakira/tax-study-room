import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import { createClient } from '@supabase/supabase-js';

export async function POST(req: NextRequest) {
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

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

      await supabase
        .from('user_profiles')
        .update({
          plan_status: sub.status === 'trialing' ? 'TRIAL' : 'ACTIVE',
          trial_ends_at: trialEndIso,
          stripe_customer_id: session.customer as string,
          stripe_subscription_id: subscriptionId,
        })
        .eq('id', userId);
    }
  }

  if (event.type === 'invoice.paid') {
    const invoice = event.data.object as any;
    const subscriptionId = invoice.subscription as string;
    if (subscriptionId) {
      await supabase
        .from('user_profiles')
        .update({ plan_status: 'ACTIVE' })
        .eq('stripe_subscription_id', subscriptionId);
    }
  }

  if (
    event.type === 'customer.subscription.deleted' ||
    event.type === 'invoice.payment_failed'
  ) {
    const obj = event.data.object as any;
    const subscriptionId = obj.id || obj.subscription;
    if (subscriptionId) {
      await supabase
        .from('user_profiles')
        .update({ plan_status: 'EXPIRED' })
        .eq('stripe_subscription_id', subscriptionId);
    }
  }

  return NextResponse.json({ received: true });
}
