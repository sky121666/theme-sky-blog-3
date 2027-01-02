import{n as S}from"../../../rolldown-runtime.js?v=1.1.8&r=85e1f175fbef";function D(e,t,s){return`${e}-${String(t+1).padStart(2,"0")}-${String(s).padStart(2,"0")}`}function x(e){const t=String(e||"").trim();return t&&(t.startsWith("/")&&!t.startsWith("//")||/^https?:\/\//i.test(t))?t:"/schedule-calendar"}function b(e,t=null){const s=e instanceof Date?e:new Date,n=s.getFullYear(),a=s.getMonth(),d=s.getDate(),u=new Date(n,a,1).getDay(),k=new Date(n,a+1,0).getDate(),r=["日","一","二","三","四","五","六"],c=[];r.forEach(l=>{c.push(`<span class="desktop-widget-calendar-weekday">${l}</span>`)});for(let l=0;l<u;l+=1)c.push('<span class="desktop-widget-calendar-day is-empty"></span>');for(let l=1;l<=k;l+=1){const g=l===d?" is-today":"",i=D(n,a,l),o=t&&typeof t=="object"?t[i]:null,p=o?" is-has-schedule":"",h=o?.color?` style="--cal-schedule-dot:${o.color}"`:"";c.push(`<span class="desktop-widget-calendar-day${g}${p}"${h}>${l}</span>`)}return c.join("")}function C(e,t,s){if(!e)return"";const n=e.busy?"is-busy":"is-free",a=e.pillLabel||(e.busy?e.titles?.[0]||e.text||"日程进行中":e.text||"当前空闲");return`<a class="wg-cal-schedule-link wg-cal-schedule-pill ${n}" href="${s(t)}" title="${s(a)}"><span class="wg-cal-schedule-dot" aria-hidden="true"></span><span class="wg-cal-schedule-text">${s(a)}</span></a>`}function I({now:e}){const t=e.getHours(),s=e.getMinutes(),n=e.getSeconds()+e.getMilliseconds()/1e3,a=s*60+n,d=t%12*3600+a,u=t%12*30+a/120,k=s*6+n*.1,r=n*6,c=Array.from({length:12},(l,g)=>{const i=g+1,o=(i*30-90)*(Math.PI/180),p=40;return`<text x="${50+p*Math.cos(o)}" y="${50+p*Math.sin(o)}" text-anchor="middle" dominant-baseline="central" class="desktop-widget-clock-number">${i}</text>`}).join("");return`
    <div class="desktop-widget-clock">
      <div class="desktop-widget-clock-stage">
        <svg viewBox="0 0 100 100" class="desktop-widget-clock-face" aria-hidden="true">
          <circle cx="50" cy="50" r="49" class="desktop-widget-clock-dial"/>
          ${Array.from({length:60},(l,g)=>{const i=(g*6-90)*(Math.PI/180),o=g%5===0,p=o?44.5:46,h=48;return`<line x1="${50+p*Math.cos(i)}" y1="${50+p*Math.sin(i)}" x2="${50+h*Math.cos(i)}" y2="${50+h*Math.sin(i)}" class="desktop-widget-clock-tick${o?" is-hour":""}"/>`}).join("")}
          ${c}
        </svg>
        <span style="--desktop-clock-duration:43200s;--desktop-clock-delay:-${d.toFixed(3)}s;--desktop-clock-angle:${u}deg" class="desktop-widget-clock-hand is-hour" aria-hidden="true"></span>
        <span style="--desktop-clock-duration:3600s;--desktop-clock-delay:-${a.toFixed(3)}s;--desktop-clock-angle:${k}deg" class="desktop-widget-clock-hand is-minute" aria-hidden="true"></span>
        <span style="--desktop-clock-duration:60s;--desktop-clock-delay:-${n.toFixed(3)}s;--desktop-clock-angle:${r}deg" class="desktop-widget-clock-hand is-second" aria-hidden="true"></span>
        <span class="desktop-widget-clock-center" aria-hidden="true"></span>
      </div>
    </div>
  `}function M({now:e,escapeHtml:t,sources:s,scheduleData:n},a,d={}){const u=a?.size==="small",k=a?.size==="medium",r=d.mode==="preview"||d.preview===!0,c=r?" is-preview":"",l=`${e.getMonth()+1}月`,g=`${e.getFullYear()}年`,i=e.toLocaleDateString("zh-CN",{weekday:"long"}),o=e.toLocaleDateString("zh-CN",{day:"numeric"}),p=String(o).replace(/[^\d]/g,"")||o,h=!r&&s?.scheduleAvailable===!0?d.scheduleData??n??null:null,v=x(s?.scheduleUrl),$=C(h,v,t),w=h?`<a class="wg-cal-schedule-link wg-cal-schedule-header-link" href="${t(v)}" aria-label="打开日程日历">日程</a>`:"",m=h?.occupiedDates||null;return u?`
      <div class="desktop-widget-calendar desktop-widget-calendar--mini${c}${h?" has-schedule":""}">
        <div class="desktop-widget-calendar-weekday-label">${t(i)}</div>
        <div class="desktop-widget-calendar-day-number">${t(p)}</div>
        ${$}
      </div>
    `:k?`
      <div class="desktop-widget-calendar desktop-widget-calendar--compact${c}${h?" has-schedule":""}">
        <div class="desktop-widget-calendar-left">
          <div class="desktop-widget-calendar-weekday-label">${t(i)}</div>
          <div class="desktop-widget-calendar-day-number">${t(p)}</div>
          ${$}
        </div>
        <div class="desktop-widget-calendar-right">
          <div class="desktop-widget-calendar-header">
            <span class="desktop-widget-calendar-header-month">${t(l)}</span>
            <span class="desktop-widget-calendar-header-year">${t(g)}</span>
            ${w}
          </div>
          <div class="desktop-widget-calendar-grid">${b(e,m)}</div>
        </div>
      </div>
    `:`
    <div class="desktop-widget-calendar desktop-widget-calendar--large${c}${h?" has-schedule":""}">
      <div class="desktop-widget-calendar-header">
        <span class="desktop-widget-calendar-header-month">${t(l)}</span>
        <span class="desktop-widget-calendar-header-year">${t(g)}</span>
        ${w}
      </div>
      <div class="desktop-widget-calendar-grid is-large">${b(e,m)}</div>
    </div>
  `}var _="/apis/api.schedule.calendar.sunny.dev/v1alpha1/weeks",E=3e5,T=8e3,W=/^(?:#[0-9a-fA-F]{3,8}|rgba?\([0-9.,%\s]+\))$/,y={data:null,expiresAt:0},f=null;function L(e){const t=String(e||"").trim();return W.test(t)?t:""}function P(e){if(!e||typeof e!="object")return null;const t=e.summary?.current||e.current,s=Array.isArray(e.days);if(!t&&!s)return null;const n=t?.busy===!0,a=Array.isArray(t?.titles)?t.titles.map(r=>String(r||"").trim()).filter(Boolean):[],d=String(t?.text||"").trim()||(n?"日程进行中":"当前空闲"),u=n&&a[0]||d,k={};if(s)for(const r of e.days){const c=typeof r?.date=="string"?r.date.trim():"",l=Array.isArray(r?.occupied)?r.occupied:[];!c||l.length===0||(k[c]={count:l.length,color:L(l[0]?.color)})}return{busy:n,text:d,titles:a,pillLabel:u,occupiedDates:k}}function A(){return y.data&&Date.now()<y.expiresAt?y.data:null}async function z(e={}){const{fetchImpl:t=globalThis.fetch,force:s=!1}=e;if(!s){const d=A();if(d)return d}if(f)return f;if(typeof t!="function")return null;const n=typeof AbortController=="function"?new AbortController:null,a=globalThis.setTimeout(()=>n?.abort(),T);return f=Promise.resolve().then(()=>t(_,{headers:{Accept:"application/json"},signal:n?.signal})).then(d=>d?.ok?d.json():null).then(d=>{const u=P(d);return u&&(y={data:u,expiresAt:Date.now()+E}),u}).catch(()=>null).finally(()=>{globalThis.clearTimeout(a),f=null}),f}var U=S({renderWidget:()=>j});function j(e,t,s={}){const n=s.mode==="preview"||s.preview===!0;let a=s.scheduleData??e?.scheduleData??null;return!a&&!n&&e?.sources?.scheduleAvailable===!0&&(a=A(),a||z().then(d=>{d&&e?.notifyDataChanged?.()})),M({...e,scheduleData:a},t,s)}export{I as n,U as t};
