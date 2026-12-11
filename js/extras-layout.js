(() => {
 const sidebar=document.getElementById('sidebar'),toggle=document.getElementById('menuToggle');
 function close(){sidebar.classList.remove('open');toggle.setAttribute('aria-expanded','false');}
 toggle.addEventListener('click',()=>toggle.setAttribute('aria-expanded',String(sidebar.classList.toggle('open'))));
 document.addEventListener('click',e=>{if(!sidebar.contains(e.target)&&!toggle.contains(e.target))close();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
})();
