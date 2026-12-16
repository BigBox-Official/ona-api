import json, sys, os
sys.path.insert(0, os.path.dirname(__file__))
from emails import EMAILS
import winback  # adds the Bring them back emails

GROUPS = ['Account', 'Guests', 'Wedding', 'Bring them back', 'Notifications', 'Other', 'Admin']
data = [dict(id=x['id'], group=x['group'], name=x['name'], when=x['when'], to=x['to'], frm=x['frm'], reply=x.get('reply'),
             attachments=x.get('attachments'), status=x['status'], source=x['source'], notes=x.get('notes', []), variants=x['variants']) for x in EMAILS]
payload = json.dumps(data, ensure_ascii=False).replace('</', '<\\/')

PAGE = r'''<meta charset="utf-8">
<title>Ona Emails</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400;1,9..144,400&family=Manrope:wght@400;600;700&display=swap">
<style>
:root{--bg:#F7F1E6;--surface:#FFFFFF;--sunken:#EFE7D9;--text:#1F1B16;--muted:#6E6358;--line:#E3D7C3;--accent:#B4532A;--accent-text:#9A4421;--accent-soft:#FBF1EA;--stage:#E9E0D0;
  --f-serif:Fraunces,Georgia,serif;--f-sans:Manrope,'Segoe UI',system-ui,sans-serif}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--bg:#17130F;--surface:#221D18;--sunken:#2B241E;--text:#F3ECE2;--muted:#B8AB9B;--line:#3A3229;--accent:#E2805A;--accent-text:#F2A986;--accent-soft:#2E1E16;--stage:#0E0B09;color-scheme:dark}}
:root[data-theme="dark"]{--bg:#17130F;--surface:#221D18;--sunken:#2B241E;--text:#F3ECE2;--muted:#B8AB9B;--line:#3A3229;--accent:#E2805A;--accent-text:#F2A986;--accent-soft:#2E1E16;--stage:#0E0B09;color-scheme:dark}
*{box-sizing:border-box}
body{background:var(--bg);color:var(--text);font:15px/1.5 var(--f-sans)}
.shell{display:grid;grid-template-columns:272px minmax(0,1fr);min-height:100vh}
nav{border-right:1px solid var(--line);padding:24px 14px 40px max(16px,env(safe-area-inset-left,0px));position:sticky;top:env(safe-area-inset-top,0px);height:100vh;overflow:auto}
.brand{display:flex;align-items:center;gap:10px;padding:0 8px 6px;font:400 24px/1 var(--f-serif)}
.brand i{display:inline-block;width:6px;height:22px;border-radius:2px}
.brand small{font:700 10px/1 var(--f-sans);letter-spacing:.14em;color:var(--muted);text-transform:uppercase;margin-left:4px;padding-top:6px}
.intro{color:var(--muted);font-size:13px;padding:6px 8px 14px;margin:0}
nav h3{margin:18px 8px 6px;font:700 11px/1.4 var(--f-sans);letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}
nav a{display:flex;justify-content:space-between;gap:8px;align-items:center;padding:8px 10px;border-radius:10px;color:var(--text);text-decoration:none;font-size:14px}
nav a:hover{background:var(--sunken)}
nav a[aria-current="page"]{background:var(--sunken);box-shadow:inset 2px 0 0 var(--accent);font-weight:600}
nav a .st{font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);white-space:nowrap}
nav a .st.new{color:var(--accent-text)}
main{min-width:0;padding:24px max(16px,env(safe-area-inset-right,0px)) 60px 28px}
.bar{display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;margin-bottom:18px}
.seg{display:inline-flex;background:var(--sunken);border-radius:999px;padding:3px}
.seg button{font:600 13px var(--f-sans);border:0;background:none;color:var(--muted);padding:7px 14px;border-radius:999px;cursor:pointer;min-height:36px}
.seg button[aria-pressed="true"]{background:var(--surface);color:var(--text);box-shadow:0 1px 2px rgba(0,0,0,.12)}
.seg button:focus-visible,nav a:focus-visible,.chips button:focus-visible{outline:2px solid var(--accent-text);outline-offset:2px}
.mobile-pick{display:none}
.grid{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:24px;align-items:start}
.inbox{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:16px 20px;margin-bottom:14px}
.inbox .from{display:flex;gap:10px;align-items:baseline;flex-wrap:wrap;font-size:13px;color:var(--muted)}
.inbox .from b{color:var(--text);font-size:14px}
.inbox .subj{font:600 18px/1.35 var(--f-sans);margin:6px 0 2px;text-wrap:balance}
.inbox .pre{color:var(--muted);font-size:14px;margin:0}
.inbox .att{margin-top:10px;font-size:13px;color:var(--muted)}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 14px}
.chips button{font:600 13px var(--f-sans);border:1.5px solid var(--line);background:var(--surface);color:var(--text);border-radius:999px;padding:7px 14px;cursor:pointer;min-height:36px}
.chips button[aria-pressed="true"]{border-color:var(--accent);background:var(--accent-soft);color:var(--accent-text)}
.stage{background:var(--stage);border-radius:18px;padding:18px;display:flex;justify-content:center;overflow:auto}
.stage iframe{border:0;background:transparent;display:block;width:720px;max-width:100%;height:600px;border-radius:6px}
.stage.phone iframe{width:390px;border-radius:28px;box-shadow:0 0 0 10px #121212}
.stage.phone{padding:28px}
pre.txt{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:22px;white-space:pre-wrap;font:13.5px/1.65 'SF Mono',Menlo,Consolas,monospace;margin:0;overflow:auto}
aside{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:18px 20px;position:sticky;top:20px}
aside h2{font:400 22px/1.2 var(--f-serif);margin:0 0 4px}
aside .status{display:inline-block;font:700 11px/1.3 var(--f-sans);letter-spacing:.06em;text-transform:uppercase;padding:4px 9px;border-radius:999px;background:var(--sunken);color:var(--muted);margin-bottom:12px}
aside .status.new{background:var(--accent-soft);color:var(--accent-text)}
aside dl{margin:0;display:grid;gap:10px}
aside dt{font:700 10.5px/1.3 var(--f-sans);letter-spacing:.12em;text-transform:uppercase;color:var(--muted)}
aside dd{margin:2px 0 0;font-size:13.5px;overflow-wrap:anywhere}
aside code{font:12px 'SF Mono',Menlo,monospace;background:var(--sunken);padding:1px 5px;border-radius:5px}
aside ul{margin:4px 0 0;padding-left:18px;font-size:13.5px}
aside li{margin-bottom:6px}
.dm-note{font-size:13px;color:var(--muted);margin:-6px 0 12px}
@media (max-width:1180px){.grid{grid-template-columns:minmax(0,1fr)}aside{position:static}}
@media (max-width:860px){.shell{grid-template-columns:minmax(0,1fr)}nav{display:none}.mobile-pick{display:block;margin-bottom:14px}main{padding-left:max(16px,env(safe-area-inset-left,0px))}
  .mobile-pick select{width:100%;min-height:44px;font:600 15px var(--f-sans);border-radius:12px;border:1.5px solid var(--line);background:var(--surface);color:var(--text);padding:0 12px}
  .stage{padding:10px}.stage.phone{padding:14px}}
</style>
<div class="shell">
<nav aria-label="Emails">
  <div class="brand"><span aria-hidden="true" style="display:inline-flex;gap:3px"><i style="background:#B4532A"></i><i style="background:var(--text)"></i><i style="background:#D9A441"></i></span>Ona<small>Emails</small></div>
  <p class="intro">Every email Ona sends, as email-safe HTML. Pick one, then switch width, dark mode and fonts.</p>
  <div id="navlist"></div>
</nav>
<main>
  <div class="mobile-pick"><label class="sr" for="pick" style="position:absolute;left:-9999px">Email</label><select id="pick"></select></div>
  <div class="bar" role="toolbar" aria-label="Preview">
    <div class="seg" data-k="width"><button data-v="desktop" aria-pressed="true">Desktop</button><button data-v="phone" aria-pressed="false">Phone</button></div>
    <div class="seg" data-k="mode"><button data-v="light" aria-pressed="true">Light</button><button data-v="dark" aria-pressed="false">Dark mail app</button></div>
    <div class="seg" data-k="fonts"><button data-v="web" aria-pressed="true">Apple Mail fonts</button><button data-v="gmail" aria-pressed="false">Gmail fonts</button></div>
    <div class="seg" data-k="view"><button data-v="html" aria-pressed="true">Email</button><button data-v="text" aria-pressed="false">Plain text</button></div>
  </div>
  <div class="grid">
    <section aria-live="polite">
      <div class="inbox"><div class="from"><b id="from"></b><span id="to"></span></div><p class="subj" id="subj"></p><p class="pre" id="pre"></p><p class="att" id="att" hidden></p></div>
      <div class="chips" id="chips" role="group" aria-label="Versions"></div>
      <p class="dm-note" id="dmnote" hidden></p>
      <div class="stage" id="stage"><iframe id="frame" title="Email preview"></iframe></div>
      <pre class="txt" id="txt" hidden></pre>
    </section>
    <aside aria-labelledby="ah"><h2 id="ah"></h2><span class="status" id="status"></span><dl id="about"></dl></aside>
  </div>
</main>
</div>
<script>
const EMAILS = __DATA__;
const GROUPS = __GROUPS__;
const S = { id: EMAILS[0].id, v: 0, width:'desktop', mode:'light', fonts:'web', view:'html' };
const $ = s => document.querySelector(s);
const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const isNew = st => /^New/.test(st);
function buildNav(){
  let h = '', o = '';
  for (const g of GROUPS){ const list = EMAILS.filter(x => x.group === g); if (!list.length) continue;
    h += `<h3>${g}</h3>` + list.map(x => `<a href="#${x.id}" data-id="${x.id}">${esc(x.name)}<span class="st ${isNew(x.status)?'new':''}">${isNew(x.status)?'New':''}</span></a>`).join('');
    o += `<optgroup label="${g}">` + list.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('') + '</optgroup>'; }
  $('#navlist').innerHTML = h; $('#pick').innerHTML = o;
}
function prep(html){
  let out = html;
  if (S.mode === 'dark') out = out.replace('@media (prefers-color-scheme: dark){', '@media all{');
  if (S.fonts === 'gmail') out = out.replace(/<link[^>]+fonts\.googleapis[^>]+>/, '');
  return out;
}
function fit(){ const f = $('#frame'); try { const d = f.contentDocument; f.style.height = '50px'; const h = Math.max(d.body.scrollHeight, d.body.offsetHeight); f.style.height = Math.max(300, h + 8) + 'px'; } catch(_){} }
function render(){
  const x = EMAILS.find(e => e.id === S.id) || EMAILS[0]; const v = x.variants[S.v] || x.variants[0];
  document.querySelectorAll('nav a').forEach(a => { if (a.dataset.id === x.id) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current'); });
  $('#pick').value = x.id;
  $('#from').textContent = x.frm; $('#to').textContent = 'to ' + x.to;
  $('#subj').textContent = v.subject; $('#pre').textContent = v.preheader;
  const att = $('#att'); att.hidden = !x.attachments; att.textContent = x.attachments ? '📎 ' + x.attachments : '';
  $('#chips').innerHTML = x.variants.length > 1 ? x.variants.map((vv,i) => `<button type="button" data-v="${i}" aria-pressed="${i===S.v}">${esc(vv.label)}</button>`).join('') : '';
  const noDark = !/prefers-color-scheme: dark/.test(v.html);
  const dm = $('#dmnote'); dm.hidden = !(S.mode === 'dark' && noDark && S.view === 'html'); dm.textContent = 'This one keeps its own colours in dark mode: it’s in the couple’s invitation look.';
  $('#stage').hidden = S.view !== 'html'; $('#txt').hidden = S.view !== 'text';
  $('#stage').classList.toggle('phone', S.width === 'phone');
  if (S.view === 'html'){ const f = $('#frame'); f.onload = () => { fit(); setTimeout(fit, 400); setTimeout(fit, 1200); }; f.srcdoc = prep(v.html); }
  else $('#txt').textContent = 'Subject: ' + v.subject + '\n\n' + v.text;
  $('#ah').textContent = x.name;
  const st = $('#status'); st.textContent = x.status; st.className = 'status' + (isNew(x.status) ? ' new' : '');
  const rows = [['When', esc(x.when)], ['To', esc(x.to)], ['From', esc(x.frm)]];
  if (x.reply) rows.push(['Reply-To', esc(x.reply)]);
  if (x.attachments) rows.push(['Attachment', esc(x.attachments)]);
  rows.push(['In ona-api', `<code>${esc(x.source)}</code>`]);
  if (x.notes.length) rows.push(['Notes', '<ul>' + x.notes.map(n => `<li>${esc(n)}</li>`).join('') + '</ul>']);
  $('#about').innerHTML = rows.map(([k,v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
}
function go(){ const id = (location.hash || '').slice(1); if (EMAILS.some(e => e.id === id)){ if (id !== S.id){ S.id = id; S.v = 0; } } render(); }
document.addEventListener('click', ev => {
  const seg = ev.target.closest('.seg button'); if (seg){ const k = seg.parentElement.dataset.k; S[k] = seg.dataset.v;
    seg.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === seg)); render(); return; }
  const chip = ev.target.closest('.chips button'); if (chip){ S.v = +chip.dataset.v; render(); return; }
});
$('#pick').addEventListener('change', e => { location.hash = e.target.value; });
window.addEventListener('hashchange', go);
window.addEventListener('resize', () => fit());
buildNav(); go();
</script>
'''
out = PAGE.replace('__DATA__', payload).replace('__GROUPS__', json.dumps(GROUPS))
open(os.path.join(os.path.dirname(__file__), 'ona-emails.html'), 'w').write(out)
print('written', len(out))
