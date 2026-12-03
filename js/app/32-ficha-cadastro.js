// ─── FICHA DE CADASTRO (aba Ficha de cadastro) ─────────────────────────────────
// O gestor sobe o PDF da ficha da empresa (cada empresa tem a sua).
// Qualquer pessoa abre a ficha, toca no espaço em branco e digita ali mesmo.
// Só o que foi digitado (texto + posição) é salvo; o PDF final é montado na hora
// de baixar, escrevendo por cima do PDF original da empresa.
// Tabelas: fichas_modelos, fichas · Storage privado: fichas/<empresa>/modelos/*.pdf
const FC={modelos:[],fichas:[],nomesModelo:{},bytes:{},ed:null,_libs:null,carregando:false};
const FC_PDFJS='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
const FC_WORKER='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
const FC_PDFLIB='https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js';
const FC_TAM_PADRAO=0.017;              // tamanho da letra = fração da largura da página (~10pt numa A4)
const FC_BASE=0.85;                     // posição da linha de base dentro da caixa (em "em")
const FC_COR=[0.05,0.15,0.45];          // azul-caneta

// ── Estilos (ficam aqui para não mexer no CSS geral) ──────────────────────────
(function(){
  if(document.getElementById('fc-estilos')) return;
  const st=document.createElement('style');
  st.id='fc-estilos';
  st.textContent=`
  .fc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px;margin-bottom:22px}
  .fc-mod{padding:16px;display:flex;flex-direction:column;gap:10px}
  .fc-mod-nome{font-size:14px;font-weight:700;color:var(--tx);display:flex;gap:8px;align-items:center;word-break:break-word}
  .fc-mod-info{font-size:12px;color:var(--tm)}
  .fc-mod-acoes{display:flex;gap:6px;flex-wrap:wrap}
  .fc-vazio{padding:28px 18px;text-align:center;color:var(--tm);font-size:13px;line-height:1.6}
  .fc-linha{display:flex;align-items:center;gap:12px;padding:12px 14px;border-bottom:1px solid var(--c2);flex-wrap:wrap}
  .fc-linha:last-child{border-bottom:none}
  .fc-linha-info{flex:1;min-width:180px}
  .fc-linha-nome{font-size:14px;font-weight:700;color:var(--tx)}
  .fc-linha-sub{font-size:12px;color:var(--tm);margin-top:2px}
  #fc-ed{position:fixed;left:0;right:0;top:0;height:100%;z-index:9990;background:var(--c0,#eef1f4);display:flex;flex-direction:column}
  .fc-ed-top{display:flex;align-items:center;gap:8px;padding:10px 12px;background:var(--w,#fff);border-bottom:1px solid var(--c2);flex-wrap:wrap}
  .fc-ed-top .fi{flex:1;min-width:150px;max-width:340px;font-size:14px}
  #fc-status{font-size:12px;color:var(--tm);min-width:60px}
  .fc-dica{font-size:12px;color:var(--tm);text-align:center;padding:8px 12px}
  #fc-paginas{flex:1;overflow:auto;padding:4px 12px 24px;-webkit-overflow-scrolling:touch}
  .fc-pag{position:relative;margin:0 auto 14px;background:#fff;box-shadow:0 2px 12px rgba(0,0,0,.18)}
  .fc-pag canvas{display:block;width:100%;height:100%}
  .fc-camada{position:absolute;inset:0;cursor:text}
  .fc-camada.so-ver{cursor:default}
  .fc-cx{position:absolute;white-space:pre;line-height:1;font-family:Helvetica,Arial,sans-serif;color:rgb(13,38,115);cursor:move;touch-action:none;user-select:none;-webkit-user-select:none;min-width:6px;min-height:1em}
  .fc-camada.so-ver .fc-cx{cursor:default}
  .fc-cx.sel{outline:2px dashed #1db954;outline-offset:2px;background:rgba(29,185,84,.08)}
  .fc-cx.sel:empty::after{content:'|';opacity:.5}
  #fc-barra{display:none;gap:6px;align-items:center;padding:10px 12px;background:var(--w,#fff);border-top:1px solid var(--c2);box-shadow:0 -4px 16px rgba(0,0,0,.08)}
  #fc-barra.on{display:flex}
  #fc-barra .fi{flex:1;min-width:0;font-size:16px}
  #fc-barra .btn{padding:9px 11px;flex-shrink:0}
  @media (max-width:600px){ .fc-ed-top .btn span{display:none} #fc-barra .fc-op{display:none} }`;
  document.head.appendChild(st);
})();

// ── Bibliotecas de PDF (só carregam quando a aba é usada) ─────────────────────
function _fcScript(src){
  return new Promise((ok,erro)=>{
    if(document.querySelector(`script[src="${src}"]`)){ok();return;}
    const s=document.createElement('script');
    s.src=src; s.onload=()=>ok(); s.onerror=()=>erro(new Error('não carregou '+src));
    document.head.appendChild(s);
  });
}
function fcLibs(){
  if(!FC._libs){
    FC._libs=Promise.all([_fcScript(FC_PDFJS),_fcScript(FC_PDFLIB)]).then(()=>{
      window.pdfjsLib.GlobalWorkerOptions.workerSrc=FC_WORKER;
    }).catch(e=>{FC._libs=null;throw e;});
  }
  return FC._libs;
}

function _fcEmp(){ return String(window._empresaIdDireto||''); }
function _fcPodeEditar(f){ const me=getMe(); return !f||!f.id||isGestor(me)||(me&&me.sb_id===f.criado_por); }
function _fcData(iso){
  try{ return new Date(iso).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}); }catch(e){ return ''; }
}
function _fcErroSql(error){
  const m=String(error&&error.message||'');
  if(/fichas|relation|schema cache|bucket|not found/i.test(m)) return 'A ficha de cadastro ainda não foi ativada no banco (rode o SQL 2026-12-03-ficha-cadastro.sql no Supabase).';
  return m||'erro desconhecido';
}

// ── ABA: lista de modelos e fichas preenchidas ────────────────────────────────
async function renderFichas(){
  const btn=document.getElementById('fc-btn-subir');
  if(btn) btn.style.display=isGestor()?'':'none';
  const boxM=document.getElementById('fc-modelos');
  if(!boxM) return;
  if(!window._sb){ boxM.innerHTML='<div class="card fc-vazio">Ficha de cadastro indisponível neste modo.</div>'; return; }
  if(FC.carregando) return;
  FC.carregando=true;
  try{
    const [rm,rf]=await Promise.all([
      window._sb.from('fichas_modelos').select('id,nome,arquivo,paginas,criado_em').eq('ativo',true).order('criado_em'),
      window._sb.from('fichas').select('id,modelo_id,cliente,criado_por,criado_em,atualizado_em').order('atualizado_em',{ascending:false}).limit(500)
    ]);
    if(rm.error){ boxM.innerHTML=`<div class="card fc-vazio"><i class="ti ti-alert-triangle"></i> ${esc(_fcErroSql(rm.error))}</div>`; document.getElementById('fc-lista').innerHTML=''; return; }
    FC.modelos=rm.data||[];
    FC.fichas=rf.error?[]:(rf.data||[]);
    FC.modelos.forEach(m=>{FC.nomesModelo[m.id]=m.nome;});
    // Fichas de modelos removidos: busca o nome para a lista
    const faltam=[...new Set(FC.fichas.map(f=>f.modelo_id).filter(id=>!FC.nomesModelo[id]))];
    if(faltam.length){
      const {data}=await window._sb.from('fichas_modelos').select('id,nome').in('id',faltam);
      (data||[]).forEach(m=>{FC.nomesModelo[m.id]=m.nome;});
    }
    fcRenderModelos();
    fcRenderLista();
  }catch(e){
    boxM.innerHTML=`<div class="card fc-vazio">Não consegui carregar as fichas: ${esc(e.message||e)}</div>`;
  }finally{ FC.carregando=false; }
}

function fcRenderModelos(){
  const box=document.getElementById('fc-modelos');
  if(!box) return;
  const gestor=isGestor();
  if(!FC.modelos.length){
    box.innerHTML=`<div class="card fc-vazio"><i class="ti ti-file-upload" style="font-size:30px;display:block;margin-bottom:6px;color:var(--g)"></i>
      ${gestor?'Suba o PDF da ficha de cadastro da sua empresa.<br>Depois é só abrir, tocar no espaço em branco e digitar.<br><br><button class="btn bp" onclick="fcAbrirUpload()"><i class="ti ti-upload"></i>Subir ficha (PDF)</button>'
              :'Sua empresa ainda não tem ficha de cadastro.<br>Peça ao gestor para subir o PDF da ficha.'}</div>`;
    return;
  }
  box.innerHTML=`<div class="fc-grid">${FC.modelos.map(m=>`
    <div class="card fc-mod">
      <div class="fc-mod-nome"><i class="ti ti-file-text" style="color:var(--g);font-size:20px"></i>${esc(m.nome)}</div>
      <div class="fc-mod-info">${m.paginas} página${m.paginas>1?'s':''}</div>
      <div class="fc-mod-acoes">
        <button class="btn bp bsm" onclick="fcNova('${m.id}')"><i class="ti ti-plus"></i>Preencher nova ficha</button>
        ${gestor?`<button class="btn bg bsm" onclick="fcRenomearModelo('${m.id}')" title="Renomear"><i class="ti ti-pencil"></i></button>
        <button class="btn bd bsm" onclick="fcRemoverModelo('${m.id}')" title="Remover"><i class="ti ti-trash"></i></button>`:''}
      </div>
    </div>`).join('')}</div>`;
}

function fcRenderLista(){
  const box=document.getElementById('fc-lista');
  if(!box) return;
  const q=(document.getElementById('fc-busca')?.value||'').trim().toLowerCase();
  const lista=FC.fichas.filter(f=>!q||(f.cliente||'').toLowerCase().includes(q));
  if(!lista.length){
    box.innerHTML=`<div class="fc-vazio">${q?'Nenhuma ficha encontrada.':'Nenhuma ficha preenchida ainda.'}</div>`;
    return;
  }
  box.innerHTML=lista.map(f=>{
    const u=users.find(x=>x.sb_id===f.criado_por);
    const pode=_fcPodeEditar(f);
    return `<div class="fc-linha">
      <div class="fc-linha-info">
        <div class="fc-linha-nome">${esc(f.cliente||'Sem nome')}</div>
        <div class="fc-linha-sub">${esc(FC.nomesModelo[f.modelo_id]||'Ficha')} · ${esc(u?u.nome:'—')} · ${_fcData(f.atualizado_em)}</div>
      </div>
      <div style="display:flex;gap:6px">
        <button class="btn bg bsm" onclick="fcAbrir('${f.id}')"><i class="ti ti-${pode?'pencil':'eye'}"></i>${pode?'Abrir':'Ver'}</button>
        <button class="btn bg bsm" onclick="fcBaixarDaLista('${f.id}')" title="Baixar PDF"><i class="ti ti-download"></i></button>
        ${pode?`<button class="btn bd bsm" onclick="fcExcluir('${f.id}')" title="Excluir"><i class="ti ti-trash"></i></button>`:''}
      </div>
    </div>`;
  }).join('');
}

// ── Subir / renomear / remover o PDF da empresa (gestor) ──────────────────────
function fcAbrirUpload(){
  if(!isGestor()){ showToast('Só o gestor sobe a ficha da empresa.','ti-lock'); return; }
  document.getElementById('fc-up-modal')?.remove();
  document.body.insertAdjacentHTML('beforeend',`<div id="fc-up-modal" style="position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px" onclick="if(event.target===this)this.remove()">
    <div style="background:var(--w);border-radius:16px;padding:26px;width:100%;max-width:440px;box-shadow:0 20px 60px rgba(0,0,0,.3)">
      <div style="font-size:17px;font-weight:800;margin-bottom:4px"><i class="ti ti-file-upload" style="margin-right:4px"></i>Subir ficha da empresa</div>
      <div style="font-size:13px;color:var(--tm);margin-bottom:18px">Envie o PDF da ficha em branco. Pode ser escaneada ou foto em PDF.</div>
      <label style="font-size:12px;font-weight:600;color:var(--tm);display:block;margin-bottom:6px">Nome da ficha</label>
      <input id="fc-up-nome" class="fi" placeholder="Ex.: Ficha de cadastro" value="Ficha de cadastro" style="margin-bottom:14px">
      <label style="font-size:12px;font-weight:600;color:var(--tm);display:block;margin-bottom:6px">Arquivo PDF (até 15 MB)</label>
      <input id="fc-up-arq" type="file" accept="application/pdf,.pdf" class="fi" style="margin-bottom:20px">
      <div style="display:flex;gap:10px">
        <button onclick="document.getElementById('fc-up-modal')?.remove()" style="flex:1;padding:10px;border:1px solid var(--c2);border-radius:8px;background:var(--c0);color:var(--tx);font-size:13px;font-weight:600;cursor:pointer">Cancelar</button>
        <button id="fc-up-ok" onclick="fcEnviarModelo()" style="flex:2;padding:10px;border:none;border-radius:8px;background:var(--g);color:#fff;font-size:13px;font-weight:700;cursor:pointer"><i class="ti ti-upload"></i> Enviar</button>
      </div>
    </div>
  </div>`);
}

async function fcEnviarModelo(){
  const nome=(document.getElementById('fc-up-nome')?.value||'').trim()||'Ficha de cadastro';
  const arq=document.getElementById('fc-up-arq')?.files?.[0];
  const btn=document.getElementById('fc-up-ok');
  if(!arq){ showToast('Escolha o arquivo PDF.','ti-alert-triangle','#d97706'); return; }
  if(!/pdf$/i.test(arq.type)&&!/\.pdf$/i.test(arq.name)){ showToast('O arquivo precisa ser PDF.','ti-alert-triangle','#d97706'); return; }
  if(arq.size>15*1024*1024){ showToast('O PDF passa de 15 MB.','ti-alert-triangle','#d97706'); return; }
  const emp=_fcEmp();
  if(!emp){ showToast('Empresa não identificada. Saia e entre de novo.','ti-alert-triangle','#dc2626'); return; }
  if(btn){ btn.disabled=true; btn.innerHTML='<i class="ti ti-loader-2"></i> Enviando…'; }
  try{
    await fcLibs();
    const bytes=await arq.arrayBuffer();
    let paginas=1;
    try{
      const doc=await window.pdfjsLib.getDocument({data:new Uint8Array(bytes.slice(0)),isEvalSupported:false}).promise;
      paginas=doc.numPages; doc.destroy();
    }catch(e){ throw new Error('esse PDF não abriu — confira se o arquivo não está corrompido ou com senha'); }
    const path=`${emp}/modelos/${Date.now()}-${Math.random().toString(36).slice(2,8)}.pdf`;
    const up=await window._sb.storage.from('fichas').upload(path,arq,{contentType:'application/pdf',upsert:false});
    if(up.error) throw new Error(_fcErroSql(up.error));
    const {data,error}=await window._sb.from('fichas_modelos').insert({nome,arquivo:path,paginas}).select('id,nome,arquivo,paginas,criado_em').single();
    if(error) throw new Error(_fcErroSql(error));
    FC.bytes[data.id]=bytes;
    document.getElementById('fc-up-modal')?.remove();
    showToast('Ficha enviada! Já dá para preencher.','ti-check');
    await renderFichas();
  }catch(e){
    showToast('Não consegui enviar: '+(e.message||e),'ti-alert-triangle','#dc2626');
    if(btn){ btn.disabled=false; btn.innerHTML='<i class="ti ti-upload"></i> Enviar'; }
  }
}

function fcRenomearModelo(id){
  const m=FC.modelos.find(x=>x.id===id); if(!m) return;
  document.getElementById('fc-ren-modal')?.remove();
  document.body.insertAdjacentHTML('beforeend',`<div id="fc-ren-modal" style="position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px" onclick="if(event.target===this)this.remove()">
    <div style="background:var(--w);border-radius:16px;padding:24px;width:100%;max-width:400px">
      <div style="font-size:16px;font-weight:800;margin-bottom:14px">Renomear ficha</div>
      <input id="fc-ren-nome" class="fi" style="margin-bottom:18px">
      <div style="display:flex;gap:10px">
        <button onclick="document.getElementById('fc-ren-modal')?.remove()" style="flex:1;padding:10px;border:1px solid var(--c2);border-radius:8px;background:var(--c0);color:var(--tx);font-weight:600;cursor:pointer">Cancelar</button>
        <button onclick="fcSalvarNomeModelo('${id}')" style="flex:2;padding:10px;border:none;border-radius:8px;background:var(--g);color:#fff;font-weight:700;cursor:pointer">Salvar</button>
      </div>
    </div></div>`);
  const inp=document.getElementById('fc-ren-nome'); inp.value=m.nome; inp.focus(); inp.select();
}
async function fcSalvarNomeModelo(id){
  const nome=(document.getElementById('fc-ren-nome')?.value||'').trim();
  if(!nome){ showToast('Informe o nome.','ti-alert-triangle','#d97706'); return; }
  const {error}=await window._sb.from('fichas_modelos').update({nome}).eq('id',id);
  if(error){ showToast('Não consegui renomear: '+_fcErroSql(error),'ti-alert-triangle','#dc2626'); return; }
  document.getElementById('fc-ren-modal')?.remove();
  showToast('Nome atualizado.','ti-check');
  renderFichas();
}
function fcRemoverModelo(id){
  const m=FC.modelos.find(x=>x.id===id); if(!m) return;
  showConfirm(`Remover a ficha "${m.nome}"?\nNinguém mais consegue preencher uma nova com ela. As fichas já preenchidas continuam abrindo.`,async()=>{
    const {error}=await window._sb.from('fichas_modelos').update({ativo:false}).eq('id',id);
    if(error){ showToast('Não consegui remover: '+_fcErroSql(error),'ti-alert-triangle','#dc2626'); return; }
    showToast('Ficha removida.','ti-check');
    renderFichas();
  });
}

// ── Carregar PDF do modelo e a ficha ──────────────────────────────────────────
async function _fcModelo(id){
  let m=FC.modelos.find(x=>x.id===id);
  if(!m){
    const {data,error}=await window._sb.from('fichas_modelos').select('id,nome,arquivo,paginas').eq('id',id).single();
    if(error||!data) throw new Error('a ficha original não foi encontrada');
    m=data;
  }
  if(!FC.bytes[id]){
    const {data,error}=await window._sb.storage.from('fichas').download(m.arquivo);
    if(error||!data) throw new Error('não consegui baixar o PDF da ficha');
    FC.bytes[id]=await data.arrayBuffer();
  }
  return {modelo:m,bytes:FC.bytes[id]};
}
async function _fcFicha(id){
  const {data,error}=await window._sb.from('fichas').select('*').eq('id',id).single();
  if(error||!data) throw new Error('ficha não encontrada');
  if(!Array.isArray(data.campos)) data.campos=[];
  return data;
}

// ── EDITOR ────────────────────────────────────────────────────────────────────
function fcNova(modeloId){ _fcAbrirEditor({id:null,modelo_id:modeloId,cliente:'',campos:[],criado_por:getMe()?.sb_id}); }
async function fcAbrir(id){
  try{ showToast('Abrindo ficha…','ti-loader-2'); _fcAbrirEditor(await _fcFicha(id)); }
  catch(e){ showToast('Não consegui abrir: '+(e.message||e),'ti-alert-triangle','#dc2626'); }
}

async function _fcAbrirEditor(ficha){
  try{
    await fcLibs();
    const {modelo,bytes}=await _fcModelo(ficha.modelo_id);
    const pdf=await window.pdfjsLib.getDocument({data:new Uint8Array(bytes.slice(0)),isEvalSupported:false}).promise;
    fcFecharEditor(true);
    const pode=_fcPodeEditar(ficha);
    FC.ed={ficha,modelo,bytes,pdf,pode,zoom:1,sel:-1,tam:FC_TAM_PADRAO,timer:null,salvando:false,denovo:false,render:0};
    const share=!!(navigator.canShare&&window.File&&(()=>{try{return navigator.canShare({files:[new File([''],'a.pdf',{type:'application/pdf'})]});}catch(e){return false;}})());
    document.body.insertAdjacentHTML('beforeend',`<div id="fc-ed">
      <div class="fc-ed-top">
        <button class="btn bg" onclick="fcFecharEditor()" title="Voltar"><i class="ti ti-arrow-left"></i><span>Voltar</span></button>
        <input id="fc-cliente" class="fi" placeholder="Nome do cliente" ${pode?'':'readonly'}>
        <span id="fc-status"></span>
        <button class="btn bg" onclick="fcZoom(-1)" title="Diminuir"><i class="ti ti-zoom-out"></i></button>
        <button class="btn bg" onclick="fcZoom(1)" title="Aumentar"><i class="ti ti-zoom-in"></i></button>
        ${share?'<button class="btn bg" onclick="fcCompartilhar()" title="Enviar (WhatsApp, e-mail…)"><i class="ti ti-share"></i><span>Enviar</span></button>':''}
        <button class="btn bp" onclick="fcBaixar()"><i class="ti ti-download"></i><span>Baixar PDF</span></button>
      </div>
      <div class="fc-dica">${pode?'<i class="ti ti-hand-finger"></i> Toque no espaço em branco da ficha para escrever. Arraste o texto para ajustar a posição.':'<i class="ti ti-eye"></i> Somente visualização.'}</div>
      <div id="fc-paginas"></div>
      <div id="fc-barra">
        <input id="fc-texto" class="fi" placeholder="Digite aqui…" autocomplete="off" autocapitalize="sentences">
        <button onpointerdown="event.preventDefault()" class="btn bg" onclick="fcMarcarX()" title="Marcar X" style="font-weight:800">X</button>
        <button onpointerdown="event.preventDefault()" class="btn bg fc-op" onclick="fcTam(-1)" title="Letra menor"><i class="ti ti-text-decrease"></i></button>
        <button onpointerdown="event.preventDefault()" class="btn bg fc-op" onclick="fcTam(1)" title="Letra maior"><i class="ti ti-text-increase"></i></button>
        <button onpointerdown="event.preventDefault()" class="btn bd" onclick="fcApagarCampo()" title="Apagar"><i class="ti ti-trash"></i></button>
        <button onpointerdown="event.preventDefault()" class="btn bp" onclick="fcConfirmar()" title="Pronto"><i class="ti ti-check"></i></button>
      </div>
    </div>`);
    const cli=document.getElementById('fc-cliente');
    cli.value=ficha.cliente||'';
    cli.addEventListener('input',()=>{FC.ed.ficha.cliente=cli.value;_fcSujo();});
    const tx=document.getElementById('fc-texto');
    tx.addEventListener('input',fcDigitou);
    tx.addEventListener('keydown',e=>{ if(e.key==='Enter'){e.preventDefault();fcConfirmar();} else if(e.key==='Escape'){fcConfirmar();} });
    if(window.visualViewport){ window.visualViewport.addEventListener('resize',_fcViewport); window.visualViewport.addEventListener('scroll',_fcViewport); _fcViewport(); }
    document.body.style.overflow='hidden';
    await _fcDesenharPaginas();
  }catch(e){
    showToast('Não consegui abrir a ficha: '+(e.message||e),'ti-alert-triangle','#dc2626');
  }
}

// Mantém a barra de digitação acima do teclado do celular
function _fcViewport(){
  const el=document.getElementById('fc-ed'), vv=window.visualViewport;
  if(!el||!vv) return;
  el.style.height=vv.height+'px';
  el.style.top=vv.offsetTop+'px';
}

async function _fcDesenharPaginas(){
  const ed=FC.ed; if(!ed) return;
  const box=document.getElementById('fc-paginas'); if(!box) return;
  const meu=++ed.render;
  const largura=Math.max(260,Math.min(box.clientWidth-24,900))*ed.zoom;
  const dpr=Math.min(window.devicePixelRatio||1,2.5);
  box.innerHTML='';
  for(let i=0;i<ed.pdf.numPages;i++){
    const page=await ed.pdf.getPage(i+1);
    if(meu!==ed.render||FC.ed!==ed) return;
    const vp1=page.getViewport({scale:1});
    const esc1=largura/vp1.width;
    const vp=page.getViewport({scale:esc1*dpr});
    const pag=document.createElement('div');
    pag.className='fc-pag';
    pag.style.width=largura+'px';
    pag.style.height=(vp1.height*esc1)+'px';
    const cv=document.createElement('canvas');
    cv.width=Math.floor(vp.width); cv.height=Math.floor(vp.height);
    const cam=document.createElement('div');
    cam.className='fc-camada'+(ed.pode?'':' so-ver');
    cam.dataset.p=i;
    if(ed.pode) cam.addEventListener('click',_fcTocouPagina);
    pag.appendChild(cv); pag.appendChild(cam);
    box.appendChild(pag);
    page.render({canvasContext:cv.getContext('2d'),viewport:vp});
  }
  _fcDesenharCampos();
}

function _fcDesenharCampos(){
  const ed=FC.ed; if(!ed) return;
  document.querySelectorAll('#fc-paginas .fc-camada').forEach(cam=>{
    const p=+cam.dataset.p;
    const W=cam.clientWidth, H=cam.clientHeight;
    cam.innerHTML='';
    ed.ficha.campos.forEach((c,i)=>{
      if(c.p!==p) return;
      const d=document.createElement('div');
      d.className='fc-cx'+(i===ed.sel?' sel':'');
      d.dataset.i=i;
      d.textContent=c.t||'';
      d.style.left=(c.x*W)+'px';
      d.style.top=(c.y*H)+'px';
      d.style.fontSize=(c.s*W)+'px';
      if(ed.pode) _fcArrastavel(d);
      cam.appendChild(d);
    });
  });
}

// Toque no espaço em branco → cria um texto ali e abre o teclado
function _fcTocouPagina(e){
  const ed=FC.ed; if(!ed||!ed.pode) return;
  const cam=e.currentTarget;
  if(e.target!==cam) return;
  _fcTirarVazio();
  const r=cam.getBoundingClientRect();
  const W=r.width, H=r.height;
  const fpx=ed.tam*W;
  const x=Math.max(0,Math.min(1,(e.clientX-r.left)/W));
  const y=Math.max(0,Math.min(1,(e.clientY-r.top-fpx*0.55)/H));
  ed.ficha.campos.push({p:+cam.dataset.p,x,y,s:ed.tam,t:''});
  _fcSelecionar(ed.ficha.campos.length-1);
}

function _fcArrastavel(d){
  let ini=null;
  d.addEventListener('pointerdown',e=>{
    e.stopPropagation();
    const i=+d.dataset.i, c=FC.ed.ficha.campos[i];
    const cam=d.parentElement;
    ini={x:e.clientX,y:e.clientY,cx:c.x,cy:c.y,W:cam.clientWidth,H:cam.clientHeight,i,moveu:false};
    try{d.setPointerCapture(e.pointerId);}catch(_){}
  });
  d.addEventListener('pointermove',e=>{
    if(!ini) return;
    const dx=e.clientX-ini.x, dy=e.clientY-ini.y;
    if(!ini.moveu&&Math.abs(dx)+Math.abs(dy)<5) return;
    ini.moveu=true;
    const c=FC.ed.ficha.campos[ini.i];
    c.x=Math.max(0,Math.min(1,ini.cx+dx/ini.W));
    c.y=Math.max(0,Math.min(1,ini.cy+dy/ini.H));
    d.style.left=(c.x*ini.W)+'px';
    d.style.top=(c.y*ini.H)+'px';
  });
  const fim=e=>{
    if(!ini) return;
    const {i,moveu}=ini; ini=null;
    if(moveu){ _fcSujo(); if(FC.ed.sel===i) document.getElementById('fc-texto')?.focus({preventScroll:true}); }
    else if(e.type==='pointerup'){
      // Se o texto que estava aberto ficou vazio, some — e o índice deste pode mudar
      let alvo=i; const s=FC.ed.sel;
      if(s>=0&&s!==i&&!String(FC.ed.ficha.campos[s]?.t||'').trim()){ FC.ed.ficha.campos.splice(s,1); if(s<i) alvo--; }
      _fcSelecionar(alvo);
    }
  };
  d.addEventListener('pointerup',fim);
  d.addEventListener('pointercancel',fim);
}

function _fcSelecionar(i){
  const ed=FC.ed; if(!ed) return;
  ed.sel=i;
  _fcDesenharCampos();
  const barra=document.getElementById('fc-barra');
  const tx=document.getElementById('fc-texto');
  if(i<0||!ed.ficha.campos[i]){ barra?.classList.remove('on'); tx?.blur(); return; }
  barra.classList.add('on');
  tx.value=ed.ficha.campos[i].t||'';
  tx.focus({preventScroll:true});
  try{ tx.setSelectionRange(tx.value.length,tx.value.length); }catch(_){}
  setTimeout(()=>document.querySelector(`#fc-paginas .fc-cx[data-i="${i}"]`)?.scrollIntoView({block:'center',inline:'nearest',behavior:'smooth'}),300);
}

// Remove o texto selecionado se ficou vazio
function _fcTirarVazio(){
  const ed=FC.ed; if(!ed) return;
  const i=ed.sel;
  if(i>=0&&ed.ficha.campos[i]&&!String(ed.ficha.campos[i].t||'').trim()){
    ed.ficha.campos.splice(i,1);
    ed.sel=-1;
    _fcDesenharCampos();
  }
}

function fcDigitou(){
  const ed=FC.ed; if(!ed||ed.sel<0) return;
  const c=ed.ficha.campos[ed.sel]; if(!c) return;
  c.t=document.getElementById('fc-texto').value;
  const d=document.querySelector(`#fc-paginas .fc-cx[data-i="${ed.sel}"]`);
  if(d) d.textContent=c.t;
  _fcSujo();
}
function fcConfirmar(){ _fcTirarVazio(); _fcSelecionar(-1); }
function fcMarcarX(){
  const ed=FC.ed; if(!ed||ed.sel<0) return;
  ed.ficha.campos[ed.sel].t='X';
  _fcSujo();
  _fcSelecionar(-1);
}
function fcTam(dir){
  const ed=FC.ed; if(!ed||ed.sel<0) return;
  const c=ed.ficha.campos[ed.sel];
  c.s=Math.max(0.008,Math.min(0.06,c.s*(dir>0?1.15:1/1.15)));
  ed.tam=c.s;
  _fcSujo();
  _fcDesenharCampos();
  document.getElementById('fc-texto')?.focus({preventScroll:true});
}
function fcApagarCampo(){
  const ed=FC.ed; if(!ed||ed.sel<0) return;
  ed.ficha.campos.splice(ed.sel,1);
  ed.sel=-1;
  _fcSujo();
  _fcSelecionar(-1);
}
function fcZoom(dir){
  const ed=FC.ed; if(!ed) return;
  const niveis=[1,1.5,2,2.5,3];
  const k=niveis.indexOf(ed.zoom);
  const n=niveis[Math.max(0,Math.min(niveis.length-1,(k<0?0:k)+dir))];
  if(n===ed.zoom) return;
  ed.zoom=n;
  _fcDesenharPaginas();
}

// ── Salvar (automático, logo depois de cada alteração) ───────────────────────
function _fcSujo(){
  const ed=FC.ed; if(!ed||!ed.pode) return;
  const st=document.getElementById('fc-status'); if(st) st.textContent='Salvando…';
  clearTimeout(ed.timer);
  ed.timer=setTimeout(()=>{ed.timer=null;_fcSalvar(ed);},1200);
}
async function _fcSalvar(ed){
  if(!ed||!ed.pode) return true;
  if(ed.salvando){ ed.denovo=true; return true; }
  const f=ed.ficha;
  const campos=f.campos.filter(c=>String(c.t||'').trim()).map(c=>({p:c.p,x:+c.x.toFixed(5),y:+c.y.toFixed(5),s:+c.s.toFixed(5),t:String(c.t)}));
  const cliente=String(f.cliente||'').trim();
  if(!f.id&&!campos.length&&!cliente){ const st=document.getElementById('fc-status'); if(st) st.textContent=''; return true; }
  ed.salvando=true;
  let ok=true;
  try{
    if(!f.id){
      const {data,error}=await window._sb.from('fichas').insert({modelo_id:f.modelo_id,cliente,campos}).select('id,criado_por').single();
      if(error) throw error;
      f.id=data.id; f.criado_por=data.criado_por;
    }else{
      const {error}=await window._sb.from('fichas').update({cliente,campos}).eq('id',f.id);
      if(error) throw error;
    }
    if(FC.ed===ed){ const st=document.getElementById('fc-status'); if(st) st.innerHTML='<i class="ti ti-check"></i> Salvo'; }
  }catch(e){
    ok=false;
    if(FC.ed===ed){ const st=document.getElementById('fc-status'); if(st) st.textContent='Não salvou'; }
    showToast('Não consegui salvar a ficha: '+_fcErroSql(e),'ti-alert-triangle','#dc2626');
  }finally{
    ed.salvando=false;
    if(ed.denovo){ ed.denovo=false; await _fcSalvar(ed); }
  }
  return ok;
}

async function fcFecharEditor(silencioso){
  const ed=FC.ed;
  if(ed){
    _fcTirarVazio();
    if(ed.timer){ clearTimeout(ed.timer); ed.timer=null; await _fcSalvar(ed); }
    try{ ed.pdf.destroy(); }catch(e){}
  }
  FC.ed=null;
  if(window.visualViewport){ window.visualViewport.removeEventListener('resize',_fcViewport); window.visualViewport.removeEventListener('scroll',_fcViewport); }
  document.getElementById('fc-ed')?.remove();
  document.body.style.overflow='';
  if(!silencioso&&ed) renderFichas();
}

// ── Montar o PDF preenchido ───────────────────────────────────────────────────
async function _fcGerarPdf(bytes,campos){
  await fcLibs();
  const {PDFDocument,StandardFonts,rgb,degrees}=window.PDFLib;
  const doc=await PDFDocument.load(bytes.slice(0),{ignoreEncryption:true});
  const font=await doc.embedFont(StandardFonts.Helvetica);
  const limpar=t=>Array.from(String(t||'').replace(/[\r\n\t]+/g,' ')).map(ch=>{try{font.encodeText(ch);return ch;}catch(e){return '?';}}).join('');
  const pages=doc.getPages();
  for(const c of campos){
    const txt=limpar(c.t);
    if(!txt.trim()) continue;
    const page=pages[c.p]; if(!page) continue;
    const box=page.getCropBox();
    const r=(((page.getRotation().angle||0)%360)+360)%360;
    const W=box.width, H=box.height;
    const vw=r%180?H:W, vh=r%180?W:H;
    const size=c.s*vw, vx=c.x*vw, vb=c.y*vh+size*FC_BASE;
    let x,y,rot=r;
    if(r===90){ x=vb; y=vx; }
    else if(r===180){ x=W-vx; y=vb; }
    else if(r===270){ x=W-vb; y=H-vx; }
    else { x=vx; y=H-vb; rot=0; }
    page.drawText(txt,{x:box.x+x,y:box.y+y,size,font,color:rgb(...FC_COR),rotate:degrees(rot)});
  }
  return await doc.save();
}
function _fcNomeArquivo(f){
  const n=String(f.cliente||'').trim().replace(/[\\/:*?"<>|]+/g,'').slice(0,60);
  return `Ficha de cadastro${n?' - '+n:''}.pdf`;
}
function _fcBaixarBytes(bytes,nome){
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
  const a=document.createElement('a');
  a.href=url; a.download=nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),4000);
}
async function fcBaixar(){
  const ed=FC.ed; if(!ed) return;
  try{
    fcConfirmar();
    showToast('Gerando PDF…','ti-loader-2');
    const out=await _fcGerarPdf(ed.bytes,ed.ficha.campos);
    _fcBaixarBytes(out,_fcNomeArquivo(ed.ficha));
    showToast('PDF baixado.','ti-check');
  }catch(e){ showToast('Não consegui gerar o PDF: '+(e.message||e),'ti-alert-triangle','#dc2626'); }
}
async function fcCompartilhar(){
  const ed=FC.ed; if(!ed) return;
  try{
    fcConfirmar();
    const out=await _fcGerarPdf(ed.bytes,ed.ficha.campos);
    const file=new File([out],_fcNomeArquivo(ed.ficha),{type:'application/pdf'});
    await navigator.share({files:[file],title:file.name});
  }catch(e){
    if(e&&e.name==='AbortError') return;
    showToast('Não consegui enviar: '+(e.message||e),'ti-alert-triangle','#dc2626');
  }
}
async function fcBaixarDaLista(id){
  try{
    showToast('Gerando PDF…','ti-loader-2');
    const f=await _fcFicha(id);
    const {bytes}=await _fcModelo(f.modelo_id);
    _fcBaixarBytes(await _fcGerarPdf(bytes,f.campos),_fcNomeArquivo(f));
    showToast('PDF baixado.','ti-check');
  }catch(e){ showToast('Não consegui gerar o PDF: '+(e.message||e),'ti-alert-triangle','#dc2626'); }
}
function fcExcluir(id){
  const f=FC.fichas.find(x=>x.id===id); if(!f) return;
  showConfirm(`Excluir a ficha de ${f.cliente||'cliente sem nome'}?\nEssa ação não pode ser desfeita.`,async()=>{
    const {error}=await window._sb.from('fichas').delete().eq('id',id);
    if(error){ showToast('Não consegui excluir: '+_fcErroSql(error),'ti-alert-triangle','#dc2626'); return; }
    showToast('Ficha excluída.','ti-check');
    renderFichas();
  });
}

window.renderFichas=renderFichas;
