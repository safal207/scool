(() => {
  'use strict';
  const panel=document.querySelector('[data-share-url]');
  if(!panel)return;
  const data={title:panel.dataset.shareTitle,text:panel.dataset.shareText,url:panel.dataset.shareUrl};
  const text=document.getElementById('share-text');
  const status=document.getElementById('share-status');
  const telegram=document.getElementById('share-telegram');
  async function copy(){
    try{
      if(!navigator.clipboard?.writeText)throw Error('clipboard unavailable');
      await navigator.clipboard.writeText(text.value);
      status.textContent='Приглашение скопировано.';
    }catch{
      text.focus();text.select();
      status.textContent='Выделил приглашение. Скопируй его вручную или отправь через Telegram.';
    }
  }
  document.getElementById('share-copy').addEventListener('click',copy);
  document.getElementById('share-native').addEventListener('click',async()=>{
    if(typeof navigator.share==='function'){
      try{await navigator.share(data);status.textContent='Приглашение передано в меню отправки.';return;}
      catch(e){if(e?.name==='AbortError'){status.textContent='Отправка отменена.';return;}}
    }
    await copy();
  });
})();
