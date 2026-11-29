/* PepTalk 3.0 — final navigation, changelog and backup-status cleanup.
 * Presentation only. No stored health/protocol data is modified.
 */
const rText=n=>String(n?.textContent||'').replace(/\s+/g,' ').trim();
const RELEASE='5.0.0';
document.documentElement.dataset.peptalkVersion=RELEASE;
function rTrackExports(){
  document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const t=rText(b);if(/export|download backup|backup file/i.test(t)){try{localStorage.setItem('peptalk-last-export-at',new Date().toISOString())}catch{}}},{capture:true,once:false});
}
function rBackup(){
  const active=Array.from(document.querySelectorAll('.more-menu-item')).find(b=>b.classList.contains('menu-3d-item-active'));if(!active||!/account|profile/i.test(rText(active)))return;
  const scope=document.querySelector('.app-frame')||document.querySelector('.app-shell');if(!scope||scope.querySelector('.pt-v3-backup-health'))return;
  const cloudCard=Array.from(scope.querySelectorAll('.ui-card')).find(c=>/account & cloud backup/i.test(rText(c)));if(!cloudCard)return;
  let lastExport=null;try{lastExport=localStorage.getItem('peptalk-last-export-at')}catch{}
  const syncMatch=rText(cloudCard).match(/Last cloud sync:\s*([^]+?)(?:Sync now|Sign out|$)/i);const cloud=syncMatch?.[1]?.trim()||(/Signed in as/i.test(rText(cloudCard))?'Enabled':'On-device / not signed in');
  const card=document.createElement('section');card.className='pt-v3-backup-health';card.innerHTML=`<div class="pt-v3-release-kicker">BACKUP HEALTH</div><div class="pt-v3-release-title">Your data status</div><div class="pt-v3-backup-grid"><div class="pt-v3-backup-stat"><span>Cloud</span><strong>${cloud}</strong></div><div class="pt-v3-backup-stat"><span>Last export</span><strong>${lastExport?new Date(lastExport).toLocaleString():'Not tracked yet'}</strong></div></div><div class="pt-v3-release-copy">PepTalk stores data on this device. Cloud state comes from your Profile session; export time is recorded when you use an export/backup action.</div>`;cloudCard.insertAdjacentElement('afterend',card);
}
function rHelp(){
  const active=Array.from(document.querySelectorAll('.more-menu-item')).find(b=>b.classList.contains('menu-3d-item-active'));if(!active||!/help/i.test(rText(active)))return;
  const scope=document.querySelector('.app-frame')||document.querySelector('.app-shell');if(!scope||scope.querySelector('.pt-v3-release-card'))return;
  const candidates=Array.from(scope.querySelectorAll('.ui-card,.ui-hero-panel'));const anchor=candidates.find(c=>/help|about|version|support/i.test(rText(c)))||candidates[candidates.length-1];if(!anchor)return;
  const card=document.createElement('section');card.className='pt-v3-release-card';card.innerHTML=`<div class="pt-v3-release-kicker">CHANGELOG</div><div class="pt-v3-release-title">PepTalk 5.0</div><div class="pt-v3-release-copy">A full redesign — warm ember system, next-dose countdown, timeline schedule, chart-first Progress.</div><ul class="pt-v3-release-list"><li>Next-dose countdown hero with a weight snapshot strip</li><li>One chronological dose timeline; chart-first Progress view</li><li>Protocol rows with big doses and a status rail; history with med-color rails</li><li>Flat header bar and full-width dock navigation</li><li>Draw-unit ↔ mg equivalent shown from stored vial concentration</li></ul><span class="pt-v3-release-badge">Version ${RELEASE}</span>`;anchor.insertAdjacentElement('afterend',card);
}
function rBuild(){rBackup();rHelp()}
let rTimer=0;function rSchedule(d=80){clearTimeout(rTimer);rTimer=setTimeout(()=>requestAnimationFrame(rBuild),d)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>rSchedule(180),{once:true});else rSchedule(100);[400,1000,1800].forEach(d=>setTimeout(rBuild,d));window.addEventListener('pageshow',()=>rSchedule(80));document.addEventListener('visibilitychange',()=>{if(!document.hidden)rSchedule(100)});document.addEventListener('click',e=>{if(e.target.closest('.peptalk-bottom-nav,.more-menu'))rSchedule(130)},{capture:true});rTrackExports();