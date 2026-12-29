// The public invitation URL carries no host credential. Host privileges still
// require the private key issued by the existing backend.
const KEY = /^[A-Za-z0-9_-]{32}$/;
export const validHostKey = key => typeof key === 'string' && KEY.test(key);
export const invitationPath = id => '/p/' + encodeURIComponent(id);

export function uniquePlans(plans) {
  const byId = new Map();
  for (const plan of plans) {
    if (!plan || typeof plan.id !== 'string') continue;
    const previous = byId.get(plan.id);
    if (!previous || (plan.kind === 'host' && validHostKey(plan.key) && !(previous.kind === 'host' && validHostKey(previous.key)))) byId.set(plan.id,plan);
  }
  return [...byId.values()];
}

export function storedHostKey(id, read) {
  const key = read('host:'+id);
  if (validHostKey(key)) return key;
  try {
    const plans=JSON.parse(read('saved-plans') || '[]');
    const plan=plans.find(p=>p.id===id&&p.kind==='host'&&validHostKey(p.key));
    return plan?.key || null;
  } catch {return null}
}

export function resolveAccess({pathname,search='',hash=''}, read) {
  const [,mode,id]=pathname.split('/');
  if (!['p','invite','host'].includes(mode) || !id) return {mode:'create'};
  // Legacy private links remain valid so older bookmarks and backup links
  // can restore host identity, after which the URL is normalized.
  const legacy=mode==='host'&&validHostKey(hash.slice(1))?hash.slice(1):null;
  const key=legacy||storedHostKey(id,read);
  const preview=!!key&&mode!=='host'&&new URLSearchParams(search).get('preview')==='1';
  if (key&&!preview) return {mode:'host',id,key,legacy:!!legacy};
  return {mode:'guest',id,preview:!!preview};
}
