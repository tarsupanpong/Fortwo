if('serviceWorker' in navigator&&window.isSecureContext)navigator.serviceWorker.register('/sw.js').catch(()=>{});
const installPanel=document.querySelector('#install'), installButton=document.querySelector('#install-btn');
const installed=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
if(location.pathname==='/'&&!installed&&/iPhone|iPad|iPod/i.test(navigator.userAgent))installPanel.hidden=false;
let installEvent;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;if(location.pathname!=='/'||installed)return;installPanel.hidden=false;installButton.hidden=false;document.querySelector('#install-help').textContent='Add ForTwo to your home screen for quick access.'});
installButton.addEventListener('click',async()=>{if(!installEvent)return;await installEvent.prompt();installEvent=null;installButton.hidden=true});
window.addEventListener('appinstalled',()=>installPanel.hidden=true);