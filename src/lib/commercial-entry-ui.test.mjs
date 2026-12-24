import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildSync } from 'esbuild';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { availableOffers, fullSongQuote } from './commercial-offers.ts';
import { formatGiftMarketQuote } from './gift-price-display.ts';

const root = new URL('../../', import.meta.url);
const source = readFileSync(new URL('src/components/gifts/flow/MusicEntry.tsx', root),'utf8')
 .replace('import { Link } from "react-router-dom";','const Link=({to,children})=><a href={to}>{children}</a>;')
 .replace('import { useTranslation } from "react-i18next";','const useTranslation=()=>({t:(key,params)=>key==="gifts.upTo"?params.seconds+"s":key,i18n:{language:"pt-BR"}});')
 .replace('import { Button } from "@/components/ui/button";','const Button=({children})=><div>{children}</div>;')
 .replace('import { useCommercialOffers } from "@/hooks/useCommercialOffers";','const useCommercialOffers=()=>globalThis.__offers;')
 .replace('import { offerPath } from "@/lib/commercial-offers";','const offerPath=globalThis.__offerPath;')
 .replace('import { formatGiftMarketQuote } from "@/lib/gift-price-display";','const formatGiftMarketQuote=globalThis.__formatGiftMarketQuote;')
 .replace('import { trackEvent } from "@/lib/analytics";','const trackEvent=()=>{};')
 .replace('import GiftShell from "./GiftShell";','const GiftShell=({children})=><main>{children}</main>;');
const { offerPath } = await import('./commercial-offers.ts');
globalThis.__offerPath=offerPath; globalThis.__formatGiftMarketQuote=formatGiftMarketQuote;
const built=buildSync({stdin:{contents:source,loader:'tsx'},bundle:true,write:false,platform:'node',format:'cjs',packages:'external',external:['react/jsx-runtime'],jsx:'automatic'});
const module={exports:{}};new Function('require','module','exports',built.outputFiles[0].text)(createRequire(import.meta.url),module,module.exports);
const Entry=module.exports.default;
const catalog={prices:[
 {id:'gift_digital_new_15',name:'15s',is_active:true,price_cents:990,price_promo_cents:null},
 {id:'gift_digital_new',name:'full',is_active:false,price_cents:0,price_promo_cents:null},
 {id:'gift_short_15',name:'15s',is_active:true,price_cents:990,price_promo_cents:null},
], operations:{physical_enabled:true,print_format:'A5'}};
const make=(country)=>({country,loading:false,catalog:{},single:{},digital:availableOffers('digital',country,catalog),short:availableOffers('short',country,catalog),physical:availableOffers('physical',country,catalog),full:fullSongQuote(country,{id:'single',name:'full',is_active:true,price_cents:990,price_promo_cents:null})});
test('Brazil renders prices and valid actions before login, no unpriced full gift or physical CTA',()=>{
 globalThis.__offers=make('BR');const html=renderToStaticMarkup(React.createElement(Entry));
 assert.match(html,/R\$ 9,90/);assert.match(html,/produto=digital&amp;origem=new&amp;duracao=15/);
 assert.match(html,/produto=short&amp;origem=new&amp;duracao=15/);assert.match(html,/briefing\?planId=single/);
 assert.doesNotMatch(html,/produto=physical|duracao=30|produto=digital&amp;origem=new&amp;duracao=normal/);
});
test('Italy renders live EUR prices and preserves full digital option; unknown country has no sale links',()=>{
 globalThis.__offers=make('IT');const html=renderToStaticMarkup(React.createElement(Entry));assert.match(html,/24,99/);assert.match(html,/duracao=normal/);assert.doesNotMatch(html,/produto=physical/);
 globalThis.__offers=make(null);const empty=renderToStaticMarkup(React.createElement(Entry));assert.match(empty,/conversion.unavailable/);assert.doesNotMatch(empty,/href="\/presentes\/novo|href="\/briefing/);
});
