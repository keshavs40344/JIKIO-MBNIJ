'use strict';
// Enhanced search stays in this browser. Reuse the catalogue's price, visibility and scope checks.
(() => {
  const aliases = new Map([
    ['sari','saree'],['saris','saree'],['saari','saree'],['sarees','saree'],
    ['साड़ी','saree'],['साडी','saree'],['लहंगा','lehenga'],['लहँगा','lehenga'],
    ['कुर्ता','kurta'],['कुर्ती','kurta'],['kurti','kurta'],['kurtas','kurta'],
    ['shaadi','wedding'],['shadi','wedding'],['शादी','wedding'],
    ['silks','silk'],['रेशम','silk'],['लाल','red'],['kidswear','kids'],
    ['earrings','jhumka'],['झुमका','jhumka'],['potlis','potli'],
    ['jewelry','jewellery'],['jewellry','jewellery'],['juttis','mojari'],['jutti','mojari'],
    ['sareee','saree'],['sarey','saree'],['lehnga','lehenga'],['lehega','lehenga'],['banarsi','banarasi'],
    ['बनारसी','banarasi'],['सिल्क','silk'],['दुपट्टा','dupatta'],['सूती','cotton'],['कढ़ाई','embroidery'],
    ['saadi','saree'],['sare','saree'],['साड़ियां','saree'],['लहंगे','lehenga'],
    ['कुर्ते','kurta'],['त्योहार','festive'],['शादियों','wedding'],['दुल्हन','bridal'],
    ['नीला','blue'],['सुनहरा','gold'],['चंदेरी','chanderi'],['मधुबनी','madhubani'],
    ['जूती','mojari'],['बच्चे','kids'],['पोटली','potli']
  ]);
  const tokens = value => (value.normalize('NFC').toLowerCase().match(/[\p{L}\p{M}\d]+/gu)||[])
    .map(word=>aliases.get(word)||word);
  // One insertion, deletion, replacement or adjacent transposition for longer alphabetic terms.
  const near = (a,b) => {
    if(!/^[a-z]{4,36}$/.test(a)||b.length<4||Math.abs(a.length-b.length)>1)return false;
    let i=0;
    while(i<a.length&&a[i]===b[i])i++;
    if(a.length!==b.length)return a.length>b.length ? a.slice(i+1)===b.slice(i):a.slice(i)===b.slice(i+1);
    return a.slice(i+1)===b.slice(i+1)||
      (a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2));
  };
  const existing = matches;
  const wordsFor = p=>tokens([p.name,p.category,p.detail,p.colour,p.fabric,storeFor(p).name,...p.occasion,
    ...(/navy|indigo|blue/i.test(p.colour)?['blue']:[]),
    ...(isICM(p)?['ICM-'+(100+p.id)]:[])].join(' '));
  matches = function(term,department,order,limit=0){
    if(!term.trim())return existing('',department,order,limit);
    const wanted=tokens(term);
    if(!wanted.length)return [];
    const scope=existing('',department,order,limit).filter(p=>
      (!shop||shop.ids.includes(p.id))&&facets.every(k=>!$(k).value||[p[k]].flat().includes($(k).value)));
    const candidates=scope.map(p=>({p,words:wordsFor(p)}));
    const exact=(w,word)=>word.startsWith(w);
    const results=candidates.filter(({words})=>wanted.every(w=>words.some(word=>exact(w,word))));
    if(results.length)return results.map(({p})=>p);
    return candidates.filter(({words})=>wanted.every(w=>words.some(word=>exact(w,word)||near(w,word))))
      .map(({p})=>p);
  };

  const input=$('query');
  const box=document.createElement('div');
  box.id='ik-suggestions';
  box.hidden=true;
  box.setAttribute('role','listbox');
  box.setAttribute('aria-label','Matching pieces');
  input.parentElement.append(box);
  input.autocomplete='off';
  input.placeholder='Search ICM, sarees, kurta, साड़ी…';
  input.setAttribute('role','combobox');
  input.setAttribute('aria-controls',box.id);
  input.setAttribute('aria-autocomplete','list');
  input.setAttribute('aria-expanded','false');
  const css=document.createElement('style');
  css.textContent=`
    #collection .tools{position:relative}
    #collection #query{font-size:16px;min-width:0;width:min(560px,73%);padding-inline:4px}
    #ik-suggestions{position:absolute;inset:calc(100% + 4px) auto auto 0;width:min(560px,100%);z-index:3;max-height:42svh;
      overflow:auto;overscroll-behavior:contain;background:#fffdf9;border:1px solid #d5c6b8;box-shadow:0 12px 28px #32141e1a}
    #ik-suggestions [role=option]{display:grid;grid-template-columns:42px minmax(0,1fr) auto;align-items:center;
      padding:10px 12px;gap:12px;cursor:pointer;border-bottom:1px solid #ece5dc}
    #ik-suggestions [role=option]:is(:hover,[aria-selected=true]){background:#f1e9df;box-shadow:inset 3px 0 #451726}
    #ik-suggestions img{width:42px;height:50px}
    #ik-suggestions span{overflow-wrap:anywhere;line-height:1.35}
    #ik-suggestions small{display:block;color:#644038;margin-top:3px}
    #ik-suggestions b{font-size:13px;font-weight:600}
  `;
  document.head.append(css);
  let current=-1,choices=[];
  function close(){
    box.hidden=true;
    input.setAttribute('aria-expanded','false');
    input.removeAttribute('aria-activedescendant');
    current=-1;
  }
  function show(){
    close();
    if(document.activeElement!==input||!input.value.trim()||$('collection').hidden)return;
    // Use rendered links so an out-of-scope listing cannot leak through autocomplete.
    choices=Array.from($('grid').querySelectorAll('a.piece')).filter(a=>!a.closest('[hidden]'))
      .map(a=>pieces.find(p=>a.getAttribute('href')==='?page='+productPath(p))).filter(Boolean).slice(0,5);
    if(!choices.length)return;
    box.replaceChildren(...choices.map((p,i)=>{
      const row=document.createElement('div'), label=document.createElement('span');
      const img=new Image(),meta=document.createElement('small'),price=document.createElement('b');
      row.id='ik-result-'+i;
      row.setAttribute('role','option');
      row.setAttribute('aria-selected','false');
      img.alt='';img.src=p.img;
      label.textContent=p.name;
      meta.textContent=storeFor(p).name+(isICM(p)&&!totalStock(p)?' · Sold out':'');
      label.append(meta);price.textContent=money(p.price);
      row.append(img,label,price);
      row.onmousedown=e=>e.preventDefault();
      row.onclick=()=>{close();detail(p)};
      return row;
    }));
    box.hidden=false;
    input.setAttribute('aria-expanded','true');
  }
  input.addEventListener('input',show);
  input.addEventListener('keydown',e=>{
    if(e.isComposing)return;
    if(e.key==='Escape'&&!box.hidden){e.preventDefault();close();return}
    if(e.key==='Enter'){
      const chosen=current>=0&&choices[current];
      close();
      if(chosen){e.preventDefault();detail(chosen)}
      else input.blur();
      return;
    }
    if(!['ArrowDown','ArrowUp'].includes(e.key))return;
    if(box.hidden)show();
    if(box.hidden)return;
    e.preventDefault();
    const down=e.key==='ArrowDown';
    current=current<0?(down?0:choices.length-1):(current+(down?1:-1)+choices.length)%choices.length;
    Array.from(box.children).forEach((el,i)=>el.setAttribute('aria-selected',String(i===current)));
    const active=box.children[current];
    input.setAttribute('aria-activedescendant',active.id);
    active.scrollIntoView({block:'nearest'});
  });
  document.addEventListener('pointerdown',e=>{if(e.target!==input&&!box.contains(e.target))close()});
  document.addEventListener('focusin',e=>{if(e.target!==input)close()});
  window.addEventListener('popstate',close);
  if(!$('collection').hidden&&input.value)draw();
})();
