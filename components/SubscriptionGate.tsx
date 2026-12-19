'use client';

import React from 'react';

interface Props {
  userId?: string;
  email?: string;
  planStatus?: string;
  trialEndsAt?: string | null;
  stripeCustomerId?: string | null;
  children: React.ReactNode;
}

export default function SubscriptionGate({ children }: Props) {
  return <>{children}</>;
}
