import{n as k}from"../../../rolldown-runtime.js?v=1.1.6&r=097bb1bca8b6";import{i as N,o as C,r as o}from"../author-card/render.js?v=1.1.6&r=097bb1bca8b6";function P(s){const e=Number(s||0);if(!Number.isFinite(e)||e<0)return"0";if(e<1e3)return String(Math.round(e));if(e<1e6){const n=e/1e3;return n<10?`${Math.round(n*10)/10}k`:`${Math.round(n)}k`}const i=e/1e6;return i<10?`${Math.round(i*10)/10}m`:`${Math.round(i)}m`}function $(s){const e=s?new Date(s):null;return!e||Number.isNaN(e.getTime())?"":e.toLocaleDateString("zh-CN",{month:"2-digit",day:"2-digit"}).replace("/",".")}var W=k({renderWidget:()=>x});function h(s,e,i,n){const a=C(e?.cover,i),r=e?.thumbnail,u=r&&a&&r!==a?` data-fallback-src="${n(a)}"`:"",p=`<div class="${s} is-placeholder" aria-hidden="true"${a?' style="display:none"':""}></div>`;return a?`<img class="${s}" src="${n(r||a)}"${u} alt="" loading="lazy" decoding="async" fetchpriority="low" data-fallback-sibling="true" data-fallback-sibling-display="block">${p}`:p}function M(s){return s==="small"?1:s==="large"?4:3}function T(s,e){const i=String(e||"").trim();return i&&N(s?.categories||[]).find(n=>n.key===i)||null}function x({sources:s,escapeHtml:e,mode:i},n,a={}){const r=n?.size||"medium",u=n?.meta&&typeof n.meta=="object"?n.meta:{},p=M(r),d=String(u.categoryName||"").trim(),y=T(s,d);if(d){const t=s.latestPostsCategory;if(t?.name!==d||t.status==="loading")return'<div class="desktop-widget-empty" role="status" aria-busy="true">正在读取分类文章…</div>';if(t.status!=="ready")return'<div class="desktop-widget-empty" role="status">分类文章暂时无法加载，请刷新页面后重试。</div>'}const c=(Array.isArray(s.latestPosts)?s.latestPosts:[]).slice(0,p);if(!c.length)return d?'<div class="desktop-widget-empty">该分类还没有可展示的文章。</div>':'<div class="desktop-widget-empty">还没有可展示的文章。</div>';let v="";if(r==="small"){const t=c[0],g=e(t?.spec?.title||"未命名文章"),w=e($(t?.spec?.publishTime)||""),m=h("wg-news-sm-img",t?.spec,s.fallbackCover,e);v=o({href:e(t?.status?.permalink||"#"),app:"reader",className:"wg-news-sm",disabled:i==="preview",innerHtml:`
        ${m}
        <div class="wg-news-sm-scrim"></div>
        <div class="wg-news-sm-top">
          <span class="wg-news-sm-label">最新</span>
        </div>
        <div class="wg-news-sm-bottom">
          <strong>${g}</strong>
          <span>${w}</span>
        </div>
      `})}else if(r==="medium"){const t=c[0],g=e(t?.spec?.title||"未命名文章"),w=h("wg-news-md-img",t?.spec,s.fallbackCover,e),m=c.slice(1).map(l=>{const f=e(l?.spec?.title||"未命名文章"),b=e($(l?.spec?.publishTime)||"");return o({href:e(l?.status?.permalink||"#"),app:"reader",className:"wg-news-md-row",disabled:i==="preview",innerHtml:`
          <span class="wg-news-md-row-title">${f}</span>
          <span class="wg-news-md-row-date">${b}</span>
        `})}).join("");v=`
      ${o({href:e(t?.status?.permalink||"#"),app:"reader",className:"wg-news-md-cover",attrs:`aria-label="${g}"`,disabled:i==="preview",innerHtml:`
          ${w}
          <div class="wg-news-md-cover-scrim"></div>
        `})}
      <div class="wg-news-md-body">
        <div class="wg-news-md-meta">
          <span class="wg-news-md-category">${e(y?.name||(d?"分类文章":"最新发布"))}</span>
          ${o({href:e(t?.status?.permalink||"#"),app:"reader",className:"wg-news-md-title",disabled:i==="preview",innerHtml:g})}
        </div>
        <div class="wg-news-md-list">${m}</div>
      </div>
    `}else{const t=c[0],g=e(t?.spec?.title||"未命名文章"),w=h("wg-news-lg-cover-img",t?.spec,s.fallbackCover,e),m=c.slice(1).map(l=>{const f=e(l?.spec?.title||"未命名文章"),b=e($(l?.spec?.publishTime)||"");return o({href:e(l?.status?.permalink||"#"),app:"reader",className:"wg-news-lg-item",disabled:i==="preview",innerHtml:`
          <span class="wg-news-lg-indicator"></span>
          <span class="wg-news-lg-item-title">${f}</span>
          <span class="wg-news-lg-item-date">${b}</span>
        `})}).join("");v=`
      ${o({href:e(t?.status?.permalink||"#"),app:"reader",className:"wg-news-lg-cover",disabled:i==="preview",innerHtml:`
          ${w}
          <div class="wg-news-lg-cover-scrim"></div>
          <div class="wg-news-lg-cover-text">
            <span class="wg-news-lg-kicker">${e(y?.name||(d?"分类文章":"最新发布"))}</span>
            <strong>${g}</strong>
          </div>
        `})}
      <div class="wg-news-lg-list">
        ${m}
        ${o({href:e(s.archivesUrl||"/archives"),app:"explorer-archives",className:"wg-news-lg-viewall",disabled:i==="preview",innerHtml:"查看全部文章 →"})}
      </div>
    `}return`<div class="desktop-widget-news-layout is-${r}">${v}</div>`}export{P as n,W as t};
