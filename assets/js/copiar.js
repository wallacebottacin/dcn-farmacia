/* DCN Farmácia · botão "Copiar" das referências (página inicial e guia)
   Copia a referência em texto simples e em HTML (o negrito do título se
   mantém ao colar no Word). Referências de documentos on-line recebem,
   no momento da cópia, o "Acesso em:" exigido pela ABNT NBR 6023. */
(function(){
  'use strict';
  const MESES=['jan.','fev.','mar.','abr.','maio','jun.','jul.','ago.','set.','out.','nov.','dez.'];
  function acesso(){const d=new Date();return` Acesso em: ${d.getDate()} ${MESES[d.getMonth()]} ${d.getFullYear()}.`;}
  async function copiar(html,texto){
    try{
      if(window.ClipboardItem&&navigator.clipboard?.write){
        await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([html],{type:'text/html'}),'text/plain':new Blob([texto],{type:'text/plain'})})]);
        return true;
      }
      await navigator.clipboard.writeText(texto);return true;
    }catch(_){
      const ta=document.createElement('textarea');ta.value=texto;ta.style.position='fixed';ta.style.opacity='0';
      document.body.appendChild(ta);ta.select();
      let ok=false;try{ok=document.execCommand('copy');}catch(__){}
      document.body.removeChild(ta);return ok;
    }
  }
  document.addEventListener('click',async e=>{
    const b=e.target.closest('.ref-copy');if(!b)return;
    const alvo=b.closest('.ref')?.querySelector('.ref-t');if(!alvo)return;
    const extra=b.dataset.acesso==='1'?acesso():'';
    const texto=alvo.innerText.replace(/\s+/g,' ').trim()+extra;
    const html=alvo.innerHTML.replace(/<a [^>]*>(.*?)<\/a>/g,'$1').trim()+extra;
    const ok=await copiar(html,texto);
    const orig=b.dataset.rotulo||b.textContent;b.dataset.rotulo=orig;
    b.textContent=ok?'Copiado ✓':'Selecione e copie';b.classList.toggle('ok',ok);
    const st=b.closest('.ref').querySelector('.ref-st');if(st)st.textContent=ok?'Referência copiada.':'Não foi possível copiar automaticamente.';
    setTimeout(()=>{b.textContent=orig;b.classList.remove('ok');},2200);
  });
})();
