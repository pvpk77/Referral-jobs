/** Runs before the page paints (root layout), so a saved dashboard theme shows from the first frame instead of flashing green. */
export const THEME_BOOT = `try{var t=localStorage.getItem('rj:theme');if((t==='purple'||t==='blue')&&/^\\/(creator|brand|admin)(\\/|$)/.test(location.pathname))document.documentElement.dataset.theme=t}catch(e){}`;
