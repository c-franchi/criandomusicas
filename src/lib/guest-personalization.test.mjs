import test from 'node:test';
import assert from 'node:assert/strict';
import { storeGuestDraft, readGuestDraft, claimGuestDraft, clearGuestDraft, guestScopeForPath, guestTokenForPath, sanitizeGuestTrackingPath, GUEST_DRAFT_KEY, GUEST_DRAFT_TTL } from './guest-personalization.ts';

const store = () => {
  const map = new Map();
  return { getItem:key=>map.get(key)??null, setItem:(key,value)=>map.set(key,value), removeItem:key=>map.delete(key) };
};
const token='550e8400-e29b-41d4-a716-446655440000';
const data={ recipient:'Pessoa fictícia', occasion:'birthday', story:'Uma lembrança fictícia muito especial para testar o formulário.', style:'pop' };
const gift='/presentes/novo?produto=digital&origem=new&duracao=15';
const song='/briefing?planId=single&purpose=gift';
const now=1_000_000;
test('visitor prepares a local draft; return URL contains no name, occasion, style or story',()=>{
  const s=store(); const path=storeGuestDraft(s,gift,data,token,now);
  assert.equal(guestTokenForPath(path),token);
  assert.equal(path,gift+'&rascunho='+token);
  assert(!path.includes(data.recipient) && !path.includes(data.story));
  assert.equal(readGuestDraft(s,path,undefined,now)?.story,data.story);
  assert.equal(readGuestDraft(s,gift,undefined,now),null);
});
test('the handoff persists after authentication and reload, but only for its matching offer and owner',()=>{
  const s=store(); const path=storeGuestDraft(s,gift,data,token,now);
  assert.equal(claimGuestDraft(s,path,'user-A',now)?.owner,'user-A');
  assert.equal(readGuestDraft(s,path,'user-A',now)?.recipient,data.recipient);
  assert.equal(readGuestDraft(s,path,'user-B',now),null);
  assert.equal(readGuestDraft(s,path,undefined,now),null);
  assert.equal(readGuestDraft(s,path.replace('duracao=15','duracao=30'),'user-A',now),null);
  assert.equal(readGuestDraft(s,path.replace('produto=digital','produto=short'),'user-A',now),null);
  clearGuestDraft(s,path,'user-B',now);
  assert(s.getItem(GUEST_DRAFT_KEY));
  clearGuestDraft(s,path,'user-A',now);
  assert.equal(s.getItem(GUEST_DRAFT_KEY),null);
});
test('expires after two hours and clears corrupted records; cannot import from older gifts, other flows or external paths',()=>{
  const s=store(), path=storeGuestDraft(s,gift,data,token,now);
  assert.equal(readGuestDraft(s,path,undefined,now+GUEST_DRAFT_TTL),null);
  assert.equal(s.getItem(GUEST_DRAFT_KEY),null);
  for(const p of ['//evil.example/presentes/novo?produto=digital&origem=new&duracao=15','https://evil.example/', '/presentes/123?produto=digital&origem=new&duracao=15','/presentes/novo?produto=digital&origem=existing&duracao=normal','/presentes/novo?produto=short&origem=new&duracao=normal','/briefing?planId=single&purpose=company_team']) assert.equal(guestScopeForPath(p),null);
  s.setItem(GUEST_DRAFT_KEY,'not-json'); assert.equal(readGuestDraft(s,path,undefined,now),null);
});
test('full-song quick form has its own scope and maximum initial story, full gift accepts long story',()=>{
  const s=store();const path=storeGuestDraft(s,song,{...data,story:'x'.repeat(340)},token,now);
  assert.equal(guestScopeForPath(path),'full-song');
  assert.throws(()=>storeGuestDraft(s,song,{...data,story:'x'.repeat(341)},token,now));
  assert.throws(()=>storeGuestDraft(s,gift,{...data,story:'short'},token,now));
  assert.throws(()=>storeGuestDraft(s,gift,{...data,style:'<script>'},token,now));
  assert.equal(readGuestDraft(s,path,undefined,now)?.story.length,340);
  assert.equal(readGuestDraft(s,gift+'&rascunho='+token,undefined,now),null);
});
test('remove temporary token from tracked routes, including the login return target; leave campaign parameters intact',()=>{
  const s=store(); const path=storeGuestDraft(s,gift,data,token,now);
  assert.equal(sanitizeGuestTrackingPath(path),gift);
  const auth='/auth?redirect='+encodeURIComponent(path)+'&utm_source=test';
  const sanitized=sanitizeGuestTrackingPath(auth);
  assert(!sanitized.includes(token));
  assert.equal(new URL(sanitized,'https://criandomusicas.com.br').searchParams.get('redirect'),gift);
  assert.equal(new URL(sanitized,'https://criandomusicas.com.br').searchParams.get('utm_source'),'test');
});
