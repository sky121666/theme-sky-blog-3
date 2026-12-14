import{n as h,r as y}from"../../halo/author-card/render.js?v=1.0.0-rc.3&r=874573eaee5b";function l(n){return String(n||"").replace(/<[^>]*>/g,"").replace(/\s+/g," ").trim()}function b(n,r){const s=a=>a.replace(/[.。!！?？…]+$/g,"").trimEnd().toLowerCase(),i=s(r),t=s(n);return i===t?!0:/(?:\.{3}|…)$/.test(r)&&i.length>=8&&t.startsWith(i)}function v(n){const r=l(n?.title),s=l(n?.summary),i=r||s;return{title:i,description:s&&!b(s,i)?s:"",author:l(n?.author),logo:String(n?.authorLogo||"").trim(),href:String(n?.url||"").trim(),publishedAt:n?.publishedAt}}function c(n,r,s="wg-friends-avatar"){if(!n.author)return"";const i=String.fromCodePoint(n.author.codePointAt(0));return n.logo?`
      <span class="${s}" data-fallback-initial="${r(i)}">
        <img src="${r(n.logo)}" alt="" loading="lazy" decoding="async" fetchpriority="low">
      </span>
    `:`
    <span class="${s} is-fallback">
      <span>${r(i)}</span>
    </span>
  `}function u(n){const r=n.publishedAt?new Date(n.publishedAt):null;if(!r||Number.isNaN(r.getTime()))return"";const s=i=>String(i).padStart(2,"0");return`<time datetime="${r.toISOString()}">${s(r.getMonth()+1)}.${s(r.getDate())}</time>`}function k({title:n,author:r}){return n.startsWith(r)&&/^(?:$|\s*[:：]|\s+对[《「])/.test(n.slice(r.length))}function A(n,r){if(!n.author)return"";const s=k(n)?"":`<b>${r(n.author)}</b>`;return`
    <span class="wg-friends-author">
      ${c(n,r)}
      ${s}
    </span>
  `}function $(n,r,s){const i=A(r,s),t=u(r);if(!i&&!t)return"";const a=t?`<span class="wg-friends-date">${t}</span>`:"";return`<span class="${n}${i?"":" is-date-only"}">${i}${a}</span>`}function g(n,r,s=0){return n?.logo?`
    <img
      class="wg-friends-bg"
      data-bg-index="${s}"
      data-bg-fallback="true"
      src="${r(n.logo)}"
      alt=""
      loading="lazy"
      decoding="async"
      fetchpriority="low"
    >
  `:`<span class="wg-friends-bg is-fallback" data-bg-index="${s}"></span>`}function o({item:n,className:r,escapeHtml:s,mode:i,innerHtml:t}){return!n.href||i==="preview"?`<span class="${r}">${t}</span>`:h({href:s(n.href),className:r,attrs:`aria-label="${s(`打开 ${n.title}`)}"`,innerHtml:t})}function m({item:n,escapeHtml:r,mode:s,index:i}){return o({item:n,escapeHtml:r,mode:s,className:"wg-friends-item",innerHtml:`
      <span class="wg-friends-item-hit" data-bg-index="${i}">
        ${c(n,r,"wg-friends-avatar is-square")}
        <span class="wg-friends-copy">
          <span class="wg-friends-title">${r(n.title)}</span>
          ${n.description?`<span class="wg-friends-description">${r(n.description)}</span>`:""}
        </span>
        ${u(n)}
      </span>
    `})}function S({item:n,escapeHtml:r,mode:s}){const i=u(n),t=c(n,r),a=i||t?`<span class="wg-friends-small-foot">${i}${t}</span>`:"";return o({item:n,escapeHtml:r,mode:s,className:"wg-friends wg-friends--small",innerHtml:`
      ${g(n,r)}
      <span class="wg-friends-overlay"></span>
      <span class="wg-friends-small-content">
        <span class="wg-friends-small-title">${r(n.title)}</span>
        ${a}
      </span>
    `})}function F({items:n,escapeHtml:r,mode:s}){const i=n[0];return o({item:i,escapeHtml:r,mode:s,className:"wg-friends wg-friends--medium",innerHtml:`
      ${g(i,r)}
      <span class="wg-friends-overlay"></span>
      <span class="wg-friends-copy">
        <span class="wg-friends-medium-main">
          <strong>${r(i.title)}</strong>
          ${i.description?`<span>${r(i.description)}</span>`:""}
        </span>
        ${$("wg-friends-medium-foot",i,r)}
      </span>
    `})}function L(){return y({href:"/links?view=friends",app:"links",className:"wg-friends-more",attrs:'aria-label="打开朋友圈"',innerHtml:`
      <span>打开</span>
      <span class="icon-[lucide--chevron-right]" aria-hidden="true"></span>
    `})}function f({mode:n,installed:r,hydrated:s=!0}){return`
    <div class="wg-friends wg-friends--empty">
      <span class="wg-friends-empty-icon">
        <span class="icon-[lucide--rss]" aria-hidden="true"></span>
      </span>
      <strong>${r?s?"暂无朋友圈动态":"朋友圈动态待同步":"朋友圈暂不可用"}</strong>
      ${n==="preview"&&!r?"<p>请启用链接管理插件</p>":""}
      ${r&&n!=="preview"?L():""}
    </div>
  `}function x({items:n,escapeHtml:r,mode:s}){const i=n[0],t=n.slice(1);return`
    <div class="wg-friends wg-friends--large${t.length?"":" is-solo"}">
      ${n.map((a,d)=>g(a,r,d)).join("")}
      <span class="wg-friends-overlay"></span>
      ${o({item:i,escapeHtml:r,mode:s,className:"wg-friends-feature",innerHtml:`
          <span class="wg-friends-feature-main">
            <strong>${r(i.title)}</strong>
            ${i.description?`<span>${r(i.description)}</span>`:""}
          </span>
          ${$("wg-friends-feature-copy",i,r)}
        `})}
      ${t.length?`
        <span class="wg-friends-divider"></span>
        <span class="wg-friends-list" aria-label="${r("最近朋友圈动态")}">
          ${t.map((a,d)=>m({item:a,escapeHtml:r,mode:s,index:d+1})).join("")}
        </span>
      `:""}
    </div>
  `}function N({sources:n,escapeHtml:r,mode:s},i){if(!n.friendsAvailable)return f({mode:s,installed:!1});if(!n.hydrated)return f({mode:s,installed:!0,hydrated:!1});const t=i?.size||"medium",a=t==="large"?4:1,d=Array.isArray(n.recentFriends)?n.recentFriends:Array.isArray(n.recentFriends?.items)?n.recentFriends.items:[],e=[];for(const w of d){const p=v(w);if(p.title&&e.push(p),e.length===a)break}return e.length?t==="large"?x({items:e,escapeHtml:r,mode:s}):t==="small"?S({item:e[0],escapeHtml:r,mode:s}):F({items:e,escapeHtml:r,mode:s}):f({mode:s,installed:!0})}export{N as renderWidget};
