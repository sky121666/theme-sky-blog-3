import{a as h,r as g}from"../../halo/author-card/render.js?v=1.0.0-rc.1&r=8f1639b812a4";function l(n,s){if(!n.mediaCount)return"";const e=n.media[0],a=typeof e?.type=="string"?e.type:e?.type?.name||"",o=n.mediaCount>1?`<b>+${n.mediaCount-1}</b>`:"";return a==="PHOTO"&&e.url?`
      <span class="wg-moment-social-media">
        <img src="${s(e.url)}" alt="" loading="lazy" decoding="async" fetchpriority="low">
        ${o}
      </span>
    `:`
    <span class="wg-moment-social-media is-placeholder">
      <span class="${a==="VIDEO"?"icon-[lucide--video]":a==="AUDIO"?"icon-[lucide--music-2]":"icon-[lucide--image]"}" aria-hidden="true"></span>
      <em>${s(a==="VIDEO"?"视频":a==="AUDIO"?"音频":"内容")}</em>
      ${o}
    </span>
  `}function c(n){const s=n?.stats||{},e=Number(s.totalComment??0)||0,a=Number(s.approvedComment??e)||0;return{upvote:Number(s.upvote??0)||0,comment:a}}function p({value:n,icon:s,label:e,className:a},o){return`
    <span class="${a}" aria-label="${o(`${n} ${e}`)}">
      <span class="${s}" aria-hidden="true"></span>
      <b>${o(String(n))}</b>
    </span>
  `}function d(n,s){return`
    <span class="wg-moment-social-stats">
      ${p({value:n.upvote,icon:"icon-[lucide--heart]",label:"个赞",className:"wg-moment-social-stat is-heart"},s)}
      ${p({value:n.comment,icon:"icon-[lucide--message-circle]",label:"条评论",className:"wg-moment-social-stat is-comment"},s)}
    </span>
  `}function v(n,s){const e=n?.owner||{};return{displayName:e.displayName||s.displayName||"作者",avatar:e.avatar||s.avatar||"/logo"}}function M(n){return g({href:"/moments",app:"moments",className:"desktop-widget-empty wg-moment-social-empty",disabled:n==="preview",innerHtml:`
      <strong>还没有瞬间</strong>
      <span>打开瞬间记录最近动态</span>
    `})}function w(n,s){const e=Array.from(n.displayName.trim())[0]||"作";return`<span class="wg-moment-social-avatar" aria-hidden="true">
    <img src="${s(n.avatar)}" alt="" loading="lazy" decoding="async" fetchpriority="low" data-fallback-sibling="true">
    <span style="display:none">${s(e)}</span>
  </span>`}function $(n,s,e){return`
    <span class="wg-moment-social-header">
      ${w(n,s)}
      <span class="wg-moment-social-info">
        <span class="wg-moment-social-name">${s(n.displayName||"作者")}</span>
        <span class="wg-moment-social-time">${s(e||"最新瞬间")}</span>
      </span>
    </span>
  `}function b(n,s){return`<span class="wg-moment-social-time-pill">${s(n||"最新")}</span>`}function u({moment:n,app:s="moments",className:e,mode:a,escapeHtml:o,innerHtml:t}){return g({href:o(n?.permalink||"/moments"),app:s,className:e,disabled:a==="preview",innerHtml:t})}function N({moment:n,original:s,author:e,escapeHtml:a,mode:o}){const t=c(s),i=n.mediaCount>0;return u({moment:n,escapeHtml:a,mode:o,className:`wg-moment-social wg-moment-social--small${i?" has-cover":""}`,innerHtml:`
      ${i?l(n,a):""}
      <span class="wg-moment-social-overlay">
        <span class="wg-moment-social-topline">
          ${w(e,a)}
          ${b(n.listTime,a)}
        </span>
        <span class="wg-moment-social-content">${a(n.summary)}</span>
        <span class="wg-moment-social-footer">
          ${d(t,a)}
          ${!i&&n.mediaCount?`<span class="wg-moment-social-media-count">${a(n.rowBadge)}</span>`:""}
        </span>
      </span>
    `})}function C({moment:n,original:s,author:e,escapeHtml:a,mode:o}){const t=c(s),i=n.tags.length>0?n.tags[0]:"",r=l(n,a);return u({moment:n,escapeHtml:a,mode:o,className:`wg-moment-social wg-moment-social--medium${r?" has-media":""}`,innerHtml:`
      <span class="wg-moment-social-copy">
        ${$(e,a,n.listTime)}
        <span class="wg-moment-social-content">${a(n.summary)}</span>
        <span class="wg-moment-social-bar">
          ${i?`<span class="wg-moment-social-tag">#${a(i)}</span>`:"<span></span>"}
          ${d(t,a)}
        </span>
      </span>
      ${r}
    `})}function A({moments:n,originals:s,author:e,escapeHtml:a,mode:o}){const t=n[0],i=c(s[0]);return`
    <div class="wg-moment-social wg-moment-social--large">
      ${u({moment:t,escapeHtml:a,mode:o,className:`wg-moment-social-feature${t.mediaCount?" has-media":""}`,innerHtml:`
          <span class="wg-moment-social-feature-head">
            ${$(e,a,t.fullTime)}
            <span class="wg-moment-social-more" aria-hidden="true">
              <span class="icon-[lucide--more-horizontal]" aria-hidden="true"></span>
            </span>
          </span>
          <span class="wg-moment-social-content">${a(t.summary)}</span>
          ${l(t,a)}
          <span class="wg-moment-social-feature-copy">
            ${t.tags.length>0?`<span class="wg-moment-social-tag">#${a(t.tags[0])}</span>`:"<span></span>"}
            <span class="wg-moment-social-footer">${d(i,a)}</span>
          </span>
        `})}
    </div>
  `}function O({sources:n,escapeHtml:s,normalizeMomentRecord:e,mode:a},o){if(!n.momentsAvailable)return'<div class="desktop-widget-empty">未安装 Moments 插件。</div>';const t=o?.size||"medium",i=n.recentMoments.slice(0,1),r=i.map(y=>e(y));if(!r.length)return M(a);const f=h(n),m=v(i[0],f);return t==="small"?N({moment:r[0],original:i[0],author:m,escapeHtml:s,mode:a}):t==="large"?A({moments:r,originals:i,author:m,escapeHtml:s,mode:a}):C({moment:r[0],original:i[0],author:m,escapeHtml:s,mode:a})}export{O as renderWidget};
