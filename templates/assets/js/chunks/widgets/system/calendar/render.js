import{n as w}from"../../../rolldown-runtime.js?v=1.0.0&r=f6b4bd94f106";function h(s){const e=s instanceof Date?s:new Date,n=e.getFullYear(),d=e.getMonth(),c=e.getDate(),p=new Date(n,d,1).getDay(),o=new Date(n,d+1,0).getDate(),l=["日","一","二","三","四","五","六"],a=[];l.forEach(t=>{a.push(`<span class="desktop-widget-calendar-weekday">${t}</span>`)});for(let t=0;t<p;t+=1)a.push('<span class="desktop-widget-calendar-day is-empty"></span>');for(let t=1;t<=o;t+=1){const g=t===c?" is-today":"";a.push(`<span class="desktop-widget-calendar-day${g}">${t}</span>`)}return a.join("")}function m({now:s}){const e=s.getHours(),n=s.getMinutes(),d=s.getSeconds()+s.getMilliseconds()/1e3,c=n*60+d,p=e%12*3600+c,o=e%12*30+c/120,l=n*6+d*.1,a=d*6,t=Array.from({length:12},(g,r)=>{const i=r+1,k=(i*30-90)*(Math.PI/180),y=40;return`<text x="${50+y*Math.cos(k)}" y="${50+y*Math.sin(k)}" text-anchor="middle" dominant-baseline="central" class="desktop-widget-clock-number">${i}</text>`}).join("");return`
    <div class="desktop-widget-clock">
      <svg viewBox="0 0 100 100" class="desktop-widget-clock-face">
        <circle cx="50" cy="50" r="49" class="desktop-widget-clock-dial"/>
        ${Array.from({length:60},(g,r)=>{const i=(r*6-90)*(Math.PI/180),k=r%5===0,y=k?44.5:46,u=48;return`<line x1="${50+y*Math.cos(i)}" y1="${50+y*Math.sin(i)}" x2="${50+u*Math.cos(i)}" y2="${50+u*Math.sin(i)}" class="desktop-widget-clock-tick${k?" is-hour":""}"/>`}).join("")}
        ${t}
        <line x1="50" y1="50" x2="50" y2="22" transform="rotate(${o} 50 50)" style="--desktop-clock-duration:43200s;--desktop-clock-delay:-${p.toFixed(3)}s" class="desktop-widget-clock-hand is-hour"/>
        <line x1="50" y1="50" x2="50" y2="14" transform="rotate(${l} 50 50)" style="--desktop-clock-duration:3600s;--desktop-clock-delay:-${c.toFixed(3)}s" class="desktop-widget-clock-hand is-minute"/>
        <line x1="50" y1="56" x2="50" y2="12" transform="rotate(${a} 50 50)" style="--desktop-clock-duration:60s;--desktop-clock-delay:-${d.toFixed(3)}s" class="desktop-widget-clock-hand is-second"/>
        <circle cx="50" cy="50" r="2.2" class="desktop-widget-clock-center"/>
      </svg>
    </div>
  `}function v({now:s,escapeHtml:e},n,d={}){const c=n?.size==="small",p=n?.size==="medium",o=d.mode==="preview"||d.preview===!0?" is-preview":"",l=`${s.getMonth()+1}月`,a=`${s.getFullYear()}年`,t=s.toLocaleDateString("zh-CN",{weekday:"long"}),g=s.toLocaleDateString("zh-CN",{day:"numeric"}),r=String(g).replace(/[^\d]/g,"")||g;return c?`
      <div class="desktop-widget-calendar desktop-widget-calendar--mini${o}">
        <div class="desktop-widget-calendar-weekday-label">${e(t)}</div>
        <div class="desktop-widget-calendar-day-number">${e(r)}</div>
      </div>
    `:p?`
      <div class="desktop-widget-calendar desktop-widget-calendar--compact${o}">
        <div class="desktop-widget-calendar-left">
          <div class="desktop-widget-calendar-weekday-label">${e(t)}</div>
          <div class="desktop-widget-calendar-day-number">${e(r)}</div>
        </div>
        <div class="desktop-widget-calendar-right">
          <div class="desktop-widget-calendar-header">
            <span class="desktop-widget-calendar-header-month">${e(l)}</span>
            <span class="desktop-widget-calendar-header-year">${e(a)}</span>
          </div>
          <div class="desktop-widget-calendar-grid">${h(s)}</div>
        </div>
      </div>
    `:`
    <div class="desktop-widget-calendar desktop-widget-calendar--large${o}">
      <div class="desktop-widget-calendar-header">
        <span class="desktop-widget-calendar-header-month">${e(l)}</span>
        <span class="desktop-widget-calendar-header-year">${e(a)}</span>
      </div>
      <div class="desktop-widget-calendar-grid is-large">${h(s)}</div>
    </div>
  `}var x=w({renderWidget:()=>v});export{m as n,x as t};
