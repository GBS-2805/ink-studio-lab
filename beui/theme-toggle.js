import{b as P}from"./chunk-S2S36EXH.js";import{c as A}from"./chunk-MQDKBLNQ.js";import{Wb as C,fb as S}from"./chunk-ZPGNFED3.js";import{e as R}from"./chunk-AN4M2NAZ.js";import{l as E}from"./chunk-WNS3QC3C.js";import"./chunk-AXSKGGUS.js";import"./chunk-YDYB6U2W.js";import"./chunk-6WQKYZOE.js";import{b as B,c as V}from"./chunk-SX3LT646.js";import{a as k,b as p}from"./chunk-BWK6SBOP.js";import{c}from"./chunk-GINGPXMU.js";var O=c(B());var t=c(k(),1),F=(e,s,d,n,u,r,h,l)=>{let m=document.documentElement,i=["light","dark"];function a(o){(Array.isArray(e)?e:[e]).forEach(v=>{let w=v==="class",$=w&&r?u.map(x=>r[x]||x):u;w?(m.classList.remove(...$),m.classList.add(r&&r[o]?r[o]:o)):m.setAttribute(v,o)}),T(o)}function T(o){l&&i.includes(o)&&(m.style.colorScheme=o)}function W(){return window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}if(n)a(n);else try{let o=localStorage.getItem(s)||d,v=h&&o==="system"?W():o;a(v)}catch{}};var H=t.createContext(void 0),K={setTheme:e=>{},themes:[]},I=()=>{var e;return(e=t.useContext(H))!=null?e:K};var X=t.memo(({forcedTheme:e,storageKey:s,attribute:d,enableSystem:n,enableColorScheme:u,defaultTheme:r,value:h,themes:l,nonce:m,scriptProps:i})=>{let a=JSON.stringify([d,s,r,e,l,h,n,u]).slice(1,-1);return t.createElement("script",{...i,suppressHydrationWarning:!0,nonce:typeof window>"u"?m:"",dangerouslySetInnerHTML:{__html:`(${F.toString()})(${a})`}})});var f=c(k());var b=c(p()),J={switchToLight:"Switch to light mode",switchToDark:"Switch to dark mode"},L="beui-theme-toggle-vt",M="cubic-bezier(0.4, 0, 0.2, 1)",U=`
html[data-beui-vt="rect"]::view-transition-old(root) {
  animation: none;
  mix-blend-mode: normal;
}
html[data-beui-vt="rect"]::view-transition-new(root) {
  mix-blend-mode: normal;
  animation: beui-rect-reveal 400ms ease-out;
}
html[data-beui-vt="circle"]::view-transition-old(root),
html[data-beui-vt="circle-blur"]::view-transition-old(root) {
  animation: none;
  mix-blend-mode: normal;
}
html[data-beui-vt="circle"]::view-transition-new(root) {
  mix-blend-mode: normal;
  animation: beui-circle-reveal 700ms ${M};
}
html[data-beui-vt="circle-blur"]::view-transition-new(root) {
  mix-blend-mode: normal;
  animation: beui-circle-blur-reveal 700ms ${M};
}
html[data-beui-vt="blinds"]::view-transition-old(root) {
  animation: none;
  mix-blend-mode: normal;
}
/* Slats: a masked band widens inside every 72px tile, so the new theme opens
   across the page like a shutter. The band edge has to be a registered custom
   property - mask-image itself is not animatable, but it re-resolves every
   frame the property ticks. mask-size fixes the tile at 72px rather than
   letting a repeating gradient's last stop define it, which is what keeps the
   20px soft edge from dragging the tile wider than the slat and leaving a
   feathered gap that never closes; it also means both ends land clean, fully
   transparent at -20px and fully opaque at 72px. Falling back to no mask
   (unregistered property, so the var is invalid) reveals the page in one
   step. */
@property --beui-vt-slat {
  syntax: "<length>";
  inherits: false;
  initial-value: 72px;
}
html[data-beui-vt="blinds"]::view-transition-new(root) {
  mix-blend-mode: normal;
  mask-image: linear-gradient(
    90deg,
    #000 0 var(--beui-vt-slat),
    transparent calc(var(--beui-vt-slat) + 20px)
  );
  mask-size: 72px 100%;
  mask-repeat: repeat;
  animation: beui-blinds-reveal 700ms ${R};
}
@keyframes beui-rect-reveal {
  from { clip-path: var(--beui-vt-from, inset(100% 0 0 0)); }
  to   { clip-path: inset(0 0 0 0); }
}
@keyframes beui-circle-reveal {
  from { clip-path: circle(0% at var(--beui-vt-origin, 50% 100%)); }
  to   { clip-path: circle(150% at var(--beui-vt-origin, 50% 100%)); }
}
@keyframes beui-circle-blur-reveal {
  from { clip-path: circle(0% at var(--beui-vt-origin, 50% 100%)); filter: blur(8px); }
  to   { clip-path: circle(150% at var(--beui-vt-origin, 50% 100%)); filter: blur(0px); }
}
@keyframes beui-blinds-reveal {
  from { --beui-vt-slat: -20px; }
  to   { --beui-vt-slat: 72px; }
}
`,j={"top-left":"inset(0 100% 100% 0)","top-right":"inset(0 0 100% 100%)","bottom-left":"inset(100% 100% 0 0)","bottom-right":"inset(100% 0 0 100%)",center:"inset(50% 50% 50% 50%)","bottom-up":"inset(100% 0 0 0)"},q={"top-left":"0% 0%","top-right":"100% 0%","bottom-left":"0% 100%","bottom-right":"100% 100%",center:"50% 50%","bottom-up":"50% 100%"};function G({variant:e="rectangle",start:s="bottom-up"}={}){let{setTheme:d,resolvedTheme:n}=I(),u=E()??!1,[r,h]=(0,f.useState)(!1);(0,f.useEffect)(()=>h(!0),[]),(0,f.useEffect)(()=>{if(document.getElementById(L))return;let i=document.createElement("style");i.id=L,i.textContent=U,document.head.appendChild(i)},[]);let l=r&&n==="dark";return{isDark:l,mounted:r,toggle:()=>{let i=l?"light":"dark";if(u||!("startViewTransition"in document)){d(i);return}let a=document.documentElement;e==="rectangle"?(a.style.setProperty("--beui-vt-from",j[s]),a.dataset.beuiVt="rect"):e==="blinds"?a.dataset.beuiVt="blinds":(a.style.setProperty("--beui-vt-origin",q[s]),a.dataset.beuiVt=e),document.startViewTransition(()=>d(i)).finished.finally(()=>{delete a.dataset.beuiVt})}}}function N({variant:e="rectangle",start:s="bottom-up",className:d,iconClassName:n,labels:u,...r}){let h=A("themeToggle",J,u),{isDark:l,mounted:m,toggle:i}=G({variant:e,start:s});return(0,b.jsx)("button",{type:"button","aria-label":h(m&&l?"switchToLight":"switchToDark"),onClick:i,className:V("flex items-center justify-center",d),...r,children:m?(0,b.jsx)(P,{value:l?"dark":"light",animation:"blur",className:n,children:l?(0,b.jsx)(C,{className:n}):(0,b.jsx)(S,{className:n})}):(0,b.jsx)("span",{className:n,"aria-hidden":"true"})})}var g=c(p()),Q=[{variant:"rectangle",label:"Rectangle"},{variant:"circle",label:"Circle"},{variant:"circle-blur",label:"Circle blur"},{variant:"blinds",label:"Blinds"}];function _(){return(0,g.jsx)("div",{className:"flex h-full w-full items-center justify-center gap-5",children:Q.map(({variant:e,label:s})=>(0,g.jsxs)("div",{className:"flex flex-col items-center gap-2",children:[(0,g.jsx)(N,{variant:e,start:"bottom-up",className:"rounded-full border border-border bg-background p-2.5",iconClassName:"h-5 w-5"}),(0,g.jsx)("span",{className:"text-[11px] text-muted-foreground",children:s})]},e))})}var z=c(p()),Y=document.getElementById("root"),y=document.createElement("div");y.style.cssText="width:100%;min-height:240px;padding:28px;box-sizing:border-box;display:flex;align-items:center;justify-content:center";var D=document.createElement("div");y.appendChild(D);Y.appendChild(y);(0,O.createRoot)(D).render((0,z.jsx)(_,{}));
