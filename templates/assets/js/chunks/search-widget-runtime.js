var _=2e3,g=50,i=null,l=null,s=null,w=new WeakSet,x=new WeakSet,$=/^handleOpenLink\(([$\w]+)\)\{let([$\w]+)=[$\w]+\(\[\1,\.\.\.this\.historyHits\],[`'"]id[`'"]\)\.slice\(0,50\);localStorage\.setItem\([$\w]+,JSON\.stringify\(\2\)\),this\.historyHits=\2,window\.location\.href=\1\.permalink\}$/;function y(t,r){if(!r||x.has(r)||typeof t.close!="function"||typeof r.handleOpenLink!="function"||!Array.isArray(r.historyHits)||!$.test(Function.prototype.toString.call(r.handleOpenLink).replace(/\s+/g,"")))return;x.add(r);const e=r.handleOpenLink;let n=!1;r.addEventListener("keydown",o=>{o.key==="Enter"&&o.composedPath()[0]?.matches?.("input")&&o.preventDefault()},{capture:!0}),r.handleOpenLink=function(o){if(n)return;let a;try{a=new URL(o.permalink,window.location.href)}catch{return e.call(this,o)}const c=window.__SKY_NAVIGATE__;if(typeof c!="function"||!["http:","https:"].includes(a.protocol)||a.origin!==window.location.origin||a.username||a.password||a.pathname===window.location.pathname&&a.search===window.location.search&&a.hash)return e.call(this,o);n=!0;const m=({detail:h})=>{if(h?.toUrl!==a.href)return;document.removeEventListener("sky:visit:start",m);const f=new Set,b=[o,...this.historyHits].filter(d=>f.has(d.id)?!1:(f.add(d.id),!0)).slice(0,50);this.historyHits=b;try{window.localStorage.setItem("halo:search-widgets:history:hits",JSON.stringify(b))}catch(d){console.warn("[theme] Search history could not be saved",d)}t.close()};return document.addEventListener("sky:visit:start",m),Promise.resolve(c(a.href,{sourceEl:r})).catch(h=>(console.warn("[theme] Search navigation failed",h),!1)).finally(()=>{document.removeEventListener("sky:visit:start",m),n=!1})}}function S(t){const r=[];for(const e of t.children)e.inert||e.hidden||(e.matches("button, input, select, textarea, a[href], [tabindex]")&&!e.matches(":disabled")&&e.tabIndex>=0&&e.getClientRects().length&&getComputedStyle(e).visibility==="visible"&&r.push(e),r.push(...S(e.shadowRoot||e)));return r}function E(t){w.has(t)||(w.add(t),t.addEventListener("keydown",r=>{if(r.key!=="Tab"||r.defaultPrevented)return;const e=S(t);if(!e.length)return;const n=e[0],o=e.at(-1),a=r.composedPath().find(c=>e.includes(c));a&&a!==(r.shiftKey?n:o)||(r.preventDefault(),(r.shiftKey?o:n).focus({preventScroll:!0}))}))}function u(t,r,e){if(t.getElementById(r))return;const n=document.createElement("style");n.id=r,n.textContent=e,t.appendChild(n)}function v(t){return`
    ${t} > div:first-of-type,
    ${t} > div:last-of-type {
      background: var(--mac-search-chrome) !important;
      border-color: var(--halo-search-widget-divider-color) !important;
      padding: 12px 14px !important;
    }
    ${t} form {
      height: 50px !important;
      border-radius: 12px !important;
      background: var(--mac-search-input) !important;
      border: 1px solid var(--halo-search-widget-divider-color) !important;
      box-shadow: none !important;
      transition: border-color 120ms ease-out, box-shadow 120ms ease-out !important;
    }
    ${t} form:focus-within {
      border-color: color-mix(in srgb, var(--halo-search-widget-primary-color) 70%, transparent) !important;
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--halo-search-widget-primary-color) 16%, transparent) !important;
    }
    ${t} input {
      font-size: 16px !important;
      letter-spacing: -0.01em !important;
      caret-color: var(--halo-search-widget-primary-color);
    }
    ${t} input::placeholder { color: var(--halo-search-widget-muted-color) !important; }
    ${t} li[data-index] {
      border: 1px solid transparent !important;
      border-radius: 9px !important;
      background: transparent !important;
      box-shadow: none !important;
      transition: background-color 100ms ease-out, border-color 100ms ease-out !important;
    }
    @media (hover: hover) and (pointer: fine) {
      ${t} li[data-index]:hover {
        background: var(--halo-search-widget-hit-bg-color) !important;
      }
    }
    ${t} li[data-index][class*='!bg-primary'] {
      background: var(--halo-search-widget-primary-color) !important;
      color: var(--theme-accent-contrast, #fff) !important;
    }
    ${t} li[data-index][class*='!bg-primary'] :is(h2, p, span, mark) {
      color: var(--theme-accent-contrast, #fff) !important;
    }
    ${t} li[data-index]:focus-visible {
      outline: 2px solid var(--halo-search-widget-primary-color);
      outline-offset: -2px;
    }
    ${t} kbd {
      min-width: 23px !important;
      min-height: 22px !important;
      padding: 2px 5px !important;
      border-radius: 5px !important;
      background: var(--mac-search-input) !important;
      border-color: var(--halo-search-widget-kbd-border-color) !important;
      box-shadow: 0 1px 0 var(--halo-search-widget-divider-color) !important;
      font-size: 11px !important;
    }
    @media (max-width: 600px) {
      ${t} > div:last-of-type { gap: 10px; justify-content: center; }
      ${t} > div:last-of-type > div { margin-inline: 0 !important; }
    }
    @media (prefers-reduced-motion: reduce) {
      ${t} form, ${t} li[data-index] { transition: none !important; }
    }
  `}function T(t){const r=t?.shadowRoot;if(!r)return!1;E(r),u(r,"mac-search-style",`
    :host {
      --mac-search-chrome: rgba(248, 248, 250, 0.82);
      --mac-search-input: rgba(255, 255, 255, 0.68);
      color-scheme: light;
    }
    :host-context(.dark), :host-context([data-color-scheme='dark']) {
      --mac-search-chrome: rgba(34, 34, 36, 0.84);
      --mac-search-input: rgba(255, 255, 255, 0.055);
      color-scheme: dark;
    }
    .modal__wrapper {
      align-items: flex-start !important;
      justify-content: center !important;
      padding: clamp(54px, 12vh, 120px) 16px max(16px, env(safe-area-inset-bottom)) !important;
      box-sizing: border-box;
    }
    .modal__layer { background: transparent !important; backdrop-filter: none !important; }
    .modal__content {
      width: min(640px, calc(100vw - 32px)) !important;
      max-width: 640px !important;
      max-height: min(78dvh, 760px) !important;
      border-radius: 18px !important;
      border: 1px solid rgba(255, 255, 255, 0.48) !important;
      background: rgba(248, 248, 250, 0.88) !important;
      box-shadow: 0 24px 64px rgba(15, 23, 42, 0.22), 0 4px 14px rgba(15, 23, 42, 0.1) !important;
      backdrop-filter: blur(28px) saturate(160%) !important;
      -webkit-backdrop-filter: blur(28px) saturate(160%) !important;
      transform-origin: center top;
      animation: mac-search-enter 160ms cubic-bezier(0.16, 1, 0.3, 1) both !important;
    }
    :host-context(.dark) .modal__content,
    :host-context([data-color-scheme='dark']) .modal__content {
      border-color: rgba(255, 255, 255, 0.13) !important;
      background: rgba(30, 30, 32, 0.9) !important;
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.4), 0 4px 14px rgba(0, 0, 0, 0.18) !important;
    }
    @keyframes mac-search-enter {
      from { opacity: 0; transform: translateY(-4px) scale(0.985); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    @media (prefers-reduced-motion: reduce) {
      .modal__content { animation: none !important; }
    }
  `);const e=r.querySelector("search-form");return e?e.shadowRoot?(y(t,e),u(e.shadowRoot,"mac-search-form-style",v(":host")),!0):!1:r.querySelector("form")?(y(t,t),u(r,"mac-search-form-style",v(".modal__content")),!0):!1}function k(){i?.disconnect(),i=null,s!==null&&(window.clearTimeout(s),s=null),l!==null&&(window.clearTimeout(l),l=null)}function p(){const t=Array.from(document.querySelectorAll("search-modal"));if(!t.length)return!1;let r=!0;return t.forEach(e=>{T(e)||(r=!1)}),r&&k(),r}function R(t){return typeof window.SearchWidget?.open=="function"?(O(),window.SearchWidget.open(t),window.requestAnimationFrame(()=>{window.setTimeout(()=>{p()},0)}),!0):!1}function O(){if(p()||i)return;i=new MutationObserver(()=>{p()}),i.observe(document.documentElement,{childList:!0,subtree:!0}),l=window.setTimeout(()=>{k()},_);const t=()=>{s=null,!(!i||p())&&(s=window.setTimeout(t,g))};s=window.setTimeout(t,g)}export{O as observeSearchWidget,R as openSearchWidget};
