'use client';

import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import type { Schema } from '@/amplify/data/resource';
import outputs from '@/amplify_outputs.json';

let configured = false;

export function ensureAmplifyConfigured() {
  if (configured) return;
  Amplify.configure(outputs, { ssr: true });
  configured = true;
}

export function getDbClient() {
  ensureAmplifyConfigured();
  return generateClient<Schema>();
}
