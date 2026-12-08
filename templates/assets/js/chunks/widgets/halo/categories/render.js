import{n as m}from"../../../rolldown-runtime.js?v=1.0.0&r=f6b4bd94f106";import{c,r as l}from"../author-card/render.js?v=1.0.0&r=f6b4bd94f106";var b=m({renderWidget:()=>_}),f='<span class="icon-[lucide--folder]" aria-hidden="true"></span>',u="/categories";function v(){const e=globalThis.window?.__SKY_THEME_ROUTES__?.categoriesUri;return typeof e=="string"&&e.trim()?e.trim():u}function h(e){return Array.isArray(e)?e.map(r=>String(r||"").trim()).filter(Boolean):String(e||"").split(",").map(r=>r.trim()).filter(Boolean)}function w(e,r,a){if(!r.length)return c(e.categories,a);const i=new Set(r),n=new Map(c(e.categories,1e3).map(t=>[t.key,t]));return r.filter(t=>i.has(t)).map(t=>n.get(t)).filter(Boolean).slice(0,Math.max(a||0,1))}function _({sources:e,escapeHtml:r,mode:a},i){const n=w(e,h((i?.meta&&typeof i.meta=="object"?i.meta:{}).categoryNames),4);if(!n.length)return'<div class="desktop-widget-empty">当前没有可展示的分类。</div>';const t=v(),p=n.map(o=>{const s=o.color||"currentColor",d=o.icon||f,g=s!=="currentColor"?` style="color:${r(s)}"`:"";return l({href:r(o.permalink),app:"explorer-categories",className:"wg-cat-item",disabled:a==="preview",innerHtml:`
        <span class="wg-cat-icon"${g}>${d}</span>
        <span class="wg-cat-label">${r(o.name)}</span>
      `})}).join("");return`
    <div class="wg-cat-obsidian">
      <div class="wg-cat-header">
        <span class="wg-cat-title">
          <span class="icon-[lucide--book-open]" aria-hidden="true"></span>
          分类
        </span>
        ${l({href:r(t),app:"explorer-categories",className:"wg-cat-more",disabled:a==="preview",innerHtml:`
            更多分类
            <span class="icon-[lucide--chevron-right]" aria-hidden="true"></span>
          `})}
      </div>
      <div class="wg-cat-grid">${p}</div>
    </div>`}export{b as t};
