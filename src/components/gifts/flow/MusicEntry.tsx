import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useCommercialOffers } from "@/hooks/useCommercialOffers";
import { offerPath } from "@/lib/commercial-offers";
import { formatGiftMarketQuote } from "@/lib/gift-price-display";
import { trackEvent } from "@/lib/analytics";
import GiftShell from "./GiftShell";

export default function MusicEntry() {
  const { t, i18n } = useTranslation("home");
  const offers = useCommercialOffers();
  const price = (cents: number) => offers.country ? formatGiftMarketQuote(cents, offers.country, i18n.language) : '';
  const entries = [...offers.digital, ...offers.short, ...offers.physical].filter(o => o.source === 'new');
  const labelDuration = (duration: number | null) => duration ? t('gifts.upTo', { seconds: duration }) : t('giftFlow.fullSong');
  const track = (product: string, duration: number | null) => trackEvent('marketing_cta', { audience: 'gift', destination: 'priced_offer', product, duration: duration ?? 'full' });
  return (
    <GiftShell title={t("giftFlow.entryTitle")}>
      <p className="mb-6 text-muted-foreground">{t('conversion.chooseOffer')}</p>
      {offers.loading ? <p role="status">{t('giftFlow.loading')}</p> : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            {entries.map(offer => (
              <article key={offer.product + offer.duration} className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5">
                {offer.product === 'digital' && offer === entries[0] && <span className="text-xs font-semibold text-primary">{t('conversion.recommended')}</span>}
                <h2 className="text-lg font-semibold">{t('gifts.products.' + offer.product + '.name')} · {labelDuration(offer.duration)}</h2>
                <p className="text-sm text-muted-foreground">{t('gifts.products.' + offer.product + '.description')}</p>
                <p className="mt-auto text-2xl font-bold">{price(offer.cents)}</p>
                <Button asChild className="min-h-12"><Link to={offerPath(offer)} onClick={() => track(offer.product, offer.duration)}>{t('conversion.choose')}</Link></Button>
                {offer.product !== 'short' && <Link className="text-sm text-primary underline" to={offer.product === 'digital' ? '/cartao-digital' : '/cartao-fisico'}>{t('conversion.preview')}</Link>}
              </article>
            ))}
            {offers.full !== null && (
              <article className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5">
                <h2 className="text-lg font-semibold">{t('giftFlow.songOnly')} · {t('giftFlow.fullSong')}</h2>
                <p className="text-sm text-muted-foreground">{t('conversion.fullDescription')}</p>
                <p className="mt-auto text-2xl font-bold">{price(offers.full)}</p>
                <Button asChild className="min-h-12"><Link to="/briefing?planId=single&purpose=gift" onClick={() => track('full', null)}>{t('conversion.choose')}</Link></Button>
              </article>
            )}
          </div>
          {!entries.length && offers.full === null && <p role="status" className="rounded-xl border p-4">{t('conversion.unavailable')}</p>}
          {(offers.catalog.isError || offers.single.isError) && <Button variant="outline" className="mt-4" onClick={() => { void offers.catalog.refetch(); if (offers.country === 'BR') void offers.single.refetch(); }}>{t('giftFlow.retry')}</Button>}
          <p className="mt-6 text-sm text-muted-foreground">{t('conversion.process')}</p>
          <p className="mt-2 text-sm text-muted-foreground"><strong>{t('gifts.offer.production')}: </strong>{offers.catalog.data?.operations.production_estimate?.trim() || t('gifts.offer.productionPending')}</p>
        </>
      )}
      <Button asChild variant="outline" className="mt-6 min-h-11"><Link to="/#exemplos">{t('hero.ctaExamples')}</Link></Button>
    </GiftShell>
  );
}
