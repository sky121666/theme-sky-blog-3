import{r as e}from"../../halo/author-card/render.js?v=1.1.8&r=85e1f175fbef";var v=new Set(["auto","movie","book","music","game","drama"]),g=new Set(["auto","all","mark","doing","done"]);function i(d,a,n){const t=String(d||"").trim();return a.has(t)?t:n}function h({sources:d,escapeHtml:a,mode:n},t){if(!d.doubanAvailable)return'<div class="desktop-widget-empty">未安装豆瓣插件。</div>';const s=t?.meta||{},r=i(s.type,v,"auto"),u=i(s.status,g,"auto"),b=a(d.doubanApiBase||"/apis/api.douban.moony.la/v1alpha1/doubanmovies"),o=a(d.doubanUrl||"/douban"),l=a(t?.title||"豆瓣"),p=n==="preview"?"true":"false",c=e({href:o,app:"douban",className:"wg-douban-main",attrs:`data-douban-content aria-label="${a("打开豆瓣归档")}"`,disabled:n==="preview",innerHtml:`
      <div class="wg-douban-poster is-loading" data-douban-poster>
        <span class="icon-[lucide--image]" aria-hidden="true"></span>
      </div>
      <div class="wg-douban-copy">
        <div class="wg-douban-meta-row">
          <span data-douban-status-label>收藏精选</span>
          <span data-douban-count>-- 条</span>
        </div>
        <h3 data-douban-title>豆瓣收藏</h3>
        <p class="wg-douban-sub" data-douban-subtitle>正在加载收藏。</p>
        <div class="wg-douban-scoreline">
          <span data-douban-score>豆瓣 --</span>
          <span data-douban-stars>我的评分 --</span>
        </div>
        <p class="wg-douban-remark" data-douban-remark>组件会自动轮播当前集合，悬停下方条目可快速预览。</p>
      </div>
    `});return`
    <section class="wg-douban"
             data-douban-showcase
             data-preserve-hydrated
             data-preserve-hydrated-keys="doubanType,doubanStatus,doubanApi,doubanUrl,doubanPreview"
             data-douban-type="${a(r)}"
             data-douban-status="${a(u)}"
             data-douban-api="${b}"
             data-douban-url="${o}"
             data-douban-preview="${p}"
             aria-label="${l}">
      <div class="wg-douban-bg" data-douban-bg></div>
      <div class="wg-douban-glow" aria-hidden="true"></div>

      <header class="wg-douban-head">
        <div class="wg-douban-brand">
          <span class="wg-douban-mark"><span class="icon-[lucide--clapperboard]" aria-hidden="true"></span></span>
          <div>
            <p>豆瓣</p>
            <strong data-douban-heading>正在读取收藏</strong>
          </div>
        </div>
        ${e({href:o,app:"douban",className:"wg-douban-link",attrs:'aria-label="打开豆瓣归档"',disabled:n==="preview",innerHtml:'<span class="icon-[lucide--arrow-up-right]" aria-hidden="true"></span>'})}
      </header>

      ${c}

      <footer class="wg-douban-foot">
        <div class="wg-douban-rail" data-douban-rail aria-label="收藏条目"></div>
        <button type="button" class="desktop-widget-data-retry" data-douban-retry hidden>重试</button>
      </footer>
    </section>
  `}export{h as renderWidget};
