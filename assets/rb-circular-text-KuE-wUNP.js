import{j as e}from"./WakeSlider-BJsD2Vhc.js";/**
 * @license
 * SPDX-License-Identifier: MIT
 *
 * Circular Text (reactbits.dev, MIT + Commons Clause) — a phrase rides a ring
 * forever. Self-contained SVG textPath port.
 */const a=`
@keyframes rb-circ-spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
`,c=({text:t="INK STUDIO",spin:i=14,ink:r="#17181A"})=>{const s=`${(t||"INK STUDIO").toUpperCase()} · `;return e.jsxs("span",{style:{display:"inline-block",padding:6},children:[e.jsx("style",{children:a}),e.jsxs("svg",{width:170,height:170,viewBox:"0 0 170 170",style:{display:"block"},children:[e.jsx("defs",{children:e.jsx("path",{id:"rb-circ-path",d:"M85,85 m-64,0 a64,64 0 1,1 128,0 a64,64 0 1,1 -128,0"})}),e.jsx("g",{style:{transformOrigin:"85px 85px",animation:`rb-circ-spin ${Math.max(4,i||14)}s linear infinite`},children:e.jsx("text",{fontSize:14,fontWeight:700,letterSpacing:2.5,fill:r,children:e.jsx("textPath",{href:"#rb-circ-path",children:s.repeat(5).slice(0,120)})})}),e.jsx("circle",{cx:85,cy:85,r:7,fill:r})]})]})};export{c as default};
