import{n as c,r as $}from"../../halo/author-card/render.js?v=1.0.0&r=e770d09b7693";function f(r,n=""){return String(r||n||"").replace(/<[^>]*>/g,"").replace(/\s+/g," ").trim()}function w(r){const n=r?new Date(r):null;if(!n||Number.isNaN(n.getTime()))return"";const s=i=>String(i).padStart(2,"0");return`${s(n.getMonth()+1)}.${s(n.getDate())}`}function h(r){const n=f(r?.title,r?.summary||"新的友链动态"),s=f(r?.author,r?.linkName||"友链");return{key:r?.id||`${r?.linkName||s||n}`,title:n,description:f(r?.summary,""),author:s,logo:String(r?.authorLogo||"").trim(),href:String(r?.url||"").trim(),authorUrl:String(r?.authorUrl||"").trim(),linkName:String(r?.linkName||"").trim(),time:w(r?.publishedAt)}}function l(r,n,s="wg-friends-avatar"){const i=(r.author||"友").slice(0,1)||"友";return r.logo?`
      <span class="${s}" data-fallback-initial="${n(i)}">
        <img src="${n(r.logo)}" alt="" loading="lazy" decoding="async" fetchpriority="low">
      </span>
    `:`
    <span class="${s} is-fallback">
      <span>${n(i)}</span>
    </span>
  `}function p(r,n,s=0){return r?.logo?`
    <img
      class="wg-friends-bg"
      data-bg-index="${s}"
      data-bg-fallback="true"
      src="${n(r.logo)}"
      alt=""
      loading="lazy"
      decoding="async"
      fetchpriority="low"
    >
  `:`<span class="wg-friends-bg is-fallback" data-bg-index="${s}"></span>`}function g({item:r,className:n,escapeHtml:s,mode:i,innerHtml:a}){return!r.href||i==="preview"?`<span class="${n}">${a}</span>`:c({href:s(r.href),className:n,attrs:`aria-label="${s(`打开 ${r.title}`)}"`,innerHtml:a})}function m({item:r,escapeHtml:n,mode:s,index:i}){return g({item:r,escapeHtml:n,mode:s,className:"wg-friends-item",innerHtml:`
      <span class="wg-friends-item-hit" data-bg-index="${i}">
        ${l(r,n,"wg-friends-avatar is-square")}
        <span class="wg-friends-copy">
          <span class="wg-friends-title">${n(r.title)}</span>
          <span class="wg-friends-description">${n(r.description||"打开原文继续阅读")}</span>
        </span>
        ${r.time?`<time>${n(r.time)}</time>`:""}
      </span>
    `})}function b({item:r,escapeHtml:n,mode:s}){return g({item:r,escapeHtml:n,mode:s,className:"wg-friends wg-friends--small",innerHtml:`
      ${p(r,n)}
      <span class="wg-friends-overlay"></span>
      <span class="wg-friends-small-content">
        <span class="wg-friends-small-title">${n(r.title)}</span>
        <span class="wg-friends-small-foot">
          ${r.time?`<time>${n(r.time)}</time>`:"<time>最新</time>"}
          ${l(r,n)}
        </span>
      </span>
    `})}function y({items:r,escapeHtml:n,mode:s}){const i=r[0];return g({item:i,escapeHtml:n,mode:s,className:"wg-friends wg-friends--medium",innerHtml:`
      ${p(i,n)}
      <span class="wg-friends-overlay"></span>
      <span class="wg-friends-copy">
        <span class="wg-friends-medium-main">
          <strong>${n(i.title)}</strong>
          <span>${n(i.description||"分享有价值的内容，连接有趣的灵魂。")}</span>
        </span>
        <span class="wg-friends-medium-foot">
          <span class="wg-friends-author">
            ${l(i,n)}
            <span>
              <b>${n(i.author)}</b>
              <em>${n(i.linkName||"朋友圈动态")}</em>
            </span>
          </span>
          <span class="wg-friends-date">
            ${i.time?`<time>${n(i.time)}</time><em>发布于</em>`:"<time>最新</time>"}
          </span>
        </span>
      </span>
    `})}function k(r,n,s="朋友圈"){return $({href:"/links?view=friends",app:"links",className:"wg-friends-more",attrs:`aria-label="${r("打开朋友圈")}"`,disabled:n==="preview",innerHtml:`
      <span>${r(s)}</span>
      <span class="icon-[lucide--chevron-right]" aria-hidden="true"></span>
    `})}function u({escapeHtml:r,mode:n,installed:s,hydrated:i=!0}){return`
    <div class="wg-friends wg-friends--empty">
      <span class="wg-friends-empty-icon">
        <span class="icon-[lucide--rss]" aria-hidden="true"></span>
      </span>
      <strong>${s?i?"暂无友链动态":"朋友圈动态待同步":"未安装链接管理插件"}</strong>
      <p>${s?i?"在 PluginLinks 中启用并公开 RSS 动态后，这里会显示最近更新。":"当前页面未加载桌面数据；返回首页后会自动同步最近更新。":"启用支持 RSS 动态的友链插件后可使用朋友圈小组件。"}</p>
      ${s?k(r,n,"打开"):""}
    </div>
  `}function v({items:r,escapeHtml:n,mode:s}){const i=r[0],a=r.slice(1,4);return`
    <div class="wg-friends wg-friends--large">
      ${r.slice(0,4).map((t,e)=>p(t,n,e)).join("")}
      <span class="wg-friends-overlay"></span>
      ${g({item:i,escapeHtml:n,mode:s,className:"wg-friends-feature",innerHtml:`
          <span class="wg-friends-feature-main">
            <strong>${n(i.title)}</strong>
            <span>${n(i.description||"打开原文继续阅读")}</span>
          </span>
          <span class="wg-friends-feature-copy">
            <span class="wg-friends-author">
              ${l(i,n)}
              <span>
                <b>${n(i.author)}</b>
                <em>${n(i.linkName||"朋友圈动态")}</em>
              </span>
            </span>
            ${i.time?`<time>${n(i.time)}</time>`:""}
          </span>
        `})}
      <span class="wg-friends-divider"></span>
      <span class="wg-friends-list" aria-label="${n("最近朋友圈动态")}">
        ${a.map((t,e)=>m({item:t,escapeHtml:n,mode:s,index:e+1})).join("")}
      </span>
    </div>
  `}function S({sources:r,escapeHtml:n,mode:s},i){if(!r.friendsAvailable)return u({escapeHtml:n,mode:s,installed:!1});if(!r.hydrated)return u({escapeHtml:n,mode:s,installed:!0,hydrated:!1});const a=i?.size||"medium",t=a==="large"?4:1,e=Array.isArray(r.recentFriends)?r.recentFriends:Array.isArray(r.recentFriends?.items)?r.recentFriends.items:[],d=e.length?e.slice(0,t).map(o=>h(o)).filter(o=>o.title):[];return d.length?a==="large"?v({items:d,escapeHtml:n,mode:s}):a==="small"?b({item:d[0],escapeHtml:n,mode:s}):y({items:d,escapeHtml:n,mode:s}):u({escapeHtml:n,mode:s,installed:!0})}export{S as renderWidget};
