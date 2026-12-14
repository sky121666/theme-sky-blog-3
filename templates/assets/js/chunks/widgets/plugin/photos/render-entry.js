import{r as C}from"../../halo/author-card/render.js?v=1.0.0-rc.4&r=727a3c453bea";var W='<span class="icon-[lucide--image]" aria-hidden="true"></span>';function F({sources:n,escapeHtml:l,mode:u},v){const w=v?.size||"small";if(!n.photosAvailable)return'<div class="desktop-widget-empty">未安装图库插件。</div>';const $=Array.isArray(n.photos)?n.photos:[],b=Array.isArray(n.photoGroups)?n.photoGroups:[],a=v?.meta?.groupName||"",e=a&&b.find(s=>s?.metadata?.name===a)||null,f=Array.isArray(e?.photos)?e.photos:[],L=a?$.filter(s=>s?.spec?.groupName===a):[],i=a?f.length?f:L:$,z=a===(n.photoGroupName||"")?n.photoTotal:0,y=Number(e?.status?.photoCount??z),p=Number.isSafeInteger(y)?Math.max(y,i.length):i.length;if(!i.length)return'<div class="desktop-widget-empty">该相册暂无照片。</div>';const N=l(n.photosUrl||"/photos"),g=s=>{if(e)return e;const o=s?.spec?.groupName;return o&&b.find(t=>t?.metadata?.name===o)||null},A=s=>{const o=g(s);return l(o?.spec?.displayName||o?.metadata?.name||a||"图库")},d=s=>l((g(s)?.metadata?.annotations?.description||"").trim()),k=s=>(g(s)?.metadata?.annotations?.icon||"").trim()||W,I=s=>l(s?.spec?.displayName||""),c=(s,o)=>{const t=s?.spec?.url||"",m=s?.spec?.thumbnail,P=l(m||t),U=m&&t&&m!==t?` data-fallback-src="${l(t)}"`:"";return P?`<img class="${o}" src="${P}"${U} alt="${I(s)}" loading="lazy" decoding="async" fetchpriority="low">`:`<div class="${o} is-placeholder"></div>`},G=(s,o)=>`
      <div class="${o}">
        <span class="wg-photos-badge-icon">${k(s)}</span>
        <span class="wg-photos-badge-label">${a?A(s):"图库"}</span>
      </div>`;if(w==="small"){const s=i[0],o=d(s),t=p;return C({href:N,app:"",className:"wg-photos-sm",disabled:u==="preview",innerHtml:`
        ${c(s,"wg-photos-sm-img")}
        <div class="wg-photos-sm-scrim"></div>
        <div class="wg-photos-sm-top">
          ${G(s,"wg-photos-sm-badge")}
        </div>
        <div class="wg-photos-sm-bottom">
          <strong>${o||`${t} 张照片`}</strong>
          ${o?`<span>${t} 张照片</span>`:""}
        </div>
      `})}if(w==="medium"){const s=i[0],o=d(s),t=p;return C({href:N,app:"",className:"wg-photos-md",disabled:u==="preview",innerHtml:`
        ${c(s,"wg-photos-md-img")}
        <div class="wg-photos-md-scrim"></div>
        ${G(s,"wg-photos-md-badge")}
        <div class="wg-photos-md-bottom">
          ${o?`<strong class="wg-photos-md-title">${o}</strong>`:""}
          <span class="${o?"wg-photos-md-sub":"wg-photos-md-title"}">${t} 张照片</span>
        </div>
      `})}const r=i[0],j=a?A(r):"图库",h=d(r),B=p,M=i.slice(1,4),x=Math.max(0,p-4),S=M.map(s=>`
    <div class="wg-photos-lg-thumb">${c(s,"wg-photos-lg-thumb-img")}</div>
  `).join(""),T=x>0?`<div class="wg-photos-lg-thumb is-more"><span>+${x}</span></div>`:"";return`
    <div class="wg-photos-lg">
      ${c(r,"wg-photos-lg-bg")}
      <div class="wg-photos-lg-scrim"></div>
      <div class="wg-photos-lg-top">
        <div class="wg-photos-lg-icon-box">${k(r)}</div>
        <span class="wg-photos-lg-kicker">${j}</span>
      </div>
      <div class="wg-photos-lg-bottom">
        ${h?`<h3 class="wg-photos-lg-title">${h}</h3>`:""}
        <p class="${h?"wg-photos-lg-desc":"wg-photos-lg-title"}">${B} 张照片</p>
        <div class="wg-photos-lg-thumbs">
          ${S}${T}
        </div>
      </div>
    </div>
  `}export{F as renderWidget};
