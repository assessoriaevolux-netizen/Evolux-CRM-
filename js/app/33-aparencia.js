// ─── APARÊNCIA: COR DO CRM (Configurações → Aparência) ─────────────────────────
// Cada pessoa escolhe a cor (e o claro/escuro). Fica salvo na conta dela
// (user_metadata no Supabase Auth): vale só para ela e acompanha em qualquer aparelho.
// O navegador guarda uma cópia só para abrir já com a cor certa, sem piscar.
// Só muda cores (css/temas.css) — nenhuma tela ou função muda.
const AP_CORES=[
  {id:'verde',   nome:'Verde Evolux', cor:'#16a34a'},
  {id:'azul',    nome:'Azul',         cor:'#2563eb'},
  {id:'roxo',    nome:'Roxo',         cor:'#7c3aed'},
  {id:'rosa',    nome:'Rosa',         cor:'#db2777'},
  {id:'vermelho',nome:'Vermelho',     cor:'#dc2626'},
  {id:'laranja', nome:'Laranja',      cor:'#ea580c'},
  {id:'dourado', nome:'Dourado',      cor:'#ca8a04'},
  {id:'turquesa',nome:'Turquesa',     cor:'#0d9488'},
  {id:'grafite', nome:'Grafite',      cor:'#334155'},
];

function apCorAtual(){ return document.documentElement.getAttribute('data-paleta')||'verde'; }

function apAplicarCor(id){
  if(!AP_CORES.some(c=>c.id===id)) id='verde';
  if(id==='verde') document.documentElement.removeAttribute('data-paleta');
  else document.documentElement.setAttribute('data-paleta',id);
  try{ localStorage.setItem('evolux-paleta',id); }catch(e){}
}

async function _apSalvarConta(dados){
  try{ if(window._sb&&window._session) await window._sb.auth.updateUser({data:dados}); }catch(e){}
}

function apEscolherCor(id){
  apAplicarCor(id);
  _apSalvarConta({paleta:apCorAtual()});
  apRenderCores();
  try{ renderDashboard(); }catch(e){}
  const c=AP_CORES.find(x=>x.id===apCorAtual());
  showToast(`Cor do CRM: ${c?c.nome:'Verde Evolux'}`,'ti-palette');
}

function apRenderCores(){
  const box=document.getElementById('ap-cores');
  if(box) box.innerHTML=apCoresHtml();
}
function apCoresHtml(){
  const atual=apCorAtual();
  return AP_CORES.map(c=>`
    <div class="ap-cor${c.id===atual?' on':''}" onclick="apEscolherCor('${c.id}')">
      <span class="ap-cor-bola" style="background:${c.cor}">${c.id===atual?'<i class="ti ti-check"></i>':''}</span>
      ${esc(c.nome)}
    </div>`).join('');
}

// Claro/escuro também passa a ser salvo na conta de cada pessoa
(function(){
  const original=window.toggleDarkMode;
  if(typeof original!=='function') return;
  window._apToggleDarkOriginal=original;
  window.toggleDarkMode=function(on){
    original(on);
    _apSalvarConta({tema:on?'dark':'light'});
    apRenderCores();
  };
})();

// Ao entrar: aplica o que está salvo na conta (quem nunca escolheu fica no Verde Evolux)
function _apDoUsuario(u){
  const md=(u&&u.user_metadata)||{};
  apAplicarCor(md.paleta||'verde');
  if(md.tema==='dark'||md.tema==='light'){
    const escuro=document.documentElement.getAttribute('data-theme')==='dark';
    if((md.tema==='dark')!==escuro && window._apToggleDarkOriginal) window._apToggleDarkOriginal(md.tema==='dark');
  }
  apRenderCores();
}
(function(){
  let n=0;
  const t=setInterval(()=>{
    if(window._session&&window._session.user){ clearInterval(t); _apDoUsuario(window._session.user); }
    else if(++n>240) clearInterval(t);
  },250);
})();
