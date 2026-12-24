import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { useBriefingTranslations } from "@/hooks/useBriefingTranslations";
import { useFlowBusy } from "@/hooks/useFlowBusy";
import { guestOccasions, guestScopeForPath, localGuestDraft, storeGuestDraft, type GuestOccasion } from "@/lib/guest-personalization";
import { trackEvent } from "@/lib/analytics";
import GiftShell from "./GiftShell";

export default function GuestPersonalization({ returnPath, price }: { returnPath: string; price: string }) {
  const { t, i18n } = useTranslation("home");
  const { styleOptions } = useBriefingTranslations();
  const nav = useNavigate();
  useFlowBusy(true);
  const scope = guestScopeForPath(returnPath) || "";
  const full = scope === 'full-song';
  const [,product,duration] = scope.split(':');
  const offerLabel = full ? t('giftFlow.songOnly') + ' · ' + t('giftFlow.fullSong') :
    t('gifts.products.'+product+'.name') + ' · ' + (duration === 'normal' ? t('giftFlow.fullSong') : t('gifts.upTo',{seconds:Number(duration)}));
  const styles = (full ? styleOptions.slice(0,15) : styleOptions).filter(o => o.id !== 'outros');
  const preferredStyle = i18n.language.startsWith('it') ? 'pop_italiano' : i18n.language.startsWith('es') ? 'pop_latino' : 'pop';
  const [saved] = useState(() => localGuestDraft(returnPath));
  const [recipient, setRecipient] = useState(saved?.recipient || "");
  const [occasion, setOccasion] = useState<GuestOccasion>(saved?.occasion || "any");
  const [story, setStory] = useState(saved?.story || "");
  const [style, setStyle] = useState(saved?.style || (styles.some(o=>o.id===preferredStyle) ? preferredStyle : styles[0]?.id || ""));
  const [error, setError] = useState(false);
  const maxStory = full ? 340 : 6000;
  const valid = recipient.trim().length > 0 && story.trim().length >= 20 && styles.some(o=>o.id===style);
  useEffect(() => { trackEvent('guest_personalization_started', { product: full ? 'full-song' : scope.split(':')[1] }); }, [scope, full]);
  const continueToLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    try {
      const target = storeGuestDraft(window.localStorage,returnPath,{recipient,occasion,story,style},crypto.randomUUID());
      trackEvent('guest_personalization_completed', { product: full ? 'full-song' : scope.split(':')[1] });
      nav('/auth?redirect='+encodeURIComponent(target));
    } catch { setError(true); }
  };
  return <GiftShell title={t('guest.title')}>
    <div className="mx-auto max-w-2xl space-y-6">
      <p className="text-muted-foreground">{t('guest.subtitle')}</p>
      <div className="rounded-xl border border-primary/30 bg-primary/5 p-4">
        <p className="text-sm font-medium">{t('guest.selectedPrice')}</p>
        <p className="mt-1 text-sm">{offerLabel}</p>
        <p className="mt-1 text-2xl font-bold">{price}</p>
      </div>
      <form onSubmit={continueToLogin} className="space-y-5 rounded-2xl border border-border bg-card p-5 sm:p-7">
        <div className="space-y-2">
          <Label htmlFor="guest-recipient">{t('guest.recipient')}</Label>
          <Input id="guest-recipient" value={recipient} onChange={e=>setRecipient(e.target.value)} maxLength={60} placeholder={t('guest.recipientPlaceholder')} required autoComplete="off" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="guest-occasion">{t('giftFlow.occasion')}</Label>
          <select id="guest-occasion" value={occasion} onChange={e=>setOccasion(e.target.value as GuestOccasion)} className="w-full min-h-12 rounded-xl border border-input bg-background p-3 text-sm">
            {guestOccasions.map(o=><option value={o} key={o}>{t('gifts.themes.'+o)}</option>)}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="guest-story">{t('guest.story')}</Label>
          <Textarea id="guest-story" value={story} onChange={e=>setStory(e.target.value)} rows={5} minLength={20} maxLength={maxStory} placeholder={t('guest.storyPlaceholder')} required />
          <p className="text-xs text-muted-foreground">{t('guest.minStory')} · {story.length}/{maxStory}</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="guest-style">{t('giftFlow.style')}</Label>
          <select id="guest-style" value={style} onChange={e=>setStyle(e.target.value)} className="w-full min-h-12 rounded-xl border border-input bg-background p-3 text-sm">
            {styles.map(o=><option value={o.id} key={o.id}>{o.label}</option>)}
          </select>
          <p className="text-xs text-muted-foreground">{t('guest.moreLater')}</p>
        </div>
        <Button type="submit" disabled={!valid} className="min-h-12 w-full whitespace-normal">{t('guest.continue')}</Button>
        <p className="text-xs text-muted-foreground">{t('guest.privacy')}</p>
        {error && <p role="alert" className="text-sm text-destructive">{t('guest.storageError')} <Link className="underline" to={'/auth?redirect='+encodeURIComponent(returnPath)}>{t('guest.withoutDraft')}</Link></p>}
      </form>
      <Link to="/escolher-musica" className="text-sm text-primary underline">{t('conversion.moreOptions')}</Link>
    </div>
  </GiftShell>;
}
