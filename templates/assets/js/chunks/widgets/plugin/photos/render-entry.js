import{r as C}from"../../halo/author-card/render.js?v=1.0.0&r=a85e045b5eab";var U='<span class="icon-[lucide--image]" aria-hidden="true"></span>';function D({sources:i,escapeHtml:e,mode:v},w){const b=w?.size||"small";if(!i.photosAvailable)return'<div class="desktop-widget-empty">未安装图库插件。</div>';const $=Array.isArray(i.photos)?i.photos:[],y=Array.isArray(i.photoGroups)?i.photoGroups:[],a=w?.meta?.groupName||"",l=a&&y.find(s=>s?.metadata?.name===a)||null,f=Array.isArray(l?.photos)?l.photos:[],P=a?$.filter(s=>s?.spec?.groupName===a):[],n=a?f.length?f:P:$,g=Number(l?.status?.photoCount),c=a&&Number.isFinite(g)&&g>=0?Math.max(g,n.length):n.length;if(!n.length)return'<div class="desktop-widget-empty">该相册暂无照片。</div>';const N=e(i.photosUrl||"/photos"),h=s=>{if(l)return l;const o=s?.spec?.groupName;return o&&y.find(t=>t?.metadata?.name===o)||null},p=s=>{const o=h(s);return e(o?.spec?.displayName||o?.metadata?.name||a||"图库")},m=s=>e((h(s)?.metadata?.annotations?.description||"").trim()),A=s=>(h(s)?.metadata?.annotations?.icon||"").trim()||U,L=s=>e(s?.spec?.url||""),z=s=>e(s?.spec?.displayName||""),r=(s,o)=>{const t=L(s);return t?`<img class="${o}" src="${t}" alt="${z(s)}" loading="lazy" decoding="async" fetchpriority="low">`:`<div class="${o} is-placeholder"></div>`},G=(s,o)=>`
      <div class="${o}">
        <span class="wg-photos-badge-icon">${A(s)}</span>
        <span class="wg-photos-badge-label">${p(s)}</span>
      </div>`;if(b==="small"){const s=n[0],o=m(s),t=p(s),u=c;return C({href:N,app:"",className:"wg-photos-sm",disabled:v==="preview",innerHtml:`
        ${r(s,"wg-photos-sm-img")}
        <div class="wg-photos-sm-scrim"></div>
        <div class="wg-photos-sm-top">
          ${G(s,"wg-photos-sm-badge")}
        </div>
        <div class="wg-photos-sm-bottom">
          <strong>${o||t}</strong>
          <span>${u} 张照片</span>
        </div>
      `})}if(b==="medium"){const s=n[0],o=p(s),t=m(s),u=c;return C({href:N,app:"",className:"wg-photos-md",disabled:v==="preview",innerHtml:`
        ${r(s,"wg-photos-md-img")}
        <div class="wg-photos-md-scrim"></div>
        ${G(s,"wg-photos-md-badge")}
        <div class="wg-photos-md-bottom">
          <strong class="wg-photos-md-title">${t||o}</strong>
          <span class="wg-photos-md-sub">${u} 张照片</span>
        </div>
      `})}const d=n[0],x=p(d),j=m(d),B=c,F=n.slice(1,4),k=Math.max(0,c-4),I=F.map(s=>`
    <div class="wg-photos-lg-thumb">${r(s,"wg-photos-lg-thumb-img")}</div>
  `).join(""),M=k>0?`<div class="wg-photos-lg-thumb is-more"><span>+${k}</span></div>`:"";return`
    <div class="wg-photos-lg">
      ${r(d,"wg-photos-lg-bg")}
      <div class="wg-photos-lg-scrim"></div>
      <div class="wg-photos-lg-top">
        <div class="wg-photos-lg-icon-box">${A(d)}</div>
        <span class="wg-photos-lg-kicker">${x}</span>
      </div>
      <div class="wg-photos-lg-bottom">
        <h3 class="wg-photos-lg-title">${j||x}</h3>
        <p class="wg-photos-lg-desc">${B} 张照片</p>
        <div class="wg-photos-lg-thumbs">
          ${I}${M}
        </div>
      </div>
    </div>
  `}export{D as renderWidget};
