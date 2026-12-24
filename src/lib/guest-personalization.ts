/** Temporary, local handoff of a visitor's own text. No account, payment or backend
 * write takes place here. A random reference and exact offer scope prevent mixing drafts. */
export const GUEST_DRAFT_PARAM = 'rascunho';
export const GUEST_DRAFT_KEY = 'criandomusicas-guest-draft-v1';
export const GUEST_DRAFT_TTL = 2 * 60 * 60 * 1000;
const tokenPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const guestOccasions = ['any','love','birthday','family','birth','friendship','gratitude','tribute','wedding','christmas'] as const;
export type GuestOccasion = typeof guestOccasions[number];
export type GuestPersonalization = { recipient: string; occasion: GuestOccasion; story: string; style: string };
export type GuestDraft = GuestPersonalization & { token: string; scope: string; expires: number; owner?: string };
type Store = Pick<Storage, 'getItem'|'setItem'|'removeItem'>;

export function guestScopeForPath(path: string): string | null {
  try {
    if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return null;
    const url = new URL(path, 'https://criandomusicas.com.br');
    if (url.origin !== 'https://criandomusicas.com.br') return null;
    if (url.pathname === '/briefing' && url.searchParams.get('purpose') === 'gift' && url.searchParams.get('planId') === 'single') return 'full-song';
    if (url.pathname !== '/presentes/novo' || url.searchParams.get('origem') !== 'new') return null;
    const product = url.searchParams.get('produto'), duration = url.searchParams.get('duracao');
    if (!['digital','short','physical'].includes(product || '') || !['15','30','normal'].includes(duration || '')) return null;
    if (product === 'short' && duration === 'normal') return null;
    return `gift:${product}:${duration}`;
  } catch { return null; }
}
export function guestTokenForPath(path: string): string | null {
  if (!guestScopeForPath(path)) return null;
  try { const token = new URL(path,'https://criandomusicas.com.br').searchParams.get(GUEST_DRAFT_PARAM); return token && tokenPattern.test(token) ? token : null; }
  catch { return null; }
}
export function guestDraftPath(path: string, token: string): string {
  if (!guestScopeForPath(path) || !tokenPattern.test(token)) throw new Error('invalid_guest_path');
  const url = new URL(path,'https://criandomusicas.com.br');
  url.searchParams.set(GUEST_DRAFT_PARAM,token);
  return url.pathname + url.search;
}
function validInput(input: GuestPersonalization, scope: string): boolean {
  return typeof input.recipient === 'string' && input.recipient.trim().length >= 1 && input.recipient.length <= 60 &&
    guestOccasions.includes(input.occasion) &&
    typeof input.story === 'string' && input.story.trim().length >= 20 && input.story.length <= (scope === 'full-song' ? 340 : 6000) &&
    typeof input.style === 'string' && /^[a-zA-Z0-9_-]{1,60}$/.test(input.style);
}
export function storeGuestDraft(storage: Store, path: string, input: GuestPersonalization, token: string, now = Date.now()): string {
  const scope = guestScopeForPath(path);
  if (!scope || !tokenPattern.test(token) || !validInput(input, scope)) throw new Error('invalid_guest_draft');
  const value: GuestDraft = { recipient: input.recipient.trim(), occasion: input.occasion, story: input.story.trim(), style: input.style, scope, token, expires: now + GUEST_DRAFT_TTL };
  storage.setItem(GUEST_DRAFT_KEY, JSON.stringify(value));
  return guestDraftPath(path, token);
}
function readStored(storage: Store, now: number): GuestDraft | null {
  try {
    const raw = storage.getItem(GUEST_DRAFT_KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw) as GuestDraft;
    if (!draft || !tokenPattern.test(draft.token || '') || !Number.isFinite(draft.expires) ||
        draft.expires <= now || draft.expires > now + GUEST_DRAFT_TTL || !validInput(draft, draft.scope)) {
      storage.removeItem(GUEST_DRAFT_KEY); return null;
    }
    return draft;
  } catch { return null; }
}
/** An unclaimed visitor draft is visible only at the matching, tokenized return route. */
export function readGuestDraft(storage: Store, path: string, owner?: string, now = Date.now()): GuestDraft | null {
  const scope = guestScopeForPath(path), token = guestTokenForPath(path);
  const draft = readStored(storage, now);
  if (!scope || !token) return null;
  if (!draft || draft.scope !== scope || draft.token !== token || (draft.owner && draft.owner !== owner)) return null;
  return draft;
}
export function claimGuestDraft(storage: Store, path: string, owner: string, now = Date.now()): GuestDraft | null {
  if (!owner) return null;
  const draft = readGuestDraft(storage,path,owner,now);
  if (!draft) return null;
  try { if (!draft.owner) storage.setItem(GUEST_DRAFT_KEY, JSON.stringify({ ...draft, owner })); return { ...draft, owner }; }
  catch { return null; }
}
export function clearGuestDraft(storage: Store, path: string, owner: string, now = Date.now()) {
  const draft = readGuestDraft(storage,path,owner,now);
  if (draft?.owner === owner && owner) try { storage.removeItem(GUEST_DRAFT_KEY); } catch { /* private mode */ }
}
export function localGuestDraft(path: string, owner?: string) {
  try { return readGuestDraft(window.localStorage,path,owner); } catch { return null; }
}
export function claimLocalGuestDraft(path: string, owner: string) {
  try { return claimGuestDraft(window.localStorage,path,owner); } catch { return null; }
}
export function clearLocalGuestDraft(path: string, owner: string) {
  try { clearGuestDraft(window.localStorage,path,owner); } catch { /* private mode */ }
}
export function clearAllLocalGuestDrafts() {
  try { window.localStorage.removeItem(GUEST_DRAFT_KEY); } catch { /* private mode */ }
}
/** The URL contains only a random local reference, not the names or story.
 * Strip that reference (also nested inside the auth redirect) from analytics. */
export function sanitizeGuestTrackingPath(path: string): string {
  try {
    const url = new URL(path,'https://criandomusicas.com.br');
    const redirect = url.searchParams.get('redirect');
    if (!url.searchParams.has(GUEST_DRAFT_PARAM) && !(redirect && guestTokenForPath(redirect))) return path;
    url.searchParams.delete(GUEST_DRAFT_PARAM);
    if (redirect && guestTokenForPath(redirect)) {
      const target = new URL(redirect,'https://criandomusicas.com.br');
      target.searchParams.delete(GUEST_DRAFT_PARAM);
      url.searchParams.set('redirect',target.pathname+target.search);
    }
    return url.pathname + url.search;
  } catch { return '/'; }
}
