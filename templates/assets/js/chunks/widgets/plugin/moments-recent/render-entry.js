import{a as h,r as g}from"../../halo/author-card/render.js?v=1.1.7&r=1171db4b94f2";function l(n,s){if(!n.mediaCount)return"";const e=n.media[0],a=typeof e?.type=="string"?e.type:e?.type?.name||"",t=n.mediaCount>1?`<b>+${n.mediaCount-1}</b>`:"";return a==="PHOTO"&&e.url?`
      <span class="wg-moment-social-media">
        <img src="${s(e.url)}" alt="" loading="lazy" decoding="async" fetchpriority="low">
        ${t}
      </span>
    `:`
    <span class="wg-moment-social-media is-placeholder">
      <span class="${a==="VIDEO"?"icon-[lucide--video]":a==="AUDIO"?"icon-[lucide--music-2]":"icon-[lucide--image]"}" aria-hidden="true"></span>
      <em>${s(a==="VIDEO"?"视频":a==="AUDIO"?"音频":"内容")}</em>
      ${t}
    </span>
  `}function c(n){const s=n?.stats||{},e=Number(s.totalComment??0)||0,a=Number(s.approvedComment??e)||0;return{upvote:Number(s.upvote??0)||0,comment:a}}function p({value:n,icon:s,label:e,className:a},t){return`
    <span class="${a}" aria-label="${t(`${n} ${e}`)}">
      <span class="${s}" aria-hidden="true"></span>
      <b>${t(String(n))}</b>
    </span>
  `}function d(n,s){return`
    <span class="wg-moment-social-stats">
      ${p({value:n.upvote,icon:"icon-[lucide--heart]",label:"个赞",className:"wg-moment-social-stat is-heart"},s)}
      ${p({value:n.comment,icon:"icon-[lucide--message-circle]",label:"条评论",className:"wg-moment-social-stat is-comment"},s)}
    </span>
  `}function v(n,s){const e=n?.owner||{};return{displayName:e.displayName||s.displayName||"作者",avatar:e.avatar||s.avatar||"/logo"}}function M(n){return g({href:"/moments",className:"desktop-widget-empty wg-moment-social-empty",disabled:n==="preview",innerHtml:`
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
  `}function b(n,s){return`<span class="wg-moment-social-time-pill">${s(n||"最新")}</span>`}function u({moment:n,className:s,mode:e,escapeHtml:a,innerHtml:t}){return g({href:a(n?.permalink||"/moments"),className:s,disabled:e==="preview",innerHtml:t})}function N({moment:n,original:s,author:e,escapeHtml:a,mode:t}){const o=c(s),i=n.mediaCount>0;return u({moment:n,escapeHtml:a,mode:t,className:`wg-moment-social wg-moment-social--small${i?" has-cover":""}`,innerHtml:`
      ${i?l(n,a):""}
      <span class="wg-moment-social-overlay">
        <span class="wg-moment-social-topline">
          ${w(e,a)}
          ${b(n.listTime,a)}
        </span>
        <span class="wg-moment-social-content">${a(n.summary)}</span>
        <span class="wg-moment-social-footer">
          ${d(o,a)}
          ${!i&&n.mediaCount?`<span class="wg-moment-social-media-count">${a(n.rowBadge)}</span>`:""}
        </span>
      </span>
    `})}function C({moment:n,original:s,author:e,escapeHtml:a,mode:t}){const o=c(s),i=n.tags.length>0?n.tags[0]:"",r=l(n,a);return u({moment:n,escapeHtml:a,mode:t,className:`wg-moment-social wg-moment-social--medium${r?" has-media":""}`,innerHtml:`
      <span class="wg-moment-social-copy">
        ${$(e,a,n.listTime)}
        <span class="wg-moment-social-content">${a(n.summary)}</span>
        <span class="wg-moment-social-bar">
          ${i?`<span class="wg-moment-social-tag">#${a(i)}</span>`:"<span></span>"}
          ${d(o,a)}
        </span>
      </span>
      ${r}
    `})}function A({moments:n,originals:s,author:e,escapeHtml:a,mode:t}){const o=n[0],i=c(s[0]);return`
    <div class="wg-moment-social wg-moment-social--large">
      ${u({moment:o,escapeHtml:a,mode:t,className:`wg-moment-social-feature${o.mediaCount?" has-media":""}`,innerHtml:`
          <span class="wg-moment-social-feature-head">
            ${$(e,a,o.fullTime)}
            <span class="wg-moment-social-more" aria-hidden="true">
              <span class="icon-[lucide--more-horizontal]" aria-hidden="true"></span>
            </span>
          </span>
          <span class="wg-moment-social-content">${a(o.summary)}</span>
          ${l(o,a)}
          <span class="wg-moment-social-feature-copy">
            ${o.tags.length>0?`<span class="wg-moment-social-tag">#${a(o.tags[0])}</span>`:"<span></span>"}
            <span class="wg-moment-social-footer">${d(i,a)}</span>
          </span>
        `})}
    </div>
  `}function O({sources:n,escapeHtml:s,normalizeMomentRecord:e,mode:a},t){if(!n.momentsAvailable)return'<div class="desktop-widget-empty">未安装 Moments 插件。</div>';const o=t?.size||"medium",i=n.recentMoments.slice(0,1),r=i.map(y=>e(y));if(!r.length)return M(a);const f=h(n),m=v(i[0],f);return o==="small"?N({moment:r[0],original:i[0],author:m,escapeHtml:s,mode:a}):o==="large"?A({moments:r,originals:i,author:m,escapeHtml:s,mode:a}):C({moment:r[0],original:i[0],author:m,escapeHtml:s,mode:a})}export{O as renderWidget};
