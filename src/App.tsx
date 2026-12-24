import RouteScrollReset from '@/components/RouteScrollReset';
import PwaInstallPrompt from '@/components/PwaInstallPrompt';
import { isPublicGiftPath, giftEntries } from '@/lib/gift-entry-paths.mjs';
import GiftAvailabilityProvider from '@/components/gifts/GiftAvailabilityProvider';
import { Suspense, lazy } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthProvider } from "@/hooks/useAuth";
import { usePWAUpdate } from "@/hooks/usePWAUpdate";
import PageLoader from "@/components/PageLoader";
import UpdateBanner from "@/components/UpdateBanner";
import ProfileOnboardingWrapper from "@/components/ProfileOnboardingWrapper";
import TourWrapper from "@/components/TourWrapper";
import ContinueFlowBar from "@/components/ContinueFlowBar";
import { usePageTracking } from "@/hooks/usePageTracking";
import LegacyCreatorRedirect from "@/components/LegacyCreatorRedirect";
import MaintenanceGate from "@/components/MaintenanceGate";
import MaintenancePage from "@/pages/Maintenance";
import { useMaintenance } from "@/hooks/useMaintenance";

// Critical path - load immediately
import Index from "./pages/Index";
import Auth from "./pages/Auth";
import NotFound from "./pages/NotFound";

// Lazy load other pages for better performance
const Briefing = lazy(() => import("./pages/Briefing"));
const CreateSong = lazy(() => import("./pages/CreateSong"));
const Order = lazy(() => import("./pages/Order"));
const OrderDetails = lazy(() => import("./pages/OrderDetails"));
const OrderTracking = lazy(() => import("./pages/OrderTracking"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const TestOpenAI = lazy(() => import("./pages/TestOpenAI"));
const OrderLyricsPage = lazy(() => import("./pages/OrderLyricsPage"));
const Planos = lazy(() => import("./pages/Planos"));
const Criadores = lazy(() => import("./pages/Criadores"));
const Profile = lazy(() => import("./pages/Profile"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const AdminSettings = lazy(() => import("./pages/AdminSettings"));
const PaymentSuccess = lazy(() => import("./pages/PaymentSuccess"));
const Checkout = lazy(() => import("./pages/Checkout"));
const Install = lazy(() => import("./pages/Install"));
const PrivacyPolicy = lazy(() => import("./pages/PrivacyPolicy"));
const TermsOfUse = lazy(() => import("./pages/TermsOfUse"));
const MusicRules = lazy(() => import("./pages/MusicRules"));
const MusicShare = lazy(() => import("./pages/MusicShare"));
const MusicEntry = lazy(() => import("./components/gifts/flow/MusicEntry"));
const GiftWizard = lazy(() => import('./components/gifts/flow/GiftWizard'));
const GiftTracking = lazy(() => import('./components/gifts/flow/GiftTracking'));
const GiftList = lazy(() => import('./components/gifts/flow/GiftTracking').then(module => ({default:module.GiftList})));
const PublicGift = lazy(() => import('./components/gifts/flow/PublicGift'));
const GiftPrint = lazy(() => import('./components/gifts/flow/GiftPrint'));
const AdminGifts = lazy(() => import('./components/gifts/flow/AdminGifts'));
const AdminItalyTest = lazy(() => import('./pages/AdminItalyTest'));
const AdminItalySales = lazy(() => import('./pages/AdminItalySales'));
const MusicalGiftProduct = lazy(() => import("./pages/MusicalGiftProduct"));
const VideoCheckout = lazy(() => import("./pages/VideoCheckout"));
const VideoUpload = lazy(() => import("./pages/VideoUpload"));
const CreatorCheckout = lazy(() => import("./pages/CreatorCheckout"));
const AdminEmailMarketing = lazy(() => import("./pages/AdminEmailMarketing"));
const PaymentGateway = lazy(() => import("./pages/PaymentGateway"));

const queryClient = new QueryClient();

const PageHelpers = () => {
  const {pathname} = useLocation();
  if (isPublicGiftPath(pathname)) return null;
  return <><ProfileOnboardingWrapper /><TourWrapper /><RouteTracker /><ContinueFlowBar /></>;
};

const RouteTracker = () => {
  usePageTracking();
  return null;
};

const MaintenancePreview = () => {
  const { data } = useMaintenance();
  return <MaintenancePage title={data?.title} message={data?.message} />;
};

// PWA Update Handler Component with visual banner
const PWAUpdateHandler = () => {
  const { showUpdateBanner, forceUpdate, dismissBanner } = usePWAUpdate();
  
  if (!showUpdateBanner) return null;
  
  return (
    <UpdateBanner 
      onUpdate={forceUpdate} 
      onDismiss={dismissBanner} 
    />
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <TooltipProvider>
        <PWAUpdateHandler />
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <RouteScrollReset />
          <MaintenanceGate>
          <GiftAvailabilityProvider>
          <PageHelpers />
          <PwaInstallPrompt />
          <Suspense fallback={<PageLoader />}>
            <Routes>
              {/* Critical routes - loaded immediately */}
              <Route path="/" element={<LegacyCreatorRedirect><Index /></LegacyCreatorRedirect>} />
              <Route path="/auth" element={<Auth />} />
              <Route path="/manutencao" element={<MaintenancePreview />} />
              <Route path="/~oauth/callback" element={<Auth />} />
              <Route path="/auth/callback" element={<Auth />} />
              
              {/* Lazy loaded routes */}
              <Route path="/escolher-musica" element={<MusicEntry />} />
              <Route path="/presentes" element={<GiftList />} />
              <Route path="/presentes/novo" element={<GiftWizard />} />
              <Route path="/presentes/:id/editar" element={<GiftWizard />} />
              <Route path="/presentes/:id/imprimir" element={<GiftPrint />} />
              <Route path="/presentes/:id" element={<GiftTracking />} />
              <Route path="/presente/:token" element={<PublicGift />} />
              <Route path="/presente.html" element={<PublicGift />} />
              {Object.values(giftEntries).map(path => <Route key={path} path={path} element={<PublicGift />} />)}
              <Route path="/admin/presentes" element={<AdminGifts />} />
              <Route path="/admin/teste-italia" element={<AdminItalyTest />} />
              <Route path="/admin/vendas-italia" element={<AdminItalySales />} />
              <Route path="/briefing" element={<Briefing />} />
              <Route path="/cartao-digital" element={<MusicalGiftProduct product="digital" />} />
              <Route path="/musicas-curtas" element={<MusicalGiftProduct product="short" />} />
              <Route path="/cartao-fisico" element={<MusicalGiftProduct product="physical" />} />
              <Route path="/criar-musica" element={<CreateSong />} />
              <Route path="/create-song" element={<CreateSong />} />
              <Route path="/planos" element={<LegacyCreatorRedirect><Planos /></LegacyCreatorRedirect>} />
              <Route path="/criadores" element={<Criadores />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/perfil" element={<Profile />} />
              <Route path="/admin" element={<AdminDashboard />} />
              <Route path="/admin/configuracoes" element={<AdminSettings />} />
              <Route path="/admin/marketing" element={<AdminEmailMarketing />} />
              <Route path="/pagamento-sucesso" element={<PaymentSuccess />} />
              <Route path="/checkout/:orderId" element={<Checkout />} />
              <Route path="/pagamento/:orderId" element={<PaymentGateway />} />
              <Route path="/install" element={<Install />} />
              <Route path="/privacidade" element={<PrivacyPolicy />} />
              <Route path="/termos" element={<TermsOfUse />} />
              <Route path="/termos-de-uso" element={<Navigate to="/termos" replace />} />
              <Route path="/politica-de-privacidade" element={<Navigate to="/privacidade" replace />} />
              <Route path="/regras" element={<MusicRules />} />
              <Route path="/m/:orderId" element={<MusicShare />} />
              <Route path="/m/:orderId/:version" element={<MusicShare />} />
              <Route path="/acompanhar/:orderId" element={<OrderTracking />} />
              <Route path="/test-openai" element={<TestOpenAI />} />
              <Route path="/pedido/:orderId/letras" element={<OrderLyricsPage />} />
              <Route path="/pedido/:orderId" element={<OrderDetails />} />
              <Route path="/order/:orderId" element={<Order />} />
              <Route path="/video-checkout/:orderId" element={<VideoCheckout />} />
              <Route path="/video-upload/:videoOrderId" element={<VideoUpload />} />
              <Route path="/creator-checkout/:planId" element={<CreatorCheckout />} />
              
              {/* Catch-all route */}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
          </GiftAvailabilityProvider>
          </MaintenanceGate>
        </BrowserRouter>
      </TooltipProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
