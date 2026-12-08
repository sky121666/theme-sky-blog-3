import{n as l}from"../rolldown-runtime.js?v=1.0.0&r=d78e85cad958";var d=l({mountDevMotionTuningPanel:()=>p});function p(){if(typeof document>"u")return null;const i=document.getElementById("sky-dev-motion-panel");if(i)return i.remove(),null;const t=document.createElement("aside");t.id="sky-dev-motion-panel",t.className="surface-liquid-glass",t.setAttribute("aria-label","macOS 27 材质与物理调参器"),t.style.cssText="position:fixed;right:16px;bottom:96px;z-index:9999;width:280px;padding:14px;border-radius:12px;font-size:12px;color:var(--sky-canvas-ink);display:grid;gap:10px;";const e=document.documentElement.style,s=Math.round((Number(e.getPropertyValue("--sky-glass-clarity"))||.5)*100),o=Number.parseInt(e.getPropertyValue("--duration-spring")||"420",10)||420;return t.innerHTML=`
    <div style="display:flex;justify-content:space-between;align-items:center;font-weight:600">
      <span>macOS 27 实时调参器</span>
      <button type="button" data-dev-close style="cursor:pointer;opacity:.7">✕</button>
    </div>
    <label style="display:grid;gap:4px">
      <span>液态玻璃透明度 (<b data-clarity-val>${s}%</b>)</span>
      <input type="range" min="0" max="100" value="${s}" data-clarity-input />
    </label>
    <label style="display:grid;gap:4px">
      <span>弹簧周期 (<b data-spring-val>${o}ms</b>)</span>
      <input type="range" min="160" max="800" step="10" value="${o}" data-spring-input />
    </label>
    <button type="button" class="sky-btn" data-copy-tokens>复制 CSS 变量</button>
  `,t.querySelector("[data-dev-close]")?.addEventListener("click",()=>t.remove()),t.querySelector("[data-clarity-input]")?.addEventListener("input",n=>{const a=Number(n.target.value);e.setProperty("--sky-glass-clarity",String((a/100).toFixed(2)));const r=t.querySelector("[data-clarity-val]");r&&(r.textContent=`${a}%`)}),t.querySelector("[data-spring-input]")?.addEventListener("input",n=>{const a=Number(n.target.value);e.setProperty("--duration-spring",`${a}ms`);const r=t.querySelector("[data-spring-val]");r&&(r.textContent=`${a}ms`)}),t.querySelector("[data-copy-tokens]")?.addEventListener("click",()=>{const n=`--sky-glass-clarity: ${e.getPropertyValue("--sky-glass-clarity")||"0.5"}; --duration-spring: ${e.getPropertyValue("--duration-spring")||"420ms"};`;navigator.clipboard?.writeText?.(n)}),document.body.appendChild(t),t}export{d as t};
