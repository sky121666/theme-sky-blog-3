import{n as i}from"../latest-posts/render.js?v=1.1.1-rc.8&r=e45c66e338b6";function h({sources:g,escapeHtml:a},o){const t=g.siteStats;if(!t)return'<div class="desktop-widget-empty">站点统计当前不可用。</div>';const n=s=>Number.isSafeInteger(Number(s))&&Number(s)>0?Number(s):0,p='<span class="icon-[lucide--trending-up]" aria-hidden="true"></span>',u='<span class="icon-[lucide--users]" aria-hidden="true"></span>',l='<span class="icon-[lucide--file-text]" aria-hidden="true"></span>',d='<span class="icon-[lucide--message-circle]" aria-hidden="true"></span>',v='<span class="icon-[lucide--chart-column]" aria-hidden="true"></span>';if(o.size==="medium")return`
      <div class="wg-stat-micro">
        <div class="wg-stat-micro-label">
          ${v} 总访问量
        </div>
        <div class="wg-stat-micro-value glow-text-emerald">${a(i(t.visit??0))}</div>
      </div>
    `;if(o.size==="large"){const s=n(t.post),e=n(t.comment),r=s+e,c=r?100*s/r:0;return`
      <div class="wg-stat-ring">
        <div class="wg-stat-ring-chart-wrap">
          <svg viewBox="0 0 100 100" class="wg-stat-ring-svg" aria-hidden="true" fill="none" stroke-width="12">
            <circle cx="50" cy="50" r="42" class="wg-stat-ring-bg-circle" />
            <circle cx="50" cy="50" r="42" pathLength="100" stroke="var(--stat-post)" stroke-dasharray="${c} 100" />
            <circle cx="50" cy="50" r="42" pathLength="100" stroke="var(--stat-comment)" stroke-dasharray="${r?100-c:0} 100" stroke-dashoffset="-${c}" />
          </svg>
          <div class="wg-stat-ring-center">
            <span class="wg-stat-ring-total">${a(i(r))}</span>
            <span class="wg-stat-ring-title">内容总量</span>
          </div>
        </div>
        <div class="wg-stat-ring-legend">
          <span class="wg-stat-legend-item">${l}文章 ${a(i(s))}</span>
          <span class="wg-stat-legend-item">${d}评论 ${a(i(e))}</span>
        </div>
      </div>
    `}if(o.size==="extra-large"){const s=n(t.visit),e=s<1e6?s.toLocaleString("zh-CN"):i(s);return`
      <div class="wg-stat-hero-solo">
        <div class="wg-stat-hero-solo-top">
          <div class="wg-stat-hero-solo-icon">${v}</div>
          ${t.upvote!=null?`<span class="wg-stat-hero-solo-badge"><span class="icon-[lucide--heart]" aria-hidden="true"></span>获赞 ${a(i(n(t.upvote)))}</span>`:""}
        </div>
        <div class="wg-stat-hero-solo-bottom">
          <h3>总访问量</h3>
          <div class="wg-stat-hero-solo-value">${a(e)}</div>
        </div>
      </div>
    `}return`
    <div class="wg-stat-hero-list">
      <div class="wg-stat-hero">
        <div class="wg-stat-hero-bg-icon">${p}</div>
        <div class="wg-stat-hero-head">
          <div class="wg-stat-hero-icon">${u}</div>
          <span>总访问量</span>
        </div>
        <div class="wg-stat-hero-value glow-text-emerald">${a(i(t.visit??0))}</div>
      </div>
      <div class="wg-stat-list">
        <div class="wg-stat-list-item">
          <div class="wg-stat-list-label"><span class="wg-stat-list-icon color-blue">${l}</span><span>文章总数</span></div>
          <span class="wg-stat-list-value">${a(i(t.post??0))}</span>
        </div>
        <div class="wg-stat-list-item">
          <div class="wg-stat-list-label"><span class="wg-stat-list-icon color-rose">${d}</span><span>评论互动</span></div>
          <span class="wg-stat-list-value">${a(i(t.comment??0))}</span>
        </div>
      </div>
    </div>
  `}export{h as renderWidget};
