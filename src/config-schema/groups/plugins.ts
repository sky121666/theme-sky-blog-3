import type { ConfigGroupDefinition, FormKitNode, PluginTabId } from '../types.ts';
import { ALL_PLUGIN_TABS, DEFAULT_ENABLED_PLUGIN_TABS, PLUGINS_FIELDS, STANDARD_IMAGE_ACCEPTS } from '../fields.ts';
import { buildGroupHeaderNodes } from '../formkit-helpers.ts';
export { ALL_PLUGIN_TABS, DEFAULT_ENABLED_PLUGIN_TABS, PLUGINS_FIELDS };
const MODE_SEGMENTS_ID = 'sky_plugin_settings_section';
const PLUGIN_SUBTAB_ID = 'sky_plugin_section';
const MODE_SEGMENTS = Object.freeze([
  { label: '插件配置', value: 'editor' }, { label: '设置入口管理', value: 'visibility' }
]);
const SHOP_PRESET_ICON_OPTIONS = Object.freeze([{ label: '文件夹', value: 'folder', icon: 'lucide:folder' },
{ label: '灵感', value: 'sparkles', icon: 'lucide:sparkles' }, { label: '代码', value: 'code', icon: 'lucide:code' }, { label: '设计', value: 'palette', icon: 'lucide:palette' }, { label: '阅读', value: 'book-open', icon: 'lucide:book-open' },
{ label: '音乐', value: 'music', icon: 'lucide:music' }, { label: '游戏', value: 'gamepad-2', icon: 'lucide:gamepad-2' }, { label: '摄影', value: 'camera', icon: 'lucide:camera' }, { label: '商品', value: 'package', icon: 'lucide:package' },
{ label: '工具', value: 'wrench', icon: 'lucide:wrench' }]);
function wrapPluginPanel(pluginId: PluginTabId, label: string, children: FormKitNode[]): FormKitNode {
  return {
    $el: 'div', attrs: {
      hidden: `$: $get(${MODE_SEGMENTS_ID}).value !== 'editor' || $get(${PLUGIN_SUBTAB_ID}).value !== '${pluginId}'`,
      'data-sky-settings-reveal': `${MODE_SEGMENTS_ID}:editor ${PLUGIN_SUBTAB_ID}:${pluginId}`,
      'data-sky-settings-section': `应用窗口与插件 · ${label}`,
      'data-sky-settings-fallback': `${MODE_SEGMENTS_ID}:visibility`,
      'data-sky-settings-fallback-focus': `#sky_enabled_plugin_tabs`
    }, children
  };
}
export const pluginsGroup: ConfigGroupDefinition = {
  key: 'plugins', label: '应用窗口与插件', segmentsId: MODE_SEGMENTS_ID, segments: MODE_SEGMENTS, fields: PLUGINS_FIELDS, buildFormSchema() {
    return [...buildGroupHeaderNodes({
      segmentsId: MODE_SEGMENTS_ID, label: '插件工作模式', defaultValue: 'editor', segments: MODE_SEGMENTS
    }), {
      $el: 'div', attrs: {
        hidden: `$: $get(${MODE_SEGMENTS_ID}).value !== 'visibility'`,
        'data-sky-settings-reveal': `${MODE_SEGMENTS_ID}:visibility`,
        'data-sky-settings-section': '应用窗口与插件 · 设置入口管理'
      }, children: [{ $el: 'p', attrs: { class: 'sky-settings-note' }, children: '在此勾选需要在“插件配置”胶囊栏显示的插件入口；隐藏未安装的插件入口不会清空其已保存的配置数据。' }, {
        $formkit: 'checkbox',
        id: 'sky_enabled_plugin_tabs', name: 'enabled_plugin_tabs', label: '显示的插件设置入口', value: [...DEFAULT_ENABLED_PLUGIN_TABS], options: ALL_PLUGIN_TABS.map((item) => ({ label: item.label, value: item.id }))
      }]
    }, {
      $el: 'div',
      attrs: {
        hidden: `$: $get(${MODE_SEGMENTS_ID}).value !== 'editor'`
      }, children: [{
        $formkit: 'radio', id: PLUGIN_SUBTAB_ID, label: '选择应用插件', 'outer-class': 'sky-setting-segments sky-settings-subnav', 'legend-class': '$reset sr-only', ignore: true, value: 'moments',
        options: ALL_PLUGIN_TABS.map((item) => ({ label: item.label, value: item.id }))
      }]
    }, wrapPluginPanel('moments', '瞬间', [{
      $formkit: 'group', id: 'plugins_moments_group', name: 'moments', label: '瞬间（PluginMoments）', value: {
        cover: { image_url: '' }, profile: { display_name: '', subtitle: '' }, style: { color_mode: 'wechat' }, publish: { enabled: true, image_upload: true, video_upload: true, audio_upload: true }
      }, children: [{
        $formkit: 'group',
        name: 'cover', label: '封面横幅', value: { image_url: '' }, children: [{
          $formkit: 'attachment', id: 'plugins_moments_cover_image', name: 'image_url', label: '封面图片', width: '12rem', aspectRatio: '16/9', value: '',
          accepts: [...STANDARD_IMAGE_ACCEPTS]
        }]
      }, {
        $formkit: 'group', name: 'profile', label: '封面名片', value: { display_name: '', subtitle: '' }, children: [
          { $formkit: 'text', id: 'plugins_moments_display_name', name: 'display_name', label: '封面名称', value: '' }, { $formkit: 'text', id: 'plugins_moments_subtitle', name: 'subtitle', label: '封面副标题', value: '' }
        ]
      }, {
        $formkit: 'group', name: 'style', label: '界面配色', value: { color_mode: 'wechat' }, children: [{
          $formkit: 'toggle', id: 'plugins_moments_color_mode', name: 'color_mode', label: '配色模式', value: 'wechat', options: [
            { label: '微信风格', value: 'wechat' }, { label: '跟随主题', value: 'theme' }
          ]
        }]
      }, {
        $formkit: 'group', name: 'publish', label: '前端发布', value: { enabled: true, image_upload: true, video_upload: true, audio_upload: true },
        children: [{ $formkit: 'switch', id: 'plugins_moments_publish_enabled', name: 'enabled', label: '启用前端发布', value: true },
        { $formkit: 'switch', name: 'image_upload', label: '启用图片上传', if: '$get(plugins_moments_publish_enabled).value', value: true },
        { $formkit: 'switch', name: 'video_upload', label: '启用视频上传', if: '$get(plugins_moments_publish_enabled).value', value: true },
        { $formkit: 'switch', name: 'audio_upload', label: '启用音频上传', if: '$get(plugins_moments_publish_enabled).value', value: true }]
      }]
    }]), wrapPluginPanel('photos', '图库', [{
      $formkit: 'group', id: 'plugins_photos_group',
      name: 'photos', label: '图库（PluginPhotos）', value: { enable_coverflow: true, default_layout: 'masonry' }, children: [{
        $formkit: 'switch', id: 'plugins_photos_enable_coverflow', name: 'enable_coverflow',
        label: '顶部精选相册开启 macOS CoverFlow 景深展廊', value: true
      }, {
        $formkit: 'select', id: 'plugins_photos_default_layout', name: 'default_layout', label: '照片主目录默认布局', value: 'masonry', options: [
          { label: '自适应瀑布流', value: 'masonry', description: '保留照片原始画幅比例', icon: 'lucide:layout-dashboard' }, { label: '等比规整网格', value: 'grid', description: '整齐对齐的相册缩略图墙', icon: 'lucide:grid-3x3' }
        ]
      }]
    }]),
    wrapPluginPanel('links', '友链', [{
      $formkit: 'group', id: 'plugins_links_group', name: 'links', label: '友链与朋友圈（PluginLinks）', value: { profile: { display_name: '' } }, children: [{
        $formkit: 'group', name: 'profile', label: '页面标题',
        value: { display_name: '' }, children: [{ $formkit: 'text', id: 'plugins_links_display_name', name: 'display_name', label: '全部友链标题', value: '' }]
      }]
    }]), wrapPluginPanel('docsme', '文档', [{
      $formkit: 'group',
      id: 'plugins_docsme_group', name: 'docsme', label: '文档中心（plugin-docsme）', value: { enable_3d_bookshelf: true }, children: [{
        $formkit: 'switch', id: 'plugins_docsme_enable_3d_bookshelf', name: 'enable_3d_bookshelf',
        label: '文档库书架首页启用 3D 悬停微翻页书籍卡片', value: true
      }]
    }]), wrapPluginPanel('douban', '豆瓣', [{
      $formkit: 'group', id: 'plugins_douban_group', name: 'douban', label: '书影音（plugin-douban）', value: {
        profile: { icon: '', display_name: '', subtitle: '' }, style: { color_mode: 'douban' }, enable_3d_books: true
      }, children: [{
        $formkit: 'group', name: 'profile', label: '页面标题',
        value: { icon: '', display_name: '', subtitle: '' }, children: [{ $formkit: 'iconify', id: 'plugins_douban_icon', name: 'icon', label: '图标', format: 'svg', value: '' },
        { $formkit: 'text', id: 'plugins_douban_display_name', name: 'display_name', label: '标题', value: '' }, { $formkit: 'textarea', id: 'plugins_douban_subtitle', name: 'subtitle', label: '说明', value: '' }]
      }, {
        $formkit: 'group', name: 'style', label: '界面风格', value: { color_mode: 'douban' }, children: [{
          $formkit: 'toggle', id: 'plugins_douban_color_mode', name: 'color_mode', label: '配色模式', value: 'douban', options: [
            { label: '豆瓣绿', value: 'douban' }, { label: '跟随主题', value: 'theme' }
          ]
        }]
      }, { $formkit: 'switch', id: 'plugins_douban_enable_3d_books', name: 'enable_3d_books', label: '读书分类网格启用 3D 书脊微翻页动效', value: true }]
    }]),
    wrapPluginPanel('bangumis', '追番', [{
      $formkit: 'group', id: 'plugins_bangumis_group', name: 'bangumis', label: '追番（plugin-bilibili-bangumi）', value: { default_tab: 'watching' }, children: [{
        $formkit: 'select',
        id: 'plugins_bangumis_default_tab', name: 'default_tab', label: '默认展示状态', value: 'watching', options: [{ label: '在看', value: 'watching', icon: 'lucide:play-circle' }, { label: '想看', value: 'wish', icon: 'lucide:bookmark' },
        { label: '已看', value: 'done', icon: 'lucide:check-circle-2' }]
      }]
    }]), wrapPluginPanel('steam', 'Steam', [{
      $formkit: 'group', id: 'plugins_steam_group', name: 'steam', label: 'Steam 游戏库',
      value: { cover: { image_url: '' } }, children: [{
        $formkit: 'group', name: 'cover', label: '横幅背景', value: { image_url: '' }, children: [{
          $formkit: 'attachment', id: 'plugins_steam_cover_image', name: 'image_url', label: '背景图片',
          width: '12rem', aspectRatio: '16/9', value: '', accepts: [...STANDARD_IMAGE_ACCEPTS]
        }]
      }]
    }]), wrapPluginPanel('equipments', '装备', [{
      $formkit: 'group', id: 'plugins_equipments_group', name: 'equipments',
      label: '装备展柜（plugin-equipment）', value: { profile: { display_name: '', subtitle: '' }, default_card_finish: 'holo-iridescent' }, children: [{
        $formkit: 'group', name: 'profile', label: '页面标题',
        value: { display_name: '', subtitle: '' }, children: [{ $formkit: 'text', id: 'plugins_equipments_display_name', name: 'display_name', label: '全部装备标题', value: '' },
        { $formkit: 'textarea', id: 'plugins_equipments_subtitle', name: 'subtitle', label: '全部装备描述', value: '' }]
      }, {
        $formkit: 'select', id: 'plugins_equipments_default_card_finish', name: 'default_card_finish',
        label: '装备页默认 3D 卡面光学材质', help: '单件装备可在后台装备条目的“注解”里单独指定不同材质、柔光色与卡背核心规格。', value: 'holo-iridescent', options: [{ label: '棱镜 × 虹彩（旗舰全息）', value: 'holo-iridescent', description: '双层光谱衍射与斜向高光', icon: 'lucide:sparkles' },
        { label: '棱镜折射', value: 'holo', description: '高对比几何全息光栅', icon: 'lucide:diamond' }, { label: '柔光虹彩', value: 'iridescent', description: '细腻丝绸珠光流转', icon: 'lucide:rainbow' },
        { label: '珠光陶瓷', value: 'pearl', description: '温润漫反射陶瓷白釉', icon: 'lucide:circle-dot' }, { label: '星闪微粒', value: 'sparkle', description: '深邃金属细闪颗粒', icon: 'lucide:wand-sparkles' },
        { label: '阳极镜铬', value: 'chrome', description: 'Apple 工业铝金属镜面高光', icon: 'lucide:shield' }, { label: '精密蚀刻', value: 'etched', description: '微米级哑光激光纹路', icon: 'lucide:layers' }]
      }]
    }]), wrapPluginPanel('shop', '商城', [{
      $formkit: 'group', id: 'plugins_shop_group', name: 'shop', label: '商城（Halo Ecommerce）', value: {
        display: { show_description: true, dock_entry_enabled: false }, navigation: { sidebar_categories: [], category_appearances: [] },
        home: { hero_product: '', hero_image: '', hero_title: '', hero_description: '', featured_products: [], compact_products: [], preview_products: [] }, enable_coverflow: true
      }, children: [{
        $formkit: 'group', name: 'display',
        label: '显示与入口', value: { show_description: true, dock_entry_enabled: false }, children: [{ $formkit: 'switch', id: 'plugins_shop_show_description', name: 'show_description', label: '显示商品短简介', value: true },
        { $formkit: 'switch', id: 'plugins_shop_dock_entry_enabled', name: 'dock_entry_enabled', label: '显示商店 Dock 入口', value: false }]
      }, {
        $formkit: 'switch', id: 'plugins_shop_enable_coverflow', name: 'enable_coverflow',
        label: '探索页顶部启用精选商品 CoverFlow 展廊', value: true
      }, {
        $formkit: 'group', name: 'navigation', label: '分类导航与图标外观', value: { sidebar_categories: [], category_appearances: [] }, children: [{
          $formkit: 'ecommerceProductCategorySelect', id: 'plugins_shop_sidebar_categories', name: 'sidebar_categories', label: '侧栏精选分类', multiple: true, sortable: true, clearable: true, searchable: true, allowCreate: false,
          value: []
        }, {
          $el: 'div', attrs: { 'data-sky-settings-array': 'plugins_shop_category_appearances' }, children: [{
            $formkit: 'array', id: 'plugins_shop_category_appearances', name: 'category_appearances',
            label: '分类图标与颜色', addLabel: '添加分类外观', value: [], itemLabels: [{ type: 'text', label: '$value.category_id' }], children: [{
              $formkit: 'ecommerceProductCategorySelect', id: 'plugins_shop_cat_appearance_id',
              name: 'category_id', label: '商品分类', multiple: false, searchable: true, clearable: true, allowCreate: false, validation: 'required', value: ''
            }, {
              $formkit: 'select', id: 'plugins_shop_cat_appearance_icon_mode',
              name: 'icon_mode', label: '图标模式', value: 'preset', options: [{ label: '内置语义图标', value: 'preset', icon: 'lucide:folder' }, { label: '全量 Iconify 图标库', value: 'iconify', icon: 'lucide:sparkles' },
              { label: '自定义图片附件', value: 'image', icon: 'lucide:image' }]
            }, {
              $formkit: 'select', id: 'plugins_shop_cat_appearance_icon', name: 'icon', label: '内置图标', value: 'folder',
              if: "$get(plugins_shop_cat_appearance_icon_mode).value === 'preset'", options: [...SHOP_PRESET_ICON_OPTIONS]
            }, {
              $formkit: 'iconify', id: 'plugins_shop_cat_appearance_iconify', name: 'iconify',
              label: 'Iconify 图标', format: 'svg', value: '', if: "$get(plugins_shop_cat_appearance_icon_mode).value === 'iconify'"
            }, {
              $formkit: 'attachment', id: 'plugins_shop_cat_appearance_image_url', name: 'image_url',
              label: '分类图标图片', value: '', if: "$get(plugins_shop_cat_appearance_icon_mode).value === 'image'", accepts: [...STANDARD_IMAGE_ACCEPTS, 'image/svg+xml']
            }, {
              $formkit: 'color',
              id: 'plugins_shop_cat_appearance_color', name: 'color', label: '内容区图标点缀色', value: ''
            }]
          }]
        }]
      }, {
        $formkit: 'group', name: 'home', label: '首页运营编排', value: {
          hero_product: '', hero_image: '', hero_title: '',
          hero_description: '', featured_products: [], compact_products: [], preview_products: []
        }, children: [{
          $formkit: 'ecommerceProductSelect', id: 'plugins_shop_hero_product', name: 'hero_product', label: '主推商品',
          multiple: false, clearable: true, searchable: true, allowCreate: false, value: ''
        }, {
          $formkit: 'attachment', id: 'plugins_shop_hero_image', name: 'hero_image', label: '主推宣传横幅图', width: '12rem', aspectRatio: '16/9',
          accepts: [...STANDARD_IMAGE_ACCEPTS], value: ''
        }, { $formkit: 'text', id: 'plugins_shop_hero_title', name: 'hero_title', label: '主推标题', value: '' },
        { $formkit: 'textarea', id: 'plugins_shop_hero_description', name: 'hero_description', label: '主推简介', value: '' }, {
          $formkit: 'ecommerceProductSelect', id: 'plugins_shop_featured_products', name: 'featured_products',
          label: '双推荐', multiple: true, maxCount: 2, sortable: true, clearable: true, searchable: true, allowCreate: false, value: []
        }, {
          $formkit: 'ecommerceProductSelect', id: 'plugins_shop_compact_products',
          name: 'compact_products', label: '商品行', multiple: true, sortable: true, clearable: true, searchable: true, allowCreate: false, value: []
        }, {
          $formkit: 'ecommerceProductSelect', id: 'plugins_shop_preview_products',
          name: 'preview_products', label: '预览图集', multiple: true, sortable: true, clearable: true, searchable: true, allowCreate: false, value: []
        }]
      }]
    }])];
  }
};
