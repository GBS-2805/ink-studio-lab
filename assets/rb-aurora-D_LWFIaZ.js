import{j as t}from"./WakeSlider-BbiTgkHH.js";/**
 * @license
 * SPDX-License-Identifier: MIT
 *
 * Aurora (reactbits.dev, MIT + Commons Clause) — blurred colour fields drift
 * and breathe behind a dark base. Self-contained CSS port.
 */const f=`
@keyframes rb-aur-1{from{transform:translate(-12%,-8%) scale(1)}to{transform:translate(18%,12%) scale(1.35)}}
@keyframes rb-aur-2{from{transform:translate(10%,-4%) scale(1.2)}to{transform:translate(-16%,14%) scale(.9)}}
@keyframes rb-aur-3{from{transform:translate(-6%,18%) scale(.95)}to{transform:translate(12%,-10%) scale(1.3)}}
`,b=({pace:a=9,tint1:e="#8b7ff0",tint2:s="#e78bd6",tint3:o="#7fd8d0"})=>{const n=Math.max(3,a||9),r=(i,l,d)=>t.jsx("div",{style:{position:"absolute",width:240,height:170,borderRadius:"50%",filter:"blur(34px)",opacity:.8,background:`radial-gradient(closest-side, ${i}, transparent 70%)`,animation:`${l} ${n}s ease-in-out infinite alternate`,...d}});return t.jsxs("div",{style:{width:320,height:220,position:"relative",overflow:"hidden",borderRadius:14,background:"radial-gradient(130% 130% at 50% 0%, #1a1721 0%, #0e0d12 65%)"},children:[t.jsx("style",{children:f}),r(e,"rb-aur-1",{left:-50,top:-40}),r(s,"rb-aur-2",{right:-60,top:-20}),r(o,"rb-aur-3",{left:30,bottom:-70})]})};export{b as default};
