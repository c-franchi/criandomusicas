import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Share2, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { giftShareLinks } from "@/lib/gift-sharing";
export default function GiftShare({
  url,
  title,
  recipient,
  received = false,
  language,
}: {
  url: string;
  title?: string;
  recipient?: string;
  received?: boolean;
  /** Gift language: the share text goes to the recipient, so it follows the gift, not the viewer's UI. */
  language?: string | null;
}) {
  const { t: tUi, i18n } = useTranslation("home");
  const mt = language ? i18n.getFixedT(language, "home") : tUi;
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  const t = tUi;
  const [, setLoaded] = useState(0);
  useEffect(() => { if (language) void i18n.loadLanguages(language).then(() => setLoaded(n => n + 1)); }, [i18n, language]);
  const message = mt(received?'giftFlow.shareReceivedMessage':'giftFlow.shareGiftMessage',{name:recipient?`${recipient}, `:''});
  const links = giftShareLinks(url, title || mt("giftFlow.received"),message);
  const copy = async (text = links.url) => {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(t("giftFlow.copied"));
    } catch {
      setNotice(t("giftFlow.copyError"));
    }
  };
  const share = async () => {
    setBusy(true);
    setNotice("");
    try {
      if (navigator.share)
        await navigator.share({
          title: mt("giftFlow.received"),
          text: links.shareText,
        });
      else await copy(links.shareText);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError"))
        setNotice(t("giftFlow.shareFallback"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      className="rounded-2xl border border-primary/30 bg-background p-5 text-left text-foreground space-y-4"
      aria-label={t("giftFlow.socialTitle")}
    >
      <h2 className="text-lg font-semibold">{t("giftFlow.socialTitle")}</h2>
      <p className="text-sm text-muted-foreground">
        {t("giftFlow.socialHelp")}
      </p>
      <p className="whitespace-pre-line rounded-xl bg-muted p-4 text-sm">{message}</p>
      <Button
        className="min-h-12 w-full h-auto whitespace-normal py-3"
        disabled={busy}
        onClick={() => void share()}
      >
        <Share2 className="h-4 w-4 mr-2" />
        {t("giftFlow.socialNative")}
      </Button>
      <div className="flex flex-wrap gap-2">
        {(more ? ["whatsapp", "facebook", "telegram", "x", "email"] as const : ["whatsapp"] as const).map(
          (network) => (
            <Button
              key={network}
              asChild
              variant="outline"
              className="min-h-11"
            >
              <a
                href={links[network]}
                target={network === "email" ? undefined : "_blank"}
                rel="noopener noreferrer"
              >
                {
                  {
                    whatsapp: "WhatsApp",
                    facebook: "Facebook",
                    telegram: "Telegram",
                    x: "X",
                    email: t("giftFlow.email"),
                  }[network]
                }
              </a>
            </Button>
          ),
        )}
        <Button
          variant="outline"
          className="min-h-11"
          onClick={() => void copy()}
        >
          <Copy className="h-4 w-4 mr-2" />
          {t("giftFlow.copyLink")}
        </Button>
      </div>
      <Button variant="ghost" className="min-h-11" aria-expanded={more} onClick={() => setMore(!more)}>{t(more ? "giftFlow.fewerOptions" : "giftFlow.moreOptions")}</Button>
      <Button variant="outline" className="min-h-11" onClick={() => void copy(links.shareText)}>{t('giftFlow.copyMessage')}</Button>
      {more && <p className="text-xs leading-relaxed text-muted-foreground">{t("giftFlow.instagramHelp")}</p>}
      <input
        readOnly
        value={links.url}
        aria-label={t("giftFlow.copyLink")}
        onFocus={(e) => e.target.select()}
        className="w-full rounded-lg border bg-muted px-3 py-2 text-xs"
      />
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
    </section>
  );
}
