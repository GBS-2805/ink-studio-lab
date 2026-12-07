import{a as y}from"./chunk-EQ23JN7F.js";import{b as T}from"./chunk-MCH36BLX.js";import{Yb as w,fb as x}from"./chunk-JPB3ORZR.js";import{d as f}from"./chunk-NDMSZHVF.js";import{l as h}from"./chunk-SFJFS2MU.js";import{e as g}from"./chunk-AN4M2NAZ.js";import{a as v}from"./chunk-GJFZVO6M.js";import{a as b}from"./chunk-S6HXNMMG.js";import{a as R}from"./chunk-JWLVKNQW.js";import{c as p}from"./chunk-VIERP3VT.js";var n=p(R());var a=p(b()),C={switchToLight:"Switch to light mode",switchToDark:"Switch to dark mode"},k="beui-theme-toggle-vt",S="cubic-bezier(0.4, 0, 0.2, 1)",E=`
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
  animation: beui-circle-reveal 700ms ${S};
}
html[data-beui-vt="circle-blur"]::view-transition-new(root) {
  mix-blend-mode: normal;
  animation: beui-circle-blur-reveal 700ms ${S};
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
  animation: beui-blinds-reveal 700ms ${g};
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
`,V={"top-left":"inset(0 100% 100% 0)","top-right":"inset(0 0 100% 100%)","bottom-left":"inset(100% 100% 0 0)","bottom-right":"inset(100% 0 0 100%)",center:"inset(50% 50% 50% 50%)","bottom-up":"inset(100% 0 0 0)"},M={"top-left":"0% 0%","top-right":"100% 0%","bottom-left":"0% 100%","bottom-right":"100% 100%",center:"50% 50%","bottom-up":"50% 100%"};function _({variant:r="rectangle",start:s="bottom-up"}={}){let{setTheme:l,resolvedTheme:t}=y(),c=h()??!1,[m,d]=(0,n.useState)(!1);(0,n.useEffect)(()=>d(!0),[]),(0,n.useEffect)(()=>{if(document.getElementById(k))return;let e=document.createElement("style");e.id=k,e.textContent=E,document.head.appendChild(e)},[]);let i=m&&t==="dark";return{isDark:i,mounted:m,toggle:()=>{let e=i?"light":"dark";if(c||!("startViewTransition"in document)){l(e);return}let o=document.documentElement;r==="rectangle"?(o.style.setProperty("--beui-vt-from",V[s]),o.dataset.beuiVt="rect"):r==="blinds"?o.dataset.beuiVt="blinds":(o.style.setProperty("--beui-vt-origin",M[s]),o.dataset.beuiVt=r),document.startViewTransition(()=>l(e)).finished.finally(()=>{delete o.dataset.beuiVt})}}}function $({variant:r="rectangle",start:s="bottom-up",className:l,iconClassName:t,labels:c,...m}){let d=f("themeToggle",C,c),{isDark:i,mounted:u,toggle:e}=_({variant:r,start:s});return(0,a.jsx)("button",{type:"button","aria-label":d(u&&i?"switchToLight":"switchToDark"),onClick:e,className:v("flex items-center justify-center",l),...m,children:u?(0,a.jsx)(T,{value:i?"dark":"light",animation:"blur",className:t,children:i?(0,a.jsx)(w,{className:t}):(0,a.jsx)(x,{className:t})}):(0,a.jsx)("span",{className:t,"aria-hidden":"true"})})}export{C as a,_ as b,$ as c};
