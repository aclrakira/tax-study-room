import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import { createClient } from '@supabase/supabase-js';

export async function POST(req: NextRequest) {
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);

  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceRoleKey) {
    return NextResponse.json(
      { error: 'SUPABASE_SERVICE_ROLE_KEY が設定されていません' },
      { status: 500 }
    );
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    serviceRoleKey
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

  try {
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session;
      const userId = session.metadata?.userId;
      const subscriptionId = session.subscription as string;

      if (!userId || !subscriptionId) {
        return NextResponse.json(
          { error: 'userId または subscriptionId が不足しています', userId, subscriptionId },
          { status: 400 }
        );
      }

      let customerEmail =
        session.customer_details?.email ||
        session.customer_email ||
        '';

      if (!customerEmail) {
        const { data: authData } = await supabase.auth.admin.getUserById(userId);
        customerEmail = authData?.user?.email || '';
      }

      const sub = await stripe.subscriptions.retrieve(subscriptionId);
      const trialEndIso = sub.trial_end
        ? new Date(sub.trial_end * 1000).toISOString()
        : null;

      const { error } = await supabase
        .from('user_profiles')
        .upsert(
          {
            id: userId,
            user_id: userId,
            email: customerEmail,
            plan_status: sub.status === 'trialing' ? 'TRIAL' : 'ACTIVE',
            trial_ends_at: trialEndIso,
            stripe_customer_id: session.customer as string,
            stripe_subscription_id: subscriptionId,
          },
          { onConflict: 'id' }
        );

      if (error) {
        return NextResponse.json({ error: `DB書き込みエラー: ${error.message}` }, { status: 500 });
      }
    }

    if (event.type === 'invoice.paid') {
      const invoice = event.data.object as any;
      const subscriptionId =
        invoice.subscription ||
        invoice.parent?.subscription_details?.subscription;

      if (subscriptionId && invoice.amount_paid > 0) {
        const { error } = await supabase
          .from('user_profiles')
          .update({ plan_status: 'ACTIVE' })
          .eq('stripe_subscription_id', subscriptionId);

        if (error) {
          return NextResponse.json({ error: `DB更新エラー: ${error.message}` }, { status: 500 });
        }
      }
    }

    if (
      event.type === 'customer.subscription.deleted' ||
      event.type === 'invoice.payment_failed'
    ) {
      const obj = event.data.object as any;
      const subscriptionId =
        obj.id?.startsWith('sub_')
          ? obj.id
          : obj.subscription || obj.parent?.subscription_details?.subscription;

      if (subscriptionId) {
        const { error } = await supabase
          .from('user_profiles')
          .update({ plan_status: 'EXPIRED' })
          .eq('stripe_subscription_id', subscriptionId);

        if (error) {
          return NextResponse.json({ error: `DB解約更新エラー: ${error.message}` }, { status: 500 });
        }
      }
    }

    return NextResponse.json({ received: true });
  } catch (err: any) {
    return NextResponse.json({ error: `Webhook処理エラー: ${err.message}` }, { status: 500 });
  }
}
