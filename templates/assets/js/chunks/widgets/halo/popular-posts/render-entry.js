import{n as p}from"../latest-posts/render.js?v=1.1.1-rc.3&r=545d9adcb5c7";import{o as f,r as v}from"../author-card/render.js?v=1.1.1-rc.3&r=545d9adcb5c7";function x(i,s){return i==="small"?1:i==="large"?s?4:5:3}function j({sources:i,escapeHtml:s,mode:c},b,k={}){const m=k.compact===!0,d=b?.size||"medium",y=x(d,m),o=(Array.isArray(i.popularPosts)?i.popularPosts:[]).slice(0,y);if(!o.length)return'<div class="desktop-widget-empty">热门文章暂时为空。</div>';const w=Math.max(...o.map(t=>t?.stats?.visit??0),1);let g="";if(d==="small"){const t=o[0],n=s(t?.spec?.title||"未命名文章"),r=t?.stats?.visit??0,a=f(t?.spec?.cover,i.fallbackCover),l=a?`style="background-image:url('${s(a)}')"`:"",e=a?"":" is-no-cover";g=v({href:s(t?.status?.permalink||"#"),app:"reader",className:`wg-hot-sm${e}`,attrs:l,disabled:c==="preview",innerHtml:`
        <div class="wg-hot-sm-scrim"></div>
        <div class="wg-hot-sm-top">
          <span class="wg-hot-sm-badge">
            <span class="icon-[lucide--flame]" aria-hidden="true"></span>
          </span>
        </div>
        <div class="wg-hot-sm-bottom">
          <span class="wg-hot-sm-label">热门</span>
          <h3 class="wg-hot-sm-title">${n}</h3>
          <span class="wg-hot-sm-visits">${s(p(r))} 阅读</span>
        </div>
      `})}else if(d==="medium")g=`
      <div class="wg-hot-md-head">
        <span class="wg-hot-md-icon icon-[lucide--flame]" aria-hidden="true"></span>
        <span class="wg-hot-md-label">热门榜单</span>
      </div>
      <div class="wg-hot-md-list">${o.map((t,n)=>{const r=s(t?.spec?.title||"未命名文章"),a=t?.stats?.visit??0,l=Math.round(a/w*100),e=s(p(a));return v({href:s(t?.status?.permalink||"#"),app:"reader",className:"wg-hot-md-row",disabled:c==="preview",innerHtml:`
          <span class="wg-hot-md-rank${n<3?" is-top":""}">${String(n+1).padStart(2,"0")}</span>
          <div class="wg-hot-md-info">
            <span class="wg-hot-md-row-title">${r}</span>
            <div class="wg-hot-md-bar"><span style="width:${l}%"></span></div>
          </div>
          <span class="wg-hot-md-visits">${e}</span>
        `})}).join("")}</div>
    `;else{const t=o[0],n=s(t?.spec?.title||"未命名文章"),r=f(t?.spec?.cover,i.fallbackCover),a=t?.stats?.visit??0,l=`${s(p(a))} 阅读`,e=r?`<img class="wg-hot-lg-cover-img" src="${s(r)}" alt="" loading="lazy" decoding="async" fetchpriority="low" />`:'<div class="wg-hot-lg-cover-img is-placeholder"></div>',C=o.slice(1).map((h,u)=>{const P=s(h?.spec?.title||"未命名文章"),$=h?.stats?.visit??0,S=Math.round($/w*100);return v({href:s(h?.status?.permalink||"#"),app:"reader",className:"wg-hot-lg-row",disabled:c==="preview",innerHtml:`
          <span class="wg-hot-lg-rank${u<2?" is-top":""}">${String(u+2).padStart(2,"0")}</span>
          <div class="wg-hot-lg-info">
            <span class="wg-hot-lg-row-title">${P}</span>
            <div class="wg-hot-lg-bar"><span style="width:${S}%"></span></div>
          </div>
          <span class="wg-hot-lg-visits">${s(p($))}</span>
        `})}).join("");g=`
      <div class="wg-hot-lg-hero">
        ${v({href:s(t?.status?.permalink||"#"),app:"reader",className:"wg-hot-lg-cover",disabled:c==="preview",innerHtml:`
            ${e}
            <div class="wg-hot-lg-cover-scrim"></div>
            <div class="wg-hot-lg-cover-text">
              <span class="wg-hot-lg-badge">
                <span class="icon-[lucide--flame]" aria-hidden="true"></span>
                TOP 1
              </span>
              <strong>${n}</strong>
              <span class="wg-hot-lg-hero-visits">${l}</span>
            </div>
          `})}
      </div>
      <div class="wg-hot-lg-list">${C}</div>
    `}return`<div class="${`wg-hot-wrap wg-hot-wrap--${d}${m?" is-compact":""}`}">${g}</div>`}export{j as renderWidget};
