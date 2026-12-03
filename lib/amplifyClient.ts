'use client';

import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import type { Schema } from '@/amplify/data/resource';
import outputs from '@/amplify_outputs.json';

let configured = false;

export function ensureAmplifyConfigured() {
  if (configured) return;
  try {
    if ((outputs as any).auth || (outputs as any).data) {
      Amplify.configure(outputs as any, { ssr: true });
      configured = true;
    }
  } catch {}
}

export function getDbClient() {
  ensureAmplifyConfigured();
  return generateClient<Schema>();
}
