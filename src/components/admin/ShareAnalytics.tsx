import { useState, useEffect, useCallback, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/integrations/supabase/client';
import { Share2, Eye, Play, MousePointer, Download, TrendingUp, Music, RefreshCw } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend, PieChart, Pie, Cell } from 'recharts';
import { MARKET_NAMES, buildAnalyticsReport, loadAnalyticsSource, type AnalyticsSource, type MarketFilter } from '@/lib/share-analytics-report';

const TOP_PERIODS = [{ label: '7 dias', days: 7 }, { label: '30 dias', days: 30 }, { label: '90 dias', days: 90 }, { label: 'Tudo', days: 0 }];
const MARKETS: { value: MarketFilter; label: string }[] = [
  { value: 'all', label: 'Todos os reais' }, { value: 'BR', label: MARKET_NAMES.BR },
  { value: 'IT', label: MARKET_NAMES.IT }, { value: 'OTHER', label: MARKET_NAMES.OTHER },
];
const PLATFORM_NAMES: Record<string, string> = { whatsapp: 'WhatsApp', facebook: 'Facebook', instagram: 'Instagram', native: 'Menu do dispositivo', copy: 'Copiar link', direct: 'Direto' };
const PLATFORM_COLORS: Record<string, string> = { whatsapp: '#25D366', facebook: '#1877F2', instagram: '#E4405F', native: '#6366F1', copy: '#8B5CF6', direct: '#64748B' };
const formatPlatform = (value: string) => /^share-v\d+$/.test(value) ? `Menu/cópia V${value.split('v')[1]}` : PLATFORM_NAMES[value] || 'Outro';
const timeFormat = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const resultsPerPage = 20;

const ShareAnalytics = () => {
  const [source, setSource] = useState<AnalyticsSource | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [market, setMarket] = useState<MarketFilter>('all');
  const [topDays, setTopDays] = useState(30);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    setError(false);
    try { setSource(await loadAnalyticsSource(supabase)); }
    catch { setError(true); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void fetchAnalytics(); }, [fetchAnalytics]);
  const report = useMemo(() => source ? buildAnalyticsReport(source, market, topDays) : null, [source, market, topDays]);
  const activity = useMemo(() => report?.activity.filter(row => `${row.title} ${row.id}`.toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR'))) || [], [report, search]);
  const totalPages = Math.max(1, Math.ceil(activity.length / resultsPerPage));
  const visiblePage = Math.min(page, totalPages - 1);
  const pageRows = activity.slice(visiblePage * resultsPerPage, (visiblePage + 1) * resultsPerPage);

  if (loading && !source) return <div className="flex items-center justify-center py-12" role="status" aria-label="Carregando interações"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" /></div>;
  if (error || !report || !source) return <Card><CardContent className="space-y-3 pt-6"><p role="alert">Não foi possível carregar as interações. Os totais não foram calculados.</p><Button onClick={fetchAnalytics} disabled={loading}><RefreshCw className="w-4 h-4 mr-2" />Tentar novamente</Button></CardContent></Card>;

  const { totals } = report;
  const ratio = totals.view > 0 ? `${(totals.cta_click / totals.view * 100).toFixed(1)}%` : '—';
  const stats = [
    { label: 'Ações de compartilhar', value: totals.share, Icon: Share2 },
    { label: 'Visualizações do link', value: totals.view, Icon: Eye },
    { label: 'Cliques em reproduzir', value: totals.play, Icon: Play },
    { label: 'Cliques em baixar', value: source.downloadAvailable ? totals.download_click : '—', Icon: Download },
    { label: 'Cliques em criar música', value: totals.cta_click, Icon: MousePointer },
    { label: 'Cliques CTA / visualizações', value: ratio, Icon: TrendingUp },
  ];
  const platforms = report.platforms.map(([key, value]) => ({ key, name: formatPlatform(key), value, color: PLATFORM_COLORS[key] || '#64748B' }));
  const platformTotal = platforms.reduce((sum, entry) => sum + entry.value, 0);

  return (
    <div className="min-w-0 space-y-6">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Interações com músicas entregues</h2>
          <Button variant="outline" size="sm" onClick={fetchAnalytics} disabled={loading}><RefreshCw className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} />Atualizar</Button>
        </div>
        <div className="flex flex-wrap gap-2" aria-label="Filtrar por mercado">
          {MARKETS.map(item => <Button key={item.value} size="sm" variant={market === item.value ? 'default' : 'outline'} aria-pressed={market === item.value} onClick={() => { setMarket(item.value); setPage(0); }}>{item.label}</Button>)}
        </div>
        <p className="text-xs text-muted-foreground leading-relaxed">Somente pedidos reais pagos e prontos/concluídos. Testes, prévias e pedidos sem pagamento confirmado não entram. São eventos, não pessoas únicas: compartilhar não confirma envio a um destinatário; clicar em reproduzir não garante que o áudio tocou ou foi ouvido até o fim; baixar registra a ação de iniciar o download, não o arquivo salvo. Os cliques em baixar são contabilizados a partir da ativação dessa função, sem histórico retroativo.</p>
        {!source.downloadAvailable && <p role="alert" className="text-sm text-amber-700 dark:text-amber-400">Contagem de cliques em baixar indisponível no momento. Os outros indicadores continuam disponíveis.</p>}
      </div>

      <div className="grid grid-cols-1 min-[440px]:grid-cols-2 xl:grid-cols-3 gap-3">
        {stats.map(({ label, value, Icon }) => <Card key={label} className="min-w-0"><CardContent className="p-4"><div className="flex items-center gap-3"><div className="shrink-0 rounded-lg bg-primary/10 p-2"><Icon className="h-5 w-5 text-primary" aria-hidden="true" /></div><div className="min-w-0"><p className="text-2xl font-bold break-words">{value}</p><p className="text-xs text-muted-foreground break-words">{label}</p></div></div></CardContent></Card>)}
      </div>

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base">Interações por pedido</CardTitle><p className="text-xs text-muted-foreground">Procure pelo título ou ID para conferir cada música. Horários de Brasília.</p></CardHeader>
        <CardContent className="space-y-3 min-w-0">
          <Input type="search" aria-label="Buscar pedido por título ou ID" placeholder="Buscar música ou pedido" value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} />
          {pageRows.length === 0 ? <p className="py-4 text-sm text-muted-foreground">Nenhum pedido real encontrado.</p> : pageRows.map(row => (
            <div key={row.id} className="rounded-md border p-3 space-y-3 min-w-0">
              <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><p className="font-medium text-sm break-words">{row.title}</p><p className="text-xs text-muted-foreground font-mono">#{row.id.slice(0, 8)}</p></div><span className="text-xs rounded-full px-2 py-1 bg-muted break-words">{MARKET_NAMES[row.market]}</span></div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2 min-w-0">
                {[
                  ['Compartilhar', row.counts.share], ['Visualizações', row.counts.view], ['Cliques em reproduzir', row.counts.play], ['Cliques em baixar', source.downloadAvailable ? row.counts.download_click : '—'],
                ].map(([label, value]) => <div key={label} className="min-w-0 rounded bg-muted/50 px-2 py-2"><p className="font-semibold tabular-nums">{value}</p><p className="text-xs text-muted-foreground break-words">{label}</p></div>)}
              </div>
              <p className="text-xs text-muted-foreground">Último evento: {row.latest ? timeFormat.format(new Date(row.latest)) : 'Nenhum registrado'}</p>
            </div>
          ))}
          {activity.length > resultsPerPage && <nav className="flex flex-wrap items-center justify-between gap-2" aria-label="Paginação de pedidos"><Button size="sm" variant="outline" disabled={visiblePage === 0} onClick={() => setPage(visiblePage - 1)}>Anterior</Button><span className="text-xs">Página {visiblePage + 1} de {totalPages}</span><Button size="sm" variant="outline" disabled={visiblePage >= totalPages - 1} onClick={() => setPage(visiblePage + 1)}>Próxima</Button></nav>}
        </CardContent>
      </Card>

      <Card><CardHeader><CardTitle className="text-base">Últimos 30 dias · horário de Brasília</CardTitle></CardHeader><CardContent><div className="h-72 min-w-0"><ResponsiveContainer width="100%" height="100%"><LineChart data={report.daily}>
        <CartesianGrid strokeDasharray="3 3" opacity={0.3} /><XAxis dataKey="date" fontSize={10} tickLine={false} interval="preserveStartEnd" /><YAxis fontSize={10} tickLine={false} allowDecimals={false} />
        <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '8px' }} /><Legend />
        <Line type="monotone" dataKey="view" name="Visualizações" stroke="#8B5CF6" strokeWidth={2} dot={false} />
        <Line type="monotone" dataKey="play" name="Clique em reproduzir" stroke="#22C55E" strokeWidth={2} dot={false} />
        <Line type="monotone" dataKey="cta_click" name="CTA" stroke="#F97316" strokeWidth={2} dot={false} />
        <Line type="monotone" dataKey="share" name="Compartilhar" stroke="#3B82F6" strokeWidth={2} dot={false} />
        {source.downloadAvailable && <Line type="monotone" dataKey="download_click" name="Cliques em baixar" stroke="#0D9488" strokeWidth={2} dot={false} />}
      </LineChart></ResponsiveContainer></div></CardContent></Card>

      <div className="grid md:grid-cols-2 gap-4 min-w-0">
        <Card className="min-w-0"><CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><Music className="w-4 h-4" />Músicas com mais visualizações</CardTitle><div className="flex flex-wrap gap-1">{TOP_PERIODS.map(p => <Button key={p.days} size="sm" variant={topDays === p.days ? 'default' : 'ghost'} aria-pressed={topDays === p.days} onClick={() => setTopDays(p.days)}>{p.label}</Button>)}</div></CardHeader>
          <CardContent>{report.topSongs.length === 0 ? <p className="text-sm text-muted-foreground py-4">Nenhum dado disponível ainda.</p> : report.topSongs.map((song, i) => <div key={song.id} className="flex items-center justify-between gap-2 py-2 border-b last:border-0"><span className="text-sm min-w-0 break-words">{i + 1}. {song.title}</span><span className="text-sm font-bold text-primary text-right shrink-0">{song.views}</span></div>)}</CardContent>
        </Card>
        <Card className="min-w-0"><CardHeader><CardTitle className="text-base">Ações de compartilhar por canal</CardTitle></CardHeader><CardContent>
          {platforms.length === 0 ? <p className="text-sm text-muted-foreground py-4">Nenhum dado disponível ainda.</p> : <div className="flex flex-col sm:flex-row md:flex-col lg:flex-row items-center gap-4"><div className="h-32 w-32 shrink-0"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={platforms} cx="50%" cy="50%" innerRadius={25} outerRadius={50} dataKey="value">{platforms.map(entry => <Cell key={entry.key} fill={entry.color} />)}</Pie></PieChart></ResponsiveContainer></div><div className="w-full min-w-0 space-y-2">{platforms.map(entry => <div key={entry.key} className="flex justify-between items-center gap-2"><span className="text-sm min-w-0 break-words">{entry.name}</span><span className="text-sm font-medium shrink-0">{platformTotal ? Math.round(entry.value / platformTotal * 100) : 0}%</span></div>)}</div></div>}
        </CardContent></Card>
      </div>
    </div>
  );
};

export default ShareAnalytics;
