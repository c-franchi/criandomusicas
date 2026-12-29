import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../integrations/supabase/types';

type Order = Pick<Database['public']['Tables']['orders']['Row'], 'id' | 'user_id' | 'payment_status' | 'status' | 'is_preview' | 'sandbox_market'>;
interface ReadyTrack { id: string; audio_url: string | null; status: string }

/** Best-effort click telemetry; the caller must never await before the native
 * download action. RLS independently verifies the persisted order and track. */
export async function recordTrackDownloadClick(
  client: SupabaseClient<Database>, order: Order | null,
  track: ReadyTrack, actorId: string | undefined, isAdmin: boolean,
): Promise<void> {
  if (isAdmin || !actorId || !order || order.user_id !== actorId
    || order.payment_status !== 'PAID' || !['MUSIC_READY', 'COMPLETED'].includes(order.status)
    || order.sandbox_market != null || order.is_preview === true
    || track.status !== 'READY' || !track.audio_url || !track.id) return;

  try {
    const { error } = await client.from('download_click_analytics').insert({
      order_id: order.id,
      track_id: track.id,
    });
    if (error) console.warn('Não foi possível registrar clique de download.');
  } catch {
    // Analytics failure must not prevent the user from obtaining their music.
    console.warn('Não foi possível registrar clique de download.');
  }
}
