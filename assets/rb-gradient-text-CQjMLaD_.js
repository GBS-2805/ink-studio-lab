import{j as e}from"./WakeSlider-BbiTgkHH.js";/**
 * @license
 * SPDX-License-Identifier: MIT
 *
 * Gradient Text (reactbits.dev, MIT + Commons Clause) — a four-stop gradient
 * drifts through the letters. Self-contained background-clip port.
 */const d=`
@keyframes rb-grad-slide{from{background-position:0% 50%}to{background-position:300% 50%}}
`,s=({text:i="Gradient text",speed:n=3,tint1:t="#8b7ff0",tint2:a="#e78bd6",tint3:r="#7fd8d0"})=>e.jsxs("span",{style:{display:"inline-block",padding:"4px 2px"},children:[e.jsx("style",{children:d}),e.jsx("span",{style:{fontSize:32,fontWeight:800,letterSpacing:"-0.01em",backgroundImage:`linear-gradient(90deg, ${t}, ${a}, ${r}, ${t})`,backgroundSize:"300% 100%",WebkitBackgroundClip:"text",backgroundClip:"text",color:"transparent",animation:`rb-grad-slide ${Math.max(1,n||3)}s linear infinite`,whiteSpace:"pre"},children:i})]});export{s as default};
