const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["js/chunks/preview.js?v=1.1.2-rc.1&r=02e51ab015bc","js/chunks/sanitize.js?v=1.1.2-rc.1&r=02e51ab015bc","js/shell-core/index.js","js/chunks/rolldown-runtime.js?v=1.1.2-rc.1&r=02e51ab015bc","js/chunks/shared/core-shared.js?v=1.1.2-rc.1&r=02e51ab015bc","css/shell-core/index.css","js/chunks/save.js?v=1.1.2-rc.1&r=02e51ab015bc"])))=>i.map(i=>d[i]);
import{n as ie}from"../rolldown-runtime.js?v=1.1.2-rc.1&r=02e51ab015bc";import{n as me,t as be}from"../sanitize.js?v=1.1.2-rc.1&r=02e51ab015bc";import{c as Y,j as ve,s as ye}from"../../shell-core/index.js?v=1.1.2-rc.1&r=02e51ab015bc";import{Y as P,it as Se,tt as fe}from"../shared/core-shared.js?v=1.1.2-rc.1&r=02e51ab015bc";var we=ie({makeThemeIcon:()=>Te,sanitizeIconSvg:()=>W}),I="http://www.w3.org/2000/svg",$e=1e5,ke=/^[a-z0-9]+(?:-[a-z0-9]+)*:[a-z0-9]+(?:-[a-z0-9]+)*$/,xe=/^[A-Za-z_][A-Za-z0-9_.-]{0,127}$/,J=/^[\d\s.,+eE%-]+$/,X=new Set(["svg","g","path","rect","circle","ellipse","line","polyline","polygon","defs","linearGradient","radialGradient","stop","clipPath","mask","use"]),_e=new Set(["x","y","x1","x2","y1","y2","cx","cy","r","rx","ry","fx","fy","fr","stroke-width","stroke-miterlimit","stroke-dasharray","stroke-dashoffset","opacity","fill-opacity","stroke-opacity","stop-opacity","offset","pathLength"]),Ae={"fill-rule":["nonzero","evenodd"],"clip-rule":["nonzero","evenodd"],"stroke-linecap":["butt","round","square"],"stroke-linejoin":["miter","round","bevel"],gradientUnits:["userSpaceOnUse","objectBoundingBox"],clipPathUnits:["userSpaceOnUse","objectBoundingBox"],maskUnits:["userSpaceOnUse","objectBoundingBox"],maskContentUnits:["userSpaceOnUse","objectBoundingBox"],spreadMethod:["pad","reflect","repeat"],"vector-effect":["none","non-scaling-stroke"]};function Q(t){return/^(?:#[\da-f]{3,8}|[a-z]+|(?:rgb|rgba|hsl|hsla)\([\d\s.,%+/-]+\))$/i.test(t)}function Ce(t,a,s){if(t==="id")return s.has(a)?a:"";if(["href","fill","stroke","clip-path","mask"].includes(t)){const e=t==="href"?/^#(.+)$/.exec(a):/^url\(#([^\s)]+)\)$/.exec(a);return e?s.has(e[1])?a:"":t==="href"||t==="clip-path"||t==="mask"?"":Q(a)?a:""}if(t==="color"||t==="stop-color")return Q(a)?a:"";if(_e.has(t))return J.test(a)?a:"";if(t==="width"||t==="height")return/^(?:\d+(?:\.\d+)?)(?:px|em|%)?$/.test(a)?a:"";if(t==="viewBox"){const e=a.trim().split(/[\s,]+/).map(Number);return e.length===4&&e.every(Number.isFinite)&&e[2]>0&&e[3]>0?e.join(" "):""}return t==="d"?/^[MmZzLlHhVvCcSsQqTtAa\d\s.,+eE-]+$/.test(a)?a:"":t==="points"?J.test(a)?a:"":t==="transform"||t==="gradientTransform"?/^(?:(?:matrix|translate|scale|rotate|skewX|skewY)\([\d\s.,+eE-]+\)[\s,]*)+$/.test(a)?a:"":t==="preserveAspectRatio"?/^(?:none|x(?:Min|Mid|Max)Y(?:Min|Mid|Max)(?: (?:meet|slice))?)$/.test(a)?a:"":Ae[t]?.includes(a)?a:""}function Pe(t,a){const s=new Map;for(const o of t.querySelectorAll("[id]")){const r=o.getAttribute("id");s.has(r)||s.set(r,`theme-icon-id${s.size}`),o.setAttribute("id",s.get(r))}const e=[];for(const o of[t,...t.querySelectorAll("*")])for(const r of[...o.attributes]){const p=/^(?:url\(#([^\s)]+)\)|#(.+))$/.exec(r.value),c=p?.[1]||p?.[2];if(!c||!s.has(c)||!["href","fill","stroke","clip-path","mask"].includes(r.name))continue;const u=s.get(c);o.setAttribute(r.name,r.name==="href"?`#${u}`:`url(#${u})`),e.push([o,r.name,u])}let n=2166136261;for(const o of a.serializeToString(t))n=Math.imul(n^o.charCodeAt(0),16777619)>>>0;const i=`theme-icon-${n.toString(16)}-`;for(const o of t.querySelectorAll("[id]"))o.setAttribute("id",o.getAttribute("id").replace("theme-icon-",i));for(const[o,r,p]of e){const c=p.replace("theme-icon-",i);o.setAttribute(r,r==="href"?`#${c}`:`url(#${c})`)}}function W(t){if(typeof t!="string"||!t.trim()||t.length>$e||/<!DOCTYPE|<!ENTITY/i.test(t)||typeof DOMParser>"u"||typeof XMLSerializer>"u")return"";try{const a=new DOMParser().parseFromString(t,"image/svg+xml"),s=a.documentElement;if(!s||s.localName!=="svg"||s.prefix||s.namespaceURI&&s.namespaceURI!==I||a.querySelector("parsererror"))return"";const e=[s,...s.querySelectorAll("*")];if(e.length>512)return"";const n=new Set(e.filter(u=>X.has(u.localName)&&!u.prefix&&(!u.namespaceURI||u.namespaceURI===I)).map(u=>u.getAttribute("id")).filter(u=>u&&xe.test(u))),i=a.implementation.createDocument(I,"svg",null),o=(u,m=0)=>{if(m>32||!X.has(u.localName)||u.prefix||u.namespaceURI&&u.namespaceURI!==I)return null;const w=i.createElementNS(I,u.localName);for(const v of[...u.attributes]){const $=v.name==="xlink:href"?"href":v.name;if(v.namespaceURI&&v.namespaceURI!=="http://www.w3.org/1999/xlink")continue;const h=Ce($,v.value.trim(),n);h&&w.setAttribute($,h)}for(const v of u.children){const $=o(v,m+1);$&&w.appendChild($)}return w},r=o(s);if(!r||!r.querySelector("path, rect, circle, ellipse, line, polyline, polygon"))return"";r.removeAttribute("id");const p=new Set([...r.querySelectorAll("[id]")].map(u=>u.getAttribute("id")));for(const u of[r,...r.querySelectorAll("*")])for(const m of[...u.attributes]){if(!["href","fill","stroke","clip-path","mask"].includes(m.name))continue;const w=m.name==="href"?/^#(.+)$/.exec(m.value):/^url\(#(.+)\)$/.exec(m.value);w&&!p.has(w[1])&&u.removeAttribute(m.name)}const c=new XMLSerializer;return Pe(r,c),c.serializeToString(r)}catch{return""}}function Te(t,{color:a="",width:s=24}={}){const e=W(t?.svg);if(!e)return"";const n=Number(s),i=String(Number.isFinite(n)?Math.max(16,Math.min(64,Math.round(n))):24),o=typeof a=="string"&&/^(?:#[\da-f]{3}|#[\da-f]{6})$/i.test(a.trim())?a.trim().toUpperCase():"",r=new DOMParser().parseFromString(e,"image/svg+xml");return r.documentElement.setAttribute("width",i),r.documentElement.setAttribute("height",i),o?r.documentElement.setAttribute("color",o):r.documentElement.removeAttribute("color"),{value:new XMLSerializer().serializeToString(r.documentElement),name:typeof t.name=="string"&&ke.test(t.name)?t.name:"",width:i,color:o}}var Z="/themes/theme-sky-blog-3/assets/images";function x(t,a){return{value:t,label:a,render:`${Z}/wallpaper-presets/${t}.webp`,image:`${Z}/wallpapers/${t}.webp`}}var j=Object.freeze([x("tahoe-dawn","晨雾丝绸"),x("tahoe-blue","液态湖光"),x("alpine-lilac","棱镜虹彩"),x("golden-amber","沙丘金影"),x("sequoia-mist","红杉云海"),x("sonoma-sunset","晚霞流光"),x("deep-sea","极光冰川"),x("graphite-night","黑曜星潮")]);function Ee(t){const a=typeof t=="string"?t.trim():"";return j.find(s=>s.value===a)??j[0]}function Ie(t){return Ee(t).value}var O=Object.freeze(["image/png","image/jpeg","image/webp"]),Re=Object.freeze(["image/png","image/jpeg","image/webp","image/gif","image/svg+xml"]),Oe="rgba(88, 92, 100, 0.66)",Me="rgba(70, 74, 82, 0.72)",qe=Object.freeze([{id:"moments",label:"瞬间",icon:"lucide:aperture"},{id:"photos",label:"图库",icon:"lucide:images"},{id:"links",label:"友链",icon:"lucide:link-2"},{id:"docsme",label:"文档",icon:"lucide:book-open-text"},{id:"douban",label:"豆瓣",icon:"lucide:clapperboard"},{id:"bangumis",label:"追番",icon:"lucide:tv"},{id:"steam",label:"Steam",icon:"lucide:gamepad-2"},{id:"equipments",label:"装备",icon:"lucide:cpu"},{id:"shop",label:"商城",icon:"lucide:shopping-bag"},{id:"music",label:"音乐",icon:"lucide:music"},{id:"schedule",label:"日程",icon:"lucide:calendar-clock"}]),vt=qe.map(t=>t.id),ee=Object.freeze([{value:"time-only",label:"仅时间",description:"例如 14:30",icon:"lucide:clock"},{value:"time-seconds",label:"时间含秒",description:"例如 14:30:05",icon:"lucide:timer"},{value:"date-time",label:"日期 + 时间",description:"例如 12月7日 14:30",icon:"lucide:calendar-clock"},{value:"weekday-date-time",label:"星期 + 日期 + 时间",description:"例如 周一 12月7日 14:30",icon:"lucide:calendar-days"},{value:"month-day-weekday-time",label:"月日 + 星期 + 时间",description:"macOS 标准顶栏时间样式",icon:"lucide:apple"}]),k=t=>Object.freeze(t.map(([a,s])=>Object.freeze({value:a,label:s}))),l=(t,a,s,e,n,i={})=>Object.freeze({v1Path:t,pane:a,label:s,type:e,default:n,writable:i.writable??!0,consoleOnly:!1,...t.startsWith("pages.")?{app:t.split(".")[1]}:{},...i}),Le=Object.freeze([l("general.logo.icon","menu-control","应用图标","icon",""),l("general.logo.title","menu-control","应用名称","text",""),l("general.navigation.header_menu_name","navigation","顶栏菜单","menu","",{source:"menus"}),l("general.navigation.dock_menu_name","desktop-dock","Dock 菜单","menu","",{source:"menus"}),l("general.startup.mode","startup","启动方式","select","direct",{options:[{value:"direct",label:"普通显示",description:"零延迟直接呈现桌面与窗口"},{value:"boot",label:"开机启动",description:"在完整首次访问时播放短暂 macOS 启动过渡"}]}),l("general.startup.frequency","startup","播放频率","select","tab_once",{options:[{value:"tab_once",label:"每个标签页首次",description:"同一浏览器标签页仅播放一次",icon:"lucide:app-window"},{value:"every_reload",label:"首次及每次主动刷新",description:"每次浏览器完整刷新时重播",icon:"lucide:rotate-cw"}]}),l("general.startup.logo_mode","startup","启动标识","select","apple",{options:[{value:"apple",label:"苹果标识",description:"经典 macOS 启动标志",icon:"lucide:apple"},{value:"site",label:"站点标识",description:"自动读取站点 Logo",icon:"lucide:globe"},{value:"custom",label:"自定义图片",description:"使用单独上传的启动徽标",icon:"lucide:image"}]}),l("general.startup.logo_url","startup","自定义启动图片","image","",{accepts:O}),l("general.developer.debug_mode","advanced","调试模式","boolean",!1)]),De=Object.freeze([l("visual.color_scheme","appearance","默认外观模式","select","system",{options:k([["system","跟随系统"],["light","浅色"],["dark","深色"]])}),l("visual.enable_frontend_setting","appearance","允许访客切换外观","boolean",!0),l("visual.glass_clarity","appearance","玻璃强度","number",50,{min:0,max:100,step:1}),l("visual.glass_tint_light","appearance","浅色着色","number",1,{min:0,max:1.5,step:.05}),l("visual.glass_tint_dark","appearance","深色着色","number",1,{min:0,max:1.5,step:.05}),l("visual.glass_edge_refraction","appearance","边缘微折射","boolean",!0),l("visual.palette.mode","appearance","配色模式","select","preset",{options:k([["preset","内置"],["custom","自定义"]])}),l("visual.palette.preset","appearance","内置配色","select","blue",{options:k([["blue","海蓝"],["purple","紫藤"],["pink","玫粉"],["red","樱红"],["orange","琥珀"],["yellow","麦黄"],["green","森绿"],["graphite","石墨"]])}),l("visual.palette.accent_color","appearance","全局强调色","color","#2E5FBD"),l("visual.palette.selection_color","appearance","选中态颜色","color","#244D9B"),l("visual.palette.folder_color1","appearance","文件夹主色调","color","#4A90E2"),l("visual.palette.folder_color2","appearance","文件夹阴影层","color","#64B5F6"),l("visual.palette.folder_color3","appearance","文件夹亮部层","color","#90CAF9"),l("visual.background.mode","wallpaper","背景模式","select","preset",{options:k([["preset","内置"],["solid","纯色"],["image","图片"]])}),l("visual.background.preset","wallpaper","内置背景","select","tahoe-dawn",{options:j.map(({value:t,label:a})=>({value:t,label:a}))}),l("visual.background.flow","wallpaper","动态光影","boolean",!0),l("visual.background.image_url","wallpaper","桌面背景图","image","",{accepts:Re}),l("visual.background.solid_color","wallpaper","桌面纯色","color","#0f172a"),l("visual.typography.cjk_autospace","appearance","中西文间距","boolean",!0),l("visual.typography.tabular_nums","appearance","等宽数字","boolean",!0)]),Ne=Object.freeze([l("desktop.menubar.search_enabled","menu-control","显示搜索","boolean",!0),l("desktop.menubar.auth_enabled","menu-control","登录入口","boolean",!0),l("desktop.menubar.mobile_menu_enabled","menu-control","手机端菜单","boolean",!0),l("desktop.menubar.login_label","menu-control","登录文案","text","登录"),l("desktop.menubar.time_enabled","menu-control","显示时间","boolean",!0),l("desktop.menubar.time_desktop_preset","menu-control","桌面时间格式","select","month-day-weekday-time",{options:ee}),l("desktop.menubar.time_mobile_preset","menu-control","手机时间格式","select","time-only",{options:ee}),l("desktop.menubar.time_hour_cycle","menu-control","小时制","select",12,{options:k([[12,"12 小时"],[24,"24 小时"]])}),l("desktop.menubar.icons.mobile_menu","menu-control","菜单按钮图标","icon",""),l("desktop.menubar.icons.search","menu-control","搜索按钮图标","icon",""),l("desktop.menubar.icons.auth","menu-control","登录按钮图标","icon",""),l("desktop.menubar.icons.theme_light","menu-control","浅色模式图标","icon",""),l("desktop.menubar.icons.theme_dark","menu-control","深色模式图标","icon",""),l("desktop.menubar.dropdown_light_bg","menu-control","二级菜单浅色背景","css-color",Oe),l("desktop.menubar.dropdown_dark_bg","menu-control","二级菜单深色背景","css-color",Me),l("desktop.dock.settings_enabled","desktop-dock","系统设置入口","boolean",!0),l("desktop.dock.show_labels","desktop-dock","显示图标名称","boolean",!0),l("desktop.dock.magnification","desktop-dock","图标放大","boolean",!0),l("desktop.dock.icon_size","desktop-dock","图标大小","number",48,{min:36,max:64,step:2}),l("desktop.dock.icon_gap","desktop-dock","图标间距","number",4,{min:2,max:12,step:1}),l("desktop.dock.dock_padding","desktop-dock","面板内边距","number",6,{min:4,max:16,step:1}),l("desktop.dock.magnification_scale","desktop-dock","放大倍率","number",1.4,{min:1,max:2,step:.1}),l("desktop.dock.glass_blur","desktop-dock","背景模糊","number",60,{min:20,max:100,step:5}),l("desktop.dock.glass_opacity","desktop-dock","背景不透明度","number",28,{min:10,max:80,step:2}),l("desktop.notification_center.title","notifications","登录后名称","text","通知中心"),l("desktop.notification_center.guest_title","notifications","访客名称","text","小组件"),l("desktop.notification_center.default_open","notifications","默认展开","boolean",!1)]),ze=l("widgets.icons.arrange_direction","widgets","图标整理方向","select","right",{options:k([["left","靠左"],["right","靠右"]])}),Be=Object.freeze([l("widgets.behavior.enabled","widgets","启用桌面小组件","boolean",!0),l("widgets.behavior.hide_on_mobile","widgets","手机端隐藏","boolean",!1),l("widgets.behavior.edit_enabled","widgets","允许编辑布局","boolean",!0),l("widgets.behavior.fallback_cover","widgets","组件回退封面","image","",{accepts:O}),l("widgets.weather.city_name","widgets","默认城市","text","北京"),l("widgets.weather.refresh_minutes","widgets","天气刷新间隔（分钟）","number",30,{min:10,max:180,step:1}),ze,l("widgets.icons.custom_icons","widgets","自定义桌面图标","custom-icons",[]),l("widgets.icons.categories","widgets","桌面分类文件夹","content-list",[],{source:"categories"}),l("widgets.icons.tags","widgets","桌面标签文件夹","content-list",[],{source:"tags"}),l("widgets.icons.posts","widgets","桌面文章文稿","content-list",[],{source:"posts"}),l("widgets.icons.single_pages","widgets","桌面独立单页","content-list",[],{source:"singlepages"}),l("widgets.layout_json","widgets","已发布默认桌面布局","external-editor","",{writable:!1,editor:"desktop-layout"})]),Ue=Object.freeze([l("pages.reader.show_toc","apps","显示文章大纲目录","boolean",!0),l("pages.reader.show_copyright","apps","默认显示版权声明卡","boolean",!1),l("pages.reader.default_license","apps","默认知识共享协议名称","text","CC BY-NC-SA 4.0"),l("pages.reader.default_license_url","apps","默认知识共享协议链接","url","https://creativecommons.org/licenses/by-nc-sa/4.0/"),l("pages.reader.show_ai_disclosure","apps","展示文章 AI 参与声明横幅","boolean",!0),l("pages.archives.default_view","apps","归档默认视图","select","split",{options:[{value:"split",label:"Finder 分栏列表视图",description:"高密度年份导航与列表检索",icon:"lucide:columns-2"},{value:"time-machine",label:"Time Machine 时光机景深栈",description:"macOS 经典年份叠卡穿梭视图",icon:"lucide:history"}]}),l("pages.archives.enable_time_machine","apps","启用归档时光机视图切换","boolean",!0),l("pages.auth.lockscreen_clock","apps","锁屏登录页显示大号景深时钟","boolean",!0),l("pages.auth.lockscreen_glass_card","apps","锁屏登录主卡采用 macOS 27 L1 液态玻璃","boolean",!0)]),je=Object.freeze([l("plugins.moments.cover.image_url","apps","瞬间封面图片","image","",{app:"moments",accepts:O}),l("plugins.moments.profile.display_name","apps","瞬间封面名称","text","",{app:"moments"}),l("plugins.moments.profile.subtitle","apps","瞬间封面副标题","text","",{app:"moments"}),l("plugins.moments.style.color_mode","apps","瞬间配色模式","select","wechat",{app:"moments",options:k([["wechat","微信风格"],["theme","跟随主题"]])}),l("plugins.moments.publish.enabled","apps","启用瞬间前端发布","boolean",!0,{app:"moments"}),l("plugins.moments.publish.image_upload","apps","瞬间图片上传","boolean",!0,{app:"moments"}),l("plugins.moments.publish.video_upload","apps","瞬间视频上传","boolean",!0,{app:"moments"}),l("plugins.moments.publish.audio_upload","apps","瞬间音频上传","boolean",!0,{app:"moments"}),l("plugins.photos.enable_coverflow","apps","启用图库精选相册 CoverFlow 展廊","boolean",!0,{app:"photos"}),l("plugins.photos.default_layout","apps","图库默认网格布局","select","masonry",{app:"photos",options:k([["masonry","自适应瀑布流"],["grid","等比规整网格"]])}),l("plugins.links.profile.display_name","apps","全部友链标题","text","",{app:"links"}),l("plugins.docsme.enable_3d_bookshelf","apps","启用文档书架 3D 悬停微翻页封面","boolean",!0,{app:"docsme"}),l("plugins.douban.profile.icon","apps","书影音图标","icon","",{app:"douban"}),l("plugins.douban.profile.display_name","apps","书影音标题","text","",{app:"douban"}),l("plugins.douban.profile.subtitle","apps","书影音说明","textarea","",{app:"douban"}),l("plugins.douban.style.color_mode","apps","书影音配色模式","select","douban",{app:"douban",options:k([["douban","豆瓣绿"],["theme","跟随主题"]])}),l("plugins.douban.enable_3d_books","apps","读书分类启用 3D 立体书脊悬停微翻页","boolean",!0,{app:"douban"}),l("plugins.bangumis.default_tab","apps","追番默认筛选标签","select","watching",{app:"bangumis",options:k([["watching","在看"],["wish","想看"],["done","已看"]])}),l("plugins.steam.cover.image_url","apps","Steam 背景图片","image","",{app:"steam",accepts:O}),l("plugins.equipments.profile.display_name","apps","全部装备标题","text","",{app:"equipments"}),l("plugins.equipments.profile.subtitle","apps","全部装备描述","textarea","",{app:"equipments"}),l("plugins.equipments.default_card_finish","apps","装备页默认 3D 卡面光学材质","select","holo-iridescent",{app:"equipments",options:k([["holo-iridescent","棱镜 × 虹彩（旗舰全息）"],["holo","棱镜折射"],["iridescent","柔光虹彩"],["pearl","珠光陶瓷"],["sparkle","星闪微粒"],["chrome","阳极镜铬"],["etched","精密蚀刻"]])}),l("plugins.shop.display.show_description","apps","显示商品简介","boolean",!0,{app:"shop"}),l("plugins.shop.display.dock_entry_enabled","apps","在 Dock 中显示商店","boolean",!1,{app:"shop"}),l("plugins.shop.navigation.sidebar_categories","apps","侧栏精选分类","content-list",[],{app:"shop",source:"shopCategories"}),l("plugins.shop.navigation.category_appearances","apps","分类图标与颜色","category-appearances",[],{app:"shop"}),l("plugins.shop.home.hero_product","apps","首页主推商品","text","",{app:"shop",source:"shopProducts"}),l("plugins.shop.home.hero_image","apps","主推宣传图","image","",{app:"shop",accepts:O}),l("plugins.shop.home.hero_title","apps","主推标题","text","",{app:"shop"}),l("plugins.shop.home.hero_description","apps","主推简介","textarea","",{app:"shop"}),l("plugins.shop.home.featured_products","apps","首页双推荐","content-list",[],{app:"shop",source:"shopProducts",maxCount:2}),l("plugins.shop.home.compact_products","apps","首页商品行","content-list",[],{app:"shop",source:"shopProducts"}),l("plugins.shop.home.preview_products","apps","首页预览图集","content-list",[],{app:"shop",source:"shopProducts"}),l("plugins.shop.enable_coverflow","apps","启用商城探索页精选专题 CoverFlow 展廊","boolean",!0,{app:"shop"}),l("plugins.music.enabled","apps","音乐播放器集成","boolean",!0,{app:"music"}),l("plugins.music.player_mode","apps","播放器形态","select","both",{app:"music",options:k([["menubar","仅顶栏"],["floating","仅悬浮黑胶"],["both","同时显示"]])}),l("plugins.schedule.widget_integration","apps","日历小组件联动","boolean",!0,{app:"schedule"}),l("plugins.schedule.view_style","apps","周历视图风格","select","cockpit",{app:"schedule",options:k([["cockpit","时间轴风格"],["calendar","周历网格风格"]])})]),Fe=Object.freeze([...Le,...De,...Ne,...Be,...Ue,...je]),D=Object.freeze([{id:"appearance",label:"外观",detail:"选择外观模式、液态玻璃透明度与桌面配色",keywords:["主题","深色","浅色","强调色","文件夹","玻璃","透明度","折射"],icon:"icon-[lucide--palette]",color:"purple",group:"personalization"},{id:"wallpaper",label:"墙纸",detail:"设置桌面的背景图片或颜色",keywords:["壁纸","背景","图片","纯色"],icon:"icon-[lucide--image]",color:"blue",group:"personalization"},{id:"desktop-dock",label:"Dock",detail:"管理 Dock 快捷入口与外观",keywords:["程序坞","图标","快捷入口","系统设置","放大"],icon:"icon-[lucide--panel-bottom]",color:"blue",group:"personalization"},{id:"menu-control",label:"菜单栏",detail:"设置品牌标识、工具按钮与时间",keywords:["顶栏","品牌","搜索","登录","时间","控制中心"],icon:"icon-[lucide--panel-top]",color:"gray",group:"desktop"},{id:"navigation",label:"导航菜单",detail:"选择菜单栏使用的后台菜单",keywords:["导航","菜单来源"],icon:"icon-[lucide--navigation]",color:"blue",group:"desktop"},{id:"widgets",label:"小组件",detail:"管理桌面小组件、图标与布局",keywords:["组件","天气","城市","封面","桌面","分类","标签","文章","单页","布局"],icon:"icon-[lucide--layout-grid]",color:"green",group:"desktop"},{id:"notifications",label:"通知中心",detail:"设置通知中心名称与展开方式",keywords:["侧边栏","通知","访客"],icon:"icon-[lucide--bell]",color:"red",group:"desktop"},{id:"startup",label:"首屏加载",detail:"选择首屏显示方式与开机效果",keywords:["首屏","加载","开机","动画","启动"],icon:"icon-[lucide--power]",color:"gray",group:"system"},{id:"apps",label:"应用",detail:"设置阅读、归档、登录和插件应用",keywords:["阅读","归档","时光机","瞬间","豆瓣","书影音","友链","Steam","装备","商城","商店","音乐","播放器","日程","日历"],icon:"icon-[lucide--app-window]",color:"orange",group:"system"},{id:"advanced",label:"高级",detail:"管理调试选项",keywords:["调试","日志"],icon:"icon-[lucide--settings-2]",color:"gray",group:"system"}].map(Object.freeze)),f=Object.freeze(Fe.map(t=>Object.freeze({...t,path:t.v1Path}))),oe=Object.freeze([["folder","文件夹"],["sparkles","灵感"],["code","代码"],["palette","设计"],["book-open","阅读"],["music","音乐"],["gamepad-2","游戏"],["camera","摄影"],["package","商品"],["wrench","工具"]].map(([t,a])=>Object.freeze({value:t,label:a}))),re=new Set(oe.map(({value:t})=>t)),H=t=>t!==null&&typeof t=="object"&&!Array.isArray(t),le=t=>{const a=H(t)?t.id??t.name??t.value:t;return typeof a=="string"||typeof a=="number"?String(a).trim():""},ce=t=>typeof t=="string"&&/^#[0-9a-f]{6}$/i.test(t.trim())?t.trim().toUpperCase():"";function Ve(t){const a=new Set;return(Array.isArray(t)?t:[]).filter(H).flatMap(s=>{const e=le(s.category_id);return e&&a.has(e)?[]:(e&&a.add(e),[{category_id:e,icon:re.has(s.icon)?s.icon:"folder",color:ce(s.color)}])})}function Ge(t){if(!Array.isArray(t))throw new Error("分类外观必须是列表");const a=new Set;for(const s of t){if(!H(s)||typeof s.category_id!="string"&&typeof s.category_id!="number"||!re.has(s.icon)||s.color!==""&&!ce(s.color))throw new Error("请选择有效分类、预设图标和六位十六进制颜色");const e=le(s.category_id);if(e&&a.has(e))throw new Error("同一分类只能配置一次外观");e&&a.add(e)}}var z=new Map;for(const t of f)z.set(t.path,t);var pe=new Set(["__proto__","constructor","prototype"]),T={};f.forEach(t=>U(T,t.path,S(t.default)));var yt=Object.freeze(f.filter(t=>t.writable&&!t.consoleOnly).map(t=>t.path)),N=Object.freeze(f.filter(t=>t.type==="icon")),he=Object.freeze(f.filter(t=>t.type==="image")),B=new Set;for(const t of f)!t.writable||t.consoleOnly||B.add(t.path);function S(t){if(typeof structuredClone=="function")try{return structuredClone(t)}catch{}return JSON.parse(JSON.stringify(t))}function ue(t){return t?.spec?.value&&typeof t.spec.value=="object"&&!Array.isArray(t.spec.value)?t.spec.value:t?.data&&typeof t.data=="object"&&!Array.isArray(t.data)?t.data:t&&typeof t=="object"&&!Array.isArray(t)?t:{}}function _(t,a,s=void 0){if(!t||typeof t!="object")return s;let e=t;for(const n of String(a||"").split(".").filter(Boolean)){if(pe.has(n)||!e||typeof e!="object"||!Object.hasOwn(e,n))return s;e=e[n]}return e??s}function U(t,a,s){const e=String(a||"").split(".").filter(Boolean);if(e.length===0||e.some(i=>pe.has(i)))return;let n=t;e.slice(0,-1).forEach(i=>{(!Object.hasOwn(n,i)||!n[i]||typeof n[i]!="object"||Array.isArray(n[i]))&&(n[i]={}),n=n[i]}),n[e.at(-1)]=s}function We(t,a){if(typeof t=="boolean")return t;if(typeof t=="string"){if(t.toLowerCase()==="true")return!0;if(t.toLowerCase()==="false")return!1}return a}function te(t,a,s,e,n=null){if(t===""||t===null||t===void 0||typeof t=="boolean")return a;const i=Number(t);if(!Number.isFinite(i))return a;const o=Math.min(e,Math.max(s,i));if(!Number.isFinite(n)||n<=0)return o===0?0:o;const r=Math.round(o/n)*n,p=Number(r.toFixed(n<1?2:0));return p===0?0:p}function He(t,a){const s=String(t||"").trim();return/^#[0-9a-f]{6}$/i.test(s)?typeof a=="string"&&a===a.toLowerCase()&&s.toLowerCase()===a?a:s.toUpperCase():a}function ge(t,a){if(typeof t!="string")return a;const s=t.trim();if(!s||/[;{}<>'"\\]/.test(s))return a;if(/^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(s))return s.toUpperCase();const e=s.match(/^(rgba?)\(([^()]+)\)$/i);if(!e)return a;const n=e[2].split(",").map(c=>c.trim()),i=e[1].toLowerCase()==="rgba";if(n.length!==(i?4:3))return a;const o=c=>/^\d{1,3}%$/.test(c)&&Number(c.slice(0,-1))<=100,r=c=>/^\d{1,3}$/.test(c)&&Number(c)<=255,p=n.slice(0,3);if(!(p.every(o)||p.every(r)))return a;if(i){const c=n[3];if(!(/^\d{1,3}%$/.test(c)?Number(c.slice(0,-1))<=100:/^(?:0(?:\.\d+)?|\.\d+|1(?:\.0+)?)$/.test(c)))return a}return`${e[1].toLowerCase()}(${n.join(", ")})`}function Ke(t){return ge(t,null)!==null}function M(t){if(typeof t!="string"||t.length>2048||/[\u0000-\u0020\u007f<>'"\\]/.test(t)||!/^https?:\/\//i.test(t)&&!/^\/(?!\/)/.test(t))return!1;try{const a=new URL(t,"https://theme.invalid");return["http:","https:"].includes(a.protocol)&&!a.username&&!a.password}catch{return!1}}function C(t){return t!==null&&typeof t=="object"&&!Array.isArray(t)}function de(t,a){if(t.type==="category-appearances"&&Ge(a),(t.type==="image"||t.type==="url")&&a&&(typeof a!="string"||!M(a.trim())))throw new Error(t.type==="url"?"请输入有效的链接（HTTP、HTTPS 或站内路径）":"请输入有效的图片地址（HTTP、HTTPS 或站内路径）");if(t.type==="icon"){if(a!==""&&(!C(a)||typeof a.value!="string"))throw new Error("请选择有效的图标");if(a?.value?.length>1e5)throw new Error("图标数据过大，请选择更简洁的图标")}if(t.type==="custom-icons"||t.type==="content-list"){if(!Array.isArray(a))throw new Error("桌面图标配置必须是数组");if(!a.every(s=>t.type==="content-list"?typeof s=="string"||C(s)&&typeof(s.name??s.metadata?.name??s.value)=="string":C(s)&&typeof s.name=="string"&&typeof s.href=="string"&&(s.type===void 0||["folder","document","link"].includes(s.type))&&(s.external===void 0||typeof s.external=="boolean")))throw new Error("桌面图标配置包含无效的项目")}}function K(t,a,s=void 0){const e=z.get(t);if(!e)return a;const n=s===void 0?e.default:s;switch(e.type){case"category-appearances":return Ve(a);case"icon":return!C(a)||typeof a.value!="string"?"":{...S(a),value:a.value,name:String(a.name??""),width:String(te(a.width,24,16,64,1)),color:String(a.color??"")};case"image":case"url":{const i=typeof a=="string"?a.trim():"";return!i||M(i)?i:""}case"boolean":return We(a,n);case"select":{if(e.v1Path==="visual.background.preset")return Ie(a);if(typeof a!="string"&&typeof a!="number")return n;const i=(e.options||[]).find(o=>String(o.value)===String(a).trim());return i?i.value:n}case"number":return te(a,n,e.min,e.max,e.step);case"color":return He(a,n);case"css-color":return ge(a,n);case"custom-icons":case"content-list":return S(Array.isArray(a)?a:n);case"text":case"textarea":case"external-editor":return String(a??n);case"menu":return String(a??n).trim();default:return a}}function L(t){const a=ue(t),s=S(T);return f.forEach(e=>{let n=_(a,e.path);if(e.path==="widgets.layout_json"&&(n===void 0||n==="")&&(n=_(a,"default_layout.layout_json")),n===void 0)return;const i=["text","textarea","menu","external-editor","url"].includes(e.type)&&typeof n=="string";U(s,e.path,i?n:K(e.path,n,e.default))}),s}function F(t,a,s){if(!B.has(a))throw new Error(`Theme settings path is not writable: ${a}`);const e=z.get(a);de(e,s);const n=S(t||T),i=_(n,e.path,_(T,e.path));return U(n,e.path,K(e.path,s,i)),n}function Ye(t,a,s=[]){const e=S(t||T),n=S(a||e),i=Array.from(new Set(s)).filter(r=>B.has(r)).filter(r=>JSON.stringify(A(n,r))!==JSON.stringify(A(e,r)));let o=S(e);return i.forEach(r=>{o=F(o,r,A(n,r))}),{draft:o,dirtyPaths:i}}function St(t,a,s=[]){const e=S(t||{}),n=ue(e);Array.from(new Set(s)).filter(o=>B.has(o)).forEach(o=>{const r=z.get(o),p=_(T,r.path),c=A(a,r.path,p);de(r,c),U(n,r.path,K(r.path,c,p))});const i=_(n,"widgets.layout_json")??_(n,"default_layout.layout_json");return typeof i=="string"&&C(n.widgets)&&C(n.widgets.active_sources)&&(n.widgets.active_sources=be(i)),e}function A(t,a,s=void 0){return _(t,a,s)}var Je=`<div class="theme-settings-layer" x-data x-cloak x-show="$store.themeSettings.visible"
       :class="{ 'is-open': $store.themeSettings.open }" :data-active-pane="$store.themeSettings.activePane">
    <div class="theme-settings-backdrop" aria-hidden="true"></div>
    <section class="theme-settings-window" data-theme-settings-window tabindex="-1" role="dialog" aria-modal="false" aria-labelledby="theme-settings-title">
      <header class="theme-settings-titlebar">
        <div class="theme-settings-window-controls">
          <div class="theme-settings-traffic" aria-label="窗口控制">
            <button type="button" class="theme-settings-traffic-button is-close" title="关闭" aria-label="关闭系统设置" @click="$store.themeSettings.close()"><span class="icon-[lucide--x]" aria-hidden="true"></span></button>
            <span class="theme-settings-traffic-button is-minimize" aria-hidden="true"></span><span class="theme-settings-traffic-button is-zoom" aria-hidden="true"></span>
          </div>
        </div>
        <div class="theme-settings-toolbar">
          <button type="button" class="theme-settings-sidebar-toggle" data-theme-settings-sidebar-toggle :aria-expanded="$store.themeSettings.mobileSidebarOpen.toString()" aria-controls="theme-settings-sidebar" aria-label="展开设置分类" @click="$store.themeSettings.toggleMobileSidebar()"><span class="icon-[lucide--panel-left]" aria-hidden="true"></span></button>
          <button type="button" class="theme-settings-back-button" :disabled="!$store.themeSettings.canGoBack()" aria-label="返回上一设置分类" @click="$store.themeSettings.backPane()"><span class="icon-[lucide--chevron-left]" aria-hidden="true"></span></button>
          <h2 id="theme-settings-title" class="theme-settings-title" x-text="$store.themeSettings.paneLabel()">外观</h2>
          <button type="button" class="theme-settings-mobile-close" aria-label="关闭系统设置" @click="$store.themeSettings.close()"><span class="icon-[lucide--x]" aria-hidden="true"></span></button>
        </div>
      </header>
      <div class="theme-settings-shell">
        <button type="button" class="theme-settings-sidebar-backdrop" :class="{ 'is-open': $store.themeSettings.mobileSidebarOpen }" tabindex="-1" aria-hidden="true" aria-label="收起设置分类" @click="$store.themeSettings.closeMobileSidebar()"></button>
        <aside id="theme-settings-sidebar" class="theme-settings-sidebar surface-vibrancy-sidebar" :class="{ 'is-open': $store.themeSettings.mobileSidebarOpen }"
               :inert="$store.themeSettings.isMobileViewport && !$store.themeSettings.mobileSidebarOpen" :aria-hidden="($store.themeSettings.isMobileViewport && !$store.themeSettings.mobileSidebarOpen).toString()"
               @keydown="$store.themeSettings.handleSearchKey($event)"
               @keydown.tab="$store.themeSettings.handleMobileSidebarFocusTrap($event)" aria-label="设置分类">
          <label class="theme-settings-search"><span class="icon-[lucide--search]" aria-hidden="true"></span><input type="search" x-model="$store.themeSettings.query" placeholder="搜索设置" aria-label="搜索设置" /></label>
          <div class="theme-settings-sidebar-scroll">
            <nav class="theme-settings-navigation" x-show="!$store.themeSettings.query.trim()" aria-label="主题设置分类">
              <template x-for="(item, index) in $store.themeSettings.navItems" :key="item.id">
                <button type="button" :class="{ 'is-active': $store.themeSettings.activePane === item.id, 'is-group-start': index > 0 && item.group !== $store.themeSettings.navItems[index - 1]?.group }"
                        :aria-current="$store.themeSettings.activePane === item.id ? 'page' : null" @click="$store.themeSettings.switchPane(item.id)">
                  <span class="theme-settings-navigation-icon" :data-pane-icon="item.id" :data-icon-color="item.color"><span :class="item.icon" aria-hidden="true"></span></span>
                  <strong x-text="item.label"></strong><span class="theme-settings-dirty-dot" x-show="$store.themeSettings.paneDirtyCount(item.id) > 0" :aria-label="$store.themeSettings.paneDirtyCount(item.id) + ' 项未应用修改'"></span>
                </button>
              </template>
            </nav>
            <div class="theme-settings-search-results" x-show="$store.themeSettings.query.trim()">
              <template x-for="result in $store.themeSettings.searchResults()" :key="result.path"><button type="button" @click="$store.themeSettings.focusSetting(result.path)"><strong x-text="result.label"></strong><small x-text="result.paneLabel"></small></button></template>
              <p class="theme-settings-search-empty" x-show="!$store.themeSettings.searchResults().length">没有找到相关设置</p>
            </div>
          </div>
        </aside>
        <div class="theme-settings-main" :inert="$store.themeSettings.mobileSidebarOpen" :aria-hidden="$store.themeSettings.mobileSidebarOpen.toString()">
          <main class="theme-settings-content" data-theme-settings-content>
            <section
         class="theme-settings-pane theme-settings-pane-appearance" data-settings-pane="appearance"
         x-show="$store.themeSettings.activePane === 'appearance'" aria-labelledby="theme-settings-title">
  <section class="theme-settings-section">
    <div class="theme-settings-group">
      <div class="theme-settings-group-row theme-settings-appearance-row" data-setting-path="visual.color_scheme">
        <span class="theme-settings-copy"><strong>外观</strong></span>
        <div class="theme-settings-appearance-choices" role="radiogroup" aria-label="外观">
          <button type="button" role="radio" class="is-light" :class="{ 'is-selected': $store.themeSettings.value('visual.color_scheme') === 'light' }"
                  :aria-checked="($store.themeSettings.value('visual.color_scheme') === 'light').toString()" @click="$store.themeSettings.setThemeMode('light')">
            <span class="theme-settings-appearance-preview" aria-hidden="true"><img loading="lazy" decoding="async" src="/themes/theme-sky-blog-3/assets/images/wallpaper-presets/tahoe-blue.webp?v=1.1.2-rc.1&r=02e51ab015bc" alt="" /><span></span></span><span>浅色</span>
          </button>
          <button type="button" role="radio" class="is-dark" :class="{ 'is-selected': $store.themeSettings.value('visual.color_scheme') === 'dark' }"
                  :aria-checked="($store.themeSettings.value('visual.color_scheme') === 'dark').toString()" @click="$store.themeSettings.setThemeMode('dark')">
            <span class="theme-settings-appearance-preview" aria-hidden="true"><img loading="lazy" decoding="async" src="/themes/theme-sky-blog-3/assets/images/wallpaper-presets/graphite-night.webp?v=1.1.2-rc.1&r=02e51ab015bc" alt="" /><span></span></span><span>深色</span>
          </button>
          <button type="button" role="radio" class="is-system" :class="{ 'is-selected': $store.themeSettings.value('visual.color_scheme') === 'system' }"
                  :aria-checked="($store.themeSettings.value('visual.color_scheme') === 'system').toString()" @click="$store.themeSettings.setThemeMode('system')">
            <span class="theme-settings-appearance-preview" aria-hidden="true"><img loading="lazy" decoding="async" src="/themes/theme-sky-blog-3/assets/images/wallpaper-presets/tahoe-blue.webp?v=1.1.2-rc.1&r=02e51ab015bc" alt="" /><span></span></span><span>自动</span>
          </button>
        </div>
      </div>
      <label class="theme-settings-group-row" data-setting-path="visual.enable_frontend_setting">
        <span class="theme-settings-copy"><strong>允许访客切换外观</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('visual.enable_frontend_setting')"
               @change="$store.themeSettings.update('visual.enable_frontend_setting', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
    </div>
  </section>
  <section class="theme-settings-section">
    <h3 class="theme-settings-section-title">液态玻璃</h3>
    <div class="theme-settings-group">
      <div class="theme-settings-group-row theme-settings-slider-row ts-glass-preview-row" data-setting-path="visual.glass_clarity"
           :style="'--preview-clarity:' + (($store.themeSettings.value('visual.glass_clarity') ?? 50) / 100)">
        <div class="theme-settings-row-heading">
          <span class="ts-title-with-tip">
            <strong>玻璃强度</strong>
            <span class="ts-help-tip" tabindex="0" role="note" aria-label="兼容系统降低透明度偏好" data-tip="兼容系统「降低透明度」偏好">?</span>
          </span>
          <span class="theme-settings-current-value ts-num-pill" x-text="($store.themeSettings.value('visual.glass_clarity') ?? 50) + '%'">50%</span>
        </div>
        <div class="ts-glass-stage" aria-hidden="true">
          <div class="ts-glass-mini-win">
            <div class="ts-glass-mini-side">
              <span class="ts-mini-dots"><i></i><i></i><i></i></span>
              <span class="ts-mini-bar"></span>
              <span class="ts-mini-bar is-short"></span>
            </div>
            <div class="ts-glass-mini-main">
              <span class="ts-mini-bar is-title"></span>
              <span class="ts-mini-bar"></span>
              <span class="ts-mini-bar is-short"></span>
            </div>
          </div>
        </div>
        <div class="ts-slider-ends">
          <span>清透</span>
          <input type="range" min="0" max="100" step="1" class="theme-settings-range"
                 aria-label="玻璃强度"
                 :value="$store.themeSettings.value('visual.glass_clarity') ?? 50"
                 @input="$store.themeSettings.update('visual.glass_clarity', Number($event.target.value))" />
          <span>浓郁</span>
        </div>
      </div>
      <details class="theme-settings-resource-picker theme-settings-fine-tuning">
        <summary><span class="theme-settings-copy"><strong>着色与折射</strong></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></summary>
        <div class="theme-settings-group-row theme-settings-slider-row" data-setting-path="visual.glass_tint_light">
          <div class="theme-settings-row-heading">
            <span class="ts-title-with-tip">
              <strong>浅色着色</strong>
              <span class="ts-help-tip" tabindex="0" role="note" aria-label="浅色模式玻璃着色倍率，0 仅留模糊与折射" data-tip="0 仅留模糊与折射，1.0 为默认">?</span>
            </span>
            <span class="theme-settings-current-value ts-num-pill" x-text="Number($store.themeSettings.value('visual.glass_tint_light') ?? 1).toFixed(2) + '×'">1.00×</span>
          </div>
          <div class="ts-slider-ends">
            <span>0×</span>
            <input type="range" min="0" max="1.5" step="0.05" class="theme-settings-range"
                   aria-label="浅色着色"
                   :value="$store.themeSettings.value('visual.glass_tint_light') ?? 1"
                   @input="$store.themeSettings.update('visual.glass_tint_light', Number($event.target.value))" />
            <span>1.5×</span>
          </div>
        </div>
        <div class="theme-settings-group-row theme-settings-slider-row" data-setting-path="visual.glass_tint_dark">
          <div class="theme-settings-row-heading">
            <span class="ts-title-with-tip">
              <strong>深色着色</strong>
              <span class="ts-help-tip" tabindex="0" role="note" aria-label="深色模式独立着色倍率，切色平滑过渡" data-tip="深色模式独立倍率，切色平滑过渡">?</span>
            </span>
            <span class="theme-settings-current-value ts-num-pill" x-text="Number($store.themeSettings.value('visual.glass_tint_dark') ?? 1).toFixed(2) + '×'">1.00×</span>
          </div>
          <div class="ts-slider-ends">
            <span>0×</span>
            <input type="range" min="0" max="1.5" step="0.05" class="theme-settings-range"
                   aria-label="深色着色"
                   :value="$store.themeSettings.value('visual.glass_tint_dark') ?? 1"
                   @input="$store.themeSettings.update('visual.glass_tint_dark', Number($event.target.value))" />
            <span>1.5×</span>
          </div>
        </div>
        <label class="theme-settings-group-row" data-setting-path="visual.glass_edge_refraction">
          <span class="theme-settings-copy">
            <span class="ts-title-with-tip">
              <strong>边缘微折射</strong>
              <span class="ts-help-tip" tabindex="0" role="note" aria-label="Chromium 桌面端生效，拖拽时自动降级" data-tip="Chromium 桌面端生效，拖拽时自动降级">?</span>
            </span>
          </span>
          <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('visual.glass_edge_refraction')"
                 @change="$store.themeSettings.update('visual.glass_edge_refraction', $event.target.checked)" />
          <span class="theme-settings-switch" aria-hidden="true"></span>
        </label>
      </details>
    </div>
  </section>
  <section class="theme-settings-section">
    <h3 class="theme-settings-section-title">主题</h3>
    <div class="theme-settings-group">
      <div class="theme-settings-group-row theme-settings-accent-row" data-setting-path="visual.palette.preset">
        <div class="theme-settings-row-heading"><strong>主题配色</strong><span class="theme-settings-current-value" x-text="$store.themeSettings.value('visual.palette.mode') === 'custom' ? '自定义' : '内置配色'"></span></div>
        <div class="theme-settings-swatches" role="radiogroup" aria-label="主题配色">
          <button type="button" class="is-blue" role="radio" aria-label="海蓝" title="海蓝"
                  :class="{ 'is-selected': $store.themeSettings.value('visual.palette.mode') === 'preset' && $store.themeSettings.value('visual.palette.preset') === 'blue' }" :aria-checked="($store.themeSettings.value('visual.palette.mode') === 'preset' && $store.themeSettings.value('visual.palette.preset') === 'blue').toString()"
                  @click="$store.themeSettings.setAppearancePreset('blue')"><span></span></button>
          <button type="button" class="is-purple" role="radio" aria-label="紫藤" title="紫藤"
                  :class="{ 'is-selected': $store.themeSettings.value('visual.palette.mode') === 'preset' && $store.themeSettings.value('visual.palette.preset') === 'purple' }" :aria-checked="($store.themeSettings.value('visual.palette.mode') === 'preset' && $store.themeSettings.value('visual.palette.preset') === 'purple').toString()"
                  @click="$store.themeSettings.setAppearancePreset('purple')"><span></span></button>
          <button type="button" class="is-pink" role="radio" aria-label="玫粉" title="玫粉"
                  :class="{ 'is-selected': $store.themeSettings.value('visual.palette.mode') === 'preset' && $store.themeSettings.value('visual.palette.preset') === 'pink' }" :aria-checked="($store.themeSettings.value('visual.palette.mode') === 'preset' && $store.themeSettings.value('visual.palette.preset') === 'pink').toString()"
                  @click="$store.themeSettings.setAppearancePreset('pink')"><span></span></button>
          <button type="button" class="is-red" role="radio" aria-label="樱红" title="樱红"
                  :class="{ 'is-selected': $store.themeSettings.value('visual.palette.mode') === 'preset' && $store.themeSettings.value('visual.palette.preset') === 'red' }" :aria-checked="($store.themeSettings.value('visual.palette.mode') === 'preset' && $store.themeSettings.value('visual.palette.preset') === 'red').toString()"
                  @click="$store.themeSettings.setAppearancePreset('red')"><span></span></button>
          <button type="button" class="is-orange" role="radio" aria-label="琥珀" title="琥珀"
                  :class="{ 'is-selected': $store.themeSettings.value('visual.palette.mode') === 'preset' && $store.themeSettings.value('visual.palette.preset') === 'orange' }" :aria-checked="($store.themeSettings.value('visual.palette.mode') === 'preset' && $store.themeSettings.value('visual.palette.preset') === 'orange').toString()"
                  @click="$store.themeSettings.setAppearancePreset('orange')"><span></span></button>
          <button type="button" class="is-yellow" role="radio" aria-label="麦黄" title="麦黄"
                  :class="{ 'is-selected': $store.themeSettings.value('visual.palette.mode') === 'preset' && $store.themeSettings.value('visual.palette.preset') === 'yellow' }" :aria-checked="($store.themeSettings.value('visual.palette.mode') === 'preset' && $store.themeSettings.value('visual.palette.preset') === 'yellow').toString()"
                  @click="$store.themeSettings.setAppearancePreset('yellow')"><span></span></button>
          <button type="button" class="is-green" role="radio" aria-label="森绿" title="森绿"
                  :class="{ 'is-selected': $store.themeSettings.value('visual.palette.mode') === 'preset' && $store.themeSettings.value('visual.palette.preset') === 'green' }" :aria-checked="($store.themeSettings.value('visual.palette.mode') === 'preset' && $store.themeSettings.value('visual.palette.preset') === 'green').toString()"
                  @click="$store.themeSettings.setAppearancePreset('green')"><span></span></button>
          <button type="button" class="is-graphite" role="radio" aria-label="石墨" title="石墨"
                  :class="{ 'is-selected': $store.themeSettings.value('visual.palette.mode') === 'preset' && $store.themeSettings.value('visual.palette.preset') === 'graphite' }" :aria-checked="($store.themeSettings.value('visual.palette.mode') === 'preset' && $store.themeSettings.value('visual.palette.preset') === 'graphite').toString()"
                  @click="$store.themeSettings.setAppearancePreset('graphite')"><span></span></button>
        </div>
      </div>
      <button type="button" class="theme-settings-group-row theme-settings-disclosure-row" data-setting-path="visual.palette.mode"
              :aria-expanded="($store.themeSettings.value('visual.palette.mode') === 'custom' || ['visual.palette.accent_color', 'visual.palette.selection_color', 'visual.palette.folder_color1', 'visual.palette.folder_color2', 'visual.palette.folder_color3'].includes($store.themeSettings.focusedSettingPath)).toString()" aria-controls="theme-settings-custom-colors"
              @click="$store.themeSettings.useCustomAppearance()">
        <span class="theme-settings-copy"><strong>自定义颜色</strong></span>
        <span class="theme-settings-disclosure-value"><span x-text="$store.themeSettings.value('visual.palette.mode') === 'custom' ? '已启用' : '设置'"></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></span>
      </button>
      <p class="theme-settings-section-note theme-settings-custom-color-note" x-show="$store.themeSettings.value('visual.palette.mode') !== 'custom' &amp;&amp; ['visual.palette.accent_color', 'visual.palette.selection_color', 'visual.palette.folder_color1', 'visual.palette.folder_color2', 'visual.palette.folder_color3'].includes($store.themeSettings.focusedSettingPath)">启用上方「自定义颜色」后生效。</p>
      <div id="theme-settings-custom-colors" class="theme-settings-custom-colors" x-show="$store.themeSettings.value('visual.palette.mode') === 'custom' || ['visual.palette.accent_color', 'visual.palette.selection_color', 'visual.palette.folder_color1', 'visual.palette.folder_color2', 'visual.palette.folder_color3'].includes($store.themeSettings.focusedSettingPath)">
        <label data-setting-path="visual.palette.accent_color"><span>强调色</span><input type="color" :value="$store.themeSettings.value('visual.palette.accent_color')" @input="$store.themeSettings.update('visual.palette.accent_color', $event.target.value)" /></label>
        <label data-setting-path="visual.palette.selection_color"><span>选中态</span><input type="color" :value="$store.themeSettings.value('visual.palette.selection_color')" @input="$store.themeSettings.update('visual.palette.selection_color', $event.target.value)" /></label>
        <label data-setting-path="visual.palette.folder_color1"><span>文件夹主色</span><input type="color" :value="$store.themeSettings.value('visual.palette.folder_color1')" @input="$store.themeSettings.update('visual.palette.folder_color1', $event.target.value)" /></label>
        <label data-setting-path="visual.palette.folder_color2"><span>阴影层</span><input type="color" :value="$store.themeSettings.value('visual.palette.folder_color2')" @input="$store.themeSettings.update('visual.palette.folder_color2', $event.target.value)" /></label>
        <label data-setting-path="visual.palette.folder_color3"><span>亮部层</span><input type="color" :value="$store.themeSettings.value('visual.palette.folder_color3')" @input="$store.themeSettings.update('visual.palette.folder_color3', $event.target.value)" /></label>
      </div>
    </div>
  </section>
  <section class="theme-settings-section">
    <h3 class="theme-settings-section-title">排版细节</h3>
    <div class="theme-settings-group">
      <label class="theme-settings-group-row" data-setting-path="visual.typography.cjk_autospace">
        <span class="theme-settings-copy"><strong>中西文间距</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('visual.typography.cjk_autospace')" @change="$store.themeSettings.update('visual.typography.cjk_autospace', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
      <label class="theme-settings-group-row" data-setting-path="visual.typography.tabular_nums">
        <span class="theme-settings-copy"><strong>等宽数字</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('visual.typography.tabular_nums')" @change="$store.themeSettings.update('visual.typography.tabular_nums', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
    </div>
  </section>
</section>
            <section
         class="theme-settings-pane theme-settings-pane-wallpaper" data-settings-pane="wallpaper" x-data="{ wallpapersExpanded: false }" x-effect="if ($store.themeSettings.focusedSettingPath === 'visual.background.preset') wallpapersExpanded = true; $store.themeSettings.isMobileViewport; $nextTick(() => $store.themeSettings.syncRadioGroupTabStops())"
         x-show="$store.themeSettings.activePane === 'wallpaper'" aria-labelledby="theme-settings-title">
  <section class="theme-settings-wallpaper-summary" data-setting-path="visual.background.mode" aria-label="当前墙纸">
    <div class="theme-settings-wallpaper-current" :data-wallpaper="$store.themeSettings.previewWallpaperPreset()" :class="{ 'is-flowing': $store.themeSettings.value('visual.background.mode') === 'preset' && $store.themeSettings.value('visual.background.flow') }" :style="{ backgroundColor: $store.themeSettings.value('visual.background.mode') === 'solid' ? $store.themeSettings.value('visual.background.solid_color') : '' }">
      <img loading="lazy" decoding="async" x-show="$store.themeSettings.previewWallpaperPreset() === 'tahoe-dawn'" src="/themes/theme-sky-blog-3/assets/images/wallpaper-presets/tahoe-dawn.webp?v=1.1.2-rc.1&r=02e51ab015bc" alt="晨雾丝绸" />
      <img loading="lazy" decoding="async" x-show="$store.themeSettings.previewWallpaperPreset() === 'tahoe-blue'" src="/themes/theme-sky-blog-3/assets/images/wallpaper-presets/tahoe-blue.webp?v=1.1.2-rc.1&r=02e51ab015bc" alt="液态湖光" />
      <img loading="lazy" decoding="async" x-show="$store.themeSettings.previewWallpaperPreset() === 'alpine-lilac'" src="/themes/theme-sky-blog-3/assets/images/wallpaper-presets/alpine-lilac.webp?v=1.1.2-rc.1&r=02e51ab015bc" alt="棱镜虹彩" />
      <img loading="lazy" decoding="async" x-show="$store.themeSettings.previewWallpaperPreset() === 'golden-amber'" src="/themes/theme-sky-blog-3/assets/images/wallpaper-presets/golden-amber.webp?v=1.1.2-rc.1&r=02e51ab015bc" alt="沙丘金影" />
      <img loading="lazy" decoding="async" x-show="$store.themeSettings.previewWallpaperPreset() === 'sequoia-mist'" src="/themes/theme-sky-blog-3/assets/images/wallpaper-presets/sequoia-mist.webp?v=1.1.2-rc.1&r=02e51ab015bc" alt="红杉云海" />
      <img loading="lazy" decoding="async" x-show="$store.themeSettings.previewWallpaperPreset() === 'sonoma-sunset'" src="/themes/theme-sky-blog-3/assets/images/wallpaper-presets/sonoma-sunset.webp?v=1.1.2-rc.1&r=02e51ab015bc" alt="晚霞流光" />
      <img loading="lazy" decoding="async" x-show="$store.themeSettings.previewWallpaperPreset() === 'deep-sea'" src="/themes/theme-sky-blog-3/assets/images/wallpaper-presets/deep-sea.webp?v=1.1.2-rc.1&r=02e51ab015bc" alt="极光冰川" />
      <img loading="lazy" decoding="async" x-show="$store.themeSettings.previewWallpaperPreset() === 'graphite-night'" src="/themes/theme-sky-blog-3/assets/images/wallpaper-presets/graphite-night.webp?v=1.1.2-rc.1&r=02e51ab015bc" alt="黑曜星潮" />
      <img loading="lazy" decoding="async" x-show="$store.themeSettings.value('visual.background.mode') === 'image' && $store.themeSettings.wallpaperImage()" :src="$store.themeSettings.wallpaperImage() || null" alt="当前图片墙纸" referrerpolicy="no-referrer" />
    </div>
    <div class="theme-settings-wallpaper-summary-copy">
      <div class="theme-settings-group">
        <label class="theme-settings-group-row theme-settings-input-row">
          <span class="theme-settings-copy"><strong>类型</strong></span>
          <select aria-label="类型" :value="$store.themeSettings.value('visual.background.mode')" @change="if ($store.themeSettings.setBackgroundMode($event.target.value) === false) $event.target.value = $store.themeSettings.value('visual.background.mode')">
            <option value="preset">内置</option><option value="solid">纯色</option><option value="image">图片</option>
          </select>
        </label>
        <label class="theme-settings-group-row" data-setting-path="visual.background.flow" data-setting-parent="visual.background.mode"
               x-show="$store.themeSettings.value('visual.background.mode') === 'preset'">
          <span class="theme-settings-copy"><strong>动态光影</strong></span>
          <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('visual.background.flow')"
                 @change="$store.themeSettings.update('visual.background.flow', $event.target.checked)" />
          <span class="theme-settings-switch" aria-hidden="true"></span>
        </label>
      </div>
    </div>
  </section>
  <section class="theme-settings-section theme-settings-wallpaper-library" data-setting-path="visual.background.preset">
    <div class="theme-settings-section-heading"><h3 class="theme-settings-section-title">内置墙纸</h3><button type="button" class="theme-settings-text-button theme-settings-gallery-toggle" aria-controls="theme-wallpaper-presets" :aria-expanded="wallpapersExpanded.toString()" @click="if (wallpapersExpanded &amp;&amp; $store.themeSettings.focusedSettingPath === 'visual.background.preset') $store.themeSettings.focusedSettingPath = ''; wallpapersExpanded = !wallpapersExpanded; $nextTick(() => $store.themeSettings.syncRadioGroupTabStops())" x-text="wallpapersExpanded ? '收起' : '全部显示（8）'">全部显示（8）</button></div>
    <div id="theme-wallpaper-presets" class="theme-settings-wallpapers" :class="{ 'is-expanded': wallpapersExpanded }" role="radiogroup" aria-label="内置墙纸">
      <button type="button" role="radio" :class="{ 'is-selected': $store.themeSettings.value('visual.background.mode') === 'preset' && $store.themeSettings.value('visual.background.preset') === 'tahoe-dawn' }" :aria-checked="($store.themeSettings.value('visual.background.mode') === 'preset' && $store.themeSettings.value('visual.background.preset') === 'tahoe-dawn').toString()"
              @click="$store.themeSettings.selectWallpaperPreset('tahoe-dawn')">
        <img src="/themes/theme-sky-blog-3/assets/images/wallpaper-presets/tahoe-dawn.webp?v=1.1.2-rc.1&r=02e51ab015bc" alt="" loading="lazy" decoding="async" /><span>晨雾丝绸</span>
      </button>
      <button type="button" role="radio" :class="{ 'is-selected': $store.themeSettings.value('visual.background.mode') === 'preset' && $store.themeSettings.value('visual.background.preset') === 'tahoe-blue' }" :aria-checked="($store.themeSettings.value('visual.background.mode') === 'preset' && $store.themeSettings.value('visual.background.preset') === 'tahoe-blue').toString()"
              @click="$store.themeSettings.selectWallpaperPreset('tahoe-blue')">
        <img src="/themes/theme-sky-blog-3/assets/images/wallpaper-presets/tahoe-blue.webp?v=1.1.2-rc.1&r=02e51ab015bc" alt="" loading="lazy" decoding="async" /><span>液态湖光</span>
      </button>
      <button type="button" role="radio" :class="{ 'is-selected': $store.themeSettings.value('visual.background.mode') === 'preset' && $store.themeSettings.value('visual.background.preset') === 'alpine-lilac' }" :aria-checked="($store.themeSettings.value('visual.background.mode') === 'preset' && $store.themeSettings.value('visual.background.preset') === 'alpine-lilac').toString()"
              @click="$store.themeSettings.selectWallpaperPreset('alpine-lilac')">
        <img src="/themes/theme-sky-blog-3/assets/images/wallpaper-presets/alpine-lilac.webp?v=1.1.2-rc.1&r=02e51ab015bc" alt="" loading="lazy" decoding="async" /><span>棱镜虹彩</span>
      </button>
      <button type="button" role="radio" :hidden="!wallpapersExpanded &amp;&amp; $store.themeSettings.isMobileViewport" :class="{ 'is-selected': $store.themeSettings.value('visual.background.mode') === 'preset' && $store.themeSettings.value('visual.background.preset') === 'golden-amber' }" :aria-checked="($store.themeSettings.value('visual.background.mode') === 'preset' && $store.themeSettings.value('visual.background.preset') === 'golden-amber').toString()"
              @click="$store.themeSettings.selectWallpaperPreset('golden-amber')">
        <img src="/themes/theme-sky-blog-3/assets/images/wallpaper-presets/golden-amber.webp?v=1.1.2-rc.1&r=02e51ab015bc" alt="" loading="lazy" decoding="async" /><span>沙丘金影</span>
      </button>
      <button type="button" role="radio" :hidden="!wallpapersExpanded" :class="{ 'is-selected': $store.themeSettings.value('visual.background.mode') === 'preset' && $store.themeSettings.value('visual.background.preset') === 'sequoia-mist' }" :aria-checked="($store.themeSettings.value('visual.background.mode') === 'preset' && $store.themeSettings.value('visual.background.preset') === 'sequoia-mist').toString()"
              @click="$store.themeSettings.selectWallpaperPreset('sequoia-mist')">
        <img src="/themes/theme-sky-blog-3/assets/images/wallpaper-presets/sequoia-mist.webp?v=1.1.2-rc.1&r=02e51ab015bc" alt="" loading="lazy" decoding="async" /><span>红杉云海</span>
      </button>
      <button type="button" role="radio" :hidden="!wallpapersExpanded" :class="{ 'is-selected': $store.themeSettings.value('visual.background.mode') === 'preset' && $store.themeSettings.value('visual.background.preset') === 'sonoma-sunset' }" :aria-checked="($store.themeSettings.value('visual.background.mode') === 'preset' && $store.themeSettings.value('visual.background.preset') === 'sonoma-sunset').toString()"
              @click="$store.themeSettings.selectWallpaperPreset('sonoma-sunset')">
        <img src="/themes/theme-sky-blog-3/assets/images/wallpaper-presets/sonoma-sunset.webp?v=1.1.2-rc.1&r=02e51ab015bc" alt="" loading="lazy" decoding="async" /><span>晚霞流光</span>
      </button>
      <button type="button" role="radio" :hidden="!wallpapersExpanded" :class="{ 'is-selected': $store.themeSettings.value('visual.background.mode') === 'preset' && $store.themeSettings.value('visual.background.preset') === 'deep-sea' }" :aria-checked="($store.themeSettings.value('visual.background.mode') === 'preset' && $store.themeSettings.value('visual.background.preset') === 'deep-sea').toString()"
              @click="$store.themeSettings.selectWallpaperPreset('deep-sea')">
        <img src="/themes/theme-sky-blog-3/assets/images/wallpaper-presets/deep-sea.webp?v=1.1.2-rc.1&r=02e51ab015bc" alt="" loading="lazy" decoding="async" /><span>极光冰川</span>
      </button>
      <button type="button" role="radio" :hidden="!wallpapersExpanded" :class="{ 'is-selected': $store.themeSettings.value('visual.background.mode') === 'preset' && $store.themeSettings.value('visual.background.preset') === 'graphite-night' }" :aria-checked="($store.themeSettings.value('visual.background.mode') === 'preset' && $store.themeSettings.value('visual.background.preset') === 'graphite-night').toString()"
              @click="$store.themeSettings.selectWallpaperPreset('graphite-night')">
        <img src="/themes/theme-sky-blog-3/assets/images/wallpaper-presets/graphite-night.webp?v=1.1.2-rc.1&r=02e51ab015bc" alt="" loading="lazy" decoding="async" /><span>黑曜星潮</span>
      </button>
    </div>
  </section>
  <section class="theme-settings-section theme-settings-color-library" data-setting-path="visual.background.solid_color">
    <h3 class="theme-settings-section-title">颜色</h3>
    <div class="theme-settings-solid-colors" aria-label="纯色背景">
      <label class="theme-settings-custom-wallpaper-color" title="自定义颜色">
        <span class="icon-[lucide--plus]" aria-hidden="true"></span>
        <input type="color" aria-label="自定义墙纸颜色" :value="$store.themeSettings.value('visual.background.solid_color')" @input="$store.themeSettings.setBackgroundMode('solid'); $store.themeSettings.update('visual.background.solid_color', $event.target.value)" />
      </label>
        <button type="button" class="theme-settings-solid-swatch" :aria-pressed="$store.themeSettings.value('visual.background.mode') === 'solid' && $store.themeSettings.value('visual.background.solid_color').toLowerCase() === '#0f172a'" title="深海蓝" aria-label="深海蓝"
                :class="{ 'is-selected': $store.themeSettings.value('visual.background.mode') === 'solid' && $store.themeSettings.value('visual.background.solid_color').toLowerCase() === '#0f172a' }"
                style="--wallpaper-color: #0f172a" @click="$store.themeSettings.setBackgroundMode('solid'); $store.themeSettings.update('visual.background.solid_color', '#0f172a')"></button>
        <button type="button" class="theme-settings-solid-swatch" :aria-pressed="$store.themeSettings.value('visual.background.mode') === 'solid' && $store.themeSettings.value('visual.background.solid_color').toLowerCase() === '#1c1c1e'" title="石墨黑" aria-label="石墨黑"
                :class="{ 'is-selected': $store.themeSettings.value('visual.background.mode') === 'solid' && $store.themeSettings.value('visual.background.solid_color').toLowerCase() === '#1c1c1e' }"
                style="--wallpaper-color: #1c1c1e" @click="$store.themeSettings.setBackgroundMode('solid'); $store.themeSettings.update('visual.background.solid_color', '#1c1c1e')"></button>
        <button type="button" class="theme-settings-solid-swatch" :aria-pressed="$store.themeSettings.value('visual.background.mode') === 'solid' && $store.themeSettings.value('visual.background.solid_color').toLowerCase() === '#596b5b'" title="松绿色" aria-label="松绿色"
                :class="{ 'is-selected': $store.themeSettings.value('visual.background.mode') === 'solid' && $store.themeSettings.value('visual.background.solid_color').toLowerCase() === '#596b5b' }"
                style="--wallpaper-color: #596b5b" @click="$store.themeSettings.setBackgroundMode('solid'); $store.themeSettings.update('visual.background.solid_color', '#596b5b')"></button>
        <button type="button" class="theme-settings-solid-swatch" :aria-pressed="$store.themeSettings.value('visual.background.mode') === 'solid' && $store.themeSettings.value('visual.background.solid_color').toLowerCase() === '#748a9b'" title="雾蓝色" aria-label="雾蓝色"
                :class="{ 'is-selected': $store.themeSettings.value('visual.background.mode') === 'solid' && $store.themeSettings.value('visual.background.solid_color').toLowerCase() === '#748a9b' }"
                style="--wallpaper-color: #748a9b" @click="$store.themeSettings.setBackgroundMode('solid'); $store.themeSettings.update('visual.background.solid_color', '#748a9b')"></button>
        <button type="button" class="theme-settings-solid-swatch" :aria-pressed="$store.themeSettings.value('visual.background.mode') === 'solid' && $store.themeSettings.value('visual.background.solid_color').toLowerCase() === '#a48b95'" title="藕粉色" aria-label="藕粉色"
                :class="{ 'is-selected': $store.themeSettings.value('visual.background.mode') === 'solid' && $store.themeSettings.value('visual.background.solid_color').toLowerCase() === '#a48b95' }"
                style="--wallpaper-color: #a48b95" @click="$store.themeSettings.setBackgroundMode('solid'); $store.themeSettings.update('visual.background.solid_color', '#a48b95')"></button>
        <button type="button" class="theme-settings-solid-swatch" :aria-pressed="$store.themeSettings.value('visual.background.mode') === 'solid' && $store.themeSettings.value('visual.background.solid_color').toLowerCase() === '#c3b59d'" title="浅沙色" aria-label="浅沙色"
                :class="{ 'is-selected': $store.themeSettings.value('visual.background.mode') === 'solid' && $store.themeSettings.value('visual.background.solid_color').toLowerCase() === '#c3b59d' }"
                style="--wallpaper-color: #c3b59d" @click="$store.themeSettings.setBackgroundMode('solid'); $store.themeSettings.update('visual.background.solid_color', '#c3b59d')"></button>
        <button type="button" class="theme-settings-solid-swatch" :aria-pressed="$store.themeSettings.value('visual.background.mode') === 'solid' && $store.themeSettings.value('visual.background.solid_color').toLowerCase() === '#e6e5e0'" title="暖灰色" aria-label="暖灰色"
                :class="{ 'is-selected': $store.themeSettings.value('visual.background.mode') === 'solid' && $store.themeSettings.value('visual.background.solid_color').toLowerCase() === '#e6e5e0' }"
                style="--wallpaper-color: #e6e5e0" @click="$store.themeSettings.setBackgroundMode('solid'); $store.themeSettings.update('visual.background.solid_color', '#e6e5e0')"></button>
    </div>
  </section>
  <section class="theme-settings-section" data-setting-path="visual.background.image_url">
    <div class="theme-settings-section-heading">
      <h3 class="theme-settings-section-title ts-title-with-tip">
        <span>图片</span>
        <span class="ts-help-tip" tabindex="0" role="note" data-tip="移除仅解除引用，原附件保留">?</span>
      </h3>
    </div>
    <div class="theme-settings-photo-library">
      <button type="button" class="theme-settings-add-photo" @click="$store.themeAssets.openImage('visual.background.image_url')">
        <span class="icon-[lucide--image-plus]" aria-hidden="true"></span><span>添加图片…</span>
      </button>
      <div class="theme-settings-photo-card" x-show="$store.themeSettings.wallpaperImage()">
        <button type="button" class="theme-settings-photo-choice" :class="{ 'is-selected': $store.themeSettings.value('visual.background.mode') === 'image' }"
                :aria-pressed="($store.themeSettings.value('visual.background.mode') === 'image').toString()" @click="$store.themeSettings.setBackgroundMode('image')">
          <img loading="lazy" decoding="async" :src="$store.themeSettings.wallpaperImage() || null" alt="已选择的背景图片" referrerpolicy="no-referrer" />
          <span x-text="$store.themeSettings.value('visual.background.mode') === 'image' ? '正在使用' : '使用图片'"></span>
        </button>
        <button type="button" class="theme-settings-text-button" @click="$store.themeSettings.clearImage('visual.background.image_url')">移除图片</button>
      </div>
    </div>
  </section>
</section>
            <section
         class="theme-settings-pane theme-settings-pane-desktop-dock" data-settings-pane="desktop-dock"
         x-show="$store.themeSettings.activePane === 'desktop-dock'" aria-labelledby="theme-settings-title">
  <section class="theme-settings-section">
    <div class="theme-settings-section-heading">
      <h3 class="theme-settings-section-title ts-title-with-tip">
        <span>快捷入口</span>
        <span class="ts-help-tip" tabindex="0" role="note" aria-label="读取后台菜单一级项，名称与图标在后台管理" data-tip="读取后台菜单一级项">?</span>
      </h3>
      <button type="button" class="theme-settings-menu-refresh" aria-label="刷新菜单列表" title="刷新菜单列表"
              x-show="!$store.themeSettings.resourceState('menus').error" :disabled="$store.themeSettings.resourceState('menus').busy"
              @click="$store.themeSettings.loadResources('menus')">
        <span class="icon-[lucide--refresh-cw]" aria-hidden="true"></span>
      </button>
    </div>
    <div class="theme-settings-group">
      <label class="theme-settings-input-row" data-setting-path="general.navigation.dock_menu_name">
        <span class="theme-settings-copy"><strong>Dock 菜单</strong></span>
        <select :value="$store.themeSettings.value('general.navigation.dock_menu_name')"  @change="$store.themeSettings.update('general.navigation.dock_menu_name', $event.target.value)">
          <option value="">沿用默认菜单</option>
          <template x-if="$store.themeSettings.value('general.navigation.dock_menu_name') && !$store.themeSettings.resourceOptions('menus').some(option => option.name === $store.themeSettings.value('general.navigation.dock_menu_name'))"><option :value="$store.themeSettings.value('general.navigation.dock_menu_name')" selected x-text="'已选菜单：' + $store.themeSettings.value('general.navigation.dock_menu_name')"></option></template>
          <template x-for="option in $store.themeSettings.resourceOptions('menus')" :key="option.name"><option :value="option.name" :disabled="option.disabled" :selected="$store.themeSettings.value('general.navigation.dock_menu_name') === option.name" x-text="option.label"></option></template>
        </select>
      </label>
      <label class="theme-settings-group-row" data-setting-path="desktop.dock.settings_enabled">
        <span class="theme-settings-copy"><strong>显示系统设置入口</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('desktop.dock.settings_enabled')"
               @change="$store.themeSettings.update('desktop.dock.settings_enabled', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
    </div>
    <div class="theme-settings-resource-error" x-show="$store.themeSettings.resourceState('menus').error" role="alert"><span x-text="$store.themeSettings.resourceState('menus').error"></span><button type="button" class="theme-settings-text-button" @click="$store.themeSettings.loadResources('menus')">重试</button></div>
    <div class="theme-settings-resource-toolbar"><span class="theme-settings-section-note" x-show="$store.themeSettings.resourceState('menus').busy" role="status">正在加载菜单…</span><button type="button" class="theme-settings-text-button" x-show="$store.themeSettings.resourceState('menus').hasNext" :disabled="$store.themeSettings.resourceState('menus').busy" @click="$store.themeSettings.loadResources('menus', true)">加载更多</button></div>
  </section>
  <section class="theme-settings-section">
    <h3 class="theme-settings-section-title">大小与行为</h3>
    <div class="theme-settings-group">
      <label class="theme-settings-range-row" data-setting-path="desktop.dock.icon_size">
        <span class="theme-settings-copy"><strong>图标大小</strong></span>
        <input type="range" min="36" max="64" step="2"
               :value="$store.themeSettings.value('desktop.dock.icon_size')" @input="$store.themeSettings.update('desktop.dock.icon_size', $event.target.value)" />
        <output x-text="$store.themeSettings.value('desktop.dock.icon_size') + ' px'"></output>
      </label>
      <label class="theme-settings-group-row" data-setting-path="desktop.dock.magnification">
        <span class="theme-settings-copy"><strong>图标放大</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('desktop.dock.magnification')"
               @change="$store.themeSettings.update('desktop.dock.magnification', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
      <label class="theme-settings-range-row" data-setting-path="desktop.dock.magnification_scale"
             data-setting-parent="desktop.dock.magnification" x-show="$store.themeSettings.value('desktop.dock.magnification')">
        <span class="theme-settings-copy"><strong>放大倍率</strong></span>
        <input type="range" min="1" max="2" step="0.1" :disabled="!$store.themeSettings.value('desktop.dock.magnification')"
               :value="$store.themeSettings.value('desktop.dock.magnification_scale')" @input="$store.themeSettings.update('desktop.dock.magnification_scale', $event.target.value)" />
        <output x-text="$store.themeSettings.value('desktop.dock.magnification_scale') + '×'"></output>
      </label>
      <label class="theme-settings-group-row" data-setting-path="desktop.dock.show_labels">
        <span class="theme-settings-copy"><strong>显示图标名称</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('desktop.dock.show_labels')"
               @change="$store.themeSettings.update('desktop.dock.show_labels', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
    </div>
    <div class="theme-settings-group">
      <details class="theme-settings-resource-picker theme-settings-fine-tuning">
        <summary><span class="theme-settings-copy"><strong>间距与背景</strong></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></summary>
        <label class="theme-settings-range-row" data-setting-path="desktop.dock.icon_gap">
          <span class="theme-settings-copy"><strong>图标间距</strong></span>
          <input type="range" min="2" max="12" step="1"
                 :value="$store.themeSettings.value('desktop.dock.icon_gap')" @input="$store.themeSettings.update('desktop.dock.icon_gap', $event.target.value)" />
          <output x-text="$store.themeSettings.value('desktop.dock.icon_gap') + ' px'"></output>
        </label>
        <label class="theme-settings-range-row" data-setting-path="desktop.dock.dock_padding">
          <span class="theme-settings-copy"><strong>面板内边距</strong></span>
          <input type="range" min="4" max="16" step="1"
                 :value="$store.themeSettings.value('desktop.dock.dock_padding')" @input="$store.themeSettings.update('desktop.dock.dock_padding', $event.target.value)" />
          <output x-text="$store.themeSettings.value('desktop.dock.dock_padding') + ' px'"></output>
        </label>
        <label class="theme-settings-range-row" data-setting-path="desktop.dock.glass_blur">
          <span class="theme-settings-copy"><strong>背景模糊</strong></span>
          <input type="range" min="20" max="100" step="5"
                 :value="$store.themeSettings.value('desktop.dock.glass_blur')" @input="$store.themeSettings.update('desktop.dock.glass_blur', $event.target.value)" />
          <output x-text="$store.themeSettings.value('desktop.dock.glass_blur') + '%'"></output>
        </label>
        <label class="theme-settings-range-row" data-setting-path="desktop.dock.glass_opacity">
          <span class="theme-settings-copy"><strong>背景不透明度</strong></span>
          <input type="range" min="10" max="80" step="2"
                 :value="$store.themeSettings.value('desktop.dock.glass_opacity')" @input="$store.themeSettings.update('desktop.dock.glass_opacity', $event.target.value)" />
          <output x-text="$store.themeSettings.value('desktop.dock.glass_opacity') + '%'"></output>
        </label>
      </details>
    </div>
  </section>
</section>
            <section
         class="theme-settings-pane theme-settings-pane-menu-control" data-settings-pane="menu-control"
         x-show="$store.themeSettings.activePane === 'menu-control'" aria-labelledby="theme-settings-title">
  <section class="theme-settings-section">
    <h3 class="theme-settings-section-title">品牌</h3>
    <div class="theme-settings-group">
      <label class="theme-settings-input-row" data-setting-path="general.logo.title">
        <span class="theme-settings-copy"><strong>应用名称</strong></span>
        <input type="text" placeholder="使用站点标题" :value="$store.themeSettings.value('general.logo.title')"
               @input="$store.themeSettings.update('general.logo.title', $event.target.value)" />
      </label>
    </div>

  </section>
  <section class="theme-settings-section">
    <h3 class="theme-settings-section-title">显示项目</h3>
    <div class="theme-settings-group">
      <label class="theme-settings-group-row" data-setting-path="desktop.menubar.search_enabled">
        <span class="theme-settings-copy"><strong>显示搜索</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('desktop.menubar.search_enabled')"
               @change="$store.themeSettings.update('desktop.menubar.search_enabled', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
      <label class="theme-settings-group-row" data-setting-path="desktop.menubar.auth_enabled">
        <span class="theme-settings-copy"><strong>登录入口</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('desktop.menubar.auth_enabled')"
               @change="$store.themeSettings.update('desktop.menubar.auth_enabled', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
      <label class="theme-settings-input-row" data-setting-path="desktop.menubar.login_label"
             data-setting-parent="desktop.menubar.auth_enabled" x-show="$store.themeSettings.value('desktop.menubar.auth_enabled')">
        <span class="theme-settings-copy"><strong>登录文案</strong></span>
        <input type="text" :disabled="!$store.themeSettings.value('desktop.menubar.auth_enabled')" :value="$store.themeSettings.value('desktop.menubar.login_label')"
               @input="$store.themeSettings.update('desktop.menubar.login_label', $event.target.value)" />
      </label>
      <label class="theme-settings-group-row" data-setting-path="desktop.menubar.mobile_menu_enabled">
        <span class="theme-settings-copy"><strong>手机端菜单</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('desktop.menubar.mobile_menu_enabled')"
               @change="$store.themeSettings.update('desktop.menubar.mobile_menu_enabled', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
    </div>

  </section>
  <section class="theme-settings-section">
    <h3 class="theme-settings-section-title">日期与时间</h3>
    <div class="theme-settings-group">
      <label class="theme-settings-group-row" data-setting-path="desktop.menubar.time_enabled">
        <span class="theme-settings-copy"><strong>显示时间</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('desktop.menubar.time_enabled')"
               @change="$store.themeSettings.update('desktop.menubar.time_enabled', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
      <label class="theme-settings-input-row" data-setting-path="desktop.menubar.time_desktop_preset"
             data-setting-parent="desktop.menubar.time_enabled" x-show="$store.themeSettings.value('desktop.menubar.time_enabled')">
        <span class="theme-settings-copy"><strong>桌面时间格式</strong></span>
        <select :value="$store.themeSettings.value('desktop.menubar.time_desktop_preset')" :disabled="!$store.themeSettings.value('desktop.menubar.time_enabled')" @change="$store.themeSettings.update('desktop.menubar.time_desktop_preset', $event.target.value)">
          <option value="time-only">仅时间</option>
          <option value="time-seconds">时间含秒</option>
          <option value="date-time">日期 + 时间</option>
          <option value="weekday-date-time">星期 + 日期 + 时间</option>
          <option value="month-day-weekday-time">月日 + 星期 + 时间</option>
        </select>
      </label>
      <label class="theme-settings-input-row" data-setting-path="desktop.menubar.time_mobile_preset"
             data-setting-parent="desktop.menubar.time_enabled" x-show="$store.themeSettings.value('desktop.menubar.time_enabled')">
        <span class="theme-settings-copy"><strong>手机时间格式</strong></span>
        <select :value="$store.themeSettings.value('desktop.menubar.time_mobile_preset')" :disabled="!$store.themeSettings.value('desktop.menubar.time_enabled')" @change="$store.themeSettings.update('desktop.menubar.time_mobile_preset', $event.target.value)">
          <option value="time-only">仅时间</option>
          <option value="time-seconds">时间含秒</option>
          <option value="date-time">日期 + 时间</option>
          <option value="weekday-date-time">星期 + 日期 + 时间</option>
          <option value="month-day-weekday-time">月日 + 星期 + 时间</option>
        </select>
      </label>
      <div class="theme-settings-group-row" data-setting-path="desktop.menubar.time_hour_cycle"
             data-setting-parent="desktop.menubar.time_enabled" x-show="$store.themeSettings.value('desktop.menubar.time_enabled')">
        <span class="theme-settings-copy"><strong>小时制</strong></span>
        <div class="theme-settings-segmented" role="radiogroup" aria-label="小时制">
          <button type="button" role="radio" :class="{ 'is-selected': $store.themeSettings.value('desktop.menubar.time_hour_cycle') === 12 }"
                  :aria-checked="($store.themeSettings.value('desktop.menubar.time_hour_cycle') === 12).toString()" @click="$store.themeSettings.update('desktop.menubar.time_hour_cycle', 12)">12 小时</button>
          <button type="button" role="radio" :class="{ 'is-selected': $store.themeSettings.value('desktop.menubar.time_hour_cycle') === 24 }"
                  :aria-checked="($store.themeSettings.value('desktop.menubar.time_hour_cycle') === 24).toString()" @click="$store.themeSettings.update('desktop.menubar.time_hour_cycle', 24)">24 小时</button>
        </div>
      </div>
    </div>

  </section>
  <section class="theme-settings-section">
    <div class="theme-settings-group">
      <details class="theme-settings-resource-picker theme-settings-fine-tuning">
        <summary><span class="theme-settings-copy"><strong>菜单栏图标</strong></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></summary>
        <template x-for="field in $store.themeSettings.iconFields.filter(field => field.path === 'general.logo.icon' || field.path.startsWith('desktop.menubar.icons.'))" :key="field.path">
          <div class="theme-settings-group-row" :data-setting-path="field.path">
            <span class="theme-settings-copy"><strong x-text="field.label"></strong></span>
            <button type="button" class="theme-settings-icon-trigger" :aria-label="'选择图标：' + field.label" title="更换图标" aria-haspopup="dialog" aria-controls="theme-asset-picker" @click="$store.themeAssets.openIcon(field.path)"><span class="theme-settings-icon-sample" aria-hidden="true" x-html="$store.themeSettings.iconPreview(field.path)"></span><span class="icon-[lucide--chevrons-up-down] theme-settings-icon-disclosure" aria-hidden="true"></span></button>
          </div>
        </template>
      </details>
      <details class="theme-settings-resource-picker theme-settings-fine-tuning">
        <summary><span class="theme-settings-copy"><strong>菜单背景</strong></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></summary>
        <div class="theme-settings-input-row theme-settings-color-input-row" data-setting-path="desktop.menubar.dropdown_light_bg"
             x-data="{ colorText: $store.themeSettings.value('desktop.menubar.dropdown_light_bg') }"
             x-effect="if (!$store.themeSettings.validationError('desktop.menubar.dropdown_light_bg') && document.activeElement !== $refs.colorText) colorText = $store.themeSettings.value('desktop.menubar.dropdown_light_bg')"
             :class="{ 'is-invalid': $store.themeSettings.validationError('desktop.menubar.dropdown_light_bg') }">
          <label class="theme-settings-copy" for="header-dropdown-light-color"><strong>浅色模式</strong></label>
          <div class="theme-settings-color-value-control">
            <input id="header-dropdown-light-color" type="color" aria-label="浅色模式二级菜单背景颜色" :value="$store.themeSettings.colorParts('desktop.menubar.dropdown_light_bg')?.hex || '#000000'" :disabled="Boolean($store.themeSettings.validationError('desktop.menubar.dropdown_light_bg'))" @input="$store.themeSettings.updateColorHex('desktop.menubar.dropdown_light_bg', $event.target.value)" />
            <input x-ref="colorText" type="text" aria-label="浅色模式颜色值，支持 HEX 或 rgb/rgba" x-model="colorText" :aria-invalid="Boolean($store.themeSettings.validationError('desktop.menubar.dropdown_light_bg')).toString()" aria-describedby="header-dropdown-light_bg-error" @input="$store.themeSettings.updateCssColor('desktop.menubar.dropdown_light_bg', $event.target.value)" @blur="if (!$store.themeSettings.validationError('desktop.menubar.dropdown_light_bg')) colorText = $store.themeSettings.value('desktop.menubar.dropdown_light_bg')" />
          </div>
          <label class="theme-settings-opacity-label" for="header-dropdown-light-opacity">不透明度</label>
          <div class="theme-settings-opacity-control">
            <input id="header-dropdown-light-opacity" type="range" min="0" max="100" step="1" :value="$store.themeSettings.colorParts('desktop.menubar.dropdown_light_bg')?.opacity ?? 100" :disabled="Boolean($store.themeSettings.validationError('desktop.menubar.dropdown_light_bg'))" @input="$store.themeSettings.updateColorOpacity('desktop.menubar.dropdown_light_bg', $event.target.value)" />
            <input type="number" min="0" max="100" step="1" aria-label="浅色模式二级菜单不透明度百分比" :value="$store.themeSettings.colorParts('desktop.menubar.dropdown_light_bg')?.opacity ?? 100" :disabled="Boolean($store.themeSettings.validationError('desktop.menubar.dropdown_light_bg'))" @change="$store.themeSettings.updateColorOpacity('desktop.menubar.dropdown_light_bg', $event.target.value)" /><span aria-hidden="true">%</span>
          </div>
          <small id="header-dropdown-light_bg-error" class="theme-settings-field-error" x-show="$store.themeSettings.validationError('desktop.menubar.dropdown_light_bg')" x-text="$store.themeSettings.validationError('desktop.menubar.dropdown_light_bg')" role="alert"></small>
        </div>
        <div class="theme-settings-input-row theme-settings-color-input-row" data-setting-path="desktop.menubar.dropdown_dark_bg"
             x-data="{ colorText: $store.themeSettings.value('desktop.menubar.dropdown_dark_bg') }"
             x-effect="if (!$store.themeSettings.validationError('desktop.menubar.dropdown_dark_bg') && document.activeElement !== $refs.colorText) colorText = $store.themeSettings.value('desktop.menubar.dropdown_dark_bg')"
             :class="{ 'is-invalid': $store.themeSettings.validationError('desktop.menubar.dropdown_dark_bg') }">
          <label class="theme-settings-copy" for="header-dropdown-dark-color"><strong>深色模式</strong></label>
          <div class="theme-settings-color-value-control">
            <input id="header-dropdown-dark-color" type="color" aria-label="深色模式二级菜单背景颜色" :value="$store.themeSettings.colorParts('desktop.menubar.dropdown_dark_bg')?.hex || '#000000'" :disabled="Boolean($store.themeSettings.validationError('desktop.menubar.dropdown_dark_bg'))" @input="$store.themeSettings.updateColorHex('desktop.menubar.dropdown_dark_bg', $event.target.value)" />
            <input x-ref="colorText" type="text" aria-label="深色模式颜色值，支持 HEX 或 rgb/rgba" x-model="colorText" :aria-invalid="Boolean($store.themeSettings.validationError('desktop.menubar.dropdown_dark_bg')).toString()" aria-describedby="header-dropdown-dark_bg-error" @input="$store.themeSettings.updateCssColor('desktop.menubar.dropdown_dark_bg', $event.target.value)" @blur="if (!$store.themeSettings.validationError('desktop.menubar.dropdown_dark_bg')) colorText = $store.themeSettings.value('desktop.menubar.dropdown_dark_bg')" />
          </div>
          <label class="theme-settings-opacity-label" for="header-dropdown-dark-opacity">不透明度</label>
          <div class="theme-settings-opacity-control">
            <input id="header-dropdown-dark-opacity" type="range" min="0" max="100" step="1" :value="$store.themeSettings.colorParts('desktop.menubar.dropdown_dark_bg')?.opacity ?? 100" :disabled="Boolean($store.themeSettings.validationError('desktop.menubar.dropdown_dark_bg'))" @input="$store.themeSettings.updateColorOpacity('desktop.menubar.dropdown_dark_bg', $event.target.value)" />
            <input type="number" min="0" max="100" step="1" aria-label="深色模式二级菜单不透明度百分比" :value="$store.themeSettings.colorParts('desktop.menubar.dropdown_dark_bg')?.opacity ?? 100" :disabled="Boolean($store.themeSettings.validationError('desktop.menubar.dropdown_dark_bg'))" @change="$store.themeSettings.updateColorOpacity('desktop.menubar.dropdown_dark_bg', $event.target.value)" /><span aria-hidden="true">%</span>
          </div>
          <small id="header-dropdown-dark_bg-error" class="theme-settings-field-error" x-show="$store.themeSettings.validationError('desktop.menubar.dropdown_dark_bg')" x-text="$store.themeSettings.validationError('desktop.menubar.dropdown_dark_bg')" role="alert"></small>
        </div>
      </details>
    </div>
  </section>
</section>
            <section
         class="theme-settings-pane theme-settings-pane-navigation" data-settings-pane="navigation"
         x-show="$store.themeSettings.activePane === 'navigation'" aria-labelledby="theme-settings-title">
  <section class="theme-settings-section">
    <div class="theme-settings-section-heading">
      <h3 class="theme-settings-section-title ts-title-with-tip">
        <span>菜单来源</span>
        <span class="ts-help-tip" tabindex="0" role="note" data-tip="手机端沿用此菜单，内容在后台管理">?</span>
      </h3>
      <button type="button" class="theme-settings-menu-refresh" aria-label="刷新菜单列表" title="刷新菜单列表"
              x-show="!$store.themeSettings.resourceState('menus').error" :disabled="$store.themeSettings.resourceState('menus').busy"
              @click="$store.themeSettings.loadResources('menus')">
        <span class="icon-[lucide--refresh-cw]" aria-hidden="true"></span>
      </button>
    </div>
    <div class="theme-settings-group">
      <label class="theme-settings-input-row" data-setting-path="general.navigation.header_menu_name">
        <span class="theme-settings-copy"><strong>菜单栏菜单</strong></span>
        <select :value="$store.themeSettings.value('general.navigation.header_menu_name')"  @change="$store.themeSettings.update('general.navigation.header_menu_name', $event.target.value)">
          <option value="">沿用默认菜单</option>
          <template x-if="$store.themeSettings.value('general.navigation.header_menu_name') && !$store.themeSettings.resourceOptions('menus').some(option => option.name === $store.themeSettings.value('general.navigation.header_menu_name'))"><option :value="$store.themeSettings.value('general.navigation.header_menu_name')" selected x-text="'已选菜单：' + $store.themeSettings.value('general.navigation.header_menu_name')"></option></template>
          <template x-for="option in $store.themeSettings.resourceOptions('menus')" :key="option.name"><option :value="option.name" :disabled="option.disabled" :selected="$store.themeSettings.value('general.navigation.header_menu_name') === option.name" x-text="option.label"></option></template>
        </select>
      </label>
    </div>
  </section>
  <div class="theme-settings-resource-error" x-show="$store.themeSettings.resourceState('menus').error" role="alert"><span x-text="$store.themeSettings.resourceState('menus').error"></span><button type="button" class="theme-settings-text-button" @click="$store.themeSettings.loadResources('menus')">重试</button></div>
  <div class="theme-settings-resource-toolbar"><span class="theme-settings-section-note" x-show="$store.themeSettings.resourceState('menus').busy" role="status">正在加载菜单…</span><button type="button" class="theme-settings-text-button" x-show="$store.themeSettings.resourceState('menus').hasNext" :disabled="$store.themeSettings.resourceState('menus').busy" @click="$store.themeSettings.loadResources('menus', true)">加载更多</button></div>
</section>
            <section
         class="theme-settings-pane theme-settings-pane-widgets" data-settings-pane="widgets"
         x-show="$store.themeSettings.activePane === 'widgets'" aria-labelledby="theme-settings-title">
  <section class="theme-settings-section">
    <h3 class="theme-settings-section-title">显示与编辑</h3>
    <div class="theme-settings-group">
      <label class="theme-settings-group-row" data-setting-path="widgets.behavior.enabled">
        <span class="theme-settings-copy"><strong>启用桌面小组件</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('widgets.behavior.enabled')"
               @change="$store.themeSettings.update('widgets.behavior.enabled', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
      <label class="theme-settings-group-row" data-setting-path="widgets.behavior.edit_enabled"
             data-setting-parent="widgets.behavior.enabled" x-show="$store.themeSettings.value('widgets.behavior.enabled')">
        <span class="theme-settings-copy"><strong>允许管理员编辑布局</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('widgets.behavior.edit_enabled')" :disabled="!$store.themeSettings.value('widgets.behavior.enabled')"
               @change="$store.themeSettings.update('widgets.behavior.edit_enabled', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
      <label class="theme-settings-group-row" data-setting-path="widgets.behavior.hide_on_mobile"
             data-setting-parent="widgets.behavior.enabled" x-show="$store.themeSettings.value('widgets.behavior.enabled')">
        <span class="theme-settings-copy"><strong title="屏幕宽度不大于 640px 时隐藏">在手机上隐藏小组件</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('widgets.behavior.hide_on_mobile')" :disabled="!$store.themeSettings.value('widgets.behavior.enabled')"
               @change="$store.themeSettings.update('widgets.behavior.hide_on_mobile', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
    </div>

  </section>
  <section class="theme-settings-section">
    <h3 class="theme-settings-section-title">天气</h3>
    <div class="theme-settings-group">
      <label class="theme-settings-input-row" data-setting-path="widgets.weather.city_name">
        <span class="theme-settings-copy"><strong>默认城市</strong></span>
        <input type="text" title="用于没有单独指定城市的天气组件" :value="$store.themeSettings.value('widgets.weather.city_name')"
               @input.debounce.350ms="$store.themeSettings.previewWeatherCity($event.target.value)" @input="$store.themeSettings.update('widgets.weather.city_name', $event.target.value, false)" />
      </label>
      <label class="theme-settings-range-row" data-setting-path="widgets.weather.refresh_minutes">
        <span class="theme-settings-copy"><strong>刷新间隔</strong></span>
        <input type="range" min="10" max="180" step="1"
               :value="$store.themeSettings.value('widgets.weather.refresh_minutes')" @input="$store.themeSettings.update('widgets.weather.refresh_minutes', $event.target.value)" />
        <output x-text="$store.themeSettings.value('widgets.weather.refresh_minutes') + ' 分钟'"></output>
      </label>
    </div>

  </section>
  <section class="theme-settings-section">
    <h3 class="theme-settings-section-title">默认封面</h3>
    <div class="theme-settings-group">
      <div class="theme-settings-group-row theme-settings-image-row" data-setting-path="widgets.behavior.fallback_cover">
        <img class="theme-settings-image-thumbnail" x-show="$store.themeSettings.value('widgets.behavior.fallback_cover')" :src="$store.themeSettings.value('widgets.behavior.fallback_cover') || null" alt="回退封面" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
        <span class="theme-settings-copy"><span class="ts-title-with-tip"><strong>回退封面</strong><span class="ts-help-tip" tabindex="0" role="note" data-tip="文章无封面时使用，留空显示纯色">?</span></span></span>
        <div class="theme-settings-inline-actions">
          <button type="button" class="theme-settings-secondary-button" @click="$store.themeAssets.openImage('widgets.behavior.fallback_cover')">选择图片…</button>
          <button type="button" class="theme-settings-text-button" x-show="$store.themeSettings.value('widgets.behavior.fallback_cover')" @click="$store.themeSettings.clearImage('widgets.behavior.fallback_cover')">移除</button>
        </div>
      </div>
    </div>

  </section>
  <section class="theme-settings-section">
    <h3 class="theme-settings-section-title">桌面管理</h3>
    <div class="theme-settings-group">
      <label class="theme-settings-input-row" data-setting-path="widgets.icons.arrange_direction">
        <span class="theme-settings-copy"><strong>图标整理方向</strong></span>
        <select :value="$store.themeSettings.value('widgets.icons.arrange_direction')" @change="$store.themeSettings.update('widgets.icons.arrange_direction', $event.target.value)">
          <option value="left">靠左</option>
          <option value="right">靠右</option>
        </select>
      </label>
      <div class="theme-settings-group-row" data-setting-path="widgets.layout_json">
        <span class="theme-settings-copy"><span class="ts-title-with-tip"><strong>桌面布局</strong><span class="ts-help-tip" tabindex="0" role="note" data-tip="拖拽摆放并保存为全站默认布局">?</span></span></span>
        <button type="button" class="theme-settings-secondary-button" @click="$store.themeSettings.openLayoutEditor()">打开布局编辑器…</button>
      </div>
    </div>
  </section>

  <section class="theme-settings-section">
    <h3 class="theme-settings-section-title">桌面内容</h3>
    <div class="theme-settings-group">
      <details class="theme-settings-resource-picker" data-setting-path="widgets.icons.categories" @toggle="if ($event.target.open) $store.themeSettings.loadResources('categories')">
        <summary><span class="theme-settings-copy"><strong>文章分类</strong></span><span class="theme-settings-resource-count" x-text="($store.themeSettings.value('widgets.icons.categories') || []).length + ' 项已选择'"></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></summary>
        <div class="theme-settings-resource-body">
          <label class="theme-settings-resource-search"><span class="icon-[lucide--search]" aria-hidden="true"></span><input type="search" placeholder="筛选已加载分类" aria-label="筛选已加载分类" :value="$store.themeSettings.resourceState('categories').query || ''" @input.debounce.300ms="$store.themeSettings.searchResources('categories', $event.target.value)" /></label>
          <p class="theme-settings-resource-message" x-show="$store.themeSettings.resourceState('categories').busy" role="status">正在加载…</p>
          <div class="theme-settings-resource-error" x-show="$store.themeSettings.resourceState('categories').error" role="alert"><span x-text="$store.themeSettings.resourceState('categories').error"></span><button type="button" class="theme-settings-text-button" @click="$store.themeSettings.loadResources('categories')">重试</button></div>
          <div class="theme-settings-resource-options">
            <template x-for="option in $store.themeSettings.resourceOptions('categories')" :key="option.name">
              <label class="theme-settings-resource-option"><input type="checkbox" :checked="$store.themeSettings.resourceSelected('widgets.icons.categories', option.name)" :disabled="option.disabled &amp;&amp; !$store.themeSettings.resourceSelected('widgets.icons.categories', option.name)" @change="$store.themeSettings.toggleResource('widgets.icons.categories', option.name)" /><span x-text="option.label"></span></label>
            </template>
          </div>
          <p class="theme-settings-resource-message" x-show="$store.themeSettings.resourceState('categories').loaded && !$store.themeSettings.resourceState('categories').busy && !$store.themeSettings.resourceState('categories').error && !$store.themeSettings.resourceOptions('categories').length">暂无匹配内容</p>
          <button type="button" class="theme-settings-text-button" x-show="$store.themeSettings.resourceState('categories').hasNext" :disabled="$store.themeSettings.resourceState('categories').busy" @click="$store.themeSettings.loadResources('categories', true)">加载更多</button>
        </div>
      </details>
      <details class="theme-settings-resource-picker" data-setting-path="widgets.icons.tags" @toggle="if ($event.target.open) $store.themeSettings.loadResources('tags')">
        <summary><span class="theme-settings-copy"><strong>文章标签</strong></span><span class="theme-settings-resource-count" x-text="($store.themeSettings.value('widgets.icons.tags') || []).length + ' 项已选择'"></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></summary>
        <div class="theme-settings-resource-body">
          <label class="theme-settings-resource-search"><span class="icon-[lucide--search]" aria-hidden="true"></span><input type="search" placeholder="筛选已加载标签" aria-label="筛选已加载标签" :value="$store.themeSettings.resourceState('tags').query || ''" @input.debounce.300ms="$store.themeSettings.searchResources('tags', $event.target.value)" /></label>
          <p class="theme-settings-resource-message" x-show="$store.themeSettings.resourceState('tags').busy" role="status">正在加载…</p>
          <div class="theme-settings-resource-error" x-show="$store.themeSettings.resourceState('tags').error" role="alert"><span x-text="$store.themeSettings.resourceState('tags').error"></span><button type="button" class="theme-settings-text-button" @click="$store.themeSettings.loadResources('tags')">重试</button></div>
          <div class="theme-settings-resource-options">
            <template x-for="option in $store.themeSettings.resourceOptions('tags')" :key="option.name">
              <label class="theme-settings-resource-option"><input type="checkbox" :checked="$store.themeSettings.resourceSelected('widgets.icons.tags', option.name)" :disabled="option.disabled &amp;&amp; !$store.themeSettings.resourceSelected('widgets.icons.tags', option.name)" @change="$store.themeSettings.toggleResource('widgets.icons.tags', option.name)" /><span x-text="option.label"></span></label>
            </template>
          </div>
          <p class="theme-settings-resource-message" x-show="$store.themeSettings.resourceState('tags').loaded && !$store.themeSettings.resourceState('tags').busy && !$store.themeSettings.resourceState('tags').error && !$store.themeSettings.resourceOptions('tags').length">暂无匹配内容</p>
          <button type="button" class="theme-settings-text-button" x-show="$store.themeSettings.resourceState('tags').hasNext" :disabled="$store.themeSettings.resourceState('tags').busy" @click="$store.themeSettings.loadResources('tags', true)">加载更多</button>
        </div>
      </details>
      <details class="theme-settings-resource-picker" data-setting-path="widgets.icons.posts" @toggle="if ($event.target.open) $store.themeSettings.loadResources('posts')">
        <summary><span class="theme-settings-copy"><strong>文章</strong></span><span class="theme-settings-resource-count" x-text="($store.themeSettings.value('widgets.icons.posts') || []).length + ' 项已选择'"></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></summary>
        <div class="theme-settings-resource-body">
          <label class="theme-settings-resource-search"><span class="icon-[lucide--search]" aria-hidden="true"></span><input type="search" placeholder="筛选已加载文章" aria-label="筛选已加载文章" :value="$store.themeSettings.resourceState('posts').query || ''" @input.debounce.300ms="$store.themeSettings.searchResources('posts', $event.target.value)" /></label>
          <p class="theme-settings-resource-message" x-show="$store.themeSettings.resourceState('posts').busy" role="status">正在加载…</p>
          <div class="theme-settings-resource-error" x-show="$store.themeSettings.resourceState('posts').error" role="alert"><span x-text="$store.themeSettings.resourceState('posts').error"></span><button type="button" class="theme-settings-text-button" @click="$store.themeSettings.loadResources('posts')">重试</button></div>
          <div class="theme-settings-resource-options">
            <template x-for="option in $store.themeSettings.resourceOptions('posts')" :key="option.name">
              <label class="theme-settings-resource-option"><input type="checkbox" :checked="$store.themeSettings.resourceSelected('widgets.icons.posts', option.name)" :disabled="option.disabled &amp;&amp; !$store.themeSettings.resourceSelected('widgets.icons.posts', option.name)" @change="$store.themeSettings.toggleResource('widgets.icons.posts', option.name)" /><span x-text="option.label"></span></label>
            </template>
          </div>
          <p class="theme-settings-resource-message" x-show="$store.themeSettings.resourceState('posts').loaded && !$store.themeSettings.resourceState('posts').busy && !$store.themeSettings.resourceState('posts').error && !$store.themeSettings.resourceOptions('posts').length">暂无匹配内容</p>
          <button type="button" class="theme-settings-text-button" x-show="$store.themeSettings.resourceState('posts').hasNext" :disabled="$store.themeSettings.resourceState('posts').busy" @click="$store.themeSettings.loadResources('posts', true)">加载更多</button>
        </div>
      </details>
      <details class="theme-settings-resource-picker" data-setting-path="widgets.icons.single_pages" @toggle="if ($event.target.open) $store.themeSettings.loadResources('singlepages')">
        <summary><span class="theme-settings-copy"><strong>独立页面</strong></span><span class="theme-settings-resource-count" x-text="($store.themeSettings.value('widgets.icons.single_pages') || []).length + ' 项已选择'"></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></summary>
        <div class="theme-settings-resource-body">
          <label class="theme-settings-resource-search"><span class="icon-[lucide--search]" aria-hidden="true"></span><input type="search" placeholder="筛选已加载页面" aria-label="筛选已加载页面" :value="$store.themeSettings.resourceState('singlepages').query || ''" @input.debounce.300ms="$store.themeSettings.searchResources('singlepages', $event.target.value)" /></label>
          <p class="theme-settings-resource-message" x-show="$store.themeSettings.resourceState('singlepages').busy" role="status">正在加载…</p>
          <div class="theme-settings-resource-error" x-show="$store.themeSettings.resourceState('singlepages').error" role="alert"><span x-text="$store.themeSettings.resourceState('singlepages').error"></span><button type="button" class="theme-settings-text-button" @click="$store.themeSettings.loadResources('singlepages')">重试</button></div>
          <div class="theme-settings-resource-options">
            <template x-for="option in $store.themeSettings.resourceOptions('singlepages')" :key="option.name">
              <label class="theme-settings-resource-option"><input type="checkbox" :checked="$store.themeSettings.resourceSelected('widgets.icons.single_pages', option.name)" :disabled="option.disabled &amp;&amp; !$store.themeSettings.resourceSelected('widgets.icons.single_pages', option.name)" @change="$store.themeSettings.toggleResource('widgets.icons.single_pages', option.name)" /><span x-text="option.label"></span></label>
            </template>
          </div>
          <p class="theme-settings-resource-message" x-show="$store.themeSettings.resourceState('singlepages').loaded && !$store.themeSettings.resourceState('singlepages').busy && !$store.themeSettings.resourceState('singlepages').error && !$store.themeSettings.resourceOptions('singlepages').length">暂无匹配内容</p>
          <button type="button" class="theme-settings-text-button" x-show="$store.themeSettings.resourceState('singlepages').hasNext" :disabled="$store.themeSettings.resourceState('singlepages').busy" @click="$store.themeSettings.loadResources('singlepages', true)">加载更多</button>
        </div>
      </details>
    </div>
  </section>
  <section class="theme-settings-section">
    <div class="theme-settings-section-heading">
      <h3 class="theme-settings-section-title ts-title-with-tip">
        <span>自定义图标</span>
        <span class="ts-help-tip" tabindex="0" role="note" data-tip="已有名称用于保留位置，标题在编辑器中调整">?</span>
      </h3>
    </div>
    <div class="theme-settings-group">
      <div class="theme-settings-custom-icon-list" data-setting-path="widgets.icons.custom_icons">
        <template x-for="(item, index) in ($store.themeSettings.value('widgets.icons.custom_icons') || [])" :key="index">
          <div class="theme-settings-custom-icon-editor">
            <div class="theme-settings-row-heading"><strong x-text="item.name || '新图标'"></strong><button type="button" class="theme-settings-text-button is-danger" @click="$store.themeSettings.removeCustomIcon(index)">移除图标</button></div>
            <label class="theme-settings-input-row"><span>名称</span><input type="text" :value="item.name" :readonly="$store.themeSettings.customIconNameLocked(index)" @input="$store.themeSettings.updateCustomIcon(index, 'name', $event.target.value)" /></label>
            <label class="theme-settings-input-row"><span>链接</span><input type="text" placeholder="/about 或 https://…" :value="item.href" @input="$store.themeSettings.updateCustomIcon(index, 'href', $event.target.value)" /></label>
            <div class="theme-settings-group-row ts-icon-style-row">
              <span>图标样式</span>
              <div class="ts-schematic-choices" role="radiogroup" aria-label="图标样式">
                <button type="button" role="radio" class="ts-schematic-card" :class="{ 'is-selected': (item.type || 'folder') === 'folder' }" :aria-checked="((item.type || 'folder') === 'folder').toString()" @click="$store.themeSettings.updateCustomIcon(index, 'type', 'folder')">
                  <span class="ts-mini-glyph is-folder" aria-hidden="true"></span><span>文件夹</span>
                </button>
                <button type="button" role="radio" class="ts-schematic-card" :class="{ 'is-selected': item.type === 'document' }" :aria-checked="(item.type === 'document').toString()" @click="$store.themeSettings.updateCustomIcon(index, 'type', 'document')">
                  <span class="ts-mini-glyph is-doc" aria-hidden="true"></span><span>文稿</span>
                </button>
                <button type="button" role="radio" class="ts-schematic-card" :class="{ 'is-selected': item.type === 'link' }" :aria-checked="(item.type === 'link').toString()" @click="$store.themeSettings.updateCustomIcon(index, 'type', 'link')">
                  <span class="ts-mini-glyph is-link" aria-hidden="true"><span class="icon-[lucide--globe]"></span></span><span>链接</span>
                </button>
              </div>
            </div>
            <label class="theme-settings-group-row"><span>在新窗口打开</span><input type="checkbox" class="theme-settings-switch-input" :checked="item.external" @change="$store.themeSettings.updateCustomIcon(index, 'external', $event.target.checked)" /><span class="theme-settings-switch" aria-hidden="true"></span></label>
          </div>
        </template>
        <div class="theme-settings-group-row"><span class="theme-settings-copy"><small x-show="!($store.themeSettings.value('widgets.icons.custom_icons') || []).length">为常用链接添加桌面入口。</small></span><button type="button" class="theme-settings-secondary-button" @click="$store.themeSettings.addCustomIcon()"><span class="icon-[lucide--plus]" aria-hidden="true"></span>添加图标</button></div>
        <p class="theme-settings-field-error" x-show="$store.themeSettings.validationError('widgets.icons.custom_icons')" x-text="$store.themeSettings.validationError('widgets.icons.custom_icons')" role="alert"></p>
      </div>
    </div>

  </section>
</section>
            <section
         class="theme-settings-pane theme-settings-pane-notifications" data-settings-pane="notifications"
         x-show="$store.themeSettings.activePane === 'notifications'" aria-labelledby="theme-settings-title">
  <section class="theme-settings-section">
    <h3 class="theme-settings-section-title">通知中心</h3>
    <div class="theme-settings-group">
      <label class="theme-settings-input-row" data-setting-path="desktop.notification_center.title">
        <span class="theme-settings-copy"><strong>登录后名称</strong></span>
        <input type="text" :value="$store.themeSettings.value('desktop.notification_center.title')"
               @input="$store.themeSettings.update('desktop.notification_center.title', $event.target.value)" />
      </label>
      <label class="theme-settings-input-row" data-setting-path="desktop.notification_center.guest_title">
        <span class="theme-settings-copy"><strong>访客名称</strong></span>
        <input type="text" :value="$store.themeSettings.value('desktop.notification_center.guest_title')"
               @input="$store.themeSettings.update('desktop.notification_center.guest_title', $event.target.value)" />
      </label>
      <label class="theme-settings-group-row" data-setting-path="desktop.notification_center.default_open">
        <span class="theme-settings-copy"><strong>首次进入桌面时展开</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('desktop.notification_center.default_open')"
               @change="$store.themeSettings.update('desktop.notification_center.default_open', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
    </div>

  </section>
  <section class="theme-settings-section">
    <h3 class="theme-settings-section-title">通知权限</h3>
    <div class="theme-settings-group">
      <div class="theme-settings-group-row"><span class="theme-settings-copy"><strong>读取、已读与删除</strong></span><span class="theme-settings-readonly-value">由 Halo 管理</span></div>
    </div>
  </section>

</section>
            <section
         class="theme-settings-pane theme-settings-pane-apps" data-settings-pane="apps"
         x-show="$store.themeSettings.activePane === 'apps'" aria-labelledby="theme-settings-title">
  <section class="theme-settings-section theme-settings-app-list" data-settings-app-list x-show="$store.themeSettings.activeApp === null" aria-label="应用设置入口">
    <div class="theme-settings-group">
      <button type="button" class="theme-settings-link-row theme-settings-app-entry" data-settings-app-entry="reader" :class="{ 'is-unavailable': !$store.themeSettings.appAvailable('reader') }" @click="$store.themeSettings.openApp('reader')"><span class="theme-settings-navigation-icon" data-icon-color="blue" aria-hidden="true"><span class="icon-[lucide--book-open]"></span></span><span class="theme-settings-copy"><strong>阅读</strong></span><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.appAvailable('reader') }" x-text="$store.themeSettings.appAvailable('reader') ? '已启用' : '未启用'"></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></button>
      <button type="button" class="theme-settings-link-row theme-settings-app-entry" data-settings-app-entry="archives" :class="{ 'is-unavailable': !$store.themeSettings.appAvailable('archives') }" @click="$store.themeSettings.openApp('archives')"><span class="theme-settings-navigation-icon" data-icon-color="orange" aria-hidden="true"><span class="icon-[lucide--archive]"></span></span><span class="theme-settings-copy"><strong>归档</strong></span><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.appAvailable('archives') }" x-text="$store.themeSettings.appAvailable('archives') ? '已启用' : '未启用'"></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></button>
      <button type="button" class="theme-settings-link-row theme-settings-app-entry" data-settings-app-entry="auth" :class="{ 'is-unavailable': !$store.themeSettings.appAvailable('auth') }" @click="$store.themeSettings.openApp('auth')"><span class="theme-settings-navigation-icon" data-icon-color="gray" aria-hidden="true"><span class="icon-[lucide--lock]"></span></span><span class="theme-settings-copy"><strong>登录</strong></span><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.appAvailable('auth') }" x-text="$store.themeSettings.appAvailable('auth') ? '已启用' : '未启用'"></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></button>
      <button type="button" class="theme-settings-link-row theme-settings-app-entry" data-settings-app-entry="photos" :class="{ 'is-unavailable': !$store.themeSettings.appAvailable('photos') }" @click="$store.themeSettings.openApp('photos')"><span class="theme-settings-navigation-icon" data-icon-color="green" aria-hidden="true"><span class="icon-[lucide--image]"></span></span><span class="theme-settings-copy"><strong>图库</strong></span><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.appAvailable('photos') }" x-text="$store.themeSettings.appAvailable('photos') ? '已启用' : '未启用'"></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></button>
      <button type="button" class="theme-settings-link-row theme-settings-app-entry" data-settings-app-entry="docsme" :class="{ 'is-unavailable': !$store.themeSettings.appAvailable('docsme') }" @click="$store.themeSettings.openApp('docsme')"><span class="theme-settings-navigation-icon" data-icon-color="blue" aria-hidden="true"><span class="icon-[lucide--library]"></span></span><span class="theme-settings-copy"><strong>文档</strong></span><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.appAvailable('docsme') }" x-text="$store.themeSettings.appAvailable('docsme') ? '已启用' : '未启用'"></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></button>
      <button type="button" class="theme-settings-link-row theme-settings-app-entry" data-settings-app-entry="bangumis" :class="{ 'is-unavailable': !$store.themeSettings.appAvailable('bangumis') }" @click="$store.themeSettings.openApp('bangumis')"><span class="theme-settings-navigation-icon" data-icon-color="purple" aria-hidden="true"><span class="icon-[lucide--tv]"></span></span><span class="theme-settings-copy"><strong>追番</strong></span><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.appAvailable('bangumis') }" x-text="$store.themeSettings.appAvailable('bangumis') ? '已启用' : '未启用'"></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></button>
      <button type="button" class="theme-settings-link-row theme-settings-app-entry" data-settings-app-entry="moments" :class="{ 'is-unavailable': !$store.themeSettings.appAvailable('moments') }" @click="$store.themeSettings.openApp('moments')"><span class="theme-settings-navigation-icon" data-icon-color="purple" aria-hidden="true"><span class="icon-[lucide--message-circle]"></span></span><span class="theme-settings-copy"><strong>瞬间</strong></span><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.appAvailable('moments') }" x-text="$store.themeSettings.appAvailable('moments') ? '已启用' : '未启用'"></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></button>
      <button type="button" class="theme-settings-link-row theme-settings-app-entry" data-settings-app-entry="douban" :class="{ 'is-unavailable': !$store.themeSettings.appAvailable('douban') }" @click="$store.themeSettings.openApp('douban')"><span class="theme-settings-navigation-icon" data-icon-color="green" aria-hidden="true"><span class="icon-[lucide--book-open]"></span></span><span class="theme-settings-copy"><strong>豆瓣</strong></span><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.appAvailable('douban') }" x-text="$store.themeSettings.appAvailable('douban') ? '已启用' : '未启用'"></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></button>
      <button type="button" class="theme-settings-link-row theme-settings-app-entry" data-settings-app-entry="links" :class="{ 'is-unavailable': !$store.themeSettings.appAvailable('links') }" @click="$store.themeSettings.openApp('links')"><span class="theme-settings-navigation-icon" data-icon-color="blue" aria-hidden="true"><span class="icon-[lucide--link]"></span></span><span class="theme-settings-copy"><strong>友链</strong></span><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.appAvailable('links') }" x-text="$store.themeSettings.appAvailable('links') ? '已启用' : '未启用'"></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></button>
      <button type="button" class="theme-settings-link-row theme-settings-app-entry" data-settings-app-entry="steam" :class="{ 'is-unavailable': !$store.themeSettings.appAvailable('steam') }" @click="$store.themeSettings.openApp('steam')"><span class="theme-settings-navigation-icon" data-icon-color="orange" aria-hidden="true"><span class="icon-[lucide--gamepad-2]"></span></span><span class="theme-settings-copy"><strong>Steam</strong></span><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.appAvailable('steam') }" x-text="$store.themeSettings.appAvailable('steam') ? '已启用' : '未启用'"></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></button>
      <button type="button" class="theme-settings-link-row theme-settings-app-entry" data-settings-app-entry="equipments" :class="{ 'is-unavailable': !$store.themeSettings.appAvailable('equipments') }" @click="$store.themeSettings.openApp('equipments')"><span class="theme-settings-navigation-icon" data-icon-color="gray" aria-hidden="true"><span class="icon-[lucide--headphones]"></span></span><span class="theme-settings-copy"><strong>装备</strong></span><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.appAvailable('equipments') }" x-text="$store.themeSettings.appAvailable('equipments') ? '已启用' : '未启用'"></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></button>
      <button type="button" class="theme-settings-link-row theme-settings-app-entry" data-settings-app-entry="music" :class="{ 'is-unavailable': !$store.themeSettings.appAvailable('music') }" @click="$store.themeSettings.openApp('music')"><span class="theme-settings-navigation-icon" data-icon-color="purple" aria-hidden="true"><span class="icon-[lucide--music]"></span></span><span class="theme-settings-copy"><strong>音乐</strong></span><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.appAvailable('music') }" x-text="$store.themeSettings.appAvailable('music') ? '已启用' : '未启用'"></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></button>
      <button type="button" class="theme-settings-link-row theme-settings-app-entry" data-settings-app-entry="schedule" :class="{ 'is-unavailable': !$store.themeSettings.appAvailable('schedule') }" @click="$store.themeSettings.openApp('schedule')"><span class="theme-settings-navigation-icon" data-icon-color="blue" aria-hidden="true"><span class="icon-[lucide--calendar-clock]"></span></span><span class="theme-settings-copy"><strong>日程</strong></span><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.appAvailable('schedule') }" x-text="$store.themeSettings.appAvailable('schedule') ? '已启用' : '未启用'"></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></button>
      <button type="button" class="theme-settings-link-row theme-settings-app-entry" data-settings-app-entry="shop" :class="{ 'is-unavailable': !$store.themeSettings.value('plugins.shop.display.dock_entry_enabled') }" @click="$store.themeSettings.openApp('shop')"><span class="theme-settings-navigation-icon" data-icon-color="blue" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 7h14l1 14H4L5 7Z"></path><path d="M9 8V6a3 3 0 0 1 6 0v2"></path></svg></span><span class="theme-settings-copy"><strong>商店</strong></span><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.value('plugins.shop.display.dock_entry_enabled') }" x-text="$store.themeSettings.value('plugins.shop.display.dock_entry_enabled') ? '入口已开启' : '入口未开启'"></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></button>
    </div>
  </section>
  <section class="theme-settings-section theme-settings-app-section" data-settings-app="moments" x-show="$store.themeSettings.activeApp === 'moments'">
    <div class="theme-settings-section-heading"><h3 class="theme-settings-section-title"><span class="sky-sidebar-icon--purple icon-[lucide--message-circle]" aria-hidden="true"></span>瞬间</h3><span class="ts-title-with-tip"><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.appAvailable('moments') }" x-text="$store.themeSettings.appAvailable('moments') ? '已启用' : '未启用'"></span><span class="ts-help-tip is-end" x-show="!$store.themeSettings.appAvailable('moments')" tabindex="0" role="note" data-tip="插件启用后自动生效，可预先配置">?</span></span></div>
    <div class="theme-settings-group" :class="{ 'is-preconfig': !$store.themeSettings.appAvailable('moments') }">
      <div class="theme-settings-group-row theme-settings-image-row" data-setting-path="plugins.moments.cover.image_url">
        <img class="theme-settings-image-thumbnail" x-show="$store.themeSettings.value('plugins.moments.cover.image_url')" :src="$store.themeSettings.value('plugins.moments.cover.image_url') || null" alt="封面图片" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
        <span class="theme-settings-copy"><strong title="推荐横向图片；留空时不显示封面">封面图片</strong></span>
        <div class="theme-settings-inline-actions">
          <button type="button" class="theme-settings-secondary-button" @click="$store.themeAssets.openImage('plugins.moments.cover.image_url')">选择图片…</button>
          <button type="button" class="theme-settings-text-button" x-show="$store.themeSettings.value('plugins.moments.cover.image_url')" @click="$store.themeSettings.clearImage('plugins.moments.cover.image_url')">移除</button>
        </div>
      </div>
      <label class="theme-settings-input-row" data-setting-path="plugins.moments.profile.display_name">
        <span class="theme-settings-copy"><strong>封面名称</strong></span>
        <input type="text" placeholder="使用站点标题" :value="$store.themeSettings.value('plugins.moments.profile.display_name')"
               @input="$store.themeSettings.update('plugins.moments.profile.display_name', $event.target.value)" />
      </label>
      <label class="theme-settings-input-row" data-setting-path="plugins.moments.profile.subtitle">
        <span class="theme-settings-copy"><strong>封面副标题</strong></span>
        <input type="text" placeholder="使用站点副标题" :value="$store.themeSettings.value('plugins.moments.profile.subtitle')"
               @input="$store.themeSettings.update('plugins.moments.profile.subtitle', $event.target.value)" />
      </label>
      <label class="theme-settings-input-row" data-setting-path="plugins.moments.style.color_mode">
        <span class="theme-settings-copy"><strong>配色模式</strong></span>
        <select :value="$store.themeSettings.value('plugins.moments.style.color_mode')" @change="$store.themeSettings.update('plugins.moments.style.color_mode', $event.target.value)">
          <option value="wechat">微信风格</option>
          <option value="theme">跟随主题</option>
        </select>
      </label>
      <label class="theme-settings-group-row" data-setting-path="plugins.moments.publish.enabled">
        <span class="theme-settings-copy"><strong>允许登录用户在前端发布</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('plugins.moments.publish.enabled')"
               @change="$store.themeSettings.update('plugins.moments.publish.enabled', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
      <label class="theme-settings-group-row" data-setting-path="plugins.moments.publish.image_upload" :class="{ 'is-disabled': !$store.themeSettings.value('plugins.moments.publish.enabled') }">
        <span class="theme-settings-copy"><strong>图片上传</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('plugins.moments.publish.image_upload')" :disabled="!$store.themeSettings.value('plugins.moments.publish.enabled')"
               @change="$store.themeSettings.update('plugins.moments.publish.image_upload', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
      <label class="theme-settings-group-row" data-setting-path="plugins.moments.publish.video_upload" :class="{ 'is-disabled': !$store.themeSettings.value('plugins.moments.publish.enabled') }">
        <span class="theme-settings-copy"><strong>视频上传</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('plugins.moments.publish.video_upload')" :disabled="!$store.themeSettings.value('plugins.moments.publish.enabled')"
               @change="$store.themeSettings.update('plugins.moments.publish.video_upload', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
      <label class="theme-settings-group-row" data-setting-path="plugins.moments.publish.audio_upload" :class="{ 'is-disabled': !$store.themeSettings.value('plugins.moments.publish.enabled') }">
        <span class="theme-settings-copy"><strong>音频上传</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('plugins.moments.publish.audio_upload')" :disabled="!$store.themeSettings.value('plugins.moments.publish.enabled')"
               @change="$store.themeSettings.update('plugins.moments.publish.audio_upload', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
    </div>
  </section>
  <section class="theme-settings-section theme-settings-app-section" data-settings-app="douban" x-show="$store.themeSettings.activeApp === 'douban'">
    <div class="theme-settings-section-heading"><h3 class="theme-settings-section-title"><span class="sky-sidebar-icon--green icon-[lucide--book-open]" aria-hidden="true"></span>豆瓣</h3><span class="ts-title-with-tip"><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.appAvailable('douban') }" x-text="$store.themeSettings.appAvailable('douban') ? '已启用' : '未启用'"></span><span class="ts-help-tip is-end" x-show="!$store.themeSettings.appAvailable('douban')" tabindex="0" role="note" data-tip="插件启用后自动生效，可预先配置">?</span></span></div>
    <div class="theme-settings-group" :class="{ 'is-preconfig': !$store.themeSettings.appAvailable('douban') }">
      <label class="theme-settings-group-row" data-setting-path="plugins.douban.enable_3d_books">
        <span class="theme-settings-copy"><strong>3D 书封</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('plugins.douban.enable_3d_books')" @change="$store.themeSettings.update('plugins.douban.enable_3d_books', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
      <div class="theme-settings-group-row" data-setting-path="plugins.douban.profile.icon"><span class="theme-settings-copy"><strong title="留空时使用默认书影音图标">页面图标</strong></span><button type="button" class="theme-settings-icon-trigger" aria-label="选择图标：书影音页面" title="更换图标" aria-haspopup="dialog" aria-controls="theme-asset-picker" @click="$store.themeAssets.openIcon('plugins.douban.profile.icon')"><span class="theme-settings-icon-sample" aria-hidden="true" x-html="$store.themeSettings.iconPreview('plugins.douban.profile.icon')"></span><span class="icon-[lucide--chevrons-up-down] theme-settings-icon-disclosure" aria-hidden="true"></span></button></div>
      <label class="theme-settings-input-row" data-setting-path="plugins.douban.profile.display_name">
        <span class="theme-settings-copy"><strong>页面标题</strong></span>
        <input type="text" placeholder="使用当前页面标题" :value="$store.themeSettings.value('plugins.douban.profile.display_name')"
               @input="$store.themeSettings.update('plugins.douban.profile.display_name', $event.target.value)" />
      </label>
      <label class="theme-settings-input-row is-textarea" data-setting-path="plugins.douban.profile.subtitle">
        <span class="theme-settings-copy"><strong>页面说明</strong></span>
        <textarea rows="2" placeholder="使用默认书影音说明" :value="$store.themeSettings.value('plugins.douban.profile.subtitle')"
                  @input="$store.themeSettings.update('plugins.douban.profile.subtitle', $event.target.value)"></textarea>
      </label>
      <label class="theme-settings-input-row" data-setting-path="plugins.douban.style.color_mode">
        <span class="theme-settings-copy"><strong>配色模式</strong></span>
        <select :value="$store.themeSettings.value('plugins.douban.style.color_mode')" @change="$store.themeSettings.update('plugins.douban.style.color_mode', $event.target.value)">
          <option value="douban">豆瓣绿</option>
          <option value="theme">跟随主题</option>
        </select>
      </label>
    </div>
  </section>
  <section class="theme-settings-section theme-settings-app-section" data-settings-app="links" x-show="$store.themeSettings.activeApp === 'links'">
    <div class="theme-settings-section-heading"><h3 class="theme-settings-section-title"><span class="sky-sidebar-icon--blue icon-[lucide--link]" aria-hidden="true"></span>友链</h3><span class="ts-title-with-tip"><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.appAvailable('links') }" x-text="$store.themeSettings.appAvailable('links') ? '已启用' : '未启用'"></span><span class="ts-help-tip is-end" x-show="!$store.themeSettings.appAvailable('links')" tabindex="0" role="note" data-tip="插件启用后自动生效，可预先配置">?</span></span></div>
    <div class="theme-settings-group" :class="{ 'is-preconfig': !$store.themeSettings.appAvailable('links') }">
      <label class="theme-settings-input-row" data-setting-path="plugins.links.profile.display_name">
        <span class="theme-settings-copy"><strong>全部友链标题</strong></span>
        <input type="text" placeholder="全部友链" :value="$store.themeSettings.value('plugins.links.profile.display_name')"
               @input="$store.themeSettings.update('plugins.links.profile.display_name', $event.target.value)" />
      </label>
    </div>
  </section>
  <section class="theme-settings-section theme-settings-app-section" data-settings-app="steam" x-show="$store.themeSettings.activeApp === 'steam'">
    <div class="theme-settings-section-heading"><h3 class="theme-settings-section-title"><span class="sky-sidebar-icon--orange icon-[lucide--gamepad-2]" aria-hidden="true"></span>Steam</h3><span class="ts-title-with-tip"><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.appAvailable('steam') }" x-text="$store.themeSettings.appAvailable('steam') ? '已启用' : '未启用'"></span><span class="ts-help-tip is-end" x-show="!$store.themeSettings.appAvailable('steam')" tabindex="0" role="note" data-tip="插件启用后自动生效，可预先配置">?</span></span></div>
    <div class="theme-settings-group" :class="{ 'is-preconfig': !$store.themeSettings.appAvailable('steam') }">
      <div class="theme-settings-group-row theme-settings-image-row" data-setting-path="plugins.steam.cover.image_url">
        <img class="theme-settings-image-thumbnail" x-show="$store.themeSettings.value('plugins.steam.cover.image_url')" :src="$store.themeSettings.value('plugins.steam.cover.image_url') || null" alt="背景图片" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
        <span class="theme-settings-copy"><span class="ts-title-with-tip"><strong>背景图片</strong><span class="ts-help-tip" tabindex="0" role="note" data-tip="留空时使用内置游戏背景">?</span></span></span>
        <div class="theme-settings-inline-actions">
          <button type="button" class="theme-settings-secondary-button" @click="$store.themeAssets.openImage('plugins.steam.cover.image_url')">选择图片…</button>
          <button type="button" class="theme-settings-text-button" x-show="$store.themeSettings.value('plugins.steam.cover.image_url')" @click="$store.themeSettings.clearImage('plugins.steam.cover.image_url')">移除</button>
        </div>
      </div>
    </div>
  </section>
  <section class="theme-settings-section theme-settings-app-section" data-settings-app="equipments" x-show="$store.themeSettings.activeApp === 'equipments'">
    <div class="theme-settings-section-heading"><h3 class="theme-settings-section-title"><span class="sky-sidebar-icon--teal icon-[lucide--headphones]" aria-hidden="true"></span>装备</h3><span class="ts-title-with-tip"><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.appAvailable('equipments') }" x-text="$store.themeSettings.appAvailable('equipments') ? '已启用' : '未启用'"></span><span class="ts-help-tip is-end" x-show="!$store.themeSettings.appAvailable('equipments')" tabindex="0" role="note" data-tip="插件启用后自动生效，可预先配置">?</span></span></div>
    <div class="theme-settings-group" :class="{ 'is-preconfig': !$store.themeSettings.appAvailable('equipments') }">
      <label class="theme-settings-input-row" data-setting-path="plugins.equipments.default_card_finish">
        <span class="theme-settings-copy"><strong>卡面材质</strong></span>
        <select :value="$store.themeSettings.value('plugins.equipments.default_card_finish')" @change="$store.themeSettings.update('plugins.equipments.default_card_finish', $event.target.value)">
          <option value="holo-iridescent">棱镜 × 虹彩</option>
          <option value="holo">棱镜折射</option>
          <option value="iridescent">柔光虹彩</option>
          <option value="pearl">珠光陶瓷</option>
          <option value="sparkle">星闪微粒</option>
          <option value="chrome">阳极镜铬</option>
          <option value="etched">精密蚀刻</option>
        </select>
      </label>
      <label class="theme-settings-input-row" data-setting-path="plugins.equipments.profile.display_name">
        <span class="theme-settings-copy"><strong>全部装备标题</strong></span>
        <input type="text" placeholder="使用插件设置中的标题" :value="$store.themeSettings.value('plugins.equipments.profile.display_name')"
               @input="$store.themeSettings.update('plugins.equipments.profile.display_name', $event.target.value)" />
      </label>
      <label class="theme-settings-input-row is-textarea" data-setting-path="plugins.equipments.profile.subtitle">
        <span class="theme-settings-copy"><strong>全部装备描述</strong></span>
        <textarea rows="2" placeholder="使用默认装备描述" :value="$store.themeSettings.value('plugins.equipments.profile.subtitle')"
                  @input="$store.themeSettings.update('plugins.equipments.profile.subtitle', $event.target.value)"></textarea>
      </label>
    </div>
  </section>
  <section class="theme-settings-section theme-settings-app-section" data-settings-app="shop" x-show="$store.themeSettings.activeApp === 'shop'">
    <div class="theme-settings-section-heading"><h3 class="theme-settings-section-title"><svg class="sky-sidebar-icon--blue" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 7h14l1 14H4L5 7Z"></path><path d="M9 8V6a3 3 0 0 1 6 0v2"></path></svg>商店</h3><span class="ts-title-with-tip"><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.value('plugins.shop.display.dock_entry_enabled') }" x-text="$store.themeSettings.value('plugins.shop.display.dock_entry_enabled') ? '入口已开启' : '入口未开启'"></span><span class="ts-help-tip is-end" x-show="!$store.themeSettings.value('plugins.shop.display.dock_entry_enabled')" tabindex="0" role="note" data-tip="关闭 Dock 入口仍可直接访问商店">?</span></span></div>
    <div class="theme-settings-group">
      <label class="theme-settings-group-row" data-setting-path="plugins.shop.enable_coverflow">
        <span class="theme-settings-copy"><strong>精选专题 CoverFlow</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('plugins.shop.enable_coverflow')" @change="$store.themeSettings.update('plugins.shop.enable_coverflow', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
      <label class="theme-settings-group-row" data-setting-path="plugins.shop.display.show_description">
        <span class="theme-settings-copy"><strong title="控制主推和商品列表的短简介，不影响价格和完整详情正文">显示商品简介</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('plugins.shop.display.show_description')"
               @change="$store.themeSettings.update('plugins.shop.display.show_description', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
      <label class="theme-settings-group-row" data-setting-path="plugins.shop.display.dock_entry_enabled">
        <span class="theme-settings-copy"><strong title="关闭入口后仍可直接访问商店页面">在 Dock 中显示商店</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('plugins.shop.display.dock_entry_enabled')"
               @change="$store.themeSettings.update('plugins.shop.display.dock_entry_enabled', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
    </div>
    <div class="theme-settings-group">
      <details class="theme-settings-resource-picker" data-setting-path="plugins.shop.navigation.sidebar_categories" @toggle="if ($event.target.open) $store.themeSettings.loadResources('shopCategories')">
        <summary><span class="theme-settings-copy"><strong title="留空时不显示精选分类">侧栏精选分类</strong></span><span class="theme-settings-resource-count" x-text="($store.themeSettings.value('plugins.shop.navigation.sidebar_categories') || []).length + ' 项'"></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></summary>
        <div class="theme-settings-resource-body">
          <label class="theme-settings-resource-search"><span class="icon-[lucide--search]" aria-hidden="true"></span><input type="search" placeholder="筛选商城分类" aria-label="筛选商城分类" :value="$store.themeSettings.resourceState('shopCategories').query || ''" @input.debounce.300ms="$store.themeSettings.searchResources('shopCategories', $event.target.value)" /></label>
          <p class="theme-settings-resource-message" x-show="$store.themeSettings.resourceState('shopCategories').busy" role="status">正在加载…</p>
          <div class="theme-settings-resource-error" x-show="$store.themeSettings.resourceState('shopCategories').error" role="alert"><span x-text="$store.themeSettings.resourceState('shopCategories').error"></span><button type="button" class="theme-settings-text-button" @click="$store.themeSettings.loadResources('shopCategories')">重试</button></div>
          <div class="theme-settings-resource-options">
            <template x-for="option in $store.themeSettings.resourceOptions('shopCategories')" :key="option.name">
              <label class="theme-settings-resource-option"><input type="checkbox" :checked="$store.themeSettings.resourceSelected('plugins.shop.navigation.sidebar_categories', option.name)" :disabled="option.disabled &amp;&amp; !$store.themeSettings.resourceSelected('plugins.shop.navigation.sidebar_categories', option.name)" @change="$store.themeSettings.toggleResource('plugins.shop.navigation.sidebar_categories', option.name)" /><span x-text="option.label"></span></label>
            </template>
          </div>
          <p class="theme-settings-resource-message" x-show="$store.themeSettings.resourceState('shopCategories').loaded && !$store.themeSettings.resourceState('shopCategories').busy && !$store.themeSettings.resourceState('shopCategories').error && !$store.themeSettings.resourceOptions('shopCategories').length">暂无匹配分类</p>
        </div>
      </details>
    </div>
    <div class="theme-settings-group">
  <details class="theme-settings-resource-picker" data-setting-path="plugins.shop.navigation.category_appearances"
           @toggle="if ($event.target.open &amp;&amp; !$store.themeSettings.resourceState('shopCategories').loaded) $store.themeSettings.loadResources('shopCategories')">
    <summary><span class="theme-settings-copy"><strong>分类图标与颜色</strong></span><span class="theme-settings-resource-count" x-text="$store.themeSettings.value('plugins.shop.navigation.category_appearances', []).length + ' 项配置'"></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></summary>
    <div class="theme-settings-resource-body">
      <p class="theme-settings-resource-message">全部分类页优先展示商城分类图片，无图片时显示图标。侧栏图标始终使用主题强调色。</p>
      <p class="theme-settings-resource-message" x-show="$store.themeSettings.resourceState('shopCategories').busy" role="status">正在加载分类…</p>
      <div class="theme-settings-resource-error" x-show="$store.themeSettings.resourceState('shopCategories').error" role="alert"><span x-text="$store.themeSettings.resourceState('shopCategories').error"></span><button type="button" class="theme-settings-text-button" @click="$store.themeSettings.loadResources('shopCategories')">重试</button></div>
      <template x-for="(item, index) in $store.themeSettings.value('plugins.shop.navigation.category_appearances', [])" :key="index">
        <div class="theme-settings-custom-icon-editor">
          <div class="theme-settings-row-heading"><strong x-text="$store.themeSettings.resourceOptions('shopCategories', false).find(option => option.name === item.category_id)?.label || '选择商品分类'"></strong><button type="button" class="theme-settings-text-button is-danger" @click="$store.themeSettings.removeCategoryAppearance(index)">移除配置</button></div>
          <label class="theme-settings-input-row"><span>商品分类</span><select :value="item.category_id" @change="$store.themeSettings.updateCategoryAppearance(index, 'category_id', $event.target.value)"><option value="" :selected="!item.category_id">请选择分类</option><template x-for="option in $store.themeSettings.resourceOptions('shopCategories', false)" :key="option.name"><option :value="option.name" :selected="item.category_id === option.name" :disabled="option.disabled || $store.themeSettings.value('plugins.shop.navigation.category_appearances', []).some((row, rowIndex) => rowIndex !== index &amp;&amp; row.category_id === option.name)" x-text="option.label"></option></template></select></label>
          <label class="theme-settings-input-row"><span>图标</span><select :value="item.icon" @change="$store.themeSettings.updateCategoryAppearance(index, 'icon', $event.target.value)"><template x-for="option in $store.themeSettings.categoryIconOptions" :key="option.value"><option :value="option.value" :selected="item.icon === option.value" x-text="option.label"></option></template></select></label>
          <label class="theme-settings-input-row"><span>内容区图标颜色</span><input type="color" :value="item.color || '#2E5FBD'" @change="$store.themeSettings.updateCategoryAppearance(index, 'color', $event.target.value)" /></label>
          <div class="theme-settings-group-row"><span class="theme-settings-copy"><small x-text="item.color || '跟随主题强调色'"></small></span><button type="button" class="theme-settings-text-button" :disabled="!item.color" @click="$store.themeSettings.updateCategoryAppearance(index, 'color', '')">恢复主题颜色</button></div>
        </div>
      </template>
      <button type="button" class="theme-settings-text-button" x-show="$store.themeSettings.resourceState('shopCategories').hasNext" :disabled="$store.themeSettings.resourceState('shopCategories').busy" @click="$store.themeSettings.loadResources('shopCategories', true)">加载更多分类</button>
      <div class="theme-settings-group-row"><span class="theme-settings-copy"><small x-show="!$store.themeSettings.value('plugins.shop.navigation.category_appearances', []).length">未配置的分类使用默认文件夹图标。</small></span><button type="button" class="theme-settings-secondary-button" @click="$store.themeSettings.addCategoryAppearance()"><span class="icon-[lucide--plus]" aria-hidden="true"></span>添加分类外观</button></div>
      <p class="theme-settings-field-error" x-show="$store.themeSettings.validationError('plugins.shop.navigation.category_appearances')" x-text="$store.themeSettings.validationError('plugins.shop.navigation.category_appearances')" role="alert"></p>
    </div>
  </details>
</div>
    <div class="theme-settings-group">
      <details class="theme-settings-resource-picker" data-setting-path="plugins.shop.home.hero_product" @toggle="if ($event.target.open &amp;&amp; !$store.themeSettings.resourceState('shopProducts').loaded) $store.themeSettings.loadResources('shopProducts')">
        <summary><span class="theme-settings-copy"><strong title="留空栏目自动隐藏，全空展示最新目录">主推商品</strong></span><span class="theme-settings-resource-count" x-text="$store.themeSettings.value('plugins.shop.home.hero_product') ? '已选择' : '隐藏'"></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></summary>
        <div class="theme-settings-resource-body">
          <p class="theme-settings-resource-message" x-show="$store.themeSettings.resourceState('shopProducts').busy" role="status">正在加载…</p>
          <div class="theme-settings-resource-error" x-show="$store.themeSettings.resourceState('shopProducts').error" role="alert"><span x-text="$store.themeSettings.resourceState('shopProducts').error"></span><button type="button" class="theme-settings-text-button" @click="$store.themeSettings.loadResources('shopProducts')">重试</button></div>
          <label class="theme-settings-input-row"><span class="theme-settings-copy"><strong>已发布商品</strong></span><select aria-label="选择首页主推商品" :value="$store.themeSettings.value('plugins.shop.home.hero_product')" @change="$store.themeSettings.selectResource('plugins.shop.home.hero_product', $event.target.value)"><option value="" :selected="!$store.themeSettings.value('plugins.shop.home.hero_product')">隐藏主推</option><template x-for="option in $store.themeSettings.resourceOptions('shopProducts', false)" :key="option.name"><option :value="option.name" :selected="$store.themeSettings.value('plugins.shop.home.hero_product') === option.name" :disabled="option.disabled" x-text="option.label"></option></template></select></label>
          <button type="button" class="theme-settings-text-button" x-show="$store.themeSettings.resourceState('shopProducts').hasNext" :disabled="$store.themeSettings.resourceState('shopProducts').busy" @click="$store.themeSettings.loadResources('shopProducts', true)">加载更多商品</button>
        </div>
      </details>
      <div class="theme-settings-group-row theme-settings-image-row" data-setting-path="plugins.shop.home.hero_image">
        <img class="theme-settings-image-thumbnail" x-show="$store.themeSettings.value('plugins.shop.home.hero_image')" :src="$store.themeSettings.value('plugins.shop.home.hero_image') || null" alt="主推宣传图" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
        <span class="theme-settings-copy"><strong>宣传图</strong></span><div class="theme-settings-inline-actions"><button type="button" class="theme-settings-secondary-button" @click="$store.themeAssets.openImage('plugins.shop.home.hero_image')">选择图片…</button><button type="button" class="theme-settings-text-button" x-show="$store.themeSettings.value('plugins.shop.home.hero_image')" @click="$store.themeSettings.clearImage('plugins.shop.home.hero_image')">移除</button></div>
      </div>
      <label class="theme-settings-input-row" data-setting-path="plugins.shop.home.hero_title"><span class="theme-settings-copy"><strong>标题</strong></span><input type="text" placeholder="使用商品名称" :value="$store.themeSettings.value('plugins.shop.home.hero_title')" @input="$store.themeSettings.update('plugins.shop.home.hero_title', $event.target.value)" /></label>
      <label class="theme-settings-input-row is-textarea" data-setting-path="plugins.shop.home.hero_description"><span class="theme-settings-copy"><strong>简介</strong></span><textarea rows="2" placeholder="使用商品简介" :value="$store.themeSettings.value('plugins.shop.home.hero_description')" @input="$store.themeSettings.update('plugins.shop.home.hero_description', $event.target.value)"></textarea></label>
    </div>
    <div class="theme-settings-group">
      <details class="theme-settings-resource-picker" data-setting-path="plugins.shop.home.featured_products" @toggle="if ($event.target.open &amp;&amp; !$store.themeSettings.resourceState('shopProducts').loaded) $store.themeSettings.loadResources('shopProducts')">
        <summary><span class="theme-settings-copy"><span class="ts-title-with-tip"><strong title="按所选顺序展示">双推荐</strong><span class="ts-micro-badge">≤2</span></span></span><span class="theme-settings-resource-count" x-text="($store.themeSettings.value('plugins.shop.home.featured_products') || []).length + ' 项'"></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></summary>
        <div class="theme-settings-resource-body">
          <div class="theme-settings-resource-options">
            <template x-for="(name, index) in $store.themeSettings.value('plugins.shop.home.featured_products', [])" :key="name"><div class="theme-settings-resource-option"><span x-text="$store.themeSettings.resourceOptions('shopProducts', false).find(option => option.name === name)?.label || name"></span><div class="theme-settings-inline-actions"><button type="button" class="theme-settings-text-button" :disabled="index === 0" @click="$store.themeSettings.moveResource('plugins.shop.home.featured_products', name, -1)" :aria-label="'上移 ' + name">上移</button><button type="button" class="theme-settings-text-button" :disabled="index === $store.themeSettings.value('plugins.shop.home.featured_products', []).length - 1" @click="$store.themeSettings.moveResource('plugins.shop.home.featured_products', name, 1)" :aria-label="'下移 ' + name">下移</button><button type="button" class="theme-settings-text-button" @click="$store.themeSettings.toggleResource('plugins.shop.home.featured_products', name)" :aria-label="'移除 ' + name">移除</button></div></div></template>
          </div>
          <label class="theme-settings-resource-search"><span class="icon-[lucide--search]" aria-hidden="true"></span><input type="search" placeholder="筛选已加载商品" aria-label="筛选双推荐商品" :value="$store.themeSettings.resourceState('shopProducts').query || ''" @input.debounce.300ms="$store.themeSettings.searchResources('shopProducts', $event.target.value)" /></label>
          <p class="theme-settings-resource-message" x-show="$store.themeSettings.resourceState('shopProducts').busy" role="status">正在加载…</p>
          <div class="theme-settings-resource-error" x-show="$store.themeSettings.resourceState('shopProducts').error" role="alert"><span x-text="$store.themeSettings.resourceState('shopProducts').error"></span><button type="button" class="theme-settings-text-button" @click="$store.themeSettings.loadResources('shopProducts')">重试</button></div>
          <div class="theme-settings-resource-options"><template x-for="option in $store.themeSettings.resourceOptions('shopProducts')" :key="option.name"><label class="theme-settings-resource-option"><input type="checkbox" :checked="$store.themeSettings.resourceSelected('plugins.shop.home.featured_products', option.name)" :disabled="(option.disabled || $store.themeSettings.value('plugins.shop.home.featured_products', []).length >= 2) &amp;&amp; !$store.themeSettings.resourceSelected('plugins.shop.home.featured_products', option.name)" @change="$store.themeSettings.toggleResource('plugins.shop.home.featured_products', option.name)" /><span x-text="option.label"></span></label></template></div>
          <p class="theme-settings-resource-message" x-show="$store.themeSettings.resourceState('shopProducts').loaded &amp;&amp; !$store.themeSettings.resourceState('shopProducts').busy &amp;&amp; !$store.themeSettings.resourceState('shopProducts').error &amp;&amp; !$store.themeSettings.resourceOptions('shopProducts').length">暂无匹配商品</p>
          <button type="button" class="theme-settings-text-button" x-show="$store.themeSettings.resourceState('shopProducts').hasNext" :disabled="$store.themeSettings.resourceState('shopProducts').busy" @click="$store.themeSettings.loadResources('shopProducts', true)">加载更多商品</button>
        </div>
      </details>
      <details class="theme-settings-resource-picker" data-setting-path="plugins.shop.home.compact_products" @toggle="if ($event.target.open &amp;&amp; !$store.themeSettings.resourceState('shopProducts').loaded) $store.themeSettings.loadResources('shopProducts')">
        <summary><span class="theme-settings-copy"><strong title="紧凑目录，按所选顺序展示">商品行</strong></span><span class="theme-settings-resource-count" x-text="($store.themeSettings.value('plugins.shop.home.compact_products') || []).length + ' 项'"></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></summary>
        <div class="theme-settings-resource-body">
          <div class="theme-settings-resource-options">
            <template x-for="(name, index) in $store.themeSettings.value('plugins.shop.home.compact_products', [])" :key="name"><div class="theme-settings-resource-option"><span x-text="$store.themeSettings.resourceOptions('shopProducts', false).find(option => option.name === name)?.label || name"></span><div class="theme-settings-inline-actions"><button type="button" class="theme-settings-text-button" :disabled="index === 0" @click="$store.themeSettings.moveResource('plugins.shop.home.compact_products', name, -1)" :aria-label="'上移 ' + name">上移</button><button type="button" class="theme-settings-text-button" :disabled="index === $store.themeSettings.value('plugins.shop.home.compact_products', []).length - 1" @click="$store.themeSettings.moveResource('plugins.shop.home.compact_products', name, 1)" :aria-label="'下移 ' + name">下移</button><button type="button" class="theme-settings-text-button" @click="$store.themeSettings.toggleResource('plugins.shop.home.compact_products', name)" :aria-label="'移除 ' + name">移除</button></div></div></template>
          </div>
          <label class="theme-settings-resource-search"><span class="icon-[lucide--search]" aria-hidden="true"></span><input type="search" placeholder="筛选已加载商品" aria-label="筛选商品行商品" :value="$store.themeSettings.resourceState('shopProducts').query || ''" @input.debounce.300ms="$store.themeSettings.searchResources('shopProducts', $event.target.value)" /></label>
          <p class="theme-settings-resource-message" x-show="$store.themeSettings.resourceState('shopProducts').busy" role="status">正在加载…</p>
          <div class="theme-settings-resource-error" x-show="$store.themeSettings.resourceState('shopProducts').error" role="alert"><span x-text="$store.themeSettings.resourceState('shopProducts').error"></span><button type="button" class="theme-settings-text-button" @click="$store.themeSettings.loadResources('shopProducts')">重试</button></div>
          <div class="theme-settings-resource-options"><template x-for="option in $store.themeSettings.resourceOptions('shopProducts')" :key="option.name"><label class="theme-settings-resource-option"><input type="checkbox" :checked="$store.themeSettings.resourceSelected('plugins.shop.home.compact_products', option.name)" :disabled="option.disabled &amp;&amp; !$store.themeSettings.resourceSelected('plugins.shop.home.compact_products', option.name)" @change="$store.themeSettings.toggleResource('plugins.shop.home.compact_products', option.name)" /><span x-text="option.label"></span></label></template></div>
          <p class="theme-settings-resource-message" x-show="$store.themeSettings.resourceState('shopProducts').loaded &amp;&amp; !$store.themeSettings.resourceState('shopProducts').busy &amp;&amp; !$store.themeSettings.resourceState('shopProducts').error &amp;&amp; !$store.themeSettings.resourceOptions('shopProducts').length">暂无匹配商品</p>
          <button type="button" class="theme-settings-text-button" x-show="$store.themeSettings.resourceState('shopProducts').hasNext" :disabled="$store.themeSettings.resourceState('shopProducts').busy" @click="$store.themeSettings.loadResources('shopProducts', true)">加载更多商品</button>
        </div>
      </details>
      <details class="theme-settings-resource-picker" data-setting-path="plugins.shop.home.preview_products" @toggle="if ($event.target.open &amp;&amp; !$store.themeSettings.resourceState('shopProducts').loaded) $store.themeSettings.loadResources('shopProducts')">
        <summary><span class="theme-settings-copy"><strong title="商品预览图，按所选顺序展示">预览图集</strong></span><span class="theme-settings-resource-count" x-text="($store.themeSettings.value('plugins.shop.home.preview_products') || []).length + ' 项'"></span><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></summary>
        <div class="theme-settings-resource-body">
          <div class="theme-settings-resource-options">
            <template x-for="(name, index) in $store.themeSettings.value('plugins.shop.home.preview_products', [])" :key="name"><div class="theme-settings-resource-option"><span x-text="$store.themeSettings.resourceOptions('shopProducts', false).find(option => option.name === name)?.label || name"></span><div class="theme-settings-inline-actions"><button type="button" class="theme-settings-text-button" :disabled="index === 0" @click="$store.themeSettings.moveResource('plugins.shop.home.preview_products', name, -1)" :aria-label="'上移 ' + name">上移</button><button type="button" class="theme-settings-text-button" :disabled="index === $store.themeSettings.value('plugins.shop.home.preview_products', []).length - 1" @click="$store.themeSettings.moveResource('plugins.shop.home.preview_products', name, 1)" :aria-label="'下移 ' + name">下移</button><button type="button" class="theme-settings-text-button" @click="$store.themeSettings.toggleResource('plugins.shop.home.preview_products', name)" :aria-label="'移除 ' + name">移除</button></div></div></template>
          </div>
          <label class="theme-settings-resource-search"><span class="icon-[lucide--search]" aria-hidden="true"></span><input type="search" placeholder="筛选已加载商品" aria-label="筛选预览图集商品" :value="$store.themeSettings.resourceState('shopProducts').query || ''" @input.debounce.300ms="$store.themeSettings.searchResources('shopProducts', $event.target.value)" /></label>
          <p class="theme-settings-resource-message" x-show="$store.themeSettings.resourceState('shopProducts').busy" role="status">正在加载…</p>
          <div class="theme-settings-resource-error" x-show="$store.themeSettings.resourceState('shopProducts').error" role="alert"><span x-text="$store.themeSettings.resourceState('shopProducts').error"></span><button type="button" class="theme-settings-text-button" @click="$store.themeSettings.loadResources('shopProducts')">重试</button></div>
          <div class="theme-settings-resource-options"><template x-for="option in $store.themeSettings.resourceOptions('shopProducts')" :key="option.name"><label class="theme-settings-resource-option"><input type="checkbox" :checked="$store.themeSettings.resourceSelected('plugins.shop.home.preview_products', option.name)" :disabled="option.disabled &amp;&amp; !$store.themeSettings.resourceSelected('plugins.shop.home.preview_products', option.name)" @change="$store.themeSettings.toggleResource('plugins.shop.home.preview_products', option.name)" /><span x-text="option.label"></span></label></template></div>
          <p class="theme-settings-resource-message" x-show="$store.themeSettings.resourceState('shopProducts').loaded &amp;&amp; !$store.themeSettings.resourceState('shopProducts').busy &amp;&amp; !$store.themeSettings.resourceState('shopProducts').error &amp;&amp; !$store.themeSettings.resourceOptions('shopProducts').length">暂无匹配商品</p>
          <button type="button" class="theme-settings-text-button" x-show="$store.themeSettings.resourceState('shopProducts').hasNext" :disabled="$store.themeSettings.resourceState('shopProducts').busy" @click="$store.themeSettings.loadResources('shopProducts', true)">加载更多商品</button>
        </div>
      </details>
    </div>
  </section>

  <section class="theme-settings-section theme-settings-app-section" data-settings-app="reader" x-show="$store.themeSettings.activeApp === 'reader'">
    <div class="theme-settings-section-heading"><h3 class="theme-settings-section-title"><span class="sky-sidebar-icon--blue icon-[lucide--book-open]" aria-hidden="true"></span>阅读</h3><span class="ts-title-with-tip"><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.appAvailable('reader') }" x-text="$store.themeSettings.appAvailable('reader') ? '已启用' : '未启用'"></span><span class="ts-help-tip is-end" x-show="!$store.themeSettings.appAvailable('reader')" tabindex="0" role="note" data-tip="插件启用后自动生效，可预先配置">?</span></span></div>
    <div class="theme-settings-group" :class="{ 'is-preconfig': !$store.themeSettings.appAvailable('reader') }">
      <label class="theme-settings-group-row" data-setting-path="pages.reader.show_toc">
        <span class="theme-settings-copy"><strong>文章目录</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('pages.reader.show_toc')" @change="$store.themeSettings.update('pages.reader.show_toc', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
      <label class="theme-settings-group-row" data-setting-path="pages.reader.show_copyright">
        <span class="theme-settings-copy"><strong>默认显示版权声明卡</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('pages.reader.show_copyright')" @change="$store.themeSettings.update('pages.reader.show_copyright', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
      <label class="theme-settings-input-row" data-setting-path="pages.reader.default_license">
        <span class="theme-settings-copy"><strong>默认协议名称</strong></span>
        <input type="text" :value="$store.themeSettings.value('pages.reader.default_license')" @input="$store.themeSettings.update('pages.reader.default_license', $event.target.value)" />
      </label>
      <label class="theme-settings-input-row" data-setting-path="pages.reader.default_license_url">
        <span class="theme-settings-copy"><strong>默认协议链接</strong></span>
        <input type="url" :value="$store.themeSettings.value('pages.reader.default_license_url')" @input="$store.themeSettings.update('pages.reader.default_license_url', $event.target.value)" />
      </label>
      <label class="theme-settings-group-row" data-setting-path="pages.reader.show_ai_disclosure">
        <span class="theme-settings-copy"><strong>AI 参与声明</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('pages.reader.show_ai_disclosure')" @change="$store.themeSettings.update('pages.reader.show_ai_disclosure', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
    </div>
  </section>
  <section class="theme-settings-section theme-settings-app-section" data-settings-app="archives" x-show="$store.themeSettings.activeApp === 'archives'">
    <div class="theme-settings-section-heading"><h3 class="theme-settings-section-title"><span class="sky-sidebar-icon--orange icon-[lucide--archive]" aria-hidden="true"></span>归档</h3><span class="ts-title-with-tip"><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.appAvailable('archives') }" x-text="$store.themeSettings.appAvailable('archives') ? '已启用' : '未启用'"></span><span class="ts-help-tip is-end" x-show="!$store.themeSettings.appAvailable('archives')" tabindex="0" role="note" data-tip="插件启用后自动生效，可预先配置">?</span></span></div>
    <div class="theme-settings-group" :class="{ 'is-preconfig': !$store.themeSettings.appAvailable('archives') }">
      <label class="theme-settings-input-row" data-setting-path="pages.archives.default_view">
        <span class="theme-settings-copy"><strong>默认视图</strong></span>
        <select :value="$store.themeSettings.value('pages.archives.default_view')" @change="$store.themeSettings.update('pages.archives.default_view', $event.target.value)">
          <option value="split">Finder 分栏列表视图</option>
          <option value="time-machine">Time Machine 时光机景深栈</option>
        </select>
      </label>
      <label class="theme-settings-group-row" data-setting-path="pages.archives.enable_time_machine">
        <span class="theme-settings-copy"><strong>时光机切换</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('pages.archives.enable_time_machine')" @change="$store.themeSettings.update('pages.archives.enable_time_machine', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
    </div>
  </section>
  <section class="theme-settings-section theme-settings-app-section" data-settings-app="auth" x-show="$store.themeSettings.activeApp === 'auth'">
    <div class="theme-settings-section-heading"><h3 class="theme-settings-section-title"><span class="sky-sidebar-icon--gray icon-[lucide--lock]" aria-hidden="true"></span>登录</h3><span class="ts-title-with-tip"><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.appAvailable('auth') }" x-text="$store.themeSettings.appAvailable('auth') ? '已启用' : '未启用'"></span><span class="ts-help-tip is-end" x-show="!$store.themeSettings.appAvailable('auth')" tabindex="0" role="note" data-tip="插件启用后自动生效，可预先配置">?</span></span></div>
    <div class="theme-settings-group" :class="{ 'is-preconfig': !$store.themeSettings.appAvailable('auth') }">
      <label class="theme-settings-group-row" data-setting-path="pages.auth.lockscreen_clock">
        <span class="theme-settings-copy"><strong>锁屏时钟</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('pages.auth.lockscreen_clock')" @change="$store.themeSettings.update('pages.auth.lockscreen_clock', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
      <label class="theme-settings-group-row" data-setting-path="pages.auth.lockscreen_glass_card">
        <span class="theme-settings-copy"><strong>玻璃登录卡</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('pages.auth.lockscreen_glass_card')" @change="$store.themeSettings.update('pages.auth.lockscreen_glass_card', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
    </div>
  </section>
  <section class="theme-settings-section theme-settings-app-section" data-settings-app="photos" x-show="$store.themeSettings.activeApp === 'photos'">
    <div class="theme-settings-section-heading"><h3 class="theme-settings-section-title"><span class="sky-sidebar-icon--green icon-[lucide--image]" aria-hidden="true"></span>图库</h3><span class="ts-title-with-tip"><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.appAvailable('photos') }" x-text="$store.themeSettings.appAvailable('photos') ? '已启用' : '未启用'"></span><span class="ts-help-tip is-end" x-show="!$store.themeSettings.appAvailable('photos')" tabindex="0" role="note" data-tip="插件启用后自动生效，可预先配置">?</span></span></div>
    <div class="theme-settings-group" :class="{ 'is-preconfig': !$store.themeSettings.appAvailable('photos') }">
      <label class="theme-settings-group-row" data-setting-path="plugins.photos.enable_coverflow">
        <span class="theme-settings-copy"><strong>精选相册 CoverFlow</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('plugins.photos.enable_coverflow')" @change="$store.themeSettings.update('plugins.photos.enable_coverflow', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
      <label class="theme-settings-input-row" data-setting-path="plugins.photos.default_layout">
        <span class="theme-settings-copy"><strong>默认布局</strong></span>
        <select :value="$store.themeSettings.value('plugins.photos.default_layout')" @change="$store.themeSettings.update('plugins.photos.default_layout', $event.target.value)">
          <option value="masonry">自适应瀑布流</option>
          <option value="grid">等比规整网格</option>
        </select>
      </label>
    </div>
  </section>
  <section class="theme-settings-section theme-settings-app-section" data-settings-app="docsme" x-show="$store.themeSettings.activeApp === 'docsme'">
    <div class="theme-settings-section-heading"><h3 class="theme-settings-section-title"><span class="sky-sidebar-icon--blue icon-[lucide--library]" aria-hidden="true"></span>文档</h3><span class="ts-title-with-tip"><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.appAvailable('docsme') }" x-text="$store.themeSettings.appAvailable('docsme') ? '已启用' : '未启用'"></span><span class="ts-help-tip is-end" x-show="!$store.themeSettings.appAvailable('docsme')" tabindex="0" role="note" data-tip="插件启用后自动生效，可预先配置">?</span></span></div>
    <div class="theme-settings-group" :class="{ 'is-preconfig': !$store.themeSettings.appAvailable('docsme') }">
      <label class="theme-settings-group-row" data-setting-path="plugins.docsme.enable_3d_bookshelf">
        <span class="theme-settings-copy"><strong>3D 文档书架</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('plugins.docsme.enable_3d_bookshelf')" @change="$store.themeSettings.update('plugins.docsme.enable_3d_bookshelf', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
    </div>
  </section>
  <section class="theme-settings-section theme-settings-app-section" data-settings-app="bangumis" x-show="$store.themeSettings.activeApp === 'bangumis'">
    <div class="theme-settings-section-heading"><h3 class="theme-settings-section-title"><span class="sky-sidebar-icon--purple icon-[lucide--tv]" aria-hidden="true"></span>追番</h3><span class="ts-title-with-tip"><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.appAvailable('bangumis') }" x-text="$store.themeSettings.appAvailable('bangumis') ? '已启用' : '未启用'"></span><span class="ts-help-tip is-end" x-show="!$store.themeSettings.appAvailable('bangumis')" tabindex="0" role="note" data-tip="插件启用后自动生效，可预先配置">?</span></span></div>
    <div class="theme-settings-group" :class="{ 'is-preconfig': !$store.themeSettings.appAvailable('bangumis') }">
      <label class="theme-settings-input-row" data-setting-path="plugins.bangumis.default_tab">
        <span class="theme-settings-copy"><strong>默认筛选</strong></span>
        <select :value="$store.themeSettings.value('plugins.bangumis.default_tab')" @change="$store.themeSettings.update('plugins.bangumis.default_tab', $event.target.value)">
          <option value="watching">在看</option>
          <option value="wish">想看</option>
          <option value="done">已看</option>
        </select>
      </label>
    </div>
  </section>
  <section class="theme-settings-section theme-settings-app-section" data-settings-app="music" x-show="$store.themeSettings.activeApp === 'music'">
    <div class="theme-settings-section-heading"><h3 class="theme-settings-section-title"><span class="sky-sidebar-icon--purple icon-[lucide--music]" aria-hidden="true"></span>音乐</h3><span class="ts-title-with-tip"><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.appAvailable('music') }" x-text="$store.themeSettings.appAvailable('music') ? '已启用' : '未启用'"></span><span class="ts-help-tip is-end" x-show="!$store.themeSettings.appAvailable('music')" tabindex="0" role="note" data-tip="安装并启用 plugin-ncm 后自动生效，可预先配置">?</span></span></div>
    <div class="theme-settings-group" :class="{ 'is-preconfig': !$store.themeSettings.appAvailable('music') }">
      <label class="theme-settings-group-row" data-setting-path="plugins.music.enabled">
        <span class="theme-settings-copy"><strong>音乐播放器集成</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('plugins.music.enabled')" @change="$store.themeSettings.update('plugins.music.enabled', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
      <label class="theme-settings-input-row" data-setting-path="plugins.music.player_mode" :class="{ 'is-disabled': !$store.themeSettings.value('plugins.music.enabled') }">
        <span class="theme-settings-copy"><strong>播放器形态</strong></span>
        <select :value="$store.themeSettings.value('plugins.music.player_mode')" :disabled="!$store.themeSettings.value('plugins.music.enabled')" @change="$store.themeSettings.update('plugins.music.player_mode', $event.target.value)">
          <option value="both">同时显示</option>
          <option value="menubar">仅顶栏</option>
          <option value="floating">仅悬浮黑胶</option>
        </select>
      </label>
    </div>
  </section>
  <section class="theme-settings-section theme-settings-app-section" data-settings-app="schedule" x-show="$store.themeSettings.activeApp === 'schedule'">
    <div class="theme-settings-section-heading"><h3 class="theme-settings-section-title"><span class="sky-sidebar-icon--blue icon-[lucide--calendar-clock]" aria-hidden="true"></span>日程</h3><span class="ts-title-with-tip"><span class="theme-settings-app-status" :class="{ 'is-available': $store.themeSettings.appAvailable('schedule') }" x-text="$store.themeSettings.appAvailable('schedule') ? '已启用' : '未启用'"></span><span class="ts-help-tip is-end" x-show="!$store.themeSettings.appAvailable('schedule')" tabindex="0" role="note" data-tip="安装并启用 schedule-calendar 后自动生效，可预先配置">?</span></span></div>
    <div class="theme-settings-group" :class="{ 'is-preconfig': !$store.themeSettings.appAvailable('schedule') }">
      <label class="theme-settings-group-row" data-setting-path="plugins.schedule.widget_integration">
        <span class="theme-settings-copy"><strong title="在桌面日历小组件显示忙碌状态与日程圆点">日历小组件联动</strong></span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('plugins.schedule.widget_integration')" @change="$store.themeSettings.update('plugins.schedule.widget_integration', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
      <label class="theme-settings-input-row" data-setting-path="plugins.schedule.view_style">
        <span class="theme-settings-copy"><span class="ts-title-with-tip"><strong>周历视图风格</strong><span class="ts-help-tip" tabindex="0" role="note" data-tip="时间轴按 24 小时横向展示日程与占用率，周历网格按周一至周日分列展示">?</span></span></span>
        <select :value="$store.themeSettings.value('plugins.schedule.view_style')" @change="$store.themeSettings.update('plugins.schedule.view_style', $event.target.value)">
          <option value="cockpit">时间轴风格</option>
          <option value="calendar">周历网格风格</option>
        </select>
      </label>
    </div>
  </section>
</section>
            <section
         class="theme-settings-pane theme-settings-pane-startup" data-settings-pane="startup"
         x-show="$store.themeSettings.activePane === 'startup'" aria-labelledby="theme-settings-title">
  <style>
    .theme-settings-pane-startup .theme-settings-startup-mode-row { align-items: flex-start; padding-top: 13px; padding-bottom: 12px; }
    .theme-settings-pane-startup .theme-settings-startup-mode-row > .theme-settings-copy { padding-top: 4px; }
    .theme-settings-pane-startup .theme-settings-startup-choices { gap: 14px; }
    .theme-settings-pane-startup .theme-settings-startup-choices button { width: 96px; min-height: 88px; padding: 3px; border-radius: 8px; }
    .theme-settings-pane-startup .theme-settings-startup-choices button:focus-visible { outline: 2px solid var(--ts-accent); outline-offset: 2px; }
    .theme-settings-pane-startup .theme-settings-startup-preview { position: relative; display: block; width: 90px; height: 57px; overflow: hidden; border-radius: 6px; background: var(--ts-field); box-shadow: 0 0 0 0.5px var(--ts-group-border); }
    .theme-settings-pane-startup .theme-settings-startup-preview > svg { display: block; width: 100%; height: 100%; }
    .theme-settings-pane-startup .theme-settings-startup-desktop { background: linear-gradient(135deg, color-mix(in srgb, var(--ts-accent) 34%, var(--ts-group)), color-mix(in srgb, var(--ts-accent) 12%, var(--ts-group))); }
    .theme-settings-pane-startup .theme-settings-startup-boot { background: #141416; }
    .theme-settings-pane-startup .theme-settings-startup-choices button:hover .theme-settings-startup-preview { box-shadow: 0 0 0 1px var(--ts-text-tertiary); }
    .theme-settings-pane-startup .theme-settings-startup-choices .is-selected .theme-settings-startup-preview { outline: 2px solid var(--ts-accent); outline-offset: 2px; }
    .theme-settings-pane-startup .theme-settings-startup-check { position: absolute; right: 4px; bottom: 4px; display: grid; place-items: center; width: 14px; height: 14px; visibility: hidden; color: #fff; background: var(--ts-accent); border-radius: 50%; box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.8); }
    .theme-settings-pane-startup .theme-settings-startup-check svg { width: 10px; height: 10px; }
    .theme-settings-pane-startup .is-selected .theme-settings-startup-check { visibility: visible; }
    .theme-settings-pane-startup .theme-settings-startup-demo { border-top: 0.5px solid var(--ts-hairline); }
    .theme-settings-pane-startup .theme-settings-startup-demo .theme-settings-copy { min-width: 128px; }
    .theme-settings-pane-startup .theme-settings-startup-demo > button { flex: 0 0 auto; }
    @media (max-width: 430px) {
      .theme-settings-pane-startup .theme-settings-startup-mode-row { gap: 12px; }
      .theme-settings-pane-startup .theme-settings-startup-mode-row > .theme-settings-copy { flex: 1 0 100%; padding-top: 0; }
      .theme-settings-pane-startup .theme-settings-startup-choices { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); width: 100%; }
      .theme-settings-pane-startup .theme-settings-startup-choices button { justify-self: center; width: 100%; max-width: 120px; }
      .theme-settings-pane-startup .theme-settings-startup-preview { width: 100%; max-width: 108px; height: auto; aspect-ratio: 30 / 19; }
    }
  </style>
  <section class="theme-settings-section">
    <div class="theme-settings-group">
      <div class="theme-settings-group-row theme-settings-appearance-row theme-settings-startup-mode-row">
        <span class="theme-settings-copy">
          <span class="ts-title-with-tip">
            <strong>显示方式</strong>
            <span class="ts-help-tip" tabindex="0" role="note" data-tip="减少动态效果开启时直接显示">?</span>
          </span>
        </span>
        <div class="theme-settings-appearance-choices theme-settings-startup-choices" role="radiogroup" aria-label="显示方式" data-setting-path="general.startup.mode">
          <button type="button" role="radio" :aria-checked="($store.themeSettings.value('general.startup.mode') === 'direct').toString()"
                  :class="{ 'is-selected': $store.themeSettings.value('general.startup.mode') === 'direct' }" @click="$store.themeSettings.update('general.startup.mode', 'direct')">
            <span class="theme-settings-startup-preview theme-settings-startup-desktop" aria-hidden="true">
              <svg viewBox="0 0 108 68" fill="none">
                <rect width="108" height="6" fill="white" fill-opacity=".6" />
                <rect x="5" y="2" width="10" height="2" rx="1" fill="#506077" fill-opacity=".45" />
                <rect x="91" y="2" width="12" height="2" rx="1" fill="#506077" fill-opacity=".3" />
                <rect x="7" y="13" width="9" height="8" rx="2" fill="#558dcc" />
                <rect x="8" y="23" width="7" height="2" rx="1" fill="white" fill-opacity=".8" />
                <rect x="7" y="31" width="9" height="8" rx="2" fill="#558dcc" />
                <rect x="8" y="41" width="7" height="2" rx="1" fill="white" fill-opacity=".8" />
                <rect x="31" y="16" width="64" height="39" rx="4" fill="#fbfcfe" stroke="#aab6c7" stroke-width=".5" />
                <path d="M31 22H95" stroke="#dce2e9" stroke-width=".5" />
                <circle cx="35" cy="19" r="1" fill="#ff6058" /><circle cx="39" cy="19" r="1" fill="#ffbd2e" /><circle cx="43" cy="19" r="1" fill="#28c840" />
                <path d="M46 22V55" stroke="#dce2e9" stroke-width=".5" />
                <rect x="34" y="27" width="8" height="2" rx="1" fill="#d9dfe8" /><rect x="34" y="33" width="6" height="2" rx="1" fill="#e3e8ee" />
                <rect x="52" y="29" width="25" height="3" rx="1.5" fill="var(--ts-accent)" fill-opacity=".75" />
                <rect x="52" y="37" width="36" height="2" rx="1" fill="#dce2e9" /><rect x="52" y="43" width="28" height="2" rx="1" fill="#e7ebf0" />
                <rect x="35" y="60" width="39" height="6" rx="3" fill="white" fill-opacity=".55" />
                <rect x="40" y="61" width="4" height="4" rx="1" fill="#68a6db" /><rect x="47" y="61" width="4" height="4" rx="1" fill="#78ae85" /><rect x="54" y="61" width="4" height="4" rx="1" fill="#d59b83" /><rect x="61" y="61" width="4" height="4" rx="1" fill="#a6a9b1" />
              </svg>
              <span class="theme-settings-startup-check"><svg viewBox="0 0 12 12" fill="none"><path d="m2.5 6 2.2 2.2 4.8-4.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" /></svg></span>
            </span>
            <span>普通显示</span>
          </button>
          <button type="button" role="radio" :aria-checked="($store.themeSettings.value('general.startup.mode') === 'boot').toString()"
                  :class="{ 'is-selected': $store.themeSettings.value('general.startup.mode') === 'boot' }" @click="$store.themeSettings.update('general.startup.mode', 'boot')">
            <span class="theme-settings-startup-preview theme-settings-startup-boot" aria-hidden="true">
              <svg viewBox="0 0 108 68" fill="none">
                <svg x="43" y="17" width="22" height="22" viewBox="0 0 24 24" fill="#f5f5f7">
                  <path d="M17.05 12.54c.03 3.15 2.76 4.2 2.79 4.21-.02.07-.44 1.5-1.44 2.98-.87 1.28-1.77 2.56-3.19 2.59-1.39.03-1.84-.83-3.43-.83-1.58 0-2.08.8-3.39.86-1.37.05-2.41-1.38-3.29-2.65-1.79-2.61-3.15-7.38-1.31-10.6a5.1 5.1 0 0 1 4.34-2.62c1.35-.03 2.63.92 3.45.92.82 0 2.36-1.14 3.98-.98.68.03 2.59.27 3.82 2.07-.1.06-2.29 1.34-2.27 4.05M14.45 4.6c.73-.89 1.23-2.13 1.1-3.36-1.06.04-2.34.7-3.1 1.59-.68.79-1.27 2.05-1.11 3.26 1.18.09 2.38-.6 3.11-1.49" />
                </svg>
                <rect x="34" y="47" width="40" height="2" rx="1" fill="#535356" /><rect x="34" y="47" width="23" height="2" rx="1" fill="#ededf0" />
              </svg>
              <span class="theme-settings-startup-check"><svg viewBox="0 0 12 12" fill="none"><path d="m2.5 6 2.2 2.2 4.8-4.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" /></svg></span>
            </span>
            <span>开机启动</span>
          </button>
        </div>
      </div>
    </div>
  </section>
  <section class="theme-settings-section" x-show="$store.themeSettings.value('general.startup.mode') === 'boot'">
    <h3 class="theme-settings-section-title">开机选项</h3>
    <div class="theme-settings-group">
      <label class="theme-settings-input-row" data-setting-path="general.startup.frequency">
        <span class="theme-settings-copy"><strong>播放频率</strong></span>
        <select :value="$store.themeSettings.value('general.startup.frequency')" @change="$store.themeSettings.update('general.startup.frequency', $event.target.value)">
          <option value="tab_once">每个标签页首次</option>
          <option value="every_reload">首次及每次主动刷新</option>
        </select>
      </label>
      <label class="theme-settings-input-row" data-setting-path="general.startup.logo_mode">
        <span class="theme-settings-copy"><strong>启动标识</strong></span>
        <select :value="$store.themeSettings.value('general.startup.logo_mode')" @change="$store.themeSettings.update('general.startup.logo_mode', $event.target.value)">
          <option value="apple">苹果标识</option>
          <option value="site">站点标识</option>
          <option value="custom">自定义图片</option>
        </select>
      </label>
      <template x-if="$store.themeSettings.value('general.startup.mode') === 'boot' &amp;&amp; $store.themeSettings.value('general.startup.logo_mode') === 'custom'">
        <div class="theme-settings-group-row theme-settings-image-row" data-setting-path="general.startup.logo_url">
          <span class="theme-settings-copy"><strong>自定义图片</strong><small>图片不可用时使用内置标识</small></span>
          <button type="button" class="theme-settings-secondary-button" @click="$store.themeAssets.openImage('general.startup.logo_url')">选择图片…</button>
          <button type="button" class="theme-settings-text-button" x-show="$store.themeSettings.value('general.startup.logo_url')" @click="$store.themeSettings.clearImage('general.startup.logo_url')">移除引用</button>
          <p class="theme-settings-resource-error" role="alert" x-show="$store.themeSettings.validationError('general.startup.logo_url')" x-text="$store.themeSettings.validationError('general.startup.logo_url')"></p>
        </div>
      </template>
      <div class="theme-settings-startup-demo theme-settings-group-row theme-settings-image-row">
        <span class="theme-settings-copy"><strong>预览效果</strong><small>只预览当前选项，不会保存</small></span>
        <button type="button" class="theme-settings-secondary-button" :disabled="$store.themeSettings.startupPreviewing || !!$store.themeSettings.validationError('general.startup.logo_url')" @click="$store.themeSettings.previewStartup()">
          <span x-text="$store.themeSettings.startupPreviewing ? '演示中…' : '演示一次'"></span>
        </button>
      </div>
    </div>
  </section>
</section>
            <section
         class="theme-settings-pane theme-settings-pane-advanced" data-settings-pane="advanced"
         x-show="$store.themeSettings.activePane === 'advanced'" aria-labelledby="theme-settings-title">
  <section class="theme-settings-section">
    <h3 class="theme-settings-section-title">开发者</h3>
    <div class="theme-settings-group">
      <label class="theme-settings-group-row" data-setting-path="general.developer.debug_mode">
        <span class="theme-settings-copy">
          <span class="ts-title-with-tip">
            <strong>调试模式</strong>
            <span class="ts-micro-badge">需刷新</span>
            <span class="ts-help-tip" tabindex="0" role="note" data-tip="输出日志，Alt+Shift+M 唤起动效面板">?</span>
          </span>
        </span>
        <input type="checkbox" class="theme-settings-switch-input" :checked="$store.themeSettings.value('general.developer.debug_mode')"
               @change="$store.themeSettings.update('general.developer.debug_mode', $event.target.checked)" />
        <span class="theme-settings-switch" aria-hidden="true"></span>
      </label>
    </div>
  </section>

</section>
          </main>
          <footer class="theme-settings-actions">
            <button type="button" class="theme-settings-secondary-button" :disabled="!$store.themeSettings.hasDirtyChanges() || $store.themeSettings.saving" @click="$store.themeSettings.restoreDraft()">取消</button>
            <div class="theme-settings-save-status" role="status" x-show="$store.themeSettings.statusMessage" :data-tone="$store.themeSettings.statusTone">
              <span :class="{ 'icon-[lucide--circle-check]': $store.themeSettings.statusTone === 'success', 'icon-[lucide--triangle-alert]': $store.themeSettings.statusTone === 'warning' || $store.themeSettings.statusTone === 'error', 'icon-[lucide--info]': $store.themeSettings.statusTone === 'muted' }" aria-hidden="true"></span>
              <span x-text="$store.themeSettings.statusMessage"></span>
            </div>
            <div class="theme-settings-action-end">
              <button type="button" class="theme-settings-secondary-button" x-show="$store.themeSettings.reloadRequired" :disabled="$store.themeSettings.hasDirtyChanges() || $store.themeSettings.saving" @click="$store.themeSettings.reloadPage()">刷新页面</button>
              <button type="button" class="theme-settings-primary-button" :disabled="!$store.themeSettings.hasDirtyChanges() || $store.themeSettings.saving || $store.themeSettings.hasValidationErrors() || $store.themeAssets.visible" @click="$store.themeSettings.save()"><span class="theme-settings-button-spinner" x-show="$store.themeSettings.saving" aria-hidden="true"></span><span x-text="$store.themeSettings.saving ? '应用中…' : '应用'"></span></button>
            </div>
          </footer>
        </div>
      </div>
    </section>
    <dialog id="theme-asset-picker" class="theme-asset-dialog" aria-labelledby="theme-asset-title"
          @cancel.prevent="$store.themeAssets.close()"
          @click="if ($event.target === $el) $store.themeAssets.close()">
    <div class="theme-asset-panel" :class="{ 'is-icon-picker': $store.themeAssets.kind === 'icon' }">
      <header class="theme-asset-heading">
        <h2 id="theme-asset-title" x-text="$store.themeAssets.title">选择图片</h2>
        <button type="button" class="theme-asset-close" aria-label="关闭素材选择" @click="$store.themeAssets.close()"><span class="icon-[lucide--x]" aria-hidden="true"></span></button>
      </header>

      <div class="theme-asset-tabs" x-show="$store.themeAssets.kind === 'image'" aria-label="图片来源">
        <button type="button" :aria-pressed="$store.themeAssets.tab === 'library'" :disabled="$store.themeAssets.uploading" @click="$store.themeAssets.switchTab('library')">附件库</button>
        <button type="button" :aria-pressed="$store.themeAssets.tab === 'upload'" :disabled="$store.themeAssets.uploading" @click="$store.themeAssets.switchTab('upload')">上传图片</button>
        <button type="button" :aria-pressed="$store.themeAssets.tab === 'url'" :disabled="$store.themeAssets.uploading" @click="$store.themeAssets.switchTab('url')">图片地址</button>
      </div>

      <div class="theme-asset-toolbar" :class="{ 'is-icon-toolbar': $store.themeAssets.kind === 'icon' }" x-show="$store.themeAssets.kind === 'icon' || $store.themeAssets.tab === 'library'">
        <select class="theme-asset-collection" aria-label="图标集" x-show="$store.themeAssets.kind === 'icon'" :value="$store.themeAssets.iconCollection" @change="$store.themeAssets.switchIconCollection($event.target.value)">
          <option value="" :selected="!$store.themeAssets.iconCollection">全部图标集</option>
          <template x-for="collection in $store.themeAssets.iconCollectionOptions()" :key="collection.prefix"><option :value="collection.prefix" :selected="$store.themeAssets.iconCollection === collection.prefix" x-text="collection.name"></option></template>
        </select>
        <label class="theme-asset-search"><span class="icon-[lucide--search]" aria-hidden="true"></span><input type="search" aria-label="搜索素材" :placeholder="$store.themeAssets.kind === 'image' ? '搜索附件名称' : 'Search icons…'" x-model="$store.themeAssets.query" @input="$store.themeAssets.scheduleSearch()" /></label>
        <button type="button" class="theme-asset-refresh" aria-label="刷新素材" title="刷新" :disabled="$store.themeAssets.busy" @click="$store.themeAssets.kind === 'icon' ? $store.themeAssets.refreshIcons() : $store.themeAssets.search()"><span class="icon-[lucide--rotate-cw]" aria-hidden="true"></span></button>
      </div>

      <div class="theme-asset-content" :aria-busy="$store.themeAssets.busy.toString()">
        <p class="theme-asset-feedback is-error" role="alert" x-show="$store.themeAssets.kind === 'image' &amp;&amp; $store.themeAssets.error" x-text="$store.themeAssets.error"></p>
        <p class="theme-asset-feedback" role="status" x-show="$store.themeAssets.kind === 'image' &amp;&amp; $store.themeAssets.notice" x-text="$store.themeAssets.notice"></p>
        <p class="theme-asset-feedback" role="status" x-show="$store.themeAssets.kind === 'image' &amp;&amp; $store.themeAssets.busy" x-text="$store.themeAssets.uploading ? '正在上传，请稍候…' : '正在加载…'"></p>

        <div x-show="$store.themeAssets.kind === 'image' &amp;&amp; $store.themeAssets.tab === 'library'">
          <div class="theme-asset-grid">
            <template x-for="item in ($store.themeAssets.kind === 'image' ? $store.themeAssets.items : [])" :key="item.name">
              <button type="button" class="theme-asset-card" :aria-label="item.displayName" :aria-pressed="$store.themeAssets.selectedUrl === item.url" @click="$store.themeAssets.selectImage(item)">
                <img :src="item.thumbnailUrl || item.url" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" @error="if ($el.getAttribute('src') !== item.url) $el.src = item.url" />
                <span x-text="item.displayName"></span>
              </button>
            </template>
          </div>
          <p class="theme-asset-empty" x-show="!$store.themeAssets.busy &amp;&amp; !$store.themeAssets.error &amp;&amp; !$store.themeAssets.items.length">没有找到可用图片，可更换关键词或上传图片。</p>
          <nav class="theme-asset-pagination" aria-label="附件分页" x-show="$store.themeAssets.totalPages > 1">
            <button type="button" class="theme-settings-secondary-button" :disabled="$store.themeAssets.busy || $store.themeAssets.page <= 1" @click="$store.themeAssets.search($store.themeAssets.page - 1)">上一页</button>
            <span x-text="$store.themeAssets.page + ' / ' + $store.themeAssets.totalPages"></span>
            <button type="button" class="theme-settings-secondary-button" :disabled="$store.themeAssets.busy || $store.themeAssets.page >= $store.themeAssets.totalPages" @click="$store.themeAssets.search($store.themeAssets.page + 1)">下一页</button>
          </nav>
        </div>

        <div class="theme-asset-upload" x-show="$store.themeAssets.kind === 'image' &amp;&amp; $store.themeAssets.tab === 'upload'">
          <label>存储位置<select aria-label="上传存储位置" x-model="$store.themeAssets.policyName" :disabled="$store.themeAssets.busy"><option value="">请选择存储策略</option><template x-for="policy in $store.themeAssets.policies" :key="policy.name"><option :value="policy.name" x-text="policy.displayName"></option></template></select></label>
          <label class="theme-asset-dropzone" @dragover.prevent @drop.prevent="$store.themeAssets.upload($event.dataTransfer.files[0])">
            <span class="icon-[lucide--upload]" aria-hidden="true"></span><strong>选择图片，或拖动图片到这里</strong>
            <span x-text="$store.themeAssets.imageTypeDescription() + '；文件大小受存储策略限制。'"></span>
            <input type="file" aria-label="选择要上传的图片" :accept="$store.themeAssets.accepts.join(',')" :disabled="$store.themeAssets.busy || !$store.themeAssets.policyName" @change="$store.themeAssets.upload($event.target.files[0]); $event.target.value = ''" />
          </label>
          <p class="theme-asset-feedback">上传成功的文件会保留在附件库，取消本次设置不会删除文件。</p>
        </div>

        <div class="theme-asset-url" x-show="$store.themeAssets.kind === 'image' &amp;&amp; $store.themeAssets.tab === 'url'">
          <label>图片地址<input type="text" aria-label="图片地址" maxlength="2048" placeholder="https://… 或 /upload/…" x-model="$store.themeAssets.urlInput" @input="$store.themeAssets.selectedUrl = ''" @keydown.enter.prevent="$store.themeAssets.useUrl()" /></label>
          <button type="button" class="theme-settings-secondary-button" @click="$store.themeAssets.useUrl()">预览图片</button>
        </div>

        <div class="theme-asset-icon-browser" x-show="$store.themeAssets.kind === 'icon'">
          <div class="theme-asset-result-label"><span x-text="$store.themeAssets.iconResultsLabel()"></span><span class="theme-asset-loading-indicator" role="status" x-show="$store.themeAssets.busy"><span class="theme-asset-spinner" aria-hidden="true"></span><span class="sr-only">Loading icons…</span></span></div>
          <div class="theme-asset-results" :class="{ 'is-loading': $store.themeAssets.busy, 'has-error': !!$store.themeAssets.error }">
            <div class="theme-asset-icon-grid">
              <template x-for="item in ($store.themeAssets.kind === 'icon' ? $store.themeAssets.items : [])" :key="item.name">
                <button type="button" class="theme-asset-icon" :title="item.name" :aria-label="item.name" :aria-disabled="$store.themeAssets.busy || !!$store.themeAssets.error" :aria-pressed="$store.themeAssets.selectedIcon?.name === item.name" @click="if (!$store.themeAssets.busy &amp;&amp; !$store.themeAssets.error) $store.themeAssets.selectIcon(item)"><span x-html="item.svg"></span></button>
              </template>
            </div>
            <template x-if="$store.themeAssets.kind === 'icon' &amp;&amp; $store.themeAssets.busy &amp;&amp; !$store.themeAssets.items.length">
              <div class="theme-asset-icon-skeleton" aria-hidden="true"><template x-for="slot in 50" :key="slot"><span></span></template></div>
            </template>
            <div class="theme-asset-empty theme-asset-result-overlay" x-show="!$store.themeAssets.busy &amp;&amp; !$store.themeAssets.error &amp;&amp; !$store.themeAssets.items.length"><strong>未找到匹配图标</strong><p>Try another keyword or icon set.</p></div>
            <div class="theme-asset-empty theme-asset-result-overlay is-error" role="alert" x-show="$store.themeAssets.error"><strong x-text="$store.themeAssets.error"></strong><button type="button" class="theme-settings-secondary-button" @click="$store.themeAssets.refreshIcons()">重试</button></div>
          </div>
          <div class="theme-asset-result-toolbar">
            <p class="theme-asset-result-note" role="status" :title="$store.themeAssets.notice || $store.themeAssets.collectionsError" x-text="$store.themeAssets.notice || $store.themeAssets.collectionsError"></p>
            <nav class="theme-asset-pagination" aria-label="图标分页">
              <button type="button" class="theme-settings-secondary-button" aria-label="上一页图标" :aria-disabled="$store.themeAssets.busy || !!$store.themeAssets.error || $store.themeAssets.page <= 1" @click="if (!$store.themeAssets.busy &amp;&amp; !$store.themeAssets.error &amp;&amp; $store.themeAssets.page > 1) $store.themeAssets.search($store.themeAssets.page - 1)"><span class="icon-[lucide--chevron-left]" aria-hidden="true"></span></button>
              <span x-text="$store.themeAssets.page"></span>
              <button type="button" class="theme-settings-secondary-button" aria-label="下一页图标" :aria-disabled="$store.themeAssets.busy || !!$store.themeAssets.error || !$store.themeAssets.hasMore" @click="if (!$store.themeAssets.busy &amp;&amp; !$store.themeAssets.error &amp;&amp; $store.themeAssets.hasMore) $store.themeAssets.search($store.themeAssets.page + 1)"><span class="icon-[lucide--chevron-right]" aria-hidden="true"></span></button>
            </nav>
          </div>
        </div>
      </div>

      <footer class="theme-asset-footer">
        <div class="theme-asset-selection" x-show="$store.themeAssets.kind === 'image'">
          <img loading="lazy" decoding="async" x-show="$store.themeAssets.selectedUrl" :src="$store.themeAssets.selectedUrl || null" alt="已选图片预览" referrerpolicy="no-referrer" @error="$store.themeAssets.error = '图片暂时无法加载，请检查地址或附件访问权限。'" />
          <span x-text="$store.themeAssets.selectedUrl ? '已选择图片，应用设置后对全站生效。' : '请选择一张图片'"></span>
        </div>
        <div class="theme-asset-icon-options" x-show="$store.themeAssets.kind === 'icon'">
          <div class="theme-asset-selected-icon"><span class="theme-asset-icon-preview" x-html="$store.themeAssets.iconPreview"></span><span :title="$store.themeAssets.selectedIcon?.name || ''" x-text="$store.themeAssets.selectedIcon ? ($store.themeAssets.selectedIcon.name || '自定义图标') : '未选择图标'"></span></div>
          <div class="theme-asset-color-options"><label class="theme-asset-color-toggle"><span>自定义颜色</span><input type="checkbox" class="theme-settings-switch-input" x-model="$store.themeAssets.iconUseColor" @change="$store.themeAssets.updateIconPreview()" /><span class="theme-settings-switch" aria-hidden="true"></span></label>
          <input type="color" aria-label="图标颜色" x-show="$store.themeAssets.iconUseColor" x-model="$store.themeAssets.iconColor" @input="$store.themeAssets.updateIconPreview()" /></div>
        </div>
        <p class="theme-asset-feedback is-error" role="alert" x-show="$store.themeAssets.kind === 'icon' &amp;&amp; $store.themeAssets.iconPreviewError" x-text="$store.themeAssets.iconPreviewError"></p>
        <div class="theme-asset-actions">
          <button type="button" class="theme-settings-secondary-button theme-asset-default" x-show="$store.themeAssets.kind === 'icon'" @click="$store.themeAssets.useDefaultIcon()">使用默认图标</button>
          <button type="button" class="theme-settings-secondary-button" @click="$store.themeAssets.close()">取消</button>
          <button type="button" class="theme-settings-primary-button" :disabled="$store.themeAssets.kind === 'image' ? ($store.themeAssets.busy || !$store.themeAssets.selectedUrl) : !$store.themeAssets.iconPreview" @click="$store.themeAssets.confirm()" x-text="$store.themeAssets.kind === 'image' ? '使用图片' : '使用图标'">使用图片</button>
        </div>
      </footer>
    </div>
  </dialog>
  </div>
`,Xe=ye(()=>P(()=>import("../preview.js?v=1.1.2-rc.1&r=02e51ab015bc"),__vite__mapDeps([0,1,2,3,4,5])),{label:"桌面设置预览"});function Qe({getSettings:t,getDialog:a=()=>document.getElementById("theme-asset-picker"),getActiveElement:s=()=>document.activeElement,loadAttachmentClient:e=()=>P(()=>import("../attachment-client.js?v=1.1.2-rc.1&r=02e51ab015bc"),[]),loadIconClient:n=()=>P(()=>import("../icon-catalog.js?v=1.1.2-rc.1&r=02e51ab015bc"),[]),loadIconFormatter:i=()=>Promise.resolve(we)}){let o=null,r=0,p=0,c=null,u=0,m=null,w=null,v=null;const $=()=>{clearTimeout(v),v=null};return{visible:!1,kind:"image",path:"",title:"",tab:"library",query:"",page:1,totalPages:1,total:0,items:[],policies:[],policyName:"",busy:!1,uploading:!1,error:"",notice:"",selectedUrl:"",urlInput:"",iconCollection:"",iconCollections:[],collectionsBusy:!1,collectionsError:"",iconPaging:!1,iconRequestedPage:1,selectedIcon:null,iconPreview:"",iconPreviewError:"",iconColor:"#ffffff",hasMore:!1,iconUseColor:!1,iconWidth:24,accepts:[],originalIcon:null,imageTypeDescription(){const h={"image/png":"PNG","image/jpeg":"JPEG","image/webp":"WebP","image/gif":"GIF","image/svg+xml":"SVG"};return this.accepts.map(g=>h[g]).join("、")},beginOperation(){$(),o?.abort(),o=new AbortController;const h=++r;return this.busy=!0,this.error="",{id:h,signal:o.signal}},isCurrent(h){return this.visible&&h.id===r&&!h.signal.aborted},start(h,g,d){const b=t();if(!b?.canOpen||!b.visible||b.saving||this.uploading)return!1;const y=a();return y?.showModal?($(),o?.abort(),c?.abort(),u++,r++,p++,m=null,w=s(),Object.assign(this,{visible:!0,kind:h,path:g,title:d,tab:"library",query:"",page:1,totalPages:1,total:0,items:[],busy:!1,uploading:!1,error:"",notice:"",selectedUrl:"",selectedIcon:null,iconPreview:"",iconPreviewError:"",hasMore:!1,urlInput:"",iconCollection:"",iconCollections:[],collectionsBusy:!1,collectionsError:"",iconPaging:!1,iconRequestedPage:1,iconUseColor:!1,iconWidth:24,originalIcon:null}),y.open||y.showModal(),!0):!1},async openImage(h){const g=he.find(d=>d.path===h);!g||!this.start("image",h,g.label)||(this.accepts=[...g.accepts],this.selectedUrl=String(t().value(h,"")||""),this.urlInput=this.selectedUrl,await this.search())},async openIcon(h){const g=N.find(E=>E.path===h);if(!g||!this.start("icon",h,g.label))return;const d=t().value(h,"");this.originalIcon=d?.value?S(d):null,this.iconWidth=Number(d?.width)||24;const b=typeof d?.color=="string"?d.color.trim():"",y=/^#[0-9a-f]{3}$/i.test(b)?`#${[...b.slice(1)].map(E=>E.repeat(2)).join("")}`:b;if(this.iconUseColor=/^#[0-9a-f]{6}$/i.test(y),this.iconColor=this.iconUseColor?y:"#ffffff",m={width:this.iconWidth,useColor:this.iconUseColor,color:this.iconColor},d?.value){this.selectedIcon={name:d.name||"",svg:d.value};const E=/^([a-z0-9]+(?:-[a-z0-9]+)*):[a-z0-9-]+$/.exec(d.name||"")?.[1];this.iconCollection=E||""}this.loadIconCollections(),await Promise.all([this.search(),this.selectedIcon?this.updateIconPreview():void 0])},async loadIconCollections(){if(!this.visible||this.kind!=="icon")return;c?.abort();const h=new AbortController;c=h;const g=++u,d=()=>this.visible&&this.kind==="icon"&&g===u&&!h.signal.aborted;this.collectionsBusy=!0,this.collectionsError="";try{const b=await n();if(!d())return;const y=await b.listIconCollections({signal:h.signal});d()&&(this.iconCollections=y.collections)}catch{d()&&(this.collectionsError="图标集目录暂时无法加载，仍可搜索或使用当前图标。")}finally{d()&&(this.collectionsBusy=!1)}},iconCollectionOptions(){return!this.iconCollection||this.iconCollections.some(h=>h.prefix===this.iconCollection)?this.iconCollections:[{prefix:this.iconCollection,name:this.iconCollection},...this.iconCollections]},iconResultsLabel(){return this.query.trim()?"搜索结果":this.iconCollection?this.iconCollections.find(h=>h.prefix===this.iconCollection)?.name||this.iconCollection:"常用图标"},prepareIconSearch(){!this.visible||this.kind!=="icon"||(o?.abort(),o=null,r++,this.busy=!0,this.error="",this.notice="",this.iconRequestedPage=1)},scheduleSearch(){if($(),!this.visible||this.uploading)return;this.prepareIconSearch();const h=r;v=setTimeout(()=>{v=null,this.visible&&h===r&&this.search()},300)},async search(h=1){if(!this.visible||this.uploading||this.kind==="image"&&this.tab!=="library")return;const g=Math.max(1,Number(h)||1);this.iconPaging=this.page>1||this.hasMore,this.kind==="icon"?this.iconRequestedPage=g:this.page=g;const d=this.beginOperation();this.kind==="image"&&(this.items=[],this.hasMore=!1),this.kind==="icon"&&(this.notice="");try{if(this.kind==="image"){const b=await e();if(!this.isCurrent(d))return;const y=await b.listAttachments({keyword:this.query,page:this.page,size:24,signal:d.signal,accepts:this.accepts});if(!this.isCurrent(d))return;this.items=y.items,this.totalPages=Math.max(1,y.totalPages||1),this.total=y.total||0}else{const b=await n();if(!this.isCurrent(d))return;const y=await b.searchIcons({query:this.query,collection:this.iconCollection,page:g,signal:d.signal});if(!this.isCurrent(d))return;this.items=y.icons,this.page=g,this.total=y.total,this.hasMore=!!y.hasMore,this.notice=y.notice||"",a()?.querySelector?.(".theme-asset-icon-grid")?.scrollTo({top:0,behavior:"instant"})}}catch(b){this.isCurrent(d)&&(this.error=b.message||"加载失败，请重试。")}finally{this.isCurrent(d)&&(this.busy=!1)}},async switchIconCollection(h){!this.visible||this.kind!=="icon"||h&&!this.iconCollectionOptions().some(g=>g.prefix===h)||(this.iconCollection=h,await this.search())},async refreshIcons(){this.collectionsError&&this.loadIconCollections(),await this.search(this.iconRequestedPage)},async searchIconSuggestion(h){!this.visible||this.kind!=="icon"||(this.query=h,await this.search())},async switchTab(h){if(this.uploading||!this.visible)return;if($(),o?.abort(),r++,this.tab=h,this.busy=!1,this.error="",h==="library")return this.search();if(h!=="upload")return;this.policies=[],this.policyName="";const g=this.beginOperation();try{const d=await e();if(!this.isCurrent(g))return;const b=await d.listUploadPolicies({signal:g.signal});if(!this.isCurrent(g))return;this.policies=b,b.some(y=>y.name===this.policyName)||(this.policyName=b[0]?.name||""),b.length||(this.error="没有可用的存储策略，请先在 Halo 附件设置中配置。")}catch(d){this.isCurrent(g)&&(this.error=d.message||"无法读取存储策略。")}finally{this.isCurrent(g)&&(this.busy=!1)}},async upload(h){if(!this.visible||!h||this.busy||!this.policyName)return;const g=this.beginOperation();this.uploading=!0,this.notice="正在上传到 Halo 附件库…";try{const d=await e();if(!this.isCurrent(g))return;const b=await d.uploadImage(h,{policyName:this.policyName,signal:g.signal,accepts:this.accepts});if(!this.isCurrent(g))return;this.selectImage(b),this.notice="已上传到附件库；选择使用后，还需在设置中点击应用。"}catch(d){this.isCurrent(g)&&(this.error=d.message||"上传失败。",this.notice=d.uploaded||["upload-uncertain","timeout"].includes(d.code)?"请先刷新附件库检查结果，避免重复上传。":"")}finally{this.isCurrent(g)&&(this.busy=!1,this.uploading=!1)}},selectImage(h){const g=String(h?.url||"");if(h?.mediaType&&!this.accepts.includes(h.mediaType)){this.error="这张图片的格式不适用于当前设置。";return}if(!M(g)){this.error="这张图片尚无可用地址，请稍后刷新附件库。";return}this.selectedUrl=g,this.urlInput=g,this.error=""},useUrl(){const h=this.urlInput.trim();if(!M(h)){this.error="请输入 HTTP、HTTPS 图片地址或站内路径。";return}const g={png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp",gif:"image/gif",svg:"image/svg+xml",avif:"image/avif",bmp:"image/bmp",ico:"image/x-icon"};let d="";try{d=decodeURIComponent(new URL(h,"https://theme.invalid").pathname).split(".").at(-1).toLowerCase()}catch{}if(g[d]&&!this.accepts.includes(g[d])){this.selectedUrl="",this.error="图片地址的格式不适用于当前设置。";return}this.selectImage({url:h}),g[d]||(this.notice="地址未包含图片格式，请确认资源符合当前设置支持的类型。")},async selectIcon(h){this.selectedIcon=h,await this.updateIconPreview()},async updateIconPreview(){if(!this.visible||!this.selectedIcon)return;const h=++p;try{const g=await i();if(!this.visible||h!==p)return;this.iconPreview=g.makeThemeIcon(this.selectedIcon,{color:this.iconUseColor?this.iconColor:"",width:this.iconWidth}).value,this.iconPreviewError=""}catch(g){this.visible&&h===p&&(this.iconPreview="",this.iconPreviewError=g.message||"图标格式无效。")}},async confirm(){const h=t();if(!(!this.visible||this.kind==="image"&&this.busy||!h?.canOpen||h.saving)){if(this.kind==="image"){if(!M(this.selectedUrl))return;h.setImage(this.path,this.selectedUrl)}else{if(!this.selectedIcon)return;if(this.originalIcon&&this.selectedIcon.svg===this.originalIcon.value&&this.selectedIcon.name===(this.originalIcon.name||"")&&this.iconWidth===m?.width&&this.iconUseColor===m.useColor&&this.iconColor===m.color){this.close();return}const g=r;try{const d=await i();if(!this.visible||g!==r||h.saving||!h.canOpen)return;h.update(this.path,{...this.originalIcon,...d.makeThemeIcon(this.selectedIcon,{color:this.iconUseColor?this.iconColor:"",width:this.iconWidth})})}catch(d){this.visible&&g===r&&(this.iconPreviewError=d.message||"图标格式无效。");return}}this.close()}},useDefaultIcon(){!this.visible||this.kind!=="icon"||!t()?.canOpen||t().saving||(t().update(this.path,""),this.close())},close(){if(this.visible){if($(),this.uploading){const h=t();h.statusTone="warning",h.statusMessage="已停止等待上传；文件可能已进入附件库，再次上传前请先检查附件库。"}o?.abort(),o=null,c?.abort(),c=null,u++,r++,p++,this.visible=!1,this.busy=!1,this.uploading=!1,this.collectionsBusy=!1,this.items=[],a()?.close(),w?.isConnected&&w.focus?.({preventScroll:!0}),w=null}},destroy(){this.close()}}}function Ze(t){t.store("themeAssets",Qe({getSettings:()=>t.store("themeSettings")}))}var se={categories:"categories",tags:"tags",posts:"posts",singlepages:"single_pages"},V=t=>String(t||"").trim().toLocaleLowerCase("zh-CN"),R=t=>typeof t=="string"?t:t?.name??t?.metadata?.name??t?.value,q=Object.freeze({reader:"阅读",archives:"归档",auth:"登录",photos:"图库",docsme:"文档",bangumis:"追番",moments:"瞬间",douban:"豆瓣",links:"友链",steam:"Steam",equipments:"装备",shop:"商店",music:"音乐",schedule:"日程"}),et=Object.freeze({...q,douban:"豆瓣 书影音",shop:"商店 商城",music:"音乐 播放器 ncm",schedule:"日程 日历 周历"}),tt={"plugins.music.player_mode":"顶栏 悬浮 黑胶 音乐播放器","plugins.schedule.view_style":"遥测 控制舱 周历 日程视图","visual.typography.cjk_autospace":"排版细节","visual.typography.tabular_nums":"排版细节","plugins.equipments.default_card_finish":"卡面材质","pages.archives.default_view":"时光机 分栏","pages.reader.default_license":"版权协议","pages.reader.default_license_url":"版权协议链接","visual.glass_clarity":"通透度 透明度 clarity","desktop.dock.glass_opacity":"透明度 底色浓度","desktop.dock.settings_enabled":"系统设置入口","general.navigation.dock_menu_name":"快捷入口 菜单来源","desktop.menubar.search_enabled":"spotlight cmd ctrl","desktop.menubar.time_enabled":"日期与时间"},G=t=>V(t).replaceAll("程序坞","dock").replaceAll("顶栏","菜单栏").replaceAll("壁纸","墙纸"),ne=f.filter(t=>!t.consoleOnly).map(t=>{const a=D.find(i=>i.id===t.pane),s=t.app?`应用 ${et[t.app]}`:a.label,e=t.v1Path.startsWith("visual.glass_")?"液态玻璃":"",n=G(`${s} ${t.label} ${t.v1Path} ${e} ${tt[t.v1Path]||""}`);return{text:n,fallback:t.app?n:`${n} ${G(a.keywords.join(" "))}`,result:{...t,paneLabel:t.app?q[t.app]:a.label}}});function st(t){const a=new Map;let s=0;return{navItems:D,paneHistory:[],paneScroll:{},resources:{},focusedSettingPath:"",layoutOpening:!1,activeApp:null,paneScrollKey(e=this.activePane,n=this.activeApp){return e==="apps"&&n?`apps:${n}`:e},paneLabel(e=this.activePane){return arguments.length===0&&e==="apps"&&this.activeApp?q[this.activeApp]:D.find(n=>n.id===e)?.label||"设置"},paneDirtyCount(e){return this.dirtyPaths.filter(n=>f.some(i=>i.path===n&&i.pane===e)).length},searchResults(){const e=G(this.query).split(/\s+/).filter(Boolean);if(!e.length)return[];const n=o=>e.every(r=>o.includes(r)),i=ne.filter(o=>n(o.text));return(i.length?i:ne.filter(o=>n(o.fallback))).map(o=>o.result)},handleSearchKey(e){if(e.defaultPrevented||e.isComposing||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey||!this.query.trim()||!["Enter","ArrowDown","ArrowUp"].includes(e.key))return;const n=e.currentTarget,i=n.querySelector('input[type="search"]');if(e.key==="Enter"&&e.target===i){const p=this.searchResults()[0];p&&(e.preventDefault(),this.focusSetting(p.path));return}if(e.key!=="ArrowDown"&&e.key!=="ArrowUp")return;const o=[i,...n.querySelectorAll(".theme-settings-search-results > button")],r=o.indexOf(e.target);r<0||o.length===1||(e.preventDefault(),o[r+(e.key==="ArrowDown"?1:-1)]?.focus())},canGoBack(){return this.paneHistory.length>0},backPane(){if(!this.canGoBack())return;const e=this.paneHistory.at(-1);this.paneHistory=this.paneHistory.slice(0,-1),typeof e=="string"?this.switchPane(e,!1):this.navigatePane(e.pane,e.app,!1)},openApp(e){Object.hasOwn(q,e)&&this.navigatePane("apps",e)},switchPane(e,n=!0){this.navigatePane(e,null,n)},navigatePane(e,n=null,i=!0){if(!D.some(m=>m.id===e))return;const o=document.querySelector("[data-theme-settings-content]"),r=e==="apps"&&Object.hasOwn(q,n)?n:null,p=e!==this.activePane||r!==this.activeApp;p&&(this.focusTimer!=null&&(window.clearTimeout(this.focusTimer),this.focusTimer=null),this.paneScroll[this.paneScrollKey()]=o?.scrollTop||0,i&&(this.paneHistory=[...this.paneHistory,this.activeApp?{pane:this.activePane,app:this.activeApp}:this.activePane].slice(-30)),this.activePane=e,this.activeApp=r);const c=this.mobileSidebarOpen&&this.isMobileViewport;this.mobileSidebarOpen=!1;const u=++s;(t.nextTick||(m=>window.requestAnimationFrame(m)))(()=>window.requestAnimationFrame(()=>{u!==s||this.activePane!==e||this.activeApp!==r||(p&&o?.scrollTo?.({top:this.paneScroll[this.paneScrollKey()]||0,left:0,behavior:"auto"}),this.syncRadioGroupTabStops(),c&&document.querySelector("[data-theme-settings-sidebar-toggle]")?.focus?.({preventScroll:!0}))})),(e==="navigation"||e==="desktop-dock")&&!this.resourceState("menus").loaded&&this.loadResources("menus"),r==="shop"&&!this.resourceState("shopCategories").loaded&&this.loadResources("shopCategories"),e==="widgets"&&Object.keys(se).forEach(m=>{this.resourceState(m).loaded||this.loadResources(m)})},focusSetting(e){const n=f.find(o=>o.path===e);if(!n)return;this.query="",this.focusedSettingPath=e,n.app?this.navigatePane("apps",n.app):this.switchPane(n.pane);const i=s;(t.nextTick||(o=>window.requestAnimationFrame(o)))(()=>window.requestAnimationFrame(()=>window.requestAnimationFrame(()=>{if(i!==s||this.visible===!1||this.activePane!==n.pane||n.app&&this.activeApp!==n.app)return;const o=c=>document.querySelector(`[data-theme-settings-window] [data-setting-path="${c}"]`);let r=o(e);r?.style?.display==="none"&&r.dataset.settingParent&&(r=o(r.dataset.settingParent));let p=r;for(;p;)p.tagName==="DETAILS"&&(p.open=!0),p=p.parentElement;document.querySelectorAll(".theme-settings-pane .is-search-match").forEach(c=>c.classList.remove("is-search-match")),r?.classList.add("is-search-match"),r?.scrollIntoView({block:"center",behavior:"auto"}),r?.querySelector("input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])")?.focus({preventScroll:!0})})))},appAvailable(e){return["reader","archives","auth"].includes(e)||document.querySelector("[data-theme-settings-protocol]")?.dataset?.[`app${e[0].toUpperCase()}${e.slice(1)}`]==="true"},resourceState(e){return this.resources[e]||{items:[],busy:!1,error:"",loaded:!1,hasNext:!1,page:0,query:""}},searchResources(e,n){this.resources={...this.resources,[e]:{...this.resourceState(e),query:String(n||"")}}},resourceOptions(e,n=!0){const i=this.resourceState(e),o=[...i.items],r=e==="menus"?[this.value("general.navigation.header_menu_name"),this.value("general.navigation.dock_menu_name")]:e==="shopCategories"?[...this.value("plugins.shop.navigation.sidebar_categories",[]),...this.value("plugins.shop.navigation.category_appearances",[]).map(c=>c.category_id)]:e==="shopProducts"?f.filter(c=>c.source===e).flatMap(c=>this.value(c.path,c.default)):this.value(`widgets.icons.${se[e]}`,[]);for(const c of r.map(R))c&&!o.some(u=>u.name===c)&&o.push({name:c,label:`${c}（未加载或已不可用）`,disabled:!0});const p=n?V(i.query):"";return o.filter(c=>!p||V(`${c.name} ${c.label}`).includes(p))},async loadResources(e,n=!1){if(this.resourceState(e).busy)return;a.get(e)?.abort();const i=new AbortController;a.set(e,i);const o=this.resourceState(e);this.resources={...this.resources,[e]:{...o,busy:!0,error:""}};try{const{listSettingResources:r}=await P(async()=>{const{listSettingResources:u}=await import("../resource-client.js?v=1.1.2-rc.1&r=02e51ab015bc");return{listSettingResources:u}},[]);if(a.get(e)!==i||i.signal.aborted)return;const p=await r(e,{page:n?o.page+1:1,signal:i.signal});if(a.get(e)!==i||i.signal.aborted)return;const c=new Map((n?o.items:[]).map(u=>[u.name,u]));p.items.forEach(u=>c.set(u.name,u)),this.resources={...this.resources,[e]:{...this.resourceState(e),...p,items:[...c.values()],loaded:!0,error:"",busy:!1}}}catch(r){a.get(e)===i&&!i.signal.aborted&&(this.resources={...this.resources,[e]:{...this.resourceState(e),busy:!1,error:r.message||"资源加载失败，请重试。"}})}},cancelResourceRequests(){a.forEach(e=>e.abort()),a.clear(),this.resources={}},resourceSelected(e,n){return(this.value(e,[])||[]).some(i=>R(i)===n)},selectResource(e,n){const i=f.find(r=>r.path===e&&r.type==="text"&&r.source);if(!i||typeof n!="string")return;const o=this.resourceState(i.source).items.find(r=>r.name===n);n&&(!o||o.disabled)||this.update(e,n)},toggleResource(e,n){const i=f.find(c=>c.path===e&&c.type==="content-list");if(!i)return;const o=this.value(e,[]),r=this.resourceState(i.source).items.find(c=>c.name===n),p=o.some(c=>R(c)===n);!p&&(!r||r.disabled)||!p&&i.maxCount&&o.length>=i.maxCount||this.update(e,p?o.filter(c=>R(c)!==n):[...o,n])},moveResource(e,n,i){if(!f.find(c=>c.path===e&&c.type==="content-list")||![-1,1].includes(i))return;const o=[...this.value(e,[])],r=o.findIndex(c=>R(c)===n),p=r+i;r<0||p<0||p>=o.length||([o[r],o[p]]=[o[p],o[r]],this.update(e,o))},customIconNameLocked(e){const n=this.value("widgets.icons.custom_icons",[])[e]?.name;return(this.baseline.widgets.icons.custom_icons||[]).some(i=>i.name===n)},addCustomIcon(){const e=this.value("widgets.icons.custom_icons",[]);let n=1;for(;e.some(i=>i.name===`新图标 ${n}`);)n++;this.update("widgets.icons.custom_icons",[...e,{name:`新图标 ${n}`,href:"/",type:"folder",external:!1}])},updateCustomIcon(e,n,i){const o=this.value("widgets.icons.custom_icons",[]);if(!(!o[e]||!["name","href","type","external"].includes(n))&&!(n==="name"&&this.customIconNameLocked(e))){if(n==="name"&&(!String(i).trim()||o.some((r,p)=>p!==e&&r.name===i))){this.validationErrors={...this.validationErrors,"widgets.icons.custom_icons":"图标名称不能为空或重复，请使用独立名称。"};return}this.update("widgets.icons.custom_icons",o.map((r,p)=>p===e?{...r,[n]:i}:r))}},removeCustomIcon(e){this.update("widgets.icons.custom_icons",this.value("widgets.icons.custom_icons",[]).filter((n,i)=>i!==e))},categoryIconOptions:oe,addCategoryAppearance(){const e="plugins.shop.navigation.category_appearances";this.update(e,[...this.value(e,[]),{category_id:"",icon:"folder",color:""}])},updateCategoryAppearance(e,n,i){const o="plugins.shop.navigation.category_appearances",r=this.value(o,[]);if(!(!r[e]||!["category_id","icon","color"].includes(n))){if(n==="category_id"&&i){const p=this.resourceState("shopCategories").items.find(c=>c.name===i);if(!p||p.disabled||r.some((c,u)=>u!==e&&c.category_id===i))return}this.update(o,r.map((p,c)=>c===e?{...p,[n]:i}:p))}},removeCategoryAppearance(e){const n="plugins.shop.navigation.category_appearances";this.update(n,this.value(n,[]).filter((i,o)=>o!==e))},async openLayoutEditor(){if(this.layoutOpening)return!1;if(this.desktopLayoutReloadRequired)return this.statusTone="warning",this.statusMessage="桌面图标已保存，请先刷新页面，再编辑新布局。",!1;if(this.hasDirtyChanges()||this.saving)return this.statusTone="warning",this.statusMessage="请先应用或放弃当前设置修改，再打开桌面布局编辑器。",!1;const e=document.querySelector(".desktop-surface"),n=e?t.$data(e):null;if(!n?.openWidgetEditorFromDesktopMenu)return this.statusTone="error",this.statusMessage="桌面布局编辑器尚未就绪，请稍后重试。",!1;if(n.hasUnsavedDesktopChanges?.())return this.statusTone="warning",this.statusMessage="桌面已有未保存布局，请先在桌面编辑器中处理。",!1;this.layoutOpening=!0;try{if(await n.openWidgetEditorFromDesktopMenu(),this.hasDirtyChanges()||this.saving)return n.isEditing&&await n.exitEditMode?.({force:!0}),this.statusTone="warning",this.statusMessage="设置已发生变化，草稿已保留。请先处理修改，再打开布局编辑器。",!1;if(n.isEditing)return this.close(!0),!0;this.statusTone="warning",this.statusMessage="当前账号或站点设置未允许编辑默认布局。"}catch{this.statusTone="error",this.statusMessage="桌面编辑器加载失败，请重试。"}finally{this.layoutOpening=!1}return!1}}}var nt=()=>P(()=>import("../shared/core-shared.js?v=1.1.2-rc.1&r=02e51ab015bc").then(t=>t.f),__vite__mapDeps([4,3]));function at(t=nt){let a=0,s=null,e=null;const n=(i,o,r)=>{o?.focus&&window.requestAnimationFrame(()=>{r!==a||!i.visible||!i.open||i.startupPreviewing||o.isConnected===!1||o.focus({preventScroll:!0})})};return{startupPreviewing:!1,siteLogo:"",siteDarkLogo:"",async previewStartup(){if(!this.visible||this.startupPreviewing||this.value("general.startup.mode")!=="boot"||this.validationError("general.startup.logo_url"))return!1;const i=++a,o=globalThis.document?.activeElement;e=o,this.startupPreviewing=!0;const r={mode:"boot",frequency:this.value("general.startup.frequency"),logoMode:this.value("general.startup.logo_mode"),logoUrl:this.value("general.startup.logo_url"),siteLogo:this.siteLogo,siteDarkLogo:this.siteDarkLogo,scene:"desktop"};try{const p=await t();return i!==a||!this.visible?!1:(s=p,await p.previewStartup(r),!0)}catch{return i===a&&(this.statusTone="warning",this.statusMessage="启动演示暂不可用，草稿仍保留。"),!1}finally{i===a&&(s=null,e=null,this.startupPreviewing=!1,n(this,o,i))}},cancelStartupPreview(){const i=++a,o=e;s?.cancelStartupPreview(),s=null,e=null,this.startupPreviewing=!1,n(this,o,i)}}}var it=()=>P(()=>import("../save.js?v=1.1.2-rc.1&r=02e51ab015bc"),__vite__mapDeps([6,2,3,4,5])),ot=240,rt=3200;function lt(){return document.querySelector("[data-theme-settings-protocol]")}function ct(t,a){return JSON.stringify(t)===JSON.stringify(a)}function pt(){return new Promise(t=>{window.requestAnimationFrame(()=>window.requestAnimationFrame(t))})}function ht(t,a=null){t.store("themeSettings",{authenticated:!1,endpoint:"",themeName:"",accessStatus:"idle",canOpen:!1,visible:!1,open:!1,loading:!1,saving:!1,activePane:"appearance",mobileSidebarOpen:!1,isMobileViewport:!1,mobileViewportQuery:null,query:"",serverConfig:null,baseline:L({}),draft:L({}),dirtyPaths:[],validationErrors:{},draftMutationVersion:0,statusMessage:"",statusTone:"muted",entryStatusMessage:"",entryStatusTimer:null,statusResetTimer:null,closeArmed:!1,closeArmTimer:null,closeArmGeneration:0,closeTimer:null,closingRuntimeSnapshot:null,openGeneration:0,focusTimer:null,runtimeSnapshot:null,desktopViewportRestoreCancel:null,reloadRequired:!1,desktopLayoutReloadRequired:!1,wallpaperPreviewGeneration:0,readyWallpaperUrl:"",restoreFocusElement:null,searchAvailable:!1,mobileMenuAvailable:!1,...st(t),...ve(),...at(),iconFields:N,init(){const s=lt(),e=document.querySelector(".menubar");this.authenticated=s?.dataset?.authenticated==="true",this.endpoint=String(s?.dataset?.configEndpoint||"").trim(),this.themeName=String(s?.dataset?.themeName||"").trim(),this.siteDarkLogo=String(s?.dataset?.siteDarkLogo||"").trim(),this.siteLogo=String(s?.dataset?.siteLogo||"").trim(),this.searchAvailable=e?.dataset?.searchAvailable==="true",this.mobileMenuAvailable=e?.dataset?.hasMenu==="true",this.mobileViewportQuery=window.matchMedia("(max-width: 680px)"),this.handleMobileViewportChange=n=>{this.isMobileViewport=n.matches,n.matches||(this.mobileSidebarOpen=!1)},this.handleMobileViewportChange(this.mobileViewportQuery),this.mobileViewportQuery.addEventListener?.("change",this.handleMobileViewportChange),this.accessStatus=this.authenticated&&this.endpoint?"idle":"denied",this.canOpen=!1,this.handleOpenRequest=()=>{this.requestOpen()},this.handleBeforeUnload=n=>{fe(n,"theme-settings")||!this.hasDirtyChanges()&&!this.saving&&!t.store("themeAssets")?.uploading||(n.preventDefault(),n.returnValue="")},this.handleEscape=n=>{if(n.key==="Escape"&&this.visible&&!n.isComposing){if(n.preventDefault(),this.startupPreviewing){n.stopImmediatePropagation(),this.cancelStartupPreview();return}if(t.store("themeAssets")?.visible){n.stopImmediatePropagation(),t.store("themeAssets").close();return}const i=n.target?.closest?.("#theme-settings-sidebar");if(i&&this.query){n.stopImmediatePropagation(),this.query="",i.querySelector('input[type="search"]')?.focus({preventScroll:!0});return}if(this.mobileSidebarOpen){this.closeMobileSidebar();return}this.close()}},this.handleSettingsRadioKeydown=n=>{const i=n.target.closest?.('[role="radio"]'),o=i?.closest?.('[role="radiogroup"]');if(!o||!this.visible||!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"].includes(n.key))return;const r=Array.from(o.querySelectorAll('[role="radio"]')).filter(u=>!u.disabled&&!u.hidden);if(!r.length)return;const p=Math.max(0,r.indexOf(i));let c=p;n.key==="Home"?c=0:n.key==="End"?c=r.length-1:c=(p+(["ArrowRight","ArrowDown"].includes(n.key)?1:-1)+r.length)%r.length,n.preventDefault(),r[c].focus({preventScroll:!0}),r[c].click()},window.addEventListener("theme-settings-open",this.handleOpenRequest),window.addEventListener("keydown",this.handleEscape,!0),window.addEventListener("keydown",this.handleSettingsRadioKeydown,!0),window.addEventListener("beforeunload",this.handleBeforeUnload),this.installNavigationGuard()},destroy(){this.cancelStartupPreview(),this.cancelOpenTasks(),this.open=!1,this.closingRuntimeSnapshot=null,this.cancelCloseTimer(),this.cancelDesktopViewportRestore(),t.store("themeAssets")?.destroy(),this.cancelResourceRequests(),window.removeEventListener("theme-settings-open",this.handleOpenRequest),window.removeEventListener("keydown",this.handleEscape,!0),window.removeEventListener("keydown",this.handleSettingsRadioKeydown,!0),window.removeEventListener("beforeunload",this.handleBeforeUnload),this.unregisterNavigationGuard?.(),this.unregisterNavigationGuard=null,this.mobileViewportQuery?.removeEventListener?.("change",this.handleMobileViewportChange),this.resetCloseArm(),this.entryStatusTimer&&window.clearTimeout(this.entryStatusTimer),this.statusResetTimer&&window.clearTimeout(this.statusResetTimer)},setEntryFeedback(s){this.entryStatusMessage=s,this.entryStatusTimer&&window.clearTimeout(this.entryStatusTimer),this.entryStatusTimer=window.setTimeout(()=>{this.entryStatusMessage="",this.entryStatusTimer=null},4200)},cancelOpenTasks(){this.openGeneration+=1,this.focusTimer!==null&&window.clearTimeout(this.focusTimer),this.focusTimer=null},cancelCloseTimer(){this.closeTimer!==null&&window.clearTimeout(this.closeTimer),this.closeTimer=null},resetCloseArm(){this.closeArmGeneration+=1,this.closeArmTimer&&window.clearTimeout(this.closeArmTimer),this.closeArmTimer=null,this.closeArmed=!1},async fetchConfig(){const{readThemeConfig:s}=await Y(),{config:e}=await s(this.endpoint);return e},async probeAccess(){if(!this.authenticated||!this.endpoint)return this.accessStatus="denied",this.canOpen=!1,!1;if(this.loading)return!1;this.loading=!0,this.accessStatus="checking";try{const s=await this.fetchConfig();return this.serverConfig=s,this.baseline=L(s),this.draft=S(this.baseline),this.dirtyPaths=[],this.validationErrors={},this.draftMutationVersion=0,this.accessStatus="allowed",this.canOpen=!0,!0}catch(s){const e=s?.response?.redirected||[401,403,404].includes(s?.response?.status);return this.accessStatus=e?"denied":"idle",this.canOpen=!1,this.statusTone="error",this.statusMessage=s.message||"无法访问主题设置",this.setEntryFeedback(String(s?.code??"").startsWith("module-load-")?s.message:e?"当前账号没有主题设置权限。":"主题设置暂时无法连接，请稍后重试。"),!1}finally{this.loading=!1}},async requestOpen(){if(!this.authenticated)return this.setEntryFeedback("登录后才能使用主题设置。"),!1;if(this.accessStatus==="denied")return this.setEntryFeedback("当前账号没有主题设置权限。"),!1;if(this.visible)return!this.open&&this.closeTimer!==null?(this.cancelCloseTimer(),this.visible=!1,await this.openWindow(!0)!==!1):!0;const s=this.openGeneration;return!await this.probeAccess()||s!==this.openGeneration?!1:await this.openWindow()!==!1},async openWindow(s=!1){if(this.visible||!this.canOpen)return;this.cancelOpenTasks();const e=this.openGeneration;if(!a){try{a=await Xe()}catch(i){return e===this.openGeneration&&this.setEntryFeedback(i.message),!1}if(e!==this.openGeneration||this.visible)return!1}if(s||this.cancelDesktopViewportRestore(),this.restoreFocusElement||=document.activeElement instanceof HTMLElement?document.activeElement:null,this.runtimeSnapshot=s?this.closingRuntimeSnapshot:a.captureRuntimeSnapshot(),this.closingRuntimeSnapshot=null,this.draft=S(this.baseline),this.dirtyPaths=[],this.validationErrors={},this.draftMutationVersion=0,this.resetCloseArm(),this.mobileSidebarOpen=!1,this.statusTone=this.reloadRequired?"warning":"muted",this.statusMessage=this.reloadRequired?"上次保存的服务端渲染内容尚未刷新；可直接刷新页面使其完整生效。":"",this.visible=!0,document.body.classList.add("theme-settings-open"),await pt(),e!==this.openGeneration||!this.visible)return;this.syncRadioGroupTabStops(),this.switchPane(this.activePane,!1);const n=document.querySelector("[data-theme-settings-content]");n&&(n.scrollTop=this.paneScroll[this.paneScrollKey()]||0),this.open=!0,this.focusTimer=window.setTimeout(()=>{e!==this.openGeneration||!this.visible||!this.open||(this.focusTimer=null,document.querySelector("[data-theme-settings-window]")?.focus?.({preventScroll:!0}))},40)},close(s=!1){if(this.cancelStartupPreview(),!this.visible){this.cancelOpenTasks();return}if(this.closeTimer!==null)return;if(t.store("themeAssets")?.visible){t.store("themeAssets").close();return}if(this.saving){this.statusTone="warning",this.statusMessage="主题设置正在保存，请等待完成后再关闭。";return}if(this.hasDirtyChanges()&&!s&&!this.closeArmed){this.resetCloseArm(),this.closeArmed=!0,this.statusTone="warning",this.statusMessage="存在未应用的修改；再次点击关闭将放弃这些修改。";const n=this.closeArmGeneration;this.closeArmTimer=window.setTimeout(()=>{n!==this.closeArmGeneration||!this.visible||!this.closeArmed||(this.closeArmTimer=null,this.closeArmed=!1,this.statusTone="muted",this.statusMessage="修改尚未应用。")},rt);return}this.cancelOpenTasks(),this.resetCloseArm(),this.paneScroll[this.paneScrollKey()]=document.querySelector("[data-theme-settings-content]")?.scrollTop||0,this.cancelResourceRequests(),this.closingRuntimeSnapshot=this.runtimeSnapshot,this.restoreRuntimePreview(),this.open=!1,document.body.classList.remove("theme-settings-open");const e=window.setTimeout(()=>{if(this.closeTimer!==e)return;this.closeTimer=null,this.closingRuntimeSnapshot=null,this.visible=!1,this.query="",this.mobileSidebarOpen=!1,this.draft=S(this.baseline),this.dirtyPaths=[],this.validationErrors={},this.draftMutationVersion=0;const n=this.restoreFocusElement;this.restoreFocusElement=null,n?.isConnected&&n.focus?.({preventScroll:!0})},ot);this.closeTimer=e},mobileSidebarFocusableElements(){const s=document.getElementById("theme-settings-sidebar");return!s||!this.mobileSidebarOpen?[]:Array.from(s.querySelectorAll(["button:not([disabled])","input:not([disabled])","select:not([disabled])","textarea:not([disabled])","[href]",'[tabindex]:not([tabindex="-1"])'].join(","))).filter(e=>{const n=window.getComputedStyle(e);return e.getAttribute("aria-hidden")!=="true"&&n.display!=="none"&&n.visibility!=="hidden"&&e.getClientRects().length>0})},handleMobileSidebarFocusTrap(s){if(s.key!=="Tab"||!this.mobileSidebarOpen||!this.isMobileViewport)return;const e=this.mobileSidebarFocusableElements();if(e.length===0){s.preventDefault(),document.getElementById("theme-settings-sidebar")?.focus?.({preventScroll:!0});return}const n=e[0],i=e.at(-1),o=document.activeElement,r=document.getElementById("theme-settings-sidebar");s.shiftKey&&(o===n||!r?.contains(o))?(s.preventDefault(),i.focus({preventScroll:!0})):!s.shiftKey&&(o===i||!r?.contains(o))&&(s.preventDefault(),n.focus({preventScroll:!0}))},hasDirtyChanges(){return this.dirtyPaths.length>0||this.hasValidationErrors()},captureNavigationGuardState(){return{draftMutationVersion:this.draftMutationVersion,dirty:this.hasDirtyChanges(),saving:this.saving===!0||t.store("themeAssets")?.uploading===!0,visible:this.visible===!0}},installNavigationGuard(){this.unregisterNavigationGuard?.(),this.unregisterNavigationGuard=Se({id:"theme-settings",capture:()=>this.captureNavigationGuardState(),allow:s=>s.saving?!1:!s.visible||!s.dirty?!0:window.confirm("系统设置有未应用的修改。确定放弃并继续离开吗？"),isUnchanged:s=>{const e=this.captureNavigationGuardState();return Object.keys(s).every(n=>e[n]===s[n])},commit:()=>this.closeForNavigationCommit()})},closeForNavigationCommit(){this.saving||(this.cancelStartupPreview(),this.cancelOpenTasks(),this.visible&&(this.cancelCloseTimer(),this.closingRuntimeSnapshot=null,t.store("themeAssets")?.close(),this.resetCloseArm(),this.paneScroll[this.paneScrollKey()]=document.querySelector("[data-theme-settings-content]")?.scrollTop||0,this.cancelResourceRequests(),this.restoreRuntimePreview(),this.open=!1,this.visible=!1,document.body.classList.remove("theme-settings-open"),this.query="",this.activePane="appearance",this.activeApp=null,this.mobileSidebarOpen=!1,this.draft=S(this.baseline),this.dirtyPaths=[],this.validationErrors={},this.draftMutationVersion=0,this.restoreFocusElement=null))},hasValidationErrors(){return Object.keys(this.validationErrors).length>0},validationError(s){return this.validationErrors[s]||""},value(s,e=void 0){return A(this.draft,s,e)},iconPreview(s){if(!N.some(n=>n.path===s))return"";const e=W(this.value(s)?.value||"");return e||(s==="plugins.douban.profile.icon"?'<span class="icon-[lucide--clapperboard]" aria-hidden="true"></span>':document.getElementById("theme-header-icon-defaults")?.content?.querySelector(`[data-icon-path="${s}"]`)?.innerHTML||"")},setImage(s,e){he.some(n=>n.path===s)&&(this.update(s,e),s==="visual.background.image_url"&&(e||this.value("visual.background.mode")==="image")&&this.update("visual.background.mode",e?"image":"preset"))},clearImage(s){this.setImage(s,"")},selectWallpaperPreset(s){this.setBackgroundPreset(s)},update(s,e,n=!0){if(this.validationErrors[s]){const c={...this.validationErrors};delete c[s],this.validationErrors=c}this.statusResetTimer&&(window.clearTimeout(this.statusResetTimer),this.statusResetTimer=null);let i;try{i=F(this.draft,s,e)}catch(c){return this.validationErrors={...this.validationErrors,[s]:c.message},this.statusTone="error",this.statusMessage=c.message,!1}const o=A(i,s),r=A(this.baseline,s),p=new Set(this.dirtyPaths);if(ct(o,r)?p.delete(s):p.add(s),this.draft=i,s.startsWith("general.startup.")&&(this.value("general.startup.mode")!=="boot"||this.value("general.startup.logo_mode")!=="custom")){const c={...this.validationErrors};delete c["general.startup.logo_url"],this.validationErrors=c}this.dirtyPaths=Array.from(p),this.draftMutationVersion+=1,this.resetCloseArm(),this.statusTone="muted",this.statusMessage=this.hasDirtyChanges()?"设置已修改，尚未应用。":"已恢复到当前主题配置。",n&&!s.startsWith("general.startup.")&&this.applyRuntimePreview(s),window.requestAnimationFrame(()=>this.syncRadioGroupTabStops())},updateCssColor(s,e){return Ke(e)?(this.update(s,e),!0):(this.validationErrors={...this.validationErrors,[s]:"请输入十六进制颜色或 rgb()/rgba() 颜色值。"},this.statusTone="error",this.statusMessage="颜色格式不正确，请修正后再应用。",!1)},previewWeatherCity(s){const e=F(this.draft,"widgets.weather.city_name",s);a.applyWidgetPreview(e,"widgets.weather.city_name")},syncRadioGroupTabStops(){document.querySelectorAll('[data-theme-settings-window] [role="radiogroup"]').forEach(s=>{const e=Array.from(s.querySelectorAll('[role="radio"]')).filter(i=>!i.disabled&&!i.hidden),n=e.find(i=>i.getAttribute("aria-checked")==="true")||e[0];e.forEach(i=>{i.tabIndex=i===n?0:-1})})},setThemeMode(s){this.update("visual.color_scheme",s)},setAppearancePreset(s){this.update("visual.palette.mode","preset"),this.update("visual.palette.preset",s)},useCustomAppearance(){this.update("visual.palette.mode","custom")},wallpaperImage(){return me(this.value("visual.background.image_url"))},previewWallpaperPreset(){const s=this.value("visual.background.mode");return s==="preset"||s==="image"&&!this.wallpaperImage()?this.value("visual.background.preset"):""},setBackgroundMode(s){if(s==="image"&&!this.wallpaperImage())return t.store("themeAssets")?.openImage("visual.background.image_url"),!1;this.update("visual.background.mode",s)},setBackgroundPreset(s){this.update("visual.background.mode","preset"),this.update("visual.background.preset",s)},restoreDraft(){this.cancelStartupPreview(),this.draft=S(this.baseline),this.dirtyPaths=[],this.draftMutationVersion+=1,this.resetCloseArm(),this.validationErrors={},this.statusTone="success",this.statusMessage="已撤销本次未应用的修改。",this.applyRuntimePreview(),this.restoreDesktopViewportContext(),this.statusResetTimer&&window.clearTimeout(this.statusResetTimer),this.statusResetTimer=window.setTimeout(()=>{!this.hasDirtyChanges()&&!this.reloadRequired&&(this.statusTone="muted",this.statusMessage=""),this.statusResetTimer=null},1800)},applyRuntimePreview(s=""){if(a){if(this.cancelDesktopViewportRestore(),!s||s.startsWith("visual.")){const e=this.draft.visual.background.mode==="image"?this.wallpaperImage():"";if(e&&e!==this.readyWallpaperUrl){const n=++this.wallpaperPreviewGeneration;a.applyBodyPreview(this.draft,{remoteImageReady:!1});const i=new Image;i.onload=()=>{!this.visible||n!==this.wallpaperPreviewGeneration||this.draft.visual.background.mode!=="image"||this.wallpaperImage()!==e||(this.readyWallpaperUrl=e,a.applyBodyPreview(this.draft))},i.onerror=()=>{!this.visible||n!==this.wallpaperPreviewGeneration||this.draft.visual.background.mode!=="image"||this.wallpaperImage()!==e||(this.statusTone="error",this.statusMessage="后台桌面图片无法加载，当前预览已保留纯色背景。")},i.src=e}else this.wallpaperPreviewGeneration+=1,a.applyBodyPreview(this.draft)}(!s||s.startsWith("desktop.dock."))&&a.applyDockPreview(this.draft),(!s||s.startsWith("general.logo.")||s==="visual.enable_frontend_setting"||s.startsWith("desktop.menubar.")||s.startsWith("desktop.notification_center."))&&a.applyMenubarPreview(this.draft),(!s||N.some(e=>e.path===s))&&a.applyHeaderIconPreview(this.draft),(!s||s.startsWith("widgets."))&&a.applyWidgetPreview(this.draft,s),(!s||s==="visual.color_scheme")&&t.store("theme")?.setMode?.(this.draft.visual.color_scheme)}},restoreRuntimePreview(){this.wallpaperPreviewGeneration+=1,this.runtimeSnapshot&&(a.restoreBodyRuntime(this.runtimeSnapshot.body),a.restoreDockRuntime(this.runtimeSnapshot.dock),a.restoreHeaderIcons(this.runtimeSnapshot.icons),a.restoreStoredTheme(this.runtimeSnapshot,t),a.applyMenubarPreview(this.baseline),a.applyWidgetPreview(this.baseline),this.restoreDesktopViewportContext(),this.runtimeSnapshot=null)},cancelDesktopViewportRestore(){this.desktopViewportRestoreCancel?.(),this.desktopViewportRestoreCancel=null},restoreDesktopViewportContext(){this.cancelDesktopViewportRestore(),this.desktopViewportRestoreCancel=a?.restoreDesktopViewport(this.runtimeSnapshot?.desktopViewport)},async save(){if(this.saving||!this.hasDirtyChanges()||!this.canOpen||this.hasValidationErrors()||t.store("themeAssets")?.visible)return!1;const s=document.querySelector(".desktop-surface");if(this.dirtyPaths.some(o=>o.startsWith("widgets.icons."))&&s&&t.$data?.(s)?.hasUnsavedDesktopChanges?.())return this.statusTone="warning",this.statusMessage="桌面布局有未保存修改，请先处理布局后再应用桌面图标设置。",!1;this.resetCloseArm();const e=[...this.dirtyPaths],n=S(this.draft),i=this.draftMutationVersion;this.saving=!0,this.statusTone="muted",this.statusMessage="正在读取最新配置并合并修改…";try{const{mutateThemeConfig:o}=await Y(),{mergeSettingsChanges:r}=await it(),p=(await o(this.endpoint,h=>r(h,n,e,{baseline:this.baseline,resources:Object.fromEntries(Object.entries(this.resources).map(([g,d])=>[g,d.items]))}))).config,c=L(p),u=S(this.draft),m=this.draftMutationVersion!==i?Ye(c,u,[...e,...this.dirtyPaths]):{draft:S(c),dirtyPaths:[]},w=m.draft,v=m.dirtyPaths;this.serverConfig=p,this.baseline=c,this.draft=w,this.dirtyPaths=v,this.reloadRequired=!0,this.desktopLayoutReloadRequired||=e.some(h=>h.startsWith("widgets.icons.")),this.statusTone=v.length>0?"warning":"success",this.statusMessage=v.length>0?`本次修改已保存；保存期间又产生 ${v.length} 项新修改，请再次应用。`:"主题设置已保存；刷新页面后所有服务端渲染内容会同步生效。";const $=this.draft;return this.draft=S(c),this.applyRuntimePreview(),a.restoreStoredTheme(this.runtimeSnapshot,t),a.applyBodyPreview(c),this.runtimeSnapshot=a.captureRuntimeSnapshot(),this.draft=$,v.length>0&&v.forEach(h=>this.applyRuntimePreview(h)),window.dispatchEvent(new CustomEvent("theme-settings-saved",{detail:{paths:e,pendingPaths:v,themeName:this.themeName}})),!0}catch(o){return(o?.response?.redirected||[401,403].includes(o?.response?.status))&&(this.accessStatus="denied",this.canOpen=!1),this.statusTone="error",this.statusMessage=o.message||"保存失败，请检查账号权限和网络状态。",!1}finally{this.saving=!1}},reloadPage(){this.hasDirtyChanges()||this.saving||window.location.reload()},toggleMobileSidebar(){if(this.mobileSidebarOpen){this.closeMobileSidebar();return}this.isMobileViewport&&(this.mobileSidebarOpen=!0,window.requestAnimationFrame(()=>{window.requestAnimationFrame(()=>{const s=document.getElementById("theme-settings-sidebar");this.mobileSidebarOpen&&(!this.query.trim()&&s?.querySelector("button.is-active")||this.mobileSidebarFocusableElements()[0])?.focus?.({preventScroll:!0})})}))},closeMobileSidebar(s=!0){const e=this.mobileSidebarOpen;this.mobileSidebarOpen=!1,e&&s&&this.isMobileViewport&&window.requestAnimationFrame(()=>{document.querySelector("[data-theme-settings-sidebar-toggle]")?.focus?.({preventScroll:!0})})}}),Ze(t)}var ft=ie({mountThemeSettingsIsland:()=>ut});function ae(t,a){const s=Object.getOwnPropertyDescriptors(a);for(const[e,n]of Object.entries(s))"value"in n?t[e]=n.value:Object.defineProperty(t,e,n)}function ut(){if(typeof document>"u")return null;const t=window.Alpine;if(t){const e=t.store("themeSettings");if(e&&!e._upgraded){const n=new Map;ht({store(r,p){return p!==void 0&&n.set(r,p),n.get(r)||t.store(r)}});const i=n.get("themeSettings"),o=n.get("themeAssets");if(o){const r=t.store("themeAssets");r?ae(r,o):t.store("themeAssets",o)}i&&(ae(e,i),e._upgraded=!0,e.init?.())}}const a=document.querySelector("[data-theme-settings-window]");if(a)return a;let s=document.getElementById("theme-settings-host");return s||(s=document.createElement("div"),s.id="theme-settings-host",s.dataset.lazyIsland="theme-settings",document.body?.appendChild(s)),s.innerHTML=Je,t?.initTree?.(s),s.querySelector("[data-theme-settings-window]")||s}export{ue as a,W as c,S as i,ut as mountThemeSettingsIsland,St as n,A as o,L as r,f as s,ft as t};
