import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildSync } from 'esbuild';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const root = new URL('../../', import.meta.url);
const text = readFileSync(new URL('src/components/gifts/flow/GuestPersonalization.tsx',root),'utf8');
const source=text
 .replace('import { Link, useNavigate } from "react-router-dom";','const Link=({to,children})=><a href={to}>{children}</a>;const useNavigate=()=>()=>{};')
 .replace('import { useTranslation } from "react-i18next";','const useTranslation=()=>({t:key=>key,i18n:{language:"pt-BR"}});')
 .replace('import { Input } from "@/components/ui/input";','const Input=props=><input {...props} />;')
 .replace('import { Label } from "@/components/ui/label";','const Label=props=><label {...props} />;')
 .replace('import { Textarea } from "@/components/ui/textarea";','const Textarea=props=><textarea {...props} />;')
 .replace('import { Button } from "@/components/ui/button";','const Button=props=><button {...props} />;')
 .replace('import { useBriefingTranslations } from "@/hooks/useBriefingTranslations";','const useBriefingTranslations=()=>({styleOptions:[{id:"pop",label:"Pop"}]});')
 .replace('import { useFlowBusy } from "@/hooks/useFlowBusy";','const useFlowBusy=()=>{};')
 .replace('import { guestOccasions, guestScopeForPath, localGuestDraft, storeGuestDraft, type GuestOccasion } from "@/lib/guest-personalization";','const guestOccasions=["any","birthday"];const guestScopeForPath=()=> "gift:digital:15";const localGuestDraft=()=>null;const storeGuestDraft=()=>{throw Error("no save on rendering")};type GuestOccasion="any"|"birthday";')
 .replace('import { trackEvent } from "@/lib/analytics";','const trackEvent=()=>{};')
 .replace('import GiftShell from "./GiftShell";','const GiftShell=({children})=><main>{children}</main>;');
const out=buildSync({stdin:{contents:source,loader:'tsx',resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'cjs',packages:'external',external:['react/jsx-runtime'],jsx:'automatic'});
const module={exports:{}};new Function('require','module','exports',out.outputFiles[0].text)(createRequire(import.meta.url),module,module.exports);
test('anonymous personalization renders price, three details and style, no payment/order or login submission',()=>{
 const html=renderToStaticMarkup(React.createElement(module.exports.default,{returnPath:'/presentes/novo?produto=digital&origem=new&duracao=15',price:'R$ 9,90'}));
 assert.match(html,/R\$ 9,90/);
 for(const id of ['guest-recipient','guest-occasion','guest-story','guest-style']) assert(html.includes(id));
 assert.match(html,/disabled=""/); assert.match(html,/guest.privacy/); 
 assert(!html.includes('/checkout')); assert(!html.includes('type="password"'));
});
test('all localized full-music prompts fit the 500-character quick form with max inputs',()=>{
 for (const lang of ['pt-BR','en','es','it']) {
  const j=JSON.parse(readFileSync(new URL('public/locales/'+lang+'/home.json',root),'utf8'));
  const longest=Object.values(j.gifts.themes).sort((a,b)=>String(b).length-String(a).length)[0];
  const prompt=j.guest.promptContext.replace('{{recipient}}','x'.repeat(60)).replace('{{occasion}}',longest).replace('{{story}}','x'.repeat(340));
  assert(prompt.length<=500,lang+': '+prompt.length);
  for (const key of ['title','privacy','moreOptions','loginResume','editBeforeLogin','storageError','restored']) assert(j.guest[key],lang+' '+key);
 }
});
