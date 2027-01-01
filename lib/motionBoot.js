// Runs before the first paint. Turns the animated starting states on only when
// motion is wanted, and back off if the script above never starts.
export const motionBoot = `(function(){try{var d=document.documentElement;if(!('IntersectionObserver' in window)||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;d.classList.add('mo-ready');setTimeout(function(){if(!window.__mo)d.classList.remove('mo-ready')},4000)}catch(e){}})()`;
