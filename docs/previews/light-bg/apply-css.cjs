const {chromium}=require('playwright');const V=require('./pat.json');
const css=v=>{const a=v.a||.55,G=o=>`rgba(${v.g},${o})`;return `
html.theme-light, html.theme-light body, html.theme-light .site-shell{background:${v.bg}!important}
html.theme-light body::before{content:'';position:fixed;inset:0;z-index:0;background:${v.im} center/${v.im.length>9000||/5|6/.test(v.n)?'cover':'auto'};pointer-events:none}
html.theme-light .site-shell{background:none!important;position:relative;z-index:1}
#nuxt-devtools-container,nuxt-devtools-frame,.lang-hint{display:none!important}
.category-bar,.bottom-nav{background:${G(.72)}!important;border:1px solid ${v.ln}!important;backdrop-filter:blur(10px) saturate(1.1)}
.bottom-nav{background:${G(.9)}!important}
.category:not(.active),.bottom-nav-item:not(.router-link-exact-active){background:${G(.75)}!important;border-color:${v.ln}!important;color:${v.ink}!important}
.search-box input{background-color:${G(.85)}!important;color:${v.ink}!important}
.panel{background:${G(a*.75)}!important;border:1px solid ${v.ln}!important;backdrop-filter:blur(5px);box-shadow:inset 0 1px 0 rgba(255,255,255,.7),0 4px 16px rgba(40,30,10,.10)!important}
.panel-head{background:${G(.5)}!important;border-bottom:1px solid ${v.ln}!important}
.panel-head h2{background:none!important;color:${v.ink}!important;-webkit-text-fill-color:${v.ink}!important}
.panel-body{background:none!important}.panel-body::before,.panel-body::after{display:none!important}
.game-row{background:${G(a+.2)}!important;border:1px solid ${v.ln}!important;box-shadow:inset 0 1px 0 rgba(255,255,255,.8)!important}
.game-row strong,.version-name{color:${v.ink}!important}.game-row small{color:${v.mid}!important}
.panel-footer{background:${G(.35)}!important;border-top:1px solid ${v.ln}!important}`};
(async()=>{const b=await chromium.launch();
const c=await b.newContext({viewport:{width:390,height:780},deviceScaleFactor:2,isMobile:true,hasTouch:true});
await c.addInitScript(()=>{localStorage['mmotop-theme']='light'});
const p=await c.newPage();await p.goto('http://localhost:3000/ru/',{waitUntil:'load'});await p.waitForTimeout(3500);
const s=await p.addStyleTag({content:'x{}'});
for(const v of V){await s.evaluate((e,t)=>e.textContent=t,css(v));await p.waitForTimeout(700);await p.screenshot({path:`nl${v.n}.png`})}
await b.close()})()
