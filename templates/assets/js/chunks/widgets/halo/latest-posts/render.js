import{n as k}from"../../../rolldown-runtime.js?v=1.1.1-rc.8&r=e45c66e338b6";import{i as N,o as C,r as g}from"../author-card/render.js?v=1.1.1-rc.8&r=e45c66e338b6";function P(s){const e=Number(s||0);if(!Number.isFinite(e)||e<0)return"0";if(e<1e3)return String(Math.round(e));if(e<1e6){const n=e/1e3;return n<10?`${Math.round(n*10)/10}k`:`${Math.round(n)}k`}const i=e/1e6;return i<10?`${Math.round(i*10)/10}m`:`${Math.round(i)}m`}function $(s){const e=s?new Date(s):null;return!e||Number.isNaN(e.getTime())?"":e.toLocaleDateString("zh-CN",{month:"2-digit",day:"2-digit"}).replace("/",".")}var W=k({renderWidget:()=>x});function h(s,e,i,n){const a=C(e?.cover,i),r=e?.thumbnail,u=r&&a&&r!==a?` data-fallback-src="${n(a)}"`:"",v=`<div class="${s} is-placeholder" aria-hidden="true"${a?' style="display:none"':""}></div>`;return a?`<img class="${s}" src="${n(r||a)}"${u} alt="" loading="lazy" decoding="async" fetchpriority="low" data-fallback-sibling="true" data-fallback-sibling-display="block">${v}`:v}function M(s){return s==="small"?1:s==="large"?4:3}function T(s,e){const i=String(e||"").trim();return i&&N(s?.categories||[]).find(n=>n.key===i)||null}function x({sources:s,escapeHtml:e,mode:i},n,a={}){const r=n?.size||"medium",u=n?.meta&&typeof n.meta=="object"?n.meta:{},v=M(r),o=String(u.categoryName||"").trim(),y=T(s,o);if(o){const t=s.latestPostsCategory;if(t?.name!==o||t.status==="loading")return'<div class="desktop-widget-empty" role="status" aria-busy="true">正在读取分类文章…</div>';if(t.status!=="ready")return'<div class="desktop-widget-empty" role="status">分类文章暂时无法加载，请刷新页面后重试。</div>'}const d=(Array.isArray(s.latestPosts)?s.latestPosts:[]).slice(0,v);if(!d.length)return o?'<div class="desktop-widget-empty">该分类还没有可展示的文章。</div>':'<div class="desktop-widget-empty">还没有可展示的文章。</div>';let p="";if(r==="small"){const t=d[0],c=e(t?.spec?.title||"未命名文章"),w=e($(t?.spec?.publishTime)||""),m=h("wg-news-sm-img",t?.spec,s.fallbackCover,e);p=g({href:e(t?.status?.permalink||"#"),app:"reader",className:"wg-news-sm",disabled:i==="preview",innerHtml:`
        ${m}
        <div class="wg-news-sm-scrim"></div>
        <div class="wg-news-sm-top">
          <span class="wg-news-sm-label">最新</span>
        </div>
        <div class="wg-news-sm-bottom">
          <strong>${c}</strong>
          <span>${w}</span>
        </div>
      `})}else if(r==="medium"){const t=d[0],c=e(t?.spec?.title||"未命名文章"),w=h("wg-news-md-img",t?.spec,s.fallbackCover,e),m=d.slice(1).map(l=>{const f=e(l?.spec?.title||"未命名文章"),b=e($(l?.spec?.publishTime)||"");return g({href:e(l?.status?.permalink||"#"),app:"reader",className:"wg-news-md-row",disabled:i==="preview",innerHtml:`
          <span class="wg-news-md-row-title">${f}</span>
          <span class="wg-news-md-row-date">${b}</span>
        `})}).join("");p=`
      ${g({href:e(t?.status?.permalink||"#"),app:"reader",className:"wg-news-md-cover",attrs:`aria-label="${c}"`,disabled:i==="preview",innerHtml:`
          ${w}
          <div class="wg-news-md-cover-scrim"></div>
        `})}
      <div class="wg-news-md-body">
        <div class="wg-news-md-meta">
          <span class="wg-news-md-category">${e(y?.name||(o?"分类文章":"最新发布"))}</span>
          ${g({href:e(t?.status?.permalink||"#"),app:"reader",className:"wg-news-md-title",disabled:i==="preview",innerHtml:c})}
        </div>
        <div class="wg-news-md-list">${m}</div>
      </div>
    `}else{const t=d[0],c=e(t?.spec?.title||"未命名文章"),w=h("wg-news-lg-cover-img",t?.spec,s.fallbackCover,e),m=d.slice(1).map(l=>{const f=e(l?.spec?.title||"未命名文章"),b=e($(l?.spec?.publishTime)||"");return g({href:e(l?.status?.permalink||"#"),app:"reader",className:"wg-news-lg-item",disabled:i==="preview",innerHtml:`
          <span class="wg-news-lg-indicator"></span>
          <span class="wg-news-lg-item-title">${f}</span>
          <span class="wg-news-lg-item-date">${b}</span>
        `})}).join("");p=`
      <div class="wg-news-lg-cover">
        ${w}
        <div class="wg-news-lg-cover-scrim"></div>
        <div class="wg-news-lg-cover-text">
          <span class="wg-news-lg-kicker">${e(y?.name||(o?"分类文章":"最新发布"))}</span>
          <strong>${c}</strong>
        </div>
      </div>
      <div class="wg-news-lg-list">
        ${m}
        ${g({href:e(s.archivesUrl||"/archives"),app:"explorer-archives",className:"wg-news-lg-viewall",disabled:i==="preview",innerHtml:"查看全部文章 →"})}
      </div>
    `}return`<div class="desktop-widget-news-layout is-${r}">${p}</div>`}export{P as n,W as t};
