import { useState, useEffect } from "react";
import { useSearchParams, Navigate, Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CheckCircle, Music, Loader2, XCircle } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { analytics } from "@/lib/analytics";

const PaymentSuccess = () => {
  const { t, i18n } = useTranslation('checkout');
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const [verifying, setVerifying] = useState(true);
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(3);
  const [orderType, setOrderType] = useState<string>("vocal");

  const [itPaymentAmount, setItPaymentAmount] = useState<number | null>(null);
  const [giftId, setGiftId] = useState<string | null>(null);
  const orderId = searchParams.get('order_id');
  const sessionId = searchParams.get('session_id');
  const itPaymentId = searchParams.get('it_payment');

  // Italian EUR payments are confirmed only by the signed webhook; here we just wait for it.
  useEffect(() => {
    if (!itPaymentId || !orderId || !user) return;
    let tries = 0;
    let active = true;
    const poll = async () => {
      const { data } = await supabase.from('it_live_payments').select('status,amount_cents').eq('id', itPaymentId).maybeSingle();
      if (!active) return;
      if (data?.status === 'paid') {
        const [{ data: o }, { data: gift }] = await Promise.all([
          supabase.from('orders').select('is_instrumental,has_custom_lyric').eq('id', orderId).maybeSingle(),
          supabase.from('musical_gifts').select('id').eq('checkout_order_id', orderId).maybeSingle(),
        ]);
        setOrderType(o?.is_instrumental ? 'instrumental' : o?.has_custom_lyric ? 'custom_lyric' : 'vocal');
        setItPaymentAmount(data.amount_cents);
        setGiftId(gift?.id || null);
        analytics.purchase({ value: data.amount_cents / 100, currency: 'EUR', transaction_id: orderId, event_id: `purchase_${orderId}` });
        setVerified(true); setVerifying(false); return;
      }
      if (data?.status === 'failed' || data?.status === 'expired' || ++tries > 40) {
        setError(t('errors.verificationFailed')); setVerifying(false); return;
      }
      setTimeout(poll, 3000);
    };
    void poll();
    return () => { active = false; };
  }, [itPaymentId, orderId, user, t]);

  useEffect(() => {
    if (itPaymentId) return;
    const verifyPayment = async () => {
      if (!orderId || !sessionId || !user) {
        setVerifying(false);
        return;
      }

      try {
        const getCookie = (name: string) => {
          const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
          return m ? decodeURIComponent(m[1]) : undefined;
        };
        const fbp = getCookie('_fbp');
        const fbc = getCookie('_fbc');
        const { data, error: fnError } = await supabase.functions.invoke('verify-payment', {
          body: {
            sessionId,
            orderId,
            language: i18n.resolvedLanguage || i18n.language,
            fbp,
            fbc,
            event_source_url: window.location.href,
          }
        });

        if (fnError) throw fnError;

        if (data?.success && (data.status === 'paid' || data.paid === true)) {
          const { data: gift } = await supabase.from('musical_gifts').select('id').eq('checkout_order_id', orderId).maybeSingle();
          setGiftId(gift?.id || null);
          setVerified(true);
          setOrderType(data.orderType || "vocal");
          // Only fire purchase after backend-confirmed payment; dedupe is handled in analytics helper
          analytics.purchase({
            value: Number(data.amount ?? data.value ?? 0) || 0,
            currency: data.currency || 'BRL',
            transaction_id: orderId,
            event_id: `purchase_${orderId}`,
          });
          toast({
            title: t('toast.paymentConfirmed'),
            description: t('success.confirmedDescription'),
          });
        } else {
          setError(data?.message || t('errors.verificationFailed'));
        }
      } catch (err) {
        console.error('Verification error:', err);
        setError(t('errors.verificationFailed'));
      } finally {
        setVerifying(false);
      }
    };

    if (user) {
      verifyPayment();
    }
  }, [orderId, sessionId, user, toast, t]);

  // Auto-redirect countdown after verification success
  useEffect(() => {
    if (!verified) return;

    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          // Redirect based on order type
          if (giftId) { navigate(`/presentes/${giftId}`); } else if (orderType === "instrumental") {
            navigate('/dashboard');
          } else {
            // vocal and custom_lyric both go to CreateSong for approval
            navigate(`/criar-musica?orderId=${orderId}`);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [verified, navigate, orderType, orderId, giftId]);

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <Music className="w-8 h-8 animate-spin text-primary mx-auto mb-4" />
          <p className="text-muted-foreground">{t('loading')}</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/auth" replace />;
  }

  if (!orderId || (!sessionId && !itPaymentId)) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      <Card className="max-w-md w-full p-8 text-center">
        {verifying ? (
          <>
            <Loader2 className="w-16 h-16 text-primary mx-auto mb-6 animate-spin" />
            <h1 className="text-2xl font-bold mb-2">{t('success.verifying')}</h1>
            <p className="text-muted-foreground">
              {t('success.verifyingDescription')}
            </p>
          </>
        ) : verified ? (
          <>
            <div className="w-20 h-20 bg-green-500/20 rounded-full flex items-center justify-center mx-auto mb-6">
              <CheckCircle className="w-10 h-10 text-green-500" />
            </div>
            <h1 className="text-2xl font-bold mb-2">{t('success.confirmed')} 🎉</h1>
            <p className="text-muted-foreground mb-4">
              {t('success.confirmedDescription')}
            </p>
            {itPaymentAmount !== null && (
              <p className="font-semibold text-primary mb-2">
                {new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(itPaymentAmount / 100)}
              </p>
            )}
            <p className="text-sm text-muted-foreground mb-6">
              {t('success.redirecting', { seconds: countdown })}
            </p>
            <div className="space-y-3">
              <Button asChild className="w-full" size="lg">
                <Link to={`/acompanhar/${orderId}`}>
                  <Music className="w-4 h-4 mr-2" />
                  {t('success.trackOrder')}
                </Link>
              </Button>
              <Button asChild variant="outline" className="w-full">
                <Link to="/dashboard">{t('success.viewOrders')}</Link>
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="w-20 h-20 bg-destructive/20 rounded-full flex items-center justify-center mx-auto mb-6">
              <XCircle className="w-10 h-10 text-destructive" />
            </div>
            <h1 className="text-2xl font-bold mb-2">{t('errors.somethingWrong')}</h1>
            <p className="text-muted-foreground mb-6">
              {error || t('errors.verificationFailed')}
            </p>
            <div className="space-y-3">
              <Button asChild className="w-full" size="lg">
                <Link to={`/pedido/${orderId}`}>{t('errors.tryAgain')}</Link>
              </Button>
              <Button asChild variant="outline" className="w-full">
                <Link to="/dashboard">{t('errors.backToDashboard')}</Link>
              </Button>
            </div>
          </>
        )}
      </Card>
    </div>
  );
};

export default PaymentSuccess;
