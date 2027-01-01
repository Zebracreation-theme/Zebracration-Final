import type { PagesContext } from '../../../_lib/env.ts';
import { handlePublicTrackingLookup } from '../track-by-id.ts';

export async function onRequestGet(context: PagesContext<{ trackingId: string }>): Promise<Response> {
  return handlePublicTrackingLookup(context.params?.trackingId ?? '', context.env);
}
