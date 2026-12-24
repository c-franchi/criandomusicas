import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useGiftCatalog } from '@/hooks/useMusicalGifts';
import { usePaymentAccess } from '@/hooks/usePaymentAccess';
import { availableOffers, fullSongQuote } from '@/lib/commercial-offers';

export function useCommercialOffers() {
  const catalog = useGiftCatalog();
  const { country, loading: marketLoading } = usePaymentAccess();
  const single = useQuery({
    queryKey: ['commercial-single-price'],
    enabled: country === 'BR',
    queryFn: async () => {
      const { data, error } = await supabase.from('pricing_config')
        .select('id,name,price_cents,price_promo_cents,is_active').eq('id', 'single').maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const prices = catalog.isError ? undefined : catalog.data;
  return {
    country, catalog, single,
    loading: marketLoading || (country === 'BR' && (catalog.isPending || single.isPending)),
    digital: availableOffers('digital', country, prices),
    short: availableOffers('short', country, prices),
    physical: availableOffers('physical', country, prices),
    full: fullSongQuote(country, single.isError ? null : single.data),
  };
}
