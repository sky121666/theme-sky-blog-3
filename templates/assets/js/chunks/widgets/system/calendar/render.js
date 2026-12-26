import{n as A}from"../../../rolldown-runtime.js?v=1.1.1-rc.8&r=e45c66e338b6";function S(e,t,s){return`${e}-${String(t+1).padStart(2,"0")}-${String(s).padStart(2,"0")}`}function D(e){const t=String(e||"").trim();return t&&(t.startsWith("/")&&!t.startsWith("//")||/^https?:\/\//i.test(t))?t:"/schedule-calendar"}function b(e,t=null){const s=e instanceof Date?e:new Date,n=s.getFullYear(),a=s.getMonth(),l=s.getDate(),o=new Date(n,a,1).getDay(),p=new Date(n,a+1,0).getDate(),c=["日","一","二","三","四","五","六"],d=[];c.forEach(r=>{d.push(`<span class="desktop-widget-calendar-weekday">${r}</span>`)});for(let r=0;r<o;r+=1)d.push('<span class="desktop-widget-calendar-day is-empty"></span>');for(let r=1;r<=p;r+=1){const k=r===l?" is-today":"",i=S(n,a,r),u=t&&typeof t=="object"?t[i]:null,g=u?" is-has-schedule":"",h=u?.color?` style="--cal-schedule-dot:${u.color}"`:"";d.push(`<span class="desktop-widget-calendar-day${k}${g}"${h}>${r}</span>`)}return d.join("")}function C(e,t,s){if(!e)return"";const n=e.busy?"is-busy":"is-free",a=e.pillLabel||(e.busy?e.titles?.[0]||e.text||"日程进行中":e.text||"当前空闲");return`<a class="wg-cal-schedule-link wg-cal-schedule-pill ${n}" href="${s(t)}" title="${s(a)}"><span class="wg-cal-schedule-dot" aria-hidden="true"></span><span class="wg-cal-schedule-text">${s(a)}</span></a>`}function I({now:e}){const t=e.getHours(),s=e.getMinutes(),n=e.getSeconds()+e.getMilliseconds()/1e3,a=s*60+n,l=t%12*3600+a,o=t%12*30+a/120,p=s*6+n*.1,c=n*6,d=Array.from({length:12},(r,k)=>{const i=k+1,u=(i*30-90)*(Math.PI/180),g=40;return`<text x="${50+g*Math.cos(u)}" y="${50+g*Math.sin(u)}" text-anchor="middle" dominant-baseline="central" class="desktop-widget-clock-number">${i}</text>`}).join("");return`
    <div class="desktop-widget-clock">
      <svg viewBox="0 0 100 100" class="desktop-widget-clock-face">
        <circle cx="50" cy="50" r="49" class="desktop-widget-clock-dial"/>
        ${Array.from({length:60},(r,k)=>{const i=(k*6-90)*(Math.PI/180),u=k%5===0,g=u?44.5:46,h=48;return`<line x1="${50+g*Math.cos(i)}" y1="${50+g*Math.sin(i)}" x2="${50+h*Math.cos(i)}" y2="${50+h*Math.sin(i)}" class="desktop-widget-clock-tick${u?" is-hour":""}"/>`}).join("")}
        ${d}
        <line x1="50" y1="50" x2="50" y2="22" transform="rotate(${o} 50 50)" style="--desktop-clock-duration:43200s;--desktop-clock-delay:-${l.toFixed(3)}s;--desktop-clock-angle:${o}deg" class="desktop-widget-clock-hand is-hour"/>
        <line x1="50" y1="50" x2="50" y2="14" transform="rotate(${p} 50 50)" style="--desktop-clock-duration:3600s;--desktop-clock-delay:-${a.toFixed(3)}s;--desktop-clock-angle:${p}deg" class="desktop-widget-clock-hand is-minute"/>
        <line x1="50" y1="56" x2="50" y2="12" transform="rotate(${c} 50 50)" style="--desktop-clock-duration:60s;--desktop-clock-delay:-${n.toFixed(3)}s;--desktop-clock-angle:${c}deg" class="desktop-widget-clock-hand is-second"/>
        <circle cx="50" cy="50" r="2.2" class="desktop-widget-clock-center"/>
      </svg>
    </div>
  `}function M({now:e,escapeHtml:t,sources:s,scheduleData:n},a,l={}){const o=a?.size==="small",p=a?.size==="medium",c=l.mode==="preview"||l.preview===!0,d=c?" is-preview":"",r=`${e.getMonth()+1}月`,k=`${e.getFullYear()}年`,i=e.toLocaleDateString("zh-CN",{weekday:"long"}),u=e.toLocaleDateString("zh-CN",{day:"numeric"}),g=String(u).replace(/[^\d]/g,"")||u,h=!c&&s?.scheduleAvailable===!0?l.scheduleData??n??null:null,$=D(s?.scheduleUrl),v=C(h,$,t),w=h?`<a class="wg-cal-schedule-link wg-cal-schedule-header-link" href="${t($)}" aria-label="打开日程日历">日程</a>`:"",m=h?.occupiedDates||null;return o?`
      <div class="desktop-widget-calendar desktop-widget-calendar--mini${d}${h?" has-schedule":""}">
        <div class="desktop-widget-calendar-weekday-label">${t(i)}</div>
        <div class="desktop-widget-calendar-day-number">${t(g)}</div>
        ${v}
      </div>
    `:p?`
      <div class="desktop-widget-calendar desktop-widget-calendar--compact${d}${h?" has-schedule":""}">
        <div class="desktop-widget-calendar-left">
          <div class="desktop-widget-calendar-weekday-label">${t(i)}</div>
          <div class="desktop-widget-calendar-day-number">${t(g)}</div>
          ${v}
        </div>
        <div class="desktop-widget-calendar-right">
          <div class="desktop-widget-calendar-header">
            <span class="desktop-widget-calendar-header-month">${t(r)}</span>
            <span class="desktop-widget-calendar-header-year">${t(k)}</span>
            ${w}
          </div>
          <div class="desktop-widget-calendar-grid">${b(e,m)}</div>
        </div>
      </div>
    `:`
    <div class="desktop-widget-calendar desktop-widget-calendar--large${d}${h?" has-schedule":""}">
      <div class="desktop-widget-calendar-header">
        <span class="desktop-widget-calendar-header-month">${t(r)}</span>
        <span class="desktop-widget-calendar-header-year">${t(k)}</span>
        ${w}
      </div>
      <div class="desktop-widget-calendar-grid is-large">${b(e,m)}</div>
    </div>
  `}var _="/apis/api.schedule.calendar.sunny.dev/v1alpha1/weeks",E=3e5,T=8e3,W=/^(?:#[0-9a-fA-F]{3,8}|rgba?\([0-9.,%\s]+\))$/,f={data:null,expiresAt:0},y=null;function L(e){const t=String(e||"").trim();return W.test(t)?t:""}function P(e){if(!e||typeof e!="object")return null;const t=e.summary?.current||e.current,s=Array.isArray(e.days);if(!t&&!s)return null;const n=t?.busy===!0,a=Array.isArray(t?.titles)?t.titles.map(c=>String(c||"").trim()).filter(Boolean):[],l=String(t?.text||"").trim()||(n?"日程进行中":"当前空闲"),o=n&&a[0]||l,p={};if(s)for(const c of e.days){const d=typeof c?.date=="string"?c.date.trim():"",r=Array.isArray(c?.occupied)?c.occupied:[];!d||r.length===0||(p[d]={count:r.length,color:L(r[0]?.color)})}return{busy:n,text:l,titles:a,pillLabel:o,occupiedDates:p}}function x(){return f.data&&Date.now()<f.expiresAt?f.data:null}async function z(e={}){const{fetchImpl:t=globalThis.fetch,force:s=!1}=e;if(!s){const l=x();if(l)return l}if(y)return y;if(typeof t!="function")return null;const n=typeof AbortController=="function"?new AbortController:null,a=globalThis.setTimeout(()=>n?.abort(),T);return y=Promise.resolve().then(()=>t(_,{headers:{Accept:"application/json"},signal:n?.signal})).then(l=>l?.ok?l.json():null).then(l=>{const o=P(l);return o&&(f={data:o,expiresAt:Date.now()+E}),o}).catch(()=>null).finally(()=>{globalThis.clearTimeout(a),y=null}),y}var U=A({renderWidget:()=>j});function j(e,t,s={}){const n=s.mode==="preview"||s.preview===!0;let a=s.scheduleData??e?.scheduleData??null;return!a&&!n&&e?.sources?.scheduleAvailable===!0&&(a=x(),a||z().then(l=>{l&&e?.notifyDataChanged?.()})),M({...e,scheduleData:a},t,s)}export{I as n,U as t};
