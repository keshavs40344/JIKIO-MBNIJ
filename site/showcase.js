'use strict';
function mountSampleReel(host,images,lines){
  const play=document.createElement('button');
  play.type='button';play.className='sample-reel-play';play.textContent='▶  Play sample lookbook · 9 sec';
  const stage=document.createElement('div');stage.className='sample-reel';stage.hidden=true;
  const picture=document.createElement('img'),caption=document.createElement('span');
  picture.alt='';stage.append(picture,caption);host.replaceChildren(play,stage);
  let timer=null,index=0;
  const stop=()=>{clearInterval(timer);timer=null;};
  function frame(){
    if(!host.isConnected||!host.contains(stage)||index===3){
      stop();play.textContent='↻  Replay lookbook';index=0;return;
    }
    picture.src=images[index%images.length];
    caption.textContent='0'+(index+1)+' / 03    ·    DEMO\n'+lines[index];
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)caption.animate([{opacity:0},{opacity:1}],{duration:400});
    index++;
  }
  play.onclick=()=>{
    if(timer){stop();play.textContent='▶  Continue lookbook';return;}
    stage.hidden=false;play.textContent='Ⅱ  Pause lookbook';
    if(!index)frame();
    timer=setInterval(frame,3000);
  };
}
