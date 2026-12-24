import { useTranslation } from 'react-i18next';
import { formatGiftMarketQuote } from '@/lib/gift-price-display';
import type { AvailableOffer, OfferSelection } from '@/lib/commercial-offers';
import { Button } from '@/components/ui/button';

export default function GiftOffer({ offers, selected, onSelect, country, loading, production, onRetry }: {
  offers: AvailableOffer[];
  selected: AvailableOffer | null;
  onSelect: (choice: OfferSelection) => void;
  country: string | null;
  loading: boolean;
  production?: string | null;
  onRetry?: () => void;
}) {
  const { t, i18n } = useTranslation('home');
  return (
    <section className="mt-6 space-y-4 rounded-2xl border border-primary/30 bg-card p-5" aria-label={t('gifts.offer.title')}>
      {offers.length > 0 && <fieldset>
        <legend className="mb-2 text-sm font-medium">{t('conversion.chooseOffer')}</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {offers.map(offer => <Button key={offer.source + offer.duration} variant={selected?.source === offer.source && selected.duration === offer.duration ? 'default' : 'outline'} className="h-auto min-h-12 whitespace-normal py-2 text-xs" aria-pressed={selected?.source === offer.source && selected.duration === offer.duration} onClick={() => onSelect(offer)}>
            {offer.source === 'existing' ? t('gifts.modalities.existing.title') : offer.duration ? t('gifts.upTo', { seconds: offer.duration }) : t('giftFlow.fullSong')} · {country && formatGiftMarketQuote(offer.cents, country, i18n.language)}
          </Button>)}
        </div>
      </fieldset>}
      <p className="text-xl font-semibold" aria-live="polite">{loading ? t('giftFlow.loading') : selected && country ? formatGiftMarketQuote(selected.cents, country, i18n.language) : t('conversion.notAvailable')}</p>
      {onRetry && <Button variant="outline" onClick={onRetry}>{t('giftFlow.retry')}</Button>}
      <p className="text-sm text-muted-foreground">{t('conversion.process')}</p>
      <p className="text-sm"><strong>{t('gifts.offer.production')}: </strong>{production?.trim() || t('gifts.offer.productionPending')}</p>
    </section>
  );
}
