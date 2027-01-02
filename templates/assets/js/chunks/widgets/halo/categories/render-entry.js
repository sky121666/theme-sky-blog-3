import{c as s,r as c}from"../author-card/render.js?v=1.1.8&r=85e1f175fbef";var m='<span class="icon-[lucide--folder]" aria-hidden="true"></span>',u="/categories";function f(){const e=globalThis.window?.__SKY_THEME_ROUTES__?.categoriesUri;return typeof e=="string"&&e.trim()?e.trim():u}function v(e){return Array.isArray(e)?e.map(r=>String(r||"").trim()).filter(Boolean):String(e||"").split(",").map(r=>r.trim()).filter(Boolean)}function h(e,r,i){if(!r.length)return s(e.categories,i);const t=new Map(s(e.categories,1e3).map(a=>[a.key,a]));return r.map(a=>t.get(a)).filter(Boolean).slice(0,Math.max(i||0,1))}function C({sources:e,escapeHtml:r,mode:i},t){const a=h(e,v((t?.meta&&typeof t.meta=="object"?t.meta:{}).categoryNames),4);if(!a.length)return'<div class="desktop-widget-empty">当前没有可展示的分类。</div>';const l=f(),g=a.map(n=>{const o=n.color||"currentColor",p=n.icon||m,d=o!=="currentColor"?` style="color:${r(o)}"`:"";return c({href:r(n.permalink),app:"explorer-categories",className:"wg-cat-item",disabled:i==="preview",innerHtml:`
        <span class="wg-cat-icon"${d}>${p}</span>
        <span class="wg-cat-label">${r(n.name)}</span>
      `})}).join("");return`
    <div class="wg-cat-obsidian">
      <div class="wg-cat-header">
        <span class="wg-cat-title">
          <span class="icon-[lucide--book-open]" aria-hidden="true"></span>
          分类
        </span>
        ${c({href:r(l),app:"explorer-categories",className:"wg-cat-more",disabled:i==="preview",innerHtml:`
            更多分类
            <span class="icon-[lucide--chevron-right]" aria-hidden="true"></span>
          `})}
      </div>
      <div class="wg-cat-grid">${g}</div>
    </div>`}export{C as renderWidget};
