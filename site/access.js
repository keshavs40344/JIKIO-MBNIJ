'use strict';
(()=>{
  const main=document.querySelector('main');
  const search=document.getElementById('search');
  const query=document.getElementById('query');
  if(!main||!search||!query)return;
  if(!main.id)main.id='main-content';
  main.tabIndex=-1;
  const skip=document.createElement('a');
  skip.id='skip-main';
  skip.href='#'+main.id;
  skip.textContent='Skip to main content';
  skip.addEventListener('click',e=>{
    e.preventDefault();
    main.focus({preventScroll:true});
    main.scrollIntoView({block:'start',behavior:'instant'});
  });
  const status=document.createElement('div');
  status.id='route-status';
  status.setAttribute('role','status');
  status.setAttribute('aria-atomic','true');
  document.body.prepend(skip,status);
  const style=document.createElement('style');
  style.textContent=`
    #skip-main{position:fixed;z-index:100;left:12px;top:12px;transform:translateY(-180%);
      background:#32141e;color:white;padding:13px 18px;font-weight:600}
    #skip-main:focus{transform:none}
    #route-status{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
    :is(a,button,summary,input,select,textarea):focus-visible{outline:3px solid #fff;
      outline-offset:-4px;box-shadow:inset 0 0 0 6px #532039}
    @media(forced-colors:active){:focus-visible{outline:3px solid Highlight!important}}
  `;
  document.head.append(style);

  search.setAttribute('aria-keyshortcuts','Control+k Meta+k Alt+s');
  search.title='Search the collection (Ctrl K or ⌘ K)';
  const rail='nav, #tabs, #store-filter, #pair-tabs, #campaigns';
  // Keep native Tab order. Move focus only on explicit horizontal navigation.
  document.addEventListener('keydown',e=>{
    if(e.defaultPrevented||e.isComposing||e.shiftKey||document.querySelector('dialog[open]'))return;
    const el=e.target;
    if(!(el instanceof HTMLElement)||el.isContentEditable||el.closest('input,textarea,select,[role=textbox],[role=combobox]'))return;
    const key=e.key.toLowerCase();
    if((key==='k'&&(e.ctrlKey||e.metaKey)&&!e.altKey)||(key==='s'&&e.altKey&&!e.ctrlKey&&!e.metaKey)){
      e.preventDefault();
      if(!e.repeat){
        if(query.getClientRects().length)query.focus();
        else search.click();
        query.scrollIntoView({block:'center',behavior:'instant'});
      }
      return;
    }
    if(e.ctrlKey||e.metaKey||e.altKey||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
    const group=el.closest(rail);
    if(!group)return;
    const items=[...group.querySelectorAll('a[href],button:enabled')].filter(n=>n.getClientRects().length);
    const i=items.indexOf(el);
    if(i<0||items.length<2)return;
    const step=(e.key==='ArrowRight'?1:-1)*(getComputedStyle(group).direction==='rtl'?-1:1);
    const next=e.key==='Home'?0:e.key==='End'?items.length-1:(i+step+items.length)%items.length;
    e.preventDefault();
    items[next].focus();
  });
  document.addEventListener('focusin',e=>{
    const group=e.target.closest(rail);
    if(!group||group.scrollWidth<=group.clientWidth)return;
    const view=group.getBoundingClientRect(),item=e.target.getBoundingClientRect();
    if(item.left<view.left||item.right>view.right){
      group.scrollBy({left:(item.left+item.right-view.left-view.right)/2,behavior:'instant'});
    }
  });
  // Title changes come from the existing router; filter edits should not steal focus.
  let previous=document.title;
  new MutationObserver(()=>{
    if(document.title===previous)return;
    previous=document.title;
    status.textContent=previous;
    if(!document.querySelector('dialog[open]')&&(document.activeElement===document.body||
      document.activeElement.closest('[hidden]')||!document.getElementById('cover').hidden)){
      main.focus({preventScroll:true});
    }
  }).observe(document.querySelector('title'),{childList:true,subtree:true,characterData:true});
})();
